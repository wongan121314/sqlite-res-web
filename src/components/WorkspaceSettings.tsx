/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  CloudOff,
  Database,
  Download,
  KeyRound,
  Lock,
  MessageSquare,
  Moon,
  Network,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Sun,
  Terminal,
  Trash2,
  Unlock,
  Upload,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import {
  AutomationDef,
  AutomationLogEntry,
  CellValue,
  LibraryDef,
  PendingSyncState,
  RecordRow,
  RecycleBinItem,
} from '../types/database';
import { LibraryIcon } from './LibraryIcon';
import { PWAInstallButton } from './PWAInstallButton';
import { InfoTooltip } from './InfoTooltip';
import { SqlConsolePanel } from './SqlConsolePanel';
import { SchemaMapPanel } from './SchemaMapPanel';
import { AutomationsPanel } from './AutomationsPanel';
import type { User } from 'firebase/auth';
import { FlowKitEditor } from './flowkit/FlowKitEditor';
import type { LiveFlowCallbacks, NotificationTarget } from './flowkit/liveRuntime';
import type { SyncedFileEntry } from '../services/googleDriveSync';

export interface WorkspaceBackup {
  id: string;
  label: string;
  createdAt: string;
  checksum: string;
  libraryCount: number;
  recordCount: number;
  payload: string;
}

export interface ActivityEntry {
  id: string;
  at: string;
  kind: 'sql' | 'export' | 'import' | 'backup' | 'library';
  summary: string;
}

interface WorkspaceSettingsProps {
  libraries: LibraryDef[];
  records: Record<string, RecordRow[]>;
  backups: WorkspaceBackup[];
  activity: ActivityEntry[];
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onToggleLockLibrary: (libraryId: string) => void;
  onDeleteLibrary: (libraryId: string) => void;
  onCreateBackup: (label: string) => void;
  onRestoreBackup: (backupId: string) => void;
  onDeleteBackup: (backupId: string) => void;
  onImportRecords: (libraryId: string, rows: Record<string, CellValue>[]) => void;
  onLogActivity: (kind: ActivityEntry['kind'], summary: string) => void;
  onResetWorkspace: () => void;
  driveUserEmail: string | null;
  driveConnected: boolean;
  driveSyncing: boolean;
  driveSyncStatus: 'idle' | 'syncing' | 'synced' | 'expired' | 'error';
  driveLastSynced: string | null;
  driveError: string | null;
  driveFileName: string;
  driveFilesFolderName?: string;
  driveFileManifest?: Record<string, SyncedFileEntry>;
  isOnline: boolean;
  pendingSync?: PendingSyncState | null;
  initialTab?: SettingsTab;
  onConnectDrive: () => Promise<void>;
  onSwitchDriveAccount?: () => Promise<void>;
  onDisconnectDrive: () => Promise<void>;
  onPushDrive: () => Promise<void>;
  onPullDrive: () => Promise<void>;
  onCheckPendingSync?: () => void;
  onCancelPendingSync?: () => void;
  recycleBin?: RecycleBinItem[];
  onRestoreFromBin?: (itemId: string) => void;
  onDeleteFromBin?: (itemId: string) => void;
  onEmptyRecycleBin?: () => void;
  onOpenLibrary?: (libraryId: string) => void;
  automations?: AutomationDef[];
  automationLogs?: AutomationLogEntry[];
  onCreateAutomation?: (auto: AutomationDef) => void;
  onUpdateAutomation?: (auto: AutomationDef) => void;
  onDeleteAutomation?: (id: string) => void;
  onToggleAutomation?: (id: string) => void;
  onRunAutomationNow?: (id: string, inputs?: Record<string, unknown>) => void;
  onClearAutomationLogs?: () => void;
  onSendToSharedChat?: (libraryId: string, payload: string) => void;
  onSendToAiAssistant?: (libraryId: string, payload: string) => void;
  fbUser?: User | null;
  liveFlowCallbacks?: LiveFlowCallbacks;
  onOpenRecord?: (target: NotificationTarget) => void;
}

export type SettingsTab = 'libraries' | 'automations' | 'sync' | 'backup' | 'transfer' | 'sql' | 'schema_map' | 'recycle_bin' | 'appearance';

export function computeChecksum(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function toCsv(lib: LibraryDef, rows: RecordRow[]): string {
  const headers = lib.fields.map((f) => f.key);
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.map(esc).join(',')];
  rows.forEach((r) => {
    lines.push(headers.map((k) => esc(r[k])).join(','));
  });
  return lines.join('\n');
}

