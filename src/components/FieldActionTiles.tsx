/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  CalendarPlus,
  CaseSensitive,
  Check,
  ClipboardPaste,
  Download,
  ExternalLink,
  HelpCircle,
  RotateCcw,
  SpellCheck,
  X,
} from 'lucide-react';
import { FieldDef, LibraryDef, RecordRow, isLayoutFieldType } from '../types/database';

/* -------------------------------------------------------------------------- */
/* Helpers: ICS calendar event & Google/Outlook universal links               */
/* -------------------------------------------------------------------------- */

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatIcsUtc(date: Date): string {
  return (
    date.getUTCFullYear() +
    pad2(date.getUTCMonth() + 1) +
    pad2(date.getUTCDate()) +
    'T' +
    pad2(date.getUTCHours()) +
    pad2(date.getUTCMinutes()) +
    pad2(date.getUTCSeconds()) +
    'Z'
  );
}

function formatIcsDateOnly(date: Date): string {
  return date.getFullYear() + pad2(date.getMonth() + 1) + pad2(date.getDate());
}

function escapeIcsText(val: string): string {
  return val
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function parseEventDateFromDraft(
  field: FieldDef,
  strVal: string,
  library: LibraryDef | undefined,
  draft: Record<string, unknown>
): { start: Date; end: Date; allDay: boolean } {
  const tryParse = (raw: string, fType?: string): { start: Date; allDay: boolean } | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;

    // Handle JSON schedule object from DateScheduleEditor if present
    if (trimmed.startsWith('{')) {
      try {
        const obj = JSON.parse(trimmed) as { date?: string; time?: string };
        if (obj.date) {
          return tryParse(obj.time ? `${obj.date}T${obj.time}` : obj.date, obj.time ? 'datetime' : 'date');
        }
      } catch {
        // ignore
      }
    }

    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const [y, m, d] = trimmed.split('-').map(Number);
      return { start: new Date(y, m - 1, d, 9, 0, 0), allDay: fType === 'date' || !fType };
    }

    if (/^\d{2}:\d{2}(:\d{2})?$/.test(trimmed)) {
      const [hh, mm] = trimmed.split(':').map(Number);
      const now = new Date();
      now.setHours(hh, mm, 0, 0);
      return { start: now, allDay: false };
    }

    const normalized = trimmed.replace(' ', 'T');
    const parsed = new Date(normalized);
    if (!Number.isNaN(parsed.getTime())) {
      return { start: parsed, allDay: false };
    }
    return null;
  };

  let picked = tryParse(strVal, field.type);

  // If invoked from a text field, look for a date/datetime field on the same record
  if (!picked && library) {
    const dateField = library.fields.find((f) => f.type === 'datetime' || f.type === 'date');
    if (dateField) {
      const raw = draft[dateField.key];
      if (typeof raw === 'string' && raw.trim()) {
        picked = tryParse(raw, dateField.type);
      }
    }
  }

  if (!picked) {
    const start = new Date();
    start.setMinutes(0, 0, 0);
    start.setHours(start.getHours() + 1);
    picked = { start, allDay: false };
  }

  const end = new Date(picked.start.getTime());
  if (picked.allDay) {
    end.setDate(end.getDate() + 1);
  } else {
    end.setHours(end.getHours() + 1);
  }

  return { start: picked.start, end, allDay: picked.allDay };
}

function buildDefaultEventTitle(
  field: FieldDef,
  strVal: string,
  library: LibraryDef | undefined,
  draft: Record<string, unknown>
): string {
  if ((field.type === 'text' || field.type === 'textarea') && strVal.trim()) {
    return strVal.trim().slice(0, 80);
  }
  if (library) {
    const titleField = library.fields.find(
      (f) => !isLayoutFieldType(f.type) && f.type === 'text' && typeof draft[f.key] === 'string' && String(draft[f.key]).trim()
    );
    if (titleField) {
      return String(draft[titleField.key]).trim().slice(0, 80);
    }
  }
  return library ? `${library.singularName} Event` : field.label;
}

