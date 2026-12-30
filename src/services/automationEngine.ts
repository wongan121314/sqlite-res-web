/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AutomationAction,
  AutomationActionType,
  AutomationCondition,
  AutomationConditionOp,
  AutomationDataType,
  AutomationDef,
  AutomationLogEntry,
  AutomationScope,
  AutomationStepTrace,
  AutomationTriggerType,
  CellValue,
  LibraryDef,
  RecordRow,
  uid,
} from '../types/database';

export const AUTOMATION_DATA_TYPES: Array<{ type: AutomationDataType; label: string }> = [
  { type: 'string', label: 'String / Text' },
  { type: 'number', label: 'Number / Decimal' },
  { type: 'integer', label: 'Integer' },
  { type: 'boolean', label: 'Boolean (true/false)' },
  { type: 'date', label: 'Date / ISO' },
  { type: 'list', label: 'List (comma / JSON array)' },
  { type: 'json', label: 'JSON Object' },
];

export const AUTOMATION_TRIGGER_META: Array<{
  type: AutomationTriggerType;
  label: string;
  description: string;
  scopes: AutomationScope[];
  needsField?: boolean;
  needsValue?: boolean;
  needsTime?: boolean;
  needsWeeklyDay?: boolean;
  needsInterval?: boolean;
}> = [
  {
    type: 'record_created',
    label: 'When a record is created',
    description: 'Runs automatically after a new entry is saved.',
    scopes: ['global', 'library'],
  },
  {
    type: 'record_updated',
    label: 'When a record is updated',
    description: 'Runs whenever an existing entry is edited and saved.',
    scopes: ['global', 'library'],
  },
  {
    type: 'record_deleted',
    label: 'When a record is deleted',
    description: 'Runs after an entry is moved to the recycle bin.',
    scopes: ['global', 'library'],
  },
  {
    type: 'field_changed',
    label: 'When a field value changes',
    description: 'Runs when the selected field is modified on save or inline edit.',
    scopes: ['field', 'library'],
    needsField: true,
  },
  {
    type: 'field_equals',
    label: 'When a field equals a value',
    description: 'Runs when the selected field is set to a matching value.',
    scopes: ['field', 'library'],
    needsField: true,
    needsValue: true,
  },
  {
    type: 'status_reached',
    label: 'When status reaches stage',
    description: 'Runs when a status/select field reaches a specific stage (e.g. Done).',
    scopes: ['field', 'library'],
    needsField: true,
    needsValue: true,
  },
  {
    type: 'manual_macro',
    label: 'Manual macro (Run on demand)',
    description: 'Trigger anytime with the Run button (supports Inputs/Outputs) or via AI Assistant.',
    scopes: ['global', 'library'],
  },
  {
    type: 'app_opened',
    label: 'When Fieldbase opens',
    description: 'Runs once per session when the workspace loads.',
    scopes: ['global'],
  },
  {
    type: 'scheduled_daily',
    label: 'Daily schedule',
    description: 'Runs once per day at or after the chosen time when open.',
    scopes: ['global', 'library'],
    needsTime: true,
  },
  {
    type: 'scheduled_weekly',
    label: 'Weekly schedule',
    description: 'Runs once per week on the chosen day & time when open.',
    scopes: ['global', 'library'],
    needsTime: true,
    needsWeeklyDay: true,
  },
  {
    type: 'scheduled_interval',
    label: 'Repeating interval (while open)',
    description: 'Runs every N minutes while Fieldbase is open.',
    scopes: ['global', 'library'],
    needsInterval: true,
  },
];

export const AUTOMATION_CONDITION_OPS: Array<{
  op: AutomationConditionOp;
  label: string;
  needsValue: boolean;
}> = [
  { op: 'eq', label: 'equals (=)', needsValue: true },
  { op: 'neq', label: 'does not equal (!=)', needsValue: true },
  { op: 'contains', label: 'contains', needsValue: true },
  { op: 'not_contains', label: 'does not contain', needsValue: true },
  { op: 'starts_with', label: 'starts with', needsValue: true },
  { op: 'ends_with', label: 'ends with', needsValue: true },
  { op: 'regex', label: 'matches regex', needsValue: true },
  { op: 'in_list', label: 'is one of (comma-sep)', needsValue: true },
  { op: 'not_in_list', label: 'is not one of (comma-sep)', needsValue: true },
  { op: 'gt', label: 'greater than (>)', needsValue: true },
  { op: 'gte', label: '>=', needsValue: true },
  { op: 'lt', label: 'less than (<)', needsValue: true },
  { op: 'lte', label: '<=', needsValue: true },
  { op: 'is_empty', label: 'is empty', needsValue: false },
  { op: 'is_not_empty', label: 'is not empty', needsValue: false },
  { op: 'is_true', label: 'is checked / true', needsValue: false },
  { op: 'is_false', label: 'is unchecked / false', needsValue: false },
];

export const AUTOMATION_ACTION_META: Array<{
  type: AutomationActionType;
  label: string;
  category: 'Records' | 'Control Flow' | 'Data & Math' | 'Notifications' | 'Integrations';
  description: string;
}> = [
  {
    type: 'set_field_value',
    label: 'Update field value',
    category: 'Records',
    description: 'Set, append, increment, decrement, calculate expression, clear, or stamp today/now.',
  },
  {
    type: 'create_record',
    label: 'Create new record',
    category: 'Records',
    description: 'Add a new entry in any library (supports {field} & {var} tokens).',
  },
  {
    type: 'duplicate_record',
    label: 'Duplicate current record',
    category: 'Records',
    description: 'Clone the triggering record inside its library.',
  },
  {
    type: 'favorite_record',
    label: 'Favorite record',
    category: 'Records',
    description: 'Star the triggering record into Favorites.',
  },
  {
    type: 'unfavorite_record',
    label: 'Unfavorite record',
    category: 'Records',
    description: 'Remove the triggering record from Favorites.',
  },
  {
    type: 'delete_record',
    label: 'Delete record',
    category: 'Records',
    description: 'Move the triggering record to Recycle Bin.',
  },
  {
    type: 'if_branch',
    label: 'If / Else branch',
    category: 'Control Flow',
    description: 'Check a condition and run THEN actions or ELSE actions.',
  },
  {
    type: 'for_each_record',
    label: 'For each record (loop)',
    category: 'Control Flow',
    description: 'Iterate through records in a library and run nested actions.',
  },
  {
    type: 'repeat_n',
    label: 'Repeat N times (loop)',
    category: 'Control Flow',
    description: 'Repeat nested actions N times with {loop_index} and {loop_number}.',
  },
  {
    type: 'wait_delay',
    label: 'Wait / Delay',
    category: 'Control Flow',
    description: 'Pause execution for ms, seconds, or minutes (capped at 60s live).',
  },
  {
    type: 'stop_flow',
    label: 'Stop / Exit macro',
    category: 'Control Flow',
    description: 'Stop running remaining steps in the current macro.',
  },
  {
    type: 'set_variable',
    label: 'Set variable (typed)',
    category: 'Data & Math',
    description: 'Store a typed value (string, number, integer, boolean, date, list, json).',
  },
  {
    type: 'compute_expr',
    label: 'Compute expression / method',
    category: 'Data & Math',
    description: 'Evaluate arithmetic (+,-,*,/,%,**), string, number, date, or list functions.',
  },
  {
    type: 'return_output',
    label: 'Return output value',
    category: 'Data & Math',
    description: 'Emit a named macro output (visible in run logs and parent macros).',
  },
  {
    type: 'run_macro',
    label: 'Call reusable macro',
    category: 'Data & Math',
    description: 'Chain into another saved automation or reusable function macro.',
  },
  {
    type: 'show_notification',
    label: 'In-app toast notification',
    category: 'Notifications',
    description: 'Show a toast message with {field}, {var}, {today}, {now}.',
  },
  {
    type: 'device_notification',
    label: 'Device notification',
    category: 'Notifications',
    description: 'Send a browser/device system alert (falls back to in-app toast).',
  },
  {
    type: 'send_email',
    label: 'Send Email alert',
    category: 'Notifications',
    description: 'Compose & dispatch email using a contact/email field or address.',
  },
  {
    type: 'send_sms',
    label: 'Send SMS alert',
    category: 'Notifications',
    description: 'Compose & dispatch SMS using a phone/contact field or number.',
  },
  {
    type: 'copy_text',
    label: 'Copy text to clipboard',
    category: 'Notifications',
    description: 'Copy formatted text (supports {field}, {var}, {today}, {now}).',
  },
  {
    type: 'http_request',
    label: 'REST API / Webhook request',
    category: 'Integrations',
    description: 'Call GET, POST, PUT, PATCH, or DELETE endpoints and save JSON response.',
  },
];

