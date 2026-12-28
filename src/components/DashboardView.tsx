/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Bot,
  CheckSquare,
  Clock,
  Download,
  FileJson,
  FileSpreadsheet,
  Image as ImageIcon,
  LayoutDashboard,
  Loader2,
  Maximize2,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  DashboardSummaryDef,
  DashboardSummaryRefresh,
  LibraryDef,
  RecordRow,
} from '../types/database';
import { SavedChartDef, aggregateChartData } from './LibraryChartsPanel';
import { SvgChart } from './SvgChart';
import { MarkdownRenderer } from './MarkdownRenderer';

interface DashboardViewProps {
  allLibraries: LibraryDef[];
  allRecords: Record<string, RecordRow[]>;
  savedCharts: SavedChartDef[];
  summaries?: DashboardSummaryDef[];
  refreshingSummaryIds?: string[];
  isOnline?: boolean;
  onAddSummary?: (input: {
    title: string;
    libraryId: string;
    prompt: string;
    refreshSchedule: DashboardSummaryRefresh;
  }) => Promise<void> | void;
  onUpdateSummary?: (
    id: string,
    patch: {
      title: string;
      libraryId: string;
      prompt: string;
      refreshSchedule: DashboardSummaryRefresh;
    },
    refreshNow?: boolean
  ) => Promise<void> | void;
  onDeleteSummary?: (id: string) => void;
  onRefreshSummary?: (id: string) => Promise<void> | void;
  onToggleDashboard: (chartId: string) => void;
  onRemoveManyFromDashboard: (chartIds: string[]) => void;
  onDeleteChart: (chartId: string) => void;
  onDeleteManyCharts: (chartIds: string[]) => void;
  onOpenCharts: () => void;
  onNotify?: (msg: string) => void;
}

function safeFileName(title: string): string {
  return (title || 'chart').replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '').toLowerCase() || 'chart';
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportChartSvg(svgId: string, title: string): boolean {
  const el = document.getElementById(svgId);
  if (!el) return false;
  const xml = new XMLSerializer().serializeToString(el);
  triggerDownload(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }), `${safeFileName(title)}.svg`);
  return true;
}

function exportChartPng(svgId: string, title: string): Promise<boolean> {
  return new Promise((resolve) => {
    const el = document.getElementById(svgId) as SVGSVGElement | null;
    if (!el) return resolve(false);
    const xml = new XMLSerializer().serializeToString(el);
    const vb = el.viewBox?.baseVal;
    const width = vb && vb.width ? vb.width * 2 : 1360;
    const height = vb && vb.height ? vb.height * 2 : 580;
    const svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        return resolve(false);
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(url);
      canvas.toBlob((blob) => {
        if (!blob) return resolve(false);
        triggerDownload(blob, `${safeFileName(title)}.png`);
        resolve(true);
      }, 'image/png');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(false);
    };
    img.src = url;
  });
}

