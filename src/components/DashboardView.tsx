/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  CheckSquare,
  Clock,
  Copy,
  Download,
  FileJson,
  FileSpreadsheet,
  Filter,
  GripVertical,
  Image as ImageIcon,
  LayoutDashboard,
  Loader2,
  Maximize2,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Share2,
  Sparkles,
  Square,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import {
  DashboardCrossFilter,
  DashboardSummaryDef,
  DashboardSummaryRefresh,
  DashboardSummaryStylePreset,
  KpiGoalDef,
  LibraryDef,
  RecordRow,
  isLayoutFieldType,
  uid,
} from '../types/database';
import { SavedChartDef, aggregateChartData } from './LibraryChartsPanel';
import { resolveFieldDisplayValue } from './LibraryViews';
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
    width?: 'half' | 'full';
    stylePreset?: DashboardSummaryStylePreset;
    accentColor?: string;
  }) => Promise<void> | void;
  onUpdateSummary?: (
    id: string,
    patch: {
      title: string;
      libraryId: string;
      prompt: string;
      refreshSchedule: DashboardSummaryRefresh;
      width?: 'half' | 'full';
      stylePreset?: DashboardSummaryStylePreset;
      accentColor?: string;
    },
    refreshNow?: boolean
  ) => Promise<void> | void;
  onDeleteSummary?: (id: string) => void;
  onRefreshSummary?: (id: string) => Promise<void> | void;
  onReorderSummaries?: (orderedIds: string[]) => void;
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

const SUMMARY_STYLE_PRESETS: Array<{ id: DashboardSummaryStylePreset; label: string }> = [
  { id: 'clean', label: 'Clean' },
  { id: 'tinted', label: 'Tinted' },
  { id: 'accent_border', label: 'Accent Border' },
  { id: 'dark', label: 'Dark Slate' },
  { id: 'compact', label: 'Compact' },
];