export const EXPRESSION_HELP_ITEMS = [
  'Arithmetic: {price} * {qty} + 10, ({a} - {b}) / 2, {n} % 5, 2 ** 3',
  'String: UPPER({name}), LOWER({s}), TRIM({s}), LEN({s}), SUBSTR({s}, 0, 5), REPLACE({s}, "a", "b")',
  'Number: ROUND({x}, 2), FLOOR({x}), CEIL({x}), ABS({x}), MIN({a}, {b}), MAX({a}, {b}), SUM(1,2,3)',
  'Date: TODAY(), NOW(), DATE_ADD({due_date}, 7, "days"), DATE_DIFF({end}, {start}, "days")',
  'Logic/Type: IF({score} >= 50, "Pass", "Fail"), COALESCE({a}, "N/A"), TO_INT({s}), TO_BOOL({v})',
  'List/JSON: SPLIT({tags}, ","), JOIN({items}, " | "), JSON_GET({api_res}, "data.status")',
];

export interface AutomationEvent {
  trigger: AutomationTriggerType;
  libraryId?: string;
  record?: RecordRow;
  prevRecord?: RecordRow | null;
  changedKeys?: string[];
  inputs?: Record<string, unknown>;
}

export interface AutomationCallbacks {
  getLibraries: () => LibraryDef[];
  getAutomations: () => AutomationDef[];
  getRecords?: (libraryId: string) => RecordRow[];
  getRecord: (libraryId: string, recordId: string) => RecordRow | undefined;
  updateRecordField: (libraryId: string, recordId: string, fieldKey: string, value: CellValue) => void;
  createRecord: (libraryId: string, values: Record<string, CellValue>) => RecordRow | undefined;
  deleteRecord: (libraryId: string, recordId: string) => void;
  setFavorite: (libraryId: string, recordId: string, fav: boolean) => void;
  notify: (message: string, kind?: 'info' | 'success' | 'warning') => void;
  recordRun: (automationId: string, log: AutomationLogEntry) => void;
}

/* -------------------------------------------------------------------------- */
/* Data type coercion & JSON path helper                                      */
/* -------------------------------------------------------------------------- */

export function coerceValue(raw: unknown, type?: AutomationDataType): unknown {
  if (!type || type === 'string') {
    if (raw === null || raw === undefined) return '';
    return typeof raw === 'object' ? JSON.stringify(raw) : String(raw);
  }
  if (type === 'number') {
    const n = Number(typeof raw === 'string' ? raw.replace(/,/g, '') : raw);
    return Number.isFinite(n) ? n : 0;
  }
  if (type === 'integer') {
    const n = Number(typeof raw === 'string' ? raw.replace(/,/g, '') : raw);
    return Number.isFinite(n) ? Math.round(n) : 0;
  }
  if (type === 'boolean') {
    if (typeof raw === 'boolean') return raw;
    const s = String(raw ?? '').trim().toLowerCase();
    return s === 'true' || s === '1' || s === 'yes' || s === 'on';
  }
  if (type === 'date') {
    if (!raw) return '';
    const d = new Date(String(raw));
    return Number.isNaN(d.getTime()) ? String(raw) : d.toISOString().slice(0, 10);
  }
  if (type === 'list') {
    if (Array.isArray(raw)) return raw;
    const s = String(raw ?? '').trim();
    if (!s) return [];
    if (s.startsWith('[')) {
      try {
        const parsed = JSON.parse(s);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        // fallback split
      }
    }
    return s.split(',').map((x) => x.trim()).filter(Boolean);
  }
  if (type === 'json') {
    if (raw && typeof raw === 'object') return raw;
    try {
      return JSON.parse(String(raw ?? '{}'));
    } catch {
      return { value: raw };
    }
  }
  return raw;
}

function getByPath(obj: unknown, dotPath: string): unknown {
  if (!dotPath) return obj;
  const parts = dotPath.split('.').filter(Boolean);
  let cur: unknown = obj;
  for (const p of parts) {
    if (cur === null || cur === undefined) return undefined;
    if (typeof cur === 'object') {
      cur = (cur as Record<string, unknown>)[p];
    } else {
      return undefined;
    }
  }
  return cur;
}

export function interpolateTemplate(
  template: string,
  library?: LibraryDef,
  record?: RecordRow,
  vars?: Record<string, unknown>
): string {
  if (!template) return '';
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const nowStr = `${today} ${now.toTimeString().slice(0, 5)}`;

  return template.replace(/\{([^}]+)\}/g, (match, rawKey) => {
    const key = String(rawKey).trim();
    const low = key.toLowerCase();
    if (low === 'today') return today;
    if (low === 'now') return nowStr;
    if (low === 'year') return String(now.getFullYear());
    if (low === 'month') return String(now.getMonth() + 1).padStart(2, '0');
    if (low === 'day') return String(now.getDate()).padStart(2, '0');
    if (low === 'library_name' || low === 'library') return library?.name || '';
    if (low === 'record_id' || low === 'id') return record?.__id || '';
    if (vars) {
      if (key in vars && vars[key] !== undefined && vars[key] !== null) {
        const v = vars[key];
        return typeof v === 'object' ? JSON.stringify(v) : String(v);
      }
      if (key.includes('.')) {
        const root = key.split('.')[0];
        if (root in vars) {
          const val = getByPath(vars[root], key.slice(root.length + 1));
          if (val !== undefined && val !== null) {
            return typeof val === 'object' ? JSON.stringify(val) : String(val);
          }
        }
      }
    }
    if (record) {
      if (record[key] !== undefined && record[key] !== null) return String(record[key]);
      const matchedField = library?.fields.find(
        (f) => f.key.toLowerCase() === low || f.label.toLowerCase() === low
      );
      if (matchedField && record[matchedField.key] !== undefined && record[matchedField.key] !== null) {
        return String(record[matchedField.key]);
      }
    }
    return match;
  });
}

/* -------------------------------------------------------------------------- */
/* Safe expression evaluator (arithmetic, strings, dates, logic, methods)     */
/* No eval() or new Function() used.                                          */
/* -------------------------------------------------------------------------- */

function splitTopArgs(argStr: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let inStr: string | null = null;
  let buf = '';
  for (let i = 0; i < argStr.length; i++) {
    const ch = argStr[i];
    if (inStr) {
      buf += ch;
      if (ch === inStr && argStr[i - 1] !== '\\') inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inStr = ch;
      buf += ch;
      continue;
    }
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      out.push(buf.trim());
      buf = '';
      continue;
    }
    buf += ch;
  }
  if (buf.trim() || out.length > 0) out.push(buf.trim());
  return out;
}

