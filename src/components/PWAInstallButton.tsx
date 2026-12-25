/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton({
  variant = 'sidebar',
}: {
  variant?: 'sidebar' | 'compact' | 'settings';
}) {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'settings') {
      return (
        <span className="text-[12.5px] font-medium text-[var(--success)]">
          Installed on this device
        </span>
      );
    }
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  const buttonClass =
    variant === 'compact'
      ? 'h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1.5 shrink-0'
      : variant === 'settings'
      ? 'h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-semibold inline-flex items-center gap-2 shrink-0'
      : 'w-full flex items-center justify-center gap-2 px-3 py-1.5 rounded-lg border border-[var(--accent)]/35 bg-[var(--accent-soft)] text-[12px] font-semibold text-[var(--accent)] hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap';

  const label =
    variant === 'compact'
      ? 'Install'
      : isInstallable
      ? 'Install App'
      : isIOS
      ? 'Install on iPhone / iPad'
      : 'Install App';

  return (
    <>
      <button type="button" onClick={handleClick} className={buttonClass}>
        {isInstallable ? (
          <Download className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>{label}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            role="dialog"
            aria-label="Install Fieldbase"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[var(--accent)] text-white flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-[15px] font-bold text-[var(--text-primary)]">
                    Install Fieldbase
                  </h3>
                  <p className="text-[12px] text-[var(--text-muted)]">
                    Add to your home screen for full-screen offline use
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-muted)]"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-[13px] text-[var(--text-secondary)] list-decimal list-inside">
                <li>
                  Open Fieldbase in <strong>Safari</strong> on your iPhone or iPad.
                </li>
                <li>
                  Tap the{' '}
                  <span className="inline-flex items-center gap-1 font-semibold text-[var(--text-primary)]">
                    <Share className="w-3.5 h-3.5" /> Share
                  </span>{' '}
                  button in the toolbar.
                </li>
                <li>
                  Scroll down and tap <strong>Add to Home Screen</strong>, then confirm{' '}
                  <strong>Add</strong>.
                </li>
              </ol>
            ) : isAndroid ? (
              <ol className="space-y-2.5 text-[13px] text-[var(--text-secondary)] list-decimal list-inside">
                <li>
                  Open the browser menu (<strong>⋮</strong>) in the top-right corner of Chrome or
                  Edge.
                </li>
                <li>
                  Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                </li>
                <li>Confirm to launch Fieldbase like a native app.</li>
              </ol>
            ) : (
              <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                Click your browser&apos;s address bar install icon (or open the browser menu and
                choose <strong>Install Fieldbase</strong>) to add it to your desktop or dock.
              </p>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full h-9 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[13px] font-semibold text-[var(--text-primary)]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="w-full shrink-0 flex items-center justify-center gap-2 bg-amber-600 text-white px-3 py-1.5 text-[11.5px] font-medium leading-tight text-center print:hidden"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span className="truncate">Offline — changes are saved safely on this device.</span>
    </div>
  );
}
