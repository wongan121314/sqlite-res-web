/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Edit3,
  FlaskConical,
  GitBranch,
  HelpCircle,
  History,
  ListChecks,
  Play,
  Plus,
  RefreshCw,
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
  AutomationDataType,
  AutomationDef,
  AutomationInputDef,
  AutomationLogEntry,
  AutomationOutputDef,
  AutomationScope,
  AutomationTriggerType,
  FieldDef,
  LibraryDef,
  RecordRow,
  isLayoutFieldType,
  summarizeRecordTitle,
  uid,
} from '../types/database';
import {
  AUTOMATION_ACTION_META,
  AUTOMATION_CONDITION_OPS,
  AUTOMATION_DATA_TYPES,
  AUTOMATION_PRESETS,
  AUTOMATION_TRIGGER_META,
  EXPRESSION_HELP_ITEMS,
  executeAutomationAsync,
} from '../services/automationEngine';

interface AutomationsPanelProps {
  automations: AutomationDef[];
  logs: AutomationLogEntry[];
  libraries: LibraryDef[];
  recordsByLibrary?: Record<string, RecordRow[]>;
  onCreateAutomation: (auto: AutomationDef) => void;
  onUpdateAutomation: (auto: AutomationDef) => void;
  onDeleteAutomation: (id: string) => void;
  onToggleAutomation: (id: string) => void;
  onRunAutomationNow: (id: string, inputs?: Record<string, unknown>) => void;
  onClearLogs: () => void;
}

const INPUT_CLS =
  'w-full h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]';

const SELECT_CLS =
  'w-full h-9 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] cursor-pointer';

const TEXTAREA_CLS =
  'w-full min-h-[68px] p-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] font-mono';

const DAYS_OF_WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const ACTION_CATEGORIES: Array<
  'Records' | 'Control Flow' | 'Data & Math' | 'Notifications' | 'Integrations'
> = ['Records', 'Control Flow', 'Data & Math', 'Notifications', 'Integrations'];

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
    weeklyDay: 1,
    intervalMinutes: 60,
    inputs: [],
    outputs: [],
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

function cloneActionDeep(a: AutomationAction): AutomationAction {
  return {
    ...a,
    id: uid('act'),
    recordValues: a.recordValues ? { ...a.recordValues } : undefined,
    condition: a.condition ? { ...a.condition, id: uid('cond') } : undefined,
    thenActions: a.thenActions ? a.thenActions.map(cloneActionDeep) : undefined,
    elseActions: a.elseActions ? a.elseActions.map(cloneActionDeep) : undefined,
    loopActions: a.loopActions ? a.loopActions.map(cloneActionDeep) : undefined,
  };
}

interface ActionStepEditorProps {
  act: AutomationAction;
  idx: number;
  canRemove: boolean;
  onChange: (patch: Partial<AutomationAction>) => void;
  onRemove: () => void;
  activeLibFields: FieldDef[];
  libraries: LibraryDef[];
  automations: AutomationDef[];
  editingId: string;
  defaultLibraryId?: string;
  depth?: number;
}

