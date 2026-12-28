/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Mic,
  Video,
  Upload,
  Square,
  Trash2,
  Download,
  RefreshCw,
} from 'lucide-react';
import { loadAttachmentBlob, saveAttachmentBlobDetailed } from '../utils/persistence';
import { resolveOrDownloadAttachmentBlob } from '../utils/attachmentFetcher';

export interface MediaAsset {
  __media__: true;
  kind: 'file' | 'camera' | 'audio' | 'video';
  id?: string;
  name: string;
  mime: string;
  size: number;
  blob?: Blob | File;
  dataUrl?: string;
  truncated?: boolean;
  storageMode?: 'managed' | 'blob';
  driveFileId?: string;
  driveFileName?: string;
  driveFolderId?: string;
  sharedLibraryId?: string;
}

export function isMediaAsset(val: unknown): val is MediaAsset {
  return typeof val === 'object' && val !== null && '__media__' in val;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// Keep helper export clean without artificial 4 MB base64 cap.
function createAttachmentId(prefix = 'att'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

// Never render SVG or HTML inline for XSS safety.
const SAFE_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const SAFE_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
  'audio/webm',
  'audio/mp4',
  'audio/flac',
  'audio/aac',
  'audio/x-m4a',
]);
const SAFE_VIDEO_MIMES = new Set(['video/webm', 'video/mp4', 'video/ogg', 'video/quicktime', 'video/x-matroska']);
const DOC_EXTENSIONS = [
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.odt',
  '.ods',
  '.odp',
  '.rtf',
  '.txt',
  '.md',
  '.csv',
  '.json',
];

function inferMimeFromName(name: string, rawMime: string): string {
  const clean = normalizeMime(rawMime);
  if (clean && clean !== 'application/octet-stream') return clean;
  const lower = (name || '').toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.md')) return 'text/markdown';
  if (lower.endsWith('.csv')) return 'text/csv';
  if (lower.endsWith('.txt')) return 'text/plain';
  if (lower.endsWith('.json')) return 'application/json';
  if (lower.endsWith('.docx')) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (lower.endsWith('.doc')) return 'application/msword';
  if (lower.endsWith('.xlsx')) return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (lower.endsWith('.xls')) return 'application/vnd.ms-excel';
  if (lower.endsWith('.pptx')) return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  if (lower.endsWith('.ppt')) return 'application/vnd.ms-powerpoint';
  if (lower.endsWith('.rtf')) return 'application/rtf';
  if (lower.endsWith('.odt')) return 'application/vnd.oasis.opendocument.text';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.m4a')) return 'audio/mp4';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  return clean || 'application/octet-stream';
}

function isPreviewableOrDownloadableDoc(name: string, mime: string): boolean {
  if (mime === 'application/pdf' || mime === 'application/json' || mime.startsWith('text/')) {
    return mime !== 'text/html' && mime !== 'text/xml';
  }
  const lower = (name || '').toLowerCase();
  return DOC_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function useResolvedAssetUrl(asset: MediaAsset | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(asset?.dataUrl || null);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    if (!asset) {
      setUrl(null);
      return;
    }
    if (asset.blob instanceof Blob) {
      createdUrl = URL.createObjectURL(asset.blob);
      setUrl(createdUrl);
      return () => {
        if (createdUrl) URL.revokeObjectURL(createdUrl);
      };
    }
    if (asset.id) {
      const resolveRemoteIfNeeded = async () => {
        const localBlob = await loadAttachmentBlob(asset.id!).catch(() => null);
        if (!active) return;
        if (localBlob) {
          createdUrl = URL.createObjectURL(localBlob);
          setUrl(createdUrl);
          return;
        }
        if (asset.sharedLibraryId || asset.driveFileId) {
          const remoteRes = await resolveOrDownloadAttachmentBlob(asset, { interactiveAuth: false });
          if (!active) return;
          if (remoteRes.ok) {
            createdUrl = URL.createObjectURL(remoteRes.blob);
            setUrl(createdUrl);
            return;
          }
        }
        setUrl(asset.dataUrl || null);
      };
      void resolveRemoteIfNeeded();
      return () => {
        active = false;
        if (createdUrl) URL.revokeObjectURL(createdUrl);
      };
    }
    setUrl(asset.dataUrl || null);
  }, [asset, asset?.id, asset?.blob, asset?.dataUrl, asset?.sharedLibraryId, asset?.driveFileId]);

  return url;
}

