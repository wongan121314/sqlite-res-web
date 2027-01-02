/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bold,
  Calculator,
  Calendar,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Hash,
  Heading2,
  History,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link,
  Link2,
  List,
  ListTodo,
  Loader2,
  Mail,
  Maximize2,
  Mic,
  MicOff,
  Minus,
  Palette,
  Phone,
  Plus,
  Printer,
  RefreshCw,
  Repeat,
  RotateCcw,
  Save,
  ScanText,
  Star,
  Trash2,
  Upload,
  UserPlus,
  X,
  Zap,
} from 'lucide-react';
import { FLOWKIT_CHANGED_EVENT, loadStoredWorkflows } from './flowkit/storage';
import { FlowWorkflow, getDefaultTriggerConfig } from './flowkit/types';
import { LiveFlowCallbacks, buildVarsFromRecord, executeFlowWorkflowLive } from './flowkit/liveRuntime';
import { generateValueFromFieldOptions } from '../utils/generators';
import { StudioMentionDropdown, renderTextWithStudioMentions } from './StudioMentionPicker';
import {
  CHOICE_DOT_COLORS,
  CellValue,
  FieldDef,
  LIBRARY_COLORS,
  LayoutContainerStyle,
  LibraryDef,
  RecordRevisionEntry,
  RecordRow,
  evaluateConditionRule,
  evaluateFieldVisibility,
  fieldStyleToCss,
  findUniqueConflict,
  formatNumberDisplay,
  getBooleanLabels,
  getChoicesForField,
  getFieldValueRules,
  getTextLimitStatus,
  isLayoutFieldType,
  isMediaAsset,
  isSafeHttpUrl,
  parseMultiValues,
  summarizeRecordTitle,
  validateFieldValue,
} from '../types/database';
import { evaluateSafeFormula } from '../utils/safeFormula';
import { generateRandomValue, parseSafeInlineCss } from '../utils/security';
import { getChoiceItemInlineStyle } from './ListCheckboxRadioEditors';
import { IconTilePicker } from './IconTilePicker';
import { TilePopover } from './TilePopover';
import { AiFieldAssist } from './AiFieldAssist';
import {
  CaseConvertTileButton,
  ClearResetTileButton,
  HelpExampleTileButton,
  PasteTileButton,
  SetEventTileButton,
  SpellcheckTileButton,
} from './FieldActionTiles';
import { StatusWorkflowField, SubformField } from './WorkflowSubformEditors';
import {
  formatDateScheduleSummary,
  getNowValueForFieldType,
  normalizeDateForField,
  parseDateSchedule,
  parseFlexibleDate,
  serializeDateSchedule,
  toLocalDateKey,
} from '../utils/dateUtils';
import { DateScheduleEditor } from './DateScheduleEditor';
import { CheckboxGroupField, ListItemsField, RadioGroupField } from './ListCheckboxRadioEditors';
import {
  AddressField,
  CalculatorModal,
  ContactField,
  DurationField,
  JsonField,
  LocationField,
  MultiSelectField,
  RatingField,
  SignaturePadField,
} from './CustomFieldEditors';
import {
  AudioRecorderField,
  CameraCaptureField,
  FilePickerField,
  MediaAsset,
  VideoRecorderField,
} from './MediaPickers';
import { LibraryIcon } from './LibraryIcon';
import { MarkdownRenderer } from './MarkdownRenderer';
import { BarcodeFieldInput } from './BarcodeField';
import { DrawCanvasField } from './DrawCanvasField';

interface RecordDrawerProps {
  library: LibraryDef;
  record: RecordRow | null;
  isNew: boolean;
  initialPreset?: Record<string, CellValue>;
  siblingIds: string[];
  allLibraries: LibraryDef[];
  allRecords: Record<string, RecordRow[]>;
  onClose: () => void;
  onSave: (
    draft: Record<string, CellValue>,
    isNew: boolean,
    existingId?: string,
    keepOpen?: boolean
  ) => Promise<{ ok: boolean; error?: string; recordId?: string }> | void;
  onDelete: (recordId: string) => void;
  onDuplicate: (row: RecordRow) => void;
  onNavigateRecord: (recordId: string) => void;
  onJumpToRecord: (libraryId: string, recordId: string) => void;
  onAddLinkedChild: (childLibraryId: string, fkFieldKey: string, parentRecordId: string) => void;
  onAddFieldChoice?: (fieldId: string, newOption: string) => void;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  canGoBack?: boolean;
  backLabel?: string;
  onBack?: () => void;
  initialDraftOverride?: Record<string, CellValue>;
  isChildReturnFlow?: boolean;
  onOpenDirectChild?: (
    childLibraryId: string,
    parentDraft: Record<string, CellValue>,
    existingChildId?: string,
    relationFieldKey?: string
  ) => void;
  revisions?: RecordRevisionEntry[];
  onRollbackRevision?: (entry: RecordRevisionEntry) => void;
  liveFlowCallbacks?: LiveFlowCallbacks;
}

const INPUT_BASE =
  'w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-faint)] outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)] transition-colors disabled:opacity-60';

export function resolveLookupOrRollup(
  field: FieldDef,
  row: Record<string, CellValue | undefined>,
  recordId: string | undefined,
  allLibraries: LibraryDef[],
  allRecords: Record<string, RecordRow[]>
): CellValue {
  if (field.type === 'lookup') {
    const relKey = field.options?.lookupRelationKey;
    const targetFieldKey = field.options?.lookupTargetFieldKey;
    if (!relKey || !targetFieldKey) return '';
    const parentId = row[relKey];
    if (!parentId || typeof parentId !== 'string') return '';
    // Find which library the relation points to across all libraries by checking field defs
    for (const lib of allLibraries) {
      const targetRow = (allRecords[lib.id] || []).find((r) => r.__id === parentId);
      if (targetRow && targetRow[targetFieldKey] !== undefined) {
        return targetRow[targetFieldKey] ?? '';
      }
    }
    return '';
  }

  if (field.type === 'rollup') {
    const childLibId = field.options?.rollupLibraryId;
    const relKey = field.options?.rollupRelationKey;
    const targetKey = field.options?.rollupTargetFieldKey;
    const agg = field.options?.rollupAgg || 'count';
    if (!childLibId || !relKey || !recordId) return '';
    const childRows = (allRecords[childLibId] || []).filter(
      (r) => String(r[relKey] ?? '') === recordId
    );
    if (agg === 'count') {
      if (!targetKey) return childRows.length;
      return childRows.filter((r) => r[targetKey] !== null && r[targetKey] !== undefined && r[targetKey] !== '').length;
    }
    if (!targetKey) return childRows.length;
    const nums = childRows.map((r) => Number(r[targetKey])).filter((n) => Number.isFinite(n));
    if (nums.length === 0) return 0;
    if (agg === 'sum') return Math.round(nums.reduce((a, b) => a + b, 0) * 100) / 100;
    if (agg === 'avg') return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100;
    if (agg === 'min') return Math.min(...nums);
    if (agg === 'max') return Math.max(...nums);
  }
  return '';
}

function getRelationDisplayLabel(targetLib: LibraryDef, row: RecordRow, displayField?: string): string {
  if (displayField && row[displayField] !== undefined && row[displayField] !== null && row[displayField] !== '') {
    const v = row[displayField];
    if (typeof v !== 'object') return String(v);
  }
  return summarizeRecordTitle(targetLib, row);
}

function buildInitialDraft(
  library: LibraryDef,
  record: RecordRow | null,
  isNew: boolean,
  existingRows: RecordRow[],
  initialPreset?: Record<string, CellValue>
): Record<string, CellValue> {
  const draft: Record<string, CellValue> = {};
  library.fields.forEach((f) => {
    if (isLayoutFieldType(f.type)) return;
    if (!isNew && record && record[f.key] !== undefined) {
      const rawVal = record[f.key] ?? '';
      if (['date', 'datetime', 'time', 'month', 'week', 'year'].includes(f.type) && rawVal !== '') {
        draft[f.key] = normalizeDateForField(rawVal, f.type, Boolean(f.options?.showSeconds));
      } else {
        draft[f.key] = rawVal;
      }
      return;
    }
    if (initialPreset && initialPreset[f.key] !== undefined) {
      const rawVal = initialPreset[f.key];
      if (['date', 'datetime', 'time', 'month', 'week', 'year'].includes(f.type) && rawVal !== '') {
        draft[f.key] = normalizeDateForField(rawVal, f.type, Boolean(f.options?.showSeconds));
      } else {
        draft[f.key] = rawVal;
      }
      return;
    }
    if (isNew && (f.type === 'integer' || f.type === 'real') && f.options?.autoIncrement) {
      const step = f.options.step && f.options.step > 0 ? f.options.step : 1;
      const maxNum = existingRows.reduce((m, r) => {
        const n = Number(r[f.key]);
        return Number.isFinite(n) && n > m ? n : m;
      }, 0);
      draft[f.key] = maxNum + step;
      return;
    }
    if (
      isNew &&
      !['formula', 'lookup', 'rollup'].includes(f.type) &&
      f.options?.usePreviousValue &&
      existingRows[0]?.[f.key] !== undefined &&
      existingRows[0]?.[f.key] !== null
    ) {
      draft[f.key] = existingRows[0][f.key] ?? '';
      return;
    }
    if (isNew && f.options?.autoGenerate && f.options.autoGenerate !== 'none') {
      draft[f.key] = generateValueFromFieldOptions(f.options);
      return;
    }
    if (
      isNew &&
      (f.type === 'date' || f.type === 'datetime') &&
      f.options?.enableRepeat !== false &&
      f.options?.defaultRepeat &&
      f.options.defaultRepeat !== 'none'
    ) {
      const baseDt = new Date();
      const dateStr = toLocalDateKey(baseDt);
      const timeStr = f.type === 'datetime' ? getNowValueForFieldType('time').slice(0, f.options?.showSeconds ? 8 : 5) : undefined;
      draft[f.key] = serializeDateSchedule({
        __schedule__: 1,
        date: dateStr,
        ...(timeStr ? { time: timeStr } : {}),
        repeat: {
          freq: f.options.defaultRepeat,
          interval: 1,
          ...(f.options.defaultRepeat === 'weekly' ? { daysOfWeek: [parseFlexibleDate(dateStr)?.getDay() ?? baseDt.getDay()] } : {}),
          endType: 'never',
        },
      });
      return;
    }
    if (isNew && f.options?.defaultToNow && ['date', 'time', 'datetime', 'month', 'week', 'year'].includes(f.type)) {
      draft[f.key] = f.type === 'year' ? String(new Date().getFullYear()) : getNowValueForFieldType(f.type);
      return;
    }
    if (
      isNew &&
      ['select', 'radio', 'status'].includes(f.type) &&
      f.options?.defaultChoice
    ) {
      draft[f.key] = f.options.defaultChoice;
      return;
    }
    if (
      isNew &&
      ['multiselect', 'checkbox_group', 'list'].includes(f.type) &&
      Array.isArray(f.options?.defaultChoices) &&
      f.options.defaultChoices.length > 0
    ) {
      draft[f.key] = JSON.stringify(f.options.defaultChoices);
      return;
    }
    if (f.options?.defaultValue !== undefined) {
      draft[f.key] = f.options.defaultValue;
    } else if (f.type === 'range') {
      draft[f.key] = f.options?.min ?? 0;
    } else if (f.type === 'checkbox' && !f.options?.allowNull) {
      draft[f.key] = f.options?.booleanDefault === 'on' ? 1 : 0;
    } else {
      draft[f.key] = '';
    }
  });
  return isNew ? applyValueDependencyTransitions(library.fields, draft, draft, null, true) : draft;
}

function getFieldRuleFlags(
  field: FieldDef,
  draft: Record<string, CellValue | undefined>
): { isRequired: boolean; isReadonly: boolean; forceRequired: boolean; forceReadonly: boolean } {
  const rules = getFieldValueRules(field);
  let forceRequired = false;
  let forceReadonly = false;
  for (const r of rules) {
    if (r.action !== 'make_required' && r.action !== 'make_readonly') continue;
    if (evaluateConditionRule(r, field.key, draft, false)) {
      if (r.action === 'make_required') forceRequired = true;
      if (r.action === 'make_readonly') forceReadonly = true;
    }
  }
  return {
    isRequired: Boolean(field.required || forceRequired),
    isReadonly: Boolean(field.readonly || forceReadonly),
    forceRequired,
    forceReadonly,
  };
}

function applyValueDependencyTransitions(
  fields: FieldDef[],
  prevDraft: Record<string, CellValue>,
  nextDraft: Record<string, CellValue>,
  changedKey: string | null,
  isInitial = false
): Record<string, CellValue> {
  const working: Record<string, CellValue> = { ...nextDraft };
  const fired = new Set<string>();

  for (let pass = 0; pass < 3; pass++) {
    let anyChanged = false;
    for (const tf of fields) {
      if (isLayoutFieldType(tf.type) || ['formula', 'lookup', 'rollup'].includes(tf.type)) continue;
      if (pass === 0 && changedKey && tf.key === changedKey) continue;
      const rules = getFieldValueRules(tf);
      for (let idx = 0; idx < rules.length; idx++) {
        const rule = rules[idx];
        const ruleId = `${tf.id}:${rule.id || idx}`;
        if (fired.has(ruleId)) continue;
        if (rule.action === 'make_required' || rule.action === 'make_readonly') continue;

        const isMet = evaluateConditionRule(rule, tf.key, working, false);
        if (!isMet) continue;
        const wasMet = isInitial ? false : evaluateConditionRule(rule, tf.key, prevDraft, false);

        if (rule.action === 'copy_from_field') {
          const srcKey = rule.sourceFieldKey;
          if (!srcKey || srcKey === tf.key) continue;
          const srcChanged =
            (pass === 0 && srcKey === changedKey) ||
            (pass > 0 && working[srcKey] !== prevDraft[srcKey]);
          if (isInitial || !wasMet || srcChanged) {
            const copied = working[srcKey] ?? '';
            if (working[tf.key] !== copied) {
              working[tf.key] = copied;
              anyChanged = true;
            }
            fired.add(ruleId);
          }
        } else if (rule.action === 'set_value') {
          if (isInitial || !wasMet) {
            const rawVal = rule.targetValue ?? '';
            let coerced: CellValue = rawVal;
            if (
              tf.type === 'integer' ||
              tf.type === 'real' ||
              tf.type === 'range' ||
              tf.type === 'rating'
            ) {
              const n = Number(rawVal);
              coerced = rawVal.trim() !== '' && Number.isFinite(n) ? n : rawVal;
            } else if (tf.type === 'checkbox') {
              const low = rawVal.trim().toLowerCase();
              coerced =
                low === '1' || low === 'true' || low === 'yes' || low === 'on' ? 1 : 0;
            }
            if (working[tf.key] !== coerced) {
              working[tf.key] = coerced;
              anyChanged = true;
            }
            fired.add(ruleId);
          }
        } else if (rule.action === 'clear_value') {
          if (isInitial || !wasMet) {
            const cleared: CellValue = tf.type === 'checkbox' ? 0 : '';
            if (working[tf.key] !== cleared) {
              working[tf.key] = cleared;
              anyChanged = true;
            }
            fired.add(ruleId);
          }
        } else if (rule.action === 'append_text') {
          if (isInitial || !wasMet) {
            const extra = rule.targetValue ?? '';
            if (extra) {
              const cur =
                working[tf.key] === null || working[tf.key] === undefined
                  ? ''
                  : String(working[tf.key]);
              if (!cur.includes(extra)) {
                working[tf.key] = cur ? `${cur} ${extra}` : extra;
                anyChanged = true;
              }
            }
            fired.add(ruleId);
          }
        }
      }
    }
    if (!anyChanged) break;
  }

  return working;
}

/* -------------------------------------------------------------------------- */
/* Voice-to-Text Input Tile (Web Speech API with graceful fallback)           */
/* -------------------------------------------------------------------------- */

