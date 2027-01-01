/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

function toRoman(num: number): string {
  if (!Number.isFinite(num) || num <= 0 || num >= 4000) return String(Math.floor(num) || 0);
  let n = Math.floor(num);
  const table: [number, string][] = [
    [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'],
    [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'],
    [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ];
  let out = '';
  for (const [val, sym] of table) {
    while (n >= val) {
      out += sym;
      n -= val;
    }
  }
  return out;
}

function toOrdinal(num: number): string {
  const n = Math.floor(num);
  if (!Number.isFinite(n)) return '0th';
  const mod100 = Math.abs(n) % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (Math.abs(n) % 10) {
    case 1: return `${n}st`;
    case 2: return `${n}nd`;
    case 3: return `${n}rd`;
    default: return `${n}th`;
  }
}

function toShortNumber(num: number): string {
  const abs = Math.abs(num);
  if (abs >= 1_000_000_000) return `${Math.round((num / 1_000_000_000) * 10) / 10}B`;
  if (abs >= 1_000_000) return `${Math.round((num / 1_000_000) * 10) / 10}M`;
  if (abs >= 1_000) return `${Math.round((num / 1_000) * 10) / 10}K`;
  return String(Math.round(num * 100) / 100);
}

export function isTruthyValue(raw: string): boolean {
  const s = String(raw ?? '').trim().toLowerCase();
  return ['true', '1', 'yes', 'on', 'y', 'checked'].includes(s);
}

export function computeStringOp(fn: string, text: string, arg1: string, arg2: string): string {
  const s = String(text ?? '');
  switch (fn) {
    case 'upper': return s.toUpperCase();
    case 'lower': return s.toLowerCase();
    case 'trim': return s.trim();
    case 'trim_start': return s.trimStart();
    case 'trim_end': return s.trimEnd();
    case 'length': return String(s.length);
    case 'replace': return arg1 ? s.split(arg1).join(arg2) : s;
    case 'replace_first': return arg1 ? s.replace(arg1, arg2) : s;
    case 'replace_regex': {
      try {
        return s.replace(new RegExp(arg1, 'gi'), arg2);
      } catch {
        return s;
      }
    }
    case 'slice': {
      const start = Number(arg1) || 0;
      const end = arg2 !== '' && Number.isFinite(Number(arg2)) ? Number(arg2) : undefined;
      return s.slice(start, end);
    }
    case 'split_pick': {
      const sep = arg1 || ',';
      const idx = Number(arg2) || 0;
      const parts = s.split(sep);
      return (parts[idx < 0 ? parts.length + idx : idx] ?? '').trim();
    }
    case 'split_list': {
      const sep = arg1 || ' ';
      return s.split(sep).map((p) => p.trim()).filter(Boolean).join(', ');
    }
    case 'concat': return `${s}${arg1}${arg2}`;
    case 'pad_start': {
      const len = Math.max(0, Math.min(128, Number(arg1) || 0));
      return s.padStart(len, arg2 || '0');
    }
    case 'pad_end': {
      const len = Math.max(0, Math.min(128, Number(arg1) || 0));
      return s.padEnd(len, arg2 || ' ');
    }
    case 'repeat': {
      const n = Math.max(0, Math.min(50, Math.floor(Number(arg1) || 1)));
      return s.repeat(n);
    }
    case 'reverse': return Array.from(s).reverse().join('');
    case 'slugify':
      return s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    case 'title_case':
      return s.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
    case 'capitalize':
      return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
    case 'camel_case': {
      const words = s.trim().split(/[^a-zA-Z0-9]+/).filter(Boolean);
      return words
        .map((w, i) => (i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
        .join('');
    }
    case 'snake_case':
      return s
        .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
    case 'kebab_case':
      return s
        .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    case 'starts_with': return String(s.toLowerCase().startsWith(arg1.toLowerCase()));
    case 'ends_with': return String(s.toLowerCase().endsWith(arg1.toLowerCase()));
    case 'contains': return String(s.toLowerCase().includes(arg1.toLowerCase()));
    case 'index_of': return String(s.toLowerCase().indexOf(arg1.toLowerCase()));
    case 'last_index_of': return String(s.toLowerCase().lastIndexOf(arg1.toLowerCase()));
    case 'contains_count': return arg1 ? String(s.split(arg1).length - 1) : '0';
    case 'word_count': return String(s.trim() ? s.trim().split(/\s+/).length : 0);
    case 'remove_digits': return s.replace(/\d+/g, '');
    case 'only_digits': return s.replace(/\D+/g, '');
    case 'only_letters': return s.replace(/[^a-zA-Z\s]+/g, '');
    case 'strip_html': return s.replace(/<[^>]*>/g, '');
    case 'initials':
      return s
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 3)
        .map((w) => w.charAt(0).toUpperCase())
        .join('');
    case 'truncate': {
      const maxLen = Math.max(1, Number(arg1) || 40);
      const suffix = arg2 || '…';
      return s.length > maxLen ? s.slice(0, maxLen).trimEnd() + suffix : s;
    }
    case 'is_empty': return String(s.length === 0);
    case 'is_blank': return String(s.trim().length === 0);
    default: return s;
  }
}

export function computeIntOp(fn: string, valRaw: string, arg1: string, arg2: string): string {
  const cleaned = String(valRaw ?? '').replace(/[, $%]/g, '').trim();
  const n = Number(cleaned);
  const a1 = Number(arg1);
  const a2 = Number(arg2);
  const valid = cleaned !== '' && Number.isFinite(n);

  switch (fn) {
    case 'to_int': return String(valid ? Math.trunc(n) : 0);
    case 'to_float': {
      if (!valid) return '0';
      const dec = Number.isFinite(a1) ? Math.max(0, Math.min(8, Math.floor(a1))) : 2;
      return String(Math.round(n * Math.pow(10, dec)) / Math.pow(10, dec));
    }
    case 'round': {
      const dec = Number.isFinite(a1) ? Math.max(0, Math.min(6, Math.floor(a1))) : 0;
      const f = Math.pow(10, dec);
      return valid ? String(Math.round(n * f) / f) : '0';
    }
    case 'floor': return valid ? String(Math.floor(n)) : '0';
    case 'ceil': return valid ? String(Math.ceil(n)) : '0';
    case 'trunc': return valid ? String(Math.trunc(n)) : '0';
    case 'abs': return valid ? String(Math.abs(n)) : '0';
    case 'sign': return valid ? String(Math.sign(n)) : '0';
    case 'add': return String(Math.round(((valid ? n : 0) + (Number.isFinite(a1) ? a1 : 0)) * 10000) / 10000);
    case 'sub': return String(Math.round(((valid ? n : 0) - (Number.isFinite(a1) ? a1 : 0)) * 10000) / 10000);
    case 'mul': return String(Math.round(((valid ? n : 0) * (Number.isFinite(a1) ? a1 : 1)) * 10000) / 10000);
    case 'div': {
      if (!valid || !Number.isFinite(a1) || a1 === 0) return '0';
      return String(Math.round((n / a1) * 10000) / 10000);
    }
    case 'mod': {
      if (!valid || !Number.isFinite(a1) || a1 === 0) return '0';
      return String(n % a1);
    }
    case 'pow': return valid ? String(Math.round(Math.pow(n, Number.isFinite(a1) ? a1 : 2) * 10000) / 10000) : '0';
    case 'sqrt': return valid && n >= 0 ? String(Math.round(Math.sqrt(n) * 10000) / 10000) : '0';
    case 'clamp': {
      if (!valid) return '0';
      const lo = Number.isFinite(a1) ? a1 : 0;
      const hi = Number.isFinite(a2) ? a2 : 100;
      return String(Math.max(lo, Math.min(hi, n)));
    }
    case 'is_even': return String(valid && Math.floor(n) % 2 === 0);
    case 'is_odd': return String(valid && Math.abs(Math.floor(n) % 2) === 1);
    case 'is_positive': return String(valid && n > 0);
    case 'is_negative': return String(valid && n < 0);
    case 'is_integer': return String(valid && Number.isInteger(n));
    case 'is_between': {
      const lo = Number.isFinite(a1) ? a1 : 0;
      const hi = Number.isFinite(a2) ? a2 : 100;
      return String(valid && n >= Math.min(lo, hi) && n <= Math.max(lo, hi));
    }
    case 'format_currency': {
      const sym = arg1 || '$';
      const dec = Number.isFinite(a2) ? Math.max(0, Math.min(4, Math.floor(a2))) : 2;
      return `${sym}${(valid ? n : 0).toLocaleString(undefined, { minimumFractionDigits: dec, maximumFractionDigits: dec })}`;
    }
    case 'format_percent': {
      const dec = Number.isFinite(a1) ? Math.max(0, Math.min(4, Math.floor(a1))) : 1;
      const pct = valid ? n : 0;
      return `${pct.toFixed(dec)}%`;
    }
    case 'format_fixed': {
      const dec = Number.isFinite(a1) ? Math.max(0, Math.min(8, Math.floor(a1))) : 2;
      return (valid ? n : 0).toFixed(dec);
    }
    case 'to_ordinal': return toOrdinal(valid ? n : 0);
    case 'to_roman': return toRoman(valid ? n : 0);
    case 'to_short': return toShortNumber(valid ? n : 0);
    default: return valid ? String(n) : '0';
  }
}

export function computeDateCalc(baseRaw: string, amountRaw: string, unit: string): string {
  const parsedBase = baseRaw && !Number.isNaN(Date.parse(baseRaw)) ? new Date(baseRaw) : new Date();
  const d = new Date(parsedBase.getTime());
  const amt = Number(amountRaw) || 0;

  const parseOther = () =>
    amountRaw && !Number.isNaN(Date.parse(amountRaw)) ? new Date(amountRaw) : new Date();

  const fmtPad = (x: number) => String(x).padStart(2, '0');
  const isoDate = (dt: Date) => `${dt.getFullYear()}-${fmtPad(dt.getMonth() + 1)}-${fmtPad(dt.getDate())}`;

  switch (unit) {
    case 'days':
    case 'add_days':
      d.setDate(d.getDate() + amt);
      return isoDate(d);
    case 'weeks':
    case 'add_weeks':
      d.setDate(d.getDate() + amt * 7);
      return isoDate(d);
    case 'months':
    case 'add_months':
      d.setMonth(d.getMonth() + amt);
      return isoDate(d);
    case 'years':
    case 'add_years':
      d.setFullYear(d.getFullYear() + amt);
      return isoDate(d);
    case 'hours':
    case 'add_hours':
      d.setHours(d.getHours() + amt);
      return d.toISOString().slice(0, 16).replace('T', ' ');
    case 'minutes':
    case 'add_minutes':
      d.setMinutes(d.getMinutes() + amt);
      return d.toISOString().slice(0, 16).replace('T', ' ');
    case 'diff_days': {
      const other = parseOther();
      return String(Math.round((other.getTime() - d.getTime()) / 86_400_000));
    }
    case 'diff_hours': {
      const other = parseOther();
      return String(Math.round(((other.getTime() - d.getTime()) / 3_600_000) * 10) / 10);
    }
    case 'diff_minutes': {
      const other = parseOther();
      return String(Math.round((other.getTime() - d.getTime()) / 60_000));
    }
    case 'diff_months': {
      const other = parseOther();
      return String((other.getFullYear() - d.getFullYear()) * 12 + (other.getMonth() - d.getMonth()));
    }
    case 'diff_years': {
      const other = parseOther();
      return String(Math.round(((other.getTime() - d.getTime()) / (86_400_000 * 365.25)) * 10) / 10);
    }
    case 'format': {
      const fmt = (amountRaw || 'YYYY-MM-DD').trim();
      if (fmt === 'DD/MM/YYYY') return `${fmtPad(d.getDate())}/${fmtPad(d.getMonth() + 1)}/${d.getFullYear()}`;
      if (fmt === 'MM/DD/YYYY') return `${fmtPad(d.getMonth() + 1)}/${fmtPad(d.getDate())}/${d.getFullYear()}`;
      if (fmt === 'time') return `${fmtPad(d.getHours())}:${fmtPad(d.getMinutes())}`;
      if (fmt === 'datetime') return `${isoDate(d)} ${fmtPad(d.getHours())}:${fmtPad(d.getMinutes())}`;
      if (fmt === 'iso') return d.toISOString();
      if (fmt === 'long') return d.toLocaleDateString(undefined, { weekday: 'short', year: 'numeric', month: 'long', day: 'numeric' });
      if (fmt === 'short') return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
      return isoDate(d);
    }
    case 'get_year': return String(d.getFullYear());
    case 'get_month': return String(d.getMonth() + 1);
    case 'get_month_name': return d.toLocaleDateString(undefined, { month: 'long' });
    case 'get_day': return String(d.getDate());
    case 'get_weekday': return d.toLocaleDateString(undefined, { weekday: 'long' });
    case 'get_hour': return String(d.getHours());
    case 'get_minute': return String(d.getMinutes());
    case 'get_quarter': return `Q${Math.floor(d.getMonth() / 3) + 1}`;
    case 'get_week_number': {
      const tmp = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
      const dayNum = tmp.getUTCDay() || 7;
      tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
      const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
      return String(Math.ceil(((tmp.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7));
    }
    case 'start_of_day': return `${isoDate(d)} 00:00`;
    case 'end_of_day': return `${isoDate(d)} 23:59`;
    case 'start_of_month': return `${d.getFullYear()}-${fmtPad(d.getMonth() + 1)}-01`;
    case 'end_of_month': {
      const eom = new Date(d.getFullYear(), d.getMonth() + 1, 0);
      return isoDate(eom);
    }
    case 'start_of_year': return `${d.getFullYear()}-01-01`;
    case 'end_of_year': return `${d.getFullYear()}-12-31`;
    case 'is_past': return String(d.getTime() < Date.now());
    case 'is_future': return String(d.getTime() > Date.now());
    case 'is_today': return String(isoDate(d) === isoDate(new Date()));
    case 'is_weekend': return String(d.getDay() === 0 || d.getDay() === 6);
    case 'is_leap_year': {
      const y = d.getFullYear();
      return String((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0);
    }
    case 'age_years': {
      const now = new Date();
      let age = now.getFullYear() - d.getFullYear();
      const m = now.getMonth() - d.getMonth();
      if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age -= 1;
      return String(Math.max(0, age));
    }
    case 'relative': {
      const diffDays = Math.round((d.getTime() - Date.now()) / 86_400_000);
      if (diffDays === 0) return 'today';
      if (diffDays === 1) return 'tomorrow';
      if (diffDays === -1) return 'yesterday';
      return diffDays > 0 ? `in ${diffDays} days` : `${Math.abs(diffDays)} days ago`;
    }
    case 'to_unix': return String(Math.floor(d.getTime() / 1000));
    case 'from_unix': {
      const num = Number(baseRaw) || 0;
      const dt = new Date(num < 1e12 ? num * 1000 : num);
      return isoDate(dt);
    }
    default:
      d.setDate(d.getDate() + amt);
      return isoDate(d);
  }
}

export function computeListOp(fn: string, items: string[], arg1: string, arg2 = ''): string {
  switch (fn) {
    case 'length': return String(items.length);
    case 'is_empty': return String(items.length === 0);
    case 'first': return items[0] ?? '';
    case 'last': return items[items.length - 1] ?? '';
    case 'get_index': {
      const idx = Number(arg1);
      if (!Number.isFinite(idx)) return items[0] ?? '';
      return items[idx < 0 ? items.length + idx : idx] ?? '';
    }
    case 'slice': {
      const start = Number(arg1) || 0;
      const end = arg2 !== '' && Number.isFinite(Number(arg2)) ? Number(arg2) : undefined;
      return items.slice(start, end).join(', ');
    }
    case 'push': return [...items, arg1].filter(Boolean).join(', ');
    case 'unshift': return [arg1, ...items].filter(Boolean).join(', ');
    case 'pop': return items.slice(0, -1).join(', ');
    case 'shift': return items.slice(1).join(', ');
    case 'sort_asc':
      return [...items].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).join(', ');
    case 'sort_desc':
      return [...items].sort((a, b) => b.localeCompare(a, undefined, { numeric: true })).join(', ');
    case 'unique': return Array.from(new Set(items)).join(', ');
    case 'reverse': return [...items].reverse().join(', ');
    case 'shuffle': {
      const copy = [...items];
      for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy.join(', ');
    }
    case 'join': return items.join(arg1 || ' | ');
    case 'contains':
      return String(items.some((it) => it.toLowerCase() === arg1.toLowerCase()));
    case 'index_of':
      return String(items.findIndex((it) => it.toLowerCase() === arg1.toLowerCase()));
    case 'count_match':
      return String(items.filter((it) => it.toLowerCase() === arg1.toLowerCase()).length);
    case 'remove_item':
      return items.filter((it) => it.toLowerCase() !== arg1.toLowerCase()).join(', ');
    case 'remove_index': {
      const idx = Number(arg1);
      if (!Number.isFinite(idx)) return items.join(', ');
      return items.filter((_, i) => i !== idx).join(', ');
    }
    case 'replace_item':
      return items.map((it) => (it === arg1 ? arg2 : it)).join(', ');
    case 'filter_contains':
      return items.filter((it) => it.toLowerCase().includes(arg1.toLowerCase())).join(', ');
    case 'filter_not_empty':
      return items.filter((it) => it.trim() !== '').join(', ');
    case 'filter_gt': {
      const lim = Number(arg1);
      return items.filter((it) => Number.isFinite(Number(it)) && Number(it) > lim).join(', ');
    }
    case 'filter_lt': {
      const lim = Number(arg1);
      return items.filter((it) => Number.isFinite(Number(it)) && Number(it) < lim).join(', ');
    }
    case 'sum': {
      const total = items.reduce((acc, it) => acc + (Number(it) || 0), 0);
      return String(Math.round(total * 10000) / 10000);
    }
    case 'avg': {
      const nums = items.map(Number).filter((n) => Number.isFinite(n));
      if (nums.length === 0) return '0';
      return String(Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10000) / 10000);
    }
    case 'min': {
      const nums = items.map(Number).filter((n) => Number.isFinite(n));
      return nums.length ? String(Math.min(...nums)) : '';
    }
    case 'max': {
      const nums = items.map(Number).filter((n) => Number.isFinite(n));
      return nums.length ? String(Math.max(...nums)) : '';
    }
    case 'median': {
      const nums = items.map(Number).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
      if (!nums.length) return '0';
      const mid = Math.floor(nums.length / 2);
      return nums.length % 2 === 1 ? String(nums[mid]) : String((nums[mid - 1] + nums[mid]) / 2);
    }
    case 'to_json': return JSON.stringify(items);
    case 'from_json': {
      try {
        const arr = JSON.parse(items.join(', '));
        return Array.isArray(arr) ? arr.map(String).join(', ') : '';
      } catch {
        return items.join(', ');
      }
    }
    default: return items.join(', ');
  }
}

export function computeJsonOp(fn: string, sourceRaw: string, arg1: string, arg2: string): string {
  const tryParse = (s: string): Record<string, unknown> | unknown[] | null => {
    try {
      const parsed = JSON.parse(s);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown> | unknown[]) : null;
    } catch {
      return null;
    }
  };

  if (fn === 'is_valid') return String(tryParse(sourceRaw) !== null);
  const parsed = tryParse(sourceRaw);
  if (!parsed) return fn === 'keys' || fn === 'values' ? '' : sourceRaw;

  const parts = arg1.split('.').map((p) => p.trim()).filter(Boolean);

  switch (fn) {
    case 'get_path': {
      let cur: unknown = parsed;
      for (const p of parts) {
        if (cur && typeof cur === 'object' && p in (cur as Record<string, unknown>)) {
          cur = (cur as Record<string, unknown>)[p];
        } else {
          return arg2 || '';
        }
      }
      if (cur === null || cur === undefined) return arg2 || '';
      return typeof cur === 'object' ? JSON.stringify(cur) : String(cur);
    }
    case 'set_path': {
      if (Array.isArray(parsed) || parts.length === 0) return JSON.stringify(parsed);
      const copy: Record<string, unknown> = { ...(parsed as Record<string, unknown>) };
      let cur: Record<string, unknown> = copy;
      for (let i = 0; i < parts.length - 1; i += 1) {
        const p = parts[i];
        const next = cur[p];
        if (!next || typeof next !== 'object' || Array.isArray(next)) cur[p] = {};
        cur = cur[p] as Record<string, unknown>;
      }
      let typedVal: unknown = arg2;
      try {
        typedVal = JSON.parse(arg2);
      } catch {
        typedVal = arg2;
      }
      cur[parts[parts.length - 1]] = typedVal;
      return JSON.stringify(copy);
    }
    case 'delete_key': {
      if (Array.isArray(parsed)) return JSON.stringify(parsed);
      const copy = { ...(parsed as Record<string, unknown>) };
      delete copy[arg1.trim()];
      return JSON.stringify(copy);
    }
    case 'has_key':
      return String(!Array.isArray(parsed) && arg1.trim() in (parsed as Record<string, unknown>));
    case 'keys':
      return Array.isArray(parsed) ? parsed.map((_, i) => String(i)).join(', ') : Object.keys(parsed).join(', ');
    case 'values':
      return (Array.isArray(parsed) ? parsed : Object.values(parsed))
        .map((v) => (typeof v === 'object' ? JSON.stringify(v) : String(v ?? '')))
        .join(', ');
    case 'length':
      return String(Array.isArray(parsed) ? parsed.length : Object.keys(parsed).length);
    case 'merge': {
      const other = tryParse(arg1);
      if (!other || Array.isArray(parsed) || Array.isArray(other)) return JSON.stringify(parsed);
      return JSON.stringify({ ...parsed, ...other });
    }
    case 'prettify': return JSON.stringify(parsed, null, 2);
    case 'minify': return JSON.stringify(parsed);
    case 'to_query_string': {
      if (Array.isArray(parsed)) return '';
      const params = new URLSearchParams();
      for (const [k, v] of Object.entries(parsed)) params.set(k, String(v ?? ''));
      return params.toString();
    }
    default:
      return JSON.stringify(parsed);
  }
}

export function computeBooleanOp(fn: string, valueRaw: string, arg1: string): string {
  const a = isTruthyValue(valueRaw);
  const b = isTruthyValue(arg1);
  switch (fn) {
    case 'not':
    case 'toggle': return String(!a);
    case 'and': return String(a && b);
    case 'or': return String(a || b);
    case 'xor': return String(a !== b);
    case 'nand': return String(!(a && b));
    case 'nor': return String(!(a || b));
    case 'to_yes_no': return a ? 'Yes' : 'No';
    case 'to_one_zero': return a ? '1' : '0';
    default: return String(a);
  }
}

export function computeTypeConvert(mode: string, valueRaw: string, fallback: string): string {
  const s = String(valueRaw ?? '');
  switch (mode) {
    case 'to_string': return s || fallback;
    case 'to_int': {
      const n = parseInt(s.replace(/[, $%]/g, ''), 10);
      return Number.isFinite(n) ? String(n) : fallback || '0';
    }
    case 'to_float': {
      const n = parseFloat(s.replace(/[, $%]/g, ''));
      return Number.isFinite(n) ? String(n) : fallback || '0';
    }
    case 'to_bool': return String(isTruthyValue(s));
    case 'to_list':
      return s
        .split(/[\n,;|]+/)
        .map((p) => p.trim())
        .filter(Boolean)
        .join(', ');
    case 'to_json_string': return JSON.stringify(s);
    case 'to_date': {
      const ts = Date.parse(s);
      if (Number.isNaN(ts)) return fallback || '';
      return new Date(ts).toISOString().slice(0, 10);
    }
    case 'typeof': {
      const t = s.trim();
      if (!t) return 'empty';
      if (['true', 'false'].includes(t.toLowerCase())) return 'boolean';
      if (Number.isFinite(Number(t))) return Number.isInteger(Number(t)) ? 'integer' : 'number';
      if ((t.startsWith('{') && t.endsWith('}')) || (t.startsWith('[') && t.endsWith(']'))) {
        try {
          const p = JSON.parse(t);
          return Array.isArray(p) ? 'array' : 'object';
        } catch {
          return 'string';
        }
      }
      if (!Number.isNaN(Date.parse(t)) && /\d{4}-\d{2}-\d{2}/.test(t)) return 'date';
      return 'string';
    }
    case 'coalesce': return s.trim() ? s : fallback;
    default: return s;
  }
}

export function computeAdvancedMathShared(fn: string, valRaw: string, extraRaw: string): string {
  const v = Number(valRaw);
  const e = Number(extraRaw);
  const parts = String(valRaw ?? '')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n));

  switch (fn) {
    case 'round': {
      const dec = Number.isFinite(e) ? Math.max(0, Math.min(6, Math.floor(e))) : 0;
      const f = Math.pow(10, dec);
      return Number.isFinite(v) ? String(Math.round(v * f) / f) : '0';
    }
    case 'floor': return Number.isFinite(v) ? String(Math.floor(v)) : '0';
    case 'ceil': return Number.isFinite(v) ? String(Math.ceil(v)) : '0';
    case 'abs': return Number.isFinite(v) ? String(Math.abs(v)) : '0';
    case 'sqrt': return Number.isFinite(v) && v >= 0 ? String(Math.round(Math.sqrt(v) * 10000) / 10000) : '0';
    case 'min': {
      if (parts.length > 1) return String(Math.min(...parts));
      return Number.isFinite(v) && Number.isFinite(e) ? String(Math.min(v, e)) : String(v || 0);
    }
    case 'max': {
      if (parts.length > 1) return String(Math.max(...parts));
      return Number.isFinite(v) && Number.isFinite(e) ? String(Math.max(v, e)) : String(v || 0);
    }
    case 'avg': {
      if (parts.length === 0) return '0';
      const sum = parts.reduce((acc, n) => acc + n, 0);
      return String(Math.round((sum / parts.length) * 10000) / 10000);
    }
    case 'clamp': {
      const [lo, hi] = String(extraRaw ?? '').split(',').map((s) => Number(s.trim()));
      if (!Number.isFinite(v)) return '0';
      const minB = Number.isFinite(lo) ? lo : 0;
      const maxB = Number.isFinite(hi) ? hi : 100;
      return String(Math.max(minB, Math.min(maxB, v)));
    }
    default:
      return String(Number.isFinite(v) ? v : 0);
  }
}

export function validateValueShared(kind: string, value: string, extra: string): boolean {
  const v = String(value ?? '').trim();
  switch (kind) {
    case 'email': return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
    case 'url':
      try {
        const u = new URL(v);
        return u.protocol === 'http:' || u.protocol === 'https:';
      } catch {
        return false;
      }
    case 'number': return v !== '' && Number.isFinite(Number(v));
    case 'integer': return /^-?\d+$/.test(v);
    case 'phone': return /^[+\d][\d\s()-]{6,}$/.test(v);
    case 'date': return v !== '' && !Number.isNaN(Date.parse(v));
    case 'json':
      try {
        JSON.parse(v);
        return true;
      } catch {
        return false;
      }
    case 'min_length': return v.length >= (Number(extra) || 1);
    default: return v.length > 0;
  }
}
