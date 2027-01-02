# Fieldbase — Local-First Database, Spreadsheet, Document & Automation Workspace

**Fieldbase v6.0** is a modern, local-first web application (React, TypeScript, Vite, Tailwind CSS, Express, Firebase, Google Workspace, and Gemini AI) inspired by personal and team database platforms like Ninox, Memento, Airtable, and Notion. It runs completely in the browser as an installable Progressive Web App (PWA) with offline support and optional cloud collaboration and sync.

---

## What Fieldbase Is Used For

- **Custom Libraries & Forms**: Create unlimited libraries organized in sidebar groups with 50+ field types (text, rich notes, numbers, ranges, ratings, checklists, dates/schedules, formulas, rollups, lookups, barcode/QR, GPS, camera/audio/video attachments, full-screen signature/canvas, passwords with auto-generators, and relational links supporting **1:1**, **1:N**, and **M:N**).
- **Rich Views**: Switch effortlessly between **Table**, **Kanban** (with swimlanes, checklist progress bars, and color-coded tags), **Gallery** (2-field image/initial placeholder + title), **Split View** (list left, detail right), **Calendar** (Day/Week/Month/Year with drag-and-drop rescheduling), **Timeline / Gantt**, **Matrix Pivot**, **Feed / Activity** (for shared libraries), **Slides / Presentation** (live one-record-per-slide deck), **Charts**, and **Reports**.
- **Saved Studio Hub (Charts, Excel Workbooks & Documents)**:
  - **Excel Workspace**: Standalone multi-sheet spreadsheet with 45+ formulas, borders, conditional highlighting, drag-scroll selection, AutoFilter, sparklines, embedded charts, `.xlsx`/`.ods` import & export, **Save to Excel Space**, **Add to Doc**, and **Send to Reports**.
  - **Document Workspace**: Mobile-friendly rich document editor with headings, formatting, tables, checklists, quotes, code blocks, alignment, find & replace, word count, undo/redo, export/print, and saved documents space.
  - **@Mentions**: Type `@excel`, `@chart`, or `@doc` in Quick Jump (`Ctrl+K`), form entries, or shared library chat to link directly to saved workbooks, charts, or documents.
- **Reports, Public Sharing & Gmail Merge**:
  - Build populated report templates using `{{field}}` and linked-table `{{linked.field}}` placeholders.
  - Send personalized merge emails directly through **Gmail** (with explicit user consent and recipient confirmation dialog).
  - Share **Public Forms** (Airtable-style with QR code, approval queue, one-per-device option, and deadline auto-close), **Public Reports** (selected rows), and **Portfolio Portals** (username/password gated against chosen library fields).
- **Visual Workflows & Automations**:
  - Monospace code-line snippet canvas editor (no Start block, vertical gutter guide, collapsible control blocks, safe shunting-yard runner, light/dark mode, and mobile-first layout) plus Classic Rules.
  - Live event & schedule execution, JSON export/import, and two-way sync via Settings → Sync.
- **Collaboration & Sync**:
  - Optional **Google Drive** two-way manual sync for libraries, records, charts, workflows, Excel workbooks, and documents (stored strictly in the user's own Drive).
  - Optional **Firebase Firestore** team sharing with granular permissions (Viewer, Editor, Contributor, Custom), live team chat with voice/file attachments, and real-time updates.
- **AI Assistant**: Built-in workspace assistant powered by Gemini to query records, design libraries, generate formulas, build automations, and summarize dashboards.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons, `xlsx`
- **Backend**: Express (`server.ts`) serving Gemini API proxy routes (`/api/ai/*`)
- **Cloud & Auth**: Firebase Auth & Firestore (sharing/public links/portals), Google Drive API (`drive.file`), Gmail API (`gmail.send`)
- **Offline / Installable**: Service Worker & Web App Manifest via `vite-plugin-pwa`

---

## Getting Started

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure environment variables**:
   Copy `.env.example` to `.env` and add your `GEMINI_API_KEY` (server-side only).
3. **Run in development**:
   ```bash
   npm run dev
   ```
4. **Type-check & build for production**:
   ```bash
   npm run lint
   npm run build
   ```
5. **Start production server**:
   ```bash
   npm start
   ```

---

## Privacy & Security Highlights

- **Local-First by Default**: Libraries, records, saved Excel workbooks, documents, charts, and workflows live in your browser until you choose to sync or share.
- **Password Protection**: Library passwords and portfolio portal credentials are hashed with SHA-256 rather than stored in plain text.
- **Strict OAuth Handling**: Google Drive and Gmail access tokens are requested client-side with minimal scopes (`drive.file`, `gmail.send`) and kept strictly in memory. Destructive or email-sending actions always require explicit user confirmation.
- **Hardened Firestore Rules**: Shared libraries, public forms, public reports, and portal endpoints are protected with strict schema validation and authorization checks.

---

## Developer

Created by **Wongani Wosman** (`wongan121314@gmail.com`).
