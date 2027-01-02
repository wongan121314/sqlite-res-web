/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  Bot,
  CalendarDays,
  Database,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  LayoutGrid,
  Network,
  Search,
  Settings,
  Sparkles,
  Terminal,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  DashboardSummaryDef,
  LibraryDef,
  RecordRow,
  summarizeRecordTitle,
} from '../types/database';
import type { SavedChartDef } from './LibraryChartsPanel';
import type { WorkspacePage } from './WorkspaceSidebar';
import { LibraryIcon } from './LibraryIcon';
import { dispatchOpenStudioItem, getStudioMentionSuggestions } from '../utils/studioStorage';

type QuickJumpSettingsTab = 'libraries' | 'automations' | 'sync' | 'backup' | 'transfer' | 'sql' | 'schema_map' | 'recycle_bin' | 'appearance';

interface QuickJumpItem {
  id: string;
  category: string;
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  onSelect: () => void;
}

interface QuickJumpModalProps {
  open: boolean;
  onClose: () => void;
  libraries: LibraryDef[];
  recordsByLibrary: Record<string, RecordRow[]>;
  savedCharts: SavedChartDef[];
  summaries: DashboardSummaryDef[];
  reminderCount: number;
  onNavigate: (page: WorkspacePage) => void;
  onOpenSettingsTab: (tab: QuickJumpSettingsTab) => void;
  onSelectLibrary: (libraryId: string) => void;
  onJumpToRecord: (libraryId: string, recordId: string) => void;
  onOpenReminders: () => void;
}