function buildDefaultEventDescription(
  field: FieldDef,
  strVal: string,
  library: LibraryDef | undefined,
  draft: Record<string, unknown>
): string {
  const parts: string[] = [];
  if (field.type === 'textarea' && strVal.trim()) {
    parts.push(strVal.trim());
  }
  if (library) {
    for (const f of library.fields) {
      if (isLayoutFieldType(f.type) || f.id === field.id) continue;
      if (!['text', 'textarea', 'url', 'tel', 'email'].includes(f.type)) continue;
      const v = draft[f.key];
      if (typeof v === 'string' && v.trim()) {
        parts.push(`${f.label}: ${v.trim().slice(0, 200)}`);
      }
      if (parts.length >= 6) break;
    }
  }
  return parts.join('\n').slice(0, 1200);
}

function downloadIcsFile(params: {
  title: string;
  description: string;
  location: string;
  start: Date;
  end: Date;
  allDay: boolean;
}) {
  const dtStamp = formatIcsUtc(new Date());
  const uid = `fieldbase-${Date.now()}@fieldbase.app`;
  const startLine = params.allDay
    ? `DTSTART;VALUE=DATE:${formatIcsDateOnly(params.start)}`
    : `DTSTART:${formatIcsUtc(params.start)}`;
  const endLine = params.allDay
    ? `DTEND;VALUE=DATE:${formatIcsDateOnly(params.end)}`
    : `DTEND:${formatIcsUtc(params.end)}`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Fieldbase//Event Creator//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${dtStamp}`,
    startLine,
    endLine,
    `SUMMARY:${escapeIcsText(params.title || 'Fieldbase Event')}`,
  ];
  if (params.description.trim()) {
    lines.push(`DESCRIPTION:${escapeIcsText(params.description.trim())}`);
  }
  if (params.location.trim()) {
    lines.push(`LOCATION:${escapeIcsText(params.location.trim())}`);
  }
  lines.push('END:VEVENT', 'END:VCALENDAR');

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(params.title || 'event').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 48)}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function buildGoogleCalendarUrl(params: {
  title: string;
  description: string;
  location: string;
  start: Date;
  end: Date;
  allDay: boolean;
}): string {
  const dates = params.allDay
    ? `${formatIcsDateOnly(params.start)}/${formatIcsDateOnly(params.end)}`
    : `${formatIcsUtc(params.start)}/${formatIcsUtc(params.end)}`;
  const qs = new URLSearchParams({
    action: 'TEMPLATE',
    text: params.title || 'Fieldbase Event',
    dates,
    details: params.description || '',
    location: params.location || '',
  });
  return `https://calendar.google.com/calendar/render?${qs.toString()}`;
}

function buildOutlookCalendarUrl(params: {
  title: string;
  description: string;
  location: string;
  start: Date;
  end: Date;
  allDay: boolean;
}): string {
  const qs = new URLSearchParams({
    path: '/calendar/action/compose',
    rru: 'addevent',
    subject: params.title || 'Fieldbase Event',
    startdt: params.start.toISOString(),
    enddt: params.end.toISOString(),
    body: params.description || '',
    location: params.location || '',
    allday: params.allDay ? 'true' : 'false',
  });
  return `https://outlook.live.com/calendar/0/deeplink/compose?${qs.toString()}`;
}

function toInputDateTimeLocal(date: Date): string {
  return (
    date.getFullYear() +
    '-' +
    pad2(date.getMonth() + 1) +
    '-' +
    pad2(date.getDate()) +
    'T' +
    pad2(date.getHours()) +
    ':' +
    pad2(date.getMinutes())
  );
}

/* -------------------------------------------------------------------------- */
/* 1. Set Event Tile (Universal Native Calendar / .ics / Google / Outlook)    */
/* -------------------------------------------------------------------------- */

