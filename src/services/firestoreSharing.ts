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
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { CellValue, LibraryDef, LibraryIconName, RecordRow, isMediaAsset } from '../types/database';
import type { MediaAsset } from '../components/MediaPickers';
import { OperationType, auth, db, googleProvider, handleFirestoreError } from '../firebase/config';
import { loadAttachmentBlob, saveAttachmentBlob } from '../utils/persistence';
import {
  downloadAttachmentFromDrive,
  getCachedDriveToken,
  inferMimeFromFilename,
} from './googleDriveSync';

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

export function formatSharedDate(
  val: unknown,
  mode: 'short' | 'full' = 'short'
): string {
  const d = commentTimestampToDate(val);
  if (!d) return '';
  if (mode === 'full') {
    return d.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatSharedByLabel(entry: {
  ownerName?: string;
  ownerEmail?: string;
}): string {
  const name = (entry.ownerName || '').trim();
  const email = (entry.ownerEmail || '').trim();
  if (name && email && name.toLowerCase() !== email.toLowerCase()) {
    return `${name} (${email})`;
  }
  return name || email || 'Unknown';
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
    createdAt: (commentTimestampToDate(meta.createdAt) || new Date()).toISOString(),
    updatedAt: (commentTimestampToDate(meta.updatedAt) || new Date()).toISOString(),
  };
}

/**
 * Strip transient local-only keys, undefined values, and raw binary/base64 payloads
 * so Firestore documents remain compact (attachments stay metadata / Drive references).
 */
export function sanitizeValueForFirestore(value: unknown, sharedLibraryId?: string): unknown {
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
    if (value.sharedLibraryId || sharedLibraryId) {
      cleanAsset.sharedLibraryId = String(value.sharedLibraryId || sharedLibraryId).slice(0, 128);
    }
    if (value.storageMode) cleanAsset.storageMode = value.storageMode;
    return cleanAsset;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 200).map((item) => sanitizeValueForFirestore(item, sharedLibraryId));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      if (k === 'blob' || k === 'dataUrl') continue;
      if (k === '__media__') {
        out._fbMedia = sanitizeValueForFirestore(v, sharedLibraryId);
        continue;
      }
      if (k === '__blob__') {
        out._fbBlob = sanitizeValueForFirestore(v, sharedLibraryId);
        continue;
      }
      if (/^__.*__$/.test(k)) {
        // Rename any other reserved __key__ to _fb_key_
        const safeKey = `_fb_${k.slice(2, -2)}_`;
        out[safeKey] = sanitizeValueForFirestore(v, sharedLibraryId);
        continue;
      }
      out[k] = sanitizeValueForFirestore(v, sharedLibraryId);
    }
    return out;
  }
  return String(value);
}

/**
 * Restore Firestore-safe marker keys (_fbMedia, _fbBlob, _fb_*_) back to
 * in-app conventions (__media__, __blob__, __*__) after reading from Firestore.
 */
export function restoreValueFromFirestore(value: unknown, sharedLibraryId?: string): unknown {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => restoreValueFromFirestore(item, sharedLibraryId));
  }
  const obj = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === '_fbMedia') {
      out.__media__ = v;
    } else if (k === '_fbBlob') {
      out.__blob__ = v;
    } else if (/^_fb_.+_$/.test(k)) {
      out[`__${k.slice(4, -1)}__`] = restoreValueFromFirestore(v, sharedLibraryId);
    } else {
      out[k] = restoreValueFromFirestore(v, sharedLibraryId);
    }
  }
  if (out.__media__ && sharedLibraryId && !out.sharedLibraryId) {
    out.sharedLibraryId = sharedLibraryId;
  }
  return out;
}

