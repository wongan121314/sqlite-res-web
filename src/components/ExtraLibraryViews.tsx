/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownAZ,
  ArrowUpZA,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Filter,
  Maximize2,
  MessageSquare,
  Minimize2,
  Moon,
  Presentation,
  Search,
  Sun,
  X,
} from 'lucide-react';
import {
  FieldDef,
  LibraryDef,
  RecordRow,
  formatCellText,
  isLayoutFieldType,
  isMediaAsset,
  summarizeRecordTitle,
} from '../types/database';
import { loadAttachmentBlob } from '../utils/persistence';
import {
  LibraryComment,
  commentTimestampToDate,
  subscribeLibraryComments,
} from '../services/firestoreSharing';
import { renderTextWithStudioMentions } from './StudioMentionPicker';

/** Safe contrast text color (#0f172a or #ffffff) for any HEX badge background. */
function readableTextOnHex(hex: string | undefined): string {
  if (!hex || !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex.trim())) return '#0f172a';
  const raw = hex.trim().slice(1);
  const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.58 ? '#0f172a' : '#ffffff';
}

/** Loads image data from a string URL/dataUrl or IndexedDB MediaAsset blob. */
function useResolvedImageSrc(value: unknown): string | null {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);

  const directSrc = useMemo(() => {
    if (typeof value === 'string' && (value.startsWith('data:image') || value.startsWith('http'))) {
      return value;
    }
    if (Array.isArray(value) && typeof value[0] === 'string' && (value[0].startsWith('data:image') || value[0].startsWith('http'))) {
      return value[0];
    }
    if (isMediaAsset(value) && value.mime?.startsWith('image/') && value.dataUrl?.startsWith('data:image')) {
      return value.dataUrl;
    }
    return null;
  }, [value]);

  useEffect(() => {
    if (directSrc || !isMediaAsset(value) || !value.id || !value.mime?.startsWith('image/')) {
      setBlobUrl(null);
      return;
    }
    let active = true;
    let createdUrl: string | null = null;
    void loadAttachmentBlob(value.id).then((blob) => {
      if (!active || !blob) return;
      createdUrl = URL.createObjectURL(blob);
      setBlobUrl(createdUrl);
    });
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [value, directSrc]);

  return directSrc || blobUrl;
}

function SlideImage({ value, alt, className, style }: { value: unknown; alt: string; className?: string; style?: React.CSSProperties }) {
  const src = useResolvedImageSrc(value);
  if (!src) return null;
  return <img src={src} alt={alt} className={className} style={style} />;
}

/** Group fields in form-design order by their section name while preserving order. */
function groupFieldsBySection(fields: FieldDef[]): Array<{ section: string; fields: FieldDef[] }> {
  const groups: Array<{ section: string; fields: FieldDef[] }> = [];
  const idxMap = new Map<string, number>();
  for (const f of fields) {
    const sec = (f.section || '').trim();
    const existingIdx = idxMap.get(sec);
    if (existingIdx !== undefined) {
      groups[existingIdx].fields.push(f);
    } else {
      idxMap.set(sec, groups.length);
      groups.push({ section: sec, fields: [f] });
    }
  }
  return groups;
}

