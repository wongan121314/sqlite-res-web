/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { CalendarDays, Plus, Repeat, Trash2, X } from 'lucide-react';
import {
  DAY_LABELS_SHORT,
  DAY_LABELS_SINGLE,
  DateRepeatRule,
  DateScheduleValue,
  RepeatFrequency,
  formatDateScheduleSummary,
  parseDateSchedule,
  parseFlexibleDate,
  serializeDateSchedule,
  toLocalDateKey,
} from '../utils/dateUtils';
import type { FieldDef } from '../types/database';

interface DateScheduleEditorProps {
  value: string;
  field: FieldDef;
  disabled?: boolean;
  onChange: (nextSerialized: string) => void;
  onClose: () => void;
  onRevertToSingle: (singleValue: string) => void;
}

function initialScheduleFromValue(value: string): DateScheduleValue {
  const existing = parseDateSchedule(value);
  if (existing) {
    return {
      __schedule__: 1,
      date: existing.date || '',
      time: existing.time || '',
      extraDates: existing.extraDates || [],
      repeat: existing.repeat || { freq: 'none', interval: 1, endType: 'never' },
    };
  }
  const dt = parseFlexibleDate(value);
  const dateStr = dt ? toLocalDateKey(dt) : toLocalDateKey(new Date());
  const timeMatch = typeof value === 'string' ? value.match(/[T\s](\d{1,2}:\d{2}(?::\d{2})?)/) : null;
  return {
    __schedule__: 1,
    date: dateStr,
    time: timeMatch ? timeMatch[1] : '',
    extraDates: [],
    repeat: {
      freq: 'none',
      interval: 1,
      daysOfWeek: dt ? [dt.getDay()] : [new Date().getDay()],
      endType: 'never',
    },
  };
}

