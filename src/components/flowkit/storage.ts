/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  FlowBlock,
  FlowWorkflow,
  StartTriggerConfig,
  buildBlankWorkflow,
  fkUid,
  formatTriggerSummary,
  getDefaultTriggerConfig,
} from './types';
import type { TraceEntry } from './evaluator';

export const STORAGE_WORKFLOWS_KEY = 'fb_v2_flowkit_workflows_v1';
export const STORAGE_ACTIVE_KEY = 'fb_v2_flowkit_active_v1';
export const STORAGE_RUNS_KEY = 'fb_v2_flowkit_runs_v1';
export const STORAGE_SNAPSHOTS_KEY = 'fb_v2_flowkit_snapshots_v1';
export const STORAGE_VAULT_KEY = 'fb_v2_flowkit_vault_v1';
export const STORAGE_SETTINGS_KEY = 'fb_v2_flowkit_settings_v1';
export const STORAGE_RUN_ONCE_KEY = 'fb_v2_flowkit_run_once_v1';
export const STORAGE_COOLDOWN_KEY = 'fb_v2_flowkit_cooldown_v1';

export const FLOWKIT_CHANGED_EVENT = 'flowkit:workflows-changed';

export interface WorkflowRunLog {
  id: string;
  workflowId: string;
  workflowName: string;
  startedAt: string;
  durationMs: number;
  triggerSource: string;
  dryRun: boolean;
  status: 'ok' | 'error' | 'stopped' | 'skipped_quiet';
  failedBlockLabel?: string;
  errorMessage?: string;
  outputs: string[];
  trace: TraceEntry[];
  vars: Record<string, string>;
}

export interface WorkflowSnapshot {
  id: string;
  workflowId: string;
  savedAt: string;
  note: string;
  name: string;
  trigger: string;
  triggerConfig?: StartTriggerConfig;
  blocks: FlowBlock[];
}

export interface VaultSecret {
  id: string;
  name: string;
  value: string;
  note?: string;
  updatedAt: string;
}

export interface WorkflowSettings {
  quietHoursEnabled: boolean;
  quietStart: string; // HH:MM
  quietEnd: string; // HH:MM
}

export const DEFAULT_WORKFLOW_SETTINGS: WorkflowSettings = {
  quietHoursEnabled: false,
  quietStart: '22:00',
  quietEnd: '07:00',
};

const MAX_RUN_LOGS = 100;
const MAX_SNAPSHOTS_PER_WF = 12;

export function notifyWorkflowsChanged(): void {
  try {
    window.dispatchEvent(new CustomEvent(FLOWKIT_CHANGED_EVENT));
  } catch {
    // ignore in non-browser contexts
  }
}

