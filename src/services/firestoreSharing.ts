/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { User, signInWithPopup, signOut } from 'firebase/auth';
import {
  Timestamp,
  Unsubscribe,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { CellValue, LibraryDef, LibraryIconName, RecordRow, isMediaAsset } from '../types/database';
import { OperationType, auth, db, googleProvider, handleFirestoreError } from '../firebase/config';

export type SharedMemberRole = 'viewer' | 'editor' | 'contributor' | 'custom';

export interface MemberPermissions {
  canView: boolean;
  canAdd: boolean;
  canEdit: boolean;
  canDelete: boolean;
}

export interface SharedLibraryMeta {
  libraryId: string;
  ownerUid: string;
  ownerEmail: string;
  ownerName: string;
  name: string;
  singularName: string;
  description: string;
  icon: string;
  color: string;
  group?: string;
  fields: LibraryDef['fields'];
  structureLocked?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SharedLibraryMember extends MemberPermissions {
  memberKey: string;
  libraryId: string;
  ownerUid: string;
  email: string;
  role: SharedMemberRole;
  invitedByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SharedLibraryIndexEntry extends MemberPermissions {
  libraryId: string;
  memberKey: string;
  ownerUid: string;
  ownerEmail: string;
  ownerName: string;
  libraryName: string;
  libraryIcon: string;
  libraryColor: string;
  role: SharedMemberRole;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

/**
 * Deterministic bijective email-to-Firestore-doc-ID encoding.
 * Matches `emailToKey(email)` in firestore.rules exactly.
 */
export function emailToMemberKey(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/_/g, '__')
    .replace(/@/g, '_a_')
    .replace(/\./g, '_d_')
    .replace(/\+/g, '_p_')
    .replace(/%/g, '_c_');
}

export function deriveMemberRole(p: MemberPermissions): SharedMemberRole {
  if (p.canView && !p.canAdd && !p.canEdit && !p.canDelete) return 'viewer';
  if (p.canView && p.canAdd && p.canEdit && !p.canDelete) return 'editor';
  if (p.canView && p.canAdd && !p.canEdit && !p.canDelete) return 'contributor';
  return 'custom';
}

export function formatPermissionSummary(p: MemberPermissions): string {
  const parts: string[] = [];
  if (p.canView) parts.push('View');
  if (p.canAdd) parts.push('Add');
  if (p.canEdit) parts.push('Edit');
  if (p.canDelete) parts.push('Delete');
  return parts.length > 0 ? parts.join(' · ') : 'No access';
}

export function toSafeFirestoreId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  return cleaned || `id_${Date.now()}`;
}

export function sharedLibraryMetaToLibraryDef(meta: SharedLibraryMeta): LibraryDef {
  return {
    id: meta.libraryId,
    name: meta.name,
    singularName: meta.singularName || meta.name,
    description: meta.description || '',
    icon: (meta.icon || 'database') as LibraryIconName,
    color: meta.color || '#1d5ce0',
    group: meta.group || 'Shared',
    defaultView: 'table',
    fields: Array.isArray(meta.fields) ? meta.fields : [],
    lockStructure: Boolean(meta.structureLocked),
    isStarter: false,
    createdAt: meta.createdAt ? meta.createdAt.toDate().toISOString() : new Date().toISOString(),
    updatedAt: meta.updatedAt ? meta.updatedAt.toDate().toISOString() : new Date().toISOString(),
  };
}

/**
 * Strip transient local-only keys, undefined values, and raw binary/base64 payloads
 * so Firestore documents remain compact (attachments stay metadata / Drive references).
 */
export function sanitizeValueForFirestore(value: unknown): unknown {
  if (value === undefined) return null;
  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    if (typeof value === 'string' && value.length > 100_000) {
      return value.slice(0, 100_000);
    }
    return value;
  }
  if (isMediaAsset(value)) {
    // Firestore forbids document field names starting and ending with "__"
    const cleanAsset: Record<string, unknown> = {
      _fbMedia: true,
      kind: value.kind || 'file',
      name: String(value.name || 'attachment').slice(0, 240),
      mime: String(value.mime || 'application/octet-stream').slice(0, 120),
      size: Number.isFinite(value.size) ? value.size : 0,
    };
    if (value.id) cleanAsset.id = String(value.id).slice(0, 128);
    if (value.driveFileId) cleanAsset.driveFileId = String(value.driveFileId).slice(0, 200);
    if (value.driveFileName) cleanAsset.driveFileName = String(value.driveFileName).slice(0, 240);
    if (value.driveFolderId) cleanAsset.driveFolderId = String(value.driveFolderId).slice(0, 200);
    if (value.storageMode) cleanAsset.storageMode = value.storageMode;
    return cleanAsset;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 200).map((item) => sanitizeValueForFirestore(item));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      if (k === 'blob' || k === 'dataUrl') continue;
      if (k === '__media__') {
        out._fbMedia = sanitizeValueForFirestore(v);
        continue;
      }
      if (k === '__blob__') {
        out._fbBlob = sanitizeValueForFirestore(v);
        continue;
      }
      if (/^__.*__$/.test(k)) {
        // Rename any other reserved __key__ to _fb_key_
        const safeKey = `_fb_${k.slice(2, -2)}_`;
        out[safeKey] = sanitizeValueForFirestore(v);
        continue;
      }
      out[k] = sanitizeValueForFirestore(v);
    }
    return out;
  }
  return String(value);
}

