/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FileJson,
  GitBranch,
  History,
  KeyRound,
  Moon,
  Plus,
  RotateCcw,
  Shield,
  Trash2,
  Upload,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import type { AutomationDef, LibraryDef } from '../../types/database';
import { FlowWorkflow, fkUid } from './types';
import {
  VaultSecret,
  WorkflowRunLog,
  WorkflowSettings,
  WorkflowSnapshot,
  clearRunLogs,
  loadRunLogs,
  loadSnapshots,
  loadVaultSecrets,
  loadWorkflowSettings,
  parseImportedWorkflows,
  saveVaultSecrets,
  saveWorkflowSettings,
} from './storage';
import { convertClassicAutomationToFlow } from './classicConverter';

/* -------------------------------------------------------------------------- */
/* Shared modal shell                                                         */
/* -------------------------------------------------------------------------- */
function ModalShell({
  isDark,
  title,
  subtitle,
  icon,
  onClose,
  maxWidth = 'max-w-xl',
  headerRight,
  children,
}: {
  isDark: boolean;
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  onClose: () => void;
  maxWidth?: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-[94] flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${maxWidth} max-h-[88vh] rounded-t-2xl sm:rounded-2xl border shadow-2xl flex flex-col overflow-hidden ${
          isDark
            ? 'bg-slate-900 border-slate-700 text-slate-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div
          className={`px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0 ${
            isDark ? 'border-slate-800' : 'border-slate-200'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
              {icon}
            </span>
            <div className="min-w-0">
              <div className="text-[14px] font-bold truncate">{title}</div>
              {subtitle && (
                <div className={`text-[11px] truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {subtitle}
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {headerRight}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className={`w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer ${
                isDark ? 'hover:bg-slate-800 text-slate-400' : 'hover:bg-slate-100 text-slate-500'
              }`}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Run History Log Modal                                                      */
/* -------------------------------------------------------------------------- */
export function RunHistoryModal({
  isDark,
  workflows,
  initialWorkflowId,
  onClose,
}: {
  isDark: boolean;
  workflows: FlowWorkflow[];
  initialWorkflowId?: string;
  onClose: () => void;
}) {
  const [logs, setLogs] = useState<WorkflowRunLog[]>(() => loadRunLogs());
  const [wfFilter, setWfFilter] = useState<string>(initialWorkflowId || 'all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    return logs.filter((l) => {
      if (wfFilter !== 'all' && l.workflowId !== wfFilter) return false;
      if (statusFilter !== 'all' && l.status !== statusFilter) return false;
      return true;
    });
  }, [logs, wfFilter, statusFilter]);

  const handleClear = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      setTimeout(() => setConfirmClear(false), 3000);
      return;
    }
    clearRunLogs();
    setLogs([]);
    setConfirmClear(false);
  };

  return (
    <ModalShell
      isDark={isDark}
      title="Execution History"
      subtitle={`${filtered.length} recorded run${filtered.length === 1 ? '' : 's'} (secrets masked)`}
      icon={<History className="w-4 h-4 text-blue-500" />}
      onClose={onClose}
      maxWidth="max-w-2xl"
      headerRight={
        logs.length > 0 && (
          <button
            type="button"
            onClick={handleClear}
            className={`h-8 px-2.5 rounded-lg border text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
              confirmClear
                ? 'bg-red-600 border-red-600 text-white'
                : isDark
                  ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            {confirmClear ? 'Tap again' : 'Clear'}
          </button>
        )
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={wfFilter}
            onChange={(e) => setWfFilter(e.target.value)}
            className={`h-9 px-2.5 rounded-lg border text-[12px] outline-none ${
              isDark ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-800'
            }`}
          >
            <option value="all">All workflows</option>
            {workflows.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className={`h-9 px-2.5 rounded-lg border text-[12px] outline-none ${
              isDark ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-800'
            }`}
          >
            <option value="all">All statuses</option>
            <option value="ok">Passed</option>
            <option value="error">Failed</option>
            <option value="stopped">Stopped</option>
            <option value="skipped_quiet">Quiet hours skipped</option>
          </select>
        </div>

        {filtered.length === 0 ? (
          <div className={`py-12 text-center text-[13px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            No run logs yet. Run a workflow in Preview or trigger an AUTO event to see history here.
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map((log) => {
              const isOpen = expandedId === log.id;
              return (
                <div
                  key={log.id}
                  className={`rounded-xl border overflow-hidden ${
                    isDark ? 'bg-slate-800/50 border-slate-700' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setExpandedId(isOpen ? null : log.id)}
                    className="w-full px-3 py-2.5 flex items-center gap-2.5 text-left cursor-pointer"
                  >
                    {log.status === 'error' ? (
                      <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
                    ) : log.status === 'skipped_quiet' ? (
                      <Moon className="w-4 h-4 text-indigo-400 shrink-0" />
                    ) : log.status === 'stopped' ? (
                      <VolumeX className="w-4 h-4 text-amber-500 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[12.5px] font-bold truncate">{log.workflowName}</span>
                        {log.dryRun && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30">
                            DRY RUN
                          </span>
                        )}
                      </div>
                      <div className={`text-[11px] font-mono flex items-center gap-2 flex-wrap ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        <span>{new Date(log.startedAt).toLocaleString()}</span>
                        <span>•</span>
                        <span>{log.triggerSource}</span>
                        <span>•</span>
                        <span>{log.durationMs}ms</span>
                      </div>
                    </div>
                  </button>

                  {isOpen && (
                    <div className={`px-3 pb-3 pt-2 border-t space-y-2.5 text-[11.5px] ${isDark ? 'border-slate-700' : 'border-slate-200'}`}>
                      {log.errorMessage && (
                        <div className={`p-2 rounded-lg border text-[11.5px] ${isDark ? 'bg-red-950/40 border-red-800 text-red-200' : 'bg-red-50 border-red-200 text-red-800'}`}>
                          {log.failedBlockLabel && <strong className="mr-1">{log.failedBlockLabel}:</strong>}
                          {log.errorMessage}
                        </div>
                      )}
                      {log.outputs.length > 0 && (
                        <div>
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Outputs</div>
                          <div className="space-y-1">
                            {log.outputs.map((o, i) => (
                              <div key={i} className={`px-2 py-1 rounded border font-mono ${isDark ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-200'}`}>
                                {o}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {log.trace.length > 0 && (
                        <div>
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                            Trace ({log.trace.length})
                          </div>
                          <div className="space-y-1 max-h-48 overflow-y-auto">
                            {log.trace.map((t) => (
                              <div key={t.step} className="font-mono text-[11px] flex items-start gap-1.5">
                                <span className={t.status === 'error' ? 'text-red-500' : t.status === 'skipped' ? 'text-slate-400' : 'text-emerald-500'}>
                                  {t.step}.
                                </span>
                                <span className="font-semibold shrink-0">{t.label}:</span>
                                <span className="break-all opacity-80">{t.detail}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </ModalShell>
  );
}

/* -------------------------------------------------------------------------- */
/* Version Snapshots / Rollback Modal                                         */
/* -------------------------------------------------------------------------- */
export function SnapshotsModal({
  isDark,
  workflow,
  onRestore,
  onClose,
}: {
  isDark: boolean;
  workflow: FlowWorkflow;
  onRestore: (snapshot: WorkflowSnapshot) => void;
  onClose: () => void;
}) {
  const snaps = useMemo(() => loadSnapshots(workflow.id), [workflow.id]);

  return (
    <ModalShell
      isDark={isDark}
      title="Version History"
      subtitle={`Rollback points for "${workflow.name}"`}
      icon={<RotateCcw className="w-4 h-4 text-emerald-500" />}
      onClose={onClose}
    >
      {snaps.length === 0 ? (
        <div className={`py-10 text-center text-[13px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
          No saved snapshots yet. Every time you press Save, a rollback point is automatically stored here.
        </div>
      ) : (
        <div className="space-y-2">
          {snaps.map((snap, idx) => (
            <div
              key={snap.id}
              className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                isDark ? 'bg-slate-800/50 border-slate-700' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="min-w-0">
                <div className="text-[12.5px] font-bold flex items-center gap-2">
                  <span>{snap.note}</span>
                  {idx === 0 && (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                      Latest
                    </span>
                  )}
                </div>
                <div className={`text-[11px] font-mono mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {new Date(snap.savedAt).toLocaleString()} • {snap.blocks.length} root blocks
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onRestore(snap);
                  onClose();
                }}
                className="h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Restore
              </button>
            </div>
          ))}
        </div>
      )}
    </ModalShell>
  );
}

/* -------------------------------------------------------------------------- */
/* Auth Vault Modal                                                           */
/* -------------------------------------------------------------------------- */
export function AuthVaultModal({
  isDark,
  onChange,
  onClose,
}: {
  isDark: boolean;
  onChange?: (secrets: VaultSecret[]) => void;
  onClose: () => void;
}) {
  const [secrets, setSecrets] = useState<VaultSecret[]>(() => loadVaultSecrets());
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [error, setError] = useState('');

  const persist = (next: VaultSecret[]) => {
    setSecrets(next);
    saveVaultSecrets(next);
    onChange?.(next);
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = name.trim().replace(/[^a-zA-Z0-9_]/g, '_');
    if (!cleaned) {
      setError('Enter a token name (letters, numbers, underscores).');
      return;
    }
    if (!value.trim()) {
      setError('Enter a secret value or token.');
      return;
    }
    setError('');
    const existingIdx = secrets.findIndex((s) => s.name === cleaned);
    const entry: VaultSecret = {
      id: existingIdx >= 0 ? secrets[existingIdx].id : fkUid('sec'),
      name: cleaned,
      value: value.trim(),
      note: note.trim() || undefined,
      updatedAt: new Date().toISOString(),
    };
    const next = existingIdx >= 0
      ? secrets.map((s, i) => (i === existingIdx ? entry : s))
      : [entry, ...secrets];
    persist(next);
    setName('');
    setValue('');
    setNote('');
  };

  const handleDelete = (id: string) => {
    persist(secrets.filter((s) => s.id !== id));
  };

  return (
    <ModalShell
      isDark={isDark}
      title="Auth Vault"
      subtitle="Store API keys & Bearer tokens locally (masked in logs)"
      icon={<KeyRound className="w-4 h-4 text-amber-500" />}
      onClose={onClose}
    >
      <div className="space-y-4">
        <div
          className={`p-3 rounded-xl border flex items-start gap-2 text-[12px] ${
            isDark ? 'bg-slate-800/60 border-slate-700 text-slate-300' : 'bg-amber-50/70 border-amber-200 text-amber-900'
          }`}
        >
          <Shield className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
          <div>
            Secrets stay strictly on this device and are never synced to the cloud or written to run logs.
            Use them in HTTP blocks via the Auth dropdown or <code className="font-mono font-bold">{'{{vault.TOKEN_NAME}}'}</code>.
          </div>
        </div>

        <form onSubmit={handleAdd} className="space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Name (e.g. STRIPE_KEY)"
              className={`h-10 px-3 rounded-lg border font-mono text-[12.5px] outline-none ${
                isDark ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
              }`}
            />
            <input
              type="password"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="Secret value / token"
              className={`h-10 px-3 rounded-lg border font-mono text-[12.5px] outline-none ${
                isDark ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
              }`}
            />
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional note (e.g. Webhook Bearer)"
              className={`flex-1 h-10 px-3 rounded-lg border text-[12.5px] outline-none ${
                isDark ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
              }`}
            />
            <button
              type="submit"
              className="h-10 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[12.5px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" /> Save
            </button>
          </div>
          {error && <div className="text-[11.5px] text-red-500">{error}</div>}
        </form>

        <div className="space-y-2">
          {secrets.length === 0 ? (
            <div className={`py-6 text-center text-[12.5px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              No secrets saved yet.
            </div>
          ) : (
            secrets.map((sec) => {
              const show = Boolean(revealedIds[sec.id]);
              return (
                <div
                  key={sec.id}
                  className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                    isDark ? 'bg-slate-800/50 border-slate-700' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-mono text-[12.5px] font-bold text-amber-600 dark:text-amber-400 truncate">
                      {`{{vault.${sec.name}}}`}
                    </div>
                    <div className={`font-mono text-[11px] truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      {show ? sec.value : '••••••••••••••••'}
                    </div>
                    {sec.note && (
                      <div className={`text-[11px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        {sec.note}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setRevealedIds((p) => ({ ...p, [sec.id]: !p[sec.id] }))}
                      aria-label={show ? 'Hide secret' : 'Reveal secret'}
                      className={`w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer ${
                        isDark ? 'hover:bg-slate-700 text-slate-300' : 'hover:bg-slate-200 text-slate-600'
                      }`}
                    >
                      {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(sec.id)}
                      aria-label="Delete secret"
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-red-500 hover:bg-red-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </ModalShell>
  );
}

/* -------------------------------------------------------------------------- */
/* Quiet Hours Modal                                                          */
/* -------------------------------------------------------------------------- */
export function QuietHoursModal({
  isDark,
  onClose,
}: {
  isDark: boolean;
  onClose: () => void;
}) {
  const [settings, setSettings] = useState<WorkflowSettings>(() => loadWorkflowSettings());
  const [saved, setSaved] = useState(false);

  const handleSave = () => {
    saveWorkflowSettings(settings);
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
  };

  return (
    <ModalShell
      isDark={isDark}
      title="Quiet Hours"
      subtitle="Pause automatic alerts while you rest"
      icon={<Moon className="w-4 h-4 text-indigo-500" />}
      onClose={onClose}
      maxWidth="max-w-md"
    >
      <div className="space-y-4">
        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <div>
            <div className="text-[13px] font-bold">Enable Quiet Hours</div>
            <div className={`text-[11.5px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Suppresses browser notifications from background AUTO workflows during this window.
            </div>
          </div>
          <input
            type="checkbox"
            checked={settings.quietHoursEnabled}
            onChange={(e) => setSettings((p) => ({ ...p, quietHoursEnabled: e.target.checked }))}
            className="w-5 h-5 accent-indigo-600 cursor-pointer shrink-0"
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className={`block text-[11px] font-semibold mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Start Time
            </span>
            <input
              type="time"
              value={settings.quietStart}
              onChange={(e) => setSettings((p) => ({ ...p, quietStart: e.target.value }))}
              className={`w-full h-10 px-3 rounded-lg border font-mono text-[13px] outline-none ${
                isDark ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
              }`}
            />
          </label>
          <label className="block">
            <span className={`block text-[11px] font-semibold mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              End Time
            </span>
            <input
              type="time"
              value={settings.quietEnd}
              onChange={(e) => setSettings((p) => ({ ...p, quietEnd: e.target.value }))}
              className={`w-full h-10 px-3 rounded-lg border font-mono text-[13px] outline-none ${
                isDark ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
              }`}
            />
          </label>
        </div>

        <button
          type="button"
          onClick={handleSave}
          className="w-full h-10 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Clock className="w-4 h-4" />
          {saved ? 'Saved!' : 'Save Quiet Hours'}
        </button>
      </div>
    </ModalShell>
  );
}

/* -------------------------------------------------------------------------- */
/* Classic Rules One-Click Importer Modal                                     */
/* -------------------------------------------------------------------------- */
export function ClassicImportModal({
  isDark,
  classicAutomations,
  libraries,
  onImportWorkflow,
  onClose,
}: {
  isDark: boolean;
  classicAutomations: AutomationDef[];
  libraries: LibraryDef[];
  onImportWorkflow: (wf: FlowWorkflow) => void;
  onClose: () => void;
}) {
  const [convertedIds, setConvertedIds] = useState<Record<string, boolean>>({});

  const handleConvert = (auto: AutomationDef) => {
    const wf = convertClassicAutomationToFlow(auto, libraries);
    onImportWorkflow(wf);
    setConvertedIds((p) => ({ ...p, [auto.id]: true }));
  };

  return (
    <ModalShell
      isDark={isDark}
      title="Import Classic Rules"
      subtitle="Convert existing rules into editable visual workflows"
      icon={<Wand2 className="w-4 h-4 text-purple-500" />}
      onClose={onClose}
    >
      {classicAutomations.length === 0 ? (
        <div className={`py-10 text-center text-[13px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
          No classic automation rules found in this workspace.
        </div>
      ) : (
        <div className="space-y-2">
          {classicAutomations.map((auto) => {
            const done = Boolean(convertedIds[auto.id]);
            const lib = libraries.find((l) => l.id === auto.libraryId);
            return (
              <div
                key={auto.id}
                className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                  isDark ? 'bg-slate-800/50 border-slate-700' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[13px] font-bold truncate">{auto.name}</div>
                  <div className={`text-[11px] font-mono mt-0.5 truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {auto.trigger} • {lib?.name || 'All libraries'} • {(auto.actions || []).length} action{(auto.actions || []).length === 1 ? '' : 's'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={done}
                  onClick={() => handleConvert(auto)}
                  className={`h-9 px-3 rounded-lg text-[12px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer ${
                    done
                      ? 'bg-emerald-600/20 text-emerald-600 dark:text-emerald-300 cursor-default'
                      : 'bg-purple-600 hover:bg-purple-700 text-white'
                  }`}
                >
                  {done ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" /> Imported
                    </>
                  ) : (
                    <>
                      <Wand2 className="w-3.5 h-3.5" /> Convert
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </ModalShell>
  );
}

/* -------------------------------------------------------------------------- */
/* Import JSON Modal                                                          */
/* -------------------------------------------------------------------------- */
export function ImportJsonModal({
  isDark,
  onImport,
  onClose,
}: {
  isDark: boolean;
  onImport: (workflows: FlowWorkflow[]) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [previewCount, setPreviewCount] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      setText(content);
      const parsed = parseImportedWorkflows(content);
      if (parsed.ok) {
        setError('');
        setPreviewCount(parsed.workflows.length);
      } else {
        setError(parsed.error);
        setPreviewCount(null);
      }
    };
    reader.readAsText(file);
  };

  const handleSubmit = () => {
    const parsed = parseImportedWorkflows(text);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    onImport(parsed.workflows);
    onClose();
  };

  return (
    <ModalShell
      isDark={isDark}
      title="Import Workflow JSON"
      subtitle="Upload a .json export or paste workflow JSON below"
      icon={<FileJson className="w-4 h-4 text-emerald-500" />}
      onClose={onClose}
    >
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className={`h-10 px-3.5 rounded-lg border text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              isDark ? 'border-slate-700 bg-slate-800 hover:bg-slate-700' : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
            }`}
          >
            <Upload className="w-4 h-4" /> Choose JSON file
          </button>
          {previewCount !== null && (
            <span className="text-[12px] font-semibold text-emerald-600 dark:text-emerald-400">
              Ready: {previewCount} workflow{previewCount === 1 ? '' : 's'}
            </span>
          )}
        </div>

        <textarea
          rows={9}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError('');
            setPreviewCount(null);
          }}
          placeholder='Paste exported workflow JSON here (e.g. { "name": "My Flow", "blocks": [...] })'
          className={`w-full p-3 rounded-xl border font-mono text-[11.5px] outline-none ${
            isDark ? 'bg-slate-950 border-slate-700 text-slate-100' : 'bg-slate-50 border-slate-200 text-slate-900'
          }`}
        />

        {error && (
          <div className="text-[12px] text-red-500 flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 shrink-0" /> {error}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className={`h-10 px-4 rounded-xl border text-[12.5px] font-semibold cursor-pointer ${
              isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-200 hover:bg-slate-100'
            }`}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!text.trim()}
            onClick={handleSubmit}
            className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-[12.5px] font-semibold cursor-pointer"
          >
            Import Workflow
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

/* -------------------------------------------------------------------------- */
/* Wrap Selection in If / Loop / Try-Catch Modal                              */
/* -------------------------------------------------------------------------- */
export type WrapContainerType = 'if_else' | 'try_catch' | 'repeat_loop' | 'for_each';

export function WrapBlockModal({
  isDark,
  selectedCount,
  onSelect,
  onClose,
}: {
  isDark: boolean;
  selectedCount: number;
  onSelect: (type: WrapContainerType) => void;
  onClose: () => void;
}) {
  const options: { type: WrapContainerType; title: string; desc: string; color: string }[] = [
    { type: 'if_else', title: 'If / Else Branch', desc: 'Run selected block(s) only when a condition matches.', color: 'text-orange-500' },
    { type: 'try_catch', title: 'Try / Catch Guard', desc: 'Catch errors from selected block(s) and recover safely.', color: 'text-violet-500' },
    { type: 'repeat_loop', title: 'Repeat Loop', desc: 'Repeat selected block(s) a fixed number of times.', color: 'text-amber-500' },
    { type: 'for_each', title: 'For Each Loop', desc: 'Loop selected block(s) over each item in a list.', color: 'text-emerald-500' },
  ];

  return (
    <ModalShell
      isDark={isDark}
      title={`Wrap ${selectedCount} Block${selectedCount === 1 ? '' : 's'}`}
      subtitle="Move your selection inside a logic container in one tap"
      icon={<GitBranch className="w-4 h-4 text-orange-500" />}
      onClose={onClose}
      maxWidth="max-w-md"
    >
      <div className="space-y-2">
        {options.map((opt) => (
          <button
            key={opt.type}
            type="button"
            onClick={() => {
              onSelect(opt.type);
              onClose();
            }}
            className={`w-full p-3 rounded-xl border text-left transition-colors cursor-pointer ${
              isDark ? 'bg-slate-800/60 border-slate-700 hover:border-blue-500' : 'bg-slate-50 border-slate-200 hover:border-blue-500'
            }`}
          >
            <div className={`text-[13px] font-bold ${opt.color}`}>{opt.title}</div>
            <div className={`text-[11.5px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{opt.desc}</div>
          </button>
        ))}
      </div>
    </ModalShell>
  );
}
