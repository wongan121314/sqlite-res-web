/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const APP_NAME = 'Fieldbase';
export const APP_VERSION = '3.19';
export const DEVELOPER_NAME = 'Wongani Wosman';
export const DEVELOPER_EMAIL = 'wongan121314@gmail.com';

export interface WhatsNewItem {
  title: string;
  description: string;
}

export const WHATS_NEW_ITEMS: WhatsNewItem[] = [
  {
    title: 'Global Quick-Jump (Ctrl+K) & Due-Date Reminders',
    description:
      'Press Ctrl+K / Cmd+K to jump straight to any library, record, chart, AI summary, or Settings tab, and monitor overdue or upcoming dates in the sidebar Reminders bell.',
  },
  {
    title: 'Bulk Edit in Table & Gallery Views',
    description:
      'Select multiple rows and update any editable field (Status, Priority, Date, Boolean, Number, Text, and more) in one click.',
  },
  {
    title: 'Schema Map in Settings',
    description:
      'Inspect an interactive visual map of how your libraries connect via Relation, Lookup, Rollup, and Subform fields.',
  },
  {
    title: 'Shareable, Stylable & Reorderable AI Summary Cards',
    description:
      'Drag or nudge AI summary cards to reorder them, switch between Half/Full width, apply style presets and accent colors, and copy or export styled HTML reports.',
  },
  {
    title: 'Full Field & Property Knowledge in AI Assistant',
    description:
      'The AI Assistant now understands every Fieldbase field type and configuration option and can both add and edit existing fields with properties.',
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
