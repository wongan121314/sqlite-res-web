/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { FieldDef, FilterCondition } from '../types/database';

export type DatePresetOp =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'last_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'last_year'
  | 'last_7_days'
  | 'last_30_days'
  | 'on_or_after'
  | 'on_or_before';

export const DATE_FILTER_PRESETS: Array<{ op: DatePresetOp; label: string; needsValue?: boolean }> = [
  { op: 'today', label: 'Today' },
  { op: 'yesterday', label: 'Yesterday' },
  { op: 'this_week', label: 'This week' },
  { op: 'last_week', label: 'Previous week' },
  { op: 'last_7_days', label: 'Last 7 days' },
  { op: 'this_month', label: 'This month' },
  { op: 'last_month', label: 'Previous month' },
  { op: 'last_30_days', label: 'Last 30 days' },
  { op: 'this_year', label: 'This year' },
  { op: 'last_year', label: 'Previous year' },
  { op: 'on_or_after', label: 'On or after…', needsValue: true },
  { op: 'on_or_before', label: 'On or before…', needsValue: true },
];

export const NO_VALUE_OPS = new Set<FilterCondition['op']>([
  'is_empty',
  'is_not_empty',
  'today',
  'yesterday',
  'this_week',
  'last_week',
  'this_month',
  'last_month',
  'this_year',
  'last_year',
  'last_7_days',
  'last_30_days',
]);