function exportChartCsv(
  chart: SavedChartDef,
  data: ReturnType<typeof aggregateChartData>
) {
  const esc = (v: unknown) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines: string[] = [];
  if (chart.chartType === 'scatter' || chart.chartType === 'bubble') {
    lines.push('label,group,x,y,size');
    data.scatterPoints.forEach((p) => {
      lines.push([p.label, p.group, p.x, p.y, p.r ?? ''].map(esc).join(','));
    });
  } else if (chart.chartType === 'boxplot') {
    lines.push('label,count,min,q1,median,q3,max');
    data.boxStats.forEach((b) => {
      lines.push([b.label, b.count, b.min, b.q1, b.median, b.q3, b.max].map(esc).join(','));
    });
  } else {
    lines.push('label,group,value');
    data.points.forEach((p) => {
      lines.push([p.label, p.group, p.value].map(esc).join(','));
    });
  }
  triggerDownload(new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' }), `${safeFileName(chart.title)}.csv`);
}

const REFRESH_LABELS: Record<DashboardSummaryRefresh, string> = {
  manual: 'Manual only',
  on_online: 'Whenever online',
  daily_online: 'Daily while online',
};

const SUMMARY_PROMPT_EXAMPLES = [
  'Summarize key totals, top categories, and recent activity.',
  'Highlight overdue items, open tasks, or entries needing attention.',
  'Compare counts and averages across statuses and dates.',
];

export function DashboardView({
  allLibraries,
  allRecords,
  savedCharts,
  summaries = [],
  refreshingSummaryIds = [],
  isOnline = true,
  onAddSummary,
  onUpdateSummary,
  onDeleteSummary,
  onRefreshSummary,
  onToggleDashboard,
  onRemoveManyFromDashboard,
  onDeleteChart,
  onDeleteManyCharts,
  onOpenCharts,
  onNotify,
}: DashboardViewProps) {
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [openExportId, setOpenExportId] = useState<string | null>(null);
  const [showUnpinned, setShowUnpinned] = useState(false);
  const [previewChartId, setPreviewChartId] = useState<string | null>(null);

  // AI Summary Modal State
  const [summaryModalOpen, setSummaryModalOpen] = useState(false);
  const [editingSummaryId, setEditingSummaryId] = useState<string | null>(null);
  const [sumLibId, setSumLibId] = useState<string>(allLibraries[0]?.id || '');
  const [sumTitle, setSumTitle] = useState('');
  const [sumPrompt, setSumPrompt] = useState('');
  const [sumSchedule, setSumSchedule] = useState<DashboardSummaryRefresh>('on_online');
  const [sumSubmitting, setSumSubmitting] = useState(false);

  const openNewSummaryModal = () => {
    setEditingSummaryId(null);
    setSumLibId(allLibraries[0]?.id || '');
    setSumTitle('');
    setSumPrompt('');
    setSumSchedule('on_online');
    setSummaryModalOpen(true);
  };

  const openEditSummaryModal = (s: DashboardSummaryDef) => {
    setEditingSummaryId(s.id);
    setSumLibId(s.libraryId || allLibraries[0]?.id || '');
    setSumTitle(s.title);
    setSumPrompt(s.prompt);
    setSumSchedule(s.refreshSchedule);
    setSummaryModalOpen(true);
  };

  const handleSaveSummaryForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetLibId = sumLibId || allLibraries[0]?.id || '';
    const targetLib = allLibraries.find((l) => l.id === targetLibId);
    const cleanPrompt = sumPrompt.trim();
    if (!targetLibId || !cleanPrompt || sumSubmitting) return;
    const cleanTitle = sumTitle.trim() || `${targetLib?.name || 'Library'} Summary`;
    setSumSubmitting(true);
    try {
      if (editingSummaryId && onUpdateSummary) {
        await onUpdateSummary(
          editingSummaryId,
          {
            title: cleanTitle,
            libraryId: targetLibId,
            prompt: cleanPrompt,
            refreshSchedule: sumSchedule,
          },
          true
        );
      } else if (onAddSummary) {
        await onAddSummary({
          title: cleanTitle,
          libraryId: targetLibId,
          prompt: cleanPrompt,
          refreshSchedule: sumSchedule,
        });
      }
      setSummaryModalOpen(false);
    } finally {
      setSumSubmitting(false);
    }
  };

  useEffect(() => {
    if (!previewChartId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewChartId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewChartId]);

  const previewChart = useMemo(
    () => savedCharts.find((c) => c.id === previewChartId) || null,
    [savedCharts, previewChartId]
  );

  const dashboardCharts = useMemo(
    () => savedCharts.filter((c) => c.onDashboard !== false),
    [savedCharts]
  );
  const unpinnedCharts = useMemo(
    () => savedCharts.filter((c) => c.onDashboard === false),
    [savedCharts]
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === dashboardCharts.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(dashboardCharts.map((c) => c.id));
    }
  };

  const handleBulkExportJson = () => {
    const targets = dashboardCharts.filter((c) =>
      selectedIds.length > 0 ? selectedIds.includes(c.id) : true
    );
    const payload = targets.map((c) => {
      const lib = allLibraries.find((l) => l.id === c.libraryId);
      return {
        ...c,
        libraryName: lib?.name || 'Unknown',
        data: aggregateChartData(c, lib, allLibraries, allRecords),
      };
    });
    triggerDownload(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }),
      `fieldbase_dashboard_${new Date().toISOString().slice(0, 10)}.json`
    );
    onNotify?.(`Exported ${targets.length} chart(s) as JSON`);
  };

  const handleBulkExportCsv = () => {
    const targets = dashboardCharts.filter((c) =>
      selectedIds.length > 0 ? selectedIds.includes(c.id) : true
    );
    const esc = (v: unknown) => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = ['chart_title,library,chart_type,label,group,value'];
    targets.forEach((c) => {
      const lib = allLibraries.find((l) => l.id === c.libraryId);
      const data = aggregateChartData(c, lib, allLibraries, allRecords);
      if (c.chartType === 'scatter' || c.chartType === 'bubble') {
        data.scatterPoints.forEach((p) => {
          lines.push([c.title, lib?.name || '', c.chartType, p.label, p.group, `${p.x}:${p.y}`].map(esc).join(','));
        });
      } else if (c.chartType === 'boxplot') {
        data.boxStats.forEach((b) => {
          lines.push([c.title, lib?.name || '', c.chartType, b.label, 'median', b.median].map(esc).join(','));
        });
      } else {
        data.points.forEach((p) => {
          lines.push([c.title, lib?.name || '', c.chartType, p.label, p.group, p.value].map(esc).join(','));
        });
      }
    });
    triggerDownload(
      new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' }),
      `fieldbase_dashboard_${new Date().toISOString().slice(0, 10)}.csv`
    );
    onNotify?.(`Exported ${targets.length} chart(s) as CSV`);
  };

  const totalRecords = useMemo(
    () => Object.values(allRecords).reduce((sum, list) => sum + list.length, 0),
    [allRecords]
  );

  return (
    <main className="flex-1 min-h-0 overflow-y-auto bg-[var(--bg-canvas)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 pb-24 space-y-5">
        {/* Header */}
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <LayoutDashboard className="w-5 h-5 text-[var(--accent)] shrink-0" />
              <h1 className="text-[20px] font-bold tracking-tight text-[var(--text-primary)]">
                Dashboard
              </h1>
            </div>
            <p className="text-[13px] text-[var(--text-muted)] mt-0.5">
              {dashboardCharts.length} pinned chart{dashboardCharts.length === 1 ? '' : 's'} across{' '}
              {allLibraries.length} librar{allLibraries.length === 1 ? 'y' : 'ies'} · {totalRecords.toLocaleString()} records
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {dashboardCharts.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setSelectMode((m) => !m);
                    setSelectedIds([]);
                  }}
                  className={`h-8 px-3 rounded-lg border text-[12.5px] font-medium inline-flex items-center gap-1.5 ${
                    selectMode
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  {selectMode ? 'Done' : 'Select'}
                </button>
                <button
                  type="button"
                  onClick={handleBulkExportJson}
                  className="h-8 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1.5"
                >
                  <FileJson className="w-3.5 h-3.5" />
                  JSON
                </button>
                <button
                  type="button"
                  onClick={handleBulkExportCsv}
                  className="h-8 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1.5"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  CSV
                </button>
              </>
            )}
            {onAddSummary && allLibraries.length > 0 && (
              <button
                type="button"
                onClick={openNewSummaryModal}
                className="h-8 px-3 rounded-lg border border-[var(--accent)] bg-[var(--bg-surface)] text-[var(--accent)] hover:bg-[var(--accent-soft)] text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                New AI Summary
              </button>
            )}
            <button
              type="button"
              onClick={onOpenCharts}
              className="h-8 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Chart
            </button>
          </div>
        </header>

        {/* Selection Toolbar */}
        {selectMode && dashboardCharts.length > 0 && (
          <div className="rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/30 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[12.5px] text-[var(--text-primary)]">
              <button
                type="button"
                onClick={toggleSelectAll}
                className="font-medium text-[var(--accent)] hover:underline inline-flex items-center gap-1.5"
              >
                {selectedIds.length === dashboardCharts.length ? (
                  <CheckSquare className="w-4 h-4" />
                ) : (
                  <Square className="w-4 h-4" />
                )}
                {selectedIds.length === dashboardCharts.length ? 'Deselect all' : 'Select all'}
              </button>
              <span className="text-[var(--text-muted)]">·</span>
              <span className="font-medium">{selectedIds.length} selected</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={selectedIds.length === 0}
                onClick={() => {
                  onRemoveManyFromDashboard(selectedIds);
                  setSelectedIds([]);
                  setSelectMode(false);
                }}
                className="h-7 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 inline-flex items-center gap-1"
              >
                <PinOff className="w-3.5 h-3.5" /> Remove from dashboard
              </button>
              <button
                type="button"
                disabled={selectedIds.length === 0}
                onClick={handleBulkExportJson}
                className="h-7 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 inline-flex items-center gap-1"
              >
                <FileJson className="w-3.5 h-3.5" /> Export JSON
              </button>
              <button
                type="button"
                disabled={selectedIds.length === 0}
                onClick={handleBulkExportCsv}
                className="h-7 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 inline-flex items-center gap-1"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> Export CSV
              </button>
              <button
                type="button"
                disabled={selectedIds.length === 0}
                onClick={() => {
                  onDeleteManyCharts(selectedIds);
                  setSelectedIds([]);
                  setSelectMode(false);
                }}
                className="h-7 px-2.5 rounded-lg bg-[var(--danger)] text-white text-[12px] font-medium disabled:opacity-40 inline-flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            </div>
          </div>
        )}

        {/* Quick stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <StatCard label="Libraries" value={allLibraries.length} />
          <StatCard label="Total records" value={totalRecords} />
          <StatCard label="Pinned charts" value={dashboardCharts.length} />
          <StatCard label="AI summaries" value={summaries.length} />
        </div>

        {/* AI Summary Cards */}
        {(onAddSummary || summaries.length > 0) && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bot className="w-4 h-4 text-[var(--accent)]" />
                <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                  AI Summary Cards
                </h2>
                <span className="font-mono text-[11.5px] text-[var(--text-muted)]">
                  ({summaries.length})
                </span>
              </div>
              {onAddSummary && allLibraries.length > 0 && summaries.length > 0 && (
                <button
                  type="button"
                  onClick={openNewSummaryModal}
                  className="h-7 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[12px] font-medium text-[var(--accent)] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Summary
                </button>
              )}
            </div>

            {summaries.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] px-5 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                    Create AI-generated summary cards
                  </div>
                  <p className="text-[12.5px] text-[var(--text-muted)]">
                    Pick any library, describe what to summarize, and choose whether it refreshes manually, whenever online, or once a day while online.
                  </p>
                </div>
                {onAddSummary && allLibraries.length > 0 && (
                  <button
                    type="button"
                    onClick={openNewSummaryModal}
                    className="h-8 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" /> Create Summary Card
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {summaries.map((s) => {
                  const lib = allLibraries.find((l) => l.id === s.libraryId);
                  const isRefreshing = refreshingSummaryIds.includes(s.id);
                  return (
                    <article
                      key={s.id}
                      className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] overflow-hidden flex flex-col"
                    >
                      <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <Sparkles className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                            <h3 className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                              {s.title}
                            </h3>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--text-muted)] mt-0.5">
                            <span>{lib?.name || 'Unknown library'}</span>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {REFRESH_LABELS[s.refreshSchedule] || 'Manual only'}
                            </span>
                            {s.lastRefreshedAt && (
                              <>
                                <span>·</span>
                                <span>Updated {new Date(s.lastRefreshedAt).toLocaleString()}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {onRefreshSummary && (
                            <button
                              type="button"
                              disabled={isRefreshing || !isOnline}
                              onClick={() => void onRefreshSummary(s.id)}
                              className="h-7 px-2 rounded-md border border-[var(--border-default)] text-[11.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-45 inline-flex items-center gap-1 cursor-pointer"
                              title={!isOnline ? 'Offline — connect to refresh summary' : 'Refresh AI summary'}
                            >
                              {isRefreshing ? (
                                <Loader2 className="w-3 h-3 animate-spin text-[var(--accent)]" />
                              ) : (
                                <RefreshCw className="w-3 h-3" />
                              )}
                              <span className="hidden sm:inline">{isRefreshing ? 'Refreshing' : 'Refresh'}</span>
                            </button>
                          )}
                          {onUpdateSummary && (
                            <button
                              type="button"
                              onClick={() => openEditSummaryModal(s)}
                              className="p-1.5 rounded-md text-[var(--text-faint)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                              title="Edit summary card"
                              aria-label="Edit summary card"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {onDeleteSummary && (
                            <button
                              type="button"
                              onClick={() => onDeleteSummary(s.id)}
                              className="p-1.5 rounded-md text-[var(--text-faint)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
                              title="Delete summary card"
                              aria-label="Delete summary card"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="px-4 py-3.5 text-[13px] text-[var(--text-primary)] flex-1">
                        {isRefreshing && !s.summaryText ? (
                          <div className="flex items-center gap-2 text-[var(--text-muted)] py-3">
                            <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                            Generating AI summary...
                          </div>
                        ) : s.summaryText ? (
                          <MarkdownRenderer content={s.summaryText} />
                        ) : (
                          <p className="text-[12.5px] text-[var(--text-muted)] italic">
                            No summary generated yet. {isOnline ? 'Click Refresh to generate.' : 'Connect to the internet and click Refresh.'}
                          </p>
                        )}
                      </div>

                      <div className="px-4 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 text-[11px] text-[var(--text-muted)] truncate">
                        Prompt: {s.prompt}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Charts grid */}
        {dashboardCharts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] py-14 px-6 text-center space-y-3">
            <LayoutDashboard className="w-9 h-9 mx-auto text-[var(--text-faint)]" />
            <div className="text-[15px] font-semibold text-[var(--text-primary)]">
              No charts on your dashboard yet
            </div>
            <p className="text-[13px] text-[var(--text-muted)] max-w-md mx-auto">
              Create bar, line, area, pie, doughnut, polar area, scatter, bubble, radar, heatmap, or
              box plot charts and pin them here for quick analysis and export.
            </p>
            <button
              type="button"
              onClick={onOpenCharts}
              className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-semibold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Create Your First Chart
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {dashboardCharts.map((chart) => {
              const lib = allLibraries.find((l) => l.id === chart.libraryId);
              const data = aggregateChartData(chart, lib, allLibraries, allRecords);
              const svgId = `fb-dash-chart-${chart.id}`;
              const isSelected = selectedIds.includes(chart.id);
              const isExportOpen = openExportId === chart.id;

              return (
                <article
                  key={chart.id}
                  onClick={selectMode ? () => toggleSelect(chart.id) : undefined}
                  className={`rounded-2xl bg-[var(--bg-surface)] border overflow-hidden flex flex-col transition-all ${
                    selectMode ? 'cursor-pointer' : ''
                  } ${
                    isSelected
                      ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/25'
                      : 'border-[var(--border-default)]'
                  }`}
                >
                  <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {selectMode && (
                        <span className="text-[var(--accent)] shrink-0">
                          {isSelected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                        </span>
                      )}
                      <div className="min-w-0">
                        <h2 className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                          {chart.title}
                        </h2>
                        <div className="text-[11.5px] text-[var(--text-muted)] truncate">
                          {lib?.name || 'Unknown library'} · {chart.chartType} · {chart.agg}
                        </div>
                      </div>
                    </div>

                    {!selectMode && (
                      <div className="flex items-center gap-1 shrink-0 relative">
                        <button
                          type="button"
                          onClick={() => setOpenExportId(isExportOpen ? null : chart.id)}
                          className="h-7 px-2 rounded-md border border-[var(--border-default)] text-[11.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1"
                          title="Export chart"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Export</span>
                        </button>
                        {isExportOpen && (
                          <div className="absolute right-0 top-8 z-30 w-44 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] shadow-lg p-1.5 text-[12px]">
                            <button
                              type="button"
                              onClick={() => {
                                exportChartSvg(svgId, chart.title);
                                setOpenExportId(null);
                                onNotify?.('Exported chart as SVG');
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 text-[var(--text-primary)]"
                            >
                              <Download className="w-3.5 h-3.5" /> SVG Vector
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const ok = await exportChartPng(svgId, chart.title);
                                setOpenExportId(null);
                                onNotify?.(ok ? 'Exported chart as PNG' : 'Could not export PNG');
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 text-[var(--text-primary)]"
                            >
                              <ImageIcon className="w-3.5 h-3.5" /> PNG Image
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                exportChartCsv(chart, data);
                                setOpenExportId(null);
                                onNotify?.('Exported chart data as CSV');
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 text-[var(--text-primary)]"
                            >
                              <FileSpreadsheet className="w-3.5 h-3.5" /> CSV Data
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                triggerDownload(
                                  new Blob([JSON.stringify({ ...chart, data }, null, 2)], {
                                    type: 'application/json;charset=utf-8',
                                  }),
                                  `${safeFileName(chart.title)}.json`
                                );
                                setOpenExportId(null);
                                onNotify?.('Exported chart as JSON');
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 text-[var(--text-primary)]"
                            >
                              <FileJson className="w-3.5 h-3.5" /> JSON Data
                            </button>
                            <button
                              type="button"
                              onClick={() => setOpenExportId(null)}
                              className="w-full mt-1 pt-1 border-t border-[var(--border-subtle)] px-2.5 py-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center justify-center gap-1"
                            >
                              <X className="w-3 h-3" /> Close
                            </button>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => setPreviewChartId(chart.id)}
                          className="p-1.5 rounded-md text-[var(--text-faint)] hover:text-[var(--accent)] hover:bg-[var(--bg-hover)] cursor-pointer"
                          title="Preview full screen"
                          aria-label="Preview chart full screen"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleDashboard(chart.id)}
                          className="p-1.5 rounded-md text-[var(--text-faint)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                          title="Remove from dashboard"
                        >
                          <PinOff className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteChart(chart.id)}
                          className="p-1.5 rounded-md text-[var(--text-faint)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                          title="Delete chart permanently"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div
                    role={!selectMode ? 'button' : undefined}
                    tabIndex={!selectMode ? 0 : undefined}
                    onClick={!selectMode ? () => setPreviewChartId(chart.id) : undefined}
                    onKeyDown={
                      !selectMode
                        ? (e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setPreviewChartId(chart.id);
                            }
                          }
                        : undefined
                    }
                    title={!selectMode ? 'Click to preview full screen' : undefined}
                    className={`p-4 bg-white text-[#1f2937] ${!selectMode ? 'cursor-zoom-in hover:bg-[#f9fafb] transition-colors' : ''}`}
                  >
                    <SvgChart
                      svgId={svgId}
                      chartType={chart.chartType}
                      points={data.points}
                      scatterPoints={data.scatterPoints}
                      boxStats={data.boxStats}
                      seriesNames={data.seriesNames}
                      palette={chart.palette}
                      showValues={chart.showValues}
                      height={240}
                    />
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Unpinned charts drawer */}
        {unpinnedCharts.length > 0 && (
          <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowUnpinned((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-[var(--bg-hover)]"
            >
              <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                Saved charts not on dashboard ({unpinnedCharts.length})
              </span>
              <span className="text-[12px] text-[var(--accent)] font-medium">
                {showUnpinned ? 'Hide' : 'Show'}
              </span>
            </button>
            {showUnpinned && (
              <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
                {unpinnedCharts.map((c) => {
                  const lib = allLibraries.find((l) => l.id === c.libraryId);
                  return (
                    <div key={c.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                          {c.title}
                        </div>
                        <div className="text-[11.5px] text-[var(--text-muted)]">
                          {lib?.name || 'Unknown'} · {c.chartType}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleDashboard(c.id)}
                          className="h-7 px-2.5 rounded-lg border border-[var(--accent)] text-[var(--accent)] hover:bg-[var(--accent-soft)] text-[12px] font-medium inline-flex items-center gap-1"
                        >
                          <Pin className="w-3 h-3" /> Pin
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteChart(c.id)}
                          className="p-1.5 rounded-md text-[var(--text-faint)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                          title="Delete chart"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Full-screen Chart Preview Modal */}
      {previewChart && (() => {
        const lib = allLibraries.find((l) => l.id === previewChart.libraryId);
        const data = aggregateChartData(previewChart, lib, allLibraries, allRecords);
        const fullSvgId = `fb-dash-chart-full-${previewChart.id}`;
        return (
          <div
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-label={`Full-screen preview of ${previewChart.title}`}
            onClick={() => setPreviewChartId(null)}
          >
            <div
              className="w-full max-w-6xl max-h-[92vh] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-2xl flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <h2 className="text-[17px] font-bold text-[var(--text-primary)] truncate">
                    {previewChart.title}
                  </h2>
                  <p className="text-[12px] text-[var(--text-muted)]">
                    {lib?.name || 'Unknown library'} · {previewChart.chartType} · {previewChart.agg}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      exportChartSvg(fullSvgId, previewChart.title);
                      onNotify?.('Exported chart as SVG');
                    }}
                    className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> SVG
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await exportChartPng(fullSvgId, previewChart.title);
                      onNotify?.(ok ? 'Exported chart as PNG' : 'Could not export PNG');
                    }}
                    className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" /> PNG
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportChartCsv(previewChart, data);
                      onNotify?.('Exported chart data as CSV');
                    }}
                    className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" /> CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerDownload(
                        new Blob([JSON.stringify({ ...previewChart, data }, null, 2)], {
                          type: 'application/json;charset=utf-8',
                        }),
                        `${safeFileName(previewChart.title)}.json`
                      );
                      onNotify?.('Exported chart as JSON');
                    }}
                    className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileJson className="w-3.5 h-3.5" /> JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewChartId(null)}
                    className="h-8 w-8 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] inline-flex items-center justify-center ml-1 cursor-pointer"
                    title="Close full-screen preview (Esc)"
                    aria-label="Close full-screen preview"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="flex-1 min-h-0 overflow-auto bg-white text-[#1f2937] p-6">
                <SvgChart
                  svgId={fullSvgId}
                  chartType={previewChart.chartType}
                  points={data.points}
                  scatterPoints={data.scatterPoints}
                  boxStats={data.boxStats}
                  seriesNames={data.seriesNames}
                  palette={previewChart.palette}
                  showValues={previewChart.showValues}
                  height={480}
                />
              </div>
            </div>
          </div>
        );
      })()}
      {/* Create / Edit AI Summary Modal */}
      {summaryModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingSummaryId ? 'Edit AI Summary Card' : 'New AI Summary Card'}
          onClick={() => setSummaryModalOpen(false)}
        >
          <form
            onSubmit={(e) => void handleSaveSummaryForm(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-2xl overflow-hidden flex flex-col"
          >
            <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[var(--accent)]" />
                <h2 className="text-[15px] font-bold text-[var(--text-primary)]">
                  {editingSummaryId ? 'Edit AI Summary Card' : 'New AI Summary Card'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSummaryModalOpen(false)}
                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)] cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto max-h-[75vh]">
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5">
                  Library to summarize
                </label>
                <select
                  value={sumLibId}
                  onChange={(e) => setSumLibId(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                >
                  {allLibraries.map((lib) => (
                    <option key={lib.id} value={lib.id}>
                      {lib.name} ({(allRecords[lib.id] || []).length} records)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5">
                  Card title
                </label>
                <input
                  type="text"
                  value={sumTitle}
                  onChange={(e) => setSumTitle(e.target.value)}
                  placeholder="e.g., Monthly Expense Highlights"
                  className="w-full h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5">
                  What should AI summarize?
                </label>
                <textarea
                  rows={3}
                  required
                  value={sumPrompt}
                  onChange={(e) => setSumPrompt(e.target.value)}
                  placeholder="Describe the metrics, highlights, or breakdown you want summarized..."
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] resize-y"
                />
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {SUMMARY_PROMPT_EXAMPLES.map((ex) => (
                    <button
                      key={ex}
                      type="button"
                      onClick={() => setSumPrompt(ex)}
                      className="px-2 py-0.5 rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] hover:border-[var(--accent)] text-[11px] text-[var(--text-secondary)] cursor-pointer text-left"
                    >
                      {ex}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5">
                  Automatic refresh schedule
                </label>
                <select
                  value={sumSchedule}
                  onChange={(e) => setSumSchedule(e.target.value as DashboardSummaryRefresh)}
                  className="w-full h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                >
                  <option value="on_online">Whenever device is online</option>
                  <option value="daily_online">Once a day while online</option>
                  <option value="manual">Manual refresh only</option>
                </select>
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                  Summaries always stay cached for offline viewing and refresh automatically based on your choice.
                </p>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSummaryModalOpen(false)}
                className="h-9 px-3.5 rounded-lg border border-[var(--border-default)] text-[12.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sumSubmitting || !sumPrompt.trim()}
                className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {sumSubmitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Saving…
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" /> {editingSummaryId ? 'Save & Refresh' : 'Create & Generate'}
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] px-4 py-3">
      <div className="text-[11px] font-medium text-[var(--text-muted)]">{label}</div>
      <div className="text-[20px] font-bold tracking-tight text-[var(--text-primary)] tabular-nums mt-0.5">
        {value.toLocaleString()}
      </div>
    </div>
  );
}
