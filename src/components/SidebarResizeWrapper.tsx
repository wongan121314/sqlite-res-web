/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';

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
    <div className="flex h-full w-full overflow-hidden relative">
      {/* Collapsed sidebar show button */}
      {isCollapsed && (
        <div className="hidden lg:flex flex-col items-center py-3 px-1.5 bg-[var(--bg-surface)] border-r border-[var(--border-default)] shrink-0 z-20">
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
      )}

      {/* Main Sidebar container */}
      <div
        className={`hidden lg:flex flex-col shrink-0 h-full relative transition-all duration-150 ${
          isCollapsed ? 'w-0 overflow-hidden border-none' : ''
        }`}
        style={{ width: isCollapsed ? 0 : sidebarWidth }}
      >
        <div className="flex-1 h-full overflow-hidden relative">
          {children}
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

      {/* Collapse toggle header button inside sidebar when expanded */}
      {!isCollapsed && (
        <div className="hidden lg:block absolute top-2.5 left-[calc(var(--sidebar-w,256px)-36px)] z-40 pointer-events-none">
          {/* We place a small floating collapse button inside App layout header or sidebar */}
        </div>
      )}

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