/**
 * Restore Firestore-safe marker keys (_fbMedia, _fbBlob, _fb_*_) back to
 * in-app conventions (__media__, __blob__, __*__) after reading from Firestore.
 */
export function restoreValueFromFirestore(value: unknown): unknown {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => restoreValueFromFirestore(item));
  }
  const obj = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === '_fbMedia') {
      out.__media__ = v;
    } else if (k === '_fbBlob') {
      out.__blob__ = v;
    } else if (/^_fb_.+_$/.test(k)) {
      out[`__${k.slice(4, -1)}__`] = restoreValueFromFirestore(v);
    } else {
      out[k] = restoreValueFromFirestore(v);
    }
  }
  return out;
}

export function sanitizeRecordDataForFirestore(row: RecordRow): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  let count = 0;
  for (const [k, v] of Object.entries(row)) {
    if (k === '__id' || k === '__createdAt' || k === '__updatedAt') continue;
    if (v === undefined) continue;
    if (count >= 150) break;
    const safeKey = /^__.*__$/.test(k) ? `_fb_${k.slice(2, -2)}_` : k;
    out[safeKey] = sanitizeValueForFirestore(v);
    count += 1;
  }
  return out;
}

function sanitizeFieldsForFirestore(fields: LibraryDef['fields']): LibraryDef['fields'] {
  return fields.slice(0, 120).map((f) => {
    const clean = sanitizeValueForFirestore(f) as LibraryDef['fields'][number];
    return clean;
  });
}

// ---------------------------------------------------------------------------
// Auth & User Profile
// ---------------------------------------------------------------------------
export async function signInWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  await syncUserProfile(cred.user);
  return cred.user;
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

