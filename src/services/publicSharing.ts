/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '../firebase/config';
import { LibraryDef, RecordRow, isLayoutFieldType } from '../types/database';
import { sha256Hex } from '../utils/generators';

export interface PublicFormDef {
  id: string;
  ownerUid: string;
  libraryId: string;
  libraryName: string;
  title: string;
  description: string;
  fieldsJson: string; // serialized non-layout, non-password fields
  requireApproval: boolean;
  onePerDevice: boolean;
  openAt?: string;
  closeAt?: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicFormSubmission {
  id: string;
  formId: string;
  valuesJson: string;
  deviceId: string;
  status: 'pending' | 'approved' | 'rejected';
  submittedAt: string;
}

export interface PublicReportDef {
  id: string;
  ownerUid: string;
  libraryId: string;
  title: string;
  subtitle: string;
  headers: string[];
  rowsJson: string; // serialized string[][]
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicPortalDef {
  id: string;
  ownerUid: string;
  libraryId: string;
  title: string;
  description: string;
  requireAuth: boolean;
  entryCount: number;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicPortalEntry {
  id: string;
  username: string;
  passwordHash: string; // SHA-256 hex digest (never plaintext!)
  title: string;
  renderedHtml: string;
}

function makePublicId(prefix: string): string {
  const bytes = new Uint8Array(8);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
    return `${prefix}_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function buildPublicUrl(param: 'publicForm' | 'publicReport' | 'portal', id: string): string {
  if (typeof window === 'undefined') return `?${param}=${encodeURIComponent(id)}`;
  const url = new URL(window.location.href);
  url.searchParams.delete('publicForm');
  url.searchParams.delete('publicReport');
  url.searchParams.delete('portal');
  url.searchParams.set(param, id);
  return url.toString();
}

export function getOrCreateDeviceToken(): string {
  const key = 'fb_v2_device_token';
  try {
    const existing = localStorage.getItem(key);
    if (existing) return existing;
    const token = makePublicId('dev');
    localStorage.setItem(key, token);
    return token;
  } catch {
    return makePublicId('dev');
  }
}

const PUBLISH_TIMEOUT_MS = 12000;

function withTimeout<T>(promise: Promise<T>, ms: number, timeoutMessage: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(timeoutMessage)), ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function assertOnlineForPublish(): void {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('You appear to be offline. Reconnect to the internet and try publishing again.');
  }
}

function friendlyPublishError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err);
  if (/permission-denied|insufficient permissions/i.test(raw)) {
    return new Error('Permission denied while publishing. Sign out and sign back in with a verified Google account, then retry.');
  }
  return err instanceof Error ? err : new Error(raw || 'Publishing failed.');
}

export async function publishPublicForm(params: {
  library: LibraryDef;
  title: string;
  description: string;
  requireApproval: boolean;
  onePerDevice: boolean;
  openAt?: string;
  closeAt?: string;
  existingId?: string;
}): Promise<PublicFormDef> {
  assertOnlineForPublish();
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with Google first to publish a public form.');
  if (!params.library.isPortfolio) {
    throw new Error('Enable Portfolio Library Sharing in Library Design before publishing.');
  }

  const id = params.existingId || makePublicId('pf');
  const safeFields = params.library.fields.filter(
    (f) => f.type !== 'password' && !isLayoutFieldType(f.type)
  );
  const fieldsJson = JSON.stringify(safeFields);
  if (fieldsJson.length > 195000) {
    throw new Error('This form definition is too large to publish. Remove unused field options and try again.');
  }
  const payload = {
    id,
    ownerUid: user.uid,
    libraryId: params.library.id,
    libraryName: params.library.name.slice(0, 120),
    title: (params.title.trim() || params.library.name).slice(0, 200),
    description: params.description.trim().slice(0, 1000),
    fieldsJson,
    requireApproval: Boolean(params.requireApproval),
    onePerDevice: Boolean(params.onePerDevice),
    openAt: params.openAt || '',
    closeAt: params.closeAt || '',
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await withTimeout(
      setDoc(doc(db, 'publicForms', id), payload, { merge: true }),
      PUBLISH_TIMEOUT_MS,
      'Publishing timed out. Check your connection and try again.'
    );
  } catch (err) {
    throw friendlyPublishError(err);
  }
  return { ...payload };
}

export async function fetchPublicForm(formId: string): Promise<PublicFormDef | null> {
  const snap = await getDoc(doc(db, 'publicForms', formId));
  if (!snap.exists()) return null;
  return snap.data() as PublicFormDef;
}

export async function submitPublicFormResponse(params: {
  formId: string;
  values: Record<string, unknown>;
  requireApproval: boolean;
}): Promise<PublicFormSubmission> {
  const deviceId = getOrCreateDeviceToken();
  const subId = makePublicId('sub');
  const payload: PublicFormSubmission = {
    id: subId,
    formId: params.formId,
    valuesJson: JSON.stringify(params.values),
    deviceId,
    status: params.requireApproval ? 'pending' : 'approved',
    submittedAt: new Date().toISOString(),
  };
  await setDoc(doc(db, 'publicForms', params.formId, 'submissions', subId), payload);
  return payload;
}

export async function listPublicFormSubmissions(formId: string): Promise<PublicFormSubmission[]> {
  const snap = await getDocs(collection(db, 'publicForms', formId, 'submissions'));
  return snap.docs.map((d) => d.data() as PublicFormSubmission);
}

export async function updateSubmissionStatus(
  formId: string,
  subId: string,
  status: 'approved' | 'rejected'
): Promise<void> {
  await updateDoc(doc(db, 'publicForms', formId, 'submissions', subId), { status });
}

export async function publishPublicReport(params: {
  libraryId: string;
  title: string;
  subtitle: string;
  headers: string[];
  rows: string[][];
  existingId?: string;
}): Promise<PublicReportDef & { truncatedRowCount?: number }> {
  assertOnlineForPublish();
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with Google first to publish a public report.');
  const id = params.existingId || makePublicId('pr');

  // Keep rowsJson strictly under Firestore rule size cap (500 KB) so publish is fast and accepted
  const MAX_ROWS_BYTES = 460000;
  let rowsToSend = params.rows;
  let rowsJson = JSON.stringify(rowsToSend);
  let truncatedRowCount = 0;

  if (rowsJson.length > MAX_ROWS_BYTES) {
    let lo = 1;
    let hi = rowsToSend.length;
    let best = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const len = JSON.stringify(rowsToSend.slice(0, mid)).length;
      if (len <= MAX_ROWS_BYTES) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    truncatedRowCount = Math.max(0, rowsToSend.length - best);
    rowsToSend = rowsToSend.slice(0, best);
    rowsJson = JSON.stringify(rowsToSend);
  }

  const payload = {
    id,
    ownerUid: user.uid,
    libraryId: params.libraryId,
    title: (params.title.trim() || 'Public Report').slice(0, 200),
    subtitle: params.subtitle.trim().slice(0, 1000),
    headers: params.headers,
    rowsJson,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await withTimeout(
      setDoc(doc(db, 'publicReports', id), payload, { merge: true }),
      PUBLISH_TIMEOUT_MS,
      'Publishing report timed out. Check your internet connection and try again.'
    );
  } catch (err) {
    throw friendlyPublishError(err);
  }
  return { ...payload, truncatedRowCount };
}

export async function fetchPublicReport(reportId: string): Promise<PublicReportDef | null> {
  const snap = await getDoc(doc(db, 'publicReports', reportId));
  if (!snap.exists()) return null;
  return snap.data() as PublicReportDef;
}

export async function publishPortfolioPortal(params: {
  library: LibraryDef;
  title: string;
  description: string;
  records: RecordRow[];
  renderRecordHtml: (record: RecordRow) => string;
  getRecordTitle: (record: RecordRow) => string;
  existingId?: string;
}): Promise<PublicPortalDef> {
  assertOnlineForPublish();
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with Google first to publish a portfolio portal.');
  if (!params.library.isPortfolio) {
    throw new Error('Mark this library as Portfolio in Library Design first.');
  }
  const userKey = params.library.portfolioUsernameFieldKey;
  const passKey = params.library.portfolioPasswordFieldKey;
  if (!userKey || !passKey) {
    throw new Error('Select both Username and Password fields in Portfolio Sharing settings.');
  }

  const portalId = params.existingId || makePublicId('pt');
  const portalDoc: PublicPortalDef = {
    id: portalId,
    ownerUid: user.uid,
    libraryId: params.library.id,
    title: (params.title.trim() || `${params.library.name} Portal`).slice(0, 200),
    description: params.description.trim().slice(0, 1000),
    requireAuth: true,
    entryCount: params.records.length,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await withTimeout(
      setDoc(doc(db, 'publicPortals', portalId), portalDoc, { merge: true }),
      PUBLISH_TIMEOUT_MS,
      'Publishing portal timed out. Check your connection and try again.'
    );

    // Hash passwords in parallel, then write entries in fast Firestore batches instead of sequential awaits
    const eligible = params.records.filter((rec) => {
      const rawUser = String(rec[userKey] ?? '').trim();
      const rawPass = String(rec[passKey] ?? '').trim();
      return Boolean(rawUser && rawPass);
    });

    const entries: PublicPortalEntry[] = await Promise.all(
      eligible.map(async (rec) => {
        const rawUser = String(rec[userKey] ?? '').trim();
        const rawPass = String(rec[passKey] ?? '').trim();
        const passwordHash = await sha256Hex(rawPass);
        return {
          id: rec.__id,
          username: rawUser.toLowerCase(),
          passwordHash,
          title: params.getRecordTitle(rec),
          renderedHtml: params.renderRecordHtml(rec),
        };
      })
    );

    const BATCH_SIZE = 150;
    for (let i = 0; i < entries.length; i += BATCH_SIZE) {
      const slice = entries.slice(i, i + BATCH_SIZE);
      const batch = writeBatch(db);
      for (const entry of slice) {
        batch.set(doc(db, 'publicPortals', portalId, 'entries', entry.id), entry);
      }
      await withTimeout(
        batch.commit(),
        PUBLISH_TIMEOUT_MS,
        'Uploading portal records timed out. Check your connection and try again.'
      );
    }
  } catch (err) {
    throw friendlyPublishError(err);
  }
  return portalDoc;
}

export async function fetchPublicPortal(portalId: string): Promise<PublicPortalDef | null> {
  const snap = await getDoc(doc(db, 'publicPortals', portalId));
  if (!snap.exists()) return null;
  return snap.data() as PublicPortalDef;
}

export async function verifyPortalLogin(
  portalId: string,
  username: string,
  password: string
): Promise<PublicPortalEntry | null> {
  const cleanUser = username.trim().toLowerCase();
  if (!cleanUser || !password) return null;
  const passHash = await sha256Hex(password.trim());
  const snap = await getDocs(collection(db, 'publicPortals', portalId, 'entries'));
  for (const d of snap.docs) {
    const entry = d.data() as PublicPortalEntry;
    if (entry.username === cleanUser && entry.passwordHash === passHash) {
      return entry;
    }
  }
  return null;
}

export async function deactivatePublicDoc(
  colName: 'publicForms' | 'publicReports' | 'publicPortals',
  id: string
): Promise<void> {
  await deleteDoc(doc(db, colName, id));
}
