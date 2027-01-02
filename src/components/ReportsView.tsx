/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Code2,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  Globe,
  Image as ImageIcon,
  Layers,
  Lock,
  Mail,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Printer,
  RotateCcw,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  CellValue,
  FieldDef,
  FilterCondition,
  LibraryDef,
  RecordRow,
  formatNumberDisplay,
  getBooleanLabels,
  getStatusStageColor,
  isLayoutFieldType,
  isMediaAsset,
  parseMultiValues,
  summarizeRecordTitle,
  uid,
} from '../types/database';
import { getDisplayAttachmentName } from '../utils/attachmentFetcher';
import type { SyncedFileEntry } from '../services/googleDriveSync';
import { evaluateSafeFormula, formatDuration } from '../utils/safeFormula';
import {
  DATE_FILTER_PRESETS,
  NO_VALUE_OPS,
  formatDateScheduleSummary,
  isDateLikeField,
  matchesDateFilter,
  parseDateSchedule,
} from '../utils/dateUtils';
import { loadAttachmentBlob, saveAttachmentBlob } from '../utils/persistence';
import {
  escapeHtml,
  renderFieldValueForPdf,
  textToClickableHtml,
} from '../utils/pdfLinks';
import {
  TemplateImageEntry,
  buildCustomReportDocument,
  buildStarterCustomTemplate,
  isSafeReportUrl,
} from '../utils/reportTemplateEngine';
import { stripListItemPrefix } from './ListCheckboxRadioEditors';
import { parseSubformEntries } from './WorkflowSubformEditors';
import { SharePublicModal, SharePublicMode } from './SharePublicModal';
import { GmailMergeModal } from './GmailMergeModal';
import type { ExcelTablePayload } from './ExcelWorkspaceView';

export type ReportLayoutMode = 'tabular' | 'columnar' | 'cards';
export type ReportAggFn = 'none' | 'sum' | 'avg' | 'min' | 'max' | 'count';
export type ReportDesignMode = 'visual' | 'custom';

export interface ReportImageAsset {
  id: string;
  name: string;
  attachmentId: string;
  mime: string;
  width: number;
  align: 'left' | 'center' | 'right';
  placement: 'header' | 'footer';
}

export type ReportPageSize = 'A4' | 'A3' | 'A5' | 'Letter' | 'Legal' | 'Tabloid';

export const REPORT_PAGE_SIZES: Array<{ id: ReportPageSize; label: string; portraitPx: number; landscapePx: number }> = [
  { id: 'A4', label: 'A4 (210 × 297 mm)', portraitPx: 794, landscapePx: 1123 },
  { id: 'A3', label: 'A3 (297 × 420 mm)', portraitPx: 1123, landscapePx: 1587 },
  { id: 'A5', label: 'A5 (148 × 210 mm)', portraitPx: 559, landscapePx: 794 },
  { id: 'Letter', label: 'Letter (8.5 × 11 in)', portraitPx: 816, landscapePx: 1056 },
  { id: 'Legal', label: 'Legal (8.5 × 14 in)', portraitPx: 816, landscapePx: 1344 },
  { id: 'Tabloid', label: 'Tabloid (11 × 17 in)', portraitPx: 1056, landscapePx: 1632 },
];

function getPageMaxWidth(pageSize: ReportPageSize | undefined, orientation: 'portrait' | 'landscape'): string {
  const def = REPORT_PAGE_SIZES.find((p) => p.id === (pageSize || 'A4')) || REPORT_PAGE_SIZES[0];
  return `${orientation === 'landscape' ? def.landscapePx : def.portraitPx}px`;
}

export interface ReportTemplate {
  id: string;
  name: string;
  title: string;
  subtitle: string;
  mode?: ReportDesignMode;
  layout: ReportLayoutMode;
  orientation: 'portrait' | 'landscape';
  pageSize?: ReportPageSize;
  density: 'compact' | 'normal' | 'spacious';
  accentColor: string;
  selectedFieldKeys: string[];
  groupByKey: string;
  pageBreakPerGroup: boolean;
  sortKey: string;
  sortDir: 'asc' | 'desc';
  searchQuery: string;
  filters?: FilterCondition[];
  images?: ReportImageAsset[];
  customHtml?: string;
  customCss?: string;
  showKpis: boolean;
  showZebra: boolean;
  showBorders: boolean;
  showGroupFooters: boolean;
  showGrandTotals: boolean;
  showRecordNumbers: boolean;
  showPrintMeta: boolean;
  showSignatureBlock: boolean;
  signatureLeftLabel: string;
  signatureRightLabel: string;
  footerNote: string;
  pageFooterText: string;
  fieldAggs: Record<string, ReportAggFn>;
  updatedAt: string;
}

interface ReportsViewProps {
  library: LibraryDef;
  records: RecordRow[];
  allLibraries: LibraryDef[];
  allRecords: Record<string, RecordRow[]>;
  fileManifest?: Record<string, SyncedFileEntry>;
  selectedRecordIds?: string[] | null;
  onClearSelectedRecords?: () => void;
  onOpenComments?: () => void;
  commentCount?: number;
  onSendToSharedChat?: (payload: string, title?: string) => void;
  onSendToAiAssistant?: (payload: string, title?: string) => void;
  incomingExcelTable?: ExcelTablePayload | null;
  onClearIncomingExcelTable?: () => void;
  onNotify?: (message: string) => void;
}

const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/gif',
  'image/webp',
  'image/avif',
  'image/bmp',
]);
const MAX_REPORT_IMAGE_BYTES = 10 * 1024 * 1024;

function getDataFields(library: LibraryDef): FieldDef[] {
  return library.fields.filter((f) => !isLayoutFieldType(f.type));
}

function isNumericField(f: FieldDef): boolean {
  return ['integer', 'real', 'range', 'rating', 'duration', 'formula', 'rollup'].includes(f.type);
}

function createDefaultReport(library: LibraryDef): ReportTemplate {
  const dataFields = getDataFields(library);
  const initialKeys = dataFields
    .filter((f) => f.showInTable !== false && f.type !== 'password')
    .slice(0, 7)
    .map((f) => f.key);
  const fieldAggs: Record<string, ReportAggFn> = {};
  dataFields.forEach((f) => {
    if (f.type === 'integer' || f.type === 'real') {
      fieldAggs[f.key] = 'sum';
    }
  });
  const starter = buildStarterCustomTemplate(library, dataFields);
  return {
    id: uid('rpt'),
    name: `${library.name} Summary`,
    title: `${library.name} Report`,
    subtitle: library.description || `Structured summary of ${library.name.toLowerCase()}`,
    mode: 'visual',
    layout: 'tabular',
    orientation: initialKeys.length > 5 ? 'landscape' : 'portrait',
    pageSize: 'A4',
    density: 'normal',
    accentColor: library.color || '#1d5ce0',
    selectedFieldKeys: initialKeys.length > 0 ? initialKeys : dataFields.slice(0, 6).map((f) => f.key),
    groupByKey: '',
    pageBreakPerGroup: false,
    sortKey: '',
    sortDir: 'asc',
    searchQuery: '',
    filters: [],
    images: [],
    customHtml: starter.html,
    customCss: starter.css,
    showKpis: true,
    showZebra: true,
    showBorders: true,
    showGroupFooters: true,
    showGrandTotals: true,
    showRecordNumbers: true,
    showPrintMeta: true,
    showSignatureBlock: false,
    signatureLeftLabel: 'Prepared by / Signature',
    signatureRightLabel: 'Reviewed / Approved by',
    footerNote: '',
    pageFooterText: `Generated with Fieldbase · ${library.name}`,
    fieldAggs,
    updatedAt: new Date().toISOString(),
  };
}

function resolveRawValue(
  field: FieldDef,
  row: RecordRow,
  allLibraries: LibraryDef[],
  allRecords: Record<string, RecordRow[]>
): CellValue {
  if (field.type === 'formula') {
    const res = evaluateSafeFormula(field.options?.expression || '', row as Record<string, unknown>);
    if (res.error || res.value === null || res.value === undefined) return '';
    return typeof res.value === 'boolean' ? (res.value ? 'Yes' : 'No') : res.value;
  }
  if (field.type === 'lookup' && field.options?.lookupRelationKey && field.options?.lookupTargetFieldKey) {
    const relField = allLibraries
      .flatMap((l) => l.fields)
      .find((f) => f.key === field.options?.lookupRelationKey && f.type === 'relation');
    const relId = String(row[field.options.lookupRelationKey] ?? '');
    if (relField?.options?.targetLibraryId && relId) {
      const targetRow = (allRecords[relField.options.targetLibraryId] || []).find((r) => r.__id === relId);
      if (targetRow) return targetRow[field.options.lookupTargetFieldKey] ?? '';
    }
    return '';
  }
  if (field.type === 'rollup' && field.options?.rollupLibraryId && field.options?.rollupRelationKey) {
    const childRows = (allRecords[field.options.rollupLibraryId] || []).filter(
      (r) => String(r[field.options!.rollupRelationKey!] ?? '') === row.__id
    );
    const agg = field.options.rollupAgg || 'count';
    if (agg === 'count') return childRows.length;
    const nums = childRows
      .map((r) => Number(r[field.options!.rollupTargetFieldKey || '']))
      .filter((n) => Number.isFinite(n));
    if (nums.length === 0) return 0;
    if (agg === 'sum') return nums.reduce((a, b) => a + b, 0);
    if (agg === 'avg') return nums.reduce((a, b) => a + b, 0) / nums.length;
    if (agg === 'min') return Math.min(...nums);
    if (agg === 'max') return Math.max(...nums);
  }
  return row[field.key] ?? '';
}

function getPlainDisplayValue(
  field: FieldDef,
  row: RecordRow,
  allLibraries: LibraryDef[],
  allRecords: Record<string, RecordRow[]>,
  fileManifest?: Record<string, SyncedFileEntry>
): string {
  if (field.type === 'password') return row[field.key] ? '••••••••' : '';
  const raw = resolveRawValue(field, row, allLibraries, allRecords);
  if (raw === null || raw === undefined || raw === '') return '';
  if (isMediaAsset(raw)) return getDisplayAttachmentName(raw, fileManifest);
  if (field.type === 'checkbox') {
    const on = Number(raw) === 1 || raw === '1' || raw === 'true';
    const labels = getBooleanLabels(field);
    return on ? labels.on : labels.off;
  }
  if (field.type === 'integer' || field.type === 'real' || field.type === 'range') {
    return formatNumberDisplay(raw, field.options);
  }
  if (field.type === 'rating') {
    const n = Math.round(Number(raw) || 0);
    const max = field.options?.max ?? 5;
    const lbl = field.options?.ratingLabels?.[n];
    return lbl ? `${n}/${max} (${lbl})` : `${n}/${max}`;
  }
  if (field.type === 'duration') {
    return formatDuration(raw as string | number);
  }
  if (field.type === 'relation' && field.options?.targetLibraryId) {
    const targetLib = allLibraries.find((l) => l.id === field.options!.targetLibraryId);
    const targetRow = (allRecords[field.options.targetLibraryId] || []).find((r) => r.__id === String(raw));
    if (targetLib && targetRow) {
      if (field.options.displayField && targetRow[field.options.displayField]) {
        return String(targetRow[field.options.displayField]);
      }
      return summarizeRecordTitle(targetLib, targetRow);
    }
  }
  if (field.type === 'date' || field.type === 'datetime') {
    const sched = parseDateSchedule(raw);
    if (sched) return formatDateScheduleSummary(sched, field);
  }
  if (field.type === 'list') {
    return parseMultiValues(raw).map(stripListItemPrefix).join(', ');
  }
  if (field.type === 'multiselect' || field.type === 'checkbox_group') {
    return parseMultiValues(raw).join(', ');
  }
  if (field.type === 'subform') {
    const entries = parseSubformEntries(raw);
    return entries.length > 0 ? `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}` : '';
  }
  return String(raw);
}

