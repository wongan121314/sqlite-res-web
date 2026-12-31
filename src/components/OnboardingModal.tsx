/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Database,
  FileSpreadsheet,
  Keyboard,
  LayoutGrid,
  Share2,
  X,
} from 'lucide-react';

export const ONBOARDING_STORAGE_KEY = 'fb_onboarding_done_v1';

interface OnboardingModalProps {
  open: boolean;
  onClose: () => void;
}

const STEPS = [
  {
    icon: Database,
    title: 'Welcome to Fieldbase',
    subtitle: 'Your local-first database, spreadsheet, and workspace manager.',
    bullets: [
      'Your data stays right inside your browser by default — fast, private, and ready offline.',
      'Organize anything into Libraries: inventory, projects, clients, notes, budgets, or field logs.',
      'You can replay this short tour anytime from the About page.',
    ],
    tip: 'Press Ctrl + Space anytime to open the AI Assistant & Quick Command Bar.',
  },
  {
    icon: BookOpen,
    title: 'Libraries, Fields & Smart Forms',
    subtitle: 'Design custom records in seconds with zero coding.',
    bullets: [
      'Click + New Library in the sidebar to start blank or pick a ready-made template.',
      'Use the Field Designer to add text, numbers (with calculator & number picker tiles), year pickers, dates, GPS, photos, signatures, links, and formulas.',
      'Click + New Record (or press Ctrl + N) to add an entry with instant validation and revision history.',
    ],
    tip: 'Accidentally deleted a record? Check the Recycle Bin to restore it anytime.',
  },
  {
    icon: LayoutGrid,
    title: 'Switch Views & Save Favorites',
    subtitle: 'Look at the same data from the angle that works best.',
    bullets: [
      'Switch between Table, Card Board, Calendar (Day/Week/Month/Year), Timeline, Matrix, and Dashboard views.',
      'Click any chart bar or slice on a Dashboard to cross-filter the other widgets live.',
      'Save named views (e.g., "Overdue", "This Week", "Active Items") so filters, sorts, and hidden columns stay ready.',
    ],
    tip: 'Use the Filter & Sort bar to narrow down records, then save the setup as a named View.',
  },
  {
    icon: FileSpreadsheet,
    title: 'Excel Workspace Pro & Shareable Charts',
    subtitle: 'Analyze safely in a temporary spreadsheet without touching your database.',
    bullets: [
      'Open any library or SQL query in Excel Workspace (Ctrl + Shift + E) — field names start neatly on Row 1.',
      'Style cells with individual-side borders (color, width, dashed/dotted/solid), conditional formatting, AutoFilters, merged banners, notes, and formulas.',
      'Select cells to insert live Bar, Line, Pie, or Scatter charts, customize X & Y axes, and share them as PNG, SVG, Markdown, Print, Chat, or AI.',
    ],
    tip: 'Import or export real multi-sheet .xlsx and .ods workbooks with formulas intact.',
  },
  {
    icon: Share2,
    title: 'Share, Back Up & Shortcuts',
    subtitle: 'Keep your work safe and move fast with keyboard shortcuts.',
    bullets: [
      'Generate printable PDF reports (Ctrl + Shift + R), export CSV/XLSX, or send selections to Shared Chat & AI.',
      'Visit Settings to export local backups, connect optional Google Drive sync, or run SQL queries.',
      'Key shortcuts: Ctrl + B (Sidebar) · Ctrl + N (New Record) · Ctrl + Shift + E (Excel) · Ctrl + Shift + A (Automations).',
    ],
    tip: 'Need more help? Open the About page for the full Beginner’s Quick Start Guide.',
  },
];

export function OnboardingModal({ open, onClose }: OnboardingModalProps) {
  const [stepIdx, setStepIdx] = useState(0);

  if (!open) return null;

  const current = STEPS[stepIdx];
  const Icon = current.icon;
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === STEPS.length - 1;

  const finish = () => {
    try {
      localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
    } catch {
      // ignore storage errors
    }
    setStepIdx(0);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[160] bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Fieldbase guided walkthrough"
    >
      <div className="w-full max-w-lg rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden flex flex-col">
        {/* Top bar */}
        <div className="px-5 pt-4 pb-3 flex items-center justify-between border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2 text-[12px] font-semibold text-[var(--accent)]">
            <Keyboard className="w-3.5 h-3.5" />
            <span>Quick Start Tour · Step {stepIdx + 1} of {STEPS.length}</span>
          </div>
          <button
            type="button"
            onClick={finish}
            className="h-7 px-2.5 rounded-md text-[12px] font-medium text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer"
          >
            Skip <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <Icon className="w-6 h-6" />
            </div>
            <div className="min-w-0 space-y-1">
              <h2 className="text-[19px] font-bold text-[var(--text-primary)] leading-snug">
                {current.title}
              </h2>
              <p className="text-[13.5px] text-[var(--text-secondary)] leading-relaxed">
                {current.subtitle}
              </p>
            </div>
          </div>

          <ul className="space-y-2.5 pl-1">
            {current.bullets.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-[13px] text-[var(--text-primary)] leading-relaxed">
                <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-[12px] text-[var(--text-muted)]">
            <strong className="text-[var(--text-primary)]">Tip:</strong> {current.tip}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            {STEPS.map((s, i) => (
              <button
                key={s.title}
                type="button"
                onClick={() => setStepIdx(i)}
                aria-label={`Go to step ${i + 1}: ${s.title}`}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  i === stepIdx ? 'w-6 bg-[var(--accent)]' : 'w-2 bg-[var(--border-default)] hover:bg-[var(--text-faint)]'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2">
            {!isFirst && (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                className="h-9 px-3 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12.5px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Back
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (isLast) finish();
                else setStepIdx((i) => Math.min(STEPS.length - 1, i + 1));
              }}
              className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              {isLast ? 'Get Started' : 'Next'}
              {!isLast && <ChevronRight className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
