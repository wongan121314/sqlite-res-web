/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  BellOff,
  Check,
  CheckCircle2,
  Download,
  FileCode2,
  FileJson,
  FolderOpen,
  Play,
  Plus,
  RotateCcw,
  Search,
  Star,
  StepForward,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { LibraryDef, RecordRow } from '../../types/database';
import { summarizeRecordTitle } from '../../types/database';
import {
  BLOCK_CATALOG,
  BLOCK_META_MAP,
  CATEGORY_THEMES,
  FLOW_CATEGORIES,
  FlowBlock,
  FlowBlockType,
  FlowCategory,
  FlowNoteColor,
  FlowWorkflow,
  buildStarterTemplates,
  fkUid,
  getTriggerPayloadVars,
} from './types';
import { BlockIcon } from './BlockIcon';
import {
  PendingConfirmPrompt,
  PendingInputPrompt,
  RunResult,
  RunnerState,
  createRunner,
  evalCondition,
  runUntilPauseOrEnd,
  stepRunnerOnce,
  submitRunnerConfirm,
  submitRunnerInput,
} from './evaluator';
import {
  NotifPermissionState,
  dispatchWorkflowNotification,
  getNotificationPermission,
  requestBrowserNotificationPermission,
} from './notifications';
import type { BlockValidationIssue } from './validation';
import { VaultSecret, appendRunLog } from './storage';
import {
  LiveFlowCallbacks,
  NotificationTarget,
  buildVarsFromRecord,
  executeFlowWorkflowLive,
} from './liveRuntime';

