/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';
import { BarChart3, FileSpreadsheet, FileText } from 'lucide-react';
import {
  StudioMentionSuggestion,
  dispatchOpenStudioItem,
  extractActiveMentionQuery,
  getStudioMentionSuggestions,
  loadSavedDocs,
  loadSavedWorkbooks,
} from '../utils/studioStorage';

export function loadSavedChartsForMentions(): Array<{ id: string; title?: string; name?: string; libraryId?: string }> {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem('fb_v2_charts');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map((c: Record<string, unknown>) => ({
        id: String(c.id || ''),
        title: typeof c.title === 'string' ? c.title : typeof c.name === 'string' ? c.name : 'Chart',
        libraryId: typeof c.libraryId === 'string' ? c.libraryId : undefined,
      }));
    }
  } catch {
    // ignore
  }
  return [];
}

interface StudioMentionDropdownProps {
  value: string;
  charts?: Array<{ id: string; title?: string; name?: string; libraryId?: string }>;
  onSelect: (newValue: string) => void;
}

export function StudioMentionDropdown({ value, charts, onSelect }: StudioMentionDropdownProps) {
  const activeQuery = extractActiveMentionQuery(value);
  const suggestions = useMemo<StudioMentionSuggestion[]>(() => {
    if (!activeQuery) return [];
    const chartList = charts && charts.length > 0 ? charts : loadSavedChartsForMentions();
    return getStudioMentionSuggestions(activeQuery, chartList).slice(0, 6);
  }, [activeQuery, charts]);

  if (!activeQuery || suggestions.length === 0) return null;

  const applySuggestion = (s: StudioMentionSuggestion) => {
    const replaced = value.replace(/(@(?:excel|chart|doc)(?::[^\s]*)?)$/i, `${s.token} `);
    onSelect(replaced);
  };

  return (
    <div className="mt-1 rounded-lg border border-[#d0d5dd] dark:border-[#323e56] bg-white dark:bg-[#131926] shadow-lg overflow-hidden z-30">
      <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wide text-[#667085] dark:text-[#94a3b8] bg-[#f9fafb] dark:bg-[#0f172a] border-b border-[#e4e7ec] dark:border-[#232c3f]">
        Insert reference
      </div>
      <div className="max-h-44 overflow-y-auto divide-y divide-[#f2f4f7] dark:divide-[#1f293d]">
        {suggestions.map((s) => (
          <button
            key={`${s.kind}:${s.id}`}
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              applySuggestion(s);
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 text-left hover:bg-[#f5f8ff] dark:hover:bg-[#1a2438] cursor-pointer"
          >
            {s.kind === 'excel' ? (
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#059669] shrink-0" />
            ) : s.kind === 'chart' ? (
              <BarChart3 className="w-3.5 h-3.5 text-[#1d5ce0] shrink-0" />
            ) : (
              <FileText className="w-3.5 h-3.5 text-[#7c3aed] shrink-0" />
            )}
            <span className="text-[12.5px] font-medium text-[#101828] dark:text-[#f1f5f9] truncate flex-1">
              {s.name}
            </span>
            <span className="text-[10px] uppercase text-[#667085] dark:text-[#94a3b8] shrink-0">
              {s.kind}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Renders text turning `@excel:Name`, `@doc:Name`, `@chart:Name` tokens into clickable jump chips.
 */
export function renderTextWithStudioMentions(text: string): React.ReactNode {
  if (!text || !/@(?:excel|chart|doc):/i.test(text)) return text;
  const parts = text.split(/(@(?:excel|chart|doc):[^\n,.;!?]+?)(?=\s|$)/gi);
  return parts.map((part, idx) => {
    const match = part.match(/^@(excel|chart|doc):(.+)$/i);
    if (!match) return <React.Fragment key={idx}>{part}</React.Fragment>;
    const kind = match[1].toLowerCase() as 'excel' | 'chart' | 'doc';
    const rawName = match[2].trim();
    const resolveId = (): string => {
      if (kind === 'excel') {
        return loadSavedWorkbooks().find((w) => w.name.toLowerCase() === rawName.toLowerCase())?.id || rawName;
      }
      if (kind === 'doc') {
        return loadSavedDocs().find((d) => d.name.toLowerCase() === rawName.toLowerCase())?.id || rawName;
      }
      return loadSavedChartsForMentions().find((c) => (c.title || '').toLowerCase() === rawName.toLowerCase())?.id || rawName;
    };
    const cls =
      kind === 'excel'
        ? 'bg-[#ecfdf5] text-[#047857] border-[#a7f3d0] dark:bg-[#064e3b] dark:text-[#6ee7b7] dark:border-[#047857]'
        : kind === 'chart'
        ? 'bg-[#eff6ff] text-[#1d4ed8] border-[#bfdbfe] dark:bg-[#172642] dark:text-[#93c5fd] dark:border-[#1e3a8a]'
        : 'bg-[#f5f3ff] text-[#6d28d9] border-[#ddd6fe] dark:bg-[#2e1065] dark:text-[#c4b5fd] dark:border-[#5b21b6]';
    return (
      <button
        key={idx}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          dispatchOpenStudioItem({ kind, id: resolveId(), name: rawName });
        }}
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 mx-0.5 rounded border text-[11.5px] font-semibold cursor-pointer hover:opacity-85 ${cls}`}
      >
        {kind === 'excel' ? (
          <FileSpreadsheet className="w-3 h-3" />
        ) : kind === 'chart' ? (
          <BarChart3 className="w-3 h-3" />
        ) : (
          <FileText className="w-3 h-3" />
        )}
        <span>{rawName}</span>
      </button>
    );
  });
}
