/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { SnippetLine, SnippetToken } from './snippetTypes';
import { serializeSnippetToCode } from './snippetTree';

export interface RunnerOutputEntry {
  id: string;
  level: 'log' | 'info' | 'warn' | 'error' | 'input';
  text: string;
}

export interface RunnerTraceEntry {
  step: number;
  lineId: string;
  summary: string;
}

interface ExecFrame {
  lines: SnippetLine[];
  index: number;
  kind: 'root' | 'if_body' | 'loop_for' | 'loop_while' | 'func';
  lastIfMatched: boolean;
  loopCondTokens?: SnippetToken[];
  loopRemaining?: number;
}

export interface SnippetRunnerState {
  status: 'idle' | 'running' | 'waiting_input' | 'done' | 'error';
  activeLineId: string | null;
  vars: Record<string, unknown>;
  outputs: RunnerOutputEntry[];
  trace: RunnerTraceEntry[];
  steps: number;
  errorMessage: string | null;
  pendingInput: {
    prompt: string;
    targetVar: string | null;
  } | null;
  frames: ExecFrame[];
  functions: Record<string, SnippetLine>;
}

const MAX_STEPS = 400;

let outSeq = 1;
function makeOut(level: RunnerOutputEntry['level'], text: string): RunnerOutputEntry {
  outSeq += 1;
  return { id: `out_${outSeq}_${Date.now().toString(36)}`, level, text };
}

function collectFunctions(lines: SnippetLine[], map: Record<string, SnippetLine>) {
  for (const ln of lines) {
    if (ln.kind === 'control' && ln.keyword === 'function' && ln.target) {
      map[ln.target.trim()] = ln;
    }
    if (ln.body) collectFunctions(ln.body, map);
  }
}

export function createRunnerState(lines: SnippetLine[]): SnippetRunnerState {
  const functions: Record<string, SnippetLine> = {};
  collectFunctions(lines, functions);
  return {
    status: lines.length === 0 ? 'done' : 'idle',
    activeLineId: lines[0]?.id ?? null,
    vars: {},
    outputs: [],
    trace: [],
    steps: 0,
    errorMessage: null,
    pendingInput: null,
    frames: [
      {
        lines,
        index: 0,
        kind: 'root',
        lastIfMatched: false,
      },
    ],
    functions,
  };
}

function toNumberSafe(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const n = Number(String(v ?? '').trim());
  return Number.isFinite(n) ? n : 0;
}

function formatValue(v: unknown): string {
  if (v === null) return 'null';
  if (v === undefined) return 'undefined';
  if (typeof v === 'object') {
    try {
      return JSON.stringify(v);
    } catch {
      return String(v);
    }
  }
  return String(v);
}

function unquote(s: string): string {
  const t = s.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return t.slice(1, -1);
  }
  return t;
}

function applyBinaryOp(op: string, a: unknown, b: unknown): unknown {
  switch (op) {
    case '+':
      if (typeof a === 'string' || typeof b === 'string') return String(a ?? '') + String(b ?? '');
      return toNumberSafe(a) + toNumberSafe(b);
    case '-':
      return toNumberSafe(a) - toNumberSafe(b);
    case '*':
      return toNumberSafe(a) * toNumberSafe(b);
    case '/': {
      const denom = toNumberSafe(b);
      return denom === 0 ? 0 : toNumberSafe(a) / denom;
    }
    case '%': {
      const denom = toNumberSafe(b);
      return denom === 0 ? 0 : toNumberSafe(a) % denom;
    }
    case '**':
    case '^':
      return Math.pow(toNumberSafe(a), toNumberSafe(b));
    case '==':
      // eslint-disable-next-line eqeqeq
      return a == b;
    case '===':
      return a === b;
    case '!=':
      // eslint-disable-next-line eqeqeq
      return a != b;
    case '!==':
      return a !== b;
    case '>':
      return toNumberSafe(a) > toNumberSafe(b);
    case '>=':
      return toNumberSafe(a) >= toNumberSafe(b);
    case '<':
      return toNumberSafe(a) < toNumberSafe(b);
    case '<=':
      return toNumberSafe(a) <= toNumberSafe(b);
    case '&&':
      return Boolean(a) && Boolean(b);
    case '||':
      return Boolean(a) || Boolean(b);
    case '??':
      return a !== null && a !== undefined ? a : b;
    default:
      return b;
  }
}