async function persistMediaBlob(
  kind: MediaAsset['kind'],
  name: string,
  mime: string,
  blob: Blob | File
): Promise<{ asset?: MediaAsset; error?: string }> {
  const id = createAttachmentId(kind);
  const res = await saveAttachmentBlobDetailed(id, blob);
  if (!res.ok) {
    return {
      error: res.error || 'Could not save attachment to local IndexedDB storage.',
    };
  }
  return {
    asset: {
      __media__: true,
      kind,
      id,
      name,
      mime,
      size: blob.size,
      blob,
    },
  };
}

function normalizeMime(rawMime: string): string {
  return (rawMime || 'application/octet-stream').split(';')[0].trim().toLowerCase();
}

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function MediaPreviewInline({ asset }: { asset: MediaAsset }) {
  const mime = normalizeMime(asset.mime);
  const resolvedUrl = useResolvedAssetUrl(asset);
  if (resolvedUrl && SAFE_IMAGE_MIMES.has(mime)) {
    return (
      <img
        src={resolvedUrl}
        alt={asset.name}
        className="max-w-[200px] max-h-[140px] rounded border border-[#e1ded7] object-cover bg-white"
      />
    );
  }
  if (resolvedUrl && SAFE_AUDIO_MIMES.has(mime)) {
    return <audio controls preload="metadata" src={resolvedUrl} className="w-full max-w-[260px]" />;
  }
  if (resolvedUrl && SAFE_VIDEO_MIMES.has(mime)) {
    return (
      <video
        controls
        playsInline
        preload="metadata"
        src={resolvedUrl}
        className="max-w-full sm:max-w-[260px] max-h-[180px] rounded border border-[#e1ded7]"
      />
    );
  }
  return null;
}

interface MediaFieldProps {
  value: MediaAsset | null;
  onChange: (next: MediaAsset | null) => void;
  disabled?: boolean;
  allowedMimeTypes?: string[];
  allowedExtensions?: string[];
  maxFileSizeMb?: number;
  multiple?: boolean;
  defaultFacingMode?: 'default' | 'environment' | 'user';
  onRegisterActiveRecorder?: (stopAndSave: (() => Promise<MediaAsset | null>) | null) => void;
}

export function checkFileSizeLimit(sizeBytes: number, maxFileSizeMb?: number): string | null {
  if (!maxFileSizeMb || !Number.isFinite(maxFileSizeMb) || maxFileSizeMb <= 0) return null;
  const maxBytes = maxFileSizeMb * 1024 * 1024;
  if (sizeBytes > maxBytes) {
    return `File size (${formatBytes(sizeBytes)}) exceeds the maximum limit of ${maxFileSizeMb} MB.`;
  }
  return null;
}

function buildAcceptString(
  fallback: string,
  allowedMimeTypes?: string[],
  allowedExtensions?: string[]
): string {
  const parts: string[] = [];
  (allowedMimeTypes || []).forEach((m) => {
    const clean = m.trim().toLowerCase();
    if (clean) parts.push(clean);
  });
  (allowedExtensions || []).forEach((e) => {
    const clean = e.trim().toLowerCase();
    if (clean) parts.push(clean.startsWith('.') ? clean : `.${clean}`);
  });
  return parts.length > 0 ? Array.from(new Set(parts)).join(',') : fallback;
}

