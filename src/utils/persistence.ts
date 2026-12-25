/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Versioned dual-layer persistence (localStorage + IndexedDB).
 *
 * Guarantees user data survives app releases, service worker updates,
 * and partial browser storage evictions on mobile devices:
 *  - Writes synchronously to localStorage (fast initial reads).
 *  - Mirrors full versioned snapshots asynchronously into IndexedDB (`fieldbase_db`),
 *    which has a much larger quota than localStorage and survives cache refreshes.
 *  - Requests persistent storage (`navigator.storage.persist()`) on supported browsers.
 *  - Never overwrites existing user data with starter defaults on version upgrades.
 */

export const STORAGE_SCHEMA_VERSION = 2;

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
} as const;

const IDB_NAME = 'fieldbase_persistent_db';
const IDB_VERSION = 2;
const IDB_STORE = 'kv_store';
const IDB_ATTACHMENTS_STORE = 'attachments_store';

export interface PersistedSnapshot<TLib = unknown, TRec = unknown, TChart = unknown, TBackup = unknown, TAct = unknown> {
  schemaVersion: number;
  updatedAt: string;
  libraries: TLib;
  recordsByLibrary: TRec;
  savedCharts: TChart;
  backups: TBackup;
  activity: TAct;
}

function openIdb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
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
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result !== undefined ? (req.result as T) : null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    } finally {
      try {
        db.close();
      } catch {
        // ignore
      }
    }
  });
}

export async function idbSet<T>(key: string, value: T): Promise<boolean> {
  const db = await openIdb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    } finally {
      try {
        db.close();
      } catch {
        // ignore
      }
    }
  });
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
    // Storage quota exceeded (e.g., large attachment dataUrl) — IndexedDB mirror will still persist it.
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

/**
 * Stamps schema version without ever clearing existing records.
 * Future migrations can transform shapes in place here.
 */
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

/**
 * Ask the browser to exempt Fieldbase origin storage from automatic eviction
 * (important on Android Chrome / mobile PWAs with tight disk space).
 */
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

export async function saveSnapshotToIdb<TLib, TRec, TChart, TBackup, TAct>(
  snapshot: Omit<PersistedSnapshot<TLib, TRec, TChart, TBackup, TAct>, 'schemaVersion' | 'updatedAt'>
): Promise<boolean> {
  return idbSet<PersistedSnapshot<TLib, TRec, TChart, TBackup, TAct>>('workspace_snapshot', {
    schemaVersion: STORAGE_SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    ...snapshot,
  });
}

export async function loadSnapshotFromIdb<TLib, TRec, TChart, TBackup, TAct>(): Promise<
  PersistedSnapshot<TLib, TRec, TChart, TBackup, TAct> | null
> {
  return idbGet<PersistedSnapshot<TLib, TRec, TChart, TBackup, TAct>>('workspace_snapshot');
}

export async function saveAttachmentBlob(id: string, blob: Blob | File): Promise<boolean> {
  const db = await openIdb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_ATTACHMENTS_STORE, 'readwrite');
      const store = tx.objectStore(IDB_ATTACHMENTS_STORE);
      store.put(blob, id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    } finally {
      try {
        db.close();
      } catch {}
    }
  });
}

export async function loadAttachmentBlob(id: string): Promise<Blob | null> {
  const db = await openIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_ATTACHMENTS_STORE, 'readonly');
      const store = tx.objectStore(IDB_ATTACHMENTS_STORE);
      const req = store.get(id);
      req.onsuccess = () => resolve(req.result instanceof Blob ? req.result : null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    } finally {
      try {
        db.close();
      } catch {}
    }
  });
}