function renderStyledFieldValue(
  field: FieldDef,
  rec: RecordRow,
  textColor: string,
  mutedColor: string
): React.ReactNode {
  const raw = rec[field.key];
  if (raw === null || raw === undefined || raw === '') {
    return <span style={{ color: mutedColor }}>—</span>;
  }
  if (field.type === 'checkbox') {
    const checked = raw === 1 || String(raw).toLowerCase() === 'true' || String(raw) === '1';
    return (
      <span
        className="inline-flex items-center px-2 py-0.5 rounded-md text-[12px] font-semibold"
        style={{
          backgroundColor: checked ? '#dcfce7' : '#f1f5f9',
          color: checked ? '#166534' : '#475569',
        }}
      >
        {checked ? 'Yes' : 'No'}
      </span>
    );
  }
  if (field.type === 'password') {
    return <span style={{ color: mutedColor }}>••••••••</span>;
  }
  if (isMediaAsset(raw)) {
    if (raw.mime?.startsWith('image/')) {
      return (
        <div className="space-y-1">
          <SlideImage
            value={raw}
            alt={raw.name || field.label}
            className="max-h-40 rounded-lg object-cover border"
            style={{ borderColor: '#cbd5e1' }}
          />
          <div className="text-[11px]" style={{ color: mutedColor }}>{raw.name}</div>
        </div>
      );
    }
    return <span style={{ color: textColor }}>{raw.name || 'Attachment'}</span>;
  }
  if ((field.type === 'select' || field.type === 'status') && typeof raw === 'string') {
    const badgeHex = field.options?.choiceColors?.[raw];
    if (badgeHex) {
      return (
        <span
          className="inline-flex items-center px-2.5 py-0.5 rounded-md text-[12px] font-semibold"
          style={{ backgroundColor: badgeHex, color: readableTextOnHex(badgeHex) }}
        >
          {raw}
        </span>
      );
    }
  }
  if (field.type === 'multiselect' && Array.isArray(raw)) {
    return (
      <div className="flex flex-wrap gap-1.5">
        {raw.map((item, i) => {
          const s = String(item);
          const badgeHex = field.options?.choiceColors?.[s];
          return (
            <span
              key={`${s}_${i}`}
              className="inline-flex items-center px-2 py-0.5 rounded-md text-[11.5px] font-semibold"
              style={
                badgeHex
                  ? { backgroundColor: badgeHex, color: readableTextOnHex(badgeHex) }
                  : { backgroundColor: '#e2e8f0', color: '#1e293b' }
              }
            >
              {s}
            </span>
          );
        })}
      </div>
    );
  }
  if (field.type === 'color' && typeof raw === 'string' && /^#/.test(raw)) {
    return (
      <span className="inline-flex items-center gap-2" style={{ color: textColor }}>
        <span className="w-4 h-4 rounded border" style={{ backgroundColor: raw, borderColor: '#94a3b8' }} />
        <span className="font-mono text-[12.5px]">{raw}</span>
      </span>
    );
  }
  return <span style={{ color: textColor }}>{renderTextWithStudioMentions(formatCellText(raw, field))}</span>;
}

/* -------------------------------------------------------------------------- */
/* Split View: primary key fields left, ALL other fields right + toolbar      */
/* -------------------------------------------------------------------------- */

interface SplitLibraryViewProps {
  library: LibraryDef;
  records: RecordRow[];
  onEditRecord: (record: RecordRow) => void;
  onConfigureSplit?: () => void;
}

type SplitFilterOp = 'contains' | 'eq' | 'neq' | 'empty' | 'not_empty';

