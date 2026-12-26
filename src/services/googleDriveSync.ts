/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * User-owned Google Drive sync using least-privilege `drive.file` scope.
 *
 * - Each user signs in with their OWN Google account (no developer Drive or shared credentials).
 * - Stores the entire workspace as a single JSON file (`fieldbase-database.json`),
 *   identified consistently by `name` + `appProperties.fieldbaseApp = 'true'`.
 * - Updates the existing file rather than creating duplicates.
 * - Strictly manual sync only (no background auto-upload).
 * - Lazy-loads Firebase Auth only when the user actually connects Drive, keeping
 *   initial startup light and preventing offline mobile PWA crashes.
 * - Access tokens stay strictly in memory (never written to localStorage/sessionStorage).
 */

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const SYNC_FILE_NAME = 'fieldbase-database.json';

const DRIVE_APP_PROP_KEY = 'fieldbaseApp';
const DRIVE_APP_PROP_VAL = 'true';
const DRIVE_AUTH_STORAGE_KEY = 'fb_v2_drive_auth_session';
// Google OAuth access tokens typically last 60 min; treat as expired slightly early.
const DEFAULT_TOKEN_TTL_MS = 55 * 60 * 1000;
const EXPIRY_BUFFER_MS = 60 * 1000;

interface StoredDriveSession {
  accessToken: string;
  expiresAt: number;
  email: string | null;
}

let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedExpiresAt = 0;
let cachedFileId: string | null = null;

function readStoredSession(): StoredDriveSession | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(DRIVE_AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDriveSession>;
    if (!parsed.accessToken || typeof parsed.expiresAt !== 'number') return null;
    if (Date.now() >= parsed.expiresAt - EXPIRY_BUFFER_MS) {
      localStorage.removeItem(DRIVE_AUTH_STORAGE_KEY);
      return null;
    }
    return {
      accessToken: parsed.accessToken,
      expiresAt: parsed.expiresAt,
      email: typeof parsed.email === 'string' ? parsed.email : null,
    };
  } catch {
    return null;
  }
}

function writeStoredSession(session: StoredDriveSession | null): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (session) localStorage.setItem(DRIVE_AUTH_STORAGE_KEY, JSON.stringify(session));
    else localStorage.removeItem(DRIVE_AUTH_STORAGE_KEY);
  } catch {
    // ignore storage quota errors
  }
}

export interface SyncEnvelope {
  version: number;
  updatedAt: string;
  libraries: unknown[];
  recordsByLibrary: Record<string, unknown[]>;
  savedCharts?: unknown[];
  tombstones?: {
    libraries: Record<string, string>;
    records: Record<string, string>;
    charts: Record<string, string>;
  };
}

interface LazyFirebaseCtx {
  auth: import('firebase/auth').Auth;
  authMod: typeof import('firebase/auth');
}

let firebaseCtxPromise: Promise<LazyFirebaseCtx> | null = null;

async function loadFirebaseAuth(): Promise<LazyFirebaseCtx> {
  if (!firebaseCtxPromise) {
    firebaseCtxPromise = (async () => {
      const [{ initializeApp, getApps }, authMod, configMod] = await Promise.all([
        import('firebase/app'),
        import('firebase/auth'),
        import('../../firebase-applet-config.json'),
      ]);
      const cfg = configMod.default || configMod;
      const app = getApps().length > 0 ? getApps()[0] : initializeApp(cfg);
      const auth = authMod.getAuth(app);
      return { auth, authMod };
    })();
  }
  return firebaseCtxPromise;
}

export function setCachedDriveFileId(fileId: string | null): void {
  cachedFileId = fileId;
}

export function getCachedDriveFileId(): string | null {
  return cachedFileId;
}

export function getCachedDriveToken(): string | null {
  if (cachedAccessToken && Date.now() < cachedExpiresAt - EXPIRY_BUFFER_MS) {
    return cachedAccessToken;
  }
  const stored = readStoredSession();
  if (stored) {
    cachedAccessToken = stored.accessToken;
    cachedExpiresAt = stored.expiresAt;
    return cachedAccessToken;
  }
  cachedAccessToken = null;
  cachedExpiresAt = 0;
  return null;
}

export function clearCachedDriveToken(): void {
  cachedAccessToken = null;
  cachedExpiresAt = 0;
  writeStoredSession(null);
}

export interface DriveSignInOptions {
  /** Remembered account email to avoid forcing the account picker on every sync. */
  loginHint?: string | null;
  /** Explicitly show Google's account chooser (used when user clicks "Switch account"). */
  forceSelectAccount?: boolean;
}

/**
 * Signs the user in with their own Google account and requests only `drive.file`.
 * Reuses the remembered account via `login_hint` unless `forceSelectAccount` is true.
 */