/* -------------------------------------------------------------------------- */
/* Safe Shunting-Yard Raw Expression Evaluator (NO eval / new Function)       */
/* -------------------------------------------------------------------------- */

const PRECEDENCE: Record<string, number> = {
  '||': 1,
  '??': 1,
  '&&': 2,
  '==': 3,
  '===': 3,
  '!=': 3,
  '!==': 3,
  '<': 4,
  '<=': 4,
  '>': 4,
  '>=': 4,
  '+': 5,
  '-': 5,
  '*': 6,
  '/': 6,
  '%': 6,
  '**': 7,
  '^': 7,
  '!': 8,
};

function tokenizeRawExpr(expr: string): string[] {
  const tokens: string[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const q = ch;
      let s = q;
      i += 1;
      while (i < expr.length) {
        s += expr[i];
        if (expr[i] === q && expr[i - 1] !== '\\') {
          i += 1;
          break;
        }
        i += 1;
      }
      tokens.push(s);
      continue;
    }
    const three = expr.slice(i, i + 3);
    if (three === '===' || three === '!==') {
      tokens.push(three);
      i += 3;
      continue;
    }
    const two = expr.slice(i, i + 2);
    if (['==', '!=', '<=', '>=', '&&', '||', '??', '**'].includes(two)) {
      tokens.push(two);
      i += 2;
      continue;
    }
    if ('+-*/%^!()'.includes(ch)) {
      tokens.push(ch);
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let num = '';
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        num += expr[i];
        i += 1;
      }
      tokens.push(num);
      continue;
    }
    let ident = '';
    while (i < expr.length && /[a-zA-Z0-9_.$]/.test(expr[i])) {
      ident += expr[i];
      i += 1;
    }
    if (ident) {
      tokens.push(ident);
    } else {
      i += 1;
    }
  }
  return tokens;
}

function resolveIdentifier(name: string, vars: Record<string, unknown>): unknown {
  if (name === 'true') return true;
  if (name === 'false') return false;
  if (name === 'null') return null;
  if (name === 'undefined') return undefined;
  if (name === 'PI' || name === 'Math.PI') return Math.PI;
  if (name in vars) return vars[name];
  if (name.startsWith('Math.')) {
    const key = name.slice(5);
    if (key === 'E') return Math.E;
  }
  if (name.startsWith('record.')) {
    if (name === 'record.id') return vars.__recordId ?? 'rec_preview';
    if (name === 'record.title') return vars.__recordTitle ?? 'Sample Record';
  }
  return undefined;
}

function evalRawShuntingYard(expr: string, vars: Record<string, unknown>): unknown {
  const rawTokens = tokenizeRawExpr(expr.trim());
  if (rawTokens.length === 0) return undefined;

  const output: Array<{ type: 'val'; val: unknown } | { type: 'op'; op: string }> = [];
  const ops: string[] = [];

  for (const tk of rawTokens) {
    if ((tk.startsWith('"') && tk.endsWith('"')) || (tk.startsWith("'") && tk.endsWith("'"))) {
      output.push({ type: 'val', val: unquote(tk) });
    } else if (/^[0-9]+(\.[0-9]+)?$/.test(tk) || /^\.[0-9]+$/.test(tk)) {
      output.push({ type: 'val', val: Number(tk) });
    } else if (tk === '(') {
      ops.push(tk);
    } else if (tk === ')') {
      while (ops.length > 0 && ops[ops.length - 1] !== '(') {
        output.push({ type: 'op', op: ops.pop()! });
      }
      if (ops[ops.length - 1] === '(') ops.pop();
    } else if (tk in PRECEDENCE) {
      const prec = PRECEDENCE[tk];
      while (
        ops.length > 0 &&
        ops[ops.length - 1] !== '(' &&
        (PRECEDENCE[ops[ops.length - 1]] ?? 0) >= prec
      ) {
        output.push({ type: 'op', op: ops.pop()! });
      }
      ops.push(tk);
    } else {
      output.push({ type: 'val', val: resolveIdentifier(tk, vars) });
    }
  }
  while (ops.length > 0) {
    const op = ops.pop()!;
    if (op !== '(') output.push({ type: 'op', op });
  }

  const stack: unknown[] = [];
  for (const item of output) {
    if (item.type === 'val') {
      stack.push(item.val);
    } else if (item.op === '!') {
      const a = stack.pop();
      stack.push(!a);
    } else {
      const b = stack.pop();
      const a = stack.pop();
      stack.push(applyBinaryOp(item.op, a, b));
    }
  }
  return stack.length > 0 ? stack[stack.length - 1] : undefined;
}

