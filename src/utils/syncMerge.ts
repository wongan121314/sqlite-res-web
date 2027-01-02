/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { LibraryDef, RecordRow } from '../types/database';
import type { SavedChartDef } from '../components/LibraryChartsPanel';

/**
 * Tracks deletion timestamps so deleting a library, record, or chart on one
 * device propagates to other devices on the next two-way Google Drive sync
 * instead of resurrecting deleted items.
 */
export interface SyncTombstones {
  libraries: Record<string, string>; // libraryId -> ISO timestamp
  records: Record<string, string>; // `${libraryId}::${recordId}` -> ISO timestamp
  charts: Record<string, string>; // chartId -> ISO timestamp
}

export const EMPTY_TOMBSTONES: SyncTombstones = {
  libraries: {},
  records: {},
  charts: {},
};

const TOMBSTONE_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000; // prune after 90 days

export function makeRecordTombstoneKey(libraryId: string, recordId: string): string {
  return `${libraryId}::${recordId}`;
}

export function normalizeTombstones(raw: unknown): SyncTombstones {
  const src = raw && typeof raw === 'object' ? (raw as Partial<SyncTombstones>) : {};
  return {
    libraries: src.libraries && typeof src.libraries === 'object' ? { ...src.libraries } : {},
    records: src.records && typeof src.records === 'object' ? { ...src.records } : {},
    charts: src.charts && typeof src.charts === 'object' ? { ...src.charts } : {},
  };
}

function toMs(iso?: string): number {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : 0;
}

function mergeTombstoneMaps(
  a: Record<string, string>,
  b: Record<string, string>,
  nowMs: number
): Record<string, string> {
  const out: Record<string, string> = {};
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  keys.forEach((k) => {
    const ta = toMs(a[k]);
    const tb = toMs(b[k]);
    const bestMs = Math.max(ta, tb);
    if (bestMs > 0 && nowMs - bestMs <= TOMBSTONE_MAX_AGE_MS) {
      out[k] = ta >= tb ? a[k] : b[k];
    }
  });
  return out;
}

export interface TwoWayMergeResult {
  libraries: LibraryDef[];
  recordsByLibrary: Record<string, RecordRow[]>;
  savedCharts: SavedChartDef[];
  tombstones: SyncTombstones;
  stats: {
    pulledLibraries: number;
    pushedLibraries: number;
    pulledRecords: number;
    updatedRecords: number;
    deletedRecords: number;
    remoteChanged: boolean;
    localChanged: boolean;
  };
}

/**
 * Pure last-write-wins two-way merge between local workspace state and the
 * remote `fieldbase-database.json` snapshot stored in the user's Google Drive.
 */
