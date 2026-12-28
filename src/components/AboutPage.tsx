/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  Bug,
  Check,
  Cloud,
  Copy,
  Database,
  Lightbulb,
  Lock,
  Mail,
  MessageSquare,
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

export function AboutPage() {
  const [kind, setKind] = useState<RequestKind>('feedback');
  const [summary, setSummary] = useState('');
  const [details, setDetails] = useState('');
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [copiedMessage, setCopiedMessage] = useState(false);
  const [sentNotice, setSentNotice] = useState(false);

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
