/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type NotifPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export function getNotificationPermission(): NotifPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission as NotifPermissionState;
}

export async function requestBrowserNotificationPermission(): Promise<NotifPermissionState> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  try {
    const result = await Notification.requestPermission();
    return result as NotifPermissionState;
  } catch {
    return Notification.permission as NotifPermissionState;
  }
}

export async function dispatchWorkflowNotification(
  title: string,
  body: string
): Promise<{ delivered: 'browser' | 'in_app'; permission: NotifPermissionState }> {
  const perm = getNotificationPermission();
  if (perm === 'granted') {
    try {
      new Notification(title, {
        body,
        icon: '/pwa-192x192.png',
      });
      return { delivered: 'browser', permission: 'granted' };
    } catch {
      // Mobile browsers / restricted iframes require SW registration; fall back gracefully
      try {
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.ready;
          await reg.showNotification(title, {
            body,
            icon: '/pwa-192x192.png',
          });
          return { delivered: 'browser', permission: 'granted' };
        }
      } catch {
        // Fallback to in-app alert banner
      }
    }
  }
  return { delivered: 'in_app', permission: perm };
}