export function SetEventTileButton({
  field,
  strVal,
  library,
  draft,
  size = 'md',
}: {
  field: FieldDef;
  strVal: string;
  library?: LibraryDef;
  draft: Record<string, unknown>;
  size?: 'sm' | 'md';
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [allDay, setAllDay] = useState(false);
  const [startLocal, setStartLocal] = useState('');
  const [endLocal, setEndLocal] = useState('');

  const handleOpen = () => {
    const parsed = parseEventDateFromDraft(field, strVal, library, draft);
    setTitle(buildDefaultEventTitle(field, strVal, library, draft));
    setDescription(buildDefaultEventDescription(field, strVal, library, draft));
    setLocation('');
    setAllDay(parsed.allDay);
    setStartLocal(toInputDateTimeLocal(parsed.start));
    setEndLocal(toInputDateTimeLocal(parsed.end));
    setOpen(true);
  };

  const getEventParams = () => {
    const start = startLocal ? new Date(startLocal) : new Date();
    const validStart = Number.isNaN(start.getTime()) ? new Date() : start;
    let end = endLocal ? new Date(endLocal) : new Date(validStart.getTime() + 3600000);
    if (Number.isNaN(end.getTime()) || end <= validStart) {
      end = new Date(validStart.getTime() + (allDay ? 86400000 : 3600000));
    }
    return { title: title.trim() || 'Fieldbase Event', description, location, start: validStart, end, allDay };
  };

  const btnCls =
    size === 'sm' ? 'h-8 w-8' : 'h-[38px] w-[38px]';

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => (open ? setOpen(false) : handleOpen())}
        title="Set calendar event"
        aria-label={`Set event from ${field.label}`}
        className={`${btnCls} rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--accent-soft)] hover:border-[var(--accent)]/50 text-[var(--accent)] flex items-center justify-center cursor-pointer transition-colors`}
      >
        <CalendarPlus className="w-4 h-4" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40 max-sm:bg-black/45" onClick={() => setOpen(false)} />
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-0 top-full mt-1.5 z-50 w-72 sm:w-80 max-sm:fixed max-sm:left-1/2 max-sm:top-1/2 max-sm:-translate-x-1/2 max-sm:-translate-y-1/2 max-sm:right-auto max-sm:mt-0 max-sm:w-[calc(100vw-24px)] max-sm:max-w-sm max-sm:max-h-[82vh] max-sm:overflow-y-auto rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] shadow-xl p-3 space-y-2.5 text-[12px]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                <CalendarPlus className="w-3.5 h-3.5 text-[var(--accent)]" />
                Create Calendar Event
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-0.5 rounded text-[var(--text-muted)] hover:bg-[var(--bg-hover)] cursor-pointer"
                aria-label="Close event creator"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-2">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Event title"
                className="w-full h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
              <label className="flex items-center gap-2 text-[11.5px] text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={allDay}
                  onChange={(e) => setAllDay(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                All-day event
              </label>
              <div className="grid grid-cols-1 gap-1.5">
                <label className="space-y-0.5">
                  <span className="text-[10.5px] text-[var(--text-muted)]">Start</span>
                  <input
                    type={allDay ? 'date' : 'datetime-local'}
                    value={allDay ? startLocal.slice(0, 10) : startLocal}
                    onChange={(e) => {
                      const val = e.target.value;
                      setStartLocal(allDay && val ? `${val}T09:00` : val);
                    }}
                    className="w-full h-8 px-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[11.5px] font-mono text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-[10.5px] text-[var(--text-muted)]">End</span>
                  <input
                    type={allDay ? 'date' : 'datetime-local'}
                    value={allDay ? endLocal.slice(0, 10) : endLocal}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEndLocal(allDay && val ? `${val}T10:00` : val);
                    }}
                    className="w-full h-8 px-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[11.5px] font-mono text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  />
                </label>
              </div>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Location (optional)"
                className="w-full h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Notes (optional)"
                className="w-full p-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[11.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] resize-none"
              />
            </div>

            <div className="space-y-1.5 pt-1 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => {
                  downloadIcsFile(getEventParams());
                  setOpen(false);
                }}
                className="w-full h-8 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Save to Device Calendar (.ics)
              </button>
              <div className="grid grid-cols-2 gap-1.5">
                <a
                  href={buildGoogleCalendarUrl(getEventParams())}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setOpen(false)}
                  className="h-7 px-2 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[11.5px] font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-1"
                >
                  <ExternalLink className="w-3 h-3 text-[var(--accent)]" />
                  Google
                </a>
                <a
                  href={buildOutlookCalendarUrl(getEventParams())}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setOpen(false)}
                  className="h-7 px-2 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[11.5px] font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-1"
                >
                  <ExternalLink className="w-3 h-3 text-[var(--accent)]" />
                  Outlook
                </a>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Paste / Clipboard Tile                                                  */
/* -------------------------------------------------------------------------- */