export function sanitizeRecordDataForFirestore(
  row: RecordRow,
  sharedLibraryId?: string
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  let count = 0;
  for (const [k, v] of Object.entries(row)) {
    if (k === '__id' || k === '__createdAt' || k === '__updatedAt') continue;
    if (v === undefined) continue;
    if (count >= 150) break;
    const safeKey = /^__.*__$/.test(k) ? `_fb_${k.slice(2, -2)}_` : k;
    out[safeKey] = sanitizeValueForFirestore(v, sharedLibraryId);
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
// Shared Library Binary Attachments (Inline <= 500 KB or Chunked <= 15 MB)
// ---------------------------------------------------------------------------
const MAX_SHARED_ATTACHMENT_BYTES = 15 * 1024 * 1024;
const INLINE_BASE64_THRESHOLD = 650_000; // ~480 KB raw binary fits in 1 Firestore doc
const CHUNK_BASE64_SIZE = 550_000;

async function blobToBase64Payload(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const blockSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += blockSize) {
    const slice = bytes.subarray(i, i + blockSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64PayloadToBlob(base64: string, mime: string): Blob {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime || 'application/octet-stream' });
}

function dataUrlToBlobQuick(dataUrl: string, fallbackMime: string): Blob | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(0, commaIdx);
    const body = dataUrl.slice(commaIdx + 1);
    const mimeMatch = header.match(/data:([^;]+)/i);
    const mime = mimeMatch ? mimeMatch[1] : fallbackMime || 'application/octet-stream';
    if (!/;base64/i.test(header)) {
      return new Blob([decodeURIComponent(body)], { type: mime });
    }
    return base64PayloadToBlob(body, mime);
  } catch {
    return null;
  }
}

function collectMediaAssetsRecursive(val: unknown, out: MediaAsset[] = []): MediaAsset[] {
  if (!val || typeof val !== 'object') return out;
  if (isMediaAsset(val)) {
    out.push(val);
    return out;
  }
  if (Array.isArray(val)) {
    for (const item of val) collectMediaAssetsRecursive(item, out);
    return out;
  }
  for (const v of Object.values(val as Record<string, unknown>)) {
    collectMediaAssetsRecursive(v, out);
  }
  return out;
}

