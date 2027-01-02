/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Maximize2,
  MessageSquare,
  Minimize2,
  Moon,
  Presentation,
  Sun,
  X,
} from 'lucide-react';
import {
  FieldDef,
  LibraryDef,
  RecordRow,
  formatCellText,
  isLayoutFieldType,
  summarizeRecordTitle,
} from '../types/database';
import {
  LibraryComment,
  commentTimestampToDate,
  subscribeLibraryComments,
} from '../services/firestoreSharing';
import { renderTextWithStudioMentions } from './StudioMentionPicker';

/* -------------------------------------------------------------------------- */
/* Split View: list left, record detail right (2 configured fields)           */
/* -------------------------------------------------------------------------- */

interface SplitLibraryViewProps {
  library: LibraryDef;
  records: RecordRow[];
  onEditRecord: (record: RecordRow) => void;
  onConfigureSplit?: () => void;
}

export function SplitLibraryView({
  library,
  records,
  onEditRecord,
  onConfigureSplit,
}: SplitLibraryViewProps) {
  const dataFields = useMemo(
    () => library.fields.filter((f) => !isLayoutFieldType(f.type)),
    [library.fields]
  );

  const leftField: FieldDef | undefined = useMemo(() => {
    if (library.splitLeftFieldKey) {
      return dataFields.find((f) => f.key === library.splitLeftFieldKey) || dataFields[0];
    }
    return dataFields.find((f) => f.isTitle) || dataFields[0];
  }, [library.splitLeftFieldKey, dataFields]);

  const rightField: FieldDef | undefined = useMemo(() => {
    if (library.splitRightFieldKey) {
      return dataFields.find((f) => f.key === library.splitRightFieldKey) || dataFields[1] || dataFields[0];
    }
    return dataFields.find((f) => f.key !== leftField?.key) || dataFields[0];
  }, [library.splitRightFieldKey, dataFields, leftField]);

  const [selectedId, setSelectedId] = useState<string | null>(() => records[0]?.__id || null);
  const selectedRecord = useMemo(
    () => records.find((r) => r.__id === selectedId) || records[0] || null,
    [records, selectedId]
  );

  useEffect(() => {
    if (records.length > 0 && (!selectedId || !records.some((r) => r.__id === selectedId))) {
      setSelectedId(records[0].__id);
    }
  }, [records, selectedId]);

  const [zoomDetail, setZoomDetail] = useState(false);

  const renderFieldValue = (field: FieldDef | undefined, rec: RecordRow): string => {
    if (!field) return '—';
    const raw = rec[field.key];
    if (raw === null || raw === undefined || raw === '') return '—';
    return formatCellText(raw, field);
  };

  if (records.length === 0) {
    return (
      <div className="p-8 text-center text-[13px] text-[var(--text-muted)]">
        No records yet. Add a record to inspect it in Split View.
      </div>
    );
  }

  return (
    <div className="flex flex-col md:flex-row h-[68vh] min-h-[420px] rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] overflow-hidden">
      {/* Left list (single configured left field) */}
      <div className="w-full md:w-[36%] max-h-[38vh] md:max-h-none border-b md:border-b-0 md:border-r border-[var(--border-default)] overflow-y-auto flex flex-col">
        <div className="sticky top-0 z-10 px-3 py-2 bg-[var(--bg-canvas)] border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)] truncate">
            {leftField?.label || 'Item'} ({records.length})
          </span>
          {onConfigureSplit && (
            <button
              type="button"
              onClick={onConfigureSplit}
              className="text-[11px] text-[var(--accent)] hover:underline shrink-0 cursor-pointer"
            >
              Fields
            </button>
          )}
        </div>
        <div className="divide-y divide-[var(--border-subtle)]">
          {records.map((rec) => {
            const active = selectedRecord?.__id === rec.__id;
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
                <div className="text-[13px] truncate">{renderFieldValue(leftField, rec)}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right detail pane (single configured right field + quick edit) */}
      <div className="flex-1 overflow-y-auto flex flex-col">
        {selectedRecord ? (
          <>
            <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 bg-[var(--bg-canvas)]/50">
              <div className="min-w-0">
                <div className="text-[11px] uppercase tracking-wide text-[var(--text-muted)] font-semibold">
                  {rightField?.label || 'Details'}
                </div>
                <div className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                  {renderFieldValue(leftField, selectedRecord)}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setZoomDetail(true)}
                  className="p-1.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
                  title="Zoom full screen"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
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
            <div className="p-5 flex-1 text-[14px] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap break-words">
              {renderTextWithStudioMentions(renderFieldValue(rightField, selectedRecord))}
            </div>
          </>
        ) : (
          <div className="p-8 text-center text-[13px] text-[var(--text-muted)]">Select an item on the left</div>
        )}
      </div>

      {/* Full-screen zoom preview */}
      {zoomDetail && selectedRecord && (
        <div className="fixed inset-0 z-[110] bg-[var(--bg-surface)] flex flex-col">
          <div className="px-4 py-3 border-b border-[var(--border-default)] flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] uppercase tracking-wide text-[var(--text-muted)] font-semibold">
                {rightField?.label || 'Details'}
              </div>
              <div className="text-[15px] font-bold text-[var(--text-primary)] truncate">
                {renderFieldValue(leftField, selectedRecord)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setZoomDetail(false)}
              className="p-2 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] cursor-pointer"
              aria-label="Close full-screen preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-6 max-w-4xl mx-auto w-full text-[15px] leading-7 whitespace-pre-wrap break-words text-[var(--text-primary)]">
            {renderTextWithStudioMentions(renderFieldValue(rightField, selectedRecord))}
          </div>
        </div>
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

  const dataFields = useMemo(
    () => library.fields.filter((f) => !isLayoutFieldType(f.type)),
    [library.fields]
  );

  const imgField = useMemo(
    () =>
      dataFields.find((f) => f.options?.isGalleryPlaceholder) ||
      dataFields.find((f) => f.type === 'camera' || f.type === 'draw'),
    [dataFields]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (records.length === 0) return;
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
  const imgVal = imgField ? current[imgField.key] : null;
  const imgSrc =
    typeof imgVal === 'string' && (imgVal.startsWith('data:image') || imgVal.startsWith('http'))
      ? imgVal
      : Array.isArray(imgVal) && typeof imgVal[0] === 'string' && imgVal[0].startsWith('data:image')
      ? imgVal[0]
      : null;

  const detailFields = dataFields.filter((f) => f.key !== imgField?.key && !f.isTitle).slice(0, 8);

  const containerCls = fullscreen
    ? 'fixed inset-0 z-[120] flex flex-col p-4 sm:p-8'
    : 'rounded-2xl border border-[var(--border-default)] flex flex-col min-h-[65vh] p-4 sm:p-6';

  const themeCls = darkSlide
    ? 'bg-[#0b0f17] text-[#f1f5f9] border-[#232c3f]'
    : 'bg-white dark:bg-[#131926] text-[#101828] dark:text-[#f1f5f9]';

  return (
    <div className={`${containerCls} ${themeCls} justify-between gap-4`}>
      {/* Top deck bar */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[12px] font-medium opacity-75">
          <Presentation className="w-4 h-4" />
          <span>{library.name}</span>
          <span>·</span>
          <span className="font-mono">
            Slide {safeIdx + 1} / {records.length}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {onEditRecord && (
            <button
              type="button"
              onClick={() => onEditRecord(current)}
              className="p-1.5 rounded-lg border border-current/20 hover:bg-current/10 cursor-pointer"
              title="Edit record"
            >
              <Edit3 className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setDarkSlide((d) => !d)}
            className="p-1.5 rounded-lg border border-current/20 hover:bg-current/10 cursor-pointer"
            title="Toggle slide theme"
          >
            {darkSlide ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setFullscreen((f) => !f)}
            className="p-1.5 rounded-lg border border-current/20 hover:bg-current/10 cursor-pointer"
            title={fullscreen ? 'Exit full screen' : 'Present full screen'}
          >
            {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Main slide canvas */}
      <div className="flex-1 flex flex-col lg:flex-row items-center justify-center gap-6 max-w-5xl mx-auto w-full py-4">
        {imgSrc && (
          <div className="w-full lg:w-[42%] flex justify-center">
            <img
              src={imgSrc}
              alt={title}
              className="max-h-[42vh] w-auto rounded-xl object-cover border border-current/15 shadow-lg"
            />
          </div>
        )}
        <div className={`w-full ${imgSrc ? 'lg:w-[58%]' : ''} space-y-5`}>
          <h2 className="text-2xl sm:text-4xl font-bold tracking-tight leading-tight">
            {title}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {detailFields.map((f) => {
              const raw = current[f.key];
              if (raw === null || raw === undefined || raw === '') return null;
              return (
                <div
                  key={f.key}
                  className="rounded-xl p-3 border border-current/15 bg-current/[0.03]"
                >
                  <div className="text-[11px] uppercase tracking-wider font-semibold opacity-60">
                    {f.label}
                  </div>
                  <div className="text-[14px] font-medium mt-0.5 break-words">
                    {formatCellText(raw, f)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Navigation bar */}
      <div className="flex items-center justify-between gap-3 pt-2 border-t border-current/10">
        <button
          type="button"
          disabled={safeIdx === 0}
          onClick={() => setIndex((i) => Math.max(0, i - 1))}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-current/20 text-[12.5px] font-medium disabled:opacity-35 cursor-pointer"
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
          className="flex-1 max-w-xs accent-[#1d5ce0]"
          aria-label="Jump to slide"
        />
        <button
          type="button"
          disabled={safeIdx >= records.length - 1}
          onClick={() => setIndex((i) => Math.min(records.length - 1, i + 1))}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1d5ce0] text-white text-[12.5px] font-medium disabled:opacity-35 cursor-pointer"
        >
          <span>Next</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