export function PasteTileButton({
  onPasteText,
  disabled,
  size = 'md',
}: {
  onPasteText: (text: string) => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
}) {
  const [status, setStatus] = useState<'idle' | 'ok' | 'err'>('idle');
  const btnCls = size === 'sm' ? 'h-8 w-8' : 'h-[38px] w-[38px]';

  const handlePaste = async () => {
    if (disabled) return;
    try {
      if (!navigator.clipboard?.readText) {
        setStatus('err');
        window.setTimeout(() => setStatus('idle'), 1800);
        return;
      }
      const txt = await navigator.clipboard.readText();
      if (txt) {
        onPasteText(txt);
        setStatus('ok');
      } else {
        setStatus('err');
      }
    } catch {
      setStatus('err');
    }
    window.setTimeout(() => setStatus('idle'), 1600);
  };

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => void handlePaste()}
      title={
        status === 'err'
          ? 'Clipboard blocked or empty — use Ctrl/Cmd+V'
          : status === 'ok'
            ? 'Pasted from clipboard'
            : 'Paste from clipboard'
      }
      aria-label="Paste from clipboard"
      className={`${btnCls} rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--accent-soft)] hover:border-[var(--accent)]/50 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45 transition-colors ${
        status === 'ok'
          ? 'text-[var(--success)] border-[var(--success)]/40'
          : status === 'err'
            ? 'text-[var(--danger)] border-[var(--danger)]/40'
            : 'text-[var(--text-secondary)] hover:text-[var(--accent)]'
      }`}
    >
      {status === 'ok' ? <Check className="w-4 h-4" /> : <ClipboardPaste className="w-4 h-4" />}
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Spellcheck Tile                                                         */
/* -------------------------------------------------------------------------- */

export function SpellcheckTileButton({
  active,
  onToggle,
  disabled,
  size = 'md',
}: {
  active: boolean;
  onToggle: () => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
}) {
  const btnCls = size === 'sm' ? 'h-8 w-8' : 'h-[38px] w-[38px]';
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onToggle}
      aria-pressed={active}
      title={active ? 'Spellcheck ON (click to disable)' : 'Spellcheck OFF (click to enable)'}
      aria-label="Toggle spellcheck"
      className={`${btnCls} rounded-lg border flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45 transition-colors ${
        active
          ? 'border-[var(--accent)]/60 bg-[var(--accent-soft)] text-[var(--accent)]'
          : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:bg-[var(--bg-hover)]'
      }`}
    >
      <SpellCheck className="w-4 h-4" />
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Case Convert Tile                                                       */
/* -------------------------------------------------------------------------- */

function toTitleCase(input: string): string {
  return input.replace(/\w\S*/g, (word) =>
    word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
  );
}

function toSentenceCase(input: string): string {
  const lower = input.toLowerCase();
  return lower.replace(/(^\s*[a-z])|([.!?]\s+[a-z])/g, (m) => m.toUpperCase());
}

export function CaseConvertTileButton({
  value,
  onConvert,
  disabled,
  size = 'md',
}: {
  value: string;
  onConvert: (next: string) => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
}) {
  const [open, setOpen] = useState(false);
  const btnCls = size === 'sm' ? 'h-8 w-8' : 'h-[38px] w-[38px]';

  const apply = (fn: (s: string) => string) => {
    if (value) onConvert(fn(value));
    setOpen(false);
  };

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        disabled={disabled || !value}
        onClick={() => setOpen((o) => !o)}
        title="Convert text case"
        aria-label="Convert text case"
        className={`${btnCls} rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--accent-soft)] hover:border-[var(--accent)]/50 text-[var(--text-secondary)] hover:text-[var(--accent)] flex items-center justify-center cursor-pointer disabled:opacity-40 transition-colors`}
      >
        <CaseSensitive className="w-4 h-4" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40 max-sm:bg-black/45" onClick={() => setOpen(false)} />
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-0 top-full mt-1.5 z-50 w-44 max-sm:fixed max-sm:left-1/2 max-sm:top-1/2 max-sm:-translate-x-1/2 max-sm:-translate-y-1/2 max-sm:right-auto max-sm:mt-0 max-sm:w-[calc(100vw-24px)] max-sm:max-w-xs rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] shadow-xl p-1.5 space-y-0.5 text-[12px]"
          >
            <button
              type="button"
              onClick={() => apply((s) => s.toUpperCase())}
              className="w-full px-2.5 py-1.5 rounded-lg text-left hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] text-[var(--text-primary)] cursor-pointer font-medium"
            >
              UPPERCASE
            </button>
            <button
              type="button"
              onClick={() => apply((s) => s.toLowerCase())}
              className="w-full px-2.5 py-1.5 rounded-lg text-left hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] text-[var(--text-primary)] cursor-pointer font-medium"
            >
              lowercase
            </button>
            <button
              type="button"
              onClick={() => apply(toTitleCase)}
              className="w-full px-2.5 py-1.5 rounded-lg text-left hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] text-[var(--text-primary)] cursor-pointer font-medium"
            >
              Title Case
            </button>
            <button
              type="button"
              onClick={() => apply(toSentenceCase)}
              className="w-full px-2.5 py-1.5 rounded-lg text-left hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] text-[var(--text-primary)] cursor-pointer font-medium"
            >
              Sentence case
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. Help / Example Tile (label-level inline icon + popover)                 */
/* -------------------------------------------------------------------------- */

