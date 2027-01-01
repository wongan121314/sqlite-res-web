/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  Cloud,
  Copy,
  FileCode2,
  FileJson,
  Folder,
  Hand,
  History,
  KeyRound,
  Loader2,
  Moon,
  PauseCircle,
  Pencil,
  Play,
  PlayCircle,
  Plus,
  Search,
  Sparkles,
  Star,
  Sun,
  Trash2,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  FlowWorkflow,
  buildStarterTemplates,
  formatTriggerSummary,
  getDefaultTriggerConfig,
} from './types';
import { countAllBlocks } from './treeOps';
import {
  NotifPermissionState,
  getNotificationPermission,
  requestBrowserNotificationPermission,
} from './notifications';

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
  fbUser,
  syncStatus = 'idle',
  syncMessage,
  classicCount = 0,
  onToggleTheme,
  onEdit,
  onCreateNew,
  onLoadTemplate,
  onDuplicate,
  onDelete,
  onToggleEnabled,
  onToggleFavorite,
  onPreview,
  onSwitchClassic,
  onCloudSync,
  onOpenHistory,
  onOpenVault,
  onOpenQuietHours,
  onOpenImportJson,
  onOpenImportClassic,
}: {
  workflows: FlowWorkflow[];
  isDark: boolean;
  fbUser?: User | null;
  syncStatus?: 'idle' | 'syncing' | 'synced' | 'error';
  syncMessage?: string | null;
  classicCount?: number;
  onToggleTheme: () => void;
  onEdit: (wf: FlowWorkflow) => void;
  onCreateNew: (name?: string) => void;
  onLoadTemplate: (tpl: FlowWorkflow) => void;
  onDuplicate: (wf: FlowWorkflow) => void;
  onDelete: (id: string) => void;
  onToggleEnabled: (id: string) => void;
  onToggleFavorite?: (id: string) => void;
  onPreview: (wf: FlowWorkflow) => void;
  onSwitchClassic?: () => void;
  onCloudSync?: () => void;
  onOpenHistory?: () => void;
  onOpenVault?: () => void;
  onOpenQuietHours?: () => void;
  onOpenImportJson?: () => void;
  onOpenImportClassic?: () => void;
}) {
  const templates = useMemo(() => buildStarterTemplates(), []);
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'favorites' | 'auto' | 'manual' | 'paused'>('all');
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [notifPerm, setNotifPerm] = useState<NotifPermissionState>(() => getNotificationPermission());
  const [notifTip, setNotifTip] = useState<string | null>(null);

  const folders = useMemo(() => {
    const set = new Set<string>();
    workflows.forEach((w) => {
      if (w.folder?.trim()) set.add(w.folder.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [workflows]);

  const handleNotifBellClick = async () => {
    const current = getNotificationPermission();
    setNotifPerm(current);
    if (current === 'granted') {
      setNotifTip('Browser notifications are enabled.');
      return;
    }
    if (current === 'denied') {
      setNotifTip(
        'Notifications are blocked in your browser. Open site settings next to the address bar and allow Notifications.'
      );
      return;
    }
    if (current === 'unsupported') {
      setNotifTip('Browser notifications are unavailable here — alerts will appear inside the app.');
      return;
    }
    const next = await requestBrowserNotificationPermission();
    setNotifPerm(next);
    if (next === 'granted') {
      setNotifTip('Notifications enabled!');
    } else if (next === 'denied') {
      setNotifTip(
        'Notifications were blocked. Allow them in browser site settings to receive alerts.'
      );
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workflows
      .filter((wf) => {
        const cfg = wf.triggerConfig || getDefaultTriggerConfig(wf.trigger);
        const isAuto = cfg.mode === 'auto';
        const isPaused = cfg.enabled === false;
        if (filterMode === 'favorites' && !wf.favorite) return false;
        if (filterMode === 'manual' && isAuto) return false;
        if (filterMode === 'auto' && !isAuto) return false;
        if (filterMode === 'paused' && !isPaused) return false;
        if (folderFilter !== 'all' && (wf.folder || '').trim() !== folderFilter) return false;
        if (!q) return true;
        const summary = formatTriggerSummary(cfg, wf.trigger).toLowerCase();
        const tagText = (wf.tags || []).join(' ').toLowerCase();
        return (
          wf.name.toLowerCase().includes(q) ||
          summary.includes(q) ||
          (wf.folder || '').toLowerCase().includes(q) ||
          tagText.includes(q) ||
          (wf.description || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (Boolean(a.favorite) !== Boolean(b.favorite)) return a.favorite ? -1 : 1;
        return (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0);
      });
  }, [workflows, search, filterMode, folderFilter]);

  const counts = useMemo(() => {
    let favorites = 0;
    let manual = 0;
    let auto = 0;
    let paused = 0;
    workflows.forEach((wf) => {
      if (wf.favorite) favorites += 1;
      const cfg = wf.triggerConfig || getDefaultTriggerConfig(wf.trigger);
      if (cfg.mode === 'auto') auto += 1;
      else manual += 1;
      if (cfg.enabled === false) paused += 1;
    });
    return { all: workflows.length, favorites, manual, auto, paused };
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
        className={`px-3 sm:px-6 h-14 sm:h-16 border-b flex items-center justify-between gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
          isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
        }`}
      >
        <div className="min-w-0 shrink-0">
          <h2 className="text-[15px] sm:text-[18px] font-extrabold tracking-tight flex items-center gap-1.5 sm:gap-2">
            <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
              <Zap className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current" />
            </span>
            <span className="truncate">Workflows</span>
            <span
              className={`text-[11px] font-mono font-semibold px-1.5 sm:px-2 py-0.5 rounded-full ${
                isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {workflows.length}
            </span>
          </h2>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {onSwitchClassic && (
            <button
              type="button"
              onClick={onSwitchClassic}
              title="Classic Rules"
              className={`h-9 sm:h-10 px-2.5 sm:px-3 rounded-xl border text-[12px] font-semibold hidden sm:inline-flex items-center gap-1.5 cursor-pointer ${
                isDark
                  ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              <FileCode2 className="w-4 h-4" />
              <span className="hidden md:inline">Classic Rules</span>
            </button>
          )}

          {notifPerm !== 'unsupported' && (
            <button
              type="button"
              onClick={handleNotifBellClick}
              aria-label={
                notifPerm === 'granted'
                  ? 'Notifications enabled'
                  : notifPerm === 'denied'
                    ? 'Notifications blocked — tap for help'
                    : 'Allow browser notifications'
              }
              title={
                notifPerm === 'granted'
                  ? 'Notifications enabled'
                  : notifPerm === 'denied'
                    ? 'Notifications blocked — tap for help'
                    : 'Allow notifications'
              }
              className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer ${
                notifPerm === 'granted'
                  ? isDark
                    ? 'border-emerald-700/70 bg-emerald-950/40 text-emerald-300'
                    : 'border-emerald-300 bg-emerald-50 text-emerald-700'
                  : notifPerm === 'denied'
                    ? isDark
                      ? 'border-red-800/70 bg-red-950/40 text-red-300'
                      : 'border-red-200 bg-red-50 text-red-600'
                    : isDark
                      ? 'border-amber-600/70 bg-amber-950/50 text-amber-300'
                      : 'border-amber-400 bg-amber-50 text-amber-700'
              }`}
            >
              {notifPerm === 'denied' ? <BellOff className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
            </button>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            title={isDark ? 'Light theme' : 'Dark theme'}
            className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer ${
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
            className="h-9 sm:h-10 px-2.5 sm:px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[12px] sm:text-[13px] font-bold inline-flex items-center gap-1 sm:gap-1.5 shrink-0 cursor-pointer shadow-sm"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>New</span>
            <span className="hidden sm:inline">Workflow</span>
          </button>
        </div>
      </header>

      {notifTip && (
        <div
          className={`px-3 sm:px-6 py-2 border-b text-[11.5px] sm:text-[12px] flex items-center justify-between gap-2 ${
            notifPerm === 'granted'
              ? isDark
                ? 'bg-emerald-950/60 border-emerald-800 text-emerald-200'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : isDark
                ? 'bg-amber-950/50 border-amber-800/70 text-amber-200'
                : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <span className="leading-snug">{notifTip}</span>
          <button
            type="button"
            onClick={() => setNotifTip(null)}
            aria-label="Dismiss notification message"
            className="w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0 opacity-75 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Compact utility tools row (Cloud Sync, History, Vault, Quiet Hours, Import) */}
      <div
        className={`px-3 sm:px-6 py-2 border-b flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
          isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-white/80 border-slate-200'
        }`}
      >
        {fbUser && onCloudSync && (
          <button
            type="button"
            onClick={onCloudSync}
            className={`h-8 px-2.5 rounded-lg border text-[11.5px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
              syncStatus === 'error'
                ? 'border-red-500/50 text-red-500 bg-red-500/10'
                : syncStatus === 'synced'
                  ? 'border-emerald-500/50 text-emerald-600 dark:text-emerald-300 bg-emerald-500/10'
                  : isDark
                    ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            {syncStatus === 'syncing' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Cloud className="w-3.5 h-3.5" />
            )}
            <span>{syncStatus === 'syncing' ? 'Syncing…' : syncMessage || 'Cloud Sync'}</span>
          </button>
        )}
        {onOpenHistory && (
          <button
            type="button"
            onClick={onOpenHistory}
            className={`h-8 px-2.5 rounded-lg border text-[11.5px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
              isDark ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            <History className="w-3.5 h-3.5 text-blue-500" />
            <span>History</span>
          </button>
        )}
        {onOpenVault && (
          <button
            type="button"
            onClick={onOpenVault}
            className={`h-8 px-2.5 rounded-lg border text-[11.5px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
              isDark ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5 text-amber-500" />
            <span>Vault</span>
          </button>
        )}
        {onOpenQuietHours && (
          <button
            type="button"
            onClick={onOpenQuietHours}
            className={`h-8 px-2.5 rounded-lg border text-[11.5px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
              isDark ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Moon className="w-3.5 h-3.5 text-indigo-500" />
            <span>Quiet Hours</span>
          </button>
        )}
        {onOpenImportJson && (
          <button
            type="button"
            onClick={onOpenImportJson}
            className={`h-8 px-2.5 rounded-lg border text-[11.5px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
              isDark ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            <FileJson className="w-3.5 h-3.5 text-emerald-500" />
            <span>Import JSON</span>
          </button>
        )}
        {classicCount > 0 && onOpenImportClassic && (
          <button
            type="button"
            onClick={onOpenImportClassic}
            className={`h-8 px-2.5 rounded-lg border text-[11.5px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
              isDark ? 'border-purple-700/70 bg-purple-950/40 text-purple-200' : 'border-purple-300 bg-purple-50 text-purple-800'
            }`}
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>Import Classic ({classicCount})</span>
          </button>
        )}
      </div>

      {/* Body */}
      <div className="p-3 sm:p-6 space-y-4 sm:space-y-6 flex-1 overflow-y-auto">
        {/* Search & filter bar */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-2.5">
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
              placeholder="Search workflows..."
              className={`w-full h-10 sm:h-11 pl-9 pr-3 rounded-xl border text-[13px] sm:text-[13.5px] outline-none focus:ring-2 focus:ring-blue-500/40 ${
                isDark
                  ? 'bg-slate-900 border-slate-700 text-slate-100 placeholder:text-slate-500'
                  : 'bg-white border-slate-200 text-slate-900 placeholder:text-slate-400'
              }`}
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {([
              ['all', `All (${counts.all})`],
              ...(counts.favorites > 0 ? [['favorites', `★ (${counts.favorites})`] as const] : []),
              ['auto', `Auto (${counts.auto})`],
              ['manual', `Manual (${counts.manual})`],
              ['paused', `Paused (${counts.paused})`],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilterMode(key)}
                className={`h-9 sm:h-10 px-2.5 sm:px-3 rounded-xl border text-[11.5px] sm:text-[12px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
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

        {/* Folder filter chips */}
        {folders.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={() => setFolderFilter('all')}
              className={`h-7 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer ${
                folderFilter === 'all'
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-950'
                  : isDark
                    ? 'border-slate-700 bg-slate-900 text-slate-300'
                    : 'border-slate-200 bg-white text-slate-600'
              }`}
            >
              <Folder className="w-3 h-3" /> All folders
            </button>
            {folders.map((folder) => (
              <button
                key={folder}
                type="button"
                onClick={() => setFolderFilter(folderFilter === folder ? 'all' : folder)}
                className={`h-7 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer ${
                  folderFilter === folder
                    ? 'bg-amber-500 text-slate-950 border-amber-500'
                    : isDark
                      ? 'border-slate-700 bg-slate-900 text-slate-300'
                      : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                {folder}
              </button>
            ))}
          </div>
        )}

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
                  className={`rounded-2xl border-2 p-3 sm:p-4 flex flex-col gap-2.5 sm:gap-3 transition-colors ${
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
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            isPaused
                              ? 'bg-slate-400 text-slate-950'
                              : isAuto
                                ? 'bg-emerald-500 text-white'
                                : 'bg-amber-500 text-slate-950'
                          }`}
                        >
                          {isAuto ? (
                            <Zap className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current" />
                          ) : (
                            <Hand className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                          )}
                        </span>
                        <h3 className="text-[14px] sm:text-[15px] font-bold truncate group-hover:text-blue-500 transition-colors">
                          {wf.name}
                        </h3>
                      </div>

                      <div className="flex items-center flex-wrap gap-1.5 mt-1.5 sm:mt-2">
                        <span
                          className={`text-[9.5px] sm:text-[10px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded ${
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
                          className={`text-[11px] sm:text-[11.5px] font-mono truncate max-w-[170px] sm:max-w-[230px] ${
                            isDark ? 'text-slate-300' : 'text-slate-600'
                          }`}
                        >
                          {summary}
                        </span>
                        {wf.folder && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {wf.folder}
                          </span>
                        )}
                        {(wf.tags || []).slice(0, 2).map((tag) => (
                          <span
                            key={tag}
                            className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-300"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      {onToggleFavorite && (
                        <button
                          type="button"
                          onClick={() => onToggleFavorite(wf.id)}
                          aria-label={wf.favorite ? 'Unpin favorite' : 'Pin as favorite'}
                          title={wf.favorite ? 'Unpin favorite' : 'Pin as favorite'}
                          className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl border flex items-center justify-center cursor-pointer ${
                            wf.favorite
                              ? 'border-amber-400 bg-amber-500/15 text-amber-500'
                              : isDark
                                ? 'border-slate-700 bg-slate-800 text-slate-400 hover:text-amber-400'
                                : 'border-slate-200 bg-white text-slate-400 hover:text-amber-500'
                          }`}
                        >
                          <Star className={`w-3.5 h-3.5 ${wf.favorite ? 'fill-current' : ''}`} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onToggleEnabled(wf.id)}
                        title={isPaused ? 'Enable workflow' : 'Pause workflow'}
                        aria-label={isPaused ? `Enable ${wf.name}` : `Pause ${wf.name}`}
                        className={`h-8 sm:h-9 px-2 sm:px-2.5 rounded-xl border text-[11px] sm:text-[11.5px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer ${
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
                            <PauseCircle className="w-3.5 h-3.5" />
                            <span className="hidden xs:inline">Off</span>
                          </>
                        ) : (
                          <>
                            <PlayCircle className="w-3.5 h-3.5" />
                            <span className="hidden xs:inline">On</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Metadata */}
                  <div
                    className={`flex items-center justify-between text-[11px] sm:text-[11.5px] font-mono pt-1 border-t ${
                      isDark ? 'border-slate-800 text-slate-400' : 'border-slate-100 text-slate-500'
                    }`}
                  >
                    <span>
                      {blockCount} {blockCount === 1 ? 'block' : 'blocks'}
                    </span>
                    <span>Updated {formatRelativeTime(wf.updatedAt)}</span>
                  </div>

                  {/* Action buttons */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onEdit(wf)}
                      className="flex-1 min-w-0 h-9 sm:h-10 px-2.5 sm:px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[12px] sm:text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5 shrink-0" />
                      <span>Edit</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onPreview(wf)}
                      aria-label={`Run ${wf.name}`}
                      title="Preview / Run"
                      className={`w-9 h-9 sm:w-auto sm:h-10 sm:px-3 rounded-xl border text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer ${
                        isDark
                          ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Run</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDuplicate(wf)}
                      className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer ${
                        isDark
                          ? 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                      }`}
                      title="Duplicate workflow"
                      aria-label={`Duplicate ${wf.name}`}
                    >
                      <Copy className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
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
                      className={`h-9 sm:h-10 ${isConfirmDel ? 'px-2.5 gap-1' : 'w-9 sm:w-10'} rounded-xl border text-[11px] sm:text-[12px] font-bold inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                        isConfirmDel
                          ? 'bg-red-600 border-red-600 text-white'
                          : isDark
                            ? 'border-red-900/70 bg-slate-800 text-red-400 hover:bg-red-950/40'
                            : 'border-red-200 bg-white text-red-600 hover:bg-red-50'
                      }`}
                      title={isConfirmDel ? 'Tap again to delete' : 'Delete workflow'}
                      aria-label={`Delete ${wf.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                      {isConfirmDel && <span>?</span>}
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
