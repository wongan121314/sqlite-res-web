/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  Download,
  FileJson,
  FileSpreadsheet,
  Image as ImageIcon,
  LayoutDashboard,
  Maximize2,
  Pin,
  PinOff,
  Plus,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { LibraryDef, RecordRow } from '../types/database';
import { SavedChartDef, aggregateChartData } from './LibraryChartsPanel';
import { SvgChart } from './SvgChart';

interface DashboardViewProps {
  allLibraries: LibraryDef[];
  allRecords: Record<string, RecordRow[]>;
  savedCharts: SavedChartDef[];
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

export function DashboardView({
  allLibraries,
  allRecords,
  savedCharts,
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
            <button
              type="button"
              onClick={onOpenCharts}
              className="h-8 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5"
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
          <StatCard label="All saved charts" value={savedCharts.length} />
        </div>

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