function addDateOffset(rawDate: unknown, amount: number, unit: string): string {
  const base = rawDate ? new Date(String(rawDate)) : new Date();
  if (Number.isNaN(base.getTime())) return String(rawDate ?? '');
  const u = unit.toLowerCase();
  if (u.startsWith('day')) base.setDate(base.getDate() + amount);
  else if (u.startsWith('week')) base.setDate(base.getDate() + amount * 7);
  else if (u.startsWith('month')) base.setMonth(base.getMonth() + amount);
  else if (u.startsWith('year')) base.setFullYear(base.getFullYear() + amount);
  else if (u.startsWith('hour')) base.setHours(base.getHours() + amount);
  else if (u.startsWith('min')) base.setMinutes(base.getMinutes() + amount);
  return u.startsWith('hour') || u.startsWith('min')
    ? base.toISOString().slice(0, 16)
    : base.toISOString().slice(0, 10);
}

function callBuiltinFunction(name: string, args: unknown[]): unknown {
  const fn = name.toUpperCase();
  const s = (i: number) => String(args[i] ?? '');
  const n = (i: number) => {
    const v = Number(typeof args[i] === 'string' ? (args[i] as string).replace(/,/g, '') : args[i]);
    return Number.isFinite(v) ? v : 0;
  };
  switch (fn) {
    case 'UPPER': return s(0).toUpperCase();
    case 'LOWER': return s(0).toLowerCase();
    case 'TRIM': return s(0).trim();
    case 'LEN':
    case 'LENGTH': return Array.isArray(args[0]) ? args[0].length : s(0).length;
    case 'SUBSTR':
    case 'SUBSTRING': return s(0).slice(n(1), args.length > 2 ? n(2) : undefined);
    case 'REPLACE': return s(0).split(s(1)).join(s(2));
    case 'CONCAT': return args.map((a) => String(a ?? '')).join('');
    case 'SPLIT': return s(0).split(args[1] !== undefined ? s(1) : ',').map((x) => x.trim());
    case 'JOIN': return Array.isArray(args[0]) ? args[0].join(args[1] !== undefined ? s(1) : ', ') : s(0);
    case 'INCLUDES':
    case 'CONTAINS': return s(0).toLowerCase().includes(s(1).toLowerCase());
    case 'ROUND': {
      const dec = args.length > 1 ? Math.max(0, Math.min(8, Math.round(n(1)))) : 0;
      const p = 10 ** dec;
      return Math.round(n(0) * p) / p;
    }
    case 'FLOOR': return Math.floor(n(0));
    case 'CEIL': return Math.ceil(n(0));
    case 'ABS': return Math.abs(n(0));
    case 'POW': return Math.pow(n(0), n(1));
    case 'SQRT': return Math.sqrt(Math.max(0, n(0)));
    case 'MIN': return Math.min(...args.map((_, i) => n(i)));
    case 'MAX': return Math.max(...args.map((_, i) => n(i)));
    case 'SUM': return args.flat().reduce((acc: number, v) => acc + (Number(v) || 0), 0);
    case 'AVG': {
      const flat = args.flat().map((v) => Number(v)).filter((x) => Number.isFinite(x));
      return flat.length ? flat.reduce((a, b) => a + b, 0) / flat.length : 0;
    }
    case 'TODAY': return new Date().toISOString().slice(0, 10);
    case 'NOW': {
      const d = new Date();
      return `${d.toISOString().slice(0, 10)} ${d.toTimeString().slice(0, 5)}`;
    }
    case 'DATE_ADD': return addDateOffset(args[0], n(1), s(2) || 'days');
    case 'DATE_DIFF': {
      const d1 = new Date(s(0));
      const d2 = new Date(s(1));
      if (Number.isNaN(d1.getTime()) || Number.isNaN(d2.getTime())) return 0;
      const diffMs = d1.getTime() - d2.getTime();
      const unit = (s(2) || 'days').toLowerCase();
      if (unit.startsWith('hour')) return Math.round((diffMs / 3600000) * 100) / 100;
      if (unit.startsWith('min')) return Math.round(diffMs / 60000);
      return Math.round(diffMs / 86400000);
    }
    case 'FORMAT_DATE': {
      const d = new Date(s(0));
      if (Number.isNaN(d.getTime())) return s(0);
      return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    }
    case 'IF': return coerceValue(args[0], 'boolean') ? args[1] : args[2];
    case 'COALESCE': return args.find((a) => a !== null && a !== undefined && String(a).trim() !== '') ?? '';
    case 'TO_INT': return coerceValue(args[0], 'integer');
    case 'TO_NUM':
    case 'TO_FLOAT': return coerceValue(args[0], 'number');
    case 'TO_STR':
    case 'TO_STRING': return coerceValue(args[0], 'string');
    case 'TO_BOOL': return coerceValue(args[0], 'boolean');
    case 'JSON_GET': {
      const obj = typeof args[0] === 'string' ? coerceValue(args[0], 'json') : args[0];
      return getByPath(obj, s(1));
    }
    default:
      return args[0] ?? '';
  }
}