const SUMMARY_ACCENT_SWATCHES = [
  '#1d5ce0',
  '#0f766e',
  '#7c3aed',
  '#b45309',
  '#be123c',
  '#15803d',
  '#334155',
];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildSummaryHtmlReport(s: DashboardSummaryDef, libraryName: string): string {
  const accent = s.accentColor || '#1d5ce0';
  const preset = s.stylePreset || 'clean';
  const isDark = preset === 'dark';
  const bg = isDark ? '#0f172a' : preset === 'tinted' ? `${accent}12` : '#ffffff';
  const fg = isDark ? '#f1f5f9' : '#0f172a';
  const muted = isDark ? '#94a3b8' : '#64748b';
  const border = preset === 'accent_border' ? `4px solid ${accent}` : `1px solid ${isDark ? '#1e293b' : '#e2e8f0'}`;
  const updated = s.lastRefreshedAt ? new Date(s.lastRefreshedAt).toLocaleString() : 'Not yet refreshed';
  const bodyLines = (s.summaryText || 'No summary generated yet.')
    .split('\n')
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return '<div style="height:8px"></div>';
      if (trimmed.startsWith('### ')) return `<h3 style="margin:14px 0 6px;font-size:15px;">${escapeHtml(trimmed.slice(4))}</h3>`;
      if (trimmed.startsWith('## ')) return `<h2 style="margin:16px 0 6px;font-size:17px;">${escapeHtml(trimmed.slice(3))}</h2>`;
      if (trimmed.startsWith('# ')) return `<h1 style="margin:16px 0 8px;font-size:20px;">${escapeHtml(trimmed.slice(2))}</h1>`;
      if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
        return `<li style="margin:4px 0;">${escapeHtml(trimmed.slice(2)).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')}</li>`;
      }
      return `<p style="margin:6px 0;line-height:1.55;">${escapeHtml(trimmed).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')}</p>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(s.title)} — Fieldbase AI Summary</title>
</head>
<body style="margin:0;padding:32px 16px;background:${isDark ? '#020617' : '#f1f5f9'};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:${fg};">
  <article style="max-width:760px;margin:0 auto;background:${bg};border:1px solid ${isDark ? '#1e293b' : '#e2e8f0'};border-left:${border};border-radius:16px;overflow:hidden;box-shadow:0 8px 24px rgba(15,23,42,0.08);">
    <header style="padding:20px 24px;border-bottom:1px solid ${isDark ? '#1e293b' : '#e2e8f0'};">
      <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:${accent};font-weight:700;">Fieldbase AI Summary</div>
      <h1 style="margin:6px 0 4px;font-size:22px;line-height:1.25;">${escapeHtml(s.title)}</h1>
      <div style="font-size:12.5px;color:${muted};">Library: ${escapeHtml(libraryName)} · Updated: ${escapeHtml(updated)}</div>
    </header>
    <main style="padding:20px 24px;font-size:14px;">
      ${bodyLines}
    </main>
    <footer style="padding:12px 24px;border-top:1px solid ${isDark ? '#1e293b' : '#e2e8f0'};font-size:11.5px;color:${muted};">
      Prompt: ${escapeHtml(s.prompt)}
    </footer>
  </article>
</body>
</html>`;
}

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
  onReorderSummaries,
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

  // Interactive Cross-Filtering
  const [crossFilter, setCrossFilter] = useState<DashboardCrossFilter | null>(null);

  // KPI Goal / Target Gauges (persisted locally)
  const kpiStorageKey = 'fb_dashboard_kpi_goals_v1';
  const [kpiGoals, setKpiGoals] = useState<KpiGoalDef[]>(() => {
    try {
      const raw = localStorage.getItem(kpiStorageKey);
      return raw ? (JSON.parse(raw) as KpiGoalDef[]) : [];
    } catch {
      return [];
    }
  });
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [goalLabel, setGoalLabel] = useState('');
  const [goalLibId, setGoalLibId] = useState<string>(allLibraries[0]?.id || '');
  const [goalFieldKey, setGoalFieldKey] = useState('');
  const [goalAgg, setGoalAgg] = useState<KpiGoalDef['agg']>('count');
  const [goalTarget, setGoalTarget] = useState('100');
  const [goalPrefix, setGoalPrefix] = useState('');
  const [goalSuffix, setGoalSuffix] = useState('');
  const [goalColor, setGoalColor] = useState('#1d5ce0');

  const persistKpiGoals = (next: KpiGoalDef[]) => {
    setKpiGoals(next);
    try {
      localStorage.setItem(kpiStorageKey, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const openNewGoalModal = () => {
    setEditingGoalId(null);
    setGoalLabel('');
    setGoalLibId(allLibraries[0]?.id || '');
    setGoalFieldKey('');
    setGoalAgg('count');
    setGoalTarget('100');
    setGoalPrefix('');
    setGoalSuffix('');
    setGoalColor('#1d5ce0');
    setGoalModalOpen(true);
  };

  const openEditGoalModal = (g: KpiGoalDef) => {
    setEditingGoalId(g.id);
    setGoalLabel(g.label);
    setGoalLibId(g.libraryId);
    setGoalFieldKey(g.fieldKey || '');
    setGoalAgg(g.agg);
    setGoalTarget(String(g.target));
    setGoalPrefix(g.prefix || '');
    setGoalSuffix(g.suffix || '');
    setGoalColor(g.color || '#1d5ce0');
    setGoalModalOpen(true);
  };

  const handleSaveGoal = (e: React.FormEvent) => {
    e.preventDefault();
    const tLib = goalLibId || allLibraries[0]?.id || '';
    const numTarget = Number(goalTarget);
    if (!tLib || !Number.isFinite(numTarget) || numTarget <= 0) return;
    const libName = allLibraries.find((l) => l.id === tLib)?.name || 'Goal';
    const nextGoal: KpiGoalDef = {
      id: editingGoalId || uid('kpi'),
      label: goalLabel.trim() || `${libName} ${goalAgg === 'count' ? 'Records' : 'Target'}`,
      libraryId: tLib,
      fieldKey: goalAgg === 'count' ? undefined : goalFieldKey || undefined,
      agg: goalAgg,
      target: numTarget,
      prefix: goalPrefix,
      suffix: goalSuffix,
      color: goalColor,
    };
    persistKpiGoals(
      editingGoalId
        ? kpiGoals.map((g) => (g.id === editingGoalId ? nextGoal : g))
        : [...kpiGoals, nextGoal]
    );
    setGoalModalOpen(false);
    onNotify?.(editingGoalId ? 'KPI goal updated' : 'KPI goal added');
  };

  const effectiveAllRecords = useMemo(() => {
    if (!crossFilter) return allRecords;
    const lib = allLibraries.find((l) => l.id === crossFilter.libraryId);
    if (!lib) return allRecords;
    const field = lib.fields.find((f) => f.key === crossFilter.fieldKey);
    if (!field) return allRecords;
    const target = crossFilter.value;
    const rows = (allRecords[lib.id] || []).filter((row) => {
      const rawX = resolveFieldDisplayValue(field, row, allLibraries, allRecords);
      const label =
        rawX === null || rawX === undefined || rawX === ''
          ? '(Empty)'
          : typeof rawX === 'object'
          ? 'Attachment'
          : String(rawX);
      return label === target;
    });
    return { ...allRecords, [lib.id]: rows };
  }, [allRecords, allLibraries, crossFilter]);

  const computeGoalActual = (g: KpiGoalDef): number => {
    const lib = allLibraries.find((l) => l.id === g.libraryId);
    const rows = effectiveAllRecords[g.libraryId] || [];
    if (g.agg === 'count' || !g.fieldKey || !lib) return rows.length;
    const field = lib.fields.find((f) => f.key === g.fieldKey);
    if (!field) return rows.length;
    const nums: number[] = [];
    rows.forEach((row) => {
      const v = resolveFieldDisplayValue(field, row, allLibraries, effectiveAllRecords);
      const cleaned = String(v ?? '').replace(/[$,€£¥%\s]/g, '');
      const n = Number(cleaned);
      if (cleaned !== '' && Number.isFinite(n)) nums.push(n);
    });
    if (nums.length === 0) return 0;
    if (g.agg === 'sum') return nums.reduce((a, b) => a + b, 0);
    if (g.agg === 'avg') return nums.reduce((a, b) => a + b, 0) / nums.length;
    if (g.agg === 'min') return Math.min(...nums);
    return Math.max(...nums);
  };

  // AI Summary Modal State
  const [summaryModalOpen, setSummaryModalOpen] = useState(false);
  const [editingSummaryId, setEditingSummaryId] = useState<string | null>(null);
  const [sumLibId, setSumLibId] = useState<string>(allLibraries[0]?.id || '');
  const [sumTitle, setSumTitle] = useState('');
  const [sumPrompt, setSumPrompt] = useState('');
  const [sumSchedule, setSumSchedule] = useState<DashboardSummaryRefresh>('on_online');
  const [sumWidth, setSumWidth] = useState<'half' | 'full'>('half');
  const [sumStylePreset, setSumStylePreset] = useState<DashboardSummaryStylePreset>('clean');
  const [sumAccentColor, setSumAccentColor] = useState('#1d5ce0');
  const [sumSubmitting, setSumSubmitting] = useState(false);
  const [draggingSumId, setDraggingSumId] = useState<string | null>(null);
  const [dragOverSumId, setDragOverSumId] = useState<string | null>(null);

  const openNewSummaryModal = () => {
    setEditingSummaryId(null);
    setSumLibId(allLibraries[0]?.id || '');
    setSumTitle('');
    setSumPrompt('');
    setSumSchedule('on_online');
    setSumWidth('half');
    setSumStylePreset('clean');
    setSumAccentColor('#1d5ce0');
    setSummaryModalOpen(true);
  };

  const openEditSummaryModal = (s: DashboardSummaryDef) => {
    setEditingSummaryId(s.id);
    setSumLibId(s.libraryId || allLibraries[0]?.id || '');
    setSumTitle(s.title);
    setSumPrompt(s.prompt);
    setSumSchedule(s.refreshSchedule);
    setSumWidth(s.width || 'half');
    setSumStylePreset(s.stylePreset || 'clean');
    setSumAccentColor(s.accentColor || '#1d5ce0');
    setSummaryModalOpen(true);
  };

  const moveSummaryByOffset = (id: string, delta: -1 | 1) => {
    if (!onReorderSummaries) return;
    const ids = summaries.map((x) => x.id);
    const idx = ids.indexOf(id);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= ids.length) return;
    const next = [...ids];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    onReorderSummaries(next);
  };

  const dropSummaryOnto = (sourceId: string, targetId: string) => {
    if (!onReorderSummaries || sourceId === targetId) return;
    const ids = summaries.map((x) => x.id);
    const fromIdx = ids.indexOf(sourceId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const next = [...ids];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    onReorderSummaries(next);
  };

  const handleCopySummaryMd = async (s: DashboardSummaryDef, libName: string) => {
    const md = `# ${s.title}\n\n_Library: ${libName}_\n\n${s.summaryText || 'No summary generated yet.'}\n\n---\nPrompt: ${s.prompt}`;
    try {
      await navigator.clipboard.writeText(md);
      onNotify?.(`Copied "${s.title}" as Markdown.`);
    } catch {
      triggerDownload(new Blob([md], { type: 'text/markdown;charset=utf-8' }), `${safeFileName(s.title)}.md`);
      onNotify?.('Downloaded summary as Markdown.');
    }
  };

  const handleDownloadSummaryHtml = (s: DashboardSummaryDef, libName: string) => {
    const html = buildSummaryHtmlReport(s, libName);
    triggerDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), `${safeFileName(s.title)}_summary.html`);
    onNotify?.(`Downloaded styled HTML report for "${s.title}".`);
  };

  const handleShareSummary = async (s: DashboardSummaryDef, libName: string) => {
    const text = `${s.title} (${libName})\n\n${s.summaryText || 'No summary generated yet.'}\n\nPrompt: ${s.prompt}`;
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    if (typeof nav.share === 'function') {
      try {
        await nav.share({ title: s.title, text });
        return;
      } catch {
        // user cancelled or fallback
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      onNotify?.(`Copied "${s.title}" to clipboard for sharing.`);
    } catch {
      handleDownloadSummaryHtml(s, libName);
    }
  };

  const handleSaveSummaryForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetLibId = sumLibId || allLibraries[0]?.id || '';
    const targetLib = allLibraries.find((l) => l.id === targetLibId);
    const cleanPrompt = sumPrompt.trim();
    if (!targetLibId || !cleanPrompt || sumSubmitting) return;
    const cleanTitle = sumTitle.trim() || `${targetLib?.name || 'Library'} Summary`;
    const stylePatch = {
      width: sumWidth,
      stylePreset: sumStylePreset,
      accentColor: sumAccentColor,
    };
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
            ...stylePatch,
          },
          true
        );
      } else if (onAddSummary) {
        await onAddSummary({
          title: cleanTitle,
          libraryId: targetLibId,
          prompt: cleanPrompt,
          refreshSchedule: sumSchedule,
          ...stylePatch,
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
            {allLibraries.length > 0 && (
              <button
                type="button"
                onClick={openNewGoalModal}
                className="h-8 px-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Target className="w-3.5 h-3.5" />
                Add KPI Goal
              </button>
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

        {/* Active Cross-Filter Banner */}
        {crossFilter && (
          <div className="rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/40 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
            <div className="flex items-center gap-2 min-w-0">
              <Filter className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
              <span className="font-semibold text-[var(--text-primary)] truncate">
                Cross-filter active:
              </span>
              <span className="px-2 py-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--accent)]/30 font-mono text-[11.5px] font-semibold text-[var(--accent)] truncate">
                {crossFilter.value}
              </span>
              <span className="text-[11.5px] text-[var(--text-muted)] hidden sm:inline truncate">
                from “{crossFilter.chartTitle}” · {effectiveAllRecords[crossFilter.libraryId]?.length ?? 0} matching records
              </span>
            </div>
            <button
              type="button"
              onClick={() => setCrossFilter(null)}
              className="h-7 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[11.5px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <X className="w-3 h-3" /> Clear filter
            </button>
          </div>
        )}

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
          <StatCard label="KPI goals" value={kpiGoals.length} />
        </div>

        {/* KPI Goal / Target Gauges */}
        {kpiGoals.length > 0 && (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Target className="w-4 h-4 text-emerald-600" />
                <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                  KPI Goal &amp; Target Gauges
                </h2>
              </div>
              <button
                type="button"
                onClick={openNewGoalModal}
                className="h-7 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[11.5px] font-medium text-[var(--accent)] inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" /> Add Goal
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {kpiGoals.map((g) => {
                const actual = computeGoalActual(g);
                const pct = Math.max(0, g.target > 0 ? (actual / g.target) * 100 : 0);
                const clampedPct = Math.min(100, pct);
                const r = 34;
                const circ = 2 * Math.PI * r;
                const dashOffset = circ - (clampedPct / 100) * circ;
                const ringColor = pct >= 100 ? '#16a34a' : g.color || (pct >= 60 ? '#d97706' : '#1d5ce0');
                const libName = allLibraries.find((l) => l.id === g.libraryId)?.name || 'Library';
                const diff = actual - g.target;
                const fmtVal = (n: number) =>
                  `${g.prefix || ''}${Number(n.toFixed(1)).toLocaleString()}${g.suffix || ''}`;
                return (
                  <div
                    key={g.id}
                    className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 flex items-center gap-3.5 relative group"
                  >
                    <svg width="84" height="84" viewBox="0 0 84 84" className="shrink-0">
                      <circle
                        cx="42"
                        cy="42"
                        r={r}
                        fill="none"
                        stroke="currentColor"
                        className="text-[var(--border-subtle)]"
                        strokeWidth="8"
                      />
                      <circle
                        cx="42"
                        cy="42"
                        r={r}
                        fill="none"
                        stroke={ringColor}
                        strokeWidth="8"
                        strokeLinecap="round"
                        strokeDasharray={circ}
                        strokeDashoffset={dashOffset}
                        transform="rotate(-90 42 42)"
                        className="transition-all duration-300"
                      />
                      <text
                        x="42"
                        y="42"
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize="14"
                        fontWeight="800"
                        fill="currentColor"
                        className="fill-[var(--text-primary)]"
                      >
                        {Math.round(pct)}%
                      </text>
                    </svg>
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] font-bold text-[var(--text-primary)] truncate">
                        {g.label}
                      </div>
                      <div className="text-[10.5px] text-[var(--text-muted)] truncate">
                        {libName} · {g.agg.toUpperCase()}
                      </div>
                      <div className="mt-1.5 text-[15px] font-extrabold text-[var(--text-primary)] tabular-nums truncate">
                        {fmtVal(actual)}
                        <span className="text-[11px] font-medium text-[var(--text-muted)]">
                          {' '}/ {fmtVal(g.target)}
                        </span>
                      </div>
                      <div
                        className={`text-[10.5px] font-semibold mt-0.5 ${
                          diff >= 0 ? 'text-emerald-600' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {diff >= 0 ? `Goal reached (+${fmtVal(diff)})` : `${fmtVal(Math.abs(diff))} to target`}
                      </div>
                    </div>
                    <div className="absolute top-2 right-2 flex items-center gap-0.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={() => openEditGoalModal(g)}
                        className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-faint)] hover:text-[var(--text-primary)] cursor-pointer"
                        title="Edit goal"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => persistKpiGoals(kpiGoals.filter((x) => x.id !== g.id))}
                        className="p-1 rounded hover:bg-[var(--danger-soft)] text-[var(--text-faint)] hover:text-[var(--danger)] cursor-pointer"
                        title="Delete goal"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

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
                {summaries.map((s, idx) => {
                  const lib = allLibraries.find((l) => l.id === s.libraryId);
                  const libName = lib?.name || 'Unknown library';
                  const isRefreshing = refreshingSummaryIds.includes(s.id);
                  const preset = s.stylePreset || 'clean';
                  const accent = s.accentColor || '#1d5ce0';
                  const isDarkCard = preset === 'dark';
                  const isCompact = preset === 'compact';
                  const isDragOver = dragOverSumId === s.id && draggingSumId !== s.id;
                  const cardSurfaceClass = isDarkCard
                    ? 'bg-[#0f172a] border-[#1e293b] text-[#f1f5f9]'
                    : preset === 'tinted'
                      ? 'bg-[var(--bg-surface)] border-[var(--border-default)] text-[var(--text-primary)]'
                      : 'bg-[var(--bg-surface)] border-[var(--border-default)] text-[var(--text-primary)]';
                  const cardStyle: React.CSSProperties | undefined = isDarkCard
                    ? ({
                        ['--text-primary' as string]: '#f1f5f9',
                        ['--text-secondary' as string]: '#cbd5e1',
                        ['--text-muted' as string]: '#94a3b8',
                        ['--border-subtle' as string]: '#1e293b',
                        ['--border-default' as string]: '#334155',
                        ['--bg-subtle' as string]: '#1e293b',
                        ['--bg-canvas' as string]: '#020617',
                      } as React.CSSProperties)
                    : preset === 'accent_border'
                      ? { borderLeftWidth: 4, borderLeftColor: accent }
                      : preset === 'tinted'
                        ? { backgroundColor: `${accent}10`, borderColor: `${accent}35` }
                        : undefined;
                  return (
                    <article
                      key={s.id}
                      draggable={Boolean(onReorderSummaries) && summaries.length > 1}
                      onDragStart={() => setDraggingSumId(s.id)}
                      onDragOver={(e) => {
                        if (!onReorderSummaries || !draggingSumId || draggingSumId === s.id) return;
                        e.preventDefault();
                        setDragOverSumId(s.id);
                      }}
                      onDragLeave={() => {
                        if (dragOverSumId === s.id) setDragOverSumId(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (draggingSumId) dropSummaryOnto(draggingSumId, s.id);
                        setDraggingSumId(null);
                        setDragOverSumId(null);
                      }}
                      onDragEnd={() => {
                        setDraggingSumId(null);
                        setDragOverSumId(null);
                      }}
                      style={cardStyle}
                      className={`rounded-2xl border overflow-hidden flex flex-col transition-all ${cardSurfaceClass} ${
                        s.width === 'full' ? 'xl:col-span-2' : ''
                      } ${isDragOver ? 'ring-2 ring-[var(--accent)] ring-offset-1' : ''} ${
                        draggingSumId === s.id ? 'opacity-60' : ''
                      }`}
                    >
                      <div
                        className={`${isCompact ? 'px-3 py-2' : 'px-4 py-3'} border-b flex items-start justify-between gap-2 ${
                          isDarkCard ? 'border-[#1e293b]' : 'border-[var(--border-subtle)]'
                        }`}
                      >
                        <div className="min-w-0 flex items-start gap-1.5">
                          {onReorderSummaries && summaries.length > 1 && (
                            <span
                              className={`mt-0.5 cursor-grab active:cursor-grabbing shrink-0 ${
                                isDarkCard ? 'text-[#64748b]' : 'text-[var(--text-faint)]'
                              }`}
                              title="Drag to reorder summary card"
                            >
                              <GripVertical className="w-3.5 h-3.5" />
                            </span>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: accent }} />
                              <h3 className={`${isCompact ? 'text-[13px]' : 'text-[14px]'} font-semibold truncate`}>
                                {s.title}
                              </h3>
                            </div>
                            <div
                              className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] mt-0.5 ${
                                isDarkCard ? 'text-[#94a3b8]' : 'text-[var(--text-muted)]'
                              }`}
                            >
                              <span>{libName}</span>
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
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0">
                          {onReorderSummaries && summaries.length > 1 && (
                            <>
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveSummaryByOffset(s.id, -1)}
                                className={`p-1 rounded-md disabled:opacity-30 cursor-pointer ${
                                  isDarkCard
                                    ? 'text-[#94a3b8] hover:bg-[#1e293b]'
                                    : 'text-[var(--text-faint)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                                }`}
                                title="Move earlier"
                                aria-label="Move summary card earlier"
                              >
                                <ArrowLeft className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === summaries.length - 1}
                                onClick={() => moveSummaryByOffset(s.id, 1)}
                                className={`p-1 rounded-md disabled:opacity-30 cursor-pointer ${
                                  isDarkCard
                                    ? 'text-[#94a3b8] hover:bg-[#1e293b]'
                                    : 'text-[var(--text-faint)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                                }`}
                                title="Move later"
                                aria-label="Move summary card later"
                              >
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          {onRefreshSummary && (
                            <button
                              type="button"
                              disabled={isRefreshing || !isOnline}
                              onClick={() => void onRefreshSummary(s.id)}
                              className={`h-7 px-2 rounded-md border text-[11.5px] font-medium disabled:opacity-45 inline-flex items-center gap-1 cursor-pointer ${
                                isDarkCard
                                  ? 'border-[#334155] text-[#e2e8f0] hover:bg-[#1e293b]'
                                  : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                              }`}
                              title={!isOnline ? 'Offline — connect to refresh summary' : 'Refresh AI summary'}
                            >
                              {isRefreshing ? (
                                <Loader2 className="w-3 h-3 animate-spin" style={{ color: accent }} />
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
                              className={`p-1.5 rounded-md cursor-pointer ${
                                isDarkCard
                                  ? 'text-[#94a3b8] hover:text-white hover:bg-[#1e293b]'
                                  : 'text-[var(--text-faint)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                              }`}
                              title="Edit & style summary card"
                              aria-label="Edit summary card"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {onDeleteSummary && (
                            <button
                              type="button"
                              onClick={() => onDeleteSummary(s.id)}
                              className={`p-1.5 rounded-md cursor-pointer ${
                                isDarkCard
                                  ? 'text-[#94a3b8] hover:text-rose-400 hover:bg-rose-500/15'
                                  : 'text-[var(--text-faint)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)]'
                              }`}
                              title="Delete summary card"
                              aria-label="Delete summary card"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className={`${isCompact ? 'px-3 py-2 text-[12px]' : 'px-4 py-3.5 text-[13px]'} flex-1`}>
                        {isRefreshing && !s.summaryText ? (
                          <div className={`flex items-center gap-2 py-3 ${isDarkCard ? 'text-[#94a3b8]' : 'text-[var(--text-muted)]'}`}>
                            <Loader2 className="w-4 h-4 animate-spin" style={{ color: accent }} />
                            Generating AI summary...
                          </div>
                        ) : s.summaryText ? (
                          <MarkdownRenderer content={s.summaryText} />
                        ) : (
                          <p className={`text-[12.5px] italic ${isDarkCard ? 'text-[#94a3b8]' : 'text-[var(--text-muted)]'}`}>
                            No summary generated yet. {isOnline ? 'Click Refresh to generate.' : 'Connect to the internet and click Refresh.'}
                          </p>
                        )}
                      </div>

                      <div
                        className={`${isCompact ? 'px-3 py-1.5' : 'px-4 py-2'} border-t flex flex-wrap items-center justify-between gap-2 text-[11px] ${
                          isDarkCard
                            ? 'border-[#1e293b] bg-[#020617]/50 text-[#94a3b8]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 text-[var(--text-muted)]'
                        }`}
                      >
                        <span className="truncate max-w-[60%]">Prompt: {s.prompt}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleCopySummaryMd(s, libName)}
                            className={`px-2 py-0.5 rounded inline-flex items-center gap-1 font-medium cursor-pointer ${
                              isDarkCard ? 'hover:bg-[#1e293b] text-[#cbd5e1]' : 'hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]'
                            }`}
                            title="Copy summary as Markdown"
                          >
                            <Copy className="w-3 h-3" /> MD
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadSummaryHtml(s, libName)}
                            className={`px-2 py-0.5 rounded inline-flex items-center gap-1 font-medium cursor-pointer ${
                              isDarkCard ? 'hover:bg-[#1e293b] text-[#cbd5e1]' : 'hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]'
                            }`}
                            title="Download styled HTML report"
                          >
                            <Download className="w-3 h-3" /> HTML
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleShareSummary(s, libName)}
                            className={`px-2 py-0.5 rounded inline-flex items-center gap-1 font-medium cursor-pointer ${
                              isDarkCard ? 'hover:bg-[#1e293b] text-[#cbd5e1]' : 'hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]'
                            }`}
                            title="Share summary"
                          >
                            <Share2 className="w-3 h-3" /> Share
                          </button>
                        </div>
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
              const isSourceChart =
                crossFilter &&
                crossFilter.libraryId === chart.libraryId &&
                crossFilter.fieldKey === chart.xFieldKey;
              const recordsForChart = isSourceChart ? allRecords : effectiveAllRecords;
              const data = aggregateChartData(chart, lib, allLibraries, recordsForChart);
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
                      activeLabel={isSourceChart ? crossFilter.value : null}
                      onPointClick={({ label }) => {
                        if (
                          crossFilter &&
                          crossFilter.libraryId === chart.libraryId &&
                          crossFilter.fieldKey === chart.xFieldKey &&
                          crossFilter.value === label
                        ) {
                          setCrossFilter(null);
                        } else {
                          setCrossFilter({
                            libraryId: chart.libraryId,
                            fieldKey: chart.xFieldKey,
                            value: label,
                            chartTitle: chart.title,
                          });
                        }
                      }}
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5">
                    Card width
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['half', 'full'] as const).map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => setSumWidth(w)}
                        className={`h-8 rounded-lg border text-[12px] font-medium cursor-pointer ${
                          sumWidth === w
                            ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                            : 'bg-[var(--bg-canvas)] border-[var(--border-default)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {w === 'half' ? 'Half Width' : 'Full Width'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5">
                    Style preset
                  </label>
                  <select
                    value={sumStylePreset}
                    onChange={(e) => setSumStylePreset(e.target.value as DashboardSummaryStylePreset)}
                    className="w-full h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  >
                    {SUMMARY_STYLE_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5">
                  Accent color
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {SUMMARY_ACCENT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setSumAccentColor(hex)}
                      style={{ backgroundColor: hex }}
                      aria-label={`Set accent color ${hex}`}
                      className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                        sumAccentColor === hex ? 'ring-2 ring-offset-2 ring-[var(--accent)] scale-110' : 'opacity-85 hover:opacity-100'
                      }`}
                    />
                  ))}
                  <input
                    type="color"
                    value={sumAccentColor}
                    onChange={(e) => setSumAccentColor(e.target.value)}
                    aria-label="Custom accent color"
                    className="w-7 h-6 rounded border border-[var(--border-default)] bg-transparent cursor-pointer p-0"
                  />
                </div>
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

      {/* KPI Goal / Target Modal */}
      {goalModalOpen && (
        <div
          className="fixed inset-0 z-[120] bg-black/50 flex items-center justify-center p-3 sm:p-4"
          onClick={() => setGoalModalOpen(false)}
        >
          <form
            onSubmit={handleSaveGoal}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden flex flex-col"
          >
            <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Target className="w-4 h-4 text-emerald-600" />
                <h3 className="text-[14.5px] font-bold text-[var(--text-primary)]">
                  {editingGoalId ? 'Edit KPI Goal' : 'New KPI Goal Gauge'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setGoalModalOpen(false)}
                className="p-1 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-[12.5px]">
              <div>
                <label className="block font-medium text-[var(--text-secondary)] mb-1">Label</label>
                <input
                  type="text"
                  value={goalLabel}
                  onChange={(e) => setGoalLabel(e.target.value)}
                  placeholder="e.g. Monthly Revenue Target"
                  className="w-full h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium text-[var(--text-secondary)] mb-1">Library</label>
                  <select
                    value={goalLibId}
                    onChange={(e) => {
                      setGoalLibId(e.target.value);
                      setGoalFieldKey('');
                    }}
                    className="w-full h-9 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  >
                    {allLibraries.map((l) => (
                      <option key={l.id} value={l.id}>{l.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[var(--text-secondary)] mb-1">Metric</label>
                  <select
                    value={goalAgg}
                    onChange={(e) => setGoalAgg(e.target.value as KpiGoalDef['agg'])}
                    className="w-full h-9 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  >
                    <option value="count">Record Count</option>
                    <option value="sum">Sum of Field</option>
                    <option value="avg">Average of Field</option>
                    <option value="min">Minimum</option>
                    <option value="max">Maximum</option>
                  </select>
                </div>
              </div>
              {goalAgg !== 'count' && (
                <div>
                  <label className="block font-medium text-[var(--text-secondary)] mb-1">Numeric Field</label>
                  <select
                    value={goalFieldKey}
                    onChange={(e) => setGoalFieldKey(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  >
                    <option value="">Select field…</option>
                    {(allLibraries.find((l) => l.id === goalLibId)?.fields || [])
                      .filter((f) => !isLayoutFieldType(f.type))
                      .map((f) => (
                        <option key={f.id} value={f.key}>{f.label}</option>
                      ))}
                  </select>
                </div>
              )}
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-medium text-[var(--text-secondary)] mb-1">Prefix</label>
                  <input
                    type="text"
                    value={goalPrefix}
                    onChange={(e) => setGoalPrefix(e.target.value)}
                    placeholder="$"
                    className="w-full h-9 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[var(--text-secondary)] mb-1">Target</label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="any"
                    value={goalTarget}
                    onChange={(e) => setGoalTarget(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[var(--text-secondary)] mb-1">Suffix</label>
                  <input
                    type="text"
                    value={goalSuffix}
                    onChange={(e) => setGoalSuffix(e.target.value)}
                    placeholder="%"
                    className="w-full h-9 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-[var(--text-secondary)] mb-1">Gauge Color</label>
                <div className="flex items-center gap-2">
                  {SUMMARY_ACCENT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setGoalColor(hex)}
                      style={{ backgroundColor: hex }}
                      className={`w-6 h-6 rounded-full cursor-pointer ${goalColor === hex ? 'ring-2 ring-offset-2 ring-[var(--accent)]' : ''}`}
                    />
                  ))}
                </div>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2 bg-[var(--bg-canvas)]/50">
              <button
                type="button"
                onClick={() => setGoalModalOpen(false)}
                className="h-8 px-3 rounded-lg border border-[var(--border-default)] text-[12px] font-medium text-[var(--text-secondary)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-8 px-4 rounded-lg bg-[var(--accent)] text-white text-[12px] font-semibold cursor-pointer"
              >
                {editingGoalId ? 'Update Goal' : 'Create Goal'}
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
