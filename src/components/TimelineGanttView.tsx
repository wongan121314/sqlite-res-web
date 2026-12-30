/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useRef, useState } from 'react';
import { CalendarDays, MessageSquare, Plus, Repeat, Search } from 'lucide-react';
import {
  CHOICE_DOT_COLORS,
  CellValue,
  FieldDef,
  LIBRARY_COLORS,
  LibraryDef,
  RecordRow,
  summarizeRecordTitle,
} from '../types/database';
import {
  getSchedulePrimaryDate,
  parseDateSchedule,
  parseFlexibleDate,
  toLocalDateKey,
} from '../utils/dateUtils';

type ZoomMode = 'day' | 'week' | 'month' | 'quarter';

const DAY_MS = 24 * 60 * 60 * 1000;
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const CREATED_AT_KEY = '__createdAt';

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
}

function diffDays(a: Date, b: Date): number {
  return Math.round((startOfDay(a).getTime() - startOfDay(b).getTime()) / DAY_MS);
}

function parseRecordDate(raw: CellValue | undefined): { date: Date; isRecurring: boolean } | null {
  if (!raw || typeof raw !== 'string') return null;
  const sched = parseDateSchedule(raw);
  if (sched) {
    const primary = getSchedulePrimaryDate(raw);
    const dt = parseFlexibleDate(primary);
    if (!dt) return null;
    return {
      date: startOfDay(dt),
      isRecurring: Boolean(sched.repeat && sched.repeat.freq !== 'none'),
    };
  }
  const dt = parseFlexibleDate(raw);
  if (!dt) return null;
  return { date: startOfDay(dt), isRecurring: false };
}

function parseDateForKey(row: RecordRow, key: string): { date: Date; isRecurring: boolean } | null {
  if (key === CREATED_AT_KEY) {
    if (!row.__createdAt) return null;
    const dt = new Date(row.__createdAt);
    if (Number.isNaN(dt.getTime())) return parseRecordDate(row.__createdAt);
    return { date: startOfDay(dt), isRecurring: false };
  }
  return parseRecordDate(row[key]);
}

function hashColor(label: string, fallback: string): string {
  if (!label) return fallback;
  if (CHOICE_DOT_COLORS[label]) return CHOICE_DOT_COLORS[label];
  let h = 0;
  for (let i = 0; i < label.length; i++) {
    h = (h * 31 + label.charCodeAt(i)) >>> 0;
  }
  return LIBRARY_COLORS[h % LIBRARY_COLORS.length];
}

interface TimelineGanttViewProps {
  library: LibraryDef;
  records: RecordRow[];
  onSelectRecord: (row: RecordRow) => void;
  onNewRecord: (preset?: Record<string, CellValue>) => void;
  onOpenComments?: () => void;
  commentCount?: number;
}