export function evaluateAutomationExpression(
  rawExpr: string,
  library?: LibraryDef,
  record?: RecordRow,
  vars?: Record<string, unknown>
): unknown {
  const expr = (rawExpr || '').trim();
  if (!expr) return '';

  // Literal string quotes
  if (
    (expr.startsWith('"') && expr.endsWith('"') && expr.length >= 2) ||
    (expr.startsWith("'") && expr.endsWith("'") && expr.length >= 2)
  ) {
    return expr.slice(1, -1);
  }
  if (expr === 'true') return true;
  if (expr === 'false') return false;
  if (expr === 'null') return null;

  // Resolve {token} placeholders to raw typed values when single token
  const singleTok = expr.match(/^\{([^}]+)\}$/);
  if (singleTok) {
    const key = singleTok[1].trim();
    if (vars && key in vars) return vars[key];
    if (vars && key.includes('.')) {
      const root = key.split('.')[0];
      if (root in vars) return getByPath(vars[root], key.slice(root.length + 1));
    }
    if (record && record[key] !== undefined) return record[key];
    return interpolateTemplate(expr, library, record, vars);
  }

  // Recursive pure-safe arithmetic/comparison/logical expression evaluator via token substitution
  const resolveFuncCalls = (input: string): unknown => {
    const fnMatch = input.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*\(([\s\S]*)\)$/);
    if (fnMatch) {
      // Ensure matching paren belongs to this function
      let depth = 0;
      let wrapsWhole = true;
      const start = input.indexOf('(');
      for (let i = start; i < input.length; i++) {
        if (input[i] === '(') depth++;
        else if (input[i] === ')') depth--;
        if (depth === 0 && i < input.length - 1) {
          wrapsWhole = false;
          break;
        }
      }
      if (wrapsWhole) {
        const argParts = fnMatch[2].trim() ? splitTopArgs(fnMatch[2]) : [];
        const evaluatedArgs = argParts.map((a) => evaluateAutomationExpression(a, library, record, vars));
        return callBuiltinFunction(fnMatch[1], evaluatedArgs);
      }
    }
    return undefined;
  };

  const fnRes = resolveFuncCalls(expr);
  if (fnRes !== undefined) return fnRes;

  // Logical OR / AND / Comparisons at top level
  const splitTopOp = (ops: string[]): { left: string; op: string; right: string } | null => {
    let depth = 0;
    let inStr: string | null = null;
    for (let i = expr.length - 1; i >= 0; i--) {
      const ch = expr[i];
      if (inStr) {
        if (ch === inStr && expr[i - 1] !== '\\') inStr = null;
        continue;
      }
      if (ch === '"' || ch === "'") {
        inStr = ch;
        continue;
      }
      if (ch === ')') depth++;
      else if (ch === '(') depth = Math.max(0, depth - 1);
      if (depth !== 0) continue;
      for (const op of ops) {
        if (i - op.length + 1 >= 0 && expr.slice(i - op.length + 1, i + 1) === op) {
          const left = expr.slice(0, i - op.length + 1).trim();
          const right = expr.slice(i + 1).trim();
          if (left && right) return { left, op, right };
        }
      }
    }
    return null;
  };

  const orSplit = splitTopOp(['||']);
  if (orSplit) {
    return (
      Boolean(coerceValue(evaluateAutomationExpression(orSplit.left, library, record, vars), 'boolean')) ||
      Boolean(coerceValue(evaluateAutomationExpression(orSplit.right, library, record, vars), 'boolean'))
    );
  }
  const andSplit = splitTopOp(['&&']);
  if (andSplit) {
    return (
      Boolean(coerceValue(evaluateAutomationExpression(andSplit.left, library, record, vars), 'boolean')) &&
      Boolean(coerceValue(evaluateAutomationExpression(andSplit.right, library, record, vars), 'boolean'))
    );
  }
  const cmpSplit = splitTopOp(['===', '!==', '==', '!=', '>=', '<=', '>', '<']);
  if (cmpSplit) {
    const l = evaluateAutomationExpression(cmpSplit.left, library, record, vars);
    const r = evaluateAutomationExpression(cmpSplit.right, library, record, vars);
    const ln = Number(l);
    const rn = Number(r);
    const bothNum = Number.isFinite(ln) && Number.isFinite(rn) && String(l).trim() !== '' && String(r).trim() !== '';
    switch (cmpSplit.op) {
      case '===':
      case '==': return bothNum ? ln === rn : String(l ?? '').toLowerCase() === String(r ?? '').toLowerCase();
      case '!==':
      case '!=': return bothNum ? ln !== rn : String(l ?? '').toLowerCase() !== String(r ?? '').toLowerCase();
      case '>': return bothNum ? ln > rn : String(l ?? '') > String(r ?? '');
      case '>=': return bothNum ? ln >= rn : String(l ?? '') >= String(r ?? '');
      case '<': return bothNum ? ln < rn : String(l ?? '') < String(r ?? '');
      case '<=': return bothNum ? ln <= rn : String(l ?? '') <= String(r ?? '');
    }
  }

  // Arithmetic (+, -, *, /, %, **)
  const addSplit = splitTopOp(['+', '-']);
  if (addSplit) {
    const l = evaluateAutomationExpression(addSplit.left, library, record, vars);
    const r = evaluateAutomationExpression(addSplit.right, library, record, vars);
    const ln = Number(l);
    const rn = Number(r);
    if (addSplit.op === '+') {
      if (Number.isFinite(ln) && Number.isFinite(rn) && typeof l !== 'string' && typeof r !== 'string') {
        return ln + rn;
      }
      if (Number.isFinite(ln) && Number.isFinite(rn) && String(l).trim() !== '' && String(r).trim() !== '') {
        return ln + rn;
      }
      return `${l ?? ''}${r ?? ''}`;
    }
    return (Number.isFinite(ln) ? ln : 0) - (Number.isFinite(rn) ? rn : 0);
  }

  const mulSplit = splitTopOp(['**', '*', '/', '%']);
  if (mulSplit) {
    const ln = Number(evaluateAutomationExpression(mulSplit.left, library, record, vars));
    const rn = Number(evaluateAutomationExpression(mulSplit.right, library, record, vars));
    const a = Number.isFinite(ln) ? ln : 0;
    const b = Number.isFinite(rn) ? rn : 0;
    switch (mulSplit.op) {
      case '**': return Math.pow(a, b);
      case '*': return a * b;
      case '/': return b === 0 ? 0 : a / b;
      case '%': return b === 0 ? 0 : a % b;
    }
  }

  // Parenthesized grouping
  if (expr.startsWith('(') && expr.endsWith(')')) {
    return evaluateAutomationExpression(expr.slice(1, -1), library, record, vars);
  }

  // Plain numeric literal
  const asNum = Number(expr);
  if (Number.isFinite(asNum)) return asNum;

  return interpolateTemplate(expr, library, record, vars);
}

/* -------------------------------------------------------------------------- */
/* Condition & Trigger Matching                                               */
/* -------------------------------------------------------------------------- */

function evalCondition(
  cond: AutomationCondition,
  record: RecordRow | undefined,
  library: LibraryDef | undefined,
  vars?: Record<string, unknown>
): boolean {
  if (!cond.fieldKey) return false;
  let raw: unknown;
  if (vars && cond.fieldKey in vars) {
    raw = vars[cond.fieldKey];
  } else if (vars && cond.fieldKey.includes('.') && cond.fieldKey.split('.')[0] in vars) {
    const root = cond.fieldKey.split('.')[0];
    raw = getByPath(vars[root], cond.fieldKey.slice(root.length + 1));
  } else if (record) {
    raw = record[cond.fieldKey];
  }
  const str = raw === null || raw === undefined ? '' : typeof raw === 'object' ? JSON.stringify(raw) : String(raw).trim();
  const target = interpolateTemplate(cond.value || '', library, record, vars).trim();
  const lowStr = str.toLowerCase();
  const lowTarget = target.toLowerCase();
  const numA = Number(str);
  const numB = Number(target);
  const isEmpty = str === '' || str === '[]';

  switch (cond.op) {
    case 'is_empty': return isEmpty;
    case 'is_not_empty': return !isEmpty;
    case 'is_true': return str === '1' || lowStr === 'true' || lowStr === 'yes' || lowStr === 'on';
    case 'is_false': return isEmpty || str === '0' || lowStr === 'false' || lowStr === 'no' || lowStr === 'off';
    case 'eq':
      return Number.isFinite(numA) && Number.isFinite(numB) && str !== '' && target !== ''
        ? numA === numB
        : lowStr === lowTarget;
    case 'neq':
      return Number.isFinite(numA) && Number.isFinite(numB) && str !== '' && target !== ''
        ? numA !== numB
        : lowStr !== lowTarget;
    case 'contains': return lowStr.includes(lowTarget);
    case 'not_contains': return !lowStr.includes(lowTarget);
    case 'starts_with': return lowStr.startsWith(lowTarget);
    case 'ends_with': return lowStr.endsWith(lowTarget);
    case 'regex':
      try { return new RegExp(target, 'i').test(str); } catch { return false; }
    case 'in_list': {
      const items = target.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
      return items.includes(lowStr);
    }
    case 'not_in_list': {
      const items = target.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
      return !items.includes(lowStr);
    }
    case 'gt': return Number.isFinite(numA) && Number.isFinite(numB) ? numA > numB : lowStr > lowTarget;
    case 'gte': return Number.isFinite(numA) && Number.isFinite(numB) ? numA >= numB : lowStr >= lowTarget;
    case 'lt': return Number.isFinite(numA) && Number.isFinite(numB) ? numA < numB : lowStr < lowTarget;
    case 'lte': return Number.isFinite(numA) && Number.isFinite(numB) ? numA <= numB : lowStr <= lowTarget;
    default: return false;
  }
}

export function evaluateAutomationConditions(
  automation: AutomationDef,
  record: RecordRow | undefined,
  library: LibraryDef | undefined,
  vars?: Record<string, unknown>
): boolean {
  if (!automation.conditions || automation.conditions.length === 0) return true;
  if (!record && (!vars || Object.keys(vars).length === 0)) return false;
  return automation.conditions.every((c) => evalCondition(c, record, library, vars));
}

