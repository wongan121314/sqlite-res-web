/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const APP_NAME = 'Fieldbase';
export const APP_VERSION = '3.15';
export const DEVELOPER_NAME = 'Wongani Wosman';
export const DEVELOPER_EMAIL = 'wongan121314@gmail.com';

export interface WhatsNewItem {
  title: string;
  description: string;
}

export const WHATS_NEW_ITEMS: WhatsNewItem[] = [
  {
    title: 'Shared Library Chat (Text, Voice & Files)',
    description:
      'Owners and shared members can now open Chat right from the view toolbar to exchange text messages, voice notes (under 2 MB), and file attachments (under 5 MB) in real time.',
  },
  {
    title: 'Fast Member Invites & Manual Sync Notice',
    description:
      'Enabling sharing and loading or inviting members is now instant without syncing records or files first, with a clear reminder to click Sync local changes when ready.',
  },
  {
    title: 'Date-Aware AI Assistant & Field Assist',
    description:
      'The AI Assistant, Field Assist, and Dashboard AI Summaries now know today’s exact date, weekday, local time, and timezone for accurate date reasoning.',
  },
  {
    title: 'Front & Rear Camera Selection for Video Fields',
    description:
      'Configure a default camera (Default, Front-facing, or Rear-facing) in Field Designer and switch camera direction directly inside video fields during data entry.',
  },
  {
    title: 'Value Dependencies, Text Limits & Rating Shapes',
    description:
      'Added conditional Value Dependency rules, character/word counters with red limit warnings on text fields, and customizable Rating icons such as stars, hearts, thumbs, flames, and emojis.',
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
