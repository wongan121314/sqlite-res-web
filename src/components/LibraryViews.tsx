/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  Bookmark,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Filter,
  Image as ImageIcon,
  Layers,
  Mail,
  MessageSquare,
  Mic,
  PenLine,
  Phone,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  Share2,
  SlidersHorizontal,
  Square,
  Star,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import {
  CHOICE_DOT_COLORS,
  CellValue,
  FieldDef,
  FilterCondition,
  LibraryDef,
  MediaAsset,
  RecordRow,
  SavedViewDef,
  SortRule,
  applyPrefixSuffix,
  fieldStyleToCss,
  formatNumberDisplay,
  getBooleanLabels,
  getChoicesForField,
  getStatusStageColor,
  getStatusStages,
  getTitleField,
  isIsoDateLike,
  isLayoutFieldType,
  isMediaAsset,
  isSafeHttpUrl,
  parseMultiValues,
  summarizeRecordTitle,
  uid,
} from '../types/database';
import {
  isListItemDone,
  stripListItemPrefix,
  toggleListItemDone,
} from './ListCheckboxRadioEditors';
import { RatingShapeIcon } from './CustomFieldEditors';
import { parseSubformEntries } from './WorkflowSubformEditors';
import { loadAttachmentBlob } from '../utils/persistence';
import { getDisplayAttachmentName, resolveOrDownloadAttachmentBlob } from '../utils/attachmentFetcher';
import { evaluateSafeFormula, formatDuration } from '../utils/safeFormula';
import {
  DATE_FILTER_PRESETS,
  NO_VALUE_OPS,
  formatDateScheduleSummary,
  formatDateTimeDisplay,
  getRangeForPreset,
  getScheduleOccurrencesInRange,
  getSchedulePrimaryDate,
  isDateLikeField,
  matchesDateFilter,
  matchesScheduleExactDate,
  normalizeDateForField,
  parseDateSchedule,
  parseFlexibleDate,
} from '../utils/dateUtils';
import { parseSafeInlineCss } from '../utils/security';
import { LibraryIcon } from './LibraryIcon';
import { AttachmentPreviewModal } from './AttachmentPreviewModal';
import { MarkdownPreviewModal } from './MarkdownRenderer';
import { BarcodePreviewSvg } from './BarcodeField';
import { resolveLookupOrRollup } from './RecordDrawer';
import type { SyncedFileEntry } from '../services/googleDriveSync';

export interface SharedViewProps {
  library: LibraryDef;
  records: RecordRow[];
  allLibraries: LibraryDef[];
  allRecords: Record<string, RecordRow[]>;
  activeRecordId: string | null;
  onSelectRecord: (row: RecordRow) => void;
  onNewRecord: (preset?: Record<string, CellValue>) => void;
  onUpdateRecordField: (rowId: string, fieldKey: string, value: CellValue) => void;
  onJumpToRecord?: (libraryId: string, recordId: string) => void;
  onBulkDelete?: (recordIds: string[]) => void;
  onBulkDuplicate?: (recordIds: string[]) => void;
  onBulkUpdateField?: (recordIds: string[], fieldKey: string, value: CellValue) => void;
  onPrintRecords?: (rows: RecordRow[], includeAttachments: boolean) => void;
  onOpenReport?: (rows: RecordRow[]) => void;
  onNotify?: (message: string) => void;
  fileManifest?: Record<string, SyncedFileEntry>;
  sharedLibraryId?: string;
  onOpenComments?: () => void;
  commentCount?: number;
  favoriteRecordIds?: Set<string>;
  onToggleFavorite?: (recordId: string) => void;
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

export function resolveFieldDisplayValue(
  field: FieldDef,
  row: RecordRow,
  allLibraries: LibraryDef[],
  allRecords: Record<string, RecordRow[]>
): CellValue {
  if (field.type === 'formula') {
    const expr = field.options?.expression || '';
    if (!expr.trim()) return '';
    const ownerLib = allLibraries.find((l) => l.fields.some((f) => f.id === field.id));
    const res = evaluateSafeFormula(expr, row as Record<string, unknown>, ownerLib?.fields);
    if (res.error) return `#ERR`;
    if (typeof res.value === 'boolean') return res.value ? 1 : 0;
    return res.value ?? '';
  }
  if (field.type === 'lookup' || field.type === 'rollup') {
    return resolveLookupOrRollup(field, row, row.__id, allLibraries, allRecords);
  }
  const raw = row[field.key];
  if (field.type === 'relation' && raw && typeof raw === 'string') {
    const targetId = field.options?.targetLibraryId;
    if (!targetId) return raw;
    const targetLib = allLibraries.find((l) => l.id === targetId);
    const targetRows = allRecords[targetId] || [];
    const targetRow = targetRows.find((r) => r.__id === raw);
    if (targetLib && targetRow) {
      const displayKey = field.options?.displayField;
      if (
        displayKey &&
        targetRow[displayKey] !== undefined &&
        targetRow[displayKey] !== null &&
        targetRow[displayKey] !== ''
      ) {
        return String(targetRow[displayKey]);
      }
      return summarizeRecordTitle(targetLib, targetRow);
    }
    return raw;
  }
  return raw ?? '';
}

function getChoiceDotColor(field: FieldDef, value: string): string {
  if (field.type === 'status') {
    return getStatusStageColor(field, value);
  }
  return field.options?.choiceColors?.[value] || CHOICE_DOT_COLORS[value] || '#667085';
}

function getStringForSearch(
  field: FieldDef,
  row: RecordRow,
  allLibraries: LibraryDef[],
  allRecords: Record<string, RecordRow[]>,
  fileManifest?: Record<string, SyncedFileEntry>
): string {
  const val = resolveFieldDisplayValue(field, row, allLibraries, allRecords);
  if (val === null || val === undefined) return '';
  if (isMediaAsset(val)) return getDisplayAttachmentName(val, fileManifest);
  if (typeof val === 'string' && (field.type === 'date' || field.type === 'datetime')) {
    const sched = parseDateSchedule(val);
    if (sched) return formatDateScheduleSummary(sched, field);
  }
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

function applyFiltersAndSort(
  records: RecordRow[],
  library: LibraryDef,
  search: string,
  filters: FilterCondition[],
  sort: SortRule | null,
  allLibraries: LibraryDef[],
  allRecords: Record<string, RecordRow[]>,
  fileManifest?: Record<string, SyncedFileEntry>
): RecordRow[] {
  const q = search.trim().toLowerCase();
  let list = records.filter((row) => {
    if (q) {
      const matched = library.fields.some((f) =>
        f.type !== 'password' &&
        !isLayoutFieldType(f.type) &&
        getStringForSearch(f, row, allLibraries, allRecords, fileManifest).toLowerCase().includes(q)
      );
      if (!matched) return false;
    }
    for (const flt of filters) {
      const field = library.fields.find((f) => f.key === flt.fieldKey);
      if (!field) continue;
      const textVal = getStringForSearch(field, row, allLibraries, allRecords, fileManifest);
      const raw = row[field.key];
      const empty = raw === null || raw === undefined || raw === '';
      if (flt.op === 'is_empty') {
        if (!empty) return false;
        continue;
      }
      if (flt.op === 'is_not_empty') {
        if (empty) return false;
        continue;
      }
      if (
        flt.op === 'today' ||
        flt.op === 'yesterday' ||
        flt.op === 'this_week' ||
        flt.op === 'last_week' ||
        flt.op === 'this_month' ||
        flt.op === 'last_month' ||
        flt.op === 'this_year' ||
        flt.op === 'last_year' ||
        flt.op === 'last_7_days' ||
        flt.op === 'last_30_days' ||
        flt.op === 'on_or_after' ||
        flt.op === 'on_or_before'
      ) {
        if (!matchesDateFilter(raw, flt.op, flt.value)) return false;
        continue;
      }
      if (!flt.value.trim()) continue;
      const needle = flt.value.trim().toLowerCase();
      if (flt.op === 'contains') {
        if (!textVal.toLowerCase().includes(needle)) return false;
      } else if (flt.op === 'not_contains') {
        if (textVal.toLowerCase().includes(needle)) return false;
      } else if (flt.op === 'eq') {
        if (isDateLikeField(field)) {
          const target = parseFlexibleDate(flt.value);
          if (target) {
            if (!matchesScheduleExactDate(raw, target)) return false;
          } else if (textVal.toLowerCase() !== needle) return false;
        } else if (textVal.toLowerCase() !== needle) return false;
      } else if (flt.op === 'neq') {
        if (textVal.toLowerCase() === needle) return false;
      } else if (flt.op === 'gt') {
        const a = Number(raw);
        const b = Number(flt.value);
        if (Number.isFinite(a) && Number.isFinite(b)) {
          if (!(a > b)) return false;
        } else if (!(textVal > flt.value)) return false;
      } else if (flt.op === 'lt') {
        const a = Number(raw);
        const b = Number(flt.value);
        if (Number.isFinite(a) && Number.isFinite(b)) {
          if (!(a < b)) return false;
        } else if (!(textVal < flt.value)) return false;
      }
    }
    return true;
  });

  if (sort) {
    const field = library.fields.find((f) => f.key === sort.fieldKey);
    if (field) {
      list = [...list].sort((a, b) => {
        const va = resolveFieldDisplayValue(field, a, allLibraries, allRecords);
        const vb = resolveFieldDisplayValue(field, b, allLibraries, allRecords);
        const emptyA = va === null || va === undefined || va === '';
        const emptyB = vb === null || vb === undefined || vb === '';
        if (emptyA && emptyB) return 0;
        if (emptyA) return 1;
        if (emptyB) return -1;
        let cmp = 0;
        if (isDateLikeField(field)) {
          cmp = getSchedulePrimaryDate(va).localeCompare(getSchedulePrimaryDate(vb), undefined, {
            numeric: true,
            sensitivity: 'base',
          });
        } else if (
          ['integer', 'real', 'range', 'rating', 'duration', 'checkbox', 'formula', 'rollup'].includes(
            field.type
          ) &&
          Number.isFinite(Number(va)) &&
          Number.isFinite(Number(vb))
        ) {
          cmp = Number(va) - Number(vb);
        } else {
          cmp = String(va).localeCompare(String(vb), undefined, {
            numeric: true,
            sensitivity: 'base',
          });
        }
        return sort.dir === 'asc' ? cmp : -cmp;
      });
    }
  }
  return list;
}

function downloadBlob(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function buildRecordsTextExport(
  library: LibraryDef,
  rows: RecordRow[],
  allLibraries: LibraryDef[],
  allRecords: Record<string, RecordRow[]>,
  includeAttachments: boolean,
  fileManifest?: Record<string, SyncedFileEntry>
): string {
  return rows
    .map((row, idx) => {
      const lines = [`=== ${library.singularName} #${idx + 1}: ${summarizeRecordTitle(library, row)} ===`];
      library.fields.forEach((f) => {
        if (f.type === 'password' || isLayoutFieldType(f.type)) return;
        const val = resolveFieldDisplayValue(f, row, allLibraries, allRecords);
        if (val === null || val === undefined || val === '') return;
        if (isMediaAsset(val)) {
          if (includeAttachments) {
            lines.push(
              `${f.label}: [Attachment] ${getDisplayAttachmentName(val, fileManifest)} (${val.mime || 'file'})`
            );
          }
          return;
        }
        lines.push(`${f.label}: ${typeof val === 'object' ? JSON.stringify(val) : String(val)}`);
      });
      return lines.join('\n');
    })
    .join('\n\n');
}

function buildRecordsCsvExport(
  library: LibraryDef,
  rows: RecordRow[],
  allLibraries: LibraryDef[],
  allRecords: Record<string, RecordRow[]>,
  includeAttachments: boolean,
  fileManifest?: Record<string, SyncedFileEntry>
): string {
  const fields = library.fields.filter(
    (f) =>
      f.type !== 'password' &&
      !isLayoutFieldType(f.type) &&
      (includeAttachments || !['file', 'camera', 'audio', 'video', 'signature', 'draw'].includes(f.type))
  );
  const esc = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines = [fields.map((f) => esc(f.label)).join(',')];
  rows.forEach((row) => {
    lines.push(
      fields
        .map((f) => {
          const val = resolveFieldDisplayValue(f, row, allLibraries, allRecords);
          if (val === null || val === undefined) return '';
          if (isMediaAsset(val)) return esc(getDisplayAttachmentName(val, fileManifest));
          if (typeof val === 'object') return esc(JSON.stringify(val));
          return esc(String(val));
        })
        .join(',')
    );
  });
  return lines.join('\n');
}

/* -------------------------------------------------------------------------- */
/* Compact Cell Renderer (with clickable Attachment & Markdown previews!)     */
/* -------------------------------------------------------------------------- */

function AssetThumb({
  asset,
  alt,
  className,
  fallback,
  sharedLibraryId,
}: {
  asset: MediaAsset;
  alt: string;
  className: string;
  fallback?: React.ReactNode;
  sharedLibraryId?: string;
}) {
  const [src, setSrc] = useState<string | null>(asset.dataUrl || null);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    if (asset.dataUrl) {
      setSrc(asset.dataUrl);
      return;
    }
    if (asset.blob instanceof Blob) {
      createdUrl = URL.createObjectURL(asset.blob);
      setSrc(createdUrl);
      return () => {
        if (createdUrl) URL.revokeObjectURL(createdUrl);
      };
    }
    if (asset.id) {
      const resolveThumb = async () => {
        const localBlob = await loadAttachmentBlob(asset.id!).catch(() => null);
        if (!active) return;
        if (localBlob) {
          createdUrl = URL.createObjectURL(localBlob);
          setSrc(createdUrl);
          return;
        }
        if (asset.sharedLibraryId || sharedLibraryId || asset.driveFileId) {
          const remoteRes = await resolveOrDownloadAttachmentBlob(asset, {
            interactiveAuth: false,
            sharedLibraryId,
          });
          if (!active) return;
          if (remoteRes.ok) {
            createdUrl = URL.createObjectURL(remoteRes.blob);
            setSrc(createdUrl);
            return;
          }
        }
        setSrc(null);
      };
      void resolveThumb();
      return () => {
        active = false;
        if (createdUrl) URL.revokeObjectURL(createdUrl);
      };
    }
    setSrc(null);
  }, [asset, asset.id, asset.blob, asset.dataUrl, asset.sharedLibraryId, asset.driveFileId, sharedLibraryId]);

  if (!src) return <>{fallback ?? null}</>;
  return <img src={src} alt={alt} className={className} />;
}

function CompactCell({
  field,
  row,
  allLibraries,
  allRecords,
  onJumpToRecord,
  onPreviewAttachment,
  onPreviewMarkdown,
  onUpdateRecordField,
  fileManifest,
  isTitle,
}: {
  field: FieldDef;
  row: RecordRow;
  allLibraries: LibraryDef[];
  allRecords: Record<string, RecordRow[]>;
  onJumpToRecord?: (libraryId: string, recordId: string) => void;
  onPreviewAttachment?: (asset: MediaAsset, label: string) => void;
  onPreviewMarkdown?: (title: string, content: string, row: RecordRow) => void;
  onUpdateRecordField?: (rowId: string, fieldKey: string, value: CellValue) => void;
  fileManifest?: Record<string, SyncedFileEntry>;
  isTitle?: boolean;
}) {
  const [isEditingInline, setIsEditingInline] = useState(false);
  const [inlineDraft, setInlineDraft] = useState('');
  const [listModalOpen, setListModalOpen] = useState(false);
  const [listNewItem, setListNewItem] = useState('');
  const raw = row[field.key];
  const display = resolveFieldDisplayValue(field, row, allLibraries, allRecords);
  const customStyle = {
    ...(parseSafeInlineCss(field.options?.customCss) || {}),
    ...fieldStyleToCss(field.options?.fieldStyle),
  } as React.CSSProperties;
  const canDirectEdit = Boolean(field.options?.directEdit && !field.readonly && onUpdateRecordField);
  const stopBubble = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  const startInlineEdit = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const initial = raw === null || raw === undefined ? '' : typeof raw === 'object' ? '' : String(raw);
    setInlineDraft(initial);
    setIsEditingInline(true);
  };

  const commitInlineEdit = (nextVal?: string) => {
    const valStr = nextVal !== undefined ? nextVal : inlineDraft;
    setIsEditingInline(false);
    if (!onUpdateRecordField) return;
    if (field.type === 'integer' || field.type === 'real') {
      const trimmed = valStr.trim();
      if (trimmed === '') {
        onUpdateRecordField(row.__id, field.key, '');
      } else {
        const parsed = Number(trimmed);
        if (Number.isFinite(parsed)) {
          onUpdateRecordField(
            row.__id,
            field.key,
            field.type === 'integer' ? Math.trunc(parsed) : parsed
          );
        }
      }
      return;
    }
    onUpdateRecordField(row.__id, field.key, valStr);
  };

  if (field.type === 'checkbox') {
    const checked = Number(raw) === 1 || raw === '1' || raw === 'true';
    const labels = getBooleanLabels(field);
    const fmt = field.options?.booleanFormat || 'switch';
    const indicator =
      fmt === 'checkbox' ? (
        <span
          className={`w-4 h-4 rounded border inline-flex items-center justify-center shrink-0 transition-colors ${
            checked
              ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
              : 'bg-[var(--bg-surface)] border-[var(--border-strong)]'
          }`}
        >
          {checked && <Check className="w-3 h-3 stroke-[3]" />}
        </span>
      ) : fmt === 'radio' ? (
        <span
          className={`w-4 h-4 rounded-full border inline-flex items-center justify-center shrink-0 transition-colors ${
            checked ? 'border-[var(--accent)]' : 'border-[var(--border-strong)]'
          }`}
        >
          {checked && <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />}
        </span>
      ) : (
        <span
          className={`relative w-8 h-4 rounded-full inline-block shrink-0 transition-colors ${
            checked ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
          }`}
        >
          <span
            className={`absolute top-0.5 w-3 h-3 rounded-full bg-white shadow transition-transform ${
              checked ? 'left-4' : 'left-0.5'
            }`}
          />
        </span>
      );

    if (canDirectEdit) {
      return (
        <button
          type="button"
          onPointerDown={stopBubble}
          onMouseDown={stopBubble}
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            onUpdateRecordField?.(row.__id, field.key, checked ? 0 : 1);
          }}
          style={customStyle}
          className="inline-flex items-center gap-2 px-1.5 py-0.5 rounded-md hover:bg-[var(--accent-soft)] text-[12.5px] font-medium transition-colors cursor-pointer"
          title={`Click to toggle (${checked ? labels.on : labels.off})`}
          aria-label={`Toggle ${field.label}`}
        >
          {indicator}
          <span className={checked ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'}>
            {checked ? labels.on : labels.off}
          </span>
        </button>
      );
    }

    return (
      <span
        style={customStyle}
        className="inline-flex items-center gap-2 text-[12.5px] font-medium"
      >
        {indicator}
        <span className={checked ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'}>
          {checked ? labels.on : labels.off}
        </span>
      </span>
    );
  }

