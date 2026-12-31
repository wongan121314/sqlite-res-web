/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  BookOpen,
  Bug,
  Check,
  ChevronDown,
  Cloud,
  Copy,
  Database,
  HelpCircle,
  Keyboard,
  Lightbulb,
  Lock,
  Mail,
  MessageSquare,
  Play,
  Send,
  Smartphone,
  Sparkles,
  User,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import {
  APP_VERSION,
  DEVELOPER_EMAIL,
  DEVELOPER_NAME,
  WHATS_NEW_ITEMS,
} from '../data/appMeta';

const DEV_EMAIL = DEVELOPER_EMAIL;

type RequestKind = 'feedback' | 'feature' | 'bug';

const KIND_META: Record<
  RequestKind,
  { label: string; subjectPrefix: string; placeholder: string; icon: React.ReactNode }
> = {
  feedback: {
    label: 'Submit Feedback',
    subjectPrefix: '[Fieldbase Feedback]',
    placeholder: 'Share what works well or how Fieldbase can better fit your workflow...',
    icon: <MessageSquare className="w-4 h-4" />,
  },
  feature: {
    label: 'Request Update',
    subjectPrefix: '[Fieldbase Update Request]',
    placeholder: 'Describe the field type, view, sync option, or workflow update you would like...',
    icon: <Lightbulb className="w-4 h-4" />,
  },
  bug: {
    label: 'Report a Bug',
    subjectPrefix: '[Fieldbase Bug Report]',
    placeholder: 'Tell us what happened, which view or field was involved, and your device/browser...',
    icon: <Bug className="w-4 h-4" />,
  },
};

const BEGINNER_GUIDE_TOPICS = [
  {
    title: '1. Create your first Library & Fields',
    steps: [
      'Click + New Library in the left sidebar and pick a template or start from scratch.',
      'Open Design Form (Field Designer) to add fields such as Text, Number (with optional Calculator & Number Picker tiles), Year Picker, Date, Dropdown, Photos, Signature, or Link to another library.',
      'Drag fields or use indentation & width settings to lay out your form cleanly.',
    ],
  },
  {
    title: '2. Add Records, Notes & History',
    steps: [
      'Click + New Record (or press Ctrl + N) to create a new entry inside the active library.',
      'Click any record to view or edit it. Use Revision History to compare past edits and roll back in one click.',
      'Deleted records go to the Recycle Bin so you can restore them anytime before permanently removing them.',
    ],
  },
  {
    title: '3. Switch Views, Filters & Saved Views',
    steps: [
      'Explore your data in Table, Card Board, Calendar (Day, Week, Month, Year), Timeline, Matrix, and Dashboard views.',
      'Click any chart bar or slice inside Dashboard view to cross-filter every other widget automatically.',
      'Save your current filters, sorting, and column visibility as a named Saved View to jump back in one click.',
    ],
  },
  {
    title: '4. Use Excel Workspace Pro & Formulas',
    steps: [
      'Open any library or SQL query output in Excel Workspace Pro (Ctrl + Shift + E). Your field names automatically start on Row 1 while the column bar stays A, B, C...',
      'Use individual-side borders (Top, Right, Bottom, Left) with custom colors, styles, and widths (1–4px), AutoFilters, merged cells, data validation, and hover notes.',
      'Start a formula with = (like =SUM(B2:B10), =AVERAGE(C2:C8), or =SPARKLINE(B2:B8)) and drag the bottom-right fill handle to autofill.',
    ],
  },
  {
    title: '5. Charts, Reports & Sharing',
    steps: [
      'Highlight a range or Ctrl+Click multiple cells in Excel Workspace and insert a Bar, Line, Pie, or Scatter chart in the side panel or floating on the sheet.',
      'Use the X and Y dropdowns (and Swap ⇄ button) inside any chart card to change axes and add custom labels.',
      'Click Share on any chart to download SVG or PNG, copy Markdown, print, or send straight to Shared Chat or the AI Assistant.',
    ],
  },
  {
    title: '6. Backups, Offline & Sync',
    steps: [
      'Fieldbase stores data locally inside your browser so it keeps working even offline.',
      'Open Settings to export JSON/CSV/XLSX backups anytime, or optionally connect Google Drive sync.',
      'If two offline devices edit the same record, Fieldbase shows a side-by-side Conflict Resolution picker when reconnecting.',
    ],
  },
];

const SHORTCUT_ROWS = [
  ['Ctrl + B', 'Toggle the left sidebar / navigation panel'],
  ['Ctrl + N / Cmd + N', 'Open the New Record form for the active library'],
  ['Ctrl + Space / Cmd + Space', 'Open the AI Assistant & Quick Command Bar'],
  ['Ctrl + Shift + E', 'Open standalone Excel Workspace Pro'],
  ['Ctrl + Shift + A', 'Open Automations & Macros builder'],
  ['Ctrl + Shift + R', 'Generate or preview a PDF Report'],
];

