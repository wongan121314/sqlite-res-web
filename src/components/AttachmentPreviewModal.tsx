/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CloudDownload,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Maximize2,
  Minimize2,
  X,
} from 'lucide-react';
import { MediaAsset, formatBytesCompact } from '../types/database';
import { inferMimeFromFilename, type SyncedFileEntry } from '../services/googleDriveSync';
import { getDisplayAttachmentName, resolveDriveFileId, resolveOrDownloadAttachmentBlob } from '../utils/attachmentFetcher';
import { MarkdownRenderer } from './MarkdownRenderer';

function dataUrlToBlob(dataUrl: string, fallbackMime: string): Blob | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(0, commaIdx);
    const body = dataUrl.slice(commaIdx + 1);
    const mimeMatch = header.match(/data:([^;]+)/i);
    const mime = mimeMatch ? mimeMatch[1] : fallbackMime || 'application/octet-stream';
    const isBase64 = /;base64/i.test(header);
    if (!isBase64) {
      return new Blob([decodeURIComponent(body)], { type: mime });
    }
    const binary = atob(body);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

function decodeUtf8FromDataUrl(dataUrl: string): string | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(0, commaIdx);
    const body = dataUrl.slice(commaIdx + 1);
    if (!/;base64/i.test(header)) {
      return decodeURIComponent(body).slice(0, 60000);
    }
    const binary = atob(body);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes).slice(0, 60000);
  } catch {
    return null;
  }
}

function parseCsvPreview(raw: string): string[][] {
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0).slice(0, 60);
  return lines.map((line) => {
    const cols: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cols.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    cols.push(cur);
    return cols;
  });
}

const OFFICE_EXT_RE = /\.(doc|docx|xls|xlsx|ppt|pptx|odt|ods|odp|rtf)$/i;

