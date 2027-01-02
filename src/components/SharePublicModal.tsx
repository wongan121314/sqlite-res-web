/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Globe, Lock, QrCode, X } from 'lucide-react';
import { LibraryDef, RecordRow, summarizeRecordTitle, formatCellText, isLayoutFieldType } from '../types/database';
import {
  buildPublicUrl,
  publishPortfolioPortal,
  publishPublicForm,
  publishPublicReport,
} from '../services/publicSharing';
import { generateQrDataUrl } from '../utils/qrCode';
import { escapeHtmlBasic } from '../utils/studioStorage';
import { auth } from '../firebase/config';

export type SharePublicMode = 'form' | 'report' | 'portal';

interface SharePublicModalProps {
  open: boolean;
  mode: SharePublicMode;
  library: LibraryDef;
  records: RecordRow[];
  reportHeaders?: string[];
  reportRows?: string[][];
  reportTitle?: string;
  onClose: () => void;
  onNotify?: (message: string) => void;
}

export function SharePublicModal({
  open,
  mode,
  library,
  records,
  reportHeaders,
  reportRows,
  reportTitle,
  onClose,
  onNotify,
}: SharePublicModalProps) {
  const [title, setTitle] = useState(reportTitle || `${library.name} ${mode === 'form' ? 'Form' : mode === 'portal' ? 'Portal' : 'Report'}`);
  const [description, setDescription] = useState('');
  const [requireApproval, setRequireApproval] = useState(false);
  const [onePerDevice, setOnePerDevice] = useState(false);
  const [openAt, setOpenAt] = useState('');
  const [closeAt, setCloseAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      setTitle(reportTitle || `${library.name} ${mode === 'form' ? 'Form' : mode === 'portal' ? 'Portal' : 'Report'}`);
      setError(null);
      setShareUrl(null);
      setQrUrl(null);
      setCopied(false);
    }
  }, [open, library.name, mode, reportTitle]);

  if (!open) return null;

  const isPortfolioAllowed = Boolean(library.isPortfolio);

  const handlePublish = async () => {
    setBusy(true);
    setError(null);
    try {
      const prefix = mode === 'form' ? 'pf' : mode === 'portal' ? 'pt' : 'pr';
      const randBytes = new Uint8Array(8);
      const docId =
        typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function'
          ? `${prefix}_${Array.from(crypto.getRandomValues(randBytes), (b) => b.toString(16).padStart(2, '0')).join('')}`
          : `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      const param = mode === 'form' ? 'publicForm' : mode === 'portal' ? 'portal' : 'publicReport';
      const url = buildPublicUrl(param, docId);

      // Generate QR in parallel with the Firestore write to cut perceived latency
      const qrPromise = generateQrDataUrl(url, 220).catch(() => null);

      let truncatedRows = 0;
      if (mode === 'form') {
        await publishPublicForm({
          library,
          title,
          description,
          requireApproval,
          onePerDevice,
          openAt: openAt || undefined,
          closeAt: closeAt || undefined,
          existingId: docId,
        });
      } else if (mode === 'report') {
        const exportFields = library.fields.filter(
          (f) => !isLayoutFieldType(f.type) && f.type !== 'password'
        );
        const headers =
          reportHeaders && reportHeaders.length > 0
            ? reportHeaders
            : exportFields.map((f) => f.label);
        const rows =
          reportRows && reportRows.length > 0
            ? reportRows
            : records.map((r) => exportFields.map((f) => formatCellText(r[f.key], f)));
        const res = await publishPublicReport({
          libraryId: library.id,
          title,
          subtitle: description,
          headers,
          rows,
          existingId: docId,
        });
        truncatedRows = res.truncatedRowCount || 0;
      } else {
        await publishPortfolioPortal({
          library,
          title,
          description,
          records,
          existingId: docId,
          getRecordTitle: (rec) => summarizeRecordTitle(library, rec),
          renderRecordHtml: (rec) => {
            const rowsHtml = library.fields
              .filter(
                (f) =>
                  !isLayoutFieldType(f.type) &&
                  f.key !== library.portfolioPasswordFieldKey &&
                  f.type !== 'password'
              )
              .map((f) => {
                const val = formatCellText(rec[f.key], f);
                return `<tr><td style="padding:8px 12px;font-weight:600;color:#475467;border-bottom:1px solid #e4e7ec;">${escapeHtmlBasic(f.label)}</td><td style="padding:8px 12px;border-bottom:1px solid #e4e7ec;">${escapeHtmlBasic(val)}</td></tr>`;
              })
              .join('');
            return `<table style="width:100%;border-collapse:collapse;">${rowsHtml}</table>`;
          },
        });
      }

      const qr = await qrPromise;
      setShareUrl(url);
      if (qr) setQrUrl(qr);
      onNotify?.(
        truncatedRows > 0
          ? `Published! (${truncatedRows} extra row(s) omitted to fit size limit.)`
          : 'Public link & QR code generated.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Publishing failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify?.('Copy the URL manually from the box.');
    }
  };

  return (
    <div className="fixed inset-0 z-[120] bg-black/50 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {mode === 'portal' ? (
              <Lock className="w-4 h-4 text-[var(--accent)]" />
            ) : (
              <Globe className="w-4 h-4 text-[var(--accent)]" />
            )}
            <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
              {mode === 'form'
                ? 'Share Public Form'
                : mode === 'portal'
                ? 'Publish Portfolio Portal'
                : 'Share Public Report'}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-[var(--text-muted)] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {!auth.currentUser && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950 p-3 text-[12.5px] text-amber-800 dark:text-amber-200">
            Please sign in with Google in <strong>Settings / Account</strong> before publishing.
          </div>
        )}

        {(mode === 'form' || mode === 'portal') && !isPortfolioAllowed && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950 p-3.5 text-[12.5px] text-amber-800 dark:text-amber-200">
            This library is not marked as a <strong>Portfolio Library</strong> yet. Open <strong>Library Design → Settings</strong> and enable <strong>Portfolio Library Sharing</strong> first.
          </div>
        )}

        {shareUrl ? (
          <div className="space-y-4 text-center">
            {qrUrl && (
              <div className="inline-block p-3 rounded-xl bg-white border border-[#e4e7ec]">
                <img src={qrUrl} alt="QR Code" className="w-44 h-44" />
              </div>
            )}
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                className="flex-1 px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12px] font-mono text-[var(--text-primary)]"
              />
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-[var(--accent)] text-white text-[12px] font-medium cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="flex justify-center gap-3 text-[12px]">
              <a
                href={shareUrl}
                className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Preview link
              </a>
              <button
                type="button"
                onClick={() => setShareUrl(null)}
                className="text-[var(--text-muted)] hover:underline cursor-pointer"
              >
                Edit settings
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[13px] text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Description</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Instructions or summary shown to visitors"
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[13px] text-[var(--text-primary)]"
              />
            </div>

            {mode === 'form' && (
              <>
                <label className="flex items-center gap-2 text-[12.5px] text-[var(--text-primary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requireApproval}
                    onChange={(e) => setRequireApproval(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  <span>Require owner approval for submissions</span>
                </label>
                <label className="flex items-center gap-2 text-[12.5px] text-[var(--text-primary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onePerDevice}
                    onChange={(e) => setOnePerDevice(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  <span>One submission per phone / device</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="text-[11.5px] text-[var(--text-secondary)]">
                    Opens at (optional)
                    <input
                      type="datetime-local"
                      value={openAt}
                      onChange={(e) => setOpenAt(e.target.value)}
                      className="mt-1 w-full px-2 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12px]"
                    />
                  </label>
                  <label className="text-[11.5px] text-[var(--text-secondary)]">
                    Auto-close deadline
                    <input
                      type="datetime-local"
                      value={closeAt}
                      onChange={(e) => setCloseAt(e.target.value)}
                      className="mt-1 w-full px-2 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12px]"
                    />
                  </label>
                </div>
              </>
            )}

            {mode === 'portal' && (
              <p className="text-[11.5px] text-[var(--text-muted)]">
                Each record will be published behind a login screen using its configured username and password fields (SHA-256 hashed, never stored in plaintext).
              </p>
            )}

            {error && <div className="text-[12px] text-rose-600">{error}</div>}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-lg border border-[var(--border-default)] text-[12.5px] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || ((mode === 'form' || mode === 'portal') && !isPortfolioAllowed)}
                onClick={() => void handlePublish()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[var(--accent)] text-white text-[12.5px] font-medium disabled:opacity-45 cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>{busy ? 'Publishing…' : 'Publish & Generate QR'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