export function mergeWorkspaces(
  local: {
    libraries: LibraryDef[];
    recordsByLibrary: Record<string, RecordRow[]>;
    savedCharts: SavedChartDef[];
    tombstones?: SyncTombstones;
  },
  remote: {
    libraries: LibraryDef[];
    recordsByLibrary: Record<string, RecordRow[]>;
    savedCharts?: SavedChartDef[];
    tombstones?: SyncTombstones;
  }
): TwoWayMergeResult {
  const nowMs = Date.now();
  const lt = normalizeTombstones(local.tombstones);
  const rt = normalizeTombstones(remote.tombstones);

  const tombstones: SyncTombstones = {
    libraries: mergeTombstoneMaps(lt.libraries, rt.libraries, nowMs),
    records: mergeTombstoneMaps(lt.records, rt.records, nowMs),
    charts: mergeTombstoneMaps(lt.charts, rt.charts, nowMs),
  };

  let pulledLibraries = 0;
  let pushedLibraries = 0;
  let pulledRecords = 0;
  let updatedRecords = 0;
  let deletedRecords = 0;
  let localChanged = false;
  let remoteChanged = false;

  // 1. Merge Libraries by id
  const localLibMap = new Map<string, LibraryDef>();
  local.libraries.forEach((l) => localLibMap.set(l.id, l));
  const remoteLibMap = new Map<string, LibraryDef>();
  remote.libraries.forEach((l) => remoteLibMap.set(l.id, l));

  const allLibIds = new Set<string>([...localLibMap.keys(), ...remoteLibMap.keys()]);
  const mergedLibMap = new Map<string, LibraryDef>();

  // Preserve local order first, then append new remote libraries
  const orderedLibIds: string[] = [];
  local.libraries.forEach((l) => orderedLibIds.push(l.id));
  remote.libraries.forEach((l) => {
    if (!localLibMap.has(l.id)) orderedLibIds.push(l.id);
  });

  orderedLibIds.forEach((id) => {
    const loc = localLibMap.get(id);
    const rem = remoteLibMap.get(id);
    const delMs = toMs(tombstones.libraries[id]);

    if (loc && rem) {
      const locMs = toMs(loc.updatedAt || loc.createdAt);
      const remMs = toMs(rem.updatedAt || rem.createdAt);
      if (delMs > Math.max(locMs, remMs)) {
        localChanged = true;
        remoteChanged = true;
        return;
      }
      if (remMs > locMs) {
        mergedLibMap.set(id, rem);
        localChanged = true;
        pulledLibraries += 1;
      } else if (locMs > remMs) {
        mergedLibMap.set(id, loc);
        remoteChanged = true;
        pushedLibraries += 1;
      } else {
        // Same timestamp — check if content differs shallowly
        if (JSON.stringify(loc) !== JSON.stringify(rem)) {
          mergedLibMap.set(id, loc);
          remoteChanged = true;
        } else {
          mergedLibMap.set(id, loc);
        }
      }
    } else if (loc) {
      const locMs = toMs(loc.updatedAt || loc.createdAt);
      if (delMs >= locMs && delMs > 0) {
        // Deleted remotely after last local edit
        localChanged = true;
      } else {
        mergedLibMap.set(id, loc);
        remoteChanged = true;
        pushedLibraries += 1;
      }
    } else if (rem) {
      const remMs = toMs(rem.updatedAt || rem.createdAt);
      if (delMs >= remMs && delMs > 0) {
        // Deleted locally after last remote edit
        remoteChanged = true;
      } else {
        mergedLibMap.set(id, rem);
        localChanged = true;
        pulledLibraries += 1;
      }
    }
  });

  const libraries: LibraryDef[] = [];
  orderedLibIds.forEach((id) => {
    const item = mergedLibMap.get(id);
    if (item) libraries.push(item);
  });

  // 2. Merge Records per surviving library
  const recordsByLibrary: Record<string, RecordRow[]> = {};
  allLibIds.forEach((libId) => {
    if (!mergedLibMap.has(libId)) return;
    const locRows = local.recordsByLibrary[libId] || [];
    const remRows = remote.recordsByLibrary[libId] || [];

    const locMap = new Map<string, RecordRow>();
    locRows.forEach((r) => locMap.set(r.__id, r));
    const remMap = new Map<string, RecordRow>();
    remRows.forEach((r) => remMap.set(r.__id, r));

    const orderedRecIds: string[] = [];
    locRows.forEach((r) => orderedRecIds.push(r.__id));
    remRows.forEach((r) => {
      if (!locMap.has(r.__id)) orderedRecIds.push(r.__id);
    });

    const outRows: RecordRow[] = [];
    orderedRecIds.forEach((recId) => {
      const loc = locMap.get(recId);
      const rem = remMap.get(recId);
      const delMs = toMs(tombstones.records[makeRecordTombstoneKey(libId, recId)]);

      if (loc && rem) {
        const locMs = toMs(loc.__updatedAt || loc.__createdAt);
        const remMs = toMs(rem.__updatedAt || rem.__createdAt);
        if (delMs > Math.max(locMs, remMs)) {
          localChanged = true;
          remoteChanged = true;
          deletedRecords += 1;
          return;
        }
        if (remMs > locMs) {
          outRows.push(rem);
          localChanged = true;
          updatedRecords += 1;
        } else if (locMs > remMs) {
          outRows.push(loc);
          remoteChanged = true;
        } else {
          if (JSON.stringify(loc) !== JSON.stringify(rem)) {
            outRows.push(loc);
            remoteChanged = true;
          } else {
            outRows.push(loc);
          }
        }
      } else if (loc) {
        const locMs = toMs(loc.__updatedAt || loc.__createdAt);
        if (delMs >= locMs && delMs > 0) {
          localChanged = true;
          deletedRecords += 1;
        } else {
          outRows.push(loc);
          remoteChanged = true;
        }
      } else if (rem) {
        const remMs = toMs(rem.__updatedAt || rem.__createdAt);
        if (delMs >= remMs && delMs > 0) {
          remoteChanged = true;
        } else {
          outRows.push(rem);
          localChanged = true;
          pulledRecords += 1;
        }
      }
    });

    recordsByLibrary[libId] = outRows;
  });

  // 3. Merge Saved Charts by id
  const locCharts = local.savedCharts || [];
  const remCharts = remote.savedCharts || [];
  const locChartMap = new Map<string, SavedChartDef>();
  locCharts.forEach((c) => locChartMap.set(c.id, c));
  const remChartMap = new Map<string, SavedChartDef>();
  remCharts.forEach((c) => remChartMap.set(c.id, c));

  const orderedChartIds: string[] = [];
  locCharts.forEach((c) => orderedChartIds.push(c.id));
  remCharts.forEach((c) => {
    if (!locChartMap.has(c.id)) orderedChartIds.push(c.id);
  });

  const savedCharts: SavedChartDef[] = [];
  orderedChartIds.forEach((cid) => {
    const loc = locChartMap.get(cid);
    const rem = remChartMap.get(cid);
    const delMs = toMs(tombstones.charts[cid]);
    const ownerLibId = (loc || rem)?.libraryId;
    if (ownerLibId && !mergedLibMap.has(ownerLibId)) {
      if (loc) localChanged = true;
      if (rem) remoteChanged = true;
      return;
    }
    if (loc && rem) {
      if (delMs > 0) {
        localChanged = true;
        remoteChanged = true;
        return;
      }
      savedCharts.push(loc);
    } else if (loc) {
      if (delMs > 0) {
        localChanged = true;
      } else {
        savedCharts.push(loc);
        remoteChanged = true;
      }
    } else if (rem) {
      if (delMs > 0) {
        remoteChanged = true;
      } else {
        savedCharts.push(rem);
        localChanged = true;
      }
    }
  });

  return {
    libraries,
    recordsByLibrary,
    savedCharts,
    tombstones,
    stats: {
      pulledLibraries,
      pushedLibraries,
      pulledRecords,
      updatedRecords,
      deletedRecords,
      remoteChanged,
      localChanged,
    },
  };
}

