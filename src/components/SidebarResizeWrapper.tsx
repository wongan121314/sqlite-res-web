/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';

export function SidebarResizeWrapper({
  children,
  mobileOpen,
  onCloseMobile,
}: {
  children: React.ReactNode;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('fb_sidebar_width');
      if (saved) {
        const w = parseInt(saved, 10);
        if (Number.isFinite(w) && w >= 200 && w <= 480) return w;
      }
    } catch {
      // ignore
    }
    return 256;
  });
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('fb_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem('fb_sidebar_width', String(sidebarWidth));
    } catch {
      // ignore
    }
  }, [sidebarWidth]);

  useEffect(() => {
    try {
      localStorage.setItem('fb_sidebar_collapsed', String(isCollapsed));
    } catch {
      // ignore
    }
  }, [isCollapsed]);

  useEffect(() => {
    if (!isDragging) return;
    const onMouseMove = (e: MouseEvent) => {
      const next = Math.max(200, Math.min(480, e.clientX));
      setSidebarWidth(next);
    };
    const onMouseUp = () => {
      setIsDragging(false);
      document.body.style.userSelect = '';
    };

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
    document.body.style.userSelect = 'none';

    return () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      document.body.style.userSelect = '';
    };
  }, [isDragging]);

  const toggleCollapse = () => {
    setIsCollapsed((prev) => !prev);
  };

  return (
    <div className="flex h-full shrink-0 relative">
      {/* Main Sidebar container */}
      <div
        className={`hidden lg:flex flex-col shrink-0 h-full relative transition-all duration-150 ${
          isCollapsed ? 'w-12 overflow-hidden' : ''
        }`}
        style={{ width: isCollapsed ? 48 : sidebarWidth }}
      >
        <div className="flex-1 h-full overflow-hidden relative flex flex-col">
          {isCollapsed ? (
            <div className="flex flex-col items-center py-3 px-2 bg-[var(--bg-surface)] h-full border-r border-[var(--border-default)]">
              <button
                type="button"
                onClick={toggleCollapse}
                className="p-2 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                title="Expand sidebar"
                aria-label="Expand sidebar"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex-1 h-full overflow-hidden relative flex flex-col">
              <div className="absolute top-2 right-2 z-30">
                <button
                  type="button"
                  onClick={toggleCollapse}
                  className="p-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shadow-sm"
                  title="Collapse sidebar"
                  aria-label="Collapse sidebar"
                >
                  <PanelLeftClose className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex-1 h-full overflow-hidden">{children}</div>
            </div>
          )}
        </div>
        {!isCollapsed && (
          <div
            role="separator"
            aria-label="Resize sidebar"
            onMouseDown={() => setIsDragging(true)}
            className="absolute top-0 right-0 w-1.5 h-full cursor-col-resize hover:bg-[var(--accent)]/50 active:bg-[var(--accent)] transition-colors z-30"
            title="Drag to resize sidebar"
          />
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