export function matchesAutomationTrigger(
  automation: AutomationDef,
  event: AutomationEvent
): boolean {
  if (!automation.enabled) return false;
  if (automation.scope !== 'global' && automation.libraryId && automation.libraryId !== event.libraryId) {
    return false;
  }
  if (automation.trigger === event.trigger) {
    if (
      (automation.trigger === 'field_changed' ||
        automation.trigger === 'field_equals' ||
        automation.trigger === 'status_reached') &&
      automation.fieldKey
    ) {
      if (event.changedKeys && !event.changedKeys.includes(automation.fieldKey)) return false;
      if (
        (automation.trigger === 'field_equals' || automation.trigger === 'status_reached') &&
        automation.triggerValue !== undefined &&
        automation.triggerValue !== ''
      ) {
        const cur = String(event.record?.[automation.fieldKey] ?? '').trim().toLowerCase();
        return cur === automation.triggerValue.trim().toLowerCase();
      }
    }
    return true;
  }
  if (event.trigger === 'record_updated' || event.trigger === 'record_created') {
    if (!automation.fieldKey) return false;
    const prevVal = String(event.prevRecord?.[automation.fieldKey] ?? '').trim();
    const curVal = String(event.record?.[automation.fieldKey] ?? '').trim();
    const changed =
      event.trigger === 'record_created'
        ? curVal !== ''
        : event.changedKeys
          ? event.changedKeys.includes(automation.fieldKey)
          : prevVal !== curVal;
    if (!changed) return false;
    if (automation.trigger === 'field_changed') return true;
    if (automation.trigger === 'field_equals' || automation.trigger === 'status_reached') {
      const target = (automation.triggerValue || '').trim().toLowerCase();
      if (!target) return false;
      return curVal.toLowerCase() === target;
    }
  }
  return false;
}

/* -------------------------------------------------------------------------- */
/* Execution Engine (Async for waits & REST API calls)                        */
/* -------------------------------------------------------------------------- */

interface RunContext {
  vars: Record<string, unknown>;
  outputs: Record<string, unknown>;
  stopped: boolean;
  notes: string[];
  steps: AutomationStepTrace[];
  callbacks: AutomationCallbacks;
  depth: number;
  dryRun?: boolean;
  hasError?: boolean;
}

export interface ExecuteAutomationOptions {
  dryRun?: boolean;
  skipLog?: boolean;
}

function getActionLabel(type: AutomationActionType): string {
  return AUTOMATION_ACTION_META.find((m) => m.type === type)?.label || type;
}

async function runActionList(
  actions: AutomationAction[],
  lib: LibraryDef | undefined,
  record: RecordRow | undefined,
  ctx: RunContext
) {
  for (const action of actions) {
    if (ctx.stopped) return;
    await executeSingleActionWithRetry(action, lib, record, ctx);
  }
}

async function executeSingleActionWithRetry(
  action: AutomationAction,
  lib: LibraryDef | undefined,
  record: RecordRow | undefined,
  ctx: RunContext
) {
  const maxRetries = Math.max(0, Math.min(3, Number(action.retryCount ?? 0)));
  const retryDelayMs = Math.max(0, Math.min(10_000, Number(action.retryDelayMs ?? 500)));
  const onErrorMode = action.onErrorMode || 'stop';
  let attempts = 0;

  while (attempts <= maxRetries) {
    attempts += 1;
    const beforeNotesLen = ctx.notes.length;
    try {
      await executeSingleAction(action, lib, record, ctx);
      const lastNote = ctx.notes.slice(beforeNotesLen).join(' · ');
      const wasSkipped = /^skipped/i.test(lastNote);
      ctx.steps.push({
        id: uid('st'),
        phase: 'action',
        label: getActionLabel(action.type),
        status: ctx.dryRun ? (wasSkipped ? 'skipped' : 'simulated') : wasSkipped ? 'skipped' : 'passed',
        detail: lastNote || 'Completed',
        attempts,
      });
      return;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Action failed';
      if (attempts <= maxRetries) {
        if (!ctx.dryRun && retryDelayMs > 0) {
          await new Promise((r) => setTimeout(r, retryDelayMs));
        }
        continue;
      }
      ctx.hasError = true;
      ctx.notes.push(`${getActionLabel(action.type)} failed: ${msg}`);
      ctx.steps.push({
        id: uid('st'),
        phase: 'action',
        label: getActionLabel(action.type),
        status: 'error',
        detail: `${msg}${maxRetries > 0 ? ` (after ${attempts} attempt(s))` : ''}`,
        attempts,
      });
      if (onErrorMode === 'notify') {
        if (!ctx.dryRun) {
          ctx.callbacks.notify(`Workflow step "${getActionLabel(action.type)}" failed: ${msg}`, 'warning');
        }
        return;
      }
      if (onErrorMode === 'continue') {
        return;
      }
      ctx.stopped = true;
      throw err;
    }
  }
}