function matchesReportFilter(
  row: RecordRow,
  cond: FilterCondition,
  dataFields: FieldDef[],
  allLibraries: LibraryDef[],
  allRecords: Record<string, RecordRow[]>,
  fileManifest?: Record<string, SyncedFileEntry>
): boolean {
  const field = dataFields.find((f) => f.key === cond.fieldKey);
  if (!field) return true;
  const raw = resolveRawValue(field, row, allLibraries, allRecords);
  const display = getPlainDisplayValue(field, row, allLibraries, allRecords, fileManifest);
  const strVal = display.toLowerCase();
  const target = (cond.value || '').toLowerCase();

  if (cond.op === 'is_empty') return raw === null || raw === undefined || String(raw).trim() === '';
  if (cond.op === 'is_not_empty') return raw !== null && raw !== undefined && String(raw).trim() !== '';

  if (
    isDateLikeField(field) &&
    (DATE_FILTER_PRESETS.some((p) => p.op === cond.op) ||
      cond.op === 'on_or_after' ||
      cond.op === 'on_or_before')
  ) {
    return matchesDateFilter(raw, cond.op, cond.value);
  }

  switch (cond.op) {
    case 'contains':
      return strVal.includes(target);
    case 'not_contains':
      return !strVal.includes(target);
    case 'eq': {
      const rn = Number(raw);
      const tn = Number(cond.value);
      if (raw !== '' && cond.value.trim() !== '' && Number.isFinite(rn) && Number.isFinite(tn)) {
        return rn === tn;
      }
      return strVal === target;
    }
    case 'neq': {
      const rn = Number(raw);
      const tn = Number(cond.value);
      if (raw !== '' && cond.value.trim() !== '' && Number.isFinite(rn) && Number.isFinite(tn)) {
        return rn !== tn;
      }
      return strVal !== target;
    }
    case 'gt': {
      const rn = Number(raw);
      const tn = Number(cond.value);
      return Number.isFinite(rn) && Number.isFinite(tn) ? rn > tn : strVal > target;
    }
    case 'lt': {
      const rn = Number(raw);
      const tn = Number(cond.value);
      return Number.isFinite(rn) && Number.isFinite(tn) ? rn < tn : strVal < target;
    }
    default:
      return strVal.includes(target);
  }
}

function computeAgg(
  rows: RecordRow[],
  field: FieldDef,
  fn: ReportAggFn,
  allLibraries: LibraryDef[],
  allRecords: Record<string, RecordRow[]>
): string | null {
  if (fn === 'none') return null;
  if (fn === 'count') {
    const c = rows.filter((r) => {
      const v = resolveRawValue(field, r, allLibraries, allRecords);
      return v !== null && v !== undefined && v !== '';
    }).length;
    return `${c}`;
  }
  const nums = rows
    .map((r) => Number(resolveRawValue(field, r, allLibraries, allRecords)))
    .filter((n) => Number.isFinite(n));
  if (nums.length === 0) return '—';
  let result = 0;
  if (fn === 'sum') result = nums.reduce((a, b) => a + b, 0);
  else if (fn === 'avg') result = nums.reduce((a, b) => a + b, 0) / nums.length;
  else if (fn === 'min') result = Math.min(...nums);
  else if (fn === 'max') result = Math.max(...nums);
  return formatNumberDisplay(Number(result.toFixed(2)), field.options);
}

function aggLabel(fn: ReportAggFn): string {
  switch (fn) {
    case 'sum':
      return 'Sum';
    case 'avg':
      return 'Avg';
    case 'min':
      return 'Min';
    case 'max':
      return 'Max';
    case 'count':
      return 'Count';
    default:
      return '';
  }
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Failed to read blob'));
    reader.readAsDataURL(blob);
  });
}

function alignJustifyClass(align: 'left' | 'center' | 'right'): string {
  if (align === 'center') return 'justify-center';
  if (align === 'right') return 'justify-end';
  return 'justify-start';
}