interface SpeechRecognitionResultLike {
  [index: number]: { transcript: string };
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

function getSpeechCtor(): (new () => SpeechRecognitionLike) | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function VoiceTileButton({
  disabled,
  mode = 'toggle',
  onTranscript,
}: {
  disabled?: boolean;
  mode?: 'toggle' | 'hold';
  onTranscript: (text: string) => void;
}) {
  const [listening, setListening] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const recRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    return () => {
      recRef.current?.stop();
    };
  }, []);

  const startListening = () => {
    if (disabled || listening) return;
    const Ctor = getSpeechCtor();
    if (!Ctor) {
      setUnsupported(true);
      setTimeout(() => setUnsupported(false), 3200);
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = navigator.language || 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const res = ev.results?.[0]?.[0]?.transcript;
        if (res) onTranscript(res);
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const stopListening = () => {
    if (!listening) return;
    try {
      recRef.current?.stop();
    } catch {
      /* ignore */
    }
    setListening(false);
  };

  const toggle = () => {
    if (mode === 'hold') return;
    if (listening) stopListening();
    else startListening();
  };

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={toggle}
      onPointerDown={mode === 'hold' ? startListening : undefined}
      onPointerUp={mode === 'hold' ? stopListening : undefined}
      onPointerLeave={mode === 'hold' ? stopListening : undefined}
      onPointerCancel={mode === 'hold' ? stopListening : undefined}
      title={
        unsupported
          ? 'Speech recognition not supported in this browser'
          : mode === 'hold'
            ? listening
              ? 'Release to save dictation'
              : 'Hold to speak, release to save'
            : listening
              ? 'Stop dictating'
              : 'Voice to text'
      }
      aria-label={
        mode === 'hold'
          ? 'Hold to dictate voice input'
          : listening
            ? 'Stop voice input'
            : 'Start voice input'
      }
      className={`h-[38px] w-[38px] rounded-lg border flex items-center justify-center shrink-0 transition-colors select-none touch-none ${
        listening
          ? 'border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger)] ring-2 ring-[var(--danger)]/20'
          : unsupported
          ? 'border-[var(--warning)] text-[var(--warning)]'
          : 'border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]'
      }`}
    >
      {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
    </button>
  );
}

function OcrTileButton({
  disabled,
  onInsert,
  onReplace,
}: {
  disabled?: boolean;
  onInsert: (text: string) => void;
  onReplace: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string>('');
  const [extracted, setExtracted] = useState<string>('');
  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);

  const handleFile = (file?: File | null) => {
    if (!file) return;
    setError(null);
    setExtracted('');
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        setError('Could not read the selected image.');
        return;
      }
      setPreview(dataUrl);
      const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (!match) {
        setError('Unsupported image encoding.');
        return;
      }
      setBusy(true);
      try {
        const res = await fetch('/api/ai/ocr', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mimeType: match[1], base64: match[2] }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data?.error || 'Text recognition failed.');
        }
        setExtracted(typeof data?.text === 'string' ? data.text.trim() : '');
        if (!data?.text?.trim()) {
          setError('No readable text was detected in this image.');
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to recognize text.');
      } finally {
        setBusy(false);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="shrink-0">
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          setOpen(true);
          setError(null);
        }}
        title="Image to text (OCR)"
        aria-label="Extract text from image"
        className="h-[38px] w-[38px] rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--accent)] flex items-center justify-center disabled:opacity-45 cursor-pointer transition-colors"
      >
        <ScanText className="w-4 h-4" />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/50"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[var(--border-default)] bg-[var(--bg-elevated)] shadow-2xl p-4 space-y-3 max-h-[88vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[14px] font-bold text-[var(--text-primary)]">
                <ScanText className="w-4 h-4 text-[var(--accent)]" />
                Image to Text (OCR)
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)] cursor-pointer"
                aria-label="Close OCR dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => fileRef.current?.click()}
                className="h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)] text-[12.5px] font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" /> Choose Image
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => camRef.current?.click()}
                className="h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)] text-[12.5px] font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" /> Take Photo
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  handleFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <input
                ref={camRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  handleFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>

            {preview && (
              <div className="rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-canvas)] max-h-40 flex items-center justify-center">
                <img src={preview} alt="OCR preview" className="max-h-40 w-auto object-contain" />
              </div>
            )}

            {busy && (
              <div className="flex items-center gap-2 text-[12.5px] text-[var(--text-secondary)]">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                Recognizing text from image…
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-3 py-2 text-[12px] text-[var(--danger)]">
                {error}
              </div>
            )}

            {extracted && (
              <div className="space-y-2">
                <label className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                  Extracted Text
                </label>
                <textarea
                  rows={5}
                  value={extracted}
                  onChange={(e) => setExtracted(e.target.value)}
                  className="w-full p-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onInsert(extracted);
                      setOpen(false);
                    }}
                    className="h-8 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[12px] font-medium text-[var(--text-primary)] cursor-pointer"
                  >
                    Append
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onReplace(extracted);
                      setOpen(false);
                    }}
                    className="h-8 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12px] font-semibold cursor-pointer"
                  >
                    Replace Value
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ColorTilePicker({
  onPick,
}: {
  onPick: (hex: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        title="Pick a color"
        aria-label="Open color picker tile"
        className="h-[38px] w-[38px] rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] flex items-center justify-center"
      >
        <Palette className="w-4 h-4" />
      </button>
      <TilePopover
        open={open}
        onClose={() => setOpen(false)}
        desktopClassName="right-0 top-10 p-2.5 w-44"
        mobileMaxWidthClassName="max-w-xs"
      >
        <div className="flex flex-col gap-2">
            <div className="grid grid-cols-4 gap-1.5">
              {LIBRARY_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => {
                    onPick(hex);
                    setOpen(false);
                  }}
                  className="w-7 h-7 rounded-md border border-black/10 hover:scale-105 transition-transform"
                  style={{ backgroundColor: hex }}
                  title={hex}
                />
              ))}
            </div>
            <label className="flex items-center justify-between text-[11px] text-[var(--text-muted)] pt-1 border-t border-[var(--border-subtle)] cursor-pointer">
              <span>Custom hex</span>
              <input
                type="color"
                onChange={(e) => onPick(e.target.value)}
                className="w-6 h-5 p-0 border-0 bg-transparent cursor-pointer"
              />
            </label>
        </div>
      </TilePopover>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* RecordDrawer                                                               */
/* -------------------------------------------------------------------------- */