function toSqlDump(lib: LibraryDef, rows: RecordRow[]): string {
  const tName = lib.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'library';
  const sqlType = (t: string) => {
    if (['integer', 'checkbox', 'duration', 'rating'].includes(t)) return 'INTEGER';
    if (['real', 'range'].includes(t)) return 'REAL';
    return 'TEXT';
  };
  const cols = [
    `"__id" TEXT PRIMARY KEY`,
    ...lib.fields.map((f) => `"${f.key.replace(/"/g, '""')}" ${sqlType(f.type)}`),
  ];
  const stmts = [`CREATE TABLE IF NOT EXISTS "${tName}" (\n  ${cols.join(',\n  ')}\n);`];
  const qVal = (v: unknown) => {
    if (v === null || v === undefined || v === '') return 'NULL';
    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
    const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
    return `'${s.replace(/'/g, "''")}'`;
  };
  rows.forEach((r) => {
    const names = [`"__id"`, ...lib.fields.map((f) => `"${f.key.replace(/"/g, '""')}"`)];
    const vals = [qVal(r.__id), ...lib.fields.map((f) => qVal(r[f.key]))];
    stmts.push(`INSERT INTO "${tName}" (${names.join(', ')}) VALUES (${vals.join(', ')});`);
  });
  return stmts.join('\n');
}

function parseCsvRows(raw: string): { headers: string[]; rows: string[][] } {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { headers: [], rows: [] };
  const parseLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out;
  };
  const headers = parseLine(lines[0]);
  const rows = lines.slice(1).map(parseLine);
  return { headers, rows };
}

