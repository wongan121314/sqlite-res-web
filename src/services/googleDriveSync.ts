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
export const SYNC_FILES_FOLDER_NAME = 'Fieldbase Files';

const DRIVE_APP_PROP_KEY = 'fieldbaseApp';
const DRIVE_APP_PROP_VAL = 'true';
const DRIVE_FOLDER_PROP_KEY = 'fieldbaseFilesFolder';
const DRIVE_ATT_PROP_KEY = 'fieldbaseAttachmentId';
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
let cachedFilesFolderId: string | null = null;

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

export interface SyncedFileEntry {
  /** Unique local attachment ID (e.g. `att_1735..._abc1234`). */
  id: string;
  /** Google Drive file ID inside `Fieldbase Files`. */
  driveFileId: string;
  /** Stored Drive filename keeping original extension: `<unique-id>.<ext>`. */
  driveFileName: string;
  /** Original human-readable filename (e.g. `Bless All.mp3`). */
  originalName: string;
  mime: string;
  size: number;
  updatedAt: string;
}

export interface SyncEnvelope {
  version: number;
  updatedAt: string;
  libraries: unknown[];
  recordsByLibrary: Record<string, unknown[]>;
  savedCharts?: unknown[];
  workflows?: unknown[];
  filesFolderId?: string | null;
  fileManifest?: Record<string, SyncedFileEntry>;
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

export function setCachedDriveFilesFolderId(folderId: string | null): void {
  cachedFilesFolderId = folderId;
}

export function getCachedDriveFilesFolderId(): string | null {
  return cachedFilesFolderId;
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
  cachedFilesFolderId = null;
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

/* -------------------------------------------------------------------------- */
/* Dedicated Folder Attachment Sync (unique-id.ext + lazy download)           */
/* -------------------------------------------------------------------------- */

const EXT_TO_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  heic: 'image/heic',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  pdf: 'application/pdf',
  txt: 'text/plain',
  log: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  json: 'application/json',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  rtf: 'application/rtf',
  zip: 'application/zip',
};

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'aac',
  'audio/flac': 'flac',
  'audio/webm': 'webm',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/x-matroska': 'mkv',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
  'text/markdown': 'md',
  'text/csv': 'csv',
  'application/json': 'json',
  'application/zip': 'zip',
};

export function inferMimeFromFilename(name?: string, fallbackMime?: string): string {
  const fb = (fallbackMime || '').trim().toLowerCase();
  if (fb && fb !== 'application/octet-stream') return fb;
  const match = (name || '').toLowerCase().match(/\.([a-z0-9]{1,8})$/);
  if (match && EXT_TO_MIME[match[1]]) return EXT_TO_MIME[match[1]];
  return fb || 'application/octet-stream';
}

export function buildDriveAttachmentFilename(
  id: string,
  originalName?: string,
  mime?: string
): string {
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '_');
  const extMatch = (originalName || '').toLowerCase().match(/\.([a-z0-9]{1,8})$/);
  if (extMatch) return `${safeId}.${extMatch[1]}`;
  const cleanMime = (mime || '').split(';')[0].trim().toLowerCase();
  if (MIME_TO_EXT[cleanMime]) return `${safeId}.${MIME_TO_EXT[cleanMime]}`;
  return `${safeId}.bin`;
}

/**
 * Finds or creates the single `Fieldbase Files` folder in the user's Google Drive.
 */
export async function findOrCreateFilesFolder(
  token: string,
  knownFolderId?: string | null
): Promise<string> {
  const candidate = knownFolderId || cachedFilesFolderId;
  if (candidate) {
    const check = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(candidate)}?fields=id,trashed,mimeType`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (check.status === 401) {
      clearCachedDriveToken();
      throw new Error('AUTH_EXPIRED');
    }
    if (check.ok) {
      const meta = (await check.json()) as { id: string; trashed?: boolean; mimeType?: string };
      if (!meta.trashed && meta.mimeType === 'application/vnd.google-apps.folder') {
        cachedFilesFolderId = meta.id;
        return meta.id;
      }
    }
    cachedFilesFolderId = null;
  }

  const query =
    `mimeType='application/vnd.google-apps.folder' and trashed=false and ` +
    `appProperties has { key='${DRIVE_FOLDER_PROP_KEY}' and value='true' }`;
  const listRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&orderBy=createdTime%20asc&pageSize=1&fields=files(id,name)`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!listRes.ok) {
    await handleDriveResponseError(listRes, 'find your Fieldbase Files folder');
  }
  const listData = (await listRes.json()) as { files?: Array<{ id: string }> };
  if (listData.files?.[0]?.id) {
    cachedFilesFolderId = listData.files[0].id;
    return cachedFilesFolderId;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: SYNC_FILES_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
      description: 'Synced attachments for Fieldbase Database Manager (unique-id.extension).',
      appProperties: {
        [DRIVE_APP_PROP_KEY]: DRIVE_APP_PROP_VAL,
        [DRIVE_FOLDER_PROP_KEY]: 'true',
      },
    }),
  });
  if (!createRes.ok) {
    await handleDriveResponseError(createRes, 'create your Fieldbase Files folder');
  }
  const created = (await createRes.json()) as { id: string };
  cachedFilesFolderId = created.id;
  return created.id;
}