export async function syncUserProfile(user: User): Promise<void> {
  if (!user.email) return;
  const uid = toSafeFirestoreId(user.uid);
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const existing = await getDoc(ref);
    const displayName = (user.displayName || user.email.split('@')[0] || 'User').slice(0, 120);
    const photoURL = user.photoURL ? user.photoURL.slice(0, 500) : undefined;
    if (!existing.exists()) {
      const payload: Record<string, unknown> = {
        uid,
        email: user.email.toLowerCase().slice(0, 254),
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (photoURL) payload.photoURL = photoURL;
      await setDoc(ref, payload);
    } else {
      const updatePayload: Record<string, unknown> = {
        displayName,
        updatedAt: serverTimestamp(),
      };
      if (photoURL) updatePayload.photoURL = photoURL;
      await updateDoc(ref, updatePayload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ---------------------------------------------------------------------------
// Library Publishing & Schema Sync
// ---------------------------------------------------------------------------
export async function publishLibraryToCloud(
  user: User,
  library: LibraryDef,
  records: RecordRow[],
  isAlreadyPublished = false
): Promise<string> {
  if (!user.email) throw new Error('A verified Google account email is required.');
  const libraryId = toSafeFirestoreId(library.id);
  const libPath = `sharedLibraries/${libraryId}`;
  const libRef = doc(db, 'sharedLibraries', libraryId);
  const ownerEmail = user.email.toLowerCase().slice(0, 254);
  const ownerName = (user.displayName || ownerEmail.split('@')[0] || 'Owner').slice(0, 120);

  try {
    const basePayload: Record<string, unknown> = {
      name: (library.name || 'Untitled').slice(0, 120),
      singularName: (library.singularName || library.name || 'Record').slice(0, 80),
      description: (library.description || '').slice(0, 1000),
      icon: (library.icon || 'database').slice(0, 60),
      color: (library.color || '#1d5ce0').slice(0, 32),
      group: (library.group || 'My Libraries').slice(0, 80),
      fields: sanitizeFieldsForFirestore(library.fields || []),
      structureLocked: Boolean(library.lockStructure),
      ownerName,
      updatedAt: serverTimestamp(),
    };

    if (!isAlreadyPublished) {
      // Create directly so we don't trigger a denied getDoc on a non-existent doc
      try {
        await setDoc(libRef, {
          ...basePayload,
          libraryId,
          ownerUid: user.uid,
          ownerEmail,
          createdAt: serverTimestamp(),
        });
      } catch (createErr) {
        // If doc already exists and belongs to this user, update it instead
        const existing = await getDoc(libRef).catch(() => null);
        if (existing && existing.exists()) {
          await updateDoc(libRef, basePayload);
        } else {
          throw createErr;
        }
      }
    } else {
      await updateDoc(libRef, basePayload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, libPath);
  }

  // Push records in batches (safe under 500-op Firestore batch limit)
  const chunkSize = 200;
  for (let i = 0; i < records.length; i += chunkSize) {
    const chunk = records.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const row of chunk) {
      const recordId = toSafeFirestoreId(row.__id);
      const recRef = doc(db, 'sharedLibraries', libraryId, 'records', recordId);
      batch.set(recRef, {
        recordId,
        libraryId,
        ownerUid: user.uid,
        data: sanitizeRecordDataForFirestore(row),
        createdByUid: user.uid,
        createdByEmail: ownerEmail,
        updatedByUid: user.uid,
        updatedByEmail: ownerEmail,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `${libPath}/records`);
    }
  }

  return libraryId;
}

export async function updateSharedLibrarySchema(
  user: User,
  library: LibraryDef,
  members: SharedLibraryMember[]
): Promise<void> {
  if (!user.email) return;
  const libraryId = toSafeFirestoreId(library.id);
  const libPath = `sharedLibraries/${libraryId}`;
  const ownerName = (user.displayName || user.email.split('@')[0] || 'Owner').slice(0, 120);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'sharedLibraries', libraryId), {
      name: (library.name || 'Untitled').slice(0, 120),
      singularName: (library.singularName || library.name || 'Record').slice(0, 80),
      description: (library.description || '').slice(0, 1000),
      icon: (library.icon || 'database').slice(0, 60),
      color: (library.color || '#1d5ce0').slice(0, 32),
      group: (library.group || 'My Libraries').slice(0, 80),
      fields: sanitizeFieldsForFirestore(library.fields || []),
      structureLocked: Boolean(library.lockStructure),
      ownerName,
      updatedAt: serverTimestamp(),
    });
    // Sync display metadata on each invited member's index entry
    for (const m of members) {
      batch.update(doc(db, 'userSharedIndex', m.memberKey, 'libraries', libraryId), {
        libraryName: (library.name || 'Untitled').slice(0, 120),
        libraryIcon: (library.icon || 'database').slice(0, 60),
        libraryColor: (library.color || '#1d5ce0').slice(0, 32),
        ownerName,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, libPath);
  }
}

// ---------------------------------------------------------------------------
// Member Invites & Granular Permissions (Atomic Batch with userSharedIndex)
// ---------------------------------------------------------------------------
export async function inviteOrUpdateMember(
  user: User,
  library: Pick<LibraryDef, 'id' | 'name' | 'icon' | 'color'>,
  targetEmail: string,
  permissions: MemberPermissions
): Promise<void> {
  if (!user.email) throw new Error('Signed-in email required.');
  const normalizedEmail = targetEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  if (normalizedEmail === user.email.trim().toLowerCase()) {
    throw new Error('You already own this library.');
  }

  const libraryId = toSafeFirestoreId(library.id);
  const memberKey = emailToMemberKey(normalizedEmail);
  const ownerEmail = user.email.toLowerCase().slice(0, 254);
  const ownerName = (user.displayName || ownerEmail.split('@')[0] || 'Owner').slice(0, 120);
  const safePerms: MemberPermissions = {
    canView: true, // Always grant view when sharing so member can access the library
    canAdd: Boolean(permissions.canAdd),
    canEdit: Boolean(permissions.canEdit),
    canDelete: Boolean(permissions.canDelete),
  };
  const role = deriveMemberRole(safePerms);

  const memberRef = doc(db, 'sharedLibraries', libraryId, 'members', memberKey);
  const indexRef = doc(db, 'userSharedIndex', memberKey, 'libraries', libraryId);
  const path = `sharedLibraries/${libraryId}/members/${memberKey}`;

  try {
    const existingMember = await getDoc(memberRef);
    const batch = writeBatch(db);
    if (!existingMember.exists()) {
      batch.set(memberRef, {
        memberKey,
        libraryId,
        ownerUid: user.uid,
        email: normalizedEmail,
        role,
        ...safePerms,
        invitedByUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(indexRef, {
        libraryId,
        memberKey,
        ownerUid: user.uid,
        ownerEmail,
        ownerName,
        libraryName: (library.name || 'Untitled').slice(0, 120),
        libraryIcon: (library.icon || 'database').slice(0, 60),
        libraryColor: (library.color || '#1d5ce0').slice(0, 32),
        role,
        ...safePerms,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(memberRef, {
        role,
        ...safePerms,
        updatedAt: serverTimestamp(),
      });
      batch.update(indexRef, {
        libraryName: (library.name || 'Untitled').slice(0, 120),
        libraryIcon: (library.icon || 'database').slice(0, 60),
        libraryColor: (library.color || '#1d5ce0').slice(0, 32),
        ownerName,
        role,
        ...safePerms,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function removeMember(libraryIdRaw: string, memberKey: string): Promise<void> {
  const libraryId = toSafeFirestoreId(libraryIdRaw);
  const path = `sharedLibraries/${libraryId}/members/${memberKey}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'sharedLibraries', libraryId, 'members', memberKey));
    batch.delete(doc(db, 'userSharedIndex', memberKey, 'libraries', libraryId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function leaveSharedLibrary(user: User, libraryIdRaw: string): Promise<void> {
  if (!user.email) return;
  const libraryId = toSafeFirestoreId(libraryIdRaw);
  const memberKey = emailToMemberKey(user.email);
  const path = `userSharedIndex/${memberKey}/libraries/${libraryId}`;
  try {
    await deleteDoc(doc(db, 'userSharedIndex', memberKey, 'libraries', libraryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function unshareLibrary(libraryIdRaw: string): Promise<void> {
  const libraryId = toSafeFirestoreId(libraryIdRaw);
  const libPath = `sharedLibraries/${libraryId}`;
  try {
    // 1. Delete all members + their index entries first (while parent lib doc still exists)
    const membersSnap = await getDocs(query(collection(db, 'sharedLibraries', libraryId, 'members'), limit(200)));
    if (!membersSnap.empty) {
      const mBatch = writeBatch(db);
      membersSnap.docs.forEach((d) => {
        mBatch.delete(d.ref);
        mBatch.delete(doc(db, 'userSharedIndex', d.id, 'libraries', libraryId));
      });
      await mBatch.commit();
    }

    // 2. Delete all synced record docs in chunks
    const recordsSnap = await getDocs(query(collection(db, 'sharedLibraries', libraryId, 'records'), limit(400)));
    if (!recordsSnap.empty) {
      const rBatch = writeBatch(db);
      recordsSnap.docs.forEach((d) => rBatch.delete(d.ref));
      await rBatch.commit();
    }

    // 3. Delete the parent sharedLibrary doc
    await deleteDoc(doc(db, 'sharedLibraries', libraryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, libPath);
  }
}

// ---------------------------------------------------------------------------
// Live Subscriptions (always bounded with limit(...) & error callbacks)
// ---------------------------------------------------------------------------
export function subscribeMySharedLibraries(
  user: User,
  onChange: (entries: SharedLibraryIndexEntry[]) => void
): Unsubscribe {
  const memberKey = emailToMemberKey(user.email || '');
  const path = `userSharedIndex/${memberKey}/libraries`;
  const q = query(collection(db, 'userSharedIndex', memberKey, 'libraries'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      onChange(snap.docs.map((d) => d.data() as SharedLibraryIndexEntry));
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export function subscribeMyOwnedSharedLibraryIds(
  user: User,
  onChange: (ids: Set<string>) => void
): Unsubscribe {
  const path = 'sharedLibraries';
  const q = query(collection(db, 'sharedLibraries'), where('ownerUid', '==', user.uid), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      onChange(new Set(snap.docs.map((d) => d.id)));
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export function subscribeLibraryMembers(
  libraryIdRaw: string,
  onChange: (members: SharedLibraryMember[]) => void
): Unsubscribe {
  const libraryId = toSafeFirestoreId(libraryIdRaw);
  const path = `sharedLibraries/${libraryId}/members`;
  const q = query(collection(db, 'sharedLibraries', libraryId, 'members'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      onChange(snap.docs.map((d) => d.data() as SharedLibraryMember));
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export function subscribeSharedLibraryMeta(
  libraryIdRaw: string,
  onChange: (meta: SharedLibraryMeta | null) => void
): Unsubscribe {
  const libraryId = toSafeFirestoreId(libraryIdRaw);
  const path = `sharedLibraries/${libraryId}`;
  return onSnapshot(
    doc(db, 'sharedLibraries', libraryId),
    (snap) => {
      onChange(snap.exists() ? (snap.data() as SharedLibraryMeta) : null);
    },
    (err) => {
      handleFirestoreError(err, OperationType.GET, path);
    }
  );
}

export function subscribeSharedLibraryRecords(
  libraryIdRaw: string,
  onChange: (rows: RecordRow[]) => void
): Unsubscribe {
  const libraryId = toSafeFirestoreId(libraryIdRaw);
  const path = `sharedLibraries/${libraryId}/records`;
  const q = query(collection(db, 'sharedLibraries', libraryId, 'records'), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const rows: RecordRow[] = snap.docs.map((d) => {
        const raw = d.data() as {
          recordId: string;
          data?: Record<string, CellValue>;
          createdAt?: Timestamp;
          updatedAt?: Timestamp;
        };
        const createdIso = raw.createdAt ? raw.createdAt.toDate().toISOString() : new Date().toISOString();
        const updatedIso = raw.updatedAt ? raw.updatedAt.toDate().toISOString() : createdIso;
        const restoredData = raw.data
          ? (restoreValueFromFirestore(raw.data) as Record<string, CellValue>)
          : {};
        return {
          ...restoredData,
          __id: raw.recordId || d.id,
          __createdAt: createdIso,
          __updatedAt: updatedIso,
        };
      });
      rows.sort((a, b) => (b.__updatedAt || '').localeCompare(a.__updatedAt || ''));
      onChange(rows);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

// ---------------------------------------------------------------------------
// Record Mutations on Shared Libraries (Server-Enforced Permissions)
// ---------------------------------------------------------------------------
export async function createSharedRecord(
  user: User,
  libraryIdRaw: string,
  ownerUid: string,
  row: RecordRow
): Promise<void> {
  if (!user.email) throw new Error('Signed-in email required.');
  const libraryId = toSafeFirestoreId(libraryIdRaw);
  const recordId = toSafeFirestoreId(row.__id);
  const path = `sharedLibraries/${libraryId}/records/${recordId}`;
  const email = user.email.toLowerCase().slice(0, 254);

  try {
    await setDoc(doc(db, 'sharedLibraries', libraryId, 'records', recordId), {
      recordId,
      libraryId,
      ownerUid,
      data: sanitizeRecordDataForFirestore(row),
      createdByUid: user.uid,
      createdByEmail: email,
      updatedByUid: user.uid,
      updatedByEmail: email,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateSharedRecord(
  user: User,
  libraryIdRaw: string,
  row: RecordRow
): Promise<void> {
  if (!user.email) throw new Error('Signed-in email required.');
  const libraryId = toSafeFirestoreId(libraryIdRaw);
  const recordId = toSafeFirestoreId(row.__id);
  const path = `sharedLibraries/${libraryId}/records/${recordId}`;
  const email = user.email.toLowerCase().slice(0, 254);

  try {
    await updateDoc(doc(db, 'sharedLibraries', libraryId, 'records', recordId), {
      data: sanitizeRecordDataForFirestore(row),
      updatedByUid: user.uid,
      updatedByEmail: email,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSharedRecord(
  libraryIdRaw: string,
  recordIdRaw: string
): Promise<void> {
  const libraryId = toSafeFirestoreId(libraryIdRaw);
  const recordId = toSafeFirestoreId(recordIdRaw);
  const path = `sharedLibraries/${libraryId}/records/${recordId}`;

  try {
    await deleteDoc(doc(db, 'sharedLibraries', libraryId, 'records', recordId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