function ActionTypeSelect({
  value,
  onChange,
  compact,
}: {
  value: AutomationActionType;
  onChange: (next: AutomationActionType) => void;
  compact?: boolean;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as AutomationActionType)}
      className={`${SELECT_CLS} flex-1 ${compact ? 'h-8 text-[12px]' : ''}`}
    >
      {ACTION_CATEGORIES.map((cat) => (
        <optgroup key={cat} label={cat}>
          {AUTOMATION_ACTION_META.filter((m) => m.category === cat).map((m) => (
            <option key={m.type} value={m.type}>
              {m.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

function ActionStepEditor({
  act,
  idx,
  canRemove,
  onChange,
  onRemove,
  activeLibFields,
  libraries,
  automations,
  editingId,
  defaultLibraryId,
  depth = 0,
}: ActionStepEditorProps) {
  const meta = AUTOMATION_ACTION_META.find((m) => m.type === act.type);
  const contactFields = activeLibFields.filter((f) =>
    ['email', 'phone', 'text', 'contact'].includes(f.type)
  );

  const renderNestedList = (
    label: string,
    key: 'thenActions' | 'elseActions' | 'loopActions',
    items: AutomationAction[]
  ) => (
    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
          {label} ({items.length})
        </span>
        <button
          type="button"
          onClick={() =>
            onChange({
              [key]: [
                ...items,
                { id: uid('act'), type: 'show_notification', message: 'Step done in {library_name}.' },
              ],
            })
          }
          className="h-6 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer"
        >
          <Plus className="w-3 h-3" /> Add Step
        </button>
      </div>
      {items.length === 0 ? (
        <div className="text-[11px] text-[var(--text-faint)] px-1">No nested actions yet.</div>
      ) : (
        <div className="space-y-2">
          {items.map((sub, subIdx) => (
            <ActionStepEditor
              key={sub.id}
              act={sub}
              idx={subIdx}
              canRemove={true}
              depth={depth + 1}
              activeLibFields={activeLibFields}
              libraries={libraries}
              automations={automations}
              editingId={editingId}
              defaultLibraryId={defaultLibraryId}
              onChange={(patch) =>
                onChange({
                  [key]: items.map((x) => (x.id === sub.id ? { ...x, ...patch } : x)),
                })
              }
              onRemove={() =>
                onChange({
                  [key]: items.filter((x) => x.id !== sub.id),
                })
              }
            />
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div
      className={`rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] space-y-2.5 ${
        depth > 0 ? 'p-2.5' : 'p-3.5'
      }`}
    >
      <div className="flex items-center gap-2">
        <span className="text-[11px] font-mono font-bold text-[var(--text-faint)] w-5 shrink-0">
          #{idx + 1}
        </span>
        <ActionTypeSelect
          value={act.type}
          compact={depth > 0}
          onChange={(nextType) => {
            const patch: Partial<AutomationAction> = { type: nextType };
            if (nextType === 'if_branch' && !act.condition) {
              patch.condition = {
                id: uid('cond'),
                fieldKey: activeLibFields[0]?.key || '',
                op: 'eq',
                value: '',
              };
              patch.thenActions = act.thenActions || [];
              patch.elseActions = act.elseActions || [];
            } else if (nextType === 'repeat_n' && !act.repeatCount) {
              patch.repeatCount = 3;
              patch.loopActions = act.loopActions || [];
            } else if (nextType === 'for_each_record') {
              patch.targetLibraryId = act.targetLibraryId || defaultLibraryId || '';
              patch.loopActions = act.loopActions || [];
            } else if (nextType === 'wait_delay' && !act.waitAmount) {
              patch.waitAmount = 2;
              patch.waitUnit = 'seconds';
            } else if (nextType === 'http_request' && !act.httpMethod) {
              patch.httpMethod = 'POST';
              patch.responseVar = 'api_res';
            } else if ((nextType === 'set_variable' || nextType === 'compute_expr') && !act.varName) {
              patch.varName = 'result';
              patch.varType = 'number';
            } else if (nextType === 'return_output' && !act.outputKey) {
              patch.outputKey = 'output';
              patch.varType = 'string';
            }
            onChange(patch);
          }}
        />
        {canRemove && (
          <button
            type="button"
            onClick={onRemove}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer shrink-0"
            aria-label="Remove action"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>

      {meta?.description && depth === 0 && (
        <p className="text-[11px] text-[var(--text-faint)] pl-7 -mt-1">{meta.description}</p>
      )}

      {act.type === 'set_field_value' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {activeLibFields.length > 0 ? (
            <select
              value={act.fieldKey || ''}
              onChange={(e) => onChange({ fieldKey: e.target.value })}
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
              onChange={(e) => onChange({ fieldKey: e.target.value })}
              placeholder="Field key"
              className={INPUT_CLS}
            />
          )}
          <select
            value={act.valueMode || 'set'}
            onChange={(e) =>
              onChange({ valueMode: e.target.value as AutomationAction['valueMode'] })
            }
            className={SELECT_CLS}
          >
            <option value="set">Set value</option>
            <option value="append">Append text</option>
            <option value="increment">Increment number (+)</option>
            <option value="decrement">Decrement number (-)</option>
            <option value="expression">Calculate expression</option>
            <option value="today">Stamp today (date)</option>
            <option value="now">Stamp now (datetime)</option>
            <option value="clear">Clear field</option>
          </select>
          {act.valueMode === 'expression' ? (
            <input
              type="text"
              value={act.expression || ''}
              onChange={(e) => onChange({ expression: e.target.value })}
              placeholder="e.g. ROUND({price} * {qty}, 2)"
              className={`${INPUT_CLS} font-mono`}
            />
          ) : !['clear', 'today', 'now'].includes(act.valueMode || 'set') ? (
            <input
              type="text"
              value={act.value || ''}
              onChange={(e) => onChange({ value: e.target.value })}
              placeholder={
                act.valueMode === 'increment' || act.valueMode === 'decrement'
                  ? '1'
                  : 'New value or {token}'
              }
              className={INPUT_CLS}
            />
          ) : null}
        </div>
      )}

      {act.type === 'create_record' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <select
            value={act.targetLibraryId || defaultLibraryId || ''}
            onChange={(e) => onChange({ targetLibraryId: e.target.value })}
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
            onChange={(e) => onChange({ message: e.target.value })}
            placeholder="Title for new record (supports {tokens})"
            className={INPUT_CLS}
          />
        </div>
      )}

      {act.type === 'set_variable' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            type="text"
            value={act.varName || ''}
            onChange={(e) => onChange({ varName: e.target.value.replace(/\s+/g, '_') })}
            placeholder="Variable name (e.g. tax)"
            className={`${INPUT_CLS} font-mono`}
          />
          <select
            value={act.varType || 'string'}
            onChange={(e) => onChange({ varType: e.target.value as AutomationDataType })}
            className={SELECT_CLS}
          >
            {AUTOMATION_DATA_TYPES.map((dt) => (
              <option key={dt.type} value={dt.type}>
                {dt.label}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={act.value || ''}
            onChange={(e) => onChange({ value: e.target.value })}
            placeholder="Value or {token}"
            className={INPUT_CLS}
          />
        </div>
      )}

      {act.type === 'compute_expr' && (
        <div className="space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              value={act.varName || ''}
              onChange={(e) => onChange({ varName: e.target.value.replace(/\s+/g, '_') })}
              placeholder="Save to var (e.g. total)"
              className={`${INPUT_CLS} font-mono`}
            />
            <select
              value={act.varType || 'number'}
              onChange={(e) => onChange({ varType: e.target.value as AutomationDataType })}
              className={SELECT_CLS}
            >
              {AUTOMATION_DATA_TYPES.map((dt) => (
                <option key={dt.type} value={dt.type}>
                  {dt.label}
                </option>
              ))}
            </select>
            <select
              value={act.fieldKey || ''}
              onChange={(e) => onChange({ fieldKey: e.target.value })}
              className={SELECT_CLS}
            >
              <option value="">Also write to field (optional)</option>
              {activeLibFields.map((f) => (
                <option key={f.id} value={f.key}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
          <input
            type="text"
            value={act.expression || ''}
            onChange={(e) => onChange({ expression: e.target.value })}
            placeholder='e.g. ROUND({price} * {qty} * 1.1, 2) or DATE_ADD({due_date}, 7, "days")'
            className={`${INPUT_CLS} font-mono`}
          />
        </div>
      )}

      {act.type === 'return_output' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            type="text"
            value={act.outputKey || ''}
            onChange={(e) => onChange({ outputKey: e.target.value.replace(/\s+/g, '_') })}
            placeholder="Output key (e.g. total)"
            className={`${INPUT_CLS} font-mono`}
          />
          <select
            value={act.varType || 'string'}
            onChange={(e) => onChange({ varType: e.target.value as AutomationDataType })}
            className={SELECT_CLS}
          >
            {AUTOMATION_DATA_TYPES.map((dt) => (
              <option key={dt.type} value={dt.type}>
                {dt.label}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={act.expression || ''}
            onChange={(e) => onChange({ expression: e.target.value })}
            placeholder="Expression or {var_name}"
            className={`${INPUT_CLS} font-mono`}
          />
        </div>
      )}

      {act.type === 'wait_delay' && (
        <div className="grid grid-cols-2 gap-2 max-w-[320px]">
          <input
            type="number"
            min={1}
            max={3600}
            value={act.waitAmount ?? 2}
            onChange={(e) => onChange({ waitAmount: Math.max(1, Number(e.target.value) || 1) })}
            className={INPUT_CLS}
          />
          <select
            value={act.waitUnit || 'seconds'}
            onChange={(e) =>
              onChange({ waitUnit: e.target.value as AutomationAction['waitUnit'] })
            }
            className={SELECT_CLS}
          >
            <option value="ms">Milliseconds</option>
            <option value="seconds">Seconds</option>
            <option value="minutes">Minutes (capped 60s)</option>
          </select>
        </div>
      )}

      {act.type === 'stop_flow' && (
        <input
          type="text"
          value={act.stopReason || ''}
          onChange={(e) => onChange({ stopReason: e.target.value })}
          placeholder="Optional stop reason for logs..."
          className={INPUT_CLS}
        />
      )}

      {act.type === 'if_branch' && depth < 3 && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {activeLibFields.length > 0 ? (
              <select
                value={act.condition?.fieldKey || ''}
                onChange={(e) =>
                  onChange({
                    condition: {
                      ...(act.condition || { id: uid('cond'), op: 'eq', value: '' }),
                      fieldKey: e.target.value,
                    },
                  })
                }
                className={SELECT_CLS}
              >
                <option value="">Field or variable...</option>
                {activeLibFields.map((f) => (
                  <option key={f.id} value={f.key}>
                    {f.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={act.condition?.fieldKey || ''}
                onChange={(e) =>
                  onChange({
                    condition: {
                      ...(act.condition || { id: uid('cond'), op: 'eq', value: '' }),
                      fieldKey: e.target.value,
                    },
                  })
                }
                placeholder="Field or var name"
                className={INPUT_CLS}
              />
            )}
            <select
              value={act.condition?.op || 'eq'}
              onChange={(e) =>
                onChange({
                  condition: {
                    ...(act.condition || { id: uid('cond'), fieldKey: '', value: '' }),
                    op: e.target.value as AutomationConditionOp,
                  },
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
            <input
              type="text"
              value={act.condition?.value || ''}
              onChange={(e) =>
                onChange({
                  condition: {
                    ...(act.condition || { id: uid('cond'), fieldKey: '', op: 'eq' }),
                    value: e.target.value,
                  },
                })
              }
              placeholder="Compare value..."
              className={INPUT_CLS}
            />
          </div>
          {renderNestedList('THEN (when true)', 'thenActions', act.thenActions || [])}
          {renderNestedList('ELSE (when false)', 'elseActions', act.elseActions || [])}
        </div>
      )}

      {act.type === 'for_each_record' && depth < 3 && (
        <div className="space-y-2">
          <select
            value={act.targetLibraryId || defaultLibraryId || ''}
            onChange={(e) => onChange({ targetLibraryId: e.target.value })}
            className={SELECT_CLS}
          >
            <option value="">Library to loop through...</option>
            {libraries.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          {renderNestedList('Loop body (per record)', 'loopActions', act.loopActions || [])}
        </div>
      )}

      {act.type === 'repeat_n' && depth < 3 && (
        <div className="space-y-2">
          <div className="flex items-center gap-2 max-w-[260px]">
            <label className="text-[12px] text-[var(--text-secondary)] shrink-0">Repeat</label>
            <input
              type="number"
              min={1}
              max={50}
              value={act.repeatCount ?? 3}
              onChange={(e) =>
                onChange({ repeatCount: Math.max(1, Math.min(50, Number(e.target.value) || 1)) })
              }
              className={INPUT_CLS}
            />
            <span className="text-[12px] text-[var(--text-muted)] shrink-0">times</span>
          </div>
          {renderNestedList(
            'Loop body ({loop_index}, {loop_number})',
            'loopActions',
            act.loopActions || []
          )}
        </div>
      )}

      {(act.type === 'show_notification' || act.type === 'copy_text') && (
        <input
          type="text"
          value={act.type === 'show_notification' ? act.message || '' : act.value || ''}
          onChange={(e) =>
            onChange(
              act.type === 'show_notification'
                ? { message: e.target.value }
                : { value: e.target.value }
            )
          }
          placeholder={
            act.type === 'show_notification'
              ? 'Toast message, e.g. Task updated on {today}'
              : 'Text to copy, e.g. {library_name}: {total}'
          }
          className={INPUT_CLS}
        />
      )}

      {act.type === 'device_notification' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="text"
            value={act.subject || ''}
            onChange={(e) => onChange({ subject: e.target.value })}
            placeholder="Notification title"
            className={INPUT_CLS}
          />
          <input
            type="text"
            value={act.body || ''}
            onChange={(e) => onChange({ body: e.target.value })}
            placeholder="Body message (supports {tokens})"
            className={INPUT_CLS}
          />
        </div>
      )}

      {(act.type === 'send_email' || act.type === 'send_sms') && (
        <div className="space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              list={`to-fields-${act.id}`}
              type="text"
              value={act.toField || ''}
              onChange={(e) => onChange({ toField: e.target.value })}
              placeholder={
                act.type === 'send_email'
                  ? 'Email field key or address'
                  : 'Phone field key or number'
              }
              className={INPUT_CLS}
            />
            <datalist id={`to-fields-${act.id}`}>
              {contactFields.map((f) => (
                <option key={f.id} value={`{${f.key}}`}>
                  {f.label}
                </option>
              ))}
            </datalist>
            {act.type === 'send_email' && (
              <input
                type="text"
                value={act.subject || ''}
                onChange={(e) => onChange({ subject: e.target.value })}
                placeholder="Email subject (supports {tokens})"
                className={INPUT_CLS}
              />
            )}
          </div>
          <textarea
            value={act.body || ''}
            onChange={(e) => onChange({ body: e.target.value })}
            placeholder={
              act.type === 'send_email'
                ? 'Email body (supports {field}, {var}, {today})'
                : 'SMS text message (supports {field}, {var})'
            }
            className={TEXTAREA_CLS}
          />
        </div>
      )}

      {act.type === 'http_request' && (
        <div className="space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <select
              value={act.httpMethod || 'POST'}
              onChange={(e) =>
                onChange({ httpMethod: e.target.value as AutomationAction['httpMethod'] })
              }
              className={`${SELECT_CLS} sm:col-span-3 font-mono`}
            >
              {(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const).map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={act.httpUrl || ''}
              onChange={(e) => onChange({ httpUrl: e.target.value })}
              placeholder="https://api.example.com/webhook"
              className={`${INPUT_CLS} sm:col-span-9 font-mono`}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={act.responseVar || ''}
              onChange={(e) => onChange({ responseVar: e.target.value.replace(/\s+/g, '_') })}
              placeholder="Save response to var (e.g. api_res)"
              className={`${INPUT_CLS} font-mono`}
            />
            <select
              value={act.fieldKey || ''}
              onChange={(e) => onChange({ fieldKey: e.target.value })}
              className={SELECT_CLS}
            >
              <option value="">Also save response to field (optional)</option>
              {activeLibFields.map((f) => (
                <option key={f.id} value={f.key}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
          <input
            type="text"
            value={act.httpHeaders || ''}
            onChange={(e) => onChange({ httpHeaders: e.target.value })}
            placeholder='Headers JSON (optional), e.g. {"Authorization":"Bearer ..."}'
            className={`${INPUT_CLS} font-mono text-[12px]`}
          />
          {act.httpMethod !== 'GET' && act.httpMethod !== 'DELETE' && (
            <textarea
              value={act.httpBody || ''}
              onChange={(e) => onChange({ httpBody: e.target.value })}
              placeholder='Request body JSON, e.g. {"title":"{title}","date":"{today}"}'
              className={TEXTAREA_CLS}
            />
          )}
        </div>
      )}

      {act.type === 'run_macro' && (
        <select
          value={act.macroId || ''}
          onChange={(e) => onChange({ macroId: e.target.value })}
          className={SELECT_CLS}
        >
          <option value="">Choose another macro...</option>
          {automations
            .filter((a) => a.id !== editingId)
            .map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
        </select>
      )}

      {depth === 0 && (
        <details className="pt-1 border-t border-[var(--border-subtle)]/70">
          <summary className="text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer select-none inline-flex items-center gap-1.5">
            <AlertTriangle className="w-3 h-3" />
            Error handling &amp; retry
            {(act.retryCount || 0) > 0 || (act.onErrorMode && act.onErrorMode !== 'stop') ? (
              <span className="px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] text-[10px] font-mono">
                {act.onErrorMode || 'stop'}
                {(act.retryCount || 0) > 0 ? ` · ${act.retryCount}×` : ''}
              </span>
            ) : null}
          </summary>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-2">
            <div>
              <label className="block text-[10.5px] text-[var(--text-faint)] mb-0.5">
                On error
              </label>
              <select
                value={act.onErrorMode || 'stop'}
                onChange={(e) =>
                  onChange({ onErrorMode: e.target.value as AutomationAction['onErrorMode'] })
                }
                className={`${SELECT_CLS} h-8 text-[12px]`}
              >
                <option value="stop">Stop workflow</option>
                <option value="continue">Continue next step</option>
                <option value="notify">Notify &amp; continue</option>
              </select>
            </div>
            <div>
              <label className="block text-[10.5px] text-[var(--text-faint)] mb-0.5">
                Retries (0–3)
              </label>
              <input
                type="number"
                min={0}
                max={3}
                value={act.retryCount ?? 0}
                onChange={(e) =>
                  onChange({ retryCount: Math.max(0, Math.min(3, Number(e.target.value) || 0)) })
                }
                className={`${INPUT_CLS} h-8 text-[12px] font-mono`}
              />
            </div>
            <div>
              <label className="block text-[10.5px] text-[var(--text-faint)] mb-0.5">
                Retry delay (ms)
              </label>
              <input
                type="number"
                min={0}
                max={10000}
                step={100}
                value={act.retryDelayMs ?? 500}
                onChange={(e) =>
                  onChange({
                    retryDelayMs: Math.max(0, Math.min(10000, Number(e.target.value) || 0)),
                  })
                }
                className={`${INPUT_CLS} h-8 text-[12px] font-mono`}
              />
            </div>
          </div>
        </details>
      )}
    </div>
  );
}

export function AutomationsPanel({
  automations,
  logs,
  libraries,
  recordsByLibrary,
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
  const [editorMode, setEditorMode] = useState<'steps' | 'flow'>('steps');
  const [showLogs, setShowLogs] = useState(false);
  const [showRecipes, setShowRecipes] = useState(false);
  const [expandedLogIds, setExpandedLogIds] = useState<Set<string>>(() => new Set());
  const [showExprHelp, setShowExprHelp] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [runModalAuto, setRunModalAuto] = useState<AutomationDef | null>(null);
  const [runInputValues, setRunInputValues] = useState<Record<string, string>>({});
  const [dryRunAuto, setDryRunAuto] = useState<AutomationDef | null>(null);
  const [dryRunRecordId, setDryRunRecordId] = useState<string>('');
  const [dryRunResult, setDryRunResult] = useState<AutomationLogEntry | null>(null);
  const [dryRunning, setDryRunning] = useState(false);

  const toggleLogExpanded = (id: string) => {
    setExpandedLogIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openDryRun = (auto: AutomationDef) => {
    const libRecs = auto.libraryId ? recordsByLibrary?.[auto.libraryId] || [] : [];
    setDryRunAuto(auto);
    setDryRunRecordId(libRecs[0]?.__id || '');
    setDryRunResult(null);
  };

  const executeDryRun = async () => {
    if (!dryRunAuto) return;
    setDryRunning(true);
    try {
      const libId = dryRunAuto.libraryId || undefined;
      const libRecs = libId ? recordsByLibrary?.[libId] || [] : [];
      const sampleRec = dryRunRecordId
        ? libRecs.find((r) => r.__id === dryRunRecordId)
        : libRecs[0];
      const result = await executeAutomationAsync(
        dryRunAuto,
        { trigger: dryRunAuto.trigger, libraryId: libId, record: sampleRec },
        {
          getLibraries: () => libraries,
          getAutomations: () => automations,
          getRecords: (id) => recordsByLibrary?.[id] || [],
          getRecord: (id, recId) => (recordsByLibrary?.[id] || []).find((r) => r.__id === recId),
          updateRecordField: () => undefined,
          createRecord: () => undefined,
          deleteRecord: () => undefined,
          setFavorite: () => undefined,
          notify: () => undefined,
          recordRun: () => undefined,
        },
        0,
        { dryRun: true, skipLog: true }
      );
      setDryRunResult(result);
    } finally {
      setDryRunning(false);
    }
  };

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
      weeklyDay: 1,
      intervalMinutes: 60,
      inputs: [],
      outputs: [],
      conditions: [],
      actions: preset.actions.map(cloneActionDeep),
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
      inputs: (auto.inputs || []).map((i) => ({ ...i })),
      outputs: (auto.outputs || []).map((o) => ({ ...o })),
      conditions: auto.conditions.map((c) => ({ ...c })),
      actions: auto.actions.map(cloneActionDeep),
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
      inputs: (auto.inputs || []).map((i) => ({ ...i, id: uid('in') })),
      outputs: (auto.outputs || []).map((o) => ({ ...o, id: uid('out') })),
      conditions: auto.conditions.map((c) => ({ ...c, id: uid('cond') })),
      actions: auto.actions.map(cloneActionDeep),
      createdAt: now,
      updatedAt: now,
    });
  };

  const triggerRun = (auto: AutomationDef) => {
    if (auto.inputs && auto.inputs.length > 0) {
      const defaults: Record<string, string> = {};
      auto.inputs.forEach((inp) => {
        defaults[inp.name] = inp.defaultValue || '';
      });
      setRunInputValues(defaults);
      setRunModalAuto(auto);
      return;
    }
    onRunAutomationNow(auto.id);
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

  const addInputDef = () => {
    if (!editing) return;
    const next: AutomationInputDef = {
      id: uid('in'),
      name: `param_${(editing.inputs?.length || 0) + 1}`,
      label: `Input ${(editing.inputs?.length || 0) + 1}`,
      dataType: 'string',
      defaultValue: '',
    };
    updateDraft({ inputs: [...(editing.inputs || []), next] });
  };

  const addOutputDef = () => {
    if (!editing) return;
    const next: AutomationOutputDef = {
      id: uid('out'),
      name: `out_${(editing.outputs?.length || 0) + 1}`,
      label: `Output ${(editing.outputs?.length || 0) + 1}`,
      dataType: 'string',
    };
    updateDraft({ outputs: [...(editing.outputs || []), next] });
  };

  const renderFlowActions = (actions: AutomationAction[], depth = 0): React.ReactNode => (
    <div className={depth > 0 ? 'space-y-1.5 pl-3 border-l-2 border-[var(--border-default)]' : 'space-y-2'}>
      {actions.map((act, i) => {
        const meta = AUTOMATION_ACTION_META.find((m) => m.type === act.type);
        return (
          <div key={act.id} className="space-y-1.5">
            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2.5 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[12px] font-semibold text-[var(--text-primary)] flex items-center gap-1.5 flex-wrap">
                  <span className="font-mono text-[10px] text-[var(--text-faint)]">#{i + 1}</span>
                  <span>{meta?.label || act.type}</span>
                  {meta && (
                    <span className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[10px] font-medium text-[var(--text-muted)]">
                      {meta.category}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                  {act.type === 'if_branch' &&
                    `IF ${act.condition?.fieldKey || '?'} ${act.condition?.op || 'eq'} ${act.condition?.value || ''}`}
                  {act.type === 'set_field_value' &&
                    `${act.fieldKey || '?'} (${act.valueMode || 'set'}) → ${act.expression || act.value || ''}`}
                  {act.type === 'show_notification' && (act.message || act.value || 'Toast alert')}
                  {act.type === 'http_request' && `${act.httpMethod || 'POST'} ${act.httpUrl || '(URL)'}`}
                  {act.type === 'wait_delay' && `Wait ${act.waitAmount ?? 1} ${act.waitUnit || 'seconds'}`}
                  {act.type === 'repeat_n' && `Repeat ×${act.repeatCount ?? 1}`}
                  {act.type === 'for_each_record' && `For each record in library`}
                  {act.type === 'compute_expr' && `${act.varName || 'result'} = ${act.expression || ''}`}
                  {act.type === 'return_output' && `Return {${act.outputKey || 'output'}}`}
                  {(act.type === 'send_email' || act.type === 'send_sms') && `To: ${act.toField || '?'}`}
                  {(act.retryCount || 0) > 0 && ` · Retry ${act.retryCount}×`}
                  {act.onErrorMode && act.onErrorMode !== 'stop' && ` · On error: ${act.onErrorMode}`}
                </div>
              </div>
            </div>
            {act.type === 'if_branch' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pl-3">
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase text-[var(--success)]">Then ({act.thenActions?.length || 0})</div>
                  {act.thenActions?.length ? renderFlowActions(act.thenActions, depth + 1) : <div className="text-[11px] text-[var(--text-faint)] pl-3">No actions</div>}
                </div>
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase text-[var(--text-faint)]">Else ({act.elseActions?.length || 0})</div>
                  {act.elseActions?.length ? renderFlowActions(act.elseActions, depth + 1) : <div className="text-[11px] text-[var(--text-faint)] pl-3">No actions</div>}
                </div>
              </div>
            )}
            {(act.type === 'for_each_record' || act.type === 'repeat_n') && act.loopActions?.length ? (
              <div className="pl-3 space-y-1">
                <div className="text-[10px] font-bold uppercase text-[var(--accent)]">Loop body</div>
                {renderFlowActions(act.loopActions, depth + 1)}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );

  const renderDryRunModal = () => {
    if (!dryRunAuto) return null;
    const libRecs = dryRunAuto.libraryId ? recordsByLibrary?.[dryRunAuto.libraryId] || [] : [];
    const libDef = dryRunAuto.libraryId ? libraries.find((l) => l.id === dryRunAuto.libraryId) : undefined;
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
        onClick={() => setDryRunAuto(null)}
      >
        <div
          className="w-full max-w-lg rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 space-y-4 shadow-2xl max-h-[85vh] overflow-y-auto"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h4 className="text-[15px] font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                <FlaskConical className="w-4 h-4 text-[var(--accent)]" />
                Dry Run: {dryRunAuto.name || 'Draft Automation'}
              </h4>
              <p className="text-[11.5px] text-[var(--text-muted)]">
                Simulates trigger, conditions, expressions &amp; steps with zero database writes or webhooks.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDryRunAuto(null)}
              className="p-1 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {libDef && (
            <div>
              <label className="block text-[11.5px] font-medium text-[var(--text-secondary)] mb-1">
                Sample record ({libDef.name})
              </label>
              <select
                value={dryRunRecordId}
                onChange={(e) => setDryRunRecordId(e.target.value)}
                className={SELECT_CLS}
              >
                <option value="">No record (empty context)</option>
                {libRecs.slice(0, 50).map((r) => (
                  <option key={r.__id} value={r.__id}>
                    {summarizeRecordTitle(libDef, r) || r.__id}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => void executeDryRun()}
              disabled={dryRunning}
              className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {dryRunning ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              {dryRunning ? 'Simulating…' : 'Run Simulation'}
            </button>
          </div>

          {dryRunResult && (
            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                  Trace Result
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                    dryRunResult.status === 'error'
                      ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                      : dryRunResult.status === 'skipped'
                        ? 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                        : 'bg-[var(--success-soft)] text-[var(--success)]'
                  }`}
                >
                  {dryRunResult.status}
                </span>
              </div>
              <div className="text-[11.5px] text-[var(--text-muted)]">{dryRunResult.summary}</div>
              {dryRunResult.steps && dryRunResult.steps.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {dryRunResult.steps.map((st, idx) => (
                    <div
                      key={st.id || idx}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 flex items-start justify-between gap-2 text-[11.5px]"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-[var(--text-primary)] flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-[10px] text-[var(--text-faint)] uppercase">
                            [{st.phase}]
                          </span>
                          <span>{st.label}</span>
                          {st.attempts && st.attempts > 1 && (
                            <span className="text-[10px] text-[var(--text-faint)] font-mono">
                              ({st.attempts} tries)
                            </span>
                          )}
                        </div>
                        {st.detail && (
                          <div className="text-[11px] text-[var(--text-muted)] break-words mt-0.5">
                            {st.detail}
                          </div>
                        )}
                      </div>
                      <span
                        className={`text-[10px] font-bold uppercase shrink-0 ${
                          st.status === 'error'
                            ? 'text-[var(--danger)]'
                            : st.status === 'skipped'
                              ? 'text-[var(--text-faint)]'
                              : 'text-[var(--success)]'
                        }`}
                      >
                        {st.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {dryRunResult.outputs && Object.keys(dryRunResult.outputs).length > 0 && (
                <pre className="p-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[10.5px] font-mono text-[var(--text-secondary)] overflow-x-auto">
                  {JSON.stringify(dryRunResult.outputs, null, 2)}
                </pre>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  /* ---------------------------------------------------------------------- */
  /* Responsive Vertical Step-by-Step Editor                                */
  /* ---------------------------------------------------------------------- */
  if (editing) {
    const STEPS: Array<{ num: 1 | 2 | 3 | 4; title: string; subtitle: string }> = [
      { num: 1, title: 'Scope, Trigger & Inputs', subtitle: 'Where, when & parameters' },
      { num: 2, title: 'Conditions', subtitle: `${editing.conditions.length} optional filter(s)` },
      {
        num: 3,
        title: 'Actions & Control Flow',
        subtitle: `${editing.actions.length} step(s) — branching, loops, math, APIs`,
      },
      { num: 4, title: 'Review & Save', subtitle: 'Name, enable & inspect summary' },
    ];

    return (
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-[15.5px] font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Zap className="w-4 h-4 text-[var(--accent)] shrink-0" />
              <span className="truncate">
                {isNew ? 'New Workflow Automation' : `Edit: ${editing.name || 'Automation'}`}
              </span>
            </h3>
            <p className="text-[12px] text-[var(--text-muted)]">
              Step-by-step builder with branching, loops, expressions, waits, notifications &amp; REST APIs.
            </p>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto shrink-0">
            <div className="inline-flex rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-0.5">
              <button
                type="button"
                onClick={() => setEditorMode('steps')}
                className={`h-7 px-2 rounded-md text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer ${
                  editorMode === 'steps'
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <ListChecks className="w-3.5 h-3.5" /> Steps
              </button>
              <button
                type="button"
                onClick={() => setEditorMode('flow')}
                className={`h-7 px-2 rounded-md text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer ${
                  editorMode === 'flow'
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <GitBranch className="w-3.5 h-3.5" /> Visual Flow
              </button>
            </div>
            <button
              type="button"
              onClick={() => openDryRun(editing)}
              className="h-8 px-2.5 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)] text-[12px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <FlaskConical className="w-3.5 h-3.5" /> Test
            </button>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" /> Close
            </button>
          </div>
        </div>

        {editorMode === 'flow' ? (
          <div className="p-4 sm:p-6 space-y-3">
            <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/50 px-3.5 py-2.5">
              <div className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-[var(--accent)]">
                Trigger ({editing.scope})
              </div>
              <div className="text-[13px] font-semibold text-[var(--text-primary)] mt-0.5">
                {selectedTriggerMeta?.label || editing.trigger}
                {activeLib ? ` · ${activeLib.name}` : ''}
                {editing.fieldKey ? `.${editing.fieldKey}` : ''}
                {editing.triggerValue ? ` = "${editing.triggerValue}"` : ''}
              </div>
            </div>
            <div className="flex justify-center text-[var(--text-faint)] text-[12px]">↓</div>
            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3.5 py-2.5">
              <div className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                Conditions ({editing.conditions.length})
              </div>
              {editing.conditions.length === 0 ? (
                <div className="text-[12px] text-[var(--text-muted)] mt-0.5">
                  Always run when trigger fires.
                </div>
              ) : (
                <div className="mt-1 space-y-1">
                  {editing.conditions.map((c) => (
                    <div key={c.id} className="text-[12px] font-mono text-[var(--text-primary)]">
                      {c.fieldKey || '?'} {c.op} {c.value || ''}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="flex justify-center text-[var(--text-faint)] text-[12px]">↓</div>
            <div className="space-y-2">
              <div className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                Action Pipeline ({editing.actions.length})
              </div>
              {renderFlowActions(editing.actions)}
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => openDryRun(editing)}
                className="h-9 px-3 rounded-lg border border-[var(--border-default)] text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FlaskConical className="w-3.5 h-3.5" /> Test / Dry Run
              </button>
              <button
                type="button"
                onClick={saveDraft}
                className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-semibold cursor-pointer"
              >
                {isNew ? 'Create Automation' : 'Save Changes'}
              </button>
            </div>
          </div>
        ) : (
        <div className="divide-y divide-[var(--border-subtle)]">
          {STEPS.map((s) => {
            const active = step === s.num;
            const completed = step > s.num;
            return (
              <div
                key={s.num}
                className={active ? 'bg-[var(--bg-surface)]' : 'bg-[var(--bg-canvas)]/45'}
              >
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
                    {/* STEP 1: SCOPE, TRIGGER, INPUTS & OUTPUTS */}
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
                                    const nextTrigger = compatible.some(
                                      (t) => t.type === editing.trigger
                                    )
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

                        <div className="flex flex-wrap gap-3">
                          {selectedTriggerMeta?.needsWeeklyDay && (
                            <div>
                              <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                                Day of week
                              </label>
                              <select
                                value={editing.weeklyDay ?? 1}
                                onChange={(e) =>
                                  updateDraft({ weeklyDay: Number(e.target.value) })
                                }
                                className={`${SELECT_CLS} min-w-[150px]`}
                              >
                                {DAYS_OF_WEEK.map((d, i) => (
                                  <option key={d} value={i}>
                                    {d}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}

                          {selectedTriggerMeta?.needsTime && (
                            <div>
                              <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                                Check time
                              </label>
                              <input
                                type="time"
                                value={editing.dailyTime || '09:00'}
                                onChange={(e) => updateDraft({ dailyTime: e.target.value })}
                                className={`${INPUT_CLS} max-w-[160px] font-mono`}
                              />
                            </div>
                          )}

                          {selectedTriggerMeta?.needsInterval && (
                            <div>
                              <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                                Interval (minutes)
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={10080}
                                value={editing.intervalMinutes ?? 60}
                                onChange={(e) =>
                                  updateDraft({
                                    intervalMinutes: Math.max(1, Number(e.target.value) || 1),
                                  })
                                }
                                className={`${INPUT_CLS} max-w-[160px] font-mono`}
                              />
                            </div>
                          )}
                        </div>

                        {/* Macro Inputs / Outputs */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                                Inputs (optional parameters)
                              </span>
                              <button
                                type="button"
                                onClick={addInputDef}
                                className="h-7 px-2 rounded-md border border-[var(--border-default)] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer hover:bg-[var(--bg-hover)]"
                              >
                                <Plus className="w-3 h-3" /> Add
                              </button>
                            </div>
                            {(editing.inputs || []).length === 0 ? (
                              <p className="text-[11px] text-[var(--text-faint)]">
                                Define inputs to prompt users when running manually.
                              </p>
                            ) : (
                              <div className="space-y-1.5">
                                {(editing.inputs || []).map((inp) => (
                                  <div key={inp.id} className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      value={inp.name}
                                      onChange={(e) =>
                                        updateDraft({
                                          inputs: (editing.inputs || []).map((x) =>
                                            x.id === inp.id
                                              ? {
                                                  ...x,
                                                  name: e.target.value.replace(/\s+/g, '_'),
                                                  label: e.target.value,
                                                }
                                              : x
                                          ),
                                        })
                                      }
                                      placeholder="name"
                                      className="h-8 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] text-[11.5px] font-mono w-24"
                                    />
                                    <select
                                      value={inp.dataType}
                                      onChange={(e) =>
                                        updateDraft({
                                          inputs: (editing.inputs || []).map((x) =>
                                            x.id === inp.id
                                              ? {
                                                  ...x,
                                                  dataType: e.target.value as AutomationDataType,
                                                }
                                              : x
                                          ),
                                        })
                                      }
                                      className="h-8 px-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] text-[11.5px]"
                                    >
                                      {AUTOMATION_DATA_TYPES.map((dt) => (
                                        <option key={dt.type} value={dt.type}>
                                          {dt.type}
                                        </option>
                                      ))}
                                    </select>
                                    <input
                                      type="text"
                                      value={inp.defaultValue || ''}
                                      onChange={(e) =>
                                        updateDraft({
                                          inputs: (editing.inputs || []).map((x) =>
                                            x.id === inp.id
                                              ? { ...x, defaultValue: e.target.value }
                                              : x
                                          ),
                                        })
                                      }
                                      placeholder="default"
                                      className="h-8 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] text-[11.5px] flex-1 min-w-0"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateDraft({
                                          inputs: (editing.inputs || []).filter(
                                            (x) => x.id !== inp.id
                                          ),
                                        })
                                      }
                                      className="p-1 text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                                Outputs (reusable return values)
                              </span>
                              <button
                                type="button"
                                onClick={addOutputDef}
                                className="h-7 px-2 rounded-md border border-[var(--border-default)] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer hover:bg-[var(--bg-hover)]"
                              >
                                <Plus className="w-3 h-3" /> Add
                              </button>
                            </div>
                            {(editing.outputs || []).length === 0 ? (
                              <p className="text-[11px] text-[var(--text-faint)]">
                                Declare outputs returned by Return Output steps.
                              </p>
                            ) : (
                              <div className="space-y-1.5">
                                {(editing.outputs || []).map((out) => (
                                  <div key={out.id} className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      value={out.name}
                                      onChange={(e) =>
                                        updateDraft({
                                          outputs: (editing.outputs || []).map((x) =>
                                            x.id === out.id
                                              ? {
                                                  ...x,
                                                  name: e.target.value.replace(/\s+/g, '_'),
                                                  label: e.target.value,
                                                }
                                              : x
                                          ),
                                        })
                                      }
                                      placeholder="output_key"
                                      className="h-8 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] text-[11.5px] font-mono flex-1 min-w-0"
                                    />
                                    <select
                                      value={out.dataType}
                                      onChange={(e) =>
                                        updateDraft({
                                          outputs: (editing.outputs || []).map((x) =>
                                            x.id === out.id
                                              ? {
                                                  ...x,
                                                  dataType: e.target.value as AutomationDataType,
                                                }
                                              : x
                                          ),
                                        })
                                      }
                                      className="h-8 px-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] text-[11.5px]"
                                    >
                                      {AUTOMATION_DATA_TYPES.map((dt) => (
                                        <option key={dt.type} value={dt.type}>
                                          {dt.type}
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateDraft({
                                          outputs: (editing.outputs || []).filter(
                                            (x) => x.id !== out.id
                                          ),
                                        })
                                      }
                                      className="p-1 text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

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
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[12.5px] text-[var(--text-muted)]">
                            Chain steps with <code className="font-mono text-[11.5px]">{'{field}'}</code>,{' '}
                            <code className="font-mono text-[11.5px]">{'{var}'}</code>,{' '}
                            <code className="font-mono text-[11.5px]">{'{today}'}</code>,{' '}
                            <code className="font-mono text-[11.5px]">{'{now}'}</code>, and safe expressions.
                          </p>
                          <button
                            type="button"
                            onClick={() => setShowExprHelp((v) => !v)}
                            className="h-7 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[11.5px] font-medium text-[var(--text-secondary)] inline-flex items-center gap-1 cursor-pointer hover:bg-[var(--bg-hover)]"
                          >
                            <HelpCircle className="w-3.5 h-3.5" />
                            Methods &amp; Syntax
                          </button>
                        </div>

                        {showExprHelp && (
                          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3 space-y-1 text-[11.5px] font-mono text-[var(--text-secondary)]">
                            {EXPRESSION_HELP_ITEMS.map((line) => (
                              <div key={line}>{line}</div>
                            ))}
                          </div>
                        )}

                        <div className="space-y-3">
                          {editing.actions.map((act, idx) => (
                            <ActionStepEditor
                              key={act.id}
                              act={act}
                              idx={idx}
                              canRemove={editing.actions.length > 1}
                              onChange={(patch) => updateAction(act.id, patch)}
                              onRemove={() =>
                                updateDraft({
                                  actions: editing.actions.filter((a) => a.id !== act.id),
                                })
                              }
                              activeLibFields={activeLibFields}
                              libraries={libraries}
                              automations={automations}
                              editingId={editing.id}
                              defaultLibraryId={editing.libraryId}
                            />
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
                            {selectedTriggerMeta?.needsWeeklyDay
                              ? ` on ${DAYS_OF_WEEK[editing.weeklyDay ?? 1]}`
                              : ''}
                            {selectedTriggerMeta?.needsTime && editing.dailyTime
                              ? ` at ${editing.dailyTime}`
                              : ''}
                            {selectedTriggerMeta?.needsInterval && editing.intervalMinutes
                              ? ` every ${editing.intervalMinutes} min`
                              : ''}
                          </div>
                          <div>
                            <strong>Inputs / Outputs:</strong> {(editing.inputs || []).length} in ·{' '}
                            {(editing.outputs || []).length} out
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
        )}
        {renderDryRunModal()}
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
              Automate branching, loops, math/date expressions, waits, Email/SMS alerts, device notifications &amp; REST APIs.
            </p>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto">
            <button
              type="button"
              onClick={() => setShowRecipes((v) => !v)}
              className={`h-9 px-3 rounded-lg border text-[12.5px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                showRecipes
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Recipes
            </button>
            <button
              type="button"
              onClick={() => setShowLogs((v) => !v)}
              className={`h-9 px-3 rounded-lg border text-[12.5px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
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
              className="h-9 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" /> New Automation
            </button>
          </div>
        </div>

        {showRecipes && (
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)]/70 p-3.5 space-y-2.5">
            <div className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
              One-Click Starter Recipes
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {AUTOMATION_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setShowRecipes(false);
                    startFromPreset(p.id);
                  }}
                  className="p-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--accent)] text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--text-primary)]">
                    <Sparkles className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                    <span className="truncate">{p.name}</span>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] mt-1 line-clamp-2">
                    {p.description}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}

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
                      {(auto.inputs || []).length > 0 ? ` · ${(auto.inputs || []).length} input(s)` : ''}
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
                      onClick={() => openDryRun(auto)}
                      title="Test / Dry run (no changes saved)"
                      className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[11.5px] font-medium text-[var(--text-secondary)] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <FlaskConical className="w-3 h-3" /> Test
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerRun(auto)}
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
            <div className="divide-y divide-[var(--border-subtle)] max-h-[320px] overflow-y-auto">
              {logs.map((entry) => {
                const expanded = expandedLogIds.has(entry.id);
                const hasTrace = Boolean(entry.steps && entry.steps.length > 0);
                return (
                  <div key={entry.id} className="px-4 py-2.5 space-y-1.5 text-[12px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {entry.automationName}
                        </span>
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
                        {entry.dryRun && (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] text-[9.5px] font-bold uppercase">
                            Dry run
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-[10.5px] text-[var(--text-faint)] shrink-0">
                        {new Date(entry.at).toLocaleString()}
                      </span>
                    </div>
                    <div className="text-[11.5px] text-[var(--text-muted)] break-words">
                      {entry.summary}
                    </div>
                    {hasTrace && (
                      <button
                        type="button"
                        onClick={() => toggleLogExpanded(entry.id)}
                        className="text-[11px] font-medium text-[var(--accent)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        {expanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                        {expanded ? 'Hide' : 'Show'} step trace ({entry.steps!.length})
                      </button>
                    )}
                    {expanded && hasTrace && (
                      <div className="space-y-1 pl-2 border-l-2 border-[var(--border-default)]">
                        {entry.steps!.map((st, idx) => (
                          <div
                            key={st.id || idx}
                            className="text-[11px] flex items-start justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <span className="font-mono text-[10px] uppercase text-[var(--text-faint)] mr-1">
                                [{st.phase}]
                              </span>
                              <span className="font-medium text-[var(--text-primary)]">{st.label}</span>
                              {st.attempts && st.attempts > 1 && (
                                <span className="text-[10px] text-[var(--text-faint)] font-mono ml-1">
                                  ({st.attempts}×)
                                </span>
                              )}
                              {st.detail && (
                                <div className="text-[10.5px] text-[var(--text-muted)]">{st.detail}</div>
                              )}
                            </div>
                            <span
                              className={`text-[9.5px] font-bold uppercase shrink-0 ${
                                st.status === 'error'
                                  ? 'text-[var(--danger)]'
                                  : st.status === 'skipped'
                                    ? 'text-[var(--text-faint)]'
                                    : 'text-[var(--success)]'
                              }`}
                            >
                              {st.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                    {entry.outputs && Object.keys(entry.outputs).length > 0 && (
                      <pre className="p-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[10.5px] font-mono text-[var(--text-secondary)] overflow-x-auto">
                        {JSON.stringify(entry.outputs, null, 2)}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Run Inputs Modal */}
      {runModalAuto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
          onClick={() => setRunModalAuto(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-[15px] font-bold text-[var(--text-primary)]">
                Run: {runModalAuto.name}
              </h4>
              <button
                type="button"
                onClick={() => setRunModalAuto(null)}
                className="p-1 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              {(runModalAuto.inputs || []).map((inp) => (
                <div key={inp.id}>
                  <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                    {inp.label || inp.name}{' '}
                    <span className="font-mono text-[10.5px] text-[var(--text-faint)]">
                      ({inp.dataType})
                    </span>
                  </label>
                  <input
                    type={inp.dataType === 'number' || inp.dataType === 'integer' ? 'number' : inp.dataType === 'date' ? 'date' : 'text'}
                    value={runInputValues[inp.name] ?? ''}
                    onChange={(e) =>
                      setRunInputValues((prev) => ({ ...prev, [inp.name]: e.target.value }))
                    }
                    className={INPUT_CLS}
                  />
                </div>
              ))}
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRunModalAuto(null)}
                className="h-9 px-3 rounded-lg border border-[var(--border-default)] text-[13px] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = runModalAuto.id;
                  const payload = { ...runInputValues };
                  setRunModalAuto(null);
                  onRunAutomationNow(id, payload);
                }}
                className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" /> Run Macro
              </button>
            </div>
          </div>
        </div>
      )}
      {renderDryRunModal()}
    </div>
  );
}
