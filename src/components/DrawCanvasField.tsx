/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Brush,
  Check,
  Circle,
  Download,
  Eraser,
  Minus,
  PaintBucket,
  Pen,
  Redo2,
  Square,
  Trash2,
  Undo2,
} from 'lucide-react';
import { MediaAsset, checkFileSizeLimit } from './MediaPickers';
import { loadAttachmentBlob, saveAttachmentBlob } from '../utils/persistence';
import { formatBytesCompact, uid } from '../types/database';

type DrawTool = 'pen' | 'brush' | 'eraser' | 'line' | 'rect' | 'circle';

const SWATCH_COLORS = [
  '#111827',
  '#475569',
  '#dc2626',
  '#ea580c',
  '#d97706',
  '#16a34a',
  '#0284c7',
  '#2563eb',
  '#7c3aed',
  '#db2777',
  '#ffffff',
];

const BG_SWATCHES = ['#ffffff', '#f8fafc', '#fef9c3', '#ecfdf5', '#eff6ff', '#1e293b'];

const CANVAS_W = 800;

interface DrawCanvasFieldProps {
  value: MediaAsset | null;
  disabled?: boolean;
  defaultBgColor?: string;
  canvasHeight?: number;
  maxFileSizeMb?: number;
  onChange: (asset: MediaAsset | null) => void;
}

