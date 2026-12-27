/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Sparkles, X, Loader2, Wand2, FileText, Heading1, Send } from 'lucide-react';
import { requestFieldAssist } from '../services/aiClient';

export interface AiFieldAssistProps {
  fieldLabel: string;
  fieldType: string;
  currentValue: string;
  fieldContext?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  onApply: (text: string) => void;
}

type AssistAction = 'title' | 'generate' | 'improve' | 'summarize' | 'expand' | 'custom';

export function AiFieldAssist({
  fieldLabel,
  fieldType,
  currentValue,
  fieldContext = '',
  disabled,
  size = 'md',
  onApply,
}: AiFieldAssistProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [customPrompt, setCustomPrompt] = useState('');

  const runAction = async (action: AssistAction) => {
    if (loading) return;
    if (action === 'custom' && !customPrompt.trim()) {
      setError('Enter an instruction first.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/ai/field-assist', {
        method: 'POST',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          fieldLabel,
          fieldType,
          currentValue,
          fieldContext,
          action,
          customPrompt: action === 'custom' ? customPrompt.trim() : undefined,
        }),
      });
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        const preview = (await resp.text().catch(() => '')).slice(0, 120);
        console.error('[AI Field Assist] Non-JSON response:', resp.status, contentType, preview);
        setError(
          `Unexpected response (HTTP ${resp.status}). Please hard-refresh (Ctrl+Shift+R) so the latest version loads.`
        );
        return;
      }
      const data = (await resp.json().catch(() => null)) as { text?: string; error?: string } | null;
      if (!resp.ok || !data?.text) {
        console.error('[AI Field Assist] Error response:', resp.status, data);
        setError(data?.error || `Could not generate a suggestion (HTTP ${resp.status}).`);
        return;
      }
      onApply(data.text);
      setCustomPrompt('');
      setOpen(false);
    } catch (err) {
      console.error('[AI Field Assist] Network error:', err);
      setError('Could not reach the AI service. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  const btnSize = size === 'sm' ? 'h-8 w-8' : 'h-[38px] w-[38px]';
  const hasValue = currentValue.trim().length > 0;

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          setError(null);
          setOpen((o) => !o);
        }}
        title={`AI assist for ${fieldLabel}`}
        aria-label={`AI assist for ${fieldLabel}`}
        className={`${btnSize} rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--accent-soft)] hover:border-[var(--accent)]/50 text-[var(--accent)] flex items-center justify-center disabled:opacity-45 cursor-pointer transition-colors`}
      >
        <Sparkles className="w-4 h-4" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full mt-1.5 z-50 w-72 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] shadow-xl p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--text-primary)] truncate">
                <Sparkles className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                <span className="truncate">AI Assist · {fieldLabel}</span>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-0.5 rounded text-[var(--text-muted)] hover:bg-[var(--bg-hover)] cursor-pointer"
                aria-label="Close AI assist"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={loading}
                onClick={() => void runAction('title')}
                className="h-8 px-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--accent-soft)] hover:border-[var(--accent)]/40 text-[11.5px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Heading1 className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                <span className="truncate">Suggest title</span>
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => void runAction('generate')}
                className="h-8 px-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--accent-soft)] hover:border-[var(--accent)]/40 text-[11.5px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                <span className="truncate">Draft value</span>
              </button>
              <button
                type="button"
                disabled={loading || !hasValue}
                onClick={() => void runAction('improve')}
                className="h-8 px-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--accent-soft)] hover:border-[var(--accent)]/40 text-[11.5px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                <span className="truncate">Polish text</span>
              </button>
              <button
                type="button"
                disabled={loading || !hasValue}
                onClick={() => void runAction('summarize')}
                className="h-8 px-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--accent-soft)] hover:border-[var(--accent)]/40 text-[11.5px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                <span className="truncate">Summarize</span>
              </button>
            </div>

            {fieldType === 'textarea' && hasValue && (
              <button
                type="button"
                disabled={loading}
                onClick={() => void runAction('expand')}
                className="w-full h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--accent-soft)] hover:border-[var(--accent)]/40 text-[11.5px] font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                Expand into structured note
              </button>
            )}

            <div
              onClick={(e) => e.stopPropagation()}
              className="flex items-center gap-1.5 pt-1 border-t border-[var(--border-subtle)]"
            >
              <input
                type="text"
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    void runAction('custom');
                  }
                }}
                placeholder="Ask AI to write anything..."
                disabled={loading}
                className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
              <button
                type="button"
                disabled={loading || !customPrompt.trim()}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  void runAction('custom');
                }}
                className="h-8 w-8 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white inline-flex items-center justify-center shrink-0 disabled:opacity-45 cursor-pointer"
                aria-label="Send custom AI instruction"
              >
                {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              </button>
            </div>

            {loading && (
              <div className="flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)]">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />
                Generating suggestion...
              </div>
            )}
            {error && (
              <p className="text-[11.5px] text-[var(--danger)] leading-snug">{error}</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
