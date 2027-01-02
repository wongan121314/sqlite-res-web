/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { GripHorizontal } from 'lucide-react';

function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', sync);
      return () => mq.removeEventListener('change', sync);
    }
    mq.addListener(sync);
    return () => mq.removeListener(sync);
  }, []);

  return isMobile;
}

/**
 * Responsive, draggable popover surface for field action tiles.
 * - Drag by the top handle bar or any border edge to reposition freely.
 * - Clamped inside the viewport so it never gets lost off-screen.
 */
export function TilePopover({
  open,
  onClose,
  desktopClassName,
  mobileMaxWidthClassName = 'max-w-sm',
  children,
}: {
  open: boolean;
  onClose: () => void;
  desktopClassName: string;
  mobileMaxWidthClassName?: string;
  children: React.ReactNode;
}) {
  const isMobile = useIsMobileViewport();
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) setOffset({ x: 0, y: 0 });
  }, [open]);

  const startDrag = (e: React.PointerEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('button,input,select,textarea,a,label')) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const onDragMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    const maxW = typeof window !== 'undefined' ? window.innerWidth * 0.45 : 360;
    const maxH = typeof window !== 'undefined' ? window.innerHeight * 0.45 : 360;
    setOffset({
      x: Math.max(-maxW, Math.min(maxW, dragRef.current.origX + dx)),
      y: Math.max(-maxH, Math.min(maxH, dragRef.current.origY + dy)),
    });
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  if (!open) return null;

  const dragHandle = (
    <div
      onPointerDown={startDrag}
      onPointerMove={onDragMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      className="flex items-center justify-center py-1 -mt-1 mb-1 cursor-grab active:cursor-grabbing select-none text-[var(--text-faint)] hover:text-[var(--text-muted)] touch-none"
      title="Drag to move dialog"
    >
      <GripHorizontal className="w-4 h-4" />
    </div>
  );

  const transformStyle: React.CSSProperties | undefined =
    offset.x !== 0 || offset.y !== 0
      ? { transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }
      : undefined;

  if (isMobile && typeof document !== 'undefined') {
    return createPortal(
      <div
        className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
      >
        <div
          ref={surfaceRef}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => {
            // Allow dragging from outer border padding
            if (e.target === surfaceRef.current) startDrag(e);
          }}
          onPointerMove={onDragMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          style={transformStyle}
          className={`w-full ${mobileMaxWidthClassName} max-h-[85vh] overflow-y-auto rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-default)] shadow-2xl p-3.5 text-[12px] text-[var(--text-primary)]`}
        >
          {dragHandle}
          {children}
        </div>
      </div>,
      document.body
    );
  }

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div
        ref={surfaceRef}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => {
          if (e.target === surfaceRef.current) startDrag(e);
        }}
        onPointerMove={onDragMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        style={transformStyle}
        className={`absolute z-50 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] shadow-xl ${desktopClassName}`}
      >
        {dragHandle}
        {children}
      </div>
    </>
  );
}