async function executeSingleAction(
  action: AutomationAction,
  lib: LibraryDef | undefined,
  record: RecordRow | undefined,
  ctx: RunContext
) {
  const { callbacks, vars, outputs, notes, dryRun } = ctx;
  switch (action.type) {
    case 'set_field_value': {
      const targetLibId = action.targetLibraryId || lib?.id;
      if (!targetLibId || !record?.__id || !action.fieldKey) {
        notes.push('Skipped update field (missing record/field)');
        return;
      }
      const fresh = callbacks.getRecord(targetLibId, record.__id) || record;
      const mode = action.valueMode || 'set';
      let nextVal: CellValue = '';
      if (mode === 'clear') {
        nextVal = '';
      } else if (mode === 'today') {
        nextVal = new Date().toISOString().slice(0, 10);
      } else if (mode === 'now') {
        const d = new Date();
        nextVal = `${d.toISOString().slice(0, 10)}T${d.toTimeString().slice(0, 5)}`;
      } else if (mode === 'increment' || mode === 'decrement') {
        const cur = Number(fresh[action.fieldKey] ?? 0);
        const delta = Number(action.value ?? 1);
        const sign = mode === 'decrement' ? -1 : 1;
        nextVal = (Number.isFinite(cur) ? cur : 0) + sign * (Number.isFinite(delta) ? delta : 1);
      } else if (mode === 'expression') {
        const evaled = evaluateAutomationExpression(action.expression || action.value || '', lib, fresh, vars);
        nextVal = typeof evaled === 'object' && evaled !== null ? JSON.stringify(evaled) : (evaled as CellValue);
      } else if (mode === 'append') {
        const cur = String(fresh[action.fieldKey] ?? '');
        const add = interpolateTemplate(action.value || '', lib, fresh, vars);
        nextVal = cur ? `${cur}${add}` : add;
      } else {
        nextVal = interpolateTemplate(action.value || '', lib, fresh, vars);
      }
      if (!dryRun) {
        callbacks.updateRecordField(targetLibId, record.__id, action.fieldKey, nextVal);
        notes.push(`Set ${action.fieldKey} → "${String(nextVal).slice(0, 32)}"`);
      } else {
        notes.push(`[Dry run] Would set ${action.fieldKey} → "${String(nextVal).slice(0, 32)}"`);
      }
      break;
    }
    case 'set_variable': {
      const name = (action.varName || '').trim();
      if (!name) return;
      const rawVal = interpolateTemplate(action.value || '', lib, record, vars);
      vars[name] = coerceValue(rawVal, action.varType || 'string');
      notes.push(`Var {${name}} = ${String(vars[name]).slice(0, 28)}`);
      break;
    }
    case 'compute_expr': {
      const name = (action.varName || 'result').trim();
      const val = evaluateAutomationExpression(action.expression || action.value || '', lib, record, vars);
      vars[name] = action.varType ? coerceValue(val, action.varType) : val;
      if (action.fieldKey && record?.__id && (action.targetLibraryId || lib?.id)) {
        const finalVal =
          typeof vars[name] === 'object' && vars[name] !== null
            ? JSON.stringify(vars[name])
            : (vars[name] as CellValue);
        if (!dryRun) {
          callbacks.updateRecordField(action.targetLibraryId || lib!.id, record.__id, action.fieldKey, finalVal);
        }
      }
      notes.push(`${dryRun ? '[Dry run] ' : ''}Computed {${name}} = ${String(vars[name]).slice(0, 28)}`);
      break;
    }
    case 'if_branch': {
      const matched = action.condition ? evalCondition(action.condition, record, lib, vars) : false;
      notes.push(`IF → ${matched ? 'THEN' : 'ELSE'}`);
      ctx.steps.push({
        id: uid('st'),
        phase: 'condition',
        label: `IF ${action.condition?.fieldKey || '?'} ${action.condition?.op || 'eq'} ${action.condition?.value || ''}`.trim(),
        status: matched ? 'passed' : 'skipped',
        detail: matched ? 'Evaluated true — running THEN branch' : 'Evaluated false — running ELSE branch',
      });
      if (matched && action.thenActions?.length) {
        await runActionList(action.thenActions, lib, record, ctx);
      } else if (!matched && action.elseActions?.length) {
        await runActionList(action.elseActions, lib, record, ctx);
      }
      break;
    }
    case 'for_each_record': {
      const loopLibId = action.targetLibraryId || lib?.id;
      if (!loopLibId || !action.loopActions?.length) return;
      const loopLib = callbacks.getLibraries().find((l) => l.id === loopLibId);
      const allRows = callbacks.getRecords?.(loopLibId) || [];
      const rows = (dryRun ? allRows.slice(0, 3) : allRows.slice(0, 200));
      notes.push(`${dryRun ? '[Dry run] ' : ''}Looping ${rows.length} of ${allRows.length} record(s) in ${loopLib?.name || loopLibId}`);
      for (let i = 0; i < rows.length; i++) {
        if (ctx.stopped) break;
        vars.loop_index = i;
        vars.loop_number = i + 1;
        await runActionList(action.loopActions, loopLib, rows[i], ctx);
      }
      break;
    }
    case 'repeat_n': {
      const count = Math.max(1, Math.min(dryRun ? 3 : 100, Number(action.repeatCount || 1)));
      if (!action.loopActions?.length) return;
      notes.push(`${dryRun ? '[Dry run] ' : ''}Repeat ×${count}${dryRun && (action.repeatCount || 1) > 3 ? ` (previewing 3 of ${action.repeatCount})` : ''}`);
      for (let i = 0; i < count; i++) {
        if (ctx.stopped) break;
        vars.loop_index = i;
        vars.loop_number = i + 1;
        await runActionList(action.loopActions, lib, record, ctx);
      }
      break;
    }
    case 'wait_delay': {
      const amt = Math.max(0, Number(action.waitAmount || 1));
      const unit = action.waitUnit || 'seconds';
      const rawMs = unit === 'minutes' ? amt * 60_000 : unit === 'seconds' ? amt * 1000 : amt;
      const ms = Math.min(60_000, rawMs);
      if (dryRun) {
        notes.push(`[Dry run] Would wait ${ms}ms`);
      } else {
        notes.push(`Waited ${ms}ms`);
        if (ms > 0) await new Promise((r) => setTimeout(r, ms));
      }
      break;
    }
    case 'stop_flow': {
      ctx.stopped = true;
      notes.push(action.stopReason ? `Stopped: ${action.stopReason}` : 'Flow stopped');
      break;
    }
    case 'return_output': {
      const key = (action.outputKey || action.varName || 'output').trim();
      const val = action.expression
        ? evaluateAutomationExpression(action.expression, lib, record, vars)
        : interpolateTemplate(action.value || '', lib, record, vars);
      outputs[key] = action.varType ? coerceValue(val, action.varType) : val;
      notes.push(`Output {${key}} = ${String(outputs[key]).slice(0, 28)}`);
      break;
    }
    case 'create_record': {
      const targetLibId = action.targetLibraryId || lib?.id;
      if (!targetLibId) {
        notes.push('Skipped create record (no target library)');
        return;
      }
      const targetLib = callbacks.getLibraries().find((l) => l.id === targetLibId);
      const vals: Record<string, CellValue> = {};
      Object.entries(action.recordValues || {}).forEach(([k, v]) => {
        vals[k] = interpolateTemplate(v, lib, record, vars);
      });
      if (Object.keys(vals).length === 0 && targetLib) {
        const titleField = targetLib.fields.find((f) => f.isTitle) || targetLib.fields[0];
        if (titleField) {
          vals[titleField.key] = interpolateTemplate(
            action.message || action.value || `Auto entry ({today})`,
            lib,
            record,
            vars
          );
        }
      }
      if (!dryRun) {
        callbacks.createRecord(targetLibId, vals);
        notes.push(`Created record in ${targetLib?.name || targetLibId}`);
      } else {
        notes.push(`[Dry run] Would create record in ${targetLib?.name || targetLibId}: ${JSON.stringify(vals).slice(0, 60)}`);
      }
      break;
    }
    case 'duplicate_record': {
      if (!lib || !record) {
        notes.push('Skipped duplicate (no record)');
        return;
      }
      const copy: Record<string, CellValue> = {};
      Object.entries(record).forEach(([k, v]) => {
        if (!k.startsWith('__') && v !== undefined) copy[k] = v;
      });
      if (!dryRun) {
        callbacks.createRecord(lib.id, copy);
        notes.push(`Duplicated record in ${lib.name}`);
      } else {
        notes.push(`[Dry run] Would duplicate record in ${lib.name}`);
      }
      break;
    }
    case 'delete_record': {
      if (!lib || !record?.__id) {
        notes.push('Skipped delete (no record)');
        return;
      }
      if (!dryRun) {
        callbacks.deleteRecord(lib.id, record.__id);
        notes.push(`Deleted record from ${lib.name}`);
      } else {
        notes.push(`[Dry run] Would delete record from ${lib.name}`);
      }
      break;
    }
    case 'favorite_record': {
      if (!lib || !record?.__id) {
        notes.push('Skipped favorite (no record)');
        return;
      }
      if (!dryRun) {
        callbacks.setFavorite(lib.id, record.__id, true);
        notes.push('Added to Favorites');
      } else {
        notes.push('[Dry run] Would add record to Favorites');
      }
      break;
    }
    case 'unfavorite_record': {
      if (!lib || !record?.__id) {
        notes.push('Skipped unfavorite (no record)');
        return;
      }
      if (!dryRun) {
        callbacks.setFavorite(lib.id, record.__id, false);
        notes.push('Removed from Favorites');
      } else {
        notes.push('[Dry run] Would remove record from Favorites');
      }
      break;
    }
    case 'show_notification': {
      const msg = interpolateTemplate(action.message || action.value || 'Automation executed.', lib, record, vars);
      if (!dryRun) {
        callbacks.notify(msg, 'success');
        notes.push(`Notified: "${msg.slice(0, 40)}"`);
      } else {
        notes.push(`[Dry run] Toast: "${msg.slice(0, 60)}"`);
      }
      break;
    }
    case 'device_notification': {
      const title = interpolateTemplate(action.subject || 'Fieldbase Alert', lib, record, vars);
      const body = interpolateTemplate(action.body || action.message || action.value || '', lib, record, vars);
      if (dryRun) {
        notes.push(`[Dry run] Device alert: "${title}" — "${body.slice(0, 40)}"`);
        break;
      }
      try {
        if (typeof window !== 'undefined' && 'Notification' in window) {
          if (Notification.permission === 'granted') {
            new Notification(title, { body });
          } else if (Notification.permission === 'default') {
            const perm = await Notification.requestPermission();
            if (perm === 'granted') new Notification(title, { body });
            else callbacks.notify(`${title}: ${body}`, 'info');
          } else {
            callbacks.notify(`${title}: ${body}`, 'info');
          }
        } else {
          callbacks.notify(`${title}: ${body}`, 'info');
        }
      } catch {
        callbacks.notify(`${title}: ${body}`, 'info');
      }
      notes.push(`Device alert: "${title}"`);
      break;
    }
    case 'send_email': {
      const toRaw = action.toField
        ? (record && record[action.toField] ? String(record[action.toField]) : interpolateTemplate(action.toField, lib, record, vars))
        : '';
      const to = toRaw.trim();
      const subject = interpolateTemplate(action.subject || 'Fieldbase Notification', lib, record, vars);
      const body = interpolateTemplate(action.body || action.message || '', lib, record, vars);
      if (!to) {
        notes.push('Skipped Email (no recipient)');
        return;
      }
      if (dryRun) {
        notes.push(`[Dry run] Email → ${to} | Subject: "${subject.slice(0, 32)}"`);
        break;
      }
      const mailto = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      if (typeof document !== 'undefined') {
        const a = document.createElement('a');
        a.href = mailto;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
      callbacks.notify(`Prepared email to ${to}`, 'success');
      notes.push(`Email → ${to}`);
      break;
    }
    case 'send_sms': {
      const toRaw = action.toField
        ? (record && record[action.toField] ? String(record[action.toField]) : interpolateTemplate(action.toField, lib, record, vars))
        : '';
      const to = toRaw.replace(/[^\d+]/g, '');
      const body = interpolateTemplate(action.body || action.message || '', lib, record, vars);
      if (!to) {
        notes.push('Skipped SMS (no phone number)');
        return;
      }
      if (dryRun) {
        notes.push(`[Dry run] SMS → ${to}: "${body.slice(0, 40)}"`);
        break;
      }
      const smsUrl = `sms:${to}?body=${encodeURIComponent(body)}`;
      if (typeof document !== 'undefined') {
        const a = document.createElement('a');
        a.href = smsUrl;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
      callbacks.notify(`Prepared SMS to ${to}`, 'success');
      notes.push(`SMS → ${to}`);
      break;
    }
    case 'copy_text': {
      const text = interpolateTemplate(action.value || action.message || '', lib, record, vars);
      if (!dryRun && text && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).catch(() => undefined);
      }
      notes.push(`${dryRun ? '[Dry run] Would copy' : 'Copied'} ${text.length} chars`);
      break;
    }
    case 'http_request': {
      const url = interpolateTemplate(action.httpUrl || action.value || '', lib, record, vars).trim();
      const method = (action.httpMethod || 'POST').toUpperCase();
      if (!url) {
        notes.push('Skipped REST API (missing URL)');
        return;
      }
      const varName = (action.responseVar || 'api_response').trim();
      if (dryRun) {
        vars[varName] = { simulated: true, url, method };
        vars[`${varName}_status`] = 200;
        notes.push(`[Dry run] Would call ${method} ${url}`);
        break;
      }
      let headers: Record<string, string> = {};
      if (action.httpHeaders?.trim()) {
        try {
          headers = JSON.parse(interpolateTemplate(action.httpHeaders, lib, record, vars));
        } catch {
          notes.push('Invalid HTTP headers JSON');
        }
      }
      const body = action.httpBody ? interpolateTemplate(action.httpBody, lib, record, vars) : '';
      const res = await fetch('/api/automation/webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, method, headers, body }),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json = (await res.json()) as { ok?: boolean; status?: number; data?: unknown; error?: string };
      if (json.ok === false && json.error) {
        throw new Error(json.error);
      }
      vars[varName] = json.data ?? json;
      vars[`${varName}_status`] = json.status ?? res.status;
      if (action.fieldKey && record?.__id && (action.targetLibraryId || lib?.id)) {
        const strRes = typeof json.data === 'object' ? JSON.stringify(json.data) : String(json.data ?? '');
        callbacks.updateRecordField(action.targetLibraryId || lib!.id, record.__id, action.fieldKey, strRes);
      }
      notes.push(`${method} ${json.status ?? res.status} → {${varName}}`);
      break;
    }
    case 'run_macro': {
      if (!action.macroId) return;
      const target = callbacks.getAutomations().find((a) => a.id === action.macroId);
      if (!target) {
        notes.push('Linked macro not found');
        return;
      }
      const childLog = await executeAutomationAsync(
        target,
        { trigger: 'manual_macro', libraryId: lib?.id, record, inputs: { ...vars } },
        callbacks,
        ctx.depth + 1,
        { dryRun, skipLog: dryRun }
      );
      if (childLog.outputs) {
        Object.assign(vars, childLog.outputs);
      }
      notes.push(`${dryRun ? '[Dry run] ' : ''}Ran macro "${target.name}"`);
      break;
    }
  }
}

export async function executeAutomationAsync(
  automation: AutomationDef,
  event: AutomationEvent,
  callbacks: AutomationCallbacks,
  depth = 0,
  options?: ExecuteAutomationOptions
): Promise<AutomationLogEntry> {
  const at = new Date().toISOString();
  const dryRun = Boolean(options?.dryRun);
  const skipLog = Boolean(options?.skipLog);
  if (depth > 4) {
    const log: AutomationLogEntry = {
      id: uid('alog'),
      automationId: automation.id,
      automationName: automation.name,
      trigger: event.trigger,
      libraryId: event.libraryId,
      recordId: event.record?.__id,
      status: 'error',
      summary: 'Stopped to prevent nested macro loop (depth > 4).',
      dryRun,
      at,
    };
    if (!skipLog) callbacks.recordRun(automation.id, log);
    return log;
  }

  const libs = callbacks.getLibraries();
  const lib = libs.find((l) => l.id === (event.libraryId || automation.libraryId));
  const record = event.record;

  // Seed declared inputs with defaults + caller-provided overrides
  const vars: Record<string, unknown> = {};
  (automation.inputs || []).forEach((inp) => {
    const supplied = event.inputs?.[inp.name];
    vars[inp.name] = coerceValue(supplied !== undefined ? supplied : inp.defaultValue ?? '', inp.dataType);
  });
  if (event.inputs) {
    Object.entries(event.inputs).forEach(([k, v]) => {
      if (!(k in vars)) vars[k] = v;
    });
  }

  const steps: AutomationStepTrace[] = [
    {
      id: uid('st'),
      phase: 'trigger',
      label: AUTOMATION_TRIGGER_META.find((t) => t.type === event.trigger)?.label || event.trigger,
      status: dryRun ? 'simulated' : 'passed',
      detail: record ? `Record ${record.__id} in ${lib?.name || event.libraryId || 'workspace'}` : `Scope: ${automation.scope}`,
    },
  ];

  const condMatched = evaluateAutomationConditions(automation, record, lib, vars);
  if (automation.conditions?.length) {
    automation.conditions.forEach((c) => {
      const ok = evalCondition(c, record, lib, vars);
      steps.push({
        id: uid('st'),
        phase: 'condition',
        label: `${c.fieldKey} ${c.op} ${c.value ?? ''}`.trim(),
        status: ok ? 'passed' : 'skipped',
        detail: ok ? 'Matched' : 'Did not match',
      });
    });
  }

  if (!condMatched) {
    const log: AutomationLogEntry = {
      id: uid('alog'),
      automationId: automation.id,
      automationName: automation.name,
      trigger: event.trigger,
      libraryId: lib?.id,
      recordId: record?.__id,
      status: 'skipped',
      summary: `${dryRun ? '[Dry run] ' : ''}Conditions did not match.`,
      steps,
      dryRun,
      at,
    };
    if (!skipLog) callbacks.recordRun(automation.id, log);
    return log;
  }

  const ctx: RunContext = {
    vars,
    outputs: {},
    stopped: false,
    notes: [],
    steps,
    callbacks,
    depth,
    dryRun,
  };
  let status: AutomationLogEntry['status'] = 'success';

  try {
    await runActionList(automation.actions, lib, record, ctx);
    if (ctx.hasError) status = 'error';
  } catch (err) {
    status = 'error';
    ctx.notes.push(err instanceof Error ? err.message : 'Action failed');
  }

  const log: AutomationLogEntry = {
    id: uid('alog'),
    automationId: automation.id,
    automationName: automation.name,
    trigger: event.trigger,
    libraryId: lib?.id,
    recordId: record?.__id,
    status,
    summary:
      ctx.notes.length > 0
        ? ctx.notes.join(' · ')
        : `${dryRun ? '[Dry run] ' : ''}Completed ${automation.actions.length} action(s).`,
    outputs: Object.keys(ctx.outputs).length > 0 ? ctx.outputs : undefined,
    steps: ctx.steps,
    dryRun,
    at,
  };
  if (!skipLog) callbacks.recordRun(automation.id, log);
  return log;
}

export function executeAutomation(
  automation: AutomationDef,
  event: AutomationEvent,
  callbacks: AutomationCallbacks,
  depth = 0
): AutomationLogEntry {
  void executeAutomationAsync(automation, event, callbacks, depth);
  return {
    id: uid('alog'),
    automationId: automation.id,
    automationName: automation.name,
    trigger: event.trigger,
    libraryId: event.libraryId,
    recordId: event.record?.__id,
    status: 'success',
    summary: `Started "${automation.name}".`,
    at: new Date().toISOString(),
  };
}

export function runMatchingAutomations(
  event: AutomationEvent,
  callbacks: AutomationCallbacks
): void {
  const automations = callbacks.getAutomations();
  for (const auto of automations) {
    if (matchesAutomationTrigger(auto, event)) {
      void executeAutomationAsync(auto, event, callbacks);
    }
  }
}

export interface AutomationPreset {
  id: string;
  name: string;
  description: string;
  scope: AutomationScope;
  trigger: AutomationTriggerType;
  actions: AutomationAction[];
}

export const AUTOMATION_PRESETS: AutomationPreset[] = [
  {
    id: 'notify_on_create',
    name: 'Welcome Toast on New Record',
    description: 'Shows a quick confirmation notification whenever a new record is created anywhere.',
    scope: 'global',
    trigger: 'record_created',
    actions: [
      { id: 'act_1', type: 'show_notification', message: 'New entry saved in {library_name} on {today}.' },
    ],
  },
  {
    id: 'if_else_branch_demo',
    name: 'If/Else Priority Alert',
    description: 'Branches on a condition to notify urgently or show a standard confirmation.',
    scope: 'library',
    trigger: 'record_created',
    actions: [
      {
        id: 'act_1',
        type: 'if_branch',
        condition: { id: 'c_1', fieldKey: 'priority', op: 'eq', value: 'High' },
        thenActions: [
          { id: 't_1', type: 'favorite_record' },
          { id: 't_2', type: 'device_notification', subject: 'High Priority Alert', body: 'Urgent entry in {library_name}.' },
        ],
        elseActions: [
          { id: 'e_1', type: 'show_notification', message: 'Added routine item to {library_name}.' },
        ],
      },
    ],
  },
  {
    id: 'math_date_expr_macro',
    name: 'Math & Date Expression Macro',
    description: 'Demonstrates arithmetic, string formatting, date addition, and typed output.',
    scope: 'global',
    trigger: 'manual_macro',
    actions: [
      { id: 'act_1', type: 'compute_expr', varName: 'next_week', varType: 'date', expression: 'DATE_ADD(TODAY(), 7, "days")' },
      { id: 'act_2', type: 'return_output', outputKey: 'reminder_date', expression: '{next_week}' },
      { id: 'act_3', type: 'show_notification', message: 'Next check-in date: {next_week}' },
    ],
  },
  {
    id: 'webhook_post_macro',
    name: 'REST API Webhook Sync',
    description: 'Sends a JSON POST request to any external REST API and stores the response.',
    scope: 'library',
    trigger: 'manual_macro',
    actions: [
      {
        id: 'act_1',
        type: 'http_request',
        httpMethod: 'POST',
        httpUrl: 'https://httpbin.org/post',
        httpHeaders: '{"Content-Type":"application/json"}',
        httpBody: '{"library":"{library_name}","date":"{today}","recordId":"{record_id}"}',
        responseVar: 'api_res',
      },
      { id: 'act_2', type: 'show_notification', message: 'Webhook finished with status {api_res_status}' },
    ],
  },
  {
    id: 'stamp_date_macro',
    name: 'Daily Digest',
    description: 'Runs once per day when you open Fieldbase to display a daily status digest.',
    scope: 'global',
    trigger: 'scheduled_daily',
    actions: [
      { id: 'act_1', type: 'device_notification', subject: 'Daily Digest ({today})', body: 'Review your active items and overdue reminders for {today}.' },
      { id: 'act_2', type: 'show_notification', message: 'Daily digest ready for {today}.' },
    ],
  },
  {
    id: 'overdue_reminder',
    name: 'Overdue Reminder',
    description: 'Loops through library records daily and alerts you when an item due date is past today.',
    scope: 'library',
    trigger: 'scheduled_daily',
    actions: [
      {
        id: 'act_1',
        type: 'for_each_record',
        loopActions: [
          {
            id: 'if_overdue',
            type: 'if_branch',
            condition: { id: 'c_od', fieldKey: 'due_date', op: 'lt', value: '{today}' },
            thenActions: [
              { id: 'n_od', type: 'show_notification', message: 'Overdue item in {library_name} (due {due_date})' },
            ],
            elseActions: [],
          },
        ],
      },
    ],
  },
  {
    id: 'auto_status_advance',
    name: 'Auto-Status Advance',
    description: 'When a record is updated, automatically stamps the updated date and notifies on completion.',
    scope: 'library',
    trigger: 'record_updated',
    actions: [
      {
        id: 'if_done',
        type: 'if_branch',
        condition: { id: 'c_st', fieldKey: 'status', op: 'eq', value: 'Done' },
        thenActions: [
          { id: 'fav_1', type: 'favorite_record' },
          { id: 'toast_1', type: 'show_notification', message: 'Marked complete in {library_name} on {today}!' },
        ],
        elseActions: [
          { id: 'toast_2', type: 'show_notification', message: 'Updated record in {library_name}.' },
        ],
      },
    ],
  },
  {
    id: 'webhook_summary',
    name: 'Webhook Summary',
    description: 'Sends a summary JSON payload to an external REST webhook with automatic retry on failure.',
    scope: 'library',
    trigger: 'manual_macro',
    actions: [
      {
        id: 'act_wh',
        type: 'http_request',
        httpMethod: 'POST',
        httpUrl: 'https://httpbin.org/post',
        httpHeaders: '{"Content-Type":"application/json"}',
        httpBody: '{"library":"{library_name}","recordId":"{record_id}","date":"{today}"}',
        responseVar: 'api_res',
        retryCount: 2,
        retryDelayMs: 600,
        onErrorMode: 'notify',
      },
      { id: 'act_out', type: 'return_output', outputKey: 'status', expression: '{api_res_status}' },
      { id: 'act_n', type: 'show_notification', message: 'Webhook summary sent (HTTP {api_res_status})' },
    ],
  },
];
