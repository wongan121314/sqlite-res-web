/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { FlowBlock } from './types';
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

export interface TraceEntry {
  step: number;
  blockId: string;
  label: string;
  type: string;
  status: 'ok' | 'skipped' | 'branch' | 'input' | 'stopped' | 'error';
  detail: string;
}

export interface PendingInputPrompt {
  kind: 'input';
  blockId: string;
  label: string;
  prompt: string;
  varName: string;
  inputType: string;
  defaultValue: string;
}

export interface PendingConfirmPrompt {
  kind: 'confirm';
  blockId: string;
  label: string;
  title: string;
  message: string;
  yesChildren: FlowBlock[];
  noChildren: FlowBlock[];
}

export type PendingPrompt = PendingInputPrompt | PendingConfirmPrompt;

export interface FiredNotification {
  title: string;
  message: string;
  targetLibraryId?: string;
  targetRecordId?: string;
  targetScreen?: string;
}

export interface RunResult {
  status: 'done' | 'paused_input' | 'paused_confirm' | 'stopped' | 'stepped';
  vars: Record<string, string>;
  outputs: string[];
  notifications: FiredNotification[];
  trace: TraceEntry[];
  activeBlockId?: string | null;
  pendingInput?: PendingInputPrompt;
  pendingConfirm?: PendingConfirmPrompt;
}

interface ExecFrame {
  list: FlowBlock[];
  index: number;
  loop?:
    | {
        kind: 'repeat';
        remaining: number;
        current: number;
        total: number;
        indexVar: string;
        body: FlowBlock[];
      }
    | {
        kind: 'while';
        left: string;
        op: string;
        right: string;
        current: number;
        maxIter: number;
        body: FlowBlock[];
      }
    | {
        kind: 'foreach';
        items: string[];
        pos: number;
        itemVar: string;
        indexVar: string;
        body: FlowBlock[];
      };
  catchBranch?: {
    errorVar: string;
    children: FlowBlock[];
  };
}

export interface RunnerState {
  stack: ExecFrame[];
  vars: Record<string, string>;
  outputs: string[];
  notifications: FiredNotification[];
  trace: TraceEntry[];
  stepCount: number;
  stopped: boolean;
}

export function interpolateVars(template: string, vars: Record<string, string>): string {
  return String(template ?? '').replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_, key: string) => {
    return key in vars ? vars[key] : '';
  });
}

export function evalCondition(
  leftRaw: string,
  op: string,
  rightRaw: string,
  vars: Record<string, string>
): boolean {
  const left = interpolateVars(leftRaw, vars).trim();
  const right = interpolateVars(rightRaw, vars).trim();
  const nl = Number(left);
  const nr = Number(right);
  const bothNum = left !== '' && right !== '' && Number.isFinite(nl) && Number.isFinite(nr);

  switch (op) {
    case '==':
    case 'eq':
      return bothNum ? nl === nr : left.toLowerCase() === right.toLowerCase();
    case '!=':
    case 'neq':
      return bothNum ? nl !== nr : left.toLowerCase() !== right.toLowerCase();
    case '>':
      return bothNum ? nl > nr : left > right;
    case '>=':
      return bothNum ? nl >= nr : left >= right;
    case '<':
      return bothNum ? nl < nr : left < right;
    case '<=':
      return bothNum ? nl <= nr : left <= right;
    case 'contains':
      return left.toLowerCase().includes(right.toLowerCase());
    case 'not_contains':
      return !left.toLowerCase().includes(right.toLowerCase());
    case 'starts_with':
      return left.toLowerCase().startsWith(right.toLowerCase());
    case 'ends_with':
      return left.toLowerCase().endsWith(right.toLowerCase());
    case 'matches_regex': {
      try {
        return new RegExp(right, 'i').test(left);
      } catch {
        return false;
      }
    }
    case 'in_list': {
      const arr = right
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      return arr.includes(left.toLowerCase());
    }
    case 'not_in_list': {
      const arr = right
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      return !arr.includes(left.toLowerCase());
    }
    case 'empty':
      return left === '';
    case 'not_empty':
      return left !== '';
    case 'is_true':
      return ['true', '1', 'yes', 'on'].includes(left.toLowerCase());
    case 'is_false':
      return ['', 'false', '0', 'no', 'off'].includes(left.toLowerCase());
    case 'is_number':
      return left !== '' && Number.isFinite(nl);
    default:
      return Boolean(left && left !== 'false' && left !== '0');
  }
}