export function FilePickerField({
  value,
  onChange,
  disabled,
  allowedMimeTypes,
  allowedExtensions,
  maxFileSizeMb,
  multiple,
}: MediaFieldProps) {
  const [error, setError] = useState<string | null>(null);
  const acceptAttr = buildAcceptString('', allowedMimeTypes, allowedExtensions);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const sizeErr = checkFileSizeLimit(file.size, maxFileSizeMb);
    if (sizeErr) {
      setError(sizeErr);
      e.target.value = '';
      return;
    }
    const mime = inferMimeFromName(file.name, file.type);
    const safeMime =
      SAFE_IMAGE_MIMES.has(mime) ||
      SAFE_AUDIO_MIMES.has(mime) ||
      SAFE_VIDEO_MIMES.has(mime) ||
      isPreviewableOrDownloadableDoc(file.name, mime)
        ? mime
        : mime || 'application/octet-stream';
    const { asset, error: saveErr } = await persistMediaBlob('file', file.name, safeMime, file);
    if (saveErr || !asset) {
      setError(saveErr || 'Could not save file to local storage.');
      e.target.value = '';
      return;
    }
    onChange(asset);
    e.target.value = '';
  };

  return (
    <div className="space-y-2 border border-[#e1ded7] rounded p-2.5 bg-[#fcfbf9]">
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#cbc6bc] bg-white hover:bg-[#f0eee8] text-xs font-medium cursor-pointer">
          <Upload className="w-3.5 h-3.5" />
          Choose File
          <input
            type="file"
            accept={acceptAttr || undefined}
            multiple={Boolean(multiple)}
            onChange={handleFile}
            disabled={disabled}
            className="sr-only"
          />
        </label>
        {acceptAttr && (
          <span className="text-[10.5px] font-mono text-[#5b6270]">Accept: {acceptAttr}</span>
        )}
        {maxFileSizeMb && maxFileSizeMb > 0 && (
          <span className="text-[10.5px] font-mono text-[#5b6270]">Max: {maxFileSizeMb} MB</span>
        )}
      </div>
      {error && <p className="text-[11px] text-[#9e2f2f]">{error}</p>}
      {value && <SelectedAssetCard asset={value} onClear={() => onChange(null)} disabled={disabled} />}
    </div>
  );
}

export function CameraCaptureField({
  value,
  onChange,
  disabled,
  allowedMimeTypes,
  allowedExtensions,
  maxFileSizeMb,
}: MediaFieldProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [live, setLive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cameraAccept = buildAcceptString(
    'image/png,image/jpeg,image/gif,image/webp',
    allowedMimeTypes,
    allowedExtensions
  );

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setLive(false);
  };

  useEffect(() => stopStream, []);

  const startCamera = async () => {
    setError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError('Live camera API unavailable in this browser. Use Upload / Snap Photo instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setLive(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 20);
    } catch {
      setError('Camera permission denied or no camera detected. Use the photo picker fallback below.');
    }
  };

  const takeSnapshot = () => {
    const vid = videoRef.current;
    if (!vid) return;
    const width = vid.videoWidth || 640;
    const height = vid.videoHeight || 480;
    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          setError('Could not capture photo.');
          return;
        }
        const sizeErr = checkFileSizeLimit(blob.size, maxFileSizeMb);
        if (sizeErr) {
          setError(sizeErr);
          return;
        }
        const { asset, error: saveErr } = await persistMediaBlob(
          'camera',
          `snapshot_${Date.now()}.jpg`,
          'image/jpeg',
          blob
        );
        if (saveErr || !asset) {
          setError(saveErr || 'Could not save photo to local storage.');
          return;
        }
        onChange(asset);
        stopStream();
      },
      'image/jpeg',
      0.85
    );
  };

  const handleFallback = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const sizeErr = checkFileSizeLimit(file.size, maxFileSizeMb);
    if (sizeErr) {
      setError(sizeErr);
      e.target.value = '';
      return;
    }
    const mime = normalizeMime(file.type);
    if (!SAFE_IMAGE_MIMES.has(mime)) {
      setError('Choose a PNG, JPEG, GIF, or WEBP image.');
      e.target.value = '';
      return;
    }
    const { asset, error: saveErr } = await persistMediaBlob('camera', file.name, mime, file);
    if (saveErr || !asset) {
      setError(saveErr || 'Could not save image to local storage.');
      e.target.value = '';
      return;
    }
    onChange(asset);
    e.target.value = '';
  };

  return (
    <div className="space-y-2 border border-[#e1ded7] rounded p-2.5 bg-[#fcfbf9]">
      <div className="flex flex-wrap items-center gap-2">
        {!live ? (
          <button
            type="button"
            disabled={disabled}
            onClick={startCamera}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#2c4c86] hover:bg-[#223c6c] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            <Camera className="w-3.5 h-3.5" />
            Open Camera
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={takeSnapshot}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#1d6b66] hover:bg-[#165450] text-white text-xs font-medium cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              Take Photo
            </button>
            <button
              type="button"
              onClick={stopStream}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#cbc6bc] bg-white hover:bg-[#f0eee8] text-xs font-medium cursor-pointer"
            >
              Close Camera
            </button>
          </>
        )}
        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#cbc6bc] bg-white hover:bg-[#f0eee8] text-xs font-medium cursor-pointer">
          <Upload className="w-3.5 h-3.5" />
          Upload / Snap
          <input
            type="file"
            accept={cameraAccept}
            capture="environment"
            onChange={handleFallback}
            disabled={disabled}
            className="sr-only"
          />
        </label>
      </div>

      {live && (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="w-full max-w-[360px] rounded border border-[#cbc6bc] bg-black"
        />
      )}
      {error && <p className="text-[11px] text-[#9e2f2f]">{error}</p>}
      {value && <SelectedAssetCard asset={value} onClear={() => onChange(null)} disabled={disabled} />}
    </div>
  );
}