export function DateScheduleEditor({
  value,
  field,
  disabled,
  onChange,
  onClose,
  onRevertToSingle,
}: DateScheduleEditorProps) {
  const [sched, setSched] = useState<DateScheduleValue>(() => initialScheduleFromValue(value));
  const [newExtraDate, setNewExtraDate] = useState('');

  const showTime = field.type === 'datetime';
  const repeat: DateRepeatRule = sched.repeat || { freq: 'none', interval: 1, endType: 'never' };

  const commit = (next: DateScheduleValue) => {
    setSched(next);
    onChange(serializeDateSchedule(next));
  };

  const updateRepeat = (patch: Partial<DateRepeatRule>) => {
    const baseDate = parseFlexibleDate(sched.date);
    const nextFreq = patch.freq ?? repeat.freq;
    let nextDays = patch.daysOfWeek ?? repeat.daysOfWeek;
    if (nextFreq === 'weekly' && (!nextDays || nextDays.length === 0)) {
      nextDays = [baseDate ? baseDate.getDay() : new Date().getDay()];
    }
    const nextRepeat: DateRepeatRule = {
      ...repeat,
      ...patch,
      freq: nextFreq,
      daysOfWeek: nextDays,
    };
    commit({ ...sched, repeat: nextRepeat });
  };

  const toggleDayOfWeek = (dow: number) => {
    const current = new Set(repeat.daysOfWeek || []);
    if (current.has(dow)) {
      if (current.size > 1) current.delete(dow);
    } else {
      current.add(dow);
    }
    updateRepeat({ daysOfWeek: Array.from(current).sort((a, b) => a - b) });
  };

  const addExtraDate = () => {
    const d = newExtraDate.trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
    if (d === sched.date) {
      setNewExtraDate('');
      return;
    }
    const merged = Array.from(new Set([...(sched.extraDates || []), d])).sort();
    commit({ ...sched, extraDates: merged });
    setNewExtraDate('');
  };

  const removeExtraDate = (d: string) => {
    commit({ ...sched, extraDates: (sched.extraDates || []).filter((x) => x !== d) });
  };

  const handleRevert = () => {
    const plain =
      sched.date && showTime && sched.time
        ? `${sched.date}T${sched.time.slice(0, field.options?.showSeconds ? 8 : 5)}`
        : sched.date || '';
    onRevertToSingle(plain);
  };

  const unitLabel = (freq: RepeatFrequency, interval: number) => {
    const plural = interval !== 1;
    if (freq === 'daily') return plural ? 'days' : 'day';
    if (freq === 'weekly') return plural ? 'weeks' : 'week';
    if (freq === 'monthly') return plural ? 'months' : 'month';
    if (freq === 'yearly') return plural ? 'years' : 'year';
    return '';
  };

  return (
    <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--bg-canvas)] p-3 space-y-3 min-w-0">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--text-primary)] min-w-0">
          <Repeat className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
          <span className="truncate">Custom dates &amp; repeat</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-6 h-6 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-muted)] flex items-center justify-center shrink-0"
          title="Collapse schedule editor"
          aria-label="Close schedule editor"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Primary date & optional time */}
      <div className={`grid gap-2 ${showTime ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
        <div className="min-w-0">
          <label className="block text-[11px] text-[var(--text-muted)] mb-1">Start / primary date</label>
          <input
            type="date"
            disabled={disabled}
            value={sched.date}
            onChange={(e) => commit({ ...sched, date: e.target.value })}
            className="w-full h-9 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12.5px] font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>
        {showTime && (
          <div className="min-w-0">
            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Time (optional)</label>
            <input
              type="time"
              disabled={disabled}
              step={field.options?.showSeconds ? '1' : field.options?.minuteStep ? String(field.options.minuteStep * 60) : undefined}
              value={sched.time || ''}
              onChange={(e) => commit({ ...sched, time: e.target.value })}
              className="w-full h-9 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12.5px] font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
        )}
      </div>

      {/* Google Tasks–style repeat selector */}
      <div className="space-y-2.5 pt-2 border-t border-[var(--border-subtle)]">
        <div className="flex flex-wrap items-center gap-2">
          <select
            disabled={disabled}
            value={repeat.freq}
            onChange={(e) => updateRepeat({ freq: e.target.value as RepeatFrequency })}
            aria-label="Repeat frequency"
            className="flex-1 min-w-[130px] h-9 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
          >
            <option value="none">Does not repeat</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
          </select>

          {repeat.freq !== 'none' && (
            <div className="flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)]">
              <span>Every</span>
              <input
                type="number"
                min={1}
                max={365}
                disabled={disabled}
                value={repeat.interval || 1}
                onChange={(e) =>
                  updateRepeat({ interval: Math.max(1, Math.min(365, Number(e.target.value) || 1)) })
                }
                aria-label="Repeat interval"
                className="w-14 h-9 px-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-center font-mono text-[12.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
              <span>{unitLabel(repeat.freq, repeat.interval || 1)}</span>
            </div>
          )}
        </div>

        {/* Day-of-week pills for Weekly (Google Tasks style) */}
        {repeat.freq === 'weekly' && (
          <div>
            <div className="text-[11px] text-[var(--text-muted)] mb-1.5">Repeat on</div>
            <div className="grid grid-cols-7 gap-1">
              {DAY_LABELS_SINGLE.map((lbl, dow) => {
                const active = (repeat.daysOfWeek || []).includes(dow);
                return (
                  <button
                    key={dow}
                    type="button"
                    disabled={disabled}
                    onClick={() => toggleDayOfWeek(dow)}
                    title={DAY_LABELS_SHORT[dow]}
                    aria-label={DAY_LABELS_SHORT[dow]}
                    aria-pressed={active}
                    className={`h-8 rounded-full text-[11.5px] font-semibold transition-colors border ${
                      active
                        ? 'bg-[var(--accent)] border-[var(--accent)] text-white shadow-xs'
                        : 'bg-[var(--bg-surface)] border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* End condition */}
        {repeat.freq !== 'none' && (
          <div className="space-y-1.5">
            <div className="text-[11px] text-[var(--text-muted)]">Ends</div>
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--text-secondary)]">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name={`end-${field.id}`}
                  disabled={disabled}
                  checked={(repeat.endType || 'never') === 'never'}
                  onChange={() => updateRepeat({ endType: 'never' })}
                  className="accent-[var(--accent)]"
                />
                Never
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name={`end-${field.id}`}
                  disabled={disabled}
                  checked={repeat.endType === 'on'}
                  onChange={() => updateRepeat({ endType: 'on', endDate: repeat.endDate || sched.date })}
                  className="accent-[var(--accent)]"
                />
                On
              </label>
              {repeat.endType === 'on' && (
                <input
                  type="date"
                  disabled={disabled}
                  value={repeat.endDate || ''}
                  onChange={(e) => updateRepeat({ endDate: e.target.value })}
                  className="h-8 px-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] font-mono text-[11.5px] text-[var(--text-primary)]"
                />
              )}
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name={`end-${field.id}`}
                  disabled={disabled}
                  checked={repeat.endType === 'after'}
                  onChange={() => updateRepeat({ endType: 'after', count: repeat.count || 10 })}
                  className="accent-[var(--accent)]"
                />
                After
              </label>
              {repeat.endType === 'after' && (
                <div className="inline-flex items-center gap-1">
                  <input
                    type="number"
                    min={1}
                    max={999}
                    disabled={disabled}
                    value={repeat.count || 10}
                    onChange={(e) =>
                      updateRepeat({ count: Math.max(1, Math.min(999, Number(e.target.value) || 1)) })
                    }
                    className="w-14 h-8 px-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-center font-mono text-[11.5px] text-[var(--text-primary)]"
                  />
                  <span>times</span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Multiple specific dates */}
      <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
        <div className="text-[11px] font-medium text-[var(--text-muted)] flex items-center gap-1.5">
          <CalendarDays className="w-3.5 h-3.5" />
          Additional specific dates
        </div>
        {!disabled && (
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={newExtraDate}
              onChange={(e) => setNewExtraDate(e.target.value)}
              aria-label="Pick an additional date"
              className="flex-1 min-w-0 h-8 px-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] font-mono text-[12px] text-[var(--text-primary)]"
            />
            <button
              type="button"
              onClick={addExtraDate}
              disabled={!newExtraDate}
              className="h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 disabled:opacity-40 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </div>
        )}
        {(sched.extraDates || []).length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {(sched.extraDates || []).map((d) => (
              <span
                key={d}
                className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-default)] font-mono text-[11px] text-[var(--text-secondary)]"
              >
                {d}
                {!disabled && (
                  <button
                    type="button"
                    onClick={() => removeExtraDate(d)}
                    className="p-0.5 rounded hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                    aria-label={`Remove date ${d}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Summary & actions */}
      <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] text-[var(--text-secondary)] min-w-0 truncate">
          {formatDateScheduleSummary(sched, field)}
        </span>
        <div className="flex items-center gap-1.5 shrink-0 ml-auto">
          {!disabled && (
            <button
              type="button"
              onClick={handleRevert}
              className="h-7 px-2 rounded-md text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] inline-flex items-center gap-1"
            >
              <Trash2 className="w-3 h-3" />
              Clear repeat
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="h-7 px-2.5 rounded-md bg-[var(--accent)] text-white text-[11.5px] font-medium hover:bg-[var(--accent-hover)]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
