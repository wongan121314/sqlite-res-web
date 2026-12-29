/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Edit3,
  History,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  AutomationAction,
  AutomationActionType,
  AutomationCondition,
  AutomationConditionOp,
  AutomationDef,
  AutomationLogEntry,
  AutomationScope,
  AutomationTriggerType,
  LibraryDef,
  isLayoutFieldType,
  uid,
} from '../types/database';
import {
  AUTOMATION_ACTION_META,
  AUTOMATION_CONDITION_OPS,
  AUTOMATION_PRESETS,
  AUTOMATION_TRIGGER_META,
} from '../services/automationEngine';

interface AutomationsPanelProps {
  automations: AutomationDef[];
  logs: AutomationLogEntry[];
  libraries: LibraryDef[];
  onCreateAutomation: (auto: AutomationDef) => void;
  onUpdateAutomation: (auto: AutomationDef) => void;
  onDeleteAutomation: (id: string) => void;
  onToggleAutomation: (id: string) => void;
  onRunAutomationNow: (id: string) => void;
  onClearLogs: () => void;
}

const INPUT_CLS =
  'w-full h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]';

const SELECT_CLS =
  'w-full h-9 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] cursor-pointer';

function createEmptyDraft(defaultLibId?: string): AutomationDef {
  const now = new Date().toISOString();
  return {
    id: uid('auto'),
    name: '',
    description: '',
    enabled: true,
    scope: 'library',
    libraryId: defaultLibId || '',
    fieldKey: '',
    trigger: 'record_created',
    triggerValue: '',
    dailyTime: '09:00',
    conditions: [],
    actions: [
      {
        id: uid('act'),
        type: 'show_notification',
        message: 'Updated {library_name} on {today}.',
      },
    ],
    runCount: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export function AutomationsPanel({
  automations,
  logs,
  libraries,
  onCreateAutomation,
  onUpdateAutomation,
  onDeleteAutomation,
  onToggleAutomation,
  onRunAutomationNow,
  onClearLogs,
}: AutomationsPanelProps) {
  const [search, setSearch] = useState('');
  const [scopeFilter, setScopeFilter] = useState<'all' | AutomationScope>('all');
  const [editing, setEditing] = useState<AutomationDef | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [showLogs, setShowLogs] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return automations.filter((a) => {
      if (scopeFilter !== 'all' && a.scope !== scopeFilter) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        (a.description || '').toLowerCase().includes(q) ||
        a.trigger.toLowerCase().includes(q)
      );
    });
  }, [automations, search, scopeFilter]);

  const startCreate = () => {
    setEditing(createEmptyDraft(libraries[0]?.id));
    setIsNew(true);
    setStep(1);
  };

  const startFromPreset = (presetId: string) => {
    const preset = AUTOMATION_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const now = new Date().toISOString();
    setEditing({
      id: uid('auto'),
      name: preset.name,
      description: preset.description,
      enabled: true,
      scope: preset.scope,
      libraryId: preset.scope === 'global' ? '' : libraries[0]?.id || '',
      fieldKey: '',
      trigger: preset.trigger,
      triggerValue: '',
      dailyTime: '09:00',
      conditions: [],
      actions: preset.actions.map((a) => ({ ...a, id: uid('act') })),
      runCount: 0,
      createdAt: now,
      updatedAt: now,
    });
    setIsNew(true);
    setStep(1);
  };

  const startEdit = (auto: AutomationDef) => {
    setEditing({
      ...auto,
      conditions: auto.conditions.map((c) => ({ ...c })),
      actions: auto.actions.map((a) => ({ ...a, recordValues: a.recordValues ? { ...a.recordValues } : undefined })),
    });
    setIsNew(false);
    setStep(1);
  };

  const duplicateAuto = (auto: AutomationDef) => {
    const now = new Date().toISOString();
    onCreateAutomation({
      ...auto,
      id: uid('auto'),
      name: `${auto.name} (Copy)`,
      runCount: 0,
      lastRunAt: undefined,
      conditions: auto.conditions.map((c) => ({ ...c, id: uid('cond') })),
      actions: auto.actions.map((a) => ({ ...a, id: uid('act') })),
      createdAt: now,
      updatedAt: now,
    });
  };

  const saveDraft = () => {
    if (!editing) return;
    const clean: AutomationDef = {
      ...editing,
      name: editing.name.trim() || 'Untitled Automation',
      updatedAt: new Date().toISOString(),
    };
    if (isNew) onCreateAutomation(clean);
    else onUpdateAutomation(clean);
    setEditing(null);
  };

  const activeLib = editing?.libraryId
    ? libraries.find((l) => l.id === editing.libraryId)
    : undefined;
  const activeLibFields = activeLib
    ? activeLib.fields.filter((f) => !isLayoutFieldType(f.type))
    : [];

  const availableTriggers = AUTOMATION_TRIGGER_META.filter((t) =>
    editing ? t.scopes.includes(editing.scope) : true
  );
  const selectedTriggerMeta = editing
    ? AUTOMATION_TRIGGER_META.find((t) => t.type === editing.trigger)
    : undefined;

  const updateDraft = (patch: Partial<AutomationDef>) => {
    setEditing((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const addCondition = () => {
    if (!editing) return;
    const firstKey = activeLibFields[0]?.key || '';
    updateDraft({
      conditions: [
        ...editing.conditions,
        { id: uid('cond'), fieldKey: firstKey, op: 'eq', value: '' },
      ],
    });
  };

  const updateCondition = (id: string, patch: Partial<AutomationCondition>) => {
    if (!editing) return;
    updateDraft({
      conditions: editing.conditions.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    });
  };

  const addAction = () => {
    if (!editing) return;
    updateDraft({
      actions: [
        ...editing.actions,
        {
          id: uid('act'),
          type: 'show_notification',
          message: 'Done in {library_name}.',
        },
      ],
    });
  };

  const updateAction = (id: string, patch: Partial<AutomationAction>) => {
    if (!editing) return;
    updateDraft({
      actions: editing.actions.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    });
  };

  /* ---------------------------------------------------------------------- */
  /* Responsive Vertical Step-by-Step Editor                                */
  /* ---------------------------------------------------------------------- */
  if (editing) {
    const STEPS: Array<{ num: 1 | 2 | 3 | 4; title: string; subtitle: string }> = [
      { num: 1, title: 'Scope & Trigger', subtitle: 'Choose where & when this runs' },
      { num: 2, title: 'Conditions', subtitle: `${editing.conditions.length} optional filter(s)` },
      { num: 3, title: 'Actions', subtitle: `${editing.actions.length} step(s) to execute` },
      { num: 4, title: 'Review & Save', subtitle: 'Name, enable & test' },
    ];

    return (
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] overflow-hidden">
        {/* Editor Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-[15.5px] font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Zap className="w-4 h-4 text-[var(--accent)] shrink-0" />
              <span className="truncate">
                {isNew ? 'New Workflow Automation' : `Edit: ${editing.name || 'Automation'}`}
              </span>
            </h3>
            <p className="text-[12px] text-[var(--text-muted)]">
              Step-by-step builder — works smoothly on desktop &amp; mobile.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setEditing(null)}
            className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" /> Close
          </button>
        </div>

        {/* Vertical Steps Accordion / Flow */}
        <div className="divide-y divide-[var(--border-subtle)]">
          {STEPS.map((s) => {
            const active = step === s.num;
            const completed = step > s.num;
            return (
              <div key={s.num} className={active ? 'bg-[var(--bg-surface)]' : 'bg-[var(--bg-canvas)]/45'}>
                <button
                  type="button"
                  onClick={() => setStep(s.num)}
                  className="w-full px-4 sm:px-6 py-3.5 flex items-center gap-3 text-left cursor-pointer hover:bg-[var(--bg-hover)]/60 transition-colors"
                >
                  <span
                    className={`w-7 h-7 rounded-full text-[12px] font-bold flex items-center justify-center shrink-0 border ${
                      active
                        ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                        : completed
                          ? 'bg-[var(--success-soft)] border-[var(--success)]/35 text-[var(--success)]'
                          : 'bg-[var(--bg-surface)] border-[var(--border-strong)] text-[var(--text-muted)]'
                    }`}
                  >
                    {completed ? <CheckCircle2 className="w-4 h-4" /> : s.num}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                      {s.title}
                    </div>
                    <div className="text-[11.5px] text-[var(--text-muted)] truncate">
                      {s.subtitle}
                    </div>
                  </div>
                  {active ? (
                    <ChevronDown className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  )}
                </button>

                {active && (
                  <div className="px-4 sm:px-6 pb-5 pt-1 space-y-4">
                    {/* STEP 1: SCOPE & TRIGGER */}
                    {s.num === 1 && (
                      <>
                        <div className="space-y-1.5">
                          <label className="text-[12px] font-medium text-[var(--text-secondary)]">
                            Scope Level
                          </label>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            {(
                              [
                                { id: 'global', label: 'Global', desc: 'Applies across workspace' },
                                { id: 'library', label: 'Library', desc: 'One specific library' },
                                { id: 'field', label: 'Field', desc: 'Watch a specific field' },
                              ] as Array<{ id: AutomationScope; label: string; desc: string }>
                            ).map((sc) => {
                              const picked = editing.scope === sc.id;
                              return (
                                <button
                                  key={sc.id}
                                  type="button"
                                  onClick={() => {
                                    const compatible = AUTOMATION_TRIGGER_META.filter((t) =>
                                      t.scopes.includes(sc.id)
                                    );
                                    const nextTrigger = compatible.some((t) => t.type === editing.trigger)
                                      ? editing.trigger
                                      : compatible[0].type;
                                    updateDraft({
                                      scope: sc.id,
                                      trigger: nextTrigger,
                                      libraryId:
                                        sc.id === 'global'
                                          ? ''
                                          : editing.libraryId || libraries[0]?.id || '',
                                    });
                                  }}
                                  className={`p-3 rounded-xl border text-left cursor-pointer transition-colors ${
                                    picked
                                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                                      : 'border-[var(--border-default)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)]'
                                  }`}
                                >
                                  <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                                    {sc.label}
                                  </div>
                                  <div className="text-[11px] text-[var(--text-muted)]">
                                    {sc.desc}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {editing.scope !== 'global' && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                                Target Library
                              </label>
                              <select
                                value={editing.libraryId || ''}
                                onChange={(e) =>
                                  updateDraft({ libraryId: e.target.value, fieldKey: '' })
                                }
                                className={SELECT_CLS}
                              >
                                <option value="">Select library...</option>
                                {libraries.map((l) => (
                                  <option key={l.id} value={l.id}>
                                    {l.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            {(editing.scope === 'field' || selectedTriggerMeta?.needsField) && (
                              <div>
                                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                                  Watch Field
                                </label>
                                <select
                                  value={editing.fieldKey || ''}
                                  onChange={(e) => updateDraft({ fieldKey: e.target.value })}
                                  className={SELECT_CLS}
                                >
                                  <option value="">Select field...</option>
                                  {activeLibFields.map((f) => (
                                    <option key={f.id} value={f.key}>
                                      {f.label} ({f.type})
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                          </div>
                        )}

                        <div>
                          <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                            Trigger Event
                          </label>
                          <select
                            value={editing.trigger}
                            onChange={(e) =>
                              updateDraft({ trigger: e.target.value as AutomationTriggerType })
                            }
                            className={SELECT_CLS}
                          >
                            {availableTriggers.map((t) => (
                              <option key={t.type} value={t.type}>
                                {t.label}
                              </option>
                            ))}
                          </select>
                          {selectedTriggerMeta && (
                            <p className="text-[11.5px] text-[var(--text-muted)] mt-1">
                              {selectedTriggerMeta.description}
                            </p>
                          )}
                        </div>

                        {selectedTriggerMeta?.needsValue && (
                          <div>
                            <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                              Match value (e.g. Done, High, Approved)
                            </label>
                            <input
                              type="text"
                              value={editing.triggerValue || ''}
                              onChange={(e) => updateDraft({ triggerValue: e.target.value })}
                              placeholder="Enter trigger value..."
                              className={INPUT_CLS}
                            />
                          </div>
                        )}

                        {selectedTriggerMeta?.needsTime && (
                          <div>
                            <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                              Daily check time
                            </label>
                            <input
                              type="time"
                              value={editing.dailyTime || '09:00'}
                              onChange={(e) => updateDraft({ dailyTime: e.target.value })}
                              className={`${INPUT_CLS} max-w-[180px] font-mono`}
                            />
                          </div>
                        )}

                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => setStep(2)}
                            className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-semibold cursor-pointer"
                          >
                            Next: Conditions
                          </button>
                        </div>
                      </>
                    )}

                    {/* STEP 2: CONDITIONS */}
                    {s.num === 2 && (
                      <>
                        <p className="text-[12.5px] text-[var(--text-muted)]">
                          Optionally restrict when this workflow runs. All conditions must match (AND logic).
                        </p>
                        {editing.conditions.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-[var(--border-default)] p-4 text-[12.5px] text-[var(--text-muted)]">
                            No conditions — this automation will run every time the trigger fires.
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            {editing.conditions.map((cond) => {
                              const opMeta =
                                AUTOMATION_CONDITION_OPS.find((o) => o.op === cond.op) ||
                                AUTOMATION_CONDITION_OPS[0];
                              return (
                                <div
                                  key={cond.id}
                                  className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 space-y-2"
                                >
                                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                                    <div className="sm:col-span-5">
                                      {activeLibFields.length > 0 ? (
                                        <select
                                          value={cond.fieldKey}
                                          onChange={(e) =>
                                            updateCondition(cond.id, { fieldKey: e.target.value })
                                          }
                                          className={SELECT_CLS}
                                        >
                                          <option value="">Field...</option>
                                          {activeLibFields.map((f) => (
                                            <option key={f.id} value={f.key}>
                                              {f.label}
                                            </option>
                                          ))}
                                        </select>
                                      ) : (
                                        <input
                                          type="text"
                                          value={cond.fieldKey}
                                          onChange={(e) =>
                                            updateCondition(cond.id, { fieldKey: e.target.value })
                                          }
                                          placeholder="Field key"
                                          className={INPUT_CLS}
                                        />
                                      )}
                                    </div>
                                    <div className="sm:col-span-3">
                                      <select
                                        value={cond.op}
                                        onChange={(e) =>
                                          updateCondition(cond.id, {
                                            op: e.target.value as AutomationConditionOp,
                                          })
                                        }
                                        className={SELECT_CLS}
                                      >
                                        {AUTOMATION_CONDITION_OPS.map((o) => (
                                          <option key={o.op} value={o.op}>
                                            {o.label}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                    <div className="sm:col-span-3">
                                      {opMeta.needsValue && (
                                        <input
                                          type="text"
                                          value={cond.value || ''}
                                          onChange={(e) =>
                                            updateCondition(cond.id, { value: e.target.value })
                                          }
                                          placeholder="Value..."
                                          className={INPUT_CLS}
                                        />
                                      )}
                                    </div>
                                    <div className="sm:col-span-1 flex justify-end">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateDraft({
                                            conditions: editing.conditions.filter(
                                              (c) => c.id !== cond.id
                                            ),
                                          })
                                        }
                                        className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
                                        aria-label="Remove condition"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={addCondition}
                            className="h-8 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)] text-[12px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" /> Add Condition
                          </button>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setStep(1)}
                              className="h-9 px-3 rounded-lg border border-[var(--border-default)] text-[13px] text-[var(--text-secondary)] cursor-pointer"
                            >
                              Back
                            </button>
                            <button
                              type="button"
                              onClick={() => setStep(3)}
                              className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-semibold cursor-pointer"
                            >
                              Next: Actions
                            </button>
                          </div>
                        </div>
                      </>
                    )}

                    {/* STEP 3: ACTIONS */}
                    {s.num === 3 && (
                      <>
                        <p className="text-[12.5px] text-[var(--text-muted)]">
                          Chain actions to run in order. Supports placeholders like{' '}
                          <code className="font-mono text-[11.5px]">{'{today}'}</code>,{' '}
                          <code className="font-mono text-[11.5px]">{'{now}'}</code>,{' '}
                          <code className="font-mono text-[11.5px]">{'{library_name}'}</code>, or{' '}
                          <code className="font-mono text-[11.5px]">{'{field_key}'}</code>.
                        </p>
                        <div className="space-y-3">
                          {editing.actions.map((act, idx) => (
                            <div
                              key={act.id}
                              className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5 space-y-2.5"
                            >
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] font-mono font-bold text-[var(--text-faint)] w-5 shrink-0">
                                  #{idx + 1}
                                </span>
                                <select
                                  value={act.type}
                                  onChange={(e) =>
                                    updateAction(act.id, {
                                      type: e.target.value as AutomationActionType,
                                    })
                                  }
                                  className={`${SELECT_CLS} flex-1`}
                                >
                                  {AUTOMATION_ACTION_META.map((m) => (
                                    <option key={m.type} value={m.type}>
                                      {m.label}
                                    </option>
                                  ))}
                                </select>
                                {editing.actions.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateDraft({
                                        actions: editing.actions.filter((a) => a.id !== act.id),
                                      })
                                    }
                                    className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer shrink-0"
                                    aria-label="Remove action"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>

                              {act.type === 'set_field_value' && (
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                  {activeLibFields.length > 0 ? (
                                    <select
                                      value={act.fieldKey || ''}
                                      onChange={(e) =>
                                        updateAction(act.id, { fieldKey: e.target.value })
                                      }
                                      className={SELECT_CLS}
                                    >
                                      <option value="">Target field...</option>
                                      {activeLibFields.map((f) => (
                                        <option key={f.id} value={f.key}>
                                          {f.label}
                                        </option>
                                      ))}
                                    </select>
                                  ) : (
                                    <input
                                      type="text"
                                      value={act.fieldKey || ''}
                                      onChange={(e) =>
                                        updateAction(act.id, { fieldKey: e.target.value })
                                      }
                                      placeholder="Field key"
                                      className={INPUT_CLS}
                                    />
                                  )}
                                  <select
                                    value={act.valueMode || 'set'}
                                    onChange={(e) =>
                                      updateAction(act.id, {
                                        valueMode: e.target.value as AutomationAction['valueMode'],
                                      })
                                    }
                                    className={SELECT_CLS}
                                  >
                                    <option value="set">Set value</option>
                                    <option value="append">Append text</option>
                                    <option value="increment">Increment number</option>
                                    <option value="today">Stamp today (date)</option>
                                    <option value="now">Stamp now (datetime)</option>
                                    <option value="clear">Clear field</option>
                                  </select>
                                  {!['clear', 'today', 'now'].includes(act.valueMode || 'set') && (
                                    <input
                                      type="text"
                                      value={act.value || ''}
                                      onChange={(e) =>
                                        updateAction(act.id, { value: e.target.value })
                                      }
                                      placeholder={
                                        act.valueMode === 'increment' ? '1' : 'New value or {token}'
                                      }
                                      className={INPUT_CLS}
                                    />
                                  )}
                                </div>
                              )}

                              {act.type === 'create_record' && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <select
                                    value={act.targetLibraryId || editing.libraryId || ''}
                                    onChange={(e) =>
                                      updateAction(act.id, { targetLibraryId: e.target.value })
                                    }
                                    className={SELECT_CLS}
                                  >
                                    <option value="">Target library...</option>
                                    {libraries.map((l) => (
                                      <option key={l.id} value={l.id}>
                                        {l.name}
                                      </option>
                                    ))}
                                  </select>
                                  <input
                                    type="text"
                                    value={act.message || ''}
                                    onChange={(e) =>
                                      updateAction(act.id, { message: e.target.value })
                                    }
                                    placeholder="Title for new record (supports {tokens})"
                                    className={INPUT_CLS}
                                  />
                                </div>
                              )}

                              {(act.type === 'show_notification' || act.type === 'copy_text') && (
                                <input
                                  type="text"
                                  value={
                                    act.type === 'show_notification'
                                      ? act.message || ''
                                      : act.value || ''
                                  }
                                  onChange={(e) =>
                                    updateAction(
                                      act.id,
                                      act.type === 'show_notification'
                                        ? { message: e.target.value }
                                        : { value: e.target.value }
                                    )
                                  }
                                  placeholder={
                                    act.type === 'show_notification'
                                      ? 'Toast message, e.g. Task updated on {today}'
                                      : 'Text to copy, e.g. {library_name}: {today}'
                                  }
                                  className={INPUT_CLS}
                                />
                              )}

                              {act.type === 'run_macro' && (
                                <select
                                  value={act.macroId || ''}
                                  onChange={(e) =>
                                    updateAction(act.id, { macroId: e.target.value })
                                  }
                                  className={SELECT_CLS}
                                >
                                  <option value="">Choose another macro...</option>
                                  {automations
                                    .filter((a) => a.id !== editing.id)
                                    .map((a) => (
                                      <option key={a.id} value={a.id}>
                                        {a.name}
                                      </option>
                                    ))}
                                </select>
                              )}
                            </div>
                          ))}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={addAction}
                            className="h-8 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)] text-[12px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" /> Add Action Step
                          </button>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setStep(2)}
                              className="h-9 px-3 rounded-lg border border-[var(--border-default)] text-[13px] text-[var(--text-secondary)] cursor-pointer"
                            >
                              Back
                            </button>
                            <button
                              type="button"
                              onClick={() => setStep(4)}
                              className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-semibold cursor-pointer"
                            >
                              Next: Review
                            </button>
                          </div>
                        </div>
                      </>
                    )}

                    {/* STEP 4: REVIEW & SAVE */}
                    {s.num === 4 && (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                              Automation Name
                            </label>
                            <input
                              type="text"
                              value={editing.name}
                              onChange={(e) => updateDraft({ name: e.target.value })}
                              placeholder="e.g. Auto-star Urgent Tasks"
                              className={INPUT_CLS}
                            />
                          </div>
                          <div>
                            <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                              Description (optional)
                            </label>
                            <input
                              type="text"
                              value={editing.description || ''}
                              onChange={(e) => updateDraft({ description: e.target.value })}
                              placeholder="What does this workflow do?"
                              className={INPUT_CLS}
                            />
                          </div>
                        </div>

                        <label className="flex items-center gap-2 text-[13px] text-[var(--text-primary)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editing.enabled}
                            onChange={(e) => updateDraft({ enabled: e.target.checked })}
                            className="accent-[var(--accent)] w-4 h-4"
                          />
                          Enable this automation immediately after saving
                        </label>

                        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-[12.5px] text-[var(--text-secondary)] space-y-1">
                          <div>
                            <strong>Scope:</strong> {editing.scope}
                            {activeLib ? ` · ${activeLib.name}` : ''}
                            {editing.fieldKey ? ` · ${editing.fieldKey}` : ''}
                          </div>
                          <div>
                            <strong>Trigger:</strong> {selectedTriggerMeta?.label || editing.trigger}
                            {editing.triggerValue ? ` = "${editing.triggerValue}"` : ''}
                            {selectedTriggerMeta?.needsTime && editing.dailyTime
                              ? ` at ${editing.dailyTime}`
                              : ''}
                          </div>
                          <div>
                            <strong>Conditions:</strong> {editing.conditions.length}
                          </div>
                          <div>
                            <strong>Actions:</strong>{' '}
                            {editing.actions
                              .map(
                                (a) =>
                                  AUTOMATION_ACTION_META.find((m) => m.type === a.type)?.label ||
                                  a.type
                              )
                              .join(' → ')}
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setStep(3)}
                            className="h-9 px-3 rounded-lg border border-[var(--border-default)] text-[13px] text-[var(--text-secondary)] cursor-pointer"
                          >
                            Back
                          </button>
                          <button
                            type="button"
                            onClick={saveDraft}
                            className="h-9 px-5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-semibold cursor-pointer"
                          >
                            {isNew ? 'Create Automation' : 'Save Changes'}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  /* ---------------------------------------------------------------------- */
  /* Automations List & Log View                                            */
  /* ---------------------------------------------------------------------- */
  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-[16px] font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Zap className="w-4.5 h-4.5 text-[var(--accent)]" />
              Workflow Automations &amp; Macros
            </h3>
            <p className="text-[12.5px] text-[var(--text-muted)] mt-0.5">
              Automate actions globally, per library, or on individual fields. You can also ask the AI Assistant to create, edit, toggle, run, or delete macros.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowLogs((v) => !v)}
              className={`h-9 px-3 rounded-lg border text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                showLogs
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Log ({logs.length})
            </button>
            <button
              type="button"
              onClick={startCreate}
              className="h-9 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> New Automation
            </button>
          </div>
        </div>

        {/* Filter bar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-[var(--text-faint)] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search automations..."
              className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          </div>
          <div className="inline-flex rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-0.5">
            {(['all', 'global', 'library', 'field'] as const).map((sc) => (
              <button
                key={sc}
                type="button"
                onClick={() => setScopeFilter(sc)}
                className={`h-7 px-2.5 rounded-md text-[11.5px] font-medium capitalize cursor-pointer ${
                  scopeFilter === sc
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {sc}
              </button>
            ))}
          </div>
        </div>

        {/* Saved Automations */}
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-default)] p-6 text-center space-y-3">
            <p className="text-[13px] text-[var(--text-muted)]">
              {automations.length === 0
                ? 'No automations yet. Start with a quick preset below or build your own step-by-step.'
                : 'No automations match your filter.'}
            </p>
            {automations.length === 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left max-w-2xl mx-auto pt-1">
                {AUTOMATION_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => startFromPreset(p.id)}
                    className="p-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] hover:border-[var(--accent)] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--text-primary)]">
                      <Sparkles className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                      {p.name}
                    </div>
                    <p className="text-[11.5px] text-[var(--text-muted)] mt-1 leading-snug">
                      {p.description}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {filtered.map((auto) => {
              const lib = libraries.find((l) => l.id === auto.libraryId);
              const triggerLabel =
                AUTOMATION_TRIGGER_META.find((t) => t.type === auto.trigger)?.label || auto.trigger;
              const confirming = confirmDeleteId === auto.id;
              return (
                <div
                  key={auto.id}
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)]/60 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                        {auto.name}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] text-[10.5px] font-semibold uppercase">
                        {auto.scope}
                      </span>
                      {lib && (
                        <span className="text-[11px] text-[var(--text-muted)]">· {lib.name}</span>
                      )}
                      {auto.fieldKey && (
                        <span className="font-mono text-[10.5px] text-[var(--text-faint)]">
                          .{auto.fieldKey}
                        </span>
                      )}
                    </div>
                    <div className="text-[12px] text-[var(--text-muted)]">
                      {triggerLabel}
                      {auto.triggerValue ? ` = "${auto.triggerValue}"` : ''} · {auto.actions.length}{' '}
                      action{auto.actions.length === 1 ? '' : 's'}
                      {auto.runCount > 0 ? ` · ran ${auto.runCount}×` : ''}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleAutomation(auto.id)}
                      className={`h-8 px-2.5 rounded-lg border text-[11.5px] font-semibold cursor-pointer ${
                        auto.enabled
                          ? 'border-[var(--success)]/35 bg-[var(--success-soft)] text-[var(--success)]'
                          : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
                      }`}
                    >
                      {auto.enabled ? 'On' : 'Off'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRunAutomationNow(auto.id)}
                      title="Run this macro now"
                      className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[11.5px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Play className="w-3 h-3" /> Run
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(auto)}
                      title="Edit"
                      className="h-8 w-8 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] flex items-center justify-center cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => duplicateAuto(auto)}
                      title="Duplicate"
                      className="h-8 w-8 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] flex items-center justify-center cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {confirming ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="h-8 px-2 rounded-lg border border-[var(--border-default)] text-[11px] text-[var(--text-primary)] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteAutomation(auto.id);
                            setConfirmDeleteId(null);
                          }}
                          className="h-8 px-2 rounded-lg bg-[var(--danger)] text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(auto.id)}
                        title="Delete"
                        className="h-8 w-8 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--danger-soft)] text-[var(--danger)] flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Execution Log */}
      {showLogs && (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] overflow-hidden">
          <div className="px-4 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] flex items-center justify-between">
            <span className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Recent Execution Log ({logs.length})
            </span>
            {logs.length > 0 && (
              <button
                type="button"
                onClick={onClearLogs}
                className="text-[11.5px] font-medium text-[var(--danger)] hover:underline cursor-pointer"
              >
                Clear log
              </button>
            )}
          </div>
          {logs.length === 0 ? (
            <div className="px-4 py-6 text-center text-[12.5px] text-[var(--text-muted)]">
              No automation runs recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)] max-h-[280px] overflow-y-auto">
              {logs.map((entry) => (
                <div
                  key={entry.id}
                  className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-[var(--text-primary)]">
                      {entry.automationName}
                    </span>{' '}
                    <span
                      className={`font-semibold uppercase text-[10px] ${
                        entry.status === 'success'
                          ? 'text-[var(--success)]'
                          : entry.status === 'error'
                            ? 'text-[var(--danger)]'
                            : 'text-[var(--text-faint)]'
                      }`}
                    >
                      [{entry.status}]
                    </span>
                    <div className="text-[11.5px] text-[var(--text-muted)] truncate">
                      {entry.summary}
                    </div>
                  </div>
                  <span className="font-mono text-[10.5px] text-[var(--text-faint)] shrink-0">
                    {new Date(entry.at).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
