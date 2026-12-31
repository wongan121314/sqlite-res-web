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
  return (
    field.type === 'date' ||
    field.type === 'datetime' ||
    field.type === 'month' ||
    field.type === 'week' ||
    field.type === 'year'
  );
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

  // YYYY (bare 4-digit year — parse in local time so UTC-negative zones don't shift to Dec 31 prior year)
  const yOnly = s.match(/^(\d{4})$/);
  if (yOnly) {
    return new Date(Number(yOnly[1]), 0, 1);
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

function getIsoWeekString(dt: Date): string {
  const tmp = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
  tmp.setDate(tmp.getDate() + 4 - (tmp.getDay() || 7));
  const yearStart = new Date(tmp.getFullYear(), 0, 1);
  const weekNo = Math.ceil(((tmp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${tmp.getFullYear()}-W${pad2(weekNo)}`;
}

/**
 * Normalizes any flexible date/time input (e.g. "2026-1-5", "2026-12-31T09:00:00Z",
 * "Dec 31, 2026", "31/12/2026", "2:30 PM", epoch ms) into the strict HTML5 picker
 * format expected by <input type="date|datetime-local|time|month|week"> and year.
 * Preserves repeating DateScheduleValue JSON strings unchanged.
 */
export function normalizeDateForField(
  raw: unknown,
  fieldType: string,
  showSeconds = false
): string {
  if (raw === null || raw === undefined || raw === '') return '';
  if (typeof raw === 'object') return String(raw);
  const s = String(raw).trim();
  if (!s) return '';
  // Preserve repeating schedule JSON untouched
  if (s.startsWith('{') && s.includes('__schedule__')) return s;

  if (fieldType === 'year') {
    const m4 = s.match(/\b(\d{4})\b/);
    if (m4) return m4[1];
    const dt = parseFlexibleDate(s);
    return dt ? String(dt.getFullYear()) : s;
  }

  if (fieldType === 'time') {
    // Match 12-hour e.g. "2:30 PM" or "2:30:15 pm"
    const ampm = s.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)/i);
    if (ampm) {
      let hh = Number(ampm[1]);
      const mm = Number(ampm[2]);
      const ss = ampm[3] ? Number(ampm[3]) : 0;
      const mer = ampm[4].toLowerCase();
      if (mer === 'pm' && hh < 12) hh += 12;
      if (mer === 'am' && hh === 12) hh = 0;
      return showSeconds ? `${pad2(hh)}:${pad2(mm)}:${pad2(ss)}` : `${pad2(hh)}:${pad2(mm)}`;
    }
    // Match 24-hour or trailing time inside ISO datetime
    const hm = s.match(/(?:[T\s]|^)(\d{1,2}):(\d{2})(?::(\d{2}))?/);
    if (hm) {
      return showSeconds
        ? `${pad2(Number(hm[1]))}:${pad2(Number(hm[2]))}:${pad2(hm[3] ? Number(hm[3]) : 0)}`
        : `${pad2(Number(hm[1]))}:${pad2(Number(hm[2]))}`;
    }
    return s;
  }

  if (fieldType === 'month') {
    const ym = s.match(/^(\d{4})-(\d{1,2})(?:-\d{1,2})?/);
    if (ym) return `${ym[1]}-${pad2(Number(ym[2]))}`;
    const dt = parseFlexibleDate(s);
    return dt ? `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}` : s;
  }

  if (fieldType === 'week') {
    const yw = s.match(/^(\d{4})-W(\d{1,2})$/i);
    if (yw) return `${yw[1]}-W${pad2(Number(yw[2]))}`;
    const dt = parseFlexibleDate(s);
    return dt ? getIsoWeekString(dt) : s;
  }

  if (fieldType === 'date') {
    const ymd = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (ymd) return `${ymd[1]}-${pad2(Number(ymd[2]))}-${pad2(Number(ymd[3]))}`;
    const dt = parseFlexibleDate(s);
    return dt ? `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}` : s;
  }

  if (fieldType === 'datetime') {
    const ymd = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
    if (ymd) {
      const datePart = `${ymd[1]}-${pad2(Number(ymd[2]))}-${pad2(Number(ymd[3]))}`;
      const hh = ymd[4] ? Number(ymd[4]) : 0;
      const mm = ymd[5] ? Number(ymd[5]) : 0;
      const ss = ymd[6] ? Number(ymd[6]) : 0;
      return showSeconds
        ? `${datePart}T${pad2(hh)}:${pad2(mm)}:${pad2(ss)}`
        : `${datePart}T${pad2(hh)}:${pad2(mm)}`;
    }
    const dt = parseFlexibleDate(s);
    if (dt) {
      const datePart = `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
      return showSeconds
        ? `${datePart}T${pad2(dt.getHours())}:${pad2(dt.getMinutes())}:${pad2(dt.getSeconds())}`
        : `${datePart}T${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;
    }
    return s;
  }

  return s;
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

export type RepeatFrequency = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface DateRepeatRule {
  freq: RepeatFrequency;
  interval: number;
  daysOfWeek?: number[]; // 0=Sun .. 6=Sat (for weekly repeats, Google Tasks style)
  endType?: 'never' | 'on' | 'after';
  endDate?: string; // YYYY-MM-DD when endType === 'on'
  count?: number; // max occurrences when endType === 'after'
}

export interface DateScheduleValue {
  __schedule__: 1;
  date: string; // primary YYYY-MM-DD
  time?: string; // optional HH:mm or HH:mm:ss
  extraDates?: string[]; // additional specific YYYY-MM-DD dates
  repeat?: DateRepeatRule;
}

export const DAY_LABELS_SINGLE = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
export const DAY_LABELS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function toLocalDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function isDateScheduleString(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.trimStart().startsWith('{"__schedule__":1');
}

export function parseDateSchedule(raw: unknown): DateScheduleValue | null {
  if (!isDateScheduleString(raw)) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<DateScheduleValue>;
    if (parsed && parsed.__schedule__ === 1) {
      const cleanDate = typeof parsed.date === 'string' ? parsed.date.slice(0, 10) : '';
      const cleanTime = typeof parsed.time === 'string' && parsed.time.trim() ? parsed.time.trim() : undefined;
      const extraDates = Array.isArray(parsed.extraDates)
        ? Array.from(
            new Set(
              parsed.extraDates
                .filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.slice(0, 10)))
                .map((d) => d.slice(0, 10))
            )
          ).sort()
        : [];
      let repeat: DateRepeatRule | undefined;
      if (parsed.repeat && typeof parsed.repeat === 'object') {
        const freq = parsed.repeat.freq;
        if (freq === 'none' || freq === 'daily' || freq === 'weekly' || freq === 'monthly' || freq === 'yearly') {
          const interval = Math.max(1, Math.min(365, Math.floor(Number(parsed.repeat.interval) || 1)));
          const daysOfWeek = Array.isArray(parsed.repeat.daysOfWeek)
            ? Array.from(
                new Set(
                  parsed.repeat.daysOfWeek
                    .map((n) => Number(n))
                    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
                )
              ).sort((a, b) => a - b)
            : undefined;
          const endType =
            parsed.repeat.endType === 'on' || parsed.repeat.endType === 'after'
              ? parsed.repeat.endType
              : 'never';
          repeat = {
            freq,
            interval,
            ...(daysOfWeek && daysOfWeek.length > 0 ? { daysOfWeek } : {}),
            endType,
            ...(endType === 'on' && typeof parsed.repeat.endDate === 'string' && parsed.repeat.endDate
              ? { endDate: parsed.repeat.endDate.slice(0, 10) }
              : {}),
            ...(endType === 'after' && Number(parsed.repeat.count) > 0
              ? { count: Math.max(1, Math.min(999, Math.floor(Number(parsed.repeat.count)))) }
              : {}),
          };
        }
      }
      return {
        __schedule__: 1,
        date: cleanDate,
        ...(cleanTime ? { time: cleanTime } : {}),
        ...(extraDates.length > 0 ? { extraDates } : {}),
        ...(repeat && repeat.freq !== 'none' ? { repeat } : {}),
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function serializeDateSchedule(sched: DateScheduleValue): string {
  const cleanExtra = Array.from(
    new Set((sched.extraDates || []).map((d) => d.slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d !== sched.date))
  ).sort();
  const hasRepeat = Boolean(sched.repeat && sched.repeat.freq !== 'none');
  const payload: DateScheduleValue = {
    __schedule__: 1,
    date: sched.date ? sched.date.slice(0, 10) : '',
    ...(sched.time ? { time: sched.time.trim() } : {}),
    ...(cleanExtra.length > 0 ? { extraDates: cleanExtra } : {}),
    ...(hasRepeat && sched.repeat ? { repeat: sched.repeat } : {}),
  };
  return JSON.stringify(payload);
}

/**
 * Returns the earliest relevant YYYY-MM-DD date (used for sorting).
 */
export function getSchedulePrimaryDate(raw: unknown): string {
  const sched = parseDateSchedule(raw);
  if (sched) {
    if (sched.date) return `${sched.date}${sched.time ? `T${sched.time}` : ''}`;
    if (sched.extraDates && sched.extraDates.length > 0) {
      return `${sched.extraDates[0]}${sched.time ? `T${sched.time}` : ''}`;
    }
    return '';
  }
  return raw === null || raw === undefined ? '' : String(raw);
}

function addDaysLocal(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

function daysBetweenLocal(a: Date, b: Date): number {
  const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((ub - ua) / 86400000);
}

/**
 * Expands a DateScheduleValue into sorted unique YYYY-MM-DD keys falling in [rangeStart, rangeEnd).
 */
export function getScheduleOccurrencesInRange(
  sched: DateScheduleValue,
  rangeStart: Date,
  rangeEnd: Date
): string[] {
  const startMs = startOfDay(rangeStart).getTime();
  const endMs = startOfDay(rangeEnd).getTime();
  const results = new Set<string>();

  const pushIfInRange = (d: Date) => {
    const t = startOfDay(d).getTime();
    if (t >= startMs && t < endMs) results.add(toLocalDateKey(d));
  };

  // Extra specific dates always included
  if (sched.extraDates) {
    sched.extraDates.forEach((ds) => {
      const dt = parseFlexibleDate(ds);
      if (dt) pushIfInRange(dt);
    });
  }

  const base = sched.date ? parseFlexibleDate(sched.date) : null;
  if (!base) {
    return Array.from(results).sort();
  }
  const baseDay = startOfDay(base);

  if (!sched.repeat || sched.repeat.freq === 'none') {
    pushIfInRange(baseDay);
    return Array.from(results).sort();
  }

  const { freq, interval, daysOfWeek, endType, endDate, count } = sched.repeat;
  const step = Math.max(1, Math.floor(interval || 1));
  const hardEnd =
    endType === 'on' && endDate
      ? (() => {
          const parsedEnd = parseFlexibleDate(endDate);
          return parsedEnd ? addDaysLocal(startOfDay(parsedEnd), 1).getTime() : endMs;
        })()
      : endMs;
  const effectiveEndMs = Math.min(endMs, hardEnd);
  const maxCount = endType === 'after' && count && count > 0 ? Math.floor(count) : Infinity;

  if (freq === 'daily') {
    let emitted = 0;
    let cur = baseDay;
    // Fast-forward close to rangeStart when unbounded by count
    if (maxCount === Infinity && cur.getTime() < startMs) {
      const diff = daysBetweenLocal(cur, startOfDay(rangeStart));
      const jumps = Math.floor(diff / step);
      if (jumps > 0) cur = addDaysLocal(cur, jumps * step);
    }
    let guard = 0;
    while (cur.getTime() < effectiveEndMs && emitted < maxCount && guard < 2000) {
      guard += 1;
      emitted += 1;
      pushIfInRange(cur);
      cur = addDaysLocal(cur, step);
    }
  } else if (freq === 'weekly') {
    const selectedDays =
      daysOfWeek && daysOfWeek.length > 0 ? [...daysOfWeek].sort((a, b) => a - b) : [baseDay.getDay()];
    const baseSunday = addDaysLocal(baseDay, -baseDay.getDay());
    let weekOffset = 0;
    if (maxCount === Infinity && baseDay.getTime() < startMs) {
      const weeksDiff = Math.floor(daysBetweenLocal(baseSunday, startOfDay(rangeStart)) / 7);
      if (weeksDiff > 0) weekOffset = Math.max(0, Math.floor(weeksDiff / step) * step - step);
    }
    let emitted = 0;
    let guard = 0;
    while (guard < 600 && emitted < maxCount) {
      guard += 1;
      const weekStart = addDaysLocal(baseSunday, weekOffset * 7);
      if (weekStart.getTime() >= effectiveEndMs) break;
      for (const dow of selectedDays) {
        const occ = addDaysLocal(weekStart, dow);
        if (occ.getTime() < baseDay.getTime()) continue;
        if (occ.getTime() >= effectiveEndMs) {
          return Array.from(results).sort();
        }
        emitted += 1;
        pushIfInRange(occ);
        if (emitted >= maxCount) return Array.from(results).sort();
      }
      weekOffset += step;
    }
  } else if (freq === 'monthly') {
    const targetDayOfMonth = baseDay.getDate();
    let idx = 0;
    let emitted = 0;
    let guard = 0;
    while (guard < 600 && emitted < maxCount) {
      guard += 1;
      const monthsAdd = idx * step;
      const y = baseDay.getFullYear() + Math.floor((baseDay.getMonth() + monthsAdd) / 12);
      const m = (baseDay.getMonth() + monthsAdd) % 12;
      const lastDay = new Date(y, m + 1, 0).getDate();
      const occ = new Date(y, m, Math.min(targetDayOfMonth, lastDay));
      if (occ.getTime() >= effectiveEndMs) break;
      emitted += 1;
      pushIfInRange(occ);
      idx += 1;
    }
  } else if (freq === 'yearly') {
    let idx = 0;
    let emitted = 0;
    let guard = 0;
    while (guard < 200 && emitted < maxCount) {
      guard += 1;
      const y = baseDay.getFullYear() + idx * step;
      const m = baseDay.getMonth();
      const lastDay = new Date(y, m + 1, 0).getDate();
      const occ = new Date(y, m, Math.min(baseDay.getDate(), lastDay));
      if (occ.getTime() >= effectiveEndMs) break;
      emitted += 1;
      pushIfInRange(occ);
      idx += 1;
    }
  }

  return Array.from(results).sort();
}

export function formatRepeatBadge(repeat?: DateRepeatRule): string {
  if (!repeat || repeat.freq === 'none') return '';
  const n = Math.max(1, repeat.interval || 1);
  if (repeat.freq === 'daily') return n === 1 ? 'Daily' : `Every ${n}d`;
  if (repeat.freq === 'weekly') {
    const days = repeat.daysOfWeek && repeat.daysOfWeek.length > 0
      ? repeat.daysOfWeek.map((d) => DAY_LABELS_SHORT[d]).join(', ')
      : '';
    if (n === 1) return days ? `Weekly (${days})` : 'Weekly';
    return days ? `Every ${n}w (${days})` : `Every ${n}w`;
  }
  if (repeat.freq === 'monthly') return n === 1 ? 'Monthly' : `Every ${n}mo`;
  return n === 1 ? 'Yearly' : `Every ${n}y`;
}

export function formatDateScheduleSummary(sched: DateScheduleValue, field?: FieldDef): string {
  const parts: string[] = [];
  if (sched.date) {
    const dt = parseFlexibleDate(sched.time ? `${sched.date}T${sched.time}` : sched.date);
    if (dt) {
      if (field) {
        parts.push(formatDateTimeDisplay(sched.time ? `${sched.date}T${sched.time}` : sched.date, field));
      } else {
        const base = dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
        parts.push(sched.time ? `${base} ${sched.time.slice(0, 5)}` : base);
      }
    } else {
      parts.push(sched.date);
    }
  } else if (sched.time) {
    parts.push(sched.time.slice(0, 5));
  }
  const rep = formatRepeatBadge(sched.repeat);
  if (rep) parts.push(rep);
  const extraCount = sched.extraDates?.filter((d) => d !== sched.date).length || 0;
  if (extraCount > 0) {
    parts.push(`+${extraCount} date${extraCount > 1 ? 's' : ''}`);
  }
  if (sched.repeat?.endType === 'on' && sched.repeat.endDate) {
    parts.push(`until ${sched.repeat.endDate}`);
  } else if (sched.repeat?.endType === 'after' && sched.repeat.count) {
    parts.push(`(${sched.repeat.count}×)`);
  }
  return parts.join(' · ') || 'Custom schedule';
}

export function matchesDateFilter(rawValue: unknown, op: FilterCondition['op'], filterValue: string): boolean {
  const sched = parseDateSchedule(rawValue);

  if (op === 'on_or_after') {
    const target = parseFlexibleDate(filterValue);
    if (!target) return true;
    const tStart = startOfDay(target);
    if (sched) {
      const horizon = new Date(Math.max(tStart.getFullYear(), new Date().getFullYear()) + 5, 11, 31);
      return getScheduleOccurrencesInRange(sched, tStart, horizon).length > 0;
    }
    const dt = parseFlexibleDate(rawValue);
    if (!dt) return false;
    return startOfDay(dt).getTime() >= tStart.getTime();
  }
  if (op === 'on_or_before') {
    const target = parseFlexibleDate(filterValue);
    if (!target) return true;
    const tEnd = addDaysLocal(startOfDay(target), 1);
    if (sched) {
      const earliest = sched.date ? parseFlexibleDate(sched.date) : null;
      const start = earliest && earliest.getTime() < tEnd.getTime() ? startOfDay(earliest) : new Date(1970, 0, 1);
      return getScheduleOccurrencesInRange(sched, start, tEnd).length > 0;
    }
    const dt = parseFlexibleDate(rawValue);
    if (!dt) return false;
    return startOfDay(dt).getTime() < tEnd.getTime();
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
    if (sched) {
      return getScheduleOccurrencesInRange(sched, start, end).length > 0;
    }
    const dt = parseFlexibleDate(rawValue);
    if (!dt) return false;
    const day = startOfDay(dt).getTime();
    return day >= start.getTime() && day < end.getTime();
  }
  return true;
}

export function matchesScheduleExactDate(rawValue: unknown, targetDate: Date): boolean {
  const start = startOfDay(targetDate);
  const end = addDaysLocal(start, 1);
  const sched = parseDateSchedule(rawValue);
  if (sched) {
    return getScheduleOccurrencesInRange(sched, start, end).length > 0;
  }
  const dt = parseFlexibleDate(rawValue);
  if (!dt) return false;
  return startOfDay(dt).getTime() === start.getTime();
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
  const sched = parseDateSchedule(raw);
  if (sched) {
    return formatDateScheduleSummary(sched, field);
  }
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