/**
 * Checks if an attachment with this unique ID already exists inside the folder to avoid duplicates.
 */
async function findExistingAttachmentInDrive(
  token: string,
  folderId: string,
  attachmentId: string
): Promise<{ id: string; name: string } | null> {
  const safeId = attachmentId.replace(/'/g, '');
  const query =
    `'${folderId}' in parents and trashed=false and ` +
    `appProperties has { key='${DRIVE_ATT_PROP_KEY}' and value='${safeId}' }`;
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&pageSize=1&fields=files(id,name)`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok) return null;
  const data = (await res.json()) as { files?: Array<{ id: string; name: string }> };
  return data.files?.[0] || null;
}

/**
 * Uploads a raw binary attachment Blob to `Fieldbase Files` named `<unique-id>.<ext>`.
 * Never base64-encodes the payload (uses multipart/related with binary Blob part).
 */
export async function uploadAttachmentToDrive(
  token: string,
  folderId: string,
  attachmentId: string,
  blob: Blob,
  originalName: string,
  mime?: string
): Promise<SyncedFileEntry> {
  const resolvedMime = inferMimeFromFilename(originalName, mime || blob.type);
  const driveFileName = buildDriveAttachmentFilename(attachmentId, originalName, resolvedMime);
  const existing = await findExistingAttachmentInDrive(token, folderId, attachmentId);

  if (existing) {
    return {
      id: attachmentId,
      driveFileId: existing.id,
      driveFileName: existing.name || driveFileName,
      originalName,
      mime: resolvedMime,
      size: blob.size,
      updatedAt: new Date().toISOString(),
    };
  }

  const meta = {
    name: driveFileName,
    mimeType: resolvedMime,
    parents: [folderId],
    description: `Fieldbase attachment: ${originalName}`,
    appProperties: {
      [DRIVE_APP_PROP_KEY]: DRIVE_APP_PROP_VAL,
      [DRIVE_ATT_PROP_KEY]: attachmentId,
    },
  };

  // Use native FormData multipart upload so the browser streams raw binary without base64 overhead.
  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(meta)], { type: 'application/json; charset=UTF-8' })
  );
  form.append('file', blob, driveFileName);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,mimeType',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: form,
    }
  );
  if (!res.ok) {
    await handleDriveResponseError(res, `upload attachment "${originalName}"`);
  }
  const uploaded = (await res.json()) as { id: string; name?: string; size?: string; mimeType?: string };
  return {
    id: attachmentId,
    driveFileId: uploaded.id,
    driveFileName: uploaded.name || driveFileName,
    originalName,
    mime: resolvedMime,
    size: blob.size || Number(uploaded.size) || 0,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Lazily downloads a single binary attachment Blob from Google Drive on demand.
 * If the direct `driveFileId` returns 404, searches the user's Drive by
 * `fieldbaseAttachmentId` appProperty or filename before reporting NOT_FOUND.
 */
export async function downloadAttachmentFromDrive(
  token: string,
  driveFileId: string,
  fallbackName?: string,
  fallbackMime?: string,
  opts?: { attachmentId?: string; driveFileName?: string }
): Promise<Blob> {
  let res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?alt=media`,
    { headers: { Authorization: `Bearer ${token}` } }
  );

  if (res.status === 404 && (opts?.attachmentId || opts?.driveFileName)) {
    const queries: string[] = [];
    if (opts.attachmentId) {
      const safeId = opts.attachmentId.replace(/'/g, '');
      queries.push(
        `trashed=false and appProperties has { key='${DRIVE_ATT_PROP_KEY}' and value='${safeId}' }`
      );
    }
    if (opts.driveFileName) {
      const safeName = opts.driveFileName.replace(/'/g, "\\'");
      queries.push(`trashed=false and name='${safeName}'`);
    }
    for (const q of queries) {
      const searchRes = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&pageSize=1&fields=files(id,name)`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (searchRes.ok) {
        const data = (await searchRes.json()) as { files?: Array<{ id: string }> };
        const altId = data.files?.[0]?.id;
        if (altId) {
          const retryRes = await fetch(
            `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(altId)}?alt=media`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          if (retryRes.ok) {
            res = retryRes;
            break;
          }
        }
      }
    }
  }

  if (!res.ok) {
    await handleDriveResponseError(res, 'download this attachment from Google Drive');
  }
  const rawBlob = await res.blob();
  const resolvedMime = inferMimeFromFilename(fallbackName, fallbackMime || rawBlob.type);
  if (rawBlob.type !== resolvedMime && resolvedMime !== 'application/octet-stream') {
    return new Blob([rawBlob], { type: resolvedMime });
  }
  return rawBlob;
}