/**
 * Merges ONLY `targetLibraryId` (its schema, records, charts, and tombstones)
 * between local and remote Drive state, preserving all other local libraries
 * locally and preserving all other remote libraries inside the pushed envelope.
 */
export function mergeSingleLibrary(
  local: {
    libraries: LibraryDef[];
    recordsByLibrary: Record<string, RecordRow[]>;
    savedCharts: SavedChartDef[];
    tombstones?: SyncTombstones;
  },
  remote: {
    libraries: LibraryDef[];
    recordsByLibrary: Record<string, RecordRow[]>;
    savedCharts?: SavedChartDef[];
    tombstones?: SyncTombstones;
  },
  targetLibraryId: string
): TwoWayMergeResult & {
  remoteEnvelopeLibraries: LibraryDef[];
  remoteEnvelopeRecordsByLibrary: Record<string, RecordRow[]>;
  remoteEnvelopeSavedCharts: SavedChartDef[];
  localOnlyLibrary: LibraryDef | undefined;
} {
  const lt = normalizeTombstones(local.tombstones);
  const rt = normalizeTombstones(remote.tombstones);
  const targetPrefix = `${targetLibraryId}::`;

  const scopedLocalRecTombstones: Record<string, string> = {};
  Object.keys(lt.records).forEach((k) => {
    if (k.startsWith(targetPrefix)) scopedLocalRecTombstones[k] = lt.records[k];
  });
  const scopedRemoteRecTombstones: Record<string, string> = {};
  Object.keys(rt.records).forEach((k) => {
    if (k.startsWith(targetPrefix)) scopedRemoteRecTombstones[k] = rt.records[k];
  });

  const localLib = local.libraries.find((l) => l.id === targetLibraryId);
  const remoteLib = remote.libraries.find((l) => l.id === targetLibraryId);
  const localCharts = (local.savedCharts || []).filter((c) => c.libraryId === targetLibraryId);
  const remoteCharts = (remote.savedCharts || []).filter((c) => c.libraryId === targetLibraryId);

  const scopedMerge = mergeWorkspaces(
    {
      libraries: localLib ? [localLib] : [],
      recordsByLibrary: localLib ? { [targetLibraryId]: local.recordsByLibrary[targetLibraryId] || [] } : {},
      savedCharts: localCharts,
      tombstones: {
        libraries: lt.libraries[targetLibraryId] ? { [targetLibraryId]: lt.libraries[targetLibraryId] } : {},
        records: scopedLocalRecTombstones,
        charts: Object.fromEntries(
          Object.entries(lt.charts).filter(([cid]) =>
            localCharts.some((c) => c.id === cid) || remoteCharts.some((c) => c.id === cid)
          )
        ),
      },
    },
    {
      libraries: remoteLib ? [remoteLib] : [],
      recordsByLibrary: remoteLib ? { [targetLibraryId]: remote.recordsByLibrary[targetLibraryId] || [] } : {},
      savedCharts: remoteCharts,
      tombstones: {
        libraries: rt.libraries[targetLibraryId] ? { [targetLibraryId]: rt.libraries[targetLibraryId] } : {},
        records: scopedRemoteRecTombstones,
        charts: Object.fromEntries(
          Object.entries(rt.charts).filter(([cid]) =>
            localCharts.some((c) => c.id === cid) || remoteCharts.some((c) => c.id === cid)
          )
        ),
      },
    }
  );

  const mergedTargetLib = scopedMerge.libraries.find((l) => l.id === targetLibraryId);
  const mergedTargetRecs = mergedTargetLib ? scopedMerge.recordsByLibrary[targetLibraryId] || [] : undefined;
  const mergedTargetCharts = scopedMerge.savedCharts;

  // Build next LOCAL workspace: leave every other local library/records/charts untouched
  const nextLocalLibs = mergedTargetLib
    ? localLib
      ? local.libraries.map((l) => (l.id === targetLibraryId ? mergedTargetLib : l))
      : [...local.libraries, mergedTargetLib]
    : local.libraries.filter((l) => l.id !== targetLibraryId);

  const nextLocalRecs: Record<string, RecordRow[]> = { ...local.recordsByLibrary };
  if (mergedTargetLib && mergedTargetRecs) {
    nextLocalRecs[targetLibraryId] = mergedTargetRecs;
  } else {
    delete nextLocalRecs[targetLibraryId];
  }

  const nextLocalCharts = [
    ...(local.savedCharts || []).filter((c) => c.libraryId !== targetLibraryId),
    ...mergedTargetCharts,
  ];

  // Build next REMOTE envelope: preserve every other remote library/records/charts untouched
  const remoteEnvelopeLibraries = mergedTargetLib
    ? remoteLib
      ? remote.libraries.map((l) => (l.id === targetLibraryId ? mergedTargetLib : l))
      : [...remote.libraries, mergedTargetLib]
    : remote.libraries.filter((l) => l.id !== targetLibraryId);

  const remoteEnvelopeRecordsByLibrary: Record<string, RecordRow[]> = { ...remote.recordsByLibrary };
  if (mergedTargetLib && mergedTargetRecs) {
    remoteEnvelopeRecordsByLibrary[targetLibraryId] = mergedTargetRecs;
  } else {
    delete remoteEnvelopeRecordsByLibrary[targetLibraryId];
  }

  const remoteEnvelopeSavedCharts = [
    ...(remote.savedCharts || []).filter((c) => c.libraryId !== targetLibraryId),
    ...mergedTargetCharts,
  ];

  // Merge scoped tombstones back without dropping tombstones for other libraries
  const nextOtherLocalRecTombstones: Record<string, string> = {};
  Object.keys(lt.records).forEach((k) => {
    if (!k.startsWith(targetPrefix)) nextOtherLocalRecTombstones[k] = lt.records[k];
  });
  const nextOtherLocalLibTombstones = { ...lt.libraries };
  delete nextOtherLocalLibTombstones[targetLibraryId];

  const mergedTombstones: SyncTombstones = {
    libraries: { ...nextOtherLocalLibTombstones, ...scopedMerge.tombstones.libraries },
    records: { ...nextOtherLocalRecTombstones, ...scopedMerge.tombstones.records },
    charts: { ...lt.charts, ...scopedMerge.tombstones.charts },
  };

  return {
    libraries: nextLocalLibs,
    recordsByLibrary: nextLocalRecs,
    savedCharts: nextLocalCharts,
    tombstones: mergedTombstones,
    stats: scopedMerge.stats,
    remoteEnvelopeLibraries,
    remoteEnvelopeRecordsByLibrary,
    remoteEnvelopeSavedCharts,
    localOnlyLibrary: mergedTargetLib,
  };
}

