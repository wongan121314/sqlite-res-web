/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { SmilePlus, X } from 'lucide-react';

const ICON_OPTIONS: Array<{ glyph: string; name: string }> = [
  { glyph: '✅', name: 'Done' },
  { glyph: '⭐', name: 'Star' },
  { glyph: '🔥', name: 'Hot' },
  { glyph: '⚡', name: 'Fast' },
  { glyph: '📌', name: 'Pin' },
  { glyph: '📅', name: 'Calendar' },
  { glyph: '📁', name: 'Folder' },
  { glyph: '💼', name: 'Work' },
  { glyph: '📞', name: 'Phone' },
  { glyph: '✉️', name: 'Mail' },
  { glyph: '🛒', name: 'Order' },
  { glyph: '❤️', name: 'Favorite' },
  { glyph: '🛡️', name: 'Shield' },
  { glyph: '⚠️', name: 'Warning' },
  { glyph: '🔧', name: 'Fix' },
  { glyph: '🌐', name: 'Web' },
  { glyph: '🔒', name: 'Locked' },
  { glyph: '⏱️', name: 'Time' },
  { glyph: '🏷️', name: 'Tag' },
  { glyph: '💰', name: 'Money' },
  { glyph: '🏠', name: 'Home' },
  { glyph: '🚚', name: 'Delivery' },
  { glyph: '👤', name: 'Person' },
  { glyph: '📊', name: 'Chart' },
  { glyph: '🚩', name: 'Flag' },
  { glyph: '🎯', name: 'Goal' },
  { glyph: '🏆', name: 'Award' },
  { glyph: '🔖', name: 'Bookmark' },
  { glyph: '💡', name: 'Idea' },
  { glyph: '🎵', name: 'Music' },
  { glyph: '📷', name: 'Photo' },
  { glyph: '🎙️', name: 'Audio' },
  { glyph: '🔗', name: 'Link' },
  { glyph: '✈️', name: 'Travel' },
  { glyph: '🌿', name: 'Nature' },
  { glyph: '✨', name: 'Highlight' },
];

export function IconTilePicker({
  onPick,
  disabled,
  size = 'md',
  title = 'Pick an icon',
  placement = 'down',
}: {
  onPick: (glyph: string) => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
  title?: string;
  placement?: 'down' | 'up';
}) {
  const [open, setOpen] = useState(false);

  const btnSize = size === 'sm' ? 'h-8 w-8' : 'h-[38px] w-[38px]';
  const posCls =
    placement === 'up'
      ? 'left-0 bottom-full mb-1.5'
      : 'right-0 top-full mt-1.5';

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        title={title}
        aria-label={title}
        className={`${btnSize} rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--accent)] flex items-center justify-center disabled:opacity-45 cursor-pointer transition-colors`}
      >
        <SmilePlus className="w-4 h-4" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40 max-sm:bg-black/45" onClick={() => setOpen(false)} />
          <div className={`absolute ${posCls} z-50 w-64 max-sm:fixed max-sm:left-1/2 max-sm:top-1/2 max-sm:-translate-x-1/2 max-sm:-translate-y-1/2 max-sm:right-auto max-sm:bottom-auto max-sm:mt-0 max-sm:mb-0 max-sm:w-[calc(100vw-24px)] max-sm:max-w-xs max-sm:max-h-[82vh] max-sm:overflow-y-auto rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] shadow-xl p-2.5 space-y-2`}>
            <div className="flex items-center justify-between px-0.5">
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                Icon tile
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-0.5 rounded text-[var(--text-muted)] hover:bg-[var(--bg-hover)] cursor-pointer"
                aria-label="Close icon picker"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-6 gap-1">
              {ICON_OPTIONS.map((item) => (
                <button
                  key={item.glyph}
                  type="button"
                  title={item.name}
                  onClick={() => {
                    onPick(item.glyph);
                    setOpen(false);
                  }}
                  className="h-9 rounded-lg hover:bg-[var(--accent-soft)] flex items-center justify-center text-[17px] transition-colors cursor-pointer"
                >
                  {item.glyph}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