export function DrawCanvasField({
  value,
  disabled,
  defaultBgColor = '#ffffff',
  canvasHeight = 280,
  maxFileSizeMb,
  onChange,
}: DrawCanvasFieldProps) {
  const safeH = Math.max(180, Math.min(600, Number(canvasHeight) || 280));
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const startPtRef = useRef<{ x: number; y: number } | null>(null);
  const snapshotRef = useRef<ImageData | null>(null);
  const undoStackRef = useRef<ImageData[]>([]);
  const redoStackRef = useRef<ImageData[]>([]);
  const saveSeqRef = useRef(0);
  const currentIdRef = useRef<string | undefined>(value?.id);
  const objectUrlRef = useRef<string | null>(null);

  const [tool, setTool] = useState<DrawTool>('pen');
  const [color, setColor] = useState('#111827');
  const [brushSize, setBrushSize] = useState(4);
  const [bgColor, setBgColor] = useState(defaultBgColor || '#ffffff');
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSavedLabel, setLastSavedLabel] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const syncHistoryFlags = () => {
    setCanUndo(undoStackRef.current.length > 0);
    setCanRedo(redoStackRef.current.length > 0);
  };

  const paintBackground = useCallback((ctx: CanvasRenderingContext2D, fillHex: string) => {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = fillHex;
    ctx.fillRect(0, 0, CANVAS_W, safeH);
    ctx.restore();
  }, [safeH]);

  const drawImageSourceOnCanvas = useCallback(
    (src: string) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const img = new Image();
      img.onload = () => {
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.clearRect(0, 0, CANVAS_W, safeH);
        paintBackground(ctx, bgColor);
        const scale = Math.min(CANVAS_W / img.width, safeH / img.height);
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.drawImage(img, (CANVAS_W - dw) / 2, (safeH - dh) / 2, dw, dh);
        ctx.restore();
      };
      img.src = src;
    },
    [bgColor, paintBackground, safeH]
  );

  // Initialize blank background or load saved asset (Blob from IndexedDB or legacy dataUrl)
  useEffect(() => {
    let cancelled = false;

    const cleanupUrl = () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };

    const init = async () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx && !value) {
          paintBackground(ctx, defaultBgColor || '#ffffff');
          undoStackRef.current = [];
          redoStackRef.current = [];
          syncHistoryFlags();
        }
      }

      if (!value) {
        cleanupUrl();
        setPreviewUrl(null);
        currentIdRef.current = undefined;
        return;
      }

      // Skip reload if we just wrote this exact asset ID ourselves
      if (value.id && value.id === currentIdRef.current && previewUrl) {
        return;
      }
      currentIdRef.current = value.id;

      let sourceUrl: string | null = null;
      if (value.blob instanceof Blob) {
        cleanupUrl();
        sourceUrl = URL.createObjectURL(value.blob);
        objectUrlRef.current = sourceUrl;
      } else if (value.id) {
        const blob = await loadAttachmentBlob(value.id);
        if (cancelled) return;
        if (blob) {
          cleanupUrl();
          sourceUrl = URL.createObjectURL(blob);
          objectUrlRef.current = sourceUrl;
        }
      }
      if (!sourceUrl && value.dataUrl) {
        sourceUrl = value.dataUrl;
      }

      if (cancelled) return;
      setPreviewUrl(sourceUrl);
      if (sourceUrl && !disabled) {
        drawImageSourceOnCanvas(sourceUrl);
      }
    };

    void init();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value?.id, value?.dataUrl, disabled]);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  const pushUndoSnapshot = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    try {
      const data = ctx.getImageData(0, 0, CANVAS_W, safeH);
      undoStackRef.current.push(data);
      if (undoStackRef.current.length > 25) {
        undoStackRef.current.shift();
      }
      redoStackRef.current = [];
      syncHistoryFlags();
    } catch {
      // ignore if canvas read blocked
    }
  };

  const commitCanvasBlob = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || disabled) return;
    const seq = ++saveSeqRef.current;
    setSaving(true);
    setSaveError(null);

    canvas.toBlob(
      async (blob) => {
        if (seq !== saveSeqRef.current) return;
        if (!blob) {
          setSaving(false);
          setSaveError('Could not export drawing.');
          return;
        }
        const sizeErr = checkFileSizeLimit(blob.size, maxFileSizeMb);
        if (sizeErr) {
          setSaving(false);
          setSaveError(sizeErr);
          return;
        }
        const id = value?.id || uid('draw');
        const name = value?.name || `drawing_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`;
        const ok = await saveAttachmentBlob(id, blob);
        if (seq !== saveSeqRef.current) return;
        setSaving(false);
        if (!ok) {
          setSaveError('Could not save drawing to local IndexedDB storage.');
          return;
        }
        currentIdRef.current = id;
        if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
        const url = URL.createObjectURL(blob);
        objectUrlRef.current = url;
        setPreviewUrl(url);
        setLastSavedLabel(`Saved (${formatBytesCompact(blob.size)})`);
        const asset: MediaAsset = {
          __media__: true,
          kind: 'camera',
          id,
          name,
          mime: 'image/png',
          size: blob.size,
          blob,
        };
        onChange(asset);
      },
      'image/png'
    );
  }, [disabled, maxFileSizeMb, onChange, value?.id, value?.name]);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * CANVAS_W,
      y: ((e.clientY - rect.top) / rect.height) * safeH,
    };
  };

  const applyStrokeStyle = (ctx: CanvasRenderingContext2D) => {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalCompositeOperation = 'source-over';
    if (tool === 'eraser') {
      ctx.strokeStyle = bgColor;
      ctx.lineWidth = Math.max(4, brushSize * 2.2);
      ctx.globalAlpha = 1;
    } else if (tool === 'brush') {
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(2, brushSize * 2);
      ctx.globalAlpha = 0.35;
    } else {
      ctx.strokeStyle = color;
      ctx.lineWidth = brushSize;
      ctx.globalAlpha = 1;
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    pushUndoSnapshot();
    const pt = getPoint(e);
    drawingRef.current = true;
    startPtRef.current = pt;

    if (tool === 'line' || tool === 'rect' || tool === 'circle') {
      snapshotRef.current = ctx.getImageData(0, 0, CANVAS_W, safeH);
    } else {
      applyStrokeStyle(ctx);
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      ctx.lineTo(pt.x + 0.01, pt.y + 0.01);
      ctx.stroke();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || disabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    e.preventDefault();
    const pt = getPoint(e);

    if ((tool === 'line' || tool === 'rect' || tool === 'circle') && snapshotRef.current && startPtRef.current) {
      ctx.putImageData(snapshotRef.current, 0, 0);
      applyStrokeStyle(ctx);
      const sx = startPtRef.current.x;
      const sy = startPtRef.current.y;
      ctx.beginPath();
      if (tool === 'line') {
        ctx.moveTo(sx, sy);
        ctx.lineTo(pt.x, pt.y);
      } else if (tool === 'rect') {
        ctx.rect(sx, sy, pt.x - sx, pt.y - sy);
      } else if (tool === 'circle') {
        const rx = Math.abs(pt.x - sx) / 2;
        const ry = Math.abs(pt.y - sy) / 2;
        const cx = (sx + pt.x) / 2;
        const cy = (sy + pt.y) / 2;
        ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
      }
      ctx.stroke();
    } else {
      applyStrokeStyle(ctx);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
    }
  };

  const handlePointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    startPtRef.current = null;
    snapshotRef.current = null;
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      ctx.globalAlpha = 1;
      ctx.closePath();
    }
    commitCanvasBlob();
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    if (!canvas || undoStackRef.current.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    redoStackRef.current.push(ctx.getImageData(0, 0, CANVAS_W, safeH));
    const prev = undoStackRef.current.pop()!;
    ctx.putImageData(prev, 0, 0);
    syncHistoryFlags();
    commitCanvasBlob();
  };

  const handleRedo = () => {
    const canvas = canvasRef.current;
    if (!canvas || redoStackRef.current.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    undoStackRef.current.push(ctx.getImageData(0, 0, CANVAS_W, safeH));
    const next = redoStackRef.current.pop()!;
    ctx.putImageData(next, 0, 0);
    syncHistoryFlags();
    commitCanvasBlob();
  };

  const handleFillBg = (hex: string) => {
    const canvas = canvasRef.current;
    if (!canvas || disabled) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    pushUndoSnapshot();
    setBgColor(hex);
    paintBackground(ctx, hex);
    commitCanvasBlob();
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas || disabled) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    pushUndoSnapshot();
    paintBackground(ctx, bgColor);
    currentIdRef.current = undefined;
    setLastSavedLabel(null);
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setPreviewUrl(null);
    onChange(null);
  };

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (disabled && previewUrl) {
      const a = document.createElement('a');
      a.href = previewUrl;
      a.download = value?.name || 'drawing.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      return;
    }
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = value?.name || 'drawing.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  };

  if (disabled) {
    return (
      <div className="space-y-2">
        {previewUrl ? (
          <div className="rounded-lg border border-[var(--border-default)] bg-white overflow-hidden">
            <img
              src={previewUrl}
              alt={value?.name || 'Drawing'}
              className="w-full h-auto max-h-[360px] object-contain"
            />
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-[var(--border-default)] p-6 text-center text-[12.5px] text-[var(--text-muted)]">
            No drawing saved.
          </div>
        )}
        {previewUrl && (
          <button
            type="button"
            onClick={handleDownload}
            className="h-8 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Download PNG
          </button>
        )}
      </div>
    );
  }

  const tools: Array<{ id: DrawTool; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'pen', label: 'Pen', Icon: Pen },
    { id: 'brush', label: 'Brush', Icon: Brush },
    { id: 'eraser', label: 'Eraser', Icon: Eraser },
    { id: 'line', label: 'Line', Icon: Minus },
    { id: 'rect', label: 'Rectangle', Icon: Square },
    { id: 'circle', label: 'Circle', Icon: Circle },
  ];

  return (
    <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] overflow-hidden">
      {/* Toolbar */}
      <div className="p-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 space-y-2">
        <div className="flex flex-wrap items-center gap-1">
          {tools.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTool(id)}
              title={label}
              aria-label={label}
              className={`h-8 px-2 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1 border transition-colors ${
                tool === id
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-white shadow-xs'
                  : 'border-transparent bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-default)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{label}</span>
            </button>
          ))}

          <div className="ml-auto flex items-center gap-1">
            <button
              type="button"
              onClick={handleUndo}
              disabled={!canUndo}
              title="Undo"
              aria-label="Undo"
              className="w-8 h-8 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-35 flex items-center justify-center"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={!canRedo}
              title="Redo"
              aria-label="Redo"
              className="w-8 h-8 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-35 flex items-center justify-center"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleDownload}
              title="Download PNG"
              aria-label="Download PNG"
              className="w-8 h-8 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleClear}
              title="Clear canvas"
              aria-label="Clear canvas"
              className="w-8 h-8 rounded-lg bg-[var(--bg-surface)] border border-[var(--danger)]/35 text-[var(--danger)] hover:bg-[var(--danger-soft)] flex items-center justify-center"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Color swatches + stroke size + bg fill */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="flex flex-wrap items-center gap-1">
            {SWATCH_COLORS.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => {
                  setColor(hex);
                  if (tool === 'eraser') setTool('pen');
                }}
                title={hex}
                aria-label={`Color ${hex}`}
                className={`w-5 h-5 rounded-full border transition-transform ${
                  color.toLowerCase() === hex.toLowerCase() && tool !== 'eraser'
                    ? 'scale-110 ring-2 ring-[var(--accent)] ring-offset-1 border-black/20'
                    : 'border-black/20 hover:scale-105'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
            <label
              title="Custom color"
              className="w-6 h-6 rounded-md overflow-hidden border border-[var(--border-default)] cursor-pointer ml-0.5 shrink-0"
            >
              <input
                type="color"
                value={color}
                onChange={(e) => {
                  setColor(e.target.value);
                  if (tool === 'eraser') setTool('pen');
                }}
                className="w-8 h-8 -m-1 cursor-pointer border-0 bg-transparent"
              />
            </label>
          </div>

          <div className="flex items-center gap-2 min-w-[140px]">
            <span className="text-[11px] font-medium text-[var(--text-muted)] whitespace-nowrap">
              Size {brushSize}px
            </span>
            <input
              type="range"
              min={1}
              max={36}
              value={brushSize}
              onChange={(e) => setBrushSize(Number(e.target.value))}
              className="w-20 sm:w-24 accent-[var(--accent)] cursor-pointer"
            />
            <span
              className="rounded-full border border-black/15 shrink-0 inline-block"
              style={{
                width: Math.max(6, Math.min(20, brushSize)),
                height: Math.max(6, Math.min(20, brushSize)),
                backgroundColor: tool === 'eraser' ? bgColor : color,
              }}
            />
          </div>

          <div className="flex items-center gap-1 ml-auto">
            <PaintBucket className="w-3.5 h-3.5 text-[var(--text-muted)] mr-0.5" />
            {BG_SWATCHES.map((hex) => (
              <button
                key={`bg-${hex}`}
                type="button"
                onClick={() => handleFillBg(hex)}
                title={`Fill background ${hex}`}
                aria-label={`Fill background ${hex}`}
                className={`w-4 h-4 rounded border ${
                  bgColor.toLowerCase() === hex.toLowerCase()
                    ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                    : 'border-black/20'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Interactive Canvas */}
      <div className="relative bg-white">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={safeH}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={handlePointerUp}
          className="w-full h-auto block touch-none cursor-crosshair select-none"
          style={{ backgroundColor: bgColor }}
        />
      </div>

      {/* Footer status */}
      <div className="px-3 py-1.5 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
        <span className="truncate font-mono">
          {value?.name || 'Ready to draw — saved automatically as PNG'}
        </span>
        <span className="shrink-0 inline-flex items-center gap-1">
          {saving ? (
            'Saving…'
          ) : saveError ? (
            <span className="text-[var(--danger)]">{saveError}</span>
          ) : lastSavedLabel ? (
            <span className="text-[var(--success)] inline-flex items-center gap-1">
              <Check className="w-3 h-3" /> {lastSavedLabel}
            </span>
          ) : value ? (
            formatBytesCompact(value.size || 0)
          ) : null}
        </span>
      </div>
    </div>
  );
}
