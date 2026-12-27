/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Safe, zero-eval recursive-descent formula & arithmetic evaluator plus
 * duration formatting helpers and grouped function catalog.
 * Never executes arbitrary JavaScript or SQL.
 */

export function formatDuration(totalSeconds: number | string | null | undefined): string {
  if (totalSeconds === null || totalSeconds === undefined || totalSeconds === '') return '';
  const n = Math.floor(Number(totalSeconds));
  if (!Number.isFinite(n) || n < 0) return String(totalSeconds);
  const h = Math.floor(n / 3600);
  const m = Math.floor((n % 3600) / 60);
  const s = n % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function parseDuration(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  if (s.includes(':')) {
    const parts = s.split(':').map((p) => p.trim());
    if (parts.length !== 2 && parts.length !== 3) return null;
    const nums = parts.map((p) => (/^\d+$/.test(p) ? parseInt(p, 10) : NaN));
    if (nums.some((x) => !Number.isFinite(x) || x < 0)) return null;
    return nums.length === 2 ? nums[0] * 60 + nums[1] : nums[0] * 3600 + nums[1] * 60 + nums[2];
  }
  if (!/^\d+$/.test(s)) return null;
  return parseInt(s, 10);
}

export interface FormulaFunctionDef {
  name: string;
  signature: string;
  description: string;
  snippet: string;
}

export interface FormulaFunctionGroup {
  id: 'math' | 'datetime' | 'strings' | 'logical';
  label: string;
  functions: FormulaFunctionDef[];
}

export const FORMULA_FUNCTION_GROUPS: FormulaFunctionGroup[] = [
  {
    id: 'math',
    label: 'Math',
    functions: [
      { name: 'ROUND', signature: 'ROUND(num, decimals)', description: 'Round a number to fixed decimals', snippet: 'ROUND(, 2)' },
      { name: 'FLOOR', signature: 'FLOOR(num)', description: 'Round down to nearest integer', snippet: 'FLOOR()' },
      { name: 'CEIL', signature: 'CEIL(num)', description: 'Round up to nearest integer', snippet: 'CEIL()' },
      { name: 'TRUNC', signature: 'TRUNC(num)', description: 'Remove fractional digits', snippet: 'TRUNC()' },
      { name: 'ABS', signature: 'ABS(num)', description: 'Absolute value', snippet: 'ABS()' },
      { name: 'SIGN', signature: 'SIGN(num)', description: 'Returns -1, 0, or 1', snippet: 'SIGN()' },
      { name: 'SQRT', signature: 'SQRT(num)', description: 'Square root', snippet: 'SQRT()' },
      { name: 'CBRT', signature: 'CBRT(num)', description: 'Cube root', snippet: 'CBRT()' },
      { name: 'POW', signature: 'POW(base, exp)', description: 'Raise base to exponent', snippet: 'POW(, 2)' },
      { name: 'EXP', signature: 'EXP(num)', description: 'Euler number raised to num', snippet: 'EXP()' },
      { name: 'LOG', signature: 'LOG(num)', description: 'Natural logarithm (ln)', snippet: 'LOG()' },
      { name: 'LOG10', signature: 'LOG10(num)', description: 'Base-10 logarithm', snippet: 'LOG10()' },
      { name: 'SIN', signature: 'SIN(rad)', description: 'Sine (radians)', snippet: 'SIN()' },
      { name: 'COS', signature: 'COS(rad)', description: 'Cosine (radians)', snippet: 'COS()' },
      { name: 'TAN', signature: 'TAN(rad)', description: 'Tangent (radians)', snippet: 'TAN()' },
      { name: 'MIN', signature: 'MIN(a, b, ...)', description: 'Smallest number', snippet: 'MIN(, )' },
      { name: 'MAX', signature: 'MAX(a, b, ...)', description: 'Largest number', snippet: 'MAX(, )' },
      { name: 'SUM', signature: 'SUM(a, b, ...)', description: 'Add all values', snippet: 'SUM(, )' },
      { name: 'AVG', signature: 'AVG(a, b, ...)', description: 'Average of values', snippet: 'AVG(, )' },
      { name: 'CLAMP', signature: 'CLAMP(num, min, max)', description: 'Constrain value between min and max', snippet: 'CLAMP(, 0, 100)' },
      { name: 'RAND', signature: 'RAND()', description: 'Random decimal between 0 and 1', snippet: 'RAND()' },
      { name: 'ISNAN', signature: 'ISNAN(val)', description: 'True if value is not a valid number', snippet: 'ISNAN()' },
      { name: 'ISFINITE', signature: 'ISFINITE(val)', description: 'True if finite number', snippet: 'ISFINITE()' },
      { name: 'TONUMBER', signature: 'TONUMBER(val)', description: 'Parse string as number', snippet: 'TONUMBER()' },
    ],
  },
  {
    id: 'datetime',
    label: 'Date / Time',
    functions: [
      { name: 'NOW', signature: 'NOW()', description: 'Current ISO date-time string', snippet: 'NOW()' },
      { name: 'TODAY', signature: 'TODAY()', description: 'Current YYYY-MM-DD date', snippet: 'TODAY()' },
      { name: 'YEAR', signature: 'YEAR(date)', description: 'Extract 4-digit year', snippet: 'YEAR()' },
      { name: 'MONTH', signature: 'MONTH(date)', description: 'Extract month (1-12)', snippet: 'MONTH()' },
      { name: 'DAY', signature: 'DAY(date)', description: 'Extract day of month (1-31)', snippet: 'DAY()' },
      { name: 'WEEKDAY', signature: 'WEEKDAY(date)', description: 'Day name (Sun-Sat)', snippet: 'WEEKDAY()' },
      { name: 'HOUR', signature: 'HOUR(date)', description: 'Extract hour (0-23)', snippet: 'HOUR()' },
      { name: 'MINUTE', signature: 'MINUTE(date)', description: 'Extract minute (0-59)', snippet: 'MINUTE()' },
      { name: 'SECOND', signature: 'SECOND(date)', description: 'Extract second (0-59)', snippet: 'SECOND()' },
      { name: 'TIMESTAMP', signature: 'TIMESTAMP(date)', description: 'Unix timestamp in milliseconds', snippet: 'TIMESTAMP()' },
      { name: 'DATEADD', signature: 'DATEADD(date, amount, unit)', description: 'Add days/months/years/hours/minutes', snippet: 'DATEADD(, 7, "days")' },
      { name: 'DATEDIFF', signature: 'DATEDIFF(date1, date2, unit)', description: 'Difference in days/hours/minutes/months/years', snippet: 'DATEDIFF(, , "days")' },
      { name: 'FORMATDATE', signature: 'FORMATDATE(date, fmt)', description: 'Format date (YYYY-MM-DD, DD/MM/YYYY, etc.)', snippet: 'FORMATDATE(, "YYYY-MM-DD")' },
    ],
  },
  {
    id: 'strings',
    label: 'Strings',
    functions: [
      { name: 'LOWER', signature: 'LOWER(text)', description: 'Convert text to lowercase', snippet: 'LOWER()' },
      { name: 'TOLOWERCASE', signature: 'TOLOWERCASE(text)', description: 'Alias for LOWER (JS toLowerCase)', snippet: 'TOLOWERCASE()' },
      { name: 'UPPER', signature: 'UPPER(text)', description: 'Convert text to uppercase', snippet: 'UPPER()' },
      { name: 'TOUPPERCASE', signature: 'TOUPPERCASE(text)', description: 'Alias for UPPER (JS toUpperCase)', snippet: 'TOUPPERCASE()' },
      { name: 'PROPER', signature: 'PROPER(text)', description: 'Capitalize each word (Title Case)', snippet: 'PROPER()' },
      { name: 'TRIM', signature: 'TRIM(text)', description: 'Remove leading and trailing spaces', snippet: 'TRIM()' },
      { name: 'TRIMSTART', signature: 'TRIMSTART(text)', description: 'Remove leading spaces', snippet: 'TRIMSTART()' },
      { name: 'TRIMEND', signature: 'TRIMEND(text)', description: 'Remove trailing spaces', snippet: 'TRIMEND()' },
      { name: 'CONCAT', signature: 'CONCAT(a, b, ...)', description: 'Join text and numbers together', snippet: 'CONCAT(, " ", )' },
      { name: 'LEN', signature: 'LEN(text)', description: 'Character length of text', snippet: 'LEN()' },
      { name: 'LENGTH', signature: 'LENGTH(text)', description: 'Alias for LEN (JS length)', snippet: 'LENGTH()' },
      { name: 'SUBSTRING', signature: 'SUBSTRING(text, start, end)', description: 'Extract characters between start and end', snippet: 'SUBSTRING(, 0, 5)' },
      { name: 'SLICE', signature: 'SLICE(text, start, end)', description: 'Slice text (supports negative indices)', snippet: 'SLICE(, 0, 5)' },
      { name: 'LEFT', signature: 'LEFT(text, count)', description: 'First N characters', snippet: 'LEFT(, 3)' },
      { name: 'RIGHT', signature: 'RIGHT(text, count)', description: 'Last N characters', snippet: 'RIGHT(, 3)' },
      { name: 'REPLACE', signature: 'REPLACE(text, search, repl)', description: 'Replace first match', snippet: 'REPLACE(, "", "")' },
      { name: 'REPLACEALL', signature: 'REPLACEALL(text, search, repl)', description: 'Replace all matches', snippet: 'REPLACEALL(, "", "")' },
      { name: 'INCLUDES', signature: 'INCLUDES(text, search)', description: 'True if text contains search', snippet: 'INCLUDES(, "")' },
      { name: 'CONTAINS', signature: 'CONTAINS(text, search)', description: 'Alias for INCLUDES', snippet: 'CONTAINS(, "")' },
      { name: 'STARTSWITH', signature: 'STARTSWITH(text, prefix)', description: 'True if text begins with prefix', snippet: 'STARTSWITH(, "")' },
      { name: 'ENDSWITH', signature: 'ENDSWITH(text, suffix)', description: 'True if text ends with suffix', snippet: 'ENDSWITH(, "")' },
      { name: 'INDEXOF', signature: 'INDEXOF(text, search)', description: 'First index of search (-1 if missing)', snippet: 'INDEXOF(, "")' },
      { name: 'LASTINDEXOF', signature: 'LASTINDEXOF(text, search)', description: 'Last index of search (-1 if missing)', snippet: 'LASTINDEXOF(, "")' },
      { name: 'PADSTART', signature: 'PADSTART(text, len, char)', description: 'Pad left to fixed length', snippet: 'PADSTART(, 5, "0")' },
      { name: 'PADEND', signature: 'PADEND(text, len, char)', description: 'Pad right to fixed length', snippet: 'PADEND(, 5, " ")' },
      { name: 'REPEAT', signature: 'REPEAT(text, count)', description: 'Repeat text N times', snippet: 'REPEAT(, 2)' },
      { name: 'CHARAT', signature: 'CHARAT(text, index)', description: 'Character at zero-based index', snippet: 'CHARAT(, 0)' },
      { name: 'SPLIT', signature: 'SPLIT(text, sep, index)', description: 'Split by separator and pick item', snippet: 'SPLIT(, ",", 0)' },
      { name: 'JOIN', signature: 'JOIN(sep, a, b, ...)', description: 'Join values using a separator', snippet: 'JOIN(", ", , )' },
      { name: 'TOSTRING', signature: 'TOSTRING(val)', description: 'Convert any value to text', snippet: 'TOSTRING()' },
    ],
  },
  {
    id: 'logical',
    label: 'Logical',
    functions: [
      { name: 'IF', signature: 'IF(cond, thenVal, elseVal)', description: 'Return thenVal if true else elseVal', snippet: 'IF(, "", "")' },
      { name: 'AND', signature: 'AND(a, b, ...)', description: 'True if every argument is truthy', snippet: 'AND(, )' },
      { name: 'OR', signature: 'OR(a, b, ...)', description: 'True if any argument is truthy', snippet: 'OR(, )' },
      { name: 'NOT', signature: 'NOT(val)', description: 'Invert boolean value', snippet: 'NOT()' },
      { name: 'SWITCH', signature: 'SWITCH(val, k1, v1, ..., fallback)', description: 'Match value against cases', snippet: 'SWITCH(, "a", 1, "b", 2, 0)' },
      { name: 'COALESCE', signature: 'COALESCE(a, b, ...)', description: 'First non-empty value', snippet: 'COALESCE(, "")' },
      { name: 'ISBLANK', signature: 'ISBLANK(val)', description: 'True if null or empty string', snippet: 'ISBLANK()' },
      { name: 'ISNUMBER', signature: 'ISNUMBER(val)', description: 'True if value is a valid number', snippet: 'ISNUMBER()' },
      { name: 'ISSTRING', signature: 'ISSTRING(val)', description: 'True if value is a string', snippet: 'ISSTRING()' },
      { name: 'EQ', signature: 'EQ(a, b)', description: 'True if equal', snippet: 'EQ(, )' },
      { name: 'NEQ', signature: 'NEQ(a, b)', description: 'True if not equal', snippet: 'NEQ(, )' },
    ],
  },
];

type TokType =
  | 'num'
  | 'str'
  | 'ident'
  | 'op'
  | 'lparen'
  | 'rparen'
  | 'comma'
  | 'eof';

interface Token {
  type: TokType;
  value: string;
}

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '{') {
      const end = expr.indexOf('}', i + 1);
      if (end === -1) throw new Error('Unclosed {field} reference.');
      const col = expr.slice(i + 1, end).trim();
      if (!col) throw new Error('Empty field reference {}.');
      tokens.push({ type: 'ident', value: col });
      i = end + 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      let out = '';
      while (j < expr.length && expr[j] !== quote) {
        if (expr[j] === '\\' && j + 1 < expr.length) {
          const nextCh = expr[j + 1];
          out += nextCh === 'n' ? '\n' : nextCh === 't' ? '\t' : nextCh;
          j += 2;
        } else {
          out += expr[j++];
        }
      }
      if (j >= expr.length) throw new Error('Unterminated string literal.');
      tokens.push({ type: 'str', value: out });
      i = j + 1;
      continue;
    }
    if (/\d/.test(ch) || (ch === '.' && /\d/.test(expr[i + 1] || ''))) {
      let j = i;
      while (j < expr.length && /[\d.]/.test(expr[j])) j++;
      tokens.push({ type: 'num', value: expr.slice(i, j) });
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let j = i;
      while (j < expr.length && /[A-Za-z0-9_]/.test(expr[j])) j++;
      tokens.push({ type: 'ident', value: expr.slice(i, j) });
      i = j;
      continue;
    }
    const three = expr.slice(i, i + 3);
    if (three === '===' || three === '!==') {
      tokens.push({ type: 'op', value: three === '===' ? '==' : '!=' });
      i += 3;
      continue;
    }
    const two = expr.slice(i, i + 2);
    if (['==', '!=', '<=', '>=', '&&', '||'].includes(two)) {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }
    if ('+-*/%<>!'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen', value: '(' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen', value: ')' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma', value: ',' });
      i++;
      continue;
    }
    throw new Error(`Unsupported character "${ch}" in expression.`);
  }
  tokens.push({ type: 'eof', value: '' });
  return tokens;
}