function getRecordingBarColorClass(ratio: number): string {
  if (ratio < 0.5) return 'bg-emerald-500';
  if (ratio < 0.75) return 'bg-lime-500';
  if (ratio < 0.9) return 'bg-amber-500';
  return 'bg-red-500';
}

function RecordingSizeBar({
  recordedBytes,
  maxBytes,
  maxMb,
}: {
  recordedBytes: number;
  maxBytes: number;
  maxMb: number;
}) {
  const ratio = maxBytes > 0 ? Math.min(1, recordedBytes / maxBytes) : 0;
  const pct = Math.max(2, Math.round(ratio * 100));
  const barColor = getRecordingBarColorClass(ratio);

  return (
    <div className="space-y-1 pt-0.5">
      <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono text-[#5b6270]">
        <span className="inline-flex items-center gap-1.5 font-sans font-medium text-[#1f2937]">
          <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse shrink-0" />
          Recording size
        </span>
        <span>
          {formatBytes(recordedBytes)} / {maxMb} MB ({Math.round(ratio * 100)}%)
        </span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-[#e5e7eb] overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-200 ${barColor}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function AudioRecorderField({
  value,
  onChange,
  disabled,
  allowedMimeTypes,
  allowedExtensions,
  maxFileSizeMb,
  onRegisterActiveRecorder,
}: MediaFieldProps) {
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const stopResolveRef = useRef<((asset: MediaAsset | null) => void) | null>(null);
  const autoStoppedRef = useRef(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [recording, setRecording] = useState(false);
  const audioAccept = buildAcceptString('audio/*', allowedMimeTypes, allowedExtensions);
  const [elapsed, setElapsed] = useState(0);
  const [recordedBytes, setRecordedBytes] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const effectiveMaxMb =
    maxFileSizeMb && Number.isFinite(maxFileSizeMb) && maxFileSizeMb > 0 ? maxFileSizeMb : 50;
  const maxBytes = effectiveMaxMb * 1024 * 1024;

  const cleanup = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
    setRecording(false);
    setRecordedBytes(0);
  };

  useEffect(() => cleanup, []);

  const stopAndSave = (): Promise<MediaAsset | null> => {
    const rec = recorderRef.current;
    if (!rec || rec.state === 'inactive') {
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      stopResolveRef.current = resolve;
      try {
        rec.stop();
      } catch {
        stopResolveRef.current = null;
        resolve(null);
      }
    });
  };

  useEffect(() => {
    if (!onRegisterActiveRecorder) return;
    if (recording) {
      onRegisterActiveRecorder(stopAndSave);
      return () => onRegisterActiveRecorder(null);
    }
    onRegisterActiveRecorder(null);
    return undefined;
  }, [recording, onRegisterActiveRecorder]);

  const startRecording = async () => {
    setError(null);
    setNotice(null);
    autoStoppedRef.current = false;
    if (!navigator.mediaDevices || typeof MediaRecorder === 'undefined') {
      setError('Audio recording API unavailable. Use Upload Audio instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      let accumulatedBytes = 0;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/ogg')
          ? 'audio/ogg'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
          accumulatedBytes += ev.data.size;
          setRecordedBytes(accumulatedBytes);
          if (accumulatedBytes >= maxBytes && !autoStoppedRef.current && recorder.state !== 'inactive') {
            autoStoppedRef.current = true;
            try {
              recorder.stop();
            } catch {
              // ignore
            }
          }
        }
      };
      recorder.onstop = async () => {
        const wasAutoStopped = autoStoppedRef.current;
        const finalMime = normalizeMime(recorder.mimeType || mimeType || 'audio/webm');
        const blob = new Blob(chunksRef.current, { type: finalMime });
        if (!wasAutoStopped) {
          const sizeErr = checkFileSizeLimit(blob.size, maxFileSizeMb);
          if (sizeErr) {
            setError(sizeErr);
            const resolver = stopResolveRef.current;
            stopResolveRef.current = null;
            cleanup();
            resolver?.(null);
            return;
          }
        }
        const ext = finalMime.includes('ogg') ? 'ogg' : finalMime.includes('mp4') ? 'm4a' : 'webm';
        const { asset, error: saveErr } = await persistMediaBlob(
          'audio',
          `audio_${Date.now()}.${ext}`,
          finalMime,
          blob
        );
        if (saveErr || !asset) {
          setError(saveErr || 'Could not save audio recording to local storage.');
          const resolver = stopResolveRef.current;
          stopResolveRef.current = null;
          cleanup();
          resolver?.(null);
        } else {
          onChangeRef.current(asset);
          if (wasAutoStopped) {
            setNotice(`Maximum recording size (${effectiveMaxMb} MB) reached — stopped and saved automatically.`);
          }
          const resolver = stopResolveRef.current;
          stopResolveRef.current = null;
          cleanup();
          resolver?.(asset);
        }
      };

      recorder.start(500);
      setElapsed(0);
      setRecordedBytes(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    } catch {
      setError('Microphone permission denied or unavailable. Use the audio file picker fallback below.');
      cleanup();
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const handleFallback = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    setNotice(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const sizeErr = checkFileSizeLimit(file.size, maxFileSizeMb);
    if (sizeErr) {
      setError(sizeErr);
      e.target.value = '';
      return;
    }
    const mime = inferMimeFromName(file.name, file.type || 'audio/mpeg');
    const { asset, error: saveErr } = await persistMediaBlob('audio', file.name, mime, file);
    if (saveErr || !asset) {
      setError(saveErr || 'Could not save audio file to local storage.');
      e.target.value = '';
      return;
    }
    onChange(asset);
    e.target.value = '';
  };

  return (
    <div
      className={`space-y-2 rounded-lg border p-2.5 transition-all ${
        recording
          ? 'border-[var(--accent)] ring-2 ring-[var(--accent-soft)] bg-white'
          : 'border-[#e1ded7] bg-[#fcfbf9]'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        {!recording ? (
          <button
            type="button"
            disabled={disabled}
            onClick={startRecording}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#2c4c86] hover:bg-[#223c6c] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            <Mic className="w-3.5 h-3.5" />
            Record Audio
          </button>
        ) : (
          <button
            type="button"
            onClick={stopRecording}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#9e2f2f] hover:bg-[#822424] text-white text-xs font-medium cursor-pointer"
          >
            <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
            <Square className="w-3 h-3" />
            Stop &amp; Save ({formatTimer(elapsed)})
          </button>
        )}
        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#cbc6bc] bg-white hover:bg-[#f0eee8] text-xs font-medium cursor-pointer">
          <Upload className="w-3.5 h-3.5" />
          Upload Audio
          <input
            type="file"
            accept={audioAccept}
            capture="user"
            onChange={handleFallback}
            disabled={disabled || recording}
            className="sr-only"
          />
        </label>
        {recording && (
          <span className="ml-auto inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] text-[10.5px] font-semibold">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-pulse" />
            REC ACTIVE
          </span>
        )}
      </div>
      {recording && (
        <RecordingSizeBar recordedBytes={recordedBytes} maxBytes={maxBytes} maxMb={effectiveMaxMb} />
      )}
      {notice && <p className="text-[11px] text-[#1d6b66] font-medium">{notice}</p>}
      {error && <p className="text-[11px] text-[#9e2f2f]">{error}</p>}
      {value && <SelectedAssetCard asset={value} onClear={() => onChange(null)} disabled={disabled} />}
    </div>
  );
}

export function VideoRecorderField({
  value,
  onChange,
  disabled,
  allowedMimeTypes,
  allowedExtensions,
  maxFileSizeMb,
  defaultFacingMode = 'default',
  onRegisterActiveRecorder,
}: MediaFieldProps) {
  const previewRef = useRef<HTMLVideoElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const videoAccept = buildAcceptString('video/*', allowedMimeTypes, allowedExtensions);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const stopResolveRef = useRef<((asset: MediaAsset | null) => void) | null>(null);
  const autoStoppedRef = useRef(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [facingMode, setFacingMode] = useState<'default' | 'environment' | 'user'>(defaultFacingMode);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [recordedBytes, setRecordedBytes] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setFacingMode(defaultFacingMode || 'default');
  }, [defaultFacingMode]);

  const effectiveMaxMb =
    maxFileSizeMb && Number.isFinite(maxFileSizeMb) && maxFileSizeMb > 0 ? maxFileSizeMb : 100;
  const maxBytes = effectiveMaxMb * 1024 * 1024;

  const cleanup = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (previewRef.current) {
      previewRef.current.srcObject = null;
    }
    recorderRef.current = null;
    setRecording(false);
    setRecordedBytes(0);
  };

  useEffect(() => cleanup, []);

  const stopAndSave = (): Promise<MediaAsset | null> => {
    const rec = recorderRef.current;
    if (!rec || rec.state === 'inactive') {
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      stopResolveRef.current = resolve;
      try {
        rec.stop();
      } catch {
        stopResolveRef.current = null;
        resolve(null);
      }
    });
  };

  useEffect(() => {
    if (!onRegisterActiveRecorder) return;
    if (recording) {
      onRegisterActiveRecorder(stopAndSave);
      return () => onRegisterActiveRecorder(null);
    }
    onRegisterActiveRecorder(null);
    return undefined;
  }, [recording, onRegisterActiveRecorder]);

  const startRecording = async () => {
    setError(null);
    setNotice(null);
    autoStoppedRef.current = false;
    if (!navigator.mediaDevices || typeof MediaRecorder === 'undefined') {
      setError('Video recording API unavailable. Use Upload Video instead.');
      return;
    }
    try {
      let stream: MediaStream;
      const videoConstraint: MediaTrackConstraints | boolean =
        facingMode === 'default' ? true : { facingMode: { ideal: facingMode } };
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraint, audio: true });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      }
      streamRef.current = stream;
      chunksRef.current = [];
      let accumulatedBytes = 0;
      const mimeType = MediaRecorder.isTypeSupported('video/webm')
        ? 'video/webm'
        : MediaRecorder.isTypeSupported('video/mp4')
          ? 'video/mp4'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;

      setRecording(true);
      setElapsed(0);
      setRecordedBytes(0);
      window.setTimeout(() => {
        if (previewRef.current) {
          previewRef.current.srcObject = stream;
          previewRef.current.play().catch(() => {});
        }
      }, 20);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
          accumulatedBytes += ev.data.size;
          setRecordedBytes(accumulatedBytes);
          if (accumulatedBytes >= maxBytes && !autoStoppedRef.current && recorder.state !== 'inactive') {
            autoStoppedRef.current = true;
            try {
              recorder.stop();
            } catch {
              // ignore
            }
          }
        }
      };
      recorder.onstop = async () => {
        const wasAutoStopped = autoStoppedRef.current;
        const finalMime = normalizeMime(recorder.mimeType || mimeType || 'video/webm');
        const blob = new Blob(chunksRef.current, { type: finalMime });
        if (!wasAutoStopped) {
          const sizeErr = checkFileSizeLimit(blob.size, maxFileSizeMb);
          if (sizeErr) {
            setError(sizeErr);
            const resolver = stopResolveRef.current;
            stopResolveRef.current = null;
            cleanup();
            resolver?.(null);
            return;
          }
        }
        const ext = finalMime.includes('mp4') ? 'mp4' : 'webm';
        const { asset, error: saveErr } = await persistMediaBlob(
          'video',
          `video_${Date.now()}.${ext}`,
          finalMime,
          blob
        );
        if (saveErr || !asset) {
          setError(saveErr || 'Could not save video recording to local storage.');
          const resolver = stopResolveRef.current;
          stopResolveRef.current = null;
          cleanup();
          resolver?.(null);
        } else {
          onChangeRef.current(asset);
          if (wasAutoStopped) {
            setNotice(`Maximum recording size (${effectiveMaxMb} MB) reached — stopped and saved automatically.`);
          }
          const resolver = stopResolveRef.current;
          stopResolveRef.current = null;
          cleanup();
          resolver?.(asset);
        }
      };

      recorder.start(500);
      timerRef.current = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    } catch {
      setError('Camera/microphone permission denied or unavailable. Use the video file picker fallback below.');
      cleanup();
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const handleFallback = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    setNotice(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const sizeErr = checkFileSizeLimit(file.size, maxFileSizeMb);
    if (sizeErr) {
      setError(sizeErr);
      e.target.value = '';
      return;
    }
    const mime = inferMimeFromName(file.name, file.type || 'video/mp4');
    const { asset, error: saveErr } = await persistMediaBlob('video', file.name, mime, file);
    if (saveErr || !asset) {
      setError(saveErr || 'Could not save video file to local storage.');
      e.target.value = '';
      return;
    }
    onChange(asset);
    e.target.value = '';
  };

  return (
    <div
      className={`space-y-2 rounded-lg border p-2.5 transition-all ${
        recording
          ? 'border-[var(--accent)] ring-2 ring-[var(--accent-soft)] bg-white'
          : 'border-[#e1ded7] bg-[#fcfbf9]'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        {!recording ? (
          <button
            type="button"
            disabled={disabled}
            onClick={startRecording}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#2c4c86] hover:bg-[#223c6c] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            <Video className="w-3.5 h-3.5" />
            Record Video
          </button>
        ) : (
          <button
            type="button"
            onClick={stopRecording}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#9e2f2f] hover:bg-[#822424] text-white text-xs font-medium cursor-pointer"
          >
            <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
            <Square className="w-3 h-3" />
            Stop &amp; Save ({formatTimer(elapsed)})
          </button>
        )}
        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#cbc6bc] bg-white hover:bg-[#f0eee8] text-xs font-medium cursor-pointer">
          <Upload className="w-3.5 h-3.5" />
          Upload Video
          <input
            type="file"
            accept={videoAccept}
            capture={facingMode === 'user' ? 'user' : facingMode === 'environment' ? 'environment' : undefined}
            onChange={handleFallback}
            disabled={disabled || recording}
            className="sr-only"
          />
        </label>
        <div
          className="inline-flex items-center rounded border border-[#cbc6bc] bg-white overflow-hidden"
          role="group"
          aria-label="Select video camera facing direction"
        >
          {(
            [
              { id: 'default', label: 'Default' },
              { id: 'user', label: 'Front' },
              { id: 'environment', label: 'Rear' },
            ] as const
          ).map((opt) => {
            const active = facingMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={disabled || recording}
                onClick={() => setFacingMode(opt.id)}
                title={
                  opt.id === 'default'
                    ? 'Use default browser camera'
                    : opt.id === 'user'
                      ? 'Use front-facing (selfie) camera'
                      : 'Use rear-facing (back) camera'
                }
                className={`px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                  active
                    ? 'bg-[#2c4c86] text-white'
                    : 'text-[#475569] hover:bg-[#f0eee8]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
        {recording && (
          <span className="ml-auto inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] text-[10.5px] font-semibold">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-pulse" />
            REC ACTIVE
          </span>
        )}
      </div>
      {recording && (
        <RecordingSizeBar recordedBytes={recordedBytes} maxBytes={maxBytes} maxMb={effectiveMaxMb} />
      )}
      {recording && (
        <video
          ref={previewRef}
          autoPlay
          playsInline
          muted
          className="w-full max-w-[360px] rounded border border-[var(--accent)] bg-black"
        />
      )}
      {notice && <p className="text-[11px] text-[#1d6b66] font-medium">{notice}</p>}
      {error && <p className="text-[11px] text-[#9e2f2f]">{error}</p>}
      {value && <SelectedAssetCard asset={value} onClear={() => onChange(null)} disabled={disabled} />}
    </div>
  );
}

function SelectedAssetCard({
  asset,
  onClear,
  disabled,
}: {
  asset: MediaAsset;
  onClear: () => void;
  disabled?: boolean;
}) {
  const resolvedUrl = useResolvedAssetUrl(asset);
  return (
    <div className="pt-1.5 space-y-1.5">
      <MediaPreviewInline asset={asset} />
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5b6270]">
        <span className="font-mono truncate">
          {asset.name} · {asset.mime} · {formatBytes(asset.size)}
        </span>
        <div className="flex items-center gap-2">
          {resolvedUrl && (
            <a
              href={resolvedUrl}
              download={asset.name}
              className="inline-flex items-center gap-1 text-[#2c4c86] hover:underline"
            >
              <Download className="w-3 h-3" />
              Save
            </a>
          )}
          {!disabled && (
            <button
              type="button"
              onClick={onClear}
              className="inline-flex items-center gap-1 text-[#9e2f2f] hover:underline cursor-pointer"
            >
              {asset.kind === 'camera' ? <RefreshCw className="w-3 h-3" /> : <Trash2 className="w-3 h-3" />}
              Clear
            </button>
          )}
        </div>
      </div>
      {asset.id && (
        <p className="text-[10.5px] text-[#1d6b66]">
          Saved in local IndexedDB binary storage (no base64 expansion).
        </p>
      )}
    </div>
  );
}
