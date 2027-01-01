/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { CellValue, LibraryDef, RecordRow } from '../../types/database';
import {
  FlowBlock,
  FlowWorkflow,
  StartEventType,
  getDefaultTriggerConfig,
} from './types';
import {
  TraceEntry,
  evalCondition,
  interpolateVars,
} from './evaluator';
import { getNestedChildrenOfRegularBlock, isSpecialBranchBlock } from './treeOps';
import {
  computeAdvancedMathShared,
  computeBooleanOp,
  computeDateCalc,
  computeIntOp,
  computeJsonOp,
  computeListOp,
  computeStringOp,
  computeTypeConvert,
  validateValueShared,
} from './methods';
import {
  STORAGE_COOLDOWN_KEY,
  STORAGE_RUN_ONCE_KEY,
  WorkflowRunLog,
  appendRunLog,
  getVaultSecretMap,
  isInQuietHours,
  loadStoredWorkflows,
  loadWorkflowSettings,
} from './storage';
import { dispatchWorkflowNotification } from './notifications';

export interface NotificationTarget {
  libraryId?: string;
  recordId?: string;
  screen?: string;
}

export interface LiveFlowCallbacks {
  getLibraries: () => LibraryDef[];
  getRecords: (libraryId: string) => RecordRow[];
  createRecord: (libraryId: string, values: Record<string, CellValue>) => RecordRow | undefined;
  updateRecordField: (libraryId: string, recordId: string, fieldKey: string, value: CellValue) => void;
  deleteRecord: (libraryId: string, recordId: string) => void;
  navigateTo?: (target: NotificationTarget) => void;
  showToast: (msg: string, target?: NotificationTarget) => void;
}

export interface FlowEventPayload {
  eventType: StartEventType;
  libraryId?: string;
  fieldKey?: string;
  oldValue?: unknown;
  value?: unknown;
  record?: RecordRow | null;
  target?: string;
  userEmail?: string;
}

export function buildVarsFromRecord(
  record?: RecordRow | null,
  extra?: Partial<FlowEventPayload>
): Record<string, string> {
  const vars: Record<string, string> = {};
  if (extra?.eventType) vars['event.type'] = extra.eventType;
  if (extra?.libraryId) vars['event.library'] = extra.libraryId;
  if (extra?.fieldKey) vars['event.field'] = extra.fieldKey;
  if (extra?.oldValue !== undefined) vars['event.oldValue'] = String(extra.oldValue ?? '');
  if (extra?.value !== undefined) vars['event.value'] = String(extra.value ?? '');
  if (extra?.target) vars['event.target'] = extra.target;
  if (extra?.userEmail) vars['event.user'] = extra.userEmail;
  vars['event.timestamp'] = new Date().toISOString();

  if (record) {
    vars['event.recordId'] = record.__id;
    vars['record.id'] = record.__id;
    for (const [k, v] of Object.entries(record)) {
      if (k.startsWith('__')) continue;
      const str =
        v === null || v === undefined
          ? ''
          : typeof v === 'object'
            ? JSON.stringify(v)
            : String(v);
      vars[`record.${k}`] = str;
      if (!(k in vars)) vars[k] = str;
    }
  }
  return vars;
}

function resolveLibraryId(
  c: Record<string, string>,
  vars: Record<string, string>,
  libs: LibraryDef[]
): string {
  const rawId = interpolateVars(c.libraryId || '', vars).trim();
  if (rawId && libs.some((l) => l.id === rawId)) return rawId;
  const rawName = interpolateVars(c.libraryName || '', vars).trim().toLowerCase();
  if (rawName) {
    const found = libs.find((l) => l.name.toLowerCase() === rawName || l.id === rawName);
    if (found) return found.id;
  }
  return vars['event.library'] || '';
}

function parseKeyValues(raw: string): Record<string, CellValue> {
  const out: Record<string, CellValue> = {};
  const trimmed = raw.trim();
  if (!trimmed) return out;
  try {
    const obj = JSON.parse(trimmed);
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
      return obj as Record<string, CellValue>;
    }
  } catch {
    // Fallback to simple line/comma key=value parsing
  }
  for (const part of trimmed.split(/[\n,;]+/)) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      if (k) out[k] = v;
    }
  }
  return out;
}

function loadJsonMap<T>(key: string): Record<string, T> {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Record<string, T>) : {};
  } catch {
    return {};
  }
}

