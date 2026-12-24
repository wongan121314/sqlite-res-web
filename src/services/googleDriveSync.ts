/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const SCOPES = ['https://www.googleapis.com/auth/drive.appdata'];
const SYNC_FILE_NAME = 'fieldbase-sync.json';

// Reuse existing Firebase app instance if already initialized
const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
SCOPES.forEach((s) => provider.addScope(s));

// In-memory access token cache ONLY — never persisted to localStorage or sessionStorage
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export interface SyncEnvelope {
  version: number;
  updatedAt: string;
  libraries: unknown[];
  recordsByLibrary: Record<string, unknown[]>;
  savedCharts?: unknown[];
}

export function initDriveAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthCleared?: () => void
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user && cachedAccessToken) {
      onAuthSuccess?.(user, cachedAccessToken);
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      onAuthCleared?.();
    }
  });
}

export async function signInForDriveSync(): Promise<{ user: User; accessToken: string }> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google Drive access token.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function disconnectDriveSync(): Promise<void> {
  await auth.signOut();
  cachedAccessToken = null;
}

export function getCachedDriveToken(): string | null {
  return cachedAccessToken;
}

async function findSyncFileId(token: string): Promise<{ id: string; modifiedTime?: string } | null> {
  const q = encodeURIComponent(`name='${SYNC_FILE_NAME}' and trashed=false`);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime)`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('AUTH_EXPIRED');
  }
  if (!res.ok) {
    throw new Error(`Drive lookup failed (${res.status}).`);
  }
  const data = (await res.json()) as { files?: Array<{ id: string; modifiedTime?: string }> };
  return data.files?.[0] || null;
}

export async function pullFromGoogleDrive(token: string): Promise<SyncEnvelope | null> {
  const file = await findSyncFileId(token);
  if (!file) return null;
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('AUTH_EXPIRED');
  }
  if (!res.ok) {
    throw new Error(`Drive download failed (${res.status}).`);
  }
  return (await res.json()) as SyncEnvelope;
}

export async function pushToGoogleDrive(token: string, envelope: SyncEnvelope): Promise<{ modifiedTime: string }> {
  const existing = await findSyncFileId(token);
  const bodyJson = JSON.stringify(envelope);

  if (existing) {
    const res = await fetch(
      `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existing.id)}?uploadType=media`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: bodyJson,
      }
    );
    if (res.status === 401) {
      cachedAccessToken = null;
      throw new Error('AUTH_EXPIRED');
    }
    if (!res.ok) {
      throw new Error(`Drive update failed (${res.status}).`);
    }
    return { modifiedTime: envelope.updatedAt };
  }

  // Create new file inside appDataFolder using multipart upload
  const boundary = '-------fieldbase_sync_boundary';
  const meta = JSON.stringify({
    name: SYNC_FILE_NAME,
    parents: ['appDataFolder'],
    mimeType: 'application/json',
  });
  const multipart =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${meta}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${bodyJson}\r\n` +
    `--${boundary}--`;

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipart,
    }
  );
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('AUTH_EXPIRED');
  }
  if (!res.ok) {
    throw new Error(`Drive upload failed (${res.status}).`);
  }
  return { modifiedTime: envelope.updatedAt };
}
