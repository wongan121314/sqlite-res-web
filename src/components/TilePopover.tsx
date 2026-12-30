/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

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
 * Responsive popover surface for field action tiles.
 * - On desktop (>=640px): anchored dropdown relative to the trigger button.
 * - On mobile (<640px): portaled to document.body and centered with flexbox
 *   so it can never clip off-screen inside drawers, scroll panes, or WebViews.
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

  if (!open) return null;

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
          onClick={(e) => e.stopPropagation()}
          className={`w-full ${mobileMaxWidthClassName} max-h-[85vh] overflow-y-auto rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-default)] shadow-2xl p-3.5 text-[12px] text-[var(--text-primary)]`}
        >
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
        onClick={(e) => e.stopPropagation()}
        className={`absolute z-50 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] shadow-xl ${desktopClassName}`}
      >
        {children}
      </div>
    </>
  );
}
