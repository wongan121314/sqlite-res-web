/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { Calculator, Check, Copy, Plus, Trash2 } from 'lucide-react';
import {
  FieldDef,
  LibraryDef,
  WorkflowStage,
  getStatusStages,
  isLayoutFieldType,
  uid,
} from '../types/database';
import { CalculatorModal } from './CustomFieldEditors';

/* -------------------------------------------------------------------------- */
/* Status / Workflow Field                                                    */
/* -------------------------------------------------------------------------- */

export function StatusWorkflowField({
  field,
  value,
  disabled,
  onChange,
}: {
  field: FieldDef;
  value: string;
  disabled?: boolean;
  onChange: (next: string) => void;
}) {
  const stages = getStatusStages(field);
  const strict = Boolean(field.options?.statusStrictFlow);
  const currentIdx = stages.findIndex((s) => s.label === value);
  const currentStage: WorkflowStage | undefined = currentIdx >= 0 ? stages[currentIdx] : undefined;

  const isAllowed = (stage: WorkflowStage, idx: number): boolean => {
    if (!strict || !value || currentIdx < 0) return true;
    if (stage.label === value) return true;
    if (currentStage?.allowedNext && currentStage.allowedNext.length > 0) {
      return currentStage.allowedNext.includes(stage.label);
    }
    // Default strict linear flow: allow moving one step forward or backward
    return Math.abs(idx - currentIdx) === 1;
  };

  const isVertical = field.options?.choiceLayout === 'vertical';

  return (
    <div className="space-y-2">
      <div className={isVertical ? 'flex flex-col items-stretch gap-1.5' : 'flex flex-wrap items-center gap-1.5'}>
        {stages.map((stage, idx) => {
          const active = value === stage.label;
          const allowed = isAllowed(stage, idx);
          const color = stage.color || '#64748b';
          const stageIcon = field.options?.choiceIcons?.[stage.label];
          return (
            <button
              key={`${stage.label}-${idx}`}
              type="button"
              disabled={disabled || !allowed}
              onClick={() => {
                if (active && !field.required) {
                  onChange('');
                } else {
                  onChange(stage.label);
                }
              }}
              style={
                active
                  ? {
                      backgroundColor: color,
                      borderColor: color,
                      color: '#ffffff',
                    }
                  : {
                      borderColor: `${color}55`,
                      color: 'var(--text-primary)',
                    }
              }
              title={
                !allowed
                  ? `Transition from "${value}" to "${stage.label}" is locked by strict workflow`
                  : stage.category
                    ? `${stage.label} (${stage.category.replace('_', ' ')})`
                    : stage.label
              }
              className={`h-8 px-2.5 rounded-lg border text-[12px] font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                active ? 'shadow-xs' : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              {stageIcon ? (
                <span className="text-[13.5px] leading-none shrink-0">{stageIcon}</span>
              ) : active ? (
                <Check className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: color }}
                />
              )}
              <span>{stage.label}</span>
            </button>
          );
        })}
      </div>
      {strict && (
        <p className="text-[11px] text-[var(--text-faint)]">
          Strict workflow enabled — only allowed next/previous stages are clickable.
        </p>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Repeating Group / Subform Field                                            */
/* -------------------------------------------------------------------------- */

export type SubformEntry = Record<string, string>;

export function parseSubformEntries(raw: unknown): SubformEntry[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed
        .filter((item) => item && typeof item === 'object')
        .map((item) => {
          const obj: SubformEntry = {};
          Object.entries(item as Record<string, unknown>).forEach(([k, v]) => {
            obj[k] = v === null || v === undefined ? '' : String(v);
          });
          return obj;
        });
    }
  } catch {
    return [];
  }
  return [];
}

function createEmptyEntry(cols: FieldDef[]): SubformEntry {
  const row: SubformEntry = { __rowId: uid('sf') };
  cols.forEach((c) => {
    row[c.key] = c.type === 'checkbox' ? '0' : '';
  });
  return row;
}

export function SubformField({
  field,
  value,
  allLibraries,
  disabled,
  onChange,
}: {
  field: FieldDef;
  value: string;
  allLibraries: LibraryDef[];
  disabled?: boolean;
  onChange: (next: string) => void;
}) {
  const targetLib = useMemo(
    () => allLibraries.find((l) => l.id === field.options?.subformLibraryId),
    [allLibraries, field.options?.subformLibraryId]
  );

  const visibleColumns = useMemo(() => {
    if (!targetLib) return [];
    const dataFields = targetLib.fields.filter(
      (f) => !isLayoutFieldType(f.type) && !['formula', 'lookup', 'rollup', 'subform'].includes(f.type)
    );
    const chosenKeys = field.options?.subformColumns || [];
    if (chosenKeys.length > 0) {
      const keySet = new Set(chosenKeys);
      const picked = dataFields.filter((f) => keySet.has(f.key));
      if (picked.length > 0) return picked;
    }
    return dataFields.slice(0, 4);
  }, [targetLib, field.options?.subformColumns]);

  const repeatable = field.options?.subformRepeatable !== false;
  const [calcTarget, setCalcTarget] = useState<{
    rowIdx: number;
    colKey: string;
    isInteger: boolean;
    initialValue: string;
  } | null>(null);

  const entries = useMemo(() => {
    const parsed = parseSubformEntries(value).map((e) =>
      e.__rowId ? e : { ...e, __rowId: uid('sf') }
    );
    if (!repeatable) {
      return parsed.length > 0 ? [parsed[0]] : [createEmptyEntry(visibleColumns)];
    }
    return parsed;
  }, [value, repeatable, visibleColumns]);

  if (!targetLib) {
    return (
      <div className="rounded-lg border border-dashed border-[var(--border-default)] bg-[var(--bg-subtle)]/60 px-3 py-3 text-[12px] text-[var(--text-muted)]">
        No source table selected. Open Design Mode and choose a table and columns for this subform.
      </div>
    );
  }

  if (visibleColumns.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-[var(--border-default)] bg-[var(--bg-subtle)]/60 px-3 py-3 text-[12px] text-[var(--text-muted)]">
        &quot;{targetLib.name}&quot; has no displayable columns selected.
      </div>
    );
  }

  const commit = (next: SubformEntry[]) => {
    onChange(JSON.stringify(next));
  };

  const updateCell = (rowIdx: number, colKey: string, nextVal: string) => {
    const next = entries.map((r, i) => (i === rowIdx ? { ...r, [colKey]: nextVal } : r));
    commit(next);
  };

  const addRow = () => {
    commit([...entries, createEmptyEntry(visibleColumns)]);
  };

  const duplicateRow = (idx: number) => {
    const clone: SubformEntry = { ...entries[idx], __rowId: uid('sf') };
    const next = [...entries];
    next.splice(idx + 1, 0, clone);
    commit(next);
  };

  const removeRow = (idx: number) => {
    commit(entries.filter((_, i) => i !== idx));
  };

  const inputCls =
    'w-full h-8 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] disabled:opacity-50';

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
        <span>
          Source: <strong className="text-[var(--text-secondary)]">{targetLib.name}</strong>
          {' · '}
          {repeatable ? `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}` : 'Single entry'}
        </span>
        {repeatable && !disabled && (
          <button
            type="button"
            onClick={addRow}
            className="h-7 px-2 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] hover:opacity-90 font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" /> Add entry
          </button>
        )}
      </div>

      {entries.length === 0 ? (
        <button
          type="button"
          disabled={disabled}
          onClick={addRow}
          className="w-full py-3 rounded-lg border border-dashed border-[var(--border-default)] text-[12px] text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer disabled:opacity-50"
        >
          + Add first {targetLib.singularName.toLowerCase()} entry
        </button>
      ) : (
        <div className="space-y-2">
          {entries.map((entry, idx) => (
            <div
              key={entry.__rowId || `sf-${idx}`}
              className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)]/40 p-2.5 space-y-2"
            >
              {repeatable && (
                <div className="flex items-center justify-between pb-1 border-b border-[var(--border-subtle)]">
                  <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                    {targetLib.singularName} #{idx + 1}
                  </span>
                  {!disabled && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => duplicateRow(idx)}
                        className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                        title="Duplicate entry"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeRow(idx)}
                        className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
                        title="Remove entry"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {visibleColumns.map((col) => {
                  const val = entry[col.key] ?? '';
                  return (
                    <div key={col.key} className="min-w-0">
                      <label className="block text-[10.5px] font-medium text-[var(--text-muted)] mb-0.5 truncate">
                        {col.label}
                      </label>
                      {col.type === 'select' || col.type === 'radio' || col.type === 'status' ? (
                        <select
                          value={val}
                          disabled={disabled}
                          onChange={(e) => updateCell(idx, col.key, e.target.value)}
                          className={inputCls}
                        >
                          <option value="">— Select —</option>
                          {(col.type === 'status'
                            ? getStatusStages(col).map((s) => s.label)
                            : col.options?.choices || []
                          ).map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : col.type === 'checkbox' ? (
                        <label className="inline-flex items-center gap-2 h-8 text-[12px] text-[var(--text-secondary)] cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={disabled}
                            checked={val === '1' || val === 'true'}
                            onChange={(e) => updateCell(idx, col.key, e.target.checked ? '1' : '0')}
                            className="accent-[var(--accent)]"
                          />
                          <span>
                            {val === '1' || val === 'true'
                              ? col.options?.booleanOnLabel || 'Yes'
                              : col.options?.booleanOffLabel || 'No'}
                          </span>
                        </label>
                      ) : col.type === 'integer' || col.type === 'real' ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            step={col.type === 'integer' ? '1' : 'any'}
                            disabled={disabled}
                            value={val}
                            onChange={(e) => updateCell(idx, col.key, e.target.value)}
                            placeholder={col.options?.placeholder || ''}
                            className={`${inputCls} font-mono flex-1 min-w-0`}
                          />
                          {!disabled && col.options?.enableCalculatorTile !== false && (
                            <button
                              type="button"
                              onClick={() =>
                                setCalcTarget({
                                  rowIdx: idx,
                                  colKey: col.key,
                                  isInteger: col.type === 'integer',
                                  initialValue: val,
                                })
                              }
                              className="h-8 w-8 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] flex items-center justify-center shrink-0 cursor-pointer"
                              title="Open calculator"
                              aria-label={`Open calculator for ${col.label}`}
                            >
                              <Calculator className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ) : col.type === 'date' ? (
                        <input
                          type="date"
                          disabled={disabled}
                          value={val}
                          onChange={(e) => updateCell(idx, col.key, e.target.value)}
                          className={inputCls}
                        />
                      ) : col.type === 'textarea' ? (
                        <textarea
                          rows={2}
                          disabled={disabled}
                          value={val}
                          onChange={(e) => updateCell(idx, col.key, e.target.value)}
                          placeholder={col.options?.placeholder || ''}
                          className="w-full px-2 py-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] disabled:opacity-50 resize-y"
                        />
                      ) : (
                        <input
                          type={col.type === 'email' ? 'email' : col.type === 'url' ? 'url' : col.type === 'tel' ? 'tel' : 'text'}
                          disabled={disabled}
                          value={val}
                          onChange={(e) => updateCell(idx, col.key, e.target.value)}
                          placeholder={col.options?.placeholder || ''}
                          className={inputCls}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
      {calcTarget && (
        <CalculatorModal
          initialValue={calcTarget.initialValue}
          isInteger={calcTarget.isInteger}
          onUseValue={(nextVal) => {
            updateCell(calcTarget.rowIdx, calcTarget.colKey, nextVal);
            setCalcTarget(null);
          }}
          onClose={() => setCalcTarget(null)}
        />
      )}
    </div>
  );
}
