/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Mail, Send, X } from 'lucide-react';
import { LibraryDef, RecordRow, formatCellText, isLayoutFieldType } from '../types/database';
import { ensureGmailAccessToken, sendGmailMessage } from '../services/gmailService';

interface GmailMergeModalProps {
  open: boolean;
  library: LibraryDef;
  records: RecordRow[];
  allLibraries: LibraryDef[];
  allRecords: Record<string, RecordRow[]>;
  onClose: () => void;
  onNotify?: (message: string) => void;
}

function resolveTemplate(
  template: string,
  row: RecordRow,
  library: LibraryDef,
  allLibraries: LibraryDef[],
  allRecords: Record<string, RecordRow[]>
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_match, rawToken: string) => {
    const token = rawToken.trim();
    if (token.includes('.')) {
      const [relKey, subKey] = token.split('.', 2);
      const relField = library.fields.find((f) => f.key === relKey || f.label.toLowerCase() === relKey.toLowerCase());
      if (relField?.type === 'relation' && relField.options?.targetLibraryId) {
        const targetLib = allLibraries.find((l) => l.id === relField.options?.targetLibraryId);
        const linkedId = String(row[relField.key] ?? '');
        const linkedRow = (allRecords[relField.options.targetLibraryId] || []).find((r) => r.__id === linkedId);
        if (targetLib && linkedRow) {
          const targetField = targetLib.fields.find(
            (f) => f.key === subKey || f.label.toLowerCase() === subKey.toLowerCase()
          );
          if (targetField) return formatCellText(linkedRow[targetField.key], targetField);
          return String(linkedRow[subKey] ?? '');
        }
      }
      return '';
    }
    const field = library.fields.find((f) => f.key === token || f.label.toLowerCase() === token.toLowerCase());
    if (field) return formatCellText(row[field.key], field);
    return String(row[token] ?? '');
  });
}

