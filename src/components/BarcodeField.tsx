/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, QrCode, ScanLine, X } from 'lucide-react';

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue: string }>>;
}

function getBarcodeDetectorCtor(): (new () => BarcodeDetectorLike) | null {
  const win = window as unknown as { BarcodeDetector?: new () => BarcodeDetectorLike };
  return typeof win.BarcodeDetector === 'function' ? win.BarcodeDetector : null;
}

/**
 * Deterministic visual 1D barcode SVG bars derived from string code.
 * Note: decorative quick-visual preview alongside exact monospace value.
 */
export function BarcodePreviewSvg({ value, compact = false }: { value: string; compact?: boolean }) {
  const bars = useMemo(() => {
    const out: number[] = [];
    const src = value || '0';
    for (let i = 0; i < src.length; i++) {
      const code = src.charCodeAt(i);
      for (let b = 0; b < 4; b++) {
        out.push(((code >> b) & 1) === 1 ? 2 : 1);
      }
    }
    return out.slice(0, 64);
  }, [value]);

  const totalUnits = bars.reduce((s, w) => s + w + 1, 0) + 4;
  const h = compact ? 22 : 44;

  let x = 2;
  return (
    <svg
      viewBox={`0 0 ${totalUnits} ${h}`}
      className={compact ? 'h-5 w-auto max-w-[96px]' : 'h-11 w-full max-w-[260px]'}
      aria-label={`Barcode ${value}`}
    >
      <rect x="0" y="0" width={totalUnits} height={h} fill="#ffffff" rx="2" />
      {bars.map((w, i) => {
        const curX = x;
        x += w + 1;
        return <rect key={i} x={curX} y={2} width={w} height={h - 4} fill="#101828" />;
      })}
    </svg>
  );
}

export function BarcodeFieldInput({
  value,
  disabled,
  placeholder,
  onChange,
}: {
  value: string;
  disabled?: boolean;
  placeholder?: string;
  onChange: (next: string) => void;
}) {
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopScan = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanning(false);
  };

  useEffect(() => {
    return () => stopScan();
  }, []);

  const startScan = async () => {
    setScanError(null);
    const Detector = getBarcodeDetectorCtor();
    if (!Detector) {
      setScanError(
        'Live barcode scanning is not supported in this browser. Enter or paste the code manually (or use Chrome/Edge on Android/desktop).'
      );
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanError('Camera access is unavailable in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setScanning(true);
      const detector = new Detector();

      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
        const loop = async () => {
          if (!videoRef.current || !streamRef.current) return;
          try {
            if (videoRef.current.readyState >= 2) {
              const found = await detector.detect(videoRef.current);
              if (found.length > 0 && found[0].rawValue) {
                onChange(found[0].rawValue);
                stopScan();
                return;
              }
            }
          } catch {
            // ignore transient frame errors
          }
          rafRef.current = requestAnimationFrame(loop);
        };
        rafRef.current = requestAnimationFrame(loop);
      }, 60);
    } catch {
      setScanError('Camera permission denied or camera unavailable.');
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5">
        <div className="relative flex-1">
          <QrCode className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-faint)] pointer-events-none" />
          <input
            type="text"
            value={value}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder || 'Scan or enter barcode / QR value...'}
            className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] pl-8 pr-3 py-2 font-mono text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-faint)] outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)] disabled:opacity-60"
          />
        </div>
        {!disabled && (
          <button
            type="button"
            onClick={scanning ? stopScan : startScan}
            className="h-[38px] px-3 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] text-[12px] font-medium inline-flex items-center gap-1.5 shrink-0"
            title={scanning ? 'Stop scanning' : 'Scan with camera'}
          >
            {scanning ? <X className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
            <span className="hidden sm:inline">{scanning ? 'Stop' : 'Scan'}</span>
          </button>
        )}
      </div>

      {scanning && (
        <div className="rounded-xl overflow-hidden border border-[var(--accent)] bg-black relative">
          <video ref={videoRef} playsInline muted className="w-full max-h-52 object-cover" />
          <div className="absolute inset-x-0 bottom-2 text-center text-[11.5px] font-medium text-white bg-black/50 py-1 inline-flex items-center justify-center gap-1.5 w-full">
            <ScanLine className="w-3.5 h-3.5 animate-pulse" /> Point camera at a barcode or QR code...
          </div>
        </div>
      )}

      {scanError && (
        <p className="text-[12px] text-[var(--warning)]">{scanError}</p>
      )}

      {value.trim() && (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-white p-2.5 flex flex-col items-center gap-1">
          <BarcodePreviewSvg value={value.trim()} />
          <span className="font-mono text-[11px] text-[#334155] tracking-wider break-all">
            {value.trim()}
          </span>
        </div>
      )}
    </div>
  );
}