function computeMath(leftRaw: string, op: string, rightRaw: string, vars: Record<string, string>): string {
  const a = Number(interpolateVars(leftRaw, vars));
  const b = Number(interpolateVars(rightRaw, vars));
  if (!Number.isFinite(a) || !Number.isFinite(b)) return '0';
  let res = 0;
  if (op === '+') res = a + b;
  else if (op === '-') res = a - b;
  else if (op === '*') res = a * b;
  else if (op === '/') res = b === 0 ? 0 : a / b;
  else if (op === '%') res = b === 0 ? 0 : a % b;
  else if (op === '^') res = Math.pow(a, b);
  return String(Math.round(res * 10000) / 10000);
}

function computeAdvancedMath(fn: string, valRaw: string, extraRaw: string, vars: Record<string, string>): string {
  return computeAdvancedMathShared(fn, interpolateVars(valRaw, vars), interpolateVars(extraRaw, vars));
}

function validateValue(kind: string, value: string, extra: string): boolean {
  return validateValueShared(kind, value, extra);
}

function triggerError(state: RunnerState, block: FlowBlock, message: string): boolean {
  for (let i = state.stack.length - 1; i >= 0; i -= 1) {
    const fr = state.stack[i];
    if (fr.catchBranch) {
      state.vars[fr.catchBranch.errorVar] = message;
      state.trace.push({
        step: ++state.stepCount,
        blockId: block.id,
        label: block.label,
        type: block.type,
        status: 'error',
        detail: `Caught error → ${fr.catchBranch.errorVar}="${message}"`,
      });
      const catchList = fr.catchBranch.children;
      state.stack.splice(i);
      if (catchList.length > 0) {
        state.stack.push({ list: catchList, index: 0 });
      }
      return true;
    }
  }
  state.trace.push({
    step: ++state.stepCount,
    blockId: block.id,
    label: block.label,
    type: block.type,
    status: 'error',
    detail: message,
  });
  return false;
}

export function createRunner(
  blocks: FlowBlock[],
  initialVars: Record<string, string> = {}
): RunnerState {
  return {
    stack: [{ list: blocks, index: 0 }],
    vars: { ...initialVars },
    outputs: [],
    notifications: [],
    trace: [],
    stepCount: 0,
    stopped: false,
  };
}

const MAX_STEPS = 250;

