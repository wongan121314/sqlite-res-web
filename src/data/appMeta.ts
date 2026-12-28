/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const APP_NAME = 'Fieldbase';
export const APP_VERSION = '3.16';
export const DEVELOPER_NAME = 'Wongani Wosman';
export const DEVELOPER_EMAIL = 'wongan121314@gmail.com';

export interface WhatsNewItem {
  title: string;
  description: string;
}

export const WHATS_NEW_ITEMS: WhatsNewItem[] = [
  {
    title: 'One-Click Bulk Confirmation in AI Assistant',
    description:
      'When the AI Assistant proposes multiple data entries or workspace changes at once, confirm or cancel all pending actions together with a single click instead of approving them one by one.',
  },
  {
    title: 'Edit & Delete Shared Library Chat Messages',
    description:
      'Edit your sent team chat messages inline with an edited timestamp badge, or delete messages whenever needed—protected by updated Firestore security rules.',
  },
  {
    title: 'AI Assistant Access to Shared Library Chats',
    description:
      'The AI Assistant can now read recent conversations from your shared libraries so you can summarize team chats, extract tasks, or draft records from discussions.',
  },
  {
    title: 'Upgraded Offline-First PWA & Cloud Persistence',
    description:
      'Immediate service worker caching, non-blocking fonts, Firestore offline IndexedDB persistence, cached shared libraries & chats, and an Offline Cache Ready indicator in Install App so reloading after a phone restart works without internet.',
  },
  {
    title: 'Team Chat (Voice & Files), Date-Aware AI & Camera Toggle',
    description:
      'Includes shared library chat with voice notes (< 2 MB) and files (< 5 MB), today’s date awareness in AI tools, and Front/Rear camera selection in video fields.',
  },
];

export function getCurrentDateContextLine(now: Date = new Date()): string {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const isoDate = `${yyyy}-${mm}-${dd}`;
  const weekday = now.toLocaleDateString('en-US', { weekday: 'long' });
  const fullDate = now.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const localTime = now.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
  let timeZone = 'UTC';
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    // ignore timezone lookup issues
  }
  return `Today's date is ${weekday}, ${fullDate} (${isoDate}). Current local time: ${localTime} (${timeZone}).`;
}

export const ABOUT_APP_CONTEXT = [
  `App Name: ${APP_NAME} Database Manager`,
  `Version: v${APP_VERSION}`,
  `Developer: ${DEVELOPER_NAME} (${DEVELOPER_EMAIL})`,
  `Overview: ${APP_NAME} is a local-first database and library manager inspired by Ninox and Memento. Users can organize libraries in sidebar groups, design custom forms with rich field types, visibility and value dependencies, and input tiles, switch between Table, Kanban, Gallery, Calendar, Timeline, Reports, and Charts views, collaborate in shared libraries with live team chat, build Dashboards with Charts and AI Summary cards, protect libraries with salted SHA-256 passwords, sync optionally with Google Drive, and install the app as a PWA or shortcut.`,
  `What's New in v${APP_VERSION}:\n${WHATS_NEW_ITEMS.map((item) => `- ${item.title}: ${item.description}`).join('\n')}`,
].join('\n');
