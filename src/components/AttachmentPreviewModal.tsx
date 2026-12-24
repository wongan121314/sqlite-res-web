/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  Download,
  FileText,
  Maximize2,
  Minimize2,
  X,
} from 'lucide-react';
import { MediaAsset, formatBytesCompact } from '../types/database';

export function AttachmentPreviewModal({
  asset,
  fieldLabel,
  onClose,
}: {
  asset: MediaAsset;
  fieldLabel?: string;
  onClose: () => void;
}) {
  const [sizeMode, setSizeMode] = useState<'compact' | 'fullscreen'>('compact');

  const mime = (asset.mime || '').toLowerCase();
  const dataUrl = asset.dataUrl || '';
  const isImage = mime.startsWith('image/') && Boolean(dataUrl);
  const isAudio = mime.startsWith('audio/') && Boolean(dataUrl);
  const isVideo = mime.startsWith('video/') && Boolean(dataUrl);
  const isPdf = mime === 'application/pdf' && Boolean(dataUrl);
  const isText = (mime.startsWith('text/') || mime === 'application/json') && dataUrl.startsWith('data:');

  let decodedText: string | null = null;
  if (isText) {
    try {
      const b64 = dataUrl.split(',')[1];
      if (b64) decodedText = atob(b64).slice(0, 12000);
    } catch {
      decodedText = null;
    }
  }

  const handleDownload = () => {
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = asset.name || 'attachment';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const containerCls =
    sizeMode === 'fullscreen'
      ? 'w-screen h-screen rounded-none max-w-none max-h-none'
      : 'w-full max-w-2xl max-h-[82vh] rounded-2xl';

  return (
    <div
      className="fixed inset-0 z-[75] bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label={`Preview ${asset.name}`}
        onClick={(e) => e.stopPropagation()}
        className={`${containerCls} bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-2xl flex flex-col overflow-hidden transition-all`}
      >
        <div className="px-4 py-3 border-b border-[var(--border-default)] flex items-center gap-3 shrink-0">
          <div className="min-w-0 flex-1">
            <h3 className="text-[14.5px] font-bold text-[var(--text-primary)] truncate">
              {asset.name || 'Attachment'}
            </h3>
            <p className="text-[11.5px] font-mono text-[var(--text-muted)]">
              {fieldLabel ? `${fieldLabel} · ` : ''}
              {asset.mime || 'application/octet-stream'} · {formatBytesCompact(asset.size || 0)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSizeMode((m) => (m === 'compact' ? 'fullscreen' : 'compact'))}
            className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12px] font-medium text-[var(--text-secondary)] inline-flex items-center gap-1.5"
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
          {dataUrl && (
            <button
              type="button"
              onClick={handleDownload}
              className="h-8 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12px] font-semibold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Download</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-secondary)]"
            aria-label="Close preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-auto p-4 sm:p-6 bg-[var(--bg-canvas)] flex items-center justify-center min-h-[260px]">
          {isImage && (
            <img
              src={dataUrl}
              alt={asset.name}
              className={`rounded-lg border border-[var(--border-subtle)] object-contain ${
                sizeMode === 'fullscreen' ? 'max-h-[calc(100vh-110px)] max-w-full' : 'max-h-[58vh] max-w-full'
              }`}
            />
          )}
          {isAudio && (
            <div className="w-full max-w-md rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-5 space-y-3">
              <div className="text-[13.5px] font-semibold text-[var(--text-primary)] truncate">
                {asset.name}
              </div>
              <audio controls preload="metadata" src={dataUrl} className="w-full" />
            </div>
          )}
          {isVideo && (
            <video
              controls
              preload="metadata"
              src={dataUrl}
              className={`rounded-lg bg-black ${
                sizeMode === 'fullscreen' ? 'max-h-[calc(100vh-110px)] w-full' : 'max-h-[58vh] max-w-full'
              }`}
            />
          )}
          {isPdf && (
            <iframe
              title={asset.name}
              src={dataUrl}
              className={`w-full rounded-lg border border-[var(--border-default)] bg-white ${
                sizeMode === 'fullscreen' ? 'h-[calc(100vh-100px)]' : 'h-[58vh]'
              }`}
            />
          )}
          {decodedText !== null && (
            <pre className="w-full max-h-[60vh] overflow-auto rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] p-4 font-mono text-[12px] text-[var(--text-primary)] whitespace-pre-wrap">
              {decodedText}
            </pre>
          )}
          {!isImage && !isAudio && !isVideo && !isPdf && decodedText === null && (
            <div className="text-center space-y-3 max-w-sm">
              <FileText className="w-12 h-12 mx-auto text-[var(--text-faint)]" />
              <div className="text-[14.5px] font-semibold text-[var(--text-primary)]">
                Preview not available for this file type
              </div>
              <p className="text-[13px] text-[var(--text-muted)]">
                {asset.name} ({asset.mime || 'unknown type'}) cannot be previewed directly in the
                browser.
              </p>
              {dataUrl && (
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
