/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Durable IndexedDB-first persistence with lightweight localStorage cache.
 *
 * Design guarantees:
 *  - IndexedDB (`fieldbase_persistent_db`) is ALWAYS the durable source of truth.
 *  - Attachment binaries (files, photos, audio, video, signatures, drawings) are
 *    stored as raw binary `Blob`s in `attachments_store` — NEVER base64-encoded
 *    into record JSON or localStorage (no 1.33x bloat, no 5 MB quota failures).
 *  - Record rows in `kv_store` and `localStorage` hold ONLY lightweight metadata
 *    references (`__media__: true, kind, id, name, mime, size, storageMode`),
 *    never raw `File`/`Blob` handles or `dataUrl` strings.
 *  - Every save awaits IndexedDB `tx.oncomplete` and reports real success/error
 *    status (`tx.onerror` and `tx.onabort` handled explicitly; DB closed only
 *    after the transaction finishes).
 *  - Legacy base64 `dataUrl` attachments are automatically migrated to raw
 *    IndexedDB `Blob`s on load or save without losing existing user data.
 */

export const STORAGE_SCHEMA_VERSION = 3;

export const STORAGE_KEYS = {
  schemaVersion: 'fb_schema_version',
  libraries: 'fb_v2_libraries',
  records: 'fb_v2_records',
  charts: 'fb_v2_charts',
  backups: 'fb_v2_backups',
  activity: 'fb_v2_activity',
  theme: 'fb_v2_theme',
  driveEnabled: 'fb_v2_drive_enabled',
  driveLastSynced: 'fb_v2_drive_last_sync',
  driveFileId: 'fb_v2_drive_file_id',
  driveUserEmail: 'fb_v2_drive_user_email',
  driveTombstones: 'fb_v2_drive_tombstones',
  driveFilesFolderId: 'fb_v2_drive_files_folder_id',
  driveFileManifest: 'fb_v2_drive_file_manifest',
  drivePendingSync: 'fb_v2_drive_pending_sync',
  dashboardSummaries: 'fb_v2_dashboard_summaries',
  customGroups: 'fb_v2_custom_groups',
  sharedIndex: 'fb_v2_shared_index',
  ownedSharedIds: 'fb_v2_owned_shared_ids',
  sharedMetaMap: 'fb_v2_shared_meta_map',
  sharedRecordsMap: 'fb_v2_shared_records_map',
  sharedCommentsMap: 'fb_v2_shared_comments_map',
  favorites: 'fb_v2_favorite_entries',
  recycleBin: 'fb_v2_recycle_bin',
  aiChatHistory: 'fb_v2_ai_chat_history',
  aiActiveChatId: 'fb_v2_ai_active_chat_id',
  automations: 'fb_v2_automations',
  automationLogs: 'fb_v2_automation_logs',
  localUpdatedAt: 'fb_v2_local_updated_at',
} as const;

const IDB_NAME = 'fieldbase_persistent_db';
const IDB_VERSION = 2;
const IDB_STORE = 'kv_store';
const IDB_ATTACHMENTS_STORE = 'attachments_store';
const SNAPSHOT_KEY = 'workspace_snapshot';

export interface PersistedSnapshot<
  TLib = unknown,
  TRec = unknown,
  TChart = unknown,
  TBackup = unknown,
  TAct = unknown,
> {
  schemaVersion: number;
  updatedAt: string;
  libraries: TLib;
  recordsByLibrary: TRec;
  savedCharts: TChart;
  backups: TBackup;
  activity: TAct;
}

export interface IdbWriteResult {
  ok: boolean;
  error?: string;
}

export type SnapshotLoadResult<TLib, TRec, TChart, TBackup, TAct> =
  | { status: 'ok'; snapshot: PersistedSnapshot<TLib, TRec, TChart, TBackup, TAct> }
  | { status: 'empty' }
  | { status: 'error'; error: string };

interface MediaLike {
  __media__: true;
  kind: 'file' | 'camera' | 'audio' | 'video';
  id?: string;
  name: string;
  mime: string;
  size: number;
  blob?: Blob | File;
  dataUrl?: string;
  truncated?: boolean;
  storageMode?: 'managed' | 'blob';
  driveFileId?: string;
  driveFileName?: string;
  driveFolderId?: string;
  sharedLibraryId?: string;
}