/* -------------------------------------------------------------------------- */
/* QuickInsertSheet — Bottom sheet on mobile, centered modal on sm+           */
/* -------------------------------------------------------------------------- */
export function QuickInsertSheet({
  isDark,
  onClose,
  onPick,
}: {
  isDark: boolean;
  onClose: () => void;
  onPick: (type: FlowBlockType) => void;
}) {
  const [category, setCategory] = useState<FlowCategory>('actions');
  const [search, setSearch] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => inputRef.current?.focus(), 60);
    return () => window.clearTimeout(t);
  }, []);

  const categoryCounts = useMemo(() => {
    const counts: Record<FlowCategory, number> = { actions: 0, logic: 0, data: 0, tools: 0 };
    BLOCK_CATALOG.forEach((m) => {
      counts[m.category] += 1;
    });
    return counts;
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q) {
      if (q === 'branching') return BLOCK_CATALOG.filter((m) => m.branching);
      return BLOCK_CATALOG.filter(
        (m) =>
          m.label.toLowerCase().includes(q) ||
          m.description.toLowerCase().includes(q) ||
          m.category.toLowerCase().includes(q) ||
          m.type.toLowerCase().includes(q)
      );
    }
    return BLOCK_CATALOG.filter((m) => m.category === category);
  }, [category, search]);

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add workflow block"
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-lg max-h-[85vh] rounded-t-2xl sm:rounded-2xl border shadow-2xl flex flex-col overflow-hidden ${
          isDark
            ? 'bg-slate-900 border-slate-700 text-slate-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div className="sm:hidden flex justify-center pt-2 pb-1">
          <div className={`w-10 h-1 rounded-full ${isDark ? 'bg-slate-700' : 'bg-slate-300'}`} />
        </div>

        <div className={`px-4 pt-3 pb-2.5 border-b flex items-center justify-between gap-2 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
          <div>
            <h3 className="text-[15px] font-bold">Add Block</h3>
            <p className={`text-[11.5px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Tap any block to insert right at this slot
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`w-10 h-10 rounded-xl flex items-center justify-center cursor-pointer ${
              isDark ? 'hover:bg-slate-800 text-slate-400' : 'hover:bg-slate-100 text-slate-500'
            }`}
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search */}
        <div className="px-4 pt-3 pb-2 space-y-2.5 shrink-0">
          <div className="relative">
            <Search className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${isDark ? 'text-slate-500' : 'text-slate-400'}`} />
            <input
              ref={inputRef}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search all ${BLOCK_CATALOG.length} blocks (e.g. loop, math, regex, confirm)...`}
              className={`w-full h-11 pl-9 pr-3 rounded-xl border text-[13.5px] outline-none focus:ring-2 focus:ring-blue-500/40 ${
                isDark
                  ? 'bg-slate-800 border-slate-700 text-slate-100 placeholder:text-slate-500'
                  : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'
              }`}
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {['branching', 'loop', 'string', 'int', 'date', 'list', 'json', 'convert', 'boolean', 'validate'].map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => setSearch(search.toLowerCase() === chip ? '' : chip)}
                className={`h-7 px-2.5 rounded-lg border text-[11px] font-semibold capitalize shrink-0 cursor-pointer ${
                  search.toLowerCase() === chip
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : isDark
                      ? 'border-slate-700 bg-slate-800/70 text-slate-300 hover:bg-slate-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                }`}
              >
                {chip}
              </button>
            ))}
          </div>

          {!search.trim() && (
            <div className="grid grid-cols-4 gap-1.5">
              {FLOW_CATEGORIES.map((cat) => {
                const th = CATEGORY_THEMES[cat];
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`h-10 rounded-xl border text-[11.5px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? th.tabActive
                        : isDark
                          ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {th.label} <span className="opacity-75 font-mono text-[10.5px]">{categoryCounts[cat]}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Block list */}
        <div className="px-4 pb-5 pt-1 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2">
          {filtered.length === 0 ? (
            <div className={`col-span-full py-8 text-center text-[13px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              No blocks match “{search}”
            </div>
          ) : (
            filtered.map((meta) => {
              const th = CATEGORY_THEMES[meta.category];
              return (
                <button
                  key={meta.type}
                  type="button"
                  onClick={() => onPick(meta.type)}
                  style={{
                    borderColor: isDark ? th.borderDark : th.borderLight,
                    backgroundColor: isDark ? th.tintBgDark : th.tintBgLight,
                  }}
                  className="min-h-[54px] p-2.5 rounded-xl border-2 text-left flex items-center gap-2.5 transition-transform active:scale-[0.98] cursor-pointer"
                >
                  <span
                    style={{ backgroundColor: th.iconBg }}
                    className="w-9 h-9 rounded-lg text-white flex items-center justify-center shrink-0"
                  >
                    <BlockIcon type={meta.type} className="w-4 h-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-bold leading-tight truncate">{meta.label}</div>
                    <div className={`text-[11px] leading-snug line-clamp-1 mt-0.5 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                      {meta.description}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* NodeInspectorSheet — Always a dialog (bottom sheet mobile, modal sm+)      */
/* -------------------------------------------------------------------------- */
const OP_OPTIONS = [
  ['==', '== equals'],
  ['!=', '!= not equal'],
  ['>', '> greater'],
  ['>=', '>= greater or equal'],
  ['<', '< less'],
  ['<=', '<= less or equal'],
  ['contains', 'contains'],
  ['not_contains', 'does not contain'],
  ['starts_with', 'starts with'],
  ['ends_with', 'ends with'],
  ['matches_regex', 'matches regex'],
  ['in_list', 'is in list (a, b)'],
  ['not_in_list', 'not in list (a, b)'],
  ['empty', 'is empty'],
  ['not_empty', 'is not empty'],
  ['is_true', 'is true'],
  ['is_false', 'is false'],
  ['is_number', 'is number'],
];

const CONFIG_LABELS: Record<string, string> = {
  title: 'Title',
  message: 'Message',
  screen: 'Screen / View Name',
  params: 'Params (optional)',
  method: 'HTTP Method',
  url: 'URL',
  body: 'Request Body (optional)',
  saveAs: 'Save result as variable',
  text: 'Text',
  event: 'Event Name',
  eventName: 'Event Name to Emit',
  payload: 'Event Payload',
  detail: 'Detail',
  duration: 'Duration',
  unit: 'Unit',
  left: 'Left value',
  op: 'Operator',
  right: 'Right value',
  left2: 'Second left value',
  op2: 'Second operator',
  right2: 'Second right value',
  logicOp: 'Combine with',
  value: 'Value',
  extra: 'Extra parameter (decimals / min,max / min len)',
  count: 'Repeat count (max 25)',
  maxIter: 'Max iterations (safety cap, max 25)',
  indexVar: 'Loop index variable',
  itemVar: 'Current item variable',
  errorVar: 'Save error message as',
  loopAction: 'Loop control action',
  resultName: 'Return variable name',
  reason: 'Stop reason',
  prompt: 'Prompt shown to user',
  varName: 'Variable name',
  inputType: 'Input type',
  defaultValue: 'Default value',
  mode: 'Transform mode',
  mathFn: 'Math function',
  textFn: 'String method',
  intFn: 'Number / Int method',
  listFn: 'List / Array method',
  jsonFn: 'JSON / Object method',
  boolFn: 'Boolean method',
  convertTo: 'Convert / Cast to',
  arg1: 'Argument 1 (search / sep / start / path / min / format)',
  arg2: 'Argument 2 (replace / end / value / max / decimals)',
  listVar: 'List variable or comma-separated values',
  item: 'Item to append',
  template: 'JSON template',
  pattern: 'Regex pattern',
  dateValue: 'Base date (blank = today)',
  amount: 'Amount / Format / 2nd date (for diff)',
  dateUnit: 'Date / Time method',
  source: 'JSON object or key=value pairs',
  key: 'Lookup key',
  fallback: 'Fallback value if missing',
  prefix: 'ID prefix',
  format: 'Format',
  min: 'Min',
  max: 'Max',
  encodeMode: 'Encode / Decode mode',
  validateKind: 'Validation rule',
  libraryId: 'Target library',
  libraryName: 'Library name (auto)',
  recordId: 'Record ID (blank = trigger record)',
  fieldKey: 'Field key',
  fieldLabel: 'Field label (auto)',
  fieldValues: 'Field values (JSON or key=value lines)',
  firstIdVar: 'Save first matching record ID as',
  targetWorkflowId: 'Sub-workflow to call',
  targetWorkflowName: 'Sub-workflow name (auto)',
  passInput: 'Input value passed as {{input}}',
  headers: 'Headers (JSON or Key=Value lines)',
  timeoutSec: 'Timeout (seconds)',
  retries: 'Retries on 5xx / network error (0–3)',
  authSecret: 'Auth Vault Bearer token (optional)',
  targetLibraryId: 'Open library on click (optional)',
  targetRecordId: 'Open record ID on click (optional)',
  targetScreen: 'Open screen on click (optional)',
};

const NOTE_COLOR_SWATCHES: { id: FlowNoteColor; cls: string; label: string }[] = [
  { id: 'amber', cls: 'bg-amber-400', label: 'Amber' },
  { id: 'blue', cls: 'bg-blue-500', label: 'Blue' },
  { id: 'emerald', cls: 'bg-emerald-500', label: 'Green' },
  { id: 'rose', cls: 'bg-rose-500', label: 'Rose' },
  { id: 'violet', cls: 'bg-violet-500', label: 'Violet' },
];

export function NodeInspectorSheet({
  block,
  upstreamVars,
  isDark,
  libraries = [],
  allWorkflows = [],
  vaultSecrets = [],
  validationIssues = [],
  onClose,
  onSave,
  onDelete,
}: {
  block: FlowBlock;
  upstreamVars: string[];
  isDark: boolean;
  libraries?: LibraryDef[];
  allWorkflows?: FlowWorkflow[];
  vaultSecrets?: VaultSecret[];
  validationIssues?: BlockValidationIssue[];
  onClose: () => void;
  onSave: (updated: FlowBlock) => void;
  onDelete: (id: string) => void;
}) {
  const meta = BLOCK_META_MAP[block.type];
  const th = CATEGORY_THEMES[meta.category];
  const [label, setLabel] = useState(block.label);
  const [muted, setMuted] = useState(Boolean(block.muted));
  const [note, setNote] = useState(block.note || '');
  const [noteColor, setNoteColor] = useState<FlowNoteColor>(block.noteColor || 'amber');
  const [config, setConfig] = useState<Record<string, string>>({ ...meta.defaultConfig, ...block.config });
  const [branches, setBranches] = useState(block.branches ? block.branches.map((b) => ({ ...b })) : []);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const setField = (key: string, val: string) => {
    setConfig((prev) => ({ ...prev, [key]: val }));
  };

  const insertVarChip = (key: string, varName: string) => {
    setConfig((prev) => ({
      ...prev,
      [key]: `${prev[key] || ''}{{${varName}}}`,
    }));
  };

  const inputCls = `w-full h-11 px-3 rounded-xl border text-[13px] font-mono outline-none focus:ring-2 focus:ring-blue-500/40 ${
    isDark
      ? 'bg-slate-800 border-slate-700 text-slate-100 placeholder:text-slate-500'
      : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'
  }`;

  const configKeys = Object.keys({ ...meta.defaultConfig, ...config });

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Edit ${block.label}`}
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-lg max-h-[88vh] rounded-t-2xl sm:rounded-2xl border shadow-2xl flex flex-col overflow-hidden ${
          isDark
            ? 'bg-slate-900 border-slate-700 text-slate-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div className="sm:hidden flex justify-center pt-2 pb-1">
          <div className={`w-10 h-1 rounded-full ${isDark ? 'bg-slate-700' : 'bg-slate-300'}`} />
        </div>

        {/* Colored header */}
        <div
          style={{
            backgroundColor: isDark ? th.tintBgDark : th.tintBgLight,
            borderBottomColor: isDark ? th.borderDark : th.borderLight,
          }}
          className="px-4 py-3 border-b-2 flex items-center justify-between gap-2 shrink-0"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              style={{ backgroundColor: th.iconBg }}
              className="w-9 h-9 rounded-lg text-white flex items-center justify-center shrink-0"
            >
              <BlockIcon type={block.type} className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-[14.5px] font-bold truncate">{meta.label}</div>
              <div
                style={{ color: isDark ? th.badgeTextDark : th.badgeTextLight }}
                className="text-[11px] font-semibold uppercase tracking-wider"
              >
                {th.label} block
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`w-10 h-10 rounded-xl flex items-center justify-center cursor-pointer ${
              isDark ? 'hover:bg-slate-800/70 text-slate-300' : 'hover:bg-white/70 text-slate-600'
            }`}
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Fields */}
        <div className="p-4 overflow-y-auto space-y-4 flex-1">
          {/* Validation warnings callout */}
          {validationIssues.length > 0 && (
            <div className="space-y-1.5">
              {validationIssues.map((iss, idx) => (
                <div
                  key={idx}
                  className={`px-3 py-2 rounded-xl border text-[12px] flex items-start gap-2 ${
                    iss.severity === 'error'
                      ? isDark
                        ? 'bg-red-950/40 border-red-800 text-red-200'
                        : 'bg-red-50 border-red-200 text-red-800'
                      : isDark
                        ? 'bg-amber-950/40 border-amber-700 text-amber-200'
                        : 'bg-amber-50 border-amber-300 text-amber-900'
                  }`}
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{iss.message}</span>
                </div>
              ))}
            </div>
          )}

          {/* Block Label + Mute toggle */}
          <div className="flex items-end gap-2">
            <div className="flex-1 min-w-0">
              <label className={`block text-[11.5px] font-semibold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                Block label
              </label>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className={`w-full h-11 px-3 rounded-xl border text-[13.5px] font-semibold outline-none focus:ring-2 focus:ring-blue-500/40 ${
                  isDark
                    ? 'bg-slate-800 border-slate-700 text-slate-100'
                    : 'bg-slate-50 border-slate-200 text-slate-900'
                }`}
              />
            </div>
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              className={`h-11 px-3 rounded-xl border text-[12px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
                muted
                  ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-300'
                  : isDark
                    ? 'border-slate-700 bg-slate-800 text-slate-300'
                    : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              {muted ? 'Muted' : 'Active'}
            </button>
          </div>

          {/* Dynamic config fields */}
          {configKeys.map((key) => {
            const val = config[key] ?? '';
            const labelText = CONFIG_LABELS[key] || key;
            const isOp =
              (key === 'op' &&
                ['if_else', 'compare', 'while_loop', 'multi_condition', 'db_find_records'].includes(block.type)) ||
              (key === 'op2' && block.type === 'multi_condition');
            const isLogicOp = key === 'logicOp' && block.type === 'multi_condition';
            const isLoopAction = key === 'loopAction' && block.type === 'break_continue';
            const isMathOp = key === 'op' && block.type === 'math_calc';
            const isMathFn = key === 'mathFn' && block.type === 'advanced_math';
            const isTextFn = key === 'textFn' && block.type === 'string_ops';
            const isIntFn = key === 'intFn' && block.type === 'int_ops';
            const isListFn = key === 'listFn' && block.type === 'list_ops';
            const isJsonFn = key === 'jsonFn' && block.type === 'json_ops';
            const isBoolFn = key === 'boolFn' && block.type === 'boolean_ops';
            const isConvertTo = key === 'convertTo' && block.type === 'type_convert';
            const isDateUnit = key === 'dateUnit' && block.type === 'date_calc';
            const isEncodeMode = key === 'encodeMode' && block.type === 'hash_encode';
            const isValidateKind = key === 'validateKind' && block.type === 'validate_value';
            const isMethod = key === 'method' && block.type === 'http_request';
            const isUnit = key === 'unit' && block.type === 'delay';
            const isFormat = key === 'format' && block.type === 'timestamp';
            const isMode = key === 'mode' && block.type === 'format_text';
            const isInputType = key === 'inputType' && block.type === 'user_input';
            const isLibraryPicker =
              (key === 'libraryId' || key === 'targetLibraryId') && libraries.length > 0;
            const selectedLib = libraries.find((l) => l.id === (config.libraryId || config.targetLibraryId));
            const isFieldPicker =
              key === 'fieldKey' && selectedLib && selectedLib.fields.length > 0;
            const isWorkflowPicker = key === 'targetWorkflowId' && block.type === 'call_workflow';
            const isAuthSecretPicker = key === 'authSecret' && block.type === 'http_request';
            const isSelect =
              isOp ||
              isLogicOp ||
              isLoopAction ||
              isMathOp ||
              isMathFn ||
              isTextFn ||
              isIntFn ||
              isListFn ||
              isJsonFn ||
              isBoolFn ||
              isConvertTo ||
              isDateUnit ||
              isEncodeMode ||
              isValidateKind ||
              isMethod ||
              isUnit ||
              isFormat ||
              isMode ||
              isInputType ||
              isLibraryPicker ||
              isFieldPicker ||
              isWorkflowPicker ||
              isAuthSecretPicker;
            const showVarChips =
              upstreamVars.length > 0 &&
              !isSelect &&
              !['varName', 'saveAs', 'indexVar', 'itemVar', 'errorVar', 'resultName', 'firstIdVar', 'libraryName', 'fieldLabel', 'targetWorkflowName'].includes(key);

            return (
              <div key={key} className="space-y-1.5">
                <label className={`block text-[11.5px] font-semibold ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                  {labelText}
                </label>
                {showVarChips && (
                  <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto">
                    {upstreamVars.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => insertVarChip(key, v)}
                        className={`h-7 px-2 rounded-lg border text-[11px] font-mono font-semibold cursor-pointer ${
                          isDark
                            ? 'border-emerald-700 bg-emerald-950/60 text-emerald-300 hover:bg-emerald-900/70'
                            : 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        }`}
                      >
                        + {`{{${v}}}`}
                      </button>
                    ))}
                  </div>
                )}
                {isLibraryPicker ? (
                  <select
                    value={val}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const lib = libraries.find((l) => l.id === nextId);
                      setConfig((prev) => ({
                        ...prev,
                        [key]: nextId,
                        ...(key === 'libraryId' ? { libraryName: lib?.name || '' } : {}),
                      }));
                    }}
                    className={inputCls}
                  >
                    <option value="">— Select library —</option>
                    {libraries.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                ) : isFieldPicker && selectedLib ? (
                  <select
                    value={val}
                    onChange={(e) => {
                      const fk = e.target.value;
                      const field = selectedLib.fields.find((f) => f.key === fk);
                      setConfig((prev) => ({
                        ...prev,
                        fieldKey: fk,
                        fieldLabel: field?.label || fk,
                      }));
                    }}
                    className={inputCls}
                  >
                    <option value="">— Select field —</option>
                    {selectedLib.fields.map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label} ({f.key})
                      </option>
                    ))}
                  </select>
                ) : isWorkflowPicker ? (
                  <select
                    value={val}
                    onChange={(e) => {
                      const wid = e.target.value;
                      const wf = allWorkflows.find((w) => w.id === wid);
                      setConfig((prev) => ({
                        ...prev,
                        targetWorkflowId: wid,
                        targetWorkflowName: wf?.name || '',
                      }));
                    }}
                    className={inputCls}
                  >
                    <option value="">— Choose workflow —</option>
                    {allWorkflows.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                ) : isAuthSecretPicker ? (
                  <select value={val} onChange={(e) => setField(key, e.target.value)} className={inputCls}>
                    <option value="">— None —</option>
                    {vaultSecrets.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name} (Bearer token)
                      </option>
                    ))}
                  </select>
                ) : isOp ? (
                  <select value={val} onChange={(e) => setField(key, e.target.value)} className={inputCls}>
                    {OP_OPTIONS.map(([v, txt]) => (
                      <option key={v} value={v}>
                        {txt}
                      </option>
                    ))}
                  </select>
                ) : isLogicOp ? (
                  <select value={val} onChange={(e) => setField(key, e.target.value)} className={inputCls}>
                    <option value="AND">AND (both must be true)</option>
                    <option value="OR">OR (either can be true)</option>
                    <option value="XOR">XOR (only one true)</option>
                  </select>
                ) : isLoopAction ? (
                  <select value={val} onChange={(e) => setField(key, e.target.value)} className={inputCls}>
                    <option value="break">Break (exit loop immediately)</option>
                    <option value="continue">Continue (skip to next iteration)</option>
                  </select>
                ) : isMathOp ? (
                  <select value={val} onChange={(e) => setField(key, e.target.value)} className={inputCls}>
                    <option value="+">+ Add</option>
                    <option value="-">− Subtract</option>
                    <option value="*">× Multiply</option>
                    <option value="/">÷ Divide</option>
                    <option value="%">% Modulo</option>
                    <option value="^">^ Power</option>
                  </select>
                ) : isMathFn ? (
                  <select value={val} onChange={(e) => setField(key, e.target.value)} className={inputCls}>
                    <option value="round">Round (extra = decimals)</option>
                    <option value="floor">Floor (round down)</option>
                    <option value="ceil">Ceil (round up)</option>
                    <option value="abs">Absolute value</option>
                    <option value="sqrt">Square root</option>
                    <option value="min">Min (list or extra)</option>
                    <option value="max">Max (list or extra)</option>
                    <option value="avg">Average (comma-separated)</option>
                    <option value="clamp">Clamp (extra = min,max)</option>
                  </select>
                ) : isTextFn ? (
                  <select value={val} onChange={(e) => setField(key, e.target.value)} className={inputCls}>
                    <optgroup label="Transform & Case">
                      <option value="upper">UPPERCASE</option>
                      <option value="lower">lowercase</option>
                      <option value="capitalize">Capitalize first letter</option>
                      <option value="title_case">Title Case</option>
                      <option value="camel_case">camelCase</option>
                      <option value="snake_case">snake_case</option>
                      <option value="kebab_case">kebab-case</option>
                      <option value="slugify">Slugify (url-safe)</option>
                      <option value="initials">Initials (e.g. JD)</option>
                      <option value="reverse">Reverse characters</option>
                    </optgroup>
                    <optgroup label="Edit & Clean">
                      <option value="replace">Replace all (arg1 → arg2)</option>
                      <option value="replace_first">Replace first (arg1 → arg2)</option>
                      <option value="replace_regex">Replace regex (arg1 → arg2)</option>
                      <option value="trim">Trim both ends</option>
                      <option value="trim_start">Trim start</option>
                      <option value="trim_end">Trim end</option>
                      <option value="remove_digits">Remove digits</option>
                      <option value="only_digits">Keep digits only</option>
                      <option value="only_letters">Keep letters only</option>
                      <option value="strip_html">Strip HTML tags</option>
                    </optgroup>
                    <optgroup label="Slice, Split & Pad">
                      <option value="slice">Slice (arg1=start, arg2=end)</option>
                      <option value="truncate">Truncate (arg1=len, arg2=suffix)</option>
                      <option value="split_pick">Split &amp; Pick (arg1=sep, arg2=idx)</option>
                      <option value="split_list">Split to List (arg1=sep)</option>
                      <option value="concat">Concat (text + arg1 + arg2)</option>
                      <option value="pad_start">Pad Start (arg1=len, arg2=char)</option>
                      <option value="pad_end">Pad End (arg1=len, arg2=char)</option>
                      <option value="repeat">Repeat N times (arg1)</option>
                    </optgroup>
                    <optgroup label="Inspect">
                      <option value="length">Length (chars)</option>
                      <option value="word_count">Word count</option>
                      <option value="contains">Contains (arg1) → true/false</option>
                      <option value="starts_with">Starts with (arg1)</option>
                      <option value="ends_with">Ends with (arg1)</option>
                      <option value="index_of">Index of (arg1)</option>
                      <option value="last_index_of">Last index of (arg1)</option>
                      <option value="contains_count">Count occurrences (arg1)</option>
                      <option value="is_empty">Is empty</option>
                      <option value="is_blank">Is blank / whitespace</option>
                    </optgroup>
                  </select>
                ) : isIntFn ? (
                  <select value={val} onChange={(e) => setField(key, e.target.value)} className={inputCls}>
                    <optgroup label="Convert & Round">
                      <option value="to_int">To Integer (truncate)</option>
                      <option value="to_float">To Float (arg1 = decimals)</option>
                      <option value="round">Round (arg1 = decimals)</option>
                      <option value="floor">Floor (round down)</option>
                      <option value="ceil">Ceil (round up)</option>
                      <option value="abs">Absolute value</option>
                      <option value="sign">Sign (-1, 0, 1)</option>
                      <option value="clamp">Clamp (arg1=min, arg2=max)</option>
                    </optgroup>
                    <optgroup label="Arithmetic">
                      <option value="add">Add (+ arg1)</option>
                      <option value="sub">Subtract (− arg1)</option>
                      <option value="mul">Multiply (× arg1)</option>
                      <option value="div">Divide (÷ arg1)</option>
                      <option value="mod">Modulo (% arg1)</option>
                      <option value="pow">Power (^ arg1)</option>
                      <option value="sqrt">Square root</option>
                    </optgroup>
                    <optgroup label="Checks (true/false)">
                      <option value="is_even">Is even</option>
                      <option value="is_odd">Is odd</option>
                      <option value="is_positive">Is positive (&gt; 0)</option>
                      <option value="is_negative">Is negative (&lt; 0)</option>
                      <option value="is_integer">Is whole integer</option>
                      <option value="is_between">Is between (arg1, arg2)</option>
                    </optgroup>
                    <optgroup label="Format">
                      <option value="format_currency">Currency (arg1=symbol, arg2=dec)</option>
                      <option value="format_percent">Percent (arg1=decimals)</option>
                      <option value="format_fixed">Fixed decimals (arg1=dec)</option>
                      <option value="to_short">Short form (1.2K / 3.4M)</option>
                      <option value="to_ordinal">Ordinal (1st, 2nd, 3rd)</option>
                      <option value="to_roman">Roman numeral (XIV)</option>
                    </optgroup>
                  </select>
                ) : isListFn ? (
                  <select value={val} onChange={(e) => setField(key, e.target.value)} className={inputCls}>
                    <optgroup label="Inspect & Pick">
                      <option value="length">Length (item count)</option>
                      <option value="is_empty">Is empty</option>
                      <option value="first">First item</option>
                      <option value="last">Last item</option>
                      <option value="get_index">Get at index (arg1)</option>
                      <option value="contains">Contains item (arg1)</option>
                      <option value="index_of">Index of item (arg1)</option>
                      <option value="count_match">Count exact matches (arg1)</option>
                    </optgroup>
                    <optgroup label="Modify">
                      <option value="push">Push / add to end (arg1)</option>
                      <option value="unshift">Unshift / add to start (arg1)</option>
                      <option value="pop">Pop / remove last</option>
                      <option value="shift">Shift / remove first</option>
                      <option value="remove_item">Remove matching item (arg1)</option>
                      <option value="remove_index">Remove at index (arg1)</option>
                      <option value="replace_item">Replace item (arg1 → arg2)</option>
                      <option value="slice">Slice (arg1=start, arg2=end)</option>
                    </optgroup>
                    <optgroup label="Order & Filter">
                      <option value="sort_asc">Sort A → Z / 0 → 9</option>
                      <option value="sort_desc">Sort Z → A / 9 → 0</option>
                      <option value="unique">Unique (deduplicate)</option>
                      <option value="reverse">Reverse order</option>
                      <option value="shuffle">Shuffle randomly</option>
                      <option value="filter_contains">Filter contains (arg1)</option>
                      <option value="filter_not_empty">Filter non-empty</option>
                      <option value="filter_gt">Filter numbers &gt; arg1</option>
                      <option value="filter_lt">Filter numbers &lt; arg1</option>
                      <option value="join">Join (arg1 = separator)</option>
                    </optgroup>
                    <optgroup label="Numbers & JSON">
                      <option value="sum">Sum numbers</option>
                      <option value="avg">Average numbers</option>
                      <option value="min">Minimum number</option>
                      <option value="max">Maximum number</option>
                      <option value="median">Median number</option>
                      <option value="to_json">List → JSON array</option>
                      <option value="from_json">JSON array → List</option>
                    </optgroup>
                  </select>
                ) : isJsonFn ? (
                  <select value={val} onChange={(e) => setField(key, e.target.value)} className={inputCls}>
                    <option value="get_path">Get path (arg1=a.b, arg2=fallback)</option>
                    <option value="set_path">Set path (arg1=a.b, arg2=value)</option>
                    <option value="delete_key">Delete key (arg1)</option>
                    <option value="has_key">Has key (arg1) → true/false</option>
                    <option value="keys">Get all keys (list)</option>
                    <option value="values">Get all values (list)</option>
                    <option value="length">Key / item count</option>
                    <option value="merge">Merge with JSON (arg1)</option>
                    <option value="prettify">Prettify JSON</option>
                    <option value="minify">Minify JSON</option>
                    <option value="is_valid">Is valid JSON</option>
                    <option value="to_query_string">To URL query string</option>
                  </select>
                ) : isBoolFn ? (
                  <select value={val} onChange={(e) => setField(key, e.target.value)} className={inputCls}>
                    <option value="toggle">Toggle / NOT (!value)</option>
                    <option value="and">AND (value &amp;&amp; arg1)</option>
                    <option value="or">OR (value || arg1)</option>
                    <option value="xor">XOR (only one true)</option>
                    <option value="nand">NAND (!(a &amp;&amp; b))</option>
                    <option value="nor">NOR (!(a || b))</option>
                    <option value="to_yes_no">Convert → Yes / No</option>
                    <option value="to_one_zero">Convert → 1 / 0</option>
                  </select>
                ) : isConvertTo ? (
                  <select value={val} onChange={(e) => setField(key, e.target.value)} className={inputCls}>
                    <option value="to_string">To String</option>
                    <option value="to_int">To Integer</option>
                    <option value="to_float">To Float / Decimal</option>
                    <option value="to_bool">To Boolean (true/false)</option>
                    <option value="to_list">To List (comma-separated)</option>
                    <option value="to_json_string">To JSON string</option>
                    <option value="to_date">To Date (YYYY-MM-DD)</option>
                    <option value="typeof">Detect type (typeof)</option>
                    <option value="coalesce">Coalesce (use fallback if empty)</option>
                  </select>
                ) : isDateUnit ? (
                  <select value={val} onChange={(e) => setField(key, e.target.value)} className={inputCls}>
                    <optgroup label="Add / Subtract">
                      <option value="days">Add/Sub Days</option>
                      <option value="weeks">Add/Sub Weeks</option>
                      <option value="months">Add/Sub Months</option>
                      <option value="years">Add/Sub Years</option>
                      <option value="hours">Add/Sub Hours</option>
                      <option value="minutes">Add/Sub Minutes</option>
                    </optgroup>
                    <optgroup label="Difference (amount = 2nd date)">
                      <option value="diff_days">Diff in Days</option>
                      <option value="diff_hours">Diff in Hours</option>
                      <option value="diff_minutes">Diff in Minutes</option>
                      <option value="diff_months">Diff in Months</option>
                      <option value="diff_years">Diff in Years</option>
                    </optgroup>
                    <optgroup label="Format & Parts">
                      <option value="format">Format (amount=DD/MM/YYYY, short, long, iso, time)</option>
                      <option value="relative">Relative (today, tomorrow, 3d ago)</option>
                      <option value="age_years">Age in Years</option>
                      <option value="get_year">Get Year</option>
                      <option value="get_month">Get Month (1–12)</option>
                      <option value="get_month_name">Get Month Name</option>
                      <option value="get_day">Get Day of Month</option>
                      <option value="get_weekday">Get Weekday Name</option>
                      <option value="get_week_number">Get Week Number</option>
                      <option value="get_quarter">Get Quarter (Q1–Q4)</option>
                      <option value="get_hour">Get Hour</option>
                      <option value="get_minute">Get Minute</option>
                      <option value="to_unix">To Unix Timestamp (sec)</option>
                      <option value="from_unix">From Unix Timestamp</option>
                    </optgroup>
                    <optgroup label="Boundaries & Checks">
                      <option value="start_of_day">Start of Day</option>
                      <option value="end_of_day">End of Day</option>
                      <option value="start_of_month">Start of Month</option>
                      <option value="end_of_month">End of Month</option>
                      <option value="start_of_year">Start of Year</option>
                      <option value="end_of_year">End of Year</option>
                      <option value="is_past">Is in the Past</option>
                      <option value="is_future">Is in the Future</option>
                      <option value="is_today">Is Today</option>
                      <option value="is_weekend">Is Weekend</option>
                      <option value="is_leap_year">Is Leap Year</option>
                    </optgroup>
                  </select>
                ) : isEncodeMode ? (
                  <select value={val} onChange={(e) => setField(key, e.target.value)} className={inputCls}>
                    <option value="base64_encode">Base64 Encode</option>
                    <option value="base64_decode">Base64 Decode</option>
                    <option value="url_encode">URL Encode</option>
                    <option value="url_decode">URL Decode</option>
                    <option value="json_escape">JSON Escape</option>
                  </select>
                ) : isValidateKind ? (
                  <select value={val} onChange={(e) => setField(key, e.target.value)} className={inputCls}>
                    <option value="email">Email address</option>
                    <option value="url">URL (http/https)</option>
                    <option value="number">Number</option>
                    <option value="integer">Whole integer</option>
                    <option value="phone">Phone number</option>
                    <option value="date">Valid date</option>
                    <option value="json">Valid JSON</option>
                    <option value="min_length">Min length (extra = length)</option>
                  </select>
                ) : isMethod ? (
                  <select value={val} onChange={(e) => setField(key, e.target.value)} className={inputCls}>
                    {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                ) : isUnit ? (
                  <select value={val} onChange={(e) => setField(key, e.target.value)} className={inputCls}>
                    <option value="seconds">seconds</option>
                    <option value="minutes">minutes</option>
                    <option value="hours">hours</option>
                  </select>
                ) : isFormat ? (
                  <select value={val} onChange={(e) => setField(key, e.target.value)} className={inputCls}>
                    <option value="date">Date (YYYY-MM-DD)</option>
                    <option value="time">Time (HH:MM)</option>
                    <option value="datetime">Date &amp; Time</option>
                  </select>
                ) : isMode ? (
                  <select value={val} onChange={(e) => setField(key, e.target.value)} className={inputCls}>
                    <option value="upper">UPPERCASE</option>
                    <option value="lower">lowercase</option>
                    <option value="trim">Trim whitespace</option>
                    <option value="length">Character count</option>
                  </select>
                ) : isInputType ? (
                  <select value={val} onChange={(e) => setField(key, e.target.value)} className={inputCls}>
                    <option value="text">Text</option>
                    <option value="number">Number</option>
                    <option value="email">Email</option>
                  </select>
                ) : (
                  <input
                    type="text"
                    value={val}
                    onChange={(e) => setField(key, e.target.value)}
                    className={inputCls}
                  />
                )}
              </div>
            );
          })}

          {/* Editable branch labels (+ add/remove on Choice Branch) */}
          {meta.branching && branches.length > 0 && (
            <div className={`pt-2 border-t space-y-2 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <div className="flex items-center justify-between">
                <span className={`text-[11.5px] font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  Branch paths
                </span>
                {block.type === 'choice_branch' && (
                  <button
                    type="button"
                    onClick={() =>
                      setBranches((prev) => [
                        ...prev,
                        { id: fkUid('br'), label: `Option ${prev.length + 1}`, children: [] },
                      ])
                    }
                    className="h-8 px-2.5 rounded-lg bg-amber-500 text-white text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Option
                  </button>
                )}
              </div>
              {branches.map((br, idx) => (
                <div key={br.id} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={br.label}
                    onChange={(e) =>
                      setBranches((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x))
                      )
                    }
                    className={inputCls}
                  />
                  {block.type === 'choice_branch' && branches.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setBranches((prev) => prev.filter((_, i) => i !== idx))}
                      className="w-11 h-11 rounded-xl border border-red-300 text-red-500 hover:bg-red-50 dark:border-red-900 dark:hover:bg-red-950/40 flex items-center justify-center shrink-0 cursor-pointer"
                      aria-label="Remove branch option"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Optional sticky note + color */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className={`text-[11.5px] font-semibold ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                Sticky note &amp; color
              </label>
              <div className="flex items-center gap-1.5">
                {NOTE_COLOR_SWATCHES.map((sw) => (
                  <button
                    key={sw.id}
                    type="button"
                    aria-label={`Note color ${sw.label}`}
                    onClick={() => setNoteColor(sw.id)}
                    className={`w-5 h-5 rounded-full ${sw.cls} cursor-pointer transition-transform ${
                      noteColor === sw.id ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white scale-110' : 'opacity-70 hover:opacity-100'
                    }`}
                  />
                ))}
              </div>
            </div>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Pin a short comment right beneath this block on the canvas..."
              className={`w-full p-3 rounded-xl border text-[12.5px] outline-none focus:ring-2 focus:ring-blue-500/40 resize-none ${
                isDark
                  ? 'bg-slate-800 border-slate-700 text-slate-100 placeholder:text-slate-500'
                  : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'
              }`}
            />
          </div>
        </div>

        {/* Footer actions */}
        <div
          className={`px-4 py-3 border-t flex items-center justify-between gap-2 shrink-0 ${
            isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              if (!confirmDelete) {
                setConfirmDelete(true);
                window.setTimeout(() => setConfirmDelete(false), 3500);
                return;
              }
              onDelete(block.id);
            }}
            className={`h-11 px-3.5 rounded-xl border text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              confirmDelete
                ? 'bg-red-600 border-red-600 text-white'
                : isDark
                  ? 'border-red-900/70 text-red-400 hover:bg-red-950/40'
                  : 'border-red-200 text-red-600 hover:bg-red-50'
            }`}
          >
            <Trash2 className="w-4 h-4" />
            {confirmDelete ? 'Confirm Delete' : 'Delete'}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className={`h-11 px-4 rounded-xl border text-[13px] font-semibold cursor-pointer ${
                isDark
                  ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() =>
                onSave({
                  ...block,
                  label: label.trim() || meta.label,
                  muted,
                  note,
                  noteColor,
                  config,
                  branches: meta.branching ? branches : undefined,
                })
              }
              className="h-11 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" /> Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* WorkflowsManagerModal — Switch, create, rename, templates, export JSON     */
/* -------------------------------------------------------------------------- */
export function WorkflowsManagerModal({
  workflows,
  activeId,
  isDark,
  onClose,
  onSelect,
  onCreateBlank,
  onLoadTemplate,
  onRenameOrTrigger,
  onUpdateMetadata,
  onDelete,
  onExportJson,
  onOpenImportJson,
  onOpenSnapshots,
  onEditStartTrigger,
  onSwitchClassic,
}: {
  workflows: FlowWorkflow[];
  activeId: string;
  isDark: boolean;
  onClose: () => void;
  onSelect: (id: string) => void;
  onCreateBlank: (name: string) => void;
  onLoadTemplate: (tpl: FlowWorkflow) => void;
  onRenameOrTrigger: (id: string, name: string, trigger: string) => void;
  onUpdateMetadata?: (
    id: string,
    meta: { name: string; trigger: string; folder?: string; tags?: string[]; favorite?: boolean }
  ) => void;
  onDelete: (id: string) => void;
  onExportJson: () => void;
  onOpenImportJson?: () => void;
  onOpenSnapshots?: () => void;
  onEditStartTrigger?: () => void;
  onSwitchClassic?: () => void;
}) {
  const templates = useMemo(() => buildStarterTemplates(), []);
  const active = workflows.find((w) => w.id === activeId);
  const [newName, setNewName] = useState('');
  const [editName, setEditName] = useState(active?.name || '');
  const [editTrigger, setEditTrigger] = useState(active?.trigger || '');
  const [editFolder, setEditFolder] = useState(active?.folder || '');
  const [editTags, setEditTags] = useState((active?.tags || []).join(', '));
  const [editFavorite, setEditFavorite] = useState(Boolean(active?.favorite));

  useEffect(() => {
    setEditName(active?.name || '');
    setEditTrigger(active?.trigger || '');
    setEditFolder(active?.folder || '');
    setEditTags((active?.tags || []).join(', '));
    setEditFavorite(Boolean(active?.favorite));
  }, [active?.id, active?.name, active?.trigger, active?.folder, active?.tags, active?.favorite]);

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Workflows manager"
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-xl max-h-[88vh] rounded-t-2xl sm:rounded-2xl border shadow-2xl flex flex-col overflow-hidden ${
          isDark
            ? 'bg-slate-900 border-slate-700 text-slate-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div className="sm:hidden flex justify-center pt-2 pb-1">
          <div className={`w-10 h-1 rounded-full ${isDark ? 'bg-slate-700' : 'bg-slate-300'}`} />
        </div>
        <div className={`px-4 py-3 border-b flex items-center justify-between ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
          <div className="flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-blue-500" />
            <h3 className="text-[15px] font-bold">Workflows &amp; Templates</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`w-10 h-10 rounded-xl flex items-center justify-center cursor-pointer ${
              isDark ? 'hover:bg-slate-800 text-slate-400' : 'hover:bg-slate-100 text-slate-500'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-5">
          {/* Active workflow metadata */}
          {active && (
            <div className={`p-3 rounded-xl border space-y-2 ${isDark ? 'bg-slate-800/60 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
              <div className={`text-[11px] font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Current Workflow Settings
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Workflow name"
                  className={`h-10 px-3 rounded-lg border text-[13px] outline-none focus:ring-2 focus:ring-blue-500/40 ${
                    isDark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
                  }`}
                />
                <input
                  type="text"
                  value={editTrigger}
                  onChange={(e) => setEditTrigger(e.target.value)}
                  placeholder="Trigger (e.g. Manual Run)"
                  className={`h-10 px-3 rounded-lg border text-[13px] outline-none focus:ring-2 focus:ring-blue-500/40 ${
                    isDark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
                  }`}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={editFolder}
                  onChange={(e) => setEditFolder(e.target.value)}
                  placeholder="Folder (e.g. Sales, Inventory)"
                  className={`h-10 px-3 rounded-lg border text-[13px] outline-none focus:ring-2 focus:ring-blue-500/40 ${
                    isDark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
                  }`}
                />
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={editTags}
                    onChange={(e) => setEditTags(e.target.value)}
                    placeholder="Tags (comma-separated)"
                    className={`flex-1 min-w-0 h-10 px-3 rounded-lg border text-[13px] outline-none focus:ring-2 focus:ring-blue-500/40 ${
                      isDark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setEditFavorite((f) => !f)}
                    aria-label="Toggle favorite"
                    title="Pin as favorite"
                    className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 cursor-pointer ${
                      editFavorite
                        ? 'border-amber-400 bg-amber-500/15 text-amber-500'
                        : isDark
                          ? 'border-slate-700 bg-slate-900 text-slate-400'
                          : 'border-slate-200 bg-white text-slate-400'
                    }`}
                  >
                    <Star className={`w-4 h-4 ${editFavorite ? 'fill-current' : ''}`} />
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onExportJson}
                    className={`h-9 px-3 rounded-lg border text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      isDark ? 'border-slate-600 text-slate-200 hover:bg-slate-700' : 'border-slate-300 text-slate-700 hover:bg-white'
                    }`}
                  >
                    <Download className="w-3.5 h-3.5" /> Export
                  </button>
                  {onOpenImportJson && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenImportJson();
                      }}
                      className={`h-9 px-3 rounded-lg border text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        isDark ? 'border-slate-600 text-slate-200 hover:bg-slate-700' : 'border-slate-300 text-slate-700 hover:bg-white'
                      }`}
                    >
                      <FileJson className="w-3.5 h-3.5" /> Import
                    </button>
                  )}
                  {onOpenSnapshots && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenSnapshots();
                      }}
                      className={`h-9 px-3 rounded-lg border text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        isDark ? 'border-slate-600 text-slate-200 hover:bg-slate-700' : 'border-slate-300 text-slate-700 hover:bg-white'
                      }`}
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Versions
                    </button>
                  )}
                  {onEditStartTrigger && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onEditStartTrigger();
                      }}
                      className={`h-9 px-3 rounded-lg border text-[12px] font-semibold cursor-pointer ${
                        isDark ? 'border-amber-600/70 bg-amber-950/40 text-amber-300 hover:bg-amber-900/50' : 'border-amber-400 bg-amber-50 text-amber-800 hover:bg-amber-100'
                      }`}
                    >
                      Start Trigger
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const nextName = editName.trim() || active.name;
                    const nextTrigger = editTrigger.trim() || 'Manual Run';
                    if (onUpdateMetadata) {
                      onUpdateMetadata(active.id, {
                        name: nextName,
                        trigger: nextTrigger,
                        folder: editFolder.trim() || undefined,
                        tags: editTags
                          .split(',')
                          .map((t) => t.trim())
                          .filter(Boolean)
                          .slice(0, 12),
                        favorite: editFavorite,
                      });
                    } else {
                      onRenameOrTrigger(active.id, nextName, nextTrigger);
                    }
                  }}
                  className="h-9 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-semibold cursor-pointer"
                >
                  Update Details
                </button>
              </div>
            </div>
          )}

          {/* Create new */}
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New blank workflow name..."
              className={`flex-1 h-10 px-3 rounded-xl border text-[13px] outline-none focus:ring-2 focus:ring-blue-500/40 ${
                isDark ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-slate-50 border-slate-200 text-slate-900'
              }`}
            />
            <button
              type="button"
              onClick={() => {
                onCreateBlank(newName.trim() || `Flow ${workflows.length + 1}`);
                setNewName('');
              }}
              className="h-10 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[12.5px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> New
            </button>
          </div>

          {/* Saved list */}
          <div className="space-y-1.5">
            <div className={`text-[11px] font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Saved Workflows ({workflows.length})
            </div>
            {workflows.map((wf) => {
              const isAct = wf.id === activeId;
              return (
                <div
                  key={wf.id}
                  className={`flex items-center gap-2 p-2.5 rounded-xl border ${
                    isAct
                      ? isDark
                        ? 'border-blue-500 bg-blue-950/35'
                        : 'border-blue-500 bg-blue-50'
                      : isDark
                        ? 'border-slate-800 bg-slate-800/40'
                        : 'border-slate-200 bg-white'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelect(wf.id)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="text-[13.5px] font-semibold truncate">{wf.name}</div>
                    <div className={`text-[11px] font-mono truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      {wf.trigger} · {wf.blocks.length} top-level
                    </div>
                  </button>
                  {workflows.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDelete(wf.id)}
                      className="w-9 h-9 rounded-lg text-red-500 hover:bg-red-500/10 flex items-center justify-center shrink-0 cursor-pointer"
                      aria-label={`Delete ${wf.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Starter templates */}
          <div className="space-y-1.5">
            <div className={`text-[11px] font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Load Template
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {templates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => onLoadTemplate(tpl)}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    isDark
                      ? 'border-slate-700 bg-slate-800/50 hover:border-blue-500'
                      : 'border-slate-200 bg-slate-50 hover:border-blue-500'
                  }`}
                >
                  <div className="text-[13px] font-bold">{tpl.name}</div>
                  <div className={`text-[11px] mt-0.5 line-clamp-2 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {tpl.description}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {onSwitchClassic && (
            <div className={`pt-3 border-t flex items-center justify-between gap-2 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <span className={`text-[12px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Need database record triggers &amp; macros?
              </span>
              <button
                type="button"
                onClick={onSwitchClassic}
                className={`h-9 px-3 rounded-lg border text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  isDark ? 'border-slate-600 text-slate-200 hover:bg-slate-800' : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <FileCode2 className="w-3.5 h-3.5" /> Classic Automations
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* PreviewRunnerModal — Interactive step-by-step workflow simulator           */
/* -------------------------------------------------------------------------- */
export function PreviewRunnerModal({
  workflow,
  isDark,
  libraries = [],
  recordsByLibrary = {},
  liveCallbacks,
  onActiveBlockChange,
  onNavigateTarget,
  onClose,
}: {
  workflow: FlowWorkflow;
  isDark: boolean;
  libraries?: LibraryDef[];
  recordsByLibrary?: Record<string, RecordRow[]>;
  liveCallbacks?: LiveFlowCallbacks;
  onActiveBlockChange?: (blockId: string | null) => void;
  onNavigateTarget?: (target: NotificationTarget) => void;
  onClose: () => void;
}) {
  const runnerRef = useRef<RunnerState | null>(null);
  const startedAtRef = useRef<number>(Date.now());
  const triggerVars = useMemo(
    () => getTriggerPayloadVars(workflow.triggerConfig),
    [workflow.triggerConfig]
  );
  const [seedVars, setSeedVars] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    const cfg = workflow.triggerConfig;
    const vars = getTriggerPayloadVars(cfg);
    vars.forEach((v) => {
      if (v === 'event.type') init[v] = cfg?.eventType || 'manual';
      else if (v === 'event.library') init[v] = cfg?.libraryName || 'Orders';
      else if (v === 'event.field') init[v] = cfg?.fieldLabel || cfg?.fieldKey || 'status';
      else if (v === 'event.recordId') init[v] = 'rec_1042';
      else if (v === 'event.timestamp') init[v] = new Date().toISOString().slice(0, 16).replace('T', ' ');
      else if (v === 'event.user') init[v] = 'demo_user';
      else if (v === 'event.value') init[v] = cfg?.filterValue || 'Approved';
      else if (v === 'event.oldValue') init[v] = 'Pending';
      else if (v === 'event.target') init[v] = cfg?.targetValue || 'Dashboard';
      else if (v === 'event.count') init[v] = '12';
      else if (v === 'event.status') init[v] = 'ok';
      else init[v] = '';
    });
    return init;
  });
  const [showSeed, setShowSeed] = useState(workflow.triggerConfig?.mode === 'auto');
  const [dryRun, setDryRun] = useState(true);
  const [sampleLibId, setSampleLibId] = useState<string>(
    workflow.triggerConfig?.libraryId || libraries[0]?.id || ''
  );
  const [sampleRecId, setSampleRecId] = useState<string>('');
  const [result, setResult] = useState<RunResult | null>(null);
  const [inputVal, setInputVal] = useState('');
  const [filterSkipped, setFilterSkipped] = useState(false);
  const [notifPerm, setNotifPerm] = useState<NotifPermissionState>(() => getNotificationPermission());
  const dispatchedCountRef = useRef(0);

  const sampleRecords = useMemo(
    () => (sampleLibId ? recordsByLibrary[sampleLibId] || [] : []),
    [recordsByLibrary, sampleLibId]
  );

  const applySampleRecord = (libId: string, recId: string) => {
    setSampleRecId(recId);
    const lib = libraries.find((l) => l.id === libId);
    const rec = (recordsByLibrary[libId] || []).find((r) => r.__id === recId);
    if (!rec) return;
    const mapped = buildVarsFromRecord(rec, {
      eventType: workflow.triggerConfig?.eventType || 'record_updated',
      libraryId: libId,
    });
    if (lib) mapped['event.library'] = lib.name;
    setSeedVars((prev) => ({ ...prev, ...mapped }));
  };

  const logFinishedRun = (res: RunResult, isDry: boolean) => {
    if (res.status === 'done' || res.status === 'stopped') {
      appendRunLog({
        id: fkUid('run'),
        workflowId: workflow.id,
        workflowName: workflow.name,
        startedAt: new Date(startedAtRef.current).toISOString(),
        durationMs: Math.max(1, Date.now() - startedAtRef.current),
        triggerSource: isDry ? 'preview_dry_run' : 'preview_live',
        dryRun: isDry,
        status: res.status === 'stopped' ? 'stopped' : 'ok',
        outputs: res.outputs,
        trace: res.trace,
        vars: res.vars,
      });
    }
  };

  const flushNewNotifications = (res: RunResult) => {
    const startIdx = dispatchedCountRef.current;
    if (res.notifications.length > startIdx) {
      const fresh = res.notifications.slice(startIdx);
      dispatchedCountRef.current = res.notifications.length;
      fresh.forEach((n) => {
        dispatchWorkflowNotification(n.title, n.message).then((info) => {
          setNotifPerm(info.permission);
        });
      });
    }
  };

  const handleRequestPermission = async () => {
    const nextPerm = await requestBrowserNotificationPermission();
    setNotifPerm(nextPerm);
    if (nextPerm === 'granted' && result && result.notifications.length > 0) {
      result.notifications.forEach((n) => {
        dispatchWorkflowNotification(n.title, n.message).catch(() => undefined);
      });
    }
  };

  const startRun = async (customSeed?: Record<string, string>) => {
    dispatchedCountRef.current = 0;
    startedAtRef.current = Date.now();
    const seeds = customSeed ?? seedVars;
    const cfg = workflow.triggerConfig;
    // Simulate trigger enabled/filter check
    if (cfg && cfg.mode === 'auto' && cfg.enabled === false) {
      setFilterSkipped(true);
      onActiveBlockChange?.(null);
      setResult({
        status: 'stopped',
        vars: { ...seeds },
        outputs: ['Start trigger is currently Paused — enable it to run automatically.'],
        notifications: [],
        trace: [
          {
            step: 1,
            blockId: '__start__',
            label: 'Start Trigger',
            type: 'start',
            status: 'skipped',
            detail: 'Paused — event ignored',
          },
        ],
      });
      return;
    }
    if (cfg && cfg.mode === 'auto' && cfg.filterEnabled && cfg.filterOp) {
      const ok = evalCondition(seeds['event.value'] ?? '', cfg.filterOp, cfg.filterValue ?? '', seeds);
      if (!ok) {
        setFilterSkipped(true);
        onActiveBlockChange?.(null);
        setResult({
          status: 'stopped',
          vars: { ...seeds },
          outputs: [`Event skipped: "${seeds['event.value'] ?? ''}" did not match ${cfg.filterOp} ${cfg.filterValue ?? ''}`],
          notifications: [],
          trace: [
            {
              step: 1,
              blockId: '__start__',
              label: 'Start Filter',
              type: 'start',
              status: 'skipped',
              detail: `Filter failed (${seeds['event.value'] ?? ''} ${cfg.filterOp} ${cfg.filterValue ?? ''})`,
            },
          ],
        });
        return;
      }
    }
    setFilterSkipped(false);

    if (!dryRun && liveCallbacks) {
      const log = await executeFlowWorkflowLive(workflow, liveCallbacks, {
        triggerSource: 'preview_live',
        initialVars: seeds,
        dryRun: false,
        recordLog: true,
      });
      onActiveBlockChange?.(null);
      setResult({
        status: log.status === 'stopped' ? 'stopped' : 'done',
        vars: log.vars,
        outputs: log.outputs,
        notifications: [],
        trace: log.trace,
        activeBlockId: null,
      });
      return;
    }

    const st = createRunner(workflow.blocks, seeds);
    runnerRef.current = st;
    const res = runUntilPauseOrEnd(st);
    setResult(res);
    onActiveBlockChange?.(res.activeBlockId || null);
    setInputVal(res.pendingInput?.defaultValue || '');
    flushNewNotifications(res);
    logFinishedRun(res, dryRun);
  };

  const handleStep = () => {
    setFilterSkipped(false);
    if (!runnerRef.current || !result || result.status === 'done' || result.status === 'stopped') {
      dispatchedCountRef.current = 0;
      startedAtRef.current = Date.now();
      runnerRef.current = createRunner(workflow.blocks, seedVars);
    }
    const res = stepRunnerOnce(runnerRef.current);
    setResult(res);
    onActiveBlockChange?.(res.activeBlockId || null);
    setInputVal(res.pendingInput?.defaultValue || '');
    flushNewNotifications(res);
    logFinishedRun(res, true);
  };

  useEffect(() => {
    void startRun();
    return () => {
      onActiveBlockChange?.(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmitInput = (prompt: PendingInputPrompt) => {
    if (!runnerRef.current) return;
    const res = submitRunnerInput(runnerRef.current, prompt, inputVal);
    setResult(res);
    onActiveBlockChange?.(res.activeBlockId || null);
    setInputVal(res.pendingInput?.defaultValue || '');
    flushNewNotifications(res);
    logFinishedRun(res, dryRun);
  };

  const handleConfirm = (prompt: PendingConfirmPrompt, ok: boolean) => {
    if (!runnerRef.current) return;
    const res = submitRunnerConfirm(runnerRef.current, prompt, ok);
    setResult(res);
    onActiveBlockChange?.(res.activeBlockId || null);
    setInputVal(res.pendingInput?.defaultValue || '');
    flushNewNotifications(res);
    logFinishedRun(res, dryRun);
  };

  return (
    <div
      className="fixed inset-0 z-[92] flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Preview workflow"
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-lg max-h-[88vh] rounded-t-2xl sm:rounded-2xl border shadow-2xl flex flex-col overflow-hidden ${
          isDark
            ? 'bg-slate-900 border-slate-700 text-slate-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div className={`px-4 py-3 border-b flex items-center justify-between gap-2 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Play className="w-4 h-4 fill-current" />
            </span>
            <div className="min-w-0">
              <div className="text-[14px] font-bold truncate">Preview: {workflow.name}</div>
              <div className={`text-[11px] font-mono ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {result?.status === 'stepped'
                  ? 'Stepping through blocks…'
                  : result?.status === 'paused_input'
                    ? 'Waiting for input…'
                    : result?.status === 'paused_confirm'
                      ? 'Waiting for confirmation…'
                      : filterSkipped
                        ? 'Skipped by trigger rule'
                        : result?.status === 'stopped'
                          ? 'Stopped / Returned'
                          : 'Finished'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleStep}
              title="Run next single block (Step debugger)"
              className={`h-9 px-2.5 rounded-lg border text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-200 hover:bg-slate-100'
              }`}
            >
              <StepForward className="w-3.5 h-3.5" /> Step
            </button>
            <button
              type="button"
              onClick={() => void startRun()}
              className={`h-9 px-2.5 rounded-lg border text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-200 hover:bg-slate-100'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" /> Run
            </button>
            <button
              type="button"
              onClick={onClose}
              className={`w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer ${
                isDark ? 'hover:bg-slate-800 text-slate-400' : 'hover:bg-slate-100 text-slate-500'
              }`}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-4 overflow-y-auto space-y-4 flex-1">
          {/* Dry-Run toggle + Live warning */}
          <div
            className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-[12px] ${
              dryRun
                ? isDark
                  ? 'bg-emerald-950/30 border-emerald-800 text-emerald-200'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : isDark
                  ? 'bg-amber-950/40 border-amber-700 text-amber-200'
                  : 'bg-amber-50 border-amber-300 text-amber-900'
            }`}
          >
            <span className="font-semibold">
              {dryRun
                ? 'Dry-Run Mode ON — safe simulation (no data changed)'
                : 'Live Mode — DB & HTTP actions will execute for real!'}
            </span>
            <button
              type="button"
              onClick={() => setDryRun((d) => !d)}
              className={`h-7 px-2.5 rounded-lg border text-[11px] font-bold shrink-0 cursor-pointer ${
                dryRun
                  ? 'border-emerald-500 bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300'
                  : 'border-amber-600 bg-amber-500 text-slate-950'
              }`}
            >
              {dryRun ? 'Switch Live' : 'Use Dry-Run'}
            </button>
          </div>

          {/* Test with a real record picker */}
          {libraries.length > 0 && (
            <div className={`p-3 rounded-xl border space-y-2 ${isDark ? 'border-slate-700 bg-slate-800/40' : 'border-slate-200 bg-slate-50'}`}>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Test with Real Record
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                <select
                  value={sampleLibId}
                  onChange={(e) => {
                    setSampleLibId(e.target.value);
                    setSampleRecId('');
                  }}
                  className={`h-9 px-2.5 rounded-lg border text-[12px] outline-none ${
                    isDark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-800'
                  }`}
                >
                  {libraries.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
                <select
                  value={sampleRecId}
                  onChange={(e) => applySampleRecord(sampleLibId, e.target.value)}
                  className={`h-9 px-2.5 rounded-lg border text-[12px] outline-none ${
                    isDark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-800'
                  }`}
                >
                  <option value="">— Pick a record —</option>
                  {sampleRecords.slice(0, 60).map((rec) => {
                    const lib = libraries.find((l) => l.id === sampleLibId);
                    const title = lib ? summarizeRecordTitle(lib, rec) : rec.__id;
                    return (
                      <option key={rec.__id} value={rec.__id}>
                        {title}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>
          )}

          {/* Simulated Start trigger payload editor */}
          {triggerVars.length > 0 && (
            <div className={`rounded-xl border overflow-hidden ${isDark ? 'border-slate-700 bg-slate-800/40' : 'border-slate-200 bg-slate-50'}`}>
              <button
                type="button"
                onClick={() => setShowSeed((s) => !s)}
                className="w-full px-3 py-2 flex items-center justify-between text-[11.5px] font-bold uppercase tracking-wider cursor-pointer"
              >
                <span className="truncate">
                  Trigger Data ({workflow.trigger})
                </span>
                <span className="text-blue-500 normal-case font-semibold">
                  {showSeed ? 'Hide' : 'Edit & test'}
                </span>
              </button>
              {showSeed && (
                <div className="px-3 pb-3 space-y-2 border-t border-slate-200 dark:border-slate-700 pt-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {triggerVars.map((k) => (
                      <label key={k} className="block">
                        <span className="block text-[10.5px] font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                          {k}
                        </span>
                        <input
                          type="text"
                          value={seedVars[k] ?? ''}
                          onChange={(e) => setSeedVars((prev) => ({ ...prev, [k]: e.target.value }))}
                          className={`w-full h-8 px-2 rounded-lg border font-mono text-[11.5px] outline-none ${
                            isDark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
                          }`}
                        />
                      </label>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => void startRun(seedVars)}
                    className="h-8 px-3 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-[11.5px] font-bold cursor-pointer"
                  >
                    Re-run with this trigger data
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Interactive input prompt */}
          {result?.status === 'paused_input' && result.pendingInput && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSubmitInput(result.pendingInput!);
              }}
              className={`p-3.5 rounded-xl border-2 border-emerald-500 space-y-2.5 ${
                isDark ? 'bg-emerald-950/30' : 'bg-emerald-50'
              }`}
            >
              <div className="text-[13px] font-bold">{result.pendingInput.prompt}</div>
              <div className={`text-[11px] font-mono ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                Saves to {`{{${result.pendingInput.varName}}}`}
              </div>
              <input
                type={result.pendingInput.inputType === 'number' ? 'number' : 'text'}
                value={inputVal}
                onChange={(e) => setInputVal(e.target.value)}
                autoFocus
                className={`w-full h-11 px-3 rounded-xl border text-[14px] outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                  isDark ? 'bg-slate-900 border-emerald-700 text-white' : 'bg-white border-emerald-300 text-slate-900'
                }`}
              />
              <button
                type="submit"
                className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[13.5px] font-semibold cursor-pointer"
              >
                Continue
              </button>
            </form>
          )}

          {/* Interactive confirm prompt */}
          {result?.status === 'paused_confirm' && result.pendingConfirm && (
            <div
              className={`p-3.5 rounded-xl border-2 border-blue-500 space-y-3 ${
                isDark ? 'bg-blue-950/30' : 'bg-blue-50'
              }`}
            >
              <div>
                <div className="text-[14px] font-bold">{result.pendingConfirm.title}</div>
                <div className={`text-[13px] mt-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  {result.pendingConfirm.message}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleConfirm(result.pendingConfirm!, false)}
                  className={`h-11 rounded-xl border text-[13px] font-semibold cursor-pointer ${
                    isDark ? 'border-slate-600 bg-slate-800 text-slate-200 hover:bg-slate-700' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  Cancel (No)
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirm(result.pendingConfirm!, true)}
                  className="h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[13px] font-semibold cursor-pointer"
                >
                  Confirm (Yes)
                </button>
              </div>
            </div>
          )}

          {/* Notification permission & live alert cards */}
          {result && result.notifications.length > 0 && (
            <div className="space-y-2">
              {notifPerm === 'default' && (
                <div
                  className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                    isDark
                      ? 'bg-amber-950/40 border-amber-700 text-amber-200'
                      : 'bg-amber-50 border-amber-300 text-amber-900'
                  }`}
                >
                  <div className="flex items-center gap-2 text-[12px] font-semibold">
                    <Bell className="w-4 h-4 shrink-0" />
                    <span>Allow browser notifications to receive real alerts</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleRequestPermission}
                    className="h-8 px-3 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-[11.5px] font-bold cursor-pointer shrink-0"
                  >
                    Allow
                  </button>
                </div>
              )}
              {notifPerm === 'denied' && (
                <div
                  className={`p-3 rounded-xl border flex items-start gap-2 text-[11.5px] ${
                    isDark
                      ? 'bg-red-950/35 border-red-800 text-red-200'
                      : 'bg-red-50 border-red-200 text-red-800'
                  }`}
                >
                  <BellOff className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Browser notifications are blocked. Enable them in your browser site settings (lock icon in the address bar). Showing alerts in-app below.
                  </span>
                </div>
              )}
              {result.notifications.map((n, i) => {
                const hasTarget = Boolean(
                  (n.targetLibraryId || n.targetRecordId || n.targetScreen) && onNavigateTarget
                );
                return (
                  <button
                    key={i}
                    type="button"
                    role="alert"
                    onClick={() => {
                      if (hasTarget && onNavigateTarget) {
                        onNavigateTarget({
                          libraryId: n.targetLibraryId,
                          recordId: n.targetRecordId,
                          screen: n.targetScreen,
                        });
                        onClose();
                      }
                    }}
                    className={`w-full text-left p-3 rounded-xl border-2 flex items-start gap-2.5 shadow-sm ${
                      hasTarget ? 'cursor-pointer hover:bg-blue-50/40 dark:hover:bg-slate-700/70' : 'cursor-default'
                    } ${
                      isDark
                        ? 'bg-slate-800 border-blue-500 text-slate-100'
                        : 'bg-white border-blue-500 text-slate-900'
                    }`}
                  >
                    <span className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
                      <Bell className="w-4 h-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] font-bold">{n.title}</div>
                      <div className={`text-[12px] mt-0.5 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                        {n.message}
                      </div>
                      {hasTarget && (
                        <div className="text-[11px] font-semibold text-blue-500 mt-1">
                          Tap to open target →
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Outputs */}
          {result && result.outputs.length > 0 && (
            <div className="space-y-1.5">
              <div className={`text-[11px] font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Outputs
              </div>
              {result.outputs.map((out, i) => (
                <div
                  key={i}
                  className={`px-3 py-2 rounded-xl border text-[13px] font-medium ${
                    isDark ? 'bg-blue-950/35 border-blue-800 text-blue-100' : 'bg-blue-50 border-blue-200 text-blue-900'
                  }`}
                >
                  {out}
                </div>
              ))}
            </div>
          )}

          {/* Collected variables */}
          {result && Object.keys(result.vars).length > 0 && (
            <div className="space-y-1.5">
              <div className={`text-[11px] font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Variables
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {Object.entries(result.vars).map(([k, v]) => (
                  <div
                    key={k}
                    className={`px-2.5 py-1.5 rounded-lg border font-mono text-[11.5px] flex items-center justify-between gap-2 ${
                      isDark ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold truncate">{k}</span>
                    <span className="truncate">{v}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Step trace */}
          <div className="space-y-1.5">
            <div className={`text-[11px] font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Step Trace ({result?.trace.length || 0})
            </div>
            {!result || result.trace.length === 0 ? (
              <div className={`text-[12.5px] py-4 text-center ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {workflow.blocks.length === 0
                  ? 'Workflow is blank — add blocks beneath Start to run.'
                  : 'Waiting for first step…'}
              </div>
            ) : (
              <div className="space-y-1">
                {result.trace.map((t) => (
                  <div
                    key={t.step}
                    className={`px-2.5 py-2 rounded-lg border text-[12px] flex items-start gap-2 ${
                      isDark ? 'bg-slate-800/60 border-slate-700' : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    {t.status === 'skipped' ? (
                      <VolumeX className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    ) : t.status === 'stopped' || t.status === 'error' ? (
                      <AlertCircle className="w-3.5 h-3.5 text-red-500 shrink-0 mt-0.5" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 flex-1">
                      <span className="font-semibold">{t.label}</span>{' '}
                      <span className={`font-mono text-[11px] break-all ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                        — {t.detail}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
