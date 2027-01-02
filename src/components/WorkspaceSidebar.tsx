/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  LayoutGrid,
  CalendarDays,
  BarChart3,
  Settings,
  Plus,
  Search,
  Lock,
  Moon,
  Sun,
  X,
  ChevronDown,
  ChevronRight,
  Database,
  Info,
  KeyRound,
  LayoutDashboard,
  Cloud,
  CloudOff,
  Loader2,
  Users,
  LogIn,
  Bot,
  Star,
  Bell,
  FileSpreadsheet,
  FileText,
} from 'lucide-react';
import { FavoriteEntryRef, LibraryDef, PendingSyncState, RecordRow, summarizeRecordTitle } from '../types/database';
import { LibraryIcon } from './LibraryIcon';
import { PWAInstallButton } from './PWAInstallButton';
import {
  formatSharedByLabel,
  formatSharedDate,
  type SharedLibraryIndexEntry,
} from '../services/firestoreSharing';

export type WorkspacePage = 'dashboard' | 'home' | 'library' | 'calendar' | 'charts' | 'excel_hub' | 'docs_hub' | 'settings' | 'about' | 'assistant';

interface WorkspaceSidebarProps {
  libraries: LibraryDef[];
  recordsByLibrary: Record<string, RecordRow[]>;
  customGroupNames?: string[];
  activePage: WorkspacePage;
  activeLibraryId: string | null;
  darkMode: boolean;
  isOnline?: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onNavigate: (page: WorkspacePage) => void;
  onSelectLibrary: (libraryId: string) => void;
  onOpenNewLibrary: (groupName?: string) => void;
  onToggleDarkMode: () => void;
  driveConnected?: boolean;
  driveSyncing?: boolean;
  driveSyncingLibraryId?: string | null;
  driveSyncStatus?: 'idle' | 'syncing' | 'synced' | 'expired' | 'error';
  driveLastSynced?: string | null;
  pendingSync?: PendingSyncState | null;
  onOpenSyncSettings?: () => void;
  sharedLibraries?: SharedLibraryIndexEntry[];
  ownedSharedIds?: Set<string>;
  activeSharedLibraryId?: string | null;
  fbUserEmail?: string | null;
  onSelectSharedLibrary?: (entry: SharedLibraryIndexEntry) => void;
  onSignInCloud?: () => void;
  favorites?: FavoriteEntryRef[];
  onSelectFavorite?: (libraryId: string, recordId: string) => void;
  onToggleFavorite?: (libraryId: string, recordId: string) => void;
  reminderCount?: number;
  overdueCount?: number;
  onOpenReminders?: () => void;
  onOpenQuickJump?: () => void;
}