export function GmailMergeModal({
  open,
  library,
  records,
  allLibraries,
  allRecords,
  onClose,
  onNotify,
}: GmailMergeModalProps) {
  const emailFields = useMemo(
    () => library.fields.filter((f) => f.type === 'email' || /email|mail/i.test(f.label) || /email/i.test(f.key)),
    [library.fields]
  );

  const [emailFieldKey, setEmailFieldKey] = useState<string>(() => emailFields[0]?.key || '');
  const [manualRecipients, setManualRecipients] = useState('');
  const [subjectTpl, setSubjectTpl] = useState(`${library.name} Update`);
  const [bodyTpl, setBodyTpl] = useState(() => {
    const firstFields = library.fields
      .filter((f) => !isLayoutFieldType(f.type) && f.type !== 'password')
      .slice(0, 4);
    return `Hello,\n\nHere are the latest details:\n\n${firstFields.map((f) => `${f.label}: {{${f.key}}}`).join('\n')}\n\nBest regards,`;
  });

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [statusLog, setStatusLog] = useState<{ sent: number; failed: number; lastError?: string } | null>(null);

  const availableTokens = useMemo(() => {
    const list: string[] = [];
    for (const f of library.fields) {
      if (isLayoutFieldType(f.type) || f.type === 'password') continue;
      list.push(`{{${f.key}}}`);
      if (f.type === 'relation' && f.options?.targetLibraryId) {
        const targetLib = allLibraries.find((l) => l.id === f.options?.targetLibraryId);
        targetLib?.fields
          .filter((tf) => !isLayoutFieldType(tf.type) && tf.type !== 'password')
          .slice(0, 3)
          .forEach((tf) => list.push(`{{${f.key}.${tf.key}}}`));
      }
    }
    return list.slice(0, 16);
  }, [library.fields, allLibraries]);

  const mergeJobs = useMemo(() => {
    const jobs: Array<{ to: string; subject: string; body: string }> = [];
    const manualList = manualRecipients
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter((s) => s.includes('@'));

    if (manualList.length > 0 && records[0]) {
      for (const to of manualList) {
        jobs.push({
          to,
          subject: resolveTemplate(subjectTpl, records[0], library, allLibraries, allRecords),
          body: resolveTemplate(bodyTpl, records[0], library, allLibraries, allRecords),
        });
      }
    } else if (emailFieldKey) {
      for (const rec of records) {
        const to = String(rec[emailFieldKey] ?? '').trim();
        if (!to || !to.includes('@')) continue;
        jobs.push({
          to,
          subject: resolveTemplate(subjectTpl, rec, library, allLibraries, allRecords),
          body: resolveTemplate(bodyTpl, rec, library, allLibraries, allRecords),
        });
      }
    }
    return jobs;
  }, [manualRecipients, emailFieldKey, records, subjectTpl, bodyTpl, library, allLibraries, allRecords]);

  if (!open) return null;

  const handleConfirmSend = async () => {
    setSending(true);
    setStatusLog(null);
    try {
      await ensureGmailAccessToken();
      let sent = 0;
      let failed = 0;
      let lastError: string | undefined;
      for (const job of mergeJobs) {
        try {
          const escapedHtml = job.body
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/\n/g, '<br/>');
          await sendGmailMessage({
            to: job.to,
            subject: job.subject,
            textBody: job.body,
            htmlBody: `<div style="font-family:sans-serif;font-size:14px;line-height:1.5;color:#111827;">${escapedHtml}</div>`,
          });
          sent++;
        } catch (err) {
          failed++;
          lastError = err instanceof Error ? err.message : 'Send failed';
        }
      }
      setStatusLog({ sent, failed, lastError });
      setConfirmOpen(false);
      onNotify?.(`Gmail merge complete: ${sent} sent${failed ? `, ${failed} failed` : ''}.`);
    } catch (err) {
      setStatusLog({
        sent: 0,
        failed: mergeJobs.length,
        lastError: err instanceof Error ? err.message : 'Gmail authorization failed.',
      });
      setConfirmOpen(false);
    } finally {
      setSending(false);
    }
  };

  const preview = mergeJobs[0];

  return (
    <div className="fixed inset-0 z-[120] bg-black/50 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-[#1d5ce0]" />
            <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
              Gmail Merge Send ({records.length} row{records.length === 1 ? '' : 's'})
            </h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-[var(--text-muted)] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
              Recipient email field (per row)
            </label>
            <select
              value={emailFieldKey}
              onChange={(e) => setEmailFieldKey(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[13px]"
            >
              <option value="">— Choose email field —</option>
              {library.fields.filter((f) => !isLayoutFieldType(f.type)).map((f) => (
                <option key={f.id} value={f.key}>{f.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
              Or override with manual emails
            </label>
            <input
              type="text"
              value={manualRecipients}
              onChange={(e) => setManualRecipients(e.target.value)}
              placeholder="alice@example.com, bob@example.com"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[13px]"
            />
          </div>
        </div>

        <div>
          <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">Subject template</label>
          <input
            type="text"
            value={subjectTpl}
            onChange={(e) => setSubjectTpl(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[13px]"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-[12px] font-medium text-[var(--text-secondary)]">Message template</label>
            <span className="text-[11px] text-[var(--text-muted)]">Click a token to insert</span>
          </div>
          <div className="flex flex-wrap gap-1">
            {availableTokens.map((tok) => (
              <button
                key={tok}
                type="button"
                onClick={() => setBodyTpl((b) => `${b} ${tok}`)}
                className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] hover:bg-[var(--accent-soft)] text-[11px] font-mono text-[var(--text-primary)] cursor-pointer"
              >
                {tok}
              </button>
            ))}
          </div>
          <textarea
            rows={6}
            value={bodyTpl}
            onChange={(e) => setBodyTpl(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[13px] font-mono"
          />
        </div>

        {preview && (
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 space-y-1">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Preview (1 of {mergeJobs.length})
            </div>
            <div className="text-[12px]"><strong>To:</strong> {preview.to}</div>
            <div className="text-[12px]"><strong>Subject:</strong> {preview.subject}</div>
            <pre className="text-[12px] whitespace-pre-wrap font-sans pt-1 text-[var(--text-secondary)]">{preview.body}</pre>
          </div>
        )}

        {statusLog && (
          <div className={`rounded-xl p-3 text-[12.5px] flex items-start gap-2 ${statusLog.failed > 0 ? 'bg-amber-50 dark:bg-amber-950 text-amber-800 dark:text-amber-200' : 'bg-emerald-50 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200'}`}>
            {statusLog.failed > 0 ? <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /> : <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />}
            <div>
              Sent {statusLog.sent} email(s).{statusLog.failed > 0 ? ` ${statusLog.failed} failed: ${statusLog.lastError || ''}` : ''}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-2">
          <span className="text-[12px] text-[var(--text-muted)]">
            {mergeJobs.length} recipient{mergeJobs.length === 1 ? '' : 's'} queued · Uses your connected Gmail account
          </span>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="px-3 py-1.5 rounded-lg border border-[var(--border-default)] text-[12.5px] cursor-pointer">
              Close
            </button>
            <button
              type="button"
              disabled={mergeJobs.length === 0 || sending}
              onClick={() => setConfirmOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#1d5ce0] text-white text-[12.5px] font-medium disabled:opacity-45 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Review &amp; Send ({mergeJobs.length})</span>
            </button>
          </div>
        </div>

        {/* Mandatory explicit Gmail confirmation modal */}
        {confirmOpen && (
          <div className="fixed inset-0 z-[140] bg-black/60 flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-2xl p-5 space-y-4">
              <h4 className="text-[15px] font-bold text-[var(--text-primary)]">
                Confirm Sending {mergeJobs.length} Email{mergeJobs.length === 1 ? '' : 's'}
              </h4>
              <p className="text-[13px] text-[var(--text-secondary)]">
                You are about to send <strong>{mergeJobs.length}</strong> email(s) via your personal Gmail account with subject:
              </p>
              <div className="px-3 py-2 rounded-lg bg-[var(--bg-canvas)] text-[12.5px] font-semibold">
                {preview?.subject}
              </div>
              <div className="max-h-32 overflow-y-auto text-[12px] font-mono bg-[var(--bg-canvas)] rounded-lg p-2.5 space-y-0.5">
                {mergeJobs.map((j, idx) => (
                  <div key={idx} className="truncate">{j.to}</div>
                ))}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => setConfirmOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-[var(--border-default)] text-[12.5px] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => void handleConfirmSend()}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#1d5ce0] text-white text-[12.5px] font-semibold disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{sending ? 'Sending…' : 'Confirm & Send Now'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
