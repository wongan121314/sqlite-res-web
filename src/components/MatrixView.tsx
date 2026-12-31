/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  Download,
  Flame,
  Grid3x3,
  MessageSquare,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  FieldDef,
  LibraryDef,
  RecordRow,
  isLayoutFieldType,
  summarizeRecordTitle,
} from '../types/database';
import { normalizeDateForField } from '../utils/dateUtils';

interface MatrixViewProps {
  library: LibraryDef;
  records: RecordRow[];
  onOpenRecord: (row: RecordRow) => void;
  onSendToSharedChat?: (payload: string, title?: string) => void;
  onSendToAiAssistant?: (payload: string, title?: string) => void;
}

type MatrixAgg = 'count' | 'sum' | 'avg' | 'min' | 'max' | 'list';
type MatrixDisplay = 'value' | 'pct_row' | 'pct_col' | 'pct_total';
type MatrixDensity = 'compact' | 'normal' | 'comfortable';
type MatrixSort = 'label_asc' | 'total_desc' | 'total_asc';

function formatDimValue(val: unknown, field?: FieldDef): string {
  if (val === null || val === undefined || val === '') return '(Empty)';
  if (Array.isArray(val)) return val.length ? val.map(String).join(', ') : '(Empty)';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (typeof val === 'object') return '(Object)';
  const s = String(val).trim();
  if (!s) return '(Empty)';
  if (field && ['date', 'datetime', 'month', 'week', 'year'].includes(field.type)) {
    const normalized = normalizeDateForField(s, field.type === 'datetime' ? 'date' : field.type);
    return normalized || s;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return s;
}

function toNumeric(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(/[$,\s%]/g, '');
    if (!cleaned) return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function computeAgg(rows: RecordRow[], agg: MatrixAgg, valueKey: string): number | string {
  if (agg === 'count') return rows.length;
  if (agg === 'list') {
    return rows
      .map((r) => String(r[valueKey] ?? '').trim())
      .filter(Boolean)
      .slice(0, 6)
      .join(', ');
  }
  const nums = rows.map((r) => toNumeric(r[valueKey])).filter((n): n is number => n !== null);
  if (nums.length === 0) return 0;
  if (agg === 'sum') return nums.reduce((a, b) => a + b, 0);
  if (agg === 'avg') return nums.reduce((a, b) => a + b, 0) / nums.length;
  if (agg === 'min') return Math.min(...nums);
  if (agg === 'max') return Math.max(...nums);
  return 0;
}

function fmtNum(v: number, agg: MatrixAgg): string {
  if (!Number.isFinite(v)) return '0';
  if (agg === 'count') return String(Math.round(v));
  return Number.isInteger(v) ? v.toLocaleString() : v.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

export function MatrixView({
  library,
  records,
  onOpenRecord,
  onSendToSharedChat,
  onSendToAiAssistant,
}: MatrixViewProps) {
  const dataFields = useMemo(
    () =>
      library.fields.filter(
        (f) =>
          !isLayoutFieldType(f.type) &&
          !['password', 'file', 'camera', 'audio', 'video', 'signature', 'draw'].includes(f.type)
      ),
    [library.fields]
  );

  const numericFields = useMemo(
    () => dataFields.filter((f) => ['integer', 'real', 'range', 'rating', 'formula', 'rollup', 'year'].includes(f.type)),
    [dataFields]
  );

  const pickDefaultDim = (fields: FieldDef[], preferIdx: number) => {
    const cats = fields.filter((f) =>
      ['select', 'status', 'radio', 'checkbox', 'date', 'datetime', 'month', 'week', 'year', 'relation'].includes(f.type)
    );
    return cats[preferIdx]?.key || fields[preferIdx]?.key || fields[0]?.key || '';
  };

  const [rowKey, setRowKey] = useState<string>(() => pickDefaultDim(dataFields, 0));
  const [colKey, setColKey] = useState<string>(() => pickDefaultDim(dataFields, 1));
  const [valKey, setValKey] = useState<string>(() => numericFields[0]?.key || dataFields[0]?.key || '');
  const [agg, setAgg] = useState<MatrixAgg>('count');
  const [displayMode, setDisplayMode] = useState<MatrixDisplay>('value');
  const [density, setDensity] = useState<MatrixDensity>('normal');
  const [sortMode, setSortMode] = useState<MatrixSort>('total_desc');
  const [heatmap, setHeatmap] = useState(true);
  const [showTotals, setShowTotals] = useState(true);
  const [hideEmpty, setHideEmpty] = useState(false);
  const [search, setSearch] = useState('');
  const [drilldown, setDrilldown] = useState<{
    rowLabel: string;
    colLabel: string;
    rows: RecordRow[];
  } | null>(null);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return records;
    return records.filter((rec) =>
      dataFields.some((f) => String(rec[f.key] ?? '').toLowerCase().includes(q))
    );
  }, [records, search, dataFields]);

  const matrix = useMemo(() => {
    const cellBuckets = new Map<string, RecordRow[]>();
    const rowSet = new Set<string>();
    const colSet = new Set<string>();
    const rowBuckets = new Map<string, RecordRow[]>();
    const colBuckets = new Map<string, RecordRow[]>();

    const rowFieldDef = dataFields.find((f) => f.key === rowKey);
    const colFieldDef = dataFields.find((f) => f.key === colKey);
    for (const rec of filteredRecords) {
      const rv = formatDimValue(rec[rowKey], rowFieldDef);
      const cv = formatDimValue(rec[colKey], colFieldDef);
      if (hideEmpty && (rv === '(Empty)' || cv === '(Empty)')) continue;
      rowSet.add(rv);
      colSet.add(cv);
      const ck = `${rv}\u0000${cv}`;
      if (!cellBuckets.has(ck)) cellBuckets.set(ck, []);
      cellBuckets.get(ck)!.push(rec);
      if (!rowBuckets.has(rv)) rowBuckets.set(rv, []);
      rowBuckets.get(rv)!.push(rec);
      if (!colBuckets.has(cv)) colBuckets.set(cv, []);
      colBuckets.get(cv)!.push(rec);
    }

    const rowTotals = new Map<string, number>();
    const colTotals = new Map<string, number>();
    rowSet.forEach((rv) => {
      const v = computeAgg(rowBuckets.get(rv) || [], agg === 'list' ? 'count' : agg, valKey);
      rowTotals.set(rv, typeof v === 'number' ? v : 0);
    });
    colSet.forEach((cv) => {
      const v = computeAgg(colBuckets.get(cv) || [], agg === 'list' ? 'count' : agg, valKey);
      colTotals.set(cv, typeof v === 'number' ? v : 0);
    });

    const grandTotalRaw = computeAgg(
      Array.from(rowBuckets.values()).flat(),
      agg === 'list' ? 'count' : agg,
      valKey
    );
    const grandTotal = typeof grandTotalRaw === 'number' ? grandTotalRaw : 0;

    const rowLabels = Array.from(rowSet).sort((a, b) => {
      if (sortMode === 'total_desc') return (rowTotals.get(b) || 0) - (rowTotals.get(a) || 0);
      if (sortMode === 'total_asc') return (rowTotals.get(a) || 0) - (rowTotals.get(b) || 0);
      if (a === '(Empty)') return 1;
      if (b === '(Empty)') return -1;
      return a.localeCompare(b, undefined, { numeric: true });
    });
    const colLabels = Array.from(colSet).sort((a, b) => {
      if (sortMode === 'total_desc') return (colTotals.get(b) || 0) - (colTotals.get(a) || 0);
      if (sortMode === 'total_asc') return (colTotals.get(a) || 0) - (colTotals.get(b) || 0);
      if (a === '(Empty)') return 1;
      if (b === '(Empty)') return -1;
      return a.localeCompare(b, undefined, { numeric: true });
    });

    let maxNum = 0;
    cellBuckets.forEach((b) => {
      const v = computeAgg(b, agg, valKey);
      if (typeof v === 'number' && v > maxNum) maxNum = v;
    });

    return { cellBuckets, rowLabels, colLabels, rowTotals, colTotals, grandTotal, maxNum };
  }, [filteredRecords, dataFields, rowKey, colKey, valKey, agg, sortMode, hideEmpty]);

  const toCsv = () => {
    const rowField = dataFields.find((f) => f.key === rowKey)?.label || rowKey;
    const header = [rowField, ...matrix.colLabels, ...(showTotals ? ['Total'] : [])]
      .map((s) => `"${String(s).replace(/"/g, '""')}"`)
      .join(',');
    const lines = matrix.rowLabels.map((rl) => {
      const cells = matrix.colLabels.map((cl) => {
        const rows = matrix.cellBuckets.get(`${rl}\u0000${cl}`) || [];
        const val = rows.length ? computeAgg(rows, agg, valKey) : '';
        return `"${String(val).replace(/"/g, '""')}"`;
      });
      if (showTotals) cells.push(`"${matrix.rowTotals.get(rl) ?? 0}"`);
      return [`"${rl.replace(/"/g, '""')}"`, ...cells].join(',');
    });
    return [header, ...lines].join('\n');
  };

  const handleExportCsv = () => {
    const blob = new Blob([toCsv()], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${library.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_matrix.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const toMarkdown = () => {
    const rowField = dataFields.find((f) => f.key === rowKey)?.label || rowKey;
    const colField = dataFields.find((f) => f.key === colKey)?.label || colKey;
    const cols = [rowField, ...matrix.colLabels.slice(0, 10), ...(showTotals ? ['Total'] : [])];
    const head = `| ${cols.join(' | ')} |`;
    const sep = `| ${cols.map(() => '---').join(' | ')} |`;
    const body = matrix.rowLabels.slice(0, 25).map((rl) => {
      const vals = matrix.colLabels.slice(0, 10).map((cl) => {
        const b = matrix.cellBuckets.get(`${rl}\u0000${cl}`) || [];
        if (!b.length) return '—';
        const v = computeAgg(b, agg, valKey);
        return typeof v === 'number' ? fmtNum(v, agg) : v;
      });
      if (showTotals) vals.push(fmtNum(matrix.rowTotals.get(rl) || 0, agg === 'list' ? 'count' : agg));
      return `| ${rl} | ${vals.join(' | ')} |`;
    });
    return [`### ${library.name} — Matrix (${rowField} × ${colField}, ${agg.toUpperCase()})`, '', head, sep, ...body].join('\n');
  };

  const padCls =
    density === 'compact' ? 'px-2 py-1 text-[11px]' : density === 'comfortable' ? 'px-4 py-3 text-[13px]' : 'px-3 py-2 text-[12px]';

  if (dataFields.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-10 text-center">
        <Grid3x3 className="w-8 h-8 text-[var(--text-faint)] mb-2" />
        <p className="text-[14px] font-semibold text-[var(--text-primary)]">No fields available for Matrix view</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-0 bg-[var(--bg-canvas)] min-w-0">
      {/* Single-row scrollable Matrix Controls Bar */}
      <div className="px-3 sm:px-5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-nowrap overflow-x-auto items-center gap-2 shrink-0 min-w-0">
        <label className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)] shrink-0">
          <span>Rows</span>
          <select
            value={rowKey}
            onChange={(e) => setRowKey(e.target.value)}
            className="h-7 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12px] text-[var(--text-primary)]"
          >
            {dataFields.map((f) => (
              <option key={f.id} value={f.key}>{f.label}</option>
            ))}
          </select>
        </label>

        <label className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)] shrink-0">
          <span>Cols</span>
          <select
            value={colKey}
            onChange={(e) => setColKey(e.target.value)}
            className="h-7 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12px] text-[var(--text-primary)]"
          >
            {dataFields.map((f) => (
              <option key={f.id} value={f.key}>{f.label}</option>
            ))}
          </select>
        </label>

        <label className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)] shrink-0">
          <span>Agg</span>
          <select
            value={agg}
            onChange={(e) => setAgg(e.target.value as MatrixAgg)}
            className="h-7 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12px] text-[var(--text-primary)]"
          >
            <option value="count">Count</option>
            <option value="sum">Sum</option>
            <option value="avg">Average</option>
            <option value="min">Min</option>
            <option value="max">Max</option>
            <option value="list">List values</option>
          </select>
        </label>

        {agg !== 'count' && (
          <label className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)] shrink-0">
            <span>Value</span>
            <select
              value={valKey}
              onChange={(e) => setValKey(e.target.value)}
              className="h-7 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12px] text-[var(--text-primary)]"
            >
              {dataFields.map((f) => (
                <option key={f.id} value={f.key}>{f.label}</option>
              ))}
            </select>
          </label>
        )}

        {agg !== 'list' && (
          <select
            value={displayMode}
            onChange={(e) => setDisplayMode(e.target.value as MatrixDisplay)}
            className="h-7 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12px] text-[var(--text-primary)] shrink-0"
            title="Display mode"
          >
            <option value="value">Show: Values</option>
            <option value="pct_row">% of Row</option>
            <option value="pct_col">% of Col</option>
            <option value="pct_total">% of Total</option>
          </select>
        )}

        <button
          type="button"
          onClick={() =>
            setSortMode((s) =>
              s === 'total_desc' ? 'total_asc' : s === 'total_asc' ? 'label_asc' : 'total_desc'
            )
          }
          className="h-7 px-2 rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[11.5px] inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
          title="Cycle sort order"
        >
          <ArrowDownUp className="w-3 h-3" />
          {sortMode === 'total_desc' ? 'High→Low' : sortMode === 'total_asc' ? 'Low→High' : 'A→Z'}
        </button>

        <button
          type="button"
          onClick={() => setHeatmap((v) => !v)}
          className={`h-7 px-2 rounded-md border text-[11.5px] inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap ${
            heatmap
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
              : 'border-[var(--border-default)] hover:bg-[var(--bg-hover)]'
          }`}
        >
          <Flame className="w-3 h-3" /> Heat
        </button>

        <button
          type="button"
          onClick={() => setShowTotals((v) => !v)}
          className={`h-7 px-2 rounded-md border text-[11.5px] shrink-0 cursor-pointer whitespace-nowrap ${
            showTotals
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
              : 'border-[var(--border-default)] hover:bg-[var(--bg-hover)]'
          }`}
        >
          Totals
        </button>

        <button
          type="button"
          onClick={() => setHideEmpty((v) => !v)}
          className={`h-7 px-2 rounded-md border text-[11.5px] shrink-0 cursor-pointer whitespace-nowrap ${
            hideEmpty
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
              : 'border-[var(--border-default)] hover:bg-[var(--bg-hover)]'
          }`}
        >
          Hide Empty
        </button>

        <select
          value={density}
          onChange={(e) => setDensity(e.target.value as MatrixDensity)}
          className="h-7 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[11.5px] shrink-0"
        >
          <option value="compact">Compact</option>
          <option value="normal">Normal</option>
          <option value="comfortable">Comfortable</option>
        </select>

        <div className="relative shrink-0">
          <Search className="w-3.5 h-3.5 text-[var(--text-faint)] absolute left-2 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter..."
            className="h-7 w-32 pl-7 pr-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12px] outline-none focus:border-[var(--accent)]"
          />
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="h-7 px-2 rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[11.5px] inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
        >
          <Download className="w-3 h-3" /> CSV
        </button>
        {onSendToSharedChat && (
          <button
            type="button"
            onClick={() => onSendToSharedChat(toMarkdown(), `${library.name} Matrix`)}
            className="h-7 px-2 rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[11.5px] inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
          >
            <MessageSquare className="w-3 h-3" /> Chat
          </button>
        )}
        {onSendToAiAssistant && (
          <button
            type="button"
            onClick={() => onSendToAiAssistant(toMarkdown(), `${library.name} Matrix`)}
            className="h-7 px-2 rounded-md border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)] text-[11.5px] font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3 h-3" /> AI
          </button>
        )}
      </div>

      {/* Matrix Table */}
      <div className="flex-1 overflow-auto min-h-0 p-3 sm:p-5 pb-12">
        {matrix.rowLabels.length === 0 || matrix.colLabels.length === 0 ? (
          <div className="h-60 flex flex-col items-center justify-center text-[13px] text-[var(--text-muted)]">
            No records match the current Matrix configuration.
          </div>
        ) : (
          <div className="inline-block min-w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] overflow-hidden shadow-xs">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-default)]">
                  <th className={`sticky left-0 z-10 bg-[var(--bg-subtle)] text-left font-semibold text-[var(--text-secondary)] border-r border-[var(--border-default)] ${padCls}`}>
                    {dataFields.find((f) => f.key === rowKey)?.label} \ {dataFields.find((f) => f.key === colKey)?.label}
                  </th>
                  {matrix.colLabels.map((cl) => (
                    <th key={cl} className={`text-right font-semibold text-[var(--text-secondary)] border-r border-[var(--border-subtle)] whitespace-nowrap ${padCls}`}>
                      {cl}
                    </th>
                  ))}
                  {showTotals && (
                    <th className={`text-right font-bold text-[var(--accent)] bg-[var(--accent-soft)]/50 whitespace-nowrap ${padCls}`}>
                      Total
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {matrix.rowLabels.map((rl) => {
                  const rTotal = matrix.rowTotals.get(rl) || 0;
                  return (
                    <tr key={rl} className="hover:bg-[var(--bg-hover)]/40">
                      <td className={`sticky left-0 z-10 bg-[var(--bg-surface)] font-medium text-[var(--text-primary)] border-r border-[var(--border-default)] whitespace-nowrap ${padCls}`}>
                        {rl}
                      </td>
                      {matrix.colLabels.map((cl) => {
                        const bucket = matrix.cellBuckets.get(`${rl}\u0000${cl}`) || [];
                        const rawVal = bucket.length ? computeAgg(bucket, agg, valKey) : null;
                        const numVal = typeof rawVal === 'number' ? rawVal : 0;
                        const ratio = heatmap && matrix.maxNum > 0 && numVal > 0 ? Math.min(1, numVal / matrix.maxNum) : 0;

                        let label = '—';
                        if (bucket.length > 0 && rawVal !== null) {
                          if (agg === 'list') {
                            label = String(rawVal) || '—';
                          } else if (displayMode === 'pct_row') {
                            label = rTotal ? `${((numVal / rTotal) * 100).toFixed(1)}%` : '0%';
                          } else if (displayMode === 'pct_col') {
                            const cTotal = matrix.colTotals.get(cl) || 0;
                            label = cTotal ? `${((numVal / cTotal) * 100).toFixed(1)}%` : '0%';
                          } else if (displayMode === 'pct_total') {
                            label = matrix.grandTotal ? `${((numVal / matrix.grandTotal) * 100).toFixed(1)}%` : '0%';
                          } else {
                            label = fmtNum(numVal, agg);
                          }
                        }

                        return (
                          <td
                            key={cl}
                            onClick={() => {
                              if (bucket.length > 0) {
                                setDrilldown({ rowLabel: rl, colLabel: cl, rows: bucket });
                              }
                            }}
                            style={
                              ratio > 0
                                ? {
                                    backgroundColor: `rgba(37, 99, 235, ${(0.08 + ratio * 0.42).toFixed(2)})`,
                                  }
                                : undefined
                            }
                            className={`text-right font-mono tabular-nums border-r border-[var(--border-subtle)] ${padCls} ${
                              bucket.length > 0 ? 'cursor-pointer hover:ring-1 hover:ring-inset hover:ring-[var(--accent)] text-[var(--text-primary)] font-medium' : 'text-[var(--text-faint)]'
                            } ${agg === 'list' ? 'text-left font-sans max-w-[220px] truncate' : ''}`}
                            title={bucket.length > 0 ? `${bucket.length} matching record(s) — click to inspect` : undefined}
                          >
                            {label}
                          </td>
                        );
                      })}
                      {showTotals && (
                        <td className={`text-right font-mono font-bold text-[var(--accent)] bg-[var(--accent-soft)]/30 tabular-nums whitespace-nowrap ${padCls}`}>
                          {fmtNum(rTotal, agg === 'list' ? 'count' : agg)}
                        </td>
                      )}
                    </tr>
                  );
                })}
                {showTotals && (
                  <tr className="bg-[var(--bg-subtle)] border-t-2 border-[var(--border-default)]">
                    <td className={`sticky left-0 z-10 bg-[var(--bg-subtle)] font-bold text-[var(--text-primary)] border-r border-[var(--border-default)] ${padCls}`}>
                      Total
                    </td>
                    {matrix.colLabels.map((cl) => (
                      <td key={cl} className={`text-right font-mono font-bold text-[var(--text-primary)] border-r border-[var(--border-subtle)] tabular-nums ${padCls}`}>
                        {fmtNum(matrix.colTotals.get(cl) || 0, agg === 'list' ? 'count' : agg)}
                      </td>
                    ))}
                    <td className={`text-right font-mono font-bold text-[var(--accent)] bg-[var(--accent-soft)]/60 tabular-nums ${padCls}`}>
                      {fmtNum(matrix.grandTotal, agg === 'list' ? 'count' : agg)}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Cell Drilldown Modal */}
      {drilldown && (
        <div
          className="fixed inset-0 z-[85] bg-black/45 flex items-center justify-center p-4"
          onClick={() => setDrilldown(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden max-h-[75vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[13.5px] font-bold text-[var(--text-primary)] truncate">
                  {drilldown.rowLabel} × {drilldown.colLabel}
                </div>
                <div className="text-[11.5px] text-[var(--text-muted)]">
                  {drilldown.rows.length} matching record{drilldown.rows.length === 1 ? '' : 's'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrilldown(null)}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]">
              {drilldown.rows.map((r) => (
                <button
                  key={r.__id}
                  type="button"
                  onClick={() => {
                    onOpenRecord(r);
                    setDrilldown(null);
                  }}
                  className="w-full px-4 py-2.5 text-left hover:bg-[var(--bg-hover)] text-[13px] font-medium text-[var(--text-primary)] cursor-pointer flex items-center justify-between gap-2"
                >
                  <span className="truncate">{summarizeRecordTitle(library, r)}</span>
                  <span className="text-[11px] font-mono text-[var(--text-faint)] shrink-0">
                    {r.__id.slice(-6)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