export function WorkspaceSidebar({
  libraries,
  recordsByLibrary,
  customGroupNames = [],
  activePage,
  activeLibraryId,
  darkMode,
  isOnline = true,
  mobileOpen,
  onCloseMobile,
  onNavigate,
  onSelectLibrary,
  onOpenNewLibrary,
  onToggleDarkMode,
  driveConnected = false,
  driveSyncing = false,
  driveSyncingLibraryId = null,
  driveSyncStatus = 'idle',
  driveLastSynced = null,
  pendingSync = null,
  onOpenSyncSettings,
  sharedLibraries = [],
  ownedSharedIds,
  activeSharedLibraryId = null,
  fbUserEmail = null,
  onSelectSharedLibrary,
  onSignInCloud,
  favorites = [],
  onSelectFavorite,
  onToggleFavorite,
  reminderCount = 0,
  overdueCount = 0,
  onOpenReminders,
  onOpenQuickJump,
}: WorkspaceSidebarProps) {
  const [query, setQuery] = useState('');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [starterOpen, setStarterOpen] = useState(true);
  const [favoritesOpen, setFavoritesOpen] = useState(true);
  const [sharedOpen, setSharedOpen] = useState(true);
  const [studioOpen, setStudioOpen] = useState(true);

  const toggleGroup = (groupName: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [groupName]: !prev[groupName] }));
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return libraries;
    return libraries.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.group.toLowerCase().includes(q) ||
        l.description.toLowerCase().includes(q)
    );
  }, [libraries, query]);

  const customGroups = useMemo(() => {
    const map = new Map<string, LibraryDef[]>();
    if (!query.trim()) {
      customGroupNames.forEach((raw) => {
        const g = raw.trim();
        if (g && !map.has(g)) map.set(g, []);
      });
    }
    filtered
      .filter((l) => !l.isStarter)
      .forEach((l) => {
        const g = (l.group || '').trim() || 'My Libraries';
        if (!map.has(g)) map.set(g, []);
        map.get(g)!.push(l);
      });
    // Ensure "My Libraries" appears first if present or if no custom libraries exist
    const entries = Array.from(map.entries());
    entries.sort(([a], [b]) => {
      if (a === 'My Libraries') return -1;
      if (b === 'My Libraries') return 1;
      return a.localeCompare(b);
    });
    if (entries.length === 0) {
      entries.push(['My Libraries', []]);
    }
    return entries;
  }, [filtered, customGroupNames, query]);

  const starterLibraries = useMemo(() => filtered.filter((l) => Boolean(l.isStarter)), [filtered]);

  const resolvedFavorites = useMemo(() => {
    const q = query.trim().toLowerCase();
    return favorites
      .map((fav) => {
        const lib = libraries.find((l) => l.id === fav.libraryId);
        if (!lib) return null;
        const row = (recordsByLibrary[fav.libraryId] || []).find((r) => r.__id === fav.recordId);
        if (!row) return null;
        const title = summarizeRecordTitle(lib, row);
        if (q && !title.toLowerCase().includes(q) && !lib.name.toLowerCase().includes(q)) return null;
        return { fav, lib, title };
      })
      .filter((x): x is { fav: FavoriteEntryRef; lib: LibraryDef; title: string } => x !== null);
  }, [favorites, libraries, recordsByLibrary, query]);

  const syncTooltip = useMemo(() => {
    if (!isOnline && pendingSync) return 'Offline · Pending sync queued (click Sync settings to check or cancel)';
    if (!isOnline) return 'Offline — changes saved locally';
    if (pendingSync) return 'Pending sync ready — click Settings to run or cancel';
    if (driveSyncing || driveSyncStatus === 'syncing') return 'Syncing to Google Drive…';
    if (driveSyncStatus === 'error') return 'Sync error — check Settings';
    if (driveSyncStatus === 'expired') return 'Sync paused — reconnect in Settings';
    if (driveConnected) {
      return driveLastSynced
        ? `Sync active · last synced ${new Date(driveLastSynced).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
        : 'Sync active';
    }
    return 'Local only (sync inactive)';
  }, [isOnline, pendingSync, driveConnected, driveSyncing, driveSyncStatus, driveLastSynced]);

  const isGlobalSyncing = (driveSyncing || driveSyncStatus === 'syncing') && !driveSyncingLibraryId;

  const renderSyncIndicator = (forLibraryId?: string) => {
    const isThisSyncing = forLibraryId
      ? (driveSyncing || driveSyncStatus === 'syncing') &&
        (!driveSyncingLibraryId || driveSyncingLibraryId === forLibraryId)
      : isGlobalSyncing;
    if (!isOnline) {
      return (
        <span title={syncTooltip} aria-label={syncTooltip} className="shrink-0 inline-flex">
          <CloudOff className={`w-3 h-3 ${pendingSync ? 'text-amber-500' : 'text-[#667085] dark:text-[#64748b]'}`} />
        </span>
      );
    }
    if (pendingSync) {
      const matchesTarget =
        !forLibraryId || !pendingSync.targetLibraryId || pendingSync.targetLibraryId === forLibraryId;
      if (matchesTarget) {
        return (
          <span title={syncTooltip} aria-label={syncTooltip} className="shrink-0 inline-flex">
            <Cloud className="w-3 h-3 text-amber-500" />
          </span>
        );
      }
    }
    if (isThisSyncing) {
      return (
        <span title={forLibraryId ? 'Syncing this library…' : syncTooltip} aria-label="Syncing" className="shrink-0 inline-flex">
          <Loader2 className="w-3 h-3 animate-spin text-[#1d5ce0] dark:text-[#4f8bff]" />
        </span>
      );
    }
    if (driveSyncStatus === 'error' || driveSyncStatus === 'expired') {
      return (
        <span title={syncTooltip} aria-label={syncTooltip} className="shrink-0 inline-flex">
          <CloudOff className="w-3 h-3 text-amber-500" />
        </span>
      );
    }
    if (driveConnected) {
      return (
        <span title={syncTooltip} aria-label={syncTooltip} className="shrink-0 inline-flex">
          <Cloud
            className={`w-3 h-3 ${
              driveSyncStatus === 'synced'
                ? 'text-emerald-500'
                : 'text-[#1d5ce0] dark:text-[#4f8bff]'
            }`}
          />
        </span>
      );
    }
    return (
      <span
        title={syncTooltip}
        aria-label={syncTooltip}
        className="w-1.5 h-1.5 rounded-full bg-[#cbd5e1] dark:bg-[#475569] shrink-0"
      />
    );
  };

  const navItemClass = (isActive: boolean) =>
    `w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
      isActive
        ? 'bg-[#eef4ff] text-[#1d5ce0] dark:bg-[#172642] dark:text-[#699cff]'
        : 'text-[#475467] hover:bg-[#f1f3f6] hover:text-[#101828] dark:text-[#94a3b8] dark:hover:bg-[#1b2333] dark:hover:text-[#f1f5f9]'
    }`;

  const renderLibraryRow = (lib: LibraryDef) => {
    const isActive = activePage === 'library' && activeLibraryId === lib.id;
    const count = (recordsByLibrary[lib.id] || []).length;
    return (
      <button
        key={lib.id}
        type="button"
        onClick={() => {
          onSelectLibrary(lib.id);
          onCloseMobile();
        }}
        className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[13px] transition-colors cursor-pointer group ${
          isActive
            ? 'bg-[#eef4ff] text-[#1d5ce0] font-semibold dark:bg-[#172642] dark:text-[#699cff]'
            : 'text-[#344054] hover:bg-[#f1f3f6] font-medium dark:text-[#cbd5e1] dark:hover:bg-[#1b2333]'
        }`}
      >
        <span
          className="w-6 h-6 rounded-md flex items-center justify-center shrink-0 text-white"
          style={{ backgroundColor: lib.color || '#1d5ce0' }}
          aria-hidden="true"
        >
          <LibraryIcon name={lib.icon} className="w-3.5 h-3.5" />
        </span>
        <span className="truncate flex-1 text-left">{lib.name}</span>
        {lib.passwordHash && (
          <KeyRound
            className="w-3 h-3 text-[#1d5ce0] dark:text-[#4f8bff] shrink-0"
            aria-label="Password protected"
          />
        )}
        {lib.locked && (
          <Lock
            className="w-3 h-3 text-[#667085] dark:text-[#64748b] shrink-0"
            aria-label="Locked against deletion"
          />
        )}
        {ownedSharedIds?.has(lib.id) && (
          <Users
            className="w-3 h-3 text-[#1d5ce0] dark:text-[#4f8bff] shrink-0"
            aria-label="Shared with collaborators"
          />
        )}
        {renderSyncIndicator(lib.id)}
        <span className="text-[11px] font-mono tabular-nums text-[#667085] dark:text-[#64748b] shrink-0">
          {count}
        </span>
      </button>
    );
  };

  const sidebarBody = (
    <div className="flex flex-col h-full bg-[#ffffff] dark:bg-[#131926] border-r border-[#e4e7ec] dark:border-[#232c3f]">
      {/* Brand header */}
      <div className="h-14 px-4 flex items-center justify-between gap-2 border-b border-[#e4e7ec] dark:border-[#232c3f] shrink-0">
        <button
          type="button"
          onClick={() => {
            onNavigate('home');
            onCloseMobile();
          }}
          className="flex items-center gap-2 text-[15px] font-bold tracking-tight text-[#101828] dark:text-[#f1f5f9] whitespace-nowrap cursor-pointer min-w-0"
        >
          <span
            className={`w-7 h-7 rounded-lg text-white flex items-center justify-center shrink-0 transition-colors ${
              isOnline ? 'bg-[#1d5ce0]' : 'bg-[#475467] dark:bg-[#334155]'
            }`}
            title={isOnline ? 'Online' : 'Offline — saved locally'}
          >
            <Database className="w-4 h-4" />
          </span>
          <span className="truncate">Fieldbase</span>
        </button>
        <div className="flex items-center gap-1 shrink-0">
          {pendingSync && (
            <button
              type="button"
              onClick={() => {
                onOpenSyncSettings?.();
                onCloseMobile();
              }}
              title="Pending sync queued — open Sync Settings to check or cancel"
              className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10.5px] font-semibold hover:bg-amber-500/25 cursor-pointer"
            >
              Pending sync
            </button>
          )}
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 rounded-md text-[#667085] hover:bg-[#f1f3f6] dark:hover:bg-[#1b2333] cursor-pointer"
            aria-label="Close sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Unified Find library & Quick jump */}
      <div className="px-3 pt-3 pb-2 shrink-0">
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#667085] dark:text-[#64748b] pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && onOpenQuickJump) {
                e.preventDefault();
                onOpenQuickJump();
                onCloseMobile();
              }
            }}
            placeholder={onOpenQuickJump ? 'Search or quick jump…' : 'Find library...'}
            aria-label="Search libraries or quick jump"
            className={`w-full pl-8 ${onOpenQuickJump ? 'pr-16' : 'pr-3'} py-1.5 text-[12.5px] rounded-lg bg-[#f7f8fa] dark:bg-[#0b0f17] border border-[#e4e7ec] dark:border-[#232c3f] text-[#101828] dark:text-[#f1f5f9] placeholder:text-[#667085] focus:outline-none focus:border-[#1d5ce0] dark:focus:border-[#4f8bff]`}
          />
          {onOpenQuickJump && (
            <button
              type="button"
              onClick={() => {
                onOpenQuickJump();
                onCloseMobile();
              }}
              title="Open global quick jump (Ctrl+K)"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded bg-[#e4e7ec]/80 dark:bg-[#1e293b] hover:bg-[#d0d5dd] dark:hover:bg-[#334155] text-[10px] font-mono text-[#475467] dark:text-[#94a3b8] shrink-0 cursor-pointer"
            >
              Ctrl K
            </button>
          )}
        </div>
      </div>

      {/* Scrollable navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-5" aria-label="Workspace navigation">
        <div className="space-y-0.5">
          <button
            type="button"
            onClick={() => {
              onNavigate('dashboard');
              onCloseMobile();
            }}
            className={navItemClass(activePage === 'dashboard')}
          >
            <LayoutDashboard className="w-4 h-4 shrink-0" />
            <span>Dashboard</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onNavigate('home');
              onCloseMobile();
            }}
            className={navItemClass(activePage === 'home')}
          >
            <LayoutGrid className="w-4 h-4 shrink-0" />
            <span>All Libraries</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onNavigate('calendar');
              onCloseMobile();
            }}
            className={navItemClass(activePage === 'calendar')}
          >
            <CalendarDays className="w-4 h-4 shrink-0" />
            <span>Calendar</span>
          </button>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => setStudioOpen((o) => !o)}
              className={navItemClass(activePage === 'charts' || activePage === 'excel_hub' || activePage === 'docs_hub')}
            >
              <BarChart3 className="w-4 h-4 shrink-0" />
              <span className="flex-1 text-left">Charts &amp; Studio</span>
              {studioOpen ? (
                <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-70" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-70" />
              )}
            </button>
            {studioOpen && (
              <div className="pl-5 space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('charts');
                    onCloseMobile();
                  }}
                  className={navItemClass(activePage === 'charts')}
                >
                  <BarChart3 className="w-3.5 h-3.5 shrink-0" />
                  <span>Charts</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('excel_hub');
                    onCloseMobile();
                  }}
                  className={navItemClass(activePage === 'excel_hub')}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 shrink-0 text-[#059669] dark:text-[#34d399]" />
                  <span>Excel Workbooks</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('docs_hub');
                    onCloseMobile();
                  }}
                  className={navItemClass(activePage === 'docs_hub')}
                >
                  <FileText className="w-3.5 h-3.5 shrink-0 text-[#7c3aed] dark:text-[#a78bfa]" />
                  <span>Documents</span>
                </button>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              onNavigate('settings');
              onCloseMobile();
            }}
            className={navItemClass(activePage === 'settings')}
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span>Settings</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onNavigate('about');
              onCloseMobile();
            }}
            className={navItemClass(activePage === 'about')}
          >
            <Info className="w-4 h-4 shrink-0" />
            <span>About</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onNavigate('assistant');
              onCloseMobile();
            }}
            className={navItemClass(activePage === 'assistant')}
          >
            <Bot className="w-4 h-4 shrink-0" />
            <span>AI Assistant</span>
          </button>
          {onOpenReminders && (
            <button
              type="button"
              onClick={() => {
                onOpenReminders();
                onCloseMobile();
              }}
              className={navItemClass(false)}
            >
              <Bell className="w-4 h-4 shrink-0" />
              <span className="flex-1 text-left">Reminders</span>
              {reminderCount > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums shrink-0 ${
                    overdueCount > 0
                      ? 'bg-rose-500 text-white'
                      : 'bg-[#1d5ce0]/15 text-[#1d5ce0] dark:bg-[#4f8bff]/20 dark:text-[#699cff]'
                  }`}
                >
                  {reminderCount}
                </span>
              )}
            </button>
          )}
        </div>

        {/* Shared Section (below All Libraries, Calendar, Charts, Settings, About) */}
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => setSharedOpen((o) => !o)}
            className="flex items-center gap-1 px-1 text-[11.5px] font-semibold text-[#667085] dark:text-[#94a3b8] hover:text-[#101828] dark:hover:text-[#f1f5f9] cursor-pointer"
          >
            {sharedOpen ? (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 shrink-0" />
            )}
            <Users className="w-3 h-3 shrink-0" />
            <span>Shared</span>
            <span className="font-mono text-[10.5px] ml-1 text-[#98a2b3]">
              {sharedLibraries.length}
            </span>
          </button>
          {sharedOpen && (
            <div className="space-y-0.5 pt-0.5">
              {!fbUserEmail ? (
                <button
                  type="button"
                  onClick={() => {
                    onSignInCloud?.();
                    onCloseMobile();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-dashed border-[#d0d5dd] dark:border-[#323e56] text-[12px] text-[#475467] dark:text-[#94a3b8] hover:border-[#1d5ce0] hover:text-[#1d5ce0] transition-colors cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Sign in for shared</span>
                </button>
              ) : sharedLibraries.length === 0 ? (
                <div className="px-2.5 py-1.5 text-[11.5px] text-[#98a2b3] dark:text-[#64748b] truncate">
                  No shared libraries yet
                </div>
              ) : (
                sharedLibraries.map((entry) => {
                  const isActive = activePage === 'library' && activeSharedLibraryId === entry.libraryId;
                  const senderShort = (entry.ownerName || '').trim() || (entry.ownerEmail || '').split('@')[0] || 'Unknown';
                  const sharedDateShort = formatSharedDate(entry.createdAt, 'short');
                  const sharedDateFull = formatSharedDate(entry.createdAt, 'full');
                  const senderFull = formatSharedByLabel(entry);
                  return (
                    <button
                      key={entry.libraryId}
                      type="button"
                      onClick={() => {
                        onSelectSharedLibrary?.(entry);
                        onCloseMobile();
                      }}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[13px] transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#eef4ff] text-[#1d5ce0] font-semibold dark:bg-[#172642] dark:text-[#699cff]'
                          : 'text-[#344054] hover:bg-[#f1f3f6] font-medium dark:text-[#cbd5e1] dark:hover:bg-[#1b2333]'
                      }`}
                      title={`Shared by ${senderFull}${sharedDateFull ? ` on ${sharedDateFull}` : ''}`}
                    >
                      <span
                        className="w-6 h-6 rounded-md flex items-center justify-center shrink-0 text-white"
                        style={{ backgroundColor: entry.libraryColor || '#1d5ce0' }}
                        aria-hidden="true"
                      >
                        <LibraryIcon name={(entry.libraryIcon || 'database') as LibraryDef['icon']} className="w-3.5 h-3.5" />
                      </span>
                      <span className="min-w-0 flex-1 text-left">
                        <span className="block truncate leading-tight">{entry.libraryName}</span>
                        <span className="block truncate text-[10.5px] font-normal text-[#667085] dark:text-[#94a3b8] leading-tight mt-0.5">
                          From {senderShort}
                          {sharedDateShort ? ` · ${sharedDateShort}` : ''}
                        </span>
                      </span>
                      <span className="text-[10px] font-medium uppercase tracking-wide text-[#667085] dark:text-[#94a3b8] shrink-0">
                        {entry.canEdit ? 'Edit' : entry.canAdd ? 'Add' : 'View'}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Custom Library Groups */}
        {customGroups.map(([groupName, groupLibs]) => {
          const isOpen = !collapsedGroups[groupName];
          return (
            <div key={groupName} className="space-y-1">
              <div className="flex items-center justify-between px-1">
                <button
                  type="button"
                  onClick={() => toggleGroup(groupName)}
                  className="flex items-center gap-1 text-[11.5px] font-semibold text-[#667085] dark:text-[#94a3b8] hover:text-[#101828] dark:hover:text-[#f1f5f9] cursor-pointer min-w-0"
                >
                  {isOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">{groupName}</span>
                  <span className="font-mono text-[10.5px] ml-1 text-[#98a2b3] shrink-0">
                    {groupLibs.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenNewLibrary(groupName);
                    onCloseMobile();
                  }}
                  className="p-1 rounded hover:bg-[#f1f3f6] dark:hover:bg-[#1b2333] text-[#475467] dark:text-[#94a3b8] cursor-pointer shrink-0"
                  title={`Add library to ${groupName}`}
                  aria-label={`Add library to ${groupName}`}
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              {isOpen && (
                <div className="space-y-0.5 pt-0.5">
                  {groupLibs.length > 0 ? (
                    groupLibs.map(renderLibraryRow)
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenNewLibrary(groupName);
                        onCloseMobile();
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-lg border border-dashed border-[#d0d5dd] dark:border-[#323e56] text-[12px] text-[#667085] dark:text-[#94a3b8] hover:border-[#1d5ce0] hover:text-[#1d5ce0] transition-colors cursor-pointer"
                    >
                      + Add library to {groupName}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {/* Favorites (alongside Starter Libraries) */}
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => setFavoritesOpen((o) => !o)}
            className="flex items-center gap-1 px-1 text-[11.5px] font-semibold text-[#667085] dark:text-[#94a3b8] hover:text-[#101828] dark:hover:text-[#f1f5f9] cursor-pointer"
          >
            {favoritesOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            <Star className="w-3 h-3 text-amber-500 fill-amber-500 shrink-0" />
            <span>Favorites</span>
            <span className="font-mono text-[10.5px] ml-1 text-[#98a2b3]">{resolvedFavorites.length}</span>
          </button>
          {favoritesOpen && (
            <div className="space-y-0.5 pt-0.5">
              {resolvedFavorites.length === 0 ? (
                <div className="px-2.5 py-1.5 text-[11.5px] text-[#98a2b3] dark:text-[#64748b]">
                  Star an entry to pin it here
                </div>
              ) : (
                resolvedFavorites.map(({ fav, lib, title }) => (
                  <div
                    key={`${fav.libraryId}:${fav.recordId}`}
                    className="group flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[#f1f3f6] dark:hover:bg-[#1b2333]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectFavorite?.(fav.libraryId, fav.recordId);
                        onCloseMobile();
                      }}
                      className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <span
                        className="w-5 h-5 rounded flex items-center justify-center shrink-0 text-white"
                        style={{ backgroundColor: lib.color || '#1d5ce0' }}
                        aria-hidden="true"
                      >
                        <LibraryIcon name={lib.icon} className="w-3 h-3" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[12.5px] font-medium text-[#344054] dark:text-[#cbd5e1] truncate">
                          {title}
                        </span>
                        <span className="block text-[10.5px] text-[#98a2b3] dark:text-[#64748b] truncate">
                          {lib.name}
                        </span>
                      </span>
                    </button>
                    {onToggleFavorite && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(fav.libraryId, fav.recordId);
                        }}
                        className="p-1 rounded text-amber-500 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
                        title="Remove from favorites"
                        aria-label={`Remove ${title} from favorites`}
                      >
                        <Star className="w-3.5 h-3.5 fill-amber-500" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Starter Libraries */}
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => setStarterOpen((o) => !o)}
            className="flex items-center gap-1 px-1 text-[11.5px] font-semibold text-[#667085] dark:text-[#94a3b8] hover:text-[#101828] dark:hover:text-[#f1f5f9] cursor-pointer"
          >
            {starterOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            <span>Starter Libraries</span>
            <span className="font-mono text-[10.5px] ml-1 text-[#98a2b3]">{starterLibraries.length}</span>
          </button>
          {starterOpen && (
            <div className="space-y-0.5 pt-0.5">
              {starterLibraries.map(renderLibraryRow)}
            </div>
          )}
        </div>
      </nav>

      {/* Bottom actions */}
      <div className="p-3 border-t border-[#e4e7ec] dark:border-[#232c3f] space-y-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            onOpenNewLibrary();
            onCloseMobile();
          }}
          className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#1d5ce0] hover:bg-[#1649b5] dark:bg-[#4f8bff] dark:hover:bg-[#699cff] text-white text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>New Library</span>
        </button>
        <PWAInstallButton variant="sidebar" />
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-full shrink-0 h-full">{sidebarBody}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex touch-none">
          <div
            className="fixed inset-0 bg-black/45"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-[min(272px,82vw)] max-w-full h-full shadow-2xl pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] bg-[#ffffff] dark:bg-[#131926] touch-auto">
            {sidebarBody}
          </aside>
        </div>
      )}
    </>
  );
}
