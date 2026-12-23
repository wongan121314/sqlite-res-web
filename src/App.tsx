/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Calendar as CalendarIcon,
  Columns3,
  LayoutGrid,
  Menu,
  Plus,
  Table2,
  Wrench,
} from 'lucide-react';
import {
  CellValue,
  LibraryDef,
  RecordRow,
  ViewMode,
  uid,
} from './types/database';
import { INITIAL_LIBRARIES, INITIAL_RECORDS } from './data/initialWorkspace';
import { LibraryTemplate } from './data/libraryTemplates';
import { LibraryIcon } from './components/LibraryIcon';
import { WorkspacePage, WorkspaceSidebar } from './components/WorkspaceSidebar';
import { LibrariesHome } from './components/LibrariesHome';
import {
  CalendarView,
  LibraryGalleryView,
  LibraryKanbanView,
  LibraryTableView,
} from './components/LibraryViews';
import { RecordDrawer } from './components/RecordDrawer';
import { FieldDesignerModal } from './components/FieldDesignerModal';
import { NewLibraryModal } from './components/NewLibraryModal';
import { LibraryChartsPanel, SavedChartDef } from './components/LibraryChartsPanel';
import {
  ActivityEntry,
  WorkspaceBackup,
  WorkspaceSettings,
  computeChecksum,
} from './components/WorkspaceSettings';