function evalHelperCall(
  name: string,
  args: unknown[],
  vars: Record<string, unknown>,
  outputs: RunnerOutputEntry[]
): unknown {
  const a0 = args[0];
  const a1 = args[1];
  switch (name) {
    case 'print':
    case 'log':
      outputs.push(makeOut('log', args.map(formatValue).join(' ')));
      return a0;
    case 'showMessage':
    case 'toast':
    case 'notify':
      outputs.push(makeOut('info', `[${name}] ${args.map(formatValue).join(' ')}`));
      return a0;
    case 'length':
      if (Array.isArray(a0)) return a0.length;
      return String(a0 ?? '').length;
    case 'toNumber':
      return toNumberSafe(a0);
    case 'toString':
      return formatValue(a0);
    case 'toDecimal':
      return toNumberSafe(a0).toFixed(Math.max(0, Math.min(10, Math.floor(toNumberSafe(a1 ?? 2)))));
    case 'pow':
      return Math.pow(toNumberSafe(a0), toNumberSafe(a1 ?? 2));
    case 'sqrt':
      return Math.sqrt(Math.max(0, toNumberSafe(a0)));
    case 'upper':
      return String(a0 ?? '').toUpperCase();
    case 'lower':
      return String(a0 ?? '').toLowerCase();
    case 'trim':
      return String(a0 ?? '').trim();
    case 'getData':
      return vars[String(a0 ?? '')];
    case 'input':
      return vars.__lastInput ?? '';
    default:
      outputs.push(makeOut('info', `${name}(${args.map(formatValue).join(', ')})`));
      return undefined;
  }
}

function evalSdkMember(
  sdkObj: string | undefined,
  member: string,
  memberKind: string | undefined,
  args: unknown[],
  vars: Record<string, unknown>,
  outputs: RunnerOutputEntry[]
): unknown {
  if (sdkObj === 'Math') {
    if (memberKind === 'prop') {
      if (member === 'PI') return Math.PI;
      if (member === 'E') return Math.E;
      return undefined;
    }
    switch (member) {
      case 'round': return Math.round(toNumberSafe(args[0]));
      case 'floor': return Math.floor(toNumberSafe(args[0]));
      case 'ceil': return Math.ceil(toNumberSafe(args[0]));
      case 'abs': return Math.abs(toNumberSafe(args[0]));
      case 'max': return Math.max(toNumberSafe(args[0]), toNumberSafe(args[1]));
      case 'min': return Math.min(toNumberSafe(args[0]), toNumberSafe(args[1]));
      case 'pow': return Math.pow(toNumberSafe(args[0]), toNumberSafe(args[1]));
      case 'sqrt': return Math.sqrt(Math.max(0, toNumberSafe(args[0])));
      case 'random': return Math.random();
      default: return undefined;
    }
  }
  if (sdkObj === 'record') {
    if (member === 'id') return vars.__recordId ?? 'rec_preview';
    if (member === 'title') return vars.__recordTitle ?? 'Sample Record';
    if (member === 'get') return vars[`field_${String(args[0] ?? '')}`];
    if (member === 'set') {
      vars[`field_${String(args[0] ?? '')}`] = args[1];
      outputs.push(makeOut('info', `record.set(${formatValue(args[0])}, ${formatValue(args[1])})`));
      return args[1];
    }
    outputs.push(makeOut('info', `record.${member}(${args.map(formatValue).join(', ')})`));
    return true;
  }
  if (sdkObj === 'app') {
    if (member === 'now') return new Date().toISOString();
    outputs.push(makeOut('info', `app.${member}(${args.map(formatValue).join(', ')})`));
    return true;
  }
  if (sdkObj === 'event') {
    if (member === 'emit') {
      outputs.push(makeOut('info', `event.emit(${args.map(formatValue).join(', ')})`));
    } else {
      outputs.push(makeOut('info', `event.${member} registered`));
    }
    return true;
  }
  outputs.push(makeOut('info', `${sdkObj ? `${sdkObj}.` : ''}${member}(${args.map(formatValue).join(', ')})`));
  return undefined;
}

