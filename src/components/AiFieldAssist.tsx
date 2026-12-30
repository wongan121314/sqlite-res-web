/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, X, Loader2, Wand2, FileText, Heading1, Send, Mic, MicOff } from 'lucide-react';
import { requestFieldAssist } from '../services/aiClient';
import { TilePopover } from './TilePopover';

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

interface SpeechRecLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecCtor(): (new () => SpeechRecLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  const ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  return typeof ctor === 'function' ? (ctor as new () => SpeechRecLike) : null;
}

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
  const [listening, setListening] = useState(false);
  const recRef = useRef<SpeechRecLike | null>(null);

  useEffect(() => {
    return () => {
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
      recRef.current = null;
    };
  }, []);

  const stopListening = () => {
    try {
      recRef.current?.stop();
    } catch {
      // ignore
    }
    recRef.current = null;
    setListening(false);
  };

  const toggleVoice = () => {
    if (listening) {
      stopListening();
      return;
    }
    const Ctor = getSpeechRecCtor();
    if (!Ctor) {
      setError('Voice-to-text is not supported in this browser.');
      return;
    }
    setError(null);
    const rec = new Ctor();
    rec.lang = navigator.language || 'en-US';
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const parts: string[] = [];
      for (let i = 0; i < ev.results.length; i += 1) {
        const res = ev.results[i];
        if (res && res[0]?.transcript) parts.push(res[0].transcript.trim());
      }
      const heard = parts.filter(Boolean).join(' ');
      if (heard) {
        setCustomPrompt((prev) => (prev.trim() ? `${prev.trim()} ${heard}` : heard));
      }
    };
    rec.onerror = (ev) => {
      if (ev?.error && ev.error !== 'aborted' && ev.error !== 'no-speech') {
        setError(`Voice input error: ${ev.error}`);
      }
      setListening(false);
    };
    rec.onend = () => {
      setListening(false);
      recRef.current = null;
    };
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
      setError('Could not start microphone.');
    }
  };

  const runAction = async (action: AssistAction) => {
    if (loading) return;
    if (listening) stopListening();
    if (action === 'custom' && !customPrompt.trim()) {
      setError('Enter or dictate an instruction first.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const text = await requestFieldAssist({
        fieldLabel,
        fieldType,
        currentValue,
        fieldContext,
        action,
        customPrompt: action === 'custom' ? customPrompt.trim() : undefined,
      });
      onApply(text);
      setCustomPrompt('');
      setOpen(false);
    } catch (err) {
      console.error('[AI Field Assist] Error:', err);
      setError(
        err instanceof Error
          ? err.message
          : 'Could not reach the AI service. Check your connection and try again.'
      );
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
          if (open && listening) stopListening();
          setOpen((o) => !o);
        }}
        title={`AI assist for ${fieldLabel}`}
        aria-label={`AI assist for ${fieldLabel}`}
        className={`${btnSize} rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--accent-soft)] hover:border-[var(--accent)]/50 text-[var(--accent)] flex items-center justify-center disabled:opacity-45 cursor-pointer transition-colors`}
      >
        <Sparkles className="w-4 h-4" />
      </button>

      <TilePopover
        open={open}
        onClose={() => {
          if (listening) stopListening();
          setOpen(false);
        }}
        desktopClassName="right-0 top-full mt-1.5 w-80 p-3"
        mobileMaxWidthClassName="max-w-sm"
      >
        <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--text-primary)] truncate">
                <Sparkles className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                <span className="truncate">AI Assist · {fieldLabel}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (listening) stopListening();
                  setOpen(false);
                }}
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
              <button
                type="button"
                disabled={loading}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  toggleVoice();
                }}
                title={listening ? 'Stop voice dictation' : 'Dictate AI instruction'}
                aria-label={listening ? 'Stop voice dictation' : 'Dictate AI instruction'}
                className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center shrink-0 disabled:opacity-45 cursor-pointer transition-colors ${
                  listening
                    ? 'border-red-500 bg-red-500/15 text-red-600 animate-pulse'
                    : 'border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              </button>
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
                placeholder={listening ? 'Listening...' : 'Ask or speak to AI...'}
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

            {listening && (
              <div className="flex items-center gap-1.5 text-[11.5px] text-red-600 font-medium">
                <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
                Listening... tap mic to stop.
              </div>
            )}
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
      </TilePopover>
    </div>
  );
}
