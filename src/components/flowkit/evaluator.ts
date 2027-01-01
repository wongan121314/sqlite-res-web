/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { FlowBlock } from './types';

export interface TraceEntry {
  step: number;
  blockId: string;
  label: string;
  type: string;
  status: 'ok' | 'skipped' | 'branch' | 'input' | 'stopped';
  detail: string;
}

export interface PendingInputPrompt {
  blockId: string;
  label: string;
  prompt: string;
  varName: string;
  inputType: string;
  defaultValue: string;
}

export interface RunResult {
  status: 'done' | 'paused_input' | 'stopped';
  vars: Record<string, string>;
  outputs: string[];
  trace: TraceEntry[];
  pendingInput?: PendingInputPrompt;
}

interface ExecFrame {
  list: FlowBlock[];
  index: number;
  loop?: {
    remaining: number;
    current: number;
    total: number;
    indexVar: string;
    body: FlowBlock[];
  };
}

export interface RunnerState {
  stack: ExecFrame[];
  vars: Record<string, string>;
  outputs: string[];
  trace: TraceEntry[];
  stepCount: number;
  stopped: boolean;
}

export function interpolateVars(template: string, vars: Record<string, string>): string {
  return String(template ?? '').replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_, key: string) => {
    return key in vars ? vars[key] : '';
  });
}

function evalCondition(leftRaw: string, op: string, rightRaw: string, vars: Record<string, string>): boolean {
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
    case 'empty':
      return left === '';
    case 'not_empty':
      return left !== '';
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

export function createRunner(blocks: FlowBlock[]): RunnerState {
  return {
    stack: [{ list: blocks, index: 0 }],
    vars: {},
    outputs: [],
    trace: [],
    stepCount: 0,
    stopped: false,
  };
}

const MAX_STEPS = 200;

export function runUntilPauseOrEnd(state: RunnerState): RunResult {
  while (state.stack.length > 0 && !state.stopped) {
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
      if (frame.loop && frame.loop.remaining > 0) {
        frame.loop.remaining -= 1;
        frame.loop.current += 1;
        frame.index = 0;
        frame.list = frame.loop.body;
        state.vars[frame.loop.indexVar] = String(frame.loop.current);
        continue;
      }
      state.stack.pop();
      continue;
    }

    const block = frame.list[frame.index];
    frame.index += 1;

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
        return {
          status: 'paused_input',
          vars: { ...state.vars },
          outputs: [...state.outputs],
          trace: [...state.trace],
          pendingInput: {
            blockId: block.id,
            label: block.label,
            prompt,
            varName,
            inputType: c.inputType || 'text',
            defaultValue: def,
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

      case 'list_append': {
        const k = (c.listVar || 'items').trim();
        const item = interpolateVars(c.item || '', state.vars);
        const cur = state.vars[k] ? state.vars[k].split(',').map((s) => s.trim()).filter(Boolean) : [];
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
          branches.find((b) => b.label.trim().toLowerCase() === 'other' || b.label.trim().toLowerCase() === 'default');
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
            loop: { remaining: total - 1, current: 1, total, indexVar, body },
          });
        }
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
  }

  return {
    status: state.stopped ? 'stopped' : 'done',
    vars: { ...state.vars },
    outputs: [...state.outputs],
    trace: [...state.trace],
  };
}

export function submitRunnerInput(state: RunnerState, prompt: PendingInputPrompt, value: string): RunResult {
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