export function QuickJumpModal({
  open,
  onClose,
  libraries,
  recordsByLibrary,
  savedCharts,
  summaries,
  reminderCount,
  onNavigate,
  onOpenSettingsTab,
  onSelectLibrary,
  onJumpToRecord,
  onOpenReminders,
}: QuickJumpModalProps) {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const items = useMemo<QuickJumpItem[]>(() => {
    const q = query.trim().toLowerCase();
    const out: QuickJumpItem[] = [];
    const matches = (...parts: Array<string | undefined>) =>
      !q || parts.some((p) => (p || '').toLowerCase().includes(q));

    // Studio @mentions (@excel, @chart, @doc)
    if (q.startsWith('@')) {
      const studioHits = getStudioMentionSuggestions(
        q,
        savedCharts.map((c) => ({ id: c.id, title: c.title, libraryId: c.libraryId }))
      );
      studioHits.forEach((s) => {
        out.push({
          id: `studio:${s.kind}:${s.id}`,
          category: s.kind === 'excel' ? 'Excel Workbooks' : s.kind === 'chart' ? 'Charts' : 'Documents',
          title: s.name,
          subtitle: s.description || s.token,
          icon:
            s.kind === 'excel' ? (
              <FileSpreadsheet className="w-4 h-4 text-[#059669]" />
            ) : s.kind === 'chart' ? (
              <BarChart3 className="w-4 h-4 text-[#1d5ce0]" />
            ) : (
              <FileText className="w-4 h-4 text-[#7c3aed]" />
            ),
          onSelect: () => dispatchOpenStudioItem({ kind: s.kind, id: s.id, name: s.name }),
        });
      });
      return out.slice(0, 40);
    }

    // Pages & Quick Actions
    const navItems: QuickJumpItem[] = [
      {
        id: 'nav:dashboard',
        category: 'Navigate',
        title: 'Dashboard',
        subtitle: 'Charts & AI summary cards',
        icon: <LayoutDashboard className="w-4 h-4 text-[var(--accent)]" />,
        onSelect: () => onNavigate('dashboard'),
      },
      {
        id: 'nav:home',
        category: 'Navigate',
        title: 'All Libraries',
        subtitle: 'Browse workspace libraries',
        icon: <LayoutGrid className="w-4 h-4 text-[var(--accent)]" />,
        onSelect: () => onNavigate('home'),
      },
      {
        id: 'nav:reminders',
        category: 'Navigate',
        title: 'Due-Date Reminders',
        subtitle: `${reminderCount} overdue or upcoming`,
        icon: <Bell className="w-4 h-4 text-amber-500" />,
        onSelect: () => onOpenReminders(),
      },
      {
        id: 'nav:calendar',
        category: 'Navigate',
        title: 'Calendar',
        subtitle: 'Dates across all libraries',
        icon: <CalendarDays className="w-4 h-4 text-[var(--accent)]" />,
        onSelect: () => onNavigate('calendar'),
      },
      {
        id: 'nav:charts',
        category: 'Navigate',
        title: 'Charts',
        subtitle: 'Saved & custom analytics',
        icon: <BarChart3 className="w-4 h-4 text-[var(--accent)]" />,
        onSelect: () => onNavigate('charts'),
      },
      {
        id: 'nav:excel_hub',
        category: 'Navigate',
        title: 'Excel Workbooks',
        subtitle: 'Saved spreadsheet workspaces',
        icon: <FileSpreadsheet className="w-4 h-4 text-[#059669]" />,
        onSelect: () => onNavigate('excel_hub'),
      },
      {
        id: 'nav:docs_hub',
        category: 'Navigate',
        title: 'Documents',
        subtitle: 'Saved rich documents & tables',
        icon: <FileText className="w-4 h-4 text-[#7c3aed]" />,
        onSelect: () => onNavigate('docs_hub'),
      },
      {
        id: 'nav:assistant',
        category: 'Navigate',
        title: 'AI Assistant',
        subtitle: 'Ask questions or create libraries & entries',
        icon: <Bot className="w-4 h-4 text-[var(--accent)]" />,
        onSelect: () => onNavigate('assistant'),
      },
      {
        id: 'set:automations',
        category: 'Settings',
        title: 'Workflow Automations & Macros',
        subtitle: 'Create, run, and manage automated workflows',
        icon: <Zap className="w-4 h-4 text-amber-500" />,
        onSelect: () => onOpenSettingsTab('automations'),
      },
      {
        id: 'set:schema_map',
        category: 'Settings',
        title: 'Schema Map',
        subtitle: 'Visual relationship map between libraries',
        icon: <Network className="w-4 h-4 text-emerald-600" />,
        onSelect: () => onOpenSettingsTab('schema_map'),
      },
      {
        id: 'set:sql',
        category: 'Settings',
        title: 'SQL Console',
        subtitle: 'Multi-query SQL editor & reports',
        icon: <Terminal className="w-4 h-4 text-[var(--accent)]" />,
        onSelect: () => onOpenSettingsTab('sql'),
      },
      {
        id: 'set:recycle_bin',
        category: 'Settings',
        title: 'Recycle Bin',
        subtitle: 'Restore deleted libraries & entries',
        icon: <Trash2 className="w-4 h-4 text-[var(--danger)]" />,
        onSelect: () => onOpenSettingsTab('recycle_bin'),
      },
      {
        id: 'set:libraries',
        category: 'Settings',
        title: 'Workspace Settings',
        subtitle: 'Locks, sync, backup, import/export, theme',
        icon: <Settings className="w-4 h-4 text-[var(--text-secondary)]" />,
        onSelect: () => onOpenSettingsTab('libraries'),
      },
    ];
    navItems.forEach((it) => {
      if (matches(it.title, it.subtitle, it.category)) out.push(it);
    });

    // Libraries
    libraries.forEach((lib) => {
      if (matches(lib.name, lib.group, lib.description)) {
        out.push({
          id: `lib:${lib.id}`,
          category: 'Libraries',
          title: lib.name,
          subtitle: `${lib.group || 'My Libraries'} · ${(recordsByLibrary[lib.id] || []).length} records`,
          icon: (
            <span
              className="w-5 h-5 rounded flex items-center justify-center text-white"
              style={{ backgroundColor: lib.color || '#1d5ce0' }}
            >
              <LibraryIcon name={lib.icon} className="w-3 h-3" />
            </span>
          ),
          onSelect: () => onSelectLibrary(lib.id),
        });
      }
    });

    // Charts
    savedCharts.forEach((c) => {
      const lib = libraries.find((l) => l.id === c.libraryId);
      if (matches(c.title, c.chartType, lib?.name)) {
        out.push({
          id: `chart:${c.id}`,
          category: 'Charts',
          title: c.title,
          subtitle: `${lib?.name || 'Library'} · ${c.chartType}`,
          icon: <BarChart3 className="w-4 h-4 text-[var(--accent)]" />,
          onSelect: () => onNavigate('dashboard'),
        });
      }
    });

    // AI Summary Cards
    summaries.forEach((s) => {
      const lib = libraries.find((l) => l.id === s.libraryId);
      if (matches(s.title, s.prompt, lib?.name)) {
        out.push({
          id: `sum:${s.id}`,
          category: 'AI Summaries',
          title: s.title,
          subtitle: lib?.name || 'Dashboard summary',
          icon: <Sparkles className="w-4 h-4 text-purple-500" />,
          onSelect: () => onNavigate('dashboard'),
        });
      }
    });

    // Records (limit to top 18 matches so palette stays snappy)
    let recMatches = 0;
    for (const lib of libraries) {
      if (recMatches >= 18) break;
      const rows = recordsByLibrary[lib.id] || [];
      for (const row of rows) {
        if (recMatches >= 18) break;
        const title = summarizeRecordTitle(lib, row);
        const hit =
          !q
            ? false
            : title.toLowerCase().includes(q) ||
              lib.name.toLowerCase().includes(q) ||
              lib.fields.some((f) => {
                const v = row[f.key];
                return (
                  v !== null &&
                  v !== undefined &&
                  typeof v !== 'object' &&
                  String(v).toLowerCase().includes(q)
                );
              });
        if (hit) {
          recMatches++;
          out.push({
            id: `rec:${lib.id}:${row.__id}`,
            category: 'Records',
            title,
            subtitle: lib.name,
            icon: <FileText className="w-4 h-4 text-[var(--text-muted)]" />,
            onSelect: () => onJumpToRecord(lib.id, row.__id),
          });
        }
      }
    }

    if (!q && out.length > 0 && libraries.length > 0) {
      // Show a few recent records when search is empty
      const preview = libraries.flatMap((lib) =>
        (recordsByLibrary[lib.id] || []).slice(0, 2).map((row) => ({ lib, row }))
      ).slice(0, 6);
      preview.forEach(({ lib, row }) => {
        out.push({
          id: `recent:${lib.id}:${row.__id}`,
          category: 'Recent Records',
          title: summarizeRecordTitle(lib, row),
          subtitle: lib.name,
          icon: <Database className="w-4 h-4 text-[var(--text-muted)]" />,
          onSelect: () => onJumpToRecord(lib.id, row.__id),
        });
      });
    }

    return out.slice(0, 40);
  }, [
    query,
    libraries,
    recordsByLibrary,
    savedCharts,
    summaries,
    reminderCount,
    onNavigate,
    onOpenSettingsTab,
    onSelectLibrary,
    onJumpToRecord,
    onOpenReminders,
  ]);

  const safeIdx = items.length > 0 ? Math.min(activeIdx, items.length - 1) : 0;

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/50 backdrop-blur-[1px] flex items-start justify-center pt-[10vh] px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Quick Jump"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-2xl overflow-hidden flex flex-col max-h-[72vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center gap-2.5">
          <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx((i) => (items.length ? (i + 1) % items.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
              } else if (e.key === 'Enter' && items[safeIdx]) {
                e.preventDefault();
                items[safeIdx].onSelect();
                onClose();
              }
            }}
            placeholder="Jump to library, record, @excel, @doc, @chart, or setting…"
            className="flex-1 bg-transparent text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-faint)] outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] cursor-pointer"
            aria-label="Close quick jump"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-2">
          {items.length === 0 ? (
            <div className="px-4 py-10 text-center text-[13px] text-[var(--text-muted)]">
              No matching libraries, records, charts, or settings for “{query}”.
            </div>
          ) : (
            items.map((item, idx) => {
              const prevCat = idx > 0 ? items[idx - 1].category : null;
              const isSelected = idx === safeIdx;
              return (
                <React.Fragment key={item.id}>
                  {prevCat !== item.category && (
                    <div className="px-4 pt-2 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-faint)]">
                      {item.category}
                    </div>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => {
                      item.onSelect();
                      onClose();
                    }}
                    className={`w-full px-4 py-2 flex items-center gap-3 text-left cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                        : 'hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="w-6 h-6 flex items-center justify-center shrink-0">
                      {item.icon}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-medium truncate">{item.title}</span>
                      {item.subtitle && (
                        <span className="block text-[11.5px] text-[var(--text-muted)] truncate">
                          {item.subtitle}
                        </span>
                      )}
                    </span>
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
          <span>↑↓ Navigate · Enter Open · Esc Close</span>
          <span className="font-mono">Ctrl+K / ⌘K</span>
        </div>
      </div>
    </div>
  );
}