export function AboutPage({ onReplayOnboarding }: { onReplayOnboarding?: () => void } = {}) {
  const [kind, setKind] = useState<RequestKind>('feedback');
  const [summary, setSummary] = useState('');
  const [details, setDetails] = useState('');
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [copiedMessage, setCopiedMessage] = useState(false);
  const [sentNotice, setSentNotice] = useState(false);
  const [openGuideIdx, setOpenGuideIdx] = useState<number | null>(0);

  const meta = KIND_META[kind];
  const fullSubject = `${meta.subjectPrefix}${summary.trim() ? ` ${summary.trim()}` : ''}`;
  const fullBody = [
    details.trim() || '(Add your details here)',
    '',
    '---',
    `App: Fieldbase Database Manager v${APP_VERSION}`,
    `Developer: ${DEVELOPER_NAME}`,
    `Device: ${typeof navigator !== 'undefined' ? navigator.userAgent : 'Unknown'}`,
    `Page: ${typeof window !== 'undefined' ? window.location.origin : ''}`,
  ].join('\n');

  const mailtoHref = `mailto:${DEV_EMAIL}?subject=${encodeURIComponent(fullSubject)}&body=${encodeURIComponent(fullBody)}`;

  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText(DEV_EMAIL);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 1800);
    } catch {
      // ignore
    }
  };

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(`To: ${DEV_EMAIL}\nSubject: ${fullSubject}\n\n${fullBody}`);
      setCopiedMessage(true);
      setTimeout(() => setCopiedMessage(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <main className="flex-1 min-h-0 overflow-y-auto bg-[var(--bg-canvas)]">
      <article className="max-w-4xl mx-auto px-4 sm:px-8 py-6 pb-24 space-y-8">
        {/* Hero */}
        <header className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center gap-5">
          <div className="w-14 h-14 rounded-2xl bg-[var(--accent)] text-white flex items-center justify-center shrink-0">
            <Database className="w-7 h-7" />
          </div>
          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-[12px] font-mono text-[var(--accent)] font-medium">
              <span>Version {APP_VERSION} · Progressive Web App</span>
              <span className="text-[var(--text-faint)]">•</span>
              <span className="font-sans text-[var(--text-secondary)]">
                Built by <strong className="font-semibold text-[var(--text-primary)]">{DEVELOPER_NAME}</strong>
              </span>
            </div>
            <h1 className="text-[24px] sm:text-[26px] font-bold tracking-tight text-[var(--text-primary)]">
              About Fieldbase
            </h1>
            <p className="text-[14px] text-[var(--text-secondary)] leading-relaxed">
              Fieldbase is a local-first database and library manager inspired by Ninox and
              Memento. Build custom libraries, structured forms, linked records, Markdown notes,
              barcodes, attachments, Kanban boards, calendars, timelines, dashboards, and charts—right
              in your browser on desktop or mobile.
            </p>
          </div>
        </header>

        {/* What's New and Improved */}
        <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[var(--accent)]" />
              <h2 className="text-[17px] font-bold text-[var(--text-primary)]">
                What&apos;s New and Improved
              </h2>
            </div>
            <span className="text-[11.5px] font-mono font-semibold px-2 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)]">
              v{APP_VERSION}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {WHATS_NEW_ITEMS.map((item) => (
              <div
                key={item.title}
                className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3.5 space-y-1"
              >
                <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                  {item.title}
                </h3>
                <p className="text-[12.5px] text-[var(--text-muted)] leading-relaxed">
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Beginner's Help & Quick Start Guide */}
        <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-[var(--accent)]" />
              <div>
                <h2 className="text-[17px] font-bold text-[var(--text-primary)]">
                  Beginner&apos;s Help &amp; Quick Start Guide
                </h2>
                <p className="text-[12.5px] text-[var(--text-muted)]">
                  New to Fieldbase? Start with these simple guides or replay the interactive tour.
                </p>
              </div>
            </div>
            {onReplayOnboarding && (
              <button
                type="button"
                onClick={onReplayOnboarding}
                className="h-9 px-3.5 rounded-lg bg-[var(--accent-soft)] hover:opacity-90 text-[var(--accent)] text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" /> Replay Walkthrough
              </button>
            )}
          </div>

          <div className="space-y-2">
            {BEGINNER_GUIDE_TOPICS.map((topic, idx) => {
              const isOpen = openGuideIdx === idx;
              return (
                <div
                  key={topic.title}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenGuideIdx(isOpen ? null : idx)}
                    className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-hover)]/60 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 text-[13.5px] font-semibold text-[var(--text-primary)]">
                      <BookOpen className="w-4 h-4 text-[var(--accent)] shrink-0" />
                      {topic.title}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-[var(--text-muted)] shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <ul className="px-4 pb-3.5 pt-1 space-y-2 border-t border-[var(--border-subtle)]">
                      {topic.steps.map((step) => (
                        <li
                          key={step}
                          className="flex items-start gap-2.5 text-[12.5px] text-[var(--text-secondary)] leading-relaxed"
                        >
                          <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0" />
                          <span>{step}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--text-primary)]">
              <Keyboard className="w-4 h-4 text-[var(--accent)]" />
              <span>Keyboard Shortcuts Cheat Sheet</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {SHORTCUT_ROWS.map(([keys, desc]) => (
                <div
                  key={keys}
                  className="flex items-center justify-between gap-2 text-[12px] py-1 px-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]"
                >
                  <span className="text-[var(--text-secondary)] truncate">{desc}</span>
                  <kbd className="font-mono text-[10.5px] font-semibold px-1.5 py-0.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-default)] text-[var(--text-primary)] shrink-0">
                    {keys}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Key highlights */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4" aria-label="Core capabilities">
          <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-4 space-y-1.5">
            <Lock className="w-5 h-5 text-[var(--accent)]" />
            <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
              Local-First &amp; Protected
            </h2>
            <p className="text-[12.5px] text-[var(--text-muted)] leading-relaxed">
              Records stay in your browser by default. Add optional password protection to any
              library using salted SHA-256 hashing.
            </p>
          </div>
          <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-4 space-y-1.5">
            <Cloud className="w-5 h-5 text-[var(--accent)]" />
            <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
              Optional Drive Sync
            </h2>
            <p className="text-[12.5px] text-[var(--text-muted)] leading-relaxed">
              Connect Google Drive in Settings only if you want automatic cross-device sync inside
              your private app-data folder.
            </p>
          </div>
          <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-4 space-y-1.5">
            <Smartphone className="w-5 h-5 text-[var(--accent)]" />
            <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
              Installable on Mobile
            </h2>
            <p className="text-[12.5px] text-[var(--text-muted)] leading-relaxed">
              Install Fieldbase to your phone or desktop home screen for full-screen access and
              offline reliability.
            </p>
            <div className="pt-1">
              <PWAInstallButton variant="compact" />
            </div>
          </div>
        </section>

        {/* Contact developer */}
        <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-[17px] font-bold text-[var(--text-primary)]">
                Developer Contact
              </h2>
              <p className="text-[13px] text-[var(--text-muted)] flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                <span>
                  Developed by <strong className="text-[var(--text-primary)]">{DEVELOPER_NAME}</strong> — questions, feedback, update requests, or bug reports go directly to the developer.
                </span>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={`mailto:${DEV_EMAIL}`}
                className="h-9 px-3.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[13px] font-mono text-[var(--accent)] inline-flex items-center gap-2"
              >
                <Mail className="w-4 h-4 shrink-0" />
                {DEV_EMAIL}
              </a>
              <button
                type="button"
                onClick={copyEmail}
                className="h-9 px-3 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12.5px] font-medium text-[var(--text-secondary)] inline-flex items-center gap-1.5"
              >
                {copiedEmail ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[var(--success)]" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Copy
                  </>
                )}
              </button>
            </div>
          </div>
        </section>

        {/* Feedback / Update Request / Bug Report Composer */}
        <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-6 space-y-5">
          <div>
            <h2 className="text-[17px] font-bold text-[var(--text-primary)]">
              Send Feedback, Request Updates, or Report a Bug
            </h2>
            <p className="text-[13px] text-[var(--text-muted)] mt-0.5">
              Choose a message type below to open a pre-filled email or copy your report to send
              manually.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {(Object.keys(KIND_META) as RequestKind[]).map((k) => {
              const active = kind === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setKind(k);
                    setSentNotice(false);
                  }}
                  className={`h-9 px-3.5 rounded-lg border text-[13px] font-medium inline-flex items-center gap-2 transition-colors ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  {KIND_META[k].icon}
                  {KIND_META[k].label}
                </button>
              );
            })}
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                Short summary
              </label>
              <input
                type="text"
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="e.g. Export selected cards with photos"
                className="w-full h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[13.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                Details
              </label>
              <textarea
                rows={4}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder={meta.placeholder}
                className="w-full p-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[13.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] resize-y"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href={mailtoHref}
              onClick={() => setSentNotice(true)}
              className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-semibold inline-flex items-center gap-2"
            >
              <Send className="w-4 h-4" />
              Open in Email App
            </a>
            <button
              type="button"
              onClick={copyMessage}
              className="h-9 px-4 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[13px] font-medium text-[var(--text-primary)] inline-flex items-center gap-2"
            >
              {copiedMessage ? (
                <>
                  <Check className="w-4 h-4 text-[var(--success)]" /> Message copied
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" /> Copy Message
                </>
              )}
            </button>
          </div>

          {sentNotice && (
            <p className="text-[12.5px] text-[var(--text-muted)]">
              Your email app should open with a pre-filled message to{' '}
              <span className="font-mono">{DEV_EMAIL}</span>. If it didn&apos;t open, click{' '}
              <strong>Copy Message</strong> and paste it into your preferred email service.
            </p>
          )}
        </section>
      </article>
    </main>
  );
}