/**
 * Pure two-way last-write-wins merge for visual workflows stored in localStorage
 * and included in the Google Drive Sync envelope.
 */
export function mergeWorkflowArrays<T extends { id: string; updatedAt?: string }>(
  local: T[],
  remote: T[] | undefined
): { merged: T[]; localChanged: boolean; remoteChanged: boolean; pulledCount: number } {
  const safeLocal = Array.isArray(local) ? local : [];
  const safeRemote = Array.isArray(remote) ? remote : [];

  const localMap = new Map<string, T>();
  safeLocal.forEach((w) => {
    if (w && typeof w.id === 'string') localMap.set(w.id, w);
  });
  const remoteMap = new Map<string, T>();
  safeRemote.forEach((w) => {
    if (w && typeof w.id === 'string') remoteMap.set(w.id, w);
  });

  const orderedIds: string[] = [];
  safeLocal.forEach((w) => {
    if (w && typeof w.id === 'string' && !orderedIds.includes(w.id)) orderedIds.push(w.id);
  });
  safeRemote.forEach((w) => {
    if (w && typeof w.id === 'string' && !localMap.has(w.id) && !orderedIds.includes(w.id)) {
      orderedIds.push(w.id);
    }
  });

  let localChanged = false;
  let remoteChanged = false;
  let pulledCount = 0;
  const merged: T[] = [];

  orderedIds.forEach((id) => {
    const loc = localMap.get(id);
    const rem = remoteMap.get(id);
    if (loc && rem) {
      const locMs = toMs(loc.updatedAt);
      const remMs = toMs(rem.updatedAt);
      if (remMs > locMs) {
        merged.push(rem);
        localChanged = true;
        pulledCount += 1;
      } else if (locMs > remMs) {
        merged.push(loc);
        remoteChanged = true;
      } else if (JSON.stringify(loc) !== JSON.stringify(rem)) {
        merged.push(loc);
        remoteChanged = true;
      } else {
        merged.push(loc);
      }
    } else if (loc) {
      merged.push(loc);
      remoteChanged = true;
    } else if (rem) {
      merged.push(rem);
      localChanged = true;
      pulledCount += 1;
    }
  });

  merged.sort((a, b) => toMs(b.updatedAt) - toMs(a.updatedAt));
  return { merged, localChanged, remoteChanged, pulledCount };
}
