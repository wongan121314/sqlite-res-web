/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Check, GitMerge, X } from 'lucide-react';
import { LibraryDef, RecordRow, SyncConflictItem, isLayoutFieldType } from '../types/database';

interface ConflictResolutionModalProps {
  conflicts: SyncConflictItem[];
  libraries: LibraryDef[];
  onResolve: (conflictId: string, resolvedRow: RecordRow) => void | Promise<void>;
  onDismiss: (conflictId: string) => void;
  onClose: () => void;
}

function formatConflictVal(val: unknown): string {
  if (val === null || val === undefined || val === '') return '(empty)';
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (typeof obj.name === 'string') return obj.name;
    return JSON.stringify(val);
  }
  return String(val);
}

export function ConflictResolutionModal({
  conflicts,
  libraries,
  onResolve,
  onDismiss,
  onClose,
}: ConflictResolutionModalProps) {
  const [activeIdx, setActiveIdx] = useState(0);
  const safeIdx = Math.min(activeIdx, Math.max(0, conflicts.length - 1));
  const conflict = conflicts[safeIdx] || null;
  const [choices, setChoices] = useState<Record<string, 'local' | 'remote'>>({});
  const [saving, setSaving] = useState(false);

  const lib = useMemo(
    () => (conflict ? libraries.find((l) => l.id === conflict.libraryId) : undefined),
    [conflict, libraries]
  );

  const diffFields = useMemo(() => {
    if (!conflict) return [];
    const keys = new Set<string>([
      ...Object.keys(conflict.localRow || {}),
      ...Object.keys(conflict.remoteRow || {}),
    ]);
    const list: Array<{
      key: string;
      label: string;
      localText: string;
      remoteText: string;
      differs: boolean;
    }> = [];

    keys.forEach((k) => {
      if (k.startsWith('__')) return;
      const fd = lib?.fields.find((f) => f.key === k);
      if (fd && isLayoutFieldType(fd.type)) return;
      const localText = formatConflictVal(conflict.localRow[k]);
      const remoteText = formatConflictVal(conflict.remoteRow[k]);
      list.push({
        key: k,
        label: fd?.label || k,
        localText,
        remoteText,
        differs: localText !== remoteText,
      });
    });

    return list.sort((a, b) => Number(b.differs) - Number(a.differs));
  }, [conflict, lib]);

  if (!conflict) return null;

  const differingCount = diffFields.filter((d) => d.differs).length;

  const resolveWith = async (mode: 'local' | 'remote' | 'merged') => {
    setSaving(true);
    try {
      const now = new Date().toISOString();
      let resolved: RecordRow;
      if (mode === 'local') {
        resolved = { ...conflict.remoteRow, ...conflict.localRow, __updatedAt: now };
      } else if (mode === 'remote') {
        resolved = { ...conflict.remoteRow };
      } else {
        resolved = { ...conflict.remoteRow };
        diffFields.forEach((f) => {
          const pick = choices[f.key] || 'local';
          if (pick === 'local') {
            resolved[f.key] = conflict.localRow[f.key] ?? null;
          } else {
            resolved[f.key] = conflict.remoteRow[f.key] ?? null;
          }
        });
        resolved.__updatedAt = now;
      }
      await onResolve(conflict.id, resolved);
      setChoices({});
      setActiveIdx(0);
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[150] bg-black/50 flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[90vh] rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--border-default)] bg-amber-500/10 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-[14.5px] font-bold text-[var(--text-primary)] truncate">
                Resolve Sync Conflict ({safeIdx + 1} of {conflicts.length})
              </h2>
              <p className="text-[11.5px] text-[var(--text-secondary)] truncate">
                {conflict.libraryName} · {conflict.title} · {differingCount} field{differingCount === 1 ? '' : 's'} differ
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-black/10 flex items-center justify-center text-[var(--text-secondary)] cursor-pointer shrink-0"
            aria-label="Close conflict resolver"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Conflict Queue Tabs */}
        {conflicts.length > 1 && (
          <div className="px-4 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
            {conflicts.map((c, i) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setActiveIdx(i);
                  setChoices({});
                }}
                className={`h-7 px-2.5 rounded-lg border text-[11.5px] font-medium shrink-0 whitespace-nowrap cursor-pointer ${
                  i === safeIdx
                    ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                    : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
              >
                {c.libraryName}: {c.title}
              </button>
            ))}
          </div>
        )}

        {/* Diff Table */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11.5px]">
            <div className="rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 py-2">
              <div className="font-bold text-blue-700 dark:text-blue-300">Your Local Edit</div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Saved {conflict.localRow.__updatedAt ? new Date(conflict.localRow.__updatedAt).toLocaleString() : 'just now'}
              </div>
            </div>
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2">
              <div className="font-bold text-emerald-700 dark:text-emerald-300">Remote Version</div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Updated {conflict.remoteRow.__updatedAt ? new Date(conflict.remoteRow.__updatedAt).toLocaleString() : 'earlier'}
              </div>
            </div>
          </div>

          <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-default)] overflow-hidden">
            {diffFields.map((f) => {
              const pick = choices[f.key] || 'local';
              return (
                <div
                  key={f.key}
                  className={`p-3 ${f.differs ? 'bg-amber-500/[0.04]' : 'bg-[var(--bg-surface)]'}`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-[12px] font-semibold text-[var(--text-primary)]">{f.label}</span>
                    {f.differs ? (
                      <span className="text-[10.5px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-500/15 px-1.5 py-0.5 rounded">
                        Conflict
                      </span>
                    ) : (
                      <span className="text-[10.5px] text-[var(--text-faint)]">Same</span>
                    )}
                  </div>
                  {f.differs ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setChoices((prev) => ({ ...prev, [f.key]: 'local' }))}
                        className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                          pick === 'local'
                            ? 'border-blue-500 bg-blue-500/10 ring-1 ring-blue-500/40'
                            : 'border-[var(--border-default)] hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10.5px] font-bold text-blue-700 dark:text-blue-300 mb-1">
                          <span>Keep Local</span>
                          {pick === 'local' && <Check className="w-3.5 h-3.5" />}
                        </div>
                        <div className="text-[12px] text-[var(--text-primary)] break-words whitespace-pre-wrap">
                          {f.localText}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setChoices((prev) => ({ ...prev, [f.key]: 'remote' }))}
                        className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                          pick === 'remote'
                            ? 'border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500/40'
                            : 'border-[var(--border-default)] hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300 mb-1">
                          <span>Keep Remote</span>
                          {pick === 'remote' && <Check className="w-3.5 h-3.5" />}
                        </div>
                        <div className="text-[12px] text-[var(--text-primary)] break-words whitespace-pre-wrap">
                          {f.remoteText}
                        </div>
                      </button>
                    </div>
                  ) : (
                    <div className="text-[12px] text-[var(--text-secondary)] break-words">{f.localText}</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-[var(--border-default)] bg-[var(--bg-canvas)] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={() => onDismiss(conflict.id)}
            className="h-8 px-3 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12px] font-medium text-[var(--text-secondary)] cursor-pointer"
          >
            Dismiss
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void resolveWith('remote')}
              className="h-8 px-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 text-[12px] font-semibold cursor-pointer"
            >
              Use All Remote
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void resolveWith('local')}
              className="h-8 px-3 rounded-lg border border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300 hover:bg-blue-500/20 text-[12px] font-semibold cursor-pointer"
            >
              Use All Local
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void resolveWith('merged')}
              className="h-8 px-3.5 rounded-lg bg-[var(--accent)] hover:opacity-95 text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <GitMerge className="w-3.5 h-3.5" /> Save Merged
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