export function RecordDrawer({
  library,
  record,
  isNew,
  initialPreset,
  siblingIds,
  allLibraries,
  allRecords,
  onClose,
  onSave,
  onDelete,
  onDuplicate,
  onNavigateRecord,
  onJumpToRecord,
  onAddLinkedChild,
  onAddFieldChoice,
  isFavorite = false,
  onToggleFavorite,
  canGoBack = false,
  backLabel,
  onBack,
  initialDraftOverride,
  isChildReturnFlow = false,
  onOpenDirectChild,
  revisions = [],
  onRollbackRevision,
  liveFlowCallbacks,
}: RecordDrawerProps) {
  const existingRows = allRecords[library.id] || [];
  const presetKey = initialPreset ? JSON.stringify(initialPreset) : '';
  const overrideKey = initialDraftOverride ? JSON.stringify(initialDraftOverride) : '';
  const [draft, setDraft] = useState<Record<string, CellValue>>(() =>
    initialDraftOverride
      ? { ...initialDraftOverride }
      : buildInitialDraft(library, record, isNew, existingRows, initialPreset)
  );
  const [dirty, setDirty] = useState(isNew || Boolean(initialDraftOverride));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [wfMenuOpen, setWfMenuOpen] = useState(false);
  const [manualWorkflows, setManualWorkflows] = useState<FlowWorkflow[]>(() => {
    try {
      return loadStoredWorkflows().filter((wf) => {
        const cfg = wf.triggerConfig || getDefaultTriggerConfig(wf.trigger);
        return cfg.mode === 'manual' && cfg.enabled !== false;
      });
    } catch {
      return [];
    }
  });
  useEffect(() => {
    const refresh = () => {
      setManualWorkflows(
        loadStoredWorkflows().filter((wf) => {
          const cfg = wf.triggerConfig || getDefaultTriggerConfig(wf.trigger);
          return cfg.mode === 'manual' && cfg.enabled !== false;
        })
      );
    };
    window.addEventListener(FLOWKIT_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(FLOWKIT_CHANGED_EVENT, refresh);
  }, []);
  const [calcFieldKey, setCalcFieldKey] = useState<string | null>(null);
  const [collapsedState, setCollapsedState] = useState<Record<string, boolean>>({});
  const [activePageByGroup, setActivePageByGroup] = useState<Record<string, string>>({});
  const [activeWizardByGroup, setActiveWizardByGroup] = useState<Record<string, string>>({});
  const activeRecordersRef = useRef<Record<string, () => Promise<MediaAsset | null>>>({});
  const [activeRecorderCount, setActiveRecorderCount] = useState(0);

  const registerActiveRecorder = (
    fieldKey: string,
    stopAndSave: (() => Promise<MediaAsset | null>) | null
  ) => {
    if (stopAndSave) {
      activeRecordersRef.current[fieldKey] = stopAndSave;
    } else {
      delete activeRecordersRef.current[fieldKey];
    }
    setActiveRecorderCount(Object.keys(activeRecordersRef.current).length);
  };

  useEffect(() => {
    setDraft(
      initialDraftOverride
        ? { ...initialDraftOverride }
        : buildInitialDraft(library, record, isNew, allRecords[library.id] || [], initialPreset)
    );
    setDirty(isNew || Boolean(initialDraftOverride));
    setError(null);
    setConfirmDelete(false);
    activeRecordersRef.current = {};
    setActiveRecorderCount(0);
    // Depend only on identity keys so background library object updates never wipe typed Notes/text
  }, [library.id, record?.__id, isNew, presetKey, overrideKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSaveRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (calcFieldKey) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveRef.current?.();
        return;
      }
      if (mod && e.key === 'Enter') {
        e.preventDefault();
        handleSaveRef.current?.();
        return;
      }
      if (mod && e.key.toLowerCase() === 'd' && !isNew && record && onDuplicate) {
        e.preventDefault();
        onDuplicate(record);
        return;
      }
      if (e.altKey && e.key === 'ArrowUp' && !isNew && record) {
        const idx = siblingIds.indexOf(record.__id);
        if (idx > 0) {
          e.preventDefault();
          onNavigateRecord(siblingIds[idx - 1]);
        }
        return;
      }
      if (e.altKey && e.key === 'ArrowDown' && !isNew && record) {
        const idx = siblingIds.indexOf(record.__id);
        if (idx >= 0 && idx < siblingIds.length - 1) {
          e.preventDefault();
          onNavigateRecord(siblingIds[idx + 1]);
        }
        return;
      }
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, calcFieldKey, isNew, record, onDuplicate, siblingIds, onNavigateRecord]);

  const setVal = (key: string, value: CellValue) => {
    setDraft((prev) => {
      const next = { ...prev, [key]: value };
      return applyValueDependencyTransitions(library.fields, prev, next, key, false);
    });
    setDirty(true);
    setError(null);
  };

  const fieldById = useMemo(
    () => new Map(library.fields.map((f) => [f.id, f])),
    [library.fields]
  );

  const childrenByParent = useMemo(() => {
    const map = new Map<string, FieldDef[]>();
    library.fields.forEach((f) => {
      if (f.parentId && fieldById.has(f.parentId)) {
        if (!map.has(f.parentId)) map.set(f.parentId, []);
        map.get(f.parentId)!.push(f);
      }
    });
    return map;
  }, [library.fields, fieldById]);

  const sections = useMemo(() => {
    const map = new Map<string, FieldDef[]>();
    library.fields.forEach((f) => {
      // Only place top-level fields inside section groups; children render inside their parent container
      if (f.parentId && fieldById.has(f.parentId)) return;
      const sec = f.section?.trim() || 'Details';
      if (!map.has(sec)) map.set(sec, []);
      map.get(sec)!.push(f);
    });
    return Array.from(map.entries());
  }, [library.fields, fieldById]);

  const linkedChildren = useMemo(() => {
    if (isNew || !record) return [];
    const results: Array<{ childLib: LibraryDef; fkField: FieldDef; rows: RecordRow[] }> = [];
    allLibraries.forEach((otherLib) => {
      otherLib.fields.forEach((f) => {
        if (f.type === 'relation' && f.options?.targetLibraryId === library.id) {
          const rows = (allRecords[otherLib.id] || []).filter(
            (r) => String(r[f.key] ?? '') === record.__id
          );
          results.push({ childLib: otherLib, fkField: f, rows });
        }
      });
    });
    return results;
  }, [allLibraries, allRecords, library.id, record, isNew]);

  const currentIdx = record ? siblingIds.indexOf(record.__id) : -1;
  const hasPrev = !isNew && currentIdx > 0;
  const hasNext = !isNew && currentIdx >= 0 && currentIdx < siblingIds.length - 1;

  const handleSave = async (e?: React.FormEvent, keepOpen = false) => {
    if (e) e.preventDefault();
    if (saving) return;
    setError(null);
    setSavedNotice(null);
    setSaving(true);
    try {
      let nextDraft = draft;
      const recorderEntries = Object.entries(activeRecordersRef.current);
      if (recorderEntries.length > 0) {
        const stopped = await Promise.all(
          recorderEntries.map(async ([fieldKey, stopAndSave]) => ({
            fieldKey,
            asset: await stopAndSave().catch(() => null),
          }))
        );
        const patched = { ...draft };
        let anySaved = false;
        for (const { fieldKey, asset } of stopped) {
          if (asset) {
            patched[fieldKey] = asset;
            anySaved = true;
          }
        }
        if (anySaved) {
          nextDraft = patched;
          setDraft(patched);
          setDirty(true);
        }
      }

      for (const f of library.fields) {
        if (isLayoutFieldType(f.type)) continue;
        if (f.hiddenInForm) continue;
        if (!evaluateFieldVisibility(f, nextDraft)) continue;
        const ruleFlags = getFieldRuleFlags(f, nextDraft);
        if (['formula', 'lookup', 'rollup'].includes(f.type) || ruleFlags.isReadonly) continue;
        const v = nextDraft[f.key];
        const strV = typeof v === 'string' ? v.trim() : v === null || v === undefined ? '' : String(v);
        const isEmptyList = (f.type === 'multiselect' || f.type === 'checkbox_group' || f.type === 'list') && strV === '[]';
        if (ruleFlags.isRequired && (strV === '' || isEmptyList)) {
          setError(`"${f.label}" is required.`);
          return;
        }
        if (['text', 'textarea', 'email', 'url', 'tel', 'address'].includes(f.type)) {
          const limitStatus = getTextLimitStatus(f, v);
          if (limitStatus.hasError && limitStatus.warningMessage) {
            setError(`"${f.label}": ${limitStatus.warningMessage}.`);
            return;
          }
        }
        if (f.options?.unique && strV !== '' && !isEmptyList) {
          const dup = findUniqueConflict(f, v, existingRows, record?.__id);
          if (dup) {
            setError(`"${f.label}" must be unique — another record already has a matching value ("${strV}").`);
            return;
          }
        }
        if (f.type === 'json' && strV) {
          try {
            JSON.parse(strV);
          } catch {
            setError(`"${f.label}" contains invalid JSON.`);
            return;
          }
        }
        if (f.type === 'url' && strV && !isSafeHttpUrl(strV)) {
          setError(`"${f.label}" must start with http:// or https://.`);
          return;
        }
        const validationErr = validateFieldValue(f, v);
        if (validationErr) {
          setError(validationErr);
          return;
        }
      }

      // Record prefix & suffix into saved value when opted in
      let payloadDraft = nextDraft;
      let psPatched = false;
      const cloned: Record<string, CellValue> = { ...nextDraft };
      for (const f of library.fields) {
        if (isLayoutFieldType(f.type)) continue;
        if (!f.options?.recordPrefixSuffix) continue;
        const pfx = f.options?.prefix || '';
        const sfx = f.options?.suffix || '';
        if (!pfx && !sfx) continue;
        const cur = cloned[f.key];
        if (cur === null || cur === undefined || cur === '') continue;
        let s = String(cur);
        if (pfx && !s.startsWith(pfx)) s = `${pfx}${s}`;
        if (sfx && !s.endsWith(sfx)) s = `${s}${sfx}`;
        if (s !== String(cur)) {
          cloned[f.key] = s;
          psPatched = true;
        }
      }
      if (psPatched) payloadDraft = cloned;

      const result = await onSave(payloadDraft, isNew, record?.__id, keepOpen);
      if (result && !result.ok) {
        setError(result.error || 'Could not save record to local storage. Please try again.');
        return;
      }
      if (keepOpen) {
        if (isNew) {
          const nextRows = [
            {
              __id: result?.recordId || `tmp_${Date.now()}`,
              __createdAt: new Date().toISOString(),
              __updatedAt: new Date().toISOString(),
              ...payloadDraft,
            } as RecordRow,
            ...existingRows,
          ];
          setDraft(buildInitialDraft(library, null, true, nextRows));
          setSavedNotice(`Saved ${library.singularName}! Ready for the next entry.`);
        } else {
          setSavedNotice('Changes saved.');
        }
        setDirty(false);
        setTimeout(() => setSavedNotice(null), 2600);
      } else {
        setDirty(false);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not save record to local storage. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  handleSaveRef.current = () => {
    if (!saving && (dirty || isNew || activeRecorderCount > 0)) {
      void handleSave(undefined, false);
    }
  };

  const titleText = isNew
    ? `New ${library.singularName}`
    : summarizeRecordTitle(library, { ...(record || { __id: '', __createdAt: '', __updatedAt: '' }), ...draft });

  const calcField = calcFieldKey ? library.fields.find((f) => f.key === calcFieldKey) : null;
  const formCustomStyle = {
    ...(parseSafeInlineCss(library.formCss) || {}),
    ...fieldStyleToCss(library.formStyle),
  } as React.CSSProperties;
  const formTheme = library.formTheme;

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-black/30 sm:backdrop-blur-[1px] lg:bg-black/10"
        onClick={onClose}
      />

      <aside
        role="dialog"
        aria-label={titleText}
        className="fixed inset-y-0 right-0 z-50 w-full max-w-[640px] h-full pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] bg-[var(--bg-surface)] border-l border-[var(--border-default)] shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-3 sm:px-5 py-2.5 sm:py-3 border-b border-[var(--border-default)] flex items-center gap-1.5 sm:gap-2 shrink-0 bg-[var(--bg-surface)] min-w-0">
          {canGoBack && onBack && (
            <button
              type="button"
              onClick={onBack}
              className="h-8 px-2 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] inline-flex items-center gap-1 text-[12px] font-medium shrink-0 cursor-pointer"
              title={backLabel ? `Back to ${backLabel}` : 'Back to previous record'}
            >
              <ChevronLeft className="w-4 h-4" />
              <span className="hidden sm:inline max-w-[96px] truncate">{backLabel || 'Back'}</span>
            </button>
          )}
          <div
            className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0"
            style={{ backgroundColor: library.color }}
          >
            <LibraryIcon name={library.icon} className="w-3.5 h-3.5" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-medium text-[var(--text-muted)] truncate">
              {library.name}
            </div>
            <h2 className="text-[15px] font-bold text-[var(--text-primary)] truncate leading-tight">
              {titleText}
            </h2>
          </div>

          {!isNew && record && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={!hasPrev}
                onClick={() => hasPrev && onNavigateRecord(siblingIds[currentIdx - 1])}
                className="w-8 h-8 rounded-lg hover:bg-[var(--bg-hover)] disabled:opacity-30 flex items-center justify-center text-[var(--text-secondary)]"
                title="Previous record"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={!hasNext}
                onClick={() => hasNext && onNavigateRecord(siblingIds[currentIdx + 1])}
                className="w-8 h-8 rounded-lg hover:bg-[var(--bg-hover)] disabled:opacity-30 flex items-center justify-center text-[var(--text-secondary)]"
                title="Next record"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <div className="w-px h-5 bg-[var(--border-subtle)] mx-0.5" />
              {onToggleFavorite && (
                <button
                  type="button"
                  onClick={onToggleFavorite}
                  className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                    isFavorite
                      ? 'text-amber-500 bg-amber-500/10 hover:bg-amber-500/20'
                      : 'hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]'
                  }`}
                  title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                  aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                >
                  <Star className={`w-3.5 h-3.5 ${isFavorite ? 'fill-amber-500' : ''}`} />
                </button>
              )}
              {liveFlowCallbacks && manualWorkflows.length > 0 && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setWfMenuOpen((o) => !o)}
                    className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                      wfMenuOpen
                        ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                        : 'hover:bg-[var(--bg-hover)] text-amber-500'
                    }`}
                    title="Run manual workflow on this record"
                    aria-label="Run workflow"
                  >
                    <Zap className="w-3.5 h-3.5 fill-current" />
                  </button>
                  {wfMenuOpen && (
                    <div className="absolute right-0 top-9 z-50 w-56 rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] shadow-xl p-1.5 space-y-0.5">
                      <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--text-faint)]">
                        Run Workflow
                      </div>
                      {manualWorkflows.map((wf) => (
                        <button
                          key={wf.id}
                          type="button"
                          onClick={() => {
                            setWfMenuOpen(false);
                            const vars = buildVarsFromRecord(record, {
                              eventType: 'button_clicked',
                              libraryId: library.id,
                            });
                            vars['event.library'] = library.name;
                            void executeFlowWorkflowLive(wf, liveFlowCallbacks, {
                              triggerSource: `manual:${library.name}`,
                              initialVars: vars,
                              dryRun: false,
                            }).then((log) => {
                              liveFlowCallbacks.showToast(
                                log.status === 'error'
                                  ? `Workflow failed: ${log.errorMessage || wf.name}`
                                  : `Ran "${wf.name}"`
                              );
                            });
                          }}
                          className="w-full text-left px-2.5 py-2 rounded-lg text-[12px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)] flex items-center gap-2 cursor-pointer"
                        >
                          <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          <span className="truncate">{wf.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <button
                type="button"
                onClick={() => onDuplicate(record)}
                className="w-8 h-8 rounded-lg hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-secondary)]"
                title="Duplicate record"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="w-8 h-8 rounded-lg hover:bg-[var(--bg-hover)] hidden sm:flex items-center justify-center text-[var(--text-secondary)]"
                title="Print record"
              >
                <Printer className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setHistoryOpen((o) => !o)}
                className={`relative w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                  historyOpen
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]'
                }`}
                title="Revision history & rollback"
                aria-label="Revision history"
              >
                <History className="w-3.5 h-3.5" />
                {revisions.length > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-[var(--accent)] text-white text-[9px] font-bold flex items-center justify-center">
                    {revisions.length > 9 ? '9+' : revisions.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete((c) => !c)}
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                  confirmDelete
                    ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                    : 'hover:bg-[var(--danger-soft)] text-[var(--text-secondary)] hover:text-[var(--danger)]'
                }`}
                title="Move record to Recycle Bin"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-secondary)] shrink-0 ml-1"
            aria-label="Close inspector"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {historyOpen && record && !isNew && (
          <div className="px-4 py-3 bg-[var(--bg-subtle)] border-b border-[var(--border-default)] shrink-0 max-h-64 overflow-y-auto space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--text-primary)]">
                <History className="w-3.5 h-3.5 text-[var(--accent)]" />
                Revision history ({revisions.length})
              </div>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Close
              </button>
            </div>
            {revisions.length === 0 ? (
              <p className="text-[12px] text-[var(--text-muted)] py-1">
                No previous edits recorded yet. Future saves will capture field-by-field changes for one-click rollback.
              </p>
            ) : (
              <div className="space-y-2">
                {revisions.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[11.5px] font-semibold text-[var(--text-primary)]">
                          {new Date(entry.timestamp).toLocaleString()}
                        </span>
                        <span className="ml-2 text-[10.5px] text-[var(--text-faint)]">
                          {entry.author || 'Local'}
                        </span>
                      </div>
                      {onRollbackRevision && (
                        <button
                          type="button"
                          onClick={() => {
                            onRollbackRevision(entry);
                            setHistoryOpen(false);
                          }}
                          className="h-6 px-2 rounded-md border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-semibold hover:opacity-90 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                          title="Restore old values from before this change"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Rollback
                        </button>
                      )}
                    </div>
                    <div className="space-y-1">
                      {entry.changes.map((ch, ci) => (
                        <div key={`${entry.id}-${ch.fieldKey}-${ci}`} className="text-[11.5px] flex flex-wrap items-baseline gap-1.5">
                          <span className="font-medium text-[var(--text-secondary)]">{ch.label}:</span>
                          <span className="px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 line-through max-w-[180px] truncate">
                            {ch.oldValue === null || ch.oldValue === undefined || ch.oldValue === '' ? '(empty)' : String(ch.oldValue)}
                          </span>
                          <span className="text-[var(--text-faint)]">→</span>
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 max-w-[180px] truncate">
                            {ch.newValue === null || ch.newValue === undefined || ch.newValue === '' ? '(empty)' : String(ch.newValue)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {confirmDelete && record && !isNew && (
          <div className="px-5 py-3 bg-[var(--danger-soft)] border-b border-[var(--danger)]/20 flex items-center justify-between gap-3 shrink-0">
            <span className="text-[13px] font-medium text-[var(--danger)]">
              Move this {library.singularName.toLowerCase()} to Recycle Bin?
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="h-7 px-3 rounded-md text-[12px] font-medium bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-primary)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => onDelete(record.__id)}
                className="h-7 px-3 rounded-md text-[12px] font-medium bg-[var(--danger)] text-white hover:opacity-90"
              >
                Move to Trash
              </button>
            </div>
          </div>
        )}

        <form
          onSubmit={handleSave}
          style={{
            backgroundColor: formTheme?.bgColor || undefined,
            borderRadius: formTheme?.borderRadius || undefined,
            ...(formCustomStyle || {}),
          }}
          className="fb-styled-field flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-3.5 sm:px-5 py-4 sm:py-5 pb-24 space-y-6"
        >
          {error && (
            <div className="px-3.5 py-2.5 rounded-lg bg-[var(--danger-soft)] border border-[var(--danger)]/25 text-[13px] text-[var(--danger)]">
              {error}
            </div>
          )}

          {sections.map(([sectionName, topFields]) => {
            const buildContainerStyle = (ls?: LayoutContainerStyle, customCss?: string): React.CSSProperties => {
              const s: React.CSSProperties = {};
              if (ls?.bgColor) s.backgroundColor = ls.bgColor;
              if (ls?.borderColor) s.borderColor = ls.borderColor;
              if (ls?.borderWidth) {
                s.borderWidth = ls.borderWidth;
                s.borderStyle = 'solid';
              }
              if (ls?.borderRadius) s.borderRadius = ls.borderRadius;
              if (ls?.textColor) s.color = ls.textColor;
              if (ls?.padding) s.padding = ls.padding;
              if (ls?.gap) s.gap = ls.gap;
              if (ls?.align) {
                s.alignItems =
                  ls.align === 'start' ? 'flex-start' : ls.align === 'end' ? 'flex-end' : ls.align;
              }
              if (ls?.justify) {
                s.justifyContent =
                  ls.justify === 'start'
                    ? 'flex-start'
                    : ls.justify === 'end'
                    ? 'flex-end'
                    : ls.justify === 'between'
                    ? 'space-between'
                    : ls.justify;
              }
              const parsed = parseSafeInlineCss(customCss);
              return parsed ? { ...s, ...parsed } : s;
            };

            const isFullWidthField = (field: FieldDef) =>
              field.width === 'full' ||
              [
                'textarea',
                'range',
                'multiselect',
                'checkbox_group',
                'radio',
                'list',
                'address',
                'location',
                'contact',
                'json',
                'file',
                'camera',
                'audio',
                'video',
                'signature',
                'draw',
                'barcode',
                'layout_row',
                'layout_page',
                'layout_collapse',
                'layout_accordion',
                'layout_wizard',
                'layout_fork',
                'layout_spacer',
              ].includes(field.type);

            const renderFieldList = (
              list: FieldDef[],
              groupKey: string,
              insideContainer = false
            ): React.ReactNode[] => {
              const visible = list.filter((f) => !f.hiddenInForm && evaluateFieldVisibility(f, draft));
              const nodes: React.ReactNode[] = [];
              let pageGroup: FieldDef[] = [];
              let wizardGroup: FieldDef[] = [];

              const flushPageGroup = (keySuffix: string) => {
                if (pageGroup.length === 0) return;
                const pages = pageGroup;
                pageGroup = [];
                const gKey = `${groupKey}:${keySuffix}`;
                const activeId = activePageByGroup[gKey] && pages.some((p) => p.id === activePageByGroup[gKey])
                  ? activePageByGroup[gKey]
                  : pages[0].id;
                const activeIdx = Math.max(0, pages.findIndex((p) => p.id === activeId));
                const activePage = pages[activeIdx];
                const pageStyle = buildContainerStyle(
                  activePage.options?.layoutStyle,
                  activePage.options?.customCss
                );
                const pageChildren = childrenByParent.get(activePage.id) || [];

                nodes.push(
                  <div
                    key={gKey}
                    className={`${insideContainer ? 'w-full' : 'sm:col-span-2'} rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] overflow-hidden min-w-0`}
                  >
                    <div className="flex items-center gap-1 p-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] overflow-x-auto">
                      {pages.map((p, pi) => {
                        const isAct = p.id === activePage.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() =>
                              setActivePageByGroup((prev) => ({ ...prev, [gKey]: p.id }))
                            }
                            style={
                              isAct && p.options?.layoutStyle?.textColor
                                ? { color: p.options.layoutStyle.textColor }
                                : undefined
                            }
                            className={`h-7 px-3 rounded-lg text-[12px] font-medium whitespace-nowrap transition-colors shrink-0 ${
                              isAct
                                ? 'bg-[var(--bg-surface)] text-[var(--accent)] shadow-xs'
                                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {p.options?.pageTitle || p.label || `Page ${pi + 1}`}
                          </button>
                        );
                      })}
                    </div>

                    <div
                      style={pageStyle}
                      className="p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-4 min-w-0"
                    >
                      {pageChildren.length === 0 ? (
                        <p className="sm:col-span-2 text-[12px] text-[var(--text-faint)] italic">
                          No fields assigned to this page yet. Open Design Mode and set a field&apos;s container to &quot;{activePage.label}&quot;.
                        </p>
                      ) : (
                        renderFieldList(pageChildren, activePage.id, false)
                      )}
                    </div>

                    {pages.length > 1 && (
                      <div className="px-3 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 flex items-center justify-between gap-2 text-[11.5px]">
                        <button
                          type="button"
                          disabled={activeIdx === 0}
                          onClick={() =>
                            setActivePageByGroup((prev) => ({
                              ...prev,
                              [gKey]: pages[activeIdx - 1].id,
                            }))
                          }
                          className="h-7 px-2.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] disabled:opacity-35 inline-flex items-center gap-1"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" /> Prev
                        </button>
                        <span className="font-mono text-[var(--text-muted)]">
                          {activeIdx + 1} / {pages.length}
                        </span>
                        <button
                          type="button"
                          disabled={activeIdx === pages.length - 1}
                          onClick={() =>
                            setActivePageByGroup((prev) => ({
                              ...prev,
                              [gKey]: pages[activeIdx + 1].id,
                            }))
                          }
                          className="h-7 px-2.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] disabled:opacity-35 inline-flex items-center gap-1"
                        >
                          Next <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              };

              const flushWizardGroup = (keySuffix: string) => {
                if (wizardGroup.length === 0) return;
                const steps = wizardGroup;
                wizardGroup = [];
                const gKey = `${groupKey}:${keySuffix}`;
                const activeId =
                  activeWizardByGroup[gKey] && steps.some((s) => s.id === activeWizardByGroup[gKey])
                    ? activeWizardByGroup[gKey]
                    : steps[0].id;
                const activeIdx = Math.max(0, steps.findIndex((s) => s.id === activeId));
                const activeStep = steps[activeIdx];
                const stepStyle = buildContainerStyle(
                  activeStep.options?.layoutStyle,
                  activeStep.options?.customCss
                );
                const stepChildren = childrenByParent.get(activeStep.id) || [];
                const pct = Math.round(((activeIdx + 1) / steps.length) * 100);

                nodes.push(
                  <div
                    key={gKey}
                    className={`${insideContainer ? 'w-full' : 'sm:col-span-2'} rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] overflow-hidden min-w-0`}
                  >
                    <div className="px-3.5 pt-3 pb-2 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">
                          Step {activeIdx + 1} of {steps.length}:{' '}
                          {activeStep.options?.wizardStepTitle || activeStep.label}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--accent)] font-semibold shrink-0">
                          {pct}%
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[var(--border-default)] overflow-hidden">
                        <div
                          className="h-full bg-[var(--accent)] transition-all duration-200"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                        {steps.map((st, si) => {
                          const isAct = st.id === activeStep.id;
                          return (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() =>
                                setActiveWizardByGroup((prev) => ({ ...prev, [gKey]: st.id }))
                              }
                              className={`h-6 px-2.5 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                                isAct
                                  ? 'bg-[var(--accent)] text-white'
                                  : si < activeIdx
                                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                    : 'bg-[var(--bg-surface)] text-[var(--text-muted)]'
                              }`}
                            >
                              {si + 1}. {st.options?.wizardStepTitle || st.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div
                      style={stepStyle}
                      className="p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-4 min-w-0"
                    >
                      {stepChildren.length === 0 ? (
                        <p className="sm:col-span-2 text-[12px] text-[var(--text-faint)] italic">
                          No fields assigned to this wizard step yet.
                        </p>
                      ) : (
                        renderFieldList(stepChildren, activeStep.id, false)
                      )}
                    </div>

                    {steps.length > 1 && (
                      <div className="px-3.5 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 flex items-center justify-between gap-2 text-[11.5px]">
                        <button
                          type="button"
                          disabled={activeIdx === 0}
                          onClick={() =>
                            setActiveWizardByGroup((prev) => ({
                              ...prev,
                              [gKey]: steps[activeIdx - 1].id,
                            }))
                          }
                          className="h-7 px-3 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] disabled:opacity-35 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" /> Back
                        </button>
                        <button
                          type="button"
                          disabled={activeIdx === steps.length - 1}
                          onClick={() =>
                            setActiveWizardByGroup((prev) => ({
                              ...prev,
                              [gKey]: steps[activeIdx + 1].id,
                            }))
                          }
                          className="h-7 px-3 rounded-md bg-[var(--accent)] text-white disabled:opacity-35 inline-flex items-center gap-1 cursor-pointer"
                        >
                          Next <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              };

              visible.forEach((field) => {
                if (field.type === 'layout_page') {
                  flushWizardGroup(`wiz-${field.id}`);
                  pageGroup.push(field);
                  return;
                }
                if (field.type === 'layout_wizard') {
                  flushPageGroup(`pages-${field.id}`);
                  wizardGroup.push(field);
                  return;
                }
                flushPageGroup(`pages-${field.id}`);
                flushWizardGroup(`wiz-${field.id}`);
                nodes.push(renderSingleField(field, insideContainer));
              });
              flushPageGroup('pages-end');
              flushWizardGroup('wiz-end');
              return nodes;
            };

            const renderSingleField = (field: FieldDef, insideContainer = false): React.ReactNode => {
              const isFull = isFullWidthField(field);
              const spanCls = insideContainer
                ? `${isFull ? 'sm:col-span-full' : ''} w-full min-w-0`
                : `${isFull ? 'sm:col-span-2' : 'sm:col-span-1'} min-w-0`;

              if (field.type === 'layout_spacer') {
                const h = Math.max(4, Number(field.options?.spacerHeight ?? 24));
                const showLine = field.options?.showDivider !== false;
                const ls = field.options?.layoutStyle;
                const customStyle = {
                  ...(parseSafeInlineCss(field.options?.customCss) || {}),
                  ...fieldStyleToCss(field.options?.fieldStyle),
                } as React.CSSProperties;
                return (
                  <div
                    key={field.id}
                    style={{
                      minHeight: h,
                      padding: ls?.padding || undefined,
                      backgroundColor: ls?.bgColor || undefined,
                      borderRadius: ls?.borderRadius || undefined,
                      ...customStyle,
                    }}
                    className={`${spanCls} flex items-center gap-2`}
                  >
                    {showLine && (
                      <div
                        className="flex-1"
                        style={{
                          borderTopStyle: 'solid',
                          borderTopWidth: ls?.borderWidth || '1px',
                          borderTopColor: ls?.borderColor || 'var(--border-default)',
                        }}
                      />
                    )}
                    {field.label && field.label !== 'Spacer / divider' && (
                      <span
                        className="text-[11px] font-medium uppercase tracking-[0.05em] text-[var(--text-faint)] shrink-0"
                        style={{ color: ls?.textColor || undefined }}
                      >
                        {field.label}
                      </span>
                    )}
                    {showLine && field.label && field.label !== 'Spacer / divider' && (
                      <div
                        className="flex-1"
                        style={{
                          borderTopStyle: 'solid',
                          borderTopWidth: ls?.borderWidth || '1px',
                          borderTopColor: ls?.borderColor || 'var(--border-default)',
                        }}
                      />
                    )}
                  </div>
                );
              }

              if (field.type === 'layout_text') {
                const tag = field.options?.freeTextTag || 'p';
                const content = field.options?.freeTextContent || field.label || '';
                const ls = field.options?.layoutStyle;
                const visualStyle = {
                  backgroundColor: ls?.bgColor || undefined,
                  color: ls?.textColor || undefined,
                  padding: ls?.padding || undefined,
                  borderRadius: ls?.borderRadius || undefined,
                  borderColor: ls?.borderColor || undefined,
                  borderWidth: ls?.borderWidth || undefined,
                  ...(ls?.borderWidth ? { borderStyle: 'solid' } : {}),
                  ...(parseSafeInlineCss(field.options?.customCss) || {}),
                  ...fieldStyleToCss(field.options?.fieldStyle),
                } as React.CSSProperties;

                const baseCls =
                  tag === 'h2'
                    ? 'text-[17px] font-bold tracking-tight text-[var(--text-primary)]'
                    : tag === 'h3'
                    ? 'text-[14.5px] font-semibold text-[var(--text-primary)]'
                    : tag === 'callout'
                    ? 'text-[13px] leading-relaxed rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] text-[var(--text-primary)] px-3.5 py-2.5'
                    : 'text-[13px] leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap';

                return (
                  <div key={field.id} style={visualStyle} className={`${spanCls} ${baseCls}`}>
                    {content}
                  </div>
                );
              }

              if (field.type === 'layout_row') {
                const cols = Math.max(1, Math.min(4, Number(field.options?.layoutColumns ?? 2)));
                const gridColsCls =
                  cols === 1
                    ? 'grid-cols-1'
                    : cols === 3
                    ? 'grid-cols-1 sm:grid-cols-3'
                    : cols === 4
                    ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
                    : 'grid-cols-1 sm:grid-cols-2';
                const ls = field.options?.layoutStyle;
                const containerStyle = buildContainerStyle(ls, field.options?.customCss);
                const children = childrenByParent.get(field.id) || [];
                return (
                  <div
                    key={field.id}
                    style={containerStyle}
                    className={`${spanCls} rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)]/50 p-3 space-y-2.5`}
                  >
                    {field.label && (
                      <div
                        className="text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]"
                        style={{ color: ls?.textColor || undefined }}
                      >
                        {field.label}
                      </div>
                    )}
                    {children.length === 0 ? (
                      <p className="text-[12px] text-[var(--text-faint)] italic">
                        Empty row container — assign fields to &quot;{field.label}&quot; in Design Mode.
                      </p>
                    ) : (
                      <div
                        className={`grid ${gridColsCls} gap-3 min-w-0`}
                        style={{ gap: ls?.gap || undefined }}
                      >
                        {renderFieldList(children, field.id, true)}
                      </div>
                    )}
                  </div>
                );
              }

              if (field.type === 'layout_column') {
                const ls = field.options?.layoutStyle;
                const containerStyle = buildContainerStyle(ls, field.options?.customCss);
                const children = childrenByParent.get(field.id) || [];
                return (
                  <div
                    key={field.id}
                    style={containerStyle}
                    className={`${spanCls} rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)]/50 p-3 flex flex-col gap-3`}
                  >
                    {field.label && (
                      <div
                        className="text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]"
                        style={{ color: ls?.textColor || undefined }}
                      >
                        {field.label}
                      </div>
                    )}
                    {children.length === 0 ? (
                      <p className="text-[12px] text-[var(--text-faint)] italic">
                        Empty column container — assign fields to &quot;{field.label}&quot; in Design Mode.
                      </p>
                    ) : (
                      renderFieldList(children, field.id, true)
                    )}
                  </div>
                );
              }

              if (field.type === 'layout_accordion') {
                const ls = field.options?.layoutStyle;
                const containerStyle = buildContainerStyle(ls, field.options?.customCss);
                const siblingAccordions = library.fields.filter(
                  (f) => f.type === 'layout_accordion' && (f.parentId || '') === (field.parentId || '')
                );
                const isCollapsed =
                  collapsedState[field.id] !== undefined
                    ? collapsedState[field.id]
                    : Boolean(field.options?.defaultCollapsed);
                const children = childrenByParent.get(field.id) || [];
                return (
                  <div
                    key={field.id}
                    style={{
                      backgroundColor: containerStyle.backgroundColor,
                      borderColor: containerStyle.borderColor,
                      borderWidth: containerStyle.borderWidth,
                      borderStyle: containerStyle.borderStyle,
                      borderRadius: containerStyle.borderRadius,
                      color: containerStyle.color,
                    }}
                    className={`${spanCls} rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)]/60 overflow-hidden`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedState((prev) => {
                          const next = { ...prev };
                          const willOpen = isCollapsed;
                          if (willOpen) {
                            siblingAccordions.forEach((sib) => {
                              next[sib.id] = sib.id !== field.id;
                            });
                          } else {
                            next[field.id] = true;
                          }
                          return next;
                        })
                      }
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)]/60 transition-colors cursor-pointer"
                    >
                      <span
                        className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate"
                        style={{ color: ls?.textColor || undefined }}
                      >
                        {field.options?.accordionTitle || field.label}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-[var(--text-muted)] shrink-0 transition-transform ${
                          isCollapsed ? '-rotate-90' : 'rotate-0'
                        }`}
                      />
                    </button>
                    {!isCollapsed && (
                      <div
                        style={{
                          padding: ls?.padding || '12px',
                          gap: ls?.gap || '14px',
                          ...(parseSafeInlineCss(field.options?.customCss) || {}),
                        }}
                        className="border-t border-[var(--border-subtle)] grid grid-cols-1 sm:grid-cols-2 min-w-0"
                      >
                        {children.length === 0 ? (
                          <p className="sm:col-span-2 text-[12px] text-[var(--text-faint)] italic">
                            Empty accordion panel — assign fields inside it in Design Mode.
                          </p>
                        ) : (
                          renderFieldList(children, field.id, false)
                        )}
                      </div>
                    )}
                  </div>
                );
              }

              if (field.type === 'layout_fork') {
                const fKey = field.options?.forkFieldKey || '';
                const fOp = field.options?.forkOp || 'eq';
                const fVal = (field.options?.forkValue ?? '').toLowerCase();
                const rawActual = fKey ? draft[fKey] : undefined;
                const actualStr =
                  rawActual === null || rawActual === undefined
                    ? ''
                    : Array.isArray(rawActual)
                      ? rawActual.join(', ')
                      : String(rawActual);
                const actualLow = actualStr.toLowerCase();
                let branchMatch = !fKey;
                if (fKey) {
                  if (fOp === 'is_not_empty') branchMatch = actualStr.trim() !== '';
                  else if (fOp === 'is_empty') branchMatch = actualStr.trim() === '';
                  else if (fOp === 'eq') branchMatch = actualLow === fVal;
                  else if (fOp === 'neq') branchMatch = actualLow !== fVal;
                  else if (fOp === 'contains') branchMatch = actualLow.includes(fVal);
                  else if (fOp === 'not_contains') branchMatch = !actualLow.includes(fVal);
                }
                if (!branchMatch) return null;
                const ls = field.options?.layoutStyle;
                const containerStyle = buildContainerStyle(ls, field.options?.customCss);
                const children = childrenByParent.get(field.id) || [];
                return (
                  <div
                    key={field.id}
                    style={containerStyle}
                    className={`${spanCls} rounded-xl border border-dashed border-[var(--accent)]/50 bg-[var(--accent-soft)]/25 p-3 space-y-2.5`}
                  >
                    <div className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--accent)]">
                      {field.label || 'Conditional Branch'}
                    </div>
                    {children.length === 0 ? (
                      <p className="text-[12px] text-[var(--text-faint)] italic">
                        Empty branch — assign fields to &quot;{field.label}&quot; in Design Mode.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                        {renderFieldList(children, field.id, false)}
                      </div>
                    )}
                  </div>
                );
              }

              if (field.type === 'layout_collapse') {
                const ls = field.options?.layoutStyle;
                const containerStyle = buildContainerStyle(ls, field.options?.customCss);
                const isCollapsed =
                  collapsedState[field.id] !== undefined
                    ? collapsedState[field.id]
                    : Boolean(field.options?.defaultCollapsed);
                const children = childrenByParent.get(field.id) || [];
                return (
                  <div
                    key={field.id}
                    style={{
                      backgroundColor: containerStyle.backgroundColor,
                      borderColor: containerStyle.borderColor,
                      borderWidth: containerStyle.borderWidth,
                      borderStyle: containerStyle.borderStyle,
                      borderRadius: containerStyle.borderRadius,
                      color: containerStyle.color,
                    }}
                    className={`${spanCls} rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)]/50 overflow-hidden`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedState((prev) => ({
                          ...prev,
                          [field.id]: !isCollapsed,
                        }))
                      }
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)]/60 transition-colors"
                    >
                      <span
                        className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate"
                        style={{ color: ls?.textColor || undefined }}
                      >
                        {field.label}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-[var(--text-muted)] shrink-0 transition-transform ${
                          isCollapsed ? '-rotate-90' : 'rotate-0'
                        }`}
                      />
                    </button>
                    {!isCollapsed && (
                      <div
                        style={{
                          padding: ls?.padding || '12px',
                          gap: ls?.gap || '14px',
                          ...(parseSafeInlineCss(field.options?.customCss) || {}),
                        }}
                        className="border-t border-[var(--border-subtle)] grid grid-cols-1 sm:grid-cols-2 min-w-0"
                      >
                        {children.length === 0 ? (
                          <p className="sm:col-span-2 text-[12px] text-[var(--text-faint)] italic">
                            Empty collapsible section — assign fields to &quot;{field.label}&quot; in Design Mode.
                          </p>
                        ) : (
                          renderFieldList(children, field.id, false)
                        )}
                      </div>
                    )}
                  </div>
                );
              }

              const customStyle = {
                ...(parseSafeInlineCss(field.options?.customCss) || {}),
                ...fieldStyleToCss(field.options?.fieldStyle),
              } as React.CSSProperties;
              if (field.options?.fieldStyle?.width && !isFull) {
                customStyle.width = field.options.fieldStyle.width;
                customStyle.maxWidth = '100%';
              }
              const ruleFlags = getFieldRuleFlags(field, draft);
              const isTextCountCapable = ['text', 'textarea', 'email', 'url', 'tel', 'address'].includes(
                field.type
              );
              const textLimitStatus = isTextCountCapable
                ? getTextLimitStatus(field, draft[field.key])
                : null;
              const showTextCounts = Boolean(
                textLimitStatus &&
                  (field.options?.showCharCount ||
                    field.options?.showWordCount ||
                    textLimitStatus.maxChars ||
                    textLimitStatus.maxWords)
              );
              const uniqueDup =
                field.options?.unique && !['formula', 'lookup', 'rollup'].includes(field.type)
                  ? findUniqueConflict(field, draft[field.key], existingRows, record?.__id)
                  : null;
              const numValidationErr = !['formula', 'lookup', 'rollup'].includes(field.type)
                ? validateFieldValue(field, draft[field.key])
                : null;

              return (
                <div key={field.id} style={customStyle} className={`${spanCls} fb-styled-field`}>
                  <label className="flex items-center justify-between gap-2 mb-1.5">
                    <span
                      className="text-[12.5px] font-medium text-[var(--text-secondary)]"
                      style={{ color: field.options?.fieldStyle?.textColor || formTheme?.labelColor || undefined }}
                    >
                      {field.label}
                      {ruleFlags.isRequired && <span className="text-[var(--danger)] ml-0.5">*</span>}
                      {ruleFlags.forceReadonly && !field.readonly && (
                        <span className="ml-1.5 font-mono text-[10px] text-[var(--text-faint)]">
                          locked
                        </span>
                      )}
                      {field.options?.unique && (
                        <span className="ml-1.5 font-mono text-[10px] text-[var(--text-faint)]">
                          unique
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {['formula', 'lookup', 'rollup'].includes(field.type) && (
                        <span className="font-mono text-[10.5px] text-[var(--text-faint)]">
                          {field.type}
                        </span>
                      )}
                      {Boolean(field.options?.enableHelpTile) && (
                        <HelpExampleTileButton
                          field={field}
                          onUseExample={
                            !ruleFlags.isReadonly &&
                            !['formula', 'lookup', 'rollup', 'file', 'camera', 'audio', 'video', 'signature', 'draw'].includes(
                              field.type
                            )
                              ? (example) => setVal(field.key, example)
                              : undefined
                          }
                        />
                      )}
                      {!ruleFlags.isReadonly &&
                        !['formula', 'lookup', 'rollup'].includes(field.type) &&
                        field.options?.enableClearTile !== false &&
                        draft[field.key] !== undefined &&
                        draft[field.key] !== null &&
                        draft[field.key] !== '' && (
                          <ClearResetTileButton
                            fieldLabel={field.label}
                            hasDefault={field.options?.defaultValue !== undefined && field.options?.defaultValue !== ''}
                            disabled={ruleFlags.isReadonly}
                            onClear={() => {
                              const def = field.options?.defaultValue;
                              if (def !== undefined && def !== '') {
                                setVal(field.key, def);
                              } else if (['file', 'camera', 'audio', 'video', 'signature', 'draw'].includes(field.type)) {
                                setVal(field.key, null);
                              } else if (field.type === 'checkbox') {
                                setVal(field.key, 0);
                              } else {
                                setVal(field.key, '');
                              }
                            }}
                          />
                        )}
                    </div>
                  </label>

                  <FieldControl
                    field={field}
                    currentLibraryId={library.id}
                    recordId={record?.__id}
                    savedRecord={record}
                    value={draft[field.key]}
                    draft={draft}
                    forceReadonly={ruleFlags.forceReadonly}
                    forceRequired={ruleFlags.forceRequired}
                    hasTextLimitWarning={Boolean(textLimitStatus?.hasWarning)}
                    allLibraries={allLibraries}
                    allRecords={allRecords}
                    onChange={(v) => setVal(field.key, v)}
                    onOpenCalc={() => setCalcFieldKey(field.key)}
                    onJumpToRecord={onJumpToRecord}
                    onOpenDirectChild={onOpenDirectChild}
                    onAddFieldChoice={onAddFieldChoice}
                    onRegisterActiveRecorder={(fn) => registerActiveRecorder(field.key, fn)}
                  />

                  {showTextCounts && textLimitStatus && (
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px]">
                      <div
                        className={`flex items-center gap-2.5 font-mono tabular-nums ${
                          textLimitStatus.hasWarning
                            ? 'text-[var(--danger)] font-semibold'
                            : 'text-[var(--text-faint)]'
                        }`}
                      >
                        {(field.options?.showCharCount || textLimitStatus.maxChars) && (
                          <span>
                            {textLimitStatus.chars}
                            {textLimitStatus.maxChars ? ` / ${textLimitStatus.maxChars}` : ''} chars
                          </span>
                        )}
                        {(field.options?.showWordCount || textLimitStatus.maxWords) && (
                          <span>
                            {textLimitStatus.words}
                            {textLimitStatus.maxWords ? ` / ${textLimitStatus.maxWords}` : ''} words
                          </span>
                        )}
                      </div>
                      {textLimitStatus.warningMessage && (
                        <span className="text-[var(--danger)] font-medium">
                          {textLimitStatus.warningMessage}
                        </span>
                      )}
                    </div>
                  )}

                  {uniqueDup && (
                    <p className="mt-1 text-[11.5px] font-medium text-[var(--danger)]">
                      Duplicate value — another record already uses a matching entry for {field.label}.
                    </p>
                  )}

                  {numValidationErr && (
                    <p className="mt-1 text-[11.5px] font-medium text-[var(--danger)]">
                      {numValidationErr}
                    </p>
                  )}

                  {field.helpText && (
                    <p className="mt-1 text-[11.5px] text-[var(--text-faint)]">
                      {field.helpText}
                    </p>
                  )}
                </div>
              );
            };

            const visibleFields = topFields.filter((f) => !f.hiddenInForm && evaluateFieldVisibility(f, draft));
            if (visibleFields.length === 0) return null;
            return (
              <section key={sectionName} className="space-y-3.5">
                <h3
                  className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)] pb-1.5 border-b border-[var(--border-subtle)]"
                  style={{ color: formTheme?.labelColor || undefined }}
                >
                  {sectionName}
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {renderFieldList(visibleFields, `sec-${sectionName}`, false)}
                </div>
              </section>
            );
          })}

          {!isNew && record && linkedChildren.length > 0 && (
            <section className="space-y-4 pt-2">
              {linkedChildren.map(({ childLib, fkField, rows }) => (
                <div
                  key={`${childLib.id}-${fkField.id}`}
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] overflow-hidden"
                >
                  <div className="px-3.5 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <LibraryIcon
                        name={childLib.icon}
                        className="w-4 h-4 shrink-0"
                        style={{ color: childLib.color }}
                      />
                      <span className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                        {childLib.name}
                      </span>
                      <span className="font-mono text-[11.5px] tabular-nums text-[var(--text-muted)]">
                        {rows.length}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onAddLinkedChild(childLib.id, fkField.key, record.__id)}
                      className="h-7 px-2.5 rounded-md text-[12px] font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)] inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add {childLib.singularName}
                    </button>
                  </div>

                  {rows.length === 0 ? (
                    <div className="px-3.5 py-4 text-[12.5px] text-[var(--text-muted)]">
                      No linked {childLib.name.toLowerCase()} yet.
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--border-subtle)] bg-[var(--bg-surface)]">
                      {rows.map((childRow) => {
                        const statusField = childLib.fields.find((f) => f.type === 'select');
                        const statusVal = statusField ? String(childRow[statusField.key] ?? '') : '';
                        return (
                          <button
                            key={childRow.__id}
                            type="button"
                            onClick={() => onJumpToRecord(childLib.id, childRow.__id)}
                            className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-hover)] transition-colors"
                          >
                            <span className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                              {summarizeRecordTitle(childLib, childRow)}
                            </span>
                            {statusVal && (
                              <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)] shrink-0">
                                <span
                                  className="w-2 h-2 rounded-full"
                                  style={{ backgroundColor: CHOICE_DOT_COLORS[statusVal] || '#667085' }}
                                />
                                {statusVal}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </section>
          )}

          {!isNew && record && (
            <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono text-[var(--text-faint)]">
              <span>ID: {record.__id.slice(-8)}</span>
              <span>Created: {new Date(record.__createdAt).toLocaleString()}</span>
              <span>Updated: {new Date(record.__updatedAt).toLocaleString()}</span>
            </div>
          )}
        </form>

        <div className="px-5 py-3 border-t border-[var(--border-default)] bg-[var(--bg-surface)] flex items-center justify-between gap-3 shrink-0">
          <div className="text-[12px] text-[var(--text-muted)]">
            {saving
              ? 'Saving…'
              : savedNotice
                ? <span className="text-[var(--success)] font-medium">{savedNotice}</span>
                : dirty
                  ? 'Unsaved changes'
                  : 'All changes saved'}
          </div>
          <div className="flex items-center gap-2 flex-wrap justify-end">
            {((dirty && !isNew) || (isChildReturnFlow && onBack)) && !saving && (
              <button
                type="button"
                onClick={() => {
                  if (isChildReturnFlow && onBack) {
                    onBack();
                    return;
                  }
                  setDraft(buildInitialDraft(library, record, false, existingRows));
                  setDirty(false);
                  setError(null);
                  setSavedNotice(null);
                }}
                className="h-9 px-3 rounded-lg border border-[var(--border-default)] text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Discard
              </button>
            )}
            {!isChildReturnFlow && (
              <button
                type="button"
                onClick={() => void handleSave(undefined, true)}
                disabled={saving || (!dirty && !isNew && activeRecorderCount === 0)}
                className="h-9 px-3.5 rounded-lg border border-[var(--accent)]/60 bg-[var(--bg-surface)] hover:bg-[var(--accent-soft)] disabled:opacity-45 text-[var(--accent)] text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                title={isNew ? 'Save and stay open to add another record' : 'Save changes and keep form open'}
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving…' : isNew ? 'Save & Add Next' : 'Save'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleSave(undefined, false)}
              disabled={saving || (!dirty && !isNew && activeRecorderCount === 0)}
              style={{
                backgroundColor: formTheme?.accentColor || undefined,
                borderRadius: formTheme?.borderRadius || undefined,
              }}
              className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 text-white text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Save and close form (Ctrl+S / Cmd+S · Ctrl+Enter)"
            >
              <Check className="w-3.5 h-3.5" />
              <span>
                {saving
                  ? 'Saving…'
                  : isChildReturnFlow
                    ? 'Save & Return'
                    : isNew
                      ? 'Save & Close'
                      : 'Save & Close'}
              </span>
              {!saving && (
                <kbd className="hidden sm:inline-block ml-1 px-1.5 py-0.5 rounded bg-white/20 text-[10px] font-mono font-medium">
                  Ctrl+S
                </kbd>
              )}
            </button>
          </div>
        </div>
      </aside>

      {calcField && (
        <CalculatorModal
          initialValue={String(draft[calcField.key] ?? '')}
          isInteger={calcField.type === 'integer'}
          onUseValue={(val) => {
            setVal(calcField.key, val);
            setCalcFieldKey(null);
          }}
          onClose={() => setCalcFieldKey(null)}
        />
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Individual Field Control Renderer                                          */
/* -------------------------------------------------------------------------- */

function FieldControl({
  field,
  currentLibraryId,
  recordId,
  savedRecord,
  value,
  draft,
  forceReadonly,
  forceRequired,
  hasTextLimitWarning,
  allLibraries,
  allRecords,
  onChange,
  onOpenCalc,
  onJumpToRecord,
  onOpenDirectChild,
  onAddFieldChoice,
  onRegisterActiveRecorder,
}: {
  field: FieldDef;
  currentLibraryId: string;
  recordId?: string;
  savedRecord?: RecordRow | null;
  value: CellValue | undefined;
  draft: Record<string, CellValue>;
  forceReadonly?: boolean;
  forceRequired?: boolean;
  hasTextLimitWarning?: boolean;
  allLibraries: LibraryDef[];
  allRecords: Record<string, RecordRow[]>;
  onChange: (next: CellValue) => void;
  onOpenCalc: () => void;
  onJumpToRecord: (libraryId: string, recordId: string) => void;
  onOpenDirectChild?: (
    childLibraryId: string,
    parentDraft: Record<string, CellValue>,
    existingChildId?: string,
    relationFieldKey?: string
  ) => void;
  onAddFieldChoice?: (fieldId: string, newOption: string) => void;
  onRegisterActiveRecorder?: (stopAndSave: (() => Promise<MediaAsset | null>) | null) => void;
}) {
  const [mdPreview, setMdPreview] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [notesZoomOpen, setNotesZoomOpen] = useState(false);
  const [canvasFullscreen, setCanvasFullscreen] = useState(false);
  const [copiedPw, setCopiedPw] = useState(false);
  const [customDateMode, setCustomDateMode] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [newChoiceDraft, setNewChoiceDraft] = useState('');
  const [spellcheckOn, setSpellcheckOn] = useState<boolean>(true);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const strVal =
    value === null || value === undefined || typeof value === 'object' ? '' : String(value);
  const disabled = Boolean(field.readonly || forceReadonly);
  const limitWarnCls = hasTextLimitWarning
    ? '!border-[var(--danger)] focus:!border-[var(--danger)] focus-within:!border-[var(--danger)] ring-2 ring-[var(--danger)]/20'
    : '';
  const mediaVal: MediaAsset | null = isMediaAsset(value) ? value : null;
  const prefix = field.options?.prefix || '';
  const suffix = field.options?.suffix || '';
  const showVoice = field.options?.enableVoiceInput !== false;
  const voiceMode = field.options?.voiceMode || 'toggle';
  const showOcrTile = Boolean(field.options?.enableOcrTile);
  const showColorTile = Boolean(field.options?.enableColorTile);
  const showIconTile = Boolean(field.options?.enableIconTile);
  const showAiAssist = field.options?.enableAiAssist !== false;
  const showCalcTile = field.options?.enableCalculatorTile !== false;
  const showNumberPickerTile = field.options?.enableNumberPickerTile !== false;
  const showPasteTile = Boolean(field.options?.enablePasteTile);
  const showSpellcheckTile = Boolean(field.options?.enableSpellcheckTile);
  const showCaseConvertTile = Boolean(field.options?.enableCaseConvertTile);
  const showSetEventTile =
    ['date', 'datetime', 'time'].includes(field.type)
      ? field.options?.enableSetEventTile !== false
      : Boolean(field.options?.enableSetEventTile);
  const tilePos = field.options?.tilePosition || 'right';

  const renderInputWithTiles = (
    inputNode: React.ReactNode,
    tilesNode: React.ReactNode,
    align: 'center' | 'start' = 'center'
  ) => {
    if (!tilesNode) return inputNode;
    const alignCls = align === 'start' ? 'items-start' : 'items-center';
    if (tilePos === 'top') {
      return (
        <div className="flex flex-col gap-1.5 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">{tilesNode}</div>
          <div className="min-w-0">{inputNode}</div>
        </div>
      );
    }
    if (tilePos === 'bottom') {
      return (
        <div className="flex flex-col gap-1.5 min-w-0">
          <div className="min-w-0">{inputNode}</div>
          <div className="flex items-center gap-1.5 flex-wrap">{tilesNode}</div>
        </div>
      );
    }
    if (tilePos === 'left') {
      return (
        <div className={`flex flex-wrap sm:flex-nowrap ${alignCls} gap-1.5 min-w-0`}>
          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">{tilesNode}</div>
          <div className="flex-1 min-w-0">{inputNode}</div>
        </div>
      );
    }
    return (
      <div className={`flex flex-wrap sm:flex-nowrap ${alignCls} gap-1.5 min-w-0`}>
        <div className="flex-1 min-w-0">{inputNode}</div>
        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">{tilesNode}</div>
      </div>
    );
  };

  const currentLibrary = useMemo(
    () => allLibraries.find((l) => l.id === currentLibraryId),
    [allLibraries, currentLibraryId]
  );

  const buildAiContext = () => {
    const fields = currentLibrary?.fields || [];
    const lines: string[] = [];
    for (const f of fields) {
      if (f.id === field.id || isLayoutFieldType(f.type)) continue;
      const v = draft[f.key];
      if (v === null || v === undefined || v === '' || typeof v === 'object') continue;
      const s = String(v).trim();
      if (s) lines.push(`${f.label}: ${s.slice(0, 180)}`);
      if (lines.length >= 10) break;
    }
    return lines.join('\n');
  };

  // Autocomplete suggestions (current library column and/or cross-library source)
  const autocompleteId = `ac-${field.id}`;
  const suggestions = useMemo(() => {
    const seen = new Set<string>();
    const addFromRows = (rows: RecordRow[], key: string) => {
      rows.forEach((r) => {
        const v = r[key];
        if (v !== null && v !== undefined && typeof v !== 'object' && String(v).trim()) {
          seen.add(String(v).trim());
        }
      });
    };
    if (field.options?.autocompleteEnabled && currentLibraryId) {
      const colKey = field.options.autocompleteSourceFieldKey || field.key;
      addFromRows(allRecords[currentLibraryId] || [], colKey);
    }
    const src = field.options?.autocompleteSource;
    if (src?.libraryId && src?.fieldKey) {
      addFromRows(allRecords[src.libraryId] || [], src.fieldKey);
    }
    return Array.from(seen).slice(0, 80);
  }, [
    field.key,
    field.options?.autocompleteEnabled,
    field.options?.autocompleteSourceFieldKey,
    field.options?.autocompleteSource,
    currentLibraryId,
    allRecords,
  ]);

  const wrapPrefixSuffix = (node: React.ReactNode) => {
    if (!prefix && !suffix) return node;
    return (
      <div className="flex items-stretch flex-1 min-w-0">
        {prefix && (
          <span className="px-2.5 inline-flex items-center rounded-l-lg border border-r-0 border-[var(--border-default)] bg-[var(--bg-subtle)] font-mono text-[12px] text-[var(--text-muted)] shrink-0">
            {prefix}
          </span>
        )}
        <div className="flex-1 min-w-0">{node}</div>
        {suffix && (
          <span className="px-2.5 inline-flex items-center rounded-r-lg border border-l-0 border-[var(--border-default)] bg-[var(--bg-subtle)] font-mono text-[12px] text-[var(--text-muted)] shrink-0">
            {suffix}
          </span>
        )}
      </div>
    );
  };

  switch (field.type) {
    case 'textarea': {
      const mdOn = field.options?.markdown !== false;
      const applySelectionEdit = (
        transform: (text: string, start: number, end: number) => { next: string; selStart: number; selEnd: number }
      ) => {
        const el = textareaRef.current;
        const start = el ? el.selectionStart : strVal.length;
        const end = el ? el.selectionEnd : strVal.length;
        const { next, selStart, selEnd } = transform(strVal, start, end);
        onChange(next);
        window.requestAnimationFrame(() => {
          if (textareaRef.current) {
            textareaRef.current.focus();
            textareaRef.current.setSelectionRange(selStart, selEnd);
          }
        });
      };

      const insertSnippet = (snippet: string) =>
        applySelectionEdit((text, start, end) => ({
          next: text.slice(0, start) + snippet + text.slice(end),
          selStart: start + snippet.length,
          selEnd: start + snippet.length,
        }));

      const wrapSelection = (before: string, after: string, fallbackText: string) =>
        applySelectionEdit((text, start, end) => {
          const picked = text.slice(start, end) || fallbackText;
          const inserted = before + picked + after;
          return {
            next: text.slice(0, start) + inserted + text.slice(end),
            selStart: start + before.length,
            selEnd: start + before.length + picked.length,
          };
        });

      const prefixLines = (linePrefix: string) =>
        applySelectionEdit((text, start, end) => {
          const lineStart = text.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
          const lineEndIdx = text.indexOf('\n', end);
          const blockEnd = lineEndIdx === -1 ? text.length : lineEndIdx;
          const block = text.slice(lineStart, blockEnd);
          const updated = block
            .split('\n')
            .map((line) => linePrefix + line)
            .join('\n');
          return {
            next: text.slice(0, lineStart) + updated + text.slice(blockEnd),
            selStart: lineStart + linePrefix.length,
            selEnd: lineStart + updated.length,
          };
        });

      const outdentLines = () =>
        applySelectionEdit((text, start, end) => {
          const lineStart = text.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
          const lineEndIdx = text.indexOf('\n', end);
          const blockEnd = lineEndIdx === -1 ? text.length : lineEndIdx;
          const block = text.slice(lineStart, blockEnd);
          let removedFirst = 0;
          const updated = block
            .split('\n')
            .map((line, idx) => {
              const m = line.match(/^(\t| {1,2})/);
              if (m) {
                if (idx === 0) removedFirst = m[1].length;
                return line.slice(m[1].length);
              }
              return line;
            })
            .join('\n');
          return {
            next: text.slice(0, lineStart) + updated + text.slice(blockEnd),
            selStart: Math.max(lineStart, start - removedFirst),
            selEnd: Math.max(lineStart, lineStart + updated.length),
          };
        });

      const btnCls =
        'h-7 w-7 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center justify-center shrink-0 transition-colors';

      const textareaTiles = (
        <>
          {showAiAssist && !disabled && (
            <AiFieldAssist
              fieldLabel={field.label}
              fieldType={field.type}
              currentValue={strVal}
              fieldContext={buildAiContext()}
              size="sm"
              onApply={(txt) => onChange(txt)}
            />
          )}
          {showPasteTile && !disabled && !mdPreview && (
            <PasteTileButton
              size="sm"
              disabled={disabled}
              onPasteText={(txt) => onChange(strVal ? `${strVal}${strVal.endsWith('\n') || strVal.endsWith(' ') ? '' : ' '}${txt}` : txt)}
            />
          )}
          {showSpellcheckTile && !disabled && !mdPreview && (
            <SpellcheckTileButton
              size="sm"
              active={spellcheckOn}
              onToggle={() => {
                setSpellcheckOn((s) => !s);
                textareaRef.current?.focus();
              }}
            />
          )}
          {showCaseConvertTile && !disabled && !mdPreview && (
            <CaseConvertTileButton
              size="sm"
              value={strVal}
              onConvert={(next) => onChange(next)}
            />
          )}
          {showSetEventTile && !disabled && (
            <SetEventTileButton
              size="sm"
              field={field}
              strVal={strVal}
              library={currentLibrary}
              draft={draft as Record<string, unknown>}
            />
          )}
          {showVoice && !disabled && !mdPreview && (
            <VoiceTileButton
              disabled={disabled}
              mode={voiceMode}
              onTranscript={(txt) => onChange(strVal ? `${strVal} ${txt}` : txt)}
            />
          )}
          {showOcrTile && !disabled && !mdPreview && (
            <OcrTileButton
              disabled={disabled}
              onInsert={(txt) => onChange(strVal ? `${strVal}\n${txt}` : txt)}
              onReplace={(txt) => onChange(txt)}
            />
          )}
          {showColorTile && !disabled && (
            <ColorTilePicker onPick={(hex) => onChange(strVal ? `${strVal} ${hex}` : hex)} />
          )}
          {showIconTile && !disabled && (
            <IconTilePicker onPick={(glyph) => onChange(strVal ? `${strVal} ${glyph}` : glyph)} />
          )}
        </>
      );

      const editorSurface =
        mdOn && mdPreview ? (
          <div className={`rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5 min-h-[96px] ${limitWarnCls}`}>
            <MarkdownRenderer content={strVal} />
          </div>
        ) : (
          <div className={`rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent-soft)] transition-colors overflow-hidden ${limitWarnCls}`}>
            <textarea
              ref={textareaRef}
              rows={4}
              value={strVal}
              disabled={disabled}
              spellCheck={showSpellcheckTile ? spellcheckOn : true}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Tab') {
                  e.preventDefault();
                  if (e.shiftKey) outdentLines();
                  else if (e.currentTarget.selectionStart !== e.currentTarget.selectionEnd) {
                    prefixLines('  ');
                  } else {
                    insertSnippet('  ');
                  }
                }
              }}
              placeholder={
                field.options?.placeholder ||
                (mdOn
                  ? 'Write notes (Markdown supported: **bold**, # heading, - [ ] task, [link](https://...))'
                  : `Enter ${field.label.toLowerCase()}...`)
              }
              className="w-full px-3 py-2 text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-faint)] bg-transparent outline-none resize-y min-h-[96px] disabled:opacity-60"
            />
            {!disabled && (
              <div className="px-1.5 py-1 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 flex items-center gap-0.5 overflow-x-auto">
                <button
                  type="button"
                  onClick={() => prefixLines('  ')}
                  title="Indent line"
                  aria-label="Indent"
                  className={btnCls}
                >
                  <IndentIncrease className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={outdentLines}
                  title="Outdent line"
                  aria-label="Outdent"
                  className={btnCls}
                >
                  <IndentDecrease className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => insertSnippet('  ')}
                  title="Insert tab spaces"
                  aria-label="Insert tab"
                  className="h-7 px-1.5 rounded-md hover:bg-[var(--bg-hover)] text-[10.5px] font-mono font-semibold text-[var(--text-secondary)] shrink-0"
                >
                  TAB
                </button>
                <div className="w-px h-4 bg-[var(--border-subtle)] mx-1 shrink-0" />
                <button
                  type="button"
                  onClick={() => wrapSelection('**', '**', 'bold')}
                  title="Bold"
                  aria-label="Bold"
                  className={btnCls}
                >
                  <Bold className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => wrapSelection('*', '*', 'italic')}
                  title="Italic"
                  aria-label="Italic"
                  className={btnCls}
                >
                  <Italic className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => prefixLines('## ')}
                  title="Heading"
                  aria-label="Heading"
                  className={btnCls}
                >
                  <Heading2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => prefixLines('- ')}
                  title="Bullet list"
                  aria-label="Bullet list"
                  className={btnCls}
                >
                  <List className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => prefixLines('- [ ] ')}
                  title="Checklist item"
                  aria-label="Checklist"
                  className={btnCls}
                >
                  <ListTodo className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => wrapSelection('`', '`', 'code')}
                  title="Inline code"
                  aria-label="Inline code"
                  className={btnCls}
                >
                  <Code className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => wrapSelection('[', '](https://)', 'link text')}
                  title="Insert link"
                  aria-label="Insert link"
                  className={btnCls}
                >
                  <Link className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => insertSnippet('\n---\n')}
                  title="Insert divider"
                  aria-label="Insert divider"
                  className={btnCls}
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        );

      return (
        <div className="space-y-1.5">
          {(mdOn || tilePos === 'top') && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {mdOn ? (
                <div className="inline-flex rounded-lg bg-[var(--bg-subtle)] p-0.5 text-[11.5px] font-medium">
                  <button
                    type="button"
                    onClick={() => setMdPreview(false)}
                    className={`px-2.5 py-1 rounded-md transition-colors ${
                      !mdPreview
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Write
                  </button>
                  <button
                    type="button"
                    onClick={() => setMdPreview(true)}
                    className={`px-2.5 py-1 rounded-md transition-colors ${
                      mdPreview
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Preview
                  </button>
                </div>
              ) : (
                <span />
              )}
              {tilePos === 'top' && (
                <div className="flex flex-wrap items-center gap-1.5">{textareaTiles}</div>
              )}
            </div>
          )}

          {tilePos === 'top'
            ? editorSurface
            : renderInputWithTiles(editorSurface, textareaTiles, 'start')}
          {!disabled && !mdPreview && (
            <StudioMentionDropdown value={strVal} onSelect={(next) => onChange(next)} />
          )}
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setNotesZoomOpen(true)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--bg-hover)] cursor-pointer"
              title="Zoom notes to full screen"
            >
              <Maximize2 className="w-3 h-3" /> Full screen
            </button>
          </div>
          {notesZoomOpen && (
            <div className="fixed inset-0 z-[130] bg-[var(--bg-surface)] flex flex-col">
              <div className="px-4 py-3 border-b border-[var(--border-default)] flex items-center justify-between gap-2">
                <h3 className="text-[14px] font-bold text-[var(--text-primary)] truncate">
                  {field.label}
                </h3>
                <button
                  type="button"
                  onClick={() => setNotesZoomOpen(false)}
                  className="p-2 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] cursor-pointer"
                  aria-label="Close full-screen notes"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-5 max-w-4xl mx-auto w-full space-y-3">
                {mdOn && mdPreview ? (
                  <div className="text-[15px] leading-7">
                    <MarkdownRenderer content={strVal} />
                  </div>
                ) : disabled ? (
                  <div className="text-[15px] leading-7 whitespace-pre-wrap break-words text-[var(--text-primary)]">
                    {renderTextWithStudioMentions(strVal || '—')}
                  </div>
                ) : (
                  <textarea
                    value={strVal}
                    onChange={(e) => onChange(e.target.value)}
                    className="w-full min-h-[70vh] p-4 rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[15px] leading-7 text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  />
                )}
              </div>
            </div>
          )}
        </div>
      );
    }

    case 'password': {
      const pwTiles =
        strVal || (showPasteTile && !disabled) || (field.options?.autoGenerate && field.options.autoGenerate !== 'none' && !disabled) ? (
          <>
            {strVal && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(strVal);
                    setCopiedPw(true);
                    setTimeout(() => setCopiedPw(false), 1500);
                  } catch {
                    // ignore
                  }
                }}
                className="h-[38px] w-[38px] rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] flex items-center justify-center shrink-0"
                title="Copy password"
              >
                {copiedPw ? <Check className="w-4 h-4 text-[var(--success)]" /> : <Copy className="w-4 h-4" />}
              </button>
            )}
            {showPasteTile && !disabled && (
              <PasteTileButton disabled={disabled} onPasteText={(txt) => onChange(txt)} />
            )}
            {((field.options?.autoGenerate && field.options.autoGenerate !== 'none') ||
              field.options?.enablePasswordGenTile !== false) &&
              !disabled && (
                <button
                  type="button"
                  onClick={() =>
                    onChange(
                      field.options?.autoGenerate && field.options.autoGenerate !== 'none'
                        ? generateValueFromFieldOptions(field.options)
                        : generateValueFromFieldOptions({ ...field.options, autoGenerate: 'random_password' })
                    )
                  }
                  className="h-[38px] w-[38px] rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] flex items-center justify-center shrink-0 cursor-pointer"
                  title="Generate secure random password"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              )}
          </>
        ) : null;
      return renderInputWithTiles(
        <div className="relative flex-1 min-w-0">
          <input
            type={showPw ? 'text' : 'password'}
            value={strVal}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
            placeholder={field.options?.placeholder || 'Enter secret or password...'}
            className={`${INPUT_BASE} font-mono pr-10`}
          />
          <button
            type="button"
            onClick={() => setShowPw((s) => !s)}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            aria-label={showPw ? 'Hide password' : 'Show password'}
          >
            {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>,
        pwTiles
      );
    }

    case 'barcode': {
      const barcodeTiles =
        (showPasteTile && !disabled) || (field.options?.autoGenerate && field.options.autoGenerate !== 'none' && !disabled) ? (
          <>
            {showPasteTile && !disabled && (
              <PasteTileButton size="sm" disabled={disabled} onPasteText={(txt) => onChange(txt.trim())} />
            )}
            {field.options?.autoGenerate && field.options.autoGenerate !== 'none' && !disabled && (
              <button
                type="button"
                onClick={() =>
                  onChange(generateRandomValue(field.options!.autoGenerate as 'random_number' | 'random_string' | 'uuid', field.options?.autoGenLength ?? 8))
                }
                className="text-[11.5px] font-medium text-[var(--accent)] hover:underline inline-flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" /> Regenerate code
              </button>
            )}
          </>
        ) : null;
      return renderInputWithTiles(
        <BarcodeFieldInput
          value={strVal}
          disabled={disabled}
          placeholder={field.options?.placeholder}
          onChange={(next) => onChange(next)}
        />,
        barcodeTiles
      );
    }

    case 'lookup':
    case 'rollup': {
      const val = resolveLookupOrRollup(field, draft, recordId, allLibraries, allRecords);
      return (
        <div className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] font-mono text-[13.5px] tabular-nums text-[var(--text-primary)]">
          {val === null || val === undefined || val === '' ? (
            <span className="text-[var(--text-faint)]">—</span>
          ) : (
            `${prefix}${String(val)}${suffix}`
          )}
        </div>
      );
    }

    case 'integer':
    case 'real': {
      const showFormattedHint =
        strVal !== '' &&
        Number.isFinite(Number(strVal.replace(/,/g, ''))) &&
        (field.type === 'real' ||
          field.options?.displayFormat === 'currency' ||
          field.options?.displayFormat === 'percent' ||
          field.options?.thousandsSeparator !== false ||
          field.options?.decimalPlaces !== undefined);
      const numTiles =
        (showPasteTile && !disabled) || (!disabled && showNumberPickerTile) || (!disabled && showCalcTile) ? (
          <>
            {showPasteTile && !disabled && (
              <PasteTileButton
                disabled={disabled}
                onPasteText={(txt) => {
                  const cleaned = txt.replace(/[^0-9.-]/g, '');
                  if (cleaned) onChange(cleaned);
                }}
              />
            )}
            {!disabled && showNumberPickerTile && (
              <NumberPickerTileButton
                value={strVal}
                isInteger={field.type === 'integer'}
                step={field.options?.step && field.options.step > 0 ? field.options.step : 1}
                min={field.options?.min}
                max={field.options?.max}
                label={field.label}
                onChange={(next) => onChange(next)}
              />
            )}
            {!disabled && showCalcTile && (
              <button
                type="button"
                onClick={onOpenCalc}
                className="h-[38px] w-[38px] rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--accent)] flex items-center justify-center shrink-0 cursor-pointer"
                title="Open calculator"
                aria-label={`Open calculator for ${field.label}`}
              >
                <Calculator className="w-4 h-4" />
              </button>
            )}
          </>
        ) : null;
      return (
        <div className="space-y-1">
          {renderInputWithTiles(
            wrapPrefixSuffix(
              <input
                type="number"
                step={field.options?.step ? String(field.options.step) : field.type === 'integer' ? '1' : 'any'}
                value={strVal}
                disabled={disabled}
                onChange={(e) => onChange(e.target.value)}
                placeholder={field.options?.placeholder || '0'}
                className={`${INPUT_BASE} font-mono tabular-nums ${prefix ? 'rounded-l-none' : ''} ${suffix ? 'rounded-r-none' : ''}`}
              />
            ),
            numTiles
          )}
          {showFormattedHint && (
            <div className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] px-0.5">
              Display: <span className="font-semibold text-[var(--text-secondary)]">{formatNumberDisplay(strVal, field.options)}</span>
            </div>
          )}
        </div>
      );
    }

    case 'range': {
      const min = field.options?.min ?? 0;
      const max = field.options?.max ?? 100;
      const step = field.options?.step && field.options.step > 0 ? field.options.step : 1;
      const unit = field.options?.unit ?? '';
      const showVal = field.options?.showValue !== false;
      const showNum = field.options?.showNumberInput !== false;
      const numVal = strVal !== '' && Number.isFinite(Number(strVal)) ? Number(strVal) : min;
      return (
        <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3.5 py-3 space-y-2">
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={min}
              max={max}
              step={step}
              disabled={disabled}
              value={numVal}
              onChange={(e) => onChange(Number(e.target.value))}
              className="flex-1 accent-[var(--accent)] cursor-pointer"
            />
            {showVal && (
              <span className="font-mono text-[13px] font-semibold tabular-nums text-[var(--accent)] min-w-[52px] text-right">
                {prefix}
                {numVal}
                {unit}
                {suffix}
              </span>
            )}
            {showNum && (
              <input
                type="number"
                min={min}
                max={max}
                step={step}
                disabled={disabled}
                value={numVal}
                onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
                className="w-20 h-8 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] font-mono text-[12.5px] tabular-nums text-right text-[var(--text-primary)]"
              />
            )}
            {!disabled && showNumberPickerTile && (
              <NumberPickerTileButton
                value={String(numVal)}
                isInteger={Number.isInteger(step)}
                step={step}
                min={min}
                max={max}
                label={field.label}
                compact
                onChange={(next) => onChange(next === '' ? '' : Number(next))}
              />
            )}
            {!disabled && showCalcTile && (
              <button
                type="button"
                onClick={onOpenCalc}
                className="h-8 w-8 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--accent)] flex items-center justify-center shrink-0 cursor-pointer"
                title="Open calculator"
                aria-label={`Open calculator for ${field.label}`}
              >
                <Calculator className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--text-faint)]">
            <span>Min {min}{unit}</span>
            <span>Step {step}{unit}</span>
            <span>Max {max}{unit}</span>
          </div>
        </div>
      );
    }

    case 'checkbox': {
      const checked = strVal === '1' || strVal === 'true';
      const labels = getBooleanLabels(field);
      const fmt = field.options?.booleanFormat || 'switch';

      if (fmt === 'checkbox') {
        return (
          <div className="flex items-center gap-3 min-h-[38px]">
            <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={checked}
                disabled={disabled}
                onChange={(e) => onChange(e.target.checked ? 1 : 0)}
                className="w-4 h-4 rounded accent-[var(--accent)]"
              />
              <span className="text-[13px] text-[var(--text-primary)] font-medium">
                {field.options?.allowNull && strVal === '' ? 'Unknown' : checked ? labels.on : labels.off}
              </span>
            </label>
            {field.options?.allowNull && !disabled && (
              <button
                type="button"
                onClick={() => onChange('')}
                className="text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] ml-auto"
              >
                Clear
              </button>
            )}
          </div>
        );
      }

      if (fmt === 'radio') {
        return (
          <div className="flex flex-wrap items-center gap-2 min-h-[38px]" role="radiogroup">
            <label
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-[12.5px] font-medium cursor-pointer transition-colors ${
                checked
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              }`}
            >
              <input
                type="radio"
                checked={checked}
                disabled={disabled}
                onChange={() => onChange(1)}
                className="accent-[var(--accent)]"
              />
              {labels.on}
            </label>
            <label
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-[12.5px] font-medium cursor-pointer transition-colors ${
                !checked && strVal !== ''
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              }`}
            >
              <input
                type="radio"
                checked={!checked && strVal !== ''}
                disabled={disabled}
                onChange={() => onChange(0)}
                className="accent-[var(--accent)]"
              />
              {labels.off}
            </label>
            {field.options?.allowNull && !disabled && (
              <button
                type="button"
                onClick={() => onChange('')}
                className="text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] ml-auto"
              >
                Clear
              </button>
            )}
          </div>
        );
      }

      return (
        <div className="flex items-center gap-3 min-h-[38px]">
          <button
            type="button"
            role="switch"
            aria-checked={checked}
            disabled={disabled}
            onClick={() => onChange(checked ? 0 : 1)}
            className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
              checked ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                checked ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
          <span className="text-[13px] text-[var(--text-primary)] font-medium">
            {field.options?.allowNull && strVal === '' ? 'Unknown' : checked ? labels.on : labels.off}
          </span>
          {field.options?.allowNull && !disabled && (
            <button
              type="button"
              onClick={() => onChange('')}
              className="text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] ml-auto"
            >
              Clear
            </button>
          )}
        </div>
      );
    }

    case 'select': {
      const choices = getChoicesForField(field);
      const allowCreate = Boolean(field.options?.allowCreateOption && !disabled);
      const displayAs =
        field.options?.choiceDisplayAs && field.options.choiceDisplayAs !== 'default'
          ? field.options.choiceDisplayAs
          : field.options?.displayMode === 'radio'
          ? 'radio'
          : 'select';

      const handleAddSelectOption = () => {
        const clean = newChoiceDraft.trim();
        if (!clean) return;
        if (!choices.includes(clean)) {
          onAddFieldChoice?.(field.id, clean);
        }
        onChange(clean);
        setNewChoiceDraft('');
      };

      if (displayAs === 'combobox') {
        const comboId = `combo-${field.id}`;
        return (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                list={comboId}
                value={strVal}
                disabled={disabled}
                placeholder={field.options?.placeholder || 'Type or pick an option...'}
                onChange={(e) => onChange(e.target.value)}
                className={INPUT_BASE}
              />
              {allowCreate && strVal.trim() && !choices.includes(strVal.trim()) && (
                <button
                  type="button"
                  onClick={() => {
                    onAddFieldChoice?.(field.id, strVal.trim());
                  }}
                  className="h-[38px] px-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[11.5px] font-medium shrink-0"
                  title="Save this value to the option list for future records"
                >
                  Save option
                </button>
              )}
            </div>
            <datalist id={comboId}>
              {choices.map((opt) => (
                <option key={opt} value={opt} />
              ))}
            </datalist>
          </div>
        );
      }

      if (displayAs === 'radio' || displayAs === 'checkbox' || displayAs === 'switch' || displayAs === 'pills' || displayAs === 'list') {
        return (
          <RadioGroupField
            value={strVal}
            choices={choices}
            field={{ ...field, options: { ...field.options, choiceDisplayAs: displayAs } }}
            required={field.required}
            disabled={disabled}
            allowCreateOption={allowCreate}
            onCreateChoice={(opt) => onAddFieldChoice?.(field.id, opt)}
            onChange={(next) => onChange(next)}
          />
        );
      }

      return (
        <div className="space-y-1.5">
          {renderInputWithTiles(
            <select
              value={strVal}
              disabled={disabled}
              onChange={(e) => onChange(e.target.value)}
              className={`${INPUT_BASE} flex-1 min-w-0`}
              style={strVal ? getChoiceItemInlineStyle(field, strVal) : undefined}
            >
              <option value="">{field.options?.placeholder || '— Select —'}</option>
              {choices.map((opt) => (
                <option key={opt} value={opt}>
                  {field.options?.choiceIcons?.[opt] ? `${field.options.choiceIcons[opt]} ` : ''}{opt}
                </option>
              ))}
              {strVal && !choices.includes(strVal) && (
                <option value={strVal}>{strVal} (custom)</option>
              )}
            </select>,
            showIconTile && !disabled ? (
              <IconTilePicker
                title="Prefix selection with icon"
                onPick={(glyph) => {
                  const stripped = strVal.replace(/^(\p{Extended_Pictographic}|\uFE0F|\u200D)+\s*/u, '');
                  const next = stripped ? `${glyph} ${stripped}` : glyph;
                  onChange(next);
                  if (!choices.includes(next) && allowCreate) onAddFieldChoice?.(field.id, next);
                }}
              />
            ) : null
          )}
          {allowCreate && (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newChoiceDraft}
                onChange={(e) => setNewChoiceDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddSelectOption();
                  }
                }}
                placeholder="Add new option..."
                className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
              <button
                type="button"
                disabled={!newChoiceDraft.trim()}
                onClick={handleAddSelectOption}
                className="h-8 px-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 text-white text-[12px] font-medium inline-flex items-center gap-1 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </div>
          )}
        </div>
      );
    }

    case 'year': {
      return (
        <YearPickerField
          value={strVal}
          disabled={disabled}
          min={field.options?.min}
          max={field.options?.max}
          placeholder={field.options?.placeholder || String(new Date().getFullYear())}
          label={field.label}
          showNumberPickerTile={showNumberPickerTile}
          onChange={(next) => onChange(next)}
        />
      );
    }

    case 'date':
    case 'time':
    case 'datetime':
    case 'month':
    case 'week': {
      const supportsSchedule =
        (field.type === 'date' || field.type === 'datetime') &&
        field.options?.enableRepeat !== false;
      const parsedSchedule = supportsSchedule ? parseDateSchedule(strVal) : null;
      const allowCustom = Boolean(field.options?.allowCustomInput);
      const showSec = Boolean(field.options?.showSeconds);
      const minStep = field.options?.minuteStep && field.options.minuteStep > 0 ? field.options.minuteStep : undefined;
      const stepAttr = showSec ? '1' : minStep ? String(minStep * 60) : undefined;

      if (supportsSchedule && scheduleOpen) {
        return (
          <DateScheduleEditor
            value={strVal}
            field={field}
            disabled={disabled}
            onChange={(next) => onChange(next)}
            onClose={() => setScheduleOpen(false)}
            onRevertToSingle={(single) => {
              onChange(single);
              setScheduleOpen(false);
            }}
          />
        );
      }

      if (supportsSchedule && parsedSchedule) {
        return (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)]/50 min-w-0">
              <Repeat className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
              <span className="text-[12.5px] font-medium text-[var(--text-primary)] flex-1 min-w-0 truncate">
                {formatDateScheduleSummary(parsedSchedule, field)}
              </span>
              {!disabled && (
                <button
                  type="button"
                  onClick={() => setScheduleOpen(true)}
                  className="text-[11.5px] font-semibold text-[var(--accent)] hover:underline shrink-0"
                >
                  Edit
                </button>
              )}
            </div>
            {!disabled && (
              <div className="flex flex-wrap items-center gap-3 text-[11px]">
                <button
                  type="button"
                  onClick={() => setScheduleOpen(true)}
                  className="font-medium text-[var(--accent)] hover:underline"
                >
                  Edit repeat / dates
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const plain =
                      parsedSchedule.date && field.type === 'datetime' && parsedSchedule.time
                        ? `${parsedSchedule.date}T${parsedSchedule.time.slice(0, showSec ? 8 : 5)}`
                        : parsedSchedule.date || '';
                    onChange(plain);
                  }}
                  className="font-medium text-[var(--text-muted)] hover:text-[var(--danger)]"
                >
                  Switch to single date
                </button>
              </div>
            )}
          </div>
        );
      }

      const htmlType =
        customDateMode
          ? 'text'
          : field.type === 'datetime'
            ? 'datetime-local'
            : field.type;
      const displayVal = customDateMode
        ? strVal
        : normalizeDateForField(strVal, field.type, showSec);
      const dateTiles =
        (showSetEventTile && ['date', 'datetime', 'time'].includes(field.type) && !disabled) ||
        (allowCustom && !disabled) ? (
          <>
            {showSetEventTile && ['date', 'datetime', 'time'].includes(field.type) && !disabled && (
              <SetEventTileButton
                field={field}
                strVal={strVal}
                library={currentLibrary}
                draft={draft as Record<string, unknown>}
              />
            )}
            {allowCustom && !disabled && (
              <button
                type="button"
                onClick={() => setCustomDateMode((m) => !m)}
                title={customDateMode ? 'Switch to native picker' : 'Type custom date/time'}
                className="h-[38px] px-2.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[11px] font-medium text-[var(--text-secondary)] shrink-0"
              >
                {customDateMode ? 'Picker' : 'Custom'}
              </button>
            )}
          </>
        ) : null;
      return (
        <div className="space-y-1">
          {renderInputWithTiles(
            <input
              type={htmlType}
              step={htmlType === 'time' || htmlType === 'datetime-local' ? stepAttr : undefined}
              min={
                customDateMode
                  ? undefined
                  : field.type === 'time'
                    ? field.options?.minTime || undefined
                    : field.options?.minDate || undefined
              }
              max={
                customDateMode
                  ? undefined
                  : field.type === 'time'
                    ? field.options?.maxTime || undefined
                    : field.options?.maxDate || undefined
              }
              value={displayVal}
              disabled={disabled}
              placeholder={customDateMode ? (field.options?.customDateFormat || 'Custom date/time') : undefined}
              onChange={(e) => onChange(e.target.value)}
              className={`${INPUT_BASE} font-mono`}
            />,
            dateTiles
          )}
          {!disabled && (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onChange(getNowValueForFieldType(field.type))}
                className="text-[11px] font-medium text-[var(--accent)] hover:underline"
              >
                Set to now
              </button>
              {supportsSchedule && (
                <button
                  type="button"
                  onClick={() => setScheduleOpen(true)}
                  className="text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--accent)] inline-flex items-center gap-1"
                >
                  <Repeat className="w-3 h-3" />
                  Repeat / multiple dates
                </button>
              )}
            </div>
          )}
        </div>
      );
    }

    case 'color': {
      const safeHex = /^#[0-9a-fA-F]{6}$/.test(strVal) ? strVal : '#1d5ce0';
      return (
        <div className="flex items-center gap-2">
          <input
            type="color"
            disabled={disabled}
            value={safeHex}
            onChange={(e) => onChange(e.target.value)}
            className="w-10 h-[38px] p-0.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] cursor-pointer shrink-0"
          />
          <input
            type="text"
            disabled={disabled}
            value={strVal}
            onChange={(e) => onChange(e.target.value)}
            placeholder={field.options?.placeholder || '#1d5ce0'}
            className={`${INPUT_BASE} font-mono`}
          />
        </div>
      );
    }

    case 'email': {
      const emailTiles =
        (showPasteTile && !disabled) || (showVoice && !disabled) || Boolean(strVal.trim()) ? (
          <>
            {showPasteTile && !disabled && (
              <PasteTileButton disabled={disabled} onPasteText={(txt) => onChange(txt.trim())} />
            )}
            {showVoice && !disabled && (
              <VoiceTileButton
                disabled={disabled}
                mode={voiceMode}
                onTranscript={(txt) => onChange(txt.replace(/\s+/g, ''))}
              />
            )}
            {strVal.trim() && (
              <a
                href={`mailto:${encodeURIComponent(strVal.trim())}`}
                className="h-[38px] w-[38px] rounded-lg border border-[var(--border-default)] hover:bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0"
                title="Open emailer"
              >
                <Mail className="w-4 h-4" />
              </a>
            )}
          </>
        ) : null;
      return (
        <>
          {renderInputWithTiles(
            <input
              type="email"
              list={suggestions.length > 0 ? autocompleteId : undefined}
              disabled={disabled}
              value={strVal}
              onChange={(e) => onChange(e.target.value)}
              placeholder={field.options?.placeholder || 'name@company.com'}
              className={`${INPUT_BASE} ${limitWarnCls}`}
            />,
            emailTiles
          )}
          {suggestions.length > 0 && (
            <datalist id={autocompleteId}>
              {suggestions.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          )}
        </>
      );
    }

    case 'tel':
      return renderInputWithTiles(
        <PhoneFieldWithContactPicker
          value={strVal}
          disabled={disabled}
          placeholder={field.options?.placeholder || '+1 (555) 000-0000'}
          showContactPicker={field.options?.enableContactPicker !== false}
          hasLimitWarning={hasTextLimitWarning}
          suggestions={suggestions}
          autocompleteId={autocompleteId}
          onChange={(next) => onChange(next)}
        />,
        showPasteTile && !disabled ? (
          <PasteTileButton disabled={disabled} onPasteText={(txt) => onChange(txt)} />
        ) : null,
        'start'
      );

    case 'url': {
      const urlTiles =
        (showPasteTile && !disabled) || isSafeHttpUrl(strVal.trim()) ? (
          <>
            {showPasteTile && !disabled && (
              <PasteTileButton disabled={disabled} onPasteText={(txt) => onChange(txt.trim())} />
            )}
            {isSafeHttpUrl(strVal.trim()) && (
              <a
                href={strVal.trim()}
                target="_blank"
                rel="noopener noreferrer"
                className="h-[38px] w-[38px] rounded-lg border border-[var(--border-default)] hover:bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0"
                title="Open link"
              >
                <ExternalLink className="w-4 h-4" />
              </a>
            )}
          </>
        ) : null;
      return (
        <>
          {renderInputWithTiles(
            <input
              type="url"
              list={suggestions.length > 0 ? autocompleteId : undefined}
              disabled={disabled}
              value={strVal}
              onChange={(e) => onChange(e.target.value)}
              placeholder={field.options?.placeholder || 'https://example.com'}
              className={`${INPUT_BASE} ${limitWarnCls}`}
            />,
            urlTiles
          )}
          {suggestions.length > 0 && (
            <datalist id={autocompleteId}>
              {suggestions.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          )}
        </>
      );
    }

    case 'relation': {
      const targetId = field.options?.targetLibraryId;
      const targetLib = allLibraries.find((l) => l.id === targetId);
      const targetRows = targetId ? allRecords[targetId] || [] : [];
      const openDirect = Boolean(field.options?.openChildDirectly);
      const cardinality = field.options?.relationCardinality || '1:N';
      return (
        <div className="space-y-1">
          <div className="flex items-center gap-1.5">
            <span className="px-1.5 py-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] text-[10.5px] font-mono font-semibold text-[var(--text-secondary)] shrink-0">
              {cardinality === '1:1' ? '1→1' : cardinality === 'M:N' ? 'M↔N' : '1→N'}
            </span>
            <select
              value={strVal}
              disabled={disabled || !targetLib}
              onChange={(e) => onChange(e.target.value)}
              className={INPUT_BASE}
            >
              <option value="">
                {targetLib ? `— Link ${targetLib.singularName} —` : 'No target library set'}
              </option>
            {targetRows.map((r) => (
              <option key={r.__id} value={r.__id}>
                {targetLib ? getRelationDisplayLabel(targetLib, r, field.options?.displayField) : r.__id}
              </option>
            ))}
          </select>
          {targetLib && openDirect && !disabled && onOpenDirectChild && (
            <button
              type="button"
              onClick={() =>
                onOpenDirectChild(
                  targetLib.id,
                  draft as Record<string, CellValue>,
                  strVal || undefined,
                  field.key
                )
              }
              className="h-[38px] px-2.5 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)] text-[12px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
              title={strVal ? `Edit ${targetLib.singularName} directly` : `Create new ${targetLib.singularName} directly`}
            >
              {strVal ? <ExternalLink className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{strVal ? 'Open' : 'New'}</span>
            </button>
          )}
          {targetLib && strVal && !openDirect && (
            <button
              type="button"
              onClick={() => onJumpToRecord(targetLib.id, strVal)}
              className="h-[38px] w-[38px] rounded-lg border border-[var(--border-default)] hover:bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0"
              title={`Open linked ${targetLib.singularName}`}
            >
              <Link2 className="w-4 h-4" />
            </button>
          )}
          </div>
        </div>
      );
    }

    case 'formula': {
      const isRealtime = field.options?.formulaRealtime !== false;
      const sourceObj = isRealtime
        ? (draft as Record<string, unknown>)
        : ((savedRecord || draft) as Record<string, unknown>);
      const res = evaluateSafeFormula(
        field.options?.expression || '',
        sourceObj,
        currentLibrary?.fields
      );
      const formattedOutput =
        res.value === null || res.value === undefined
          ? ''
          : typeof res.value === 'number'
            ? formatNumberDisplay(res.value, field.options)
            : `${prefix}${String(res.value)}${suffix}`;
      return (
        <div className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] font-mono text-[13.5px] tabular-nums flex items-center justify-between gap-2">
          <div className="min-w-0 truncate">
            {res.error ? (
              <span className="text-[var(--danger)] text-[12px]">{res.error}</span>
            ) : !formattedOutput ? (
              <span className="text-[var(--text-faint)]">—</span>
            ) : (
              <span className="text-[var(--text-primary)] font-medium">
                {formattedOutput}
              </span>
            )}
          </div>
          <span className="text-[10px] font-sans uppercase tracking-wide text-[var(--text-faint)] shrink-0">
            {isRealtime ? 'Live' : 'On save'}
          </span>
        </div>
      );
    }

    case 'rating':
      return (
        <div className="rounded-lg border border-[var(--border-default)] bg-white p-2.5 text-[#1f2937]">
          <RatingField
            value={strVal}
            min={field.options?.min ?? 1}
            max={field.options?.max ?? 5}
            labels={field.options?.ratingLabels}
            shape={field.options?.ratingShape}
            emoji={field.options?.ratingEmoji}
            disabled={disabled}
            onChange={(next) => onChange(next)}
          />
        </div>
      );
    case 'status':
      return (
        <StatusWorkflowField
          field={field}
          value={strVal}
          disabled={disabled}
          onChange={(next) => onChange(next)}
        />
      );
    case 'subform':
      return (
        <SubformField
          field={field}
          value={strVal}
          allLibraries={allLibraries}
          disabled={disabled}
          onChange={(next) => onChange(next)}
        />
      );
    case 'duration':
      return (
        <div className="rounded-lg border border-[var(--border-default)] bg-white p-2.5 text-[#1f2937]">
          <DurationField value={strVal} disabled={disabled} onChange={(next) => onChange(next)} />
        </div>
      );
    case 'radio':
      return renderInputWithTiles(
        <RadioGroupField
          value={strVal}
          choices={getChoicesForField(field)}
          field={field}
          required={Boolean(field.required || forceRequired)}
          disabled={disabled}
          allowCreateOption={Boolean(field.options?.allowCreateOption)}
          onCreateChoice={(opt) => onAddFieldChoice?.(field.id, opt)}
          onChange={(next) => onChange(next)}
        />,
        showIconTile && !disabled ? (
          <IconTilePicker
            size="sm"
            title="Prefix choice with icon"
            onPick={(glyph) => {
              const stripped = strVal.replace(/^(\p{Extended_Pictographic}|\uFE0F|\u200D)+\s*/u, '');
              onChange(stripped ? `${glyph} ${stripped}` : glyph);
            }}
          />
        ) : null,
        'start'
      );
    case 'checkbox_group':
      return renderInputWithTiles(
        <CheckboxGroupField
          value={strVal}
          choices={getChoicesForField(field)}
          field={field}
          disabled={disabled}
          allowCreateOption={Boolean(field.options?.allowCreateOption)}
          onCreateChoice={(opt) => onAddFieldChoice?.(field.id, opt)}
          onChange={(next) => onChange(next)}
        />,
        showIconTile && !disabled ? (
          <IconTilePicker
            size="sm"
            title="Add icon item"
            onPick={(glyph) => {
              const items = parseMultiValues(strVal);
              if (!items.includes(glyph)) onChange(JSON.stringify([...items, glyph]));
            }}
          />
        ) : null,
        'start'
      );
    case 'list': {
      const listTiles =
        (showAiAssist && !disabled) || (showIconTile && !disabled) ? (
          <>
            {showAiAssist && !disabled && (
              <AiFieldAssist
                fieldLabel={field.label}
                fieldType={field.type}
                currentValue={parseMultiValues(strVal).join(', ')}
                fieldContext={buildAiContext()}
                size="sm"
                onApply={(txt) => {
                  const existing = parseMultiValues(strVal);
                  const nextItem = txt.trim();
                  if (nextItem) onChange(JSON.stringify([...existing, nextItem]));
                }}
              />
            )}
            {showIconTile && !disabled && (
              <IconTilePicker
                size="sm"
                title="Add icon item"
                onPick={(glyph) => {
                  const items = parseMultiValues(strVal);
                  onChange(JSON.stringify([...items, glyph]));
                }}
              />
            )}
          </>
        ) : null;
      return renderInputWithTiles(
        <ListItemsField
          value={strVal}
          suggestions={getChoicesForField(field)}
          field={field}
          disabled={disabled}
          allowCreateOption={field.options?.allowCreateOption !== false}
          onCreateChoice={(opt) => onAddFieldChoice?.(field.id, opt)}
          onChange={(next) => onChange(next)}
        />,
        listTiles,
        'start'
      );
    }
    case 'multiselect': {
      const displayAs = field.options?.choiceDisplayAs || 'default';
      const multiIconTile =
        showIconTile && !disabled ? (
          <IconTilePicker
            size="sm"
            title="Add icon tag"
            onPick={(glyph) => {
              const items = parseMultiValues(strVal);
              if (!items.includes(glyph)) onChange(JSON.stringify([...items, glyph]));
            }}
          />
        ) : null;
      if (displayAs === 'checkbox' || displayAs === 'switch' || displayAs === 'pills' || displayAs === 'radio') {
        return renderInputWithTiles(
          <CheckboxGroupField
            value={strVal}
            choices={getChoicesForField(field)}
            field={field}
            disabled={disabled}
            allowCreateOption={Boolean(field.options?.allowCreateOption)}
            onCreateChoice={(opt) => onAddFieldChoice?.(field.id, opt)}
            onChange={(next) => onChange(next)}
          />,
          multiIconTile,
          'start'
        );
      }
      return renderInputWithTiles(
        <div className="rounded-lg border border-[var(--border-default)] bg-white p-2.5 text-[#1f2937]">
          <MultiSelectField
            value={strVal}
            choices={getChoicesForField(field)}
            disabled={disabled}
            allowCreateOption={Boolean(field.options?.allowCreateOption)}
            onCreateChoice={(opt) => onAddFieldChoice?.(field.id, opt)}
            onChange={(next) => onChange(next)}
          />
        </div>,
        multiIconTile,
        'start'
      );
    }
    case 'address':
      return renderInputWithTiles(
        <div className={`rounded-lg border border-[var(--border-default)] bg-white p-2.5 text-[#1f2937] ${limitWarnCls}`}>
          <AddressField value={strVal} disabled={disabled} onChange={(next) => onChange(next)} />
        </div>,
        showPasteTile && !disabled ? (
          <PasteTileButton disabled={disabled} onPasteText={(txt) => onChange(txt)} />
        ) : null,
        'start'
      );
    case 'contact':
      return (
        <div className="rounded-lg border border-[var(--border-default)] bg-white p-2.5 text-[#1f2937]">
          <ContactField value={strVal} disabled={disabled} onChange={(next) => onChange(next)} />
        </div>
      );
    case 'location':
      return (
        <div className="rounded-lg border border-[var(--border-default)] bg-white p-2.5 text-[#1f2937]">
          <LocationField value={strVal} disabled={disabled} onChange={(next) => onChange(next)} />
        </div>
      );
    case 'json':
      return renderInputWithTiles(
        <div className="rounded-lg border border-[var(--border-default)] bg-white p-2.5 text-[#1f2937]">
          <JsonField value={strVal} disabled={disabled} onChange={(next) => onChange(next)} />
        </div>,
        showPasteTile && !disabled ? (
          <PasteTileButton disabled={disabled} onPasteText={(txt) => onChange(txt)} />
        ) : null,
        'start'
      );
    case 'file':
      return (
        <div className="rounded-lg border border-[var(--border-default)] bg-white p-2.5 text-[#1f2937]">
          <FilePickerField value={mediaVal} disabled={disabled} allowedMimeTypes={field.options?.allowedMimeTypes} allowedExtensions={field.options?.allowedExtensions} maxFileSizeMb={field.options?.maxFileSizeMb} multiple={field.options?.multiple} onChange={(next) => onChange(next)} />
        </div>
      );
    case 'camera':
      return (
        <div className="rounded-lg border border-[var(--border-default)] bg-white p-2.5 text-[#1f2937]">
          <CameraCaptureField value={mediaVal} disabled={disabled} allowedMimeTypes={field.options?.allowedMimeTypes} allowedExtensions={field.options?.allowedExtensions} maxFileSizeMb={field.options?.maxFileSizeMb} onChange={(next) => onChange(next)} />
        </div>
      );
    case 'audio':
      return (
        <div className="rounded-lg border border-[var(--border-default)] bg-white p-1.5 text-[#1f2937]">
          <AudioRecorderField
            value={mediaVal}
            disabled={disabled}
            allowedMimeTypes={field.options?.allowedMimeTypes}
            allowedExtensions={field.options?.allowedExtensions}
            maxFileSizeMb={field.options?.maxFileSizeMb}
            onChange={(next) => onChange(next)}
            onRegisterActiveRecorder={onRegisterActiveRecorder}
          />
        </div>
      );
    case 'video':
      return (
        <div className="rounded-lg border border-[var(--border-default)] bg-white p-1.5 text-[#1f2937]">
          <VideoRecorderField
            value={mediaVal}
            disabled={disabled}
            allowedMimeTypes={field.options?.allowedMimeTypes}
            allowedExtensions={field.options?.allowedExtensions}
            maxFileSizeMb={field.options?.maxFileSizeMb}
            defaultFacingMode={field.options?.videoFacingMode}
            onChange={(next) => onChange(next)}
            onRegisterActiveRecorder={onRegisterActiveRecorder}
          />
        </div>
      );
    case 'signature':
      return (
        <div className="space-y-1.5">
          <div className="rounded-lg border border-[var(--border-default)] bg-white p-2.5 text-[#1f2937]">
            <SignaturePadField value={mediaVal} disabled={disabled} maxFileSizeMb={field.options?.maxFileSizeMb} onChange={(next) => onChange(next)} />
          </div>
          {field.options?.enableFullscreenCanvasTile && !disabled && (
            <button
              type="button"
              onClick={() => setCanvasFullscreen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[11.5px] font-medium text-[var(--text-secondary)] cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" /> Full-screen signature pad
            </button>
          )}
          {canvasFullscreen && (
            <div className="fixed inset-0 z-[130] bg-white text-[#1f2937] flex flex-col p-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#e4e7ec]">
                <h3 className="text-[15px] font-bold">{field.label}</h3>
                <button
                  type="button"
                  onClick={() => setCanvasFullscreen(false)}
                  className="px-3 py-1.5 rounded-lg bg-[#1d5ce0] text-white text-[12.5px] font-medium cursor-pointer"
                >
                  Done
                </button>
              </div>
              <div className="flex-1 flex items-center justify-center p-2">
                <div className="w-full max-w-4xl">
                  <SignaturePadField value={mediaVal} disabled={disabled} maxFileSizeMb={field.options?.maxFileSizeMb} onChange={(next) => onChange(next)} />
                </div>
              </div>
            </div>
          )}
        </div>
      );
    case 'draw':
      return (
        <div className="space-y-1.5">
          <DrawCanvasField
            value={mediaVal}
            disabled={disabled}
            defaultBgColor={field.options?.drawBgColor || '#ffffff'}
            canvasHeight={field.options?.drawHeight ?? 280}
            maxFileSizeMb={field.options?.maxFileSizeMb}
            onChange={(next) => onChange(next)}
          />
          {field.options?.enableFullscreenCanvasTile && !disabled && (
            <button
              type="button"
              onClick={() => setCanvasFullscreen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[11.5px] font-medium text-[var(--text-secondary)] cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" /> Full-screen canvas
            </button>
          )}
          {canvasFullscreen && (
            <div className="fixed inset-0 z-[130] bg-white text-[#1f2937] flex flex-col p-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#e4e7ec]">
                <h3 className="text-[15px] font-bold">{field.label}</h3>
                <button
                  type="button"
                  onClick={() => setCanvasFullscreen(false)}
                  className="px-3 py-1.5 rounded-lg bg-[#1d5ce0] text-white text-[12.5px] font-medium cursor-pointer"
                >
                  Done
                </button>
              </div>
              <div className="flex-1 overflow-auto p-2">
                <DrawCanvasField
                  value={mediaVal}
                  disabled={disabled}
                  defaultBgColor={field.options?.drawBgColor || '#ffffff'}
                  canvasHeight={Math.max(420, typeof window !== 'undefined' ? window.innerHeight - 160 : 500)}
                  maxFileSizeMb={field.options?.maxFileSizeMb}
                  onChange={(next) => onChange(next)}
                />
              </div>
            </div>
          )}
        </div>
      );

    default: {
      const textTiles = (
        <>
          {showAiAssist && !disabled && ['text', 'email', 'url', 'tel'].includes(field.type) && (
            <AiFieldAssist
              fieldLabel={field.label}
              fieldType={field.type}
              currentValue={strVal}
              fieldContext={buildAiContext()}
              onApply={(txt) => onChange(txt)}
            />
          )}
          {showPasteTile && !disabled && (
            <PasteTileButton disabled={disabled} onPasteText={(txt) => onChange(txt)} />
          )}
          {showSpellcheckTile && !disabled && (
            <SpellcheckTileButton
              active={spellcheckOn}
              onToggle={() => setSpellcheckOn((s) => !s)}
            />
          )}
          {showCaseConvertTile && !disabled && (
            <CaseConvertTileButton value={strVal} onConvert={(next) => onChange(next)} />
          )}
          {showSetEventTile && !disabled && (
            <SetEventTileButton
              field={field}
              strVal={strVal}
              library={currentLibrary}
              draft={draft as Record<string, unknown>}
            />
          )}
          {showVoice && !disabled && (
            <VoiceTileButton
              disabled={disabled}
              mode={voiceMode}
              onTranscript={(txt) => onChange(strVal ? `${strVal} ${txt}` : txt)}
            />
          )}
          {showOcrTile && !disabled && (
            <OcrTileButton
              disabled={disabled}
              onInsert={(txt) => onChange(strVal ? `${strVal} ${txt}` : txt)}
              onReplace={(txt) => onChange(txt)}
            />
          )}
          {showColorTile && !disabled && (
            <ColorTilePicker onPick={(hex) => onChange(hex)} />
          )}
          {showIconTile && !disabled && (
            <IconTilePicker
              onPick={(glyph) => onChange(strVal ? `${glyph} ${strVal}` : glyph)}
            />
          )}
          {field.options?.autoGenerate && field.options.autoGenerate !== 'none' && !disabled && (
            <button
              type="button"
              onClick={() => onChange(generateValueFromFieldOptions(field.options))}
              className="h-[38px] w-[38px] rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] flex items-center justify-center shrink-0 cursor-pointer"
              title="Generate random value"
              aria-label="Generate random value"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          )}
        </>
      );
      return (
        <div className="space-y-1.5">
          {renderInputWithTiles(
            wrapPrefixSuffix(
              <input
                type="text"
                list={suggestions.length > 0 ? autocompleteId : undefined}
                value={strVal}
                disabled={disabled}
                spellCheck={showSpellcheckTile ? spellcheckOn : true}
                onChange={(e) => onChange(e.target.value)}
                placeholder={field.options?.placeholder || `Enter ${field.label.toLowerCase()}...`}
                className={`${INPUT_BASE} min-w-[140px] ${prefix ? 'rounded-l-none' : ''} ${suffix ? 'rounded-r-none' : ''} ${limitWarnCls}`}
              />
            ),
            textTiles
          )}
          {suggestions.length > 0 && (
            <datalist id={autocompleteId}>
              {suggestions.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          )}
        </div>
      );
    }
  }
}

function parsePhoneFromVCard(text: string): string | null {
  const lines = text.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (/^TEL(;|:)/i.test(line)) {
      const idx = line.indexOf(':');
      if (idx !== -1) {
        const val = line.slice(idx + 1).trim();
        if (val) return val;
      }
    }
  }
  return null;
}

function PhoneFieldWithContactPicker({
  value,
  disabled,
  placeholder,
  showContactPicker,
  hasLimitWarning,
  suggestions,
  autocompleteId,
  onChange,
}: {
  value: string;
  disabled?: boolean;
  placeholder: string;
  showContactPicker: boolean;
  hasLimitWarning?: boolean;
  suggestions: string[];
  autocompleteId: string;
  onChange: (next: string) => void;
}) {
  const vcfInputRef = useRef<HTMLInputElement | null>(null);
  const [pickerNote, setPickerNote] = useState<string | null>(null);

  const handlePickContact = async () => {
    setPickerNote(null);
    const nav = navigator as Navigator & {
      contacts?: {
        select: (
          props: Array<'name' | 'tel' | 'email'>,
          options?: { multiple?: boolean }
        ) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
      };
    };

    if (nav.contacts && typeof nav.contacts.select === 'function') {
      try {
        const results = await nav.contacts.select(['name', 'tel'], { multiple: false });
        const phone = results?.[0]?.tel?.find((t) => t && t.trim().length > 0);
        if (phone) {
          onChange(phone.trim());
        } else if (results && results.length > 0) {
          setPickerNote('Selected contact has no phone number.');
        }
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (/abort|cancel/i.test(msg)) return;
        setPickerNote('Could not open Contacts — you can pick a .vcf contact file instead.');
      }
    }

    if (vcfInputRef.current) {
      vcfInputRef.current.value = '';
      vcfInputRef.current.click();
    }
  };

  const handleVcfChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const phone = parsePhoneFromVCard(text);
      if (phone) {
        onChange(phone);
        setPickerNote(null);
      } else {
        setPickerNote('No phone number found in that contact card (.vcf).');
      }
    } catch {
      setPickerNote('Could not read the selected contact card.');
    }
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1.5">
        <input
          type="tel"
          list={suggestions.length > 0 ? autocompleteId : undefined}
          disabled={disabled}
          value={value}
          onChange={(e) => {
            setPickerNote(null);
            onChange(e.target.value);
          }}
          placeholder={placeholder}
          className={`${INPUT_BASE} font-mono ${
            hasLimitWarning
              ? '!border-[var(--danger)] focus:!border-[var(--danger)] ring-2 ring-[var(--danger)]/20'
              : ''
          }`}
        />
        {showContactPicker && !disabled && (
          <>
            <button
              type="button"
              onClick={() => void handlePickContact()}
              className="h-[38px] w-[38px] rounded-lg border border-[var(--border-default)] hover:bg-[var(--accent-soft)] hover:border-[var(--accent)]/40 text-[var(--accent)] flex items-center justify-center shrink-0 transition-colors"
              title="Pick from contacts (mobile Contacts or .vcf file)"
              aria-label="Pick phone number from contacts"
            >
              <UserPlus className="w-4 h-4" />
            </button>
            <input
              ref={vcfInputRef}
              type="file"
              accept=".vcf,text/vcard"
              onChange={(e) => void handleVcfChange(e)}
              className="hidden"
            />
          </>
        )}
        {value.trim() && (
          <a
            href={`tel:${value.replace(/[^\d+]/g, '')}`}
            className="h-[38px] w-[38px] rounded-lg border border-[var(--border-default)] hover:bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0"
            title="Call number"
          >
            <Phone className="w-4 h-4" />
          </a>
        )}
        {suggestions.length > 0 && (
          <datalist id={autocompleteId}>
            {suggestions.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        )}
      </div>
      {pickerNote && (
        <p className="text-[11px] text-[var(--text-muted)]">{pickerNote}</p>
      )}
    </div>
  );
}
function NumberPickerTileButton({
  value,
  isInteger,
  step = 1,
  min,
  max,
  label,
  compact,
  onChange,
}: {
  value: string;
  isInteger?: boolean;
  step?: number;
  min?: number;
  max?: number;
  label: string;
  compact?: boolean;
  onChange: (next: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value || '');
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) setDraft(value || '');
  }, [open, value]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', onDoc);
    return () => window.removeEventListener('mousedown', onDoc);
  }, [open]);

  const clampAndCommit = (raw: string) => {
    if (raw === '' || raw === '-') {
      setDraft(raw);
      onChange(raw === '-' ? '' : '');
      return;
    }
    let n = Number(raw);
    if (!Number.isFinite(n)) return;
    if (min !== undefined) n = Math.max(min, n);
    if (max !== undefined) n = Math.min(max, n);
    const formatted = isInteger ? String(Math.round(n)) : String(Number(n.toFixed(6)));
    setDraft(formatted);
    onChange(formatted);
  };

  const bump = (delta: number) => {
    const cur = Number(draft || value || 0);
    const base = Number.isFinite(cur) ? cur : 0;
    clampAndCommit(String(base + delta));
  };

  const pressKey = (k: string) => {
    if (k === 'clear') {
      setDraft('');
      onChange('');
      return;
    }
    if (k === 'back') {
      const next = draft.slice(0, -1);
      setDraft(next);
      onChange(next);
      return;
    }
    if (k === '.' && (isInteger || draft.includes('.'))) return;
    if (k === '-') {
      const next = draft.startsWith('-') ? draft.slice(1) : `-${draft}`;
      setDraft(next);
      if (next !== '-') onChange(next);
      return;
    }
    const next = `${draft}${k}`;
    setDraft(next);
    if (Number.isFinite(Number(next))) onChange(next);
  };

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`${compact ? 'h-8 w-8 rounded-md' : 'h-[38px] w-[38px] rounded-lg'} border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
          open
            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
            : 'border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--accent)]'
        }`}
        title="Open number picker"
        aria-label={`Open number picker for ${label}`}
      >
        <Hash className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1.5 z-[80] w-60 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xl p-3 space-y-2.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => bump(-step)}
              className="h-9 w-9 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] flex items-center justify-center cursor-pointer"
              title={`Decrease by ${step}`}
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <input
              type="text"
              inputMode="decimal"
              value={draft}
              onChange={(e) => {
                const raw = e.target.value;
                setDraft(raw);
                if (raw === '' || Number.isFinite(Number(raw))) onChange(raw);
              }}
              className="flex-1 min-w-0 h-9 px-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-center font-mono text-[14px] font-semibold tabular-nums text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              placeholder="0"
            />
            <button
              type="button"
              onClick={() => bump(step)}
              className="h-9 w-9 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] flex items-center justify-center cursor-pointer"
              title={`Increase by ${step}`}
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-4 gap-1">
            {[-10, -5, 5, 10].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => bump(d)}
                className="h-7 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] text-[11px] font-mono font-semibold cursor-pointer"
              >
                {d > 0 ? `+${d}` : d}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-1">
            {['7', '8', '9', '4', '5', '6', '1', '2', '3', isInteger ? '-' : '.', '0', 'back'].map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => pressKey(k)}
                className="h-8 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)] text-[13px] font-mono font-medium cursor-pointer"
              >
                {k === 'back' ? '⌫' : k === '-' ? '±' : k}
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => pressKey('clear')}
              className="h-7 px-2.5 rounded-md text-[11.5px] text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="h-7 px-3 rounded-md bg-[var(--accent)] text-white text-[11.5px] font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function YearPickerField({
  value,
  disabled,
  min,
  max,
  placeholder,
  label,
  showNumberPickerTile,
  onChange,
}: {
  value: string;
  disabled: boolean;
  min?: number;
  max?: number;
  placeholder: string;
  label: string;
  showNumberPickerTile?: boolean;
  onChange: (next: string) => void;
}) {
  const currentYear = new Date().getFullYear();
  const parsed = Number(value);
  const initialBase = Number.isFinite(parsed) && parsed > 1000 ? parsed : currentYear;
  const [open, setOpen] = useState(false);
  const [decadeStart, setDecadeStart] = useState(Math.floor(initialBase / 12) * 12);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', onDoc);
    return () => window.removeEventListener('mousedown', onDoc);
  }, [open]);

  const minY = min ?? 1900;
  const maxY = max ?? 2100;
  const stepYear = (delta: number) => {
    const base = Number.isFinite(parsed) && value.trim() !== '' ? parsed : currentYear;
    const next = Math.min(maxY, Math.max(minY, base + delta));
    onChange(String(next));
  };
  const years = Array.from({ length: 12 }, (_, i) => decadeStart + i);

  return (
    <div ref={rootRef} className="relative">
      <div className="flex items-center gap-1.5">
        {!disabled && (
          <button
            type="button"
            onClick={() => stepYear(-1)}
            className="h-[38px] w-[34px] rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] flex items-center justify-center shrink-0 cursor-pointer"
            title="Previous year"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        )}
        <input
          type="number"
          min={minY}
          max={maxY}
          step={1}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={`${INPUT_BASE} font-mono tabular-nums text-center`}
        />
        {!disabled && (
          <>
            <button
              type="button"
              onClick={() => stepYear(1)}
              className="h-[38px] w-[34px] rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] flex items-center justify-center shrink-0 cursor-pointer"
              title="Next year"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setDecadeStart(Math.floor(initialBase / 12) * 12);
                setOpen((v) => !v);
              }}
              className={`h-[38px] w-[38px] rounded-lg border flex items-center justify-center shrink-0 cursor-pointer ${
                open
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--accent)]'
              }`}
              title="Open year grid picker"
              aria-label={`Open year picker for ${label}`}
            >
              <Calendar className="w-4 h-4" />
            </button>
            {showNumberPickerTile && (
              <NumberPickerTileButton
                value={value}
                isInteger
                step={1}
                min={minY}
                max={maxY}
                label={label}
                onChange={(next) => onChange(next)}
              />
            )}
          </>
        )}
      </div>
      {open && !disabled && (
        <div className="absolute right-0 top-full mt-1.5 z-[80] w-64 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xl p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setDecadeStart((d) => d - 12)}
              className="h-7 w-7 rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-hover)] flex items-center justify-center cursor-pointer"
              title="Earlier years"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="text-[12.5px] font-mono font-semibold text-[var(--text-primary)]">
              {decadeStart} – {decadeStart + 11}
            </span>
            <button
              type="button"
              onClick={() => setDecadeStart((d) => d + 12)}
              className="h-7 w-7 rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-hover)] flex items-center justify-center cursor-pointer"
              title="Later years"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {years.map((y) => {
              const outOfRange = y < minY || y > maxY;
              const isSelected = String(y) === value;
              const isCurrent = y === currentYear;
              return (
                <button
                  key={y}
                  type="button"
                  disabled={outOfRange}
                  onClick={() => {
                    onChange(String(y));
                    setOpen(false);
                  }}
                  className={`h-8 rounded-lg text-[12.5px] font-mono font-medium cursor-pointer transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
                    isSelected
                      ? 'bg-[var(--accent)] text-white font-semibold'
                      : isCurrent
                      ? 'border border-[var(--accent)] text-[var(--accent)] bg-[var(--accent-soft)]/50'
                      : 'border border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
                  }`}
                >
                  {y}
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between pt-0.5">
            <button
              type="button"
              onClick={() => {
                onChange('');
                setOpen(false);
              }}
              className="h-7 px-2 rounded-md text-[11.5px] text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => {
                onChange(String(currentYear));
                setOpen(false);
              }}
              className="h-7 px-2.5 rounded-md border border-[var(--accent)] text-[var(--accent)] hover:bg-[var(--accent-soft)] text-[11.5px] font-semibold cursor-pointer"
            >
              This Year ({currentYear})
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