export function ReportsView({
  library,
  records,
  allLibraries,
  allRecords,
  fileManifest,
  selectedRecordIds,
  onClearSelectedRecords,
  onOpenComments,
  commentCount,
  onSendToSharedChat,
  onSendToAiAssistant,
  incomingExcelTable,
  onClearIncomingExcelTable,
  onNotify,
}: ReportsViewProps) {
  const [shareMenuPos, setShareMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [shareCopiedNote, setShareCopiedNote] = useState(false);
  const [publicModalMode, setPublicModalMode] = useState<SharePublicMode | null>(null);
  const [gmailMergeOpen, setGmailMergeOpen] = useState(false);

  useEffect(() => {
    if (!shareMenuPos) return;
    const close = () => setShareMenuPos(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [shareMenuPos]);
  const storageKey = `fb_v2_reports_${library.id}`;
  const dataFields = useMemo(() => getDataFields(library), [library]);

  const [reports, setReports] = useState<ReportTemplate[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as ReportTemplate[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return [createDefaultReport(library)];
  });

  const [activeReportId, setActiveReportId] = useState<string>(reports[0]?.id || '');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [designerTab, setDesignerTab] = useState<'layout' | 'fields' | 'data' | 'footer'>('layout');
  const [customTab, setCustomTab] = useState<'html' | 'css' | 'data' | 'images'>('html');
  const [isPrinting, setIsPrinting] = useState(false);
  const [scopeMode, setScopeMode] = useState<'all' | 'selected'>(() =>
    selectedRecordIds && selectedRecordIds.length > 0 ? 'selected' : 'all'
  );
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [imageNotice, setImageNotice] = useState<string | null>(null);
  const [showRecordImagePicker, setShowRecordImagePicker] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const htmlTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const cssTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const printIframeRef = useRef<HTMLIFrameElement | null>(null);

  // Sync scopeMode whenever new selected records arrive from library view
  useEffect(() => {
    if (selectedRecordIds && selectedRecordIds.length > 0) {
      setScopeMode('selected');
    } else {
      setScopeMode('all');
    }
  }, [selectedRecordIds]);

  // Reset reports when library changes
  useEffect(() => {
    let loaded: ReportTemplate[] = [];
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as ReportTemplate[];
        if (Array.isArray(parsed) && parsed.length > 0) loaded = parsed;
      }
    } catch {
      // ignore
    }
    if (loaded.length === 0) loaded = [createDefaultReport(library)];
    setReports(loaded);
    setActiveReportId(loaded[0].id);
    setImageNotice(null);
  }, [storageKey, library]);

  const saveReports = (next: ReportTemplate[]) => {
    setReports(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
  };

  const activeReport = reports.find((r) => r.id === activeReportId) || reports[0];
  const activeMode: ReportDesignMode = activeReport?.mode || 'visual';
  const reportImages = activeReport?.images || [];
  const reportFilters = activeReport?.filters || [];

  // Load IndexedDB image blobs into object URLs for preview
  useEffect(() => {
    let cancelled = false;
    const created: string[] = [];
    const loadAll = async () => {
      const next: Record<string, string> = {};
      for (const img of reportImages) {
        try {
          const blob = await loadAttachmentBlob(img.attachmentId);
          if (blob && !cancelled) {
            const url = URL.createObjectURL(blob);
            created.push(url);
            next[img.id] = url;
          }
        } catch {
          // ignore missing blob
        }
      }
      if (!cancelled) setImageUrls(next);
    };
    void loadAll();
    return () => {
      cancelled = true;
      created.forEach((u) => URL.revokeObjectURL(u));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeReport?.id, reportImages.map((i) => `${i.id}:${i.attachmentId}`).join('|')]);

  const updateReport = (patch: Partial<ReportTemplate>) => {
    if (!activeReport) return;
    const updated: ReportTemplate = {
      ...activeReport,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    saveReports(reports.map((r) => (r.id === activeReport.id ? updated : r)));
  };

  const handleNewReport = () => {
    const fresh = createDefaultReport(library);
    fresh.name = `Report ${reports.length + 1}`;
    const next = [fresh, ...reports];
    saveReports(next);
    setActiveReportId(fresh.id);
  };

  const handleDuplicateReport = () => {
    if (!activeReport) return;
    const clone: ReportTemplate = {
      ...JSON.parse(JSON.stringify(activeReport)),
      id: uid('rpt'),
      name: `${activeReport.name} (Copy)`,
      updatedAt: new Date().toISOString(),
    };
    const next = [clone, ...reports];
    saveReports(next);
    setActiveReportId(clone.id);
  };

  const handleDeleteReport = () => {
    if (reports.length <= 1 || !activeReport) return;
    const next = reports.filter((r) => r.id !== activeReport.id);
    saveReports(next);
    setActiveReportId(next[0].id);
  };

  // Existing image attachments across this library's records (for "Pick from records")
  const libraryRecordImages = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ attachmentId: string; name: string; mime: string }> = [];
    for (const row of records) {
      for (const f of dataFields) {
        const val = row[f.key];
        if (isMediaAsset(val) && val.mime?.startsWith('image/') && val.id && !seen.has(val.id)) {
          if (ALLOWED_IMAGE_MIMES.has(val.mime.toLowerCase())) {
            seen.add(val.id);
            list.push({
              attachmentId: val.id,
              name: getDisplayAttachmentName(val, fileManifest),
              mime: val.mime,
            });
          }
        }
      }
    }
    return list;
  }, [records, dataFields, fileManifest]);

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeReport) return;
    const mime = (file.type || '').toLowerCase();
    if (!ALLOWED_IMAGE_MIMES.has(mime)) {
      setImageNotice('Please select a PNG, JPG, GIF, WebP, AVIF, or BMP image.');
      return;
    }
    if (file.size > MAX_REPORT_IMAGE_BYTES) {
      setImageNotice('Image exceeds the 10 MB limit.');
      return;
    }
    const attachmentId = uid('rptimg');
    const saved = await saveAttachmentBlob(attachmentId, file);
    if (!saved) {
      setImageNotice('Could not save image to browser storage.');
      return;
    }
    const entry: ReportImageAsset = {
      id: uid('img'),
      name: file.name,
      attachmentId,
      mime,
      width: 180,
      align: 'left',
      placement: 'header',
    };
    updateReport({ images: [...reportImages, entry] });
    setImageNotice(`Added "${file.name}". Use {{@image:${reportImages.length + 1}}} in custom HTML.`);
  };

  const handleAddRecordImage = (asset: { attachmentId: string; name: string; mime: string }) => {
    if (!activeReport) return;
    const entry: ReportImageAsset = {
      id: uid('img'),
      name: asset.name,
      attachmentId: asset.attachmentId,
      mime: asset.mime,
      width: 180,
      align: 'left',
      placement: 'header',
    };
    updateReport({ images: [...reportImages, entry] });
    setShowRecordImagePicker(false);
    setImageNotice(`Added "${asset.name}" from library records.`);
  };

  const updateImageAsset = (id: string, patch: Partial<ReportImageAsset>) => {
    updateReport({
      images: reportImages.map((img) => (img.id === id ? { ...img, ...patch } : img)),
    });
  };

  const removeImageAsset = (id: string) => {
    updateReport({
      images: reportImages.filter((img) => img.id !== id),
    });
  };

  // Record scope: either selected rows passed from Table/Cards view, or all library records
  const hasIncomingSelection = Boolean(selectedRecordIds && selectedRecordIds.length > 0);
  const selectedIdSet = useMemo(
    () => new Set(selectedRecordIds || []),
    [selectedRecordIds]
  );

  const scopedRecords = useMemo(() => {
    if (scopeMode === 'selected' && hasIncomingSelection) {
      return records.filter((r) => selectedIdSet.has(r.__id));
    }
    return records;
  }, [records, scopeMode, hasIncomingSelection, selectedIdSet]);

  const orderedFields = useMemo(() => {
    if (!activeReport) return [];
    const byKey = new Map(dataFields.map((f) => [f.key, f]));
    const picked = activeReport.selectedFieldKeys
      .map((k) => byKey.get(k))
      .filter((f): f is FieldDef => Boolean(f));
    return picked.length > 0 ? picked : dataFields.slice(0, 6);
  }, [activeReport, dataFields]);

  const filteredSortedRows = useMemo(() => {
    if (!activeReport) return scopedRecords;
    const q = activeReport.searchQuery.trim().toLowerCase();
    let list = scopedRecords.filter((row) => {
      if (
        q &&
        !dataFields.some((f) =>
          getPlainDisplayValue(f, row, allLibraries, allRecords, fileManifest)
            .toLowerCase()
            .includes(q)
        )
      ) {
        return false;
      }
      if (reportFilters.length > 0) {
        return reportFilters.every((cond) =>
          matchesReportFilter(row, cond, dataFields, allLibraries, allRecords, fileManifest)
        );
      }
      return true;
    });

    if (activeReport.sortKey) {
      const sortField = dataFields.find((f) => f.key === activeReport.sortKey);
      if (sortField) {
        list = [...list].sort((a, b) => {
          const av = getPlainDisplayValue(sortField, a, allLibraries, allRecords, fileManifest);
          const bv = getPlainDisplayValue(sortField, b, allLibraries, allRecords, fileManifest);
          const an = Number(resolveRawValue(sortField, a, allLibraries, allRecords));
          const bn = Number(resolveRawValue(sortField, b, allLibraries, allRecords));
          const cmp =
            isNumericField(sortField) && Number.isFinite(an) && Number.isFinite(bn)
              ? an - bn
              : av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' });
          return activeReport.sortDir === 'desc' ? -cmp : cmp;
        });
      }
    }
    return list;
  }, [activeReport, scopedRecords, dataFields, allLibraries, allRecords, fileManifest, reportFilters]);

  const groupedData = useMemo(() => {
    if (!activeReport?.groupByKey) {
      return [{ groupName: '', rows: filteredSortedRows }];
    }
    const gField = dataFields.find((f) => f.key === activeReport.groupByKey);
    if (!gField) return [{ groupName: '', rows: filteredSortedRows }];
    const map = new Map<string, RecordRow[]>();
    filteredSortedRows.forEach((row) => {
      const label =
        getPlainDisplayValue(gField, row, allLibraries, allRecords, fileManifest).trim() ||
        'Unassigned';
      if (!map.has(label)) map.set(label, []);
      map.get(label)!.push(row);
    });
    return Array.from(map.entries()).map(([groupName, rows]) => ({ groupName, rows }));
  }, [activeReport?.groupByKey, filteredSortedRows, dataFields, allLibraries, allRecords, fileManifest]);

  const activeAggFields = useMemo(() => {
    if (!activeReport) return [];
    return orderedFields.filter((f) => {
      const fn = activeReport.fieldAggs[f.key];
      return fn && fn !== 'none';
    });
  }, [activeReport, orderedFields]);

  // Build resolved TemplateImageEntry[] for custom HTML/CSS preview
  const templateImages: TemplateImageEntry[] = useMemo(
    () =>
      reportImages
        .filter((img) => Boolean(imageUrls[img.id]))
        .map((img) => ({
          id: img.id,
          name: img.name,
          src: imageUrls[img.id],
          width: img.width,
          align: img.align,
        })),
    [reportImages, imageUrls]
  );

  // Build custom HTML/CSS preview document (strictly sanitized + CSP meta)
  const customPreviewDoc = useMemo(() => {
    if (!activeReport) return '';
    return buildCustomReportDocument(
      activeReport.customHtml || '',
      activeReport.customCss || '',
      {
        library,
        fields: dataFields,
        rows: filteredSortedRows,
        reportTitle: activeReport.title || library.name,
        reportSubtitle: activeReport.subtitle || '',
        accentColor: activeReport.accentColor,
        orientation: activeReport.orientation,
        pageSize: activeReport.pageSize || 'A4',
        scopeLabel:
          scopeMode === 'selected' && hasIncomingSelection
            ? `Selected (${scopedRecords.length})`
            : `All records (${records.length})`,
        selectedCount: hasIncomingSelection ? scopedRecords.length : records.length,
        images: templateImages,
        getDisplayValue: (f, row) =>
          getPlainDisplayValue(f, row, allLibraries, allRecords, fileManifest),
        getNumericValue: (f, row) => {
          const n = Number(resolveRawValue(f, row, allLibraries, allRecords));
          return Number.isFinite(n) ? n : null;
        },
        formatAgg: (f, v) => formatNumberDisplay(v, f.options),
      }
    );
  }, [
    activeReport,
    library,
    dataFields,
    filteredSortedRows,
    scopeMode,
    hasIncomingSelection,
    scopedRecords.length,
    records.length,
    templateImages,
    allLibraries,
    allRecords,
    fileManifest,
  ]);

  // Helper: convert stored images to data:image/*;base64 URIs ONLY for downloaded self-contained HTML export
  const buildEmbeddedImagesForExport = async (): Promise<TemplateImageEntry[]> => {
    const out: TemplateImageEntry[] = [];
    for (const img of reportImages) {
      try {
        const blob = await loadAttachmentBlob(img.attachmentId);
        if (blob && ALLOWED_IMAGE_MIMES.has(blob.type.toLowerCase() || img.mime.toLowerCase())) {
          const dataUrl = await blobToDataUrl(blob);
          if (isSafeReportUrl(dataUrl, true)) {
            out.push({
              id: img.id,
              name: img.name,
              src: dataUrl,
              width: img.width,
              align: img.align,
            });
          }
        }
      } catch {
        // ignore missing blob
      }
    }
    return out;
  };

  // Trigger clean PDF print with dynamic @page orientation & clickable links
  const handlePrintPdf = () => {
    if (!activeReport) return;

    if (activeMode === 'custom') {
      const iframe = printIframeRef.current;
      if (!iframe) return;
      iframe.onload = () => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } catch {
          // fallback: ignore
        }
      };
      iframe.srcdoc = customPreviewDoc;
      return;
    }

    const styleId = 'fb-dynamic-page-style';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    const pageSize = activeReport.pageSize || 'A4';
    styleEl.textContent = `@page { size: ${pageSize} ${activeReport.orientation}; margin: 12mm; }`;
    document.body.classList.add('fb-printing-report');
    setIsPrinting(true);

    const cleanup = () => {
      document.body.classList.remove('fb-printing-report');
      setIsPrinting(false);
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.setTimeout(() => {
      window.print();
      window.setTimeout(cleanup, 1200);
    }, 120);
  };

  // Export self-contained printable HTML with clickable links & embedded storage images
  const handleExportHtml = async () => {
    if (!activeReport) return;
    const embeddedImages = await buildEmbeddedImagesForExport();

    let html = '';
    if (activeMode === 'custom') {
      html = buildCustomReportDocument(
        activeReport.customHtml || '',
        activeReport.customCss || '',
        {
          library,
          fields: dataFields,
          rows: filteredSortedRows,
          reportTitle: activeReport.title || library.name,
          reportSubtitle: activeReport.subtitle || '',
          accentColor: activeReport.accentColor,
          orientation: activeReport.orientation,
          pageSize: activeReport.pageSize || 'A4',
          scopeLabel:
            scopeMode === 'selected' && hasIncomingSelection
              ? `Selected (${scopedRecords.length})`
              : `All records (${records.length})`,
          selectedCount: hasIncomingSelection ? scopedRecords.length : records.length,
          images: embeddedImages,
          getDisplayValue: (f, row) =>
            getPlainDisplayValue(f, row, allLibraries, allRecords, fileManifest),
          getNumericValue: (f, row) => {
            const n = Number(resolveRawValue(f, row, allLibraries, allRecords));
            return Number.isFinite(n) ? n : null;
          },
          formatAgg: (f, v) => formatNumberDisplay(v, f.options),
        }
      );
    } else {
      const cellPad =
        activeReport.density === 'compact'
          ? '4px 6px'
          : activeReport.density === 'spacious'
            ? '10px 12px'
            : '7px 9px';

      const renderHtmlVal = (f: FieldDef, row: RecordRow): string => {
        const plain = getPlainDisplayValue(f, row, allLibraries, allRecords, fileManifest);
        if (!plain) return '<span style="color:#94a3b8;">—</span>';
        return textToClickableHtml(plain, f.type);
      };

      const renderPlacementImgsHtml = (placement: 'header' | 'footer') => {
        const items = reportImages.filter((i) => i.placement === placement);
        if (items.length === 0) return '';
        return items
          .map((meta) => {
            const found = embeddedImages.find((e) => e.id === meta.id);
            if (!found) return '';
            const jc =
              meta.align === 'center' ? 'center' : meta.align === 'right' ? 'flex-end' : 'flex-start';
            return `<div style="display:flex;justify-content:${jc};margin:8px 0;"><img src="${escapeHtml(found.src)}" alt="${escapeHtml(meta.name)}" style="max-width:${meta.width}px;height:auto;object-fit:contain;" /></div>`;
          })
          .join('');
      };

      const groupsHtml = groupedData
        .map((grp, gIdx) => {
          const breakCss = activeReport.pageBreakPerGroup && gIdx > 0 ? 'page-break-before:always;' : '';
          const grpHdr = grp.groupName
            ? `<div style="margin:16px 0 6px;padding:6px 10px;border-left:4px solid ${escapeHtml(activeReport.accentColor)};background:#f8fafc;font-weight:700;font-size:12px;">${escapeHtml(grp.groupName)} <span style="font-weight:400;color:#64748b;">(${grp.rows.length})</span></div>`
            : '';

          let body = '';
          if (activeReport.layout === 'tabular') {
            const thead = `<thead><tr>${activeReport.showRecordNumbers ? `<th style="padding:${cellPad};text-align:left;background:${escapeHtml(activeReport.accentColor)};color:#fff;font-size:10px;text-transform:uppercase;">#</th>` : ''}${orderedFields
              .map(
                (f) =>
                  `<th style="padding:${cellPad};text-align:left;background:${escapeHtml(activeReport.accentColor)};color:#fff;font-size:10px;text-transform:uppercase;">${escapeHtml(f.label)}</th>`
              )
              .join('')}</tr></thead>`;
            const tbody = grp.rows
              .map((row, idx) => {
                const bg = activeReport.showZebra && idx % 2 === 1 ? '#f8fafc' : '#ffffff';
                const bd = activeReport.showBorders ? 'border:1px solid #e2e8f0;' : 'border-bottom:1px solid #e2e8f0;';
                return `<tr style="background:${bg};page-break-inside:avoid;">${
                  activeReport.showRecordNumbers
                    ? `<td style="padding:${cellPad};${bd}font-family:monospace;font-size:10px;color:#64748b;">${idx + 1}</td>`
                    : ''
                }${orderedFields
                  .map((f) => `<td style="padding:${cellPad};${bd}font-size:11px;vertical-align:top;">${renderHtmlVal(f, row)}</td>`)
                  .join('')}</tr>`;
              })
              .join('');
            const tfoot =
              activeReport.showGroupFooters && grp.groupName && activeAggFields.length > 0
                ? `<tfoot><tr style="background:#f1f5f9;font-weight:700;">${
                    activeReport.showRecordNumbers ? `<td style="padding:${cellPad};border:1px solid #cbd5e1;"></td>` : ''
                  }${orderedFields
                    .map((f) => {
                      const fn = activeReport.fieldAggs[f.key] || 'none';
                      const v = fn !== 'none' ? computeAgg(grp.rows, f, fn, allLibraries, allRecords) : null;
                      return `<td style="padding:${cellPad};border:1px solid #cbd5e1;font-size:11px;">${
                        v !== null ? `${escapeHtml(aggLabel(fn))}: ${escapeHtml(v)}` : ''
                      }</td>`;
                    })
                    .join('')}</tr></tfoot>`
                : '';
            body = `<table style="width:100%;border-collapse:collapse;">${thead}<tbody>${tbody}</tbody>${tfoot}</table>`;
          } else {
            const cols = activeReport.layout === 'cards' ? 'grid-template-columns:repeat(2,minmax(0,1fr));' : 'grid-template-columns:1fr;';
            body = `<div style="display:grid;${cols}gap:10px;">${grp.rows
              .map(
                (row, idx) => `<div style="border:1px solid #cbd5e1;border-radius:8px;padding:10px 12px;page-break-inside:avoid;">
                  <div style="font-weight:700;font-size:13px;border-bottom:1px solid #e2e8f0;padding-bottom:4px;margin-bottom:6px;color:${escapeHtml(activeReport.accentColor)};">
                    ${activeReport.showRecordNumbers ? `${idx + 1}. ` : ''}${escapeHtml(summarizeRecordTitle(library, row))}
                  </div>
                  <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 12px;font-size:11px;">
                    ${orderedFields
                      .map(
                        (f) => `<div><div style="font-size:9.5px;text-transform:uppercase;color:#64748b;font-weight:600;">${escapeHtml(f.label)}</div><div>${renderHtmlVal(f, row)}</div></div>`
                      )
                      .join('')}
                  </div>
                </div>`
              )
              .join('')}</div>`;
          }

          return `<section style="${breakCss}">${grpHdr}${body}</section>`;
        })
        .join('');

      const totalsHtml =
        activeReport.showGrandTotals && activeAggFields.length > 0
          ? `<div style="margin-top:16px;padding:12px;border-radius:8px;background:#f8fafc;border:1px solid #cbd5e1;">
              <div style="font-size:10px;text-transform:uppercase;letter-spacing:.06em;color:#475569;font-weight:700;margin-bottom:6px;">Grand Totals</div>
              <div style="display:flex;flex-wrap:wrap;gap:14px;">
                ${activeAggFields
                  .map((f) => {
                    const fn = activeReport.fieldAggs[f.key];
                    const val = computeAgg(filteredSortedRows, f, fn, allLibraries, allRecords);
                    return `<div><div style="font-size:10px;color:#64748b;">${escapeHtml(f.label)} (${escapeHtml(aggLabel(fn))})</div><div style="font-size:15px;font-weight:700;color:${escapeHtml(activeReport.accentColor)};">${escapeHtml(val || '—')}</div></div>`;
                  })
                  .join('')}
              </div>
            </div>`
          : '';

      html = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(activeReport.title)}</title>
<style>@page{size:${activeReport.pageSize || 'A4'} ${activeReport.orientation};margin:12mm;}body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;margin:0;padding:24px;line-height:1.4;}a{color:#1d5ce0;text-decoration:underline;}</style>
</head><body>
${renderPlacementImgsHtml('header')}
<header style="border-bottom:3px solid ${escapeHtml(activeReport.accentColor)};padding-bottom:10px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:flex-end;gap:16px;">
  <div><h1 style="margin:0;font-size:22px;color:#0f172a;">${escapeHtml(activeReport.title)}</h1>${activeReport.subtitle ? `<p style="margin:4px 0 0;font-size:12px;color:#475569;">${escapeHtml(activeReport.subtitle)}</p>` : ''}</div>
  ${activeReport.showPrintMeta ? `<div style="text-align:right;font-size:10.5px;color:#64748b;"><div>${filteredSortedRows.length} records</div><div>${escapeHtml(new Date().toLocaleString())}</div></div>` : ''}
</header>
${groupsHtml}
${totalsHtml}
${activeReport.footerNote ? `<p style="margin-top:14px;font-size:11px;color:#334155;white-space:pre-wrap;">${textToClickableHtml(activeReport.footerNote)}</p>` : ''}
${activeReport.showSignatureBlock ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:32px;margin-top:36px;"><div><div style="border-top:1px solid #475569;padding-top:4px;font-size:10.5px;color:#475569;">${escapeHtml(activeReport.signatureLeftLabel)}</div></div><div><div style="border-top:1px solid #475569;padding-top:4px;font-size:10.5px;color:#475569;">${escapeHtml(activeReport.signatureRightLabel)}</div></div></div>` : ''}
${renderPlacementImgsHtml('footer')}
<footer style="margin-top:20px;padding-top:8px;border-top:1px solid #e2e8f0;font-size:10px;color:#64748b;display:flex;justify-content:space-between;"><span>${escapeHtml(activeReport.pageFooterText)}</span><span>${escapeHtml(library.name)}</span></footer>
</body></html>`;
    }

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeReport.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'report'}.html`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (!activeReport) return null;

  const insertAtCursor = (target: 'html' | 'css', token: string) => {
    const ref = target === 'html' ? htmlTextareaRef.current : cssTextareaRef.current;
    const current = target === 'html' ? activeReport.customHtml || '' : activeReport.customCss || '';
    if (!ref) {
      updateReport(target === 'html' ? { customHtml: `${current}${token}` } : { customCss: `${current}${token}` });
      return;
    }
    const start = ref.selectionStart ?? current.length;
    const end = ref.selectionEnd ?? current.length;
    const next = current.slice(0, start) + token + current.slice(end);
    updateReport(target === 'html' ? { customHtml: next } : { customCss: next });
    window.requestAnimationFrame(() => {
      ref.focus();
      const pos = start + token.length;
      ref.setSelectionRange(pos, pos);
    });
  };

  const addFilterCondition = () => {
    const defaultField = dataFields[0];
    if (!defaultField) return;
    const next: FilterCondition = {
      id: uid('flt'),
      fieldKey: defaultField.key,
      op: isDateLikeField(defaultField) ? 'this_month' : 'contains',
      value: '',
    };
    updateReport({ filters: [...reportFilters, next] });
  };

  const updateFilterCondition = (id: string, patch: Partial<FilterCondition>) => {
    updateReport({
      filters: reportFilters.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    });
  };

  const removeFilterCondition = (id: string) => {
    updateReport({ filters: reportFilters.filter((c) => c.id !== id) });
  };

  const cellPadCls =
    activeReport.density === 'compact'
      ? 'px-2 py-1 text-[11px]'
      : activeReport.density === 'spacious'
        ? 'px-3.5 py-2.5 text-[12.5px]'
        : 'px-2.5 py-1.5 text-[11.5px]';

  const inputCls =
    'w-full h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]';

  const renderCellNode = (field: FieldDef, row: RecordRow): React.ReactNode => {
    if (field.type === 'password') {
      return row[field.key] ? <span className="font-mono tracking-widest">••••••••</span> : <span className="text-slate-400">—</span>;
    }
    const raw = resolveRawValue(field, row, allLibraries, allRecords);
    if (raw === null || raw === undefined || raw === '') {
      return <span className="text-slate-400">—</span>;
    }
    if (isMediaAsset(raw)) {
      return <span>{getDisplayAttachmentName(raw, fileManifest)}</span>;
    }
    if (field.type === 'status') {
      const lbl = String(raw);
      const col = getStatusStageColor(field, lbl);
      return (
        <span
          style={{
            backgroundColor: `${col}18`,
            borderColor: `${col}55`,
            color: col,
          }}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10.5px] font-semibold whitespace-nowrap"
        >
          <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: col }} />
          {lbl}
        </span>
      );
    }
    if (field.type === 'url' || field.type === 'email' || field.type === 'tel') {
      return renderFieldValueForPdf(field, raw);
    }
    if (field.type === 'text' || field.type === 'textarea') {
      return <span className="whitespace-pre-wrap">{renderFieldValueForPdf(field, raw)}</span>;
    }
    const plain = getPlainDisplayValue(field, row, allLibraries, allRecords, fileManifest);
    return plain || <span className="text-slate-400">—</span>;
  };

  const renderPlacementImages = (placement: 'header' | 'footer') => {
    const items = reportImages.filter((i) => i.placement === placement && imageUrls[i.id]);
    if (items.length === 0) return null;
    return (
      <div className="space-y-2 my-2">
        {items.map((img) => (
          <div key={img.id} className={`flex ${alignJustifyClass(img.align)}`}>
            <img
              src={imageUrls[img.id]}
              alt={img.name}
              style={{ maxWidth: `${img.width}px` }}
              className="h-auto object-contain rounded"
            />
          </div>
        ))}
      </div>
    );
  };

  const renderPaperContent = () => (
    <div
      className="bg-white text-slate-900 mx-auto"
      style={{
        fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      }}
    >
      {renderPlacementImages('header')}

      {/* Report Header Band */}
      <header
        className="pb-3 mb-4 flex flex-wrap items-end justify-between gap-4"
        style={{ borderBottom: `3px solid ${activeReport.accentColor}` }}
      >
        <div className="min-w-0">
          <div
            className="text-[10px] font-bold uppercase tracking-[0.12em] mb-1"
            style={{ color: activeReport.accentColor }}
          >
            {library.name} Report
          </div>
          <h1 className="text-[22px] font-bold leading-tight text-slate-900">
            {activeReport.title || library.name}
          </h1>
          {activeReport.subtitle && (
            <p className="text-[12px] text-slate-600 mt-1">{activeReport.subtitle}</p>
          )}
        </div>
        {activeReport.showPrintMeta && (
          <div className="text-right text-[10.5px] text-slate-500 font-mono leading-relaxed shrink-0">
            <div>
              {filteredSortedRows.length} record{filteredSortedRows.length === 1 ? '' : 's'}
            </div>
            <div>{new Date().toLocaleDateString()}</div>
            <div>{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
          </div>
        )}
      </header>

      {/* KPI Summary Strip */}
      {activeReport.showKpis && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-5">
          <div
            className="rounded-lg p-2.5 border border-slate-200 bg-slate-50"
            style={{ borderTop: `2px solid ${activeReport.accentColor}` }}
          >
            <div className="text-[9.5px] font-semibold uppercase tracking-[0.06em] text-slate-500">
              Total Records
            </div>
            <div className="text-[18px] font-bold font-mono text-slate-900 mt-0.5">
              {filteredSortedRows.length}
            </div>
          </div>
          {activeAggFields.slice(0, 3).map((f) => {
            const fn = activeReport.fieldAggs[f.key];
            const val = computeAgg(filteredSortedRows, f, fn, allLibraries, allRecords);
            return (
              <div
                key={`kpi-${f.id}`}
                className="rounded-lg p-2.5 border border-slate-200 bg-slate-50"
                style={{ borderTop: `2px solid ${activeReport.accentColor}` }}
              >
                <div className="text-[9.5px] font-semibold uppercase tracking-[0.06em] text-slate-500 truncate">
                  {f.label} ({aggLabel(fn)})
                </div>
                <div
                  className="text-[16px] font-bold font-mono mt-0.5 truncate"
                  style={{ color: activeReport.accentColor }}
                >
                  {val ?? '—'}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Groups & Detail Bands */}
      {filteredSortedRows.length === 0 ? (
        <div className="py-12 text-center text-[13px] text-slate-500 border border-dashed border-slate-300 rounded-lg">
          No records match this report&apos;s filter.
        </div>
      ) : (
        <div className="space-y-5">
          {groupedData.map((grp, gIdx) => (
            <section
              key={`grp-${gIdx}-${grp.groupName}`}
              style={
                activeReport.pageBreakPerGroup && gIdx > 0
                  ? { breakBefore: 'page', pageBreakBefore: 'always' }
                  : undefined
              }
            >
              {grp.groupName && (
                <div
                  className="px-3 py-1.5 mb-2 rounded-r-md bg-slate-100 flex items-center justify-between"
                  style={{ borderLeft: `4px solid ${activeReport.accentColor}` }}
                >
                  <span className="text-[12px] font-bold text-slate-900">{grp.groupName}</span>
                  <span className="text-[10.5px] font-mono text-slate-500">
                    {grp.rows.length} {grp.rows.length === 1 ? 'record' : 'records'}
                  </span>
                </div>
              )}

              {activeReport.layout === 'tabular' ? (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr style={{ backgroundColor: activeReport.accentColor }}>
                        {activeReport.showRecordNumbers && (
                          <th className={`${cellPadCls} text-left text-white font-semibold uppercase tracking-wide text-[9.5px] w-8`}>
                            #
                          </th>
                        )}
                        {orderedFields.map((f) => (
                          <th
                            key={`th-${f.id}`}
                            className={`${cellPadCls} text-left text-white font-semibold uppercase tracking-wide text-[9.5px]`}
                          >
                            {f.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {grp.rows.map((row, idx) => (
                        <tr
                          key={row.__id}
                          style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}
                          className={
                            activeReport.showZebra && idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'
                          }
                        >
                          {activeReport.showRecordNumbers && (
                            <td
                              className={`${cellPadCls} font-mono text-slate-400 align-top ${
                                activeReport.showBorders
                                  ? 'border border-slate-200'
                                  : 'border-b border-slate-200'
                              }`}
                            >
                              {idx + 1}
                            </td>
                          )}
                          {orderedFields.map((f) => (
                            <td
                              key={`td-${row.__id}-${f.id}`}
                              className={`${cellPadCls} text-slate-800 align-top ${
                                activeReport.showBorders
                                  ? 'border border-slate-200'
                                  : 'border-b border-slate-200'
                              }`}
                            >
                              {renderCellNode(f, row)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                    {activeReport.showGroupFooters && grp.groupName && activeAggFields.length > 0 && (
                      <tfoot>
                        <tr className="bg-slate-100 font-semibold text-slate-900">
                          {activeReport.showRecordNumbers && (
                            <td className={`${cellPadCls} border border-slate-300`} />
                          )}
                          {orderedFields.map((f) => {
                            const fn = activeReport.fieldAggs[f.key] || 'none';
                            const val =
                              fn !== 'none'
                                ? computeAgg(grp.rows, f, fn, allLibraries, allRecords)
                                : null;
                            return (
                              <td
                                key={`tf-${f.id}`}
                                className={`${cellPadCls} border border-slate-300 font-mono text-[10.5px]`}
                              >
                                {val !== null ? `${aggLabel(fn)}: ${val}` : ''}
                              </td>
                            );
                          })}
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              ) : (
                <div
                  className={
                    activeReport.layout === 'cards'
                      ? 'grid grid-cols-1 sm:grid-cols-2 gap-3'
                      : 'space-y-3'
                  }
                >
                  {grp.rows.map((row, idx) => (
                    <div
                      key={row.__id}
                      style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}
                      className="rounded-lg border border-slate-300 p-3 bg-white"
                    >
                      <div
                        className="text-[13px] font-bold pb-1.5 mb-2 border-b border-slate-200 flex items-center justify-between gap-2"
                        style={{ color: activeReport.accentColor }}
                      >
                        <span className="truncate">
                          {activeReport.showRecordNumbers ? `${idx + 1}. ` : ''}
                          {summarizeRecordTitle(library, row)}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[11px]">
                        {orderedFields.map((f) => (
                          <div
                            key={`cf-${row.__id}-${f.id}`}
                            className={f.type === 'textarea' || f.type === 'list' ? 'col-span-2' : ''}
                          >
                            <div className="text-[9px] font-bold uppercase tracking-[0.06em] text-slate-500">
                              {f.label}
                            </div>
                            <div className="text-slate-900 mt-0.5 break-words">
                              {renderCellNode(f, row)}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      {/* Report Footer Band: Grand Totals */}
      {activeReport.showGrandTotals && activeAggFields.length > 0 && filteredSortedRows.length > 0 && (
        <div
          className="mt-5 p-3.5 rounded-lg bg-slate-50 border border-slate-300"
          style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}
        >
          <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-600 mb-2">
            Report Grand Totals
          </div>
          <div className="flex flex-wrap gap-x-8 gap-y-2">
            {activeAggFields.map((f) => {
              const fn = activeReport.fieldAggs[f.key];
              const val = computeAgg(filteredSortedRows, f, fn, allLibraries, allRecords);
              return (
                <div key={`gt-${f.id}`}>
                  <div className="text-[10px] text-slate-500">
                    {f.label} ({aggLabel(fn)})
                  </div>
                  <div
                    className="text-[16px] font-bold font-mono"
                    style={{ color: activeReport.accentColor }}
                  >
                    {val ?? '—'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Optional Footer Note */}
      {activeReport.footerNote && (
        <div className="mt-4 text-[11px] text-slate-700 whitespace-pre-wrap leading-relaxed">
          {renderFieldValueForPdf(
            { id: 'note', key: 'note', label: 'Note', type: 'textarea' },
            activeReport.footerNote
          )}
        </div>
      )}

      {/* Signature Block */}
      {activeReport.showSignatureBlock && (
        <div
          className="grid grid-cols-2 gap-10 mt-10 pt-2"
          style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}
        >
          <div>
            <div className="border-t border-slate-500 pt-1.5 text-[10.5px] text-slate-600">
              {activeReport.signatureLeftLabel}
            </div>
          </div>
          <div>
            <div className="border-t border-slate-500 pt-1.5 text-[10.5px] text-slate-600">
              {activeReport.signatureRightLabel}
            </div>
          </div>
        </div>
      )}

      {renderPlacementImages('footer')}

      {/* Page Footer Band */}
      <footer className="mt-6 pt-2 border-t border-slate-200 flex items-center justify-between text-[9.5px] text-slate-500">
        <span>{activeReport.pageFooterText}</span>
        <span className="font-mono">{library.name}</span>
      </footer>
    </div>
  );

  // Shared UI: Filter builder & Sort controls
  const renderFilterSection = () => (
    <div className="space-y-2.5">
      <div>
        <label className="block text-[10.5px] font-medium text-[var(--text-muted)] mb-1">
          Quick search filter
        </label>
        <input
          type="search"
          value={activeReport.searchQuery}
          onChange={(e) => updateReport({ searchQuery: e.target.value })}
          placeholder="Search records inside report..."
          className={inputCls}
        />
      </div>

      <div className="pt-1 border-t border-[var(--border-subtle)] space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)] inline-flex items-center gap-1">
            <Filter className="w-3 h-3" /> Filter Rules ({reportFilters.length})
          </span>
          <div className="flex items-center gap-2">
            {reportFilters.length > 0 && (
              <button
                type="button"
                onClick={() => updateReport({ filters: [] })}
                className="text-[10.5px] text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={addFilterCondition}
              className="text-[10.5px] font-semibold text-[var(--accent)] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
            >
              <Plus className="w-3 h-3" /> Add rule
            </button>
          </div>
        </div>

        {reportFilters.length === 0 ? (
          <p className="text-[11px] text-[var(--text-faint)]">
            No filter rules yet. Click &quot;Add rule&quot; to narrow the records shown in this report.
          </p>
        ) : (
          <div className="space-y-2">
            {reportFilters.map((cond) => {
              const condField = dataFields.find((f) => f.key === cond.fieldKey);
              const isDate = isDateLikeField(condField);
              const needsVal = !NO_VALUE_OPS.has(cond.op);
              return (
                <div
                  key={cond.id}
                  className="p-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 space-y-1.5"
                >
                  <div className="flex items-center gap-1">
                    <select
                      value={cond.fieldKey}
                      onChange={(e) => {
                        const nf = dataFields.find((f) => f.key === e.target.value);
                        updateFilterCondition(cond.id, {
                          fieldKey: e.target.value,
                          op: isDateLikeField(nf) ? 'this_month' : 'contains',
                          value: '',
                        });
                      }}
                      className="flex-1 h-7 px-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] text-[11px] min-w-0"
                    >
                      {dataFields.map((f) => (
                        <option key={f.id} value={f.key}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => removeFilterCondition(cond.id)}
                      className="p-1 text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                      title="Remove filter"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <select
                    value={cond.op}
                    onChange={(e) =>
                      updateFilterCondition(cond.id, { op: e.target.value as FilterCondition['op'] })
                    }
                    className="w-full h-7 px-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] text-[11px]"
                  >
                    {isDate ? (
                      <>
                        {DATE_FILTER_PRESETS.map((p) => (
                          <option key={p.op} value={p.op}>
                            {p.label}
                          </option>
                        ))}
                        <option value="on_or_after">On or after date</option>
                        <option value="on_or_before">On or before date</option>
                        <option value="is_empty">Is empty</option>
                        <option value="is_not_empty">Is not empty</option>
                      </>
                    ) : (
                      <>
                        <option value="contains">Contains</option>
                        <option value="not_contains">Does not contain</option>
                        <option value="eq">Equals</option>
                        <option value="neq">Not equal to</option>
                        <option value="gt">Greater than</option>
                        <option value="lt">Less than</option>
                        <option value="is_empty">Is empty</option>
                        <option value="is_not_empty">Is not empty</option>
                      </>
                    )}
                  </select>
                  {needsVal && (
                    <input
                      type={isDate ? 'date' : 'text'}
                      value={cond.value}
                      onChange={(e) => updateFilterCondition(cond.id, { value: e.target.value })}
                      placeholder="Value..."
                      className="w-full h-7 px-2 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] text-[11px]"
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-[var(--border-subtle)]">
        <div className="col-span-2">
          <label className="block text-[10.5px] font-medium text-[var(--text-muted)] mb-1">
            Sort by
          </label>
          <select
            value={activeReport.sortKey}
            onChange={(e) => updateReport({ sortKey: e.target.value })}
            className={inputCls}
          >
            <option value="">Default order</option>
            {dataFields.map((f) => (
              <option key={f.id} value={f.key}>
                {f.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[10.5px] font-medium text-[var(--text-muted)] mb-1">
            Dir
          </label>
          <select
            value={activeReport.sortDir}
            onChange={(e) => updateReport({ sortDir: e.target.value as 'asc' | 'desc' })}
            className={inputCls}
          >
            <option value="asc">Asc</option>
            <option value="desc">Desc</option>
          </select>
        </div>
      </div>
    </div>
  );

  // Shared UI: Images from device storage or existing library records
  const renderImagesManager = () => (
    <div className="space-y-2.5">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp,image/avif,image/bmp"
        onChange={handleUploadImage}
        className="hidden"
      />
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex-1 h-8 px-2.5 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)] text-[11.5px] font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[var(--accent-soft)]/80 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" /> Add from storage
        </button>
        {libraryRecordImages.length > 0 && (
          <button
            type="button"
            onClick={() => setShowRecordImagePicker((v) => !v)}
            className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[11.5px] text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer"
          >
            <ImageIcon className="w-3.5 h-3.5" /> From records
          </button>
        )}
      </div>

      {showRecordImagePicker && libraryRecordImages.length > 0 && (
        <div className="p-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] space-y-1.5 max-h-40 overflow-y-auto">
          <div className="text-[10.5px] font-semibold text-[var(--text-muted)]">
            Pick image from library records
          </div>
          {libraryRecordImages.map((item) => (
            <button
              key={item.attachmentId}
              type="button"
              onClick={() => handleAddRecordImage(item)}
              className="w-full text-left px-2 py-1 rounded hover:bg-[var(--bg-hover)] text-[11.5px] text-[var(--text-primary)] truncate cursor-pointer"
            >
              {item.name}
            </button>
          ))}
        </div>
      )}

      {imageNotice && (
        <div className="text-[11px] text-[var(--text-secondary)] bg-[var(--bg-subtle)] border border-[var(--border-subtle)] rounded-md px-2 py-1.5 flex items-center justify-between gap-2">
          <span className="truncate">{imageNotice}</span>
          <button
            type="button"
            onClick={() => setImageNotice(null)}
            className="text-[var(--text-faint)] hover:text-[var(--text-primary)] shrink-0 cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {reportImages.length === 0 ? (
        <p className="text-[11px] text-[var(--text-faint)]">
          Add a logo, banner, stamp, or photo from device storage (saved locally as binary blobs).
          {activeMode === 'custom' && ' Reference them in HTML with {{@logo}} or {{@image:1}}.'}
        </p>
      ) : (
        <div className="space-y-2">
          {reportImages.map((img, idx) => (
            <div
              key={img.id}
              className="p-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 space-y-2"
            >
              <div className="flex items-center gap-2">
                {imageUrls[img.id] ? (
                  <img
                    src={imageUrls[img.id]}
                    alt={img.name}
                    className="w-9 h-9 object-contain rounded border border-[var(--border-default)] bg-white shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded border border-[var(--border-default)] bg-white flex items-center justify-center text-[var(--text-faint)] shrink-0">
                    <ImageIcon className="w-4 h-4" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-[11.5px] font-medium text-[var(--text-primary)] truncate">
                    {img.name}
                  </div>
                  <div className="text-[10px] font-mono text-[var(--accent)]">
                    {idx === 0 ? '{{@logo}} · ' : ''}{`{{@image:${idx + 1}}}`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => removeImageAsset(img.id)}
                  className="p-1 text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                  title="Remove image"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-[10.5px]">
                <select
                  value={img.placement}
                  onChange={(e) =>
                    updateImageAsset(img.id, { placement: e.target.value as 'header' | 'footer' })
                  }
                  className="h-7 px-1 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]"
                  title="Placement in visual report"
                >
                  <option value="header">Header</option>
                  <option value="footer">Footer</option>
                </select>
                <select
                  value={img.align}
                  onChange={(e) =>
                    updateImageAsset(img.id, { align: e.target.value as 'left' | 'center' | 'right' })
                  }
                  className="h-7 px-1 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]"
                  title="Alignment"
                >
                  <option value="left">Left</option>
                  <option value="center">Center</option>
                  <option value="right">Right</option>
                </select>
                <input
                  type="number"
                  min={32}
                  max={900}
                  step={10}
                  value={img.width}
                  onChange={(e) =>
                    updateImageAsset(img.id, {
                      width: Math.max(32, Math.min(900, Number(e.target.value) || 180)),
                    })
                  }
                  className="h-7 px-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] font-mono"
                  title="Max width in px"
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const toggleField = (key: string) => {
    const exists = activeReport.selectedFieldKeys.includes(key);
    const next = exists
      ? activeReport.selectedFieldKeys.filter((k) => k !== key)
      : [...activeReport.selectedFieldKeys, key];
    updateReport({ selectedFieldKeys: next });
  };

  const moveField = (key: string, delta: -1 | 1) => {
    const list = [...activeReport.selectedFieldKeys];
    const idx = list.indexOf(key);
    if (idx < 0) return;
    const target = idx + delta;
    if (target < 0 || target >= list.length) return;
    [list[idx], list[target]] = [list[target], list[idx]];
    updateReport({ selectedFieldKeys: list });
  };

  const builtinTokens = [
    '{{@Date}}',
    '{{@Time}}',
    '{{@DateTime}}',
    '{{@libraryName}}',
    '{{@libraryDescription}}',
    '{{@reportTitle}}',
    '{{@recordCount}}',
    '{{@selectedCount}}',
    '{{@scope}}',
    '{{@rowNumber}}',
    '{{@logo}}',
    '{{@images}}',
    '{{#rows}}\n  \n{{/rows}}',
  ];

  const numericFields = dataFields.filter(isNumericField);

  return (
    <div className="flex flex-col h-full min-h-0 bg-[var(--bg-canvas)] min-w-0">
      {/* Top Toolbar */}
      <div className="px-3 sm:px-5 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-nowrap overflow-x-auto items-center gap-2 shrink-0 min-w-0">
        <button
          type="button"
          onClick={() => setSidebarOpen((o) => !o)}
          className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
          title={sidebarOpen ? 'Hide report designer' : 'Show report designer'}
        >
          {sidebarOpen ? (
            <PanelLeftClose className="w-3.5 h-3.5" />
          ) : (
            <PanelLeftOpen className="w-3.5 h-3.5" />
          )}
          <span className="hidden sm:inline">Designer</span>
        </button>

        {/* Mode Switch: Visual vs Custom HTML/CSS */}
        <div className="inline-flex rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-0.5 text-[11.5px] font-semibold shrink-0 whitespace-nowrap">
          <button
            type="button"
            onClick={() => updateReport({ mode: 'visual' })}
            className={`px-2.5 h-7 rounded-md inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
              activeMode === 'visual'
                ? 'bg-[var(--bg-surface)] text-[var(--accent)] shadow-sm'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" /> Visual
          </button>
          <button
            type="button"
            onClick={() => updateReport({ mode: 'custom' })}
            className={`px-2.5 h-7 rounded-md inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
              activeMode === 'custom'
                ? 'bg-[var(--bg-surface)] text-[var(--accent)] shadow-sm'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" /> HTML/CSS
          </button>
        </div>

        <select
          value={activeReport.id}
          onChange={(e) => setActiveReportId(e.target.value)}
          aria-label="Select saved report"
          className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12.5px] font-medium text-[var(--text-primary)] max-w-[190px] shrink-0"
        >
          {reports.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={handleNewReport}
          className="h-8 px-2 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
          title="New report template"
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden md:inline">New</span>
        </button>
        <button
          type="button"
          onClick={handleDuplicateReport}
          className="h-8 w-8 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] flex items-center justify-center cursor-pointer shrink-0"
          title="Duplicate report"
        >
          <Copy className="w-3.5 h-3.5" />
        </button>
        {reports.length > 1 && (
          <button
            type="button"
            onClick={handleDeleteReport}
            className="h-8 w-8 rounded-lg border border-[var(--border-default)] hover:bg-[var(--danger-soft)] text-[var(--text-secondary)] hover:text-[var(--danger)] flex items-center justify-center cursor-pointer shrink-0"
            title="Delete report"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}

        <div className="ml-auto flex items-center gap-1.5 shrink-0">
          {onOpenComments && (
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
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Chat</span>
              {(commentCount ?? 0) > 0 && (
                <span className="font-mono text-[11px] tabular-nums">{commentCount}</span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (shareMenuPos) {
                setShareMenuPos(null);
                return;
              }
              const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
              setShareMenuPos({
                x: Math.max(8, Math.min(window.innerWidth - 224, rect.right - 216)),
                y: Math.min(window.innerHeight - 240, rect.bottom + 6),
              });
            }}
            className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            title="Share report summary, CSV, or send to Shared Chat / AI Assistant"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{shareCopiedNote ? 'Copied!' : 'Share'}</span>
            <ChevronDown className="w-3 h-3 opacity-70" />
          </button>
          <button
            type="button"
            onClick={() => setPublicModalMode('report')}
            className="h-8 px-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-[12px] font-medium text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            title="Publish read-only public report with shareable link & QR code"
          >
            <Globe className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Public Report</span>
          </button>
          {library.isPortfolio && (
            <button
              type="button"
              onClick={() => setPublicModalMode('portal')}
              className="h-8 px-2.5 rounded-lg border border-violet-500/40 bg-violet-500/10 hover:bg-violet-500/20 text-[12px] font-medium text-violet-700 dark:text-violet-300 inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
              title="Publish credential-gated portfolio portal"
            >
              <Lock className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Portal</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setGmailMergeOpen(true)}
            className="h-8 px-2.5 rounded-lg border border-blue-500/40 bg-blue-500/10 hover:bg-blue-500/20 text-[12px] font-medium text-blue-700 dark:text-blue-300 inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            title="Send template-populated merge emails via your Gmail account"
          >
            <Mail className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Gmail Merge</span>
          </button>
          <button
            type="button"
            onClick={handleExportHtml}
            className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            title="Export self-contained HTML report with clickable links and embedded images"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">HTML</span>
          </button>
          <button
            type="button"
            onClick={handlePrintPdf}
            className="h-8 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            title="Print or Save as PDF with clickable links"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      {shareMenuPos && activeReport && (() => {
        const reportCols =
          orderedFields.length > 0 ? orderedFields : dataFields.slice(0, 6);
        const buildReportTextSummary = () => {
          const title = activeReport.title || library.name;
          const lines: string[] = [
            `Report: ${title} (${library.name})`,
            `Records: ${filteredSortedRows.length} · Page: ${activeReport.pageSize || 'A4'} ${activeReport.orientation}`,
            '',
          ];
          const header = reportCols.map((f) => f.label).join(' | ');
          lines.push(`| ${header} |`);
          lines.push(`| ${reportCols.map(() => '---').join(' | ')} |`);
          filteredSortedRows.slice(0, 25).forEach((row) => {
            const vals = reportCols.map((f) =>
              getPlainDisplayValue(f, row, allLibraries, allRecords, fileManifest).replace(/\|/g, '\\|').replace(/\n/g, ' ')
            );
            lines.push(`| ${vals.join(' | ')} |`);
          });
          if (filteredSortedRows.length > 25) {
            lines.push(`…and ${filteredSortedRows.length - 25} more row(s).`);
          }
          return lines.join('\n');
        };
        const buildReportCsv = () => {
          const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
          const header = reportCols.map((f) => esc(f.label)).join(',');
          const rowsCsv = filteredSortedRows.map((row) =>
            reportCols
              .map((f) => esc(getPlainDisplayValue(f, row, allLibraries, allRecords, fileManifest)))
              .join(',')
          );
          return [header, ...rowsCsv].join('\n');
        };
        return createPortal(
          <div
            style={{ left: shareMenuPos.x, top: shareMenuPos.y }}
            onClick={(e) => e.stopPropagation()}
            className="fixed z-[90] w-56 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xl py-1 text-[12px]"
          >
            {onSendToSharedChat && (
              <button
                type="button"
                onClick={() => {
                  onSendToSharedChat(buildReportTextSummary(), activeReport.title || library.name);
                  setShareMenuPos(null);
                }}
                className="w-full px-3 py-2 text-left hover:bg-[var(--accent-soft)] text-[var(--accent)] font-medium flex items-center gap-2 cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5 shrink-0" /> Send to Shared Chat
              </button>
            )}
            {onSendToAiAssistant && (
              <button
                type="button"
                onClick={() => {
                  onSendToAiAssistant(
                    `Please analyze this report and summarize the key insights:\n\n${buildReportTextSummary()}`,
                    activeReport.title || library.name
                  );
                  setShareMenuPos(null);
                }}
                className="w-full px-3 py-2 text-left hover:bg-[var(--accent-soft)] text-[var(--accent)] font-medium flex items-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" /> Ask AI Assistant
              </button>
            )}
            {(onSendToSharedChat || onSendToAiAssistant) && (
              <div className="my-1 border-t border-[var(--border-subtle)]" />
            )}
            <button
              type="button"
              onClick={() => {
                const csv = buildReportCsv();
                const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${(activeReport.title || library.name).toLowerCase().replace(/\s+/g, '_')}.csv`;
                a.click();
                URL.revokeObjectURL(url);
                setShareMenuPos(null);
              }}
              className="w-full px-3 py-2 text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] flex items-center gap-2 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" /> Export CSV
            </button>
            <button
              type="button"
              onClick={async () => {
                const txt = buildReportTextSummary();
                try {
                  await navigator.clipboard.writeText(txt);
                  setShareCopiedNote(true);
                  window.setTimeout(() => setShareCopiedNote(false), 1800);
                } catch {
                  // ignore
                }
                setShareMenuPos(null);
              }}
              className="w-full px-3 py-2 text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] flex items-center gap-2 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5 shrink-0" /> Copy Report Summary
            </button>
            {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.share({
                      title: `${activeReport.title || library.name} — Report`,
                      text: buildReportTextSummary(),
                    });
                  } catch {
                    // user dismissed
                  }
                  setShareMenuPos(null);
                }}
                className="w-full px-3 py-2 text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] flex items-center gap-2 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5 shrink-0" /> Share via device…
              </button>
            )}
          </div>,
          document.body
        );
      })()}

      {/* Connected Selection Scope Banner */}
      {hasIncomingSelection && (
        <div className="px-3 sm:px-4 py-2 bg-[var(--accent-soft)] border-b border-[var(--accent)]/25 flex flex-nowrap overflow-x-auto items-center justify-between gap-2 text-[12px] shrink-0 min-w-0">
          <div className="flex items-center gap-2 text-[var(--accent)] font-medium shrink-0 whitespace-nowrap">
            <span>
              {scopeMode === 'selected'
                ? `Using ${scopedRecords.length} selected record${scopedRecords.length === 1 ? '' : 's'} from ${library.name}`
                : `Showing all ${records.length} records (${selectedRecordIds?.length || 0} selected in library)`}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setScopeMode('selected')}
              className={`h-7 px-2.5 rounded-md text-[11.5px] font-semibold border cursor-pointer shrink-0 whitespace-nowrap ${
                scopeMode === 'selected'
                  ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                  : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-default)]'
              }`}
            >
              Selected ({selectedRecordIds?.length || 0})
            </button>
            <button
              type="button"
              onClick={() => setScopeMode('all')}
              className={`h-7 px-2.5 rounded-md text-[11.5px] font-semibold border cursor-pointer shrink-0 whitespace-nowrap ${
                scopeMode === 'all'
                  ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                  : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-default)]'
              }`}
            >
              All ({records.length})
            </button>
            {onClearSelectedRecords && (
              <button
                type="button"
                onClick={() => {
                  setScopeMode('all');
                  onClearSelectedRecords();
                }}
                className="h-7 px-2 rounded-md text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1 cursor-pointer"
                title="Disconnect selection"
              >
                <X className="w-3.5 h-3.5" /> Clear
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Split: Designer + Preview */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {sidebarOpen && (
          <aside
            className={`w-full ${
              activeMode === 'custom' ? 'lg:w-[400px]' : 'lg:w-[320px]'
            } max-h-[48vh] lg:max-h-none shrink-0 border-b lg:border-b-0 lg:border-r border-[var(--border-default)] bg-[var(--bg-surface)] flex flex-col overflow-hidden`}
          >
            {activeMode === 'visual' ? (
              <>
                <div className="grid grid-cols-4 border-b border-[var(--border-subtle)] text-[11px] font-semibold shrink-0">
                  {([
                    { id: 'layout', label: 'Layout' },
                    { id: 'fields', label: 'Fields' },
                    { id: 'data', label: `Filter${reportFilters.length ? ` (${reportFilters.length})` : ''}` },
                    { id: 'footer', label: 'Footer' },
                  ] as const).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setDesignerTab(t.id)}
                      className={`py-2.5 border-b-2 transition-colors cursor-pointer ${
                        designerTab === t.id
                          ? 'border-[var(--accent)] text-[var(--accent)] bg-[var(--accent-soft)]/50'
                          : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-[12px]">
                  {designerTab === 'layout' && (
                    <>
                      <div>
                        <label className="block text-[10.5px] font-medium text-[var(--text-muted)] mb-1">
                          Saved template name
                        </label>
                        <input
                          type="text"
                          value={activeReport.name}
                          onChange={(e) => updateReport({ name: e.target.value })}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-medium text-[var(--text-muted)] mb-1">
                          Report Header Title
                        </label>
                        <input
                          type="text"
                          value={activeReport.title}
                          onChange={(e) => updateReport({ title: e.target.value })}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-medium text-[var(--text-muted)] mb-1">
                          Subtitle
                        </label>
                        <input
                          type="text"
                          value={activeReport.subtitle}
                          onChange={(e) => updateReport({ subtitle: e.target.value })}
                          placeholder="Optional description"
                          className={inputCls}
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10.5px] font-medium text-[var(--text-muted)] mb-1">
                            Detail Band
                          </label>
                          <select
                            value={activeReport.layout}
                            onChange={(e) =>
                              updateReport({ layout: e.target.value as ReportLayoutMode })
                            }
                            className={inputCls}
                          >
                            <option value="tabular">Tabular table</option>
                            <option value="columnar">Columnar form</option>
                            <option value="cards">Cards / labels</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10.5px] font-medium text-[var(--text-muted)] mb-1">
                            Orientation
                          </label>
                          <select
                            value={activeReport.orientation}
                            onChange={(e) =>
                              updateReport({
                                orientation: e.target.value as 'portrait' | 'landscape',
                              })
                            }
                            className={inputCls}
                          >
                            <option value="portrait">Portrait</option>
                            <option value="landscape">Landscape</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10.5px] font-medium text-[var(--text-muted)] mb-1">
                          Page size (PDF / Print)
                        </label>
                        <select
                          value={activeReport.pageSize || 'A4'}
                          onChange={(e) =>
                            updateReport({
                              pageSize: e.target.value as ReportPageSize,
                            })
                          }
                          className={inputCls}
                        >
                          {REPORT_PAGE_SIZES.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10.5px] font-medium text-[var(--text-muted)] mb-1">
                            Density
                          </label>
                          <select
                            value={activeReport.density}
                            onChange={(e) =>
                              updateReport({
                                density: e.target.value as 'compact' | 'normal' | 'spacious',
                              })
                            }
                            className={inputCls}
                          >
                            <option value="compact">Compact</option>
                            <option value="normal">Normal</option>
                            <option value="spacious">Spacious</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10.5px] font-medium text-[var(--text-muted)] mb-1">
                            Accent color
                          </label>
                          <input
                            type="color"
                            value={activeReport.accentColor}
                            onChange={(e) => updateReport({ accentColor: e.target.value })}
                            className="w-full h-8 rounded-lg border border-[var(--border-default)] bg-transparent cursor-pointer"
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)] text-[var(--text-secondary)]">
                        {(
                          [
                            ['showKpis', 'Show header KPI summary'],
                            ['showPrintMeta', 'Show record count & date'],
                            ['showRecordNumbers', 'Show row numbers (#)'],
                            ['showZebra', 'Alternating row striping'],
                            ['showBorders', 'Show table cell borders'],
                          ] as const
                        ).map(([key, label]) => (
                          <label key={key} className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={activeReport[key]}
                              onChange={(e) => updateReport({ [key]: e.target.checked })}
                              className="accent-[var(--accent)]"
                            />
                            <span>{label}</span>
                          </label>
                        ))}
                      </div>

                      <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                        <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                          Images from Storage
                        </div>
                        {renderImagesManager()}
                      </div>
                    </>
                  )}

                  {designerTab === 'fields' && (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                        <span>Selected columns ({activeReport.selectedFieldKeys.length})</span>
                        <button
                          type="button"
                          onClick={() =>
                            updateReport({
                              selectedFieldKeys:
                                activeReport.selectedFieldKeys.length === dataFields.length
                                  ? []
                                  : dataFields.filter((f) => f.type !== 'password').map((f) => f.key),
                            })
                          }
                          className="text-[var(--accent)] hover:underline cursor-pointer"
                        >
                          {activeReport.selectedFieldKeys.length === dataFields.length
                            ? 'Clear'
                            : 'Select all'}
                        </button>
                      </div>

                      {activeReport.selectedFieldKeys.length > 0 && (
                        <div className="space-y-1">
                          {activeReport.selectedFieldKeys.map((key, idx) => {
                            const f = dataFields.find((x) => x.key === key);
                            if (!f) return null;
                            return (
                              <div
                                key={`sel-${key}`}
                                className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)]"
                              >
                                <span className="truncate flex-1 text-[12px] text-[var(--text-primary)]">
                                  {f.label}
                                </span>
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => moveField(key, -1)}
                                  className="p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === activeReport.selectedFieldKeys.length - 1}
                                  onClick={() => moveField(key, 1)}
                                  className="p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => toggleField(key)}
                                  className="p-0.5 text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1">
                        <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)] mb-1">
                          Add / Remove Fields
                        </div>
                        {dataFields.map((f) => {
                          const on = activeReport.selectedFieldKeys.includes(f.key);
                          return (
                            <label
                              key={f.id}
                              className="flex items-center gap-2 py-0.5 text-[12px] text-[var(--text-secondary)] cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={on}
                                onChange={() => toggleField(f.key)}
                                className="accent-[var(--accent)]"
                              />
                              <span className="truncate flex-1">{f.label}</span>
                              <span className="text-[10px] font-mono text-[var(--text-faint)]">
                                {f.type}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {designerTab === 'data' && (
                    <div className="space-y-3">
                      {renderFilterSection()}

                      <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                        <div>
                          <label className="block text-[10.5px] font-medium text-[var(--text-muted)] mb-1">
                            Group By (Group Header Band)
                          </label>
                          <select
                            value={activeReport.groupByKey}
                            onChange={(e) => updateReport({ groupByKey: e.target.value })}
                            className={inputCls}
                          >
                            <option value="">— No grouping —</option>
                            {dataFields.map((f) => (
                              <option key={f.id} value={f.key}>
                                {f.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        {activeReport.groupByKey && (
                          <>
                            <label className="flex items-center gap-2 text-[var(--text-secondary)] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={activeReport.pageBreakPerGroup}
                                onChange={(e) => updateReport({ pageBreakPerGroup: e.target.checked })}
                                className="accent-[var(--accent)]"
                              />
                              <span>Start each group on a new page</span>
                            </label>
                            <label className="flex items-center gap-2 text-[var(--text-secondary)] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={activeReport.showGroupFooters}
                                onChange={(e) => updateReport({ showGroupFooters: e.target.checked })}
                                className="accent-[var(--accent)]"
                              />
                              <span>Show Group Footer subtotals</span>
                            </label>
                          </>
                        )}
                      </div>

                      <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                        <label className="flex items-center gap-2 text-[var(--text-secondary)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={activeReport.showGrandTotals}
                            onChange={(e) => updateReport({ showGrandTotals: e.target.checked })}
                            className="accent-[var(--accent)]"
                          />
                          <span>Show Report Grand Totals</span>
                        </label>
                        <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                          Field Totals / Summary Functions
                        </div>
                        <div className="space-y-1.5">
                          {orderedFields.map((f) => (
                            <div key={`agg-${f.id}`} className="flex items-center gap-2">
                              <span className="truncate flex-1 text-[11.5px] text-[var(--text-secondary)]">
                                {f.label}
                              </span>
                              <select
                                value={activeReport.fieldAggs[f.key] || 'none'}
                                onChange={(e) =>
                                  updateReport({
                                    fieldAggs: {
                                      ...activeReport.fieldAggs,
                                      [f.key]: e.target.value as ReportAggFn,
                                    },
                                  })
                                }
                                className="h-7 px-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] text-[11px]"
                              >
                                <option value="none">None</option>
                                <option value="count">Count</option>
                                {isNumericField(f) && (
                                  <>
                                    <option value="sum">Sum</option>
                                    <option value="avg">Avg</option>
                                    <option value="min">Min</option>
                                    <option value="max">Max</option>
                                  </>
                                )}
                              </select>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {designerTab === 'footer' && (
                    <div className="space-y-3">
                      <div>
                        <label className="block text-[10.5px] font-medium text-[var(--text-muted)] mb-1">
                          Report Footer Note (links stay clickable in PDF)
                        </label>
                        <textarea
                          rows={3}
                          value={activeReport.footerNote}
                          onChange={(e) => updateReport({ footerNote: e.target.value })}
                          placeholder="Add summary notes, terms, or clickable URLs..."
                          className="w-full px-2.5 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-medium text-[var(--text-muted)] mb-1">
                          Page Footer Text
                        </label>
                        <input
                          type="text"
                          value={activeReport.pageFooterText}
                          onChange={(e) => updateReport({ pageFooterText: e.target.value })}
                          className={inputCls}
                        />
                      </div>
                      <label className="flex items-center gap-2 text-[var(--text-secondary)] cursor-pointer pt-1">
                        <input
                          type="checkbox"
                          checked={activeReport.showSignatureBlock}
                          onChange={(e) => updateReport({ showSignatureBlock: e.target.checked })}
                          className="accent-[var(--accent)]"
                        />
                        <span>Include signature / approval lines</span>
                      </label>
                      {activeReport.showSignatureBlock && (
                        <div className="space-y-2">
                          <input
                            type="text"
                            value={activeReport.signatureLeftLabel}
                            onChange={(e) => updateReport({ signatureLeftLabel: e.target.value })}
                            placeholder="Left signature label"
                            className={inputCls}
                          />
                          <input
                            type="text"
                            value={activeReport.signatureRightLabel}
                            onChange={(e) => updateReport({ signatureRightLabel: e.target.value })}
                            placeholder="Right signature label"
                            className={inputCls}
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            ) : (
              /* Custom HTML/CSS Mode Sidebar */
              <>
                <div className="grid grid-cols-4 border-b border-[var(--border-subtle)] text-[11px] font-semibold shrink-0">
                  {([
                    { id: 'html', label: 'HTML' },
                    { id: 'css', label: 'CSS' },
                    { id: 'data', label: `Filter${reportFilters.length ? ` (${reportFilters.length})` : ''}` },
                    { id: 'images', label: `Images${reportImages.length ? ` (${reportImages.length})` : ''}` },
                  ] as const).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setCustomTab(t.id)}
                      className={`py-2.5 border-b-2 transition-colors cursor-pointer ${
                        customTab === t.id
                          ? 'border-[var(--accent)] text-[var(--accent)] bg-[var(--accent-soft)]/50'
                          : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-[12px] flex flex-col">
                  {customTab === 'html' && (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[var(--text-muted)]">
                          Use <code className="font-mono text-[var(--accent)]">{'{{column}}'}</code> &amp;{' '}
                          <code className="font-mono text-[var(--accent)]">{'{{@Date}}'}</code>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const starter = buildStarterCustomTemplate(library, dataFields);
                            updateReport({ customHtml: starter.html, customCss: starter.css });
                          }}
                          className="h-6 px-2 rounded border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[10.5px] font-medium text-[var(--text-secondary)] inline-flex items-center gap-1 cursor-pointer shrink-0"
                          title="Reset HTML and CSS to a starter template generated from your columns"
                        >
                          <RotateCcw className="w-3 h-3" /> Starter
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-medium text-[var(--text-muted)] mb-0.5">
                            Report Title
                          </label>
                          <input
                            type="text"
                            value={activeReport.title}
                            onChange={(e) => updateReport({ title: e.target.value })}
                            className="w-full h-7 px-2 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] text-[11.5px]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-medium text-[var(--text-muted)] mb-0.5">
                            Orientation
                          </label>
                          <select
                            value={activeReport.orientation}
                            onChange={(e) =>
                              updateReport({
                                orientation: e.target.value as 'portrait' | 'landscape',
                              })
                            }
                            className="w-full h-7 px-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] text-[11.5px]"
                          >
                            <option value="portrait">Portrait</option>
                            <option value="landscape">Landscape</option>
                          </select>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="text-[10px] font-medium text-[var(--text-muted)] shrink-0">
                          Page size
                        </label>
                        <select
                          value={activeReport.pageSize || 'A4'}
                          onChange={(e) =>
                            updateReport({
                              pageSize: e.target.value as ReportPageSize,
                            })
                          }
                          className="flex-1 min-w-0 h-7 px-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] text-[11.5px]"
                        >
                          {REPORT_PAGE_SIZES.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <textarea
                        ref={htmlTextareaRef}
                        value={activeReport.customHtml || ''}
                        onChange={(e) => updateReport({ customHtml: e.target.value })}
                        spellCheck={false}
                        rows={13}
                        placeholder="<h1>{{@reportTitle}}</h1>\n{{#rows}}\n  <p>{{name}}</p>\n{{/rows}}"
                        className="w-full min-h-[210px] flex-1 p-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] font-mono text-[11.5px] text-[var(--text-primary)] leading-relaxed outline-none focus:border-[var(--accent)] resize-y"
                      />

                      <div className="space-y-2 pt-1 border-t border-[var(--border-subtle)]">
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)] mb-1">
                            Insert Column Token
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {dataFields.map((f) => (
                              <button
                                key={`tok-${f.id}`}
                                type="button"
                                onClick={() => insertAtCursor('html', `{{${f.key}}}`)}
                                className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-default)] hover:border-[var(--accent)] text-[10.5px] font-mono text-[var(--text-primary)] cursor-pointer"
                                title={`Insert column "${f.label}"`}
                              >
                                {`{{${f.key}}}`}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)] mb-1">
                            Insert Function Token
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {builtinTokens.map((tok) => (
                              <button
                                key={`fn-${tok}`}
                                type="button"
                                onClick={() => insertAtCursor('html', tok)}
                                className="px-1.5 py-0.5 rounded bg-[var(--accent-soft)] border border-[var(--accent)]/25 hover:border-[var(--accent)] text-[10.5px] font-mono text-[var(--accent)] cursor-pointer"
                              >
                                {tok.startsWith('{{#rows}}') ? '{{#rows}}…{{/rows}}' : tok}
                              </button>
                            ))}
                            {numericFields.slice(0, 3).map((f) => (
                              <React.Fragment key={`agg-tok-${f.id}`}>
                                <button
                                  type="button"
                                  onClick={() => insertAtCursor('html', `{{@sum:${f.key}}}`)}
                                  className="px-1.5 py-0.5 rounded bg-[var(--accent-soft)] border border-[var(--accent)]/25 text-[10.5px] font-mono text-[var(--accent)] cursor-pointer"
                                >
                                  {`{{@sum:${f.key}}}`}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => insertAtCursor('html', `{{@avg:${f.key}}}`)}
                                  className="px-1.5 py-0.5 rounded bg-[var(--accent-soft)] border border-[var(--accent)]/25 text-[10.5px] font-mono text-[var(--accent)] cursor-pointer"
                                >
                                  {`{{@avg:${f.key}}}`}
                                </button>
                              </React.Fragment>
                            ))}
                          </div>
                        </div>
                      </div>
                    </>
                  )}

                  {customTab === 'css' && (
                    <>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Custom CSS applies only inside the report preview &amp; PDF export. External{' '}
                        <code className="font-mono">@import</code> and scripts are disabled for safety.
                      </div>
                      <textarea
                        ref={cssTextareaRef}
                        value={activeReport.customCss || ''}
                        onChange={(e) => updateReport({ customCss: e.target.value })}
                        spellCheck={false}
                        rows={18}
                        placeholder=".report h1 { color: #1d5ce0; }"
                        className="w-full min-h-[300px] flex-1 p-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] font-mono text-[11.5px] text-[var(--text-primary)] leading-relaxed outline-none focus:border-[var(--accent)] resize-y"
                      />
                    </>
                  )}

                  {customTab === 'data' && renderFilterSection()}

                  {customTab === 'images' && (
                    <div className="space-y-2">
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Upload images from storage or reuse photos from library records, then insert{' '}
                        <code className="font-mono text-[var(--accent)]">{'{{@logo}}'}</code>,{' '}
                        <code className="font-mono text-[var(--accent)]">{'{{@image:1}}'}</code>, or{' '}
                        <code className="font-mono text-[var(--accent)]">{'{{@images}}'}</code> in HTML.
                      </div>
                      {renderImagesManager()}
                    </div>
                  )}
                </div>
              </>
            )}
          </aside>
        )}

        {/* Live Preview Area */}
        <div className="flex-1 min-h-0 overflow-auto p-3 sm:p-6 bg-[var(--bg-subtle)]/70 flex flex-col">
          <div className="flex items-center justify-center gap-2 mb-3 text-[11.5px] text-[var(--text-muted)] shrink-0">
            <FileText className="w-3.5 h-3.5" />
            <span>
              {activeMode === 'custom' ? 'Sandboxed Custom HTML/CSS Preview' : 'Print Preview'} ·{' '}
              {activeReport.pageSize || 'A4'} ·{' '}
              {activeReport.orientation === 'landscape' ? 'Landscape' : 'Portrait'} ·{' '}
              {filteredSortedRows.length} record{filteredSortedRows.length === 1 ? '' : 's'} · Clickable links enabled
            </span>
          </div>

          {activeMode === 'custom' ? (
            <div
              className="mx-auto w-full bg-white shadow-xl rounded-md border border-slate-200 overflow-hidden"
              style={{
                maxWidth: getPageMaxWidth(activeReport.pageSize, activeReport.orientation),
              }}
            >
              <iframe
                title="Custom report preview"
                sandbox="allow-popups allow-popups-to-escape-sandbox"
                srcDoc={customPreviewDoc}
                className="w-full min-h-[60vh] border-0 bg-white block"
              />
            </div>
          ) : (
            <div
              className="mx-auto w-full bg-white shadow-xl rounded-md border border-slate-200 p-4 sm:p-8 overflow-x-auto h-fit"
              style={{
                maxWidth: getPageMaxWidth(activeReport.pageSize, activeReport.orientation),
              }}
            >
              {renderPaperContent()}
            </div>
          )}
        </div>
      </div>

      {/* Hidden sandboxed iframe for printing Custom HTML/CSS reports (no scripts enabled) */}
      <iframe
        ref={printIframeRef}
        title="Custom report print frame"
        sandbox="allow-same-origin allow-modals allow-popups allow-popups-to-escape-sandbox"
        className="fixed -left-[9999px] -top-[9999px] w-[1px] h-[1px] opacity-0 pointer-events-none"
      />

      {/* Dedicated clean print portal for Visual Designer */}
      {activeMode === 'visual' &&
        isPrinting &&
        createPortal(
          <div id="fb-report-print-root" className="hidden print:block bg-white text-slate-900">
            {renderPaperContent()}
          </div>,
          document.body
        )}

      {/* Share Public Report / Portfolio Portal Modal */}
      {publicModalMode && (
        <SharePublicModal
          open={Boolean(publicModalMode)}
          mode={publicModalMode}
          library={library}
          records={selectedRecordIds && selectedRecordIds.length > 0 ? records.filter((r) => selectedRecordIds.includes(r.__id)) : records}
          reportTitle={incomingExcelTable?.title || activeReport.title || library.name}
          reportHeaders={publicModalMode === 'report' ? incomingExcelTable?.headers : undefined}
          reportRows={publicModalMode === 'report' ? incomingExcelTable?.rows : undefined}
          onClose={() => setPublicModalMode(null)}
          onNotify={onNotify}
        />
      )}

      {/* Gmail Merge Email Sender */}
      <GmailMergeModal
        open={gmailMergeOpen}
        library={library}
        records={selectedRecordIds && selectedRecordIds.length > 0 ? records.filter((r) => selectedRecordIds.includes(r.__id)) : records}
        allLibraries={allLibraries}
        allRecords={allRecords}
        onClose={() => setGmailMergeOpen(false)}
        onNotify={onNotify}
      />

      {/* Incoming Excel Table Preview Banner */}
      {incomingExcelTable && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[90] w-[min(94vw,680px)] rounded-xl border border-emerald-500/40 bg-[var(--bg-surface)] shadow-2xl p-3 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
          <div className="min-w-0">
            <div className="font-semibold text-emerald-700 dark:text-emerald-300 truncate">
              Excel table loaded: {incomingExcelTable.title}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              {incomingExcelTable.rows.length} rows × {incomingExcelTable.headers.length} columns ready to publish
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setPublicModalMode('report')}
              className="px-2.5 py-1 rounded-lg bg-[#059669] text-white text-[11.5px] font-medium cursor-pointer"
            >
              Share Publicly
            </button>
            {onClearIncomingExcelTable && (
              <button
                type="button"
                onClick={onClearIncomingExcelTable}
                className="p-1 text-[var(--text-muted)] cursor-pointer"
                aria-label="Dismiss Excel table banner"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
