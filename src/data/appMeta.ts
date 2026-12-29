/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const APP_NAME = 'Fieldbase';
export const APP_VERSION = '3.18';
export const DEVELOPER_NAME = 'Wongani Wosman';
export const DEVELOPER_EMAIL = 'wongan121314@gmail.com';

export interface WhatsNewItem {
  title: string;
  description: string;
}

export const WHATS_NEW_ITEMS: WhatsNewItem[] = [
  {
    title: 'Upgraded SQL Console & Resizable Output',
    description:
      'Fixed column projection (SELECT title, date), added line numbers, multi-query execution, @show tables / @table. column suggestions, editable report titles, share/export options, resizable columns, and query history.',
  },
  {
    title: 'Favorite Entries & Toggleable Sidebar',
    description:
      'Star entries in tables or the record drawer to pin them under Favorites alongside Starter Libraries, and toggle the desktop sidebar cleanly on large screens.',
  },
  {
    title: 'Recycle Bin & Group Dropdown',
    description:
      'Deleted libraries and records now move to a Recycle Bin in Settings for recovery or permanent removal, and Library Settings includes a dropdown of existing groups.',
  },
  {
    title: 'Persistent AI Assistant History & Multiline Input',
    description:
      'Conversations auto-save and reopen automatically, past chats can be resumed or deleted individually, and the composer expands up to 4 lines.',
  },
  {
    title: 'Shared Library Timestamp Crash Fix',
    description:
      'Safely normalizes cached Firestore timestamps so opening shared libraries or deleting libraries no longer triggers createdAt.toDate errors.',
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