  if ((field.type === 'select' || field.type === 'radio') && canDirectEdit) {
    const choices = getChoicesForField(field);
    const hasVal = raw !== null && raw !== undefined && raw !== '';
    const text = hasVal ? String(raw) : '';
    const dot = hasVal ? getChoiceDotColor(field, text) : '#94a3b8';
    const itemStyle =
      hasVal && field.options?.choiceItemStyles?.[text]
        ? (fieldStyleToCss(field.options.choiceItemStyles[text]) as React.CSSProperties)
        : undefined;
    return (
      <button
        type="button"
        onPointerDown={stopBubble}
        onMouseDown={stopBubble}
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          if (choices.length === 0) return;
          const idx = hasVal ? choices.indexOf(text) : -1;
          const next = choices[(idx + 1) % choices.length];
          onUpdateRecordField?.(row.__id, field.key, next);
        }}
        style={{ ...customStyle, ...(itemStyle || {}) }}
        className="inline-flex items-center gap-2 text-[12.5px] text-[var(--text-primary)] hover:bg-[var(--accent-soft)] px-2 py-1 rounded transition-colors whitespace-nowrap cursor-pointer border border-transparent hover:border-[var(--accent)]/30"
        title="Click to cycle choice directly"
      >
        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: dot }} />
        <span className={hasVal ? 'truncate' : 'truncate text-[var(--text-faint)]'}>
          {hasVal ? applyPrefixSuffix(text, field.options) : 'Select…'}
        </span>
      </button>
    );
  }

  if (field.type === 'status') {
    const stages = getStatusStages(field);
    const hasVal = raw !== null && raw !== undefined && raw !== '';
    const text = hasVal ? String(raw) : '';
    const color = hasVal ? getStatusStageColor(field, text) : '#94a3b8';

    if (canDirectEdit) {
      return (
        <button
          type="button"
          onPointerDown={stopBubble}
          onMouseDown={stopBubble}
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            if (stages.length === 0) return;
            const idx = hasVal ? stages.findIndex((s) => s.label === text) : -1;
            const next = stages[(idx + 1) % stages.length];
            onUpdateRecordField?.(row.__id, field.key, next.label);
          }}
          style={{
            backgroundColor: hasVal ? `${color}18` : 'transparent',
            borderColor: `${color}55`,
            color: hasVal ? color : 'var(--text-faint)',
            ...customStyle,
          }}
          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[12px] font-semibold hover:opacity-85 transition-opacity whitespace-nowrap cursor-pointer"
          title="Click to advance workflow stage"
        >
          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
          <span>{hasVal ? text : 'Set stage…'}</span>
        </button>
      );
    }

    if (!hasVal) return <span className="text-[var(--text-faint)]">—</span>;
    return (
      <span
        style={{
          backgroundColor: `${color}18`,
          borderColor: `${color}55`,
          color,
          ...customStyle,
        }}
        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[12px] font-semibold whitespace-nowrap"
      >
        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
        <span>{text}</span>
      </span>
    );
  }

  if (field.type === 'subform') {
    const entries = parseSubformEntries(raw);
    const repeatable = field.options?.subformRepeatable !== false;
    if (entries.length === 0) {
      return <span className="text-[var(--text-faint)]">—</span>;
    }
    const targetLib = allLibraries.find((l) => l.id === field.options?.subformLibraryId);
    const firstSummary = Object.entries(entries[0])
      .filter(([k, v]) => k !== '__rowId' && String(v).trim())
      .slice(0, 2)
      .map(([, v]) => String(v))
      .join(' · ');
    return (
      <span
        style={customStyle}
        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[11.5px] font-medium text-[var(--text-secondary)] max-w-[200px]"
        title={firstSummary || (targetLib ? `${targetLib.name}` : 'Subform entries')}
      >
        <span className="font-mono font-semibold text-[var(--text-primary)]">{entries.length}</span>
        <span className="truncate">
          {repeatable
            ? entries.length === 1
              ? targetLib?.singularName || 'entry'
              : `${targetLib?.name || 'entries'}`
            : firstSummary || 'entry'}
        </span>
      </span>
    );
  }

  if (field.type === 'rating' && canDirectEdit) {
    const num = Math.max(0, Math.round(Number(raw) || 0));
    const max = field.options?.max ?? 5;
    const labels = field.options?.ratingLabels;
    const shape = field.options?.ratingShape || 'star';
    const emoji = field.options?.ratingEmoji;
    const activeLbl = num > 0 ? (labels?.[num] || '').trim() : '';
    return (
      <span
        onPointerDown={stopBubble}
        onMouseDown={stopBubble}
        onClick={stopBubble}
        className="inline-flex items-center gap-0.5 text-[12.5px]"
        title={`Click to rate (${num} / ${max}${activeLbl ? ` · ${activeLbl}` : ''})`}
      >
        {Array.from({ length: Math.min(max, 5) }).map((_, i) => {
          const val = i + 1;
          const starLbl = (labels?.[val] || '').trim();
          return (
            <button
              key={i}
              type="button"
              onPointerDown={stopBubble}
              onMouseDown={stopBubble}
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onUpdateRecordField?.(row.__id, field.key, val === num ? 0 : val);
              }}
              title={starLbl ? `${val} — ${starLbl}` : `${val} / ${max}`}
              className="p-0.5 cursor-pointer hover:scale-110 transition-transform"
              aria-label={`Set ${field.label} to ${val}${starLbl ? ` (${starLbl})` : ''}`}
            >
              <RatingShapeIcon shape={shape} emoji={emoji} active={i < num} sizeClass="w-3.5 h-3.5" />
            </button>
          );
        })}
        {activeLbl && (
          <span className="ml-1 text-[11px] text-[var(--text-muted)] truncate max-w-[90px]">
            {activeLbl}
          </span>
        )}
      </span>
    );
  }

  if (field.type === 'range' && canDirectEdit) {
    const min = field.options?.min ?? 0;
    const max = field.options?.max ?? 100;
    const step = field.options?.step ?? 1;
    const unit = field.options?.unit ?? '';
    const num = Number.isFinite(Number(raw)) ? Number(raw) : min;
    return (
      <div
        onPointerDown={stopBubble}
        onMouseDown={stopBubble}
        onClick={stopBubble}
        className="inline-flex items-center gap-2 min-w-[130px] max-w-[180px]"
      >
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={num}
          onChange={(e) => onUpdateRecordField?.(row.__id, field.key, Number(e.target.value))}
          className="flex-1 accent-[var(--accent)] cursor-pointer h-1.5"
        />
        <span className="font-mono text-[11.5px] tabular-nums text-[var(--text-primary)] w-12 text-right shrink-0">
          {applyPrefixSuffix(`${num}${unit}`, field.options)}
        </span>
      </div>
    );
  }

  if (field.type === 'color' && canDirectEdit) {
    const hex = typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw) ? raw : '#2563eb';
    return (
      <label
        onPointerDown={stopBubble}
        onMouseDown={stopBubble}
        onClick={stopBubble}
        className="inline-flex items-center gap-2 font-mono text-[12px] text-[var(--text-secondary)] cursor-pointer hover:text-[var(--text-primary)]"
      >
        <input
          type="color"
          value={hex}
          onChange={(e) => onUpdateRecordField?.(row.__id, field.key, e.target.value)}
          className="w-5 h-5 rounded border border-[var(--border-default)] cursor-pointer bg-transparent p-0"
        />
        <span>{raw ? String(raw) : 'Pick'}</span>
      </label>
    );
  }

  if (
    canDirectEdit &&
    isEditingInline &&
    [
      'text',
      'textarea',
      'integer',
      'real',
      'email',
      'tel',
      'url',
      'date',
      'datetime',
      'time',
      'month',
      'week',
    ].includes(field.type)
  ) {
    const inputType =
      field.type === 'integer' || field.type === 'real'
        ? 'number'
        : field.type === 'datetime'
          ? 'datetime-local'
          : field.type === 'textarea'
            ? 'text'
            : field.type;
    return (
      <input
        type={inputType}
        step={field.type === 'real' ? 'any' : undefined}
        autoFocus
        value={inlineDraft}
        onPointerDown={stopBubble}
        onMouseDown={stopBubble}
        onClick={stopBubble}
        onChange={(e) => setInlineDraft(e.target.value)}
        onBlur={() => commitInlineEdit()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') {
            e.preventDefault();
            commitInlineEdit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            setIsEditingInline(false);
          }
        }}
        className="h-7 w-full min-w-[100px] max-w-[220px] px-2 rounded border border-[var(--accent)] bg-[var(--bg-surface)] text-[12.5px] text-[var(--text-primary)] outline-none shadow-xs"
      />
    );
  }

  if (field.type === 'password') {
    if (!raw) return <span className="text-[var(--text-faint)]">—</span>;
    return <span className="font-mono text-[12px] tracking-widest text-[var(--text-muted)]">••••••••</span>;
  }

  if (field.type === 'barcode') {
    if (!raw || typeof raw === 'object') return <span className="text-[var(--text-faint)]">—</span>;
    return (
      <div className="inline-flex items-center gap-2 max-w-[200px]">
        <BarcodePreviewSvg value={String(raw)} compact />
        <span className="font-mono text-[11.5px] text-[var(--text-secondary)] truncate">
          {applyPrefixSuffix(String(raw), field.options)}
        </span>
      </div>
    );
  }

  if (field.type === 'formula' || field.type === 'lookup' || field.type === 'rollup') {
    if (display === '' || display === null || display === undefined) {
      return <span className="text-[var(--text-faint)]">—</span>;
    }
    const isErr = display === '#ERR';
    return (
      <span
        style={customStyle}
        className={`font-mono text-[12.5px] tabular-nums ${
          isErr ? 'text-[var(--danger)]' : 'text-[var(--text-primary)] font-medium'
        }`}
      >
        {typeof display === 'number'
          ? formatNumberDisplay(display, field.options)
          : applyPrefixSuffix(String(display), field.options)}
      </span>
    );
  }

  if (raw === null || raw === undefined || raw === '') {
    if (
      canDirectEdit &&
      [
        'text',
        'textarea',
        'integer',
        'real',
        'email',
        'tel',
        'url',
        'date',
        'datetime',
        'time',
        'month',
        'week',
      ].includes(field.type)
    ) {
      return (
        <button
          type="button"
          onPointerDown={stopBubble}
          onMouseDown={stopBubble}
          onClick={startInlineEdit}
          title="Click to edit inline"
          className="px-1.5 py-0.5 rounded text-[12px] text-[var(--text-faint)] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer transition-colors"
        >
          Click to edit
        </button>
      );
    }
    if (
      canDirectEdit &&
      (field.type === 'list' || field.type === 'checkbox_group' || field.type === 'multiselect')
    ) {
      return (
        <>
          <button
            type="button"
            onPointerDown={stopBubble}
            onMouseDown={stopBubble}
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              setListModalOpen(true);
            }}
            title="Click to add or select items inline"
            className="px-1.5 py-0.5 rounded text-[12px] text-[var(--text-faint)] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)] inline-flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Plus className="w-3 h-3" />
            <span>Add items</span>
          </button>
          {listModalOpen &&
            createPortal(
              <div
                className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/45 backdrop-blur-[1px]"
                onPointerDown={stopBubble}
                onMouseDown={stopBubble}
                onClick={(e) => {
                  e.stopPropagation();
                  setListModalOpen(false);
                }}
              >
                <div
                  role="dialog"
                  aria-label={field.label}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
                >
                  <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                        {field.label}
                      </div>
                      <div className="text-[11.5px] text-[var(--text-muted)]">0 items · Direct edit</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setListModalOpen(false)}
                      className="p-1.5 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)] cursor-pointer"
                      aria-label="Close"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="p-4 space-y-3 overflow-y-auto">
                    {field.type === 'list' ? (
                      <>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            autoFocus
                            value={listNewItem}
                            onChange={(e) => setListNewItem(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && listNewItem.trim()) {
                                e.preventDefault();
                                onUpdateRecordField?.(row.__id, field.key, JSON.stringify([listNewItem.trim()]));
                                setListNewItem('');
                              }
                            }}
                            placeholder="Add item..."
                            className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                          />
                          <button
                            type="button"
                            disabled={!listNewItem.trim()}
                            onClick={() => {
                              if (!listNewItem.trim()) return;
                              onUpdateRecordField?.(row.__id, field.key, JSON.stringify([listNewItem.trim()]));
                              setListNewItem('');
                            }}
                            className="h-9 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 text-white text-[12.5px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <Plus className="w-3.5 h-3.5" /> Add
                          </button>
                        </div>
                        {getChoicesForField(field).length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {getChoicesForField(field).map((s) => (
                              <button
                                key={s}
                                type="button"
                                onClick={() => onUpdateRecordField?.(row.__id, field.key, JSON.stringify([s]))}
                                className="px-2.5 py-1 rounded-lg border border-dashed border-[var(--border-strong)] hover:border-[var(--accent)] text-[12px] text-[var(--text-secondary)] hover:text-[var(--accent)] inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" /> {s}
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="space-y-1.5">
                        {getChoicesForField(field).length === 0 ? (
                          <p className="text-[12.5px] text-[var(--text-faint)]">No options configured yet.</p>
                        ) : (
                          getChoicesForField(field).map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => onUpdateRecordField?.(row.__id, field.key, JSON.stringify([opt]))}
                              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--accent-soft)] text-left text-[13px] text-[var(--text-primary)] cursor-pointer transition-colors"
                            >
                              <span className="w-4 h-4 rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] shrink-0" />
                              <span className="truncate">{opt}</span>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>,
              document.body
            )}
        </>
      );
    }
    return <span className="text-[var(--text-faint)]">—</span>;
  }

  if (field.type === 'textarea') {
    const text = String(raw);
    const mdOn = field.options?.markdown !== false;
    if (canDirectEdit) {
      return (
        <button
          type="button"
          onPointerDown={stopBubble}
          onMouseDown={stopBubble}
          onClick={startInlineEdit}
          title="Click to edit inline"
          className="inline-flex items-center gap-1.5 text-left text-[var(--text-primary)] hover:bg-[var(--accent-soft)] rounded px-1.5 py-0.5 -mx-1.5 -my-0.5 max-w-[240px] cursor-text"
        >
          <span className="truncate">{text.replace(/\s+/g, ' ')}</span>
        </button>
      );
    }
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onPreviewMarkdown?.(field.label, text, row);
        }}
        title={mdOn ? 'Click to preview Markdown notes' : 'Click to view full text'}
        className="inline-flex items-center gap-1.5 text-left text-[var(--text-primary)] hover:text-[var(--accent)] max-w-[240px] group"
      >
        <Eye className="w-3 h-3 shrink-0 opacity-0 group-hover:opacity-70 transition-opacity" />
        <span className="truncate">{text.replace(/\s+/g, ' ')}</span>
      </button>
    );
  }

  if (field.type === 'select' || field.type === 'radio') {
    const text = String(raw);
    const dot = getChoiceDotColor(field, text);
    const itemStyle = field.options?.choiceItemStyles?.[text]
      ? (fieldStyleToCss(field.options.choiceItemStyles[text]) as React.CSSProperties)
      : undefined;
    return (
      <span
        style={{ ...customStyle, ...(itemStyle || {}) }}
        className="inline-flex items-center gap-2 text-[13px] text-[var(--text-primary)] whitespace-nowrap rounded px-1.5 py-0.5"
      >
        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: dot }} />
        <span className="truncate">{applyPrefixSuffix(text, field.options)}</span>
      </span>
    );
  }

  if (field.type === 'multiselect' || field.type === 'checkbox_group' || field.type === 'list') {
    const items = parseMultiValues(raw);
    if (items.length === 0) return <span className="text-[var(--text-faint)]">—</span>;
    const isList = field.type === 'list';
    const hasCustomItemStyles =
      field.options?.choiceItemStyles && Object.keys(field.options.choiceItemStyles).length > 0;
    const choices = getChoicesForField(field);
    const doneCount = isList ? items.filter((it) => isListItemDone(it)).length : 0;

    const commitItems = (next: string[]) => {
      onUpdateRecordField?.(row.__id, field.key, next.length > 0 ? JSON.stringify(next) : '');
    };

    const toggleListIdx = (idx: number) => {
      const next = items.map((it, i) => (i === idx ? toggleListItemDone(it) : it));
      commitItems(next);
    };

    const moveListIdx = (idx: number, delta: -1 | 1) => {
      const target = idx + delta;
      if (target < 0 || target >= items.length) return;
      const next = [...items];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      commitItems(next);
    };

    const removeListIdx = (idx: number) => {
      commitItems(items.filter((_, i) => i !== idx));
    };

    const addListItem = (val: string) => {
      const clean = val.trim();
      if (!clean) return;
      commitItems([...items, clean]);
      setListNewItem('');
    };

    const toggleChoiceOpt = (opt: string) => {
      const has = items.includes(opt);
      commitItems(has ? items.filter((x) => x !== opt) : [...items, opt]);
    };

    const renderModal = () =>
      listModalOpen
        ? createPortal(
            <div
              className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/45 backdrop-blur-[1px]"
              onPointerDown={stopBubble}
              onMouseDown={stopBubble}
              onClick={(e) => {
                e.stopPropagation();
                setListModalOpen(false);
              }}
            >
              <div
                role="dialog"
                aria-label={field.label}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
              >
                <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 shrink-0">
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                      {field.label}
                    </div>
                    <div className="text-[11.5px] text-[var(--text-muted)]">
                      {items.length} {items.length === 1 ? 'item' : 'items'}
                      {isList && doneCount > 0 ? ` · ${doneCount} done` : ''}
                      {canDirectEdit ? ' · Click item to toggle' : ' · Preview'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setListModalOpen(false)}
                    className="p-1.5 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)] cursor-pointer"
                    aria-label="Close preview"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-4 space-y-3 overflow-y-auto">
                  {canDirectEdit && isList && (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={listNewItem}
                        onChange={(e) => setListNewItem(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addListItem(listNewItem);
                          }
                        }}
                        placeholder="Add new item..."
                        className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                      />
                      <button
                        type="button"
                        disabled={!listNewItem.trim()}
                        onClick={() => addListItem(listNewItem)}
                        className="h-9 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 text-white text-[12.5px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add
                      </button>
                    </div>
                  )}

                  {isList ? (
                    <ul className="space-y-1.5">
                      {items.map((item, idx) => {
                        const done = isListItemDone(item);
                        const label = stripListItemPrefix(item);
                        const optColor =
                          field.options?.choiceColors?.[label] || field.options?.choiceColors?.[item];
                        const optStyle = field.options?.choiceItemStyles?.[label]
                          ? (fieldStyleToCss(field.options.choiceItemStyles[label]) as React.CSSProperties)
                          : field.options?.choiceItemStyles?.[item]
                            ? (fieldStyleToCss(field.options.choiceItemStyles[item]) as React.CSSProperties)
                            : undefined;
                        return (
                          <li
                            key={`${item}-${idx}`}
                            style={optStyle}
                            className="flex items-center gap-2 px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[13px] text-[var(--text-primary)]"
                          >
                            {canDirectEdit ? (
                              <button
                                type="button"
                                onClick={() => toggleListIdx(idx)}
                                className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                                  done
                                    ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                                    : 'border-[var(--border-strong)] bg-[var(--bg-surface)] hover:border-[var(--accent)]'
                                }`}
                                title={done ? 'Mark as incomplete' : 'Mark as done'}
                                aria-label={done ? `Uncheck ${label}` : `Check ${label}`}
                              >
                                {done && <Check className="w-3 h-3 stroke-[3]" />}
                              </button>
                            ) : (
                              <span
                                className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                  done
                                    ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                                    : 'border-[var(--border-subtle)] bg-transparent'
                                }`}
                              >
                                {done ? (
                                  <Check className="w-3 h-3 stroke-[3]" />
                                ) : (
                                  <span className="font-mono text-[10px] text-[var(--text-faint)]">
                                    {idx + 1}
                                  </span>
                                )}
                              </span>
                            )}
                            {optColor && (
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: optColor }}
                              />
                            )}
                            <span
                              onClick={canDirectEdit ? () => toggleListIdx(idx) : undefined}
                              className={`flex-1 min-w-0 break-words ${
                                canDirectEdit ? 'cursor-pointer select-none' : ''
                              } ${done ? 'line-through text-[var(--text-muted)]' : ''}`}
                            >
                              {label}
                            </span>
                            {canDirectEdit && (
                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => moveListIdx(idx, -1)}
                                  className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25 cursor-pointer"
                                  aria-label="Move up"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === items.length - 1}
                                  onClick={() => moveListIdx(idx, 1)}
                                  className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25 cursor-pointer"
                                  aria-label="Move down"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeListIdx(idx)}
                                  className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                                  aria-label="Remove item"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <div className="space-y-1.5">
                      {(canDirectEdit ? Array.from(new Set([...choices, ...items])) : items).map((opt) => {
                        const checked = items.includes(opt);
                        const optColor = field.options?.choiceColors?.[opt];
                        const optStyle = field.options?.choiceItemStyles?.[opt]
                          ? (fieldStyleToCss(field.options.choiceItemStyles[opt]) as React.CSSProperties)
                          : undefined;
                        return canDirectEdit ? (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => toggleChoiceOpt(opt)}
                            style={optStyle}
                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--accent-soft)] text-left text-[13px] text-[var(--text-primary)] cursor-pointer transition-colors"
                          >
                            <span
                              className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                checked
                                  ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                                  : 'border-[var(--border-strong)] bg-[var(--bg-surface)]'
                              }`}
                            >
                              {checked && <Check className="w-3 h-3 stroke-[3]" />}
                            </span>
                            {optColor && (
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: optColor }}
                              />
                            )}
                            <span className="flex-1 min-w-0 break-words">{opt}</span>
                          </button>
                        ) : (
                          <div
                            key={opt}
                            style={optStyle}
                            className="flex items-center gap-2 px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[13px] text-[var(--text-primary)]"
                          >
                            {optColor && (
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: optColor }}
                              />
                            )}
                            <span className="flex-1 min-w-0 break-words">{opt}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {canDirectEdit &&
                    isList &&
                    choices.filter((s) => s.trim() && !items.some((it) => stripListItemPrefix(it) === s.trim())).length >
                      0 && (
                      <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
                        <div className="text-[11px] font-medium text-[var(--text-muted)]">Quick add</div>
                        <div className="flex flex-wrap gap-1.5">
                          {choices
                            .filter((s) => s.trim() && !items.some((it) => stripListItemPrefix(it) === s.trim()))
                            .map((s) => (
                              <button
                                key={s}
                                type="button"
                                onClick={() => addListItem(s)}
                                className="px-2 py-0.5 rounded-md border border-dashed border-[var(--border-strong)] hover:border-[var(--accent)] text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--accent)] inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" /> {s}
                              </button>
                            ))}
                        </div>
                      </div>
                    )}
                </div>

                <div className="px-4 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 flex justify-end shrink-0">
                  <button
                    type="button"
                    onClick={() => setListModalOpen(false)}
                    className="h-8 px-3.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12.5px] font-medium text-[var(--text-primary)] cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )
        : null;

    if (hasCustomItemStyles || isList || canDirectEdit) {
      return (
        <>
          <div
            onPointerDown={stopBubble}
            onMouseDown={stopBubble}
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              setListModalOpen(true);
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                setListModalOpen(true);
              }
            }}
            title={
              canDirectEdit
                ? `Click to preview & edit ${items.length} items inline`
                : `Click to preview all ${items.length} items`
            }
            className="flex flex-wrap items-center gap-1 max-w-[260px] rounded-md px-1 py-0.5 -mx-1 hover:bg-[var(--accent-soft)] transition-colors cursor-pointer"
          >
            {items.slice(0, 4).map((item, idx) => {
              const done = isList && isListItemDone(item);
              const label = isList ? stripListItemPrefix(item) : item;
              const styleObj = field.options?.choiceItemStyles?.[label]
                ? (fieldStyleToCss(field.options.choiceItemStyles[label]) as React.CSSProperties)
                : field.options?.choiceItemStyles?.[item]
                  ? (fieldStyleToCss(field.options.choiceItemStyles[item]) as React.CSSProperties)
                  : undefined;
              return (
                <span
                  key={`${item}-${idx}`}
                  onClick={
                    canDirectEdit
                      ? (e) => {
                          e.stopPropagation();
                          e.preventDefault();
                          if (isList) toggleListIdx(idx);
                          else toggleChoiceOpt(item);
                        }
                      : undefined
                  }
                  style={styleObj}
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11.5px] bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-subtle)] ${
                    canDirectEdit ? 'hover:border-[var(--accent)]' : ''
                  } ${done ? 'line-through opacity-70' : ''}`}
                >
                  {isList && canDirectEdit && (
                    <span
                      className={`w-3 h-3 rounded-sm border inline-flex items-center justify-center shrink-0 ${
                        done
                          ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                          : 'border-[var(--border-strong)] bg-[var(--bg-surface)]'
                      }`}
                    >
                      {done && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                    </span>
                  )}
                  <span className="truncate max-w-[140px]">{label}</span>
                </span>
              );
            })}
            {items.length > 4 && (
              <span className="px-1.5 py-0.5 rounded text-[11px] font-mono text-[var(--text-muted)]">
                +{items.length - 4}
              </span>
            )}
          </div>
          {renderModal()}
        </>
      );
    }

    return (
      <>
        <button
          type="button"
          onPointerDown={stopBubble}
          onMouseDown={stopBubble}
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            setListModalOpen(true);
          }}
          title={`Click to preview all ${items.length} items`}
          className="text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--accent)] truncate block max-w-[240px] text-left cursor-pointer"
        >
          {items.join(' · ')}
        </button>
        {renderModal()}
      </>
    );
  }

  if (field.type === 'range') {
    const min = field.options?.min ?? 0;
    const max = field.options?.max ?? 100;
    const unit = field.options?.unit ?? '';
    const num = Number(raw);
    const pct =
      Number.isFinite(num) && max > min ? Math.max(0, Math.min(100, ((num - min) / (max - min)) * 100)) : 0;
    return (
      <div className="flex items-center gap-2.5 min-w-[120px] max-w-[160px]">
        <div className="flex-1 h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
          <div className="h-full rounded-full bg-[var(--accent)] transition-all" style={{ width: `${pct}%` }} />
        </div>
        <span className="font-mono text-[12px] tabular-nums text-[var(--text-primary)] w-12 text-right shrink-0">
          {Number.isFinite(num) ? applyPrefixSuffix(`${num}${unit}`, field.options) : String(raw)}
        </span>
      </div>
    );
  }

  if (field.type === 'rating') {
    const num = Math.max(0, Math.round(Number(raw) || 0));
    const max = field.options?.max ?? 5;
    const shape = field.options?.ratingShape || 'star';
    const emoji = field.options?.ratingEmoji;
    const activeLbl = num > 0 ? (field.options?.ratingLabels?.[num] || '').trim() : '';
    return (
      <span
        style={customStyle}
        className="inline-flex items-center gap-0.5 text-[12.5px]"
        title={`${num} / ${max}${activeLbl ? ` · ${activeLbl}` : ''}`}
      >
        {Array.from({ length: Math.min(max, 5) }).map((_, i) => (
          <RatingShapeIcon key={i} shape={shape} emoji={emoji} active={i < num} sizeClass="w-3.5 h-3.5" />
        ))}
        {max > 5 && (
          <span className="ml-1 font-mono text-[11.5px] tabular-nums text-[var(--text-muted)]">
            {num}/{max}
          </span>
        )}
        {activeLbl && (
          <span className="ml-1 text-[11px] text-[var(--text-muted)] truncate max-w-[90px]">
            {activeLbl}
          </span>
        )}
      </span>
    );
  }

  if (field.type === 'duration') {
    return (
      <span className="font-mono text-[12.5px] tabular-nums text-[var(--text-primary)]">
        {formatDuration(raw as string | number)}
      </span>
    );
  }

  if (field.type === 'integer' || field.type === 'real') {
    const content = (
      <span style={customStyle} className="font-mono text-[12.5px] tabular-nums text-[var(--text-primary)]">
        {formatNumberDisplay(raw, field.options)}
      </span>
    );
    if (canDirectEdit) {
      return (
        <button
          type="button"
          onPointerDown={stopBubble}
          onMouseDown={stopBubble}
          onClick={startInlineEdit}
          title="Click to edit inline"
          className="px-1.5 py-0.5 -mx-1.5 -my-0.5 rounded hover:bg-[var(--accent-soft)] cursor-text transition-colors"
        >
          {content}
        </button>
      );
    }
    return content;
  }

  if (field.type === 'color') {
    const hex = String(raw);
    return (
      <span className="inline-flex items-center gap-2 font-mono text-[12px] text-[var(--text-secondary)]">
        <span
          className="w-3.5 h-3.5 rounded-[4px] border border-[var(--border-default)] shrink-0"
          style={{ backgroundColor: /^#[0-9a-fA-F]{3,8}$/.test(hex) ? hex : '#ccc' }}
        />
        {hex}
      </span>
    );
  }

  if (field.type === 'email') {
    const email = String(raw).trim();
    if (canDirectEdit) {
      return (
        <button
          type="button"
          onPointerDown={stopBubble}
          onMouseDown={stopBubble}
          onClick={startInlineEdit}
          title="Click to edit inline"
          className="inline-flex items-center gap-1.5 text-[var(--accent)] hover:bg-[var(--accent-soft)] rounded px-1.5 py-0.5 -mx-1.5 -my-0.5 truncate max-w-[220px] cursor-text"
        >
          <Mail className="w-3.5 h-3.5 shrink-0 opacity-75" />
          <span className="truncate">{email}</span>
        </button>
      );
    }
    return (
      <a
        href={`mailto:${encodeURIComponent(email)}`}
        onClick={(e) => e.stopPropagation()}
        className="inline-flex items-center gap-1.5 text-[var(--accent)] hover:underline truncate max-w-[220px]"
      >
        <Mail className="w-3.5 h-3.5 shrink-0 opacity-75" />
        <span className="truncate">{email}</span>
      </a>
    );
  }

  if (field.type === 'tel') {
    const tel = String(raw).trim();
    const cleaned = tel.replace(/[^\d+]/g, '');
    if (canDirectEdit) {
      return (
        <button
          type="button"
          onPointerDown={stopBubble}
          onMouseDown={stopBubble}
          onClick={startInlineEdit}
          title="Click to edit inline"
          className="inline-flex items-center gap-1.5 font-mono text-[12.5px] text-[var(--accent)] hover:bg-[var(--accent-soft)] rounded px-1.5 py-0.5 -mx-1.5 -my-0.5 whitespace-nowrap cursor-text"
        >
          <Phone className="w-3.5 h-3.5 shrink-0 opacity-75" />
          <span>{tel}</span>
        </button>
      );
    }
    return (
      <a
        href={`tel:${cleaned}`}
        onClick={(e) => e.stopPropagation()}
        className="inline-flex items-center gap-1.5 font-mono text-[12.5px] text-[var(--accent)] hover:underline whitespace-nowrap"
      >
        <Phone className="w-3.5 h-3.5 shrink-0 opacity-75" />
        <span>{tel}</span>
      </a>
    );
  }

  if (field.type === 'url') {
    const href = String(raw).trim();
    if (canDirectEdit) {
      return (
        <button
          type="button"
          onPointerDown={stopBubble}
          onMouseDown={stopBubble}
          onClick={startInlineEdit}
          title="Click to edit inline"
          className="inline-flex items-center gap-1.5 text-[var(--accent)] hover:bg-[var(--accent-soft)] rounded px-1.5 py-0.5 -mx-1.5 -my-0.5 truncate max-w-[220px] cursor-text"
        >
          <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-75" />
          <span className="truncate">{href.replace(/^https?:\/\//i, '').replace(/\/$/, '')}</span>
        </button>
      );
    }
    if (isSafeHttpUrl(href)) {
      const label = href.replace(/^https?:\/\//i, '').replace(/\/$/, '');
      return (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-1.5 text-[var(--accent)] hover:underline truncate max-w-[220px]"
        >
          <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-75" />
          <span className="truncate">{label}</span>
        </a>
      );
    }
    return <span className="truncate max-w-[200px] block">{href}</span>;
  }

  if (field.type === 'relation') {
    const targetId = field.options?.targetLibraryId;
    const label = String(display || raw);
    if (targetId && typeof raw === 'string' && onJumpToRecord) {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onJumpToRecord(targetId, raw);
          }}
          className="text-left text-[13px] font-medium text-[var(--accent)] hover:underline truncate max-w-[200px]"
        >
          {label}
        </button>
      );
    }
    return <span className="truncate max-w-[200px] block font-medium text-[var(--text-primary)]">{label}</span>;
  }

  if (isMediaAsset(raw)) {
    const fileLabel = getDisplayAttachmentName(raw, fileManifest);
    const Icon =
      field.type === 'camera'
        ? ImageIcon
        : field.type === 'audio'
        ? Mic
        : field.type === 'video'
        ? Video
        : field.type === 'signature' || field.type === 'draw'
        ? PenLine
        : FileText;
    const isVisual =
      field.type === 'camera' ||
      field.type === 'signature' ||
      field.type === 'draw' ||
      (raw.mime || '').startsWith('image/');
    const canShowThumb = isVisual && Boolean(raw.dataUrl || raw.blob || raw.id);
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onPreviewAttachment?.(raw, field.label);
        }}
        title={`${fileLabel} — click to preview or download attachment`}
        className="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded-md hover:bg-[var(--accent-soft)] text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--accent)] truncate max-w-[190px] transition-colors"
      >
        {canShowThumb ? (
          <AssetThumb
            asset={raw}
            alt={fileLabel}
            className="w-6 h-6 rounded object-cover border border-[var(--border-default)] shrink-0 bg-white"
            fallback={<Icon className="w-3.5 h-3.5 shrink-0" />}
          />
        ) : (
          <Icon className="w-3.5 h-3.5 shrink-0" />
        )}
        <span className="truncate underline-offset-2 hover:underline">{fileLabel}</span>
      </button>
    );
  }

  if (typeof raw === 'object' && '__blob__' in raw) {
    return <span className="font-mono text-[12px] text-[var(--text-muted)]">BLOB ({raw.bytes} B)</span>;
  }

  if (field.type === 'date' || field.type === 'datetime' || field.type === 'time' || field.type === 'month' || field.type === 'week' || field.type === 'year') {
    const sched = (field.type === 'date' || field.type === 'datetime') ? parseDateSchedule(raw) : null;
    if (sched) {
      const summary = formatDateScheduleSummary(sched, field);
      return (
        <span
          title={summary}
          className="inline-flex items-center gap-1 font-mono text-[12px] tabular-nums text-[var(--accent)] whitespace-nowrap max-w-[260px]"
        >
          <Repeat className="w-3 h-3 shrink-0" />
          <span className="truncate">{summary}</span>
        </span>
      );
    }
    const dtDisplay = (
      <span className="font-mono text-[12.5px] tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
        {formatDateTimeDisplay(String(raw), field)}
      </span>
    );
    if (canDirectEdit) {
      return (
        <button
          type="button"
          onPointerDown={stopBubble}
          onMouseDown={stopBubble}
          onClick={startInlineEdit}
          title="Click to edit inline"
          className="px-1.5 py-0.5 -mx-1.5 -my-0.5 rounded hover:bg-[var(--accent-soft)] cursor-text transition-colors"
        >
          {dtDisplay}
        </button>
      );
    }
    return dtDisplay;
  }

  if (field.type === 'location' && typeof raw === 'string' && raw.startsWith('{')) {
    try {
      const p = JSON.parse(raw) as { latitude?: number; longitude?: number };
      if (p.latitude !== undefined && p.longitude !== undefined) {
        return (
          <span className="font-mono text-[12px] tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
            {Number(p.latitude).toFixed(4)}, {Number(p.longitude).toFixed(4)}
          </span>
        );
      }
    } catch {
      // fall through
    }
  }

  const renderedText = (
    <span
      style={customStyle}
      className={`block truncate max-w-[260px] ${
        isTitle ? 'font-semibold text-[var(--text-primary)]' : 'text-[var(--text-primary)]'
      }`}
    >
      {applyPrefixSuffix(String(raw), field.options)}
    </span>
  );

  if (
    canDirectEdit &&
    [
      'text',
      'textarea',
      'integer',
      'real',
      'email',
      'tel',
      'url',
      'date',
      'datetime',
      'time',
      'month',
      'week',
    ].includes(field.type)
  ) {
    return (
      <button
        type="button"
        onPointerDown={stopBubble}
        onMouseDown={stopBubble}
        onClick={startInlineEdit}
        title="Click to edit inline"
        className="text-left px-1.5 py-0.5 -mx-1.5 -my-0.5 rounded hover:bg-[var(--accent-soft)] cursor-text transition-colors max-w-[260px]"
      >
        {renderedText}
      </button>
    );
  }

  return renderedText;
}