const toNum = (v: unknown): number => {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v === null || v === undefined || v === '') return 0;
  const cleaned = String(v).trim().replace(/,/g, '');
  const n = Number(cleaned);
  if (!Number.isFinite(n)) throw new Error(`Value "${v}" is not numeric.`);
  return n;
};

const toStr = (v: unknown): string => (v === null || v === undefined ? '' : String(v));

const isTruthy = (v: unknown): boolean => {
  if (v === null || v === undefined || v === false || v === 0 || v === '' || v === '0') return false;
  if (typeof v === 'string' && v.toLowerCase() === 'false') return false;
  return Boolean(v);
};

const parseDateSafe = (v: unknown): Date => {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v;
  const s = toStr(v).trim();
  if (!s) throw new Error('Date value is empty.');
  const num = Number(s);
  if (Number.isFinite(num) && /^\d{10,13}$/.test(s)) {
    return new Date(num);
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid date "${s}".`);
  return d;
};

const formatDatePattern = (d: Date, fmt: string): string => {
  const pad = (n: number, len = 2) => String(n).padStart(len, '0');
  return fmt
    .replace(/YYYY/g, String(d.getFullYear()))
    .replace(/MM/g, pad(d.getMonth() + 1))
    .replace(/DD/g, pad(d.getDate()))
    .replace(/HH/g, pad(d.getHours()))
    .replace(/mm/g, pad(d.getMinutes()))
    .replace(/ss/g, pad(d.getSeconds()));
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const SAFE_FNS: Record<string, (args: unknown[]) => unknown> = {
  // Math
  ROUND: (a) => {
    const num = toNum(a[0]);
    const d = Math.max(0, Math.min(10, Math.floor(toNum(a[1] ?? 0))));
    const factor = 10 ** d;
    return Math.round(num * factor) / factor;
  },
  FLOOR: (a) => Math.floor(toNum(a[0])),
  CEIL: (a) => Math.ceil(toNum(a[0])),
  TRUNC: (a) => Math.trunc(toNum(a[0])),
  ABS: (a) => Math.abs(toNum(a[0])),
  SIGN: (a) => Math.sign(toNum(a[0])),
  SQRT: (a) => {
    const n = toNum(a[0]);
    if (n < 0) throw new Error('SQRT of negative number.');
    return Math.sqrt(n);
  },
  CBRT: (a) => Math.cbrt(toNum(a[0])),
  POW: (a) => Math.pow(toNum(a[0]), toNum(a[1] ?? 1)),
  EXP: (a) => Math.exp(toNum(a[0])),
  LOG: (a) => {
    const n = toNum(a[0]);
    if (n <= 0) throw new Error('LOG requires a positive number.');
    return Math.log(n);
  },
  LOG10: (a) => {
    const n = toNum(a[0]);
    if (n <= 0) throw new Error('LOG10 requires a positive number.');
    return Math.log10(n);
  },
  SIN: (a) => Math.sin(toNum(a[0])),
  COS: (a) => Math.cos(toNum(a[0])),
  TAN: (a) => Math.tan(toNum(a[0])),
  MIN: (a) => (a.length ? Math.min(...a.map(toNum)) : null),
  MAX: (a) => (a.length ? Math.max(...a.map(toNum)) : null),
  SUM: (a) => a.reduce<number>((acc, x) => acc + toNum(x), 0),
  AVG: (a) => (a.length ? a.reduce<number>((acc, x) => acc + toNum(x), 0) / a.length : 0),
  CLAMP: (a) => {
    const n = toNum(a[0]);
    const lo = toNum(a[1]);
    const hi = toNum(a[2]);
    return Math.min(Math.max(n, lo), hi);
  },
  RAND: () => Math.random(),
  ISNAN: (a) => {
    if (a[0] === '' || a[0] === null || a[0] === undefined) return false;
    return Number.isNaN(Number(String(a[0]).replace(/,/g, '')));
  },
  ISFINITE: (a) => {
    const n = Number(String(a[0] ?? '').replace(/,/g, ''));
    return a[0] !== '' && a[0] !== null && a[0] !== undefined && Number.isFinite(n);
  },
  TONUMBER: (a) => toNum(a[0]),

  // Date / Time
  NOW: () => new Date().toISOString(),
  TODAY: () => new Date().toISOString().slice(0, 10),
  YEAR: (a) => parseDateSafe(a[0]).getFullYear(),
  MONTH: (a) => parseDateSafe(a[0]).getMonth() + 1,
  DAY: (a) => parseDateSafe(a[0]).getDate(),
  WEEKDAY: (a) => WEEKDAYS[parseDateSafe(a[0]).getDay()],
  HOUR: (a) => parseDateSafe(a[0]).getHours(),
  MINUTE: (a) => parseDateSafe(a[0]).getMinutes(),
  SECOND: (a) => parseDateSafe(a[0]).getSeconds(),
  TIMESTAMP: (a) => parseDateSafe(a[0]).getTime(),
  DATEADD: (a) => {
    const d = new Date(parseDateSafe(a[0]).getTime());
    const amount = toNum(a[1] ?? 0);
    const unit = toStr(a[2] || 'days').toLowerCase();
    if (unit.startsWith('year')) d.setFullYear(d.getFullYear() + Math.trunc(amount));
    else if (unit.startsWith('month')) d.setMonth(d.getMonth() + Math.trunc(amount));
    else if (unit.startsWith('week')) d.setDate(d.getDate() + Math.trunc(amount * 7));
    else if (unit.startsWith('hour')) d.setHours(d.getHours() + Math.trunc(amount));
    else if (unit.startsWith('min')) d.setMinutes(d.getMinutes() + Math.trunc(amount));
    else if (unit.startsWith('sec')) d.setSeconds(d.getSeconds() + Math.trunc(amount));
    else d.setDate(d.getDate() + Math.trunc(amount));
    return unit.startsWith('hour') || unit.startsWith('min') || unit.startsWith('sec')
      ? d.toISOString()
      : d.toISOString().slice(0, 10);
  },
  DATEDIFF: (a) => {
    const d1 = parseDateSafe(a[0]);
    const d2 = parseDateSafe(a[1]);
    const unit = toStr(a[2] || 'days').toLowerCase();
    const diffMs = d2.getTime() - d1.getTime();
    if (unit.startsWith('sec')) return Math.round((diffMs / 1000) * 100) / 100;
    if (unit.startsWith('min')) return Math.round((diffMs / 60000) * 100) / 100;
    if (unit.startsWith('hour')) return Math.round((diffMs / 3600000) * 100) / 100;
    if (unit.startsWith('week')) return Math.round((diffMs / (86400000 * 7)) * 100) / 100;
    if (unit.startsWith('month')) {
      return (d2.getFullYear() - d1.getFullYear()) * 12 + (d2.getMonth() - d1.getMonth());
    }
    if (unit.startsWith('year')) return d2.getFullYear() - d1.getFullYear();
    return Math.round((diffMs / 86400000) * 100) / 100;
  },
  FORMATDATE: (a) => formatDatePattern(parseDateSafe(a[0]), toStr(a[1] || 'YYYY-MM-DD')),

  // Strings
  UPPER: (a) => toStr(a[0]).toUpperCase(),
  TOUPPERCASE: (a) => toStr(a[0]).toUpperCase(),
  LOWER: (a) => toStr(a[0]).toLowerCase(),
  TOLOWERCASE: (a) => toStr(a[0]).toLowerCase(),
  PROPER: (a) =>
    toStr(a[0])
      .toLowerCase()
      .replace(/\b\w/g, (ch) => ch.toUpperCase()),
  TRIM: (a) => toStr(a[0]).trim(),
  TRIMSTART: (a) => toStr(a[0]).trimStart(),
  TRIMEND: (a) => toStr(a[0]).trimEnd(),
  LEN: (a) => toStr(a[0]).length,
  LENGTH: (a) => toStr(a[0]).length,
  CONCAT: (a) => a.map(toStr).join(''),
  SUBSTRING: (a) => {
    const s = toStr(a[0]);
    const start = Math.floor(toNum(a[1] ?? 0));
    const end = a[2] === undefined ? undefined : Math.floor(toNum(a[2]));
    return s.substring(start, end);
  },
  SLICE: (a) => {
    const s = toStr(a[0]);
    const start = Math.floor(toNum(a[1] ?? 0));
    const end = a[2] === undefined ? undefined : Math.floor(toNum(a[2]));
    return s.slice(start, end);
  },
  LEFT: (a) => toStr(a[0]).slice(0, Math.max(0, Math.floor(toNum(a[1] ?? 0)))),
  RIGHT: (a) => {
    const s = toStr(a[0]);
    const n = Math.max(0, Math.floor(toNum(a[1] ?? 0)));
    return n === 0 ? '' : s.slice(-n);
  },
  REPLACE: (a) => toStr(a[0]).replace(toStr(a[1]), toStr(a[2])),
  REPLACEALL: (a) => toStr(a[0]).split(toStr(a[1])).join(toStr(a[2])),
  INCLUDES: (a) => toStr(a[0]).includes(toStr(a[1])),
  CONTAINS: (a) => toStr(a[0]).includes(toStr(a[1])),
  STARTSWITH: (a) => toStr(a[0]).startsWith(toStr(a[1])),
  ENDSWITH: (a) => toStr(a[0]).endsWith(toStr(a[1])),
  INDEXOF: (a) => toStr(a[0]).indexOf(toStr(a[1])),
  LASTINDEXOF: (a) => toStr(a[0]).lastIndexOf(toStr(a[1])),
  PADSTART: (a) =>
    toStr(a[0]).padStart(Math.max(0, Math.min(200, Math.floor(toNum(a[1] ?? 0)))), toStr(a[2] ?? ' ')),
  PADEND: (a) =>
    toStr(a[0]).padEnd(Math.max(0, Math.min(200, Math.floor(toNum(a[1] ?? 0)))), toStr(a[2] ?? ' ')),
  REPEAT: (a) => toStr(a[0]).repeat(Math.max(0, Math.min(50, Math.floor(toNum(a[1] ?? 1))))),
  CHARAT: (a) => toStr(a[0]).charAt(Math.floor(toNum(a[1] ?? 0))),
  SPLIT: (a) => {
    const parts = toStr(a[0]).split(toStr(a[1] ?? ','));
    const idx = Math.floor(toNum(a[2] ?? 0));
    return parts[idx] ?? '';
  },
  JOIN: (a) => a.slice(1).map(toStr).join(toStr(a[0] ?? ', ')),
  TOSTRING: (a) => toStr(a[0]),

  // Logical
  IF: (a) => (isTruthy(a[0]) ? a[1] ?? null : a[2] ?? null),
  AND: (a) => a.every(isTruthy),
  OR: (a) => a.some(isTruthy),
  NOT: (a) => !isTruthy(a[0]),
  SWITCH: (a) => {
    const target = a[0];
    for (let i = 1; i + 1 < a.length; i += 2) {
      if (target === a[i] || toStr(target) === toStr(a[i])) return a[i + 1];
    }
    return a.length % 2 === 0 ? a[a.length - 1] : null;
  },
  COALESCE: (a) => {
    for (const x of a) {
      if (x !== null && x !== undefined && x !== '') return x;
    }
    return null;
  },
  ISBLANK: (a) => a[0] === null || a[0] === undefined || String(a[0]).trim() === '',
  ISNUMBER: (a) => {
    if (typeof a[0] === 'number') return Number.isFinite(a[0]);
    if (a[0] === null || a[0] === undefined || String(a[0]).trim() === '') return false;
    return Number.isFinite(Number(String(a[0]).trim().replace(/,/g, '')));
  },
  ISSTRING: (a) => typeof a[0] === 'string',
  EQ: (a) => a[0] === a[1] || toStr(a[0]) === toStr(a[1]),
  NEQ: (a) => a[0] !== a[1] && toStr(a[0]) !== toStr(a[1]),
};

export function buildFieldAliasMap(fields?: Array<{ key: string; label?: string }>): Record<string, string> {
  const map: Record<string, string> = {};
  if (!fields) return map;
  for (const f of fields) {
    map[f.key.toLowerCase()] = f.key;
    if (f.label) {
      const cleanLabel = f.label.trim().toLowerCase();
      if (cleanLabel && !(cleanLabel in map)) {
        map[cleanLabel] = f.key;
      }
    }
  }
  return map;
}

function lookupRecordValue(
  ref: string,
  record: Record<string, unknown>,
  aliasMap?: Record<string, string>
): unknown {
  if (Object.prototype.hasOwnProperty.call(record, ref)) return record[ref];
  const lower = ref.trim().toLowerCase();
  const mappedKey = aliasMap?.[lower];
  if (mappedKey && Object.prototype.hasOwnProperty.call(record, mappedKey)) return record[mappedKey];
  for (const k of Object.keys(record)) {
    if (k.toLowerCase() === lower) return record[k];
  }
  return null;
}

export function evaluateSafeFormula(
  expression: string,
  record: Record<string, unknown>,
  fields?: Array<{ key: string; label?: string }>
): { value: string | number | boolean | null; error: string | null } {
  const expr = expression.trim();
  if (!expr) return { value: null, error: null };
  if (expr.length > 2000) return { value: null, error: 'Formula is too long (max 2000 characters).' };

  const aliasMap = buildFieldAliasMap(fields);

  try {
    const tokens = tokenize(expr);
    let pos = 0;
    const peek = () => tokens[pos];
    const next = () => tokens[pos++];

    const parsePrimary = (): unknown => {
      const tok = peek();
      if (tok.type === 'num') {
        next();
        const v = Number(tok.value);
        if (!Number.isFinite(v)) throw new Error('Invalid number.');
        return v;
      }
      if (tok.type === 'str') {
        next();
        return tok.value;
      }
      if (tok.type === 'lparen') {
        next();
        const val = parseOr();
        if (peek().type !== 'rparen') throw new Error('Missing closing parenthesis.');
        next();
        return val;
      }
      if (tok.type === 'ident') {
        next();
        if (peek().type === 'lparen') {
          const fnName = tok.value.toUpperCase();
          const fn = SAFE_FNS[fnName];
          if (!fn) throw new Error(`Unsupported function "${tok.value}".`);
          next();
          const args: unknown[] = [];
          if (peek().type !== 'rparen') {
            args.push(parseOr());
            while (peek().type === 'comma') {
              next();
              args.push(parseOr());
            }
          }
          if (peek().type !== 'rparen') throw new Error('Missing closing parenthesis.');
          next();
          return fn(args);
        }
        const lower = tok.value.toLowerCase();
        if (lower === 'true') return true;
        if (lower === 'false') return false;
        if (lower === 'null' || lower === 'none') return null;
        return lookupRecordValue(tok.value, record, aliasMap);
      }
      throw new Error('Unexpected token in expression.');
    };

    const parseUnary = (): unknown => {
      const tok = peek();
      if (tok.type === 'op' && tok.value === '!') {
        next();
        return !isTruthy(parseUnary());
      }
      if (tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
        next();
        const v = toNum(parseUnary());
        return tok.value === '-' ? -v : v;
      }
      return parsePrimary();
    };

    const parseMul = (): unknown => {
      let left = parseUnary();
      while (peek().type === 'op' && ['*', '/', '%'].includes(peek().value)) {
        const op = next().value;
        const right = toNum(parseUnary());
        const l = toNum(left);
        if ((op === '/' || op === '%') && right === 0) throw new Error('Division by zero.');
        left = op === '*' ? l * right : op === '/' ? l / right : l % right;
      }
      return left;
    };

    const parseAdd = (): unknown => {
      let left = parseMul();
      while (peek().type === 'op' && ['+', '-'].includes(peek().value)) {
        const op = next().value;
        const right = parseMul();
        if (op === '+' && (typeof left === 'string' || typeof right === 'string')) {
          left = toStr(left) + toStr(right);
        } else {
          left = op === '+' ? toNum(left) + toNum(right) : toNum(left) - toNum(right);
        }
      }
      return left;
    };

    const parseComparison = (): unknown => {
      const left = parseAdd();
      if (peek().type === 'op' && ['==', '!=', '<', '<=', '>', '>='].includes(peek().value)) {
        const op = next().value;
        const right = parseAdd();
        if (op === '==') return left === right || toStr(left) === toStr(right);
        if (op === '!=') return left !== right && toStr(left) !== toStr(right);
        const l = toNum(left);
        const r = toNum(right);
        if (op === '<') return l < r;
        if (op === '<=') return l <= r;
        if (op === '>') return l > r;
        if (op === '>=') return l >= r;
      }
      return left;
    };

    const parseAnd = (): unknown => {
      let left = parseComparison();
      while (peek().type === 'op' && peek().value === '&&') {
        next();
        const right = parseComparison();
        left = isTruthy(left) && isTruthy(right);
      }
      return left;
    };

    const parseOr = (): unknown => {
      let left = parseAnd();
      while (peek().type === 'op' && peek().value === '||') {
        next();
        const right = parseAnd();
        left = isTruthy(left) || isTruthy(right);
      }
      return left;
    };

    const result = parseOr();
    if (peek().type !== 'eof') {
      throw new Error('Unexpected trailing input in expression.');
    }
    if (typeof result === 'number') {
      if (!Number.isFinite(result)) return { value: null, error: 'Result is not finite.' };
      return { value: Math.round(result * 1e8) / 1e8, error: null };
    }
    if (typeof result === 'string' || typeof result === 'boolean' || result === null) {
      return { value: result, error: null };
    }
    return { value: String(result), error: null };
  } catch (err) {
    return { value: null, error: err instanceof Error ? err.message : 'Invalid formula.' };
  }
}

export function evaluateCalculatorExpression(expr: string): { value: number | null; error: string | null } {
  if (!expr.trim()) return { value: null, error: null };
  if (!/^[0-9+\-*/%.()\s]+$/.test(expr)) {
    return { value: null, error: 'Only numbers and + - * / % ( ) are allowed.' };
  }
  const res = evaluateSafeFormula(expr, {});
  if (res.error) return { value: null, error: res.error };
  if (typeof res.value !== 'number') return { value: null, error: 'Expression must evaluate to a number.' };
  return { value: res.value, error: null };
}
