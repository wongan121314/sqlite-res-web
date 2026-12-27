/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  Columns3,
  Database,
  ExternalLink,
  Loader2,
  Pencil,
  PlusCircle,
  Send,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  CellValue,
  FieldDef,
  LibraryDef,
  RecordRow,
  formatNumberDisplay,
  isLayoutFieldType,
  isMediaAsset,
  summarizeRecordTitle,
} from '../types/database';
import { evaluateSafeFormula } from '../utils/safeFormula';
import { requestAssistant } from '../services/aiClient';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ProposedRecordAction {
  id: string;
  type: 'create' | 'update';
  libraryId: string;
  libraryName?: string;
  recordId?: string;
  recordLabel?: string;
  summary?: string;
  fields: Record<string, unknown>;
  status: 'pending' | 'saving' | 'saved' | 'dismissed' | 'error';
  error?: string;
  savedRecordId?: string;
  savedLibraryId?: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  actions?: ProposedRecordAction[];
  createdAt: string;
}

interface MentionItem {
  id: string;
  kind: 'library' | 'field';
  libraryId: string;
  label: string;
  sublabel: string;
  insertText: string;
  meta: string;
  libNameLower: string;
  fieldLabelLower: string;
  fieldKeyLower: string;
  searchText: string;
}

interface MentionState {
  query: string;
  start: number;
  end: number;
}

function detectMention(text: string, cursor: number): MentionState | null {
  const safeCursor = Math.max(0, Math.min(cursor, text.length));
  const before = text.slice(0, safeCursor);
  const match = before.match(/(^|\s)@([^\s@]*)$/);
  if (!match) return null;
  const query = match[2] ?? '';
  const start = safeCursor - query.length - 1;
  return { query, start, end: safeCursor };
}

interface AIAssistantViewProps {
  libraries: LibraryDef[];
  recordsByLibrary: Record<string, RecordRow[]>;
  unlockedLibraryIds?: Set<string>;
  onSaveRecord?: (
    libraryId: string,
    draft: Record<string, CellValue>,
    isNew: boolean,
    existingId?: string
  ) => Promise<{ ok: boolean; error?: string; recordId?: string }>;
  onJumpToRecord?: (libraryId: string, recordId: string) => void;
}

const STARTER_PROMPTS = [
  'Give me a complete summary of all my libraries and record counts.',
  'Which libraries have the most records and what key numbers stand out?',
  'Help me write a calculated formula using my fields.',
  'Draft a new entry for one of my libraries so I can review and save it.',
];

const READONLY_OR_BINARY_TYPES = new Set([
  'formula',
  'lookup',
  'rollup',
  'camera',
  'file',
  'audio',
  'video',
  'draw',
  'signature',
]);

function serializeValue(val: unknown): string {
  if (val === null || val === undefined || val === '') return '';
  if (isMediaAsset(val)) return `[File: ${val.name || 'attachment'}]`;
  if (Array.isArray(val)) return val.map(serializeValue).filter(Boolean).join(', ');
  if (typeof val === 'object') return '';
  const s = String(val).trim();
  return s.length > 140 ? `${s.slice(0, 140)}...` : s;
}