export function TimelineGanttView({
  library,
  records,
  onSelectRecord,
  onNewRecord,
  onOpenComments,
  commentCount,
}: TimelineGanttViewProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const dateFields = useMemo(
    () => library.fields.filter((f) => f.type === 'date' || f.type === 'datetime'),
    [library.fields]
  );
  const groupableFields = useMemo(
    () =>
      library.fields.filter(
        (f) => f.type === 'select' || f.type === 'radio' || f.type === 'checkbox'
      ),
    [library.fields]
  );

  const [startKey, setStartKey] = useState<string>(
    library.timelineStartFieldKey || library.calendarFieldKey || dateFields[0]?.key || CREATED_AT_KEY
  );
  const [endKey, setEndKey] = useState<string>(
    library.timelineEndFieldKey ||
      (dateFields.length > 1 ? dateFields[1].key : dateFields.length === 1 && !library.timelineStartFieldKey ? '' : '')
  );
  const [groupKey, setGroupKey] = useState<string>(
    library.timelineGroupFieldKey || groupableFields[0]?.key || ''
  );
  const [zoom, setZoom] = useState<ZoomMode>('week');
  const [search, setSearch] = useState('');

  const isStartCreatedAt = startKey === CREATED_AT_KEY;
  const activeStartField: FieldDef | undefined = isStartCreatedAt
    ? undefined
    : dateFields.find((f) => f.key === startKey) || (dateFields.length > 0 ? dateFields[0] : undefined);
  const activeStartKey = isStartCreatedAt ? CREATED_AT_KEY : activeStartField?.key || CREATED_AT_KEY;
  const activeStartLabel = activeStartKey === CREATED_AT_KEY ? 'Created date' : activeStartField?.label || 'Created date';
  const activeEndField: FieldDef | undefined = dateFields.find(
    (f) => f.key === endKey && f.key !== activeStartKey
  );
  const activeGroupField: FieldDef | undefined = groupableFields.find(
    (f) => f.key === groupKey
  );

  const today = useMemo(() => startOfDay(new Date()), []);

  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    const out: Array<{
      row: RecordRow;
      title: string;
      start: Date;
      end: Date;
      hasExplicitEnd: boolean;
      isRecurring: boolean;
      color: string;
      groupLabel: string;
    }> = [];

    records.forEach((row) => {
      const title = summarizeRecordTitle(library, row);
      if (q && !title.toLowerCase().includes(q)) return;

      const sParsed = parseDateForKey(row, activeStartKey);
      if (!sParsed) return;

      const eParsed = activeEndField ? parseDateForKey(row, activeEndField.key) : null;
      let start = sParsed.date;
      let end = eParsed ? eParsed.date : sParsed.date;
      if (end.getTime() < start.getTime()) {
        const tmp = start;
        start = end;
        end = tmp;
      }

      let groupLabel = '';
      if (activeGroupField) {
        const rawG = row[activeGroupField.key];
        if (activeGroupField.type === 'checkbox') {
          groupLabel = Number(rawG) === 1 || rawG === 'true' ? 'Yes' : 'No';
        } else if (rawG !== null && rawG !== undefined && rawG !== '') {
          groupLabel = String(rawG);
        }
      }
      const explicitColor =
        activeGroupField?.options?.choiceColors?.[groupLabel] ||
        (groupLabel ? hashColor(groupLabel, library.color) : library.color);

      out.push({
        row,
        title,
        start,
        end,
        hasExplicitEnd: Boolean(eParsed),
        isRecurring: sParsed.isRecurring || Boolean(eParsed?.isRecurring),
        color: explicitColor,
        groupLabel,
      });
    });

    out.sort((a, b) => a.start.getTime() - b.start.getTime());
    return out;
  }, [activeStartKey, activeEndField, activeGroupField, library, records, search]);

  const { rangeStart, rangeEnd, totalDays } = useMemo(() => {
    const padBefore = zoom === 'day' ? 7 : zoom === 'week' ? 14 : 30;
    const padAfter = zoom === 'day' ? 21 : zoom === 'week' ? 35 : 60;
    if (items.length === 0) {
      const rs = addDays(today, -14);
      const re = addDays(today, 45);
      return { rangeStart: rs, rangeEnd: re, totalDays: diffDays(re, rs) + 1 };
    }
    let minD = today;
    let maxD = today;
    items.forEach((it) => {
      if (it.start.getTime() < minD.getTime()) minD = it.start;
      if (it.end.getTime() > maxD.getTime()) maxD = it.end;
    });
    const rs = addDays(minD, -padBefore);
    const re = addDays(maxD, padAfter);
    const span = Math.max(42, diffDays(re, rs) + 1);
    return { rangeStart: rs, rangeEnd: addDays(rs, span - 1), totalDays: span };
  }, [items, today, zoom]);

  const pxPerDay = zoom === 'day' ? 36 : zoom === 'week' ? 18 : zoom === 'month' ? 8 : 4;
  const chartWidth = totalDays * pxPerDay;
  const todayOffset = diffDays(today, rangeStart) * pxPerDay;

  const headerTicks = useMemo(() => {
    const ticks: Array<{ key: string; left: number; width: number; label: string; isWeekend?: boolean }> = [];
    if (zoom === 'day') {
      for (let i = 0; i < totalDays; i++) {
        const d = addDays(rangeStart, i);
        const wd = d.getDay();
        ticks.push({
          key: toLocalDateKey(d),
          left: i * pxPerDay,
          width: pxPerDay,
          label: `${d.getDate()}`,
          isWeekend: wd === 0 || wd === 6,
        });
      }
      return ticks;
    }

    if (zoom === 'week') {
      for (let i = 0; i < totalDays; i += 7) {
        const d = addDays(rangeStart, i);
        const w = Math.min(7, totalDays - i) * pxPerDay;
        ticks.push({
          key: toLocalDateKey(d),
          left: i * pxPerDay,
          width: w,
          label: `${MONTH_SHORT[d.getMonth()]} ${d.getDate()}`,
        });
      }
      return ticks;
    }

    // Month / Quarter: group by calendar month
    let cur = new Date(rangeStart.getFullYear(), rangeStart.getMonth(), 1);
    while (cur.getTime() <= rangeEnd.getTime()) {
      const nextMonth = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
      const visStart = cur.getTime() < rangeStart.getTime() ? rangeStart : cur;
      const visEnd = nextMonth.getTime() > addDays(rangeEnd, 1).getTime() ? addDays(rangeEnd, 1) : nextMonth;
      const leftDays = Math.max(0, diffDays(visStart, rangeStart));
      const spanDays = Math.max(1, diffDays(visEnd, visStart));
      ticks.push({
        key: `${cur.getFullYear()}-${cur.getMonth()}`,
        left: leftDays * pxPerDay,
        width: spanDays * pxPerDay,
        label:
          zoom === 'quarter'
            ? `${MONTH_SHORT[cur.getMonth()]} '${String(cur.getFullYear()).slice(-2)}`
            : `${MONTH_SHORT[cur.getMonth()]} ${cur.getFullYear()}`,
      });
      cur = nextMonth;
    }
    return ticks;
  }, [pxPerDay, rangeEnd, rangeStart, totalDays, zoom]);

  const monthBandTicks = useMemo(() => {
    if (zoom !== 'day') return [];
    const bands: Array<{ key: string; left: number; width: number; label: string }> = [];
    let cur = new Date(rangeStart.getFullYear(), rangeStart.getMonth(), 1);
    while (cur.getTime() <= rangeEnd.getTime()) {
      const nextMonth = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
      const visStart = cur.getTime() < rangeStart.getTime() ? rangeStart : cur;
      const visEnd = nextMonth.getTime() > addDays(rangeEnd, 1).getTime() ? addDays(rangeEnd, 1) : nextMonth;
      bands.push({
        key: `mb-${cur.getFullYear()}-${cur.getMonth()}`,
        left: Math.max(0, diffDays(visStart, rangeStart)) * pxPerDay,
        width: Math.max(1, diffDays(visEnd, visStart)) * pxPerDay,
        label: `${MONTH_SHORT[cur.getMonth()]} ${cur.getFullYear()}`,
      });
      cur = nextMonth;
    }
    return bands;
  }, [pxPerDay, rangeEnd, rangeStart, zoom]);

  const scrollToToday = () => {
    if (!scrollRef.current) return;
    const viewportW = scrollRef.current.clientWidth;
    scrollRef.current.scrollTo({
      left: Math.max(0, todayOffset - viewportW * 0.3),
      behavior: 'smooth',
    });
  };

  if (dateFields.length === 0 && records.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-10 text-center">
        <CalendarDays className="w-9 h-9 text-[var(--text-faint)] mb-3" />
        <p className="text-[15px] font-semibold text-[var(--text-primary)] mb-1">
          No records available for Timeline / Gantt
        </p>
        <p className="text-[13px] text-[var(--text-muted)] max-w-sm">
          Add records (or add Date fields in Design Mode) to visualize timelines from the created date to a target date.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-0 bg-[var(--bg-canvas)] min-w-0">
      {/* Toolbar — single horizontal row (scrolls horizontally on small screens) */}
      <div className="px-3 sm:px-6 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-nowrap overflow-x-auto items-center gap-2 shrink-0 min-w-0">
        <div className="relative shrink-0 w-[160px] sm:w-[200px]">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-faint)] pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter bars..."
            className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-[var(--bg-subtle)] text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-faint)] outline-none focus:ring-1 focus:ring-[var(--accent)]"
          />
        </div>

        <select
          value={activeStartKey}
          onChange={(e) => setStartKey(e.target.value)}
          className="h-8 px-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] text-[var(--text-primary)] shrink-0 whitespace-nowrap"
          aria-label="Start date field"
        >
          <option value={CREATED_AT_KEY}>Start: Created date</option>
          {dateFields.map((f) => (
            <option key={f.id} value={f.key}>
              Start: {f.label}
            </option>
          ))}
        </select>

        <select
          value={activeEndField?.key || ''}
          onChange={(e) => setEndKey(e.target.value)}
          className="h-8 px-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] text-[var(--text-primary)] shrink-0 whitespace-nowrap"
          aria-label="End date field"
        >
          <option value="">End: None (milestone)</option>
          {dateFields
            .filter((f) => f.key !== activeStartKey)
            .map((f) => (
              <option key={f.id} value={f.key}>
                End: {f.label}
              </option>
            ))}
        </select>

        {groupableFields.length > 0 && (
          <select
            value={activeGroupField?.key || ''}
            onChange={(e) => setGroupKey(e.target.value)}
            className="h-8 px-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] text-[var(--text-primary)] shrink-0 whitespace-nowrap"
            aria-label="Color by field"
          >
            <option value="">Color: Library accent</option>
            {groupableFields.map((f) => (
              <option key={f.id} value={f.key}>
                Color: {f.label}
              </option>
            ))}
          </select>
        )}

        <div className="inline-flex rounded-lg bg-[var(--bg-subtle)] p-0.5 shrink-0">
          {(['day', 'week', 'month', 'quarter'] as ZoomMode[]).map((z) => (
            <button
              key={z}
              type="button"
              onClick={() => setZoom(z)}
              className={`h-7 px-2 rounded-md text-[11.5px] font-medium capitalize transition-colors shrink-0 whitespace-nowrap ${
                zoom === z
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {z}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={scrollToToday}
          className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12px] font-medium text-[var(--text-primary)] shrink-0 whitespace-nowrap"
        >
          Today
        </button>

        {onOpenComments && (
          <button
            type="button"
            onClick={onOpenComments}
            className={`h-8 px-2.5 rounded-lg text-[12px] font-medium inline-flex items-center gap-1.5 border transition-colors shrink-0 whitespace-nowrap cursor-pointer ${
              (commentCount ?? 0) > 0
                ? 'border-[var(--accent)]/40 text-[var(--accent)] bg-[var(--accent-soft)] hover:opacity-90'
                : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            }`}
            title="Open library team chat"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Chat</span>
            {(commentCount ?? 0) > 0 && (
              <span className="font-mono text-[11px] tabular-nums">{commentCount}</span>
            )}
          </button>
        )}

        <button
          type="button"
          onClick={() =>
            onNewRecord(activeStartField ? { [activeStartField.key]: toLocalDateKey(today) } : undefined)
          }
          className="ml-auto h-8 px-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12px] font-semibold inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">New</span>
        </button>
      </div>

      {/* Main Gantt split grid */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Scrollable combined area so vertical scroll keeps left labels & bars aligned */}
        <div ref={scrollRef} className="flex-1 overflow-auto min-h-0">
          <div className="flex min-w-max">
            {/* Sticky Left Record Names Column */}
            <div className="sticky left-0 z-20 w-[150px] sm:w-[220px] shrink-0 bg-[var(--bg-surface)] border-r border-[var(--border-default)] shadow-xs">
              <div
                className={`${
                  zoom === 'day' ? 'h-[52px]' : 'h-[36px]'
                } px-3 flex items-center border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)] sticky top-0 z-30`}
              >
                {library.singularName} ({items.length})
              </div>
              {items.length === 0 ? (
                <div className="p-4 text-[12px] text-[var(--text-muted)]">No dated records</div>
              ) : (
                items.map((it) => (
                  <button
                    key={`lbl-${it.row.__id}`}
                    type="button"
                    onClick={() => onSelectRecord(it.row)}
                    className="w-full h-[44px] px-3 border-b border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 transition-colors"
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: it.color }}
                    />
                    <span className="text-[12.5px] font-medium text-[var(--text-primary)] truncate flex-1">
                      {it.title}
                    </span>
                    {it.isRecurring && (
                      <Repeat className="w-3 h-3 text-[var(--accent)] shrink-0" />
                    )}
                  </button>
                ))
              )}
            </div>

            {/* Right Timeline Grid */}
            <div className="relative" style={{ width: chartWidth }}>
              {/* Header */}
              <div
                className={`${
                  zoom === 'day' ? 'h-[52px]' : 'h-[36px]'
                } sticky top-0 z-10 bg-[var(--bg-subtle)] border-b border-[var(--border-default)] relative`}
              >
                {zoom === 'day' && (
                  <div className="h-[22px] relative border-b border-[var(--border-subtle)]">
                    {monthBandTicks.map((mb) => (
                      <div
                        key={mb.key}
                        style={{ left: mb.left, width: mb.width }}
                        className="absolute top-0 bottom-0 px-2 flex items-center text-[10.5px] font-semibold text-[var(--text-secondary)] border-r border-[var(--border-subtle)] truncate"
                      >
                        {mb.label}
                      </div>
                    ))}
                  </div>
                )}
                <div className={`${zoom === 'day' ? 'h-[30px]' : 'h-[36px]'} relative`}>
                  {headerTicks.map((t) => (
                    <div
                      key={t.key}
                      style={{ left: t.left, width: t.width }}
                      className={`absolute top-0 bottom-0 px-1.5 flex items-center justify-center text-[10.5px] font-mono text-[var(--text-muted)] border-r border-[var(--border-subtle)] truncate ${
                        t.isWeekend ? 'bg-[var(--bg-canvas)]/70' : ''
                      }`}
                    >
                      {t.label}
                    </div>
                  ))}
                </div>
              </div>

              {/* Body Grid + Bars */}
              <div
                className="relative"
                style={{ minHeight: Math.max(120, items.length * 44) }}
              >
                {/* Vertical column lines / weekend bands */}
                {headerTicks.map((t) => (
                  <div
                    key={`col-${t.key}`}
                    style={{ left: t.left, width: t.width }}
                    className={`absolute top-0 bottom-0 border-r border-[var(--border-subtle)]/70 pointer-events-none ${
                      t.isWeekend ? 'bg-[var(--bg-subtle)]/40' : ''
                    }`}
                  />
                ))}

                {/* Today line */}
                {todayOffset >= 0 && todayOffset <= chartWidth && (
                  <div
                    style={{ left: todayOffset + pxPerDay / 2 }}
                    className="absolute top-0 bottom-0 w-0.5 bg-[var(--danger)] z-10 pointer-events-none"
                    title="Today"
                  />
                )}

                {items.length === 0 ? (
                  <div className="p-6 text-[12.5px] text-[var(--text-muted)]">
                    Add a date to records in &quot;{activeStartLabel}&quot; to see them plotted here.
                  </div>
                ) : (
                  items.map((it) => {
                    const startDays = diffDays(it.start, rangeStart);
                    const durationDays = Math.max(1, diffDays(it.end, it.start) + 1);
                    const isMilestone = !it.hasExplicitEnd || durationDays === 1;
                    const leftPx = startDays * pxPerDay;
                    const barWidth = Math.max(pxPerDay, durationDays * pxPerDay);
                    const dateLabel = isMilestone
                      ? toLocalDateKey(it.start)
                      : `${toLocalDateKey(it.start)} → ${toLocalDateKey(it.end)} (${durationDays}d)`;

                    return (
                      <div
                        key={`row-${it.row.__id}`}
                        className="h-[44px] border-b border-[var(--border-subtle)] relative flex items-center"
                      >
                        {isMilestone ? (
                          <button
                            type="button"
                            onClick={() => onSelectRecord(it.row)}
                            title={`${it.title} · ${dateLabel}${it.groupLabel ? ` · ${it.groupLabel}` : ''}`}
                            style={{ left: leftPx + pxPerDay / 2 - 9 }}
                            className="absolute h-[26px] flex items-center gap-2 group z-10 cursor-pointer"
                          >
                            <span
                              className="w-[16px] h-[16px] rotate-45 rounded-[3px] shadow-xs border border-white/80 shrink-0 transition-transform group-hover:scale-110"
                              style={{ backgroundColor: it.color }}
                            />
                            <span className="text-[11.5px] font-medium text-[var(--text-primary)] bg-[var(--bg-surface)]/90 px-1.5 py-0.5 rounded border border-[var(--border-subtle)] whitespace-nowrap shadow-xs">
                              {it.title}
                            </span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onSelectRecord(it.row)}
                            title={`${it.title} · ${dateLabel}${it.groupLabel ? ` · ${it.groupLabel}` : ''}`}
                            style={{
                              left: leftPx,
                              width: barWidth,
                              backgroundColor: it.color,
                            }}
                            className="absolute h-[26px] rounded-md px-2 text-white text-[11.5px] font-medium shadow-xs hover:opacity-90 transition-opacity flex items-center gap-1.5 overflow-hidden z-10 cursor-pointer"
                          >
                            {it.isRecurring && <Repeat className="w-3 h-3 shrink-0 opacity-90" />}
                            <span className="truncate">{it.title}</span>
                            {barWidth > 110 && (
                              <span className="ml-auto text-[10px] font-mono opacity-85 shrink-0">
                                {durationDays}d
                              </span>
                            )}
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
