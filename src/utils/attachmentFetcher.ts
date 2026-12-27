/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { MediaAsset } from '../components/MediaPickers';
import { downloadSharedAttachmentFromFirestore } from '../services/firestoreSharing';
import {
  downloadAttachmentFromDrive,
  getCachedDriveToken,
  inferMimeFromFilename,
  signInForDriveSync,
  type SyncedFileEntry,
} from '../services/googleDriveSync';
import { loadAttachmentBlob, saveAttachmentBlob, STORAGE_KEYS } from './persistence';

export type AttachmentFetchResult =
  | { ok: true; blob: Blob; mime: string; fromDrive: boolean }
  | {
      ok: false;
      reason: 'missing' | 'offline' | 'auth_needed' | 'not_found' | 'error';
      error: string;
    };

function readSavedManifestEntry(attachmentId?: string): SyncedFileEntry | null {
  if (!attachmentId || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.driveFileManifest);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, SyncedFileEntry>;
    return map[attachmentId] || null;
  } catch {
    return null;
  }
}

function readSavedEmail(): string | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(STORAGE_KEYS.driveUserEmail);
  } catch {
    return null;
  }
}

export function resolveDriveFileId(
  asset: MediaAsset,
  manifest?: Record<string, SyncedFileEntry>
): string | null {
  if (asset.driveFileId) return asset.driveFileId;
  if (asset.id && manifest?.[asset.id]?.driveFileId) return manifest[asset.id].driveFileId;
  const saved = readSavedManifestEntry(asset.id);
  return saved?.driveFileId || null;
}

/**
 * Returns the original human-readable filename for an attachment, preferring
 * the synced `fileManifest` originalName whenever `asset.name` is missing or
 * looks like an internal/Drive unique ID (`<id>.<ext>`).
 */
export function getDisplayAttachmentName(
  asset: { id?: string; name?: string; driveFileName?: string } | null | undefined,
  manifest?: Record<string, SyncedFileEntry>
): string {
  if (!asset) return 'Attachment';
  const manifestEntry =
    (asset.id && manifest?.[asset.id]) || (asset.id ? readSavedManifestEntry(asset.id) : null);
  const orig = manifestEntry?.originalName?.trim();
  const rawName = (asset.name || '').trim();
  const id = (asset.id || '').trim();
  const driveName = (asset.driveFileName || manifestEntry?.driveFileName || '').trim();

  const looksLikeId = (val: string) => {
    if (!val) return true;
    if (id && val === id) return true;
    if (driveName && val === driveName) return true;
    if (id) {
      const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '_');
      if (val === safeId || val.startsWith(`${safeId}.`)) return true;
    }
    return false;
  };

  if (orig && !looksLikeId(orig)) return orig;
  if (rawName && !looksLikeId(rawName)) return rawName;
  if (orig) return orig;
  if (rawName) return rawName;
  return 'Attachment';
}

/**
 * Resolves an attachment Blob locally from IndexedDB first, then checks Firestore
 * cloud sharing (when part of a shared library), and falls back to Google Drive
 * (caching fetched bytes into IndexedDB for instant offline access on future opens).
 */
