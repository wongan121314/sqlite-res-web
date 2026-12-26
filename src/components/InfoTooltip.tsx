/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { HelpCircle } from 'lucide-react';

/**
 * Compact, accessible tooltip that works on desktop hover/focus and mobile tap.
 * Keeps copy readable without cluttering compact settings panels.
 */
export function InfoTooltip({
  text,
  side = 'top',
  className = '',
}: {
  text: string;
  side?: 'top' | 'bottom' | 'left' | 'right';
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent | TouchEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('touchstart', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('touchstart', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const posClass =
    side === 'bottom'
      ? 'top-full left-1/2 -translate-x-1/2 mt-1.5'
      : side === 'left'
        ? 'right-full top-1/2 -translate-y-1/2 mr-1.5'
        : side === 'right'
          ? 'left-full top-1/2 -translate-y-1/2 ml-1.5'
          : 'bottom-full left-1/2 -translate-x-1/2 mb-1.5';

  return (
    <span
      ref={wrapRef}
      className={`relative inline-flex items-center align-middle shrink-0 ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setOpen((v) => !v);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        aria-label={text}
        className="inline-flex items-center justify-center w-4 h-4 rounded-full text-[var(--text-faint)] hover:text-[var(--accent)] focus:text-[var(--accent)] transition-colors cursor-help"
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>
      {open && (
        <span
          role="tooltip"
          className={`pointer-events-none absolute z-[90] ${posClass} w-56 max-w-[75vw] rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11.5px] font-normal normal-case tracking-normal leading-snug text-[var(--text-primary)] shadow-lg whitespace-normal text-left`}
        >
          {text}
        </span>
      )}
    </span>
  );
}
