/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { BarChart3, MessageSquare, Pin, PinOff, Plus, Trash2 } from 'lucide-react';
import {
  LibraryDef,
  RecordRow,
  isLayoutFieldType,
  summarizeRecordTitle,
  uid,
} from '../types/database';
import {
  BoxStat,
  COLOR_PALETTES,
  ChartAgg,
  ChartPoint,
  ChartType,
  ScatterPoint,
  SvgChart,
} from './SvgChart';
import { resolveFieldDisplayValue } from './LibraryViews';
import { normalizeDateForField } from '../utils/dateUtils';

export interface SavedChartDef {
  id: string;
  title: string;
  libraryId: string;
  chartType: ChartType;
  xFieldKey: string;
  yFieldKey: string;
  agg: ChartAgg;
  palette: string;
  showValues: boolean;
  onDashboard?: boolean;
  updatedAt?: string;
}

interface LibraryChartsPanelProps {
  mode: 'library' | 'global';
  library?: LibraryDef;
  allLibraries: LibraryDef[];
  allRecords: Record<string, RecordRow[]>;
  savedCharts: SavedChartDef[];
  onSaveChart: (chart: SavedChartDef) => void;
  onDeleteChart: (chartId: string) => void;
  onToggleDashboard?: (chartId: string) => void;
  onOpenComments?: () => void;
  commentCount?: number;
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

export function aggregateChartData(
  chart: SavedChartDef,
  lib: LibraryDef | undefined,
  allLibraries: LibraryDef[],
  allRecords: Record<string, RecordRow[]>
): {
  points: ChartPoint[];
  scatterPoints: ScatterPoint[];
  boxStats: BoxStat[];
  seriesNames: string[];
} {
  if (!lib) return { points: [], scatterPoints: [], boxStats: [], seriesNames: [] };
  const rows = allRecords[lib.id] || [];
  const dataFields = lib.fields.filter((f) => !isLayoutFieldType(f.type));
  const xField = dataFields.find((f) => f.key === chart.xFieldKey) || dataFields[0];
  const yField = dataFields.find((f) => f.key === chart.yFieldKey);

  if (!xField) return { points: [], scatterPoints: [], boxStats: [], seriesNames: [] };

  const toNumericFieldVal = (f: LibraryDef['fields'][number] | undefined, raw: unknown): number => {
    if (raw === null || raw === undefined || raw === '') return NaN;
    if (f?.type === 'year') {
      const yr = normalizeDateForField(raw, 'year');
      return /^\d{4}$/.test(yr) ? Number(yr) : NaN;
    }
    if (typeof raw === 'number') return raw;
    const cleaned = String(raw).replace(/[$,\s%]/g, '');
    return cleaned === '' ? NaN : Number(cleaned);
  };

  if (chart.chartType === 'scatter' || chart.chartType === 'bubble') {
    const sp: ScatterPoint[] = [];
    rows.forEach((row) => {
      const xv = toNumericFieldVal(xField, resolveFieldDisplayValue(xField, row, allLibraries, allRecords));
      const yv = yField
        ? toNumericFieldVal(yField, resolveFieldDisplayValue(yField, row, allLibraries, allRecords))
        : 0;
      if (Number.isFinite(xv) && Number.isFinite(yv)) {
        sp.push({
          x: xv,
          y: yv,
          r: chart.chartType === 'bubble' ? Math.max(1, Math.abs(yv || xv || 1)) : undefined,
          label: summarizeRecordTitle(lib, row),
          group: lib.name,
        });
      }
    });
    return { points: [], scatterPoints: sp, boxStats: [], seriesNames: [lib.name] };
  }

  const isDateAxis = ['date', 'datetime', 'month', 'week', 'year'].includes(xField.type);
  const isNumericAxis = ['year', 'integer', 'real', 'range', 'rating'].includes(xField.type);

  const buckets = new Map<string, number[]>();
  rows.forEach((row) => {
    const rawX = resolveFieldDisplayValue(xField, row, allLibraries, allRecords);
    let label: string;
    if (rawX === null || rawX === undefined || rawX === '') {
      label = '(Empty)';
    } else if (typeof rawX === 'object') {
      label = 'Attachment';
    } else if (isDateAxis) {
      label = normalizeDateForField(rawX, xField.type === 'datetime' ? 'date' : xField.type) || String(rawX);
    } else {
      label = String(rawX);
    }
    if (!buckets.has(label)) buckets.set(label, []);
    const numY = yField
      ? toNumericFieldVal(yField, resolveFieldDisplayValue(yField, row, allLibraries, allRecords))
      : 1;
    buckets.get(label)!.push(Number.isFinite(numY) ? numY : 0);
  });

  const sortByLabel = (a: string, b: string) => {
    if (a === '(Empty)') return 1;
    if (b === '(Empty)') return -1;
    if (isNumericAxis) {
      const na = Number(a);
      const nb = Number(b);
      if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
    }
    return a.localeCompare(b, undefined, { numeric: true });
  };

  if (chart.chartType === 'boxplot') {
    const boxStats: BoxStat[] = Array.from(buckets.entries())
      .map(([label, vals]) => {
        const sorted = [...vals].sort((a, b) => a - b);
        return {
          label,
          min: sorted[0] ?? 0,
          q1: quantile(sorted, 0.25),
          median: quantile(sorted, 0.5),
          q3: quantile(sorted, 0.75),
          max: sorted[sorted.length - 1] ?? 0,
          count: sorted.length,
        };
      })
      .sort((a, b) => (isDateAxis || isNumericAxis ? sortByLabel(a.label, b.label) : 0));
    return { points: [], scatterPoints: [], boxStats, seriesNames: [yField?.label || 'Value'] };
  }

  const points: ChartPoint[] = Array.from(buckets.entries()).map(([label, vals]) => {
    let value = vals.length;
    if (chart.agg === 'sum') value = vals.reduce((a, b) => a + b, 0);
    else if (chart.agg === 'avg') value = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
    else if (chart.agg === 'min') value = vals.length ? Math.min(...vals) : 0;
    else if (chart.agg === 'max') value = vals.length ? Math.max(...vals) : 0;
    return { label, value, group: yField?.label || 'Value' };
  });

  if (isDateAxis || isNumericAxis) {
    points.sort((a, b) => sortByLabel(a.label, b.label));
  }

  return { points, scatterPoints: [], boxStats: [], seriesNames: [yField?.label || 'Value'] };
}

export function LibraryChartsPanel({
  mode,
  library,
  allLibraries,
  allRecords,
  savedCharts,
  onSaveChart,
  onDeleteChart,
  onToggleDashboard,
  onOpenComments,
  commentCount,
}: LibraryChartsPanelProps) {
  const defaultLib = library || allLibraries[0];
  const [selectedLibId, setSelectedLibId] = useState(defaultLib?.id || '');
  const activeLib =
    mode === 'library' && library
      ? library
      : allLibraries.find((l) => l.id === selectedLibId) || allLibraries[0];

  const numericFields = useMemo(
    () =>
      activeLib
        ? activeLib.fields.filter((f) =>
            ['integer', 'real', 'range', 'rating', 'duration', 'formula', 'year'].includes(f.type)
          )
        : [],
    [activeLib]
  );

  const [title, setTitle] = useState('');
  const [chartType, setChartType] = useState<ChartType>('bar');
  const [xFieldKey, setXFieldKey] = useState(
    activeLib?.fields.find((f) => f.type === 'select')?.key || activeLib?.fields[0]?.key || ''
  );
  const [yFieldKey, setYFieldKey] = useState(numericFields[0]?.key || '');
  const [agg, setAgg] = useState<ChartAgg>('count');
  const [palette, setPalette] = useState('fieldbase');
  const [showValues, setShowValues] = useState(true);
  const [builderOpen, setBuilderOpen] = useState(true);

  const currentXKey = activeLib?.fields.some((f) => f.key === xFieldKey)
    ? xFieldKey
    : activeLib?.fields.find((f) => f.type === 'select')?.key || activeLib?.fields[0]?.key || '';
  const currentYKey = numericFields.some((f) => f.key === yFieldKey)
    ? yFieldKey
    : numericFields[0]?.key || '';

  const previewChart: SavedChartDef = {
    id: '__preview__',
    title: title.trim() || `${activeLib?.name || 'Library'} overview`,
    libraryId: activeLib?.id || '',
    chartType,
    xFieldKey: currentXKey,
    yFieldKey: agg === 'count' && !['scatter', 'bubble', 'boxplot'].includes(chartType) ? '' : currentYKey,
    agg,
    palette,
    showValues,
  };

  const previewData = useMemo(
    () => aggregateChartData(previewChart, activeLib, allLibraries, allRecords),
    [previewChart, activeLib, allLibraries, allRecords]
  );

  const visibleSaved = useMemo(
    () =>
      mode === 'library' && library
        ? savedCharts.filter((c) => c.libraryId === library.id)
        : savedCharts,
    [mode, library, savedCharts]
  );

  const handleSave = () => {
    if (!activeLib) return;
    onSaveChart({
      ...previewChart,
      id: uid('chart'),
      onDashboard: true,
      updatedAt: new Date().toISOString(),
    });
    setTitle('');
  };

  const INPUT_SM =
    'w-full h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]';

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--bg-canvas)] p-4 sm:p-6 space-y-6 min-h-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[18px] font-bold tracking-tight text-[var(--text-primary)]">
            {mode === 'library' && library ? `${library.name} Charts` : 'Charts & Analytics'}
          </h1>
          <p className="text-[13px] text-[var(--text-muted)]">
            Build bar, line, area, pie, doughnut, polar area, scatter, bubble, radar, heatmap, or box plot charts.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {mode === 'library' && onOpenComments && (
            <button
              type="button"
              onClick={onOpenComments}
              className={`h-8 px-2.5 rounded-lg text-[12.5px] font-medium inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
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
            onClick={() => setBuilderOpen((o) => !o)}
            className="h-8 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <BarChart3 className="w-3.5 h-3.5" />
            {builderOpen ? 'Hide Builder' : 'New Chart'}
          </button>
        </div>
      </div>

      {/* Builder */}
      {builderOpen && activeLib && (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] overflow-hidden grid grid-cols-1 lg:grid-cols-[300px_1fr]">
          <div className="p-4 border-b lg:border-b-0 lg:border-r border-[var(--border-subtle)] space-y-3 bg-[var(--bg-canvas)]/50">
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Chart Builder
            </div>

            {mode === 'global' && (
              <div>
                <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                  Library
                </label>
                <select
                  value={activeLib.id}
                  onChange={(e) => setSelectedLibId(e.target.value)}
                  className={INPUT_SM}
                >
                  {allLibraries.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={`${activeLib.name} by ${activeLib.fields.find((f) => f.key === currentXKey)?.label || 'field'}`}
                className={INPUT_SM}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                  Type
                </label>
                <select
                  value={chartType}
                  onChange={(e) => setChartType(e.target.value as ChartType)}
                  className={INPUT_SM}
                >
                  <option value="bar">Bar</option>
                  <option value="line">Line</option>
                  <option value="area">Area</option>
                  <option value="pie">Pie</option>
                  <option value="doughnut">Doughnut</option>
                  <option value="polar">Polar Area</option>
                  <option value="scatter">Scatter</option>
                  <option value="bubble">Bubble</option>
                  <option value="radar">Radar / Spider</option>
                  <option value="heatmap">Heatmap</option>
                  <option value="boxplot">Box Plot</option>
                </select>
              </div>
              <div>
                <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                  Aggregate
                </label>
                <select
                  value={agg}
                  disabled={chartType === 'scatter' || chartType === 'bubble' || chartType === 'boxplot'}
                  onChange={(e) => setAgg(e.target.value as ChartAgg)}
                  className={INPUT_SM}
                >
                  <option value="count">Count</option>
                  <option value="sum">Sum</option>
                  <option value="avg">Average</option>
                  <option value="min">Min</option>
                  <option value="max">Max</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                {chartType === 'scatter' || chartType === 'bubble' ? 'X-axis numeric field' : 'Group by (X-axis)'}
              </label>
              <select
                value={currentXKey}
                onChange={(e) => setXFieldKey(e.target.value)}
                className={INPUT_SM}
              >
                {activeLib.fields.filter((f) => !isLayoutFieldType(f.type)).map((f) => (
                  <option key={f.id} value={f.key}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>

            {(agg !== 'count' || chartType === 'scatter' || chartType === 'bubble' || chartType === 'boxplot') && (
              <div>
                <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                  Value field (Y-axis)
                </label>
                <select
                  value={currentYKey}
                  onChange={(e) => setYFieldKey(e.target.value)}
                  className={INPUT_SM}
                >
                  {numericFields.length === 0 ? (
                    <option value="">No numeric fields</option>
                  ) : (
                    numericFields.map((f) => (
                      <option key={f.id} value={f.key}>
                        {f.label}
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 items-center pt-1">
              <select
                value={palette}
                onChange={(e) => setPalette(e.target.value)}
                className={INPUT_SM}
                aria-label="Palette"
              >
                {Object.keys(COLOR_PALETTES).map((p) => (
                  <option key={p} value={p}>
                    {p.charAt(0).toUpperCase() + p.slice(1)}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showValues}
                  onChange={(e) => setShowValues(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                Labels
              </label>
            </div>

            <button
              type="button"
              onClick={handleSave}
              className="w-full h-9 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Save to Dashboard
            </button>
          </div>

          <div className="p-4 sm:p-6 flex flex-col justify-center bg-white text-[#1f2937] min-h-[300px]">
            <div className="text-[14px] font-semibold mb-2 text-[#111827]">
              {previewChart.title}
            </div>
            <SvgChart
              chartType={previewChart.chartType}
              points={previewData.points}
              scatterPoints={previewData.scatterPoints}
              boxStats={previewData.boxStats}
              seriesNames={previewData.seriesNames}
              palette={previewChart.palette}
              showValues={previewChart.showValues}
              height={260}
            />
          </div>
        </div>
      )}

      {/* Saved charts dashboard */}
      {visibleSaved.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
            Saved charts ({visibleSaved.length})
          </h2>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {visibleSaved.map((c) => {
              const lib = allLibraries.find((l) => l.id === c.libraryId);
              const data = aggregateChartData(c, lib, allLibraries, allRecords);
              return (
                <div
                  key={c.id}
                  className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] overflow-hidden flex flex-col"
                >
                  <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                        {c.title}
                      </div>
                      <div className="text-[11.5px] text-[var(--text-muted)]">
                        {lib?.name || 'Unknown'} · {c.chartType} · {c.agg}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {onToggleDashboard && (
                        <button
                          type="button"
                          onClick={() => onToggleDashboard(c.id)}
                          className={`p-1.5 rounded-md ${
                            c.onDashboard !== false
                              ? 'text-[var(--accent)] bg-[var(--accent-soft)]'
                              : 'text-[var(--text-faint)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                          }`}
                          title={c.onDashboard !== false ? 'Pinned to Dashboard (click to unpin)' : 'Pin to Dashboard'}
                        >
                          {c.onDashboard !== false ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
                        </button>
                      )}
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
                  <div className="p-4 bg-white text-[#1f2937]">
                    <SvgChart
                      chartType={c.chartType}
                      points={data.points}
                      scatterPoints={data.scatterPoints}
                      boxStats={data.boxStats}
                      seriesNames={data.seriesNames}
                      palette={c.palette}
                      showValues={c.showValues}
                      height={220}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
