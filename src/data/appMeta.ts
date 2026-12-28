/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const APP_NAME = 'Fieldbase';
export const APP_VERSION = '3.14';
export const DEVELOPER_NAME = 'Wongani Wosman';
export const DEVELOPER_EMAIL = 'wongan121314@gmail.com';

export interface WhatsNewItem {
  title: string;
  description: string;
}

export const WHATS_NEW_ITEMS: WhatsNewItem[] = [
  {
    title: 'AI Summary Cards & Scheduled Refreshes',
    description:
      'Create AI-generated summary cards on the Dashboard for any library and choose whether they refresh manually, whenever online, or once a day while online.',
  },
  {
    title: 'Voice, File Uploads & Library Control in AI Assistant',
    description:
      'Dictate prompts with voice-to-text, attach text or PDF files up to 1 MB, resume saved charts, and ask the assistant to create, edit, or delete libraries and groups with confirmation.',
  },
  {
    title: 'Smarter Offline Status & Pending Sync Controls',
    description:
      'Removed the intrusive offline banner in favor of a subtle gray status icon and status bar tint, added email notification toggles when sharing, and added controls to check or cancel pending Drive syncs.',
  },
  {
    title: 'Mobile Toolbar, Tile Positioning & Recording Safeguards',
    description:
      'Kept view controls on a single scrollable mobile row, centered tile dialogs on small screens, added top/bottom/left/right tile placement, and auto-saved active audio/video recordings on Save or size limit.',
  },
  {
    title: 'Flexible Install Options & Sidebar Shortcuts',
    description:
      'Added Add Library buttons to every sidebar group, password recovery warnings in library security, and an Install App modal offering both PWA installation and browser shortcuts.',
  },
];

export const ABOUT_APP_CONTEXT = [
  `App Name: ${APP_NAME} Database Manager`,
  `Version: v${APP_VERSION}`,
  `Developer: ${DEVELOPER_NAME} (${DEVELOPER_EMAIL})`,
  `Overview: ${APP_NAME} is a local-first database and library manager inspired by Ninox and Memento. Users can organize libraries in sidebar groups, design custom forms with rich field types and input tiles, switch between Table, Kanban, Gallery, Calendar, Timeline, Reports, and Charts views, build Dashboards with Charts and AI Summary cards, protect libraries with salted SHA-256 passwords, sync optionally with Google Drive, share libraries with Drive collaborators, and install the app as a PWA or shortcut.`,
  `What's New in v${APP_VERSION}:\n${WHATS_NEW_ITEMS.map((item) => `- ${item.title}: ${item.description}`).join('\n')}`,
].join('\n');