function saveJsonMap<T>(key: string, map: Record<string, T>): void {
  try {
    localStorage.setItem(key, JSON.stringify(map));
  } catch {
    // ignore
  }
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  timeoutSec: number,
  retries: number
): Promise<{ status: number; bodyText: string; attempts: number }> {
  const maxAttempts = Math.max(1, Math.min(4, retries + 1));
  let lastErr: unknown = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), Math.max(1000, timeoutSec * 1000));
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      window.clearTimeout(timer);
      const bodyText = await res.text();
      if (res.ok || res.status < 500 || attempt === maxAttempts) {
        return { status: res.status, bodyText: bodyText.slice(0, 8000), attempts: attempt };
      }
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (err) {
      window.clearTimeout(timer);
      lastErr = err;
      if (attempt === maxAttempts) throw err;
    }
    await new Promise((r) => window.setTimeout(r, 400 * attempt));
  }
  throw lastErr || new Error('HTTP request failed');
}

export async function executeFlowWorkflowLive(
  workflow: FlowWorkflow,
  callbacks: LiveFlowCallbacks,
  options: {
    triggerSource: string;
    initialVars?: Record<string, string>;
    dryRun?: boolean;
    allWorkflows?: FlowWorkflow[];
    depth?: number;
    recordLog?: boolean;
  }
): Promise<WorkflowRunLog> {
  const startedAtMs = Date.now();
  const startedAt = new Date(startedAtMs).toISOString();
  const depth = options.depth ?? 0;
  const dryRun = Boolean(options.dryRun);
  const allWorkflows = options.allWorkflows || loadStoredWorkflows();
  const settings = loadWorkflowSettings();
  const vaultMap = getVaultSecretMap();

  const vars: Record<string, string> = { ...(options.initialVars || {}) };
  for (const [k, v] of Object.entries(vaultMap)) {
    vars[`vault.${k}`] = v;
  }

  const trace: TraceEntry[] = [];
  const outputs: string[] = [];
  let stepCount = 0;
  let stopped = false;
  let failedBlockLabel: string | undefined;
  let errorMessage: string | undefined;
  let runStatus: WorkflowRunLog['status'] = 'ok';

  const pushTrace = (
    block: FlowBlock,
    status: TraceEntry['status'],
    detail: string
  ) => {
    trace.push({
      step: ++stepCount,
      blockId: block.id,
      label: block.label,
      type: block.type,
      status,
      detail,
    });
  };

  const runList = async (list: FlowBlock[]): Promise<'continue' | 'break' | 'loop_continue' | 'stop'> => {
    for (const block of list) {
      if (stopped || stepCount >= 200) break;
      if (block.muted) {
        pushTrace(block, 'skipped', block.note ? `Muted — ${block.note}` : 'Muted');
        continue;
      }

      const c = block.config || {};
      const libs = callbacks.getLibraries();

      try {
        switch (block.type) {
          case 'set_variable': {
            const k = (c.varName || 'var').trim();
            vars[k] = interpolateVars(c.value ?? '', vars);
            pushTrace(block, 'ok', `${k} = "${vars[k]}"`);
            break;
          }
          case 'math_calc': {
            const a = Number(interpolateVars(c.left || '0', vars));
            const b = Number(interpolateVars(c.right || '0', vars));
            const op = c.op || '+';
            let r = 0;
            if (op === '+') r = a + b;
            else if (op === '-') r = a - b;
            else if (op === '*') r = a * b;
            else if (op === '/') r = b === 0 ? 0 : a / b;
            else if (op === '%') r = b === 0 ? 0 : a % b;
            else if (op === '^') r = Math.pow(a, b);
            const k = (c.saveAs || 'result').trim();
            vars[k] = String(Math.round(r * 10000) / 10000);
            pushTrace(block, 'ok', `${k} = ${vars[k]}`);
            break;
          }
          case 'advanced_math': {
            const k = (c.saveAs || 'rounded').trim();
            vars[k] = computeAdvancedMathShared(
              c.mathFn || 'round',
              interpolateVars(c.value || '0', vars),
              interpolateVars(c.extra || '', vars)
            );
            pushTrace(block, 'ok', `${k} = ${vars[k]}`);
            break;
          }
          case 'format_text': {
            const k = (c.saveAs || 'formatted').trim();
            const src = interpolateVars(c.text || '', vars);
            const mode = c.mode || 'trim';
            vars[k] =
              mode === 'upper' ? src.toUpperCase() : mode === 'lower' ? src.toLowerCase() : mode === 'length' ? String(src.length) : src.trim();
            pushTrace(block, 'ok', `${k} = "${vars[k]}"`);
            break;
          }
          case 'string_ops': {
            const k = (c.saveAs || 'result').trim();
            vars[k] = computeStringOp(
              c.textFn || 'replace',
              interpolateVars(c.text || '', vars),
              interpolateVars(c.arg1 || '', vars),
              interpolateVars(c.arg2 || '', vars)
            );
            pushTrace(block, 'ok', `${k} = "${vars[k]}"`);
            break;
          }
          case 'int_ops': {
            const k = (c.saveAs || 'numResult').trim();
            vars[k] = computeIntOp(
              c.intFn || 'to_int',
              interpolateVars(c.value || '0', vars),
              interpolateVars(c.arg1 || '', vars),
              interpolateVars(c.arg2 || '', vars)
            );
            pushTrace(block, 'ok', `${k} = ${vars[k]}`);
            break;
          }
          case 'list_append': {
            const k = (c.listVar || 'items').trim();
            const item = interpolateVars(c.item || '', vars);
            const cur = vars[k] ? vars[k].split(',').map((s) => s.trim()).filter(Boolean) : [];
            if (item) cur.push(item);
            vars[k] = cur.join(', ');
            pushTrace(block, 'ok', `${k} = [${vars[k]}]`);
            break;
          }
          case 'list_ops': {
            const listKey = (c.listVar || 'items').trim();
            const saveKey = (c.saveAs || 'listResult').trim();
            const rawList = listKey.includes('{{') ? interpolateVars(listKey, vars) : vars[listKey] || '';
            const items = rawList.split(',').map((s) => s.trim()).filter(Boolean);
            vars[saveKey] = computeListOp(
              c.listFn || 'length',
              items,
              interpolateVars(c.arg1 || '', vars),
              interpolateVars(c.arg2 || '', vars)
            );
            pushTrace(block, 'ok', `${saveKey} = ${vars[saveKey]}`);
            break;
          }
          case 'transform_json': {
            const k = (c.saveAs || 'payload').trim();
            vars[k] = interpolateVars(c.template || '{}', vars);
            pushTrace(block, 'ok', `${k} = ${vars[k]}`);
            break;
          }
          case 'json_ops': {
            const k = (c.saveAs || 'jsonResult').trim();
            vars[k] = computeJsonOp(
              c.jsonFn || 'get_path',
              interpolateVars(c.source || '{}', vars),
              interpolateVars(c.arg1 || '', vars),
              interpolateVars(c.arg2 || '', vars)
            );
            pushTrace(block, 'ok', `${k} = ${vars[k]}`);
            break;
          }
          case 'regex_extract': {
            const k = (c.saveAs || 'match').trim();
            const text = interpolateVars(c.text || '', vars);
            const pat = interpolateVars(c.pattern || '', vars);
            const re = new RegExp(pat, 'i');
            const m = re.exec(text);
            vars[k] = m ? (m[1] !== undefined ? m[1] : m[0]) : '';
            pushTrace(block, 'ok', `${k} = "${vars[k]}"`);
            break;
          }
          case 'date_calc': {
            const k = (c.saveAs || 'dueDate').trim();
            vars[k] = computeDateCalc(
              interpolateVars(c.dateValue || '', vars),
              interpolateVars(c.amount || '0', vars),
              c.dateUnit || 'days'
            );
            pushTrace(block, 'ok', `${k} = ${vars[k]}`);
            break;
          }
          case 'map_lookup': {
            const k = (c.saveAs || 'found').trim();
            const src = interpolateVars(c.source || '{}', vars).trim();
            const lookupKey = interpolateVars(c.key || '', vars).trim();
            const fallback = interpolateVars(c.fallback || '', vars);
            let found = fallback;
            try {
              const obj = JSON.parse(src);
              if (obj && typeof obj === 'object' && lookupKey in obj) {
                const v = (obj as Record<string, unknown>)[lookupKey];
                found = typeof v === 'object' ? JSON.stringify(v) : String(v ?? fallback);
              }
            } catch {
              for (const p of src.split(/[,\n]+/).map((x) => x.trim())) {
                const idx = p.indexOf('=');
                if (idx > 0 && p.slice(0, idx).trim() === lookupKey) {
                  found = p.slice(idx + 1).trim();
                  break;
                }
              }
            }
            vars[k] = found;
            pushTrace(block, 'ok', `${k} = "${found}"`);
            break;
          }
          case 'boolean_ops': {
            const k = (c.saveAs || 'boolResult').trim();
            vars[k] = computeBooleanOp(
              c.boolFn || 'toggle',
              interpolateVars(c.value || '', vars),
              interpolateVars(c.arg1 || '', vars)
            );
            pushTrace(block, 'ok', `${k} = ${vars[k]}`);
            break;
          }
          case 'type_convert': {
            const k = (c.saveAs || 'converted').trim();
            vars[k] = computeTypeConvert(
              c.convertTo || 'to_string',
              interpolateVars(c.value || '', vars),
              interpolateVars(c.fallback || '', vars)
            );
            pushTrace(block, 'ok', `${k} = "${vars[k]}"`);
            break;
          }
          case 'random_value': {
            const k = (c.saveAs || 'rand').trim();
            const min = Number(interpolateVars(c.min || '1', vars)) || 0;
            const max = Number(interpolateVars(c.max || '100', vars)) || 100;
            vars[k] = String(Math.floor(min + Math.random() * (Math.max(min, max) - min + 1)));
            pushTrace(block, 'ok', `${k} = ${vars[k]}`);
            break;
          }
          case 'hash_encode': {
            const k = (c.saveAs || 'encoded').trim();
            const text = interpolateVars(c.text || '', vars);
            const mode = c.encodeMode || 'base64_encode';
            let out = text;
            if (mode === 'base64_encode') out = btoa(unescape(encodeURIComponent(text)));
            else if (mode === 'base64_decode') out = decodeURIComponent(escape(atob(text)));
            else if (mode === 'url_encode') out = encodeURIComponent(text);
            else if (mode === 'url_decode') out = decodeURIComponent(text);
            else if (mode === 'json_escape') out = JSON.stringify(text);
            vars[k] = out;
            pushTrace(block, 'ok', `${k} = "${out}"`);
            break;
          }
          case 'validate_value': {
            const k = (c.saveAs || 'isValid').trim();
            vars[k] = String(
              validateValueShared(
                c.validateKind || 'email',
                interpolateVars(c.value || '', vars),
                interpolateVars(c.extra || '', vars)
              )
            );
            pushTrace(block, 'ok', `${k} = ${vars[k]}`);
            break;
          }
          case 'compare': {
            const k = (c.saveAs || 'isValid').trim();
            vars[k] = String(evalCondition(c.left || '', c.op || '==', c.right || '', vars));
            pushTrace(block, 'ok', `${k} = ${vars[k]}`);
            break;
          }
          case 'multi_condition': {
            const k = (c.saveAs || 'passed').trim();
            const a = evalCondition(c.left || '', c.op || '==', c.right || '', vars);
            const b = evalCondition(c.left2 || '', c.op2 || '==', c.right2 || '', vars);
            const lg = (c.logicOp || 'AND').toUpperCase();
            vars[k] = String(lg === 'OR' ? a || b : lg === 'XOR' ? a !== b : a && b);
            pushTrace(block, 'ok', `${k} = ${vars[k]}`);
            break;
          }
          case 'if_else': {
            const ok = evalCondition(c.left || '', c.op || '==', c.right || '', vars);
            const br = block.branches?.[ok ? 0 : 1];
            pushTrace(block, 'branch', `${ok ? 'TRUE' : 'FALSE'} → ${br?.label || ''}`);
            if (br) {
              const sig = await runList(br.children);
              if (sig !== 'continue') return sig;
            }
            break;
          }
          case 'choice_branch': {
            const val = interpolateVars(c.value || '', vars).trim().toLowerCase();
            const branches = block.branches || [];
            const matched =
              branches.find((b) => b.label.trim().toLowerCase() === val) ||
              branches.find((b) => ['other', 'default'].includes(b.label.trim().toLowerCase()));
            pushTrace(block, 'branch', `"${val}" → ${matched?.label || 'none'}`);
            if (matched) {
              const sig = await runList(matched.children);
              if (sig !== 'continue') return sig;
            }
            break;
          }
          case 'repeat_loop': {
            const total = Math.max(0, Math.min(25, Math.floor(Number(interpolateVars(c.count || '1', vars)) || 0)));
            const idxVar = (c.indexVar || 'i').trim();
            const body = block.branches?.[0]?.children || [];
            pushTrace(block, 'branch', `Repeat ${total}×`);
            for (let i = 1; i <= total; i += 1) {
              vars[idxVar] = String(i);
              const sig = await runList(body);
              if (sig === 'break') break;
              if (sig === 'stop') return 'stop';
            }
            break;
          }
          case 'while_loop': {
            const maxIter = Math.max(1, Math.min(25, Number(interpolateVars(c.maxIter || '10', vars)) || 10));
            const body = block.branches?.[0]?.children || [];
            pushTrace(block, 'branch', `While loop (max ${maxIter}×)`);
            for (let i = 1; i <= maxIter; i += 1) {
              if (!evalCondition(c.left || '', c.op || '<', c.right || '', vars)) break;
              const sig = await runList(body);
              if (sig === 'break') break;
              if (sig === 'stop') return 'stop';
            }
            break;
          }
          case 'for_each': {
            const items = interpolateVars(c.listVar || '', vars)
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
              .slice(0, 25);
            const itemVar = (c.itemVar || 'item').trim();
            const indexVar = (c.indexVar || 'idx').trim();
            const body = block.branches?.[0]?.children || [];
            pushTrace(block, 'branch', `For each (${items.length} items)`);
            for (let i = 0; i < items.length; i += 1) {
              vars[itemVar] = items[i];
              vars[indexVar] = String(i + 1);
              const sig = await runList(body);
              if (sig === 'break') break;
              if (sig === 'stop') return 'stop';
            }
            break;
          }
          case 'try_catch': {
            const tryChildren = block.branches?.[0]?.children || [];
            const catchChildren = block.branches?.[1]?.children || [];
            const errorVar = (c.errorVar || 'error').trim();
            try {
              const sig = await runList(tryChildren);
              if (sig !== 'continue') return sig;
            } catch (err) {
              vars[errorVar] = (err as Error).message || String(err);
              pushTrace(block, 'error', `Caught → ${errorVar}`);
              const sig = await runList(catchChildren);
              if (sig !== 'continue') return sig;
            }
            break;
          }
          case 'break_continue': {
            const act = (c.loopAction || 'break') === 'continue' ? 'loop_continue' : 'break';
            pushTrace(block, 'branch', act === 'break' ? 'Break loop' : 'Continue loop');
            return act;
          }
          case 'return_value': {
            const name = (c.resultName || 'result').trim();
            const val = interpolateVars(c.value ?? '', vars);
            vars[name] = val;
            outputs.push(`Returned ${name}: ${val}`);
            pushTrace(block, 'stopped', `${name} = "${val}"`);
            stopped = true;
            runStatus = 'stopped';
            return 'stop';
          }
          case 'stop_flow': {
            const reason = interpolateVars(c.reason || 'Stopped', vars);
            outputs.push(`Stopped: ${reason}`);
            pushTrace(block, 'stopped', reason);
            stopped = true;
            runStatus = 'stopped';
            return 'stop';
          }
          case 'db_create_record': {
            const libId = resolveLibraryId(c, vars, libs);
            const rawVals = interpolateVars(c.fieldValues || '{}', vars);
            const parsed = parseKeyValues(rawVals);
            const k = (c.saveAs || 'createdId').trim();
            if (!libId) throw new Error('Target library not found.');
            if (dryRun) {
              vars[k] = 'dry_run_rec_id';
              outputs.push(`[Dry Run] Would create record in ${c.libraryName || libId}`);
              pushTrace(block, 'ok', `[Dry Run] Create in ${c.libraryName || libId}`);
            } else {
              const created = callbacks.createRecord(libId, parsed);
              vars[k] = created?.__id || '';
              outputs.push(`Created record ${vars[k]} in ${c.libraryName || libId}`);
              pushTrace(block, 'ok', `Created ${vars[k]}`);
            }
            break;
          }
          case 'db_update_record': {
            const libId = resolveLibraryId(c, vars, libs);
            const recId = interpolateVars(c.recordId || '{{event.recordId}}', vars).trim();
            const fieldKey = (c.fieldKey || '').trim();
            const val = interpolateVars(c.value ?? '', vars);
            if (!libId || !recId || !fieldKey) throw new Error('Missing library, record ID, or field.');
            if (dryRun) {
              outputs.push(`[Dry Run] Would update ${fieldKey} = "${val}" on ${recId}`);
              pushTrace(block, 'ok', `[Dry Run] Update ${fieldKey}="${val}"`);
            } else {
              callbacks.updateRecordField(libId, recId, fieldKey, val);
              outputs.push(`Updated ${fieldKey} = "${val}"`);
              pushTrace(block, 'ok', `${fieldKey} = "${val}" (${recId})`);
            }
            break;
          }
          case 'db_delete_record': {
            const libId = resolveLibraryId(c, vars, libs);
            const recId = interpolateVars(c.recordId || '{{event.recordId}}', vars).trim();
            if (!libId || !recId) throw new Error('Missing library or record ID.');
            if (dryRun) {
              outputs.push(`[Dry Run] Would move record ${recId} to Recycle Bin`);
              pushTrace(block, 'ok', `[Dry Run] Trash ${recId}`);
            } else {
              callbacks.deleteRecord(libId, recId);
              outputs.push(`Moved record ${recId} to Recycle Bin`);
              pushTrace(block, 'ok', `Trashed ${recId}`);
            }
            break;
          }
          case 'db_find_records': {
            const libId = resolveLibraryId(c, vars, libs);
            const fieldKey = (c.fieldKey || '').trim();
            const op = c.op || '==';
            const targetVal = interpolateVars(c.value || '', vars);
            if (!libId) throw new Error('Target library not found.');
            const rows = callbacks.getRecords(libId);
            const matched = rows.filter((row) => {
              if (!fieldKey) return true;
              return evalCondition(String(row[fieldKey] ?? ''), op, targetVal, vars);
            });
            const countVar = (c.saveAs || 'foundCount').trim();
            const idVar = (c.firstIdVar || 'foundId').trim();
            vars[countVar] = String(matched.length);
            vars[idVar] = matched[0]?.__id || '';
            pushTrace(block, 'ok', `Found ${matched.length} record(s)`);
            break;
          }
          case 'call_workflow': {
            if (depth >= 4) throw new Error('Sub-flow depth limit (4) reached.');
            const targetId = (c.targetWorkflowId || '').trim();
            const targetWf = allWorkflows.find((w) => w.id === targetId);
            if (!targetWf) throw new Error(`Target workflow "${c.targetWorkflowName || targetId}" not found.`);
            const subRes = await executeFlowWorkflowLive(targetWf, callbacks, {
              triggerSource: `subflow:${workflow.name}`,
              initialVars: {
                ...vars,
                input: interpolateVars(c.passInput || '', vars),
              },
              dryRun,
              allWorkflows,
              depth: depth + 1,
              recordLog: false,
            });
            const saveAs = (c.saveAs || 'subResult').trim();
            vars[saveAs] = subRes.vars.result || subRes.outputs.join(' | ') || subRes.status;
            pushTrace(block, subRes.status === 'error' ? 'error' : 'ok', `Sub-flow "${targetWf.name}" → ${subRes.status}`);
            if (subRes.status === 'error') {
              throw new Error(subRes.errorMessage || `Sub-flow "${targetWf.name}" failed.`);
            }
            break;
          }
          case 'http_request': {
            const method = (c.method || 'GET').toUpperCase();
            const url = interpolateVars(c.url || '', vars).trim();
            const saveAs = (c.saveAs || 'response').trim();
            if (!url) throw new Error('Request URL is empty.');
            if (dryRun) {
              vars[saveAs] = `200 OK (dry run ${method})`;
              pushTrace(block, 'ok', `[Dry Run] ${method} ${url}`);
              break;
            }
            const headers: Record<string, string> = {};
            if (c.headers) {
              const parsedHeaders = parseKeyValues(interpolateVars(c.headers, vars));
              for (const [hk, hv] of Object.entries(parsedHeaders)) {
                headers[hk] = String(hv ?? '');
              }
            }
            if (c.authSecret && vaultMap[c.authSecret]) {
              headers.Authorization = `Bearer ${vaultMap[c.authSecret]}`;
            }
            const init: RequestInit = { method, headers };
            if (method !== 'GET' && method !== 'HEAD' && c.body) {
              init.body = interpolateVars(c.body, vars);
              if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';
            }
            const timeoutSec = Number(c.timeoutSec) || 10;
            const retries = Number(c.retries) || 0;
            const res = await fetchWithRetry(url, init, timeoutSec, retries);
            vars[saveAs] = res.bodyText || `HTTP ${res.status}`;
            pushTrace(
              block,
              res.status >= 400 ? 'error' : 'ok',
              `${method} ${url} → ${res.status} (${res.attempts}×)`
            );
            break;
          }
          case 'notification': {
            const title = interpolateVars(c.title || 'Workflow', vars);
            const msg = interpolateVars(c.message || '', vars);
            const target: NotificationTarget | undefined =
              c.targetLibraryId || c.targetRecordId || c.targetScreen
                ? {
                    libraryId: interpolateVars(c.targetLibraryId || '', vars) || undefined,
                    recordId: interpolateVars(c.targetRecordId || '', vars) || undefined,
                    screen: interpolateVars(c.targetScreen || '', vars) || undefined,
                  }
                : undefined;

            const isAutoRun = !options.triggerSource.startsWith('manual') && !options.triggerSource.startsWith('preview');
            if (isAutoRun && isInQuietHours(settings)) {
              outputs.push(`[Quiet Hours] Suppressed alert: ${title}`);
              pushTrace(block, 'skipped', 'Suppressed by Quiet Hours');
            } else {
              outputs.push(`🔔 ${title}: ${msg}`);
              pushTrace(block, 'ok', `${title}: ${msg}`);
              if (!dryRun) {
                callbacks.showToast(`${title}: ${msg}`, target);
                void dispatchWorkflowNotification(title, msg);
              }
            }
            break;
          }
          case 'show_message': {
            const msg = interpolateVars(c.message || '', vars);
            outputs.push(msg);
            pushTrace(block, 'ok', msg);
            if (!dryRun) callbacks.showToast(msg);
            break;
          }
          case 'open_screen': {
            const screen = interpolateVars(c.screen || 'Dashboard', vars);
            outputs.push(`→ Open screen: ${screen}`);
            pushTrace(block, 'ok', screen);
            if (!dryRun && callbacks.navigateTo) {
              callbacks.navigateTo({ screen });
            }
            break;
          }
          case 'delay': {
            const num = Math.max(0, Number(interpolateVars(c.duration || '1', vars)) || 0);
            const ms =
              c.unit === 'minutes'
                ? Math.min(num * 60_000, 10_000)
                : Math.min(num * 1000, 10_000);
            if (!dryRun && ms > 0) {
              await new Promise((r) => window.setTimeout(r, ms));
            }
            pushTrace(block, 'ok', `Waited ${num} ${c.unit || 'seconds'}`);
            break;
          }
          case 'generate_id': {
            const k = (c.saveAs || 'refId').trim();
            vars[k] = `${interpolateVars(c.prefix || 'ID', vars)}-${Math.floor(1000 + Math.random() * 9000)}`;
            pushTrace(block, 'ok', `${k} = ${vars[k]}`);
            break;
          }
          case 'timestamp': {
            const k = (c.saveAs || 'today').trim();
            const now = new Date();
            vars[k] =
              c.format === 'time'
                ? now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                : c.format === 'datetime'
                  ? now.toLocaleString()
                  : now.toISOString().slice(0, 10);
            pushTrace(block, 'ok', `${k} = ${vars[k]}`);
            break;
          }
          case 'emit_event': {
            const evName = interpolateVars(c.eventName || 'custom_event', vars);
            const payload = interpolateVars(c.payload || '', vars);
            outputs.push(`⚡ Emitted: ${evName}`);
            pushTrace(block, 'ok', `${evName}${payload ? ` (${payload})` : ''}`);
            if (!dryRun && depth < 3) {
              void runMatchingFlowWorkflows(
                { eventType: 'custom_event', target: evName, value: payload },
                callbacks
              );
            }
            break;
          }
          case 'comment_note': {
            pushTrace(block, 'ok', c.text || '');
            break;
          }
          default: {
            pushTrace(block, 'ok', `Executed ${block.label}`);
            break;
          }
        }

        // Execute any blocks engulfed inside a regular/inline block
        if (!stopped && !isSpecialBranchBlock(block.type)) {
          const nested = getNestedChildrenOfRegularBlock(block);
          if (nested.length > 0) {
            const innerRes = await runList(nested);
            if (innerRes === 'break' || innerRes === 'loop_continue' || innerRes === 'stop') {
              return innerRes;
            }
          }
        }
      } catch (err) {
        const msg = (err as Error).message || String(err);
        failedBlockLabel = block.label;
        errorMessage = msg;
        runStatus = 'error';
        pushTrace(block, 'error', msg);
        break;
      }
    }
    return 'continue';
  };

  await runList(workflow.blocks || []);

  const log: WorkflowRunLog = {
    id: `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    workflowId: workflow.id,
    workflowName: workflow.name,
    startedAt,
    durationMs: Date.now() - startedAtMs,
    triggerSource: options.triggerSource,
    dryRun,
    status: runStatus,
    failedBlockLabel,
    errorMessage,
    outputs,
    trace,
    vars,
  };

  if (options.recordLog !== false) {
    appendRunLog(log);
  }
  return log;
}

export async function runMatchingFlowWorkflows(
  event: FlowEventPayload,
  callbacks: LiveFlowCallbacks
): Promise<void> {
  const workflows = loadStoredWorkflows();
  if (workflows.length === 0) return;

  const cooldownMap = loadJsonMap<number>(STORAGE_COOLDOWN_KEY);
  const runOnceMap = loadJsonMap<boolean>(STORAGE_RUN_ONCE_KEY);
  const nowMs = Date.now();
  let cdChanged = false;
  let roChanged = false;

  for (const wf of workflows) {
    const cfg = wf.triggerConfig || getDefaultTriggerConfig(wf.trigger);
    if (cfg.mode !== 'auto' || cfg.enabled === false) continue;
    if (cfg.eventType !== event.eventType) continue;

    // Library match
    if (cfg.libraryId && cfg.libraryId !== event.libraryId) continue;

    // Field match
    if (cfg.fieldKey && cfg.fieldKey !== event.fieldKey) continue;

    // Target match (screen / button / webhook / custom event)
    if (
      cfg.targetValue &&
      cfg.targetValue.trim() &&
      (!event.target || cfg.targetValue.trim().toLowerCase() !== event.target.trim().toLowerCase())
    ) {
      continue;
    }

    // Cooldown guard
    const cdSec = Number(cfg.cooldownSeconds || 0);
    if (cdSec > 0 && cooldownMap[wf.id] && nowMs - cooldownMap[wf.id] < cdSec * 1000) {
      continue;
    }

    // Run once per record guard
    const onceKey = event.record ? `${wf.id}:${event.record.__id}` : '';
    if (cfg.runOncePerRecord && onceKey && runOnceMap[onceKey]) {
      continue;
    }

    const vars = buildVarsFromRecord(event.record, event);

    // Optional trigger filter condition (supports opposite transition checks)
    if (cfg.filterEnabled && cfg.filterOp) {
      const curVal = cfg.fieldKey
        ? vars[`record.${cfg.fieldKey}`] ?? vars['event.value'] ?? ''
        : vars['event.value'] ?? '';
      const oldVal = vars['event.oldValue'] ?? '';
      const targetVal = cfg.filterValue || '';

      if (event.eventType === 'field_not_equals' || event.eventType === 'status_left') {
        // Must have previously matched and no longer match
        const wasMatch = evalCondition(oldVal, '==', targetVal, vars);
        const nowMatch = evalCondition(curVal, '==', targetVal, vars);
        if (!wasMatch || nowMatch) continue;
      } else if (event.eventType === 'field_below_threshold') {
        const wasHigh = Number(oldVal) >= Number(targetVal);
        const nowLow = Number(curVal) < Number(targetVal);
        if (!nowLow || (oldVal !== '' && Number.isFinite(Number(oldVal)) && !wasHigh)) continue;
      } else if (event.eventType === 'threshold_reached') {
        const nowHigh = Number(curVal) >= Number(targetVal);
        if (!nowHigh) continue;
      } else if (!evalCondition(curVal, cfg.filterOp, targetVal, vars)) {
        continue;
      }
    }

    if (cdSec > 0) {
      cooldownMap[wf.id] = nowMs;
      cdChanged = true;
    }
    if (cfg.runOncePerRecord && onceKey) {
      runOnceMap[onceKey] = true;
      roChanged = true;
    }

    void executeFlowWorkflowLive(wf, callbacks, {
      triggerSource: `auto:${event.eventType}`,
      initialVars: vars,
      dryRun: false,
      allWorkflows: workflows,
      recordLog: true,
    });
  }

  if (cdChanged) saveJsonMap(STORAGE_COOLDOWN_KEY, cooldownMap);
  if (roChanged) saveJsonMap(STORAGE_RUN_ONCE_KEY, runOnceMap);
}

export function runScheduledFlowWorkflows(callbacks: LiveFlowCallbacks): void {
  const workflows = loadStoredWorkflows();
  if (workflows.length === 0) return;

  const now = new Date();
  const todayKey = now.toISOString().slice(0, 10);
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const dayName = weekdays[now.getDay()];
  const dayOfMonth = String(now.getDate());

  const schedMap = loadJsonMap<string>('fb_v2_flowkit_sched_v1');
  let changed = false;

  for (const wf of workflows) {
    const cfg = wf.triggerConfig || getDefaultTriggerConfig(wf.trigger);
    if (cfg.mode !== 'auto' || cfg.enabled === false) continue;

    if (cfg.eventType === 'schedule_daily') {
      const targetTime = cfg.timeOfDay || '09:00';
      if (hhmm >= targetTime && schedMap[wf.id] !== todayKey) {
        schedMap[wf.id] = todayKey;
        changed = true;
        void executeFlowWorkflowLive(wf, callbacks, {
          triggerSource: 'auto:schedule_daily',
          initialVars: buildVarsFromRecord(null, { eventType: 'schedule_daily' }),
          allWorkflows: workflows,
        });
      }
    } else if (cfg.eventType === 'schedule_weekly') {
      const targetTime = cfg.timeOfDay || '09:00';
      const targetDay = cfg.dayOfWeek || 'Mon';
      if (dayName === targetDay && hhmm >= targetTime && schedMap[wf.id] !== todayKey) {
        schedMap[wf.id] = todayKey;
        changed = true;
        void executeFlowWorkflowLive(wf, callbacks, {
          triggerSource: 'auto:schedule_weekly',
          initialVars: buildVarsFromRecord(null, { eventType: 'schedule_weekly' }),
          allWorkflows: workflows,
        });
      }
    } else if (cfg.eventType === 'schedule_monthly') {
      const targetTime = cfg.timeOfDay || '09:00';
      if (dayOfMonth === String(cfg.dayOfMonth || '1') && hhmm >= targetTime && schedMap[wf.id] !== todayKey) {
        schedMap[wf.id] = todayKey;
        changed = true;
        void executeFlowWorkflowLive(wf, callbacks, {
          triggerSource: 'auto:schedule_monthly',
          initialVars: buildVarsFromRecord(null, { eventType: 'schedule_monthly' }),
          allWorkflows: workflows,
        });
      }
    } else if (cfg.eventType === 'schedule_interval') {
      const amt = Math.max(1, Number(cfg.intervalValue || 15));
      const unitMs =
        cfg.intervalUnit === 'days'
          ? 86_400_000
          : cfg.intervalUnit === 'hours'
            ? 3_600_000
            : 60_000;
      const last = Number(schedMap[wf.id] || 0);
      if (now.getTime() - last >= amt * unitMs) {
        schedMap[wf.id] = String(now.getTime());
        changed = true;
        void executeFlowWorkflowLive(wf, callbacks, {
          triggerSource: 'auto:schedule_interval',
          initialVars: buildVarsFromRecord(null, { eventType: 'schedule_interval' }),
          allWorkflows: workflows,
        });
      }
    }
  }

  if (changed) saveJsonMap('fb_v2_flowkit_sched_v1', schedMap);
}
