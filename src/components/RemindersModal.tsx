/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { Bell, CalendarClock, ExternalLink, X } from 'lucide-react';
import { LibraryDef, RecordRow, summarizeRecordTitle } from '../types/database';
import { LibraryIcon } from './LibraryIcon';

export interface ReminderEntry {
  id: string;
  library: LibraryDef;
  row: RecordRow;
  title: string;
  fieldLabel: string;
  dateStr: string;
  daysDiff: number;
  bucket: 'overdue' | 'today' | 'upcoming';
}

export function computeWorkspaceReminders(
  libraries: LibraryDef[],
  recordsByLibrary: Record<string, RecordRow[]>,
  windowDays = 14
): ReminderEntry[] {
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const msPerDay = 86_400_000;
  const out: ReminderEntry[] = [];

  libraries.forEach((lib) => {
    const dateFields = lib.fields.filter(
      (f) => (f.type === 'date' || f.type === 'datetime') && f.showInReminders !== false
    );
    if (dateFields.length === 0) return;
    const rows = recordsByLibrary[lib.id] || [];
    rows.forEach((row) => {
      // Skip clearly completed records if a status/checkbox indicates Done/Completed
      const isDone = lib.fields.some((f) => {
        const v = String(row[f.key] ?? '').trim().toLowerCase();
        if ((f.type === 'select' || f.type === 'status') && /status|stage|state/i.test(f.label)) {
          return v === 'done' || v === 'completed' || v === 'closed' || v === 'archived';
        }
        return false;
      });
      if (isDone) return;

      dateFields.forEach((f) => {
        const raw = row[f.key];
        if (!raw || typeof raw !== 'string') return;
        const isoMatch = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!isoMatch) return;
        const targetTime = new Date(
          Number(isoMatch[1]),
          Number(isoMatch[2]) - 1,
          Number(isoMatch[3])
        ).getTime();
        const daysDiff = Math.round((targetTime - todayMidnight) / msPerDay);
        if (daysDiff > windowDays) return;
        if (daysDiff < -60) return; // ignore very old historical dates beyond 60d
        out.push({
          id: `${lib.id}:${row.__id}:${f.key}`,
          library: lib,
          row,
          title: summarizeRecordTitle(lib, row),
          fieldLabel: f.label,
          dateStr: `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`,
          daysDiff,
          bucket: daysDiff < 0 ? 'overdue' : daysDiff === 0 ? 'today' : 'upcoming',
        });
      });
    });
  });

  out.sort((a, b) => a.daysDiff - b.daysDiff);
  return out;
}

interface RemindersModalProps {
  open: boolean;
  onClose: () => void;
  reminders: ReminderEntry[];
  onJumpToRecord: (libraryId: string, recordId: string) => void;
}

export function RemindersModal({
  open,
  onClose,
  reminders,
  onJumpToRecord,
}: RemindersModalProps) {
  const [filter, setFilter] = useState<'all' | 'overdue' | 'today' | 'upcoming'>('all');

  const counts = useMemo(
    () => ({
      all: reminders.length,
      overdue: reminders.filter((r) => r.bucket === 'overdue').length,
      today: reminders.filter((r) => r.bucket === 'today').length,
      upcoming: reminders.filter((r) => r.bucket === 'upcoming').length,
    }),
    [reminders]
  );

  const visible = useMemo(
    () => (filter === 'all' ? reminders : reminders.filter((r) => r.bucket === filter)),
    [reminders, filter]
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[75] bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Due-Date Reminders"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-amber-500" />
            <h2 className="text-[15px] font-bold text-[var(--text-primary)]">
              Due-Date Reminders
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)] cursor-pointer"
            aria-label="Close reminders"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 flex flex-wrap gap-1.5">
          {(['all', 'overdue', 'today', 'upcoming'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilter(k)}
              className={`h-7 px-2.5 rounded-lg text-[12px] font-medium capitalize cursor-pointer border ${
                filter === k
                  ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                  : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-default)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              {k} ({counts[k]})
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]">
          {visible.length === 0 ? (
            <div className="px-5 py-12 text-center text-[13px] text-[var(--text-muted)]">
              <CalendarClock className="w-7 h-7 mx-auto mb-2 opacity-40" />
              No {filter === 'all' ? 'overdue or upcoming' : filter} reminders found across your libraries.
            </div>
          ) : (
            visible.map((rem) => {
              const badgeCls =
                rem.bucket === 'overdue'
                  ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                  : rem.bucket === 'today'
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'bg-blue-500/10 text-blue-700 dark:text-blue-300';
              const label =
                rem.daysDiff < 0
                  ? `${Math.abs(rem.daysDiff)}d overdue`
                  : rem.daysDiff === 0
                    ? 'Due today'
                    : `In ${rem.daysDiff}d`;
              return (
                <button
                  key={rem.id}
                  type="button"
                  onClick={() => {
                    onJumpToRecord(rem.library.id, rem.row.__id);
                    onClose();
                  }}
                  className="w-full px-5 py-3 flex items-center gap-3 hover:bg-[var(--bg-hover)] text-left cursor-pointer"
                >
                  <span
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0"
                    style={{ backgroundColor: rem.library.color || '#1d5ce0' }}
                  >
                    <LibraryIcon name={rem.library.icon} className="w-4 h-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                      {rem.title}
                    </div>
                    <div className="text-[11.5px] text-[var(--text-muted)] truncate">
                      {rem.library.name} · {rem.fieldLabel}: <span className="font-mono">{rem.dateStr}</span>
                    </div>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-[11px] font-semibold shrink-0 ${badgeCls}`}>
                    {label}
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 text-[var(--text-faint)] shrink-0" />
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