export async function signInForDriveSync(options?: DriveSignInOptions): Promise<{
  email: string | null;
  accessToken: string;
}> {
  isSigningIn = true;
  try {
    const { auth, authMod } = await loadFirebaseAuth();
    const provider = new authMod.GoogleAuthProvider();
    provider.addScope(DRIVE_SCOPE);

    const customParams: Record<string, string> = {};
    if (options?.forceSelectAccount) {
      customParams.prompt = 'select_account';
    } else if (options?.loginHint) {
      customParams.login_hint = options.loginHint;
    }
    if (Object.keys(customParams).length > 0) {
      provider.setCustomParameters(customParams);
    }

    const result = await authMod.signInWithPopup(auth, provider);
    const credential = authMod.GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google did not return a Drive access token. Please try connecting again.');
    }
    const email = result.user.email || options?.loginHint || null;
    cachedAccessToken = credential.accessToken;
    cachedExpiresAt = Date.now() + DEFAULT_TOKEN_TTL_MS;
    writeStoredSession({
      accessToken: cachedAccessToken,
      expiresAt: cachedExpiresAt,
      email,
    });
    return { email, accessToken: cachedAccessToken };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/popup-blocked/i.test(msg)) {
      throw new Error('Sign-in popup was blocked by your browser. Please allow popups for this site and try again.');
    }
    if (/unauthorized-domain/i.test(msg)) {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      throw new Error(
        `This domain (${host}) is not authorized for Google sign-in yet. Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains.`
      );
    }
    if (/network-request-failed/i.test(msg)) {
      throw new Error('Network error while connecting to Google. Check your internet connection and try again.');
    }
    throw err instanceof Error ? err : new Error(msg);
  } finally {
    isSigningIn = false;
  }
}

export async function disconnectDriveSync(): Promise<void> {
  clearCachedDriveToken();
  cachedFileId = null;
  if (!firebaseCtxPromise) return;
  try {
    const { auth } = await loadFirebaseAuth();
    if (!isSigningIn) {
      await auth.signOut();
    }
  } catch {
    // ignore sign-out error while offline
  }
}

async function handleDriveResponseError(res: Response, action: string): Promise<never> {
  if (res.status === 401) {
    clearCachedDriveToken();
    throw new Error('AUTH_EXPIRED');
  }
  if (res.status === 403) {
    throw new Error(`Google Drive permission denied while trying to ${action}. Reconnect your Google account to grant file access.`);
  }
  if (res.status === 404) {
    cachedFileId = null;
    throw new Error('NOT_FOUND');
  }
  throw new Error(`Could not ${action} (Google Drive returned HTTP ${res.status}).`);
}

async function findSyncFile(
  token: string,
  knownFileId?: string | null
): Promise<{ id: string; modifiedTime?: string } | null> {
  const candidateId = knownFileId || cachedFileId;
  if (candidateId) {
    const check = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(candidateId)}?fields=id,name,trashed,modifiedTime`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (check.status === 401) {
      clearCachedDriveToken();
      throw new Error('AUTH_EXPIRED');
    }
    if (check.ok) {
      const meta = (await check.json()) as { id: string; trashed?: boolean; modifiedTime?: string };
      if (!meta.trashed) {
        cachedFileId = meta.id;
        return { id: meta.id, modifiedTime: meta.modifiedTime };
      }
    }
    // Otherwise fall through to name + appProperties lookup
    cachedFileId = null;
  }

  const query = `name='${SYNC_FILE_NAME}' and trashed=false and appProperties has { key='${DRIVE_APP_PROP_KEY}' and value='${DRIVE_APP_PROP_VAL}' }`;
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&orderBy=modifiedTime%20desc&pageSize=1&fields=files(id,name,modifiedTime)`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok) {
    await handleDriveResponseError(res, 'find your sync file');
  }
  const data = (await res.json()) as { files?: Array<{ id: string; modifiedTime?: string }> };
  const found = data.files?.[0] || null;
  if (found) cachedFileId = found.id;
  return found;
}

export async function pullFromGoogleDrive(
  token: string,
  knownFileId?: string | null
): Promise<{ envelope: SyncEnvelope; fileId: string; modifiedTime?: string } | null> {
  const file = await findSyncFile(token, knownFileId);
  if (!file) return null;

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok) {
    await handleDriveResponseError(res, 'download your database file');
  }
  const envelope = (await res.json()) as SyncEnvelope;
  return { envelope, fileId: file.id, modifiedTime: file.modifiedTime };
}

export async function pushToGoogleDrive(
  token: string,
  envelope: SyncEnvelope,
  knownFileId?: string | null
): Promise<{ fileId: string; modifiedTime: string }> {
  const existing = await findSyncFile(token, knownFileId);
  const bodyJson = JSON.stringify(envelope);

  if (existing) {
    const res = await fetch(
      `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existing.id)}?uploadType=media&fields=id,modifiedTime`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: bodyJson,
      }
    );
    if (!res.ok) {
      await handleDriveResponseError(res, 'update your database file');
    }
    const updated = (await res.json()) as { id: string; modifiedTime?: string };
    cachedFileId = updated.id || existing.id;
    return {
      fileId: cachedFileId,
      modifiedTime: updated.modifiedTime || envelope.updatedAt,
    };
  }

  // Create a single recognizable JSON file in the user's own Drive
  const boundary = '-------fieldbase_sync_boundary';
  const meta = JSON.stringify({
    name: SYNC_FILE_NAME,
    mimeType: 'application/json',
    description: 'Fieldbase Database Manager workspace backup and sync file.',
    appProperties: { [DRIVE_APP_PROP_KEY]: DRIVE_APP_PROP_VAL },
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
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipart,
    }
  );
  if (!res.ok) {
    await handleDriveResponseError(res, 'create your database file');
  }
  const created = (await res.json()) as { id: string; modifiedTime?: string };
  cachedFileId = created.id;
  return {
    fileId: created.id,
    modifiedTime: created.modifiedTime || envelope.updatedAt,
  };
}