export function SplitLibraryView({
  library,
  records,
  onEditRecord,
  onConfigureSplit,
}: SplitLibraryViewProps) {
  const dataFields = useMemo(
    () => library.fields.filter((f) => !isLayoutFieldType(f.type) && !f.hiddenInForm),
    [library.fields]
  );

  // Left pane: primary key field(s) — all fields marked isTitle; fallback to splitLeftFieldKey or first field
  const primaryKeyFields: FieldDef[] = useMemo(() => {
    const titleFields = dataFields.filter((f) => f.isTitle);
    if (titleFields.length > 0) return titleFields;
    if (library.splitLeftFieldKey) {
      const configured = dataFields.find((f) => f.key === library.splitLeftFieldKey);
      if (configured) return [configured];
    }
    return dataFields.length > 0 ? [dataFields[0]] : [];
  }, [dataFields, library.splitLeftFieldKey]);

  const primaryKeySet = useMemo(
    () => new Set(primaryKeyFields.map((f) => f.key)),
    [primaryKeyFields]
  );

  // Right pane: ALL other fields (preserving form-design order)
  const otherFields: FieldDef[] = useMemo(() => {
    const rest = dataFields.filter((f) => !primaryKeySet.has(f.key));
    return rest.length > 0 ? rest : dataFields;
  }, [dataFields, primaryKeySet]);

  const otherFieldGroups = useMemo(() => groupFieldsBySection(otherFields), [otherFields]);

  // Toolbar state: Search, Sort, Filter
  const [searchQuery, setSearchQuery] = useState('');
  const [sortFieldKey, setSortFieldKey] = useState<string>(() => primaryKeyFields[0]?.key || '');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterFieldKey, setFilterFieldKey] = useState<string>(() => dataFields[0]?.key || '');
  const [filterOp, setFilterOp] = useState<SplitFilterOp>('contains');
  const [filterValue, setFilterValue] = useState('');

  useEffect(() => {
    if (!dataFields.some((f) => f.key === sortFieldKey)) {
      setSortFieldKey(primaryKeyFields[0]?.key || dataFields[0]?.key || '');
    }
    if (!dataFields.some((f) => f.key === filterFieldKey)) {
      setFilterFieldKey(dataFields[0]?.key || '');
    }
  }, [dataFields, primaryKeyFields, sortFieldKey, filterFieldKey]);

  const renderFieldText = (field: FieldDef | undefined, rec: RecordRow): string => {
    if (!field) return '—';
    const raw = rec[field.key];
    if (raw === null || raw === undefined || raw === '') return '—';
    return formatCellText(raw, field);
  };

  const hasActiveFilter = filterFieldKey && (filterOp === 'empty' || filterOp === 'not_empty' || filterValue.trim().length > 0);

  const visibleRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filterField = dataFields.find((f) => f.key === filterFieldKey);
    const sortField = dataFields.find((f) => f.key === sortFieldKey);

    let list = records.filter((rec) => {
      if (q) {
        const hit = dataFields.some((f) => {
          const val = formatCellText(rec[f.key], f).toLowerCase();
          return val.includes(q);
        });
        if (!hit) return false;
      }
      if (hasActiveFilter && filterField) {
        const rawStr = formatCellText(rec[filterField.key], filterField).trim();
        const cmpRaw = rawStr.toLowerCase();
        const cmpVal = filterValue.trim().toLowerCase();
        if (filterOp === 'empty') return rawStr === '';
        if (filterOp === 'not_empty') return rawStr !== '';
        if (filterOp === 'contains') return cmpRaw.includes(cmpVal);
        if (filterOp === 'eq') return cmpRaw === cmpVal;
        if (filterOp === 'neq') return cmpRaw !== cmpVal;
      }
      return true;
    });

    if (sortField) {
      list = [...list].sort((a, b) => {
        const av = a[sortField.key];
        const bv = b[sortField.key];
        const as = formatCellText(av, sortField);
        const bs = formatCellText(bv, sortField);
        const an = Number(av);
        const bn = Number(bv);
        let cmp = 0;
        if (sortField.type === 'integer' || sortField.type === 'real' || sortField.type === 'range' || sortField.type === 'rating' || sortField.type === 'duration') {
          if (Number.isFinite(an) && Number.isFinite(bn)) cmp = an - bn;
          else cmp = as.localeCompare(bs, undefined, { numeric: true, sensitivity: 'base' });
        } else {
          cmp = as.localeCompare(bs, undefined, { numeric: true, sensitivity: 'base' });
        }
        return sortDir === 'asc' ? cmp : -cmp;
      });
    }
    return list;
  }, [records, dataFields, searchQuery, sortFieldKey, sortDir, filterFieldKey, filterOp, filterValue, hasActiveFilter]);

  const [selectedId, setSelectedId] = useState<string | null>(() => records[0]?.__id || null);
  const selectedRecord = useMemo(
    () => visibleRecords.find((r) => r.__id === selectedId) || visibleRecords[0] || null,
    [visibleRecords, selectedId]
  );

  useEffect(() => {
    if (visibleRecords.length > 0 && (!selectedId || !visibleRecords.some((r) => r.__id === selectedId))) {
      setSelectedId(visibleRecords[0].__id);
    }
  }, [visibleRecords, selectedId]);

  const [zoomDetail, setZoomDetail] = useState(false);

  useEffect(() => {
    if (!zoomDetail) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomDetail(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomDetail]);

  const primaryTitleLabel = primaryKeyFields.map((f) => f.label).join(' · ') || 'Primary Key';
  const selectedTitle = selectedRecord
    ? primaryKeyFields.map((f) => renderFieldText(f, selectedRecord)).filter((v) => v !== '—').join(' — ') ||
      summarizeRecordTitle(library, selectedRecord)
    : '';

  const renderAllOtherFieldsBody = (rec: RecordRow, isFullScreen = false) => {
    if (otherFields.length === 0) {
      return (
        <div className="p-6 text-[13px] text-[var(--text-muted)]">
          No additional fields defined for this record.
        </div>
      );
    }
    return (
      <div className={isFullScreen ? 'space-y-6' : 'space-y-5'}>
        {otherFieldGroups.map((group) => (
          <div key={group.section || '__default'} className="space-y-3">
            {group.section && (
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] pb-1 border-b border-[var(--border-subtle)]">
                {group.section}
              </div>
            )}
            <div className={`grid gap-3 ${isFullScreen ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'}`}>
              {group.fields.map((field) => (
                <div
                  key={field.key}
                  className={`rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 ${
                    field.width === 'full' || field.type === 'textarea' || field.type === 'json'
                      ? 'sm:col-span-2'
                      : ''
                  }`}
                >
                  <div className="text-[11px] uppercase tracking-wide font-semibold text-[var(--text-muted)] mb-1">
                    {field.label}
                  </div>
                  <div className="text-[13.5px] leading-relaxed whitespace-pre-wrap break-words text-[var(--text-primary)]">
                    {renderStyledFieldValue(field, rec, 'var(--text-primary)', 'var(--text-muted)')}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  };

  if (records.length === 0) {
    return (
      <div className="p-8 text-center text-[13px] text-[var(--text-muted)]">
        No records yet. Add a record to inspect it in Split View.
      </div>
    );
  }

  return (
    <div className="flex flex-col flex-1 min-h-0 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] overflow-hidden">
      {/* Search / Sort / Filter toolbar row (always visible in non-fullscreen split view) */}
      <div className="shrink-0 px-3 py-2 border-b border-[var(--border-default)] bg-[var(--bg-canvas)] space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[160px] max-w-xs">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search records…"
              aria-label="Search split view records"
              className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <select
              value={sortFieldKey}
              onChange={(e) => setSortFieldKey(e.target.value)}
              aria-label="Sort field"
              className="px-2.5 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] text-[var(--text-primary)]"
            >
              {dataFields.map((f) => (
                <option key={f.key} value={f.key}>
                  Sort: {f.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
              title={sortDir === 'asc' ? 'Ascending (click for descending)' : 'Descending (click for ascending)'}
              aria-label="Toggle sort direction"
              className="p-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              {sortDir === 'asc' ? <ArrowDownAZ className="w-3.5 h-3.5" /> : <ArrowUpZA className="w-3.5 h-3.5" />}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setFilterOpen((o) => !o)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[12px] font-medium cursor-pointer ${
              hasActiveFilter || filterOpen
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Filter{hasActiveFilter ? ' (1)' : ''}</span>
          </button>

          <span className="ml-auto text-[11.5px] font-mono text-[var(--text-muted)] shrink-0">
            {visibleRecords.length} / {records.length}
          </span>

          {onConfigureSplit && (
            <button
              type="button"
              onClick={onConfigureSplit}
              className="px-2 py-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] text-[11.5px] text-[var(--accent)] hover:bg-[var(--bg-hover)] shrink-0 cursor-pointer"
            >
              Fields
            </button>
          )}
        </div>

        {filterOpen && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <select
              value={filterFieldKey}
              onChange={(e) => setFilterFieldKey(e.target.value)}
              aria-label="Filter field"
              className="px-2 py-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] text-[var(--text-primary)]"
            >
              {dataFields.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </select>
            <select
              value={filterOp}
              onChange={(e) => setFilterOp(e.target.value as SplitFilterOp)}
              aria-label="Filter condition"
              className="px-2 py-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] text-[var(--text-primary)]"
            >
              <option value="contains">contains</option>
              <option value="eq">equals</option>
              <option value="neq">not equals</option>
              <option value="empty">is empty</option>
              <option value="not_empty">is not empty</option>
            </select>
            {filterOp !== 'empty' && filterOp !== 'not_empty' && (
              <input
                type="text"
                value={filterValue}
                onChange={(e) => setFilterValue(e.target.value)}
                placeholder="Value…"
                aria-label="Filter value"
                className="px-2.5 py-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] text-[var(--text-primary)] min-w-[140px]"
              />
            )}
            {(hasActiveFilter || filterValue) && (
              <button
                type="button"
                onClick={() => {
                  setFilterValue('');
                  setFilterOp('contains');
                }}
                className="px-2 py-1 rounded-lg text-[11.5px] text-[var(--accent)] hover:underline cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
        )}
      </div>

      {/* Main dual-pane area */}
      <div className="flex-1 min-h-[380px] flex flex-col md:flex-row overflow-hidden">
        {/* Left list: Primary key field(s) */}
        <div className="w-full md:w-[34%] max-h-[36vh] md:max-h-none border-b md:border-b-0 md:border-r border-[var(--border-default)] overflow-y-auto flex flex-col">
          <div className="sticky top-0 z-10 px-3 py-2 bg-[var(--bg-canvas)] border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)] truncate">
              {primaryTitleLabel} ({visibleRecords.length})
            </span>
          </div>
          {visibleRecords.length === 0 ? (
            <div className="p-6 text-center text-[12.5px] text-[var(--text-muted)]">
              No records match your search or filter.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {visibleRecords.map((rec) => {
                const active = selectedRecord?.__id === rec.__id;
                const firstKey = primaryKeyFields[0];
                const extraKeys = primaryKeyFields.slice(1);
                return (
                  <button
                    key={rec.__id}
                    type="button"
                    onClick={() => setSelectedId(rec.__id)}
                    className={`w-full px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                        : 'hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
                    }`}
                  >
                    <div className="text-[13px] truncate">
                      {renderFieldText(firstKey, rec)}
                    </div>
                    {extraKeys.length > 0 && (
                      <div className="mt-0.5 space-y-0.5">
                        {extraKeys.map((kf) => (
                          <div
                            key={kf.key}
                            className={`text-[11px] truncate font-normal ${
                              active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                            }`}
                          >
                            {kf.label}: {renderFieldText(kf, rec)}
                          </div>
                        ))}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right detail pane: ALL other fields */}
        <div className="flex-1 overflow-y-auto flex flex-col">
          {selectedRecord ? (
            <>
              <div className="sticky top-0 z-10 px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 bg-[var(--bg-surface)]">
                <div className="min-w-0">
                  <div className="text-[11px] uppercase tracking-wide text-[var(--text-muted)] font-semibold">
                    All Other Fields ({otherFields.length})
                  </div>
                  <div className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                    {selectedTitle}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setZoomDetail(true)}
                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] text-[12px] cursor-pointer"
                    title="Full-screen preview"
                    aria-label="Full-screen preview"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Expand</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditRecord(selectedRecord)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--accent)] text-white text-[12px] font-medium cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                </div>
              </div>
              <div className="p-4 sm:p-5 flex-1">
                {renderAllOtherFieldsBody(selectedRecord, false)}
              </div>
            </>
          ) : (
            <div className="p-8 text-center text-[13px] text-[var(--text-muted)]">
              Select an item on the left
            </div>
          )}
        </div>
      </div>

      {/* Full-screen zoom preview rendered in a portal so it is NEVER blank or clipped */}
      {zoomDetail &&
        selectedRecord &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Full-screen record preview"
            className="fixed inset-0 z-[9999] flex flex-col bg-white dark:bg-[#0f172a] text-[#0f172a] dark:text-[#f8fafc]"
          >
            <div className="shrink-0 px-4 sm:px-6 py-3 border-b border-[#e2e8f0] dark:border-[#1e293b] flex items-center justify-between gap-3 bg-[#f8fafc] dark:bg-[#111827]">
              <div className="min-w-0">
                <div className="text-[11px] uppercase tracking-wide text-[#64748b] dark:text-[#94a3b8] font-semibold">
                  {library.name} · {primaryTitleLabel}
                </div>
                <div className="text-[16px] font-bold truncate">
                  {selectedTitle}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setZoomDetail(false);
                    onEditRecord(selectedRecord);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1d5ce0] text-white text-[12.5px] font-medium cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => setZoomDetail(false)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#cbd5e1] dark:border-[#334155] bg-white dark:bg-[#1e293b] text-[#0f172a] dark:text-[#f8fafc] text-[12.5px] font-medium cursor-pointer"
                  aria-label="Close full-screen preview"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Close</span>
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4 sm:p-8 max-w-6xl mx-auto w-full">
              {primaryKeyFields.length > 1 && (
                <div className="mb-5 p-4 rounded-xl border border-[#e2e8f0] dark:border-[#1e293b] bg-[#f8fafc] dark:bg-[#1e293b]">
                  <div className="text-[11px] uppercase tracking-wide font-semibold text-[#64748b] dark:text-[#94a3b8] mb-2">
                    Primary Key Fields
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {primaryKeyFields.map((pf) => (
                      <div key={pf.key}>
                        <div className="text-[11px] text-[#64748b] dark:text-[#94a3b8]">{pf.label}</div>
                        <div className="text-[14px] font-semibold">
                          {renderFieldText(pf, selectedRecord)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {renderAllOtherFieldsBody(selectedRecord, true)}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Feed / Activity View (shown ONLY in shared / shareable libraries)          */
/* -------------------------------------------------------------------------- */

interface FeedActivityViewProps {
  library: LibraryDef;
  records: RecordRow[];
  sharedLibraryId?: string;
  onOpenRecord: (record: RecordRow) => void;
  onOpenChat?: () => void;
}

export function FeedActivityView({
  library,
  records,
  sharedLibraryId,
  onOpenRecord,
  onOpenChat,
}: FeedActivityViewProps) {
  const [comments, setComments] = useState<LibraryComment[]>([]);

  useEffect(() => {
    if (!sharedLibraryId) return;
    const unsub = subscribeLibraryComments(
      sharedLibraryId,
      (list) => setComments(list),
      () => setComments([])
    );
    return () => unsub();
  }, [sharedLibraryId]);

  const feedItems = useMemo(() => {
    const items: Array<{
      id: string;
      kind: 'record' | 'comment';
      timestamp: number;
      title: string;
      body: string;
      author?: string;
      record?: RecordRow;
    }> = [];

    for (const r of records) {
      const ts = Date.parse(r.__updatedAt || r.__createdAt || '') || 0;
      const isUpdated = r.__updatedAt && r.__createdAt && r.__updatedAt !== r.__createdAt;
      items.push({
        id: `rec:${r.__id}`,
        kind: 'record',
        timestamp: ts,
        title: summarizeRecordTitle(library, r),
        body: isUpdated ? 'Record updated' : 'Record added',
        record: r,
      });
    }

    for (const c of comments) {
      const d = commentTimestampToDate(c.createdAt);
      items.push({
        id: `cmt:${c.commentId}`,
        kind: 'comment',
        timestamp: d ? d.getTime() : Date.now(),
        title: c.authorName || c.authorEmail || 'Collaborator',
        body: c.text || (c.attachmentKind !== 'none' ? `Shared ${c.attachmentName || 'an attachment'}` : ''),
        author: c.authorEmail,
      });
    }

    return items.sort((a, b) => b.timestamp - a.timestamp).slice(0, 120);
  }, [records, comments, library]);

  return (
    <div className="max-w-3xl mx-auto p-3 sm:p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-bold text-[var(--text-primary)]">Activity Feed</h3>
          <p className="text-[12px] text-[var(--text-muted)]">
            Live record updates and shared team messages for {library.name}
          </p>
        </div>
        {onOpenChat && (
          <button
            type="button"
            onClick={onOpenChat}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white text-[12px] font-medium cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Open Chat</span>
          </button>
        )}
      </div>

      {feedItems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-default)] p-8 text-center text-[13px] text-[var(--text-muted)]">
          No activity yet in this shared library.
        </div>
      ) : (
        <div className="space-y-2.5">
          {feedItems.map((item) => (
            <div
              key={item.id}
              onClick={() => item.record && onOpenRecord(item.record)}
              className={`rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5 flex items-start gap-3 ${
                item.record ? 'cursor-pointer hover:border-[var(--accent)] transition-colors' : ''
              }`}
            >
              <span
                className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                  item.kind === 'comment'
                    ? 'bg-violet-500/15 text-violet-600 dark:text-violet-300'
                    : 'bg-blue-500/15 text-blue-600 dark:text-blue-300'
                }`}
              >
                {item.kind === 'comment' ? (
                  <MessageSquare className="w-4 h-4" />
                ) : (
                  <Clock className="w-4 h-4" />
                )}
              </span>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                    {item.title}
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)] shrink-0">
                    {item.timestamp > 0
                      ? new Date(item.timestamp).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : ''}
                  </span>
                </div>
                <div className="text-[12.5px] text-[var(--text-secondary)] break-words">
                  {renderTextWithStudioMentions(item.body)}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Slides / Presentation View (one record = one slide, auto-built)            */
/* -------------------------------------------------------------------------- */

interface SlidesPresentationViewProps {
  library: LibraryDef;
  records: RecordRow[];
  onEditRecord?: (record: RecordRow) => void;
}

export function SlidesPresentationView({
  library,
  records,
  onEditRecord,
}: SlidesPresentationViewProps) {
  const [index, setIndex] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [darkSlide, setDarkSlide] = useState(false);

  const safeIdx = records.length > 0 ? Math.min(index, records.length - 1) : 0;
  const current = records[safeIdx] || null;

  // Respect Form Design order & visibility (skip fields marked hiddenInForm)
  const formFields = useMemo(
    () => library.fields.filter((f) => !isLayoutFieldType(f.type) && !f.hiddenInForm),
    [library.fields]
  );

  const imgField = useMemo(
    () =>
      formFields.find((f) => f.options?.isGalleryPlaceholder) ||
      formFields.find((f) => f.type === 'camera' || f.type === 'draw'),
    [formFields]
  );

  const detailFields = useMemo(
    () => formFields.filter((f) => f.key !== imgField?.key && !f.isTitle),
    [formFields, imgField]
  );

  const detailSections = useMemo(
    () => groupFieldsBySection(detailFields),
    [detailFields]
  );

  // Pull optional image value from active slide (supports strings AND IndexedDB MediaAsset blobs)
  const slideImgValue = imgField && current ? current[imgField.key] : null;
  const resolvedSlideImg = useResolvedImageSrc(slideImgValue);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (records.length === 0) return;
      const tag = (e.target as HTMLElement | null)?.tagName || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        setIndex((i) => Math.min(records.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'Escape' && fullscreen) {
        setFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [records.length, fullscreen]);

  if (!current) {
    return (
      <div className="p-10 text-center text-[13px] text-[var(--text-muted)]">
        No records to present as slides yet.
      </div>
    );
  }

  const title = summarizeRecordTitle(library, current);
  const accentHex = library.formTheme?.accentColor && /^#/.test(library.formTheme.accentColor)
    ? library.formTheme.accentColor
    : '#1d5ce0';

  // Pure HEX palette strictly synced to darkSlide (NO bg-current / border-current opacity bugs!)
  const palette = darkSlide
    ? {
        bg: '#0b0f17',
        cardBg: '#151c2c',
        border: '#273248',
        text: '#f8fafc',
        muted: '#94a3b8',
        btnBg: '#1e293b',
        btnBorder: '#334155',
        btnText: '#f8fafc',
        accent: accentHex,
      }
    : {
        bg: '#ffffff',
        cardBg: '#f8fafc',
        border: '#e2e8f0',
        text: '#0f172a',
        muted: '#475569',
        btnBg: '#f1f5f9',
        btnBorder: '#cbd5e1',
        btnText: '#0f172a',
        accent: accentHex,
      };

  const slideContent = (
    <div
      className={`${
        fullscreen
          ? 'fixed inset-0 z-[9999] flex flex-col p-4 sm:p-8'
          : 'rounded-2xl border flex flex-col min-h-[65vh] p-4 sm:p-6'
      } justify-between gap-4 overflow-y-auto`}
      style={{
        backgroundColor: palette.bg,
        color: palette.text,
        borderColor: palette.border,
      }}
    >
      {/* Top deck bar */}
      <div
        className="flex items-center justify-between gap-2 pb-3 border-b shrink-0"
        style={{ borderColor: palette.border }}
      >
        <div className="flex items-center gap-2 text-[12px] font-medium" style={{ color: palette.muted }}>
          <Presentation className="w-4 h-4" style={{ color: palette.accent }} />
          <span style={{ color: palette.text }} className="font-semibold">{library.name}</span>
          <span>·</span>
          <span className="font-mono">
            Slide {safeIdx + 1} / {records.length}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {onEditRecord && (
            <button
              type="button"
              onClick={() => {
                if (fullscreen) setFullscreen(false);
                onEditRecord(current);
              }}
              className="p-1.5 rounded-lg border cursor-pointer"
              style={{
                backgroundColor: palette.btnBg,
                borderColor: palette.btnBorder,
                color: palette.btnText,
              }}
              title="Edit record"
              aria-label="Edit record"
            >
              <Edit3 className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setDarkSlide((d) => !d)}
            className="p-1.5 rounded-lg border cursor-pointer"
            style={{
              backgroundColor: palette.btnBg,
              borderColor: palette.btnBorder,
              color: palette.btnText,
            }}
            title={darkSlide ? 'Switch to light slide' : 'Switch to dark slide'}
            aria-label={darkSlide ? 'Switch to light slide' : 'Switch to dark slide'}
          >
            {darkSlide ? <Sun className="w-4 h-4" style={{ color: '#fbbf24' }} /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setFullscreen((f) => !f)}
            className="p-1.5 rounded-lg border cursor-pointer"
            style={{
              backgroundColor: palette.btnBg,
              borderColor: palette.btnBorder,
              color: palette.btnText,
            }}
            title={fullscreen ? 'Exit full screen' : 'Present full screen'}
            aria-label={fullscreen ? 'Exit full screen' : 'Present full screen'}
          >
            {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Main slide canvas (uses library's Form Design fields, order, and sections) */}
      <div className="flex-1 flex flex-col lg:flex-row items-start lg:items-center justify-center gap-6 max-w-5xl mx-auto w-full py-4">
        {resolvedSlideImg && (
          <div className="w-full lg:w-[40%] flex justify-center shrink-0">
            <img
              src={resolvedSlideImg}
              alt={title}
              className="max-h-[44vh] w-auto rounded-xl object-cover border shadow-lg"
              style={{ borderColor: palette.border }}
            />
          </div>
        )}
        <div className={`w-full ${resolvedSlideImg ? 'lg:w-[60%]' : ''} space-y-5`}>
          <div className="space-y-2">
            <div
              className="h-1 w-14 rounded-full"
              style={{ backgroundColor: palette.accent }}
            />
            <h2
              className="text-2xl sm:text-4xl font-bold tracking-tight leading-tight break-words"
              style={{ color: palette.text }}
            >
              {title}
            </h2>
          </div>

          <div className="space-y-4">
            {detailSections.map((sec) => {
              const populated = sec.fields.filter((f) => {
                const raw = current[f.key];
                return raw !== null && raw !== undefined && raw !== '';
              });
              if (populated.length === 0) return null;
              return (
                <div key={sec.section || '__default'} className="space-y-2.5">
                  {sec.section && (
                    <div
                      className="text-[11px] font-bold uppercase tracking-wider pb-1 border-b"
                      style={{ color: palette.muted, borderColor: palette.border }}
                    >
                      {sec.section}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {populated.map((f) => (
                      <div
                        key={f.key}
                        className={`rounded-xl p-3.5 border ${
                          f.width === 'full' || f.type === 'textarea' || f.type === 'json'
                            ? 'sm:col-span-2'
                            : ''
                        }`}
                        style={{
                          backgroundColor: palette.cardBg,
                          borderColor: palette.border,
                        }}
                      >
                        <div
                          className="text-[11px] uppercase tracking-wider font-semibold"
                          style={{ color: palette.muted }}
                        >
                          {f.label}
                        </div>
                        <div
                          className="text-[14.5px] font-medium mt-1 leading-relaxed whitespace-pre-wrap break-words"
                          style={{ color: palette.text }}
                        >
                          {renderStyledFieldValue(f, current, palette.text, palette.muted)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Navigation bar */}
      <div
        className="flex items-center justify-between gap-3 pt-3 border-t shrink-0"
        style={{ borderColor: palette.border }}
      >
        <button
          type="button"
          disabled={safeIdx === 0}
          onClick={() => setIndex((i) => Math.max(0, i - 1))}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-[12.5px] font-medium disabled:opacity-35 cursor-pointer"
          style={{
            backgroundColor: palette.btnBg,
            borderColor: palette.btnBorder,
            color: palette.btnText,
          }}
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Previous</span>
        </button>
        <input
          type="range"
          min={0}
          max={Math.max(0, records.length - 1)}
          value={safeIdx}
          onChange={(e) => setIndex(Number(e.target.value))}
          className="flex-1 max-w-xs"
          style={{ accentColor: palette.accent }}
          aria-label="Jump to slide"
        />
        <button
          type="button"
          disabled={safeIdx >= records.length - 1}
          onClick={() => setIndex((i) => Math.min(records.length - 1, i + 1))}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-white text-[12.5px] font-medium disabled:opacity-35 cursor-pointer"
          style={{ backgroundColor: palette.accent }}
        >
          <span>Next</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  if (fullscreen && typeof document !== 'undefined') {
    return createPortal(slideContent, document.body);
  }
  return slideContent;
}
