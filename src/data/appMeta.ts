/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const APP_NAME = 'Fieldbase';
export const APP_VERSION = '6.0';
export const DEVELOPER_NAME = 'Wongani Wosman';
export const DEVELOPER_EMAIL = 'wongan121314@gmail.com';

export interface WhatsNewItem {
  title: string;
  description: string;
}

export const WHATS_NEW_ITEMS: WhatsNewItem[] = [
  {
    title: 'Fieldbase v6.0: Docs Hub, @Mentions, Swimlanes, Public Forms/Portals & Gmail Merge',
    description:
      'Removed legacy Python files for a pure web PWA. Added Document Workspace and a unified sidebar group for Charts, Excel Workbooks, and Documents with Drive sync and @excel/@chart/@doc mentions across Quick Jump, forms, and chat. Upgraded Kanban with swimlanes and checklist progress bars, Calendar with drag-and-drop rescheduling, Gallery with placeholder images/initials, Split View, Feed/Activity view for shared libraries, and live Slides presentation view. Added auto password/random generators, 1:1/1:N/M:N link relationships, draggable form tile dialogs, full-screen signature/canvas & note previews, Excel Share-to-Doc/Reports, Public Forms & Reports with QR codes, Portfolio Portals, and Gmail report merge sending.',
  },
  {
    title: 'Fieldbase v5.0: Live Visual Workflows, Cloud Sync, Debugger & Database Blocks',
    description:
      'Visual workflows now run automatically in the background on live workspace events and schedules, include Create/Update/Delete/Find Record and Sub-Flow blocks, sync to the cloud with Execution History and Version Snapshots, convert Classic Rules in one click, add Quick-Run buttons inside record forms, support JSON Import, Auth Vault API tokens, HTTP retries, Dry-Run & Step-by-Step Debugger, block validation badges, Wrap-in-If/Loop, colored sticky notes, folders/tags/favorites, canvas search & zoom, clickable notifications, Quiet Hours, action toasts, and an unsaved-changes guard.',
  },
  {
    title: 'Fieldbase v4.0: Cross-Filtering, KPI Gauges, Saved Views, History, Conflicts & Excel Pro',
    description:
      'Click any Dashboard chart bar or slice to cross-filter every other widget live, add KPI goal/target radial gauges, save full named views (filters, sort, grouping, hidden columns, column order) with quick-switch chips, browse per-record Revision History with one-click rollback, resolve offline edit conflicts side-by-side, and power up Excel Workspace with AutoFilter dropdowns, Merge Cells, Data Validation, Cell Notes, Embedded Range Charts, Sparklines, and true multi-sheet .xlsx/.ods import & export.',
  },
  {
    title: 'Matrix View, Google-Style Calendar, Excel Borders & SQL AI/Excel',
    description:
      'Analyze records with a full Matrix pivot view, switch Calendar between Day, Week, Month, and Year views, customize Excel borders, fonts, symbols, and duplicate/advanced conditional rules, use live SQL autocomplete with AI & Open in Excel tiles, jump directly to linked child forms with full Back navigation, toggle field Reminders, and navigate faster with keyboard shortcuts.',
  },
  {
    title: 'Excel Workspace Pro: Live Formula Highlighting, Resizing & Multi-Sheet',
    description:
      'Analyze records in a standalone temporary spreadsheet with drag/touch range selection, column & row resizing with auto-fit, color-coded formula reference highlighting, click-to-insert cell refs, autocomplete, fill handle, Undo/Redo, Find & Replace, Format Painter, Wrap Text, Borders, Freeze Col A, 45+ Excel functions, multi-sheet tabs, and mobile touch controls — never altering your database.',
  },
  {
    title: 'Live Owner Sync, Per-Library Sync, View Lock, Report Sizes & Workflow Dry-Run',
    description:
      'Shared library owners see collaborator edits live, manual sync spins only on the active library, Reports export in A4/A3/A5/Letter/Legal/Tabloid sizes, View Lock blocks accidental taps while scrolling, and Workflows add Dry-Run testing, Visual Flow preview, starter recipes, step trace logs, and retries.',
  },
  {
    title: 'Accordion, Wizard & Fork Layouts + OCR & Hold-to-Speak Voice',
    description:
      'Build exclusive Accordion groups, stepped Wizard forms with progress bars, and conditional Fork branches. Capture text from images with the OCR tile and switch Voice dictation between tap toggle and hold-to-speak.',
  },
  {
    title: 'Timeline, Report PDF, Chart Zoom/Pan, Unified Quick Jump & Library Info',
    description:
      'Scroll the Timeline toolbar in one horizontal row, export multi-page Report PDFs cleanly without blank bottom space, zoom and pan any chart, search libraries from one unified Quick Jump box, inspect library size via the Info button, and confirm before leaving on Back.',
  },
  {
    title: 'Advanced Automation Control Flow, REST APIs & Expressions',
    description:
      'Supercharge macros with If/Else branching, For-Each & Repeat loops, Arithmetic operators, String/Number/Date/List methods, Custom Wait delays, Weekly/Interval schedules, Inputs/Outputs, Device/Email/SMS alerts, and REST API Webhooks.',
  },
  {
    title: 'Does Not Contain Filter, List Item Direction & Recorded Prefix/Suffix',
    description:
      'Filter tables, boards, and reports with "Does not contain", order list/single/multi-select items Start-to-End, End-to-Start, Top-to-Bottom, or Bottom-to-Top, optionally toggle the calculator tile on Range fields, and record prefix/suffix directly into saved entries.',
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