export function runUntilPauseOrEnd(state: RunnerState, maxStepsThisCall = MAX_STEPS): RunResult {
  let executedThisCall = 0;
  let lastBlockId: string | null = null;
  while (state.stack.length > 0 && !state.stopped) {
    if (executedThisCall >= maxStepsThisCall) {
      return {
        status: 'stepped',
        vars: { ...state.vars },
        outputs: [...state.outputs],
        notifications: [...state.notifications],
        trace: [...state.trace],
        activeBlockId: lastBlockId,
      };
    }
    if (state.stepCount >= MAX_STEPS) {
      state.trace.push({
        step: ++state.stepCount,
        blockId: '__guard__',
        label: 'Safety Limit',
        type: 'guard',
        status: 'stopped',
        detail: `Stopped after ${MAX_STEPS} steps to prevent infinite loop`,
      });
      state.stopped = true;
      break;
    }

    const frame = state.stack[state.stack.length - 1];
    if (frame.index >= frame.list.length) {
      if (frame.loop) {
        const lp = frame.loop;
        if (lp.kind === 'repeat' && lp.remaining > 0) {
          lp.remaining -= 1;
          lp.current += 1;
          frame.index = 0;
          frame.list = lp.body;
          state.vars[lp.indexVar] = String(lp.current);
          continue;
        }
        if (lp.kind === 'while' && lp.current < lp.maxIter) {
          const stillTrue = evalCondition(lp.left, lp.op, lp.right, state.vars);
          if (stillTrue) {
            lp.current += 1;
            frame.index = 0;
            frame.list = lp.body;
            continue;
          }
        }
        if (lp.kind === 'foreach' && lp.pos + 1 < lp.items.length) {
          lp.pos += 1;
          frame.index = 0;
          frame.list = lp.body;
          state.vars[lp.itemVar] = lp.items[lp.pos];
          state.vars[lp.indexVar] = String(lp.pos + 1);
          continue;
        }
      }
      state.stack.pop();
      continue;
    }

    const block = frame.list[frame.index];
    frame.index += 1;
    lastBlockId = block.id;
    executedThisCall += 1;

    if (block.muted) {
      state.trace.push({
        step: ++state.stepCount,
        blockId: block.id,
        label: block.label,
        type: block.type,
        status: 'skipped',
        detail: block.note ? `Muted — ${block.note}` : 'Muted (skipped)',
      });
      continue;
    }

    const c = block.config || {};
    switch (block.type) {
      case 'user_input': {
        const varName = (c.varName || 'input').trim();
        const prompt = interpolateVars(c.prompt || 'Enter value', state.vars);
        const def = interpolateVars(c.defaultValue || '', state.vars);
        const nestedAfterInput = getNestedChildrenOfRegularBlock(block);
        if (nestedAfterInput.length > 0) {
          state.stack.push({ list: nestedAfterInput, index: 0 });
        }
        return {
          status: 'paused_input',
          vars: { ...state.vars },
          outputs: [...state.outputs],
          notifications: [...state.notifications],
          trace: [...state.trace],
          pendingInput: {
            kind: 'input',
            blockId: block.id,
            label: block.label,
            prompt,
            varName,
            inputType: c.inputType || 'text',
            defaultValue: def,
          },
        };
      }

      case 'confirm_dialog': {
        const title = interpolateVars(c.title || 'Confirm', state.vars);
        const message = interpolateVars(c.message || 'Continue?', state.vars);
        return {
          status: 'paused_confirm',
          vars: { ...state.vars },
          outputs: [...state.outputs],
          notifications: [...state.notifications],
          trace: [...state.trace],
          pendingConfirm: {
            kind: 'confirm',
            blockId: block.id,
            label: block.label,
            title,
            message,
            yesChildren: block.branches?.[0]?.children || [],
            noChildren: block.branches?.[1]?.children || [],
          },
        };
      }

      case 'set_variable': {
        const k = (c.varName || 'var').trim();
        const v = interpolateVars(c.value ?? '', state.vars);
        state.vars[k] = v;
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${k} = "${v}"`,
        });
        break;
      }

      case 'math_calc': {
        const k = (c.saveAs || 'result').trim();
        const v = computeMath(c.left || '0', c.op || '+', c.right || '0', state.vars);
        state.vars[k] = v;
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${k} = ${v}`,
        });
        break;
      }

      case 'advanced_math': {
        const k = (c.saveAs || 'rounded').trim();
        const v = computeAdvancedMath(c.mathFn || 'round', c.value || '0', c.extra || '', state.vars);
        state.vars[k] = v;
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${k} = ${c.mathFn || 'round'}(…) → ${v}`,
        });
        break;
      }

      case 'format_text': {
        const k = (c.saveAs || 'formatted').trim();
        const src = interpolateVars(c.text || '', state.vars);
        const mode = c.mode || 'trim';
        const out =
          mode === 'upper'
            ? src.toUpperCase()
            : mode === 'lower'
              ? src.toLowerCase()
              : mode === 'length'
                ? String(src.length)
                : src.trim();
        state.vars[k] = out;
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${k} = "${out}"`,
        });
        break;
      }

      case 'string_ops': {
        const k = (c.saveAs || 'result').trim();
        const src = interpolateVars(c.text || '', state.vars);
        const a1 = interpolateVars(c.arg1 || '', state.vars);
        const a2 = interpolateVars(c.arg2 || '', state.vars);
        const out = computeStringOp(c.textFn || 'replace', src, a1, a2);
        state.vars[k] = out;
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${k} = "${out}"`,
        });
        break;
      }

      case 'int_ops': {
        const k = (c.saveAs || 'numResult').trim();
        const src = interpolateVars(c.value || '0', state.vars);
        const a1 = interpolateVars(c.arg1 || '', state.vars);
        const a2 = interpolateVars(c.arg2 || '', state.vars);
        const out = computeIntOp(c.intFn || 'to_int', src, a1, a2);
        state.vars[k] = out;
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${k} = ${c.intFn || 'to_int'}(…) → ${out}`,
        });
        break;
      }

      case 'list_append': {
        const k = (c.listVar || 'items').trim();
        const item = interpolateVars(c.item || '', state.vars);
        const cur = state.vars[k]
          ? state.vars[k].split(',').map((s) => s.trim()).filter(Boolean)
          : [];
        if (item) cur.push(item);
        state.vars[k] = cur.join(', ');
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${k} = [${state.vars[k]}]`,
        });
        break;
      }

      case 'list_ops': {
        const listKey = (c.listVar || 'items').trim();
        const saveKey = (c.saveAs || 'listResult').trim();
        const rawList = listKey.includes('{{')
          ? interpolateVars(listKey, state.vars)
          : state.vars[listKey] || '';
        const items = rawList
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        const out = computeListOp(
          c.listFn || 'length',
          items,
          interpolateVars(c.arg1 || '', state.vars),
          interpolateVars(c.arg2 || '', state.vars)
        );
        state.vars[saveKey] = out;
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${saveKey} = ${out}`,
        });
        break;
      }

      case 'transform_json': {
        const k = (c.saveAs || 'payload').trim();
        const out = interpolateVars(c.template || '{}', state.vars);
        state.vars[k] = out;
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${k} = ${out}`,
        });
        break;
      }

      case 'json_ops': {
        const k = (c.saveAs || 'jsonResult').trim();
        const src = interpolateVars(c.source || '{}', state.vars);
        const a1 = interpolateVars(c.arg1 || '', state.vars);
        const a2 = interpolateVars(c.arg2 || '', state.vars);
        const out = computeJsonOp(c.jsonFn || 'get_path', src, a1, a2);
        state.vars[k] = out;
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${k} = ${out}`,
        });
        break;
      }

      case 'boolean_ops': {
        const k = (c.saveAs || 'boolResult').trim();
        const val = interpolateVars(c.value || '', state.vars);
        const a1 = interpolateVars(c.arg1 || '', state.vars);
        const out = computeBooleanOp(c.boolFn || 'toggle', val, a1);
        state.vars[k] = out;
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${k} = ${out}`,
        });
        break;
      }

      case 'type_convert': {
        const k = (c.saveAs || 'converted').trim();
        const val = interpolateVars(c.value || '', state.vars);
        const fb = interpolateVars(c.fallback || '', state.vars);
        const out = computeTypeConvert(c.convertTo || 'to_string', val, fb);
        state.vars[k] = out;
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${k} = "${out}" (${c.convertTo || 'to_string'})`,
        });
        break;
      }

      case 'regex_extract': {
        const k = (c.saveAs || 'match').trim();
        const text = interpolateVars(c.text || '', state.vars);
        const pat = interpolateVars(c.pattern || '', state.vars);
        try {
          const re = new RegExp(pat, 'i');
          const m = re.exec(text);
          const out = m ? (m[1] !== undefined ? m[1] : m[0]) : '';
          state.vars[k] = out;
          state.trace.push({
            step: ++state.stepCount,
            blockId: block.id,
            label: block.label,
            type: block.type,
            status: 'ok',
            detail: `${k} = "${out}"`,
          });
        } catch (err) {
          triggerError(state, block, `Invalid regex: ${(err as Error).message}`);
        }
        break;
      }

      case 'date_calc': {
        const k = (c.saveAs || 'dueDate').trim();
        const base = interpolateVars(c.dateValue || '', state.vars);
        const amt = interpolateVars(c.amount || '0', state.vars);
        const out = computeDateCalc(base, amt, c.dateUnit || 'days');
        state.vars[k] = out;
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${k} = ${out}`,
        });
        break;
      }

      case 'map_lookup': {
        const k = (c.saveAs || 'found').trim();
        const src = interpolateVars(c.source || '{}', state.vars).trim();
        const lookupKey = interpolateVars(c.key || '', state.vars).trim();
        const fallback = interpolateVars(c.fallback || '', state.vars);
        let found = fallback;
        try {
          const obj = JSON.parse(src);
          if (obj && typeof obj === 'object' && lookupKey in obj) {
            const val = (obj as Record<string, unknown>)[lookupKey];
            found = typeof val === 'object' ? JSON.stringify(val) : String(val ?? fallback);
          }
        } catch {
          // Support simple comma/newline key=value pairs
          const pairs = src.split(/[,\n]+/).map((p) => p.trim());
          for (const p of pairs) {
            const idx = p.indexOf('=');
            if (idx > 0 && p.slice(0, idx).trim() === lookupKey) {
              found = p.slice(idx + 1).trim();
              break;
            }
          }
        }
        state.vars[k] = found;
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${k} = "${found}"`,
        });
        break;
      }

      case 'compare': {
        const k = (c.saveAs || 'isValid').trim();
        const matched = evalCondition(c.left || '', c.op || '==', c.right || '', state.vars);
        state.vars[k] = String(matched);
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${k} = ${matched}`,
        });
        break;
      }

      case 'multi_condition': {
        const k = (c.saveAs || 'passed').trim();
        const a = evalCondition(c.left || '', c.op || '==', c.right || '', state.vars);
        const b = evalCondition(c.left2 || '', c.op2 || '==', c.right2 || '', state.vars);
        const logic = (c.logicOp || 'AND').toUpperCase();
        const res = logic === 'OR' ? a || b : logic === 'XOR' ? a !== b : a && b;
        state.vars[k] = String(res);
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${k} = (${a} ${logic} ${b}) → ${res}`,
        });
        break;
      }

      case 'if_else': {
        const ok = evalCondition(c.left || '', c.op || '==', c.right || '', state.vars);
        const branch = block.branches?.[ok ? 0 : 1];
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'branch',
          detail: `${ok ? 'TRUE' : 'FALSE'} → ${branch?.label || (ok ? 'If true' : 'Else')}`,
        });
        if (branch && branch.children.length > 0) {
          state.stack.push({ list: branch.children, index: 0 });
        }
        break;
      }

      case 'choice_branch': {
        const val = interpolateVars(c.value || '', state.vars).trim().toLowerCase();
        const branches = block.branches || [];
        const matched =
          branches.find((b) => b.label.trim().toLowerCase() === val) ||
          branches.find(
            (b) =>
              b.label.trim().toLowerCase() === 'other' ||
              b.label.trim().toLowerCase() === 'default'
          );
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'branch',
          detail: `"${val}" → ${matched ? matched.label : 'no matching branch'}`,
        });
        if (matched && matched.children.length > 0) {
          state.stack.push({ list: matched.children, index: 0 });
        }
        break;
      }

      case 'repeat_loop': {
        const rawCount = Number(interpolateVars(c.count || '1', state.vars));
        const total = Math.max(0, Math.min(25, Number.isFinite(rawCount) ? Math.floor(rawCount) : 1));
        const indexVar = (c.indexVar || 'i').trim();
        const body = block.branches?.[0]?.children || [];
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'branch',
          detail: `Looping ${total}× (var: ${indexVar})`,
        });
        if (total > 0 && body.length > 0) {
          state.vars[indexVar] = '1';
          state.stack.push({
            list: body,
            index: 0,
            loop: { kind: 'repeat', remaining: total - 1, current: 1, total, indexVar, body },
          });
        }
        break;
      }

      case 'while_loop': {
        const maxRaw = Number(interpolateVars(c.maxIter || '10', state.vars));
        const maxIter = Math.max(1, Math.min(25, Number.isFinite(maxRaw) ? Math.floor(maxRaw) : 10));
        const body = block.branches?.[0]?.children || [];
        const ok = evalCondition(c.left || '', c.op || '<', c.right || '', state.vars);
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'branch',
          detail: ok ? `While true (max ${maxIter}×)` : 'Condition false — skipped loop',
        });
        if (ok && body.length > 0) {
          state.stack.push({
            list: body,
            index: 0,
            loop: {
              kind: 'while',
              left: c.left || '',
              op: c.op || '<',
              right: c.right || '',
              current: 1,
              maxIter,
              body,
            },
          });
        }
        break;
      }

      case 'for_each': {
        const listRaw = interpolateVars(c.listVar || '', state.vars);
        const items = listRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 25);
        const itemVar = (c.itemVar || 'item').trim();
        const indexVar = (c.indexVar || 'idx').trim();
        const body = block.branches?.[0]?.children || [];
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'branch',
          detail: `Iterating ${items.length} item(s)`,
        });
        if (items.length > 0 && body.length > 0) {
          state.vars[itemVar] = items[0];
          state.vars[indexVar] = '1';
          state.stack.push({
            list: body,
            index: 0,
            loop: { kind: 'foreach', items, pos: 0, itemVar, indexVar, body },
          });
        }
        break;
      }

      case 'try_catch': {
        const tryChildren = block.branches?.[0]?.children || [];
        const catchChildren = block.branches?.[1]?.children || [];
        const errorVar = (c.errorVar || 'error').trim();
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'branch',
          detail: `Entering Try block (catch → ${errorVar})`,
        });
        if (tryChildren.length > 0) {
          state.stack.push({
            list: tryChildren,
            index: 0,
            catchBranch: { errorVar, children: catchChildren },
          });
        }
        break;
      }

      case 'break_continue': {
        const action = (c.loopAction || 'break') === 'continue' ? 'continue' : 'break';
        let loopIdx = -1;
        for (let i = state.stack.length - 1; i >= 0; i -= 1) {
          if (state.stack[i].loop) {
            loopIdx = i;
            break;
          }
        }
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'branch',
          detail:
            loopIdx === -1
              ? `${action} (no active loop — ignored)`
              : action === 'break'
                ? 'Exited loop early (Break)'
                : 'Skipped to next iteration (Continue)',
        });
        if (loopIdx !== -1) {
          if (action === 'break') {
            state.stack.splice(loopIdx);
          } else {
            state.stack.splice(loopIdx + 1);
            state.stack[loopIdx].index = state.stack[loopIdx].list.length;
          }
        }
        break;
      }

      case 'return_value': {
        const name = (c.resultName || 'result').trim();
        const val = interpolateVars(c.value ?? '', state.vars);
        state.vars[name] = val;
        state.outputs.push(`Returned ${name}: ${val}`);
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'stopped',
          detail: `${name} = "${val}"`,
        });
        state.stopped = true;
        break;
      }

      case 'stop_flow': {
        const reason = interpolateVars(c.reason || 'Stopped', state.vars);
        state.outputs.push(`Stopped: ${reason}`);
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'stopped',
          detail: reason,
        });
        state.stopped = true;
        break;
      }

      case 'notification': {
        const title = interpolateVars(c.title || 'Notification', state.vars);
        const msg = interpolateVars(c.message || '', state.vars);
        state.notifications.push({
          title,
          message: msg,
          targetLibraryId: interpolateVars(c.targetLibraryId || '', state.vars) || undefined,
          targetRecordId: interpolateVars(c.targetRecordId || '', state.vars) || undefined,
          targetScreen: interpolateVars(c.targetScreen || '', state.vars) || undefined,
        });
        state.outputs.push(`🔔 ${title}: ${msg}`);
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${title}: ${msg}`,
        });
        break;
      }

      case 'show_message': {
        const msg = interpolateVars(c.message || '', state.vars);
        state.outputs.push(msg);
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: msg,
        });
        break;
      }

      case 'copy_clipboard': {
        const txt = interpolateVars(c.text || '', state.vars);
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(txt).catch(() => undefined);
        }
        state.outputs.push(`Copied: ${txt}`);
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: txt,
        });
        break;
      }

      case 'emit_event': {
        const name = interpolateVars(c.eventName || 'custom_event', state.vars);
        const payload = interpolateVars(c.payload || '', state.vars);
        state.outputs.push(`⚡ Event emitted: ${name}${payload ? ` (${payload})` : ''}`);
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${name}${payload ? ` → ${payload}` : ''}`,
        });
        break;
      }

      case 'db_create_record': {
        const lib = c.libraryName || c.libraryId || 'library';
        const vals = interpolateVars(c.fieldValues || '{}', state.vars);
        const k = (c.saveAs || 'createdId').trim();
        const mockId = `dry_${Math.floor(1000 + Math.random() * 9000)}`;
        state.vars[k] = mockId;
        state.outputs.push(`[Dry Run] Create record in ${lib}: ${vals}`);
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${lib} → ${k}="${mockId}"`,
        });
        break;
      }

      case 'db_update_record': {
        const lib = c.libraryName || c.libraryId || 'library';
        const recId = interpolateVars(c.recordId || '{{event.recordId}}', state.vars);
        const field = c.fieldLabel || c.fieldKey || 'field';
        const val = interpolateVars(c.value ?? '', state.vars);
        state.outputs.push(`[Dry Run] Update ${lib} [${recId || 'record'}].${field} = "${val}"`);
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${field} = "${val}"`,
        });
        break;
      }

      case 'db_delete_record': {
        const lib = c.libraryName || c.libraryId || 'library';
        const recId = interpolateVars(c.recordId || '{{event.recordId}}', state.vars);
        state.outputs.push(`[Dry Run] Move ${lib} [${recId || 'record'}] to Recycle Bin`);
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `Trash ${recId || 'record'}`,
        });
        break;
      }

      case 'db_find_records': {
        const lib = c.libraryName || c.libraryId || 'library';
        const countVar = (c.saveAs || 'foundCount').trim();
        const idVar = (c.firstIdVar || 'foundId').trim();
        state.vars[countVar] = '0';
        state.vars[idVar] = '';
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `Dry-run query on ${lib} → ${countVar}`,
        });
        break;
      }

      case 'call_workflow': {
        const targetName = c.targetWorkflowName || c.targetWorkflowId || 'workflow';
        const saveAs = (c.saveAs || 'subResult').trim();
        state.vars[saveAs] = `simulated:${targetName}`;
        state.outputs.push(`↪ Called sub-flow "${targetName}"`);
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `Sub-flow "${targetName}" → ${saveAs}`,
        });
        break;
      }

      case 'open_screen': {
        const screen = interpolateVars(c.screen || 'Home', state.vars);
        const params = interpolateVars(c.params || '', state.vars);
        state.outputs.push(`→ Open screen: ${screen}${params ? ` (${params})` : ''}`);
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: screen,
        });
        break;
      }

      case 'http_request': {
        const method = (c.method || 'GET').toUpperCase();
        const url = interpolateVars(c.url || '', state.vars);
        const saveAs = (c.saveAs || 'response').trim();
        state.vars[saveAs] = `200 OK (simulated ${method})`;
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${method} ${url} → preview 200 OK`,
        });
        break;
      }

      case 'share': {
        const title = interpolateVars(c.title || 'Share', state.vars);
        const text = interpolateVars(c.text || '', state.vars);
        state.outputs.push(`↗ Shared "${title}": ${text}`);
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${title}: ${text}`,
        });
        break;
      }

      case 'log_event': {
        const ev = interpolateVars(c.event || 'event', state.vars);
        const detail = interpolateVars(c.detail || '', state.vars);
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${ev}${detail ? ` (${detail})` : ''}`,
        });
        break;
      }

      case 'delay': {
        const d = interpolateVars(c.duration || '1', state.vars);
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `Simulated wait: ${d} ${c.unit || 'seconds'}`,
        });
        break;
      }

      case 'generate_id': {
        const prefix = interpolateVars(c.prefix || 'ID', state.vars);
        const k = (c.saveAs || 'refId').trim();
        const code = `${prefix}-${Math.floor(1000 + Math.random() * 9000)}`;
        state.vars[k] = code;
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${k} = ${code}`,
        });
        break;
      }

      case 'timestamp': {
        const k = (c.saveAs || 'today').trim();
        const now = new Date();
        const val =
          c.format === 'time'
            ? now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            : c.format === 'datetime'
              ? now.toLocaleString()
              : now.toISOString().slice(0, 10);
        state.vars[k] = val;
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${k} = ${val}`,
        });
        break;
      }

      case 'random_value': {
        const k = (c.saveAs || 'rand').trim();
        const min = Number(interpolateVars(c.min || '1', state.vars)) || 0;
        const max = Number(interpolateVars(c.max || '100', state.vars)) || 100;
        const val = String(Math.floor(min + Math.random() * (Math.max(min, max) - min + 1)));
        state.vars[k] = val;
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${k} = ${val}`,
        });
        break;
      }

      case 'hash_encode': {
        const k = (c.saveAs || 'encoded').trim();
        const text = interpolateVars(c.text || '', state.vars);
        const mode = c.encodeMode || 'base64_encode';
        let out = text;
        try {
          if (mode === 'base64_encode') out = btoa(unescape(encodeURIComponent(text)));
          else if (mode === 'base64_decode') out = decodeURIComponent(escape(atob(text)));
          else if (mode === 'url_encode') out = encodeURIComponent(text);
          else if (mode === 'url_decode') out = decodeURIComponent(text);
          else if (mode === 'json_escape') out = JSON.stringify(text);
        } catch {
          triggerError(state, block, `Failed ${mode} transform`);
          break;
        }
        state.vars[k] = out;
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${k} = "${out}"`,
        });
        break;
      }

      case 'validate_value': {
        const k = (c.saveAs || 'isValid').trim();
        const val = interpolateVars(c.value || '', state.vars);
        const extra = interpolateVars(c.extra || '', state.vars);
        const ok = validateValue(c.validateKind || 'email', val, extra);
        state.vars[k] = String(ok);
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: `${k} = ${ok} (${c.validateKind || 'email'})`,
        });
        break;
      }

      case 'comment_note': {
        state.trace.push({
          step: ++state.stepCount,
          blockId: block.id,
          label: block.label,
          type: block.type,
          status: 'ok',
          detail: c.text || '',
        });
        break;
      }
    }

    // Execute any blocks engulfed inside a regular/inline block
    if (
      !state.stopped &&
      !isSpecialBranchBlock(block.type) &&
      block.type !== 'stop_flow' &&
      block.type !== 'return_value' &&
      block.type !== 'break_continue'
    ) {
      const nested = getNestedChildrenOfRegularBlock(block);
      if (nested.length > 0) {
        state.stack.push({ list: nested, index: 0 });
      }
    }
  }

  return {
    status: state.stopped ? 'stopped' : 'done',
    vars: { ...state.vars },
    outputs: [...state.outputs],
    notifications: [...state.notifications],
    trace: [...state.trace],
    activeBlockId: null,
  };
}

export function stepRunnerOnce(state: RunnerState): RunResult {
  return runUntilPauseOrEnd(state, 1);
}

export function submitRunnerInput(
  state: RunnerState,
  prompt: PendingInputPrompt,
  value: string
): RunResult {
  state.vars[prompt.varName] = value;
  state.trace.push({
    step: ++state.stepCount,
    blockId: prompt.blockId,
    label: prompt.label,
    type: 'user_input',
    status: 'input',
    detail: `${prompt.varName} ← "${value}"`,
  });
  return runUntilPauseOrEnd(state);
}

export function submitRunnerConfirm(
  state: RunnerState,
  prompt: PendingConfirmPrompt,
  confirmed: boolean
): RunResult {
  state.trace.push({
    step: ++state.stepCount,
    blockId: prompt.blockId,
    label: prompt.label,
    type: 'confirm_dialog',
    status: 'branch',
    detail: confirmed ? 'User tapped Confirmed (Yes)' : 'User tapped Cancelled (No)',
  });
  const branch = confirmed ? prompt.yesChildren : prompt.noChildren;
  if (branch.length > 0) {
    state.stack.push({ list: branch, index: 0 });
  }
  return runUntilPauseOrEnd(state);
}
