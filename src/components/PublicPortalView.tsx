/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  FileText,
  KeyRound,
  Lock,
  Printer,
  Send,
  ShieldAlert,
} from 'lucide-react';
import {
  PublicFormDef,
  PublicPortalDef,
  PublicPortalEntry,
  PublicReportDef,
  fetchPublicForm,
  fetchPublicPortal,
  fetchPublicReport,
  submitPublicFormResponse,
  verifyPortalLogin,
} from '../services/publicSharing';
import type { FieldDef } from '../types/database';

function sanitizePortalHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?<\/object>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/href\s*=\s*(["'])\s*javascript:[\s\S]*?\1/gi, 'href="#"');
}

interface PublicPortalViewProps {
  formId?: string | null;
  reportId?: string | null;
  portalId?: string | null;
  onExitToApp?: () => void;
}

export function PublicPortalView({ formId, reportId, portalId, onExitToApp }: PublicPortalViewProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formDef, setFormDef] = useState<PublicFormDef | null>(null);
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submittedMsg, setSubmittedMsg] = useState<string | null>(null);

  const [reportDef, setReportDef] = useState<PublicReportDef | null>(null);

  const [portalDef, setPortalDef] = useState<PublicPortalDef | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [unlockedEntry, setUnlockedEntry] = useState<PublicPortalEntry | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        if (formId) {
          const data = await fetchPublicForm(formId);
          if (!alive) return;
          if (!data || !data.active) setError('This public form is unavailable or closed.');
          else setFormDef(data);
        } else if (reportId) {
          const data = await fetchPublicReport(reportId);
          if (!alive) return;
          if (!data || !data.active) setError('This public report is unavailable.');
          else setReportDef(data);
        } else if (portalId) {
          const data = await fetchPublicPortal(portalId);
          if (!alive) return;
          if (!data || !data.active) setError('This portfolio portal is unavailable.');
          else setPortalDef(data);
        }
      } catch (err) {
        if (!alive) return;
        setError(err instanceof Error ? err.message : 'Unable to load shared page.');
      } finally {
        if (alive) setLoading(false);
      }
    };
    void load();
    return () => {
      alive = false;
    };
  }, [formId, reportId, portalId]);

  const parsedFields = useMemo<FieldDef[]>(() => {
    if (!formDef?.fieldsJson) return [];
    try {
      return JSON.parse(formDef.fieldsJson) as FieldDef[];
    } catch {
      return [];
    }
  }, [formDef]);

  const parsedReportRows = useMemo<string[][]>(() => {
    if (!reportDef?.rowsJson) return [];
    try {
      return JSON.parse(reportDef.rowsJson) as string[][];
    } catch {
      return [];
    }
  }, [reportDef]);

  const formWindowState = useMemo(() => {
    if (!formDef) return 'open';
    const now = Date.now();
    if (formDef.openAt && now < Date.parse(formDef.openAt)) return 'upcoming';
    if (formDef.closeAt && now > Date.parse(formDef.closeAt)) return 'closed';
    return 'open';
  }, [formDef]);

  const alreadySubmittedKey = formId ? `fb_v2_submitted_form_${formId}` : '';
  const alreadySubmitted = useMemo(() => {
    if (!formDef?.onePerDevice || !alreadySubmittedKey) return false;
    try {
      return localStorage.getItem(alreadySubmittedKey) === '1';
    } catch {
      return false;
    }
  }, [formDef?.onePerDevice, alreadySubmittedKey]);

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formDef || !formId) return;
    if (alreadySubmitted) {
      setError('A response has already been submitted from this device.');
      return;
    }
    for (const f of parsedFields) {
      if (f.required && !String(formValues[f.key] ?? '').trim()) {
        setError(`"${f.label}" is required.`);
        return;
      }
    }
    setError(null);
    setSubmitting(true);
    try {
      await submitPublicFormResponse({
        formId,
        values: formValues,
        requireApproval: formDef.requireApproval,
      });
      if (formDef.onePerDevice && alreadySubmittedKey) {
        try {
          localStorage.setItem(alreadySubmittedKey, '1');
        } catch {
          // ignore
        }
      }
      setSubmittedMsg(
        formDef.requireApproval
          ? 'Your submission has been received and is awaiting owner approval.'
          : 'Thank you! Your response has been submitted successfully.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePortalLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!portalId) return;
    setLoginBusy(true);
    setLoginError(null);
    try {
      const entry = await verifyPortalLogin(portalId, username, password);
      if (!entry) {
        setLoginError('Invalid username or password.');
      } else {
        setUnlockedEntry(entry);
      }
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setLoginBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f6f9] dark:bg-[#0b0f17] text-[#101828] dark:text-[#f1f5f9] flex flex-col">
      <header className="px-4 sm:px-6 py-3 bg-white dark:bg-[#131926] border-b border-[#e4e7ec] dark:border-[#232c3f] flex items-center justify-between">
        <div className="flex items-center gap-2 font-bold text-[14px]">
          <FileText className="w-4 h-4 text-[#1d5ce0]" />
          <span>Fieldbase Shared View</span>
        </div>
        {onExitToApp && (
          <button
            type="button"
            onClick={onExitToApp}
            className="text-[12px] font-medium text-[#1d5ce0] hover:underline cursor-pointer"
          >
            Open Workspace
          </button>
        )}
      </header>

      <main className="flex-1 p-4 sm:p-8 flex items-start justify-center">
        {loading ? (
          <div className="py-16 text-[13px] text-[#667085]">Loading shared content…</div>
        ) : error && !formDef && !reportDef && !portalDef ? (
          <div className="max-w-md w-full rounded-2xl border border-rose-200 dark:border-rose-900 bg-white dark:bg-[#131926] p-6 text-center space-y-2">
            <ShieldAlert className="w-8 h-8 text-rose-500 mx-auto" />
            <div className="text-[15px] font-semibold">Unavailable</div>
            <p className="text-[13px] text-[#667085] dark:text-[#94a3b8]">{error}</p>
          </div>
        ) : formDef ? (
          <div className="max-w-xl w-full rounded-2xl border border-[#e4e7ec] dark:border-[#232c3f] bg-white dark:bg-[#131926] shadow-sm overflow-hidden">
            <div className="h-2 bg-[#1d5ce0]" />
            <div className="p-6 space-y-5">
              <div>
                <h1 className="text-[22px] font-bold">{formDef.title}</h1>
                {formDef.description && (
                  <p className="mt-1 text-[13.5px] text-[#475467] dark:text-[#94a3b8]">{formDef.description}</p>
                )}
                <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-[#667085] dark:text-[#94a3b8]">
                  {formDef.requireApproval && (
                    <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300 font-medium">
                      Approval required
                    </span>
                  )}
                  {formDef.onePerDevice && (
                    <span className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-medium">
                      1 response per device
                    </span>
                  )}
                  {formDef.closeAt && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                      <Clock className="w-3 h-3" /> Due {new Date(formDef.closeAt).toLocaleString()}
                    </span>
                  )}
                </div>
              </div>

              {submittedMsg ? (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950 border border-emerald-200 dark:border-emerald-800 p-5 text-center space-y-2">
                  <CheckCircle2 className="w-9 h-9 text-emerald-600 mx-auto" />
                  <p className="text-[14px] font-semibold text-emerald-800 dark:text-emerald-200">{submittedMsg}</p>
                </div>
              ) : formWindowState === 'upcoming' ? (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950 p-4 text-[13px] text-amber-800 dark:text-amber-200">
                  This form opens on {formDef.openAt ? new Date(formDef.openAt).toLocaleString() : 'soon'}.
                </div>
              ) : formWindowState === 'closed' ? (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-950 p-4 text-[13px] text-rose-800 dark:text-rose-200">
                  This form is closed because the deadline has passed.
                </div>
              ) : alreadySubmitted ? (
                <div className="rounded-xl bg-blue-50 dark:bg-blue-950 p-4 text-[13px] text-blue-800 dark:text-blue-200">
                  You have already submitted a response from this device.
                </div>
              ) : (
                <form onSubmit={handleSubmitForm} className="space-y-4">
                  {parsedFields.map((f) => (
                    <div key={f.id} className="space-y-1">
                      <label className="block text-[13px] font-medium">
                        {f.label} {f.required && <span className="text-rose-500">*</span>}
                      </label>
                      {f.type === 'textarea' ? (
                        <textarea
                          rows={3}
                          value={formValues[f.key] || ''}
                          onChange={(e) => setFormValues((p) => ({ ...p, [f.key]: e.target.value }))}
                          className="w-full px-3 py-2 rounded-lg border border-[#d0d5dd] dark:border-[#323e56] bg-white dark:bg-[#0b0f17] text-[13.5px]"
                        />
                      ) : f.type === 'select' || f.type === 'status' ? (
                        <select
                          value={formValues[f.key] || ''}
                          onChange={(e) => setFormValues((p) => ({ ...p, [f.key]: e.target.value }))}
                          className="w-full px-3 py-2 rounded-lg border border-[#d0d5dd] dark:border-[#323e56] bg-white dark:bg-[#0b0f17] text-[13.5px]"
                        >
                          <option value="">— Select —</option>
                          {(f.options?.choices || []).map((c) => (
                            <option key={c} value={c}>{c}</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type={f.type === 'email' ? 'email' : f.type === 'date' ? 'date' : f.type === 'integer' || f.type === 'real' ? 'number' : 'text'}
                          value={formValues[f.key] || ''}
                          onChange={(e) => setFormValues((p) => ({ ...p, [f.key]: e.target.value }))}
                          className="w-full px-3 py-2 rounded-lg border border-[#d0d5dd] dark:border-[#323e56] bg-white dark:bg-[#0b0f17] text-[13.5px]"
                        />
                      )}
                    </div>
                  ))}
                  {error && <div className="text-[12.5px] text-rose-600">{error}</div>}
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-[#1d5ce0] hover:bg-[#1649b5] text-white text-[13.5px] font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span>{submitting ? 'Submitting…' : 'Submit Response'}</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        ) : reportDef ? (
          <div className="max-w-5xl w-full rounded-2xl border border-[#e4e7ec] dark:border-[#232c3f] bg-white dark:bg-[#131926] shadow-sm overflow-hidden">
            <div className="p-5 border-b border-[#e4e7ec] dark:border-[#232c3f] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-[20px] font-bold">{reportDef.title}</h1>
                {reportDef.subtitle && (
                  <p className="text-[13px] text-[#667085] dark:text-[#94a3b8]">{reportDef.subtitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#d0d5dd] dark:border-[#323e56] text-[12.5px] font-medium cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Print
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[13px]">
                <thead className="bg-[#f9fafb] dark:bg-[#0f172a]">
                  <tr>
                    {reportDef.headers.map((h, i) => (
                      <th key={i} className="px-4 py-2.5 text-left font-semibold border-b border-[#e4e7ec] dark:border-[#232c3f]">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f2f4f7] dark:divide-[#1f293d]">
                  {parsedReportRows.map((row, ri) => (
                    <tr key={ri}>
                      {reportDef.headers.map((_, ci) => (
                        <td key={ci} className="px-4 py-2.5">
                          {row[ci] ?? ''}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : portalDef ? (
          unlockedEntry ? (
            <div className="max-w-3xl w-full rounded-2xl border border-[#e4e7ec] dark:border-[#232c3f] bg-white dark:bg-[#131926] shadow-sm overflow-hidden">
              <div className="p-5 border-b border-[#e4e7ec] dark:border-[#232c3f] flex items-center justify-between gap-2">
                <div>
                  <h1 className="text-[19px] font-bold">{unlockedEntry.title}</h1>
                  <p className="text-[12px] text-[#667085] dark:text-[#94a3b8]">{portalDef.title}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#d0d5dd] dark:border-[#323e56] text-[12px] font-medium cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" /> Print
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUnlockedEntry(null);
                      setPassword('');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#f2f4f7] dark:bg-[#1e293b] text-[12px] font-medium cursor-pointer"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
              <div
                className="p-6 text-[14px] leading-relaxed"
                dangerouslySetInnerHTML={{ __html: sanitizePortalHtml(unlockedEntry.renderedHtml) }}
              />
            </div>
          ) : (
            <div className="max-w-sm w-full rounded-2xl border border-[#e4e7ec] dark:border-[#232c3f] bg-white dark:bg-[#131926] shadow-sm p-6 space-y-4">
              <div className="text-center space-y-1.5">
                <div className="mx-auto w-11 h-11 rounded-xl bg-[#eef4ff] dark:bg-[#172642] text-[#1d5ce0] flex items-center justify-center">
                  <Lock className="w-5 h-5" />
                </div>
                <h1 className="text-[19px] font-bold">{portalDef.title}</h1>
                {portalDef.description && (
                  <p className="text-[12.5px] text-[#667085] dark:text-[#94a3b8]">{portalDef.description}</p>
                )}
              </div>
              <form onSubmit={handlePortalLogin} className="space-y-3">
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Username"
                  required
                  className="w-full px-3 py-2 rounded-lg border border-[#d0d5dd] dark:border-[#323e56] bg-white dark:bg-[#0b0f17] text-[13.5px]"
                />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  required
                  className="w-full px-3 py-2 rounded-lg border border-[#d0d5dd] dark:border-[#323e56] bg-white dark:bg-[#0b0f17] text-[13.5px]"
                />
                {loginError && <div className="text-[12px] text-rose-600">{loginError}</div>}
                <button
                  type="submit"
                  disabled={loginBusy}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-[#1d5ce0] text-white text-[13.5px] font-semibold disabled:opacity-50 cursor-pointer"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{loginBusy ? 'Verifying…' : 'Sign In to View'}</span>
                </button>
              </form>
            </div>
          )
        ) : null}
      </main>
    </div>
  );
}
