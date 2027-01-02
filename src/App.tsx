/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BarChart3,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronDown,
  Cloud,
  Columns3,
  FileSpreadsheet,
  FileText,
  GanttChart,
  GitMerge,
  Globe,
  Grid3x3,
  Info,
  KeyRound,
  LayoutGrid,
  Lock,
  Menu,
  MessageSquare,
  PanelLeft,
  Plus,
  Presentation,
  RefreshCw,
  Rss,
  Table2,
  Unlock,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { User, onAuthStateChanged } from 'firebase/auth';
import { auth } from './firebase/config';
import {
  LibraryComment,
  SharedLibraryIndexEntry,
  SharedLibraryMeta,
  commentTimestampToDate,
  createSharedRecord,
  deleteSharedRecord,
  fetchLibraryCommentsOnce,
  formatPermissionSummary,
  formatSharedByLabel,
  formatSharedDate,
  sharedLibraryMetaToLibraryDef,
  signInWithGoogle,
  subscribeLibraryComments,
  subscribeMyOwnedSharedLibraryIds,
  subscribeMySharedLibraries,
  subscribeSharedLibraryMeta,
  subscribeSharedLibraryRecords,
  syncUserProfile,
  toSafeFirestoreId,
  updateSharedRecord,
  uploadRecordAttachmentsToFirestore,
  publishLibraryToCloud,
} from './services/firestoreSharing';
import { ShareLibraryModal } from './components/ShareLibraryModal';
import { LibraryCommentsModal } from './components/LibraryCommentsModal';
import {
  AutomationDef,
  AutomationLogEntry,
  CellValue,
  DashboardSummaryDef,
  DashboardSummaryRefresh,
  DashboardSummaryStylePreset,
  FavoriteEntryRef,
  FieldDef,
  FieldOptions,
  LIBRARY_COLORS,
  LibraryDef,
  LibraryIconName,
  MediaAsset,
  PendingSyncState,
  RecordRevisionChange,
  RecordRevisionEntry,
  RecordRow,
  RecycleBinItem,
  SyncConflictItem,
  ViewMode,
  isLayoutFieldType,
  isMediaAsset,
  summarizeRecordTitle,
  uid,
} from './types/database';
import { ConflictResolutionModal } from './components/ConflictResolutionModal';
import { INITIAL_LIBRARIES, INITIAL_RECORDS } from './data/initialWorkspace';
import { LibraryTemplate } from './data/libraryTemplates';
import { LIBRARY_ICON_OPTIONS, LibraryIcon } from './components/LibraryIcon';
import { WorkspacePage, WorkspaceSidebar } from './components/WorkspaceSidebar';
import { LibrariesHome } from './components/LibrariesHome';
import {
  CalendarView,
  LibraryGalleryView,
  LibraryKanbanView,
  LibraryTableView,
} from './components/LibraryViews';
import { RecordDrawer } from './components/RecordDrawer';
import { TimelineGanttView } from './components/TimelineGanttView';
import { ReportsView } from './components/ReportsView';
import { renderFieldValueForPdf } from './utils/pdfLinks';
import { FieldDesignerModal } from './components/FieldDesignerModal';
import { NewLibraryModal } from './components/NewLibraryModal';
import { LibraryChartsPanel, SavedChartDef } from './components/LibraryChartsPanel';
import { ExcelTablePayload, ExcelWorkspaceView } from './components/ExcelWorkspaceView';
import { DocumentWorkspaceView } from './components/DocumentWorkspaceView';
import { WorkspaceStudioView } from './components/WorkspaceStudioView';
import { FeedActivityView, SlidesPresentationView, SplitLibraryView } from './components/ExtraLibraryViews';
import { PublicPortalView } from './components/PublicPortalView';
import { SharePublicModal } from './components/SharePublicModal';
import {
  OPEN_STUDIO_ITEM_EVENT,
  OpenStudioItemDetail,
  SavedDocument,
  SavedWorkbook,
  loadSavedDocs,
  loadSavedWorkbooks,
  saveDocsList,
  saveWorkbooksList,
} from './utils/studioStorage';
import { MatrixView } from './components/MatrixView';
import { DashboardView } from './components/DashboardView';
import {
  ActivityEntry,
  WorkspaceBackup,
  WorkspaceSettings,
  computeChecksum,
} from './components/WorkspaceSettings';
import { AboutPage } from './components/AboutPage';
import { OnboardingModal, ONBOARDING_STORAGE_KEY } from './components/OnboardingModal';
import {
  AIAssistantView,
  ProposedLibraryFieldEdit,
  ProposedLibraryFieldInput,
} from './components/AIAssistantView';
import { SidebarResizeWrapper } from './components/SidebarResizeWrapper';
import { QuickJumpModal } from './components/QuickJumpModal';
import { RemindersModal, computeWorkspaceReminders } from './components/RemindersModal';
import { requestAssistant } from './services/aiClient';
import {
  AutomationCallbacks,
  AutomationEvent,
  executeAutomationAsync,
  runMatchingAutomations,
} from './services/automationEngine';
import {
  LiveFlowCallbacks,
  NotificationTarget,
  runMatchingFlowWorkflows,
  runScheduledFlowWorkflows,
} from './components/flowkit/liveRuntime';
import type { FlowWorkflow, StartEventType } from './components/flowkit/types';
import { loadStoredWorkflows, saveStoredWorkflows } from './components/flowkit/storage';
import { parseSubformEntries } from './components/WorkflowSubformEditors';
import { LibraryLockScreen } from './components/LibraryLockScreen';
import { PWAInstallButton } from './components/PWAInstallButton';
import { useOnlineStatus } from './hooks/usePWAInstall';
import {
  SYNC_FILE_NAME,
  SYNC_FILES_FOLDER_NAME,
  SyncEnvelope,
  SyncedFileEntry,
  disconnectDriveSync,
  findOrCreateFilesFolder,
  getCachedDriveToken,
  pullFromGoogleDrive,
  pushToGoogleDrive,
  setCachedDriveFileId,
  setCachedDriveFilesFolderId,
  signInForDriveSync,
  uploadAttachmentToDrive,
} from './services/googleDriveSync';
import {
  STORAGE_KEYS,
  cloneAttachmentBlob,
  ensureSchemaVersion,
  hasExistingLocalData,
  loadAttachmentBlob,
  saveAttachmentBlob,
  loadLocalJson,
  loadSnapshotFromIdbDetailed,
  migrateLegacyRecordsAttachments,
  persistRecordAttachments,
  recoverLocalOverIdbSnapshot,
  requestPersistentStorage,
  saveLocalJson,
  saveSnapshotToIdbDetailed,
  stripTransientFromRecords,
} from './utils/persistence';
import {
  EMPTY_TOMBSTONES,
  SyncTombstones,
  makeRecordTombstoneKey,
  mergeSingleLibrary,
  mergeWorkflowArrays,
  mergeWorkspaces,
  normalizeTombstones,
} from './utils/syncMerge';
import { getDisplayAttachmentName, resolveOrDownloadAttachmentBlob } from './utils/attachmentFetcher';

function getInitialPageFromUrl(): WorkspacePage {
  try {
    const params = new URLSearchParams(window.location.search);
    const p = params.get('page');
    if (
      p === 'dashboard' ||
      p === 'about' ||
      p === 'calendar' ||
      p === 'charts' ||
      p === 'settings' ||
      p === 'home'
    ) {
      return p;
    }
  } catch {
    // ignore
  }
  return 'home';
}