function buildWorkspaceSnapshot(
  libraries: LibraryDef[],
  recordsByLibrary: Record<string, RecordRow[]>,
  question: string,
  selectedLibId: string
): string {
  const scopeLibs =
    selectedLibId === '__all__'
      ? libraries
      : libraries.filter((l) => l.id === selectedLibId);

  const keywords = question
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);

  const lines: string[] = [];
  lines.push(`Total libraries in scope: ${scopeLibs.length}`);

  const perLibCharBudget = Math.max(
    1800,
    Math.floor(48000 / Math.max(1, scopeLibs.length))
  );

  for (const lib of scopeLibs) {
    const rows = recordsByLibrary[lib.id] || [];
    const dataFields = lib.fields.filter((f) => !isLayoutFieldType(f.type));

    const libBlock: string[] = [];
    libBlock.push(
      `\n=== LIBRARY: ${lib.name} (id: ${lib.id}, group: ${lib.group || 'My Libraries'}, records: ${rows.length}) ===`
    );
    if (lib.description) libBlock.push(`Description: ${lib.description}`);
    libBlock.push(
      `Fields: ${dataFields
        .map((f) => {
          const choices =
            f.options?.choices && f.options.choices.length > 0
              ? ` | choices=${f.options.choices.slice(0, 12).join(', ')}`
              : '';
          const ro = READONLY_OR_BINARY_TYPES.has(f.type) ? ' | read-only' : '';
          return `${f.label} [${f.key}: ${f.type}${choices}${ro}]`;
        })
        .join(', ')}`
    );

    // Numeric summaries for integer/real/formula fields
    const numSummaries: string[] = [];
    for (const f of dataFields) {
      if (!['integer', 'real', 'formula', 'rating'].includes(f.type)) continue;
      const nums: number[] = [];
      for (const r of rows) {
        let raw: unknown = r[f.key];
        if (f.type === 'formula' && f.options?.expression) {
          const ev = evaluateSafeFormula(f.options.expression, r as Record<string, unknown>, dataFields);
          raw = ev.error ? null : ev.value;
        }
        if (raw === null || raw === undefined || raw === '') continue;
        const n = Number(String(raw).replace(/,/g, ''));
        if (Number.isFinite(n)) nums.push(n);
      }
      if (nums.length > 0) {
        const sum = nums.reduce((a, b) => a + b, 0);
        const avg = sum / nums.length;
        const min = Math.min(...nums);
        const max = Math.max(...nums);
        numSummaries.push(
          `${f.label}: count=${nums.length}, sum=${formatNumberDisplay(sum, f.options)}, avg=${formatNumberDisplay(Math.round(avg * 100) / 100, f.options)}, min=${formatNumberDisplay(min, f.options)}, max=${formatNumberDisplay(max, f.options)}`
        );
      }
    }
    if (numSummaries.length > 0) {
      libBlock.push(`Numeric stats: ${numSummaries.join(' | ')}`);
    }

    // Score records so records matching keywords in the question are prioritized
    const scored = rows.map((row, idx) => {
      let score = 0;
      if (keywords.length > 0) {
        const hay = dataFields
          .map((f) => serializeValue(row[f.key]).toLowerCase())
          .join(' ');
        for (const kw of keywords) {
          if (hay.includes(kw)) score += 1;
        }
      }
      return { row, idx, score };
    });
    scored.sort((a, b) => b.score - a.score || a.idx - b.idx);

    let usedChars = libBlock.join('\n').length;
    let included = 0;
    const maxRows = selectedLibId === '__all__' ? 25 : 80;

    for (const item of scored) {
      if (included >= maxRows) break;
      const parts: string[] = [];
      for (const f of dataFields.slice(0, 14)) {
        let val: unknown = item.row[f.key];
        if (f.type === 'formula' && f.options?.expression) {
          const ev = evaluateSafeFormula(f.options.expression, item.row as Record<string, unknown>, dataFields);
          val = ev.error ? '' : ev.value;
        }
        const s = serializeValue(val);
        if (s) parts.push(`${f.label}=${s}`);
      }
      const line = `- [id=${item.row.__id}] ${parts.length > 0 ? parts.join(' | ') : '(empty record)'}`;
      if (usedChars + line.length + 1 > perLibCharBudget && included >= 3) break;
      libBlock.push(line);
      usedChars += line.length + 1;
      included++;
    }

    if (rows.length > included) {
      libBlock.push(`... (${rows.length - included} more record(s) omitted for brevity)`);
    }

    lines.push(libBlock.join('\n'));
  }

  return lines.join('\n').slice(0, 58000);
}