/** Evaluate a list of structured SnippetTokens via safe AST recursion + shunting-yard fallback. */
export function evalTokenList(
  tokens: SnippetToken[],
  vars: Record<string, unknown>,
  outputs: RunnerOutputEntry[]
): unknown {
  if (!tokens || tokens.length === 0) return undefined;

  // Single token fast path
  if (tokens.length === 1) {
    return evalSingleToken(tokens[0], vars, outputs);
  }

  // Handle flat binary operator sequences inserted side-by-side using shunting-yard precedence
  const filtered = tokens.filter((t) => t.kind !== 'comma');
  if (filtered.length === 0) return undefined;

  const vals: unknown[] = [];
  const ops: string[] = [];

  for (const t of filtered) {
    if (t.kind === 'binary' && (!t.args || (t.args[0].length === 0 && t.args[1].length === 0))) {
      const prec = PRECEDENCE[t.text] ?? 0;
      while (ops.length > 0 && (PRECEDENCE[ops[ops.length - 1]] ?? 0) >= prec) {
        const op = ops.pop()!;
        const b = vals.pop();
        const a = vals.pop();
        vals.push(applyBinaryOp(op, a, b));
      }
      ops.push(t.text);
    } else {
      vals.push(evalSingleToken(t, vars, outputs));
    }
  }
  while (ops.length > 0) {
    const op = ops.pop()!;
    const b = vals.pop();
    const a = vals.pop();
    vals.push(applyBinaryOp(op, a, b));
  }
  return vals[vals.length - 1];
}

function evalSingleToken(
  t: SnippetToken,
  vars: Record<string, unknown>,
  outputs: RunnerOutputEntry[]
): unknown {
  if (t.kind === 'string') return unquote(t.text);
  if (t.kind === 'number') return Number(t.text);
  if (t.kind === 'bool') return t.text === 'true';
  if (t.kind === 'null') return null;
  if (t.kind === 'const') return t.text === 'PI' ? Math.PI : resolveIdentifier(t.text, vars);
  if (t.kind === 'var') return vars[t.text];
  if (t.kind === 'raw') return evalRawShuntingYard(t.text, vars);
  if (t.kind === 'group') return evalTokenList(t.args?.[0] || [], vars, outputs);
  if (t.kind === 'binary') {
    if (['=', '+=', '-=', '*=', '/='].includes(t.text)) {
      const lhsName = t.args?.[0]?.[0]?.text;
      const rhsVal = evalTokenList(t.args?.[1] || [], vars, outputs);
      if (lhsName) {
        if (t.text === '=') vars[lhsName] = rhsVal;
        else if (t.text === '+=') vars[lhsName] = applyBinaryOp('+', vars[lhsName], rhsVal);
        else if (t.text === '-=') vars[lhsName] = applyBinaryOp('-', vars[lhsName], rhsVal);
        else if (t.text === '*=') vars[lhsName] = applyBinaryOp('*', vars[lhsName], rhsVal);
        else if (t.text === '/=') vars[lhsName] = applyBinaryOp('/', vars[lhsName], rhsVal);
      }
      return rhsVal;
    }
    const left = evalTokenList(t.args?.[0] || [], vars, outputs);
    const right = evalTokenList(t.args?.[1] || [], vars, outputs);
    return applyBinaryOp(t.text, left, right);
  }
  if (t.kind === 'unary') {
    const operandTokens = t.args?.[0] || [];
    if (t.text === '!') return !evalTokenList(operandTokens, vars, outputs);
    const varName = operandTokens[0]?.kind === 'var' || operandTokens[0]?.kind === 'raw' ? operandTokens[0].text : null;
    if (varName) {
      const cur = toNumberSafe(vars[varName]);
      const next = t.text === '++' ? cur + 1 : cur - 1;
      vars[varName] = next;
      return t.unary === 'postfix' ? cur : next;
    }
    const v = toNumberSafe(evalTokenList(operandTokens, vars, outputs));
    return t.text === '++' ? v + 1 : v - 1;
  }
  if (t.kind === 'ternary') {
    const cond = evalTokenList(t.args?.[0] || [], vars, outputs);
    return cond
      ? evalTokenList(t.args?.[1] || [], vars, outputs)
      : evalTokenList(t.args?.[2] || [], vars, outputs);
  }
  if (t.kind === 'call') {
    const evaluatedArgs = (t.args || []).map((a) => evalTokenList(a, vars, outputs));
    return evalHelperCall(t.text, evaluatedArgs, vars, outputs);
  }
  if (t.kind === 'sdk') {
    const evaluatedArgs = (t.args || []).map((a) => evalTokenList(a, vars, outputs));
    return evalSdkMember(t.sdkObj, t.text, t.memberKind, evaluatedArgs, vars, outputs);
  }
  return undefined;
}

