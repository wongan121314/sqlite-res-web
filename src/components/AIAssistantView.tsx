/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useRef, useState } from 'react';
import {
  Bot,
  Send,
  Trash2,
  Loader2,
  Database,
  Sparkles,
  User,
} from 'lucide-react';
import {
  LibraryDef,
  RecordRow,
  isLayoutFieldType,
  isMediaAsset,
  formatNumberDisplay,
} from '../types/database';
import { evaluateSafeFormula } from '../utils/safeFormula';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

interface AIAssistantViewProps {
  libraries: LibraryDef[];
  recordsByLibrary: Record<string, RecordRow[]>;
}

const STARTER_PROMPTS = [
  'Give me a complete summary of all my libraries and record counts.',
  'Which libraries have the most records and what key numbers stand out?',
  'Help me write a calculated formula using my fields.',
  'Find any missing, incomplete, or unusual entries across my data.',
];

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
    libBlock.push(`\n=== LIBRARY: ${lib.name} (id: ${lib.id}, group: ${lib.group || 'My Libraries'}, records: ${rows.length}) ===`);
    if (lib.description) libBlock.push(`Description: ${lib.description}`);
    libBlock.push(
      `Fields: ${dataFields.map((f) => `${f.label} [${f.key}: ${f.type}]`).join(', ')}`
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
      const line = `- ${parts.length > 0 ? parts.join(' | ') : `(empty record ${item.row.__id.slice(-5)})`}`;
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

export function AIAssistantView({ libraries, recordsByLibrary }: AIAssistantViewProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [scopeLibId, setScopeLibId] = useState<string>('__all__');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const totalRecords = useMemo(
    () => Object.values(recordsByLibrary).reduce((acc, rows) => acc + rows.length, 0),
    [recordsByLibrary]
  );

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

      const resp = await fetch('/api/ai/assistant', {
        method: 'POST',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          question,
          history: messages.slice(-8).map((m) => ({ role: m.role, content: m.content })),
          workspaceContext,
        }),
      });
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        const preview = (await resp.text().catch(() => '')).slice(0, 120);
        console.error('[AI Assistant] Non-JSON response:', resp.status, contentType, preview);
        setError(
          `Received an unexpected response from the server (HTTP ${resp.status}). Please hard-refresh your browser (Ctrl+Shift+R) or clear site cache so the latest version loads.`
        );
        return;
      }
      const data = (await resp.json().catch(() => null)) as { reply?: string; error?: string } | null;
      if (!resp.ok || !data?.reply) {
        console.error('[AI Assistant] Error response:', resp.status, data);
        setError(data?.error || `Could not get a response from the assistant (HTTP ${resp.status}).`);
        return;
      }
      const assistantMsg: ChatMessage = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content: data.reply,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
    } catch (err) {
      console.error('[AI Assistant] Network error:', err);
      setError('Could not connect to the AI assistant. Check your connection and try again.');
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
              Ask questions across {libraries.length} librar{libraries.length === 1 ? 'y' : 'ies'} and{' '}
              {totalRecords.toLocaleString()} record{totalRecords === 1 ? '' : 's'}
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
                  What would you like to know?
                </h2>
                <p className="text-[13px] text-[var(--text-muted)] max-w-md mx-auto">
                  Ask about totals, trends, specific records, data quality, or safe Fieldbase
                  formulas. Choose a specific library above or search across your entire workspace.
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
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap break-words ${
                      isUser
                        ? 'bg-[var(--accent)] text-white rounded-br-md'
                        : 'bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-primary)] rounded-bl-md'
                    }`}
                  >
                    {msg.content}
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
        <div className="max-w-3xl mx-auto flex items-end gap-2">
          <textarea
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendQuestion(input);
              }
            }}
            placeholder="Ask about your libraries, totals, records, or formulas..."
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
      </form>
    </main>
  );
}