const STORAGE_KEYS = {
  libraries: 'fb_v2_libraries',
  records: 'fb_v2_records',
  charts: 'fb_v2_charts',
  backups: 'fb_v2_backups',
  activity: 'fb_v2_activity',
  theme: 'fb_v2_theme',
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

const VIEW_TABS: Array<{ id: ViewMode; label: string; icon: React.ReactNode }> = [
  { id: 'table', label: 'Table', icon: <Table2 className="w-3.5 h-3.5" /> },
  { id: 'kanban', label: 'Board', icon: <Columns3 className="w-3.5 h-3.5" /> },
  { id: 'gallery', label: 'Cards', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
  { id: 'calendar', label: 'Calendar', icon: <CalendarIcon className="w-3.5 h-3.5" /> },
  { id: 'charts', label: 'Charts', icon: <BarChart3 className="w-3.5 h-3.5" /> },
];

export default function App() {
  const [libraries, setLibraries] = useState<LibraryDef[]>(() =>
    loadJson<LibraryDef[]>(STORAGE_KEYS.libraries, INITIAL_LIBRARIES)
  );
  const [recordsByLibrary, setRecordsByLibrary] = useState<Record<string, RecordRow[]>>(() =>
    loadJson<Record<string, RecordRow[]>>(STORAGE_KEYS.records, INITIAL_RECORDS)
  );
  const [savedCharts, setSavedCharts] = useState<SavedChartDef[]>(() =>
    loadJson<SavedChartDef[]>(STORAGE_KEYS.charts, [])
  );
  const [backups, setBackups] = useState<WorkspaceBackup[]>(() =>
    loadJson<WorkspaceBackup[]>(STORAGE_KEYS.backups, [])
  );
  const [activity, setActivity] = useState<ActivityEntry[]>(() =>
    loadJson<ActivityEntry[]>(STORAGE_KEYS.activity, [])
  );
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.theme);
    if (saved) return saved === 'dark';
    return false;
  });

  // Navigation & UI state
  const [activePage, setActivePage] = useState<WorkspacePage>('home');
  const [activeLibraryId, setActiveLibraryId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<ViewMode>('table');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Record Inspector Drawer
  const [drawerState, setDrawerState] = useState<{
    libraryId: string;
    recordId: string | null;
    isNew: boolean;
    preset?: Record<string, CellValue>;
  } | null>(null);

  // Modals
  const [designerLibId, setDesignerLibId] = useState<string | null>(null);
  const [newLibTemplateId, setNewLibTemplateId] = useState<string | null>(null);
  const [newLibOpen, setNewLibOpen] = useState(false);

  // Persist to localStorage
  useEffect(() => saveJson(STORAGE_KEYS.libraries, libraries), [libraries]);
  useEffect(() => saveJson(STORAGE_KEYS.records, recordsByLibrary), [recordsByLibrary]);
  useEffect(() => saveJson(STORAGE_KEYS.charts, savedCharts), [savedCharts]);
  useEffect(() => saveJson(STORAGE_KEYS.backups, backups), [backups]);
  useEffect(() => saveJson(STORAGE_KEYS.activity, activity), [activity]);

  // Apply Tailwind v4 dark class
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem(STORAGE_KEYS.theme, darkMode ? 'dark' : 'light');
  }, [darkMode]);

  const activeLibrary = useMemo(
    () => libraries.find((l) => l.id === activeLibraryId) || null,
    [libraries, activeLibraryId]
  );

  const drawerLibrary = useMemo(
    () => (drawerState ? libraries.find((l) => l.id === drawerState.libraryId) || null : null),
    [libraries, drawerState]
  );

  const drawerRecords = drawerLibrary ? recordsByLibrary[drawerLibrary.id] || [] : [];
  const drawerRecord =
    drawerState && !drawerState.isNew && drawerState.recordId
      ? drawerRecords.find((r) => r.__id === drawerState.recordId) || null
      : null;

  const designerLibrary = useMemo(
    () => (designerLibId ? libraries.find((l) => l.id === designerLibId) || null : null),
    [libraries, designerLibId]
  );

  const existingGroups = useMemo(
    () => Array.from(new Set(libraries.map((l) => l.group).filter(Boolean))),
    [libraries]
  );

  const logActivity = (kind: ActivityEntry['kind'], summary: string) => {
    setActivity((prev) =>
      [{ id: uid('act'), at: new Date().toISOString(), kind, summary }, ...prev].slice(0, 100)
    );
  };

  /* ---- Navigation ---- */

  const handleSelectLibrary = (libraryId: string) => {
    const lib = libraries.find((l) => l.id === libraryId);
    if (!lib) return;
    setActiveLibraryId(lib.id);
    setActiveView(lib.defaultView || 'table');
    setActivePage('library');
    setDrawerState(null);
    setMobileMenuOpen(false);
  };

  const handleNavigate = (page: WorkspacePage) => {
    setActivePage(page);
    if (page !== 'library') setActiveLibraryId(null);
    setDrawerState(null);
    setMobileMenuOpen(false);
  };

  const handleJumpToRecord = (libraryId: string, recordId: string) => {
    const lib = libraries.find((l) => l.id === libraryId);
    if (!lib) return;
    setActiveLibraryId(lib.id);
    setActiveView(lib.defaultView || 'table');
    setActivePage('library');
    setDrawerState({ libraryId, recordId, isNew: false });
  };

  /* ---- Record CRUD ---- */

  const handleSaveRecord = (
    libraryId: string,
    draft: Record<string, CellValue>,
    isNew: boolean,
    existingId?: string
  ) => {
    const now = new Date().toISOString();
    setRecordsByLibrary((prev) => {
      const current = prev[libraryId] || [];
      if (isNew || !existingId) {
        const newRow: RecordRow = {
          __id: uid('rec'),
          __createdAt: now,
          __updatedAt: now,
          ...draft,
        };
        setDrawerState({ libraryId, recordId: newRow.__id, isNew: false });
        return { ...prev, [libraryId]: [newRow, ...current] };
      }
      return {
        ...prev,
        [libraryId]: current.map((r) =>
          r.__id === existingId ? { ...r, ...draft, __updatedAt: now } : r
        ),
      };
    });
  };

  const handleUpdateRecordField = (
    libraryId: string,
    rowId: string,
    fieldKey: string,
    value: CellValue
  ) => {
    const now = new Date().toISOString();
    setRecordsByLibrary((prev) => ({
      ...prev,
      [libraryId]: (prev[libraryId] || []).map((r) =>
        r.__id === rowId ? { ...r, [fieldKey]: value, __updatedAt: now } : r
      ),
    }));
  };

  const handleDeleteRecord = (libraryId: string, recordId: string) => {
    setRecordsByLibrary((prev) => {
      const next: Record<string, RecordRow[]> = {
        ...prev,
        [libraryId]: (prev[libraryId] || []).filter((r) => r.__id !== recordId),
      };
      // Enforce SET NULL / CASCADE on child relation fields
      libraries.forEach((otherLib) => {
        otherLib.fields.forEach((f) => {
          if (f.type === 'relation' && f.options?.targetLibraryId === libraryId) {
            const rows = next[otherLib.id] || [];
            if (f.options.onDelete === 'CASCADE') {
              next[otherLib.id] = rows.filter((r) => String(r[f.key] ?? '') !== recordId);
            } else if (f.options.onDelete === 'SET NULL' || !f.options.onDelete) {
              next[otherLib.id] = rows.map((r) =>
                String(r[f.key] ?? '') === recordId ? { ...r, [f.key]: '' } : r
              );
            }
          }
        });
      });
      return next;
    });
    setDrawerState(null);
  };

  const handleDuplicateRecord = (libraryId: string, row: RecordRow) => {
    const now = new Date().toISOString();
    const clone: RecordRow = {
      ...JSON.parse(JSON.stringify(row)),
      __id: uid('rec'),
      __createdAt: now,
      __updatedAt: now,
    };
    setRecordsByLibrary((prev) => ({
      ...prev,
      [libraryId]: [clone, ...(prev[libraryId] || [])],
    }));
    setDrawerState({ libraryId, recordId: clone.__id, isNew: false });
  };

  const handleImportRecords = (libraryId: string, newRows: Record<string, CellValue>[]) => {
    const now = new Date().toISOString();
    const built: RecordRow[] = newRows.map((d) => ({
      __id: uid('rec'),
      __createdAt: now,
      __updatedAt: now,
      ...d,
    }));
    setRecordsByLibrary((prev) => ({
      ...prev,
      [libraryId]: [...built, ...(prev[libraryId] || [])],
    }));
    const libName = libraries.find((l) => l.id === libraryId)?.name || 'library';
    logActivity('import', `Imported ${built.length} records into ${libName}`);
  };

  /* ---- Library CRUD ---- */

  const handleCreateLibrary = (newLib: LibraryDef) => {
    setLibraries((prev) => [...prev, newLib]);
    setRecordsByLibrary((prev) => ({ ...prev, [newLib.id]: [] }));
    setNewLibOpen(false);
    setNewLibTemplateId(null);
    setActiveLibraryId(newLib.id);
    setActiveView(newLib.defaultView);
    setActivePage('library');
    logActivity('library', `Created library "${newLib.name}"`);
  };

  const handleSaveLibraryDesign = (updated: LibraryDef) => {
    setLibraries((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
    logActivity('library', `Updated design of "${updated.name}"`);
  };

  const handleToggleLockLibrary = (libraryId: string) => {
    setLibraries((prev) =>
      prev.map((l) => (l.id === libraryId ? { ...l, locked: !l.locked } : l))
    );
  };

  const handleDeleteLibrary = (libraryId: string) => {
    const lib = libraries.find((l) => l.id === libraryId);
    if (!lib || lib.locked) return;
    setLibraries((prev) => prev.filter((l) => l.id !== libraryId));
    setRecordsByLibrary((prev) => {
      const next = { ...prev };
      delete next[libraryId];
      return next;
    });
    setSavedCharts((prev) => prev.filter((c) => c.libraryId !== libraryId));
    setDesignerLibId(null);
    if (activeLibraryId === libraryId) {
      setActiveLibraryId(null);
      setActivePage('home');
    }
    logActivity('library', `Deleted library "${lib.name}"`);
  };

  /* ---- Backups ---- */

  const createBackupSnapshot = (label: string): WorkspaceBackup => {
    const payload = JSON.stringify({ libraries, recordsByLibrary, savedCharts });
    const totalRecs = Object.values(recordsByLibrary).reduce((s, arr) => s + arr.length, 0);
    return {
      id: uid('bkp'),
      label,
      createdAt: new Date().toISOString(),
      checksum: computeChecksum(payload),
      libraryCount: libraries.length,
      recordCount: totalRecs,
      payload,
    };
  };

  const handleCreateBackup = (label: string) => {
    const snap = createBackupSnapshot(label);
    setBackups((prev) => [snap, ...prev].slice(0, 15));
    logActivity('backup', `Created backup "${label}"`);
  };

  const handleRestoreBackup = (backupId: string) => {
    const snap = backups.find((b) => b.id === backupId);
    if (!snap) return;
    try {
      const parsed = JSON.parse(snap.payload) as {
        libraries: LibraryDef[];
        recordsByLibrary: Record<string, RecordRow[]>;
        savedCharts?: SavedChartDef[];
      };
      const safety = createBackupSnapshot('Pre-restore safety backup');
      setBackups((prev) => [safety, ...prev].slice(0, 15));
      setLibraries(parsed.libraries);
      setRecordsByLibrary(parsed.recordsByLibrary);
      setSavedCharts(parsed.savedCharts || []);
      setActiveLibraryId(null);
      setActivePage('home');
      setDrawerState(null);
      logActivity('backup', `Restored backup "${snap.label}"`);
    } catch {
      // ignore invalid snapshot
    }
  };

  const handleResetWorkspace = () => {
    setLibraries(INITIAL_LIBRARIES);
    setRecordsByLibrary(INITIAL_RECORDS);
    setSavedCharts([]);
    setActiveLibraryId(null);
    setActivePage('home');
    setDrawerState(null);
    logActivity('backup', 'Reset workspace to starter libraries');
  };

  const handleCreateFromTemplate = (template: LibraryTemplate) => {
    setNewLibTemplateId(template.id);
    setNewLibOpen(true);
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Persistent left library rail */}
      <WorkspaceSidebar
        libraries={libraries}
        recordsByLibrary={recordsByLibrary}
        activePage={activePage}
        activeLibraryId={activeLibraryId}
        darkMode={darkMode}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onNavigate={handleNavigate}
        onSelectLibrary={handleSelectLibrary}
        onOpenNewLibrary={() => {
          setNewLibTemplateId(null);
          setNewLibOpen(true);
        }}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
      />

      {/* Main area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Mobile top strip when not on a library header */}
        {activePage !== 'library' && (
          <div className="lg:hidden h-12 px-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="w-8 h-8 rounded-lg hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-primary)]"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-[14px] font-bold tracking-tight">Fieldbase</span>
          </div>
        )}

        {/* HOME LAUNCHER */}
        {activePage === 'home' && (
          <LibrariesHome
            libraries={libraries}
            recordsByLibrary={recordsByLibrary}
            onSelectLibrary={handleSelectLibrary}
            onOpenDesigner={(id) => setDesignerLibId(id)}
            onOpenRecord={handleJumpToRecord}
            onOpenNewLibrary={() => {
              setNewLibTemplateId(null);
              setNewLibOpen(true);
            }}
            onCreateFromTemplate={handleCreateFromTemplate}
          />
        )}

        {/* LIBRARY VIEW */}
        {activePage === 'library' && activeLibrary && (
          <div className="flex-1 flex flex-col min-h-0">
            {/* Sleek single-row Ninox header */}
            <header className="h-14 px-3 sm:px-6 border-b border-[var(--border-default)] bg-[var(--bg-surface)] flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden w-8 h-8 rounded-lg hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-primary)] shrink-0"
                aria-label="Open menu"
              >
                <Menu className="w-5 h-5" />
              </button>

              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0"
                  style={{ backgroundColor: activeLibrary.color }}
                >
                  <LibraryIcon name={activeLibrary.icon} className="w-4 h-4" />
                </div>
                <div className="flex items-center gap-1.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => handleNavigate('home')}
                    className="hidden sm:inline text-[13px] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
                  >
                    Libraries
                  </button>
                  <span className="hidden sm:inline text-[var(--text-faint)]">/</span>
                  <h1 className="text-[15.5px] font-bold tracking-tight text-[var(--text-primary)] truncate">
                    {activeLibrary.name}
                  </h1>
                </div>
              </div>

              {/* Segmented view switcher */}
              <nav
                aria-label="Library views"
                className="hidden md:flex items-center rounded-lg bg-[var(--bg-subtle)] p-0.5 ml-3 shrink-0"
              >
                {VIEW_TABS.map((t) => {
                  const active = activeView === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveView(t.id)}
                      className={`h-7 px-2.5 rounded-md text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-all ${
                        active
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {t.icon}
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </nav>

              <div className="ml-auto flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setDesignerLibId(activeLibrary.id)}
                  className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5"
                  title="Edit fields and library settings"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Design</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDrawerState({
                      libraryId: activeLibrary.id,
                      recordId: null,
                      isNew: true,
                    })
                  }
                  className="h-8 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span className="hidden sm:inline">New {activeLibrary.singularName}</span>
                </button>
              </div>
            </header>

            {/* Mobile view switcher bar */}
            <div className="md:hidden flex items-center gap-1 px-3 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-x-auto shrink-0">
              {VIEW_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveView(t.id)}
                  className={`h-7 px-2.5 rounded-md text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${
                    activeView === t.id
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {t.icon}
                  <span>{t.label}</span>
                </button>
              ))}
            </div>

            {/* Active view content */}
            <div className="flex-1 min-h-0 flex flex-col">
              {activeView === 'table' && (
                <LibraryTableView
                  library={activeLibrary}
                  records={recordsByLibrary[activeLibrary.id] || []}
                  allLibraries={libraries}
                  allRecords={recordsByLibrary}
                  activeRecordId={drawerState?.libraryId === activeLibrary.id ? drawerState.recordId : null}
                  onSelectRecord={(row) =>
                    setDrawerState({ libraryId: activeLibrary.id, recordId: row.__id, isNew: false })
                  }
                  onNewRecord={(preset) =>
                    setDrawerState({ libraryId: activeLibrary.id, recordId: null, isNew: true, preset })
                  }
                  onUpdateRecordField={(rowId, fieldKey, value) =>
                    handleUpdateRecordField(activeLibrary.id, rowId, fieldKey, value)
                  }
                  onJumpToRecord={handleJumpToRecord}
                />
              )}

              {activeView === 'kanban' && (
                <LibraryKanbanView
                  library={activeLibrary}
                  records={recordsByLibrary[activeLibrary.id] || []}
                  allLibraries={libraries}
                  allRecords={recordsByLibrary}
                  activeRecordId={drawerState?.libraryId === activeLibrary.id ? drawerState.recordId : null}
                  onSelectRecord={(row) =>
                    setDrawerState({ libraryId: activeLibrary.id, recordId: row.__id, isNew: false })
                  }
                  onNewRecord={(preset) =>
                    setDrawerState({ libraryId: activeLibrary.id, recordId: null, isNew: true, preset })
                  }
                  onUpdateRecordField={(rowId, fieldKey, value) =>
                    handleUpdateRecordField(activeLibrary.id, rowId, fieldKey, value)
                  }
                />
              )}

              {activeView === 'gallery' && (
                <LibraryGalleryView
                  library={activeLibrary}
                  records={recordsByLibrary[activeLibrary.id] || []}
                  allLibraries={libraries}
                  allRecords={recordsByLibrary}
                  activeRecordId={drawerState?.libraryId === activeLibrary.id ? drawerState.recordId : null}
                  onSelectRecord={(row) =>
                    setDrawerState({ libraryId: activeLibrary.id, recordId: row.__id, isNew: false })
                  }
                  onNewRecord={(preset) =>
                    setDrawerState({ libraryId: activeLibrary.id, recordId: null, isNew: true, preset })
                  }
                  onUpdateRecordField={(rowId, fieldKey, value) =>
                    handleUpdateRecordField(activeLibrary.id, rowId, fieldKey, value)
                  }
                  onJumpToRecord={handleJumpToRecord}
                />
              )}

              {activeView === 'calendar' && (
                <CalendarView
                  mode="library"
                  library={activeLibrary}
                  allLibraries={libraries}
                  allRecords={recordsByLibrary}
                  onOpenRecord={(libId, row) => handleJumpToRecord(libId, row.__id)}
                  onNewRecordForDate={(libId, fieldKey, isoDate) =>
                    setDrawerState({
                      libraryId: libId,
                      recordId: null,
                      isNew: true,
                      preset: { [fieldKey]: isoDate },
                    })
                  }
                />
              )}

              {activeView === 'charts' && (
                <LibraryChartsPanel
                  mode="library"
                  library={activeLibrary}
                  allLibraries={libraries}
                  allRecords={recordsByLibrary}
                  savedCharts={savedCharts}
                  onSaveChart={(c) => setSavedCharts((prev) => [c, ...prev])}
                  onDeleteChart={(id) => setSavedCharts((prev) => prev.filter((x) => x.id !== id))}
                />
              )}
            </div>
          </div>
        )}

        {/* GLOBAL CALENDAR */}
        {activePage === 'calendar' && (
          <CalendarView
            mode="global"
            allLibraries={libraries}
            allRecords={recordsByLibrary}
            onOpenRecord={(libId, row) => handleJumpToRecord(libId, row.__id)}
          />
        )}

        {/* GLOBAL CHARTS */}
        {activePage === 'charts' && (
          <LibraryChartsPanel
            mode="global"
            allLibraries={libraries}
            allRecords={recordsByLibrary}
            savedCharts={savedCharts}
            onSaveChart={(c) => setSavedCharts((prev) => [c, ...prev])}
            onDeleteChart={(id) => setSavedCharts((prev) => prev.filter((x) => x.id !== id))}
          />
        )}

        {/* SETTINGS */}
        {activePage === 'settings' && (
          <WorkspaceSettings
            libraries={libraries}
            records={recordsByLibrary}
            backups={backups}
            activity={activity}
            darkMode={darkMode}
            onToggleDarkMode={() => setDarkMode((d) => !d)}
            onToggleLockLibrary={handleToggleLockLibrary}
            onDeleteLibrary={handleDeleteLibrary}
            onCreateBackup={handleCreateBackup}
            onRestoreBackup={handleRestoreBackup}
            onDeleteBackup={(id) => setBackups((prev) => prev.filter((b) => b.id !== id))}
            onImportRecords={handleImportRecords}
            onLogActivity={logActivity}
            onResetWorkspace={handleResetWorkspace}
          />
        )}
      </div>

      {/* Ninox-style slide-over Record Inspector Drawer */}
      {drawerState && drawerLibrary && (
        <RecordDrawer
          library={drawerLibrary}
          record={drawerRecord}
          isNew={drawerState.isNew}
          initialPreset={drawerState.preset}
          siblingIds={drawerRecords.map((r) => r.__id)}
          allLibraries={libraries}
          allRecords={recordsByLibrary}
          onClose={() => setDrawerState(null)}
          onSave={(draft, isNew, existingId) =>
            handleSaveRecord(drawerLibrary.id, draft, isNew, existingId)
          }
          onDelete={(id) => handleDeleteRecord(drawerLibrary.id, id)}
          onDuplicate={(row) => handleDuplicateRecord(drawerLibrary.id, row)}
          onNavigateRecord={(id) =>
            setDrawerState({ libraryId: drawerLibrary.id, recordId: id, isNew: false })
          }
          onJumpToRecord={handleJumpToRecord}
          onAddLinkedChild={(childLibId, fkKey, parentId) => {
            setActiveLibraryId(childLibId);
            setActivePage('library');
            setDrawerState({
              libraryId: childLibId,
              recordId: null,
              isNew: true,
              preset: { [fkKey]: parentId },
            });
          }}
        />
      )}

      {/* Field & Library Designer Modal */}
      {designerLibrary && (
        <FieldDesignerModal
          library={designerLibrary}
          allLibraries={libraries}
          recordCount={(recordsByLibrary[designerLibrary.id] || []).length}
          onClose={() => setDesignerLibId(null)}
          onSaveLibrary={handleSaveLibraryDesign}
          onDeleteLibrary={handleDeleteLibrary}
        />
      )}

      {/* New Library Modal */}
      {newLibOpen && (
        <NewLibraryModal
          initialTemplateId={newLibTemplateId || undefined}
          existingGroups={existingGroups}
          onClose={() => {
            setNewLibOpen(false);
            setNewLibTemplateId(null);
          }}
          onCreate={handleCreateLibrary}
        />
      )}
    </div>
  );
}
