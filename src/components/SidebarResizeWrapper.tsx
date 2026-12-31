/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';

const COLLAPSE_STORAGE_KEY = 'fb_sidebar_collapsed';

export function SidebarResizeWrapper({
  children,
  mobileOpen,
  onCloseMobile,
}: {
  children: React.ReactNode;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(COLLAPSE_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSE_STORAGE_KEY, String(isCollapsed));
    } catch {
      // ignore storage errors
    }
  }, [isCollapsed]);

  const toggleCollapse = () => setIsCollapsed((prev) => !prev);

  useEffect(() => {
    const onToggle = () => setIsCollapsed((prev) => !prev);
    window.addEventListener('fb:toggle-sidebar', onToggle);
    return () => window.removeEventListener('fb:toggle-sidebar', onToggle);
  }, []);

  return (
    <div className="flex h-full shrink-0 relative">
      {/* Toggleable desktop sidebar container (no drag-resizing) */}
      <div
        className={`hidden lg:flex flex-col shrink-0 h-full relative transition-[width] duration-150 ${
          isCollapsed ? 'w-12 overflow-hidden' : 'w-[256px]'
        }`}
      >
        {isCollapsed ? (
          <div className="flex flex-col items-center py-3 px-2 bg-[var(--bg-surface)] h-full border-r border-[var(--border-default)]">
            <button
              type="button"
              onClick={toggleCollapse}
              className="p-2 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
              title="Show sidebar"
              aria-label="Show sidebar"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="flex-1 h-full w-full overflow-hidden relative flex flex-col">
            <button
              type="button"
              onClick={toggleCollapse}
              className="absolute top-3 right-3 z-30 p-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shadow-xs transition-colors"
              title="Hide sidebar"
              aria-label="Hide sidebar"
            >
              <PanelLeftClose className="w-3.5 h-3.5" />
            </button>
            <div className="flex-1 h-full w-full overflow-hidden">{children}</div>
          </div>
        )}
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex touch-none">
          <div
            className="fixed inset-0 bg-black/45"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-[min(280px,82vw)] max-w-full h-full shadow-2xl pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] bg-[var(--bg-surface)] touch-auto">
            {children}
          </aside>
        </div>
      )}
    </div>
  );
}
