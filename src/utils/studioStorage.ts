/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Standalone storage for Excel Workbooks and Documents Hub.
 * Intentionally stored outside the database records, synced via Settings -> Google Drive Sync.
 */

export const STORAGE_WORKBOOKS_KEY = 'fb_v2_excel_workbooks_v1';
export const STORAGE_DOCS_KEY = 'fb_v2_documents_v1';
export const STUDIO_CHANGED_EVENT = 'fieldbase:studio-changed';

export interface SavedWorkbook {
  id: string;
  name: string;
  description: string;
  sourceLibraryId?: string;
  sourceLibraryName?: string;
  sheetsJson: string; // serialized multi-sheet Excel state
  rowCount?: number;
  sheetCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface SavedDocument {
  id: string;
  name: string;
  description: string;
  htmlContent: string;
  plainPreview?: string;
  wordCount?: number;
  createdAt: string;
  updatedAt: string;
}

export function studioUid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function notifyStudioChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(STUDIO_CHANGED_EVENT));
  }
}

export function loadSavedWorkbooks(): SavedWorkbook[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_WORKBOOKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedWorkbook[]) : [];
  } catch {
    return [];
  }
}

export function saveWorkbooksList(list: SavedWorkbook[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_WORKBOOKS_KEY, JSON.stringify(list));
    notifyStudioChanged();
  } catch {
    // ignore storage errors
  }
}

export function upsertSavedWorkbook(wb: SavedWorkbook): SavedWorkbook[] {
  const existing = loadSavedWorkbooks();
  const idx = existing.findIndex((item) => item.id === wb.id);
  const next = idx >= 0
    ? existing.map((item, i) => (i === idx ? wb : item))
    : [wb, ...existing];
  next.sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0));
  saveWorkbooksList(next);
  return next;
}

export function deleteSavedWorkbook(id: string): SavedWorkbook[] {
  const next = loadSavedWorkbooks().filter((item) => item.id !== id);
  saveWorkbooksList(next);
  return next;
}

export function loadSavedDocs(): SavedDocument[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_DOCS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedDocument[]) : [];
  } catch {
    return [];
  }
}

export function saveDocsList(list: SavedDocument[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_DOCS_KEY, JSON.stringify(list));
    notifyStudioChanged();
  } catch {
    // ignore storage errors
  }
}

export function upsertSavedDoc(doc: SavedDocument): SavedDocument[] {
  const existing = loadSavedDocs();
  const idx = existing.findIndex((item) => item.id === doc.id);
  const next = idx >= 0
    ? existing.map((item, i) => (i === idx ? doc : item))
    : [doc, ...existing];
  next.sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0));
  saveDocsList(next);
  return next;
}

export function deleteSavedDoc(id: string): SavedDocument[] {
  const next = loadSavedDocs().filter((item) => item.id !== id);
  saveDocsList(next);
  return next;
}

export interface StudioMentionSuggestion {
  kind: 'excel' | 'chart' | 'doc';
  id: string;
  name: string;
  description?: string;
  libraryId?: string;
  token: string; // e.g. @doc:Name
}

export function htmlToPlainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function escapeHtmlBasic(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function rowsToHtmlTable(headers: string[], rows: string[][], title?: string): string {
  const thead = headers
    .map(
      (h) =>
        `<th style="border:1px solid #cbd5e1;padding:6px 10px;background:#f1f5f9;text-align:left;font-weight:600;">${escapeHtmlBasic(h)}</th>`
    )
    .join('');
  const tbody = rows
    .map(
      (r) =>
        `<tr>${headers
          .map(
            (_, i) =>
              `<td style="border:1px solid #cbd5e1;padding:6px 10px;">${escapeHtmlBasic(String(r[i] ?? ''))}</td>`
          )
          .join('')}</tr>`
    )
    .join('');
  const heading = title ? `<h2>${escapeHtmlBasic(title)}</h2>` : '';
  return `${heading}<table style="border-collapse:collapse;width:100%;font-size:13px;margin:10px 0;"><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table><p><br></p>`;
}

/**
 * Find `@excel`, `@chart`, or `@doc` mention suggestions given a query string.
 */
export function getStudioMentionSuggestions(
  query: string,
  charts: Array<{ id: string; title?: string; name?: string; libraryId?: string }>
): StudioMentionSuggestion[] {
  const clean = query.trim().toLowerCase();
  let filterKind: 'excel' | 'chart' | 'doc' | 'all' = 'all';
  let term = clean;

  if (clean.startsWith('@excel')) {
    filterKind = 'excel';
    term = clean.replace(/^@excel[:\s]*/i, '').trim();
  } else if (clean.startsWith('@chart')) {
    filterKind = 'chart';
    term = clean.replace(/^@chart[:\s]*/i, '').trim();
  } else if (clean.startsWith('@doc')) {
    filterKind = 'doc';
    term = clean.replace(/^@doc[:\s]*/i, '').trim();
  } else if (clean.startsWith('@')) {
    term = clean.slice(1).trim();
  }

  const out: StudioMentionSuggestion[] = [];

  if (filterKind === 'all' || filterKind === 'excel') {
    for (const wb of loadSavedWorkbooks()) {
      if (!term || wb.name.toLowerCase().includes(term) || (wb.description || '').toLowerCase().includes(term)) {
        out.push({
          kind: 'excel',
          id: wb.id,
          name: wb.name,
          description: wb.description || `${wb.sheetCount || 1} sheet(s)`,
          token: `@excel:${wb.name}`,
        });
      }
    }
  }
  if (filterKind === 'all' || filterKind === 'doc') {
    for (const d of loadSavedDocs()) {
      if (!term || d.name.toLowerCase().includes(term) || (d.description || '').toLowerCase().includes(term)) {
        out.push({
          kind: 'doc',
          id: d.id,
          name: d.name,
          description: d.description || `${d.wordCount || 0} words`,
          token: `@doc:${d.name}`,
        });
      }
    }
  }
  if (filterKind === 'all' || filterKind === 'chart') {
    for (const c of charts || []) {
      const name = c.title || c.name || 'Untitled Chart';
      if (!term || name.toLowerCase().includes(term)) {
        out.push({
          kind: 'chart',
          id: c.id,
          name,
          description: 'Saved Chart',
          libraryId: c.libraryId,
          token: `@chart:${name}`,
        });
      }
    }
  }
  return out;
}

/** Detect an active `@excel`, `@chart`, or `@doc` query right before the cursor. */
export function extractActiveMentionQuery(text: string): string | null {
  const match = text.match(/(?:^|\s)(@(?:excel|chart|doc)(?::[^\s]*)?)$/i);
  return match ? match[1] : null;
}

export const OPEN_STUDIO_ITEM_EVENT = 'fieldbase:open-studio-item';
export interface OpenStudioItemDetail {
  kind: 'excel' | 'chart' | 'doc';
  id: string;
  name?: string;
}

export function dispatchOpenStudioItem(detail: OpenStudioItemDetail): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_STUDIO_ITEM_EVENT, { detail }));
  }
}
