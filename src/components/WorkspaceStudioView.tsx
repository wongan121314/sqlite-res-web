/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Cloud,
  Copy,
  FileSpreadsheet,
  FileText,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  STUDIO_CHANGED_EVENT,
  SavedDocument,
  SavedWorkbook,
  deleteSavedDoc,
  deleteSavedWorkbook,
  loadSavedDocs,
  loadSavedWorkbooks,
  studioUid,
  upsertSavedDoc,
  upsertSavedWorkbook,
} from '../utils/studioStorage';

interface WorkspaceStudioViewProps {
  mode: 'excel' | 'docs';
  onOpenWorkbook: (wb: SavedWorkbook | null) => void;
  onOpenDocument: (doc: SavedDocument | null) => void;
  onOpenSyncSettings: () => void;
  onNotify?: (message: string) => void;
}

export function WorkspaceStudioView({
  mode,
  onOpenWorkbook,
  onOpenDocument,
  onOpenSyncSettings,
  onNotify,
}: WorkspaceStudioViewProps) {
  const [workbooks, setWorkbooks] = useState<SavedWorkbook[]>(() => loadSavedWorkbooks());
  const [docs, setDocs] = useState<SavedDocument[]>(() => loadSavedDocs());
  const [search, setSearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    const refresh = () => {
      setWorkbooks(loadSavedWorkbooks());
      setDocs(loadSavedDocs());
    };
    window.addEventListener(STUDIO_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(STUDIO_CHANGED_EVENT, refresh);
  }, []);

  const filteredWorkbooks = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return workbooks;
    return workbooks.filter(
      (w) =>
        w.name.toLowerCase().includes(q) ||
        (w.description || '').toLowerCase().includes(q) ||
        (w.sourceLibraryName || '').toLowerCase().includes(q)
    );
  }, [workbooks, search]);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return docs;
    return docs.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        (d.description || '').toLowerCase().includes(q) ||
        (d.plainPreview || '').toLowerCase().includes(q)
    );
  }, [docs, search]);

  const handleDuplicateWorkbook = (wb: SavedWorkbook) => {
    const now = new Date().toISOString();
    const copy: SavedWorkbook = {
      ...wb,
      id: studioUid('wb'),
      name: `${wb.name} (Copy)`,
      createdAt: now,
      updatedAt: now,
    };
    upsertSavedWorkbook(copy);
    onNotify?.(`Duplicated "${wb.name}".`);
  };

  const handleDuplicateDoc = (doc: SavedDocument) => {
    const now = new Date().toISOString();
    const copy: SavedDocument = {
      ...doc,
      id: studioUid('doc'),
      name: `${doc.name} (Copy)`,
      createdAt: now,
      updatedAt: now,
    };
    upsertSavedDoc(copy);
    onNotify?.(`Duplicated "${doc.name}".`);
  };

  const handleDelete = (id: string) => {
    if (mode === 'excel') {
      deleteSavedWorkbook(id);
      onNotify?.('Workbook deleted.');
    } else {
      deleteSavedDoc(id);
      onNotify?.('Document deleted.');
    }
    setConfirmDeleteId(null);
  };

  const isExcel = mode === 'excel';
  const itemsCount = isExcel ? filteredWorkbooks.length : filteredDocs.length;

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className={`w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0 ${
              isExcel ? 'bg-[#059669]' : 'bg-[#7c3aed]'
            }`}
          >
            {isExcel ? <FileSpreadsheet className="w-5 h-5" /> : <FileText className="w-5 h-5" />}
          </span>
          <div className="min-w-0">
            <h1 className="text-[20px] font-bold text-[#101828] dark:text-[#f1f5f9] truncate">
              {isExcel ? 'Excel Workbooks' : 'Documents'}
            </h1>
            <p className="text-[12.5px] text-[#667085] dark:text-[#94a3b8]">
              Saved separately from database records · Included in Google Drive Sync
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenSyncSettings}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#d0d5dd] dark:border-[#323e56] text-[12.5px] font-medium text-[#344054] dark:text-[#cbd5e1] hover:bg-[#f2f4f7] dark:hover:bg-[#1f293d] cursor-pointer"
          >
            <Cloud className="w-4 h-4" />
            <span>Sync</span>
          </button>
          <button
            type="button"
            onClick={() => (isExcel ? onOpenWorkbook(null) : onOpenDocument(null))}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1d5ce0] hover:bg-[#1649b5] dark:bg-[#4f8bff] text-white text-[12.5px] font-medium cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isExcel ? 'New Workbook' : 'New Document'}</span>
          </button>
        </div>
      </div>

      {/* Search bar */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#667085]" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={isExcel ? 'Search saved workbooks…' : 'Search saved documents…'}
          className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#d0d5dd] dark:border-[#323e56] bg-white dark:bg-[#131926] text-[13px] text-[#101828] dark:text-[#f1f5f9] focus:outline-none focus:border-[#1d5ce0]"
        />
      </div>

      {/* Cards grid */}
      {itemsCount === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#d0d5dd] dark:border-[#323e56] bg-white dark:bg-[#131926] p-10 text-center space-y-3">
          <div className="mx-auto w-12 h-12 rounded-xl bg-[#f2f4f7] dark:bg-[#1e293b] flex items-center justify-center text-[#667085]">
            {isExcel ? <FileSpreadsheet className="w-6 h-6" /> : <FileText className="w-6 h-6" />}
          </div>
          <div className="text-[14px] font-semibold text-[#101828] dark:text-[#f1f5f9]">
            {isExcel ? 'No saved Excel workbooks yet' : 'No saved documents yet'}
          </div>
          <p className="text-[12.5px] text-[#667085] dark:text-[#94a3b8] max-w-sm mx-auto">
            {isExcel
              ? 'Save a sheet from the Excel Workspace or start a new workbook here.'
              : 'Create a formatted document or send rows from Excel with "Add to Doc".'}
          </p>
          <button
            type="button"
            onClick={() => (isExcel ? onOpenWorkbook(null) : onOpenDocument(null))}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1d5ce0] text-white text-[12.5px] font-medium cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isExcel ? 'Create Workbook' : 'Create Document'}</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {isExcel
            ? filteredWorkbooks.map((wb) => (
                <div
                  key={wb.id}
                  className="group flex flex-col rounded-xl border border-[#e4e7ec] dark:border-[#232c3f] bg-white dark:bg-[#131926] p-4 hover:border-[#059669] transition-colors shadow-xs"
                >
                  <button
                    type="button"
                    onClick={() => onOpenWorkbook(wb)}
                    className="text-left flex-1 space-y-2 cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="w-8 h-8 rounded-lg bg-[#ecfdf5] dark:bg-[#064e3b] text-[#059669] dark:text-[#34d399] flex items-center justify-center shrink-0">
                        <FileSpreadsheet className="w-4 h-4" />
                      </span>
                      <span className="text-[11px] font-mono text-[#667085] dark:text-[#94a3b8]">
                        {wb.sheetCount || 1} sheet{(wb.sheetCount || 1) === 1 ? '' : 's'}
                      </span>
                    </div>
                    <h3 className="text-[14px] font-semibold text-[#101828] dark:text-[#f1f5f9] truncate">
                      {wb.name}
                    </h3>
                    <p className="text-[12px] text-[#667085] dark:text-[#94a3b8] line-clamp-2 min-h-[2.4em]">
                      {wb.description || (wb.sourceLibraryName ? `From ${wb.sourceLibraryName}` : 'Standalone workbook')}
                    </p>
                  </button>
                  <div className="mt-3 pt-3 border-t border-[#f2f4f7] dark:border-[#1f293d] flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[#667085] dark:text-[#94a3b8] truncate">
                      {new Date(wb.updatedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onOpenWorkbook(wb)}
                        className="p-1.5 rounded-md text-[#475467] dark:text-[#94a3b8] hover:bg-[#f2f4f7] dark:hover:bg-[#1f293d] cursor-pointer"
                        title="Open & Edit"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicateWorkbook(wb)}
                        className="p-1.5 rounded-md text-[#475467] dark:text-[#94a3b8] hover:bg-[#f2f4f7] dark:hover:bg-[#1f293d] cursor-pointer"
                        title="Duplicate"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteId === wb.id ? (
                        <button
                          type="button"
                          onClick={() => handleDelete(wb.id)}
                          className="px-2 py-1 rounded-md bg-rose-600 text-white text-[11px] font-medium cursor-pointer"
                        >
                          Confirm
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(wb.id)}
                          className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950 cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            : filteredDocs.map((doc) => (
                <div
                  key={doc.id}
                  className="group flex flex-col rounded-xl border border-[#e4e7ec] dark:border-[#232c3f] bg-white dark:bg-[#131926] p-4 hover:border-[#7c3aed] transition-colors shadow-xs"
                >
                  <button
                    type="button"
                    onClick={() => onOpenDocument(doc)}
                    className="text-left flex-1 space-y-2 cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="w-8 h-8 rounded-lg bg-[#f5f3ff] dark:bg-[#2e1065] text-[#7c3aed] dark:text-[#a78bfa] flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4" />
                      </span>
                      <span className="text-[11px] font-mono text-[#667085] dark:text-[#94a3b8]">
                        {doc.wordCount || 0} words
                      </span>
                    </div>
                    <h3 className="text-[14px] font-semibold text-[#101828] dark:text-[#f1f5f9] truncate">
                      {doc.name}
                    </h3>
                    <p className="text-[12px] text-[#667085] dark:text-[#94a3b8] line-clamp-2 min-h-[2.4em]">
                      {doc.description || doc.plainPreview || 'Empty document'}
                    </p>
                  </button>
                  <div className="mt-3 pt-3 border-t border-[#f2f4f7] dark:border-[#1f293d] flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[#667085] dark:text-[#94a3b8] truncate">
                      {new Date(doc.updatedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onOpenDocument(doc)}
                        className="p-1.5 rounded-md text-[#475467] dark:text-[#94a3b8] hover:bg-[#f2f4f7] dark:hover:bg-[#1f293d] cursor-pointer"
                        title="Open & Edit"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicateDoc(doc)}
                        className="p-1.5 rounded-md text-[#475467] dark:text-[#94a3b8] hover:bg-[#f2f4f7] dark:hover:bg-[#1f293d] cursor-pointer"
                        title="Duplicate"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteId === doc.id ? (
                        <button
                          type="button"
                          onClick={() => handleDelete(doc.id)}
                          className="px-2 py-1 rounded-md bg-rose-600 text-white text-[11px] font-medium cursor-pointer"
                        >
                          Confirm
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(doc.id)}
                          className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950 cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
        </div>
      )}
    </div>
  );
}