export function loadStoredWorkflows(): FlowWorkflow[] {
  try {
    const raw = localStorage.getItem(STORAGE_WORKFLOWS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveStoredWorkflows(list: FlowWorkflow[], activeId?: string): void {
  try {
    localStorage.setItem(STORAGE_WORKFLOWS_KEY, JSON.stringify(list));
    if (activeId !== undefined) {
      localStorage.setItem(STORAGE_ACTIVE_KEY, activeId);
    }
  } catch {
    // ignore quota errors
  }
  notifyWorkflowsChanged();
}

/* -------------------------------------------------------------------------- */
/* Execution History Log                                                      */
/* -------------------------------------------------------------------------- */
export function loadRunLogs(): WorkflowRunLog[] {
  try {
    const raw = localStorage.getItem(STORAGE_RUNS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

export function appendRunLog(log: WorkflowRunLog): WorkflowRunLog[] {
  // Mask any vault secret values before storing trace/vars
  const secrets = loadVaultSecrets();
  const maskedVars = { ...log.vars };
  for (const key of Object.keys(maskedVars)) {
    if (key.startsWith('vault.')) maskedVars[key] = '••••••';
  }
  const redact = (txt: string): string => {
    let out = txt;
    for (const s of secrets) {
      if (s.value && s.value.length >= 4) {
        out = out.split(s.value).join('••••••');
      }
    }
    return out;
  };
  const safeLog: WorkflowRunLog = {
    ...log,
    errorMessage: log.errorMessage ? redact(log.errorMessage) : undefined,
    outputs: log.outputs.slice(0, 60).map(redact),
    trace: log.trace.slice(0, 120).map((t) => ({ ...t, detail: redact(t.detail) })),
    vars: maskedVars,
  };
  const next = [safeLog, ...loadRunLogs()].slice(0, MAX_RUN_LOGS);
  try {
    localStorage.setItem(STORAGE_RUNS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function clearRunLogs(): void {
  try {
    localStorage.removeItem(STORAGE_RUNS_KEY);
  } catch {
    // ignore
  }
}

/* -------------------------------------------------------------------------- */
/* Version Snapshots / Rollback                                               */
/* -------------------------------------------------------------------------- */
export function loadSnapshots(workflowId?: string): WorkflowSnapshot[] {
  try {
    const raw = localStorage.getItem(STORAGE_SNAPSHOTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return workflowId
          ? parsed.filter((s: WorkflowSnapshot) => s.workflowId === workflowId)
          : parsed;
      }
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveWorkflowSnapshot(wf: FlowWorkflow, note = 'Saved version'): WorkflowSnapshot[] {
  const all = loadSnapshots();
  const snap: WorkflowSnapshot = {
    id: fkUid('snap'),
    workflowId: wf.id,
    savedAt: new Date().toISOString(),
    note,
    name: wf.name,
    trigger: wf.trigger,
    triggerConfig: wf.triggerConfig ? { ...wf.triggerConfig } : undefined,
    blocks: JSON.parse(JSON.stringify(wf.blocks)) as FlowBlock[],
  };
  const forThis = [snap, ...all.filter((s) => s.workflowId === wf.id)].slice(0, MAX_SNAPSHOTS_PER_WF);
  const others = all.filter((s) => s.workflowId !== wf.id);
  const next = [...forThis, ...others].slice(0, 120);
  try {
    localStorage.setItem(STORAGE_SNAPSHOTS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return forThis;
}

/* -------------------------------------------------------------------------- */
/* Auth Vault (API keys & Bearer tokens stored locally, masked in UI & logs)  */
/* -------------------------------------------------------------------------- */
export function loadVaultSecrets(): VaultSecret[] {
  try {
    const raw = localStorage.getItem(STORAGE_VAULT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveVaultSecrets(secrets: VaultSecret[]): void {
  try {
    localStorage.setItem(STORAGE_VAULT_KEY, JSON.stringify(secrets));
  } catch {
    // ignore
  }
}

export function getVaultSecretMap(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const s of loadVaultSecrets()) {
    if (s.name.trim()) map[s.name.trim()] = s.value;
  }
  return map;
}

/* -------------------------------------------------------------------------- */
/* Quiet Hours Settings                                                       */
/* -------------------------------------------------------------------------- */
export function loadWorkflowSettings(): WorkflowSettings {
  try {
    const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (raw) {
      return { ...DEFAULT_WORKFLOW_SETTINGS, ...JSON.parse(raw) };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_WORKFLOW_SETTINGS };
}

export function saveWorkflowSettings(settings: WorkflowSettings): void {
  try {
    localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

function parseMinutes(hhmm: string): number {
  const [h, m] = (hhmm || '00:00').split(':').map((x) => Number(x) || 0);
  return h * 60 + m;
}

export function isInQuietHours(settings: WorkflowSettings, now: Date = new Date()): boolean {
  if (!settings.quietHoursEnabled) return false;
  const cur = now.getHours() * 60 + now.getMinutes();
  const start = parseMinutes(settings.quietStart);
  const end = parseMinutes(settings.quietEnd);
  if (start === end) return false;
  if (start < end) return cur >= start && cur < end;
  // Overnight range (e.g. 22:00 -> 07:00)
  return cur >= start || cur < end;
}

/* -------------------------------------------------------------------------- */
/* JSON Import Helper                                                         */
/* -------------------------------------------------------------------------- */
export function parseImportedWorkflows(
  rawText: string
): { ok: true; workflows: FlowWorkflow[] } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawText);
    const items: unknown[] = Array.isArray(parsed)
      ? parsed
      : parsed && Array.isArray((parsed as { workflows?: unknown[] }).workflows)
        ? (parsed as { workflows: unknown[] }).workflows
        : parsed && typeof parsed === 'object'
          ? [parsed]
          : [];

    if (items.length === 0) {
      return { ok: false, error: 'No workflow found in that JSON file.' };
    }

    const result: FlowWorkflow[] = [];
    for (const raw of items) {
      if (!raw || typeof raw !== 'object') continue;
      const obj = raw as Partial<FlowWorkflow>;
      if (!Array.isArray(obj.blocks)) {
        return { ok: false, error: 'Invalid workflow JSON: missing "blocks" array.' };
      }
      const cfg = obj.triggerConfig || getDefaultTriggerConfig(obj.trigger || 'Manual Run');
      const fresh = buildBlankWorkflow((obj.name || 'Imported Flow').trim() || 'Imported Flow');
      result.push({
        ...fresh,
        trigger: obj.trigger || formatTriggerSummary(cfg),
        triggerConfig: cfg,
        description: typeof obj.description === 'string' ? obj.description : '',
        folder: typeof obj.folder === 'string' ? obj.folder : undefined,
        tags: Array.isArray(obj.tags) ? obj.tags.map(String).slice(0, 12) : undefined,
        favorite: Boolean(obj.favorite),
        blocks: obj.blocks,
        updatedAt: new Date().toISOString(),
      });
    }

    if (result.length === 0) {
      return { ok: false, error: 'No valid workflows could be read.' };
    }
    return { ok: true, workflows: result };
  } catch (err) {
    return {
      ok: false,
      error: `Invalid JSON: ${(err as Error).message}`,
    };
  }
}

/* -------------------------------------------------------------------------- */
/* Workflow Merge Helper (used by Settings -> Google Drive Sync)              */
/* -------------------------------------------------------------------------- */

export function mergeCloudAndLocalWorkflows(
  local: FlowWorkflow[],
  cloud: FlowWorkflow[]
): FlowWorkflow[] {
  const byId = new Map<string, FlowWorkflow>();
  for (const wf of local) {
    byId.set(wf.id, wf);
  }
  for (const remote of cloud) {
    const existing = byId.get(remote.id);
    if (!existing || Date.parse(remote.updatedAt) >= Date.parse(existing.updatedAt)) {
      byId.set(remote.id, remote);
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0)
  );
}