const PRIMARY_VIEW_TABS: Array<{ id: ViewMode; label: string; icon: React.ReactNode }> = [
  { id: 'table', label: 'Table', icon: <Table2 className="w-3.5 h-3.5" /> },
  { id: 'kanban', label: 'Board', icon: <Columns3 className="w-3.5 h-3.5" /> },
  { id: 'gallery', label: 'Gallery', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
  { id: 'split', label: 'Split', icon: <PanelLeft className="w-3.5 h-3.5" /> },
];

const SCHEDULE_VIEW_TABS: Array<{ id: ViewMode; label: string; icon: React.ReactNode }> = [
  { id: 'calendar', label: 'Calendar', icon: <CalendarIcon className="w-3.5 h-3.5" /> },
  { id: 'timeline', label: 'Timeline', icon: <GanttChart className="w-3.5 h-3.5" /> },
  { id: 'matrix', label: 'Matrix', icon: <Grid3x3 className="w-3.5 h-3.5" /> },
  { id: 'slides', label: 'Slides', icon: <Presentation className="w-3.5 h-3.5" /> },
];

const TOOL_VIEW_TABS: Array<{ id: ViewMode; label: string; icon: React.ReactNode }> = [
  { id: 'reports', label: 'Reports', icon: <FileText className="w-3.5 h-3.5" /> },
  { id: 'charts', label: 'Charts', icon: <BarChart3 className="w-3.5 h-3.5" /> },
  { id: 'excel', label: 'Excel', icon: <FileSpreadsheet className="w-3.5 h-3.5" /> },
  { id: 'doc', label: 'Document', icon: <FileText className="w-3.5 h-3.5" /> },
];

export default function App() {
  const [libraries, setLibraries] = useState<LibraryDef[]>(() =>
    loadLocalJson<LibraryDef[]>(STORAGE_KEYS.libraries, INITIAL_LIBRARIES)
  );
  const [recordsByLibrary, setRecordsByLibrary] = useState<Record<string, RecordRow[]>>(() =>
    loadLocalJson<Record<string, RecordRow[]>>(STORAGE_KEYS.records, INITIAL_RECORDS)
  );
  const [activeSavedWorkbook, setActiveSavedWorkbook] = useState<SavedWorkbook | null>(null);
  const [activeSavedDoc, setActiveSavedDoc] = useState<SavedDocument | null>(null);
  const [studioEditorMode, setStudioEditorMode] = useState<'none' | 'excel' | 'doc'>('none');
  const [incomingExcelTable, setIncomingExcelTable] = useState<ExcelTablePayload | null>(null);
  const [publicFormModalOpen, setPublicFormModalOpen] = useState(false);

  const publicUrlParams = useMemo(() => {
    if (typeof window === 'undefined') return { formId: null, reportId: null, portalId: null };
    const sp = new URLSearchParams(window.location.search);
    return {
      formId: sp.get('publicForm'),
      reportId: sp.get('publicReport'),
      portalId: sp.get('portal'),
    };
  }, []);

  useEffect(() => {
    const onOpenStudio = (e: Event) => {
      const detail = (e as CustomEvent<OpenStudioItemDetail>).detail;
      if (!detail) return;
      if (detail.kind === 'excel') {
        const found =
          loadSavedWorkbooks().find((w) => w.id === detail.id) ||
          loadSavedWorkbooks().find((w) => detail.name && w.name.toLowerCase() === detail.name.toLowerCase()) ||
          null;
        setActiveSavedWorkbook(found);
        setStudioEditorMode('excel');
        setActivePage('excel_hub');
      } else if (detail.kind === 'doc') {
        const found =
          loadSavedDocs().find((d) => d.id === detail.id) ||
          loadSavedDocs().find((d) => detail.name && d.name.toLowerCase() === detail.name.toLowerCase()) ||
          null;
        setActiveSavedDoc(found);
        setStudioEditorMode('doc');
        setActivePage('docs_hub');
      } else if (detail.kind === 'chart') {
        setStudioEditorMode('none');
        setActivePage('charts');
      }
    };
    window.addEventListener(OPEN_STUDIO_ITEM_EVENT, onOpenStudio);
    return () => window.removeEventListener(OPEN_STUDIO_ITEM_EVENT, onOpenStudio);
  }, []);
  const [savedCharts, setSavedCharts] = useState<SavedChartDef[]>(() =>
    loadLocalJson<SavedChartDef[]>(STORAGE_KEYS.charts, [])
  );
  const [backups, setBackups] = useState<WorkspaceBackup[]>(() =>
    loadLocalJson<WorkspaceBackup[]>(STORAGE_KEYS.backups, [])
  );
  const [activity, setActivity] = useState<ActivityEntry[]>(() =>
    loadLocalJson<ActivityEntry[]>(STORAGE_KEYS.activity, [])
  );
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.theme);
      if (saved) return saved === 'dark';
    } catch {
      // ignore
    }
    return false;
  });

  // Navigation & UI state
  const [activePage, setActivePage] = useState<WorkspacePage>(getInitialPageFromUrl);
  const [settingsInitialTab, setSettingsInitialTab] = useState<
    'libraries' | 'automations' | 'sync' | 'backup' | 'transfer' | 'sql' | 'schema_map' | 'recycle_bin' | 'appearance'
  >('libraries');
  const [settingsKey, setSettingsKey] = useState(0);
  const [activeLibraryId, setActiveLibraryId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<ViewMode>('table');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(() => {
    try {
      return !localStorage.getItem(ONBOARDING_STORAGE_KEY);
    } catch {
      return false;
    }
  });
  const [quickJumpOpen, setQuickJumpOpen] = useState(false);
  const [libraryInfoOpen, setLibraryInfoOpen] = useState(false);
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);
  const [remindersOpen, setRemindersOpen] = useState(false);

  // Session-only unlocked password-protected library IDs
  const [unlockedLibraryIds, setUnlockedLibraryIds] = useState<Set<string>>(() => new Set());

  // Record Inspector Drawer + navigation back stack for links & direct-child entry
  const [drawerState, setDrawerState] = useState<{
    libraryId: string;
    recordId: string | null;
    isNew: boolean;
    preset?: Record<string, CellValue>;
    draftOverride?: Record<string, CellValue>;
    isChildReturnFlow?: boolean;
  } | null>(null);
  const [drawerHistory, setDrawerHistory] = useState<
    Array<{
      libraryId: string;
      recordId: string | null;
      isNew: boolean;
      preset?: Record<string, CellValue>;
      draftOverride?: Record<string, CellValue>;
      isChildReturnFlow?: boolean;
      relationFieldKey?: string;
      label?: string;
    }>
  >([]);

  // Modals
  const [designerLibId, setDesignerLibId] = useState<string | null>(null);
  const [newLibTemplateId, setNewLibTemplateId] = useState<string | null>(null);
  const [newLibInitialGroup, setNewLibInitialGroup] = useState<string | undefined>(undefined);
  const [newLibOpen, setNewLibOpen] = useState(false);

  // Custom group names & Dashboard AI Summaries
  const [customGroupNames, setCustomGroupNames] = useState<string[]>(() =>
    loadLocalJson<string[]>(STORAGE_KEYS.customGroups, [])
  );
  const [dashboardSummaries, setDashboardSummaries] = useState<DashboardSummaryDef[]>(() =>
    loadLocalJson<DashboardSummaryDef[]>(STORAGE_KEYS.dashboardSummaries, [])
  );
  const [favorites, setFavorites] = useState<FavoriteEntryRef[]>(() =>
    loadLocalJson<FavoriteEntryRef[]>(STORAGE_KEYS.favorites, [])
  );
  const [recycleBin, setRecycleBin] = useState<RecycleBinItem[]>(() =>
    loadLocalJson<RecycleBinItem[]>(STORAGE_KEYS.recycleBin, [])
  );
  const [revisionsByRecord, setRevisionsByRecord] = useState<Record<string, RecordRevisionEntry[]>>(() =>
    loadLocalJson<Record<string, RecordRevisionEntry[]>>('fb_revision_history_v1', {})
  );
  const [syncConflicts, setSyncConflicts] = useState<SyncConflictItem[]>([]);
  const [conflictsOpen, setConflictsOpen] = useState(false);
  const openedRecordUpdatedAtRef = useRef<{ key: string; updatedAt: string | null }>({
    key: '',
    updatedAt: null,
  });
  const [automations, setAutomations] = useState<AutomationDef[]>(() =>
    loadLocalJson<AutomationDef[]>(STORAGE_KEYS.automations, [])
  );
  const [automationLogs, setAutomationLogs] = useState<AutomationLogEntry[]>(() =>
    loadLocalJson<AutomationLogEntry[]>(STORAGE_KEYS.automationLogs, [])
  );
  const [refreshingSummaryIds, setRefreshingSummaryIds] = useState<string[]>([]);

  // Toast notifications
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Printable PDF export state
  const [printJob, setPrintJob] = useState<{
    library: LibraryDef;
    rows: RecordRow[];
    includeAttachments: boolean;
  } | null>(null);

  // Selected library records connected to the Reports Designer
  const [reportScope, setReportScope] = useState<{
    libraryId: string;
    recordIds: string[];
  } | null>(null);

  // Firebase Auth & Firestore Library Sharing state (cached locally for offline-first startup)
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [fbAuthReady, setFbAuthReady] = useState(false);
  const [sharedIndexEntries, setSharedIndexEntries] = useState<SharedLibraryIndexEntry[]>(() =>
    loadLocalJson<SharedLibraryIndexEntry[]>(STORAGE_KEYS.sharedIndex, [])
  );
  const [ownedSharedIds, setOwnedSharedIds] = useState<Set<string>>(
    () => new Set(loadLocalJson<string[]>(STORAGE_KEYS.ownedSharedIds, []))
  );
  const [activeSharedEntry, setActiveSharedEntry] = useState<SharedLibraryIndexEntry | null>(null);
  const [sharedMetaMap, setSharedMetaMap] = useState<Record<string, SharedLibraryMeta>>(() =>
    loadLocalJson<Record<string, SharedLibraryMeta>>(STORAGE_KEYS.sharedMetaMap, {})
  );
  const [sharedRecordsMap, setSharedRecordsMap] = useState<Record<string, RecordRow[]>>(() =>
    loadLocalJson<Record<string, RecordRow[]>>(STORAGE_KEYS.sharedRecordsMap, {})
  );
  const [sharedCommentsByLibrary, setSharedCommentsByLibrary] = useState<
    Record<string, LibraryComment[]>
  >(() => loadLocalJson<Record<string, LibraryComment[]>>(STORAGE_KEYS.sharedCommentsMap, {}));
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [commentsModalOpen, setCommentsModalOpen] = useState(false);
  const [activeLibraryCommentCount, setActiveLibraryCommentCount] = useState(0);
  const [chatPopup, setChatPopup] = useState<{
    id: string;
    libraryId: string;
    libraryName: string;
    sender: string;
    text: string;
  } | null>(null);
  const [chatPopupEnabled, setChatPopupEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('fb_v2_chat_popup_enabled') !== 'false';
    } catch {
      return true;
    }
  });
  const seenCommentIdsRef = useRef<Map<string, Set<string>>>(new Map());
  const commentsModalOpenRef = useRef(commentsModalOpen);
  commentsModalOpenRef.current = commentsModalOpen;
  const chatPopupEnabledRef = useRef(chatPopupEnabled);
  chatPopupEnabledRef.current = chatPopupEnabled;

  // Online status & optional manual Google Drive Sync (token persisted until expiry so account settings stay saved)
  const isOnline = useOnlineStatus();
  const [driveUserEmail, setDriveUserEmail] = useState<string | null>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.driveUserEmail);
    } catch {
      return null;
    }
  });
  const [driveConnected, setDriveConnected] = useState<boolean>(() => Boolean(getCachedDriveToken()));
  const [driveSyncing, setDriveSyncing] = useState(false);
  const [driveSyncingLibraryId, setDriveSyncingLibraryId] = useState<string | null>(null);
  const [viewLocked, setViewLocked] = useState(false);
  const [toolsMenuPos, setToolsMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [scheduleMenuPos, setScheduleMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [chatSeedDraft, setChatSeedDraft] = useState<string>('');
  const [aiSeedDraft, setAiSeedDraft] = useState<{
    id: number;
    text: string;
    libraryId?: string;
  } | null>(null);

  useEffect(() => {
    if (!toolsMenuPos && !scheduleMenuPos) return;
    const close = () => {
      setToolsMenuPos(null);
      setScheduleMenuPos(null);
    };
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [toolsMenuPos, scheduleMenuPos]);

  const handleSendToSharedChat = useCallback(
    (payload: string, libraryId?: string) => {
      if (libraryId && libraryId !== activeLibraryId) {
        setActiveLibraryId(libraryId);
      }
      setChatSeedDraft(payload);
      setCommentsModalOpen(true);
    },
    [activeLibraryId]
  );

  const handleSendToAiAssistant = useCallback(
    (payload: string, libraryId?: string) => {
      setAiSeedDraft({ id: Date.now(), text: payload, libraryId });
      setActivePage('assistant');
    },
    []
  );
  const [driveSyncStatus, setDriveSyncStatus] = useState<
    'idle' | 'syncing' | 'synced' | 'expired' | 'error'
  >('idle');
  const [driveLastSynced, setDriveLastSynced] = useState<string | null>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.driveLastSynced);
    } catch {
      return null;
    }
  });
  const [driveFileId, setDriveFileId] = useState<string | null>(() => {
    try {
      const id = localStorage.getItem(STORAGE_KEYS.driveFileId);
      if (id) setCachedDriveFileId(id);
      return id;
    } catch {
      return null;
    }
  });
  const [driveFilesFolderId, setDriveFilesFolderId] = useState<string | null>(() => {
    try {
      const id = localStorage.getItem(STORAGE_KEYS.driveFilesFolderId);
      if (id) setCachedDriveFilesFolderId(id);
      return id;
    } catch {
      return null;
    }
  });
  const [driveFileManifest, setDriveFileManifest] = useState<Record<string, SyncedFileEntry>>(() =>
    loadLocalJson<Record<string, SyncedFileEntry>>(STORAGE_KEYS.driveFileManifest, {})
  );
  const [driveError, setDriveError] = useState<string | null>(null);
  const [pendingSync, setPendingSync] = useState<PendingSyncState | null>(() =>
    loadLocalJson<PendingSyncState | null>(STORAGE_KEYS.drivePendingSync, null)
  );
  const [driveTombstones, setDriveTombstones] = useState<SyncTombstones>(() =>
    normalizeTombstones(loadLocalJson<SyncTombstones>(STORAGE_KEYS.driveTombstones, EMPTY_TOMBSTONES))
  );

  const [isIdbHydrated, setIsIdbHydrated] = useState(false);
  const [persistenceError, setPersistenceError] = useState<string | null>(null);
  const idbHydratedRef = useRef(false);
  const idbLoadFailedRef = useRef(false);
  const snapshotDirtyRef = useRef(false);

  const librariesRef = useRef(libraries);
  const recordsByLibraryRef = useRef(recordsByLibrary);
  const savedChartsRef = useRef(savedCharts);
  const backupsRef = useRef(backups);
  const activityRef = useRef(activity);
  const driveTombstonesRef = useRef(driveTombstones);
  const driveFilesFolderIdRef = useRef(driveFilesFolderId);
  const driveFileManifestRef = useRef(driveFileManifest);
  const pendingSyncRef = useRef(pendingSync);
  const customGroupNamesRef = useRef(customGroupNames);
  const dashboardSummariesRef = useRef(dashboardSummaries);
  const fbUserRef = useRef(fbUser);
  const ownedSharedIdsRef = useRef(ownedSharedIds);
  const automationsRef = useRef(automations);
  const sessionAutomationsFiredRef = useRef(false);
  const liveFlowCallbacksRef = useRef<LiveFlowCallbacks>({
    getLibraries: () => librariesRef.current,
    getRecords: (libId) => recordsByLibraryRef.current[libId] || [],
    createRecord: () => undefined,
    updateRecordField: () => {},
    deleteRecord: () => {},
    showToast: () => {},
  });
  const authInitDoneRef = useRef(false);
  const prevPageRef = useRef<string | null>(null);
  const prevDrawerRecRef = useRef<{ libraryId: string; recordId: string | null; isNew: boolean } | null>(null);
  const themeInitDoneRef = useRef(false);

  librariesRef.current = libraries;
  recordsByLibraryRef.current = recordsByLibrary;
  savedChartsRef.current = savedCharts;
  backupsRef.current = backups;
  activityRef.current = activity;
  driveTombstonesRef.current = driveTombstones;
  driveFilesFolderIdRef.current = driveFilesFolderId;
  driveFileManifestRef.current = driveFileManifest;
  pendingSyncRef.current = pendingSync;
  customGroupNamesRef.current = customGroupNames;
  dashboardSummariesRef.current = dashboardSummaries;
  fbUserRef.current = fbUser;
  ownedSharedIdsRef.current = ownedSharedIds;
  automationsRef.current = automations;

  const persistPendingSync = useCallback((next: PendingSyncState | null) => {
    pendingSyncRef.current = next;
    setPendingSync(next);
    if (next) {
      saveLocalJson(STORAGE_KEYS.drivePendingSync, next);
    } else {
      try {
        localStorage.removeItem(STORAGE_KEYS.drivePendingSync);
      } catch {
        // ignore
      }
    }
  }, []);

  const persistDriveFileManifest = useCallback((next: Record<string, SyncedFileEntry>) => {
    driveFileManifestRef.current = next;
    setDriveFileManifest(next);
    saveLocalJson(STORAGE_KEYS.driveFileManifest, next);
  }, []);

  const persistDriveFilesFolderId = useCallback((folderId: string | null) => {
    driveFilesFolderIdRef.current = folderId;
    setDriveFilesFolderId(folderId);
    setCachedDriveFilesFolderId(folderId);
    try {
      if (folderId) localStorage.setItem(STORAGE_KEYS.driveFilesFolderId, folderId);
      else localStorage.removeItem(STORAGE_KEYS.driveFilesFolderId);
    } catch {
      // ignore
    }
  }, []);

  const persistTombstones = useCallback((next: SyncTombstones) => {
    driveTombstonesRef.current = next;
    setDriveTombstones(next);
    saveLocalJson(STORAGE_KEYS.driveTombstones, next);
  }, []);

  const [toastTarget, setToastTarget] = useState<NotificationTarget | null>(null);
  const showToast = useCallback((message: string, target?: NotificationTarget) => {
    setToast(message);
    setToastTarget(target || null);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      setToastTarget(null);
    }, target ? 5200 : 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // IndexedDB-first startup hydration: NEVER skip IndexedDB just because localStorage has keys,
  // because stale/truncated localStorage would otherwise overwrite newer IndexedDB records!
  useEffect(() => {
    let active = true;
    ensureSchemaVersion();
    void requestPersistentStorage();

    const hydrate = async () => {
      const res = await loadSnapshotFromIdbDetailed<
        LibraryDef[],
        Record<string, RecordRow[]>,
        SavedChartDef[],
        WorkspaceBackup[],
        ActivityEntry[]
      >();
      if (!active) return;

      if (res.status === 'ok') {
        const snap = res.snapshot;
        const localLibs = loadLocalJson<LibraryDef[]>(STORAGE_KEYS.libraries, []);
        const localRecs = loadLocalJson<Record<string, RecordRow[]>>(STORAGE_KEYS.records, {});
        const localCharts = loadLocalJson<SavedChartDef[]>(STORAGE_KEYS.charts, []);
        const localUpdatedAt = (() => {
          try {
            return localStorage.getItem(STORAGE_KEYS.localUpdatedAt);
          } catch {
            return null;
          }
        })();
        const tombstones = normalizeTombstones(
          loadLocalJson<SyncTombstones>(STORAGE_KEYS.driveTombstones, EMPTY_TOMBSTONES)
        );

        const snapLibs = snap && Array.isArray(snap.libraries) ? snap.libraries : [];
        const snapRecs = snap && snap.recordsByLibrary ? snap.recordsByLibrary : {};
        const snapCharts = snap && Array.isArray(snap.savedCharts) ? snap.savedCharts : [];

        if (snap && (snapLibs.length > 0 || localLibs.length > 0)) {
          const recoveredResult = recoverLocalOverIdbSnapshot({
            snapLibraries: snapLibs,
            snapRecordsByLibrary: snapRecs,
            snapSavedCharts: snapCharts,
            snapUpdatedAt: snap.updatedAt,
            localLibraries: Array.isArray(localLibs) ? localLibs : [],
            localRecordsByLibrary: localRecs && typeof localRecs === 'object' ? localRecs : {},
            localSavedCharts: Array.isArray(localCharts) ? localCharts : [],
            localUpdatedAt,
            deletedLibraryTombstones: tombstones.libraries,
            deletedRecordTombstones: tombstones.records,
          });

          const { recordsByLibrary: migratedRecords, migrated } =
            await migrateLegacyRecordsAttachments(recoveredResult.recordsByLibrary);
          if (!active) return;

          setLibraries(recoveredResult.libraries);
          setRecordsByLibrary(migratedRecords);
          setSavedCharts(recoveredResult.savedCharts);
          setBackups(snap.backups || []);
          setActivity(snap.activity || []);
          librariesRef.current = recoveredResult.libraries;
          recordsByLibraryRef.current = migratedRecords;
          savedChartsRef.current = recoveredResult.savedCharts;
          backupsRef.current = snap.backups || [];
          activityRef.current = snap.activity || [];

          // Refresh lightweight localStorage cache with merged, stripped records
          saveLocalJson(STORAGE_KEYS.libraries, recoveredResult.libraries);
          saveLocalJson(STORAGE_KEYS.records, stripTransientFromRecords(migratedRecords));
          saveLocalJson(STORAGE_KEYS.charts, recoveredResult.savedCharts);
          if (recoveredResult.recovered || migrated) {
            const writeRes = await saveSnapshotToIdbDetailed({
              libraries: recoveredResult.libraries,
              recordsByLibrary: migratedRecords,
              savedCharts: recoveredResult.savedCharts,
              backups: snap.backups || [],
              activity: snap.activity || [],
            });
            if (!writeRes.ok && active) {
              setPersistenceError(writeRes.error || 'Could not save recovered workspace data to IndexedDB.');
            }
          }
        }
        idbHydratedRef.current = true;
        setIsIdbHydrated(true);
        return;
      }

      if (res.status === 'empty') {
        // First launch or upgrading from localStorage-only version: migrate into IndexedDB right away
        const seedLibs = hasExistingLocalData()
          ? loadLocalJson<LibraryDef[]>(STORAGE_KEYS.libraries, INITIAL_LIBRARIES)
          : INITIAL_LIBRARIES;
        const seedRecs = hasExistingLocalData()
          ? loadLocalJson<Record<string, RecordRow[]>>(STORAGE_KEYS.records, INITIAL_RECORDS)
          : INITIAL_RECORDS;
        const seedCharts = loadLocalJson<SavedChartDef[]>(STORAGE_KEYS.charts, []);
        const seedBackups = loadLocalJson<WorkspaceBackup[]>(STORAGE_KEYS.backups, []);
        const seedActivity = loadLocalJson<ActivityEntry[]>(STORAGE_KEYS.activity, []);

        const { recordsByLibrary: migratedRecords } = await migrateLegacyRecordsAttachments(seedRecs);
        if (!active) return;

        setLibraries(seedLibs);
        setRecordsByLibrary(migratedRecords);
        librariesRef.current = seedLibs;
        recordsByLibraryRef.current = migratedRecords;

        const initWrite = await saveSnapshotToIdbDetailed({
          libraries: seedLibs,
          recordsByLibrary: migratedRecords,
          savedCharts: seedCharts,
          backups: seedBackups,
          activity: seedActivity,
        });
        if (!initWrite.ok && active) {
          setPersistenceError(initWrite.error || 'Could not initialize local IndexedDB storage.');
        }
        idbHydratedRef.current = true;
        setIsIdbHydrated(true);
        return;
      }

      // IndexedDB open/read failed: show error and NEVER overwrite IndexedDB from stale localStorage
      idbLoadFailedRef.current = true;
      setPersistenceError(res.error || 'Could not open local IndexedDB database.');
      idbHydratedRef.current = true;
      setIsIdbHydrated(true);
    };

    void hydrate();
    return () => {
      active = false;
    };
  }, []);

  // Persist lightweight cache to localStorage ONLY AFTER IndexedDB hydration completes
  useEffect(() => {
    if (!isIdbHydrated) return;
    saveLocalJson(STORAGE_KEYS.libraries, libraries);
  }, [isIdbHydrated, libraries]);
  useEffect(() => {
    if (!isIdbHydrated) return;
    saveLocalJson(STORAGE_KEYS.records, stripTransientFromRecords(recordsByLibrary));
  }, [isIdbHydrated, recordsByLibrary]);
  useEffect(() => {
    if (!isIdbHydrated) return;
    saveLocalJson(STORAGE_KEYS.charts, savedCharts);
  }, [isIdbHydrated, savedCharts]);
  useEffect(() => {
    if (!isIdbHydrated) return;
    saveLocalJson(STORAGE_KEYS.backups, backups);
  }, [isIdbHydrated, backups]);
  useEffect(() => {
    if (!isIdbHydrated) return;
    saveLocalJson(STORAGE_KEYS.activity, activity);
  }, [isIdbHydrated, activity]);
  useEffect(() => {
    if (!isIdbHydrated) return;
    saveLocalJson(STORAGE_KEYS.customGroups, customGroupNames);
  }, [isIdbHydrated, customGroupNames]);
  useEffect(() => {
    if (!isIdbHydrated) return;
    saveLocalJson(STORAGE_KEYS.dashboardSummaries, dashboardSummaries);
  }, [isIdbHydrated, dashboardSummaries]);
  useEffect(() => {
    saveLocalJson(STORAGE_KEYS.favorites, favorites);
  }, [favorites]);
  useEffect(() => {
    saveLocalJson(STORAGE_KEYS.recycleBin, recycleBin.slice(0, 100));
  }, [recycleBin]);
  useEffect(() => {
    saveLocalJson(STORAGE_KEYS.automations, automations);
  }, [automations]);
  useEffect(() => {
    saveLocalJson(STORAGE_KEYS.automationLogs, automationLogs.slice(0, 120));
  }, [automationLogs]);

  const stampLocalCacheNow = useCallback((opts?: { libs?: LibraryDef[]; recs?: Record<string, RecordRow[]>; charts?: SavedChartDef[] }) => {
    if (!idbHydratedRef.current) return;
    try {
      if (opts?.libs) saveLocalJson(STORAGE_KEYS.libraries, opts.libs);
      if (opts?.recs) saveLocalJson(STORAGE_KEYS.records, stripTransientFromRecords(opts.recs));
      if (opts?.charts) saveLocalJson(STORAGE_KEYS.charts, opts.charts);
      localStorage.setItem(STORAGE_KEYS.localUpdatedAt, new Date().toISOString());
    } catch {
      // ignore quota errors; IDB remains primary
    }
  }, []);

  const flushSnapshotNow = useCallback(async () => {
    if (!idbHydratedRef.current || idbLoadFailedRef.current) return;
    const libs = librariesRef.current;
    const recs = recordsByLibraryRef.current;
    const charts = savedChartsRef.current;
    stampLocalCacheNow({ libs, recs, charts });
    snapshotDirtyRef.current = false;
    const res = await saveSnapshotToIdbDetailed({
      libraries: libs,
      recordsByLibrary: recs,
      savedCharts: charts,
      backups: backupsRef.current,
      activity: activityRef.current,
    });
    if (!res.ok) {
      setPersistenceError(res.error || 'Could not save workspace changes to IndexedDB.');
    }
  }, [stampLocalCacheNow]);

  // Flush any pending unsaved snapshot right before page reload / tab close / update
  useEffect(() => {
    const flushIfDirty = () => {
      if (!snapshotDirtyRef.current || !idbHydratedRef.current || idbLoadFailedRef.current) return;
      void flushSnapshotNow();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushIfDirty();
    };
    window.addEventListener('pagehide', flushIfDirty);
    window.addEventListener('beforeunload', flushIfDirty);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushIfDirty);
      window.removeEventListener('beforeunload', flushIfDirty);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [flushSnapshotNow]);

  // Persist full snapshot to IndexedDB on any state change (libraries, charts, backups, inline edits)
  useEffect(() => {
    if (!isIdbHydrated || !idbHydratedRef.current || idbLoadFailedRef.current) return;
    snapshotDirtyRef.current = true;
    const timer = window.setTimeout(() => {
      snapshotDirtyRef.current = false;
      void saveSnapshotToIdbDetailed({
        libraries,
        recordsByLibrary,
        savedCharts,
        backups,
        activity,
      }).then((res) => {
        if (!res.ok) {
          setPersistenceError(res.error || 'Could not save workspace changes to IndexedDB.');
        }
      });
    }, 50);
    return () => window.clearTimeout(timer);
  }, [isIdbHydrated, libraries, recordsByLibrary, savedCharts, backups, activity]);

  // Apply Tailwind v4 dark class
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem(STORAGE_KEYS.theme, darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  // Reflect offline status cleanly in favicon and browser status-bar theme-color
  useEffect(() => {
    const themeColor = !isOnline ? '#4b5563' : darkMode ? '#141923' : '#1d5ce0';
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    meta.content = themeColor;

    const iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (iconLink) {
      if (!isOnline) {
        const offlineSvg =
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512"><rect width="512" height="512" rx="112" fill="#4b5563"/><g fill="none" stroke="#e5e7eb" stroke-width="28" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="256" cy="156" rx="116" ry="44"/><path d="M140 156v100c0 24.3 51.9 44 116 44s116-19.7 116-44V156"/><path d="M140 256v100c0 24.3 51.9 44 116 44s116-19.7 116-44V256"/></g></svg>';
        iconLink.href = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(offlineSvg)}`;
      } else {
        iconLink.href = '/icon.svg';
      }
    }
  }, [isOnline, darkMode]);

  // Firebase Auth readiness listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      const wasSignedIn = Boolean(fbUserRef.current);
      setFbUser(user);
      setFbAuthReady(true);
      if (user) {
        void syncUserProfile(user).catch(() => {});
        if (authInitDoneRef.current && !wasSignedIn) {
          void runMatchingFlowWorkflows(
            { eventType: 'user_signed_in', value: user.email || user.uid, userEmail: user.email || undefined },
            liveFlowCallbacksRef.current
          );
        }
      } else if (wasSignedIn || (typeof navigator !== 'undefined' && navigator.onLine !== false)) {
        if (authInitDoneRef.current && wasSignedIn) {
          void runMatchingFlowWorkflows(
            { eventType: 'user_signed_out', value: fbUserRef.current?.email || undefined },
            liveFlowCallbacksRef.current
          );
        }
        setSharedIndexEntries([]);
        setOwnedSharedIds(new Set());
        setActiveSharedEntry(null);
        setSharedMetaMap({});
        setSharedRecordsMap({});
        setSharedCommentsByLibrary({});
        saveLocalJson(STORAGE_KEYS.sharedIndex, []);
        saveLocalJson(STORAGE_KEYS.ownedSharedIds, []);
        saveLocalJson(STORAGE_KEYS.sharedMetaMap, {});
        saveLocalJson(STORAGE_KEYS.sharedRecordsMap, {});
        saveLocalJson(STORAGE_KEYS.sharedCommentsMap, {});
      }
      authInitDoneRef.current = true;
    });
    return () => unsub();
  }, []);

  // Subscribe to libraries shared with me & my own published shared libraries
  const fbUid = fbUser?.uid || null;
  const fbEmail = fbUser?.email || null;
  useEffect(() => {
    if (!fbAuthReady || !fbUser || !fbUid || !fbEmail) return;
    const unsubShared = subscribeMySharedLibraries(fbUser, (entries) => {
      setSharedIndexEntries(entries);
      saveLocalJson(STORAGE_KEYS.sharedIndex, entries);
    });
    const unsubOwned = subscribeMyOwnedSharedLibraryIds(fbUser, (ids) => {
      setOwnedSharedIds(ids);
      saveLocalJson(STORAGE_KEYS.ownedSharedIds, Array.from(ids));
    });
    return () => {
      unsubShared();
      unsubOwned();
    };
  }, [fbAuthReady, fbUser, fbUid, fbEmail]);

  // Keep activeSharedEntry permissions in sync or close if revoked
  const activeSharedId = activeSharedEntry?.libraryId || null;
  useEffect(() => {
    if (!activeSharedId) return;
    const stillPresent = sharedIndexEntries.find((e) => e.libraryId === activeSharedId);
    if (sharedIndexEntries.length > 0 && !stillPresent) {
      setActiveSharedEntry(null);
      setActivePage('home');
      showToast('Access to that shared library was removed.');
      return;
    }
    if (stillPresent && stillPresent !== activeSharedEntry) {
      setActiveSharedEntry(stillPresent);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharedIndexEntries, activeSharedId]);

  // Live subscribe to active shared library schema & records + persist offline cache
  useEffect(() => {
    if (!fbAuthReady || !fbUser || !activeSharedId) return;
    const unsubMeta = subscribeSharedLibraryMeta(activeSharedId, (meta) => {
      if (!meta) return;
      setSharedMetaMap((prev) => {
        const next = { ...prev, [activeSharedId]: meta };
        saveLocalJson(STORAGE_KEYS.sharedMetaMap, next);
        return next;
      });
    });
    const unsubRecords = subscribeSharedLibraryRecords(activeSharedId, (rows) => {
      setSharedRecordsMap((prev) => {
        const next = { ...prev, [activeSharedId]: rows };
        saveLocalJson(STORAGE_KEYS.sharedRecordsMap, next);
        return next;
      });
    });
    return () => {
      unsubMeta();
      unsubRecords();
    };
  }, [fbAuthReady, fbUser, activeSharedId]);

  // Live subscribe to active owned shared library so owner sees collaborator edits/adds/deletes in real time
  useEffect(() => {
    if (!fbAuthReady || !fbUser || activeSharedId || !activeLibraryId) return;
    const safeId = toSafeFirestoreId(activeLibraryId);
    if (!ownedSharedIds.has(safeId)) return;
    const unsubOwnerRecords = subscribeSharedLibraryRecords(safeId, (rows) => {
      setRecordsByLibrary((prev) => {
        const current = prev[activeLibraryId] || [];
        const unchanged =
          current.length === rows.length &&
          current.every((c, i) => {
            const r = rows[i];
            return r && c.__id === r.__id && JSON.stringify(c) === JSON.stringify(r);
          });
        if (unchanged) return prev;
        const next = { ...prev, [activeLibraryId]: rows };
        recordsByLibraryRef.current = next;
        saveLocalJson(STORAGE_KEYS.records, stripTransientFromRecords(next));
        return next;
      });
    });
    return () => {
      unsubOwnerRecords();
    };
  }, [fbAuthReady, fbUser, activeSharedId, activeLibraryId, ownedSharedIds]);

  const sharedLibMeta = activeSharedId ? sharedMetaMap[activeSharedId] || null : null;
  const sharedLibRecords = useMemo(
    () => (activeSharedId ? sharedRecordsMap[activeSharedId] || [] : []),
    [activeSharedId, sharedRecordsMap]
  );

  const activeSharedLibraryDef = useMemo<LibraryDef | null>(() => {
    if (!activeSharedEntry) return null;
    if (sharedLibMeta) return sharedLibraryMetaToLibraryDef(sharedLibMeta);
    return {
      id: activeSharedEntry.libraryId,
      name: activeSharedEntry.libraryName,
      singularName: activeSharedEntry.libraryName,
      description: `Shared by ${formatSharedByLabel(activeSharedEntry)}${
        formatSharedDate(activeSharedEntry.createdAt, 'short')
          ? ` on ${formatSharedDate(activeSharedEntry.createdAt, 'short')}`
          : ''
      }`,
      icon: (activeSharedEntry.libraryIcon || 'database') as LibraryDef['icon'],
      color: activeSharedEntry.libraryColor || '#1d5ce0',
      group: 'Shared',
      defaultView: 'table',
      fields: [],
      isStarter: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }, [activeSharedEntry, sharedLibMeta]);

  const isViewingShared = Boolean(activeSharedEntry);

  const activeLibrary = useMemo(() => {
    if (activeSharedLibraryDef) return activeSharedLibraryDef;
    return libraries.find((l) => l.id === activeLibraryId) || null;
  }, [activeSharedLibraryDef, libraries, activeLibraryId]);

  const activeSharedLibraryFirestoreId = useMemo(() => {
    if (!activeLibrary) return undefined;
    if (isViewingShared) return activeSharedEntry?.libraryId;
    const safeId = toSafeFirestoreId(activeLibrary.id);
    return ownedSharedIds.has(safeId) ? safeId : undefined;
  }, [activeLibrary, isViewingShared, activeSharedEntry, ownedSharedIds]);

  const sanitizeCommentsForCache = useCallback((list: LibraryComment[]): LibraryComment[] => {
    return list.slice(-60).map((c) => {
      const createdDate = commentTimestampToDate(c.createdAt);
      const editedDate = commentTimestampToDate(c.editedAt);
      return {
        commentId: c.commentId,
        libraryId: c.libraryId,
        authorUid: c.authorUid,
        authorEmail: c.authorEmail,
        authorName: c.authorName,
        text: c.text,
        attachmentKind: c.attachmentKind,
        chunkCount: c.chunkCount,
        ...(c.attachmentName ? { attachmentName: c.attachmentName } : {}),
        ...(c.attachmentMime ? { attachmentMime: c.attachmentMime } : {}),
        ...(typeof c.attachmentSize === 'number' ? { attachmentSize: c.attachmentSize } : {}),
        ...(createdDate ? { createdAt: createdDate.toISOString() } : {}),
        ...(editedDate ? { editedAt: editedDate.toISOString() } : {}),
      };
    });
  }, []);

  useEffect(() => {
    if (!fbAuthReady || !fbUser || !activeSharedLibraryFirestoreId) {
      setActiveLibraryCommentCount(
        activeSharedLibraryFirestoreId
          ? (sharedCommentsByLibrary[activeSharedLibraryFirestoreId]?.length ?? 0)
          : 0
      );
      return;
    }
    const unsub = subscribeLibraryComments(
      activeSharedLibraryFirestoreId,
      (list) => {
        const seenMap = seenCommentIdsRef.current;
        const alreadyInitialized = seenMap.has(activeSharedLibraryFirestoreId);
        let seen = seenMap.get(activeSharedLibraryFirestoreId);
        if (!seen) {
          seen = new Set<string>(list.map((c) => c.commentId));
          seenMap.set(activeSharedLibraryFirestoreId, seen);
        } else {
          const fresh = list.filter((c) => !seen!.has(c.commentId));
          fresh.forEach((c) => seen!.add(c.commentId));
          if (alreadyInitialized && chatPopupEnabledRef.current && !commentsModalOpenRef.current) {
            const incoming = fresh.filter((c) => c.authorUid !== fbUser.uid);
            const newest = incoming[incoming.length - 1];
            if (newest) {
              const libName =
                librariesRef.current.find(
                  (l) => toSafeFirestoreId(l.id) === activeSharedLibraryFirestoreId || l.id === activeSharedLibraryFirestoreId
                )?.name || 'Team Chat';
              setChatPopup({
                id: newest.commentId,
                libraryId: activeSharedLibraryFirestoreId,
                libraryName: libName,
                sender: newest.authorName || newest.authorEmail || 'Teammate',
                text: newest.text || (newest.attachmentName ? `Shared ${newest.attachmentName}` : 'New message'),
              });
            }
          }
        }
        setActiveLibraryCommentCount(list.length);
        setSharedCommentsByLibrary((prev) => {
          const next = {
            ...prev,
            [activeSharedLibraryFirestoreId]: sanitizeCommentsForCache(list),
          };
          saveLocalJson(STORAGE_KEYS.sharedCommentsMap, next);
          return next;
        });
      },
      () => {
        setActiveLibraryCommentCount(
          sharedCommentsByLibrary[activeSharedLibraryFirestoreId]?.length ?? 0
        );
      }
    );
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fbAuthReady, fbUser, activeSharedLibraryFirestoreId, sanitizeCommentsForCache]);

  const refreshAllSharedChats = useCallback(async () => {
    if (!fbUser || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
    const ids = new Set<string>();
    for (const lib of librariesRef.current) {
      const safeId = toSafeFirestoreId(lib.id);
      if (ownedSharedIdsRef.current.has(safeId)) ids.add(safeId);
    }
    for (const entry of sharedIndexEntries) {
      ids.add(entry.libraryId);
    }
    const targetIds = Array.from(ids).slice(0, 15);
    if (targetIds.length === 0) return;

    const updates: Record<string, LibraryComment[]> = {};
    await Promise.all(
      targetIds.map(async (libId) => {
        try {
          const rows = await fetchLibraryCommentsOnce(libId, 35);
          updates[libId] = sanitizeCommentsForCache(rows);
        } catch {
          // Skip libraries whose rules/connectivity fail temporarily
        }
      })
    );

    if (Object.keys(updates).length > 0) {
      setSharedCommentsByLibrary((prev) => {
        const next = { ...prev, ...updates };
        saveLocalJson(STORAGE_KEYS.sharedCommentsMap, next);
        return next;
      });
    }
  }, [fbUser, sharedIndexEntries, sanitizeCommentsForCache]);

  useEffect(() => {
    if (!chatPopup) return;
    const t = window.setTimeout(() => setChatPopup(null), 9000);
    return () => window.clearTimeout(t);
  }, [chatPopup]);

  useEffect(() => {
    if (activePage === 'assistant' && fbAuthReady && fbUser && isOnline) {
      void refreshAllSharedChats();
    }
  }, [activePage, fbAuthReady, fbUser, isOnline, refreshAllSharedChats]);

  const effectiveRecordsByLibrary = useMemo(() => {
    if (!activeSharedEntry) return recordsByLibrary;
    return { ...recordsByLibrary, [activeSharedEntry.libraryId]: sharedLibRecords };
  }, [activeSharedEntry, recordsByLibrary, sharedLibRecords]);

  const effectiveLibraries = useMemo(() => {
    if (!activeSharedLibraryDef) return libraries;
    return [...libraries.filter((l) => l.id !== activeSharedLibraryDef.id), activeSharedLibraryDef];
  }, [activeSharedLibraryDef, libraries]);

  const assistantLibraries = useMemo(() => {
    const existingIds = new Set(libraries.map((l) => l.id));
    const extras: LibraryDef[] = [];
    for (const entry of sharedIndexEntries) {
      if (existingIds.has(entry.libraryId)) continue;
      const cachedMeta = sharedMetaMap[entry.libraryId];
      if (cachedMeta) {
        extras.push(sharedLibraryMetaToLibraryDef(cachedMeta));
      } else {
        extras.push({
          id: entry.libraryId,
          name: entry.libraryName,
          singularName: entry.libraryName,
          description: `Shared by ${formatSharedByLabel(entry)}${
            formatSharedDate(entry.createdAt, 'short')
              ? ` on ${formatSharedDate(entry.createdAt, 'short')}`
              : ''
          }`,
          icon: (entry.libraryIcon || 'database') as LibraryDef['icon'],
          color: entry.libraryColor || '#1d5ce0',
          group: 'Shared',
          defaultView: 'table',
          fields: [],
          isStarter: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
    }
    return [...libraries, ...extras];
  }, [libraries, sharedIndexEntries, sharedMetaMap]);

  const assistantRecordsByLibrary = useMemo(() => {
    return { ...sharedRecordsMap, ...recordsByLibrary };
  }, [sharedRecordsMap, recordsByLibrary]);

  const assistantSharedLibsMeta = useMemo(() => {
    const map = new Map<
      string,
      { libraryId: string; name: string; isOwner: boolean; ownerEmail?: string }
    >();
    for (const lib of libraries) {
      const safeId = toSafeFirestoreId(lib.id);
      if (ownedSharedIds.has(safeId)) {
        map.set(safeId, {
          libraryId: safeId,
          name: lib.name,
          isOwner: true,
        });
      }
    }
    for (const entry of sharedIndexEntries) {
      map.set(entry.libraryId, {
        libraryId: entry.libraryId,
        name: entry.libraryName,
        isOwner: false,
        ownerEmail: entry.ownerEmail,
      });
    }
    return Array.from(map.values());
  }, [libraries, ownedSharedIds, sharedIndexEntries]);

  const drawerLibrary = useMemo(() => {
    if (!drawerState) return null;
    if (activeSharedLibraryDef && drawerState.libraryId === activeSharedLibraryDef.id) {
      return activeSharedLibraryDef;
    }
    return libraries.find((l) => l.id === drawerState.libraryId) || null;
  }, [libraries, drawerState, activeSharedLibraryDef]);

  const drawerRecords = drawerLibrary ? effectiveRecordsByLibrary[drawerLibrary.id] || [] : [];
  const drawerRecord =
    drawerState && !drawerState.isNew && drawerState.recordId
      ? drawerRecords.find((r) => r.__id === drawerState.recordId) || null
      : null;

  useEffect(() => {
    if (!drawerState || drawerState.isNew || !drawerState.recordId) {
      openedRecordUpdatedAtRef.current = { key: '', updatedAt: null };
      return;
    }
    const key = `${drawerState.libraryId}::${drawerState.recordId}`;
    if (openedRecordUpdatedAtRef.current.key !== key) {
      openedRecordUpdatedAtRef.current = {
        key,
        updatedAt: drawerRecord?.__updatedAt || null,
      };
    }
  }, [drawerState, drawerRecord?.__updatedAt]);

  const recordRevisionEntry = useCallback(
    (
      libraryId: string,
      recordId: string,
      prevRow: RecordRow | null,
      nextRow: RecordRow,
      action: 'update' | 'rollback' | 'conflict_merge' = 'update'
    ) => {
      if (!prevRow) return;
      const libDef =
        activeSharedLibraryDef?.id === libraryId
          ? activeSharedLibraryDef
          : librariesRef.current.find((l) => l.id === libraryId) || null;
      const keys = new Set<string>([...Object.keys(prevRow), ...Object.keys(nextRow)]);
      const toStr = (v: unknown): string => {
        if (v === null || v === undefined) return '';
        if (typeof v === 'object') {
          const obj = v as Record<string, unknown>;
          return typeof obj.name === 'string' ? obj.name : JSON.stringify(v);
        }
        return String(v);
      };
      const changes: RecordRevisionChange[] = [];
      for (const k of keys) {
        if (k.startsWith('__')) continue;
        const oldV = prevRow[k];
        const newV = nextRow[k];
        if (JSON.stringify(oldV) === JSON.stringify(newV)) continue;
        const fieldLabel = libDef?.fields.find((f) => f.key === k)?.label || k;
        changes.push({
          fieldKey: k,
          label: fieldLabel,
          oldValue: toStr(oldV),
          newValue: toStr(newV),
        });
      }
      if (changes.length === 0) return;
      const entry: RecordRevisionEntry = {
        id: uid('rev'),
        libraryId,
        recordId,
        timestamp: new Date().toISOString(),
        author: fbUser?.displayName || fbUser?.email || (action === 'rollback' ? 'Rollback' : 'Local'),
        changes,
        snapshot: { ...prevRow },
      };
      const storageKey = `${libraryId}::${recordId}`;
      setRevisionsByRecord((prev) => {
        const list = [entry, ...(prev[storageKey] || [])].slice(0, 30);
        const next = { ...prev, [storageKey]: list };
        saveLocalJson('fb_revision_history_v1', next);
        return next;
      });
    },
    [activeSharedLibraryDef, fbUser]
  );

  const designerLibrary = useMemo(
    () => (designerLibId ? libraries.find((l) => l.id === designerLibId) || null : null),
    [libraries, designerLibId]
  );

  const existingGroups = useMemo(
    () =>
      Array.from(
        new Set([
          'My Libraries',
          ...libraries.map((l) => l.group).filter(Boolean),
          ...customGroupNames,
        ])
      ),
    [libraries, customGroupNames]
  );

  const logActivity = useCallback((kind: ActivityEntry['kind'], summary: string) => {
    setActivity((prev) =>
      [{ id: uid('act'), at: new Date().toISOString(), kind, summary }, ...prev].slice(0, 100)
    );
  }, []);

  // Dynamic document title & canonical link for SEO / discoverability
  useEffect(() => {
    const base = 'Fieldbase — Personal & Team Database Manager';
    if (activePage === 'about') {
      document.title = 'About & Support — Fieldbase Database Manager';
    } else if (activePage === 'dashboard') {
      document.title = 'Dashboard — Fieldbase';
    } else if (activePage === 'library' && activeLibrary) {
      document.title = `${activeLibrary.name} — Fieldbase`;
    } else if (activePage === 'calendar') {
      document.title = 'Calendar — Fieldbase';
    } else if (activePage === 'charts') {
      document.title = 'Charts & Analytics — Fieldbase';
    } else if (activePage === 'settings') {
      document.title = 'Settings & Sync — Fieldbase';
    } else {
      document.title = base;
    }
    let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'canonical';
      document.head.appendChild(link);
    }
    const query = activePage === 'about' ? '?page=about' : '';
    link.href = `${window.location.origin}${window.location.pathname}${query}`;
  }, [activePage, activeLibrary]);

  /* ---- Manual Google Drive Sync (user's own account, drive.file scope) ---- */

  const persistDriveMeta = (fileId: string | null, syncedAt: string | null, email?: string | null) => {
    try {
      if (fileId) localStorage.setItem(STORAGE_KEYS.driveFileId, fileId);
      else localStorage.removeItem(STORAGE_KEYS.driveFileId);
      if (syncedAt) localStorage.setItem(STORAGE_KEYS.driveLastSynced, syncedAt);
      if (email !== undefined) {
        if (email) localStorage.setItem(STORAGE_KEYS.driveUserEmail, email);
        else localStorage.removeItem(STORAGE_KEYS.driveUserEmail);
      }
    } catch {
      // ignore
    }
  };

  const openSyncSettings = useCallback(() => {
    setSettingsInitialTab('sync');
    setSettingsKey((k) => k + 1);
    setActivePage('settings');
    setActiveLibraryId(null);
    setDrawerState(null);
    setMobileMenuOpen(false);
  }, []);

  const mergeAndPushWorkspace = useCallback(
    async (
      token: string,
      opts?: {
        email?: string | null;
        knownFileId?: string | null;
        isConnect?: boolean;
        targetLibraryId?: string | null;
      }
    ) => {
      const targetLibId = opts?.targetLibraryId || null;
      const fileHint = opts?.knownFileId ?? driveFileId;
      // 1. Pull what is currently in Drive first (true two-way sync: pull -> merge -> push)
      const remote = await pullFromGoogleDrive(token, fileHint);

      // Always read the LATEST local refs after awaiting network I/O so newly created libraries/records are never lost.
      const localLibs = librariesRef.current;
      const localRecs = recordsByLibraryRef.current;
      const localCharts = savedChartsRef.current;
      const localWorkflows = loadStoredWorkflows();
      const localWorkbooks = loadSavedWorkbooks();
      const localDocs = loadSavedDocs();
      const localTombstones = driveTombstonesRef.current;
      const targetLibName = targetLibId
        ? localLibs.find((l) => l.id === targetLibId)?.name ||
          (remote?.envelope?.libraries as LibraryDef[] | undefined)?.find((l) => l.id === targetLibId)?.name ||
          'Library'
        : null;

      let nextLocalLibs = localLibs;
      let nextLocalRecs = localRecs;
      let nextLocalCharts = localCharts;
      let nextRemoteLibs = localLibs;
      let nextRemoteRecs = localRecs;
      let nextRemoteCharts = localCharts;
      let nextWorkflows: FlowWorkflow[] = localWorkflows;
      let nextWorkbooks: SavedWorkbook[] = localWorkbooks;
      let nextDocs: SavedDocument[] = localDocs;
      let nextTombstones = localTombstones;
      let summaryMsg = targetLibId
        ? `Synced "${targetLibName}" to Google Drive`
        : opts?.isConnect
          ? `Connected & created ${SYNC_FILE_NAME} in your Drive`
          : 'Synced to your Google Drive';
      let metadataRemoteChanged = !remote;

      if (
        remote &&
        remote.envelope &&
        Array.isArray(remote.envelope.libraries) &&
        remote.envelope.recordsByLibrary
      ) {
        if (targetLibId) {
          const merged = mergeSingleLibrary(
            {
              libraries: localLibs,
              recordsByLibrary: localRecs,
              savedCharts: localCharts,
              tombstones: localTombstones,
            },
            {
              libraries: remote.envelope.libraries as LibraryDef[],
              recordsByLibrary: remote.envelope.recordsByLibrary as Record<string, RecordRow[]>,
              savedCharts: (remote.envelope.savedCharts as SavedChartDef[]) || [],
              tombstones: remote.envelope.tombstones,
            },
            targetLibId
          );

          nextLocalLibs = merged.libraries;
          nextLocalRecs = merged.recordsByLibrary;
          nextLocalCharts = merged.savedCharts;
          nextRemoteLibs = merged.remoteEnvelopeLibraries;
          nextRemoteRecs = merged.remoteEnvelopeRecordsByLibrary;
          nextRemoteCharts = merged.remoteEnvelopeSavedCharts;
          nextTombstones = merged.tombstones;
          metadataRemoteChanged = merged.stats.remoteChanged;

          if (merged.stats.localChanged) {
            const payload = JSON.stringify({
              libraries: localLibs,
              recordsByLibrary: localRecs,
              savedCharts: localCharts,
            });
            const totalRecs = Object.values(localRecs).reduce((s, arr) => s + arr.length, 0);
            const safety: WorkspaceBackup = {
              id: uid('bkp'),
              label: `Pre-sync backup (${targetLibName})`,
              createdAt: new Date().toISOString(),
              checksum: computeChecksum(payload),
              libraryCount: localLibs.length,
              recordCount: totalRecs,
              payload,
            };
            setBackups((prev) => [safety, ...prev].slice(0, 15));

            librariesRef.current = nextLocalLibs;
            recordsByLibraryRef.current = nextLocalRecs;
            savedChartsRef.current = nextLocalCharts;
            setLibraries(nextLocalLibs);
            setRecordsByLibrary(nextLocalRecs);
            setSavedCharts(nextLocalCharts);
          }
          persistTombstones(nextTombstones);

          const parts: string[] = [];
          const pulledRecs = merged.stats.pulledRecords + merged.stats.updatedRecords;
          if (pulledRecs > 0) parts.push(`+${pulledRecs} rec from Drive`);
          if (merged.stats.deletedRecords > 0) parts.push(`${merged.stats.deletedRecords} deleted`);
          if (merged.stats.remoteChanged) parts.push('changes uploaded');
          summaryMsg =
            parts.length > 0
              ? `Synced "${targetLibName}" (${parts.join(', ')})`
              : `Synced "${targetLibName}" — already up to date with Drive`;
        } else {
          const merged = mergeWorkspaces(
            {
              libraries: localLibs,
              recordsByLibrary: localRecs,
              savedCharts: localCharts,
              tombstones: localTombstones,
            },
            {
              libraries: remote.envelope.libraries as LibraryDef[],
              recordsByLibrary: remote.envelope.recordsByLibrary as Record<string, RecordRow[]>,
              savedCharts: (remote.envelope.savedCharts as SavedChartDef[]) || [],
              tombstones: remote.envelope.tombstones,
            }
          );

          nextLocalLibs = merged.libraries;
          nextLocalRecs = merged.recordsByLibrary;
          nextLocalCharts = merged.savedCharts;
          nextRemoteLibs = merged.libraries;
          nextRemoteRecs = merged.recordsByLibrary;
          nextRemoteCharts = merged.savedCharts;
          nextTombstones = merged.tombstones;
          metadataRemoteChanged = merged.stats.remoteChanged;

          const wfMerge = mergeWorkflowArrays(
            localWorkflows,
            Array.isArray(remote.envelope.workflows)
              ? (remote.envelope.workflows as FlowWorkflow[])
              : undefined
          );
          nextWorkflows = wfMerge.merged;
          if (wfMerge.localChanged) {
            saveStoredWorkflows(nextWorkflows);
          }
          if (wfMerge.remoteChanged) {
            metadataRemoteChanged = true;
          }

          const wbMerge = mergeWorkflowArrays(
            localWorkbooks,
            Array.isArray(remote.envelope.savedWorkbooks)
              ? (remote.envelope.savedWorkbooks as SavedWorkbook[])
              : undefined
          );
          nextWorkbooks = wbMerge.merged;
          if (wbMerge.localChanged) saveWorkbooksList(nextWorkbooks);
          if (wbMerge.remoteChanged) metadataRemoteChanged = true;

          const docMerge = mergeWorkflowArrays(
            localDocs,
            Array.isArray(remote.envelope.savedDocs)
              ? (remote.envelope.savedDocs as SavedDocument[])
              : undefined
          );
          nextDocs = docMerge.merged;
          if (docMerge.localChanged) saveDocsList(nextDocs);
          if (docMerge.remoteChanged) metadataRemoteChanged = true;

          if (merged.stats.localChanged) {
            // Save a local safety snapshot before applying remote changes
            const payload = JSON.stringify({
              libraries: localLibs,
              recordsByLibrary: localRecs,
              savedCharts: localCharts,
            });
            const totalRecs = Object.values(localRecs).reduce((s, arr) => s + arr.length, 0);
            const safety: WorkspaceBackup = {
              id: uid('bkp'),
              label: opts?.isConnect ? 'Pre-connect merge safety backup' : 'Pre-sync merge safety backup',
              createdAt: new Date().toISOString(),
              checksum: computeChecksum(payload),
              libraryCount: localLibs.length,
              recordCount: totalRecs,
              payload,
            };
            setBackups((prev) => [safety, ...prev].slice(0, 15));

            librariesRef.current = nextLocalLibs;
            recordsByLibraryRef.current = nextLocalRecs;
            savedChartsRef.current = nextLocalCharts;
            setLibraries(nextLocalLibs);
            setRecordsByLibrary(nextLocalRecs);
            setSavedCharts(nextLocalCharts);
            if (activeLibraryId && !nextLocalLibs.some((l) => l.id === activeLibraryId)) {
              setActiveLibraryId(null);
              setActivePage('home');
            }
          }
          persistTombstones(nextTombstones);

          const parts: string[] = [];
          if (merged.stats.pulledLibraries > 0) parts.push(`+${merged.stats.pulledLibraries} lib from Drive`);
          if (merged.stats.pushedLibraries > 0) parts.push(`+${merged.stats.pushedLibraries} lib uploaded`);
          const pulledRecs = merged.stats.pulledRecords + merged.stats.updatedRecords;
          if (pulledRecs > 0) parts.push(`+${pulledRecs} rec from Drive`);
          if (merged.stats.deletedRecords > 0) parts.push(`${merged.stats.deletedRecords} deleted`);
          if (merged.stats.remoteChanged && merged.stats.pushedLibraries === 0) {
            parts.push('local changes uploaded');
          }
          summaryMsg =
            parts.length > 0
              ? `${opts?.isConnect ? 'Connected & synced' : 'Synced'} (${parts.join(', ')})`
              : `${opts?.isConnect ? 'Connected' : 'Synced'} — already up to date with Drive`;
        }
      } else if (targetLibId && remote) {
        // Remote file existed but empty/unrecognized; keep only target library in remote envelope
        nextRemoteLibs = localLibs.filter((l) => l.id === targetLibId);
        nextRemoteRecs = localRecs[targetLibId] ? { [targetLibId]: localRecs[targetLibId] } : {};
        nextRemoteCharts = localCharts.filter((c) => c.libraryId === targetLibId);
        metadataRemoteChanged = true;
      } else if (targetLibId && !remote) {
        // First-ever Drive sync triggered from a library button: push only that library initially
        nextRemoteLibs = localLibs.filter((l) => l.id === targetLibId);
        nextRemoteRecs = localRecs[targetLibId] ? { [targetLibId]: localRecs[targetLibId] } : {};
        nextRemoteCharts = localCharts.filter((c) => c.libraryId === targetLibId);
        metadataRemoteChanged = true;
      }

      // Merge remote + local fileManifest maps (metadata only — NO file downloads during sync)
      const mergedManifest: Record<string, SyncedFileEntry> = {
        ...(driveFileManifestRef.current || {}),
        ...(remote?.envelope?.fileManifest || {}),
      };
      let activeFolderId: string | null =
        remote?.envelope?.filesFolderId || driveFilesFolderIdRef.current || null;
      let filesUploaded = 0;
      let recordsDirtyFromManifest = false;

      // Scan merged records for local attachments that haven't been uploaded to `Fieldbase Files` yet.
      // When syncing a single library, ONLY scan & upload attachments belonging to that library!
      const libIdsToScan = targetLibId
        ? nextRemoteRecs[targetLibId]
          ? [targetLibId]
          : []
        : Object.keys(nextRemoteRecs);

      const patchedRemoteRecs: Record<string, RecordRow[]> = { ...nextRemoteRecs };
      const patchedLocalRecs: Record<string, RecordRow[]> = { ...nextLocalRecs };

      for (const libId of libIdsToScan) {
        const rows = nextRemoteRecs[libId] || [];
        let libModified = false;
        const nextRows: RecordRow[] = [];

        for (const row of rows) {
          let rowModified = false;
          let nextRow: RecordRow = row;

          for (const key of Object.keys(row)) {
            const val = row[key];
            if (!isMediaAsset(val) || !val.id) continue;
            const asset = val as MediaAsset;
            const attId = asset.id!;
            const existingEntry = mergedManifest[attId];

            if (existingEntry?.driveFileId) {
              // Ensure record metadata carries the Drive mapping so other devices can lazily download it
              if (
                asset.driveFileId !== existingEntry.driveFileId ||
                asset.driveFileName !== existingEntry.driveFileName ||
                (activeFolderId && asset.driveFolderId !== activeFolderId)
              ) {
                nextRow = {
                  ...nextRow,
                  [key]: {
                    ...asset,
                    driveFileId: existingEntry.driveFileId,
                    driveFileName: existingEntry.driveFileName,
                    driveFolderId: activeFolderId || asset.driveFolderId,
                  },
                };
                rowModified = true;
                recordsDirtyFromManifest = true;
              }
              continue;
            }

            // Not yet in Drive manifest — upload binary Blob from local IndexedDB, asset.blob, or asset.url
            let localBlob = await loadAttachmentBlob(attId);
            const rawAsset = asset as unknown as Record<string, unknown>;
            if (!localBlob && rawAsset.blob instanceof Blob) {
              localBlob = rawAsset.blob as Blob;
              try {
                await saveAttachmentBlob(attId, localBlob);
              } catch {}
            }
            const assetUrl = typeof rawAsset.url === 'string' ? rawAsset.url : '';
            if (!localBlob && assetUrl && (assetUrl.startsWith('data:') || assetUrl.startsWith('blob:'))) {
              try {
                const res = await fetch(assetUrl);
                if (res.ok) {
                  localBlob = await res.blob();
                  await saveAttachmentBlob(attId, localBlob);
                }
              } catch {}
            }
            if (!localBlob) continue;

            if (!activeFolderId) {
              activeFolderId = await findOrCreateFilesFolder(token, driveFilesFolderIdRef.current);
              persistDriveFilesFolderId(activeFolderId);
            }
            const originalDisplayName = getDisplayAttachmentName(asset, mergedManifest);
            const entry = await uploadAttachmentToDrive(
              token,
              activeFolderId,
              attId,
              localBlob,
              originalDisplayName,
              asset.mime || localBlob.type
            );
            mergedManifest[attId] = entry;
            filesUploaded += 1;
            nextRow = {
              ...nextRow,
              [key]: {
                ...asset,
                name: entry.originalName || originalDisplayName,
                driveFileId: entry.driveFileId,
                driveFileName: entry.driveFileName,
                driveFolderId: activeFolderId,
                mime: entry.mime,
                size: entry.size || asset.size,
              },
            };
            rowModified = true;
            recordsDirtyFromManifest = true;
          }

          if (rowModified) libModified = true;
          nextRows.push(nextRow);
        }

        if (libModified) {
          patchedRemoteRecs[libId] = nextRows;
          patchedLocalRecs[libId] = nextRows;
        }
      }

      if (recordsDirtyFromManifest) {
        nextRemoteRecs = patchedRemoteRecs;
        nextLocalRecs = patchedLocalRecs;
        recordsByLibraryRef.current = nextLocalRecs;
        setRecordsByLibrary(nextLocalRecs);
        saveLocalJson(STORAGE_KEYS.records, stripTransientFromRecords(nextLocalRecs));
      }
      if (activeFolderId) persistDriveFilesFolderId(activeFolderId);
      persistDriveFileManifest(mergedManifest);

      // Propagate Drive-synced attachments & records into Firestore for owned shared libraries
      const currentFbUser = fbUserRef.current;
      const currentOwnedShared = ownedSharedIdsRef.current;
      if (currentFbUser && currentOwnedShared.size > 0) {
        for (const libId of libIdsToScan) {
          const safeLibId = toSafeFirestoreId(libId);
          if (!currentOwnedShared.has(safeLibId)) continue;
          const sharedRows = patchedLocalRecs[libId] || [];
          for (const sRow of sharedRows) {
            try {
              await uploadRecordAttachmentsToFirestore(
                currentFbUser,
                safeLibId,
                currentFbUser.uid,
                sRow as Record<string, unknown>
              );
              if (recordsDirtyFromManifest) {
                await updateSharedRecord(currentFbUser, safeLibId, sRow).catch(() => {});
              }
            } catch {
              // Do not fail Google Drive sync if an optional Firestore mirror fails
            }
          }
        }
      }

      const shouldPush =
        !remote ||
        metadataRemoteChanged ||
        filesUploaded > 0 ||
        recordsDirtyFromManifest ||
        JSON.stringify(remote.envelope.fileManifest || {}) !== JSON.stringify(mergedManifest) ||
        remote.envelope.filesFolderId !== activeFolderId;

      if (filesUploaded > 0) {
        const fileNote = `+${filesUploaded} file${filesUploaded === 1 ? '' : 's'} uploaded to ${SYNC_FILES_FOLDER_NAME}`;
        summaryMsg = summaryMsg.includes('already up to date')
          ? `${targetLibId ? `Synced "${targetLibName}"` : 'Synced'} (${fileNote})`
          : `${summaryMsg.replace(/\)$/, '')}, ${fileNote})`;
        if (!summaryMsg.includes('(')) {
          summaryMsg = `${targetLibId ? `Synced "${targetLibName}"` : 'Synced'} (${fileNote})`;
        }
      }

      // If remote already matches merged metadata + file manifest, skip unnecessary overwrite
      if (remote && remote.fileId && !shouldPush) {
        const stamp = remote.modifiedTime || remote.envelope.updatedAt || new Date().toISOString();
        setDriveFileId(remote.fileId);
        setDriveLastSynced(stamp);
        setDriveSyncStatus('synced');
        persistPendingSync(null);
        persistDriveMeta(remote.fileId, stamp, opts?.email);
        showToast(summaryMsg);
        logActivity('backup', summaryMsg);
        return;
      }

      // 2. Push the merged metadata + fileManifest back to the same Drive JSON file
      const envelope: SyncEnvelope = {
        version: 3,
        updatedAt: new Date().toISOString(),
        libraries: nextRemoteLibs,
        recordsByLibrary: nextRemoteRecs,
        savedCharts: nextRemoteCharts,
        workflows: targetLibId && Array.isArray(remote?.envelope?.workflows)
          ? remote.envelope.workflows
          : nextWorkflows,
        savedWorkbooks: nextWorkbooks,
        savedDocs: nextDocs,
        filesFolderId: activeFolderId,
        fileManifest: mergedManifest,
        tombstones: nextTombstones,
      };
      const res = await pushToGoogleDrive(token, envelope, remote?.fileId || fileHint);
      setDriveFileId(res.fileId);
      setDriveLastSynced(res.modifiedTime);
      setDriveSyncStatus('synced');
      persistPendingSync(null);
      persistDriveMeta(res.fileId, res.modifiedTime, opts?.email);
      showToast(summaryMsg);
      logActivity('backup', `${summaryMsg} (${SYNC_FILE_NAME})`);
      void runMatchingFlowWorkflows(
        { eventType: 'sync_completed', value: summaryMsg, userEmail: opts?.email || fbUserRef.current?.email || undefined },
        liveFlowCallbacksRef.current
      );
    },
    [
      driveFileId,
      activeLibraryId,
      persistTombstones,
      persistDriveFileManifest,
      persistDriveFilesFolderId,
      persistPendingSync,
      logActivity,
      showToast,
    ]
  );

  const handlePushDrive = useCallback(async (targetLibraryId?: string | null) => {
    if (!isOnline) {
      const targetLib = targetLibraryId
        ? librariesRef.current.find((l) => l.id === targetLibraryId)
        : null;
      persistPendingSync({
        queuedAt: new Date().toISOString(),
        reason: targetLib
          ? `Sync queued while offline for "${targetLib.name}"`
          : 'Workspace sync queued while offline',
        targetLibraryId: targetLib?.id,
        targetLibraryName: targetLib?.name,
      });
      setDriveSyncStatus('error');
      setDriveError('You are offline. Sync is queued and will run when connected.');
      showToast('Offline — sync queued as pending');
      return;
    }
    setDriveSyncing(true);
    setDriveSyncingLibraryId(targetLibraryId || null);
    setDriveSyncStatus('syncing');
    setDriveError(null);
    try {
      let token = getCachedDriveToken();
      let email = driveUserEmail;
      if (!token) {
        // Reuse remembered Google account without forcing account chooser every time
        const authRes = await signInForDriveSync({ loginHint: driveUserEmail || undefined });
        token = authRes.accessToken;
        email = authRes.email || driveUserEmail;
        setDriveConnected(true);
        setDriveUserEmail(email);
        try {
          localStorage.setItem(STORAGE_KEYS.driveEnabled, 'true');
          if (email) localStorage.setItem(STORAGE_KEYS.driveUserEmail, email);
        } catch {
          // ignore
        }
      }
      await mergeAndPushWorkspace(token, {
        email: email || undefined,
        targetLibraryId: targetLibraryId || undefined,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sync failed.';
      if (/popup-closed-by-user/i.test(msg)) {
        setDriveSyncStatus('idle');
      } else if (msg === 'AUTH_EXPIRED') {
        setDriveConnected(false);
        setDriveSyncStatus('expired');
        setDriveError('Google Drive session expired. Tap Sync or Reconnect to refresh.');
        showToast('Google Drive session expired — reconnect to sync');
      } else {
        setDriveSyncStatus('error');
        setDriveError(msg);
        showToast(msg);
        void runMatchingFlowWorkflows(
          { eventType: 'sync_failed', value: msg, userEmail: fbUserRef.current?.email || undefined },
          liveFlowCallbacksRef.current
        );
      }
    } finally {
      setDriveSyncing(false);
      setDriveSyncingLibraryId(null);
    }
  }, [isOnline, driveUserEmail, mergeAndPushWorkspace, persistPendingSync, showToast]);

  const handleCheckPendingSync = useCallback(() => {
    const current = pendingSyncRef.current;
    const onlineNow = typeof navigator !== 'undefined' ? navigator.onLine : isOnline;
    if (!onlineNow) {
      if (current) {
        persistPendingSync({ ...current, queuedAt: new Date().toISOString() });
      }
      showToast('Still offline — pending sync stays queued');
      return;
    }
    void handlePushDrive(current?.targetLibraryId || null);
  }, [isOnline, persistPendingSync, handlePushDrive, showToast]);

  const handleCancelPendingSync = useCallback(() => {
    persistPendingSync(null);
    setDriveError(null);
    if (driveSyncStatus === 'error') setDriveSyncStatus('idle');
    showToast('Pending sync cancelled');
  }, [persistPendingSync, driveSyncStatus, showToast]);

  const prevOnlineForSyncRef = useRef(isOnline);
  useEffect(() => {
    const wasOnline = prevOnlineForSyncRef.current;
    prevOnlineForSyncRef.current = isOnline;
    if (!wasOnline && isOnline && pendingSyncRef.current && driveConnected) {
      void handlePushDrive(pendingSyncRef.current.targetLibraryId || null);
    }
  }, [isOnline, driveConnected, handlePushDrive]);

  const handlePullDrive = useCallback(async () => {
    if (!isOnline) {
      setDriveSyncStatus('error');
      setDriveError('You are offline. Connect to the internet to load from Google Drive.');
      return;
    }
    setDriveSyncing(true);
    setDriveSyncStatus('syncing');
    setDriveError(null);
    try {
      let token = getCachedDriveToken();
      if (!token) {
        const authRes = await signInForDriveSync({ loginHint: driveUserEmail || undefined });
        token = authRes.accessToken;
        const email = authRes.email || driveUserEmail;
        setDriveConnected(true);
        setDriveUserEmail(email);
        if (email) {
          try {
            localStorage.setItem(STORAGE_KEYS.driveUserEmail, email);
          } catch {
            // ignore
          }
        }
      }
      const pulled = await pullFromGoogleDrive(token, driveFileId);
      if (!pulled || !pulled.envelope || !Array.isArray(pulled.envelope.libraries) || !pulled.envelope.recordsByLibrary) {
        setDriveSyncStatus('idle');
        showToast(`No ${SYNC_FILE_NAME} file found in your Google Drive yet.`);
        return;
      }
      // Always save a local safety backup before replacing local workspace
      const localLibs = librariesRef.current;
      const localRecs = recordsByLibraryRef.current;
      const localCharts = savedChartsRef.current;
      const payload = JSON.stringify({
        libraries: localLibs,
        recordsByLibrary: localRecs,
        savedCharts: localCharts,
      });
      const totalRecs = Object.values(localRecs).reduce((s, arr) => s + arr.length, 0);
      const safety: WorkspaceBackup = {
        id: uid('bkp'),
        label: 'Pre-Drive-load safety backup',
        createdAt: new Date().toISOString(),
        checksum: computeChecksum(payload),
        libraryCount: localLibs.length,
        recordCount: totalRecs,
        payload,
      };
      setBackups((prev) => [safety, ...prev].slice(0, 15));

      const remoteLibs = pulled.envelope.libraries as LibraryDef[];
      const remoteRecs = pulled.envelope.recordsByLibrary as Record<string, RecordRow[]>;
      const remoteCharts = (pulled.envelope.savedCharts as SavedChartDef[]) || [];
      const remoteWorkflows = Array.isArray(pulled.envelope.workflows)
        ? (pulled.envelope.workflows as FlowWorkflow[])
        : null;
      librariesRef.current = remoteLibs;
      recordsByLibraryRef.current = remoteRecs;
      savedChartsRef.current = remoteCharts;
      setLibraries(remoteLibs);
      setRecordsByLibrary(remoteRecs);
      setSavedCharts(remoteCharts);
      if (remoteWorkflows) {
        saveStoredWorkflows(remoteWorkflows);
      }
      if (Array.isArray(pulled.envelope.savedWorkbooks)) {
        saveWorkbooksList(pulled.envelope.savedWorkbooks as SavedWorkbook[]);
      }
      if (Array.isArray(pulled.envelope.savedDocs)) {
        saveDocsList(pulled.envelope.savedDocs as SavedDocument[]);
      }
      if (pulled.envelope.tombstones) {
        persistTombstones(normalizeTombstones(pulled.envelope.tombstones));
      }
      if (pulled.envelope.filesFolderId) {
        persistDriveFilesFolderId(pulled.envelope.filesFolderId);
      }
      if (pulled.envelope.fileManifest) {
        persistDriveFileManifest(pulled.envelope.fileManifest);
      }
      setActiveLibraryId(null);
      setActivePage('home');
      setDrawerState(null);

      const stamp = pulled.modifiedTime || pulled.envelope.updatedAt || new Date().toISOString();
      setDriveFileId(pulled.fileId);
      setDriveLastSynced(stamp);
      setDriveSyncStatus('synced');
      persistDriveMeta(pulled.fileId, stamp);
      showToast('Loaded workspace from your Google Drive');
      logActivity('backup', `Loaded ${SYNC_FILE_NAME} from Google Drive`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Load from Drive failed.';
      if (/popup-closed-by-user/i.test(msg)) {
        setDriveSyncStatus('idle');
      } else if (msg === 'AUTH_EXPIRED') {
        setDriveConnected(false);
        setDriveSyncStatus('expired');
        setDriveError('Google Drive session expired. Click Reconnect to authorize again.');
      } else {
        setDriveSyncStatus('error');
        setDriveError(msg);
        showToast(msg);
        void runMatchingFlowWorkflows(
          { eventType: 'sync_failed', value: msg, userEmail: fbUserRef.current?.email || undefined },
          liveFlowCallbacksRef.current
        );
      }
    } finally {
      setDriveSyncing(false);
    }
  }, [isOnline, driveUserEmail, driveFileId, persistTombstones, logActivity, showToast]);

  const handleConnectDrive = useCallback(
    async (options?: { forceSelectAccount?: boolean }) => {
      setDriveSyncing(true);
      setDriveSyncStatus('syncing');
      setDriveError(null);
      try {
        const { email, accessToken } = await signInForDriveSync({
          loginHint: options?.forceSelectAccount ? undefined : driveUserEmail || undefined,
          forceSelectAccount: options?.forceSelectAccount,
        });
        setDriveConnected(true);
        setDriveUserEmail(email);
        try {
          localStorage.setItem(STORAGE_KEYS.driveEnabled, 'true');
          if (email) localStorage.setItem(STORAGE_KEYS.driveUserEmail, email);
        } catch {
          // ignore
        }

        // If switching accounts, don't reuse the previous account's file ID
        const knownFileId =
          options?.forceSelectAccount && email && driveUserEmail && email !== driveUserEmail
            ? null
            : driveFileId;

        // Always perform a true two-way merge on connect so newly created local libraries are NEVER overwritten.
        await mergeAndPushWorkspace(accessToken, {
          email,
          knownFileId,
          isConnect: true,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not connect Google Drive.';
        if (/popup-closed-by-user/i.test(msg)) {
          setDriveSyncStatus('idle');
        } else if (msg === 'AUTH_EXPIRED') {
          setDriveConnected(false);
          setDriveSyncStatus('expired');
          setDriveError('Google Drive authorization expired. Please connect again.');
        } else {
          setDriveSyncStatus('error');
          setDriveError(msg);
          void runMatchingFlowWorkflows(
            { eventType: 'sync_failed', value: msg, userEmail: fbUserRef.current?.email || undefined },
            liveFlowCallbacksRef.current
          );
        }
      } finally {
        setDriveSyncing(false);
      }
    },
    [driveUserEmail, driveFileId, mergeAndPushWorkspace]
  );

  const handleSwitchDriveAccount = useCallback(async () => {
    await handleConnectDrive({ forceSelectAccount: true });
  }, [handleConnectDrive]);

  const handleDisconnectDrive = useCallback(async () => {
    try {
      await disconnectDriveSync();
    } finally {
      setDriveConnected(false);
      setDriveUserEmail(null);
      setDriveFileId(null);
      persistDriveFilesFolderId(null);
      persistDriveFileManifest({});
      setDriveSyncStatus('idle');
      setDriveError(null);
      persistDriveMeta(null, null, null);
      try {
        localStorage.removeItem(STORAGE_KEYS.driveEnabled);
      } catch {
        // ignore
      }
      showToast('Disconnected Google Drive');
    }
  }, [showToast]);

  const handleLibraryManualSync = useCallback(() => {
    const hasSavedAccount = Boolean(driveUserEmail);
    if (!driveConnected && !hasSavedAccount) {
      openSyncSettings();
      showToast(
        driveSyncStatus === 'expired'
          ? 'Reconnect Google Drive to sync'
          : 'Connect your Google Drive to sync manually'
      );
      return;
    }
    void handlePushDrive(activeLibraryId);
  }, [driveConnected, driveUserEmail, driveSyncStatus, activeLibraryId, openSyncSettings, handlePushDrive, showToast]);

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
    const lib = effectiveLibraries.find((l) => l.id === libraryId);
    if (!lib) return;
    if (drawerState) {
      const prevLib = effectiveLibraries.find((l) => l.id === drawerState.libraryId);
      setDrawerHistory((h) => [
        ...h,
        {
          ...drawerState,
          label: prevLib?.singularName || prevLib?.name || 'Back',
        },
      ]);
    }
    setActiveLibraryId(lib.id);
    setActiveView(lib.defaultView || 'table');
    setActivePage('library');
    setDrawerState({ libraryId, recordId, isNew: false });
  };

  /* ---- Record CRUD ---- */

  const handleSaveRecord = async (
    libraryId: string,
    draft: Record<string, CellValue>,
    isNew: boolean,
    existingId?: string,
    saveOptions?: { keepOpen?: boolean }
  ): Promise<{ ok: boolean; error?: string; recordId?: string }> => {
    // Route directly to Firestore when saving to an invited shared library
    const invitedEntry =
      activeSharedEntry && libraryId === activeSharedEntry.libraryId
        ? activeSharedEntry
        : sharedIndexEntries.find((e) => e.libraryId === libraryId) || null;
    if (invitedEntry) {
      if (!fbUser) {
        return { ok: false, error: 'Please sign in with Google to save changes.' };
      }
      if (isNew && !invitedEntry.canAdd) {
        showToast('You do not have permission to add records.');
        return { ok: false, error: 'Missing Add permission.' };
      }
      if (!isNew && !invitedEntry.canEdit) {
        showToast('You do not have permission to edit records.');
        return { ok: false, error: 'Missing Edit permission.' };
      }
      const attResult = await persistRecordAttachments(draft as Record<string, unknown>);
      if (!attResult.ok) {
        setPersistenceError(attResult.error);
        showToast('Save failed — attachment could not be stored');
        return { ok: false, error: attResult.error };
      }
      const cleanDraft = attResult.draft as Record<string, CellValue>;
      for (const k of Object.keys(cleanDraft)) {
        const val = cleanDraft[k];
        if (isMediaAsset(val)) {
          cleanDraft[k] = { ...val, sharedLibraryId: libraryId };
        }
      }
      const now = new Date().toISOString();
      const targetRows = sharedRecordsMap[libraryId] || [];
      const existingSharedRow = existingId
        ? targetRows.find((r) => r.__id === existingId)
        : undefined;
      if (
        !isNew &&
        existingId &&
        existingSharedRow &&
        typeof navigator !== 'undefined' &&
        navigator.onLine !== false
      ) {
        const openKey = `${libraryId}::${existingId}`;
        const openedTs =
          openedRecordUpdatedAtRef.current.key === openKey
            ? openedRecordUpdatedAtRef.current.updatedAt
            : null;
        if (
          openedTs &&
          existingSharedRow.__updatedAt &&
          existingSharedRow.__updatedAt > openedTs
        ) {
          const differs = Object.keys(cleanDraft).some(
            (k) =>
              !k.startsWith('__') &&
              JSON.stringify(cleanDraft[k]) !== JSON.stringify(existingSharedRow[k])
          );
          if (differs) {
            const localCandidate: RecordRow = {
              ...existingSharedRow,
              ...cleanDraft,
              __updatedAt: now,
            };
            const libDef =
              activeSharedLibraryDef?.id === libraryId
                ? activeSharedLibraryDef
                : librariesRef.current.find((l) => l.id === libraryId);
            const conflict: SyncConflictItem = {
              id: uid('cnf'),
              libraryId,
              libraryName: libDef?.name || invitedEntry.libraryName || 'Shared Library',
              recordId: existingId,
              title: libDef
                ? summarizeRecordTitle(libDef, existingSharedRow)
                : existingId,
              detectedAt: now,
              localRow: localCandidate,
              remoteRow: existingSharedRow,
              isShared: true,
            };
            setSyncConflicts((prev) => [
              conflict,
              ...prev.filter((c) => !(c.libraryId === libraryId && c.recordId === existingId)),
            ]);
            setConflictsOpen(true);
            setDrawerState(null);
            showToast('Sync conflict detected — choose which values to keep');
            return { ok: false, error: 'Sync conflict detected. Please resolve it in the conflict picker.' };
          }
        }
      }
      const row: RecordRow =
        isNew || !existingId
          ? {
              __id: uid('rec'),
              __createdAt: now,
              __updatedAt: now,
              ...cleanDraft,
            }
          : {
              ...(existingSharedRow || { __id: existingId, __createdAt: now }),
              ...cleanDraft,
              __updatedAt: now,
            };

      const updateLocalSharedCache = () => {
        setSharedRecordsMap((prev) => {
          const cur = prev[libraryId] || [];
          const nextRows =
            isNew || !existingId
              ? [row, ...cur]
              : cur.map((r) => (r.__id === row.__id ? row : r));
          const next = { ...prev, [libraryId]: nextRows };
          saveLocalJson(STORAGE_KEYS.sharedRecordsMap, next);
          return next;
        });
      };

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        updateLocalSharedCache();
        if (isNew || !existingId) {
          void createSharedRecord(fbUser, libraryId, invitedEntry.ownerUid, row).catch(() => {});
        } else {
          void updateSharedRecord(fbUser, libraryId, row).catch(() => {});
        }
        if (!saveOptions?.keepOpen) setDrawerState(null);
        showToast(isNew ? 'Queued offline — will sync when online' : 'Update queued offline');
        return { ok: true, recordId: row.__id };
      }

      try {
        if (isNew || !existingId) {
          await createSharedRecord(fbUser, libraryId, invitedEntry.ownerUid, row);
        } else {
          await updateSharedRecord(fbUser, libraryId, row);
        }
        updateLocalSharedCache();
        if (!isNew && existingId && existingSharedRow) {
          recordRevisionEntry(libraryId, existingId, existingSharedRow, row, 'update');
        }
        if (!saveOptions?.keepOpen) setDrawerState(null);
        showToast(isNew ? 'Shared record added' : 'Shared record updated');
        return { ok: true, recordId: row.__id };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to save shared record.';
        showToast('Save failed — check your permissions');
        return { ok: false, error: msg };
      }
    }

    // 1. Write all attachment binaries to IndexedDB attachments_store FIRST and verify completion.
    const attResult = await persistRecordAttachments(draft as Record<string, unknown>);
    if (!attResult.ok) {
      setPersistenceError(attResult.error);
      showToast('Save failed — attachment could not be stored');
      return { ok: false, error: attResult.error };
    }
    const cleanDraft = attResult.draft as Record<string, CellValue>;

    // 2. Build next records snapshot synchronously against the latest ref.
    const now = new Date().toISOString();
    const prevRecords = recordsByLibraryRef.current;
    const current = prevRecords[libraryId] || [];
    const prevRow = !isNew && existingId ? current.find((r) => r.__id === existingId) || null : null;
    const savedRow: RecordRow =
      isNew || !existingId
        ? ({
            __id: uid('rec'),
            __createdAt: now,
            __updatedAt: now,
            ...cleanDraft,
          } as RecordRow)
        : ({
            ...(prevRow || { __id: existingId, __createdAt: now }),
            ...cleanDraft,
            __updatedAt: now,
          } as RecordRow);

    const nextRecordsByLibrary: Record<string, RecordRow[]> = { ...prevRecords };
    const touchedChildSyncs: Array<{ childLibId: string; row: RecordRow; isNewChild: boolean }> = [];
    const deletedChildSyncs: Array<{ childLibId: string; rowId: string }> = [];

    // 2b. Sync any subform fields into their linked child library records
    const parentLib = librariesRef.current.find((l) => l.id === libraryId);
    if (parentLib) {
      const subformFields = parentLib.fields.filter(
        (f) => f.type === 'subform' && f.options?.subformLibraryId && f.options.subformLibraryId !== libraryId
      );
      for (const sf of subformFields) {
        const childLibId = sf.options!.subformLibraryId!;
        const childLib = librariesRef.current.find((l) => l.id === childLibId);
        if (!childLib) continue;

        const parsedEntries = parseSubformEntries(savedRow[sf.key]);
        const backRelField = childLib.fields.find(
          (f) => f.type === 'relation' && f.options?.targetLibraryId === libraryId
        );

        const existingChildRows = nextRecordsByLibrary[childLibId]
          ? [...nextRecordsByLibrary[childLibId]]
          : [];
        const activeChildIds = new Set<string>();
        const normalizedEntries: Array<Record<string, string>> = [];
        const newChildRows: RecordRow[] = [];

        for (const entry of parsedEntries) {
          const childId = entry.__rowId && entry.__rowId.trim() ? entry.__rowId.trim() : uid('sf');
          const normEntry: Record<string, string> = { ...entry, __rowId: childId };
          normalizedEntries.push(normEntry);

          // Skip completely blank entries so empty single-entry forms don't clutter child table
          const hasUserData = Object.entries(normEntry).some(
            ([k, v]) => k !== '__rowId' && String(v ?? '').trim() !== '' && String(v ?? '') !== '0'
          );
          const existingIdx = existingChildRows.findIndex((r) => r.__id === childId);
          if (!hasUserData && existingIdx === -1) {
            continue;
          }

          activeChildIds.add(childId);
          const entryValues: Record<string, CellValue> = {};
          for (const [k, v] of Object.entries(normEntry)) {
            if (k === '__rowId') continue;
            entryValues[k] = v;
          }
          if (backRelField) {
            entryValues[backRelField.key] = savedRow.__id;
          }

          if (existingIdx >= 0) {
            const updatedChild: RecordRow = {
              ...existingChildRows[existingIdx],
              ...entryValues,
              __updatedAt: now,
              __parentLibraryId: libraryId,
              __parentRecordId: savedRow.__id,
              __subformFieldKey: sf.key,
            };
            existingChildRows[existingIdx] = updatedChild;
            touchedChildSyncs.push({ childLibId, row: updatedChild, isNewChild: false });
          } else {
            const createdChild: RecordRow = {
              __id: childId,
              __createdAt: now,
              __updatedAt: now,
              __parentLibraryId: libraryId,
              __parentRecordId: savedRow.__id,
              __subformFieldKey: sf.key,
              ...entryValues,
            };
            newChildRows.push(createdChild);
            touchedChildSyncs.push({ childLibId, row: createdChild, isNewChild: true });
          }
        }

        // Remove child records that were previously created by this exact parent subform and removed
        const keptExisting = existingChildRows.filter((r) => {
          const isOwnedHere =
            r.__parentLibraryId === libraryId &&
            r.__parentRecordId === savedRow.__id &&
            r.__subformFieldKey === sf.key;
          if (isOwnedHere && !activeChildIds.has(r.__id)) {
            deletedChildSyncs.push({ childLibId, rowId: r.__id });
            return false;
          }
          return true;
        });

        nextRecordsByLibrary[childLibId] = [...newChildRows, ...keptExisting];
        if (parsedEntries.length > 0) {
          savedRow[sf.key] = JSON.stringify(normalizedEntries);
        }
      }
    }

    const nextRows =
      isNew || !existingId
        ? [savedRow, ...current]
        : current.map((r) => (r.__id === existingId ? savedRow : r));
    nextRecordsByLibrary[libraryId] = nextRows;

    // 3. Commit the full snapshot to IndexedDB BEFORE reporting success or closing the drawer.
    if (!idbLoadFailedRef.current) {
      const snapRes = await saveSnapshotToIdbDetailed({
        libraries: librariesRef.current,
        recordsByLibrary: nextRecordsByLibrary,
        savedCharts: savedChartsRef.current,
        backups: backupsRef.current,
        activity: activityRef.current,
      });
      if (!snapRes.ok) {
        const msg = snapRes.error || 'Could not save record to IndexedDB.';
        setPersistenceError(msg);
        showToast('Save failed — please try again');
        return { ok: false, error: msg };
      }
    }

    // 4. Both attachment blobs and record metadata are safely persisted!
    recordsByLibraryRef.current = nextRecordsByLibrary;
    setRecordsByLibrary(nextRecordsByLibrary);
    stampLocalCacheNow({ recs: nextRecordsByLibrary });
    snapshotDirtyRef.current = false;
    if (!isNew && existingId && prevRow) {
      recordRevisionEntry(libraryId, existingId, prevRow, savedRow, 'update');
    }
    setPersistenceError(null);
    if (!saveOptions?.keepOpen) setDrawerState(null);
    showToast(isNew ? 'Record & attachments saved' : 'Record saved');

    // Mirror to Firestore if this owned library is shared
    if (fbUser && ownedSharedIds.has(toSafeFirestoreId(libraryId))) {
      void (isNew || !existingId
        ? createSharedRecord(fbUser, libraryId, fbUser.uid, savedRow)
        : updateSharedRecord(fbUser, libraryId, savedRow)
      ).catch(() => {});
    }
    if (fbUser) {
      for (const item of touchedChildSyncs) {
        if (ownedSharedIds.has(toSafeFirestoreId(item.childLibId))) {
          void (item.isNewChild
            ? createSharedRecord(fbUser, item.childLibId, fbUser.uid, item.row)
            : updateSharedRecord(fbUser, item.childLibId, item.row)
          ).catch(() => {});
        }
      }
      for (const del of deletedChildSyncs) {
        if (ownedSharedIds.has(toSafeFirestoreId(del.childLibId))) {
          void deleteSharedRecord(del.childLibId, del.rowId).catch(() => {});
        }
      }
    }

    const changedKeys =
      isNew || !existingId
        ? Object.keys(cleanDraft)
        : Object.keys(cleanDraft).filter(
            (k) => JSON.stringify(prevRow?.[k]) !== JSON.stringify(savedRow[k])
          );
    fireAutomationEvent({
      trigger: isNew || !existingId ? 'record_created' : 'record_updated',
      libraryId,
      record: savedRow,
      prevRecord: prevRow,
      changedKeys,
    });

    return { ok: true, recordId: savedRow.__id };
  };

  const handleUpdateRecordField = (
    libraryId: string,
    rowId: string,
    fieldKey: string,
    value: CellValue
  ) => {
    // Route directly to Firestore for shared libraries
    if (activeSharedEntry && libraryId === activeSharedEntry.libraryId) {
      if (!fbUser || !activeSharedEntry.canEdit) {
        showToast('You do not have permission to edit records.');
        return;
      }
      const existingRow = sharedLibRecords.find((r) => r.__id === rowId);
      if (!existingRow) return;
      const pushFieldUpdate = async () => {
        let finalVal = value;
        if (isMediaAsset(value)) {
          const attRes = await persistRecordAttachments({ [fieldKey]: value } as Record<string, unknown>);
          if (!attRes.ok) {
            showToast('Could not save attachment');
            return;
          }
          const cleaned = (attRes.draft as Record<string, CellValue>)[fieldKey];
          finalVal = isMediaAsset(cleaned) ? { ...cleaned, sharedLibraryId: libraryId } : cleaned;
        }
        const updatedRow: RecordRow = {
          ...existingRow,
          [fieldKey]: finalVal,
          __updatedAt: new Date().toISOString(),
        };
        await updateSharedRecord(fbUser, libraryId, updatedRow);
      };
      void pushFieldUpdate().catch(() => {
        showToast('Could not update shared record.');
      });
      return;
    }

    const now = new Date().toISOString();
    const applyUpdate = (val: CellValue) => {
      const existingRow = (recordsByLibraryRef.current[libraryId] || []).find((r) => r.__id === rowId);
      const nextRow: RecordRow | null = existingRow
        ? { ...existingRow, [fieldKey]: val, __updatedAt: now }
        : null;
      const nextRecs: Record<string, RecordRow[]> = {
        ...recordsByLibraryRef.current,
        [libraryId]: (recordsByLibraryRef.current[libraryId] || []).map((r) =>
          r.__id === rowId ? { ...r, [fieldKey]: val, __updatedAt: now } : r
        ),
      };
      recordsByLibraryRef.current = nextRecs;
      setRecordsByLibrary(nextRecs);
      snapshotDirtyRef.current = true;
      stampLocalCacheNow({ recs: nextRecs });
      void flushSnapshotNow();
      if (nextRow && existingRow) {
        recordRevisionEntry(libraryId, rowId, existingRow, nextRow, 'update');
      }
      if (nextRow && fbUser && ownedSharedIds.has(toSafeFirestoreId(libraryId))) {
        void updateSharedRecord(fbUser, libraryId, nextRow).catch(() => {});
      }
      if (nextRow) {
        fireAutomationEvent({
          trigger: 'record_updated',
          libraryId,
          record: nextRow,
          prevRecord: existingRow || null,
          changedKeys: [fieldKey],
        });
      }
    };
    if (isMediaAsset(value)) {
      void persistRecordAttachments({ [fieldKey]: value } as Record<string, unknown>).then((res) => {
        if (!res.ok) {
          setPersistenceError(res.error);
          showToast('Could not save attachment');
          return;
        }
        applyUpdate((res.draft as Record<string, CellValue>)[fieldKey]);
      });
      return;
    }
    applyUpdate(value);
  };

  const handleBulkUpdateField = useCallback(
    (libraryId: string, recordIds: string[], fieldKey: string, value: CellValue) => {
      if (recordIds.length === 0) return;
      const idSet = new Set(recordIds);
      const now = new Date().toISOString();

      if (activeSharedEntry && libraryId === activeSharedEntry.libraryId) {
        if (!fbUser || !activeSharedEntry.canEdit) {
          showToast('You do not have permission to edit records in this shared library.');
          return;
        }
        const rows = sharedLibRecords.filter((r) => idSet.has(r.__id));
        rows.forEach((row) => {
          void updateSharedRecord(fbUser, libraryId, {
            ...row,
            [fieldKey]: value,
            __updatedAt: now,
          }).catch(() => {});
        });
        return;
      }

      const existingRows = (recordsByLibraryRef.current[libraryId] || []).filter((r) =>
        idSet.has(r.__id)
      );
      const nextRecs: Record<string, RecordRow[]> = {
        ...recordsByLibraryRef.current,
        [libraryId]: (recordsByLibraryRef.current[libraryId] || []).map((r) =>
          idSet.has(r.__id) ? { ...r, [fieldKey]: value, __updatedAt: now } : r
        ),
      };
      recordsByLibraryRef.current = nextRecs;
      setRecordsByLibrary(nextRecs);
      snapshotDirtyRef.current = true;
      stampLocalCacheNow({ recs: nextRecs });
      void flushSnapshotNow();
      if (fbUser && ownedSharedIds.has(toSafeFirestoreId(libraryId))) {
        existingRows.forEach((row) => {
          void updateSharedRecord(fbUser, libraryId, {
            ...row,
            [fieldKey]: value,
            __updatedAt: now,
          }).catch(() => {});
        });
      }
    },
    [activeSharedEntry, fbUser, sharedLibRecords, ownedSharedIds, showToast, stampLocalCacheNow, flushSnapshotNow]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName || '';
      const isTyping =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable);
      const inExcel = activeView === 'excel' && activePage === 'library';
      const key = e.key.toLowerCase();

      if (key === 'k') {
        e.preventDefault();
        setQuickJumpOpen((open) => !open);
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        handleNavigate('assistant');
        return;
      }
      if (e.shiftKey && key === 'e') {
        if (activeLibraryId) {
          e.preventDefault();
          setActivePage('library');
          setActiveView('excel');
        }
        return;
      }
      if (e.shiftKey && key === 'a') {
        e.preventDefault();
        setSettingsInitialTab('automations');
        setSettingsKey((k) => k + 1);
        handleNavigate('settings');
        return;
      }
      if (e.shiftKey && key === 'r') {
        if (activeLibraryId) {
          e.preventDefault();
          setActivePage('library');
          setActiveView('reports');
        }
        return;
      }
      if (isTyping || inExcel) return;
      if (key === 'b' && !e.shiftKey) {
        e.preventDefault();
        window.dispatchEvent(new Event('fb:toggle-sidebar'));
        return;
      }
      if (key === 'n' && !e.shiftKey) {
        if (activeLibraryId) {
          e.preventDefault();
          setDrawerHistory([]);
          setDrawerState({ libraryId: activeLibraryId, recordId: null, isNew: true });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeLibraryId, activePage, activeView]); // eslint-disable-line react-hooks/exhaustive-deps

  const workspaceReminders = useMemo(
    () => computeWorkspaceReminders(libraries, recordsByLibrary),
    [libraries, recordsByLibrary]
  );
  const overdueReminderCount = useMemo(
    () => workspaceReminders.filter((r) => r.bucket === 'overdue').length,
    [workspaceReminders]
  );

  const handleDeleteRecord = (libraryId: string, recordId: string) => {
    if (activeSharedEntry && libraryId === activeSharedEntry.libraryId) {
      if (!fbUser || !activeSharedEntry.canDelete) {
        showToast('You do not have permission to delete records.');
        return;
      }
      void deleteSharedRecord(libraryId, recordId)
        .then(() => {
          setDrawerState(null);
          showToast('Shared record deleted');
        })
        .catch(() => showToast('Could not delete shared record.'));
      return;
    }

    const now = new Date().toISOString();
    const nextRecTombstones = {
      ...driveTombstones.records,
      [makeRecordTombstoneKey(libraryId, recordId)]: now,
    };
    const deletedChildSyncs: Array<{ childLibId: string; rowId: string }> = [];
    const deletedChildIdMap: Record<string, Set<string>> = {};
    const parentLib = libraries.find((l) => l.id === libraryId);
    const snapshot = recordsByLibraryRef.current;
    const prevParentRow = (snapshot[libraryId] || []).find((r) => r.__id === recordId);

    if (parentLib) {
      parentLib.fields.forEach((sf) => {
        if (sf.type !== 'subform' || !sf.options?.subformLibraryId) return;
        if (sf.options.subformOnDelete !== 'delete') return;
        const childLibId = sf.options.subformLibraryId;
        const entryIds = new Set(
          parseSubformEntries(prevParentRow?.[sf.key]).map((e) => e.__rowId).filter(Boolean)
        );
        (snapshot[childLibId] || []).forEach((r) => {
          const belongs =
            (r.__parentLibraryId === libraryId && r.__parentRecordId === recordId && r.__subformFieldKey === sf.key) ||
            entryIds.has(r.__id);
          if (belongs) {
            if (!deletedChildIdMap[childLibId]) deletedChildIdMap[childLibId] = new Set();
            deletedChildIdMap[childLibId].add(r.__id);
            nextRecTombstones[makeRecordTombstoneKey(childLibId, r.__id)] = now;
            deletedChildSyncs.push({ childLibId, rowId: r.__id });
          }
        });
      });
    }

    const nextDeletedRecs: Record<string, RecordRow[]> = {
      ...recordsByLibraryRef.current,
      [libraryId]: (recordsByLibraryRef.current[libraryId] || []).filter((r) => r.__id !== recordId),
    };
    Object.entries(deletedChildIdMap).forEach(([childLibId, ids]) => {
      nextDeletedRecs[childLibId] = (nextDeletedRecs[childLibId] || []).filter((r) => !ids.has(r.__id));
    });
    // Enforce SET NULL / CASCADE on child relation fields
    librariesRef.current.forEach((otherLib) => {
      otherLib.fields.forEach((f) => {
        if (f.type === 'relation' && f.options?.targetLibraryId === libraryId) {
          const rows = nextDeletedRecs[otherLib.id] || [];
          if (f.options.onDelete === 'CASCADE') {
            rows.forEach((r) => {
              if (String(r[f.key] ?? '') === recordId) {
                nextRecTombstones[makeRecordTombstoneKey(otherLib.id, r.__id)] = now;
              }
            });
            nextDeletedRecs[otherLib.id] = rows.filter((r) => String(r[f.key] ?? '') !== recordId);
          } else if (f.options.onDelete === 'SET NULL' || !f.options.onDelete) {
            nextDeletedRecs[otherLib.id] = rows.map((r) =>
              String(r[f.key] ?? '') === recordId ? { ...r, [f.key]: '', __updatedAt: now } : r
            );
          }
        }
      });
    });
    recordsByLibraryRef.current = nextDeletedRecs;
    setRecordsByLibrary(nextDeletedRecs);
    persistTombstones({ ...driveTombstones, records: nextRecTombstones });
    snapshotDirtyRef.current = true;
    stampLocalCacheNow({ recs: nextDeletedRecs });
    void flushSnapshotNow();
    if (fbUser && ownedSharedIds.has(toSafeFirestoreId(libraryId))) {
      void deleteSharedRecord(libraryId, recordId).catch(() => {});
    }
    if (fbUser) {
      deletedChildSyncs.forEach((del) => {
        if (ownedSharedIds.has(toSafeFirestoreId(del.childLibId))) {
          void deleteSharedRecord(del.childLibId, del.rowId).catch(() => {});
        }
      });
    }
    if (parentLib && prevParentRow) {
      const binEntry: RecycleBinItem = {
        id: uid('bin'),
        kind: 'record',
        deletedAt: now,
        libraryId,
        libraryName: parentLib.name,
        title: summarizeRecordTitle(parentLib, prevParentRow),
        record: prevParentRow,
      };
      setRecycleBin((prev) => [binEntry, ...prev].slice(0, 100));
    }
    setFavorites((prev) => prev.filter((f) => !(f.libraryId === libraryId && f.recordId === recordId)));
    if (prevParentRow) {
      fireAutomationEvent({
        trigger: 'record_deleted',
        libraryId,
        record: prevParentRow,
        prevRecord: prevParentRow,
      });
    }
    setDrawerState(null);
    showToast('Moved record to Recycle Bin');
  };

  const handleBulkDelete = (libraryId: string, recordIds: string[]) => {
    if (recordIds.length === 0) return;
    if (activeSharedEntry && libraryId === activeSharedEntry.libraryId) {
      if (!fbUser || !activeSharedEntry.canDelete) {
        showToast('You do not have permission to delete records.');
        return;
      }
      Promise.all(recordIds.map((rid) => deleteSharedRecord(libraryId, rid)))
        .then(() => showToast(`Deleted ${recordIds.length} shared record${recordIds.length === 1 ? '' : 's'}`))
        .catch(() => showToast('Some shared records could not be deleted.'));
      return;
    }

    const now = new Date().toISOString();
    const idSet = new Set(recordIds);
    const nextRecTombstones = { ...driveTombstones.records };
    recordIds.forEach((rid) => {
      nextRecTombstones[makeRecordTombstoneKey(libraryId, rid)] = now;
    });
    const deletedChildSyncs: Array<{ childLibId: string; rowId: string }> = [];
    const deletedChildIdMap: Record<string, Set<string>> = {};
    const parentLib = libraries.find((l) => l.id === libraryId);
    const snapshot = recordsByLibraryRef.current;
    const prevParentRows = (snapshot[libraryId] || []).filter((r) => idSet.has(r.__id));

    if (parentLib) {
      parentLib.fields.forEach((sf) => {
        if (sf.type !== 'subform' || !sf.options?.subformLibraryId) return;
        if (sf.options.subformOnDelete !== 'delete') return;
        const childLibId = sf.options.subformLibraryId;
        const entryIds = new Set<string>();
        prevParentRows.forEach((pr) => {
          parseSubformEntries(pr[sf.key]).forEach((e) => {
            if (e.__rowId) entryIds.add(e.__rowId);
          });
        });
        (snapshot[childLibId] || []).forEach((r) => {
          const belongs =
            (r.__parentLibraryId === libraryId &&
              typeof r.__parentRecordId === 'string' &&
              idSet.has(r.__parentRecordId) &&
              r.__subformFieldKey === sf.key) ||
            entryIds.has(r.__id);
          if (belongs) {
            if (!deletedChildIdMap[childLibId]) deletedChildIdMap[childLibId] = new Set();
            deletedChildIdMap[childLibId].add(r.__id);
            nextRecTombstones[makeRecordTombstoneKey(childLibId, r.__id)] = now;
            deletedChildSyncs.push({ childLibId, rowId: r.__id });
          }
        });
      });
    }

    setRecordsByLibrary((prev) => {
      const next: Record<string, RecordRow[]> = {
        ...prev,
        [libraryId]: (prev[libraryId] || []).filter((r) => !idSet.has(r.__id)),
      };
      Object.entries(deletedChildIdMap).forEach(([childLibId, ids]) => {
        next[childLibId] = (next[childLibId] || []).filter((r) => !ids.has(r.__id));
      });
      libraries.forEach((otherLib) => {
        otherLib.fields.forEach((f) => {
          if (f.type === 'relation' && f.options?.targetLibraryId === libraryId) {
            const rows = next[otherLib.id] || [];
            if (f.options.onDelete === 'CASCADE') {
              rows.forEach((r) => {
                if (idSet.has(String(r[f.key] ?? ''))) {
                  nextRecTombstones[makeRecordTombstoneKey(otherLib.id, r.__id)] = now;
                }
              });
              next[otherLib.id] = rows.filter((r) => !idSet.has(String(r[f.key] ?? '')));
            } else if (f.options.onDelete === 'SET NULL' || !f.options.onDelete) {
              next[otherLib.id] = rows.map((r) =>
                idSet.has(String(r[f.key] ?? '')) ? { ...r, [f.key]: '', __updatedAt: now } : r
              );
            }
          }
        });
      });
      return next;
    });
    persistTombstones({ ...driveTombstones, records: nextRecTombstones });
    if (fbUser && ownedSharedIds.has(toSafeFirestoreId(libraryId))) {
      recordIds.forEach((rid) => void deleteSharedRecord(libraryId, rid).catch(() => {}));
    }
    if (fbUser) {
      deletedChildSyncs.forEach((del) => {
        if (ownedSharedIds.has(toSafeFirestoreId(del.childLibId))) {
          void deleteSharedRecord(del.childLibId, del.rowId).catch(() => {});
        }
      });
    }
    if (parentLib && prevParentRows.length > 0) {
      const binItems: RecycleBinItem[] = prevParentRows.map((row) => ({
        id: uid('bin'),
        kind: 'record',
        deletedAt: now,
        libraryId,
        libraryName: parentLib.name,
        title: summarizeRecordTitle(parentLib, row),
        record: row,
      }));
      setRecycleBin((prev) => [...binItems, ...prev].slice(0, 100));
    }
    setFavorites((prev) => prev.filter((f) => !(f.libraryId === libraryId && idSet.has(f.recordId))));
    if (drawerState && drawerState.libraryId === libraryId && drawerState.recordId && idSet.has(drawerState.recordId)) {
      setDrawerState(null);
    }
    showToast(`Deleted ${recordIds.length} record${recordIds.length === 1 ? '' : 's'}`);
    const libName = libraries.find((l) => l.id === libraryId)?.name || 'library';
    logActivity('library', `Deleted ${recordIds.length} records from ${libName}`);
  };

  const handleBulkDuplicate = (libraryId: string, recordIds: string[]) => {
    if (recordIds.length === 0) return;
    const now = new Date().toISOString();
    const idSet = new Set(recordIds);
    if (activeSharedEntry && libraryId === activeSharedEntry.libraryId) {
      if (!fbUser || !activeSharedEntry.canAdd) {
        showToast('You do not have permission to add records.');
        return;
      }
      const clones: RecordRow[] = sharedLibRecords
        .filter((r) => idSet.has(r.__id))
        .map((r) => ({
          ...JSON.parse(JSON.stringify(r)),
          __id: uid('rec'),
          __createdAt: now,
          __updatedAt: now,
        }));
      Promise.all(clones.map((c) => createSharedRecord(fbUser, libraryId, activeSharedEntry.ownerUid, c)))
        .then(() => showToast(`Copied ${clones.length} shared record${clones.length === 1 ? '' : 's'}`))
        .catch(() => showToast('Could not copy shared records.'));
      return;
    }

    setRecordsByLibrary((prev) => {
      const current = prev[libraryId] || [];
      const clones: RecordRow[] = current
        .filter((r) => idSet.has(r.__id))
        .map((r) => ({
          ...JSON.parse(JSON.stringify(r)),
          __id: uid('rec'),
          __createdAt: now,
          __updatedAt: now,
        }));
      if (fbUser && ownedSharedIds.has(toSafeFirestoreId(libraryId))) {
        clones.forEach((c) => void createSharedRecord(fbUser, libraryId, fbUser.uid, c).catch(() => {}));
      }
      return { ...prev, [libraryId]: [...clones, ...current] };
    });
    showToast(`Copied ${recordIds.length} record${recordIds.length === 1 ? '' : 's'}`);
  };

  const handlePrintRecords = (library: LibraryDef, rows: RecordRow[], includeAttachments: boolean) => {
    if (!includeAttachments) {
      setPrintJob({ library, rows, includeAttachments: false });
      window.setTimeout(() => window.print(), 150);
      return;
    }
    void (async () => {
      let hydratedRows = rows;
      const missingCount = rows.reduce((count, row) => {
        Object.values(row).forEach((v) => {
          if (isMediaAsset(v) && (v.driveFileId || (v.id && driveFileManifestRef.current[v.id]?.driveFileId))) {
            count += 1;
          }
        });
        return count;
      }, 0);
      if (missingCount > 0) {
        showToast('Preparing attachments for PDF export…');
      }
      const sharedLibForPrint =
        activeSharedEntry && library.id === activeSharedEntry.libraryId
          ? activeSharedEntry.libraryId
          : ownedSharedIds.has(toSafeFirestoreId(library.id))
            ? toSafeFirestoreId(library.id)
            : undefined;
      hydratedRows = await Promise.all(
        rows.map(async (row) => {
          const nextRow: RecordRow = { ...row };
          for (const k of Object.keys(nextRow)) {
            const v = nextRow[k];
            if (!isMediaAsset(v)) continue;
            const res = await resolveOrDownloadAttachmentBlob(v, {
              manifest: driveFileManifestRef.current,
              interactiveAuth: false,
              sharedLibraryId: sharedLibForPrint,
            });
            if (res.ok && res.mime.startsWith('image/')) {
              const url = URL.createObjectURL(res.blob);
              nextRow[k] = { ...v, mime: res.mime, dataUrl: url };
            }
          }
          return nextRow;
        })
      );
      setPrintJob({ library, rows: hydratedRows, includeAttachments: true });
      window.setTimeout(() => window.print(), 250);
    })();
  };

  const handleDuplicateRecord = (libraryId: string, row: RecordRow) => {
    const now = new Date().toISOString();
    const clonedData = JSON.parse(JSON.stringify(row)) as RecordRow;
    const blobCopyJobs: Array<Promise<boolean>> = [];
    Object.keys(clonedData).forEach((k) => {
      const val = clonedData[k];
      if (isMediaAsset(val) && val.id) {
        const newAttId = `att_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
        blobCopyJobs.push(cloneAttachmentBlob(val.id, newAttId));
        clonedData[k] = {
          ...val,
          id: newAttId,
          driveFileId: undefined,
          driveFileName: undefined,
          driveFolderId: undefined,
        };
      }
    });
    const clone: RecordRow = {
      ...clonedData,
      __id: uid('rec'),
      __createdAt: now,
      __updatedAt: now,
    };
    const commitClone = () => {
      setRecordsByLibrary((prev) => ({
        ...prev,
        [libraryId]: [clone, ...(prev[libraryId] || [])],
      }));
      setDrawerState({ libraryId, recordId: clone.__id, isNew: false });
      showToast('Record duplicated');
    };
    if (blobCopyJobs.length > 0) {
      void Promise.all(blobCopyJobs).then(commitClone);
    } else {
      commitClone();
    }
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

  /* ---- Workflow Automations / Macros Engine & CRUD ---- */

  const buildAutomationCallbacks = useCallback((): AutomationCallbacks => {
    return {
      getLibraries: () => librariesRef.current,
      getAutomations: () => automationsRef.current,
      getRecords: (libId) => recordsByLibraryRef.current[libId] || [],
      getRecord: (libId, recId) =>
        (recordsByLibraryRef.current[libId] || []).find((r) => r.__id === recId),
      updateRecordField: (libId, recId, fieldKey, value) => {
        const now = new Date().toISOString();
        const prevRows = recordsByLibraryRef.current[libId] || [];
        const updatedRows = prevRows.map((r) =>
          r.__id === recId ? { ...r, [fieldKey]: value, __updatedAt: now } : r
        );
        recordsByLibraryRef.current = {
          ...recordsByLibraryRef.current,
          [libId]: updatedRows,
        };
        setRecordsByLibrary((prev) => ({
          ...prev,
          [libId]: (prev[libId] || []).map((r) =>
            r.__id === recId ? { ...r, [fieldKey]: value, __updatedAt: now } : r
          ),
        }));
      },
      createRecord: (libId, values) => {
        const now = new Date().toISOString();
        const newRow: RecordRow = {
          __id: uid('rec'),
          __createdAt: now,
          __updatedAt: now,
          ...values,
        };
        const prevRows = recordsByLibraryRef.current[libId] || [];
        recordsByLibraryRef.current = {
          ...recordsByLibraryRef.current,
          [libId]: [newRow, ...prevRows],
        };
        setRecordsByLibrary((prev) => ({
          ...prev,
          [libId]: [newRow, ...(prev[libId] || [])],
        }));
        return newRow;
      },
      deleteRecord: (libId, recId) => {
        const prevRows = recordsByLibraryRef.current[libId] || [];
        const target = prevRows.find((r) => r.__id === recId);
        const lib = librariesRef.current.find((l) => l.id === libId);
        recordsByLibraryRef.current = {
          ...recordsByLibraryRef.current,
          [libId]: prevRows.filter((r) => r.__id !== recId),
        };
        setRecordsByLibrary((prev) => ({
          ...prev,
          [libId]: (prev[libId] || []).filter((r) => r.__id !== recId),
        }));
        setFavorites((prev) => prev.filter((f) => !(f.libraryId === libId && f.recordId === recId)));
        if (lib && target) {
          const binEntry: RecycleBinItem = {
            id: uid('bin'),
            kind: 'record',
            deletedAt: new Date().toISOString(),
            libraryId: libId,
            libraryName: lib.name,
            title: summarizeRecordTitle(lib, target),
            record: target,
          };
          setRecycleBin((prev) => [binEntry, ...prev].slice(0, 100));
        }
      },
      setFavorite: (libId, recId, fav) => {
        setFavorites((prev) => {
          const exists = prev.some((f) => f.libraryId === libId && f.recordId === recId);
          if (fav && !exists) {
            return [{ libraryId: libId, recordId: recId, addedAt: new Date().toISOString() }, ...prev];
          }
          if (!fav && exists) {
            return prev.filter((f) => !(f.libraryId === libId && f.recordId === recId));
          }
          return prev;
        });
      },
      notify: (msg) => showToast(msg),
      recordRun: (autoId, log) => {
        setAutomationLogs((prev) => [log, ...prev].slice(0, 120));
        setAutomations((prev) =>
          prev.map((a) =>
            a.id === autoId
              ? {
                  ...a,
                  lastRunAt: log.at,
                  runCount: (a.runCount || 0) + 1,
                }
              : a
          )
        );
      },
    };
  }, [showToast]);

  const handleNavigateFlowTarget = useCallback(
    (target: NotificationTarget) => {
      if (target.libraryId) {
        const lib = librariesRef.current.find(
          (l) => l.id === target.libraryId || l.name.toLowerCase() === target.libraryId?.toLowerCase()
        );
        if (lib) {
          setActiveLibraryId(lib.id);
          setActiveView(lib.defaultView);
          setActivePage('library');
          if (target.recordId) {
            setDrawerState({
              libraryId: lib.id,
              recordId: target.recordId,
              isNew: false,
            });
          }
          return;
        }
      }
      if (target.screen) {
        const sc = target.screen.trim().toLowerCase();
        if (sc.includes('dashboard') || sc.includes('home')) setActivePage('home');
        else if (sc.includes('setting') || sc.includes('workflow') || sc.includes('auto')) setActivePage('settings');
        else if (sc.includes('assist') || sc.includes('ai')) setActivePage('assistant');
        else if (sc.includes('about')) setActivePage('about');
      }
    },
    []
  );

  const liveFlowCallbacks = useMemo<LiveFlowCallbacks>(() => {
    const autoCbs = buildAutomationCallbacks();
    return {
      getLibraries: autoCbs.getLibraries,
      getRecords: (libId) => recordsByLibraryRef.current[libId] || [],
      createRecord: autoCbs.createRecord,
      updateRecordField: autoCbs.updateRecordField,
      deleteRecord: autoCbs.deleteRecord,
      navigateTo: handleNavigateFlowTarget,
      showToast: (msg, target) => showToast(msg, target),
    };
  }, [buildAutomationCallbacks, handleNavigateFlowTarget, showToast]);
  liveFlowCallbacksRef.current = liveFlowCallbacks;

  // Fire FlowKit screen_viewed / screen_left events on navigation
  useEffect(() => {
    const prev = prevPageRef.current;
    if (prev && prev !== activePage) {
      void runMatchingFlowWorkflows(
        { eventType: 'screen_left', value: prev, libraryId: activeLibraryId || undefined, userEmail: fbUserRef.current?.email || undefined },
        liveFlowCallbacksRef.current
      );
    }
    if (prev !== activePage) {
      void runMatchingFlowWorkflows(
        { eventType: 'screen_viewed', value: activePage, libraryId: activeLibraryId || undefined, userEmail: fbUserRef.current?.email || undefined },
        liveFlowCallbacksRef.current
      );
      prevPageRef.current = activePage;
    }
  }, [activePage, activeLibraryId]);

  // Fire FlowKit record_opened / record_closed events
  useEffect(() => {
    const prev = prevDrawerRecRef.current;
    const cur = drawerState
      ? { libraryId: drawerState.libraryId, recordId: drawerState.recordId, isNew: drawerState.isNew }
      : null;
    if (prev && !prev.isNew && prev.recordId && (!cur || cur.recordId !== prev.recordId || cur.libraryId !== prev.libraryId)) {
      const prevRec = (recordsByLibraryRef.current[prev.libraryId] || []).find((r) => r.__id === prev.recordId) || null;
      void runMatchingFlowWorkflows(
        { eventType: 'record_closed', libraryId: prev.libraryId, record: prevRec, userEmail: fbUserRef.current?.email || undefined },
        liveFlowCallbacksRef.current
      );
    }
    if (cur && !cur.isNew && cur.recordId && (!prev || prev.recordId !== cur.recordId || prev.libraryId !== cur.libraryId)) {
      const curRec = (recordsByLibraryRef.current[cur.libraryId] || []).find((r) => r.__id === cur.recordId) || null;
      void runMatchingFlowWorkflows(
        { eventType: 'record_opened', libraryId: cur.libraryId, record: curRec, userEmail: fbUserRef.current?.email || undefined },
        liveFlowCallbacksRef.current
      );
    }
    prevDrawerRecRef.current = cur;
  }, [drawerState]);

  // Fire FlowKit theme_changed event
  useEffect(() => {
    if (!themeInitDoneRef.current) {
      themeInitDoneRef.current = true;
      return;
    }
    void runMatchingFlowWorkflows(
      { eventType: 'theme_changed', value: darkMode ? 'dark' : 'light', userEmail: fbUserRef.current?.email || undefined },
      liveFlowCallbacksRef.current
    );
  }, [darkMode]);

  const fireAutomationEvent = useCallback(
    (event: AutomationEvent) => {
      try {
        runMatchingAutomations(event, buildAutomationCallbacks());
      } catch {
        // never crash primary UI flows from user automations
      }
      try {
        const mappedEvent: StartEventType | null =
          event.trigger === 'record_created'
            ? 'record_created'
            : event.trigger === 'record_updated'
              ? 'record_updated'
              : event.trigger === 'record_deleted'
                ? 'record_deleted'
                : event.trigger === 'app_opened'
                  ? 'app_opened'
                  : null;
        if (mappedEvent) {
          void runMatchingFlowWorkflows(
            {
              eventType: mappedEvent,
              libraryId: event.libraryId,
              record: event.record || null,
              userEmail: fbUser?.email || undefined,
            },
            liveFlowCallbacks
          );
        }
        if (event.trigger === 'record_updated' && event.changedKeys && event.changedKeys.length > 0) {
          for (const fk of event.changedKeys) {
            const oldVal = event.prevRecord?.[fk];
            const newVal = event.record?.[fk];
            const basePayload = {
              libraryId: event.libraryId,
              fieldKey: fk,
              oldValue: oldVal,
              value: newVal,
              record: event.record || null,
              userEmail: fbUser?.email || undefined,
            };
            void runMatchingFlowWorkflows({ ...basePayload, eventType: 'field_changed' }, liveFlowCallbacks);

            const oldEmpty = oldVal === null || oldVal === undefined || String(oldVal).trim() === '';
            const newEmpty = newVal === null || newVal === undefined || String(newVal).trim() === '';
            if (oldEmpty && !newEmpty) {
              void runMatchingFlowWorkflows({ ...basePayload, eventType: 'field_filled' }, liveFlowCallbacks);
            } else if (!oldEmpty && newEmpty) {
              void runMatchingFlowWorkflows({ ...basePayload, eventType: 'field_cleared' }, liveFlowCallbacks);
            }

            void runMatchingFlowWorkflows({ ...basePayload, eventType: 'field_equals' }, liveFlowCallbacks);
            void runMatchingFlowWorkflows({ ...basePayload, eventType: 'field_not_equals' }, liveFlowCallbacks);
            void runMatchingFlowWorkflows({ ...basePayload, eventType: 'status_changed' }, liveFlowCallbacks);
            void runMatchingFlowWorkflows({ ...basePayload, eventType: 'status_left' }, liveFlowCallbacks);

            const oldLower = String(oldVal ?? '').trim().toLowerCase();
            const newLower = String(newVal ?? '').trim().toLowerCase();
            const isBoolTransition =
              oldLower === 'true' || oldLower === 'false' || newLower === 'true' || newLower === 'false';
            if (isBoolTransition) {
              const oldBool = oldLower === 'true';
              const newBool = newLower === 'true';
              if (!oldBool && newBool) {
                void runMatchingFlowWorkflows({ ...basePayload, eventType: 'checkbox_checked' }, liveFlowCallbacks);
              } else if (oldBool && !newBool) {
                void runMatchingFlowWorkflows({ ...basePayload, eventType: 'checkbox_unchecked' }, liveFlowCallbacks);
              }
            }

            const newNum = Number(newVal);
            if (Number.isFinite(newNum) && String(newVal ?? '').trim() !== '') {
              void runMatchingFlowWorkflows({ ...basePayload, eventType: 'threshold_reached' }, liveFlowCallbacks);
              void runMatchingFlowWorkflows({ ...basePayload, eventType: 'field_below_threshold' }, liveFlowCallbacks);
            }
          }
        }
      } catch {
        // never crash primary UI flows from FlowKit workflows
      }
    },
    [buildAutomationCallbacks, fbUser?.email, liveFlowCallbacks]
  );

  // Phone / browser Back button confirmation guard
  useEffect(() => {
    try {
      window.history.pushState({ fbGuard: true }, '', window.location.href);
    } catch {
      /* ignore */
    }
    const onPop = () => {
      setConfirmExitOpen(true);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Fire global app_opened plus daily / weekly / interval scheduled automations
  useEffect(() => {
    if (!isIdbHydrated) return;
    const runSchedules = () => {
      try {
        const now = new Date();
        const today = now.toISOString().slice(0, 10);
        const nowDay = now.getDay();
        const nowHm = now.toTimeString().slice(0, 5);
        const dailyKey = 'fb_v2_daily_auto_runs';
        const weeklyKey = 'fb_v2_weekly_auto_runs';
        const intervalKey = 'fb_v2_interval_auto_runs';
        const dailyMap = loadLocalJson<Record<string, string>>(dailyKey, {});
        const weeklyMap = loadLocalJson<Record<string, string>>(weeklyKey, {});
        const intervalMap = loadLocalJson<Record<string, number>>(intervalKey, {});
        const cbs = buildAutomationCallbacks();
        const weekStamp = `${today.slice(0, 4)}-W${Math.ceil(
          ((now.getTime() - new Date(now.getFullYear(), 0, 1).getTime()) / 86400000 + 1) / 7
        )}`;
        let dailyChanged = false;
        let weeklyChanged = false;
        let intervalChanged = false;

        automationsRef.current.forEach((a) => {
          if (!a.enabled) return;
          if (a.trigger === 'scheduled_daily') {
            if (dailyMap[a.id] === today) return;
            if (a.dailyTime && nowHm < a.dailyTime) return;
            void executeAutomationAsync(
              a,
              { trigger: 'scheduled_daily', libraryId: a.libraryId || undefined },
              cbs
            );
            dailyMap[a.id] = today;
            dailyChanged = true;
          } else if (a.trigger === 'scheduled_weekly') {
            if (weeklyMap[a.id] === weekStamp) return;
            if (typeof a.weeklyDay === 'number' && nowDay !== a.weeklyDay) return;
            if (a.dailyTime && nowHm < a.dailyTime) return;
            void executeAutomationAsync(
              a,
              { trigger: 'scheduled_weekly', libraryId: a.libraryId || undefined },
              cbs
            );
            weeklyMap[a.id] = weekStamp;
            weeklyChanged = true;
          } else if (a.trigger === 'scheduled_interval') {
            const mins = Math.max(1, Number(a.intervalMinutes || 60));
            const lastMs = intervalMap[a.id] || 0;
            if (now.getTime() - lastMs < mins * 60_000) return;
            void executeAutomationAsync(
              a,
              { trigger: 'scheduled_interval', libraryId: a.libraryId || undefined },
              cbs
            );
            intervalMap[a.id] = now.getTime();
            intervalChanged = true;
          }
        });

        if (dailyChanged) saveLocalJson(dailyKey, dailyMap);
        if (weeklyChanged) saveLocalJson(weeklyKey, weeklyMap);
        if (intervalChanged) saveLocalJson(intervalKey, intervalMap);
        runScheduledFlowWorkflows(liveFlowCallbacks);
      } catch {
        // ignore schedule errors
      }
    };

    const onReconnected = () => {
      void runMatchingFlowWorkflows(
        { eventType: 'online_reconnected', userEmail: fbUser?.email || undefined },
        liveFlowCallbacks
      );
    };
    const onOffline = () => {
      void runMatchingFlowWorkflows(
        { eventType: 'gone_offline', userEmail: fbUser?.email || undefined },
        liveFlowCallbacks
      );
    };
    const onVisibility = () => {
      void runMatchingFlowWorkflows(
        {
          eventType: document.hidden ? 'app_backgrounded' : 'app_opened',
          userEmail: fbUser?.email || undefined,
        },
        liveFlowCallbacks
      );
    };
    const onWinFocus = () => {
      void runMatchingFlowWorkflows(
        { eventType: 'window_focused', userEmail: fbUser?.email || undefined },
        liveFlowCallbacks
      );
    };
    const onWinBlur = () => {
      void runMatchingFlowWorkflows(
        { eventType: 'window_blurred', userEmail: fbUser?.email || undefined },
        liveFlowCallbacks
      );
    };
    window.addEventListener('online', onReconnected);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onWinFocus);
    window.addEventListener('blur', onWinBlur);

    if (!sessionAutomationsFiredRef.current) {
      sessionAutomationsFiredRef.current = true;
      window.setTimeout(() => {
        fireAutomationEvent({ trigger: 'app_opened' });
        runSchedules();
      }, 600);
    }
    const intervalId = window.setInterval(runSchedules, 60_000);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('online', onReconnected);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onWinFocus);
      window.removeEventListener('blur', onWinBlur);
    };
  }, [isIdbHydrated, fireAutomationEvent, buildAutomationCallbacks, liveFlowCallbacks, fbUser?.email]);

  const handleCreateAutomation = useCallback(
    (auto: AutomationDef): { ok: boolean; error?: string } => {
      const cleanName = (auto.name || '').trim();
      if (!cleanName) return { ok: false, error: 'Automation name is required.' };
      const now = new Date().toISOString();
      const stamped: AutomationDef = {
        ...auto,
        id: auto.id || uid('auto'),
        name: cleanName,
        createdAt: auto.createdAt || now,
        updatedAt: now,
        runCount: auto.runCount || 0,
      };
      automationsRef.current = [stamped, ...automationsRef.current];
      setAutomations((prev) => [stamped, ...prev]);
      showToast(`Created automation "${stamped.name}"`);
      return { ok: true };
    },
    [showToast]
  );

  const handleUpdateAutomation = useCallback(
    (auto: AutomationDef): { ok: boolean; error?: string } => {
      const exists = automationsRef.current.some((a) => a.id === auto.id);
      if (!exists) return { ok: false, error: 'Automation not found.' };
      const stamped: AutomationDef = { ...auto, updatedAt: new Date().toISOString() };
      automationsRef.current = automationsRef.current.map((a) =>
        a.id === stamped.id ? stamped : a
      );
      setAutomations((prev) => prev.map((a) => (a.id === stamped.id ? stamped : a)));
      showToast(`Updated automation "${stamped.name}"`);
      return { ok: true };
    },
    [showToast]
  );

  const handleDeleteAutomation = useCallback(
    (id: string): { ok: boolean; error?: string } => {
      const target = automationsRef.current.find((a) => a.id === id);
      if (!target) return { ok: false, error: 'Automation not found.' };
      automationsRef.current = automationsRef.current.filter((a) => a.id !== id);
      setAutomations((prev) => prev.filter((a) => a.id !== id));
      showToast(`Deleted automation "${target.name}"`);
      return { ok: true };
    },
    [showToast]
  );

  const handleToggleAutomation = useCallback(
    (id: string, enabled?: boolean): { ok: boolean; error?: string } => {
      const target = automationsRef.current.find((a) => a.id === id);
      if (!target) return { ok: false, error: 'Automation not found.' };
      const nextEnabled = typeof enabled === 'boolean' ? enabled : !target.enabled;
      const stamped: AutomationDef = {
        ...target,
        enabled: nextEnabled,
        updatedAt: new Date().toISOString(),
      };
      automationsRef.current = automationsRef.current.map((a) => (a.id === id ? stamped : a));
      setAutomations((prev) => prev.map((a) => (a.id === id ? stamped : a)));
      showToast(`${nextEnabled ? 'Enabled' : 'Paused'} "${target.name}"`);
      return { ok: true };
    },
    [showToast]
  );

  const handleRunAutomationNow = useCallback(
    (id: string, inputs?: Record<string, unknown>): { ok: boolean; error?: string } => {
      const target = automationsRef.current.find((a) => a.id === id);
      if (!target) return { ok: false, error: 'Automation not found.' };
      const libId = target.libraryId || undefined;
      const sampleRec = libId ? (recordsByLibraryRef.current[libId] || [])[0] : undefined;
      void executeAutomationAsync(
        target,
        { trigger: 'manual_macro', libraryId: libId, record: sampleRec, inputs },
        buildAutomationCallbacks()
      );
      showToast(`Ran "${target.name}"`);
      return { ok: true };
    },
    [buildAutomationCallbacks, showToast]
  );

  const handleClearAutomationLogs = useCallback(() => {
    setAutomationLogs([]);
    showToast('Cleared automation log');
  }, [showToast]);

  /* ---- Library & Group CRUD ---- */

  const handleCreateLibrary = useCallback(
    (
      newLib: LibraryDef,
      options?: { navigate?: boolean },
      sampleRecords?: Array<Record<string, CellValue>>
    ) => {
      const shouldNavigate = options?.navigate !== false;
      const now = new Date().toISOString();
      const stamped: LibraryDef = {
        ...newLib,
        createdAt: newLib.createdAt || now,
        updatedAt: now,
      };
      const seededRows: RecordRow[] = (sampleRecords || []).map((vals) => ({
        __id: uid('rec'),
        __createdAt: now,
        __updatedAt: now,
        ...vals,
      }));
      if (driveTombstonesRef.current.libraries[stamped.id]) {
        const nextLibTombstones = { ...driveTombstonesRef.current.libraries };
        delete nextLibTombstones[stamped.id];
        persistTombstones({ ...driveTombstonesRef.current, libraries: nextLibTombstones });
      }
      const nextLibs = [...librariesRef.current, stamped];
      const nextRecs = { ...recordsByLibraryRef.current, [stamped.id]: seededRows };
      librariesRef.current = nextLibs;
      recordsByLibraryRef.current = nextRecs;
      setLibraries(nextLibs);
      setRecordsByLibrary(nextRecs);
      snapshotDirtyRef.current = true;
      stampLocalCacheNow({ libs: nextLibs, recs: nextRecs });
      void flushSnapshotNow();
      const g = (stamped.group || '').trim();
      if (g && g !== 'My Libraries') {
        setCustomGroupNames((prev) => (prev.includes(g) ? prev : [...prev, g]));
      }
      if (shouldNavigate) {
        setNewLibOpen(false);
        setNewLibTemplateId(null);
        setNewLibInitialGroup(undefined);
        setActiveLibraryId(stamped.id);
        setActiveView(stamped.defaultView);
        setActivePage('library');
      }
      logActivity(
        'library',
        seededRows.length > 0
          ? `Created library "${stamped.name}" with ${seededRows.length} sample records`
          : `Created library "${stamped.name}"`
      );
      void runMatchingFlowWorkflows(
        { eventType: 'library_created', libraryId: stamped.id, value: stamped.name, userEmail: fbUserRef.current?.email || undefined },
        liveFlowCallbacksRef.current
      );
    },
    [persistTombstones, logActivity, stampLocalCacheNow, flushSnapshotNow]
  );

  const handleSaveLibraryDesign = useCallback(
    (updated: LibraryDef) => {
      const stamped = { ...updated, updatedAt: new Date().toISOString() };
      const nextLibs = librariesRef.current.map((l) => (l.id === stamped.id ? stamped : l));
      librariesRef.current = nextLibs;
      setLibraries(nextLibs);
      snapshotDirtyRef.current = true;
      stampLocalCacheNow({ libs: nextLibs });
      void flushSnapshotNow();
      logActivity('library', `Updated design of "${stamped.name}"`);
      if (fbUser && ownedSharedIds.has(toSafeFirestoreId(stamped.id))) {
        void publishLibraryToCloud(fbUser, stamped, recordsByLibraryRef.current[stamped.id] || [], true, {
          skipRecordsAndFiles: true,
        }).catch(() => {});
      }
    },
    [fbUser, ownedSharedIds, logActivity, stampLocalCacheNow, flushSnapshotNow]
  );

  const handleAddFieldChoice = useCallback(
    (libraryId: string, fieldId: string, newOption: string) => {
      const clean = newOption.trim();
      if (!clean) return;
      const now = new Date().toISOString();
      const nextLibs = librariesRef.current.map((lib) => {
        if (lib.id !== libraryId) return lib;
        return {
          ...lib,
          updatedAt: now,
          fields: lib.fields.map((f) => {
            if (f.id !== fieldId) return f;
            const existing = f.options?.choices || [];
            if (existing.includes(clean)) return f;
            return {
              ...f,
              options: {
                ...(f.options || {}),
                choices: [...existing, clean],
              },
            };
          }),
        };
      });
      librariesRef.current = nextLibs;
      setLibraries(nextLibs);
      snapshotDirtyRef.current = true;
      stampLocalCacheNow({ libs: nextLibs });
      void flushSnapshotNow();
      showToast(`Added "${clean}" to field options`);
    },
    [showToast, stampLocalCacheNow, flushSnapshotNow]
  );

  const handleToggleLockLibrary = (libraryId: string) => {
    const target = librariesRef.current.find((l) => l.id === libraryId);
    const nextLocked = target ? !target.locked : true;
    const now = new Date().toISOString();
    const nextLibs = librariesRef.current.map((l) =>
      l.id === libraryId ? { ...l, locked: !l.locked, updatedAt: now } : l
    );
    librariesRef.current = nextLibs;
    setLibraries(nextLibs);
    snapshotDirtyRef.current = true;
    stampLocalCacheNow({ libs: nextLibs });
    void flushSnapshotNow();
    void runMatchingFlowWorkflows(
      {
        eventType: nextLocked ? 'library_locked' : 'library_unlocked',
        libraryId,
        value: target?.name || libraryId,
        userEmail: fbUserRef.current?.email || undefined,
      },
      liveFlowCallbacksRef.current
    );
  };

  const handleCopyLibrary = useCallback(
    (source: LibraryDef, options?: { includeRecords?: boolean; fromShared?: boolean }) => {
      const includeRecords = Boolean(options?.includeRecords);
      const fromShared = Boolean(options?.fromShared);
      const now = new Date().toISOString();
      const newLibId = uid('lib');
      const baseName = `${source.name.trim() || 'Library'} (Copy)`;
      const existingNames = new Set(librariesRef.current.map((l) => l.name.trim().toLowerCase()));
      let finalName = baseName;
      let counter = 2;
      while (existingNames.has(finalName.toLowerCase())) {
        finalName = `${source.name.trim() || 'Library'} (Copy ${counter++})`;
      }

      const clonedFields = (source.fields || []).map((f) => ({
        ...JSON.parse(JSON.stringify(f)),
        id: uid('fld'),
      }));

      const copiedLib: LibraryDef = {
        ...JSON.parse(JSON.stringify(source)),
        id: newLibId,
        name: finalName,
        singularName: source.singularName ? `${source.singularName} (Copy)` : finalName,
        group: fromShared ? 'My Libraries' : source.group || 'My Libraries',
        description: fromShared
          ? `Copied structure from shared library "${source.name}".`
          : source.description,
        fields: clonedFields,
        locked: false,
        createdAt: now,
        updatedAt: now,
      };

      const copiedRecords: Array<Record<string, CellValue>> | undefined = includeRecords
        ? (recordsByLibrary[source.id] || []).map((row) => {
            const cleaned: Record<string, CellValue> = {};
            Object.entries(row).forEach(([k, v]) => {
              if (k === '__id' || k === '__createdAt' || k === '__updatedAt' || v === undefined) return;
              cleaned[k] = v;
            });
            return cleaned;
          })
        : undefined;

      handleCreateLibrary(copiedLib, { navigate: true }, copiedRecords);
      showToast(
        includeRecords
          ? `Copied "${source.name}" with ${copiedRecords?.length || 0} records.`
          : `Copied structure of "${source.name}" to ${copiedLib.group}.`
      );
    },
    [handleCreateLibrary, recordsByLibrary, showToast]
  );

  const handleDeleteLibrary = (libraryId: string) => {
    const lib = librariesRef.current.find((l) => l.id === libraryId);
    if (!lib || lib.locked) return;
    const now = new Date().toISOString();
    const nextChartTombstones = { ...driveTombstonesRef.current.charts };
    savedChartsRef.current.forEach((c) => {
      if (c.libraryId === libraryId) nextChartTombstones[c.id] = now;
    });
    persistTombstones({
      ...driveTombstonesRef.current,
      libraries: { ...driveTombstonesRef.current.libraries, [libraryId]: now },
      charts: nextChartTombstones,
    });
    const deletedRecords = recordsByLibraryRef.current[libraryId] || [];
    const binLibItem: RecycleBinItem = {
      id: uid('bin'),
      kind: 'library',
      deletedAt: now,
      library: lib,
      records: deletedRecords,
    };
    setRecycleBin((prev) => [binLibItem, ...prev].slice(0, 100));
    setFavorites((prev) => prev.filter((f) => f.libraryId !== libraryId));
    const nextLibs = librariesRef.current.filter((l) => l.id !== libraryId);
    const nextRecs = { ...recordsByLibraryRef.current };
    delete nextRecs[libraryId];
    const nextCharts = savedChartsRef.current.filter((c) => c.libraryId !== libraryId);
    librariesRef.current = nextLibs;
    recordsByLibraryRef.current = nextRecs;
    savedChartsRef.current = nextCharts;
    setLibraries(nextLibs);
    setRecordsByLibrary(nextRecs);
    setSavedCharts(nextCharts);
    setDashboardSummaries((prev) => prev.filter((s) => s.libraryId !== libraryId));
    snapshotDirtyRef.current = true;
    stampLocalCacheNow({ libs: nextLibs, recs: nextRecs, charts: nextCharts });
    void flushSnapshotNow();
    setDesignerLibId(null);
    if (activeLibraryId === libraryId) {
      setActiveLibraryId(null);
      setActivePage('home');
    }
    logActivity('library', `Moved library "${lib.name}" to Recycle Bin`);
    showToast(`Moved "${lib.name}" to Recycle Bin`);
    void runMatchingFlowWorkflows(
      { eventType: 'library_deleted', libraryId, value: lib.name, userEmail: fbUserRef.current?.email || undefined },
      liveFlowCallbacksRef.current
    );
  };

  const handleToggleFavorite = useCallback(
    (libraryId: string, recordId: string) => {
      const rec = (recordsByLibraryRef.current[libraryId] || []).find((r) => r.__id === recordId) || null;
      setFavorites((prev) => {
        const exists = prev.some((f) => f.libraryId === libraryId && f.recordId === recordId);
        if (exists) {
          showToast('Removed from favorites');
          void runMatchingFlowWorkflows(
            { eventType: 'record_unfavorited', libraryId, record: rec, userEmail: fbUserRef.current?.email || undefined },
            liveFlowCallbacksRef.current
          );
          return prev.filter((f) => !(f.libraryId === libraryId && f.recordId === recordId));
        }
        showToast('Added to favorites');
        void runMatchingFlowWorkflows(
          { eventType: 'record_favorited', libraryId, record: rec, userEmail: fbUserRef.current?.email || undefined },
          liveFlowCallbacksRef.current
        );
        return [{ libraryId, recordId, addedAt: new Date().toISOString() }, ...prev];
      });
    },
    [showToast]
  );

  const handleRestoreFromBin = useCallback(
    (itemId: string) => {
      const item = recycleBin.find((x) => x.id === itemId);
      if (!item) return;
      const now = new Date().toISOString();
      if (item.kind === 'library') {
        setLibraries((prev) =>
          prev.some((l) => l.id === item.library.id)
            ? prev
            : [...prev, { ...item.library, updatedAt: now }]
        );
        setRecordsByLibrary((prev) => ({
          ...prev,
          [item.library.id]: prev[item.library.id] || item.records,
        }));
        const nextLibTombstones = { ...driveTombstonesRef.current.libraries };
        delete nextLibTombstones[item.library.id];
        persistTombstones({ ...driveTombstonesRef.current, libraries: nextLibTombstones });
        logActivity('library', `Restored library "${item.library.name}" from Recycle Bin`);
        showToast(`Restored library "${item.library.name}"`);
      } else {
        const libExists = librariesRef.current.some((l) => l.id === item.libraryId);
        if (!libExists) {
          showToast(`Restore library "${item.libraryName}" first to recover this entry.`);
          return;
        }
        setRecordsByLibrary((prev) => {
          const existing = prev[item.libraryId] || [];
          if (existing.some((r) => r.__id === item.record.__id)) return prev;
          return {
            ...prev,
            [item.libraryId]: [{ ...item.record, __updatedAt: now }, ...existing],
          };
        });
        const nextRecTombstones = { ...driveTombstonesRef.current.records };
        delete nextRecTombstones[makeRecordTombstoneKey(item.libraryId, item.record.__id)];
        persistTombstones({ ...driveTombstonesRef.current, records: nextRecTombstones });
        logActivity('library', `Restored "${item.title}" to ${item.libraryName}`);
        showToast(`Restored "${item.title}"`);
        void runMatchingFlowWorkflows(
          { eventType: 'record_restored', libraryId: item.libraryId, record: item.record, userEmail: fbUserRef.current?.email || undefined },
          liveFlowCallbacksRef.current
        );
      }
      setRecycleBin((prev) => prev.filter((x) => x.id !== itemId));
    },
    [recycleBin, persistTombstones, logActivity, showToast]
  );

  const handleDeleteFromBin = useCallback(
    (itemId: string) => {
      setRecycleBin((prev) => prev.filter((x) => x.id !== itemId));
      showToast('Permanently deleted item');
    },
    [showToast]
  );

  const handleEmptyRecycleBin = useCallback(() => {
    setRecycleBin([]);
    showToast('Recycle Bin emptied');
  }, [showToast]);

  /* ---- Charts, AI Summaries & Assistant Library/Group Actions ---- */

  const handleSaveOrUpdateChart = useCallback((chart: SavedChartDef) => {
    setSavedCharts((prev) => {
      const idx = prev.findIndex((c) => c.id === chart.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = chart;
        return next;
      }
      return [chart, ...prev];
    });
  }, []);

  const buildSummarySnapshot = useCallback((lib: LibraryDef, rows: RecordRow[]): string => {
    const dataFields = lib.fields.filter((f) => !isLayoutFieldType(f.type));
    const lines: string[] = [
      `Current date: ${new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })} (${new Date().toISOString().slice(0, 10)})`,
      `Target Library: ${lib.name} (Group: ${lib.group || 'My Libraries'}, Total records: ${rows.length})`,
      `Fields: ${dataFields.map((f) => `${f.label} [${f.key}] (${f.type})`).join(', ')}`,
    ];
    for (const f of dataFields) {
      if (f.type === 'integer' || f.type === 'real' || f.type === 'rating' || f.type === 'range') {
        const nums = rows.map((r) => Number(r[f.key])).filter((n) => Number.isFinite(n));
        if (nums.length > 0) {
          const sum = nums.reduce((a, b) => a + b, 0);
          lines.push(
            `Numeric stats for ${f.label}: count=${nums.length}, sum=${sum.toFixed(2)}, avg=${(sum / nums.length).toFixed(2)}, min=${Math.min(...nums)}, max=${Math.max(...nums)}`
          );
        }
      }
    }
    const sample = rows.slice(0, 60);
    if (sample.length > 0) {
      lines.push(`Records (showing ${sample.length} of ${rows.length}):`);
      sample.forEach((row, idx) => {
        const pairs = dataFields
          .map((f) => {
            const v = row[f.key];
            if (v === undefined || v === null || v === '') return null;
            if (isMediaAsset(v)) return `${f.label}=[File: ${v.name}]`;
            const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
            return `${f.label}=${s.length > 100 ? `${s.slice(0, 100)}...` : s}`;
          })
          .filter(Boolean)
          .join('; ');
        if (pairs) lines.push(`${idx + 1}. ${pairs}`);
      });
    }
    return lines.join('\n');
  }, []);

  const handleRefreshSummary = useCallback(
    async (summaryId: string) => {
      const target = dashboardSummariesRef.current.find((s) => s.id === summaryId);
      if (!target) return;
      const lib = librariesRef.current.find((l) => l.id === target.libraryId);
      if (!lib) {
        showToast('Library for this summary no longer exists.');
        return;
      }
      if (lib.passwordHash && !unlockedLibraryIds.has(lib.id)) {
        showToast(`Unlock "${lib.name}" first to refresh this summary.`);
        return;
      }
      if (!isOnline) {
        showToast('Offline — connect to the internet to refresh AI summaries.');
        return;
      }
      setRefreshingSummaryIds((prev) => (prev.includes(summaryId) ? prev : [...prev, summaryId]));
      try {
        const rows = recordsByLibraryRef.current[lib.id] || [];
        const snapshot = buildSummarySnapshot(lib, rows);
        const promptQuestion = `Generate a concise dashboard summary card titled "${target.title}" for the library "${lib.name}".\nUser instructions: ${target.prompt}\n\nProvide clear bullet points or key takeaways in clean markdown based strictly on the provided library records. Do not output any JSON action code blocks.`;
        const reply = await requestAssistant({
          question: promptQuestion,
          history: [],
          workspaceContext: snapshot,
        });
        const cleanReply = reply.replace(/```fieldbase-action[\s\S]*?```/gi, '').trim();
        const now = new Date().toISOString();
        setDashboardSummaries((prev) =>
          prev.map((s) =>
            s.id === summaryId ? { ...s, summaryText: cleanReply, lastRefreshedAt: now } : s
          )
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to refresh AI summary.';
        showToast(msg);
      } finally {
        setRefreshingSummaryIds((prev) => prev.filter((id) => id !== summaryId));
      }
    },
    [isOnline, unlockedLibraryIds, buildSummarySnapshot, showToast]
  );

  const handleAddSummary = useCallback(
    async (input: {
      title: string;
      libraryId: string;
      prompt: string;
      refreshSchedule: DashboardSummaryRefresh;
      width?: 'half' | 'full';
      stylePreset?: DashboardSummaryStylePreset;
      accentColor?: string;
    }) => {
      const id = uid('sum');
      const now = new Date().toISOString();
      const created: DashboardSummaryDef = {
        id,
        title: input.title,
        libraryId: input.libraryId,
        prompt: input.prompt,
        refreshSchedule: input.refreshSchedule,
        width: input.width,
        stylePreset: input.stylePreset,
        accentColor: input.accentColor,
        summaryText: isOnline ? 'Generating summary…' : 'Queued — will generate when online.',
        createdAt: now,
      };
      dashboardSummariesRef.current = [created, ...dashboardSummariesRef.current];
      setDashboardSummaries((prev) => [created, ...prev]);
      if (isOnline) {
        await handleRefreshSummary(id);
      }
    },
    [isOnline, handleRefreshSummary]
  );

  const handleUpdateSummary = useCallback(
    async (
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
    ) => {
      dashboardSummariesRef.current = dashboardSummariesRef.current.map((s) =>
        s.id === id ? { ...s, ...patch } : s
      );
      setDashboardSummaries((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
      if (refreshNow && isOnline) {
        await handleRefreshSummary(id);
      }
    },
    [isOnline, handleRefreshSummary]
  );

  const handleReorderSummaries = useCallback((orderedIds: string[]) => {
    setDashboardSummaries((prev) => {
      const byId = new Map(prev.map((s) => [s.id, s]));
      const reordered: DashboardSummaryDef[] = [];
      orderedIds.forEach((id) => {
        const item = byId.get(id);
        if (item) {
          reordered.push(item);
          byId.delete(id);
        }
      });
      byId.forEach((item) => reordered.push(item));
      dashboardSummariesRef.current = reordered;
      return reordered;
    });
  }, []);

  const handleDeleteSummary = useCallback(
    (id: string) => {
      setDashboardSummaries((prev) => prev.filter((s) => s.id !== id));
      showToast('Deleted summary card');
    },
    [showToast]
  );

  // Auto-refresh Dashboard AI summary cards based on each card's refreshSchedule
  const sessionRefreshedSummariesRef = useRef<Set<string>>(new Set());
  const summaryOnlinePrevRef = useRef(isOnline);
  useEffect(() => {
    const wasOnline = summaryOnlinePrevRef.current;
    summaryOnlinePrevRef.current = isOnline;
    if (!wasOnline && isOnline) {
      sessionRefreshedSummariesRef.current.clear();
    }
    if (!isOnline || !isIdbHydrated) return;

    const nowMs = Date.now();
    const toRefresh: string[] = [];
    for (const s of dashboardSummariesRef.current) {
      if (sessionRefreshedSummariesRef.current.has(s.id)) continue;
      if (s.refreshSchedule === 'on_online') {
        sessionRefreshedSummariesRef.current.add(s.id);
        toRefresh.push(s.id);
      } else if (s.refreshSchedule === 'daily_online') {
        const lastMs = s.lastRefreshedAt ? Date.parse(s.lastRefreshedAt) : 0;
        if (!lastMs || Number.isNaN(lastMs) || nowMs - lastMs >= 24 * 60 * 60 * 1000) {
          sessionRefreshedSummariesRef.current.add(s.id);
          toRefresh.push(s.id);
        }
      }
    }
    if (toRefresh.length > 0) {
      toRefresh.forEach((id) => {
        void handleRefreshSummary(id);
      });
    }
  }, [isOnline, isIdbHydrated, dashboardSummaries.length, handleRefreshSummary]);

  const toUniqueFieldKey = (label: string, usedKeys: Set<string>): string => {
    const base =
      label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'field';
    let candidate = base;
    let i = 2;
    while (usedKeys.has(candidate)) {
      candidate = `${base}_${i++}`;
    }
    usedKeys.add(candidate);
    return candidate;
  };

  const handleAiCreateLibrary = useCallback(
    (input: {
      name: string;
      singularName?: string;
      group?: string;
      description?: string;
      icon?: string;
      color?: string;
      fields?: ProposedLibraryFieldInput[];
    }): { ok: boolean; error?: string; libraryId?: string } => {
      const cleanName = (input.name || '').trim();
      if (!cleanName) return { ok: false, error: 'Library name is required.' };
      const usedKeys = new Set<string>();
      const rawFields: ProposedLibraryFieldInput[] =
        input.fields && input.fields.length > 0
          ? input.fields
          : [
              { label: 'Title', type: 'text', required: true },
              { label: 'Notes', type: 'textarea' },
            ];
      const builtFields: FieldDef[] = rawFields.map((rf, idx) => {
        const cleanLabel = (rf.label || `Field ${idx + 1}`).trim();
        const mergedOptions: FieldOptions | undefined =
          rf.options || (rf.choices && rf.choices.length > 0)
            ? {
                ...(rf.options ? (rf.options as FieldOptions) : {}),
                ...(rf.choices && rf.choices.length > 0 ? { choices: rf.choices } : {}),
              }
            : undefined;
        return {
          id: uid('fld'),
          key: toUniqueFieldKey(rf.key || cleanLabel, usedKeys),
          label: cleanLabel,
          type: rf.type || 'text',
          section: rf.section || 'Details',
          width: rf.width || (rf.type === 'textarea' || rf.type.startsWith('layout_') ? 'full' : 'half'),
          required: Boolean(rf.required),
          readonly: rf.readonly,
          hiddenInForm: rf.hiddenInForm,
          isTitle: rf.isTitle !== undefined ? rf.isTitle : idx === 0,
          showInTable: rf.showInTable !== undefined ? rf.showInTable : true,
          showInCard: rf.showInCard !== undefined ? rf.showInCard : true,
          showInReminders: rf.showInReminders,
          helpText: rf.helpText,
          options: mergedOptions,
        };
      });
      const allowedIcons = new Set<LibraryIconName>(
        LIBRARY_ICON_OPTIONS.map((opt) => opt.name)
      );
      const icon: LibraryIconName = allowedIcons.has(input.icon as LibraryIconName)
        ? (input.icon as LibraryIconName)
        : 'layers';
      const color =
        input.color && /^#[0-9a-f]{3,8}$/i.test(input.color)
          ? input.color
          : LIBRARY_COLORS[librariesRef.current.length % LIBRARY_COLORS.length];
      const groupName = (input.group || '').trim() || 'My Libraries';
      const now = new Date().toISOString();
      const newLib: LibraryDef = {
        id: uid('lib'),
        name: cleanName,
        singularName: (input.singularName || '').trim() || cleanName.replace(/s$/i, '') || 'Record',
        group: groupName,
        icon,
        color,
        description: (input.description || '').trim() || `${cleanName} library`,
        isStarter: false,
        locked: false,
        defaultView: 'table',
        fields: builtFields,
        createdAt: now,
        updatedAt: now,
      };
      if (groupName !== 'My Libraries') {
        setCustomGroupNames((prev) => (prev.includes(groupName) ? prev : [...prev, groupName]));
      }
      handleCreateLibrary(newLib, { navigate: false });
      showToast(`Created library "${newLib.name}"`);
      return { ok: true, libraryId: newLib.id };
    },
    [handleCreateLibrary, showToast]
  );

  const handleAiUpdateLibrary = useCallback(
    (
      libraryId: string,
      patch: {
        name?: string;
        singularName?: string;
        group?: string;
        description?: string;
        addFields?: ProposedLibraryFieldInput[];
        editFields?: ProposedLibraryFieldEdit[];
      }
    ): { ok: boolean; error?: string } => {
      const existing = librariesRef.current.find((l) => l.id === libraryId);
      if (!existing) return { ok: false, error: 'Library not found.' };
      if (existing.locked) return { ok: false, error: 'Library is locked.' };

      const nextFields = existing.fields.map((f) => ({ ...f }));
      if (patch.editFields && patch.editFields.length > 0) {
        for (const ef of patch.editFields) {
          const needle = ef.keyOrLabel.trim().toLowerCase();
          if (!needle) continue;
          const idx = nextFields.findIndex(
            (f) => f.key.toLowerCase() === needle || f.label.toLowerCase() === needle
          );
          if (idx < 0) continue;
          const cur = nextFields[idx];
          const mergedOptions: FieldOptions | undefined =
            cur.options || ef.options || (ef.choices && ef.choices.length > 0)
              ? {
                  ...(cur.options || {}),
                  ...(ef.options ? (ef.options as FieldOptions) : {}),
                  ...(ef.choices && ef.choices.length > 0 ? { choices: ef.choices } : {}),
                }
              : undefined;
          nextFields[idx] = {
            ...cur,
            label: ef.label !== undefined ? ef.label.trim() || cur.label : cur.label,
            type: ef.type || cur.type,
            required: ef.required !== undefined ? ef.required : cur.required,
            readonly: ef.readonly !== undefined ? ef.readonly : cur.readonly,
            hiddenInForm: ef.hiddenInForm !== undefined ? ef.hiddenInForm : cur.hiddenInForm,
            width: ef.width || cur.width,
            section: ef.section !== undefined ? ef.section.trim() || cur.section : cur.section,
            isTitle: ef.isTitle !== undefined ? ef.isTitle : cur.isTitle,
            showInTable: ef.showInTable !== undefined ? ef.showInTable : cur.showInTable,
            showInCard: ef.showInCard !== undefined ? ef.showInCard : cur.showInCard,
            showInReminders: ef.showInReminders !== undefined ? ef.showInReminders : cur.showInReminders,
            helpText: ef.helpText !== undefined ? ef.helpText : cur.helpText,
            options: mergedOptions,
          };
        }
      }

      const usedKeys = new Set(nextFields.map((f) => f.key));
      const appendedFields: FieldDef[] = (patch.addFields || [])
        .filter((af) => af.label && af.label.trim())
        .map((af) => {
          const label = af.label.trim();
          const mergedOptions: FieldOptions | undefined =
            af.options || (af.choices && af.choices.length > 0)
              ? {
                  ...(af.options ? (af.options as FieldOptions) : {}),
                  ...(af.choices && af.choices.length > 0 ? { choices: af.choices } : {}),
                }
              : undefined;
          return {
            id: uid('fld'),
            key: toUniqueFieldKey(af.key || label, usedKeys),
            label,
            type: af.type || 'text',
            section: af.section || 'Details',
            width: af.width || (af.type === 'textarea' || af.type.startsWith('layout_') ? 'full' : 'half'),
            required: Boolean(af.required),
            readonly: af.readonly,
            hiddenInForm: af.hiddenInForm,
            isTitle: af.isTitle,
            showInTable: af.showInTable !== undefined ? af.showInTable : true,
            showInCard: af.showInCard !== undefined ? af.showInCard : true,
            showInReminders: af.showInReminders,
            helpText: af.helpText,
            options: mergedOptions,
          };
        });
      const nextGroup = patch.group !== undefined ? patch.group.trim() || existing.group : existing.group;
      if (nextGroup && nextGroup !== 'My Libraries') {
        setCustomGroupNames((prev) => (prev.includes(nextGroup) ? prev : [...prev, nextGroup]));
      }
      const updated: LibraryDef = {
        ...existing,
        name: patch.name !== undefined ? patch.name.trim() || existing.name : existing.name,
        singularName:
          patch.singularName !== undefined
            ? patch.singularName.trim() || existing.singularName
            : existing.singularName,
        group: nextGroup,
        description:
          patch.description !== undefined ? patch.description.trim() : existing.description,
        fields: appendedFields.length > 0 ? [...nextFields, ...appendedFields] : nextFields,
      };
      handleSaveLibraryDesign(updated);
      showToast(`Updated library "${updated.name}"`);
      return { ok: true };
    },
    [handleSaveLibraryDesign, showToast]
  );

  const handleAiDeleteLibrary = useCallback(
    (libraryId: string): { ok: boolean; error?: string } => {
      const existing = librariesRef.current.find((l) => l.id === libraryId);
      if (!existing) return { ok: false, error: 'Library not found.' };
      if (existing.locked) return { ok: false, error: 'Library is locked.' };
      handleDeleteLibrary(libraryId);
      showToast(`Deleted library "${existing.name}"`);
      return { ok: true };
    },
    [showToast]
  );

  const handleAiCreateGroup = useCallback(
    (groupName: string): { ok: boolean; error?: string } => {
      const clean = groupName.trim();
      if (!clean) return { ok: false, error: 'Group name cannot be empty.' };
      setCustomGroupNames((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
      logActivity('library', `Created group "${clean}"`);
      showToast(`Created group "${clean}"`);
      return { ok: true };
    },
    [logActivity, showToast]
  );

  const handleAiRenameGroup = useCallback(
    (groupName: string, newGroupName: string): { ok: boolean; error?: string } => {
      const oldClean = groupName.trim();
      const newClean = newGroupName.trim();
      if (!oldClean || !newClean) return { ok: false, error: 'Both group names are required.' };
      setCustomGroupNames((prev) => {
        const filtered = prev.filter((g) => g !== oldClean);
        return filtered.includes(newClean) ? filtered : [...filtered, newClean];
      });
      const now = new Date().toISOString();
      setLibraries((prev) =>
        prev.map((l) => (l.group === oldClean ? { ...l, group: newClean, updatedAt: now } : l))
      );
      logActivity('library', `Renamed group "${oldClean}" to "${newClean}"`);
      showToast(`Renamed group to "${newClean}"`);
      return { ok: true };
    },
    [logActivity, showToast]
  );

  const handleAiDeleteGroup = useCallback(
    (groupName: string): { ok: boolean; error?: string } => {
      const clean = groupName.trim();
      if (!clean) return { ok: false, error: 'Group name is required.' };
      if (clean === 'My Libraries') {
        return { ok: false, error: '"My Libraries" is the default group and cannot be deleted.' };
      }
      setCustomGroupNames((prev) => prev.filter((g) => g !== clean));
      const now = new Date().toISOString();
      setLibraries((prev) =>
        prev.map((l) => (l.group === clean ? { ...l, group: 'My Libraries', updatedAt: now } : l))
      );
      logActivity('library', `Deleted group "${clean}" (moved libraries to My Libraries)`);
      showToast(`Deleted group "${clean}"`);
      return { ok: true };
    },
    [logActivity, showToast]
  );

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
    void runMatchingFlowWorkflows(
      { eventType: 'backup_created', value: label, userEmail: fbUserRef.current?.email || undefined },
      liveFlowCallbacksRef.current
    );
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
      void runMatchingFlowWorkflows(
        { eventType: 'backup_restored', value: snap.label, userEmail: fbUserRef.current?.email || undefined },
        liveFlowCallbacksRef.current
      );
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

  if (!isIdbHydrated) {
    return (
      <div className="fixed inset-0 h-full w-full flex flex-col items-center justify-center gap-3 bg-[var(--bg-canvas)] text-[var(--text-primary)] p-6">
        <div className="w-8 h-8 rounded-full border-2 border-[var(--accent)] border-t-transparent animate-spin" />
        <p className="text-[13.5px] font-medium text-[var(--text-secondary)]">
          Loading local database &amp; attachments…
        </p>
      </div>
    );
  }

  if (publicUrlParams.formId || publicUrlParams.reportId || publicUrlParams.portalId) {
    return (
      <PublicPortalView
        formId={publicUrlParams.formId}
        reportId={publicUrlParams.reportId}
        portalId={publicUrlParams.portalId}
        onExitToApp={() => {
          const url = new URL(window.location.href);
          url.searchParams.delete('publicForm');
          url.searchParams.delete('publicReport');
          url.searchParams.delete('portal');
          window.location.href = url.toString();
        }}
      />
    );
  }

  return (
    <div className="fixed inset-0 h-full w-full overflow-hidden flex bg-[var(--bg-canvas)] text-[var(--text-primary)] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      {persistenceError && (
        <div
          role="alert"
          className="fixed top-2 left-1/2 -translate-x-1/2 z-[100] w-[calc(100%-24px)] max-w-xl px-4 py-2.5 rounded-xl bg-[var(--danger-soft)] border border-[var(--danger)]/40 text-[var(--danger)] text-[12.5px] shadow-lg flex items-center justify-between gap-3"
        >
          <span className="font-medium leading-snug">{persistenceError}</span>
          <button
            type="button"
            onClick={() => setPersistenceError(null)}
            className="px-2 py-0.5 rounded-md border border-[var(--danger)]/30 text-[11px] font-semibold hover:bg-[var(--danger)]/10 shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}
      {/* Persistent left library rail with resizable splitter & toggle */}
      <SidebarResizeWrapper
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      >
        <WorkspaceSidebar
          libraries={libraries}
          recordsByLibrary={recordsByLibrary}
          customGroupNames={customGroupNames}
          activePage={activePage}
          activeLibraryId={activeLibraryId}
          darkMode={darkMode}
          isOnline={isOnline}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          onNavigate={(page) => {
            if (page === 'settings') {
              setSettingsInitialTab('libraries');
              setSettingsKey((k) => k + 1);
            }
            setActiveSharedEntry(null);
            handleNavigate(page);
          }}
          onSelectLibrary={(id) => {
            setActiveSharedEntry(null);
            handleSelectLibrary(id);
          }}
          onOpenNewLibrary={(groupName) => {
            setNewLibTemplateId(null);
            setNewLibInitialGroup(groupName);
            setNewLibOpen(true);
          }}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          driveConnected={driveConnected}
          driveSyncing={driveSyncing}
          driveSyncingLibraryId={driveSyncingLibraryId}
          driveSyncStatus={driveSyncStatus}
          driveLastSynced={driveLastSynced}
          pendingSync={pendingSync}
          onOpenSyncSettings={openSyncSettings}
          sharedLibraries={sharedIndexEntries}
          ownedSharedIds={ownedSharedIds}
          activeSharedLibraryId={activeSharedEntry?.libraryId || null}
          fbUserEmail={fbUser?.email || null}
          onSelectSharedLibrary={(entry) => {
            setActiveSharedEntry(entry);
            setActiveLibraryId(null);
            setActivePage('library');
            setActiveView('table');
          }}
          onSignInCloud={() => {
            void signInWithGoogle()
              .then(() => showToast('Signed in with Google.'))
              .catch(() => showToast('Google sign-in was cancelled.'));
          }}
          favorites={favorites}
          onSelectFavorite={(libId, recId) => {
            setActiveSharedEntry(null);
            handleJumpToRecord(libId, recId);
          }}
          onToggleFavorite={handleToggleFavorite}
          reminderCount={workspaceReminders.length}
          overdueCount={overdueReminderCount}
          onOpenReminders={() => setRemindersOpen(true)}
          onOpenQuickJump={() => setQuickJumpOpen(true)}
        />
      </SidebarResizeWrapper>

      {/* Main area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
        {/* Mobile top strip when not on a library header */}
        {activePage !== 'library' && (
          <div className="lg:hidden h-12 px-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center gap-2 shrink-0 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="w-8 h-8 rounded-lg hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-primary)]"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-[14px] font-bold tracking-tight flex-1">Fieldbase</span>
            <PWAInstallButton variant="compact" />
          </div>
        )}

        {/* DASHBOARD */}
        {activePage === 'dashboard' && (
          <DashboardView
            allLibraries={libraries}
            allRecords={recordsByLibrary}
            savedCharts={savedCharts}
            summaries={dashboardSummaries}
            refreshingSummaryIds={refreshingSummaryIds}
            isOnline={isOnline}
            onAddSummary={handleAddSummary}
            onUpdateSummary={handleUpdateSummary}
            onDeleteSummary={handleDeleteSummary}
            onRefreshSummary={handleRefreshSummary}
            onReorderSummaries={handleReorderSummaries}
            onToggleDashboard={(id) =>
              setSavedCharts((prev) =>
                prev.map((x) =>
                  x.id === id ? { ...x, onDashboard: x.onDashboard === false } : x
                )
              )
            }
            onRemoveManyFromDashboard={(ids) => {
              const set = new Set(ids);
              setSavedCharts((prev) =>
                prev.map((x) => (set.has(x.id) ? { ...x, onDashboard: false } : x))
              );
              showToast(`Removed ${ids.length} chart(s) from dashboard`);
            }}
            onDeleteChart={(id) => {
              persistTombstones({
                ...driveTombstones,
                charts: { ...driveTombstones.charts, [id]: new Date().toISOString() },
              });
              setSavedCharts((prev) => prev.filter((x) => x.id !== id));
              showToast('Deleted chart');
            }}
            onDeleteManyCharts={(ids) => {
              const now = new Date().toISOString();
              const nextChartsTomb = { ...driveTombstones.charts };
              ids.forEach((id) => {
                nextChartsTomb[id] = now;
              });
              persistTombstones({ ...driveTombstones, charts: nextChartsTomb });
              const set = new Set(ids);
              setSavedCharts((prev) => prev.filter((x) => !set.has(x.id)));
              showToast(`Deleted ${ids.length} chart(s)`);
            }}
            onOpenCharts={() => handleNavigate('charts')}
            onNotify={showToast}
          />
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
              setNewLibInitialGroup(undefined);
              setNewLibOpen(true);
            }}
            onCreateFromTemplate={handleCreateFromTemplate}
          />
        )}

        {/* LIBRARY VIEW */}
        {activePage === 'library' && activeLibrary && (
          activeLibrary.passwordHash && !unlockedLibraryIds.has(activeLibrary.id) ? (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="lg:hidden h-12 px-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  className="w-8 h-8 rounded-lg hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-primary)]"
                  aria-label="Open menu"
                >
                  <Menu className="w-5 h-5" />
                </button>
                <span className="text-[14px] font-bold tracking-tight flex-1 truncate">
                  {activeLibrary.name}
                </span>
                <PWAInstallButton variant="compact" />
              </div>
              <LibraryLockScreen
                library={activeLibrary}
                onUnlock={() => {
                  setUnlockedLibraryIds((prev) => {
                    const next = new Set(prev);
                    next.add(activeLibrary.id);
                    return next;
                  });
                }}
                onBackHome={() => handleNavigate('home')}
              />
            </div>
          ) : (
            <div className="flex-1 flex flex-col min-h-0">
              {/* Sleek single-row Ninox header */}
              <header className="h-14 px-2.5 sm:px-6 border-b border-[var(--border-default)] bg-[var(--bg-surface)] flex items-center gap-2 sm:gap-3 shrink-0 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  className="lg:hidden w-8 h-8 rounded-lg hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-primary)] shrink-0"
                  aria-label="Open menu"
                >
                  <Menu className="w-5 h-5" />
                </button>

                <div className="flex items-center gap-2 min-w-0 flex-1 sm:flex-initial">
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
                    <h1 className="text-[14.5px] sm:text-[15.5px] font-bold tracking-tight text-[var(--text-primary)] truncate">
                      {activeLibrary.name}
                    </h1>
                  </div>
                </div>

                {/* Segmented view switcher */}
                <nav
                  aria-label="Library views"
                  className="hidden md:flex items-center rounded-lg bg-[var(--bg-subtle)] p-0.5 ml-3 shrink-0"
                >
                  {PRIMARY_VIEW_TABS.map((t) => {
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
                  {(() => {
                    const activeSched = SCHEDULE_VIEW_TABS.find((t) => t.id === activeView);
                    return (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setToolsMenuPos(null);
                          if (scheduleMenuPos) {
                            setScheduleMenuPos(null);
                            return;
                          }
                          const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                          setScheduleMenuPos({
                            x: Math.max(8, Math.min(window.innerWidth - 180, rect.left)),
                            y: rect.bottom + 6,
                          });
                        }}
                        className={`h-7 px-2.5 rounded-md text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                          activeSched
                            ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                        title="Calendar, Timeline & Matrix views"
                      >
                        {activeSched ? activeSched.icon : <CalendarIcon className="w-3.5 h-3.5" />}
                        <span>{activeSched ? activeSched.label : 'Views'}</span>
                        <ChevronDown className="w-3 h-3 opacity-70" />
                      </button>
                    );
                  })()}
                  {(() => {
                    const activeTool = TOOL_VIEW_TABS.find((t) => t.id === activeView);
                    return (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setScheduleMenuPos(null);
                          if (toolsMenuPos) {
                            setToolsMenuPos(null);
                            return;
                          }
                          const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                          setToolsMenuPos({
                            x: Math.max(8, Math.min(window.innerWidth - 180, rect.left)),
                            y: rect.bottom + 6,
                          });
                        }}
                        className={`h-7 px-2.5 rounded-md text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                          activeTool
                            ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                        title="Reports, Charts & Excel Workspace"
                      >
                        {activeTool ? activeTool.icon : <FileSpreadsheet className="w-3.5 h-3.5" />}
                        <span>{activeTool ? activeTool.label : 'Tools'}</span>
                        <ChevronDown className="w-3 h-3 opacity-70" />
                      </button>
                    );
                  })()}
                  <button
                    type="button"
                    onClick={() => setViewLocked((v) => !v)}
                    title={viewLocked ? 'Unlock view interactions' : 'Lock view (scroll only — prevent accidental clicks/edits)'}
                    aria-label={viewLocked ? 'Unlock view' : 'Lock view'}
                    className={`h-7 px-2 rounded-md text-[12.5px] font-medium inline-flex items-center justify-center transition-all cursor-pointer ${
                      viewLocked
                        ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/70'
                    }`}
                  >
                    {viewLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLibraryInfoOpen(true)}
                    title="Library info & storage size"
                    aria-label="Library info"
                    className="h-7 px-2 rounded-md text-[12.5px] font-medium inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/70 transition-all cursor-pointer"
                  >
                    <Info className="w-3.5 h-3.5" />
                  </button>
                </nav>

                <div className="ml-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
                  {isViewingShared && activeSharedEntry && (
                    <div
                      className="hidden sm:inline-flex items-center gap-1.5 px-2.5 h-7 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-medium max-w-[300px]"
                      title={`Shared by ${formatSharedByLabel(activeSharedEntry)}${
                        formatSharedDate(activeSharedEntry.createdAt, 'full')
                          ? ` on ${formatSharedDate(activeSharedEntry.createdAt, 'full')}`
                          : ''
                      }`}
                    >
                      <span className="truncate">
                        From {(activeSharedEntry.ownerName || '').trim() || activeSharedEntry.ownerEmail}
                        {formatSharedDate(activeSharedEntry.createdAt, 'short')
                          ? ` · ${formatSharedDate(activeSharedEntry.createdAt, 'short')}`
                          : ''}
                      </span>
                      <span className="opacity-45">·</span>
                      <span className="font-semibold shrink-0">
                        {formatPermissionSummary(activeSharedEntry)}
                      </span>
                    </div>
                  )}

                  {syncConflicts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setConflictsOpen(true)}
                      className="h-8 px-2.5 rounded-lg border border-amber-500/50 bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[12px] font-semibold inline-flex items-center gap-1.5 shrink-0 hover:bg-amber-500/20 cursor-pointer"
                      title="Resolve offline sync conflicts"
                    >
                      <GitMerge className="w-3.5 h-3.5" />
                      <span>Conflicts ({syncConflicts.length})</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setShareModalOpen(true)}
                    className={`h-8 px-2 sm:px-2.5 rounded-lg border text-[12.5px] font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                      isViewingShared || ownedSharedIds.has(toSafeFirestoreId(activeLibrary.id))
                        ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)] hover:opacity-90'
                        : 'border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                    title="Share library & manage View / Add / Edit / Delete permissions"
                    aria-label="Share library"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Share</span>
                  </button>

                  {!isViewingShared && (
                    <button
                      type="button"
                      disabled={driveSyncing}
                      onClick={handleLibraryManualSync}
                      className={`h-8 px-2 sm:px-2.5 rounded-lg border text-[12.5px] font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors ${
                        driveConnected
                          ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)] hover:opacity-90'
                          : 'border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                      title={
                        driveConnected
                          ? `Sync only "${activeLibrary.name}" to Google Drive (use Settings → Device Sync to sync all libraries)`
                          : 'Connect Google Drive to sync manually'
                      }
                      aria-label="Sync library to Google Drive"
                    >
                      {driveSyncing ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Cloud className="w-3.5 h-3.5" />
                      )}
                      <span className="hidden sm:inline">{driveSyncing ? 'Syncing…' : 'Sync'}</span>
                    </button>
                  )}
                  {!isViewingShared && activeLibrary.passwordHash && (
                    <button
                      type="button"
                      onClick={() => {
                        setUnlockedLibraryIds((prev) => {
                          const next = new Set(prev);
                          next.delete(activeLibrary.id);
                          return next;
                        });
                        setDrawerState(null);
                      }}
                      className="h-8 px-2 sm:px-2.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5"
                      title="Lock this library"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Lock</span>
                    </button>
                  )}
                  {!isViewingShared && (
                    <button
                      type="button"
                      onClick={() => setDesignerLibId(activeLibrary.id)}
                      className="h-8 px-2 sm:px-2.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5"
                      title="Edit fields and library settings"
                    >
                      <Wrench className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Design</span>
                    </button>
                  )}
                  {(!isViewingShared || activeSharedEntry?.canAdd) && (
                    <button
                      type="button"
                      onClick={() =>
                        setDrawerState({
                          libraryId: activeLibrary.id,
                          recordId: null,
                          isNew: true,
                        })
                      }
                      className="h-8 px-2.5 sm:px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 shrink-0"
                      aria-label={`New ${activeLibrary.singularName}`}
                    >
                      <Plus className="w-4 h-4" />
                      <span className="hidden sm:inline">New {activeLibrary.singularName}</span>
                    </button>
                  )}
                </div>
              </header>

              {/* Mobile view switcher bar */}
              <div className="md:hidden flex items-center gap-1 px-3 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-x-auto shrink-0">
                {PRIMARY_VIEW_TABS.map((t) => (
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
                {(() => {
                  const activeSched = SCHEDULE_VIEW_TABS.find((t) => t.id === activeView);
                  return (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setToolsMenuPos(null);
                        if (scheduleMenuPos) {
                          setScheduleMenuPos(null);
                          return;
                        }
                        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                        setScheduleMenuPos({
                          x: Math.max(8, Math.min(window.innerWidth - 180, rect.left)),
                          y: rect.bottom + 6,
                        });
                      }}
                      className={`h-7 px-2.5 rounded-md text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                        activeSched
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {activeSched ? activeSched.icon : <CalendarIcon className="w-3.5 h-3.5" />}
                      <span>{activeSched ? activeSched.label : 'Views'}</span>
                      <ChevronDown className="w-3 h-3 opacity-70" />
                    </button>
                  );
                })()}
                {(() => {
                  const activeTool = TOOL_VIEW_TABS.find((t) => t.id === activeView);
                  return (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setScheduleMenuPos(null);
                        if (toolsMenuPos) {
                          setToolsMenuPos(null);
                          return;
                        }
                        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                        setToolsMenuPos({
                          x: Math.max(8, Math.min(window.innerWidth - 180, rect.left)),
                          y: rect.bottom + 6,
                        });
                      }}
                      className={`h-7 px-2.5 rounded-md text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                        activeTool
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {activeTool ? activeTool.icon : <FileSpreadsheet className="w-3.5 h-3.5" />}
                      <span>{activeTool ? activeTool.label : 'Tools'}</span>
                      <ChevronDown className="w-3 h-3 opacity-70" />
                    </button>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => setViewLocked((v) => !v)}
                  title={viewLocked ? 'Unlock view interactions' : 'Lock view (scroll only)'}
                  aria-label={viewLocked ? 'Unlock view' : 'Lock view'}
                  className={`h-7 px-2 rounded-md text-[12px] font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                    viewLocked
                      ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {viewLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                  <span>{viewLocked ? 'Locked' : 'Lock'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLibraryInfoOpen(true)}
                  title="Library info & storage size"
                  aria-label="Library info"
                  className="h-7 px-2 rounded-md text-[12px] font-medium inline-flex items-center gap-1 whitespace-nowrap text-[var(--text-secondary)] shrink-0 cursor-pointer"
                >
                  <Info className="w-3.5 h-3.5" />
                  <span>Info</span>
                </button>
              </div>

              {scheduleMenuPos &&
                createPortal(
                  <div
                    style={{ left: scheduleMenuPos.x, top: scheduleMenuPos.y }}
                    onClick={(e) => e.stopPropagation()}
                    className="fixed z-[90] w-44 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xl py-1 text-[12.5px]"
                  >
                    {SCHEDULE_VIEW_TABS.map((t) => {
                      const active = activeView === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setActiveView(t.id);
                            setScheduleMenuPos(null);
                          }}
                          className={`w-full px-3 py-2 text-left flex items-center gap-2 cursor-pointer ${
                            active
                              ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                              : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          {t.icon}
                          <span>{t.label}</span>
                        </button>
                      );
                    })}
                  </div>,
                  document.body
                )}

              {toolsMenuPos &&
                createPortal(
                  <div
                    style={{ left: toolsMenuPos.x, top: toolsMenuPos.y }}
                    onClick={(e) => e.stopPropagation()}
                    className="fixed z-[90] w-44 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xl py-1 text-[12.5px]"
                  >
                    {TOOL_VIEW_TABS.map((t) => {
                      const active = activeView === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setActiveView(t.id);
                            setToolsMenuPos(null);
                          }}
                          className={`w-full px-3 py-2 text-left flex items-center gap-2 cursor-pointer ${
                            active
                              ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                              : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          {t.icon}
                          <span>{t.label}</span>
                        </button>
                      );
                    })}
                    {(isViewingShared || (activeLibrary && ownedSharedIds.has(toSafeFirestoreId(activeLibrary.id)))) && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveView('feed');
                          setToolsMenuPos(null);
                        }}
                        className={`w-full px-3 py-2 text-left flex items-center gap-2 cursor-pointer ${
                          activeView === 'feed'
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                            : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        <Rss className="w-3.5 h-3.5" />
                        <span>Activity Feed</span>
                      </button>
                    )}
                    <div className="my-1 border-t border-[var(--border-subtle)]" />
                    <button
                      type="button"
                      onClick={() => {
                        setToolsMenuPos(null);
                        setPublicFormModalOpen(true);
                      }}
                      className="w-full px-3 py-2 text-left flex items-center gap-2 text-emerald-700 dark:text-emerald-300 hover:bg-[var(--bg-hover)] cursor-pointer"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>Public Form &amp; QR…</span>
                    </button>
                  </div>,
                  document.body
                )}

              {viewLocked && activeView !== 'excel' && (
                <div className="px-3 py-1.5 bg-[var(--warning-soft)] border-b border-[var(--warning)]/25 flex items-center justify-between gap-2 text-[11.5px] text-[var(--warning)] shrink-0">
                  <span className="inline-flex items-center gap-1.5 font-medium truncate">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    View locked — scroll only, taps &amp; edits disabled
                  </span>
                  <button
                    type="button"
                    onClick={() => setViewLocked(false)}
                    className="px-2 py-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--warning)]/35 text-[var(--text-primary)] font-semibold text-[11px] shrink-0 cursor-pointer hover:bg-[var(--bg-hover)]"
                  >
                    Unlock
                  </button>
                </div>
              )}

              {/* Active view content */}
              <div
                className={`flex-1 min-h-0 flex flex-col ${viewLocked && activeView !== 'excel' ? 'select-none' : ''}`}
                onClickCapture={
                  viewLocked && activeView !== 'excel'
                    ? (e) => {
                        e.stopPropagation();
                        e.preventDefault();
                      }
                    : undefined
                }
                onDoubleClickCapture={
                  viewLocked && activeView !== 'excel'
                    ? (e) => {
                        e.stopPropagation();
                        e.preventDefault();
                      }
                    : undefined
                }
                onSubmitCapture={
                  viewLocked && activeView !== 'excel'
                    ? (e) => {
                        e.stopPropagation();
                        e.preventDefault();
                      }
                    : undefined
                }
                onChangeCapture={
                  viewLocked && activeView !== 'excel'
                    ? (e) => {
                        e.stopPropagation();
                        e.preventDefault();
                      }
                    : undefined
                }
                onKeyDownCapture={
                  viewLocked && activeView !== 'excel'
                    ? (e) => {
                        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End'].includes(e.key)) {
                          return;
                        }
                        e.stopPropagation();
                        e.preventDefault();
                      }
                    : undefined
                }
              >
                {activeView === 'table' && (
                  <LibraryTableView
                    library={activeLibrary}
                    records={effectiveRecordsByLibrary[activeLibrary.id] || []}
                    allLibraries={effectiveLibraries}
                    allRecords={effectiveRecordsByLibrary}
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
                    onBulkDelete={
                      !isViewingShared || activeSharedEntry?.canDelete
                        ? (ids) => handleBulkDelete(activeLibrary.id, ids)
                        : undefined
                    }
                    onBulkDuplicate={
                      !isViewingShared || activeSharedEntry?.canAdd
                        ? (ids) => handleBulkDuplicate(activeLibrary.id, ids)
                        : undefined
                    }
                    onBulkUpdateField={
                      !isViewingShared || activeSharedEntry?.canEdit
                        ? (ids, fieldKey, value) => handleBulkUpdateField(activeLibrary.id, ids, fieldKey, value)
                        : undefined
                    }
                    onPrintRecords={(rows, includeAttachments) =>
                      handlePrintRecords(activeLibrary, rows, includeAttachments)
                    }
                    onOpenReport={(rows) => {
                      setReportScope({
                        libraryId: activeLibrary.id,
                        recordIds: rows.map((r) => r.__id),
                      });
                      setActiveView('reports');
                    }}
                    onNotify={showToast}
                    fileManifest={driveFileManifest}
                    favoriteRecordIds={
                      new Set(
                        favorites
                          .filter((f) => f.libraryId === activeLibrary.id)
                          .map((f) => f.recordId)
                      )
                    }
                    onToggleFavorite={(recId) => handleToggleFavorite(activeLibrary.id, recId)}
                    sharedLibraryId={
                      isViewingShared
                        ? activeSharedEntry?.libraryId
                        : ownedSharedIds.has(toSafeFirestoreId(activeLibrary.id))
                          ? toSafeFirestoreId(activeLibrary.id)
                          : undefined
                    }
                    onOpenComments={() => setCommentsModalOpen(true)}
                    commentCount={activeLibraryCommentCount}
                  />
                )}

                {activeView === 'kanban' && (
                  <LibraryKanbanView
                    library={activeLibrary}
                    records={effectiveRecordsByLibrary[activeLibrary.id] || []}
                    allLibraries={effectiveLibraries}
                    allRecords={effectiveRecordsByLibrary}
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
                    onNotify={showToast}
                    fileManifest={driveFileManifest}
                    sharedLibraryId={
                      isViewingShared
                        ? activeSharedEntry?.libraryId
                        : ownedSharedIds.has(toSafeFirestoreId(activeLibrary.id))
                          ? toSafeFirestoreId(activeLibrary.id)
                          : undefined
                    }
                    onOpenComments={() => setCommentsModalOpen(true)}
                    commentCount={activeLibraryCommentCount}
                  />
                )}

                {activeView === 'gallery' && (
                  <LibraryGalleryView
                    library={activeLibrary}
                    records={effectiveRecordsByLibrary[activeLibrary.id] || []}
                    allLibraries={effectiveLibraries}
                    allRecords={effectiveRecordsByLibrary}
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
                    onBulkDelete={
                      !isViewingShared || activeSharedEntry?.canDelete
                        ? (ids) => handleBulkDelete(activeLibrary.id, ids)
                        : undefined
                    }
                    onBulkDuplicate={
                      !isViewingShared || activeSharedEntry?.canAdd
                        ? (ids) => handleBulkDuplicate(activeLibrary.id, ids)
                        : undefined
                    }
                    onBulkUpdateField={
                      !isViewingShared || activeSharedEntry?.canEdit
                        ? (ids, fieldKey, value) => handleBulkUpdateField(activeLibrary.id, ids, fieldKey, value)
                        : undefined
                    }
                    onPrintRecords={(rows, includeAttachments) =>
                      handlePrintRecords(activeLibrary, rows, includeAttachments)
                    }
                    onOpenReport={(rows) => {
                      setReportScope({
                        libraryId: activeLibrary.id,
                        recordIds: rows.map((r) => r.__id),
                      });
                      setActiveView('reports');
                    }}
                    onNotify={showToast}
                    fileManifest={driveFileManifest}
                    sharedLibraryId={
                      isViewingShared
                        ? activeSharedEntry?.libraryId
                        : ownedSharedIds.has(toSafeFirestoreId(activeLibrary.id))
                          ? toSafeFirestoreId(activeLibrary.id)
                          : undefined
                    }
                    onOpenComments={() => setCommentsModalOpen(true)}
                    commentCount={activeLibraryCommentCount}
                  />
                )}

                {activeView === 'calendar' && (
                  <CalendarView
                    mode="library"
                    library={activeLibrary}
                    allLibraries={effectiveLibraries}
                    allRecords={effectiveRecordsByLibrary}
                    onOpenRecord={(libId, row) => handleJumpToRecord(libId, row.__id)}
                    onNewRecordForDate={(libId, fieldKey, isoDate) =>
                      setDrawerState({
                        libraryId: libId,
                        recordId: null,
                        isNew: true,
                        preset: { [fieldKey]: isoDate },
                      })
                    }
                    onOpenComments={() => setCommentsModalOpen(true)}
                    commentCount={activeLibraryCommentCount}
                    onUpdateRecordDate={(libId, recId, fieldKey, newDateKey) => {
                      handleUpdateRecordField(libId, recId, fieldKey, newDateKey);
                      showToast(`Rescheduled to ${newDateKey}`);
                    }}
                  />
                )}

                {activeView === 'timeline' && (
                  <TimelineGanttView
                    library={activeLibrary}
                    records={effectiveRecordsByLibrary[activeLibrary.id] || []}
                    onSelectRecord={(row) =>
                      setDrawerState({ libraryId: activeLibrary.id, recordId: row.__id, isNew: false })
                    }
                    onNewRecord={(preset) =>
                      setDrawerState({ libraryId: activeLibrary.id, recordId: null, isNew: true, preset })
                    }
                    onOpenComments={() => setCommentsModalOpen(true)}
                    commentCount={activeLibraryCommentCount}
                  />
                )}

                {activeView === 'matrix' && (
                  <MatrixView
                    library={activeLibrary}
                    records={effectiveRecordsByLibrary[activeLibrary.id] || []}
                    onOpenRecord={(row) =>
                      setDrawerState({ libraryId: activeLibrary.id, recordId: row.__id, isNew: false })
                    }
                    onSendToSharedChat={(payload) =>
                      handleSendToSharedChat(payload, activeLibrary.id)
                    }
                    onSendToAiAssistant={(payload) =>
                      handleSendToAiAssistant(payload, activeLibrary.id)
                    }
                  />
                )}

                {activeView === 'reports' && (
                  <ReportsView
                    library={activeLibrary}
                    records={effectiveRecordsByLibrary[activeLibrary.id] || []}
                    allLibraries={effectiveLibraries}
                    allRecords={effectiveRecordsByLibrary}
                    fileManifest={driveFileManifest}
                    selectedRecordIds={
                      reportScope?.libraryId === activeLibrary.id ? reportScope.recordIds : null
                    }
                    onClearSelectedRecords={() => setReportScope(null)}
                    onOpenComments={() => setCommentsModalOpen(true)}
                    commentCount={activeLibraryCommentCount}
                    onSendToSharedChat={(payload) =>
                      handleSendToSharedChat(payload, activeLibrary.id)
                    }
                    onSendToAiAssistant={(payload) =>
                      handleSendToAiAssistant(payload, activeLibrary.id)
                    }
                    incomingExcelTable={incomingExcelTable}
                    onClearIncomingExcelTable={() => setIncomingExcelTable(null)}
                    onNotify={showToast}
                  />
                )}

                {activeView === 'charts' && (
                  <LibraryChartsPanel
                    mode="library"
                    library={activeLibrary}
                    allLibraries={libraries}
                    allRecords={recordsByLibrary}
                    savedCharts={savedCharts}
                    onSaveChart={handleSaveOrUpdateChart}
                    onToggleDashboard={(id) =>
                      setSavedCharts((prev) =>
                        prev.map((x) =>
                          x.id === id ? { ...x, onDashboard: x.onDashboard === false } : x
                        )
                      )
                    }
                    onDeleteChart={(id) => {
                      persistTombstones({
                        ...driveTombstones,
                        charts: { ...driveTombstones.charts, [id]: new Date().toISOString() },
                      });
                      setSavedCharts((prev) => prev.filter((x) => x.id !== id));
                    }}
                    onOpenComments={() => setCommentsModalOpen(true)}
                    commentCount={activeLibraryCommentCount}
                  />
                )}

                {activeView === 'split' && (
                  <SplitLibraryView
                    library={activeLibrary}
                    records={effectiveRecordsByLibrary[activeLibrary.id] || []}
                    onEditRecord={(row) =>
                      setDrawerState({ libraryId: activeLibrary.id, recordId: row.__id, isNew: false })
                    }
                    onConfigureSplit={() => setDesignerLibId(activeLibrary.id)}
                  />
                )}

                {activeView === 'feed' &&
                  (isViewingShared || ownedSharedIds.has(toSafeFirestoreId(activeLibrary.id))) && (
                    <FeedActivityView
                      library={activeLibrary}
                      records={effectiveRecordsByLibrary[activeLibrary.id] || []}
                      sharedLibraryId={
                        isViewingShared
                          ? activeSharedEntry?.libraryId
                          : toSafeFirestoreId(activeLibrary.id)
                      }
                      onOpenRecord={(row) =>
                        setDrawerState({ libraryId: activeLibrary.id, recordId: row.__id, isNew: false })
                      }
                      onOpenChat={() => setCommentsModalOpen(true)}
                    />
                  )}

                {activeView === 'slides' && (
                  <SlidesPresentationView
                    library={activeLibrary}
                    records={effectiveRecordsByLibrary[activeLibrary.id] || []}
                    onEditRecord={(row) =>
                      setDrawerState({ libraryId: activeLibrary.id, recordId: row.__id, isNew: false })
                    }
                  />
                )}

                {activeView === 'excel' && (
                  <ExcelWorkspaceView
                    library={activeLibrary}
                    records={effectiveRecordsByLibrary[activeLibrary.id] || []}
                    savedWorkbook={activeSavedWorkbook}
                    onSavedWorkbook={(wb) => setActiveSavedWorkbook(wb)}
                    onNotify={showToast}
                    onSendToSharedChat={(payload) =>
                      handleSendToSharedChat(payload, activeLibrary.id)
                    }
                    onSendToAiAssistant={(payload) =>
                      handleSendToAiAssistant(payload, activeLibrary.id)
                    }
                    onSendToReports={(table) => {
                      setIncomingExcelTable(table);
                      setActiveView('reports');
                    }}
                    onAddToDoc={(doc) => {
                      setActiveSavedDoc(doc);
                      setActiveView('doc');
                    }}
                  />
                )}

                {activeView === 'doc' && (
                  <DocumentWorkspaceView
                    initialDoc={activeSavedDoc}
                    charts={savedCharts.map((c) => ({ id: c.id, title: c.title, libraryId: c.libraryId }))}
                    onSaved={(doc) => setActiveSavedDoc(doc)}
                    onNotify={showToast}
                    onClose={() => setActiveView('table')}
                  />
                )}
              </div>
              {publicFormModalOpen && (
                <SharePublicModal
                  open={publicFormModalOpen}
                  mode="form"
                  library={activeLibrary}
                  records={effectiveRecordsByLibrary[activeLibrary.id] || []}
                  onClose={() => setPublicFormModalOpen(false)}
                  onNotify={showToast}
                />
              )}
            </div>
          )
        )}

        {/* GLOBAL EXCEL WORKBOOKS HUB */}
        {activePage === 'excel_hub' &&
          (studioEditorMode === 'excel' && (libraries[0] || INITIAL_LIBRARIES[0]) ? (
            <div className="flex flex-col h-full min-h-0">
              <div className="px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setStudioEditorMode('none')}
                  className="text-[12.5px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
                >
                  ← Back to Excel Workbooks
                </button>
              </div>
              <div className="flex-1 min-h-0">
                <ExcelWorkspaceView
                  library={
                    libraries.find((l) => l.id === activeSavedWorkbook?.sourceLibraryId) ||
                    libraries[0] ||
                    INITIAL_LIBRARIES[0]
                  }
                  records={
                    recordsByLibrary[
                      activeSavedWorkbook?.sourceLibraryId || libraries[0]?.id || ''
                    ] || []
                  }
                  savedWorkbook={activeSavedWorkbook}
                  onSavedWorkbook={(wb) => setActiveSavedWorkbook(wb)}
                  onNotify={showToast}
                  onSendToReports={(table) => {
                    const targetLib = libraries[0] || INITIAL_LIBRARIES[0];
                    setIncomingExcelTable(table);
                    setActiveLibraryId(targetLib.id);
                    setActiveView('reports');
                    setStudioEditorMode('none');
                    setActivePage('library');
                  }}
                  onAddToDoc={(doc) => {
                    setActiveSavedDoc(doc);
                    setStudioEditorMode('doc');
                    setActivePage('docs_hub');
                  }}
                />
              </div>
            </div>
          ) : (
            <WorkspaceStudioView
              mode="excel"
              onOpenWorkbook={(wb) => {
                setActiveSavedWorkbook(wb);
                setStudioEditorMode('excel');
              }}
              onOpenDocument={(doc) => {
                setActiveSavedDoc(doc);
                setStudioEditorMode('doc');
                setActivePage('docs_hub');
              }}
              onOpenSyncSettings={() => {
                setSettingsInitialTab('sync');
                setActivePage('settings');
              }}
              onNotify={showToast}
            />
          ))}

        {/* GLOBAL DOCUMENTS HUB */}
        {activePage === 'docs_hub' &&
          (studioEditorMode === 'doc' ? (
            <div className="h-full p-2 sm:p-4 overflow-hidden">
              <DocumentWorkspaceView
                initialDoc={activeSavedDoc}
                charts={savedCharts.map((c) => ({ id: c.id, title: c.title, libraryId: c.libraryId }))}
                onSaved={(doc) => setActiveSavedDoc(doc)}
                onNotify={showToast}
                onClose={() => setStudioEditorMode('none')}
              />
            </div>
          ) : (
            <WorkspaceStudioView
              mode="docs"
              onOpenWorkbook={(wb) => {
                setActiveSavedWorkbook(wb);
                setStudioEditorMode('excel');
                setActivePage('excel_hub');
              }}
              onOpenDocument={(doc) => {
                setActiveSavedDoc(doc);
                setStudioEditorMode('doc');
              }}
              onOpenSyncSettings={() => {
                setSettingsInitialTab('sync');
                setActivePage('settings');
              }}
              onNotify={showToast}
            />
          ))}

        {/* GLOBAL CALENDAR */}
        {activePage === 'calendar' && (
          <CalendarView
            mode="global"
            allLibraries={libraries}
            allRecords={recordsByLibrary}
            onOpenRecord={(libId, row) => handleJumpToRecord(libId, row.__id)}
            onUpdateRecordDate={(libId, recId, fieldKey, newDateKey) => {
              handleUpdateRecordField(libId, recId, fieldKey, newDateKey);
              showToast(`Rescheduled to ${newDateKey}`);
            }}
          />
        )}

        {/* GLOBAL CHARTS */}
        {activePage === 'charts' && (
          <LibraryChartsPanel
            mode="global"
            allLibraries={libraries}
            allRecords={recordsByLibrary}
            savedCharts={savedCharts}
            onSaveChart={handleSaveOrUpdateChart}
            onToggleDashboard={(id) =>
              setSavedCharts((prev) =>
                prev.map((x) =>
                  x.id === id ? { ...x, onDashboard: x.onDashboard === false } : x
                )
              )
            }
            onDeleteChart={(id) => {
              persistTombstones({
                ...driveTombstones,
                charts: { ...driveTombstones.charts, [id]: new Date().toISOString() },
              });
              setSavedCharts((prev) => prev.filter((x) => x.id !== id));
            }}
          />
        )}

        {/* SETTINGS */}
        {activePage === 'settings' && (
          <WorkspaceSettings
            key={settingsKey}
            initialTab={settingsInitialTab}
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
            driveUserEmail={driveUserEmail}
            driveConnected={driveConnected}
            driveSyncing={driveSyncing}
            driveSyncStatus={driveSyncStatus}
            driveLastSynced={driveLastSynced}
            driveError={driveError}
            driveFileName={SYNC_FILE_NAME}
            driveFilesFolderName={SYNC_FILES_FOLDER_NAME}
            driveFileManifest={driveFileManifest}
            isOnline={isOnline}
            pendingSync={pendingSync}
            onConnectDrive={() => handleConnectDrive()}
            onSwitchDriveAccount={handleSwitchDriveAccount}
            onDisconnectDrive={handleDisconnectDrive}
            onPushDrive={() => handlePushDrive()}
            onPullDrive={handlePullDrive}
            onCheckPendingSync={handleCheckPendingSync}
            onCancelPendingSync={handleCancelPendingSync}
            recycleBin={recycleBin}
            onRestoreFromBin={handleRestoreFromBin}
            onDeleteFromBin={handleDeleteFromBin}
            onEmptyRecycleBin={handleEmptyRecycleBin}
            onOpenLibrary={(libId) => {
              const target = libraries.find((l) => l.id === libId);
              if (target) {
                setActiveLibraryId(libId);
                setActiveView(target.defaultView);
                setActivePage('library');
              }
            }}
            automations={automations}
            automationLogs={automationLogs}
            onCreateAutomation={(a) => handleCreateAutomation(a)}
            onUpdateAutomation={(a) => handleUpdateAutomation(a)}
            onDeleteAutomation={(id) => handleDeleteAutomation(id)}
            onToggleAutomation={(id) => handleToggleAutomation(id)}
            onRunAutomationNow={(id, inputs) => handleRunAutomationNow(id, inputs)}
            onClearAutomationLogs={handleClearAutomationLogs}
            onSendToSharedChat={(libId, payload) => handleSendToSharedChat(payload, libId)}
            onSendToAiAssistant={(libId, payload) => handleSendToAiAssistant(payload, libId)}
            fbUser={fbUser}
            liveFlowCallbacks={liveFlowCallbacks}
            onOpenRecord={handleNavigateFlowTarget}
          />
        )}

        {/* ABOUT & SUPPORT */}
        {activePage === 'about' && (
          <AboutPage onReplayOnboarding={() => setOnboardingOpen(true)} />
        )}

        {/* AI ASSISTANT */}
        {activePage === 'assistant' && (
          <AIAssistantView
            libraries={assistantLibraries}
            recordsByLibrary={assistantRecordsByLibrary}
            customGroupNames={customGroupNames}
            savedCharts={savedCharts}
            unlockedLibraryIds={unlockedLibraryIds}
            sharedCommentsByLibrary={sharedCommentsByLibrary}
            sharedLibrariesMeta={assistantSharedLibsMeta}
            onRefreshSharedChats={fbUser && isOnline ? refreshAllSharedChats : undefined}
            onSaveRecord={handleSaveRecord}
            onJumpToRecord={handleJumpToRecord}
            onSaveChart={handleSaveOrUpdateChart}
            onCreateLibrary={handleAiCreateLibrary}
            onUpdateLibrary={handleAiUpdateLibrary}
            onDeleteLibrary={handleAiDeleteLibrary}
            onCreateGroup={handleAiCreateGroup}
            onRenameGroup={handleAiRenameGroup}
            onDeleteGroup={handleAiDeleteGroup}
            automations={automations}
            onCreateAutomation={handleCreateAutomation}
            onUpdateAutomation={handleUpdateAutomation}
            onToggleAutomation={handleToggleAutomation}
            onRunAutomation={handleRunAutomationNow}
            onDeleteAutomation={handleDeleteAutomation}
            liveFlowCallbacks={liveFlowCallbacks}
            fbUser={fbUser}
            initialDraft={aiSeedDraft}
            onClearInitialDraft={() => setAiSeedDraft(null)}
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
          initialDraftOverride={drawerState.draftOverride}
          isChildReturnFlow={Boolean(drawerState.isChildReturnFlow)}
          canGoBack={drawerHistory.length > 0}
          backLabel={drawerHistory[drawerHistory.length - 1]?.label}
          onBack={() => {
            setDrawerHistory((h) => {
              if (h.length === 0) return h;
              const prev = h[h.length - 1];
              setActiveLibraryId(prev.libraryId);
              setActivePage('library');
              setDrawerState({
                libraryId: prev.libraryId,
                recordId: prev.recordId,
                isNew: prev.isNew,
                preset: prev.preset,
                draftOverride: prev.draftOverride,
                isChildReturnFlow: prev.isChildReturnFlow,
              });
              return h.slice(0, -1);
            });
          }}
          siblingIds={drawerRecords.map((r) => r.__id)}
          allLibraries={effectiveLibraries}
          allRecords={effectiveRecordsByLibrary}
          liveFlowCallbacks={liveFlowCallbacks}
          onClose={() => {
            setDrawerHistory([]);
            setDrawerState(null);
          }}
          onSave={async (draft, isNew, existingId, keepOpen) => {
            const res = await handleSaveRecord(drawerLibrary.id, draft, isNew, existingId, {
              keepOpen: Boolean(keepOpen) && !drawerState.isChildReturnFlow,
            });
            if (res && res.ok && drawerState.isChildReturnFlow && drawerHistory.length > 0) {
              const prev = drawerHistory[drawerHistory.length - 1];
              const patchedDraft =
                prev.relationFieldKey && res.recordId && prev.draftOverride
                  ? { ...prev.draftOverride, [prev.relationFieldKey]: res.recordId }
                  : prev.draftOverride;
              setDrawerHistory((h) => h.slice(0, -1));
              setActiveLibraryId(prev.libraryId);
              setActivePage('library');
              setDrawerState({
                libraryId: prev.libraryId,
                recordId: prev.recordId,
                isNew: prev.isNew,
                preset: prev.preset,
                draftOverride: patchedDraft,
                isChildReturnFlow: prev.isChildReturnFlow,
              });
            } else if (res && res.ok && !keepOpen) {
              setDrawerHistory([]);
            }
            return res;
          }}
          onDelete={(id) => handleDeleteRecord(drawerLibrary.id, id)}
          onDuplicate={(row) => handleDuplicateRecord(drawerLibrary.id, row)}
          onNavigateRecord={(id) =>
            setDrawerState({ libraryId: drawerLibrary.id, recordId: id, isNew: false })
          }
          onJumpToRecord={handleJumpToRecord}
          onOpenDirectChild={(childLibId, parentDraft, existingChildId, relationFieldKey) => {
            setDrawerHistory((h) => [
              ...h,
              {
                ...drawerState,
                draftOverride: parentDraft,
                relationFieldKey,
                label: drawerLibrary.singularName || drawerLibrary.name,
              },
            ]);
            setActiveLibraryId(childLibId);
            setActivePage('library');
            setDrawerState({
              libraryId: childLibId,
              recordId: existingChildId || null,
              isNew: !existingChildId,
              isChildReturnFlow: true,
            });
          }}
          onAddLinkedChild={(childLibId, fkKey, parentId) => {
            setDrawerHistory((h) => [
              ...h,
              {
                ...drawerState,
                label: drawerLibrary.singularName || drawerLibrary.name,
              },
            ]);
            setActiveLibraryId(childLibId);
            setActivePage('library');
            setDrawerState({
              libraryId: childLibId,
              recordId: null,
              isNew: true,
              preset: { [fkKey]: parentId },
              isChildReturnFlow: true,
            });
          }}
          onAddFieldChoice={(fieldId, newOption) =>
            handleAddFieldChoice(drawerLibrary.id, fieldId, newOption)
          }
          isFavorite={
            drawerRecord
              ? favorites.some(
                  (f) => f.libraryId === drawerLibrary.id && f.recordId === drawerRecord.__id
                )
              : false
          }
          onToggleFavorite={
            drawerRecord
              ? () => handleToggleFavorite(drawerLibrary.id, drawerRecord.__id)
              : undefined
          }
          revisions={
            drawerRecord
              ? revisionsByRecord[`${drawerLibrary.id}::${drawerRecord.__id}`] || []
              : []
          }
          onRollbackRevision={
            drawerRecord
              ? async (entry) => {
                  const nextDraft: Record<string, CellValue> = {};
                  for (const k of Object.keys(drawerRecord)) {
                    if (!k.startsWith('__')) nextDraft[k] = drawerRecord[k] as CellValue;
                  }
                  for (const ch of entry.changes) {
                    nextDraft[ch.fieldKey] = (ch.oldValue ?? '') as CellValue;
                  }
                  const res = await handleSaveRecord(
                    drawerLibrary.id,
                    nextDraft,
                    false,
                    drawerRecord.__id
                  );
                  if (res?.ok) {
                    showToast(`Rolled back ${entry.changes.length} field${entry.changes.length === 1 ? '' : 's'}`);
                  }
                }
              : undefined
          }
        />
      )}

      {/* Field & Library Designer Modal */}
      {designerLibrary && (
        <FieldDesignerModal
          library={designerLibrary}
          allLibraries={libraries}
          customGroupNames={customGroupNames}
          recordCount={(recordsByLibrary[designerLibrary.id] || []).length}
          onClose={() => setDesignerLibId(null)}
          onSaveLibrary={handleSaveLibraryDesign}
          onDeleteLibrary={handleDeleteLibrary}
          onCopyLibrary={(source, opts) => handleCopyLibrary(source, opts)}
        />
      )}

      {/* Share Library & Permissions Modal (Firestore) */}
      {shareModalOpen && activeLibrary && (
        <ShareLibraryModal
          library={activeLibrary}
          records={effectiveRecordsByLibrary[activeLibrary.id] || []}
          user={fbUser}
          isPublished={isViewingShared || ownedSharedIds.has(toSafeFirestoreId(activeLibrary.id))}
          sharedEntry={isViewingShared ? activeSharedEntry : null}
          onClose={() => setShareModalOpen(false)}
          onPublished={(libId) => {
            setOwnedSharedIds((prev) => new Set(prev).add(libId));
          }}
          onUnshared={(libId) => {
            setOwnedSharedIds((prev) => {
              const next = new Set(prev);
              next.delete(libId);
              return next;
            });
          }}
          onLeftShared={() => {
            setActiveSharedEntry(null);
            setActivePage('home');
          }}
          onCopyStructure={(lib) => handleCopyLibrary(lib, { includeRecords: false, fromShared: true })}
          onNotify={showToast}
        />
      )}

      {/* Library Team Chat / Comments Modal (Firestore) */}
      {commentsModalOpen && activeLibrary && (
        <LibraryCommentsModal
          library={activeLibrary}
          sharedLibraryId={activeSharedLibraryFirestoreId}
          user={fbUser}
          isOwner={!isViewingShared}
          initialDraft={chatSeedDraft}
          onClose={() => {
            setCommentsModalOpen(false);
            setChatSeedDraft('');
          }}
          onOpenShare={() => setShareModalOpen(true)}
          onNotify={showToast}
        />
      )}

      {/* New Library Modal */}
      {newLibOpen && (
        <NewLibraryModal
          initialTemplateId={newLibTemplateId || undefined}
          initialGroup={newLibInitialGroup}
          existingGroups={existingGroups}
          onClose={() => {
            setNewLibOpen(false);
            setNewLibTemplateId(null);
            setNewLibInitialGroup(undefined);
          }}
          onCreate={(lib, sampleRecords) => handleCreateLibrary(lib, undefined, sampleRecords)}
        />
      )}
      {/* New shared chat message popup */}
      {chatPopup && (
        <div
          role="alert"
          className="fixed bottom-16 right-4 z-[82] w-[min(340px,calc(100vw-2rem))] rounded-2xl bg-[var(--bg-elevated)] border border-[var(--accent)]/40 shadow-2xl p-3.5 space-y-2 print:hidden"
        >
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <MessageSquare className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">
                  {chatPopup.sender}
                </span>
                <button
                  type="button"
                  onClick={() => setChatPopup(null)}
                  className="p-0.5 rounded text-[var(--text-faint)] hover:text-[var(--text-primary)] cursor-pointer"
                  aria-label="Dismiss chat notification"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="text-[10.5px] font-medium text-[var(--accent)] truncate">
                {chatPopup.libraryName} · New message
              </div>
              <p className="text-[12px] text-[var(--text-secondary)] line-clamp-2 mt-0.5">
                {chatPopup.text}
              </p>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => {
                setChatPopupEnabled(false);
                try {
                  localStorage.setItem('fb_v2_chat_popup_enabled', 'false');
                } catch {
                  // ignore
                }
                setChatPopup(null);
              }}
              className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Mute popups
            </button>
            <button
              type="button"
              onClick={() => {
                setCommentsModalOpen(true);
                setChatPopup(null);
              }}
              className="h-7 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[11.5px] font-semibold cursor-pointer"
            >
              Open Chat
            </button>
          </div>
        </div>
      )}

      {/* Transient toast notification (clickable when linked to a record or screen) */}
      {toast && (
        <div
          role="status"
          onClick={() => {
            if (toastTarget) {
              handleNavigateFlowTarget(toastTarget);
              setToast(null);
              setToastTarget(null);
            }
          }}
          className={`fixed bottom-4 right-4 z-[80] flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] shadow-xl text-[13px] font-medium text-[var(--text-primary)] print:hidden ${
            toastTarget ? 'cursor-pointer hover:border-[var(--accent)]' : ''
          }`}
        >
          <CheckCircle2 className="w-4 h-4 text-[var(--success)] shrink-0" />
          <span>{toast}</span>
          {toastTarget && (
            <span className="text-[11.5px] font-semibold text-[var(--accent)] ml-1">
              Open →
            </span>
          )}
        </div>
      )}

      {/* Printable PDF Export root (hidden on screen, rendered by @media print) */}
      {printJob && (
        <div id="fb-print-root" className="hidden print:block p-6 bg-white text-black space-y-6">
          <div className="border-b border-gray-300 pb-3">
            <h1 className="text-xl font-bold">{printJob.library.name}</h1>
            <p className="text-xs text-gray-600">
              Exported {printJob.rows.length} record{printJob.rows.length === 1 ? '' : 's'} ·{' '}
              {new Date().toLocaleString()}
            </p>
          </div>
          {printJob.rows.map((row) => (
            <div key={row.__id} className="border border-gray-300 rounded-lg p-4 space-y-2 break-inside-avoid">
              <h2 className="text-base font-bold">
                {summarizeRecordTitle(printJob.library, row)}
              </h2>
              <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs">
                {printJob.library.fields.map((f) => {
                  if (isLayoutFieldType(f.type)) return null;
                  const val = row[f.key];
                  if (val === undefined || val === null || val === '') return null;
                  if (f.type === 'password') {
                    return (
                      <div key={f.id}>
                        <span className="font-semibold text-gray-600">{f.label}: </span>
                        <span>••••••••</span>
                      </div>
                    );
                  }
                  if (isMediaAsset(val)) {
                    if (!printJob.includeAttachments) return null;
                    const asset = val as MediaAsset;
                    const fileLabel = getDisplayAttachmentName(asset, driveFileManifest);
                    return (
                      <div key={f.id} className="col-span-2 pt-1">
                        <div className="font-semibold text-gray-600">{f.label}: {fileLabel}</div>
                        {asset.mime.startsWith('image/') && asset.dataUrl && (
                          <img
                            src={asset.dataUrl}
                            alt={fileLabel}
                            className="mt-1 max-h-40 rounded border border-gray-200 object-contain"
                          />
                        )}
                      </div>
                    );
                  }
                  return (
                    <div key={f.id} className={f.type === 'textarea' ? 'col-span-2' : ''}>
                      <span className="font-semibold text-gray-600">{f.label}: </span>
                      <span className="whitespace-pre-wrap">
                        {renderFieldValueForPdf(f, val)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      <QuickJumpModal
        open={quickJumpOpen}
        onClose={() => setQuickJumpOpen(false)}
        libraries={libraries}
        recordsByLibrary={recordsByLibrary}
        savedCharts={savedCharts}
        summaries={dashboardSummaries}
        reminderCount={workspaceReminders.length}
        onNavigate={(page) => {
          if (page === 'settings') {
            setSettingsInitialTab('libraries');
            setSettingsKey((k) => k + 1);
          }
          setActiveSharedEntry(null);
          handleNavigate(page);
        }}
        onOpenSettingsTab={(tab) => {
          setSettingsInitialTab(tab);
          setSettingsKey((k) => k + 1);
          setActiveSharedEntry(null);
          handleNavigate('settings');
        }}
        onSelectLibrary={(id) => {
          setActiveSharedEntry(null);
          handleSelectLibrary(id);
        }}
        onJumpToRecord={(libId, recId) => {
          setActiveSharedEntry(null);
          handleJumpToRecord(libId, recId);
        }}
        onOpenReminders={() => setRemindersOpen(true)}
      />

      <RemindersModal
        open={remindersOpen}
        onClose={() => setRemindersOpen(false)}
        reminders={workspaceReminders}
        onJumpToRecord={(libId, recId) => {
          setActiveSharedEntry(null);
          handleJumpToRecord(libId, recId);
        }}
      />

      {/* Library Info Modal */}
      {libraryInfoOpen && activeLibrary && (() => {
        const rows = effectiveRecordsByLibrary[activeLibrary.id] || [];
        const dataFields = activeLibrary.fields.filter((f) => !isLayoutFieldType(f.type));
        const layoutFields = activeLibrary.fields.length - dataFields.length;
        const relationCount = dataFields.filter((f) => f.type === 'relation' || f.type === 'subform').length;
        let attachmentCount = 0;
        let attachmentBytes = 0;
        rows.forEach((r) => {
          Object.values(r).forEach((val) => {
            if (isMediaAsset(val)) {
              attachmentCount += 1;
              attachmentBytes += val.size || (val.dataUrl ? Math.round(val.dataUrl.length * 0.75) : 0);
            }
          });
        });
        const estJsonBytes = (() => {
          try {
            return new Blob([JSON.stringify({ library: activeLibrary, records: rows })]).size;
          } catch {
            return 0;
          }
        })();
        const fmtBytes = (b: number) =>
          b >= 1024 * 1024
            ? `${(b / (1024 * 1024)).toFixed(2)} MB`
            : b >= 1024
              ? `${(b / 1024).toFixed(1)} KB`
              : `${b} B`;

        return (
          <div
            className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-black/50"
            onClick={() => setLibraryInfoOpen(false)}
          >
            <div
              className="w-full max-w-md rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xl p-5 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-[16px] font-bold text-[var(--text-primary)] truncate">
                    {activeLibrary.name}
                  </h3>
                  <p className="text-[12px] text-[var(--text-muted)]">
                    {activeLibrary.group || 'Ungrouped'} · Library details &amp; size
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setLibraryInfoOpen(false)}
                  className="p-1 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)] cursor-pointer"
                  aria-label="Close library info"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {activeLibrary.description && (
                <p className="text-[12.5px] text-[var(--text-secondary)] leading-relaxed">
                  {activeLibrary.description}
                </p>
              )}
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { label: 'Records', value: rows.length.toLocaleString() },
                  { label: 'Estimated Size', value: fmtBytes(estJsonBytes) },
                  { label: 'Data Fields', value: String(dataFields.length) },
                  { label: 'Layout Blocks', value: String(layoutFields) },
                  { label: 'Attachments', value: `${attachmentCount} (${fmtBytes(attachmentBytes)})` },
                  { label: 'Links / Subforms', value: String(relationCount) },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
                  >
                    <div className="text-[11px] text-[var(--text-muted)]">{stat.label}</div>
                    <div className="text-[14px] font-semibold font-mono text-[var(--text-primary)] tabular-nums">
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setLibraryInfoOpen(false)}
                  className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-semibold cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Back Button Confirmation Modal */}
      {confirmExitOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/50"
          onClick={() => {
            setConfirmExitOpen(false);
            try {
              window.history.pushState({ fbGuard: true }, '', window.location.href);
            } catch {
              /* ignore */
            }
          }}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h3 className="text-[15.5px] font-bold text-[var(--text-primary)]">
                Leave Fieldbase?
              </h3>
              <p className="text-[12.5px] text-[var(--text-muted)] leading-relaxed">
                Your libraries and entries are safely stored on this device. Do you want to go back?
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmExitOpen(false);
                  try {
                    window.history.pushState({ fbGuard: true }, '', window.location.href);
                  } catch {
                    /* ignore */
                  }
                }}
                className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-semibold cursor-pointer"
              >
                Stay Here
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmExitOpen(false);
                  window.history.back();
                }}
                className="h-9 px-3.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[13px] font-medium text-[var(--text-secondary)] cursor-pointer"
              >
                Leave
              </button>
            </div>
          </div>
        </div>
      )}
      {conflictsOpen && syncConflicts.length > 0 && (
        <ConflictResolutionModal
          conflicts={syncConflicts}
          libraries={effectiveLibraries}
          onResolve={async (conflictId, resolvedRow) => {
            const target = syncConflicts.find((c) => c.id === conflictId);
            if (!target) return;
            const cleanDraft: Record<string, CellValue> = {};
            for (const k of Object.keys(resolvedRow)) {
              if (!k.startsWith('__')) cleanDraft[k] = resolvedRow[k] as CellValue;
            }
            const invited = sharedIndexEntries.find((e) => e.libraryId === target.libraryId);
            if (invited && fbUser) {
              try {
                await updateSharedRecord(fbUser, target.libraryId, resolvedRow);
                setSharedRecordsMap((prev) => {
                  const cur = prev[target.libraryId] || [];
                  const nextRows = cur.map((r) => (r.__id === resolvedRow.__id ? resolvedRow : r));
                  const next = { ...prev, [target.libraryId]: nextRows };
                  saveLocalJson(STORAGE_KEYS.sharedRecordsMap, next);
                  return next;
                });
                recordRevisionEntry(target.libraryId, target.recordId, target.remoteRow, resolvedRow, 'conflict_merge');
                showToast('Conflict resolved and synced');
              } catch {
                showToast('Failed to sync merged record');
              }
            } else {
              await handleSaveRecord(target.libraryId, cleanDraft, false, target.recordId);
            }
            setSyncConflicts((prev) => {
              const rest = prev.filter((c) => c.id !== conflictId);
              if (rest.length === 0) setConflictsOpen(false);
              return rest;
            });
          }}
          onDismiss={(conflictId) => {
            setSyncConflicts((prev) => {
              const rest = prev.filter((c) => c.id !== conflictId);
              if (rest.length === 0) setConflictsOpen(false);
              return rest;
            });
          }}
          onClose={() => setConflictsOpen(false)}
        />
      )}
      <OnboardingModal
        open={onboardingOpen}
        onClose={() => setOnboardingOpen(false)}
      />
    </div>
  );
}