function parseAssistantResponse(rawReply: string, msgId: string): {
  content: string;
  actions: ProposedRecordAction[];
} {
  const actions: ProposedRecordAction[] = [];
  const blockRegex = /```fieldbase-action(?:\s+json)?\s*([\s\S]*?)```/gi;
  let actionIdx = 0;

  const cleaned = rawReply
    .replace(blockRegex, (_full, jsonText: string) => {
      try {
        const parsed = JSON.parse(jsonText.trim());
        const items = Array.isArray(parsed) ? parsed : [parsed];
        for (const item of items) {
          if (!item || typeof item !== 'object') continue;
          const obj = item as Record<string, unknown>;
          const type = obj.type === 'update' ? 'update' : obj.type === 'create' ? 'create' : null;
          if (!type) continue;
          const fields =
            obj.fields && typeof obj.fields === 'object' && !Array.isArray(obj.fields)
              ? (obj.fields as Record<string, unknown>)
              : {};
          actions.push({
            id: `${msgId}_act_${actionIdx++}`,
            type,
            libraryId: typeof obj.libraryId === 'string' ? obj.libraryId.trim() : '',
            libraryName: typeof obj.libraryName === 'string' ? obj.libraryName.trim() : undefined,
            recordId: typeof obj.recordId === 'string' ? obj.recordId.trim() : undefined,
            recordLabel: typeof obj.recordLabel === 'string' ? obj.recordLabel.trim() : undefined,
            summary: typeof obj.summary === 'string' ? obj.summary.trim() : undefined,
            fields,
            status: 'pending',
          });
        }
      } catch {
        // Ignore malformed JSON blocks safely without crashing the chat
      }
      return '';
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { content: cleaned || rawReply.trim(), actions };
}

function resolveLibrary(action: ProposedRecordAction, libraries: LibraryDef[]): LibraryDef | null {
  if (action.libraryId) {
    const byId = libraries.find((l) => l.id === action.libraryId);
    if (byId) return byId;
  }
  if (action.libraryName) {
    const target = action.libraryName.toLowerCase();
    const byName = libraries.find(
      (l) => l.name.toLowerCase() === target || l.singularName.toLowerCase() === target
    );
    if (byName) return byName;
  }
  return null;
}

function findFieldDef(rawKey: string, fields: FieldDef[]): FieldDef | null {
  const exact = fields.find((f) => f.key === rawKey);
  if (exact) return exact;
  const lower = rawKey.toLowerCase();
  return (
    fields.find((f) => f.key.toLowerCase() === lower) ||
    fields.find((f) => f.label.toLowerCase() === lower) ||
    null
  );
}

function coerceFieldValue(field: FieldDef | null, raw: unknown): CellValue {
  if (raw === null || raw === undefined) return '';
  if (!field) {
    if (typeof raw === 'number') return raw;
    if (typeof raw === 'boolean') return raw ? 1 : 0;
    if (Array.isArray(raw)) return raw.map(String).join(', ');
    return String(raw);
  }
  if (field.type === 'integer') {
    const n = Number(String(raw).replace(/,/g, ''));
    return Number.isFinite(n) ? Math.round(n) : '';
  }
  if (field.type === 'real' || field.type === 'rating' || field.type === 'range') {
    const n = Number(String(raw).replace(/,/g, ''));
    return Number.isFinite(n) ? n : '';
  }
  if (field.type === 'checkbox') {
    if (typeof raw === 'boolean') return raw ? 1 : 0;
    const s = String(raw).trim().toLowerCase();
    return s === 'true' || s === 'yes' || s === '1' ? 1 : 0;
  }
  if (field.type === 'multiselect' || field.type === 'checkbox_group' || field.type === 'list') {
    if (Array.isArray(raw)) return raw.map((x) => String(x).trim()).filter(Boolean).join(', ');
    return String(raw);
  }
  if (Array.isArray(raw)) return raw.map(String).join(', ');
  if (typeof raw === 'object') return JSON.stringify(raw);
  return String(raw);
}

export function AIAssistantView({
  libraries,
  recordsByLibrary,
  unlockedLibraryIds,
  onSaveRecord,
  onJumpToRecord,
}: AIAssistantViewProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [scopeLibId, setScopeLibId] = useState<string>('__all__');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mentionState, setMentionState] = useState<MentionState | null>(null);
  const [activeMentionIdx, setActiveMentionIdx] = useState(0);
  const endRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const totalRecords = useMemo(
    () => Object.values(recordsByLibrary).reduce((acc, rows) => acc + rows.length, 0),
    [recordsByLibrary]
  );

  const allMentions = useMemo<MentionItem[]>(() => {
    const items: MentionItem[] = [];
    for (const lib of libraries) {
      const rowCount = (recordsByLibrary[lib.id] || []).length;
      const libNameLower = lib.name.toLowerCase();
      items.push({
        id: `lib:${lib.id}`,
        kind: 'library',
        libraryId: lib.id,
        label: lib.name,
        sublabel: lib.group || 'Library',
        insertText: `@${lib.name}`,
        meta: `${rowCount} ${rowCount === 1 ? 'record' : 'records'}`,
        libNameLower,
        fieldLabelLower: '',
        fieldKeyLower: '',
        searchText: `${lib.name} ${lib.singularName} ${lib.group || ''}`.toLowerCase(),
      });
      for (const f of lib.fields) {
        if (isLayoutFieldType(f.type)) continue;
        const fieldLabelLower = f.label.toLowerCase();
        const fieldKeyLower = f.key.toLowerCase();
        items.push({
          id: `fld:${lib.id}:${f.key}`,
          kind: 'field',
          libraryId: lib.id,
          label: `${lib.name}.${f.label}`,
          sublabel: f.key,
          insertText: `@${lib.name}.${f.label}`,
          meta: f.type,
          libNameLower,
          fieldLabelLower,
          fieldKeyLower,
          searchText: `${lib.name}.${f.label} ${f.label} ${f.key} ${lib.name} ${f.type}`.toLowerCase(),
        });
      }
    }
    return items;
  }, [libraries, recordsByLibrary]);

  const mentionSuggestions = useMemo<MentionItem[]>(() => {
    if (!mentionState) return [];
    const q = mentionState.query.trim().toLowerCase();
    const hasDot = q.includes('.');
    const dotIdx = q.indexOf('.');
    const libPart = hasDot ? q.slice(0, dotIdx).trim() : '';
    const fieldPart = hasDot ? q.slice(dotIdx + 1).trim() : '';

    const filtered = allMentions.filter((item) => {
      if (!q) return true;
      if (hasDot) {
        if (item.kind !== 'field') return false;
        const libMatch = !libPart || item.libNameLower.includes(libPart);
        const fldMatch =
          !fieldPart ||
          item.fieldLabelLower.includes(fieldPart) ||
          item.fieldKeyLower.includes(fieldPart);
        return libMatch && fldMatch;
      }
      return item.searchText.includes(q);
    });

    const scored = filtered.map((item) => {
      let score = 0;
      if (scopeLibId !== '__all__' && item.libraryId === scopeLibId) score += 50;
      if (!hasDot && item.kind === 'library') score += 20;
      if (hasDot && item.kind === 'field') score += 20;
      if (q) {
        if (item.kind === 'library' && item.libNameLower.startsWith(q)) score += 30;
        if (
          item.kind === 'field' &&
          (item.fieldLabelLower.startsWith(hasDot ? fieldPart : q) ||
            item.fieldKeyLower.startsWith(hasDot ? fieldPart : q))
        ) {
          score += 25;
        }
        if (item.label.toLowerCase().startsWith(q)) score += 15;
      }
      return { item, score };
    });

    scored.sort((a, b) => b.score - a.score || a.item.label.localeCompare(b.item.label));
    return scored.slice(0, 12).map((s) => s.item);
  }, [allMentions, mentionState, scopeLibId]);

  const safeActiveMentionIdx =
    mentionSuggestions.length > 0 ? Math.min(activeMentionIdx, mentionSuggestions.length - 1) : 0;

  const updateMentionFromCursor = (value: string, cursor: number | null) => {
    if (cursor === null) {
      setMentionState(null);
      return;
    }
    const next = detectMention(value, cursor);
    setMentionState(next);
    if (next) setActiveMentionIdx(0);
  };

  const applyMention = (item: MentionItem) => {
    if (!mentionState) return;
    const before = input.slice(0, mentionState.start);
    const after = input.slice(mentionState.end);
    const spacer = after.startsWith(' ') ? '' : ' ';
    const nextText = `${before}${item.insertText}${spacer}${after}`;
    const nextCursor = before.length + item.insertText.length + spacer.length;
    setInput(nextText);
    setMentionState(null);
    setActiveMentionIdx(0);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const updateActionState = (
    messageId: string,
    actionId: string,
    updater: (act: ProposedRecordAction) => ProposedRecordAction
  ) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== messageId || !m.actions) return m;
        return {
          ...m,
          actions: m.actions.map((a) => (a.id === actionId ? updater(a) : a)),
        };
      })
    );
  };

  const handleConfirmAction = async (messageId: string, action: ProposedRecordAction) => {
    if (!onSaveRecord) return;

    const targetLib = resolveLibrary(action, libraries);
    if (!targetLib) {
      updateActionState(messageId, action.id, (a) => ({
        ...a,
        status: 'error',
        error: `Could not find library "${action.libraryName || action.libraryId}".`,
      }));
      return;
    }

    if (targetLib.passwordHash && unlockedLibraryIds && !unlockedLibraryIds.has(targetLib.id)) {
      updateActionState(messageId, action.id, (a) => ({
        ...a,
        status: 'error',
        error: `"${targetLib.name}" is password-locked. Unlock it from the library list before saving changes.`,
      }));
      return;
    }

    const libRows = recordsByLibrary[targetLib.id] || [];
    let existingRow: RecordRow | undefined;
    if (action.type === 'update') {
      existingRow = action.recordId
        ? libRows.find((r) => r.__id === action.recordId)
        : undefined;
      if (!existingRow && action.recordLabel) {
        const labelLower = action.recordLabel.toLowerCase();
        existingRow = libRows.find(
          (r) => summarizeRecordTitle(targetLib, r).toLowerCase() === labelLower
        );
      }
      if (!existingRow) {
        updateActionState(messageId, action.id, (a) => ({
          ...a,
          status: 'error',
          error: `Could not find the target record (${action.recordLabel || action.recordId || 'missing ID'}) in "${targetLib.name}".`,
        }));
        return;
      }
    }

    const draft: Record<string, CellValue> = {};
    for (const [rawKey, rawVal] of Object.entries(action.fields || {})) {
      const f = findFieldDef(rawKey, targetLib.fields);
      if (!f || isLayoutFieldType(f.type) || READONLY_OR_BINARY_TYPES.has(f.type)) continue;
      draft[f.key] = coerceFieldValue(f, rawVal);
    }

    if (Object.keys(draft).length === 0) {
      updateActionState(messageId, action.id, (a) => ({
        ...a,
        status: 'error',
        error: `No matching editable fields found in "${targetLib.name}".`,
      }));
      return;
    }

    updateActionState(messageId, action.id, (a) => ({
      ...a,
      status: 'saving',
      error: undefined,
    }));

    const res = await onSaveRecord(
      targetLib.id,
      draft,
      action.type === 'create',
      existingRow?.__id
    );

    if (!res.ok) {
      updateActionState(messageId, action.id, (a) => ({
        ...a,
        status: 'error',
        error: res.error || 'Could not save record.',
      }));
      return;
    }

    updateActionState(messageId, action.id, (a) => ({
      ...a,
      status: 'saved',
      savedRecordId: res.recordId || existingRow?.__id,
      savedLibraryId: targetLib.id,
      error: undefined,
    }));
  };

  const sendQuestion = async (rawText: string) => {
    const question = rawText.trim();
    if (!question || loading) return;

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: question,
      createdAt: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setMentionState(null);
    setActiveMentionIdx(0);
    setError(null);
    setLoading(true);
    setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 30);

    try {
      const workspaceContext = buildWorkspaceSnapshot(
        libraries,
        recordsByLibrary,
        question,
        scopeLibId
      );

      const reply = await requestAssistant({
        question,
        history: messages.slice(-8).map((m) => ({ role: m.role, content: m.content })),
        workspaceContext,
      });

      const msgId = `a_${Date.now()}`;
      const parsed = parseAssistantResponse(reply, msgId);
      const assistantMsg: ChatMessage = {
        id: msgId,
        role: 'assistant',
        content: parsed.content,
        actions: parsed.actions.length > 0 ? parsed.actions : undefined,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
    } catch (err) {
      console.error('[AI Assistant] Error:', err);
      setError(
        err instanceof Error
          ? err.message
          : 'Could not connect to the AI assistant. Check your connection and try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex-1 min-h-0 flex flex-col bg-[var(--bg-canvas)] overflow-hidden">
      {/* Header */}
      <header className="px-4 sm:px-6 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-lg bg-[var(--accent)] text-white flex items-center justify-center shrink-0">
            <Bot className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h1 className="text-[17px] font-bold tracking-tight text-[var(--text-primary)] truncate">
              AI Assistant
            </h1>
            <p className="text-[12px] text-[var(--text-muted)] truncate">
              Ask questions or draft changes across {libraries.length} librar
              {libraries.length === 1 ? 'y' : 'ies'} and {totalRecords.toLocaleString()} record
              {totalRecords === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)]">
            <Database className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
            <select
              value={scopeLibId}
              onChange={(e) => setScopeLibId(e.target.value)}
              aria-label="Assistant library scope"
              className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] max-w-[200px]"
            >
              <option value="__all__">All libraries ({libraries.length})</option>
              {libraries.map((lib) => (
                <option key={lib.id} value={lib.id}>
                  {lib.name} ({(recordsByLibrary[lib.id] || []).length})
                </option>
              ))}
            </select>
          </div>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                setError(null);
              }}
              className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12px] font-medium text-[var(--text-secondary)] inline-flex items-center gap-1.5 cursor-pointer"
              title="Clear conversation"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Clear</span>
            </button>
          )}
        </div>
      </header>

      {/* Messages area */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-5">
        <div className="max-w-3xl mx-auto space-y-4">
          {messages.length === 0 ? (
            <div className="py-10 space-y-6">
              <div className="text-center space-y-2">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
                  <Sparkles className="w-6 h-6" />
                </div>
                <h2 className="text-[19px] font-bold tracking-tight text-[var(--text-primary)]">
                  What would you like to know or update?
                </h2>
                <p className="text-[13px] text-[var(--text-muted)] max-w-md mx-auto">
                  Ask about totals, trends, formulas, or ask me to add or edit records—nothing is
                  saved until you review and confirm.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendQuestion(prompt)}
                    className="p-3.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]/50 text-left text-[12.5px] font-medium text-[var(--text-primary)] transition-colors cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex items-start gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  {!isUser && (
                    <span className="w-7 h-7 rounded-lg bg-[var(--accent)] text-white flex items-center justify-center shrink-0 mt-0.5">
                      <Bot className="w-4 h-4" />
                    </span>
                  )}
                  <div
                    className={`max-w-[88%] space-y-3 ${
                      isUser
                        ? 'rounded-2xl rounded-br-md px-4 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap break-words bg-[var(--accent)] text-white'
                        : 'rounded-2xl rounded-bl-md px-4 py-3 bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-primary)] break-words'
                    }`}
                  >
                    {isUser ? msg.content : <MarkdownRenderer content={msg.content} />}

                    {!isUser && msg.actions && msg.actions.length > 0 && (
                      <div className="space-y-2.5 pt-1 border-t border-[var(--border-subtle)]">
                        {msg.actions.map((act) => {
                          const targetLib = resolveLibrary(act, libraries);
                          const existingRow =
                            act.type === 'update' && targetLib
                              ? (recordsByLibrary[targetLib.id] || []).find(
                                  (r) =>
                                    (act.recordId && r.__id === act.recordId) ||
                                    (act.recordLabel &&
                                      summarizeRecordTitle(targetLib, r).toLowerCase() ===
                                        act.recordLabel.toLowerCase())
                                )
                              : undefined;
                          const fieldEntries = Object.entries(act.fields || {});

                          return (
                            <div
                              key={act.id}
                              className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 space-y-2.5 text-[12.5px]"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                      act.type === 'create'
                                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                        : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                    }`}
                                  >
                                    {act.type === 'create' ? (
                                      <>
                                        <PlusCircle className="w-3 h-3" /> New Record
                                      </>
                                    ) : (
                                      <>
                                        <Pencil className="w-3 h-3" /> Edit Record
                                      </>
                                    )}
                                  </span>
                                  <span className="font-semibold text-[var(--text-primary)] truncate">
                                    {targetLib?.name || act.libraryName || act.libraryId || 'Unknown library'}
                                  </span>
                                </div>
                                {act.status === 'saved' && (
                                  <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[var(--success)]">
                                    <CheckCircle2 className="w-3.5 h-3.5" /> Saved
                                  </span>
                                )}
                                {act.status === 'dismissed' && (
                                  <span className="text-[11.5px] text-[var(--text-muted)]">
                                    Cancelled
                                  </span>
                                )}
                              </div>

                              {(act.summary || act.recordLabel || existingRow) && (
                                <p className="text-[12px] text-[var(--text-secondary)]">
                                  {act.summary ||
                                    (act.type === 'update'
                                      ? `Update "${
                                          existingRow && targetLib
                                            ? summarizeRecordTitle(targetLib, existingRow)
                                            : act.recordLabel || act.recordId
                                        }"`
                                      : 'Review values before saving')}
                                </p>
                              )}

                              {fieldEntries.length > 0 && (
                                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
                                  {fieldEntries.map(([rawKey, rawVal]) => {
                                    const fieldDef = targetLib
                                      ? findFieldDef(rawKey, targetLib.fields)
                                      : null;
                                    const label = fieldDef?.label || rawKey;
                                    const prevVal =
                                      existingRow && fieldDef
                                        ? serializeValue(existingRow[fieldDef.key])
                                        : '';
                                    const editable =
                                      act.status === 'pending' || act.status === 'error';

                                    return (
                                      <div
                                        key={rawKey}
                                        className="px-2.5 py-1.5 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3"
                                      >
                                        <span className="sm:w-36 shrink-0 text-[11.5px] font-medium text-[var(--text-muted)] truncate">
                                          {label}
                                        </span>
                                        <div className="flex-1 min-w-0 space-y-0.5">
                                          {editable ? (
                                            <input
                                              type="text"
                                              value={
                                                Array.isArray(rawVal)
                                                  ? rawVal.join(', ')
                                                  : String(rawVal ?? '')
                                              }
                                              onChange={(e) => {
                                                const v = e.target.value;
                                                updateActionState(msg.id, act.id, (prev) => ({
                                                  ...prev,
                                                  fields: {
                                                    ...prev.fields,
                                                    [rawKey]: v,
                                                  },
                                                }));
                                              }}
                                              className="w-full h-7 px-2 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                                            />
                                          ) : (
                                            <div className="text-[12px] text-[var(--text-primary)] font-medium">
                                              {Array.isArray(rawVal)
                                                ? rawVal.join(', ')
                                                : String(rawVal ?? '')}
                                            </div>
                                          )}
                                          {act.type === 'update' && prevVal && (
                                            <div className="text-[11px] text-[var(--text-faint)] truncate">
                                              Previous: {prevVal}
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}

                              {act.error && (
                                <div className="flex items-start gap-1.5 text-[11.5px] text-[var(--danger)]">
                                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                  <span>{act.error}</span>
                                </div>
                              )}

                              {onSaveRecord &&
                                (act.status === 'pending' ||
                                  act.status === 'error' ||
                                  act.status === 'saving') && (
                                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                    <button
                                      type="button"
                                      disabled={act.status === 'saving' || !targetLib}
                                      onClick={() => void handleConfirmAction(msg.id, act)}
                                      className="h-7 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                    >
                                      {act.status === 'saving' ? (
                                        <>
                                          <Loader2 className="w-3 h-3 animate-spin" /> Saving…
                                        </>
                                      ) : (
                                        <>
                                          <CheckCircle2 className="w-3 h-3" /> Confirm &amp; Save
                                        </>
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={act.status === 'saving'}
                                      onClick={() =>
                                        updateActionState(msg.id, act.id, (prev) => ({
                                          ...prev,
                                          status: 'dismissed',
                                          error: undefined,
                                        }))
                                      }
                                      className="h-7 px-2.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                    >
                                      <X className="w-3 h-3" /> Cancel
                                    </button>
                                  </div>
                                )}

                              {act.status === 'saved' &&
                                act.savedLibraryId &&
                                act.savedRecordId &&
                                onJumpToRecord && (
                                  <div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onJumpToRecord(act.savedLibraryId!, act.savedRecordId!)
                                      }
                                      className="h-7 px-2.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--accent)] text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <ExternalLink className="w-3 h-3" /> Open record
                                    </button>
                                  </div>
                                )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  {isUser && (
                    <span className="w-7 h-7 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[var(--text-secondary)] flex items-center justify-center shrink-0 mt-0.5">
                      <User className="w-4 h-4" />
                    </span>
                  )}
                </div>
              );
            })
          )}

          {loading && (
            <div className="flex items-start gap-2.5">
              <span className="w-7 h-7 rounded-lg bg-[var(--accent)] text-white flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4" />
              </span>
              <div className="rounded-2xl rounded-bl-md px-4 py-3 bg-[var(--bg-surface)] border border-[var(--border-default)] text-[13px] text-[var(--text-muted)] inline-flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                Analyzing your workspace data...
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-4 py-2.5 text-[12.5px] text-[var(--danger)]">
              {error}
            </div>
          )}
          <div ref={endRef} />
        </div>
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendQuestion(input);
        }}
        className="px-4 sm:px-6 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] shrink-0"
      >
        <div className="max-w-3xl mx-auto relative">
          {mentionState && mentionSuggestions.length > 0 && (
            <div
              role="listbox"
              aria-label="Library and field suggestions"
              className="absolute bottom-full left-0 right-0 mb-2 z-30 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-xl overflow-hidden"
            >
              <div className="px-3 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 flex items-center justify-between text-[11px] font-medium text-[var(--text-muted)]">
                <span>
                  Libraries &amp; Fields{mentionState.query ? ` matching “@${mentionState.query}”` : ''}
                </span>
                <span className="hidden sm:inline">↑↓ navigate · Enter/Tab insert · Esc close</span>
              </div>
              <div className="max-h-64 overflow-y-auto py-1">
                {mentionSuggestions.map((item, idx) => {
                  const isActive = idx === safeActiveMentionIdx;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      onMouseEnter={() => setActiveMentionIdx(idx)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        applyMention(item);
                      }}
                      className={`w-full px-3 py-2 flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                          : 'hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
                      }`}
                    >
                      <span
                        className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${
                          item.kind === 'library'
                            ? 'bg-[var(--accent)]/15 text-[var(--accent)]'
                            : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-subtle)]'
                        }`}
                      >
                        {item.kind === 'library' ? (
                          <Database className="w-3.5 h-3.5" />
                        ) : (
                          <Columns3 className="w-3.5 h-3.5" />
                        )}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="text-[12.5px] font-medium truncate">
                          @{item.label}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">
                          {item.kind === 'library' ? `Library · ${item.sublabel}` : `Field key: ${item.sublabel}`}
                        </div>
                      </div>
                      <span className="text-[11px] font-medium text-[var(--text-faint)] shrink-0">
                        {item.meta}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-end gap-2">
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => {
                const val = e.target.value;
                setInput(val);
                updateMentionFromCursor(val, e.target.selectionStart);
              }}
              onClick={(e) => {
                updateMentionFromCursor(e.currentTarget.value, e.currentTarget.selectionStart);
              }}
              onKeyUp={(e) => {
                if (['ArrowDown', 'ArrowUp', 'Enter', 'Escape', 'Tab'].includes(e.key)) return;
                updateMentionFromCursor(e.currentTarget.value, e.currentTarget.selectionStart);
              }}
              onBlur={() => {
                setMentionState(null);
              }}
              onKeyDown={(e) => {
                if (mentionState && mentionSuggestions.length > 0) {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActiveMentionIdx((i) => (i + 1) % mentionSuggestions.length);
                    return;
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActiveMentionIdx(
                      (i) => (i - 1 + mentionSuggestions.length) % mentionSuggestions.length
                    );
                    return;
                  }
                  if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
                    e.preventDefault();
                    const picked = mentionSuggestions[safeActiveMentionIdx];
                    if (picked) applyMention(picked);
                    return;
                  }
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setMentionState(null);
                    return;
                  }
                }
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendQuestion(input);
                }
              }}
              placeholder="Ask about your libraries, type @ for libraries/fields, or draft a record..."
              disabled={loading}
              className="flex-1 min-h-[40px] max-h-32 px-3.5 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-faint)] outline-none focus:border-[var(--accent)] resize-none"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="h-10 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-45 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Ask</span>
            </button>
          </div>
        </div>
      </form>
    </main>
  );
}