export async function uploadSharedAttachmentToFirestore(
  user: User,
  libraryIdRaw: string,
  ownerUid: string,
  attachmentIdRaw: string,
  blob: Blob,
  name: string,
  mime: string
): Promise<void> {
  if (!user.email) throw new Error('Signed-in email required.');
  if (blob.size > MAX_SHARED_ATTACHMENT_BYTES) {
    throw new Error(
      `Attachment "${name}" (${(blob.size / (1024 * 1024)).toFixed(1)} MB) exceeds the 15 MB cloud-sharing limit.`
    );
  }
  const libraryId = toSafeFirestoreId(libraryIdRaw);
  const attachmentId = toSafeFirestoreId(attachmentIdRaw);
  const attPath = `sharedLibraries/${libraryId}/attachments/${attachmentId}`;
  const attRef = doc(db, 'sharedLibraries', libraryId, 'attachments', attachmentId);
  const email = user.email.toLowerCase().slice(0, 254);
  const cleanName = (name || 'attachment').slice(0, 240);
  const cleanMime = inferMimeFromFilename(cleanName, mime || blob.type).slice(0, 120);

  try {
    // Skip re-uploading if identical attachment already exists in Firestore
    const existing = await getDoc(attRef).catch(() => null);
    if (existing && existing.exists()) {
      const exData = existing.data() as { size?: number; chunkCount?: number; inlineData?: string };
      if (
        exData.size === blob.size &&
        ((exData.chunkCount === 0 && typeof exData.inlineData === 'string' && exData.inlineData.length > 0) ||
          (typeof exData.chunkCount === 'number' && exData.chunkCount > 0))
      ) {
        return;
      }
    }

    const base64 = await blobToBase64Payload(blob);

    if (base64.length <= INLINE_BASE64_THRESHOLD) {
      await setDoc(attRef, {
        attachmentId,
        libraryId,
        ownerUid,
        name: cleanName,
        mime: cleanMime,
        size: Math.max(0, Math.round(blob.size)),
        chunkCount: 0,
        inlineData: base64,
        uploadedByUid: user.uid,
        uploadedByEmail: email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return;
    }

    const chunks: string[] = [];
    for (let i = 0; i < base64.length; i += CHUNK_BASE64_SIZE) {
      chunks.push(base64.slice(i, i + CHUNK_BASE64_SIZE));
    }
    if (chunks.length > 64) {
      throw new Error(`Attachment "${cleanName}" is too large for cloud sharing (max 64 chunks).`);
    }

    // Write parent attachment doc + chunks atomically (or in batches <= 20 ops)
    const firstBatch = writeBatch(db);
    firstBatch.set(attRef, {
      attachmentId,
      libraryId,
      ownerUid,
      name: cleanName,
      mime: cleanMime,
      size: Math.max(0, Math.round(blob.size)),
      chunkCount: chunks.length,
      uploadedByUid: user.uid,
      uploadedByEmail: email,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const firstSliceEnd = Math.min(chunks.length, 10);
    for (let idx = 0; idx < firstSliceEnd; idx += 1) {
      const chunkId = `c_${String(idx).padStart(4, '0')}`;
      const chunkRef = doc(db, 'sharedLibraries', libraryId, 'attachments', attachmentId, 'chunks', chunkId);
      firstBatch.set(chunkRef, {
        chunkIndex: idx,
        libraryId,
        attachmentId,
        data: chunks[idx],
        createdAt: serverTimestamp(),
      });
    }
    await firstBatch.commit();

    for (let start = firstSliceEnd; start < chunks.length; start += 10) {
      const b = writeBatch(db);
      const end = Math.min(chunks.length, start + 10);
      for (let idx = start; idx < end; idx += 1) {
        const chunkId = `c_${String(idx).padStart(4, '0')}`;
        const chunkRef = doc(db, 'sharedLibraries', libraryId, 'attachments', attachmentId, 'chunks', chunkId);
        b.set(chunkRef, {
          chunkIndex: idx,
          libraryId,
          attachmentId,
          data: chunks[idx],
          createdAt: serverTimestamp(),
        });
      }
      await b.commit();
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('cloud-sharing limit')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, attPath);
  }
}

export async function downloadSharedAttachmentFromFirestore(
  libraryIdRaw: string,
  attachmentIdRaw: string,
  fallbackName?: string,
  fallbackMime?: string
): Promise<{ blob: Blob; mime: string } | null> {
  const libraryId = toSafeFirestoreId(libraryIdRaw);
  const attachmentId = toSafeFirestoreId(attachmentIdRaw);
  const path = `sharedLibraries/${libraryId}/attachments/${attachmentId}`;
  try {
    const snap = await getDoc(doc(db, 'sharedLibraries', libraryId, 'attachments', attachmentId));
    if (!snap.exists()) return null;
    const data = snap.data() as {
      name?: string;
      mime?: string;
      chunkCount?: number;
      inlineData?: string;
    };
    const resolvedMime = inferMimeFromFilename(
      fallbackName || data.name,
      data.mime || fallbackMime
    );

    if ((data.chunkCount ?? 0) === 0 && typeof data.inlineData === 'string' && data.inlineData.length > 0) {
      return {
        blob: base64PayloadToBlob(data.inlineData, resolvedMime),
        mime: resolvedMime,
      };
    }

    const chunksSnap = await getDocs(
      query(
        collection(db, 'sharedLibraries', libraryId, 'attachments', attachmentId, 'chunks'),
        limit(64)
      )
    );
    if (chunksSnap.empty) return null;
    const ordered = chunksSnap.docs
      .map((d) => d.data() as { chunkIndex: number; data: string })
      .sort((a, b) => a.chunkIndex - b.chunkIndex);
    const fullBase64 = ordered.map((c) => c.data).join('');
    if (!fullBase64) return null;
    return {
      blob: base64PayloadToBlob(fullBase64, resolvedMime),
      mime: resolvedMime,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function uploadRecordAttachmentsToFirestore(
  user: User,
  libraryIdRaw: string,
  ownerUid: string,
  rowOrDraft: Record<string, unknown>
): Promise<void> {
  const assets = collectMediaAssetsRecursive(rowOrDraft);
  if (assets.length === 0) return;

  const seenIds = new Set<string>();
  const driveToken = getCachedDriveToken();

  for (const asset of assets) {
    if (!asset.id) continue;
    const attId = toSafeFirestoreId(asset.id);
    if (seenIds.has(attId)) continue;
    seenIds.add(attId);

    let blob: Blob | null = asset.blob instanceof Blob ? asset.blob : null;
    if (!blob && asset.dataUrl && asset.dataUrl.startsWith('data:')) {
      blob = dataUrlToBlobQuick(asset.dataUrl, asset.mime);
    }
    if (!blob) {
      blob = await loadAttachmentBlob(asset.id).catch(() => null);
    }
    if (!blob && asset.driveFileId && driveToken) {
      try {
        blob = await downloadAttachmentFromDrive(driveToken, asset.driveFileId, asset.name, asset.mime, {
          attachmentId: asset.id,
          driveFileName: asset.driveFileName,
        });
        await saveAttachmentBlob(asset.id, blob).catch(() => {});
      } catch {
        // Drive file unavailable locally/session-wise; continue without blocking record metadata sync
      }
    }
    if (!blob) continue;

    await uploadSharedAttachmentToFirestore(
      user,
      libraryIdRaw,
      ownerUid,
      attId,
      blob,
      asset.name || 'attachment',
      asset.mime || blob.type
    );
  }
}

// ---------------------------------------------------------------------------
// Library Publishing & Schema Sync
// ---------------------------------------------------------------------------
export async function publishLibraryToCloud(
  user: User,
  library: LibraryDef,
  records: RecordRow[],
  isAlreadyPublished = false,
  options?: { skipRecordsAndFiles?: boolean }
): Promise<string> {
  if (!user.email) throw new Error('A verified Google account email is required.');
  const libraryId = toSafeFirestoreId(library.id);
  const libPath = `sharedLibraries/${libraryId}`;
  const libRef = doc(db, 'sharedLibraries', libraryId);
  const ownerEmail = user.email.toLowerCase().slice(0, 254);
  const ownerName = (user.displayName || ownerEmail.split('@')[0] || 'Owner').slice(0, 120);

  try {
    const cleanName = (library.name || '').trim().slice(0, 120) || 'Untitled';
    const cleanSingular = (library.singularName || library.name || '').trim().slice(0, 80) || 'Record';
    const basePayload: Record<string, unknown> = {
      name: cleanName,
      singularName: cleanSingular,
      description: (library.description || '').slice(0, 1000),
      icon: (library.icon || 'database').slice(0, 60),
      color: (library.color || '#1d5ce0').slice(0, 32),
      group: (library.group || 'My Libraries').slice(0, 80),
      fields: sanitizeFieldsForFirestore(library.fields || []),
      structureLocked: Boolean(library.lockStructure),
      ownerName,
      updatedAt: serverTimestamp(),
    };

    const fullCreatePayload = (createdAtVal: unknown) => ({
      ...basePayload,
      libraryId,
      ownerUid: user.uid,
      ownerEmail,
      createdAt: createdAtVal,
    });

    if (!isAlreadyPublished) {
      // Create directly so we don't trigger a denied getDoc on a non-existent doc
      try {
        await setDoc(libRef, fullCreatePayload(serverTimestamp()));
      } catch (createErr) {
        // If doc already exists and belongs to this user, update/repair it cleanly
        const existing = await getDoc(libRef).catch(() => null);
        if (existing && existing.exists()) {
          const exData = existing.data() as { ownerUid?: string; createdAt?: unknown };
          if (exData.ownerUid && exData.ownerUid !== user.uid) {
            throw new Error('This library ID is already shared in Firestore by another account.');
          }
          try {
            await updateDoc(libRef, basePayload);
          } catch {
            await setDoc(
              libRef,
              fullCreatePayload(exData.createdAt instanceof Timestamp ? exData.createdAt : serverTimestamp())
            );
          }
        } else {
          throw createErr;
        }
      }
    } else {
      try {
        await updateDoc(libRef, basePayload);
      } catch {
        const existing = await getDoc(libRef).catch(() => null);
        if (existing && existing.exists()) {
          const exData = existing.data() as { ownerUid?: string; createdAt?: unknown };
          await setDoc(
            libRef,
            fullCreatePayload(exData.createdAt instanceof Timestamp ? exData.createdAt : serverTimestamp())
          );
        } else {
          await setDoc(libRef, fullCreatePayload(serverTimestamp()));
        }
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('already shared in Firestore by another account')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, libPath);
  }

  if (options?.skipRecordsAndFiles) {
    return libraryId;
  }

  // Upload any local / Drive-backed attachment binaries into Firestore so all collaborators can view & download files
  for (const row of records) {
    await uploadRecordAttachmentsToFirestore(user, libraryId, user.uid, row as Record<string, unknown>);
  }

  // Detect already-existing cloud record IDs so existing docs use update (preserving createdAt)
  const existingRecordIds = new Set<string>();
  try {
    const existingRecsSnap = await getDocs(
      query(collection(db, 'sharedLibraries', libraryId, 'records'), limit(500))
    );
    existingRecsSnap.docs.forEach((d) => existingRecordIds.add(d.id));
  } catch {
    // proceed with create path if listing is empty/unavailable
  }

  // Push records in batches (safe under 500-op Firestore batch limit)
  const chunkSize = 200;
  for (let i = 0; i < records.length; i += chunkSize) {
    const chunk = records.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const row of chunk) {
      const recordId = toSafeFirestoreId(row.__id);
      const recRef = doc(db, 'sharedLibraries', libraryId, 'records', recordId);
      const cleanData = sanitizeRecordDataForFirestore(row, libraryId);
      if (existingRecordIds.has(recordId)) {
        batch.update(recRef, {
          data: cleanData,
          updatedByUid: user.uid,
          updatedByEmail: ownerEmail,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(recRef, {
          recordId,
          libraryId,
          ownerUid: user.uid,
          data: cleanData,
          createdByUid: user.uid,
          createdByEmail: ownerEmail,
          updatedByUid: user.uid,
          updatedByEmail: ownerEmail,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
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
    const cleanName = (library.name || '').trim().slice(0, 120) || 'Untitled';
    const cleanSingular = (library.singularName || library.name || '').trim().slice(0, 80) || 'Record';
    const indexChecks = await Promise.all(
      members.map(async (m) => {
        const ref = doc(db, 'userSharedIndex', m.memberKey, 'libraries', libraryId);
        const snap = await getDoc(ref).catch(() => null);
        return snap && snap.exists() ? ref : null;
      })
    );

    const batch = writeBatch(db);
    batch.update(doc(db, 'sharedLibraries', libraryId), {
      name: cleanName,
      singularName: cleanSingular,
      description: (library.description || '').slice(0, 1000),
      icon: (library.icon || 'database').slice(0, 60),
      color: (library.color || '#1d5ce0').slice(0, 32),
      group: (library.group || 'My Libraries').slice(0, 80),
      fields: sanitizeFieldsForFirestore(library.fields || []),
      structureLocked: Boolean(library.lockStructure),
      ownerName,
      updatedAt: serverTimestamp(),
    });
    // Sync display metadata on each invited member's existing index entry
    for (const ref of indexChecks) {
      if (!ref) continue;
      batch.update(ref, {
        libraryName: cleanName,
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
  const cleanLibraryName = (library.name || '').trim().slice(0, 120) || 'Untitled';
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
    const [existingMember, existingIndex] = await Promise.all([
      getDoc(memberRef),
      getDoc(indexRef).catch(() => null),
    ]);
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
    } else {
      batch.update(memberRef, {
        role,
        ...safePerms,
        updatedAt: serverTimestamp(),
      });
    }

    if (!existingIndex || !existingIndex.exists()) {
      batch.set(indexRef, {
        libraryId,
        memberKey,
        ownerUid: user.uid,
        ownerEmail,
        ownerName,
        libraryName: cleanLibraryName,
        libraryIcon: (library.icon || 'database').slice(0, 60),
        libraryColor: (library.color || '#1d5ce0').slice(0, 32),
        role,
        ...safePerms,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(indexRef, {
        libraryName: cleanLibraryName,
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

    // 3. Delete shared attachment docs & their chunk subcollections
    const attsSnap = await getDocs(query(collection(db, 'sharedLibraries', libraryId, 'attachments'), limit(200)));
    for (const attDoc of attsSnap.docs) {
      const chunksSnap = await getDocs(
        query(collection(db, 'sharedLibraries', libraryId, 'attachments', attDoc.id, 'chunks'), limit(100))
      );
      if (!chunksSnap.empty) {
        const cBatch = writeBatch(db);
        chunksSnap.docs.forEach((c) => cBatch.delete(c.ref));
        await cBatch.commit();
      }
      await deleteDoc(attDoc.ref);
    }

    // 3b. Delete shared library comments & their chunk subcollections
    const commentsSnap = await getDocs(
      query(collection(db, 'sharedLibraries', libraryId, 'comments'), limit(200))
    );
    for (const cDoc of commentsSnap.docs) {
      const cChunksSnap = await getDocs(
        query(collection(db, 'sharedLibraries', libraryId, 'comments', cDoc.id, 'chunks'), limit(32))
      );
      if (!cChunksSnap.empty) {
        const ccBatch = writeBatch(db);
        cChunksSnap.docs.forEach((cc) => ccBatch.delete(cc.ref));
        await ccBatch.commit();
      }
      await deleteDoc(cDoc.ref);
    }

    // 4. Delete the parent sharedLibrary doc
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
  onChange: (members: SharedLibraryMember[]) => void,
  onError?: (err: Error) => void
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
      if (onError) {
        onError(err instanceof Error ? err : new Error(String(err)));
        return;
      }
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
        const createdIso = (commentTimestampToDate(raw.createdAt) || new Date()).toISOString();
        const updatedIso = (commentTimestampToDate(raw.updatedAt) || new Date(createdIso)).toISOString();
        const restoredData = raw.data
          ? (restoreValueFromFirestore(raw.data, libraryId) as Record<string, CellValue>)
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
    await uploadRecordAttachmentsToFirestore(user, libraryId, ownerUid, row as Record<string, unknown>);
    await setDoc(doc(db, 'sharedLibraries', libraryId, 'records', recordId), {
      recordId,
      libraryId,
      ownerUid,
      data: sanitizeRecordDataForFirestore(row, libraryId),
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
    const libSnap = await getDoc(doc(db, 'sharedLibraries', libraryId)).catch(() => null);
    const ownerUid =
      (libSnap && libSnap.exists() ? (libSnap.data() as { ownerUid?: string }).ownerUid : undefined) ||
      user.uid;
    await uploadRecordAttachmentsToFirestore(user, libraryId, ownerUid, row as Record<string, unknown>);
    await updateDoc(doc(db, 'sharedLibraries', libraryId, 'records', recordId), {
      data: sanitizeRecordDataForFirestore(row, libraryId),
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

// ---------------------------------------------------------------------------
// Shared Library Team Comments / Chat (Text + Voice < 2 MB + Files < 5 MB)
// ---------------------------------------------------------------------------
export const MAX_COMMENT_VOICE_BYTES = 2 * 1024 * 1024; // strictly < 2 MB
export const MAX_COMMENT_FILE_BYTES = 5 * 1024 * 1024; // strictly < 5 MB
const COMMENT_CHUNK_BASE64_SIZE = 650_000;

export type CommentAttachmentKind = 'none' | 'voice' | 'file';

export interface LibraryComment {
  commentId: string;
  libraryId: string;
  authorUid: string;
  authorEmail: string;
  authorName: string;
  text: string;
  attachmentKind: CommentAttachmentKind;
  attachmentName?: string;
  attachmentMime?: string;
  attachmentSize?: number;
  chunkCount: number;
  inlineData?: string;
  createdAt?: Timestamp | { seconds: number; nanoseconds?: number } | string;
  editedAt?: Timestamp | { seconds: number; nanoseconds?: number } | string;
}

export function commentTimestampToDate(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val;
  try {
    if (typeof val === 'object' && val !== null) {
      const obj = val as { toDate?: () => Date; seconds?: number; _seconds?: number };
      if (typeof obj.toDate === 'function') {
        const d = obj.toDate();
        if (d instanceof Date && !Number.isNaN(d.getTime())) return d;
      }
      if (typeof obj.seconds === 'number') {
        return new Date(obj.seconds * 1000);
      }
      if (typeof obj._seconds === 'number') {
        return new Date(obj._seconds * 1000);
      }
    }
    if (typeof val === 'string' || typeof val === 'number') {
      const d = new Date(val);
      if (!Number.isNaN(d.getTime())) return d;
    }
  } catch {
    return null;
  }
  return null;
}

export function subscribeLibraryComments(
  libraryIdRaw: string,
  onChange: (comments: LibraryComment[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const libraryId = toSafeFirestoreId(libraryIdRaw);
  const path = `sharedLibraries/${libraryId}/comments`;
  const q = query(
    collection(db, 'sharedLibraries', libraryId, 'comments'),
    orderBy('createdAt', 'asc'),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => {
      onChange(snap.docs.map((d) => d.data() as LibraryComment));
    },
    (err) => {
      if (onError) {
        onError(err instanceof Error ? err : new Error(String(err)));
        return;
      }
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function fetchLibraryCommentsOnce(
  libraryIdRaw: string,
  maxLimit = 40
): Promise<LibraryComment[]> {
  const libraryId = toSafeFirestoreId(libraryIdRaw);
  const path = `sharedLibraries/${libraryId}/comments`;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'sharedLibraries', libraryId, 'comments'),
        orderBy('createdAt', 'desc'),
        limit(Math.max(1, Math.min(200, maxLimit)))
      )
    );
    return snap.docs.map((d) => d.data() as LibraryComment).reverse();
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function postLibraryComment(
  user: User,
  libraryIdRaw: string,
  payload: {
    text: string;
    attachment?: {
      kind: 'voice' | 'file';
      blob: Blob;
      name: string;
      mime: string;
    } | null;
  }
): Promise<string> {
  if (!user.email) throw new Error('Signed-in email required.');
  const cleanText = payload.text.trim().slice(0, 4000);
  const att = payload.attachment || null;

  if (!cleanText && !att) {
    throw new Error('Write a message, record voice, or attach a file.');
  }

  if (att) {
    if (att.kind === 'voice' && att.blob.size >= MAX_COMMENT_VOICE_BYTES) {
      throw new Error('Voice note must be less than 2 MB.');
    }
    if (att.kind === 'file' && att.blob.size >= MAX_COMMENT_FILE_BYTES) {
      throw new Error('File attachment must be less than 5 MB.');
    }
    if (att.blob.size <= 0) {
      throw new Error('Attachment is empty.');
    }
  }

  const libraryId = toSafeFirestoreId(libraryIdRaw);
  const commentId = toSafeFirestoreId(
    `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  );
  const path = `sharedLibraries/${libraryId}/comments/${commentId}`;
  const authorEmail = user.email.toLowerCase().slice(0, 254);
  const authorName = (user.displayName || authorEmail.split('@')[0] || 'Member').slice(0, 120);
  const commentRef = doc(db, 'sharedLibraries', libraryId, 'comments', commentId);

  try {
    if (!att) {
      await setDoc(commentRef, {
        commentId,
        libraryId,
        authorUid: user.uid,
        authorEmail,
        authorName,
        text: cleanText,
        attachmentKind: 'none',
        chunkCount: 0,
        createdAt: serverTimestamp(),
      });
      return commentId;
    }

    const cleanName = (att.name || (att.kind === 'voice' ? 'voice.webm' : 'file')).slice(0, 240);
    const cleanMime = inferMimeFromFilename(cleanName, att.mime || att.blob.type).slice(0, 120);
    const base64 = await blobToBase64Payload(att.blob);

    if (base64.length <= INLINE_BASE64_THRESHOLD) {
      await setDoc(commentRef, {
        commentId,
        libraryId,
        authorUid: user.uid,
        authorEmail,
        authorName,
        text: cleanText,
        attachmentKind: att.kind,
        attachmentName: cleanName,
        attachmentMime: cleanMime,
        attachmentSize: Math.round(att.blob.size),
        chunkCount: 0,
        inlineData: base64,
        createdAt: serverTimestamp(),
      });
      return commentId;
    }

    const chunks: string[] = [];
    for (let i = 0; i < base64.length; i += COMMENT_CHUNK_BASE64_SIZE) {
      chunks.push(base64.slice(i, i + COMMENT_CHUNK_BASE64_SIZE));
    }
    if (chunks.length > 16) {
      throw new Error('Attachment is too large after encoding.');
    }

    const batch = writeBatch(db);
    batch.set(commentRef, {
      commentId,
      libraryId,
      authorUid: user.uid,
      authorEmail,
      authorName,
      text: cleanText,
      attachmentKind: att.kind,
      attachmentName: cleanName,
      attachmentMime: cleanMime,
      attachmentSize: Math.round(att.blob.size),
      chunkCount: chunks.length,
      createdAt: serverTimestamp(),
    });
    for (let idx = 0; idx < chunks.length; idx += 1) {
      const chunkId = `c_${String(idx).padStart(4, '0')}`;
      const chunkRef = doc(db, 'sharedLibraries', libraryId, 'comments', commentId, 'chunks', chunkId);
      batch.set(chunkRef, {
        chunkIndex: idx,
        libraryId,
        commentId,
        data: chunks[idx],
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return commentId;
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('must be less than') || err.message.includes('Attachment is'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function downloadLibraryCommentAttachment(
  libraryIdRaw: string,
  comment: LibraryComment
): Promise<{ blob: Blob; mime: string } | null> {
  if (comment.attachmentKind === 'none') return null;
  const resolvedMime = inferMimeFromFilename(
    comment.attachmentName,
    comment.attachmentMime
  );
  if ((comment.chunkCount ?? 0) === 0 && comment.inlineData) {
    return {
      blob: base64PayloadToBlob(comment.inlineData, resolvedMime),
      mime: resolvedMime,
    };
  }
  const libraryId = toSafeFirestoreId(libraryIdRaw);
  const commentId = toSafeFirestoreId(comment.commentId);
  const path = `sharedLibraries/${libraryId}/comments/${commentId}/chunks`;
  try {
    const chunksSnap = await getDocs(
      query(
        collection(db, 'sharedLibraries', libraryId, 'comments', commentId, 'chunks'),
        limit(16)
      )
    );
    if (chunksSnap.empty) return null;
    const ordered = chunksSnap.docs
      .map((d) => d.data() as { chunkIndex: number; data: string })
      .sort((a, b) => a.chunkIndex - b.chunkIndex);
    const fullBase64 = ordered.map((c) => c.data).join('');
    if (!fullBase64) return null;
    return {
      blob: base64PayloadToBlob(fullBase64, resolvedMime),
      mime: resolvedMime,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function updateLibraryCommentText(
  libraryIdRaw: string,
  comment: LibraryComment,
  nextText: string
): Promise<void> {
  const cleanText = nextText.trim().slice(0, 4000);
  if (comment.attachmentKind === 'none' && !cleanText) {
    throw new Error('Message text cannot be empty.');
  }
  const libraryId = toSafeFirestoreId(libraryIdRaw);
  const commentId = toSafeFirestoreId(comment.commentId);
  const path = `sharedLibraries/${libraryId}/comments/${commentId}`;
  try {
    await updateDoc(doc(db, 'sharedLibraries', libraryId, 'comments', commentId), {
      text: cleanText,
      editedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteLibraryComment(
  libraryIdRaw: string,
  comment: LibraryComment
): Promise<void> {
  const libraryId = toSafeFirestoreId(libraryIdRaw);
  const commentId = toSafeFirestoreId(comment.commentId);
  const path = `sharedLibraries/${libraryId}/comments/${commentId}`;
  try {
    const batch = writeBatch(db);
    if ((comment.chunkCount ?? 0) > 0) {
      const chunksSnap = await getDocs(
        query(
          collection(db, 'sharedLibraries', libraryId, 'comments', commentId, 'chunks'),
          limit(16)
        )
      );
      chunksSnap.docs.forEach((c) => batch.delete(c.ref));
    }
    batch.delete(doc(db, 'sharedLibraries', libraryId, 'comments', commentId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