export function AttachmentPreviewModal({
  asset,
  fieldLabel,
  fileManifest,
  sharedLibraryId,
  onClose,
}: {
  asset: MediaAsset;
  fieldLabel?: string;
  fileManifest?: Record<string, SyncedFileEntry>;
  sharedLibraryId?: string;
  onClose: () => void;
}) {
  const [sizeMode, setSizeMode] = useState<'compact' | 'fullscreen'>('compact');
  const [loadState, setLoadState] = useState<
    'loading' | 'downloading' | 'ready' | 'auth_needed' | 'offline' | 'missing' | 'error'
  >('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [downloadedFromDrive, setDownloadedFromDrive] = useState(false);

  const displayName = getDisplayAttachmentName(asset, fileManifest);
  const nameLower = displayName.toLowerCase();
  const inferredMime = inferMimeFromFilename(displayName, asset.mime);
  const [resolvedMime, setResolvedMime] = useState<string>(inferredMime);
  const mime = (resolvedMime || inferredMime || '').toLowerCase();
  const dataUrl = asset.dataUrl || '';
  const hasDriveRef = Boolean(resolveDriveFileId(asset, fileManifest));

  // Resolve Blob URL from in-memory Blob, IndexedDB cache, legacy dataUrl, or lazy Google Drive download
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [decodedBlobText, setDecodedBlobText] = useState<string | null>(null);
  const activeUrlRef = React.useRef<string | null>(null);

  const loadAttachment = useCallback(
    async (interactiveAuth: boolean) => {
      if (dataUrl && !asset.blob && !asset.id) {
        const legacyBlob = dataUrlToBlob(dataUrl, inferredMime);
        if (legacyBlob) {
          if (activeUrlRef.current) URL.revokeObjectURL(activeUrlRef.current);
          const url = URL.createObjectURL(legacyBlob);
          activeUrlRef.current = url;
          setBlobUrl(url);
          setResolvedMime(inferMimeFromFilename(displayName, legacyBlob.type || inferredMime));
          setLoadState('ready');
          setLoadError(null);
          return;
        }
      }

      setLoadError(null);
      setLoadState(hasDriveRef && interactiveAuth ? 'downloading' : 'loading');

      const res = await resolveOrDownloadAttachmentBlob(asset, {
        manifest: fileManifest,
        interactiveAuth,
        sharedLibraryId,
      });

      if (!res.ok) {
        if (dataUrl) {
          const legacyBlob = dataUrlToBlob(dataUrl, inferredMime);
          if (legacyBlob) {
            if (activeUrlRef.current) URL.revokeObjectURL(activeUrlRef.current);
            const url = URL.createObjectURL(legacyBlob);
            activeUrlRef.current = url;
            setBlobUrl(url);
            setLoadState('ready');
            return;
          }
        }
        setBlobUrl(null);
        setDecodedBlobText(null);
        setLoadState(
          res.reason === 'auth_needed'
            ? 'auth_needed'
            : res.reason === 'offline'
              ? 'offline'
              : res.reason === 'missing'
                ? 'missing'
                : 'error'
        );
        setLoadError(res.error);
        return;
      }

      if (activeUrlRef.current) URL.revokeObjectURL(activeUrlRef.current);
      const createdUrl = URL.createObjectURL(res.blob);
      activeUrlRef.current = createdUrl;
      setBlobUrl(createdUrl);
      setResolvedMime(res.mime);
      setDownloadedFromDrive(res.fromDrive);
      setLoadState('ready');

      const effectiveMime = (res.mime || '').toLowerCase();
      if (
        (effectiveMime === 'text/markdown' ||
          nameLower.endsWith('.md') ||
          effectiveMime === 'text/csv' ||
          nameLower.endsWith('.csv') ||
          (effectiveMime.startsWith('text/') && effectiveMime !== 'text/html' && effectiveMime !== 'text/xml') ||
          effectiveMime === 'application/json' ||
          nameLower.endsWith('.txt') ||
          nameLower.endsWith('.json') ||
          nameLower.endsWith('.log')) &&
        !dataUrl.startsWith('data:')
      ) {
        try {
          const text = (await res.blob.text()).slice(0, 60000);
          setDecodedBlobText(text);
        } catch {
          setDecodedBlobText(null);
        }
      } else {
        setDecodedBlobText(null);
      }
    },
    [asset, dataUrl, displayName, fileManifest, hasDriveRef, inferredMime, nameLower, sharedLibraryId]
  );

  useEffect(() => {
    void loadAttachment(false);
    return () => {
      if (activeUrlRef.current) {
        URL.revokeObjectURL(activeUrlRef.current);
        activeUrlRef.current = null;
      }
    };
  }, [loadAttachment]);

  const resolvedUrl = blobUrl || dataUrl;

  const isImage = mime.startsWith('image/') && !mime.includes('svg') && Boolean(resolvedUrl);
  const isAudio = mime.startsWith('audio/') && Boolean(resolvedUrl);
  const isVideo = mime.startsWith('video/') && Boolean(resolvedUrl);
  const isPdf = (mime === 'application/pdf' || nameLower.endsWith('.pdf')) && Boolean(resolvedUrl);
  const isMarkdown = (mime === 'text/markdown' || nameLower.endsWith('.md')) && (dataUrl.startsWith('data:') || decodedBlobText !== null);
  const isCsv = (mime === 'text/csv' || nameLower.endsWith('.csv')) && (dataUrl.startsWith('data:') || decodedBlobText !== null);
  const isText =
    !isMarkdown &&
    !isCsv &&
    ((mime.startsWith('text/') && mime !== 'text/html' && mime !== 'text/xml') ||
      mime === 'application/json' ||
      nameLower.endsWith('.txt') ||
      nameLower.endsWith('.json') ||
      nameLower.endsWith('.log')) &&
    (dataUrl.startsWith('data:') || decodedBlobText !== null);
  const isOfficeDoc =
    OFFICE_EXT_RE.test(nameLower) ||
    mime.includes('wordprocessingml') ||
    mime.includes('spreadsheetml') ||
    mime.includes('presentationml') ||
    mime === 'application/msword' ||
    mime === 'application/vnd.ms-excel' ||
    mime === 'application/vnd.ms-powerpoint' ||
    mime === 'application/rtf';

  const decodedText = useMemo(() => {
    if (!isText && !isMarkdown && !isCsv) return null;
    if (decodedBlobText !== null) return decodedBlobText;
    if (!dataUrl.startsWith('data:')) return null;
    return decodeUtf8FromDataUrl(dataUrl);
  }, [isText, isMarkdown, isCsv, dataUrl, decodedBlobText]);

  const csvRows = useMemo(() => {
    if (!isCsv || !decodedText) return null;
    return parseCsvPreview(decodedText);
  }, [isCsv, decodedText]);

  const handleDownload = () => {
    if (!resolvedUrl) return;
    const a = document.createElement('a');
    a.href = resolvedUrl;
    a.download = displayName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const containerCls =
    sizeMode === 'fullscreen'
      ? 'w-full h-full rounded-none max-w-none max-h-none'
      : 'w-full max-w-2xl max-h-[90%] rounded-2xl';

  return (
    <div
      className="fixed inset-0 z-[75] bg-black/70 sm:backdrop-blur-[2px] flex items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label={`Preview ${displayName}`}
        onClick={(e) => e.stopPropagation()}
        className={`${containerCls} bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-2xl flex flex-col overflow-hidden transition-all`}
      >
        <div className="px-3 sm:px-4 py-2.5 sm:py-3 border-b border-[var(--border-default)] flex items-center gap-2 shrink-0 min-w-0">
          <div className="min-w-0 flex-1">
            <h3 className="text-[13.5px] sm:text-[14.5px] font-bold text-[var(--text-primary)] truncate">
              {displayName}
            </h3>
            <p className="text-[11px] font-mono text-[var(--text-muted)] truncate">
              {fieldLabel ? `${fieldLabel} · ` : ''}
              {inferredMime || 'application/octet-stream'} · {formatBytesCompact(asset.size || 0)}
              {downloadedFromDrive ? ' · Cached from Drive' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSizeMode((m) => (m === 'compact' ? 'fullscreen' : 'compact'))}
            className="h-8 px-2 sm:px-2.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12px] font-medium text-[var(--text-secondary)] inline-flex items-center gap-1.5 shrink-0"
            title={sizeMode === 'fullscreen' ? 'Minimize view' : 'Full-screen view'}
          >
            {sizeMode === 'fullscreen' ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Minimize</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Full screen</span>
              </>
            )}
          </button>
          {resolvedUrl && (
            <button
              type="button"
              onClick={handleDownload}
              className="h-8 px-2.5 sm:px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12px] font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Download</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-secondary)] shrink-0"
            aria-label="Close preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-auto p-3 sm:p-6 bg-[var(--bg-canvas)] flex flex-col items-center justify-center min-h-[240px]">
          {isImage && (
            <img
              src={resolvedUrl}
              alt={displayName}
              className={`rounded-lg border border-[var(--border-subtle)] bg-white object-contain ${
                sizeMode === 'fullscreen' ? 'max-h-[calc(100vh-100px)] max-w-full' : 'max-h-[60vh] max-w-full'
              }`}
            />
          )}

          {isAudio && (
            <div className="w-full max-w-md rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-5 space-y-3">
              <div className="text-[13.5px] font-semibold text-[var(--text-primary)] truncate">
                {displayName}
              </div>
              <audio controls preload="metadata" src={resolvedUrl} className="w-full" />
              <button
                type="button"
                onClick={handleDownload}
                className="h-8 px-3 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> Download audio
              </button>
            </div>
          )}

          {isVideo && (
            <video
              controls
              playsInline
              preload="metadata"
              src={resolvedUrl}
              className={`rounded-lg bg-black ${
                sizeMode === 'fullscreen' ? 'max-h-[calc(100vh-100px)] w-full' : 'max-h-[60vh] max-w-full'
              }`}
            />
          )}

          {isPdf && (
            <div className="w-full flex flex-col gap-2 items-center">
              <iframe
                title={displayName}
                src={resolvedUrl}
                className={`w-full rounded-lg border border-[var(--border-default)] bg-white ${
                  sizeMode === 'fullscreen' ? 'h-[calc(100vh-115px)]' : 'h-[60vh]'
                }`}
              />
              <p className="text-[11.5px] text-[var(--text-muted)] text-center">
                If your mobile browser doesn&apos;t display the PDF inline, tap <strong>Download</strong> above to open it directly.
              </p>
            </div>
          )}

          {isMarkdown && decodedText !== null && (
            <div className="w-full max-w-3xl max-h-[68vh] overflow-auto rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-4 sm:p-5">
              <MarkdownRenderer content={decodedText} />
            </div>
          )}

          {isCsv && csvRows && csvRows.length > 0 && (
            <div className="w-full max-h-[68vh] overflow-auto rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)]">
              <table className="w-full text-[12px] border-collapse">
                <thead className="bg-[var(--bg-subtle)] sticky top-0">
                  <tr>
                    {csvRows[0].map((h, i) => (
                      <th
                        key={i}
                        className="px-3 py-2 text-left font-semibold text-[var(--text-secondary)] border-b border-[var(--border-default)] whitespace-nowrap"
                      >
                        {h || `Col ${i + 1}`}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {csvRows.slice(1).map((r, ri) => (
                    <tr key={ri}>
                      {csvRows[0].map((_, ci) => (
                        <td
                          key={ci}
                          className="px-3 py-1.5 text-[var(--text-primary)] whitespace-nowrap max-w-[220px] truncate"
                        >
                          {r[ci] ?? ''}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {isText && decodedText !== null && (
            <pre className="w-full max-h-[68vh] overflow-auto rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-4 font-mono text-[12px] text-[var(--text-primary)] whitespace-pre-wrap break-words">
              {decodedText}
            </pre>
          )}

          {!isImage &&
            !isAudio &&
            !isVideo &&
            !isPdf &&
            decodedText === null && (
              <div className="text-center space-y-3 max-w-sm px-2">
                {loadState === 'loading' || loadState === 'downloading' ? (
                  <Loader2 className="w-10 h-10 mx-auto text-[var(--accent)] animate-spin" />
                ) : loadState === 'auth_needed' || loadState === 'offline' ? (
                  <CloudDownload className="w-12 h-12 mx-auto text-[var(--accent)]" />
                ) : isOfficeDoc ? (
                  <FileSpreadsheet className="w-12 h-12 mx-auto text-[var(--accent)]" />
                ) : (
                  <FileText className="w-12 h-12 mx-auto text-[var(--text-faint)]" />
                )}
                <div className="text-[14.5px] font-semibold text-[var(--text-primary)]">
                  {loadState === 'downloading'
                    ? 'Downloading from Google Drive…'
                    : loadState === 'loading'
                      ? 'Loading attachment…'
                      : loadState === 'auth_needed'
                        ? 'Download this file from Google Drive'
                        : loadState === 'offline'
                          ? 'File stored in Google Drive (offline)'
                          : loadState === 'missing'
                            ? 'File not available on this device'
                            : loadState === 'error'
                              ? 'Could not load attachment'
                              : isOfficeDoc
                                ? 'Office document ready to download'
                                : 'Preview not available for this file type'}
                </div>
                <p className="text-[13px] text-[var(--text-muted)]">
                  {resolvedUrl
                    ? `${displayName} (${inferredMime || 'unknown type'}) — ${
                        isOfficeDoc
                          ? 'download it to open in Word, Excel, PowerPoint, LibreOffice, or your device viewer.'
                          : 'tap Download below to open this file on your device.'
                      }`
                    : loadError ||
                      (loadState === 'loading' || loadState === 'downloading'
                        ? `Fetching ${displayName}…`
                        : 'Only file metadata is stored on this device.')}
                </p>
                {!resolvedUrl && (loadState === 'auth_needed' || loadState === 'error' || loadState === 'offline') && hasDriveRef && (
                  <button
                    type="button"
                    onClick={() => void loadAttachment(true)}
                    className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-semibold inline-flex items-center gap-2"
                  >
                    <CloudDownload className="w-4 h-4" />
                    {loadState === 'auth_needed' ? 'Sign in & download from Drive' : 'Retry download from Drive'}
                  </button>
                )}
                {resolvedUrl && (
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-semibold inline-flex items-center gap-2"
                  >
                    <Download className="w-4 h-4" /> Download file
                  </button>
                )}
              </div>
            )}
        </div>
      </div>
    </div>
  );
}
