/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Copy,
  Download,
  ExternalLink,
  RefreshCw,
  Share,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { useOfflineReadyStatus, usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton({
  variant = 'sidebar',
}: {
  variant?: 'sidebar' | 'compact' | 'settings';
}) {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const offlineReady = useOfflineReadyStatus();
  const [showModal, setShowModal] = useState(false);
  const [activeOption, setActiveOption] = useState<'pwa' | 'shortcut'>('pwa');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [installNotice, setInstallNotice] = useState<string | null>(null);
  const [verifyingCache, setVerifyingCache] = useState(false);

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const handleOpenModal = () => {
    setInstallNotice(null);
    setActiveOption(isInstallable ? 'pwa' : 'pwa');
    setShowModal(true);
  };

  const handleVerifyOfflineCache = async () => {
    setVerifyingCache(true);
    const ready = await offlineReady.refreshCache();
    setVerifyingCache(false);
    setInstallNotice(
      ready
        ? 'Offline app shell is cached and ready for restarts without internet.'
        : 'Still finishing offline cache setup. Keep this page open online for a few seconds and try again.'
    );
  };

  const handleInstallPwa = async () => {
    setInstallNotice(null);
    if (isInstallable) {
      const accepted = await install();
      if (accepted) {
        setShowModal(false);
        return;
      }
      setInstallNotice('Install prompt was dismissed. You can try again or use a shortcut below.');
    }
  };

  const handleDownloadShortcut = () => {
    const content = `[InternetShortcut]\nURL=${appUrl || 'https://localhost:3000'}\n`;
    const blob = new Blob([content], { type: 'application/internet-shortcut' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Fieldbase.url';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setInstallNotice('Downloaded Fieldbase.url shortcut file.');
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // ignore
    }
  };

  const buttonClass =
    variant === 'compact'
      ? 'h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1.5 shrink-0 cursor-pointer'
      : variant === 'settings'
      ? 'h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-semibold inline-flex items-center gap-2 shrink-0 cursor-pointer'
      : 'w-full flex items-center justify-center gap-2 px-3 py-1.5 rounded-lg border border-[var(--accent)]/35 bg-[var(--accent-soft)] text-[12px] font-semibold text-[var(--accent)] hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap';

  const label =
    variant === 'compact'
      ? isInstalled
        ? 'App Options'
        : 'Install'
      : 'Install App';

  return (
    <>
      <button type="button" onClick={handleOpenModal} className={buttonClass}>
        {isInstallable ? (
          <Download className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>{label}</span>
      </button>

      {showModal && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"
          onClick={() => setShowModal(false)}
        >
          <div
            role="dialog"
            aria-label="Install Fieldbase"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-5 shadow-2xl space-y-4 max-h-[88vh] overflow-y-auto"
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
                    Choose how you want to add Fieldbase to your device
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-muted)] cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Mode selector cards */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setActiveOption('pwa')}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  activeOption === 'pwa'
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-default)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--text-primary)]">
                  <Download className="w-4 h-4 text-[var(--accent)] shrink-0" />
                  <span>Install as PWA</span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-1 leading-snug">
                  Full-screen app experience with offline access.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveOption('shortcut')}
                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                  activeOption === 'shortcut'
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-default)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--text-primary)]">
                  <BookmarkPlus className="w-4 h-4 text-[var(--accent)] shrink-0" />
                  <span>Create Shortcut</span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-1 leading-snug">
                  For browsers or devices without PWA install support.
                </p>
              </button>
            </div>

            {activeOption === 'pwa' ? (
              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5 space-y-3">
                {isInstalled ? (
                  <div className="text-[12.5px] text-[var(--success)] font-medium flex items-center gap-2">
                    <Check className="w-4 h-4 shrink-0" />
                    Fieldbase is already running as an installed app on this device.
                  </div>
                ) : isInstallable ? (
                  <>
                    <p className="text-[12.5px] text-[var(--text-secondary)] leading-relaxed">
                      Your browser supports direct PWA installation. Click below to add Fieldbase to
                      your home screen or desktop app launcher.
                    </p>
                    <button
                      type="button"
                      onClick={handleInstallPwa}
                      className="w-full h-9 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      Install App Now
                    </button>
                  </>
                ) : isIOS ? (
                  <ol className="space-y-2 text-[12.5px] text-[var(--text-secondary)] list-decimal list-inside">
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
                  <ol className="space-y-2 text-[12.5px] text-[var(--text-secondary)] list-decimal list-inside">
                    <li>
                      Open the browser menu (<strong>⋮</strong>) in the top-right corner of Chrome
                      or Edge.
                    </li>
                    <li>
                      Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                    </li>
                    <li>Confirm to launch Fieldbase like a native app.</li>
                  </ol>
                ) : (
                  <p className="text-[12.5px] text-[var(--text-secondary)] leading-relaxed">
                    Look for the install icon in your browser&apos;s address bar (or open the browser
                    menu and select <strong>Install Fieldbase</strong>). If your browser does not
                    support PWA installation, switch to <strong>Create Shortcut</strong>.
                  </p>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5 space-y-3">
                <p className="text-[12.5px] text-[var(--text-secondary)] leading-relaxed">
                  Create a quick-launch shortcut on browsers or devices that don&apos;t show a native
                  PWA install prompt:
                </p>
                <ul className="space-y-1.5 text-[12px] text-[var(--text-secondary)] list-disc pl-4">
                  <li>
                    <strong>Desktop browsers:</strong> Download the shortcut file below or drag the
                    address-bar lock/URL onto your desktop.
                  </li>
                  <li>
                    <strong>Mobile browsers (Firefox, Safari, Samsung, Opera):</strong> Open the
                    browser menu and choose <strong>Add to Home screen</strong> or{' '}
                    <strong>Add shortcut</strong>.
                  </li>
                </ul>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleDownloadShortcut}
                    className="flex-1 min-w-[150px] h-9 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Download Shortcut (.url)
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[12.5px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedUrl ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[var(--success)]" />
                        Copied Link
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy Link
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Offline Cache Status */}
            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldCheck
                    className={`w-4 h-4 shrink-0 ${
                      offlineReady.status === 'ready'
                        ? 'text-[var(--success)]'
                        : 'text-[var(--accent)]'
                    }`}
                  />
                  <span className="text-[12px] font-semibold text-[var(--text-primary)] truncate">
                    {offlineReady.status === 'ready'
                      ? `Offline cache ready (${offlineReady.cacheCount} cached assets)`
                      : offlineReady.status === 'installing' || offlineReady.status === 'checking'
                        ? 'Preparing offline cache…'
                        : 'Offline app cache unavailable'}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={verifyingCache}
                  onClick={() => void handleVerifyOfflineCache()}
                  className="h-7 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${verifyingCache ? 'animate-spin' : ''}`} />
                  {verifyingCache ? 'Checking…' : 'Verify Cache'}
                </button>
              </div>
              <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                For reliable offline launches after restarting your phone, open{' '}
                <strong className="text-[var(--text-secondary)]">dbmanager.vercel.app</strong>{' '}
                directly in Chrome or Safari (not Incognito or an in-app browser) until it shows
                &ldquo;Offline cache ready&rdquo;, or install it to your Home Screen.
                {offlineReady.persistentStorage === true ? ' Persistent storage is enabled.' : ''}
              </p>
            </div>

            {installNotice && (
              <p className="text-[12px] text-[var(--text-secondary)] bg-[var(--bg-subtle)] px-3 py-2 rounded-lg">
                {installNotice}
              </p>
            )}

            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="w-full h-9 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[13px] font-semibold text-[var(--text-primary)] cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  // Offline status is shown via app icon and status bar tint instead of a top banner.
  return null;
}