export function HelpExampleTileButton({
  field,
  onUseExample,
}: {
  field: FieldDef;
  onUseExample?: (example: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const exampleText = (field.options?.helpExample || field.options?.placeholder || '').trim();
  const helpText = (field.helpText || '').trim();

  return (
    <span className="relative inline-flex shrink-0">
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        title="Help & example"
        aria-label={`Help and example for ${field.label}`}
        className="w-5 h-5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--accent-soft)] hover:border-[var(--accent)]/50 text-[var(--text-muted)] hover:text-[var(--accent)] inline-flex items-center justify-center cursor-pointer transition-colors"
      >
        <HelpCircle className="w-3 h-3" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40 max-sm:bg-black/45" onClick={() => setOpen(false)} />
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-0 top-full mt-1.5 z-50 w-64 max-sm:fixed max-sm:left-1/2 max-sm:top-1/2 max-sm:-translate-x-1/2 max-sm:-translate-y-1/2 max-sm:right-auto max-sm:mt-0 max-sm:w-[calc(100vw-24px)] max-sm:max-w-sm max-sm:max-h-[82vh] max-sm:overflow-y-auto rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] shadow-xl p-3 space-y-2 text-[12px] normal-case tracking-normal font-normal"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[var(--text-primary)] truncate">
                {field.label}
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-0.5 rounded text-[var(--text-muted)] hover:bg-[var(--bg-hover)] cursor-pointer"
                aria-label="Close help"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
            {helpText ? (
              <p className="text-[var(--text-secondary)] leading-snug">{helpText}</p>
            ) : (
              <p className="text-[var(--text-muted)] leading-snug">
                Enter a valid value for this {field.type.replace(/_/g, ' ')} field.
              </p>
            )}
            {exampleText && (
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 space-y-1">
                <div className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-faint)]">
                  Example
                </div>
                <div className="font-mono text-[11.5px] text-[var(--text-primary)] break-words">
                  {exampleText}
                </div>
              </div>
            )}
            {exampleText && onUseExample && !field.readonly && (
              <button
                type="button"
                onClick={() => {
                  onUseExample(exampleText);
                  setOpen(false);
                }}
                className="w-full h-7 px-2.5 rounded-lg bg-[var(--accent-soft)] hover:bg-[var(--accent)] hover:text-white text-[var(--accent)] text-[11.5px] font-semibold cursor-pointer transition-colors"
              >
                Use example
              </button>
            )}
          </div>
        </>
      )}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* 6. Clear / Reset Tile (universal for every data field)                     */
/* -------------------------------------------------------------------------- */

export function ClearResetTileButton({
  fieldLabel,
  hasDefault,
  disabled,
  onClear,
}: {
  fieldLabel: string;
  hasDefault: boolean;
  disabled?: boolean;
  onClear: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClear();
      }}
      title={hasDefault ? `Reset ${fieldLabel} to default` : `Clear ${fieldLabel}`}
      aria-label={hasDefault ? `Reset ${fieldLabel}` : `Clear ${fieldLabel}`}
      className="w-5 h-5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--danger-soft)] hover:border-[var(--danger)]/40 text-[var(--text-muted)] hover:text-[var(--danger)] inline-flex items-center justify-center cursor-pointer disabled:opacity-40 transition-colors shrink-0"
    >
      <RotateCcw className="w-3 h-3" />
    </button>
  );
}