export async function resolveOrDownloadAttachmentBlob(
  asset: MediaAsset,
  opts?: {
    manifest?: Record<string, SyncedFileEntry>;
    interactiveAuth?: boolean;
    loginHint?: string | null;
    sharedLibraryId?: string;
  }
): Promise<AttachmentFetchResult> {
  const effectiveMime = inferMimeFromFilename(asset.name, asset.mime);
  const sharedLibId = asset.sharedLibraryId || opts?.sharedLibraryId;

  // 1. In-memory Blob (newly picked / not yet saved)
  if (asset.blob instanceof Blob) {
    const typed =
      asset.blob.type && asset.blob.type !== 'application/octet-stream'
        ? asset.blob
        : new Blob([asset.blob], { type: effectiveMime });
    return { ok: true, blob: typed, mime: effectiveMime, fromDrive: false };
  }

  // 2. Local IndexedDB binary cache (fast & offline-first)
  if (asset.id) {
    try {
      const localBlob = await loadAttachmentBlob(asset.id);
      if (localBlob) {
        const mime = inferMimeFromFilename(asset.name, localBlob.type || effectiveMime);
        const typed =
          localBlob.type === mime || mime === 'application/octet-stream'
            ? localBlob
            : new Blob([localBlob], { type: mime });
        return { ok: true, blob: typed, mime, fromDrive: false };
      }
    } catch {
      // fall through to Firestore / Drive check
    }
  }

  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

  // 3. Shared library attachment in Firestore (works for all collaborators without Drive access)
  let firestoreError: string | null = null;
  if (sharedLibId && asset.id) {
    if (isOffline) {
      return {
        ok: false,
        reason: 'offline',
        error: 'You are offline. Reconnect to the internet to download this shared file.',
      };
    }
    try {
      const sharedRes = await downloadSharedAttachmentFromFirestore(
        sharedLibId,
        asset.id,
        asset.name,
        effectiveMime
      );
      if (sharedRes) {
        await saveAttachmentBlob(asset.id, sharedRes.blob).catch(() => {});
        return {
          ok: true,
          blob: sharedRes.blob,
          mime: sharedRes.mime,
          fromDrive: false,
        };
      }
    } catch (err) {
      firestoreError = err instanceof Error ? err.message : String(err);
    }
  }

  // 4. Lazy on-demand download from Google Drive if mapped
  const manifestEntry = asset.id
    ? opts?.manifest?.[asset.id] || readSavedManifestEntry(asset.id)
    : null;
  const driveFileId = resolveDriveFileId(asset, opts?.manifest);
  if (!driveFileId) {
    if (firestoreError) {
      return {
        ok: false,
        reason: 'error',
        error: firestoreError,
      };
    }
    return {
      ok: false,
      reason: 'missing',
      error: sharedLibId
        ? 'This shared file has not been synced to cloud sharing yet. Ask the library owner to open Share → Sync local changes.'
        : 'This file is not stored on this device and has not been uploaded to Google Drive yet. Run Sync on the device where you added it.',
    };
  }

  if (isOffline) {
    return {
      ok: false,
      reason: 'offline',
      error: 'You are offline. Reconnect to the internet to download this file from Google Drive.',
    };
  }

  let token = getCachedDriveToken();
  if (!token) {
    if (!opts?.interactiveAuth) {
      return {
        ok: false,
        reason: sharedLibId ? 'missing' : 'auth_needed',
        error: sharedLibId
          ? 'This shared file has not been synced to cloud sharing yet. Ask the owner to open Share → Sync local changes.'
          : 'Sign in to Google Drive to download this file onto this device.',
      };
    }
    try {
      const authRes = await signInForDriveSync({
        loginHint: opts.loginHint ?? readSavedEmail() ?? undefined,
      });
      token = authRes.accessToken;
    } catch (err) {
      return {
        ok: false,
        reason: 'error',
        error: err instanceof Error ? err.message : 'Google Drive sign-in failed.',
      };
    }
  }

  try {
    const blob = await downloadAttachmentFromDrive(token, driveFileId, asset.name, effectiveMime, {
      attachmentId: asset.id,
      driveFileName: asset.driveFileName || manifestEntry?.driveFileName,
    });
    // Cache raw binary Blob locally in IndexedDB for offline access & instant reopening
    if (asset.id) {
      await saveAttachmentBlob(asset.id, blob).catch(() => {});
    }
    return {
      ok: true,
      blob,
      mime: inferMimeFromFilename(asset.name, blob.type || effectiveMime),
      fromDrive: true,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === 'AUTH_EXPIRED') {
      return {
        ok: false,
        reason: 'auth_needed',
        error: 'Google Drive session expired. Tap Download from Drive to reconnect and fetch this file.',
      };
    }
    if (msg === 'NOT_FOUND') {
      return {
        ok: false,
        reason: 'not_found',
        error: sharedLibId
          ? 'This shared file is not synced to cloud sharing yet and was not found in your Google Drive. Ask the owner to open Share → Sync local changes.'
          : 'This file could not be found in your Google Drive "Fieldbase Files" folder.',
      };
    }
    return {
      ok: false,
      reason: 'error',
      error: msg || 'Could not download this file from Google Drive.',
    };
  }
}
