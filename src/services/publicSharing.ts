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
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with Google first to publish a public form.');
  if (!params.library.isPortfolio) {
    throw new Error('Enable Portfolio Library Sharing in Library Design before publishing.');
  }

  const id = params.existingId || makePublicId('pf');
  const safeFields = params.library.fields.filter(
    (f) => f.type !== 'password' && !isLayoutFieldType(f.type)
  );
  const payload = {
    id,
    ownerUid: user.uid,
    libraryId: params.library.id,
    libraryName: params.library.name,
    title: params.title.trim() || params.library.name,
    description: params.description.trim(),
    fieldsJson: JSON.stringify(safeFields),
    requireApproval: Boolean(params.requireApproval),
    onePerDevice: Boolean(params.onePerDevice),
    openAt: params.openAt || '',
    closeAt: params.closeAt || '',
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  await setDoc(doc(db, 'publicForms', id), payload, { merge: true });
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
}): Promise<PublicReportDef> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with Google first to publish a public report.');
  const id = params.existingId || makePublicId('pr');
  const payload = {
    id,
    ownerUid: user.uid,
    libraryId: params.libraryId,
    title: params.title.trim() || 'Public Report',
    subtitle: params.subtitle.trim(),
    headers: params.headers,
    rowsJson: JSON.stringify(params.rows),
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  await setDoc(doc(db, 'publicReports', id), payload, { merge: true });
  return { ...payload };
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
    title: params.title.trim() || `${params.library.name} Portal`,
    description: params.description.trim(),
    requireAuth: true,
    entryCount: params.records.length,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  await setDoc(doc(db, 'publicPortals', portalId), portalDoc, { merge: true });

  // Hash each password using SHA-256 before writing; plaintext password is NEVER stored.
  for (const rec of params.records) {
    const rawUser = String(rec[userKey] ?? '').trim();
    const rawPass = String(rec[passKey] ?? '').trim();
    if (!rawUser || !rawPass) continue;
    const passwordHash = await sha256Hex(rawPass);
    const entry: PublicPortalEntry = {
      id: rec.__id,
      username: rawUser.toLowerCase(),
      passwordHash,
      title: params.getRecordTitle(rec),
      renderedHtml: params.renderRecordHtml(rec),
    };
    await setDoc(doc(db, 'publicPortals', portalId, 'entries', rec.__id), entry);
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
