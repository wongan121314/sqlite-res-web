/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const APP_NAME = 'Fieldbase';
export const APP_VERSION = '3.20';
export const DEVELOPER_NAME = 'Wongani Wosman';
export const DEVELOPER_EMAIL = 'wongan121314@gmail.com';

export interface WhatsNewItem {
  title: string;
  description: string;
}

export const WHATS_NEW_ITEMS: WhatsNewItem[] = [
  {
    title: 'Workflow Automations & Macros',
    description:
      'Build Global, Library, or Field-level automations in Settings with a responsive step-by-step editor, conditions, chained actions, starter presets, execution logs, and full AI Assistant CRUD support.',
  },
  {
    title: 'Universal Validation & Date/Time Min/Max',
    description:
      'Add validation rules across all editable fields (equals, between, contains, regex, length, list matching, custom messages) plus min/max constraints for date, time, datetime, month, and week fields.',
  },
  {
    title: 'Choice Defaults, Option Icons, Layouts & Hidden Form Fields',
    description:
      'Set optional default choices, pick icons next to list/status options, switch between Horizontal or Vertical option layouts, and hide internal fields from the entry form.',
  },
  {
    title: 'Upgraded Schema Map & Expanded Templates',
    description:
      'Explore Orbit, Grid, and Grouped schema layouts with zoom, search, edge filters, SVG/JSON export, and jump-to-library, plus new library templates with optional sample records.',
  },
  {
    title: 'AI Assistant Icon Picker & Automation Control',
    description:
      'Insert icons directly inside the AI Assistant prompt box and ask the assistant to create, edit, toggle, run, or delete your workflow automations and macros.',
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