export function provideRunnerInput(
  state: SnippetRunnerState,
  value: string
): SnippetRunnerState {
  if (state.status !== 'waiting_input' || !state.pendingInput) return state;
  const vars = { ...state.vars };
  const target = state.pendingInput.targetVar;
  if (target) vars[target] = value;
  vars.__lastInput = value;
  const outputs = [
    ...state.outputs,
    makeOut('input', `← ${target ? `${target} = ` : ''}${JSON.stringify(value)}`),
  ];
  return {
    ...state,
    status: 'running',
    vars,
    outputs,
    pendingInput: null,
  };
}

export function stepRunner(state: SnippetRunnerState): SnippetRunnerState {
  if (state.status === 'done' || state.status === 'error' || state.status === 'waiting_input') {
    return state;
  }
  if (state.steps >= MAX_STEPS) {
    return {
      ...state,
      status: 'error',
      errorMessage: `Safety step limit (${MAX_STEPS}) reached.`,
      outputs: [...state.outputs, makeOut('error', `Stopped after ${MAX_STEPS} steps.`)],
    };
  }

  const frames = state.frames.map((f) => ({ ...f }));
  const vars = { ...state.vars };
  const outputs = [...state.outputs];
  const trace = [...state.trace];
  let steps = state.steps;

  while (frames.length > 0) {
    const top = frames[frames.length - 1];
    if (top.index >= top.lines.length) {
      frames.pop();
      if (top.kind === 'loop_for' && typeof top.loopRemaining === 'number' && top.loopRemaining > 0) {
        frames.push({
          ...top,
          index: 0,
          loopRemaining: top.loopRemaining - 1,
          lastIfMatched: false,
        });
      } else if (top.kind === 'loop_while' && top.loopCondTokens) {
        const keepGoing = Boolean(evalTokenList(top.loopCondTokens, vars, outputs));
        if (keepGoing) {
          frames.push({ ...top, index: 0, lastIfMatched: false });
        }
      }
      continue;
    }

    const ln = top.lines[top.index];
    top.index += 1;

    if (ln.muted || ln.kind === 'comment') {
      continue;
    }

    steps += 1;
    const summary = serializeSnippetToCode([ln]).split('\n')[0];
    trace.push({ step: steps, lineId: ln.id, summary });

    try {
      if (ln.kind === 'declare') {
        const target = (ln.target || 'x').trim();
        vars[target] = ln.hasInit ? evalTokenList(ln.args?.[0] || [], vars, outputs) : undefined;
        top.lastIfMatched = false;
      } else if (ln.kind === 'assign') {
        const target = (ln.target || 'x').trim();
        vars[target] = evalTokenList(ln.args?.[0] || [], vars, outputs);
        top.lastIfMatched = false;
      } else if (ln.kind === 'input') {
        const promptVal = evalTokenList(ln.args?.[0] || [], vars, outputs);
        const promptText = promptVal !== undefined ? String(promptVal) : `Enter ${ln.target || 'value'}`;
        outputs.push(makeOut('info', `? ${promptText}`));
        return {
          ...state,
          status: 'waiting_input',
          activeLineId: ln.id,
          vars,
          outputs,
          trace,
          steps,
          pendingInput: { prompt: promptText, targetVar: ln.target || null },
          frames,
        };
      } else if (ln.kind === 'call') {
        const name = ln.callName || 'fn';
        const args = (ln.args || []).map((a) => evalTokenList(a, vars, outputs));
        if (state.functions[name]) {
          frames.push({
            lines: state.functions[name].body || [],
            index: 0,
            kind: 'func',
            lastIfMatched: false,
          });
        } else {
          evalHelperCall(name, args, vars, outputs);
        }
        top.lastIfMatched = false;
      } else if (ln.kind === 'sdk') {
        const args = (ln.args || []).map((a) => evalTokenList(a, vars, outputs));
        evalSdkMember(ln.sdkObj, ln.sdkMember || 'prop', ln.memberKind, args, vars, outputs);
        top.lastIfMatched = false;
      } else if (ln.kind === 'return') {
        const retVal = evalTokenList(ln.args?.[0] || [], vars, outputs);
        outputs.push(makeOut('info', `return → ${formatValue(retVal)}`));
        // Pop until exiting function or root
        let poppedFunc = false;
        while (frames.length > 0) {
          const f = frames.pop()!;
          if (f.kind === 'func') {
            poppedFunc = true;
            break;
          }
        }
        if (!poppedFunc) {
          return {
            ...state,
            status: 'done',
            activeLineId: null,
            vars,
            outputs,
            trace,
            steps,
            frames: [],
          };
        }
      } else if (ln.kind === 'break') {
        while (frames.length > 0) {
          const f = frames.pop()!;
          if (f.kind === 'loop_for' || f.kind === 'loop_while') break;
        }
      } else if (ln.kind === 'continue') {
        while (frames.length > 0) {
          const f = frames[frames.length - 1];
          if (f.kind === 'loop_for' || f.kind === 'loop_while') {
            f.index = f.lines.length;
            break;
          }
          frames.pop();
        }
      } else if (ln.kind === 'literal' || ln.kind === 'raw') {
        if (ln.text && !ln.text.trim().startsWith('//')) {
          evalRawShuntingYard(ln.text, vars);
        }
      } else if (ln.kind === 'control') {
        const kw = ln.keyword || 'if';
        if (kw === 'function') {
          if (ln.target) state.functions[ln.target.trim()] = ln;
          top.lastIfMatched = false;
        } else if (kw === 'if' || kw === 'when') {
          const matched = Boolean(evalTokenList(ln.args?.[0] || [], vars, outputs));
          top.lastIfMatched = matched;
          if (matched && ln.body && ln.body.length > 0) {
            frames.push({ lines: ln.body, index: 0, kind: 'if_body', lastIfMatched: false });
          }
        } else if (kw === 'else if') {
          if (!top.lastIfMatched) {
            const matched = Boolean(evalTokenList(ln.args?.[0] || [], vars, outputs));
            if (matched) {
              top.lastIfMatched = true;
              if (ln.body && ln.body.length > 0) {
                frames.push({ lines: ln.body, index: 0, kind: 'if_body', lastIfMatched: false });
              }
            }
          }
        } else if (kw === 'else') {
          if (!top.lastIfMatched) {
            top.lastIfMatched = true;
            if (ln.body && ln.body.length > 0) {
              frames.push({ lines: ln.body, index: 0, kind: 'if_body', lastIfMatched: false });
            }
          }
        } else if (kw === 'for') {
          const count = Math.max(0, Math.min(50, Math.floor(toNumberSafe(evalTokenList(ln.args?.[0] || [], vars, outputs) ?? 0))));
          top.lastIfMatched = false;
          if (count > 0 && ln.body && ln.body.length > 0) {
            frames.push({
              lines: ln.body,
              index: 0,
              kind: 'loop_for',
              lastIfMatched: false,
              loopRemaining: count - 1,
            });
          }
        } else if (kw === 'while') {
          const condTokens = ln.args?.[0] || [];
          const condOk = Boolean(evalTokenList(condTokens, vars, outputs));
          top.lastIfMatched = false;
          if (condOk && ln.body && ln.body.length > 0) {
            frames.push({
              lines: ln.body,
              index: 0,
              kind: 'loop_while',
              lastIfMatched: false,
              loopCondTokens: condTokens,
            });
          }
        }
      }
    } catch (err) {
      const msg = (err as Error).message || 'Execution error';
      return {
        ...state,
        status: 'error',
        activeLineId: ln.id,
        vars,
        outputs: [...outputs, makeOut('error', msg)],
        trace,
        steps,
        errorMessage: msg,
        frames,
      };
    }

    const nextTop = frames[frames.length - 1];
    const nextLine = nextTop && nextTop.index < nextTop.lines.length ? nextTop.lines[nextTop.index] : null;
    return {
      ...state,
      status: frames.length === 0 ? 'done' : 'running',
      activeLineId: nextLine?.id ?? null,
      vars,
      outputs,
      trace,
      steps,
      frames,
    };
  }

  return {
    ...state,
    status: 'done',
    activeLineId: null,
    vars,
    outputs,
    trace,
    steps,
    frames: [],
  };
}

export function runAllSteps(state: SnippetRunnerState): SnippetRunnerState {
  let cur = state.status === 'idle' ? { ...state, status: 'running' as const } : state;
  let guard = 0;
  while ((cur.status === 'running' || cur.status === 'idle') && guard < MAX_STEPS + 10) {
    cur = stepRunner(cur);
    guard += 1;
  }
  return cur;
}