export function WorkspaceSettings({
  libraries,
  records,
  backups,
  activity,
  darkMode,
  onToggleDarkMode,
  onToggleLockLibrary,
  onDeleteLibrary,
  onCreateBackup,
  onRestoreBackup,
  onDeleteBackup,
  onImportRecords,
  onLogActivity,
  onResetWorkspace,
  driveUserEmail,
  driveConnected,
  driveSyncing,
  driveSyncStatus,
  driveLastSynced,
  driveError,
  driveFileName,
  driveFilesFolderName = 'Fieldbase Files',
  driveFileManifest,
  isOnline,
  pendingSync,
  initialTab,
  onConnectDrive,
  onSwitchDriveAccount,
  onDisconnectDrive,
  onPushDrive,
  onPullDrive,
  onCheckPendingSync,
  onCancelPendingSync,
  recycleBin = [],
  onRestoreFromBin,
  onDeleteFromBin,
  onEmptyRecycleBin,
  onOpenLibrary,
  automations = [],
  automationLogs = [],
  onCreateAutomation,
  onUpdateAutomation,
  onDeleteAutomation,
  onToggleAutomation,
  onRunAutomationNow,
  onClearAutomationLogs,
  onSendToSharedChat,
  onSendToAiAssistant,
  fbUser = null,
  liveFlowCallbacks,
  onOpenRecord,
}: WorkspaceSettingsProps) {
  const syncedFilesCount = driveFileManifest ? Object.keys(driveFileManifest).length : 0;
  const [tab, setTab] = useState<SettingsTab>(initialTab || 'libraries');
  const [automationEditorMode, setAutomationEditorMode] = useState<'flowkit' | 'classic'>('flowkit');
  const [confirmDeleteLibId, setConfirmDeleteLibId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmPush, setConfirmPush] = useState(false);
  const [confirmPull, setConfirmPull] = useState(false);

  // Backup state
  const [backupLabel, setBackupLabel] = useState('');
  const [verifyStatus, setVerifyStatus] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState<string | null>(null);

  // Import/Export state
  const [selectedLibId, setSelectedLibId] = useState(libraries[0]?.id || '');
  const [importText, setImportText] = useState('');
  const [importFormat, setImportFormat] = useState<'csv' | 'json'>('csv');

  const activeTransferLib = libraries.find((l) => l.id === selectedLibId) || libraries[0];

  const userLibs = useMemo(() => libraries.filter((l) => !l.isStarter), [libraries]);
  const starterLibs = useMemo(() => libraries.filter((l) => l.isStarter), [libraries]);

  const handleRunSql = () => undefined;
  void handleRunSql;

  const handleImportPreviewApply = () => {
    if (!activeTransferLib || !importText.trim()) return;
    const parsedRows: Record<string, CellValue>[] = [];
    if (importFormat === 'json') {
      try {
        const data = JSON.parse(importText);
        if (!Array.isArray(data)) {
          setNotice('JSON import must be an array of objects.');
          return;
        }
        data.forEach((obj) => {
          if (obj && typeof obj === 'object') {
            const clean: Record<string, CellValue> = {};
            activeTransferLib.fields.forEach((f) => {
              const raw = (obj as Record<string, unknown>)[f.key] ?? (obj as Record<string, unknown>)[f.label];
              if (raw !== undefined) clean[f.key] = typeof raw === 'object' ? JSON.stringify(raw) : (raw as CellValue);
            });
            parsedRows.push(clean);
          }
        });
      } catch {
        setNotice('Invalid JSON payload.');
        return;
      }
    } else {
      const { headers, rows } = parseCsvRows(importText);
      rows.forEach((vals) => {
        const clean: Record<string, CellValue> = {};
        headers.forEach((h, i) => {
          const field = activeTransferLib.fields.find(
            (f) => f.key.toLowerCase() === h.trim().toLowerCase() || f.label.toLowerCase() === h.trim().toLowerCase()
          );
          if (field && vals[i] !== undefined) {
            clean[field.key] = vals[i];
          }
        });
        if (Object.keys(clean).length > 0) parsedRows.push(clean);
      });
    }
    if (parsedRows.length === 0) {
      setNotice('No matching columns found to import.');
      return;
    }
    onImportRecords(activeTransferLib.id, parsedRows);
    setImportText('');
    setNotice(`Imported ${parsedRows.length} records into ${activeTransferLib.name}.`);
  };

  const renderLibraryRow = (lib: LibraryDef) => {
    const count = (records[lib.id] || []).length;
    const confirming = confirmDeleteLibId === lib.id;
    return (
      <div
        key={lib.id}
        className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-[var(--bg-hover)] transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0"
            style={{ backgroundColor: lib.color }}
          >
            <LibraryIcon name={lib.icon} className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[13.5px] font-semibold text-[var(--text-primary)] truncate flex items-center gap-1.5">
              {lib.name}
              {lib.locked && (
                <span title="Deletion locked" className="inline-flex">
                  <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                </span>
              )}
              {lib.passwordHash && (
                <span title="Password protected" className="inline-flex">
                  <KeyRound className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                </span>
              )}
            </div>
            <div className="text-[12px] text-[var(--text-muted)] font-mono tabular-nums">
              {lib.group} · {lib.fields.length} fields · {count} records
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleLockLibrary(lib.id)}
            title={lib.locked ? 'Unlock library deletion' : 'Lock library to prevent accidental deletion'}
            className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5"
          >
            {lib.locked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            {lib.locked ? 'Unlock' : 'Lock'}
          </button>

          {confirming ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteLibId(null)}
                className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] text-[12px] text-[var(--text-primary)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteLibrary(lib.id);
                  setConfirmDeleteLibId(null);
                }}
                className="h-8 px-2.5 rounded-lg bg-[var(--danger)] text-white text-[12px] font-semibold"
              >
                Confirm
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={Boolean(lib.locked)}
              onClick={() => setConfirmDeleteLibId(lib.id)}
              className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] text-[12px] font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)] disabled:opacity-35 inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          )}
        </div>
      </div>
    );
  };

  const TABS: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: 'libraries', label: 'Libraries', icon: <Database className="w-4 h-4" /> },
    {
      id: 'automations',
      label: automations.length > 0 ? `Automations (${automations.length})` : 'Automations',
      icon: <Zap className="w-4 h-4" />,
    },
    { id: 'sync', label: 'Device Sync', icon: <Cloud className="w-4 h-4" /> },
    { id: 'backup', label: 'Backup & Restore', icon: <ShieldCheck className="w-4 h-4" /> },
    { id: 'transfer', label: 'Import & Export', icon: <Download className="w-4 h-4" /> },
    { id: 'sql', label: 'SQL Console', icon: <Terminal className="w-4 h-4" /> },
    { id: 'schema_map', label: 'Schema Map', icon: <Network className="w-4 h-4" /> },
    {
      id: 'recycle_bin',
      label: recycleBin.length > 0 ? `Recycle Bin (${recycleBin.length})` : 'Recycle Bin',
      icon: <Trash2 className="w-4 h-4" />,
    },
    { id: 'appearance', label: 'Appearance', icon: darkMode ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" /> },
  ];

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--bg-canvas)] min-h-0 pb-24">
      <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 space-y-6">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-[var(--text-primary)]">
            Workspace Settings
          </h1>
          <p className="text-[13.5px] text-[var(--text-muted)] mt-0.5">
            Manage library locks & deletions, verified backups, data imports/exports, SQL previews, and appearance.
          </p>
        </div>

        {/* Tab strip (horizontally scrollable on narrow mobile screens) */}
        <div className="flex flex-nowrap overflow-x-auto gap-1 border-b border-[var(--border-default)] -mx-4 px-4 sm:mx-0 sm:px-0">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setNotice(null);
              }}
              className={`h-10 px-3 sm:px-3.5 text-[12.5px] sm:text-[13px] font-medium inline-flex items-center gap-1.5 sm:gap-2 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'border-[var(--accent)] text-[var(--accent)]'
                  : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {notice && (
          <div className="px-4 py-2.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/25 text-[13px] text-[var(--accent)] flex items-center justify-between">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-[12px] font-semibold hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* LIBRARIES TAB */}
        {tab === 'libraries' && (
          <div className="space-y-6">
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] overflow-hidden">
              <div className="px-4 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                My Libraries ({userLibs.length})
              </div>
              {userLibs.length === 0 ? (
                <div className="px-4 py-6 text-[13px] text-[var(--text-muted)]">
                  No custom libraries created yet. Click <strong>+ New Library</strong> in the sidebar to build one.
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)]">
                  {userLibs.map(renderLibraryRow)}
                </div>
              )}
            </div>

            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] overflow-hidden">
              <div className="px-4 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                Starter Libraries ({starterLibs.length})
              </div>
              <div className="divide-y divide-[var(--border-subtle)]">
                {starterLibs.map(renderLibraryRow)}
              </div>
            </div>
          </div>
        )}

        {/* DEVICE SYNC TAB (MANUAL, USER-OWNED GOOGLE DRIVE) */}
        {tab === 'sync' && (
          <div className="space-y-5">
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-4 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    {driveConnected ? (
                      <Cloud className="w-5 h-5 text-[var(--accent)] shrink-0" />
                    ) : (
                      <CloudOff className="w-5 h-5 text-[var(--text-muted)] shrink-0" />
                    )}
                    <h3 className="text-[15.5px] sm:text-[16px] font-bold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                      Manual Google Drive Sync
                      <InfoTooltip text="Syncs database metadata in one JSON file and uploads attachments to a single 'Fieldbase Files' folder named unique-id.extension. Files download lazily only when opened or exported." side="bottom" />
                    </h3>
                  </div>
                  <p className="text-[12.5px] sm:text-[13px] text-[var(--text-muted)] max-w-xl leading-relaxed">
                    Sign in with <strong>your own Google account</strong> to sync your workspace JSON (
                    <code className="font-mono text-[11.5px] break-all">{driveFileName}</code>) and attachments inside{' '}
                    <code className="font-mono text-[11.5px]">{driveFilesFolderName}/</code> using the least-privilege{' '}
                    <code className="font-mono text-[11.5px]">drive.file</code> scope. Metadata syncs fast without downloading files — attachments download on demand when opened or exported.
                  </p>
                </div>

                <div
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[12px] font-medium border shrink-0 ${
                    isOnline
                      ? 'border-[var(--success)]/30 bg-[var(--success-soft)] text-[var(--success)]'
                      : 'border-[var(--warning)]/30 bg-[var(--warning-soft)] text-[var(--warning)]'
                  }`}
                >
                  {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                  {isOnline ? 'Online' : 'Offline'}
                </div>
              </div>

              {pendingSync && (
                <div className="px-4 py-3 rounded-xl border border-amber-500/35 bg-amber-500/10 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="text-[13px] font-semibold text-[var(--text-primary)] flex items-center gap-2">
                        {isOnline ? (
                          <RefreshCw className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                        ) : (
                          <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                        )}
                        <span>
                          Pending Sync {pendingSync.targetLibraryName ? `· ${pendingSync.targetLibraryName}` : ''}
                        </span>
                      </div>
                      <p className="text-[12px] text-[var(--text-secondary)]">
                        {pendingSync.reason} · Queued {new Date(pendingSync.queuedAt).toLocaleString()}
                      </p>
                      <p className="text-[11.5px] text-[var(--text-muted)]">
                        {isOnline
                          ? 'Internet connection detected. You can run this pending sync now or cancel it.'
                          : 'Waiting for an internet connection. Check connectivity or cancel this queued sync.'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {onCheckPendingSync && (
                        <button
                          type="button"
                          disabled={driveSyncing}
                          onClick={onCheckPendingSync}
                          className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${driveSyncing ? 'animate-spin' : ''}`} />
                          {isOnline ? 'Sync Pending Now' : 'Check Sync Status'}
                        </button>
                      )}
                      {onCancelPendingSync && (
                        <button
                          type="button"
                          disabled={driveSyncing}
                          onClick={onCancelPendingSync}
                          className="h-8 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] text-[12px] font-medium text-[var(--text-primary)] cursor-pointer"
                        >
                          Cancel Pending Sync
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {driveError && (
                <div className="px-3.5 py-2.5 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] text-[12.5px] text-[var(--danger)] flex flex-wrap items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="flex-1 min-w-[180px]">{driveError}</span>
                  {driveSyncStatus === 'expired' && (
                    <button
                      type="button"
                      disabled={driveSyncing || !isOnline}
                      onClick={async () => {
                        await onConnectDrive();
                      }}
                      className="h-7 px-3 rounded-lg bg-[var(--danger)] text-white text-[12px] font-semibold shrink-0"
                    >
                      Reconnect
                    </button>
                  )}
                </div>
              )}

              {!driveConnected && !driveUserEmail ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 sm:p-4 text-[12.5px] text-[var(--text-secondary)] space-y-2">
                    <div className="font-semibold text-[var(--text-primary)]">
                      Before you connect — what gets uploaded?
                    </div>
                    <ul className="list-disc pl-5 space-y-1">
                      <li>
                        One file named <code className="font-mono text-[11.5px]">{driveFileName}</code> containing your libraries, field designs, records, saved charts, and workflows.
                      </li>
                      <li>
                        Stored strictly in <strong>your own Google Drive</strong> — never on a developer-owned Drive, shared account, or third-party server.
                      </li>
                      <li>
                        Nothing is uploaded until you click <strong>Connect Google Drive</strong> below. If the file already exists in your Drive, it merges safely with your local libraries (and saves a local safety backup).
                      </li>
                    </ul>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={driveSyncing || !isOnline}
                      onClick={async () => {
                        await onConnectDrive();
                      }}
                      className="inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg border border-gray-300 bg-white text-gray-800 hover:bg-gray-50 disabled:opacity-50 font-semibold text-[13.5px] shadow-xs transition-colors"
                    >
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                        />
                      </svg>
                      <span>{driveSyncing ? 'Connecting…' : 'Connect Google Drive'}</span>
                    </button>
                    {!isOnline && (
                      <span className="text-[12.5px] text-[var(--text-muted)]">
                        Connect to the internet to link your Google Drive.
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-semibold text-[var(--text-primary)] truncate">
                        Saved account: {driveUserEmail || 'Google account'}
                      </div>
                      <div className="text-[12px] text-[var(--text-muted)] font-mono flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                        <span>
                          Status:{' '}
                          {driveSyncing
                            ? 'Syncing…'
                            : driveSyncStatus === 'synced'
                              ? 'Up to date'
                              : driveSyncStatus === 'expired'
                                ? 'Session paused (will reuse account)'
                                : driveSyncStatus === 'error'
                                  ? 'Sync failed'
                                  : driveConnected
                                    ? 'Connected (manual sync)'
                                    : 'Saved (tap Sync to continue)'}
                        </span>
                        <span>·</span>
                        <span>
                          {driveLastSynced
                            ? `Last synced: ${new Date(driveLastSynced).toLocaleString()}`
                            : 'Not synced yet'}
                        </span>
                        {syncedFilesCount > 0 && (
                          <>
                            <span>·</span>
                            <span>
                              {syncedFilesCount} file{syncedFilesCount === 1 ? '' : 's'} mapped in {driveFilesFolderName}/
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {onSwitchDriveAccount && (
                        <button
                          type="button"
                          disabled={driveSyncing || !isOnline}
                          title="Choose a different Google account for Drive sync"
                          onClick={async () => {
                            setConfirmPush(false);
                            setConfirmPull(false);
                            await onSwitchDriveAccount();
                          }}
                          className="h-8 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
                        >
                          Switch account
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={driveSyncing}
                        title="Forget the saved Google account on this device"
                        onClick={async () => {
                          setConfirmPush(false);
                          setConfirmPull(false);
                          await onDisconnectDrive();
                        }}
                        className="h-8 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                      >
                        Disconnect
                      </button>
                    </div>
                  </div>

                  {/* Manual Sync actions */}
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    {confirmPush ? (
                      <div className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-lg border border-[var(--accent)]/35 bg-[var(--accent-soft)] text-[12.5px]">
                        <span className="text-[var(--text-primary)] font-medium">
                          Merge all libraries with <code className="font-mono text-[11px]">{driveFileName}</code> (pull newer changes &amp; upload merged result)?
                        </span>
                        <button
                          type="button"
                          onClick={() => setConfirmPush(false)}
                          className="h-7 px-2.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={driveSyncing || !isOnline}
                          onClick={async () => {
                            setConfirmPush(false);
                            await onPushDrive();
                          }}
                          className="h-7 px-2.5 rounded-md bg-[var(--accent)] text-white font-semibold"
                        >
                          Confirm Sync All
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={driveSyncing || !isOnline}
                        onClick={() => {
                          setConfirmPull(false);
                          setConfirmPush(true);
                        }}
                        title="Syncs all libraries, records, charts, workflows, and file metadata. Use the Sync button inside a library to sync only that library."
                        className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white text-[13px] font-semibold inline-flex items-center gap-1.5"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${driveSyncing ? 'animate-spin' : ''}`} />
                        Sync now
                      </button>
                    )}

                    {confirmPull ? (
                      <div className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-lg border border-[var(--warning)]/40 bg-[var(--warning-soft)] text-[12.5px]">
                        <span className="text-[var(--text-primary)] font-medium">
                          Replace local workspace with your Drive copy? (A safety backup is saved first.)
                        </span>
                        <button
                          type="button"
                          onClick={() => setConfirmPull(false)}
                          className="h-7 px-2.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={driveSyncing || !isOnline}
                          onClick={async () => {
                            setConfirmPull(false);
                            await onPullDrive();
                          }}
                          className="h-7 px-2.5 rounded-md bg-amber-600 text-white font-semibold"
                        >
                          Confirm Load
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={driveSyncing || !isOnline}
                        onClick={() => {
                          setConfirmPush(false);
                          setConfirmPull(true);
                        }}
                        className="h-9 px-4 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] disabled:opacity-50 text-[var(--text-primary)] text-[13px] font-medium inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Load from Drive
                      </button>
                    )}
                  </div>

                  <p className="text-[12px] text-[var(--text-faint)]">
                    <strong>Sync now</strong> performs a manual two-way merge: it checks Google Drive, pulls newer changes and deletions from other devices, then uploads the merged file back. Automatic background uploads stay disabled.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* BACKUP TAB */}
        {tab === 'backup' && (
          <div className="space-y-5">
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-5 flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[220px]">
                <label className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                  Snapshot label
                  <InfoTooltip text="Local snapshots save your entire workspace in this browser with an integrity checksum so you can verify and restore anytime." />
                </label>
                <input
                  type="text"
                  value={backupLabel}
                  onChange={(e) => setBackupLabel(e.target.value)}
                  placeholder={`Snapshot ${new Date().toLocaleDateString()}`}
                  className="w-full h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  onCreateBackup(backupLabel.trim() || `Snapshot ${new Date().toLocaleString()}`);
                  setBackupLabel('');
                  setNotice('Checksum-verified backup created.');
                }}
                className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-semibold"
              >
                Create Backup
              </button>
            </div>

            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] overflow-hidden">
              <div className="px-4 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                Saved snapshots ({backups.length})
              </div>
              {backups.length === 0 ? (
                <div className="px-4 py-8 text-center text-[13px] text-[var(--text-muted)]">
                  No backups yet. Snapshots store all libraries and records locally with integrity checksums.
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)]">
                  {backups.map((b) => {
                    const verified = verifyStatus[b.id];
                    return (
                      <div
                        key={b.id}
                        className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <div className="text-[13.5px] font-semibold text-[var(--text-primary)] flex items-center gap-2">
                            {b.label}
                            {verified === true && (
                              <span className="inline-flex items-center gap-1 text-[11.5px] text-[var(--success)] font-medium">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                              </span>
                            )}
                          </div>
                          <div className="text-[11.5px] font-mono text-[var(--text-muted)] tabular-nums">
                            {new Date(b.createdAt).toLocaleString()} · {b.libraryCount} libs ·{' '}
                            {b.recordCount} records · sha:{b.checksum}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const ok = computeChecksum(b.payload) === b.checksum;
                              setVerifyStatus((prev) => ({ ...prev, [b.id]: ok }));
                              setNotice(ok ? 'Checksum matches.' : 'Checksum mismatch!');
                            }}
                            className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                          >
                            Verify
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadFile(`fieldbase-${b.checksum}.json`, b.payload, 'application/json')}
                            className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                          >
                            Download
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onRestoreBackup(b.id);
                              setNotice('Workspace restored (safety backup saved first).');
                            }}
                            className="h-8 px-2.5 rounded-lg bg-[var(--accent)] text-white text-[12px] font-medium"
                          >
                            Restore
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteBackup(b.id)}
                            className="p-1.5 rounded-lg text-[var(--text-faint)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                            title="Delete snapshot"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* IMPORT & EXPORT TAB */}
        {tab === 'transfer' && activeTransferLib && (
          <div className="space-y-5">
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-[14.5px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                    Export library data
                    <InfoTooltip text="Exports records from the selected library. CSV works great in Excel/Sheets, JSON preserves full structured data, and SQLite Dump creates a ready-to-import .sql file." />
                  </h3>
                  <p className="text-[12.5px] text-[var(--text-muted)]">
                    Download any library as CSV, JSON, or a SQLite-ready SQL dump.
                  </p>
                </div>
                <select
                  value={activeTransferLib.id}
                  onChange={(e) => setSelectedLibId(e.target.value)}
                  className="h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[13px] text-[var(--text-primary)]"
                >
                  {libraries.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} ({(records[l.id] || []).length})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const rows = records[activeTransferLib.id] || [];
                    downloadFile(
                      `${activeTransferLib.name.toLowerCase().replace(/\s+/g, '_')}.csv`,
                      toCsv(activeTransferLib, rows),
                      'text/csv'
                    );
                    onLogActivity('export', `Exported ${activeTransferLib.name} as CSV (${rows.length} rows)`);
                  }}
                  className="h-9 px-4 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[13px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </button>
                {onSendToSharedChat && (
                  <button
                    type="button"
                    onClick={() => {
                      const rows = records[activeTransferLib.id] || [];
                      const csv = toCsv(activeTransferLib, rows);
                      const trimmed = csv.length > 3500 ? `${csv.slice(0, 3500)}\n…(truncated)` : csv;
                      onSendToSharedChat(
                        activeTransferLib.id,
                        `CSV Export — ${activeTransferLib.name} (${rows.length} rows)\n\n${trimmed}`
                      );
                    }}
                    className="h-9 px-3.5 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] hover:opacity-90 text-[13px] font-medium text-[var(--accent)] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" /> CSV → Shared Chat
                  </button>
                )}
                {onSendToAiAssistant && (
                  <button
                    type="button"
                    onClick={() => {
                      const rows = records[activeTransferLib.id] || [];
                      const csv = toCsv(activeTransferLib, rows);
                      const trimmed = csv.length > 6000 ? `${csv.slice(0, 6000)}\n…(truncated)` : csv;
                      onSendToAiAssistant(
                        activeTransferLib.id,
                        `Please analyze this CSV export from ${activeTransferLib.name} (${rows.length} rows):\n\n${trimmed}`
                      );
                    }}
                    className="h-9 px-3.5 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] hover:opacity-90 text-[13px] font-medium text-[var(--accent)] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" /> CSV → AI Assistant
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const rows = records[activeTransferLib.id] || [];
                    downloadFile(
                      `${activeTransferLib.name.toLowerCase().replace(/\s+/g, '_')}.json`,
                      JSON.stringify(rows, null, 2),
                      'application/json'
                    );
                    onLogActivity('export', `Exported ${activeTransferLib.name} as JSON (${rows.length} rows)`);
                  }}
                  className="h-9 px-4 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[13px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" /> Export JSON
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const rows = records[activeTransferLib.id] || [];
                    downloadFile(
                      `${activeTransferLib.name.toLowerCase().replace(/\s+/g, '_')}.sql`,
                      toSqlDump(activeTransferLib, rows),
                      'application/sql'
                    );
                    onLogActivity('export', `Exported ${activeTransferLib.name} as SQL dump`);
                  }}
                  className="h-9 px-4 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[13px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" /> Export SQLite Dump
                </button>
              </div>
            </div>

            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-[14.5px] font-semibold text-[var(--text-primary)]">
                    Import into {activeTransferLib.name}
                  </h3>
                  <p className="text-[12px] text-[var(--text-muted)]">
                    Match columns by key or label: {activeTransferLib.fields.map((f) => f.key).join(', ')}
                  </p>
                </div>
                <select
                  value={importFormat}
                  onChange={(e) => setImportFormat(e.target.value as 'csv' | 'json')}
                  className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12.5px] text-[var(--text-primary)]"
                >
                  <option value="csv">CSV</option>
                  <option value="json">JSON array</option>
                </select>
              </div>
              <textarea
                rows={6}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder={
                  importFormat === 'csv'
                    ? `${activeTransferLib.fields.slice(0, 3).map((f) => f.key).join(',')}\nSample 1,Open,50`
                    : `[{"${activeTransferLib.fields[0]?.key || 'title'}": "Sample"}]`
                }
                className="w-full p-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12.5px] font-mono text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
              <button
                type="button"
                disabled={!importText.trim()}
                onClick={handleImportPreviewApply}
                className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 text-white text-[13px] font-semibold inline-flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" /> Import Records
              </button>
            </div>
          </div>
        )}

        {/* SQL CONSOLE TAB */}
        {tab === 'sql' && (
          <SqlConsolePanel
            libraries={libraries}
            records={records}
            activity={activity}
            onLogActivity={onLogActivity}
          />
        )}

        {/* AUTOMATIONS & MACROS TAB */}
        {tab === 'automations' && (
          automationEditorMode === 'flowkit' ? (
            <FlowKitEditor
              libraries={libraries}
              recordsByLibrary={records}
              classicAutomations={automations}
              fbUser={fbUser}
              liveCallbacks={liveFlowCallbacks}
              onOpenRecord={onOpenRecord}
              onSwitchClassic={() => setAutomationEditorMode('classic')}
            />
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setAutomationEditorMode('flowkit')}
                  className="h-9 px-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12.5px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  ← Back to FlowKit Visual Editor
                </button>
              </div>
              <AutomationsPanel
                automations={automations}
                logs={automationLogs}
                libraries={libraries}
                recordsByLibrary={records}
                onCreateAutomation={(a) => onCreateAutomation?.(a)}
                onUpdateAutomation={(a) => onUpdateAutomation?.(a)}
                onDeleteAutomation={(id) => onDeleteAutomation?.(id)}
                onToggleAutomation={(id) => onToggleAutomation?.(id)}
                onRunAutomationNow={(id, inputs) => onRunAutomationNow?.(id, inputs)}
                onClearLogs={() => onClearAutomationLogs?.()}
              />
            </div>
          )
        )}

        {/* SCHEMA MAP TAB */}
        {tab === 'schema_map' && (
          <SchemaMapPanel
            libraries={libraries}
            records={records}
            onOpenLibrary={onOpenLibrary}
          />
        )}

        {/* RECYCLE BIN TAB */}
        {tab === 'recycle_bin' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] overflow-hidden">
              <div className="px-5 py-3.5 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-[14.5px] font-semibold text-[var(--text-primary)]">
                    Recycle Bin ({recycleBin.length})
                  </h3>
                  <p className="text-[12px] text-[var(--text-muted)]">
                    Deleted libraries and entries stay here until restored or permanently deleted.
                  </p>
                </div>
                {recycleBin.length > 0 && onEmptyRecycleBin && (
                  <button
                    type="button"
                    onClick={() => onEmptyRecycleBin()}
                    className="h-8 px-3 rounded-lg border border-[var(--danger)]/35 bg-[var(--danger-soft)] text-[var(--danger)] text-[12px] font-semibold hover:opacity-90 cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Empty Recycle Bin
                  </button>
                )}
              </div>

              {recycleBin.length === 0 ? (
                <div className="px-5 py-12 text-center text-[13px] text-[var(--text-muted)]">
                  Recycle Bin is empty.
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)]">
                  {recycleBin.map((item) => (
                    <div
                      key={item.id}
                      className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-[var(--bg-hover)]"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        {item.kind === 'library' ? (
                          <span
                            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-white"
                            style={{ backgroundColor: item.library.color || '#64748b' }}
                          >
                            <LibraryIcon name={item.library.icon} className="w-4 h-4" />
                          </span>
                        ) : (
                          <span className="w-8 h-8 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] flex items-center justify-center shrink-0 text-[var(--text-secondary)]">
                            <Database className="w-4 h-4" />
                          </span>
                        )}
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                            {item.kind === 'library' ? item.library.name : item.title}
                          </div>
                          <div className="text-[11.5px] text-[var(--text-muted)] truncate">
                            {item.kind === 'library'
                              ? `Library · ${item.records.length} record${item.records.length === 1 ? '' : 's'}`
                              : `Entry from ${item.libraryName}`}{' '}
                            · Deleted {new Date(item.deletedAt).toLocaleString()}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {onRestoreFromBin && (
                          <button
                            type="button"
                            onClick={() => onRestoreFromBin(item.id)}
                            className="h-8 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Restore
                          </button>
                        )}
                        {onDeleteFromBin && (
                          <button
                            type="button"
                            onClick={() => onDeleteFromBin(item.id)}
                            className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] text-[12px] font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)] inline-flex items-center gap-1 cursor-pointer"
                            title="Delete permanently"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Delete
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* APPEARANCE TAB */}
        {tab === 'appearance' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-5 flex items-center justify-between gap-4">
              <div>
                <h3 className="text-[14.5px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                  Color theme
                  <InfoTooltip text="Switches between Dark and Light mode on this device." />
                </h3>
                <p className="text-[12.5px] text-[var(--text-muted)]">
                  Currently using {darkMode ? 'Dark' : 'Light'} mode.
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleDarkMode}
                className="h-9 px-4 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-2"
              >
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                Switch to {darkMode ? 'Light' : 'Dark'} mode
              </button>
            </div>

            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-[14.5px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                  Install Fieldbase app (Mobile &amp; Desktop)
                  <InfoTooltip text="Installs Fieldbase as an offline-ready app on your home screen or desktop taskbar." />
                </h3>
                <p className="text-[12.5px] text-[var(--text-muted)]">
                  Add Fieldbase to your home screen for full-screen access and offline reliability.
                </p>
              </div>
              <PWAInstallButton variant="settings" />
            </div>

            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--danger)]/30 p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-[14.5px] font-semibold text-[var(--danger)] inline-flex items-center gap-1.5">
                  Reset starter workspace
                  <InfoTooltip text="Replaces local libraries in this browser with the default starter templates. Does not delete files in Google Drive." />
                </h3>
                <p className="text-[12.5px] text-[var(--text-muted)]">
                  Restores default starter libraries and sample records in this browser.
                </p>
              </div>
              {confirmReset ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="h-9 px-3 rounded-lg border border-[var(--border-default)] text-[13px] text-[var(--text-primary)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onResetWorkspace();
                      setConfirmReset(false);
                      setNotice('Workspace reset to starter libraries.');
                    }}
                    className="h-9 px-4 rounded-lg bg-[var(--danger)] text-white text-[13px] font-semibold inline-flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Confirm Reset
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="h-9 px-4 rounded-lg border border-[var(--danger)]/40 text-[var(--danger)] hover:bg-[var(--danger-soft)] text-[13px] font-medium"
                >
                  Reset Workspace
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