function isMediaLike(val: unknown): val is MediaLike {
  return typeof val === 'object' && val !== null && '__media__' in val;
}

function generateAttachmentId(): string {
  return `att_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function formatIdbError(err: unknown, fallback: string): string {
  if (err && typeof err === 'object') {
    const e = err as { name?: string; message?: string };
    if (e.name === 'QuotaExceededError') {
      return 'Device storage is full. Free up space or delete large attachments and try again.';
    }
    if (e.name === 'DataCloneError') {
      return 'This attachment could not be stored by the browser. Please re-select the file and try again.';
    }
    if (e.message) return e.message;
  }
  return fallback;
}

function openIdbDetailed(): Promise<{ db: IDBDatabase | null; error?: string }> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve({ db: null, error: 'IndexedDB is unavailable in this browser.' });
      return;
    }
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
        if (!db.objectStoreNames.contains(IDB_ATTACHMENTS_STORE)) {
          db.createObjectStore(IDB_ATTACHMENTS_STORE);
        }
      };
      req.onsuccess = () => resolve({ db: req.result });
      req.onerror = () =>
        resolve({
          db: null,
          error: formatIdbError(req.error, 'Could not open local IndexedDB database.'),
        });
      req.onblocked = () =>
        resolve({
          db: null,
          error: 'Local database is blocked by another open tab. Close other tabs and retry.',
        });
    } catch (err) {
      resolve({
        db: null,
        error: formatIdbError(err, 'Could not open local IndexedDB database.'),
      });
    }
  });
}

function safeClose(db: IDBDatabase | null) {
  if (!db) return;
  try {
    db.close();
  } catch {
    // ignore
  }
}

export async function idbGetDetailed<T>(
  key: string
): Promise<{ status: 'ok'; value: T } | { status: 'empty' } | { status: 'error'; error: string }> {
  const { db, error } = await openIdbDetailed();
  if (!db) return { status: 'error', error: error || 'IndexedDB unavailable.' };

  return new Promise((resolve) => {
    let settled = false;
    const finish = (
      result: { status: 'ok'; value: T } | { status: 'empty' } | { status: 'error'; error: string }
    ) => {
      if (settled) return;
      settled = true;
      safeClose(db);
      resolve(result);
    };

    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(key);
      let loadedValue: T | undefined;
      let hasValue = false;

      req.onsuccess = () => {
        if (req.result !== undefined && req.result !== null) {
          hasValue = true;
          loadedValue = req.result as T;
        }
      };
      req.onerror = () => {
        finish({
          status: 'error',
          error: formatIdbError(req.error, 'Could not read from local database.'),
        });
      };
      tx.oncomplete = () => {
        if (hasValue) finish({ status: 'ok', value: loadedValue as T });
        else finish({ status: 'empty' });
      };
      tx.onerror = () => {
        finish({
          status: 'error',
          error: formatIdbError(tx.error, 'Local database read failed.'),
        });
      };
      tx.onabort = () => {
        finish({
          status: 'error',
          error: formatIdbError(tx.error, 'Local database read was aborted.'),
        });
      };
    } catch (err) {
      finish({
        status: 'error',
        error: formatIdbError(err, 'Could not read from local database.'),
      });
    }
  });
}

export async function idbGet<T>(key: string): Promise<T | null> {
  const res = await idbGetDetailed<T>(key);
  return res.status === 'ok' ? res.value : null;
}

export async function idbSetDetailed<T>(key: string, value: T): Promise<IdbWriteResult> {
  const { db, error } = await openIdbDetailed();
  if (!db) return { ok: false, error: error || 'IndexedDB unavailable.' };

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: IdbWriteResult) => {
      if (settled) return;
      settled = true;
      safeClose(db);
      resolve(result);
    };

    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const req = store.put(value, key);
      req.onerror = () => {
        finish({
          ok: false,
          error: formatIdbError(req.error, 'Could not save data to local database.'),
        });
      };
      tx.oncomplete = () => finish({ ok: true });
      tx.onerror = () => {
        finish({
          ok: false,
          error: formatIdbError(tx.error, 'Could not commit data to local database.'),
        });
      };
      tx.onabort = () => {
        finish({
          ok: false,
          error: formatIdbError(tx.error, 'Local database save was aborted (storage may be full).'),
        });
      };
    } catch (err) {
      finish({
        ok: false,
        error: formatIdbError(err, 'Could not save data to local database.'),
      });
    }
  });
}

export async function idbSet<T>(key: string, value: T): Promise<boolean> {
  const res = await idbSetDetailed(key, value);
  return res.ok;
}

export function loadLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

export function saveLocalJson<T>(key: string, value: T): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    // localStorage is only a lightweight cache; IndexedDB is the durable source of truth.
    return false;
  }
}

export function hasExistingLocalData(): boolean {
  try {
    return Boolean(
      localStorage.getItem(STORAGE_KEYS.libraries) || localStorage.getItem(STORAGE_KEYS.records)
    );
  } catch {
    return false;
  }
}

export function ensureSchemaVersion(): number {
  try {
    const currentRaw = localStorage.getItem(STORAGE_KEYS.schemaVersion);
    const current = currentRaw ? parseInt(currentRaw, 10) : 0;
    if (!Number.isFinite(current) || current < STORAGE_SCHEMA_VERSION) {
      localStorage.setItem(STORAGE_KEYS.schemaVersion, String(STORAGE_SCHEMA_VERSION));
    }
    return STORAGE_SCHEMA_VERSION;
  } catch {
    return STORAGE_SCHEMA_VERSION;
  }
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      const already = await navigator.storage.persisted?.();
      if (already) return true;
      return await navigator.storage.persist();
    }
  } catch {
    // ignore
  }
  return false;
}

/* -------------------------------------------------------------------------- */
/* Attachment Binary Store (raw Blobs in IndexedDB — zero base64 bloat)       */
/* -------------------------------------------------------------------------- */

export function dataUrlToBlobSafe(dataUrl: string, fallbackMime = 'application/octet-stream'): Blob | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(0, commaIdx);
    const body = dataUrl.slice(commaIdx + 1);
    const mimeMatch = header.match(/data:([^;]+)/i);
    const mime = mimeMatch ? mimeMatch[1] : fallbackMime;
    if (!/;base64/i.test(header)) {
      return new Blob([decodeURIComponent(body)], { type: mime });
    }
    const binary = atob(body);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

export async function saveAttachmentBlobDetailed(
  id: string,
  blob: Blob | File
): Promise<IdbWriteResult> {
  const writeOnce = async (payload: Blob | File): Promise<IdbWriteResult> => {
    const { db, error } = await openIdbDetailed();
    if (!db) return { ok: false, error: error || 'IndexedDB unavailable.' };

    return new Promise((resolve) => {
      let settled = false;
      const finish = (result: IdbWriteResult) => {
        if (settled) return;
        settled = true;
        safeClose(db);
        resolve(result);
      };

      try {
        const tx = db.transaction(IDB_ATTACHMENTS_STORE, 'readwrite');
        const store = tx.objectStore(IDB_ATTACHMENTS_STORE);
        const req = store.put(payload, id);
        req.onerror = () => {
          finish({
            ok: false,
            error: formatIdbError(req.error, 'Could not save attachment to local storage.'),
          });
        };
        tx.oncomplete = () => finish({ ok: true });
        tx.onerror = () => {
          finish({
            ok: false,
            error: formatIdbError(tx.error, 'Could not commit attachment to local storage.'),
          });
        };
        tx.onabort = () => {
          finish({
            ok: false,
            error: formatIdbError(
              tx.error,
              'Attachment save was aborted (device storage may be full).'
            ),
          });
        };
      } catch (err) {
        finish({
          ok: false,
          error: formatIdbError(err, 'Could not save attachment to local storage.'),
        });
      }
    });
  };

  // First try writing the Blob/File directly (zero memory duplication).
  const firstTry = await writeOnce(blob);
  if (firstTry.ok) return firstTry;

  // Fallback for mobile WebView/WebAPK where live File handles fail structured clone:
  // materialize into a standalone binary Blob (still raw binary, NO base64 expansion).
  try {
    const buf = await blob.arrayBuffer();
    const standalone = new Blob([buf], { type: blob.type || 'application/octet-stream' });
    return await writeOnce(standalone);
  } catch {
    return firstTry;
  }
}

export async function saveAttachmentBlob(id: string, blob: Blob | File): Promise<boolean> {
  const res = await saveAttachmentBlobDetailed(id, blob);
  return res.ok;
}

export async function loadAttachmentBlob(id: string): Promise<Blob | null> {
  const { db } = await openIdbDetailed();
  if (!db) return null;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (blob: Blob | null) => {
      if (settled) return;
      settled = true;
      safeClose(db);
      resolve(blob);
    };

    try {
      const tx = db.transaction(IDB_ATTACHMENTS_STORE, 'readonly');
      const store = tx.objectStore(IDB_ATTACHMENTS_STORE);
      const req = store.get(id);
      let loaded: Blob | null = null;
      req.onsuccess = () => {
        if (req.result instanceof Blob) {
          loaded = req.result;
        }
      };
      req.onerror = () => finish(null);
      tx.oncomplete = () => finish(loaded);
      tx.onerror = () => finish(null);
      tx.onabort = () => finish(null);
    } catch {
      finish(null);
    }
  });
}

export async function cloneAttachmentBlob(srcId: string, destId: string): Promise<boolean> {
  const blob = await loadAttachmentBlob(srcId);
  if (!blob) return false;
  return saveAttachmentBlob(destId, blob);
}

/**
 * Strip non-serializable `File`/`Blob` objects and base64 `dataUrl` payloads from
 * a `MediaAsset` so record JSON in both `kv_store` and `localStorage` stays tiny,
 * fast, and immune to `DataCloneError` or 5 MB quota failures.
 */
function stripMediaAsset<T>(val: T): T {
  if (!isMediaLike(val)) return val;
  const clean: MediaLike = {
    __media__: true,
    kind: val.kind,
    id: val.id,
    name: val.name,
    mime: val.mime,
    size: val.size,
  };
  if (val.storageMode) clean.storageMode = val.storageMode;
  if (val.driveFileId) clean.driveFileId = val.driveFileId;
  if (val.driveFileName) clean.driveFileName = val.driveFileName;
  if (val.driveFolderId) clean.driveFolderId = val.driveFolderId;
  if (val.sharedLibraryId) clean.sharedLibraryId = val.sharedLibraryId;
  if (val.truncated && !val.id) clean.truncated = true;
  return clean as unknown as T;
}

export function stripTransientFromRow<TRow extends Record<string, unknown>>(row: TRow): TRow {
  let changed = false;
  const next: Record<string, unknown> = { ...row };
  for (const key of Object.keys(next)) {
    const val = next[key];
    if (isMediaLike(val) && ('blob' in val || 'dataUrl' in val)) {
      next[key] = stripMediaAsset(val);
      changed = true;
    }
  }
  return changed ? (next as TRow) : row;
}

export function stripTransientFromRecords<
  TRec extends Record<string, Array<Record<string, unknown>>>,
>(recordsByLibrary: TRec): TRec {
  let anyChanged = false;
  const out: Record<string, Array<Record<string, unknown>>> = {};
  for (const libId of Object.keys(recordsByLibrary)) {
    const rows = recordsByLibrary[libId] || [];
    let libChanged = false;
    const nextRows = rows.map((row) => {
      const cleaned = stripTransientFromRow(row);
      if (cleaned !== row) libChanged = true;
      return cleaned;
    });
    if (libChanged) anyChanged = true;
    out[libId] = nextRows;
  }
  return anyChanged ? (out as TRec) : recordsByLibrary;
}

/**
 * Persist every attachment inside a single record draft into IndexedDB
 * `attachments_store` as a raw binary `Blob`, verify every write completes,
 * and return a clean draft with lightweight metadata references only.
 */
export async function persistRecordAttachments<TDraft extends Record<string, unknown>>(
  draft: TDraft
): Promise<{ ok: true; draft: TDraft } | { ok: false; error: string }> {
  const next: Record<string, unknown> = { ...draft };

  for (const key of Object.keys(next)) {
    const val = next[key];
    if (!isMediaLike(val)) continue;

    const id = val.id || generateAttachmentId();

    if (val.blob instanceof Blob) {
      const saved = await saveAttachmentBlobDetailed(id, val.blob);
      if (!saved.ok) {
        return {
          ok: false,
          error: `Could not save attachment "${val.name}": ${saved.error || 'Storage write failed.'}`,
        };
      }
      next[key] = stripMediaAsset({
        ...val,
        id,
        size: val.blob.size || val.size,
      });
      continue;
    }

    if (typeof val.dataUrl === 'string' && val.dataUrl.startsWith('data:')) {
      const converted = dataUrlToBlobSafe(val.dataUrl, val.mime || 'application/octet-stream');
      if (converted) {
        const saved = await saveAttachmentBlobDetailed(id, converted);
        if (!saved.ok) {
          return {
            ok: false,
            error: `Could not migrate attachment "${val.name}": ${saved.error || 'Storage write failed.'}`,
          };
        }
        next[key] = stripMediaAsset({
          ...val,
          id,
          size: converted.size || val.size,
        });
        continue;
      }
    }

    // Already persisted metadata reference (or metadata-only legacy item)
    next[key] = stripMediaAsset({ ...val, id });
  }

  return { ok: true, draft: next as TDraft };
}

/**
 * One-time automatic migration for any legacy records that still carry inline
 * base64 `dataUrl` or raw `File`/`Blob` objects inside `recordsByLibrary`.
 */
export async function migrateLegacyRecordsAttachments<
  TRec extends Record<string, Array<Record<string, unknown>>>,
>(recordsByLibrary: TRec): Promise<{ recordsByLibrary: TRec; migrated: boolean }> {
  let migrated = false;
  const out: Record<string, Array<Record<string, unknown>>> = {};

  for (const libId of Object.keys(recordsByLibrary)) {
    const rows = recordsByLibrary[libId] || [];
    const nextRows: Array<Record<string, unknown>> = [];

    for (const row of rows) {
      let rowDirty = false;
      const nextRow: Record<string, unknown> = { ...row };

      for (const key of Object.keys(nextRow)) {
        const val = nextRow[key];
        if (!isMediaLike(val)) continue;
        if (!val.blob && !val.dataUrl) continue;

        const id = val.id || generateAttachmentId();
        let savedOk = false;

        if (val.blob instanceof Blob) {
          savedOk = await saveAttachmentBlob(id, val.blob);
        } else if (typeof val.dataUrl === 'string' && val.dataUrl.startsWith('data:')) {
          const blob = dataUrlToBlobSafe(val.dataUrl, val.mime || 'application/octet-stream');
          if (blob) {
            savedOk = await saveAttachmentBlob(id, blob);
          }
        }

        if (savedOk) {
          nextRow[key] = stripMediaAsset({ ...val, id });
          rowDirty = true;
          migrated = true;
        } else if (val.blob instanceof Blob) {
          // Never leave an un-cloneable File handle inside record metadata
          nextRow[key] = stripMediaAsset({ ...val, id });
          rowDirty = true;
          migrated = true;
        }
      }

      nextRows.push(rowDirty ? nextRow : row);
    }

    out[libId] = nextRows;
  }

  return {
    recordsByLibrary: migrated ? (out as TRec) : recordsByLibrary,
    migrated,
  };
}

/* -------------------------------------------------------------------------- */
/* Workspace Snapshot Load / Save                                             */
/* -------------------------------------------------------------------------- */

// FIFO write queue guarantees overlapping snapshot saves never commit out of order
// and overwrite a newer workspace state with a stale one.
let snapshotWriteQueue: Promise<IdbWriteResult> = Promise.resolve({ ok: true });

export async function saveSnapshotToIdbDetailed<TLib, TRec, TChart, TBackup, TAct>(
  snapshot: Omit<
    PersistedSnapshot<TLib, TRec, TChart, TBackup, TAct>,
    'schemaVersion' | 'updatedAt'
  >
): Promise<IdbWriteResult> {
  const cleanRecords = stripTransientFromRecords(
    snapshot.recordsByLibrary as unknown as Record<string, Array<Record<string, unknown>>>
  ) as unknown as TRec;

  const payload: PersistedSnapshot<TLib, TRec, TChart, TBackup, TAct> = {
    schemaVersion: STORAGE_SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    ...snapshot,
    recordsByLibrary: cleanRecords,
  };

  const nextWrite = snapshotWriteQueue
    .catch(() => ({ ok: false }))
    .then(() => idbSetDetailed<PersistedSnapshot<TLib, TRec, TChart, TBackup, TAct>>(SNAPSHOT_KEY, payload));
  snapshotWriteQueue = nextWrite;
  return nextWrite;
}

function parseIsoMs(val: string | undefined | null): number {
  if (!val) return 0;
  const ms = Date.parse(val);
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Recovers any newly created or unsynced libraries, records, or charts that were
 * written to localStorage synchronously right before a hard reload / app update
 * before the asynchronous IndexedDB write could finish.
 */
export function recoverLocalOverIdbSnapshot<
  TLib extends { id: string; updatedAt?: string; createdAt?: string },
  TRow extends { __id: string; __updatedAt?: string; __createdAt?: string },
  TChart extends { id: string; updatedAt?: string; createdAt?: string },
>(params: {
  snapLibraries: TLib[];
  snapRecordsByLibrary: Record<string, TRow[]>;
  snapSavedCharts: TChart[];
  snapUpdatedAt?: string;
  localLibraries: TLib[];
  localRecordsByLibrary: Record<string, TRow[]>;
  localSavedCharts: TChart[];
  localUpdatedAt?: string | null;
  deletedLibraryTombstones?: Record<string, string>;
  deletedRecordTombstones?: Record<string, string>;
}): {
  libraries: TLib[];
  recordsByLibrary: Record<string, TRow[]>;
  savedCharts: TChart[];
  recovered: boolean;
} {
  const {
    snapLibraries,
    snapRecordsByLibrary,
    snapSavedCharts,
    snapUpdatedAt,
    localLibraries,
    localRecordsByLibrary,
    localSavedCharts,
    localUpdatedAt,
    deletedLibraryTombstones = {},
    deletedRecordTombstones = {},
  } = params;

  const snapMs = parseIsoMs(snapUpdatedAt);
  const localMs = parseIsoMs(localUpdatedAt);
  const localIsNewer = localMs > snapMs;
  let recovered = false;

  // 1. Merge libraries
  const libMap = new Map<string, TLib>();
  const libOrder: string[] = [];
  for (const lib of snapLibraries) {
    if (!lib || !lib.id) continue;
    libMap.set(lib.id, lib);
    libOrder.push(lib.id);
  }

  for (const localLib of localLibraries) {
    if (!localLib || !localLib.id) continue;
    const localLibMs = Math.max(parseIsoMs(localLib.updatedAt), parseIsoMs(localLib.createdAt));
    const tombMs = parseIsoMs(deletedLibraryTombstones[localLib.id]);
    if (tombMs > 0 && tombMs >= localLibMs) continue;

    const existing = libMap.get(localLib.id);
    if (!existing) {
      if (snapLibraries.length === 0 || localIsNewer || localLibMs >= snapMs) {
        libMap.set(localLib.id, localLib);
        libOrder.push(localLib.id);
        recovered = true;
      }
    } else {
      const snapLibMs = Math.max(parseIsoMs(existing.updatedAt), parseIsoMs(existing.createdAt));
      if (localLibMs > snapLibMs) {
        libMap.set(localLib.id, localLib);
        recovered = true;
      }
    }
  }

  const mergedLibraries = libOrder.map((id) => libMap.get(id)!).filter(Boolean);

  // 2. Merge records per library
  const mergedRecords: Record<string, TRow[]> = {};
  const allLibIds = new Set<string>([
    ...Object.keys(snapRecordsByLibrary || {}),
    ...mergedLibraries.map((l) => l.id),
  ]);

  for (const libId of allLibIds) {
    const hasSnapBucket = Object.prototype.hasOwnProperty.call(snapRecordsByLibrary || {}, libId);
    const snapRows = hasSnapBucket && Array.isArray(snapRecordsByLibrary[libId]) ? snapRecordsByLibrary[libId] : [];
    const localRows = Array.isArray(localRecordsByLibrary?.[libId]) ? localRecordsByLibrary[libId] : [];

    if (!hasSnapBucket && localRows.length > 0) {
      const filtered = localRows.filter((row) => {
        if (!row || !row.__id) return false;
        const rowMs = Math.max(parseIsoMs(row.__updatedAt), parseIsoMs(row.__createdAt));
        const tombMs = parseIsoMs(deletedRecordTombstones[`${libId}::${row.__id}`]);
        return !(tombMs > 0 && tombMs >= rowMs);
      });
      mergedRecords[libId] = filtered;
      if (filtered.length > 0) recovered = true;
      continue;
    }

    const rowMap = new Map<string, TRow>();
    const rowOrder: string[] = [];
    for (const row of snapRows) {
      if (!row || !row.__id) continue;
      rowMap.set(row.__id, row);
      rowOrder.push(row.__id);
    }

    for (const localRow of localRows) {
      if (!localRow || !localRow.__id) continue;
      const localRowMs = Math.max(parseIsoMs(localRow.__updatedAt), parseIsoMs(localRow.__createdAt));
      const tombMs = parseIsoMs(deletedRecordTombstones[`${libId}::${localRow.__id}`]);
      if (tombMs > 0 && tombMs >= localRowMs) continue;

      const existing = rowMap.get(localRow.__id);
      if (!existing) {
        if (localIsNewer || localRowMs >= snapMs) {
          rowMap.set(localRow.__id, localRow);
          rowOrder.unshift(localRow.__id);
          recovered = true;
        }
      } else {
        const snapRowMs = Math.max(parseIsoMs(existing.__updatedAt), parseIsoMs(existing.__createdAt));
        if (localRowMs > snapRowMs) {
          rowMap.set(localRow.__id, localRow);
          recovered = true;
        }
      }
    }

    mergedRecords[libId] = rowOrder.map((id) => rowMap.get(id)!).filter(Boolean);
  }

  // 3. Merge saved charts
  const chartMap = new Map<string, TChart>();
  const chartOrder: string[] = [];
  for (const ch of snapSavedCharts || []) {
    if (!ch || !ch.id) continue;
    chartMap.set(ch.id, ch);
    chartOrder.push(ch.id);
  }
  for (const localCh of localSavedCharts || []) {
    if (!localCh || !localCh.id) continue;
    const localChMs = Math.max(parseIsoMs(localCh.updatedAt), parseIsoMs(localCh.createdAt));
    const existing = chartMap.get(localCh.id);
    if (!existing) {
      if (localIsNewer || localChMs >= snapMs) {
        chartMap.set(localCh.id, localCh);
        chartOrder.push(localCh.id);
        recovered = true;
      }
    } else {
      const snapChMs = Math.max(parseIsoMs(existing.updatedAt), parseIsoMs(existing.createdAt));
      if (localChMs > snapChMs) {
        chartMap.set(localCh.id, localCh);
        recovered = true;
      }
    }
  }
  const mergedCharts = chartOrder.map((id) => chartMap.get(id)!).filter(Boolean);

  return {
    libraries: mergedLibraries,
    recordsByLibrary: mergedRecords,
    savedCharts: mergedCharts,
    recovered,
  };
}

export async function saveSnapshotToIdb<TLib, TRec, TChart, TBackup, TAct>(
  snapshot: Omit<
    PersistedSnapshot<TLib, TRec, TChart, TBackup, TAct>,
    'schemaVersion' | 'updatedAt'
  >
): Promise<boolean> {
  const res = await saveSnapshotToIdbDetailed(snapshot);
  return res.ok;
}

export async function loadSnapshotFromIdbDetailed<TLib, TRec, TChart, TBackup, TAct>(): Promise<
  SnapshotLoadResult<TLib, TRec, TChart, TBackup, TAct>
> {
  const res = await idbGetDetailed<PersistedSnapshot<TLib, TRec, TChart, TBackup, TAct>>(
    SNAPSHOT_KEY
  );
  if (res.status === 'error') return res;
  if (res.status === 'empty') return { status: 'empty' };
  return { status: 'ok', snapshot: res.value };
}

export async function loadSnapshotFromIdb<TLib, TRec, TChart, TBackup, TAct>(): Promise<
  PersistedSnapshot<TLib, TRec, TChart, TBackup, TAct> | null
> {
  const res = await loadSnapshotFromIdbDetailed<TLib, TRec, TChart, TBackup, TAct>();
  return res.status === 'ok' ? res.snapshot : null;
}
