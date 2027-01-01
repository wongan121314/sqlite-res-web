/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  Copy,
  FileCode2,
  Hand,
  Moon,
  PauseCircle,
  Pencil,
  Play,
  PlayCircle,
  Plus,
  Search,
  Sparkles,
  Sun,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  FlowWorkflow,
  buildStarterTemplates,
  formatTriggerSummary,
  getDefaultTriggerConfig,
} from './types';
import { countAllBlocks } from './treeOps';

function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(ts).toLocaleDateString();
}

export function WorkflowsHomeList({
  workflows,
  isDark,
  onToggleTheme,
  onEdit,
  onCreateNew,
  onLoadTemplate,
  onDuplicate,
  onDelete,
  onToggleEnabled,
  onPreview,
  onSwitchClassic,
}: {
  workflows: FlowWorkflow[];
  isDark: boolean;
  onToggleTheme: () => void;
  onEdit: (wf: FlowWorkflow) => void;
  onCreateNew: (name?: string) => void;
  onLoadTemplate: (tpl: FlowWorkflow) => void;
  onDuplicate: (wf: FlowWorkflow) => void;
  onDelete: (id: string) => void;
  onToggleEnabled: (id: string) => void;
  onPreview: (wf: FlowWorkflow) => void;
  onSwitchClassic?: () => void;
}) {
  const templates = useMemo(() => buildStarterTemplates(), []);
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'manual' | 'auto' | 'paused'>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workflows.filter((wf) => {
      const cfg = wf.triggerConfig || getDefaultTriggerConfig(wf.trigger);
      const isAuto = cfg.mode === 'auto';
      const isPaused = cfg.enabled === false;
      if (filterMode === 'manual' && isAuto) return false;
      if (filterMode === 'auto' && !isAuto) return false;
      if (filterMode === 'paused' && !isPaused) return false;
      if (!q) return true;
      const summary = formatTriggerSummary(cfg, wf.trigger).toLowerCase();
      return (
        wf.name.toLowerCase().includes(q) ||
        summary.includes(q) ||
        (wf.description || '').toLowerCase().includes(q)
      );
    });
  }, [workflows, search, filterMode]);

  const counts = useMemo(() => {
    let manual = 0;
    let auto = 0;
    let paused = 0;
    workflows.forEach((wf) => {
      const cfg = wf.triggerConfig || getDefaultTriggerConfig(wf.trigger);
      if (cfg.mode === 'auto') auto += 1;
      else manual += 1;
      if (cfg.enabled === false) paused += 1;
    });
    return { all: workflows.length, manual, auto, paused };
  }, [workflows]);

  return (
    <div
      className={`flex flex-col rounded-2xl border overflow-hidden min-h-[72vh] ${
        isDark
          ? 'bg-slate-950 border-slate-800 text-slate-100'
          : 'bg-slate-50 border-slate-200 text-slate-900'
      }`}
    >
      {/* Top header */}
      <header
        className={`px-4 sm:px-6 h-16 border-b flex items-center justify-between gap-2 ${
          isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
        }`}
      >
        <div className="min-w-0">
          <h2 className="text-[16px] sm:text-[18px] font-extrabold tracking-tight flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
              <Zap className="w-4 h-4 fill-current" />
            </span>
            <span className="truncate">Workflows</span>
            <span
              className={`text-[11.5px] font-mono font-semibold px-2 py-0.5 rounded-full ${
                isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {workflows.length}
            </span>
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onSwitchClassic && (
            <button
              type="button"
              onClick={onSwitchClassic}
              className={`h-10 px-3 rounded-xl border text-[12px] font-semibold hidden sm:inline-flex items-center gap-1.5 cursor-pointer ${
                isDark
                  ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              <FileCode2 className="w-4 h-4" /> Classic Rules
            </button>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            className={`w-10 h-10 rounded-xl border flex items-center justify-center cursor-pointer ${
              isDark
                ? 'border-slate-700 bg-slate-800 text-amber-300 hover:bg-slate-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => onCreateNew()}
            className="h-10 px-3.5 sm:px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>New Workflow</span>
          </button>
        </div>
      </header>

      {/* Body */}
      <div className="p-4 sm:p-6 space-y-6 flex-1 overflow-y-auto">
        {/* Search & filter bar */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search
              className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${
                isDark ? 'text-slate-500' : 'text-slate-400'
              }`}
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search workflows by name or trigger event..."
              className={`w-full h-11 pl-9 pr-3 rounded-xl border text-[13.5px] outline-none focus:ring-2 focus:ring-blue-500/40 ${
                isDark
                  ? 'bg-slate-900 border-slate-700 text-slate-100 placeholder:text-slate-500'
                  : 'bg-white border-slate-200 text-slate-900 placeholder:text-slate-400'
              }`}
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {([
              ['all', `All (${counts.all})`],
              ['auto', `Auto (${counts.auto})`],
              ['manual', `Manual (${counts.manual})`],
              ['paused', `Paused (${counts.paused})`],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilterMode(key)}
                className={`h-10 px-3 rounded-xl border text-[12px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  filterMode === key
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : isDark
                      ? 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Workflows list */}
        {workflows.length === 0 ? (
          <div
            className={`rounded-2xl border-2 border-dashed p-8 sm:p-12 text-center space-y-4 ${
              isDark ? 'border-slate-700 bg-slate-900/40' : 'border-slate-300 bg-white'
            }`}
          >
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
              <Zap className="w-7 h-7" />
            </div>
            <div>
              <h3 className="text-[16px] font-bold">No workflows yet</h3>
              <p className={`text-[13px] mt-1 max-w-md mx-auto ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Create a blank workflow to start assembling actions, logic, and events, or pick a starter template below.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onCreateNew()}
              className="h-11 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[13.5px] font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Create New Workflow
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div
            className={`rounded-2xl border p-8 text-center text-[13px] ${
              isDark ? 'border-slate-800 bg-slate-900/50 text-slate-400' : 'border-slate-200 bg-white text-slate-500'
            }`}
          >
            No workflows match your search or filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filtered.map((wf) => {
              const cfg = wf.triggerConfig || getDefaultTriggerConfig(wf.trigger);
              const isAuto = cfg.mode === 'auto';
              const isPaused = cfg.enabled === false;
              const summary = formatTriggerSummary(cfg, wf.trigger);
              const blockCount = countAllBlocks(wf.blocks);
              const isConfirmDel = confirmDeleteId === wf.id;

              return (
                <div
                  key={wf.id}
                  className={`rounded-2xl border-2 p-4 flex flex-col gap-3 transition-colors ${
                    isPaused
                      ? isDark
                        ? 'border-slate-700 border-dashed bg-slate-900/40 opacity-80'
                        : 'border-slate-300 border-dashed bg-slate-100/70 opacity-85'
                      : isDark
                        ? 'border-slate-800 bg-slate-900 hover:border-slate-600'
                        : 'border-slate-200 bg-white hover:border-blue-300 shadow-xs'
                  }`}
                >
                  {/* Top row: clickable title + status toggle */}
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onEdit(wf)}
                      className="flex-1 min-w-0 text-left cursor-pointer group"
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            isPaused
                              ? 'bg-slate-400 text-slate-950'
                              : isAuto
                                ? 'bg-emerald-500 text-white'
                                : 'bg-amber-500 text-slate-950'
                          }`}
                        >
                          {isAuto ? (
                            <Zap className="w-4 h-4 fill-current" />
                          ) : (
                            <Hand className="w-4 h-4" />
                          )}
                        </span>
                        <h3 className="text-[15px] font-bold truncate group-hover:text-blue-500 transition-colors">
                          {wf.name}
                        </h3>
                      </div>

                      <div className="flex items-center flex-wrap gap-1.5 mt-2">
                        <span
                          className={`text-[10px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                            isPaused
                              ? isDark
                                ? 'bg-slate-800 text-slate-400'
                                : 'bg-slate-200 text-slate-600'
                              : isAuto
                                ? isDark
                                  ? 'bg-emerald-950 text-emerald-300'
                                  : 'bg-emerald-100 text-emerald-800'
                                : isDark
                                  ? 'bg-amber-950 text-amber-300'
                                  : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {isPaused ? 'Paused' : isAuto ? 'Auto' : 'Manual'}
                        </span>
                        <span
                          className={`text-[11.5px] font-mono truncate max-w-[230px] ${
                            isDark ? 'text-slate-300' : 'text-slate-600'
                          }`}
                        >
                          {summary}
                        </span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleEnabled(wf.id)}
                      title={isPaused ? 'Enable workflow' : 'Pause workflow'}
                      aria-label={isPaused ? `Enable ${wf.name}` : `Pause ${wf.name}`}
                      className={`h-9 px-2.5 rounded-xl border text-[11.5px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer ${
                        isPaused
                          ? isDark
                            ? 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                            : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                          : isDark
                            ? 'border-emerald-800 bg-emerald-950/40 text-emerald-300'
                            : 'border-emerald-300 bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {isPaused ? (
                        <>
                          <PauseCircle className="w-3.5 h-3.5" /> Off
                        </>
                      ) : (
                        <>
                          <PlayCircle className="w-3.5 h-3.5" /> On
                        </>
                      )}
                    </button>
                  </div>

                  {/* Metadata */}
                  <div
                    className={`flex items-center justify-between text-[11.5px] font-mono pt-1 border-t ${
                      isDark ? 'border-slate-800 text-slate-400' : 'border-slate-100 text-slate-500'
                    }`}
                  >
                    <span>
                      {blockCount} {blockCount === 1 ? 'block' : 'blocks'}
                    </span>
                    <span>Updated {formatRelativeTime(wf.updatedAt)}</span>
                  </div>

                  {/* Action buttons */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => onEdit(wf)}
                      className="flex-1 min-w-[96px] h-10 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" /> Edit
                    </button>

                    <button
                      type="button"
                      onClick={() => onPreview(wf)}
                      className={`h-10 px-3 rounded-xl border text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        isDark
                          ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                      title="Preview / Run"
                    >
                      <Play className="w-3.5 h-3.5" /> Run
                    </button>

                    <button
                      type="button"
                      onClick={() => onDuplicate(wf)}
                      className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer ${
                        isDark
                          ? 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                      }`}
                      title="Duplicate workflow"
                      aria-label={`Duplicate ${wf.name}`}
                    >
                      <Copy className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (!isConfirmDel) {
                          setConfirmDeleteId(wf.id);
                          window.setTimeout(() => {
                            setConfirmDeleteId((cur) => (cur === wf.id ? null : cur));
                          }, 3200);
                          return;
                        }
                        setConfirmDeleteId(null);
                        onDelete(wf.id);
                      }}
                      className={`h-10 px-3 rounded-xl border text-[12px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors ${
                        isConfirmDel
                          ? 'bg-red-600 border-red-600 text-white'
                          : isDark
                            ? 'border-red-900/70 bg-slate-800 text-red-400 hover:bg-red-950/40'
                            : 'border-red-200 bg-white text-red-600 hover:bg-red-50'
                      }`}
                      title={isConfirmDel ? 'Tap again to delete' : 'Delete workflow'}
                      aria-label={`Delete ${wf.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                      {isConfirmDel && <span>Confirm</span>}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Starter templates */}
        <div className="space-y-2.5 pt-2">
          <div
            className={`text-[11.5px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${
              isDark ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            Starter Templates
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {templates.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => onLoadTemplate(tpl)}
                className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  isDark
                    ? 'border-slate-800 bg-slate-900/70 hover:border-blue-500'
                    : 'border-slate-200 bg-white hover:border-blue-500'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13.5px] font-bold">{tpl.name}</span>
                  <Plus className="w-4 h-4 text-blue-500 shrink-0" />
                </div>
                <div
                  className={`text-[11.5px] mt-1 line-clamp-2 ${
                    isDark ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  {tpl.description}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Mobile classic rules switch */}
        {onSwitchClassic && (
          <div className="sm:hidden pt-2">
            <button
              type="button"
              onClick={onSwitchClassic}
              className={`w-full h-11 rounded-xl border text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                isDark
                  ? 'border-slate-700 bg-slate-900 text-slate-200'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              <FileCode2 className="w-4 h-4" /> Open Classic Automations
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