/* -------------------------------------------------------------------------- */
/* Selection Action Bar (Single vs Multi-record actions)                      */
/* -------------------------------------------------------------------------- */

function SelectionActionBar({
  library,
  selectedRows,
  allLibraries,
  allRecords,
  fileManifest,
  onClear,
  onOpenSingle,
  onDuplicate,
  onDelete,
  onBulkUpdateField,
  onPrint,
  onOpenReport,
  onNotify,
}: {
  library: LibraryDef;
  selectedRows: RecordRow[];
  allLibraries: LibraryDef[];
  allRecords: Record<string, RecordRow[]>;
  fileManifest?: Record<string, SyncedFileEntry>;
  onClear: () => void;
  onOpenSingle?: (row: RecordRow) => void;
  onDuplicate?: (ids: string[]) => void;
  onDelete?: (ids: string[]) => void;
  onBulkUpdateField?: (ids: string[], fieldKey: string, value: CellValue) => void;
  onPrint?: (rows: RecordRow[], includeAttachments: boolean) => void;
  onOpenReport?: (rows: RecordRow[]) => void;
  onNotify?: (msg: string) => void;
}) {
  const [includeAttachments, setIncludeAttachments] = useState(true);
  const [confirmDel, setConfirmDel] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkFieldKey, setBulkFieldKey] = useState('');
  const [bulkValue, setBulkValue] = useState('');

  const editableFields = useMemo(() => {
    const skip = new Set([
      'formula',
      'lookup',
      'rollup',
      'file',
      'camera',
      'audio',
      'video',
      'signature',
      'draw',
      'subform',
      'relation',
    ]);
    return library.fields.filter((f) => !isLayoutFieldType(f.type) && !skip.has(f.type));
  }, [library.fields]);

  const activeBulkField = useMemo(
    () => editableFields.find((f) => f.key === bulkFieldKey) || editableFields[0] || null,
    [editableFields, bulkFieldKey]
  );

  if (selectedRows.length === 0) return null;
  const isSingle = selectedRows.length === 1;
  const ids = selectedRows.map((r) => r.__id);

  const handleApplyBulkEdit = () => {
    if (!onBulkUpdateField || !activeBulkField) return;
    let parsed: CellValue = bulkValue;
    if (activeBulkField.type === 'checkbox') {
      parsed = bulkValue === 'true' ? 1 : 0;
    } else if (
      activeBulkField.type === 'integer' ||
      activeBulkField.type === 'rating' ||
      activeBulkField.type === 'duration'
    ) {
      if (bulkValue.trim() === '') parsed = null;
      else {
        const n = parseInt(bulkValue, 10);
        parsed = Number.isNaN(n) ? null : n;
      }
    } else if (activeBulkField.type === 'real' || activeBulkField.type === 'range') {
      if (bulkValue.trim() === '') parsed = null;
      else {
        const n = parseFloat(bulkValue);
        parsed = Number.isNaN(n) ? null : n;
      }
    } else if (
      activeBulkField.type === 'multiselect' ||
      activeBulkField.type === 'checkbox_group' ||
      activeBulkField.type === 'list'
    ) {
      const arr = bulkValue
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      parsed = JSON.stringify(arr);
    }
    onBulkUpdateField(ids, activeBulkField.key, parsed);
    onNotify?.(`Updated "${activeBulkField.label}" on ${ids.length} record${ids.length === 1 ? '' : 's'}.`);
    setBulkOpen(false);
    setBulkValue('');
  };

  const handleShare = async () => {
    const text = buildRecordsTextExport(library, selectedRows, allLibraries, allRecords, includeAttachments, fileManifest);
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    if (typeof nav.share === 'function') {
      try {
        await nav.share({
          title: `${library.name} (${selectedRows.length})`,
          text,
        });
        return;
      } catch {
        // user cancelled or fallback
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      onNotify?.(`Copied ${selectedRows.length} record${isSingle ? '' : 's'} to clipboard.`);
    } catch {
      downloadBlob(`${library.name.toLowerCase().replace(/\s+/g, '_')}_selected.txt`, text, 'text/plain');
      onNotify?.('Exported selected records as text file.');
    }
  };

  return (
    <div className="px-3 sm:px-6 py-2.5 bg-[var(--accent-soft)] border-b border-[var(--accent)]/25 flex flex-col gap-2 shrink-0 min-w-0">
      <div className="flex flex-nowrap overflow-x-auto items-center gap-2 min-w-0">
      <span className="text-[12.5px] font-semibold text-[var(--accent)] mr-1 shrink-0 whitespace-nowrap">
        {selectedRows.length} {isSingle ? library.singularName : library.name} selected
      </span>

      <label className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--text-secondary)] mr-2 shrink-0 whitespace-nowrap cursor-pointer">
        <input
          type="checkbox"
          checked={includeAttachments}
          onChange={(e) => setIncludeAttachments(e.target.checked)}
          className="accent-[var(--accent)]"
        />
        Include attachments
      </label>

      {isSingle && onOpenSingle && (
        <button
          type="button"
          onClick={() => onOpenSingle(selectedRows[0])}
          className="h-7 px-2.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-default)] text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] shrink-0 whitespace-nowrap"
        >
          Open
        </button>
      )}

      <button
        type="button"
        onClick={handleShare}
        className="h-7 px-2.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-default)] text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
      >
        <Share2 className="w-3.5 h-3.5 shrink-0" /> Share
      </button>

      <button
        type="button"
        onClick={() => {
          const txt = buildRecordsTextExport(library, selectedRows, allLibraries, allRecords, includeAttachments, fileManifest);
          downloadBlob(`${library.name.toLowerCase().replace(/\s+/g, '_')}.txt`, txt, 'text/plain');
          onNotify?.('Exported as Text.');
        }}
        className="h-7 px-2.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-default)] text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
      >
        <Download className="w-3.5 h-3.5 shrink-0" /> Text
      </button>

      <button
        type="button"
        onClick={() => {
          const csv = buildRecordsCsvExport(library, selectedRows, allLibraries, allRecords, includeAttachments, fileManifest);
          downloadBlob(`${library.name.toLowerCase().replace(/\s+/g, '_')}.csv`, csv, 'text/csv');
          onNotify?.('Exported as CSV.');
        }}
        className="h-7 px-2.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-default)] text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
      >
        <Download className="w-3.5 h-3.5 shrink-0" /> CSV
      </button>

      {onPrint && (
        <button
          type="button"
          onClick={() => onPrint(selectedRows, includeAttachments)}
          className="h-7 px-2.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-default)] text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
        >
          <FileText className="w-3.5 h-3.5 shrink-0" /> PDF
        </button>
      )}

      {onOpenReport && (
        <button
          type="button"
          onClick={() => onOpenReport(selectedRows)}
          className="h-7 px-2.5 rounded-md bg-[var(--accent)] text-white border border-[var(--accent)] text-[12px] font-medium hover:bg-[var(--accent-hover)] inline-flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
          title="Open selected records directly in Reports Designer"
        >
          <FileText className="w-3.5 h-3.5 shrink-0" /> Report
        </button>
      )}

      {onDuplicate && (
        <button
          type="button"
          onClick={() => {
            onDuplicate(ids);
            onClear();
          }}
          className="h-7 px-2.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-default)] text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
        >
          <Copy className="w-3.5 h-3.5 shrink-0" /> {isSingle ? 'Copy' : `Copy (${selectedRows.length})`}
        </button>
      )}

      {onBulkUpdateField && editableFields.length > 0 && (
        <button
          type="button"
          onClick={() => {
            if (!bulkOpen) {
              const first = activeBulkField;
              if (first) {
                setBulkFieldKey(first.key);
                if (first.type === 'checkbox') setBulkValue('true');
                else if (first.type === 'color') setBulkValue('#1d5ce0');
                else setBulkValue('');
              }
            }
            setBulkOpen((o) => !o);
          }}
          className={`h-7 px-2.5 rounded-md border text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap ${
            bulkOpen
              ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
              : 'bg-[var(--bg-surface)] border-[var(--border-default)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
          }`}
          title="Update one field across all selected records"
        >
          <PenLine className="w-3.5 h-3.5 shrink-0" /> Bulk Edit
        </button>
      )}

      {onDelete && (
        confirmDel ? (
          <div className="inline-flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                onDelete(ids);
                setConfirmDel(false);
                onClear();
              }}
              className="h-7 px-2.5 rounded-md bg-[var(--danger)] text-white text-[12px] font-semibold shrink-0 whitespace-nowrap"
            >
              Confirm Delete
            </button>
            <button
              type="button"
              onClick={() => setConfirmDel(false)}
              className="h-7 px-2 rounded-md bg-[var(--bg-surface)] border border-[var(--border-default)] text-[12px] shrink-0 whitespace-nowrap"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDel(true)}
            className="h-7 px-2.5 rounded-md bg-[var(--bg-surface)] border border-[var(--danger)]/35 text-[12px] font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)] inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" /> Delete
          </button>
        )
      )}

      <button
        type="button"
        onClick={() => {
          setConfirmDel(false);
          setBulkOpen(false);
          onClear();
        }}
        className="ml-auto h-7 px-2 rounded-md text-[12px] text-[var(--text-muted)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
      >
        <X className="w-3.5 h-3.5 shrink-0" /> Done
      </button>
      </div>

      {bulkOpen && onBulkUpdateField && activeBulkField && (
        <div className="w-full pt-2 mt-1 border-t border-[var(--accent)]/20 flex flex-wrap items-center gap-2">
          <span className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
            Set field:
          </span>
          <select
            value={activeBulkField.key}
            onChange={(e) => {
              const nextKey = e.target.value;
              setBulkFieldKey(nextKey);
              const nextF = editableFields.find((f) => f.key === nextKey);
              if (nextF?.type === 'checkbox') setBulkValue('true');
              else if (nextF?.type === 'color') setBulkValue('#1d5ce0');
              else setBulkValue('');
            }}
            className="h-7 px-2 rounded-md bg-[var(--bg-surface)] border border-[var(--border-default)] text-[12px] text-[var(--text-primary)]"
          >
            {editableFields.map((f) => (
              <option key={f.key} value={f.key}>
                {f.label}
              </option>
            ))}
          </select>

          <span className="text-[11.5px] text-[var(--text-muted)]">to</span>

          {activeBulkField.type === 'select' ||
          activeBulkField.type === 'radio' ||
          activeBulkField.type === 'status' ? (
            <select
              value={bulkValue}
              onChange={(e) => setBulkValue(e.target.value)}
              className="h-7 px-2 rounded-md bg-[var(--bg-surface)] border border-[var(--border-default)] text-[12px] text-[var(--text-primary)] min-w-[140px]"
            >
              <option value="">(Clear value)</option>
              {(activeBulkField.type === 'status'
                ? getStatusStages(activeBulkField).map((st) => st.label)
                : getChoicesForField(activeBulkField)
              ).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          ) : activeBulkField.type === 'checkbox' ? (
            <select
              value={bulkValue}
              onChange={(e) => setBulkValue(e.target.value)}
              className="h-7 px-2 rounded-md bg-[var(--bg-surface)] border border-[var(--border-default)] text-[12px] text-[var(--text-primary)]"
            >
              <option value="true">{getBooleanLabels(activeBulkField).on}</option>
              <option value="false">{getBooleanLabels(activeBulkField).off}</option>
            </select>
          ) : activeBulkField.type === 'date' ? (
            <input
              type="date"
              value={bulkValue}
              onChange={(e) => setBulkValue(e.target.value)}
              className="h-7 px-2 rounded-md bg-[var(--bg-surface)] border border-[var(--border-default)] text-[12px] text-[var(--text-primary)]"
            />
          ) : activeBulkField.type === 'datetime' ? (
            <input
              type="datetime-local"
              value={bulkValue}
              onChange={(e) => setBulkValue(e.target.value)}
              className="h-7 px-2 rounded-md bg-[var(--bg-surface)] border border-[var(--border-default)] text-[12px] text-[var(--text-primary)]"
            />
          ) : activeBulkField.type === 'color' ? (
            <input
              type="color"
              value={/^#[0-9a-f]{6}$/i.test(bulkValue) ? bulkValue : '#1d5ce0'}
              onChange={(e) => setBulkValue(e.target.value)}
              className="h-7 w-12 rounded-md bg-[var(--bg-surface)] border border-[var(--border-default)] p-0.5 cursor-pointer"
            />
          ) : activeBulkField.type === 'integer' ||
            activeBulkField.type === 'real' ||
            activeBulkField.type === 'range' ||
            activeBulkField.type === 'rating' ||
            activeBulkField.type === 'duration' ? (
            <input
              type="number"
              step={activeBulkField.type === 'real' ? 'any' : '1'}
              value={bulkValue}
              onChange={(e) => setBulkValue(e.target.value)}
              placeholder="Enter number (blank clears)"
              className="h-7 px-2 rounded-md bg-[var(--bg-surface)] border border-[var(--border-default)] text-[12px] text-[var(--text-primary)] w-44"
            />
          ) : (
            <input
              type="text"
              value={bulkValue}
              onChange={(e) => setBulkValue(e.target.value)}
              placeholder={
                activeBulkField.type === 'multiselect' ||
                activeBulkField.type === 'checkbox_group' ||
                activeBulkField.type === 'list'
                  ? 'Comma-separated values'
                  : 'New value (blank clears)'
              }
              className="h-7 px-2 rounded-md bg-[var(--bg-surface)] border border-[var(--border-default)] text-[12px] text-[var(--text-primary)] min-w-[180px]"
            />
          )}

          <button
            type="button"
            onClick={handleApplyBulkEdit}
            className="h-7 px-3 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12px] font-semibold cursor-pointer"
          >
            Apply to {ids.length}
          </button>
          <button
            type="button"
            onClick={() => setBulkOpen(false)}
            className="h-7 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] text-[var(--text-secondary)] cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Shared Toolbar (Search + Filter + Sort + Select + Columns)                 */
/* -------------------------------------------------------------------------- */

function ViewToolbar({
  library,
  search,
  onSearchChange,
  filters,
  onFiltersChange,
  sort,
  onSortChange,
  totalCount,
  filteredCount,
  selectionMode,
  onToggleSelectionMode,
  showColumnButton,
  visibleCols,
  onToggleCol,
  onResetCols,
  hiddenColsMap,
  onHiddenColsChange,
  colOrder,
  onColOrderChange,
  groupByFieldKey,
  onGroupByChange,
  onOpenComments,
  commentCount,
  rightSlot,
}: {
  library: LibraryDef;
  search: string;
  onSearchChange: (v: string) => void;
  filters: FilterCondition[];
  onFiltersChange: (next: FilterCondition[]) => void;
  sort: SortRule | null;
  onSortChange: (next: SortRule | null) => void;
  totalCount: number;
  filteredCount: number;
  selectionMode?: boolean;
  onToggleSelectionMode?: () => void;
  showColumnButton?: boolean;
  visibleCols?: Set<string>;
  onToggleCol?: (key: string) => void;
  onResetCols?: () => void;
  hiddenColsMap?: Record<string, boolean>;
  onHiddenColsChange?: (next: Record<string, boolean>) => void;
  colOrder?: string[];
  onColOrderChange?: (next: string[]) => void;
  groupByFieldKey?: string;
  onGroupByChange?: (key: string) => void;
  onOpenComments?: () => void;
  commentCount?: number;
  rightSlot?: React.ReactNode;
}) {
  const [filterOpen, setFilterOpen] = useState(false);
  const [colOpen, setColOpen] = useState(false);
  const [presetOpen, setPresetOpen] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const presetBtnRef = useRef<HTMLButtonElement | null>(null);
  const colBtnRef = useRef<HTMLButtonElement | null>(null);
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const openAnchoredMenu = (btn: HTMLButtonElement | null, width: number) => {
    if (!btn || typeof window === 'undefined') return;
    const rect = btn.getBoundingClientRect();
    const maxLeft = Math.max(12, window.innerWidth - width - 12);
    setPopoverPos({
      top: Math.min(rect.bottom + 6, window.innerHeight - 160),
      left: Math.max(12, Math.min(rect.left, maxLeft)),
    });
  };

  const presetStorageKey = `fb_v2_presets_${library.id}`;
  const [presets, setPresets] = useState<SavedViewDef[]>(() => {
    try {
      const raw = localStorage.getItem(presetStorageKey);
      return raw ? (JSON.parse(raw) as SavedViewDef[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(presetStorageKey);
      const loaded = raw ? (JSON.parse(raw) as SavedViewDef[]) : [];
      setPresets(loaded);
      const def = loaded.find((p) => p.isDefault);
      if (def) {
        onSearchChange(def.search || '');
        onFiltersChange(Array.isArray(def.filters) ? def.filters : []);
        onSortChange(def.sort || null);
        if (onHiddenColsChange) onHiddenColsChange(def.hiddenCols ? { ...def.hiddenCols } : {});
        if (onColOrderChange) onColOrderChange(Array.isArray(def.colOrder) ? [...def.colOrder] : []);
        if (onGroupByChange) onGroupByChange(def.groupByFieldKey || '');
        setActivePresetId(def.id);
      } else {
        setActivePresetId(null);
      }
    } catch {
      setPresets([]);
      setActivePresetId(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetStorageKey]);

  const persistPresets = (next: SavedViewDef[]) => {
    setPresets(next);
    try {
      localStorage.setItem(presetStorageKey, JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
  };

  const buildCurrentView = (id: string, name: string): SavedViewDef => ({
    id,
    name,
    search,
    filters,
    sort,
    hiddenCols: hiddenColsMap ? { ...hiddenColsMap } : undefined,
    colOrder: colOrder && colOrder.length > 0 ? [...colOrder] : undefined,
    groupByFieldKey: groupByFieldKey || undefined,
    updatedAt: new Date().toISOString(),
  });

  const handleSavePreset = () => {
    const clean = presetName.trim();
    if (!clean) return;
    const newPreset = buildCurrentView(uid('prs'), clean);
    persistPresets([newPreset, ...presets.filter((p) => p.name.toLowerCase() !== clean.toLowerCase())]);
    setActivePresetId(newPreset.id);
    setPresetName('');
  };

  const handleUpdateActivePreset = (id: string) => {
    const existing = presets.find((p) => p.id === id);
    if (!existing) return;
    const updated: SavedViewDef = { ...buildCurrentView(id, existing.name), isDefault: existing.isDefault };
    persistPresets(presets.map((p) => (p.id === id ? updated : p)));
  };

  const handleToggleDefaultPreset = (id: string) => {
    persistPresets(
      presets.map((p) => ({
        ...p,
        isDefault: p.id === id ? !p.isDefault : false,
      }))
    );
  };

  const handleApplyPreset = (p: SavedViewDef) => {
    onSearchChange(p.search || '');
    onFiltersChange(Array.isArray(p.filters) ? p.filters : []);
    onSortChange(p.sort || null);
    if (onHiddenColsChange) onHiddenColsChange(p.hiddenCols ? { ...p.hiddenCols } : {});
    if (onColOrderChange) onColOrderChange(Array.isArray(p.colOrder) ? [...p.colOrder] : []);
    if (onGroupByChange) onGroupByChange(p.groupByFieldKey || '');
    setActivePresetId(p.id);
    setPresetOpen(false);
  };

  const handleClearActivePreset = () => {
    setActivePresetId(null);
    onSearchChange('');
    onFiltersChange([]);
    onSortChange(null);
    if (onHiddenColsChange) onHiddenColsChange({});
    if (onColOrderChange) onColOrderChange([]);
    if (onGroupByChange) onGroupByChange('');
  };

  const handleDeletePreset = (id: string) => {
    persistPresets(presets.filter((p) => p.id !== id));
    if (activePresetId === id) setActivePresetId(null);
  };

  const orderedColumnFields = useMemo(() => {
    const dataFields = library.fields.filter((f) => !isLayoutFieldType(f.type));
    if (!colOrder || colOrder.length === 0) return dataFields;
    const orderIdx = new Map(colOrder.map((k, i) => [k, i]));
    return [...dataFields].sort((a, b) => {
      const ia = orderIdx.has(a.key) ? orderIdx.get(a.key)! : 9999;
      const ib = orderIdx.has(b.key) ? orderIdx.get(b.key)! : 9999;
      return ia - ib;
    });
  }, [library.fields, colOrder]);

  const moveColOrder = (key: string, dir: -1 | 1) => {
    if (!onColOrderChange) return;
    const keys = orderedColumnFields.map((f) => f.key);
    const idx = keys.indexOf(key);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= keys.length) return;
    const next = [...keys];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    onColOrderChange(next);
  };

  const addFilter = () => {
    const first = library.fields.find((f) => !isLayoutFieldType(f.type));
    if (!first) return;
    onFiltersChange([
      ...filters,
      { id: uid('flt'), fieldKey: first.key, op: 'contains', value: '' },
    ]);
    setFilterOpen(true);
  };

  return (
    <div className="px-3 sm:px-6 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col gap-2.5 shrink-0 min-w-0 max-w-full">
      <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
        <div className="relative w-full sm:flex-1 sm:min-w-[180px] sm:max-w-[280px] min-w-0 shrink-0">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-faint)] pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={`Search ${library.name.toLowerCase()}...`}
            className="w-full h-8 pl-8 pr-3 rounded-lg bg-[var(--bg-subtle)] border border-transparent focus:border-[var(--accent)] focus:bg-[var(--bg-surface)] text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-faint)] outline-none transition-colors"
          />
        </div>

        <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto min-w-0 w-full sm:w-auto sm:flex-1 pb-0.5 sm:pb-0">
          <button
            type="button"
            onClick={() => setFilterOpen((o) => !o)}
            className={`h-8 px-2.5 rounded-lg text-[12.5px] font-medium inline-flex items-center gap-1.5 border transition-colors shrink-0 whitespace-nowrap cursor-pointer ${
              filters.length > 0 || filterOpen
                ? 'border-[var(--accent)] text-[var(--accent)] bg-[var(--accent-soft)]'
                : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <Filter className="w-3.5 h-3.5 shrink-0" />
            <span>Filter</span>
            {filters.length > 0 && (
              <span className="font-mono text-[11px] tabular-nums">{filters.length}</span>
            )}
          </button>

          {/* Sort control */}
          <div className="inline-flex items-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] h-8 overflow-hidden shrink-0 whitespace-nowrap">
            <select
              value={sort?.fieldKey || ''}
              onChange={(e) => {
                const key = e.target.value;
                onSortChange(key ? { fieldKey: key, dir: sort?.dir || 'asc' } : null);
              }}
              aria-label="Sort by field"
              className="h-full pl-2.5 pr-1 text-[12.5px] text-[var(--text-secondary)] bg-transparent outline-none cursor-pointer"
            >
              <option value="">Sort...</option>
              {library.fields
                .filter((f) => f.type !== 'password' && !isLayoutFieldType(f.type))
                .map((f) => (
                  <option key={f.id} value={f.key}>
                    {f.label}
                  </option>
                ))}
            </select>
            {sort && (
              <button
                type="button"
                onClick={() => onSortChange({ ...sort, dir: sort.dir === 'asc' ? 'desc' : 'asc' })}
                className="h-full px-2 border-l border-[var(--border-subtle)] text-[var(--accent)] hover:bg-[var(--bg-hover)] flex items-center cursor-pointer"
                title={sort.dir === 'asc' ? 'Ascending (click to reverse)' : 'Descending (click to reverse)'}
              >
                {sort.dir === 'asc' ? <ArrowUp className="w-3.5 h-3.5" /> : <ArrowDown className="w-3.5 h-3.5" />}
              </button>
            )}
          </div>

          {/* Presets control */}
          <div className="relative shrink-0">
            <button
              ref={presetBtnRef}
              type="button"
              onClick={() => {
                setColOpen(false);
                if (!presetOpen) openAnchoredMenu(presetBtnRef.current, 256);
                setPresetOpen((o) => !o);
              }}
              className={`h-8 px-2.5 rounded-lg text-[12.5px] font-medium inline-flex items-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap ${
                presetOpen
                  ? 'border-[var(--accent)] text-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              }`}
              title="Save, update, or switch named views (filters, sort, grouping, columns)"
            >
              <Bookmark className="w-3.5 h-3.5 shrink-0" />
              <span>Views</span>
              {presets.length > 0 && (
                <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                  {presets.length}
                </span>
              )}
            </button>
            {presetOpen &&
              typeof document !== 'undefined' &&
              createPortal(
                <>
                  <div className="fixed inset-0 z-40 max-sm:bg-black/40" onClick={() => setPresetOpen(false)} />
                  <div className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center p-4 sm:block sm:p-0">
                    <div
                      style={{ top: popoverPos.top, left: popoverPos.left }}
                      className="pointer-events-auto sm:fixed w-full max-w-xs sm:w-72 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] shadow-xl p-2.5 space-y-2 max-sm:max-h-[85vh] max-sm:overflow-y-auto"
                    >
                      <div className="flex items-center justify-between px-0.5">
                        <span className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                          Saved views
                        </span>
                        {activePresetId && (
                          <button
                            type="button"
                            onClick={handleClearActivePreset}
                            className="text-[11px] text-[var(--accent)] hover:underline cursor-pointer"
                          >
                            Reset all
                          </button>
                        )}
                      </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={presetName}
                        onChange={(e) => setPresetName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSavePreset();
                          }
                        }}
                        placeholder="e.g. Overdue, This Week..."
                        className="flex-1 min-w-0 h-8 px-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                      />
                      <button
                        type="button"
                        disabled={!presetName.trim()}
                        onClick={handleSavePreset}
                        className="h-8 px-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 text-white text-[11.5px] font-semibold shrink-0 cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                    {activePresetId && (
                      <button
                        type="button"
                        onClick={() => {
                          handleUpdateActivePreset(activePresetId);
                          setPresetOpen(false);
                        }}
                        className="w-full h-7 px-2 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)] text-[11.5px] font-semibold hover:opacity-90 cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Update active view
                      </button>
                    )}
                    <div className="max-h-56 overflow-y-auto space-y-0.5 pt-1 border-t border-[var(--border-subtle)]">
                      {presets.length === 0 ? (
                        <div className="text-[11.5px] text-[var(--text-faint)] px-1 py-2">
                          Save your search, filters, sort order, grouping, hidden columns, and column order as a named view.
                        </div>
                      ) : (
                        presets.map((p) => {
                          const isAct = activePresetId === p.id;
                          const badges: string[] = [];
                          if (p.filters?.length) badges.push(`${p.filters.length}f`);
                          if (p.sort) badges.push('sort');
                          if (p.groupByFieldKey) badges.push('grp');
                          if (p.hiddenCols && Object.values(p.hiddenCols).some(Boolean)) badges.push('cols');
                          return (
                            <div
                              key={p.id}
                              className={`flex items-center gap-1 rounded-lg px-1.5 py-1 ${
                                isAct ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--bg-hover)]'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => handleApplyPreset(p)}
                                className="flex-1 min-w-0 text-left cursor-pointer flex items-center gap-1.5"
                              >
                                <span className={`text-[12.5px] truncate ${isAct ? 'font-semibold text-[var(--accent)]' : 'text-[var(--text-primary)]'}`}>
                                  {p.name}
                                </span>
                                {p.isDefault && (
                                  <span className="text-[9.5px] font-semibold uppercase tracking-wide px-1 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 shrink-0">
                                    Default
                                  </span>
                                )}
                                {badges.length > 0 && (
                                  <span className="text-[10px] font-mono text-[var(--text-faint)] shrink-0">
                                    {badges.join('·')}
                                  </span>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleDefaultPreset(p.id)}
                                className={`p-1 rounded cursor-pointer shrink-0 ${
                                  p.isDefault
                                    ? 'text-amber-500 hover:text-amber-600'
                                    : 'text-[var(--text-faint)] hover:text-amber-500'
                                }`}
                                title={p.isDefault ? 'Unset as default view' : 'Set as default view when opening this library'}
                              >
                                <Star className={`w-3 h-3 ${p.isDefault ? 'fill-current' : ''}`} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleUpdateActivePreset(p.id)}
                                className="p-1 rounded text-[var(--text-faint)] hover:text-[var(--accent)] cursor-pointer shrink-0"
                                title="Overwrite view with current settings"
                              >
                                <RefreshCw className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeletePreset(p.id)}
                                className="p-1 rounded text-[var(--text-faint)] hover:text-[var(--danger)] cursor-pointer shrink-0"
                                title="Delete view"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>
                    </div>
                  </div>
                </>,
                document.body
              )}
          </div>

          {onToggleSelectionMode && (
            <button
              type="button"
              onClick={onToggleSelectionMode}
              className={`h-8 px-2.5 rounded-lg text-[12.5px] font-medium inline-flex items-center gap-1.5 border transition-colors shrink-0 whitespace-nowrap cursor-pointer ${
                selectionMode
                  ? 'border-[var(--accent)] text-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <CheckSquare className="w-3.5 h-3.5 shrink-0" />
              <span>Select</span>
            </button>
          )}

          {showColumnButton && visibleCols && onToggleCol && onResetCols && (
            <div className="relative shrink-0">
              <button
                ref={colBtnRef}
                type="button"
                onClick={() => {
                  setPresetOpen(false);
                  if (!colOpen) openAnchoredMenu(colBtnRef.current, 240);
                  setColOpen((o) => !o);
                }}
                className={`h-8 px-2.5 rounded-lg text-[12.5px] font-medium inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap cursor-pointer ${
                  colOpen
                    ? 'border-[var(--accent)] text-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <Columns3 className="w-3.5 h-3.5 shrink-0" />
                <span>Columns</span>
              </button>
              {colOpen &&
                typeof document !== 'undefined' &&
                createPortal(
                  <>
                    <div className="fixed inset-0 z-40 max-sm:bg-black/40" onClick={() => setColOpen(false)} />
                    <div className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center p-4 sm:block sm:p-0">
                      <div
                        style={{ top: popoverPos.top, left: popoverPos.left }}
                        className="pointer-events-auto sm:fixed w-full max-w-xs sm:w-60 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] shadow-xl p-2 max-sm:max-h-[85vh] max-sm:overflow-y-auto"
                      >
                        <div className="flex items-center justify-between px-2 py-1.5 border-b border-[var(--border-subtle)] mb-1">
                        <span className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                          Visible columns
                        </span>
                        <button type="button" onClick={onResetCols} className="text-[11.5px] text-[var(--accent)] hover:underline cursor-pointer">
                          Reset
                        </button>
                      </div>
                      <div className="max-h-64 overflow-y-auto space-y-0.5">
                        {orderedColumnFields.map((f, idx) => {
                          const on = visibleCols.has(f.key);
                          return (
                            <div
                              key={f.id}
                              className="flex items-center gap-1 px-1.5 py-1 rounded-md hover:bg-[var(--bg-hover)]"
                            >
                              <button
                                type="button"
                                onClick={() => onToggleCol(f.key)}
                                className="flex-1 min-w-0 flex items-center gap-2 text-[12.5px] text-left text-[var(--text-primary)] cursor-pointer"
                              >
                                <span
                                  className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                    on
                                      ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                                      : 'border-[var(--border-strong)] bg-transparent'
                                  }`}
                                >
                                  {on && <Check className="w-3 h-3" />}
                                </span>
                                <span className="truncate">{f.label}</span>
                              </button>
                              {onColOrderChange && (
                                <div className="flex items-center gap-0.5 shrink-0">
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => moveColOrder(f.key, -1)}
                                    className="p-0.5 rounded text-[var(--text-faint)] hover:text-[var(--text-primary)] disabled:opacity-25 cursor-pointer"
                                    title="Move column left"
                                  >
                                    <ArrowLeft className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === orderedColumnFields.length - 1}
                                    onClick={() => moveColOrder(f.key, 1)}
                                    className="p-0.5 rounded text-[var(--text-faint)] hover:text-[var(--text-primary)] disabled:opacity-25 cursor-pointer"
                                    title="Move column right"
                                  >
                                    <ArrowRight className="w-3 h-3" />
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                  </>,
                  document.body
                )}
            </div>
          )}

          {rightSlot && <div className="shrink-0 flex items-center gap-1.5">{rightSlot}</div>}

          {onOpenComments && (
            <button
              type="button"
              onClick={onOpenComments}
              className={`h-8 px-2.5 rounded-lg text-[12.5px] font-medium inline-flex items-center gap-1.5 border transition-colors shrink-0 whitespace-nowrap cursor-pointer ${
                (commentCount ?? 0) > 0
                  ? 'border-[var(--accent)]/40 text-[var(--accent)] bg-[var(--accent-soft)] hover:opacity-90'
                  : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
              }`}
              title="Open library conversation & comments (text, voice < 2 MB, files < 5 MB)"
            >
              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
              <span>Chat</span>
              {(commentCount ?? 0) > 0 && (
                <span className="font-mono text-[11px] tabular-nums">{commentCount}</span>
              )}
            </button>
          )}

          <div className="ml-auto shrink-0 whitespace-nowrap text-[12px] font-mono tabular-nums text-[var(--text-muted)] pl-2">
            {filteredCount === totalCount
              ? `${totalCount} ${totalCount === 1 ? 'record' : 'records'}`
              : `${filteredCount} of ${totalCount} records`}
          </div>
        </div>
      </div>

      {filterOpen && (
        <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-col gap-2">
          {filters.length === 0 ? (
            <div className="flex items-center gap-2 text-[12.5px] text-[var(--text-muted)]">
              <span>No active filters.</span>
              <button type="button" onClick={addFilter} className="text-[var(--accent)] font-medium hover:underline">
                + Add condition
              </button>
            </div>
          ) : (
            <>
              {filters.map((flt) => {
                const fltField = library.fields.find((f) => f.key === flt.fieldKey);
                const dateLike = isDateLikeField(fltField);
                const hideVal = NO_VALUE_OPS.has(flt.op);
                return (
                  <div key={flt.id} className="flex flex-wrap items-center gap-2 min-w-0">
                    <select
                      value={flt.fieldKey}
                      onChange={(e) => {
                        const nextField = library.fields.find((f) => f.key === e.target.value);
                        const defaultOp: FilterCondition['op'] = isDateLikeField(nextField) ? 'today' : 'contains';
                        onFiltersChange(
                          filters.map((x) =>
                            x.id === flt.id ? { ...x, fieldKey: e.target.value, op: defaultOp, value: '' } : x
                          )
                        );
                      }}
                      className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12.5px] text-[var(--text-primary)] max-w-full"
                    >
                      {library.fields.filter((f) => !isLayoutFieldType(f.type)).map((f) => (
                        <option key={f.id} value={f.key}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={flt.op}
                      onChange={(e) =>
                        onFiltersChange(
                          filters.map((x) =>
                            x.id === flt.id ? { ...x, op: e.target.value as FilterCondition['op'] } : x
                          )
                        )
                      }
                      className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12.5px] text-[var(--text-primary)] max-w-full"
                    >
                      {dateLike ? (
                        <>
                          <optgroup label="Date presets">
                            {DATE_FILTER_PRESETS.map((p) => (
                              <option key={p.op} value={p.op}>
                                {p.label}
                              </option>
                            ))}
                          </optgroup>
                          <optgroup label="Compare">
                            <option value="eq">exact date</option>
                            <option value="neq">not equal</option>
                            <option value="is_empty">is empty</option>
                            <option value="is_not_empty">is not empty</option>
                          </optgroup>
                        </>
                      ) : (
                        <>
                          <option value="contains">contains</option>
                          <option value="not_contains">does not contain</option>
                          <option value="eq">equals</option>
                          <option value="neq">not equal</option>
                          <option value="gt">greater than</option>
                          <option value="lt">less than</option>
                          <option value="is_empty">is empty</option>
                          <option value="is_not_empty">is not empty</option>
                        </>
                      )}
                    </select>
                    {!hideVal && (
                      <input
                        type={dateLike && (flt.op === 'eq' || flt.op === 'on_or_after' || flt.op === 'on_or_before') ? 'date' : 'text'}
                        value={flt.value}
                        onChange={(e) =>
                          onFiltersChange(filters.map((x) => (x.id === flt.id ? { ...x, value: e.target.value } : x)))
                        }
                        placeholder={dateLike ? 'YYYY-MM-DD' : 'Value...'}
                        className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12.5px] text-[var(--text-primary)] flex-1 min-w-[120px] max-w-[200px]"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => onFiltersChange(filters.filter((x) => x.id !== flt.id))}
                      className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--bg-hover)] shrink-0"
                      aria-label="Remove filter"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
              <div className="flex items-center gap-3 text-[12px]">
                <button type="button" onClick={addFilter} className="text-[var(--accent)] font-medium hover:underline">
                  + Add condition
                </button>
                <button type="button" onClick={() => onFiltersChange([])} className="text-[var(--text-muted)] hover:text-[var(--text-primary)]">
                  Clear all
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 1. TABLE VIEW                                                              */
/* -------------------------------------------------------------------------- */

export function LibraryTableView({
  library,
  records,
  allLibraries,
  allRecords,
  activeRecordId,
  onSelectRecord,
  onNewRecord,
  onUpdateRecordField,
  onJumpToRecord,
  onBulkDelete,
  onBulkDuplicate,
  onBulkUpdateField,
  onPrintRecords,
  onOpenReport,
  onNotify,
  fileManifest,
  sharedLibraryId,
  onOpenComments,
  commentCount,
  favoriteRecordIds,
  onToggleFavorite,
}: SharedViewProps) {
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<FilterCondition[]>([]);
  const [sort, setSort] = useState<SortRule | null>(null);
  const [customHidden, setCustomHidden] = useState<Record<string, boolean>>({});
  const [colOrder, setColOrder] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(`fb_v2_col_order_${library.id}`);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [groupByFieldKey, setGroupByFieldKey] = useState<string>('');
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [previewAsset, setPreviewAsset] = useState<{ asset: MediaAsset; label: string } | null>(null);
  const [previewMd, setPreviewMd] = useState<{ title: string; content: string; row: RecordRow } | null>(null);

  // Resizable column widths persisted per library
  const colWidthStorageKey = `fb_v2_col_widths_${library.id}`;
  const [colWidths, setColWidths] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem(colWidthStorageKey);
      return raw ? (JSON.parse(raw) as Record<string, number>) : {};
    } catch {
      return {};
    }
  });
  const [resizingKey, setResizingKey] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(colWidthStorageKey);
      setColWidths(raw ? (JSON.parse(raw) as Record<string, number>) : {});
    } catch {
      setColWidths({});
    }
  }, [colWidthStorageKey]);

  const persistColWidths = (next: Record<string, number>) => {
    try {
      localStorage.setItem(colWidthStorageKey, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const hasCustomWidths = Object.keys(colWidths).length > 0;

  const startResizeColumn = (
    e: React.PointerEvent<HTMLDivElement>,
    fieldKey: string,
    thEl: HTMLElement | null
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startWidth = colWidths[fieldKey] ?? thEl?.getBoundingClientRect().width ?? 160;
    const target = e.currentTarget;
    target.setPointerCapture?.(e.pointerId);
    setResizingKey(fieldKey);

    let latestWidth = startWidth;
    const onMove = (moveEvt: PointerEvent) => {
      const delta = moveEvt.clientX - startX;
      latestWidth = Math.max(72, Math.min(640, Math.round(startWidth + delta)));
      setColWidths((prev) => ({ ...prev, [fieldKey]: latestWidth }));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setResizingKey(null);
      setColWidths((prev) => {
        const next = { ...prev, [fieldKey]: latestWidth };
        persistColWidths(next);
        return next;
      });
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const resetColumnWidth = (e: React.MouseEvent, fieldKey: string) => {
    e.preventDefault();
    e.stopPropagation();
    setColWidths((prev) => {
      const next = { ...prev };
      delete next[fieldKey];
      persistColWidths(next);
      return next;
    });
  };

  const visibleColsSet = useMemo(() => {
    const s = new Set<string>();
    const dataFields = library.fields.filter((f) => !isLayoutFieldType(f.type));
    dataFields.forEach((f, idx) => {
      if (customHidden[f.key] !== undefined) {
        if (!customHidden[f.key]) s.add(f.key);
      } else if (f.showInTable !== false && (f.showInTable === true || idx < 7)) {
        s.add(f.key);
      }
    });
    if (s.size === 0 && dataFields[0]) s.add(dataFields[0].key);
    return s;
  }, [library.fields, customHidden]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(`fb_v2_col_order_${library.id}`);
      setColOrder(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      setColOrder([]);
    }
    setGroupByFieldKey('');
    setCollapsedGroups(new Set());
  }, [library.id]);

  const handleColOrderChange = (next: string[]) => {
    setColOrder(next);
    try {
      localStorage.setItem(`fb_v2_col_order_${library.id}`, JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
  };

  const visibleFields = useMemo(() => {
    const base = library.fields.filter((f) => visibleColsSet.has(f.key));
    if (colOrder.length === 0) return base;
    const orderIdx = new Map(colOrder.map((k, i) => [k, i]));
    return [...base].sort((a, b) => {
      const ia = orderIdx.has(a.key) ? orderIdx.get(a.key)! : 9999;
      const ib = orderIdx.has(b.key) ? orderIdx.get(b.key)! : 9999;
      return ia - ib;
    });
  }, [library.fields, visibleColsSet, colOrder]);

  const titleField = useMemo(() => getTitleField(library), [library]);

  const filtered = useMemo(
    () => applyFiltersAndSort(records, library, search, filters, sort, allLibraries, allRecords, fileManifest),
    [records, library, search, filters, sort, allLibraries, allRecords, fileManifest]
  );

  const selectedRows = useMemo(
    () => filtered.filter((r) => selectedIds.has(r.__id)),
    [filtered, selectedIds]
  );

  const allSelected = filtered.length > 0 && selectedRows.length === filtered.length;

  const toggleSort = (fieldKey: string) => {
    setSort((prev) => {
      if (!prev || prev.fieldKey !== fieldKey) return { fieldKey, dir: 'asc' };
      if (prev.dir === 'asc') return { fieldKey, dir: 'desc' };
      return null;
    });
  };

  const toggleCol = (key: string) => {
    setCustomHidden((prev) => {
      const currentlyVisible = visibleColsSet.has(key);
      if (currentlyVisible && visibleColsSet.size <= 1) return prev;
      return { ...prev, [key]: currentlyVisible };
    });
  };

  const toggleRowSelection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const computeColumnSummary = (field: FieldDef): string | null => {
    if (filtered.length === 0) return null;
    if (['integer', 'real', 'formula', 'rollup'].includes(field.type)) {
      const nums = filtered
        .map((r) => Number(resolveFieldDisplayValue(field, r, allLibraries, allRecords)))
        .filter((n) => Number.isFinite(n));
      if (nums.length === 0) return null;
      const sum = nums.reduce((a, b) => a + b, 0);
      return `Σ ${formatNumberDisplay(sum, field.options)}`;
    }
    if (field.type === 'range' || field.type === 'rating') {
      const nums = filtered.map((r) => Number(r[field.key])).filter((n) => Number.isFinite(n));
      if (nums.length === 0) return null;
      const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
      const unit = field.options?.unit ?? '';
      return `Ø ${avg.toFixed(1)}${unit}`;
    }
    if (field.type === 'duration') {
      const nums = filtered.map((r) => Number(r[field.key])).filter((n) => Number.isFinite(n));
      if (nums.length === 0) return null;
      const sum = nums.reduce((a, b) => a + b, 0);
      return `Σ ${formatDuration(sum)}`;
    }
    if (field.type === 'checkbox') {
      const yes = filtered.filter((r) => Number(r[field.key]) === 1 || r[field.key] === 'true').length;
      return `${yes} Yes`;
    }
    return null;
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <ViewToolbar
        library={library}
        search={search}
        onSearchChange={setSearch}
        filters={filters}
        onFiltersChange={setFilters}
        sort={sort}
        onSortChange={setSort}
        totalCount={records.length}
        filteredCount={filtered.length}
        selectionMode={selectionMode}
        onToggleSelectionMode={() => {
          setSelectionMode((s) => {
            if (s) setSelectedIds(new Set());
            return !s;
          });
        }}
        showColumnButton
        visibleCols={visibleColsSet}
        onToggleCol={toggleCol}
        onResetCols={() => {
          setCustomHidden({});
          handleColOrderChange([]);
        }}
        hiddenColsMap={customHidden}
        onHiddenColsChange={setCustomHidden}
        colOrder={colOrder}
        onColOrderChange={handleColOrderChange}
        groupByFieldKey={groupByFieldKey}
        onGroupByChange={(k) => {
          setGroupByFieldKey(k);
          setCollapsedGroups(new Set());
        }}
        rightSlot={
          <div className="inline-flex items-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] h-8 px-1.5 gap-1 shrink-0 whitespace-nowrap">
            <Layers className="w-3.5 h-3.5 text-[var(--text-faint)] shrink-0" />
            <select
              value={groupByFieldKey}
              onChange={(e) => {
                setGroupByFieldKey(e.target.value);
                setCollapsedGroups(new Set());
              }}
              aria-label="Group rows by field"
              className="h-full pr-1 text-[12.5px] text-[var(--text-secondary)] bg-transparent outline-none cursor-pointer"
            >
              <option value="">Group...</option>
              {library.fields
                .filter((f) => f.type !== 'password' && !isLayoutFieldType(f.type))
                .map((f) => (
                  <option key={f.id} value={f.key}>
                    {f.label}
                  </option>
                ))}
            </select>
          </div>
        }
        onOpenComments={onOpenComments}
        commentCount={commentCount}
      />

      {selectionMode && (
        <SelectionActionBar
          library={library}
          selectedRows={selectedRows}
          allLibraries={allLibraries}
          allRecords={allRecords}
          fileManifest={fileManifest}
          onClear={() => {
            setSelectedIds(new Set());
            setSelectionMode(false);
          }}
          onOpenSingle={(row) => onSelectRecord(row)}
          onDuplicate={onBulkDuplicate}
          onDelete={onBulkDelete}
          onBulkUpdateField={onBulkUpdateField}
          onPrint={onPrintRecords}
          onOpenReport={onOpenReport}
          onNotify={onNotify}
        />
      )}

      <div className="flex-1 overflow-auto min-h-0 bg-[var(--bg-canvas)]">
        <table className={`w-full border-collapse text-[13px] min-w-[640px] ${hasCustomWidths ? 'table-fixed' : ''}`}>
          <colgroup>
            <col style={{ width: '44px' }} />
            {visibleFields.map((field) => (
              <col
                key={field.id}
                style={colWidths[field.key] ? { width: `${colWidths[field.key]}px` } : undefined}
              />
            ))}
          </colgroup>
          <thead className="sticky top-0 z-10 bg-[var(--bg-subtle)] border-b border-[var(--border-default)]">
            <tr>
              <th className="w-11 px-3 py-2.5 text-right text-[11px] font-mono font-medium text-[var(--text-faint)] select-none">
                {selectionMode ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (allSelected) setSelectedIds(new Set());
                      else setSelectedIds(new Set(filtered.map((r) => r.__id)));
                    }}
                    className="inline-flex items-center justify-center text-[var(--accent)]"
                    aria-label={allSelected ? 'Deselect all' : 'Select all'}
                  >
                    {allSelected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                  </button>
                ) : (
                  '#'
                )}
              </th>
              {visibleFields.map((field) => {
                const active = sort?.fieldKey === field.key;
                const isNum = ['integer', 'real', 'duration', 'formula', 'rollup'].includes(field.type);
                const isResizing = resizingKey === field.key;
                return (
                  <th
                    key={field.id}
                    style={colWidths[field.key] ? { width: `${colWidths[field.key]}px` } : undefined}
                    className={`relative group px-3.5 py-2.5 font-semibold text-[12px] text-[var(--text-secondary)] whitespace-nowrap select-none border-l border-[var(--border-subtle)] ${
                      isNum ? 'text-right' : 'text-left'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSort(field.key)}
                      className={`inline-flex items-center gap-1.5 max-w-full hover:text-[var(--text-primary)] transition-colors ${
                        isNum ? 'flex-row-reverse' : ''
                      }`}
                    >
                      <span className="truncate">{field.label}</span>
                      {active ? (
                        sort.dir === 'asc' ? (
                          <ArrowUp className="w-3 h-3 text-[var(--accent)] shrink-0" />
                        ) : (
                          <ArrowDown className="w-3 h-3 text-[var(--accent)] shrink-0" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3 h-3 opacity-30 shrink-0" />
                      )}
                    </button>
                    <div
                      role="separator"
                      aria-orientation="vertical"
                      aria-label={`Resize ${field.label} column`}
                      title="Drag to resize column · Double-click to reset"
                      onClick={(e) => e.stopPropagation()}
                      onDoubleClick={(e) => resetColumnWidth(e, field.key)}
                      onPointerDown={(e) => startResizeColumn(e, field.key, e.currentTarget.parentElement)}
                      className={`absolute top-0 right-0 h-full w-2.5 -mr-1 cursor-col-resize touch-none flex items-center justify-center z-20 ${
                        isResizing ? 'bg-[var(--accent)]/20' : 'hover:bg-[var(--accent)]/15'
                      }`}
                    >
                      <span
                        className={`w-[2px] h-4 rounded-full transition-opacity ${
                          isResizing
                            ? 'bg-[var(--accent)] opacity-100'
                            : 'bg-[var(--accent)]/60 opacity-0 group-hover:opacity-100'
                        }`}
                      />
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-[var(--border-subtle)] bg-[var(--bg-surface)]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={visibleFields.length + 1} className="py-16 px-6 text-center text-[var(--text-muted)]">
                  <p className="text-[14px] font-medium text-[var(--text-primary)] mb-1">
                    {records.length === 0 ? `No ${library.name.toLowerCase()} yet` : 'No matching records'}
                  </p>
                  {records.length === 0 && (
                    <button
                      type="button"
                      onClick={() => onNewRecord()}
                      className="mt-3 h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-medium inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      New {library.singularName}
                    </button>
                  )}
                </td>
              </tr>
            ) : (
              (() => {
                const groupField = groupByFieldKey
                  ? library.fields.find((f) => f.key === groupByFieldKey) || null
                  : null;
                const renderRow = (row: RecordRow, idx: number) => {
                  const isSelected = selectedIds.has(row.__id);
                  const isActive = row.__id === activeRecordId;
                  return (
                    <tr
                      key={row.__id}
                      onClick={() => {
                        if (selectionMode) toggleRowSelection(row.__id);
                        else onSelectRecord(row);
                      }}
                      className={`cursor-pointer transition-colors ${
                        isSelected || isActive ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <td className="px-3 py-2.5 text-right font-mono text-[11.5px] tabular-nums text-[var(--text-faint)] whitespace-nowrap">
                        {selectionMode ? (
                          <span className="inline-flex items-center justify-center text-[var(--accent)]">
                            {isSelected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4 opacity-50" />}
                          </span>
                        ) : (
                          <span className="inline-flex items-center justify-end gap-1.5">
                            {onToggleFavorite && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleFavorite(row.__id);
                                }}
                                className={`p-0.5 rounded cursor-pointer transition-opacity ${
                                  favoriteRecordIds?.has(row.__id)
                                    ? 'text-amber-500 opacity-100'
                                    : 'text-[var(--text-faint)] opacity-35 hover:opacity-100 hover:text-amber-500'
                                }`}
                                title={favoriteRecordIds?.has(row.__id) ? 'Remove from favorites' : 'Mark as favorite'}
                                aria-label={favoriteRecordIds?.has(row.__id) ? 'Remove from favorites' : 'Mark as favorite'}
                              >
                                <Star
                                  className={`w-3.5 h-3.5 ${favoriteRecordIds?.has(row.__id) ? 'fill-amber-500' : ''}`}
                                />
                              </button>
                            )}
                            <span>{idx + 1}</span>
                          </span>
                        )}
                      </td>
                      {visibleFields.map((field) => {
                        const isNum = ['integer', 'real', 'duration', 'formula', 'rollup'].includes(field.type);
                        const isDirectEditable = Boolean(field.options?.directEdit && !field.readonly && !selectionMode);
                        return (
                          <td
                            key={field.id}
                            onClick={isDirectEditable ? (e) => e.stopPropagation() : undefined}
                            className={`px-3.5 py-2.5 border-l border-[var(--border-subtle)] ${
                              isNum ? 'text-right' : 'text-left'
                            }`}
                          >
                            <CompactCell
                              field={field}
                              row={row}
                              allLibraries={allLibraries}
                              allRecords={allRecords}
                              onJumpToRecord={onJumpToRecord}
                              onPreviewAttachment={(asset, label) => setPreviewAsset({ asset, label })}
                              onPreviewMarkdown={(title, content, r) => setPreviewMd({ title, content, row: r })}
                              onUpdateRecordField={selectionMode ? undefined : onUpdateRecordField}
                              fileManifest={fileManifest}
                              isTitle={field.key === titleField?.key}
                            />
                          </td>
                        );
                      })}
                    </tr>
                  );
                };

                if (!groupField) {
                  return filtered.map((row, idx) => renderRow(row, idx));
                }

                const groups = new Map<string, RecordRow[]>();
                filtered.forEach((row) => {
                  const rawVal = resolveFieldDisplayValue(groupField, row, allLibraries, allRecords);
                  const label =
                    rawVal === null || rawVal === undefined || String(rawVal).trim() === ''
                      ? '(Empty)'
                      : String(rawVal).trim();
                  const bucket = groups.get(label) || [];
                  bucket.push(row);
                  groups.set(label, bucket);
                });
                const entries = Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0]));
                let runningIdx = 0;
                return entries.map(([groupLabel, groupRows]) => {
                  const isCollapsed = collapsedGroups.has(groupLabel);
                  return (
                    <React.Fragment key={`grp-${groupLabel}`}>
                      <tr
                        onClick={() => {
                          setCollapsedGroups((prev) => {
                            const next = new Set(prev);
                            if (next.has(groupLabel)) next.delete(groupLabel);
                            else next.add(groupLabel);
                            return next;
                          });
                        }}
                        className="bg-[var(--bg-subtle)]/90 hover:bg-[var(--bg-subtle)] cursor-pointer select-none border-t border-[var(--border-default)]"
                      >
                        <td colSpan={visibleFields.length + 1} className="px-3 py-2 text-[12px] font-semibold text-[var(--text-primary)]">
                          <span className="inline-flex items-center gap-1.5">
                            {isCollapsed ? (
                              <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                            )}
                            <span className="text-[var(--text-muted)] font-normal">{groupField.label}:</span>
                            <span>{groupLabel}</span>
                            <span className="font-mono text-[11px] font-medium px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                              {groupRows.length}
                            </span>
                          </span>
                        </td>
                      </tr>
                      {!isCollapsed &&
                        groupRows.map((row) => {
                          const i = runningIdx++;
                          return renderRow(row, i);
                        })}
                    </React.Fragment>
                  );
                });
              })()
            )}
          </tbody>

          {filtered.length > 0 && (
            <tfoot className="sticky bottom-0 z-10 bg-[var(--bg-subtle)] border-t border-[var(--border-default)]">
              <tr>
                <td className="px-3 py-2 text-right font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                  {filtered.length}
                </td>
                {visibleFields.map((field) => {
                  const summary = computeColumnSummary(field);
                  const isNum = ['integer', 'real', 'duration', 'formula', 'rollup'].includes(field.type);
                  return (
                    <td
                      key={field.id}
                      className={`px-3.5 py-2 font-mono text-[11.5px] tabular-nums text-[var(--text-secondary)] border-l border-[var(--border-subtle)] ${
                        isNum ? 'text-right' : 'text-left'
                      }`}
                    >
                      {summary || ''}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {previewAsset && (
        <AttachmentPreviewModal
          asset={previewAsset.asset}
          fieldLabel={previewAsset.label}
          fileManifest={fileManifest}
          sharedLibraryId={sharedLibraryId}
          onClose={() => setPreviewAsset(null)}
        />
      )}
      {previewMd && (
        <MarkdownPreviewModal
          title={previewMd.title}
          content={previewMd.content}
          onClose={() => setPreviewMd(null)}
          onEditRecord={() => onSelectRecord(previewMd.row)}
        />
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. KANBAN BOARD VIEW                                                       */
/* -------------------------------------------------------------------------- */

export function LibraryKanbanView({
  library,
  records,
  allLibraries,
  allRecords,
  activeRecordId,
  onSelectRecord,
  onNewRecord,
  onUpdateRecordField,
  fileManifest,
  sharedLibraryId,
  onOpenComments,
  commentCount,
}: SharedViewProps) {
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<FilterCondition[]>([]);
  const [sort, setSort] = useState<SortRule | null>(null);
  const [dragRowId, setDragRowId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);
  const [previewAsset, setPreviewAsset] = useState<{ asset: MediaAsset; label: string } | null>(null);
  const [previewMd, setPreviewMd] = useState<{ title: string; content: string; row: RecordRow } | null>(null);

  const selectFields = useMemo(
    () => library.fields.filter((f) => f.type === 'select' || f.type === 'status'),
    [library.fields]
  );
  const swimlaneCandidateFields = useMemo(
    () =>
      library.fields.filter(
        (f) => f.type === 'select' || f.type === 'status' || f.type === 'multiselect' || f.type === 'radio' || f.type === 'contact'
      ),
    [library.fields]
  );
  const [selectedGroupKey, setSelectedGroupKey] = useState<string>(
    library.kanbanFieldKey || selectFields[0]?.key || ''
  );
  const [swimlaneKey, setSwimlaneKey] = useState<string>('');

  const groupField =
    selectFields.find((f) => f.key === selectedGroupKey) ||
    selectFields.find((f) => f.key === library.kanbanFieldKey) ||
    selectFields[0];

  const swimlaneField = useMemo(
    () => (swimlaneKey ? swimlaneCandidateFields.find((f) => f.key === swimlaneKey && f.key !== groupField?.key) || null : null),
    [swimlaneKey, swimlaneCandidateFields, groupField]
  );

  const checklistFields = useMemo(
    () => library.fields.filter((f) => f.type === 'list' || f.type === 'checkbox_group'),
    [library.fields]
  );
  const tagFields = useMemo(
    () => library.fields.filter((f) => f.type === 'multiselect'),
    [library.fields]
  );

  const filtered = useMemo(
    () => applyFiltersAndSort(records, library, search, filters, sort, allLibraries, allRecords, fileManifest),
    [records, library, search, filters, sort, allLibraries, allRecords, fileManifest]
  );

  const titleField = getTitleField(library);
  const cardFields = useMemo(
    () =>
      library.fields
        .filter((f) => !isLayoutFieldType(f.type) && f.key !== titleField?.key && f.key !== groupField?.key && f.showInCard !== false)
        .slice(0, 4),
    [library.fields, titleField, groupField]
  );

  if (!groupField) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-10 text-center">
        <SlidersHorizontal className="w-9 h-9 text-[var(--text-faint)] mb-3" />
        <p className="text-[15px] font-semibold text-[var(--text-primary)] mb-1">
          No Single Choice or Status field for Board grouping
        </p>
        <p className="text-[13px] text-[var(--text-muted)] max-w-sm">
          Open Design Mode to add a Status / Workflow or Single Choice field to organize records into Kanban columns.
        </p>
      </div>
    );
  }

  const choices =
    groupField.type === 'status'
      ? getStatusStages(groupField).map((s) => s.label)
      : getChoicesForField(groupField);
  const columns = [...choices];
  const hasUncategorized = filtered.some((r) => {
    const v = String(r[groupField.key] ?? '').trim();
    return !v || !choices.includes(v);
  });
  if (hasUncategorized) columns.push('__none__');

  return (
    <div className="flex flex-col h-full min-h-0">
      <ViewToolbar
        library={library}
        search={search}
        onSearchChange={setSearch}
        filters={filters}
        onFiltersChange={setFilters}
        sort={sort}
        onSortChange={setSort}
        totalCount={records.length}
        filteredCount={filtered.length}
        onOpenComments={onOpenComments}
        commentCount={commentCount}
        rightSlot={
          <div className="flex items-center gap-1.5 flex-wrap">
            {selectFields.length > 1 && (
              <select
                value={groupField.key}
                onChange={(e) => setSelectedGroupKey(e.target.value)}
                className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] text-[var(--text-primary)]"
              >
                {selectFields.map((f) => (
                  <option key={f.id} value={f.key}>
                    Group: {f.label}
                  </option>
                ))}
              </select>
            )}
            {swimlaneCandidateFields.filter((f) => f.key !== groupField.key).length > 0 && (
              <select
                value={swimlaneKey}
                onChange={(e) => setSwimlaneKey(e.target.value)}
                className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] text-[var(--text-primary)]"
              >
                <option value="">No swimlanes</option>
                {swimlaneCandidateFields
                  .filter((f) => f.key !== groupField.key)
                  .map((f) => (
                    <option key={f.id} value={f.key}>
                      Swimlane: {f.label}
                    </option>
                  ))}
              </select>
            )}
          </div>
        }
      />

      {(() => {
        const laneKeys: string[] = swimlaneField
          ? Array.from(
              new Set(
                filtered.map((r) => {
                  const v = r[swimlaneField.key];
                  if (Array.isArray(v)) return String(v[0] || '').trim() || '__none__';
                  return String(v ?? '').trim() || '__none__';
                })
              )
            )
          : ['__all__'];

        const getChecklistProgress = (row: RecordRow): { done: number; total: number } | null => {
          let done = 0;
          let total = 0;
          for (const cf of checklistFields) {
            const raw = row[cf.key];
            if (!raw) continue;
            const items = Array.isArray(raw)
              ? raw.map(String)
              : String(raw)
                  .split(/\r?\n/)
                  .map((s) => s.trim())
                  .filter(Boolean);
            for (const item of items) {
              total++;
              if (isListItemDone(item)) done++;
            }
          }
          return total > 0 ? { done, total } : null;
        };

        const renderKanbanCard = (row: RecordRow, colKey: string, isNone: boolean) => {
          const selected = row.__id === activeRecordId;
          const progress = getChecklistProgress(row);
          const tagChips: Array<{ label: string; color: string }> = [];
          for (const tf of tagFields) {
            const raw = row[tf.key];
            const vals = parseMultiValues(raw);
            for (const v of vals.slice(0, 4)) {
              tagChips.push({ label: v, color: getChoiceDotColor(tf, v) });
            }
          }

          return (
            <div
              key={row.__id}
              draggable
              onDragStart={(e) => {
                setDragRowId(row.__id);
                e.dataTransfer.setData('text/plain', row.__id);
              }}
              onDragEnd={() => {
                setDragRowId(null);
                setDragOverCol(null);
              }}
              onClick={() => onSelectRecord(row)}
              className={`rounded-lg bg-[var(--bg-surface)] border p-3 cursor-pointer transition-all ${
                selected
                  ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                  : 'border-[var(--border-default)] hover:border-[var(--border-strong)] hover:shadow-sm'
              }`}
            >
              <div className="text-[13.5px] font-semibold text-[var(--text-primary)] leading-snug mb-2">
                {summarizeRecordTitle(library, row)}
              </div>

              {tagChips.length > 0 && (
                <div className="flex flex-wrap gap-1 mb-2">
                  {tagChips.slice(0, 5).map((tc, i) => (
                    <span
                      key={`${tc.label}-${i}`}
                      className="px-1.5 py-0.5 rounded text-[10.5px] font-semibold text-white"
                      style={{ backgroundColor: tc.color || '#64748b' }}
                    >
                      {tc.label}
                    </span>
                  ))}
                </div>
              )}

              {progress && (
                <div className="mb-2 space-y-1">
                  <div className="flex items-center justify-between text-[10.5px] text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1">
                      <CheckSquare className="w-3 h-3" /> Checklist
                    </span>
                    <span className="font-mono tabular-nums">
                      {progress.done}/{progress.total} ({Math.round((progress.done / progress.total) * 100)}%)
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.round((progress.done / progress.total) * 100)}%`,
                        backgroundColor: progress.done === progress.total ? '#10b981' : '#1d5ce0',
                      }}
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                {cardFields.map((field) => {
                  const raw = row[field.key];
                  const isDirectEditable = Boolean(field.options?.directEdit && !field.readonly);
                  if (!isDirectEditable && (raw === null || raw === undefined || raw === '')) return null;
                  if (checklistFields.some((cf) => cf.id === field.id) || tagFields.some((tf) => tf.id === field.id)) return null;
                  return (
                    <div key={field.id} className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="text-[var(--text-muted)] shrink-0">{field.label}</span>
                      <div
                        onClick={isDirectEditable ? (e) => e.stopPropagation() : undefined}
                        className="min-w-0 truncate text-right"
                      >
                        <CompactCell
                          field={field}
                          row={row}
                          allLibraries={allLibraries}
                          allRecords={allRecords}
                          onPreviewAttachment={(asset, lbl) => setPreviewAsset({ asset, label: lbl })}
                          onPreviewMarkdown={(t, c, r) => setPreviewMd({ title: t, content: c, row: r })}
                          onUpdateRecordField={onUpdateRecordField}
                          fileManifest={fileManifest}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div
                className="mt-2.5 pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between"
                onClick={(e) => e.stopPropagation()}
              >
                <span className="text-[11px] font-mono text-[var(--text-faint)]">{row.__id.slice(-5)}</span>
                <select
                  value={isNone ? '' : colKey}
                  onChange={(e) => onUpdateRecordField(row.__id, groupField.key, e.target.value)}
                  className="text-[11.5px] text-[var(--text-secondary)] bg-transparent hover:bg-[var(--bg-subtle)] rounded px-1.5 py-0.5 cursor-pointer outline-none"
                >
                  <option value="">Unassigned</option>
                  {choices.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          );
        };

        return (
          <div className="flex-1 overflow-auto p-4 sm:p-6 bg-[var(--bg-canvas)] space-y-5">
            {laneKeys.map((laneKey) => {
              const laneRows = swimlaneField
                ? filtered.filter((r) => {
                    const v = r[swimlaneField.key];
                    const norm = Array.isArray(v)
                      ? String(v[0] || '').trim() || '__none__'
                      : String(v ?? '').trim() || '__none__';
                    return norm === laneKey;
                  })
                : filtered;
              const laneLabel = laneKey === '__none__' ? 'Unassigned' : laneKey;

              return (
                <div key={laneKey} className="space-y-2.5">
                  {swimlaneField && (
                    <div className="sticky left-0 flex items-center gap-2 px-1">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{
                          backgroundColor:
                            laneKey === '__none__' ? '#94a3b8' : getChoiceDotColor(swimlaneField, laneKey),
                        }}
                      />
                      <span className="text-[12.5px] font-bold text-[var(--text-primary)]">
                        {swimlaneField.label}: {laneLabel}
                      </span>
                      <span className="text-[11px] font-mono text-[var(--text-muted)]">({laneRows.length})</span>
                    </div>
                  )}
                  <div className={`flex gap-4 min-w-max ${swimlaneField ? '' : 'h-full'}`}>
                    {columns.map((colKey) => {
                      const isNone = colKey === '__none__';
                      const label = isNone ? 'Unassigned' : colKey;
                      const dot = isNone ? '#98a2b3' : getChoiceDotColor(groupField, colKey);
                      const colRows = laneRows.filter((r) => {
                        const v = String(r[groupField.key] ?? '').trim();
                        if (isNone) return !v || !choices.includes(v);
                        return v === colKey;
                      });
                      const dropId = `${laneKey}::${colKey}`;
                      const isDropTarget = dragOverCol === dropId;

                      return (
                        <div
                          key={dropId}
                          onDragOver={(e) => {
                            e.preventDefault();
                            setDragOverCol(dropId);
                          }}
                          onDragLeave={() => {
                            if (dragOverCol === dropId) setDragOverCol(null);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            setDragOverCol(null);
                            const id = e.dataTransfer.getData('text/plain') || dragRowId;
                            if (id) {
                              onUpdateRecordField(id, groupField.key, isNone ? '' : colKey);
                              if (swimlaneField && laneKey !== '__all__') {
                                onUpdateRecordField(id, swimlaneField.key, laneKey === '__none__' ? '' : laneKey);
                              }
                            }
                            setDragRowId(null);
                          }}
                          className={`w-[288px] flex flex-col rounded-xl bg-[var(--bg-subtle)] border transition-colors ${
                            swimlaneField ? 'min-h-[140px]' : 'max-h-[70vh]'
                          } ${
                            isDropTarget ? 'border-[var(--accent)] ring-2 ring-[var(--accent-soft)]' : 'border-[var(--border-subtle)]'
                          }`}
                        >
                          <div className="px-3.5 py-2.5 flex items-center gap-2 shrink-0">
                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: dot }} />
                            <span className="text-[13px] font-semibold text-[var(--text-primary)] truncate">{label}</span>
                            <span className="font-mono text-[11.5px] tabular-nums text-[var(--text-muted)] ml-auto">
                              {colRows.length}
                            </span>
                          </div>

                          <div className="flex-1 overflow-y-auto px-2.5 pb-2 space-y-2.5 min-h-[84px]">
                            {colRows.map((row) => renderKanbanCard(row, colKey, isNone))}
                          </div>

                          <div className="p-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                const preset: Record<string, CellValue> = isNone ? {} : { [groupField.key]: colKey };
                                if (swimlaneField && laneKey !== '__all__' && laneKey !== '__none__') {
                                  preset[swimlaneField.key] = laneKey;
                                }
                                onNewRecord(preset);
                              }}
                              className="w-full h-8 rounded-lg text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" /> Add {library.singularName}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        );
      })()}

      {previewAsset && (
        <AttachmentPreviewModal
          asset={previewAsset.asset}
          fieldLabel={previewAsset.label}
          fileManifest={fileManifest}
          sharedLibraryId={sharedLibraryId}
          onClose={() => setPreviewAsset(null)}
        />
      )}
      {previewMd && (
        <MarkdownPreviewModal
          title={previewMd.title}
          content={previewMd.content}
          onClose={() => setPreviewMd(null)}
          onEditRecord={() => onSelectRecord(previewMd.row)}
        />
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. GALLERY / CARDS VIEW (with selection mode, sorting & previews)          */
/* -------------------------------------------------------------------------- */

export function LibraryGalleryView({
  library,
  records,
  allLibraries,
  allRecords,
  activeRecordId,
  onSelectRecord,
  onNewRecord,
  onUpdateRecordField,
  onJumpToRecord,
  onBulkDelete,
  onBulkDuplicate,
  onBulkUpdateField,
  onPrintRecords,
  onOpenReport,
  onNotify,
  fileManifest,
  sharedLibraryId,
  onOpenComments,
  commentCount,
}: SharedViewProps) {
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<FilterCondition[]>([]);
  const [sort, setSort] = useState<SortRule | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [previewAsset, setPreviewAsset] = useState<{ asset: MediaAsset; label: string } | null>(null);
  const [previewMd, setPreviewMd] = useState<{ title: string; content: string; row: RecordRow } | null>(null);

  const filtered = useMemo(
    () => applyFiltersAndSort(records, library, search, filters, sort, allLibraries, allRecords, fileManifest),
    [records, library, search, filters, sort, allLibraries, allRecords, fileManifest]
  );

  const selectedRows = useMemo(
    () => filtered.filter((r) => selectedIds.has(r.__id)),
    [filtered, selectedIds]
  );

  const titleField = getTitleField(library);
  const imageField =
    library.fields.find((f) => f.options?.isGalleryPlaceholder) ||
    library.fields.find((f) => f.type === 'camera' || f.type === 'draw');
  const subtitleField = library.fields.find(
    (f) => f.key !== titleField?.key && (f.type === 'select' || f.type === 'relation')
  );
  const bodyFields = library.fields
    .filter(
      (f) =>
        !isLayoutFieldType(f.type) &&
        f.key !== titleField?.key &&
        f.key !== imageField?.key &&
        f.key !== subtitleField?.key &&
        f.showInCard !== false
    )
    .slice(0, 5);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <ViewToolbar
        library={library}
        search={search}
        onSearchChange={setSearch}
        filters={filters}
        onFiltersChange={setFilters}
        sort={sort}
        onSortChange={setSort}
        totalCount={records.length}
        filteredCount={filtered.length}
        selectionMode={selectionMode}
        onToggleSelectionMode={() => {
          setSelectionMode((s) => {
            if (s) setSelectedIds(new Set());
            return !s;
          });
        }}
        onOpenComments={onOpenComments}
        commentCount={commentCount}
      />

      {selectionMode && (
        <SelectionActionBar
          library={library}
          selectedRows={selectedRows}
          allLibraries={allLibraries}
          allRecords={allRecords}
          fileManifest={fileManifest}
          onClear={() => {
            setSelectedIds(new Set());
            setSelectionMode(false);
          }}
          onOpenSingle={(row) => onSelectRecord(row)}
          onDuplicate={onBulkDuplicate}
          onDelete={onBulkDelete}
          onBulkUpdateField={onBulkUpdateField}
          onPrint={onPrintRecords}
          onOpenReport={onOpenReport}
          onNotify={onNotify}
        />
      )}

      <div className="flex-1 overflow-auto p-4 sm:p-6 bg-[var(--bg-canvas)]">
        {filtered.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-[14px] font-medium text-[var(--text-primary)] mb-1">
              {records.length === 0 ? `No ${library.name.toLowerCase()} yet` : 'No matching records'}
            </p>
            <button
              type="button"
              onClick={() => onNewRecord()}
              className="mt-3 h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-medium inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> New {library.singularName}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filtered.map((row) => {
              const isSelected = selectedIds.has(row.__id);
              const isActive = row.__id === activeRecordId;
              const imgAsset = imageField ? row[imageField.key] : undefined;
              const hasPhoto = isMediaAsset(imgAsset) && Boolean(imgAsset.dataUrl || imgAsset.blob || imgAsset.id);
              const title = summarizeRecordTitle(library, row);
              const initial = title.trim().charAt(0).toUpperCase() || '•';

              return (
                <div
                  key={row.__id}
                  onClick={() => {
                    if (selectionMode) toggleSelect(row.__id);
                    else onSelectRecord(row);
                  }}
                  className={`relative rounded-xl bg-[var(--bg-surface)] border overflow-hidden cursor-pointer transition-all flex flex-col ${
                    isSelected || isActive
                      ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                      : 'border-[var(--border-default)] hover:border-[var(--border-strong)] hover:shadow-md'
                  }`}
                >
                  {selectionMode && (
                    <div className="absolute top-2.5 right-2.5 z-10 w-6 h-6 rounded-md bg-[var(--bg-surface)]/95 border border-[var(--border-default)] flex items-center justify-center text-[var(--accent)] shadow-xs">
                      {isSelected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4 opacity-60" />}
                    </div>
                  )}

                  {hasPhoto && isMediaAsset(imgAsset) ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        if (selectionMode) return;
                        e.stopPropagation();
                        setPreviewAsset({ asset: imgAsset, label: imageField?.label || 'Photo' });
                      }}
                      className="h-44 w-full bg-[var(--bg-subtle)] overflow-hidden border-b border-[var(--border-subtle)] block cursor-pointer"
                    >
                      <AssetThumb
                        asset={imgAsset}
                        alt={title}
                        sharedLibraryId={sharedLibraryId}
                        className="w-full h-full object-cover bg-white"
                      />
                    </button>
                  ) : (
                    <div
                      className="h-44 w-full flex items-center justify-center border-b border-[var(--border-subtle)]"
                      style={{ backgroundColor: `${library.color || '#1d5ce0'}18` }}
                    >
                      <div
                        className="w-16 h-16 rounded-2xl flex items-center justify-center text-white text-2xl font-bold shadow-sm"
                        style={{ backgroundColor: library.color || '#1d5ce0' }}
                      >
                        {initial}
                      </div>
                    </div>
                  )}

                  {/* Strictly 2-field Gallery card: image/placeholder above, primary/unique title below */}
                  <div className="px-3.5 py-3 text-center">
                    <h3 className="text-[14px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                      {title}
                    </h3>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {previewAsset && (
        <AttachmentPreviewModal
          asset={previewAsset.asset}
          fieldLabel={previewAsset.label}
          fileManifest={fileManifest}
          sharedLibraryId={sharedLibraryId}
          onClose={() => setPreviewAsset(null)}
        />
      )}
      {previewMd && (
        <MarkdownPreviewModal
          title={previewMd.title}
          content={previewMd.content}
          onClose={() => setPreviewMd(null)}
          onEditRecord={() => onSelectRecord(previewMd.row)}
        />
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. CALENDAR VIEW                                                           */
/* -------------------------------------------------------------------------- */

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface CalendarEventItem {
  library: LibraryDef;
  row: RecordRow;
  fieldKey: string;
  label: string;
  isRecurring?: boolean;
  timePrefix?: string;
  startMinutes: number | null; // null = all-day event
  durationMinutes: number;
  detail?: string;
}

const HOURS_24 = Array.from({ length: 24 }, (_, i) => i);
const HOUR_HEIGHT = 48; // px per hour

function formatHourLabel(h: number): string {
  if (h === 0) return '12 AM';
  if (h < 12) return `${h} AM`;
  if (h === 12) return '12 PM';
  return `${h - 12} PM`;
}

function parseMinutesFromTimePrefix(tp?: string): number | null {
  if (!tp) return null;
  const m = tp.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return Math.min(23, Number(m[1])) * 60 + Math.min(59, Number(m[2]));
}

function layoutOverlappingEvents(events: CalendarEventItem[]): Array<{
  ev: CalendarEventItem;
  col: number;
  cols: number;
  top: number;
  height: number;
}> {
  const timed = events
    .filter((e) => e.startMinutes !== null)
    .map((ev) => ({
      ev,
      start: ev.startMinutes!,
      end: Math.min(24 * 60, ev.startMinutes! + Math.max(30, ev.durationMinutes)),
    }))
    .sort((a, b) => a.start - b.start || a.end - b.end);

  const clusters: Array<typeof timed> = [];
  for (const item of timed) {
    const last = clusters[clusters.length - 1];
    if (last && last.some((x) => x.end > item.start)) {
      last.push(item);
    } else {
      clusters.push([item]);
    }
  }

  const out: Array<{ ev: CalendarEventItem; col: number; cols: number; top: number; height: number }> = [];
  for (const cluster of clusters) {
    const colEnds: number[] = [];
    const assigned: Array<{ ev: CalendarEventItem; start: number; end: number; col: number }> = [];
    for (const item of cluster) {
      let placed = -1;
      for (let i = 0; i < colEnds.length; i += 1) {
        if (colEnds[i] <= item.start) {
          placed = i;
          break;
        }
      }
      if (placed === -1) {
        placed = colEnds.length;
        colEnds.push(item.end);
      } else {
        colEnds[placed] = item.end;
      }
      assigned.push({ ...item, col: placed });
    }
    const totalCols = Math.max(1, colEnds.length);
    for (const a of assigned) {
      out.push({
        ev: a.ev,
        col: a.col,
        cols: totalCols,
        top: (a.start / 60) * HOUR_HEIGHT,
        height: Math.max(24, ((a.end - a.start) / 60) * HOUR_HEIGHT),
      });
    }
  }
  return out;
}

export function CalendarView({
  mode,
  library,
  allLibraries,
  allRecords,
  onOpenRecord,
  onNewRecordForDate,
  onOpenComments,
  commentCount,
  onUpdateRecordDate,
}: {
  mode: 'library' | 'global';
  library?: LibraryDef;
  allLibraries: LibraryDef[];
  allRecords: Record<string, RecordRow[]>;
  onOpenRecord: (libraryId: string, row: RecordRow) => void;
  onNewRecordForDate?: (libraryId: string, fieldKey: string, isoDate: string) => void;
  onOpenComments?: () => void;
  commentCount?: number;
  onUpdateRecordDate?: (libraryId: string, recordId: string, fieldKey: string, newDateKey: string) => void;
}) {
  const today = useMemo(() => new Date(), []);
  const [calMode, setCalMode] = useState<'day' | 'week' | 'month' | 'year'>('month');
  const [cursor, setCursor] = useState(() => new Date(today.getFullYear(), today.getMonth(), today.getDate()));
  const [dateFilter, setDateFilter] = useState<
    'all' | 'today' | 'yesterday' | 'this_week' | 'last_week' | 'this_month' | 'last_month' | 'this_year' | 'last_year'
  >('all');
  const [refreshTick, setRefreshTick] = useState(0);
  const [expandedDayKey, setExpandedDayKey] = useState<string | null>(null);
  const [dragEventMeta, setDragEventMeta] = useState<{ libraryId: string; recordId: string; fieldKey: string } | null>(null);
  const [dropDayKey, setDropDayKey] = useState<string | null>(null);

  const dateFields = useMemo(
    () => (library ? library.fields.filter((f) => isDateLikeField(f)) : []),
    [library]
  );
  const [selectedFieldKey, setSelectedFieldKey] = useState<string>(
    library?.calendarFieldKey || dateFields[0]?.key || ''
  );

  const activeDateField =
    dateFields.find((f) => f.key === selectedFieldKey) ||
    dateFields.find((f) => f.key === library?.calendarFieldKey) ||
    dateFields[0];

  useEffect(() => {
    if (activeDateField?.type === 'year') {
      setCalMode('year');
    }
  }, [activeDateField?.key, activeDateField?.type]);

  const applyCalendarPreset = (
    preset: 'all' | 'today' | 'yesterday' | 'this_week' | 'last_week' | 'this_month' | 'last_month' | 'this_year' | 'last_year'
  ) => {
    setDateFilter(preset);
    if (preset === 'all') {
      setCursor(new Date(today.getFullYear(), today.getMonth(), today.getDate()));
      return;
    }
    const { start } = getRangeForPreset(preset, today);
    setCursor(new Date(start.getFullYear(), start.getMonth(), start.getDate()));
  };

  const navigateCursor = (dir: -1 | 1) => {
    const d = new Date(cursor);
    if (calMode === 'day') d.setDate(d.getDate() + dir);
    else if (calMode === 'week') d.setDate(d.getDate() + dir * 7);
    else if (calMode === 'month') d.setMonth(d.getMonth() + dir);
    else d.setFullYear(d.getFullYear() + dir);
    setCursor(d);
  };

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const todayKey = toDateKey(today);
  const nowMinutes = today.getHours() * 60 + today.getMinutes();

  const weekDays = useMemo(() => {
    const start = new Date(cursor);
    start.setDate(cursor.getDate() - cursor.getDay());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [cursor]);

  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysInPrev = new Date(year, month, 0).getDate();
  const totalCells = Math.ceil((firstDay + daysInMonth) / 7) * 7;

  const cells = Array.from({ length: totalCells }).map((_, idx) => {
    const dayNum = idx - firstDay + 1;
    let cellDate: Date;
    let outside = false;
    if (dayNum < 1) {
      cellDate = new Date(year, month - 1, daysInPrev + dayNum);
      outside = true;
    } else if (dayNum > daysInMonth) {
      cellDate = new Date(year, month + 1, dayNum - daysInMonth);
      outside = true;
    } else {
      cellDate = new Date(year, month, dayNum);
    }
    return { key: toDateKey(cellDate), date: cellDate, day: cellDate.getDate(), outside };
  });

  const gridRangeStart = useMemo(() => {
    if (calMode === 'year') return new Date(year, 0, 1);
    if (calMode === 'week') return new Date(weekDays[0].getFullYear(), weekDays[0].getMonth(), weekDays[0].getDate());
    if (calMode === 'day') return new Date(year, month, cursor.getDate());
    return new Date(year, month, 1 - firstDay);
  }, [calMode, year, month, cursor, weekDays, firstDay]);

  const gridRangeEnd = useMemo(() => {
    if (calMode === 'year') return new Date(year + 1, 0, 1);
    if (calMode === 'week') {
      const last = weekDays[6];
      return new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1);
    }
    if (calMode === 'day') return new Date(year, month, cursor.getDate() + 1);
    return new Date(year, month, 1 - firstDay + totalCells);
  }, [calMode, year, month, cursor, weekDays, firstDay, totalCells]);

  const eventsByDate = useMemo(() => {
    const map: Record<string, CalendarEventItem[]> = {};
    const libsToScan = mode === 'library' && library ? [library] : allLibraries;

    let filterStart: Date | null = null;
    let filterEnd: Date | null = null;
    if (dateFilter !== 'all') {
      const r = getRangeForPreset(dateFilter, today);
      filterStart = r.start;
      filterEnd = r.end;
    }

    const pushEvent = (dk: string, ev: CalendarEventItem) => {
      if (filterStart && filterEnd) {
        const dt = parseFlexibleDate(dk);
        if (!dt || dt.getTime() < filterStart.getTime() || dt.getTime() >= filterEnd.getTime()) return;
      }
      if (!map[dk]) map[dk] = [];
      map[dk].push(ev);
    };

    libsToScan.forEach((lib) => {
      const f =
        mode === 'library' && lib.id === library?.id
          ? activeDateField
          : lib.fields.find((x) => x.key === lib.calendarFieldKey) ||
            lib.fields.find((x) => isDateLikeField(x));
      if (!f) return;
      const locField = lib.fields.find((x) => /location|venue|room|place/i.test(x.label));
      (allRecords[lib.id] || []).forEach((row) => {
        const rawVal = row[f.key];
        if (rawVal === null || rawVal === undefined || rawVal === '') return;
        const val =
          typeof rawVal === 'string'
            ? rawVal.trim()
            : typeof rawVal === 'number' && Number.isFinite(rawVal)
              ? String(rawVal)
              : '';
        if (!val) return;
        const detail = locField && row[locField.key] ? String(row[locField.key]) : mode === 'global' ? lib.name : undefined;

        if (f.type === 'year') {
          const yr = normalizeDateForField(val, 'year');
          if (/^\d{4}$/.test(yr)) {
            const dk = `${yr}-01-01`;
            if (dateFilter !== 'all' && !matchesDateFilter(dk, dateFilter, '')) return;
            pushEvent(dk, {
              library: lib,
              row,
              fieldKey: f.key,
              label: summarizeRecordTitle(lib, row),
              startMinutes: null,
              durationMinutes: 60,
              detail,
            });
          }
          return;
        }

        if (f.type === 'month') {
          const ym = normalizeDateForField(val, 'month');
          if (/^\d{4}-\d{2}$/.test(ym)) {
            const dk = `${ym}-01`;
            if (dateFilter !== 'all' && !matchesDateFilter(dk, dateFilter, '')) return;
            pushEvent(dk, {
              library: lib,
              row,
              fieldKey: f.key,
              label: summarizeRecordTitle(lib, row),
              startMinutes: null,
              durationMinutes: 60,
              detail,
            });
          }
          return;
        }

        if (f.type === 'week') {
          const yw = normalizeDateForField(val, 'week');
          const wkDt = parseFlexibleDate(yw);
          if (wkDt) {
            const dk = `${wkDt.getFullYear()}-${String(wkDt.getMonth() + 1).padStart(2, '0')}-${String(wkDt.getDate()).padStart(2, '0')}`;
            if (dateFilter !== 'all' && !matchesDateFilter(dk, dateFilter, '')) return;
            pushEvent(dk, {
              library: lib,
              row,
              fieldKey: f.key,
              label: summarizeRecordTitle(lib, row),
              startMinutes: null,
              durationMinutes: 60,
              detail,
            });
          }
          return;
        }

        const sched = parseDateSchedule(val);
        if (sched) {
          const isRecurring = Boolean(sched.repeat && sched.repeat.freq !== 'none');
          const timePrefix = sched.time ? sched.time.slice(0, 5) : undefined;
          const occs = getScheduleOccurrencesInRange(sched, gridRangeStart, gridRangeEnd);
          occs.forEach((dk) => {
            pushEvent(dk, {
              library: lib,
              row,
              fieldKey: f.key,
              label: summarizeRecordTitle(lib, row),
              isRecurring,
              timePrefix,
              startMinutes: parseMinutesFromTimePrefix(timePrefix),
              durationMinutes: 60,
              detail,
            });
          });
        } else if (isIsoDateLike(val)) {
          if (dateFilter !== 'all' && !matchesDateFilter(val, dateFilter, '')) return;
          const dk = val.slice(0, 10);
          const timeMatch = f.type === 'datetime' ? val.match(/[T\s](\d{2}:\d{2})/) : null;
          const timePrefix = timeMatch ? timeMatch[1] : undefined;
          pushEvent(dk, {
            library: lib,
            row,
            fieldKey: f.key,
            label: summarizeRecordTitle(lib, row),
            timePrefix,
            startMinutes: parseMinutesFromTimePrefix(timePrefix),
            durationMinutes: 60,
            detail,
          });
        } else {
          const flexDt = parseFlexibleDate(val);
          if (flexDt) {
            const dk = `${flexDt.getFullYear()}-${String(flexDt.getMonth() + 1).padStart(2, '0')}-${String(flexDt.getDate()).padStart(2, '0')}`;
            if (dateFilter !== 'all' && !matchesDateFilter(dk, dateFilter, '')) return;
            const timePrefix =
              f.type === 'datetime' && (flexDt.getHours() || flexDt.getMinutes())
                ? `${String(flexDt.getHours()).padStart(2, '0')}:${String(flexDt.getMinutes()).padStart(2, '0')}`
                : undefined;
            pushEvent(dk, {
              library: lib,
              row,
              fieldKey: f.key,
              label: summarizeRecordTitle(lib, row),
              timePrefix,
              startMinutes: parseMinutesFromTimePrefix(timePrefix),
              durationMinutes: 60,
              detail,
            });
          }
        }
      });
    });

    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, library, allLibraries, allRecords, activeDateField, dateFilter, refreshTick, gridRangeStart, gridRangeEnd]);

  const headerTitle = useMemo(() => {
    if (calMode === 'year') return String(year);
    if (calMode === 'month') return `${MONTHS[month]} ${year}`;
    if (calMode === 'day') {
      return cursor.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    }
    const a = weekDays[0];
    const b = weekDays[6];
    if (a.getMonth() === b.getMonth()) {
      return `${MONTHS[a.getMonth()]} ${a.getDate()}–${b.getDate()}, ${b.getFullYear()}`;
    }
    return `${MONTHS[a.getMonth()].slice(0, 3)} ${a.getDate()} – ${MONTHS[b.getMonth()].slice(0, 3)} ${b.getDate()}, ${b.getFullYear()}`;
  }, [calMode, year, month, cursor, weekDays]);

  const handleSlotCreate = (dateKey: string, hour?: number) => {
    if (mode !== 'library' || !library || !activeDateField || !onNewRecordForDate) return;
    if (activeDateField.type === 'year') {
      onNewRecordForDate(library.id, activeDateField.key, dateKey.slice(0, 4));
    } else if (activeDateField.type === 'month') {
      onNewRecordForDate(library.id, activeDateField.key, dateKey.slice(0, 7));
    } else if (activeDateField.type === 'week') {
      onNewRecordForDate(library.id, activeDateField.key, normalizeDateForField(dateKey, 'week'));
    } else if (hour !== undefined && activeDateField.type === 'datetime') {
      onNewRecordForDate(library.id, activeDateField.key, `${dateKey}T${String(hour).padStart(2, '0')}:00`);
    } else {
      onNewRecordForDate(library.id, activeDateField.key, dateKey);
    }
  };

  if (mode === 'library' && !activeDateField) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-10 text-center">
        <p className="text-[15px] font-semibold text-[var(--text-primary)] mb-1">
          No Date field available for Calendar
        </p>
        <p className="text-[13px] text-[var(--text-muted)] max-w-sm">
          Open Design Mode to add a Date, Date &amp; time, Month, Week, or Year picker field to place records on the calendar.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-0 bg-[var(--bg-canvas)] min-w-0">
      <div className="px-3 sm:px-6 py-2.5 sm:py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col gap-2 shrink-0 min-w-0">
        <div className="flex flex-nowrap overflow-x-auto items-center gap-2 min-w-0 pb-0.5 sm:pb-0">
          {mode === 'global' && (
            <div className="flex items-center gap-1.5 mr-1 shrink-0 whitespace-nowrap">
              <h1 className="text-[16px] sm:text-[17px] font-bold tracking-tight text-[var(--text-primary)]">Calendar</h1>
              <span className="hidden sm:inline text-[12.5px] text-[var(--text-muted)]">· All libraries</span>
            </div>
          )}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => navigateCursor(-1)}
              className="w-8 h-8 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-secondary)] shrink-0 cursor-pointer"
              aria-label="Previous"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => applyCalendarPreset('all')}
              className="h-8 px-2.5 sm:px-3 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12px] sm:text-[12.5px] font-medium text-[var(--text-primary)] shrink-0 whitespace-nowrap cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => navigateCursor(1)}
              className="w-8 h-8 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-secondary)] shrink-0 cursor-pointer"
              aria-label="Next"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <h2 className="text-[14px] sm:text-[15px] font-semibold text-[var(--text-primary)] shrink-0 whitespace-nowrap">
            {headerTitle}
          </h2>

          {/* Google Calendar–style View Mode Switcher */}
          <div className="inline-flex items-center rounded-lg bg-[var(--bg-subtle)] p-0.5 shrink-0 ml-1">
            {(['day', 'week', 'month', 'year'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setCalMode(m)}
                className={`h-7 px-2.5 rounded-md text-[12px] font-medium capitalize cursor-pointer transition-colors ${
                  calMode === m
                    ? 'bg-[var(--bg-surface)] text-[var(--accent)] shadow-xs font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <div className="ml-auto flex items-center gap-1.5 shrink-0">
            {mode === 'library' && dateFields.length > 1 && activeDateField && (
              <select
                value={activeDateField.key}
                onChange={(e) => setSelectedFieldKey(e.target.value)}
                className="h-8 px-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] text-[var(--text-primary)] max-w-[140px] shrink-0"
              >
                {dateFields.map((f) => (
                  <option key={f.id} value={f.key}>
                    {f.label}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => setRefreshTick((t) => t + 1)}
              className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12px] font-medium text-[var(--text-secondary)] inline-flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer"
              title="Refresh calendar"
              aria-label="Refresh calendar"
            >
              <RefreshCw className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            {mode === 'library' && onOpenComments && (
              <button
                type="button"
                onClick={onOpenComments}
                className={`h-8 px-2.5 rounded-lg text-[12px] font-medium inline-flex items-center gap-1.5 border transition-colors shrink-0 whitespace-nowrap cursor-pointer ${
                  (commentCount ?? 0) > 0
                    ? 'border-[var(--accent)]/40 text-[var(--accent)] bg-[var(--accent-soft)] hover:opacity-90'
                    : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                }`}
                title="Open library team chat"
              >
                <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                <span>Chat</span>
                {(commentCount ?? 0) > 0 && (
                  <span className="font-mono text-[11px] tabular-nums">{commentCount}</span>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Date preset quick filter bar */}
        <div className="max-w-full overflow-x-auto pb-0.5">
          <div className="inline-flex items-center gap-1 whitespace-nowrap">
            {(
              [
                ['all', 'All dates'],
                ['today', 'Today'],
                ['yesterday', 'Yesterday'],
                ['this_week', 'This week'],
                ['last_week', 'Prev week'],
                ['this_month', 'This month'],
                ['last_month', 'Prev month'],
                ['this_year', 'This year'],
                ['last_year', 'Prev year'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => applyCalendarPreset(id)}
                className={`h-7 px-2.5 rounded-md text-[11.5px] font-medium transition-colors border cursor-pointer ${
                  dateFilter === id
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-transparent bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* MONTH VIEW */}
      {calMode === 'month' && (
        <div className="flex-1 overflow-auto min-h-0 flex flex-col pb-10">
          <div className="min-w-[490px] sm:min-w-[560px] flex-1 flex flex-col">
            <div className="grid grid-cols-7 border-b border-[var(--border-default)] bg-[var(--bg-subtle)] shrink-0">
              {WEEKDAYS.map((wd) => (
                <div key={wd} className="px-2 py-2 text-[11.5px] font-semibold text-[var(--text-secondary)] border-r last:border-r-0 border-[var(--border-subtle)]">
                  {wd}
                </div>
              ))}
            </div>

            <div className="flex-1 grid grid-cols-7 auto-rows-fr min-h-[380px] sm:min-h-[460px] bg-[var(--bg-surface)]">
              {cells.map((cell) => {
                const items = eventsByDate[cell.key] || [];
                const isToday = cell.key === todayKey;
                return (
                  <div
                    key={cell.key}
                    onDragOver={(e) => {
                      if (!onUpdateRecordDate || !dragEventMeta) return;
                      e.preventDefault();
                      setDropDayKey(cell.key);
                    }}
                    onDragLeave={() => {
                      if (dropDayKey === cell.key) setDropDayKey(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDropDayKey(null);
                      if (onUpdateRecordDate && dragEventMeta) {
                        onUpdateRecordDate(dragEventMeta.libraryId, dragEventMeta.recordId, dragEventMeta.fieldKey, cell.key);
                      }
                      setDragEventMeta(null);
                    }}
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest('button')) return;
                      handleSlotCreate(cell.key);
                    }}
                    className={`group border-r border-b border-[var(--border-subtle)] p-1.5 sm:p-2 flex flex-col gap-1 min-h-[96px] transition-colors ${
                      cell.outside ? 'bg-[var(--bg-canvas)]/60 opacity-55' : ''
                    } ${dropDayKey === cell.key ? 'ring-2 ring-inset ring-[var(--accent)] bg-[var(--accent-soft)]/40' : ''} ${
                      mode === 'library' && onNewRecordForDate ? 'cursor-pointer' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => {
                          setCursor(cell.date);
                          setCalMode('day');
                        }}
                        className={`font-mono text-[11.5px] tabular-nums w-6 h-6 rounded-full inline-flex items-center justify-center cursor-pointer ${
                          isToday
                            ? 'bg-[var(--accent)] text-white font-semibold'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                        }`}
                        title="Open day view"
                      >
                        {cell.day}
                      </button>
                      {mode === 'library' && library && activeDateField && onNewRecordForDate && (
                        <button
                          type="button"
                          onClick={() => handleSlotCreate(cell.key)}
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 w-5 h-5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] flex items-center justify-center transition-opacity cursor-pointer"
                          title="Add event"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="space-y-1 overflow-hidden flex-1">
                      {items.slice(0, 3).map((ev) => (
                        <button
                          key={`${ev.library.id}-${ev.row.__id}-${ev.fieldKey}-${cell.key}`}
                          type="button"
                          draggable={Boolean(onUpdateRecordDate)}
                          onDragStart={(e) => {
                            if (!onUpdateRecordDate) return;
                            setDragEventMeta({ libraryId: ev.library.id, recordId: ev.row.__id, fieldKey: ev.fieldKey });
                            e.dataTransfer.setData('text/plain', ev.row.__id);
                          }}
                          onDragEnd={() => {
                            setDragEventMeta(null);
                            setDropDayKey(null);
                          }}
                          onClick={() => onOpenRecord(ev.library.id, ev.row)}
                          style={{
                            borderLeftColor: ev.library.color || 'var(--accent)',
                            backgroundColor: `${ev.library.color || '#1d5ce0'}18`,
                          }}
                          className="w-full text-left px-1.5 py-0.5 rounded border-l-2 text-[11px] leading-tight truncate flex items-center gap-1 hover:opacity-85 text-[var(--text-primary)] cursor-pointer"
                        >
                          {ev.isRecurring && (
                            <Repeat className="w-2.5 h-2.5 shrink-0 opacity-75" aria-label="Recurring" />
                          )}
                          {ev.timePrefix && (
                            <span className="font-mono text-[9.5px] opacity-75 shrink-0">
                              {ev.timePrefix}
                            </span>
                          )}
                          <span className="truncate font-medium">{ev.label}</span>
                        </button>
                      ))}
                      {items.length > 3 && (
                        <button
                          type="button"
                          onClick={() => setExpandedDayKey(cell.key)}
                          className="text-[10.5px] font-semibold text-[var(--accent)] hover:underline px-1 cursor-pointer"
                        >
                          +{items.length - 3} more
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* DAY VIEW (24h timeline + all-day row + red current-time line) */}
      {calMode === 'day' && (() => {
        const dk = toDateKey(cursor);
        const dayEvents = eventsByDate[dk] || [];
        const allDay = dayEvents.filter((e) => e.startMinutes === null);
        const timedBlocks = layoutOverlappingEvents(dayEvents);
        const isToday = dk === todayKey;
        return (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[var(--bg-surface)]">
            {/* All-day row */}
            <div className="px-3 sm:px-5 py-2 border-b border-[var(--border-default)] bg-[var(--bg-subtle)]/50 flex items-start gap-3 shrink-0">
              <span className="text-[10.5px] font-semibold uppercase text-[var(--text-muted)] w-14 shrink-0 pt-1">
                All day
              </span>
              <div className="flex flex-wrap gap-1.5 flex-1 min-w-0">
                {allDay.length === 0 ? (
                  <span className="text-[11.5px] text-[var(--text-faint)] pt-0.5">No all-day events</span>
                ) : (
                  allDay.map((ev) => (
                    <button
                      key={`${ev.library.id}-${ev.row.__id}-${ev.fieldKey}`}
                      type="button"
                      onClick={() => onOpenRecord(ev.library.id, ev.row)}
                      style={{ backgroundColor: ev.library.color || 'var(--accent)' }}
                      className="px-2 py-0.5 rounded-md text-white text-[11.5px] font-medium truncate max-w-full cursor-pointer hover:opacity-90"
                    >
                      {ev.label}
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* 24h vertical timeline */}
            <div className="flex-1 overflow-y-auto relative min-h-0 pb-10">
              <div className="relative flex" style={{ height: 24 * HOUR_HEIGHT }}>
                {/* Hour labels */}
                <div className="w-16 shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-canvas)]/40 select-none">
                  {HOURS_24.map((h) => (
                    <div
                      key={h}
                      style={{ height: HOUR_HEIGHT }}
                      className="pr-2 pt-0.5 text-right text-[10.5px] font-mono text-[var(--text-faint)]"
                    >
                      {h === 0 ? '' : formatHourLabel(h)}
                    </div>
                  ))}
                </div>

                {/* Grid lines & blocks */}
                <div className="flex-1 relative">
                  {HOURS_24.map((h) => (
                    <div
                      key={h}
                      style={{ height: HOUR_HEIGHT }}
                      onClick={() => handleSlotCreate(dk, h)}
                      className={`border-b border-[var(--border-subtle)] ${
                        mode === 'library' && onNewRecordForDate ? 'hover:bg-[var(--accent-soft)]/30 cursor-pointer' : ''
                      }`}
                    />
                  ))}

                  {isToday && (
                    <div
                      style={{ top: (nowMinutes / 60) * HOUR_HEIGHT }}
                      className="absolute left-0 right-0 z-20 pointer-events-none flex items-center"
                    >
                      <span className="w-2.5 h-2.5 rounded-full bg-red-500 -ml-1.5 shrink-0" />
                      <div className="h-[2px] flex-1 bg-red-500" />
                    </div>
                  )}

                  {timedBlocks.map(({ ev, col, cols, top, height }) => {
                    const widthPct = 100 / cols;
                    return (
                      <button
                        key={`${ev.library.id}-${ev.row.__id}-${ev.fieldKey}`}
                        type="button"
                        onClick={() => onOpenRecord(ev.library.id, ev.row)}
                        style={{
                          top,
                          height,
                          left: `calc(${col * widthPct}% + 4px)`,
                          width: `calc(${widthPct}% - 8px)`,
                          backgroundColor: `${ev.library.color || '#1d5ce0'}22`,
                          borderLeftColor: ev.library.color || '#1d5ce0',
                        }}
                        className="absolute z-10 rounded-md border-l-4 px-2.5 py-1 text-left overflow-hidden shadow-xs hover:opacity-90 cursor-pointer"
                      >
                        <div className="text-[12px] font-semibold text-[var(--text-primary)] truncate">
                          {ev.label}
                        </div>
                        <div className="text-[10.5px] font-mono text-[var(--text-muted)] truncate">
                          {ev.timePrefix}{ev.detail ? ` · ${ev.detail}` : ''}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* WEEK VIEW (7 columns, all-day row, side-by-side overlapping blocks, current-time line) */}
      {calMode === 'week' && (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[var(--bg-surface)]">
          <div className="flex-1 overflow-auto min-h-0 pb-10">
            <div className="min-w-[700px] flex flex-col">
              {/* Day headers */}
              <div className="sticky top-0 z-30 flex border-b border-[var(--border-default)] bg-[var(--bg-surface)]">
                <div className="w-14 shrink-0 border-r border-[var(--border-subtle)]" />
                {weekDays.map((d) => {
                  const dk = toDateKey(d);
                  const isToday = dk === todayKey;
                  return (
                    <button
                      key={dk}
                      type="button"
                      onClick={() => {
                        setCursor(d);
                        setCalMode('day');
                      }}
                      className={`flex-1 py-2 text-center border-r last:border-r-0 border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] cursor-pointer ${
                        isToday ? 'bg-[var(--accent-soft)]/50' : ''
                      }`}
                    >
                      <div className="text-[10.5px] font-semibold uppercase text-[var(--text-muted)]">
                        {WEEKDAYS[d.getDay()]}
                      </div>
                      <div
                        className={`mx-auto mt-0.5 w-7 h-7 rounded-full inline-flex items-center justify-center font-mono text-[13px] font-semibold ${
                          isToday ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {d.getDate()}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* All-day row */}
              <div className="flex border-b border-[var(--border-default)] bg-[var(--bg-subtle)]/40">
                <div className="w-14 shrink-0 border-r border-[var(--border-subtle)] px-1 py-1.5 text-[10px] font-semibold text-[var(--text-muted)] text-right">
                  All day
                </div>
                {weekDays.map((d) => {
                  const dk = toDateKey(d);
                  const allDay = (eventsByDate[dk] || []).filter((e) => e.startMinutes === null);
                  return (
                    <div
                      key={dk}
                      className="flex-1 min-w-0 p-1 space-y-0.5 border-r last:border-r-0 border-[var(--border-subtle)]"
                    >
                      {allDay.slice(0, 3).map((ev) => (
                        <button
                          key={`${ev.library.id}-${ev.row.__id}-${ev.fieldKey}`}
                          type="button"
                          onClick={() => onOpenRecord(ev.library.id, ev.row)}
                          style={{ backgroundColor: ev.library.color || 'var(--accent)' }}
                          className="w-full px-1.5 py-0.5 rounded text-white text-[10.5px] font-medium truncate text-left cursor-pointer hover:opacity-90"
                        >
                          {ev.label}
                        </button>
                      ))}
                      {allDay.length > 3 && (
                        <button
                          type="button"
                          onClick={() => setExpandedDayKey(dk)}
                          className="text-[10px] font-semibold text-[var(--accent)] hover:underline px-1 cursor-pointer"
                        >
                          +{allDay.length - 3} more
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* 24h grid */}
              <div className="flex relative" style={{ height: 24 * HOUR_HEIGHT }}>
                <div className="w-14 shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-canvas)]/40 select-none">
                  {HOURS_24.map((h) => (
                    <div
                      key={h}
                      style={{ height: HOUR_HEIGHT }}
                      className="pr-1.5 pt-0.5 text-right text-[10px] font-mono text-[var(--text-faint)]"
                    >
                      {h === 0 ? '' : formatHourLabel(h)}
                    </div>
                  ))}
                </div>
                {weekDays.map((d) => {
                  const dk = toDateKey(d);
                  const isToday = dk === todayKey;
                  const timedBlocks = layoutOverlappingEvents(eventsByDate[dk] || []);
                  return (
                    <div
                      key={dk}
                      onDragOver={(e) => {
                        if (!onUpdateRecordDate || !dragEventMeta) return;
                        e.preventDefault();
                        setDropDayKey(dk);
                      }}
                      onDragLeave={() => {
                        if (dropDayKey === dk) setDropDayKey(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDropDayKey(null);
                        if (onUpdateRecordDate && dragEventMeta) {
                          onUpdateRecordDate(dragEventMeta.libraryId, dragEventMeta.recordId, dragEventMeta.fieldKey, dk);
                        }
                        setDragEventMeta(null);
                      }}
                      className={`flex-1 relative border-r last:border-r-0 border-[var(--border-subtle)] ${
                        isToday ? 'bg-[var(--accent-soft)]/15' : ''
                      } ${dropDayKey === dk ? 'ring-2 ring-inset ring-[var(--accent)] bg-[var(--accent-soft)]/30' : ''}`}
                    >
                      {HOURS_24.map((h) => (
                        <div
                          key={h}
                          style={{ height: HOUR_HEIGHT }}
                          onClick={() => handleSlotCreate(dk, h)}
                          className={`border-b border-[var(--border-subtle)] ${
                            mode === 'library' && onNewRecordForDate ? 'hover:bg-[var(--accent-soft)]/30 cursor-pointer' : ''
                          }`}
                        />
                      ))}
                      {isToday && (
                        <div
                          style={{ top: (nowMinutes / 60) * HOUR_HEIGHT }}
                          className="absolute left-0 right-0 z-20 pointer-events-none flex items-center"
                        >
                          <span className="w-2 h-2 rounded-full bg-red-500 -ml-1 shrink-0" />
                          <div className="h-[2px] flex-1 bg-red-500" />
                        </div>
                      )}
                      {timedBlocks.map(({ ev, col, cols, top, height }) => {
                        const wp = 100 / cols;
                        return (
                          <button
                            key={`${ev.library.id}-${ev.row.__id}-${ev.fieldKey}`}
                            type="button"
                            draggable={Boolean(onUpdateRecordDate)}
                            onDragStart={(e) => {
                              if (!onUpdateRecordDate) return;
                              setDragEventMeta({ libraryId: ev.library.id, recordId: ev.row.__id, fieldKey: ev.fieldKey });
                              e.dataTransfer.setData('text/plain', ev.row.__id);
                            }}
                            onDragEnd={() => {
                              setDragEventMeta(null);
                              setDropDayKey(null);
                            }}
                            onClick={() => onOpenRecord(ev.library.id, ev.row)}
                            style={{
                              top,
                              height,
                              left: `calc(${col * wp}% + 2px)`,
                              width: `calc(${wp}% - 4px)`,
                              backgroundColor: `${ev.library.color || '#1d5ce0'}24`,
                              borderLeftColor: ev.library.color || '#1d5ce0',
                            }}
                            className="absolute z-10 rounded border-l-[3px] px-1.5 py-0.5 text-left overflow-hidden cursor-pointer hover:opacity-90"
                          >
                            <div className="text-[10.5px] font-semibold text-[var(--text-primary)] truncate leading-tight">
                              {ev.label}
                            </div>
                            <div className="text-[9.5px] font-mono text-[var(--text-muted)] truncate">
                              {ev.timePrefix}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* YEAR VIEW (12 compact mini-month grids with event dots) */}
      {calMode === 'year' && (
        <div className="flex-1 overflow-auto p-3 sm:p-6 pb-12 bg-[var(--bg-canvas)] space-y-4">
          {activeDateField?.type === 'year' && (() => {
            const yearEvents = Object.entries(eventsByDate)
              .filter(([dk]) => dk.startsWith(`${year}-`))
              .flatMap(([, list]) => list);
            return (
              <div className="max-w-6xl mx-auto rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5 shadow-xs">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                    {year} records ({activeDateField.label})
                    <span className="ml-2 text-[11.5px] font-normal text-[var(--text-muted)]">
                      {yearEvents.length} {yearEvents.length === 1 ? 'entry' : 'entries'}
                    </span>
                  </div>
                  {mode === 'library' && library && onNewRecordForDate && (
                    <button
                      type="button"
                      onClick={() => handleSlotCreate(`${year}-01-01`)}
                      className="h-7 px-2.5 rounded-lg bg-[var(--accent)] text-white text-[11.5px] font-medium hover:opacity-90 cursor-pointer"
                    >
                      + Add for {year}
                    </button>
                  )}
                </div>
                {yearEvents.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {yearEvents.map((ev, idx) => (
                      <button
                        key={`${ev.row.__id}-${idx}`}
                        type="button"
                        onClick={() => onOpenRecord(ev.library.id, ev.row)}
                        className="px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)] text-[12px] text-[var(--text-primary)] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: ev.library.color || 'var(--accent)' }}
                        />
                        <span className="truncate max-w-[220px]">{ev.label}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="text-[12px] text-[var(--text-muted)]">
                    No records assigned to {year}.
                  </div>
                )}
              </div>
            );
          })()}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 max-w-6xl mx-auto">
            {MONTHS.map((mName, mIdx) => {
              const mFirst = new Date(year, mIdx, 1).getDay();
              const mDays = new Date(year, mIdx + 1, 0).getDate();
              return (
                <div
                  key={mName}
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 shadow-xs"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setCursor(new Date(year, mIdx, 1));
                      setCalMode('month');
                    }}
                    className="text-[13px] font-bold text-[var(--text-primary)] hover:text-[var(--accent)] mb-2 cursor-pointer"
                  >
                    {mName}
                  </button>
                  <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-semibold text-[var(--text-faint)] mb-1">
                    {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((wd, wi) => (
                      <div key={wi}>{wd}</div>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-0.5 text-center">
                    {Array.from({ length: mFirst }).map((_, bi) => (
                      <div key={`b-${bi}`} className="h-7" />
                    ))}
                    {Array.from({ length: mDays }, (_, di) => {
                      const dNum = di + 1;
                      const dObj = new Date(year, mIdx, dNum);
                      const dk = toDateKey(dObj);
                      const evs = eventsByDate[dk] || [];
                      const isToday = dk === todayKey;
                      return (
                        <button
                          key={dk}
                          type="button"
                          onClick={() => {
                            setCursor(dObj);
                            setCalMode('day');
                          }}
                          className={`h-7 rounded-md flex flex-col items-center justify-center text-[11px] font-mono cursor-pointer transition-colors ${
                            isToday
                              ? 'bg-[var(--accent)] text-white font-bold'
                              : evs.length > 0
                                ? 'bg-[var(--accent-soft)]/50 text-[var(--text-primary)] font-semibold hover:bg-[var(--accent-soft)]'
                                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                          }`}
                          title={evs.length > 0 ? `${evs.length} event(s)` : undefined}
                        >
                          <span className="leading-none">{dNum}</span>
                          {evs.length > 0 && (
                            <span
                              className="w-1 h-1 rounded-full mt-0.5"
                              style={{ backgroundColor: isToday ? '#fff' : evs[0].library.color || 'var(--accent)' }}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Expandable +N more day events modal */}
      {expandedDayKey && (
        <div
          className="fixed inset-0 z-[85] bg-black/45 flex items-center justify-center p-4"
          onClick={() => setExpandedDayKey(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden max-h-[75vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
              <div>
                <div className="text-[14px] font-bold text-[var(--text-primary)]">{expandedDayKey}</div>
                <div className="text-[11.5px] text-[var(--text-muted)]">
                  {(eventsByDate[expandedDayKey] || []).length} events
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {mode === 'library' && onNewRecordForDate && (
                  <button
                    type="button"
                    onClick={() => {
                      const dk = expandedDayKey;
                      setExpandedDayKey(null);
                      handleSlotCreate(dk);
                    }}
                    className="h-7 px-2.5 rounded-md bg-[var(--accent)] text-white text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> New
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setExpandedDayKey(null)}
                  className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-muted)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)] p-2 space-y-1">
              {(eventsByDate[expandedDayKey] || []).map((ev) => (
                <button
                  key={`${ev.library.id}-${ev.row.__id}-${ev.fieldKey}`}
                  type="button"
                  onClick={() => {
                    setExpandedDayKey(null);
                    onOpenRecord(ev.library.id, ev.row);
                  }}
                  style={{ borderLeftColor: ev.library.color || 'var(--accent)' }}
                  className="w-full px-3 py-2 rounded-lg border-l-4 bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)] text-left cursor-pointer"
                >
                  <div className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                    {ev.label}
                  </div>
                  <div className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                    {ev.timePrefix || 'All day'}{ev.detail ? ` · ${ev.detail}` : ''}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
