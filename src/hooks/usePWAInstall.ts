/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);

  useEffect(() => {
    const checkStandalone = () =>
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;

    setIsInstalled(checkStandalone());

    const ua = window.navigator.userAgent.toLowerCase();
    const iosDevice = /iphone|ipad|ipod/.test(ua) || (ua.includes('mac') && 'ontouchend' in document);
    setIsIOS(iosDevice);
    setIsAndroid(/android/.test(ua));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    const mq = window.matchMedia('(display-mode: standalone)');
    const handleDisplayChange = () => setIsInstalled(checkStandalone());

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    mq.addEventListener?.('change', handleDisplayChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      mq.removeEventListener?.('change', handleDisplayChange);
    };
  }, []);

  const install = async (): Promise<boolean> => {
    if (!deferredPrompt) return false;
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isAndroid,
    install,
  };
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}

export type OfflineCacheStatus =
  | 'checking'
  | 'ready'
  | 'installing'
  | 'unsupported'
  | 'unavailable';

export interface OfflineReadyInfo {
  status: OfflineCacheStatus;
  persistentStorage: boolean | null;
  cacheCount: number;
  refreshCache: () => Promise<boolean>;
}

async function inspectOfflineCaches(): Promise<{ cacheCount: number; persistentStorage: boolean | null }> {
  let cacheCount = 0;
  let persistentStorage: boolean | null = null;
  try {
    if (typeof window !== 'undefined' && 'caches' in window) {
      const keys = await window.caches.keys();
      for (const k of keys) {
        const cache = await window.caches.open(k);
        const reqs = await cache.keys();
        cacheCount += reqs.length;
      }
    }
  } catch {
    // ignore cache inspection failures
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persisted) {
      persistentStorage = await navigator.storage.persisted();
    }
  } catch {
    // ignore
  }
  return { cacheCount, persistentStorage };
}

export function useOfflineReadyStatus(): OfflineReadyInfo {
  const [status, setStatus] = useState<OfflineCacheStatus>(() =>
    typeof window !== 'undefined' && window.__fbSwStatus ? window.__fbSwStatus : 'checking'
  );
  const [cacheCount, setCacheCount] = useState(0);
  const [persistentStorage, setPersistentStorage] = useState<boolean | null>(null);

  const probe = useCallback(async (): Promise<boolean> => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      setStatus('unsupported');
      return false;
    }
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const { cacheCount: cnt, persistentStorage: persisted } = await inspectOfflineCaches();
      setCacheCount(cnt);
      setPersistentStorage(persisted);
      if (reg?.active) {
        setStatus('ready');
        return true;
      }
      if (reg?.installing || reg?.waiting) {
        setStatus('installing');
        return false;
      }
      if (window.__fbSwStatus) {
        setStatus(window.__fbSwStatus);
        return window.__fbSwStatus === 'ready';
      }
      setStatus('installing');
      return false;
    } catch {
      setStatus('unavailable');
      return false;
    }
  }, []);

  useEffect(() => {
    void probe();

    const onSwEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ status?: OfflineCacheStatus }>).detail;
      if (detail?.status) {
        setStatus(detail.status);
      }
      void probe();
    };

    window.addEventListener('fb-sw-status', onSwEvent);
    return () => {
      window.removeEventListener('fb-sw-status', onSwEvent);
    };
  }, [probe]);

  const refreshCache = useCallback(async (): Promise<boolean> => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      setStatus('unsupported');
      return false;
    }
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.update().catch(() => {});
      } else if (window.__fbSwUpdate) {
        await window.__fbSwUpdate(false).catch(() => {});
      }
      try {
        await navigator.storage?.persist?.();
      } catch {
        // ignore
      }
      return await probe();
    } catch {
      return await probe();
    }
  }, [probe]);

  return { status, persistentStorage, cacheCount, refreshCache };
}
