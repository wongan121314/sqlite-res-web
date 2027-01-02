/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Play,
  RotateCcw,
  StepForward,
  X,
} from 'lucide-react';
import { SnippetLine } from './snippetTypes';
import { serializeSnippetToCode } from './snippetTree';
import {
  SnippetRunnerState,
  createRunnerState,
  provideRunnerInput,
  runAllSteps,
  stepRunner,
} from './snippetRunner';

type DrawerTab = 'console' | 'vars' | 'trace' | 'code';

export function SnippetRunDrawer({
  open,
  isDark,
  lines,
  onClose,
  onActiveLineChange,
}: {
  open: boolean;
  isDark: boolean;
  lines: SnippetLine[];
  onClose: () => void;
  onActiveLineChange: (lineId: string | null) => void;
}) {
  const [runner, setRunner] = useState<SnippetRunnerState>(() => createRunnerState(lines));
  const [tab, setTab] = useState<DrawerTab>('console');
  const [inputVal, setInputVal] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      const fresh = createRunnerState(lines);
      setRunner(fresh);
      setTab('console');
      setInputVal('');
      onActiveLineChange(fresh.activeLineId);
    } else {
      onActiveLineChange(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lines]);

  useEffect(() => {
    if (open) onActiveLineChange(runner.activeLineId);
  }, [open, runner.activeLineId, onActiveLineChange]);

  if (!open) return null;

  const surface = isDark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900';
  const subtle = isDark ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-slate-50 border-slate-200 text-slate-800';
  const muted = isDark ? 'text-slate-400' : 'text-slate-500';
  const codeText = serializeSnippetToCode(lines);
  const varEntries = Object.entries(runner.vars).filter(([k]) => !k.startsWith('__'));

  const handleRunAll = () => {
    const base = runner.status === 'done' || runner.status === 'error' ? createRunnerState(lines) : runner;
    setRunner(runAllSteps(base));
  };

  const handleStep = () => {
    const base = runner.status === 'done' || runner.status === 'error' ? createRunnerState(lines) : runner;
    setRunner(stepRunner(base.status === 'idle' ? { ...base, status: 'running' } : base));
  };

  const handleReset = () => {
    setRunner(createRunnerState(lines));
    setInputVal('');
  };

  const handleSubmitInput = (e: React.FormEvent) => {
    e.preventDefault();
    const afterInput = provideRunnerInput(runner, inputVal);
    setInputVal('');
    setRunner(runAllSteps(afterInput));
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(codeText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-40 flex justify-center pointer-events-none"
    >
      <div
        className={`pointer-events-auto w-full sm:max-w-2xl max-h-[75dvh] sm:max-h-[86dvh] rounded-t-2xl border-t border-x shadow-2xl flex flex-col overflow-hidden ${surface}`}
      >
        {/* Top Bar */}
        <div className={`px-3 py-2 border-b flex items-center justify-between gap-2 shrink-0 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={handleRunAll}
              disabled={runner.status === 'waiting_input'}
              className="h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[12px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Run</span>
            </button>
            <button
              type="button"
              onClick={handleStep}
              disabled={runner.status === 'waiting_input'}
              className={`h-8 px-2.5 rounded-lg border text-[12px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50 ${subtle}`}
            >
              <StepForward className="w-3.5 h-3.5" />
              <span>Step</span>
            </button>
            <button
              type="button"
              onClick={handleReset}
              aria-label="Reset runner"
              className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center shrink-0 cursor-pointer ${subtle}`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <span className={`text-[11px] font-mono truncate ml-1 ${muted}`}>
              {runner.status === 'waiting_input'
                ? 'awaiting input'
                : runner.status === 'done'
                  ? `done (${runner.steps})`
                  : runner.status === 'error'
                    ? 'error'
                    : `${runner.steps} steps`}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close runner"
            className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center shrink-0 cursor-pointer ${subtle}`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Input prompt if waiting */}
        {runner.status === 'waiting_input' && runner.pendingInput && (
          <form
            onSubmit={handleSubmitInput}
            className={`px-3 py-2 border-b flex flex-col min-[380px]:flex-row gap-2 shrink-0 ${
              isDark ? 'bg-blue-950 border-blue-800' : 'bg-blue-50 border-blue-200'
            }`}
          >
            <input
              autoFocus
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              placeholder={runner.pendingInput.prompt}
              className={`flex-1 min-w-0 h-9 px-2.5 rounded-lg border font-mono text-[12.5px] ${
                isDark ? 'bg-slate-900 border-blue-700 text-slate-100' : 'bg-white border-blue-300 text-slate-900'
              }`}
            />
            <button
              type="submit"
              className="h-9 px-3 rounded-lg bg-blue-600 text-white text-[12px] font-bold shrink-0 cursor-pointer"
            >
              Submit
            </button>
          </form>
        )}

        {/* Tabs */}
        <div className={`px-3 py-1.5 border-b flex items-center justify-between gap-2 shrink-0 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {([
              ['console', `Console (${runner.outputs.length})`],
              ['vars', `Vars (${varEntries.length})`],
              ['trace', `Trace (${runner.trace.length})`],
              ['code', 'Code'],
            ] as Array<[DrawerTab, string]>).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`h-7 px-2.5 rounded-md border text-[11.5px] font-semibold shrink-0 cursor-pointer ${
                  tab === id
                    ? isDark
                      ? 'bg-slate-100 text-slate-900 border-slate-100'
                      : 'bg-slate-900 text-white border-slate-900'
                    : subtle
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === 'code' && (
            <button
              type="button"
              onClick={handleCopyCode}
              className={`h-7 px-2 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer ${subtle}`}
            >
              {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3 font-mono text-[12px] space-y-1.5">
          {tab === 'console' && (
            runner.outputs.length === 0 ? (
              <div className={`py-4 text-center font-sans text-[12px] ${muted}`}>
                Tap Run or Step to execute the workflow.
              </div>
            ) : (
              runner.outputs.map((o) => (
                <div
                  key={o.id}
                  className={`px-2 py-1 rounded-md border ${
                    o.level === 'error'
                      ? isDark
                        ? 'bg-rose-950 border-rose-800 text-rose-200'
                        : 'bg-rose-50 border-rose-200 text-rose-700'
                      : o.level === 'input'
                        ? isDark
                          ? 'bg-emerald-950 border-emerald-800 text-emerald-200'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : o.level === 'info'
                          ? isDark
                            ? 'bg-blue-950 border-blue-800 text-blue-200'
                            : 'bg-blue-50 border-blue-200 text-blue-800'
                          : subtle
                  }`}
                >
                  {o.text}
                </div>
              ))
            )
          )}

          {tab === 'vars' && (
            varEntries.length === 0 ? (
              <div className={`py-4 text-center font-sans text-[12px] ${muted}`}>
                No variables set yet.
              </div>
            ) : (
              varEntries.map(([k, v]) => (
                <div
                  key={k}
                  className={`px-2.5 py-1.5 rounded-md border flex items-center justify-between gap-2 ${subtle}`}
                >
                  <span className={isDark ? 'text-emerald-300 font-semibold' : 'text-emerald-700 font-semibold'}>
                    {k}
                  </span>
                  <span className="truncate">{JSON.stringify(v)}</span>
                </div>
              ))
            )
          )}

          {tab === 'trace' && (
            runner.trace.length === 0 ? (
              <div className={`py-4 text-center font-sans text-[12px] ${muted}`}>
                No steps traced yet.
              </div>
            ) : (
              runner.trace.map((tr) => (
                <div key={`${tr.step}_${tr.lineId}`} className={`px-2 py-1 rounded-md border flex gap-2 ${subtle}`}>
                  <span className={muted}>#{tr.step}</span>
                  <span className="truncate">{tr.summary}</span>
                </div>
              ))
            )
          )}

          {tab === 'code' && (
            <pre className={`p-2.5 rounded-lg border overflow-x-auto whitespace-pre text-[12px] leading-relaxed ${subtle}`}>
              {codeText || '// empty workflow'}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