export function isDateLikeField(field?: FieldDef): boolean {
  if (!field) return false;
  return field.type === 'date' || field.type === 'datetime' || field.type === 'month' || field.type === 'week';
}

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function parseFlexibleDate(raw: unknown): Date | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const s = String(raw).trim();
  if (!s) return null;

  // YYYY-MM-DD (avoid UTC shift by parsing parts manually)
  const ymd = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
  if (ymd) {
    const dt = new Date(
      Number(ymd[1]),
      Number(ymd[2]) - 1,
      Number(ymd[3]),
      ymd[4] ? Number(ymd[4]) : 0,
      ymd[5] ? Number(ymd[5]) : 0,
      ymd[6] ? Number(ymd[6]) : 0
    );
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  // YYYY-MM
  const ym = s.match(/^(\d{4})-(\d{1,2})$/);
  if (ym) {
    const dt = new Date(Number(ym[1]), Number(ym[2]) - 1, 1);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  // YYYY-Www (ISO week)
  const yw = s.match(/^(\d{4})-W(\d{1,2})$/i);
  if (yw) {
    const year = Number(yw[1]);
    const week = Number(yw[2]);
    const simple = new Date(year, 0, 1 + (week - 1) * 7);
    const dow = simple.getDay();
    const monday = new Date(simple);
    if (dow <= 4) monday.setDate(simple.getDate() - dow + 1);
    else monday.setDate(simple.getDate() + 8 - dow);
    return monday;
  }

  // Fallback for custom formats (e.g. DD/MM/YYYY or natural text)
  const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) {
    const dt = new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  const parsed = new Date(s);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function getRangeForPreset(
  preset: Exclude<DatePresetOp, 'on_or_after' | 'on_or_before'>,
  now: Date = new Date()
): { start: Date; end: Date } {
  const today = startOfDay(now);
  const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

  switch (preset) {
    case 'today':
      return { start: today, end: addDays(today, 1) };
    case 'yesterday':
      return { start: addDays(today, -1), end: today };
    case 'this_week': {
      const dow = today.getDay(); // 0=Sun
      const start = addDays(today, -dow);
      return { start, end: addDays(start, 7) };
    }
    case 'last_week': {
      const dow = today.getDay();
      const thisStart = addDays(today, -dow);
      return { start: addDays(thisStart, -7), end: thisStart };
    }
    case 'last_7_days':
      return { start: addDays(today, -6), end: addDays(today, 1) };
    case 'last_30_days':
      return { start: addDays(today, -29), end: addDays(today, 1) };
    case 'this_month':
      return {
        start: new Date(today.getFullYear(), today.getMonth(), 1),
        end: new Date(today.getFullYear(), today.getMonth() + 1, 1),
      };
    case 'last_month':
      return {
        start: new Date(today.getFullYear(), today.getMonth() - 1, 1),
        end: new Date(today.getFullYear(), today.getMonth(), 1),
      };
    case 'this_year':
      return {
        start: new Date(today.getFullYear(), 0, 1),
        end: new Date(today.getFullYear() + 1, 0, 1),
      };
    case 'last_year':
      return {
        start: new Date(today.getFullYear() - 1, 0, 1),
        end: new Date(today.getFullYear(), 0, 1),
      };
  }
}

export function matchesDateFilter(rawValue: unknown, op: FilterCondition['op'], filterValue: string): boolean {
  const dt = parseFlexibleDate(rawValue);
  if (!dt) return false;
  const day = startOfDay(dt).getTime();

  if (op === 'on_or_after') {
    const target = parseFlexibleDate(filterValue);
    if (!target) return true;
    return day >= startOfDay(target).getTime();
  }
  if (op === 'on_or_before') {
    const target = parseFlexibleDate(filterValue);
    if (!target) return true;
    return day <= startOfDay(target).getTime();
  }
  if (
    op === 'today' ||
    op === 'yesterday' ||
    op === 'this_week' ||
    op === 'last_week' ||
    op === 'this_month' ||
    op === 'last_month' ||
    op === 'this_year' ||
    op === 'last_year' ||
    op === 'last_7_days' ||
    op === 'last_30_days'
  ) {
    const { start, end } = getRangeForPreset(op);
    return day >= start.getTime() && day < end.getTime();
  }
  return true;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function applyCustomPattern(pattern: string, dt: Date): string {
  const h24 = dt.getHours();
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const tokens: Array<[string, string]> = [
    ['YYYY', String(dt.getFullYear())],
    ['YY', String(dt.getFullYear()).slice(-2)],
    ['MMM', SHORT_MONTHS[dt.getMonth()]],
    ['MM', pad2(dt.getMonth() + 1)],
    ['DD', pad2(dt.getDate())],
    ['HH', pad2(h24)],
    ['hh', pad2(h12)],
    ['mm', pad2(dt.getMinutes())],
    ['ss', pad2(dt.getSeconds())],
    ['A', ampm],
  ];
  let out = pattern;
  tokens.forEach(([tok, val]) => {
    out = out.split(tok).join(val);
  });
  return out;
}

export function formatDateTimeDisplay(raw: string, field: FieldDef): string {
  if (!raw) return '';
  const opts = field.options;

  if (field.type === 'time') {
    const parts = raw.trim().match(/^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/);
    if (!parts) return raw;
    const h = Number(parts[1]);
    const m = Number(parts[2]);
    const s = parts[3] ? Number(parts[3]) : 0;
    const showSec = Boolean(opts?.showSeconds);
    if (opts?.timeFormat === '12h') {
      const h12 = h % 12 === 0 ? 12 : h % 12;
      const ampm = h >= 12 ? 'PM' : 'AM';
      return showSec ? `${h12}:${pad2(m)}:${pad2(s)} ${ampm}` : `${h12}:${pad2(m)} ${ampm}`;
    }
    if (opts?.timeFormat === 'custom' && opts.customDateFormat) {
      const dt = new Date(2000, 0, 1, h, m, s);
      return applyCustomPattern(opts.customDateFormat, dt);
    }
    return showSec ? `${pad2(h)}:${pad2(m)}:${pad2(s)}` : `${pad2(h)}:${pad2(m)}`;
  }

  const dt = parseFlexibleDate(raw);
  if (!dt) return raw;

  const fmt = opts?.dateFormat;
  if (fmt === 'custom' && opts?.customDateFormat) {
    return applyCustomPattern(opts.customDateFormat, dt);
  }
  const timePart =
    field.type === 'datetime'
      ? opts?.timeFormat === '12h'
        ? ` ${dt.getHours() % 12 === 0 ? 12 : dt.getHours() % 12}:${pad2(dt.getMinutes())}${opts?.showSeconds ? `:${pad2(dt.getSeconds())}` : ''} ${dt.getHours() >= 12 ? 'PM' : 'AM'}`
        : ` ${pad2(dt.getHours())}:${pad2(dt.getMinutes())}${opts?.showSeconds ? `:${pad2(dt.getSeconds())}` : ''}`
      : '';

  if (fmt === 'dmy') {
    return `${pad2(dt.getDate())}/${pad2(dt.getMonth() + 1)}/${dt.getFullYear()}${timePart}`;
  }
  if (fmt === 'mdy') {
    return `${pad2(dt.getMonth() + 1)}/${pad2(dt.getDate())}/${dt.getFullYear()}${timePart}`;
  }
  if (fmt === 'long') {
    const base = dt.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    return `${base}${timePart}`;
  }
  return raw;
}

export function getNowValueForFieldType(type: FieldDef['type']): string {
  const now = new Date();
  const y = now.getFullYear();
  const mo = pad2(now.getMonth() + 1);
  const d = pad2(now.getDate());
  const h = pad2(now.getHours());
  const mi = pad2(now.getMinutes());
  const s = pad2(now.getSeconds());
  if (type === 'date') return `${y}-${mo}-${d}`;
  if (type === 'time') return `${h}:${mi}:${s}`;
  if (type === 'datetime') return `${y}-${mo}-${d}T${h}:${mi}`;
  if (type === 'month') return `${y}-${mo}`;
  return `${y}-${mo}-${d}`;
}
