/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Download,
  FileCode2,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { LibraryDef } from '../../../types/database';
import type { FlowWorkflow } from '../types';
import {
  BINARY_OPS,
  CONTROL_TEMPLATES,
  GROUP_META,
  SNIPPET_TEMPLATES,
  SdkArgKind,
  SdkMemberKind,
  SdkScope,
  SnippetGroup,
  SnippetLine,
  SnippetTemplate,
  SnippetToken,
  UNARY_OPS,
  buildBasePickerItems,
  discoverDeclaredVars,
  getSdkArgKinds,
  makeEmptyArgs,
  makeToken,
  snUid,
} from './snippetTypes';
import { serializeSnippetToCode } from './snippetTree';

/* -------------------------------------------------------------------------- */
/* SnippetPickerSheet (mode = 'line' | 'token' | 'edit_token')                */
/* -------------------------------------------------------------------------- */

export function SnippetPickerSheet({
  open,
  mode,
  isDark,
  lines,
  libraries = [],
  slotContext,
  editingToken,
  onClose,
  onPickLine,
  onPickToken,
  onUpdateToken,
  onMoveToken,
  onDeleteToken,
}: {
  open: boolean;
  mode: 'line' | 'token' | 'edit_token';
  isDark: boolean;
  lines: SnippetLine[];
  libraries?: LibraryDef[];
  slotContext?: { argKind?: SdkArgKind; libraryHint?: string } | null;
  editingToken?: SnippetToken | null;
  onClose: () => void;
  onPickLine: (line: SnippetLine) => void;
  onPickToken: (token: SnippetToken) => void;
  onUpdateToken?: (updater: (t: SnippetToken) => SnippetToken) => void;
  onMoveToken?: (dir: -1 | 1) => void;
  onDeleteToken?: () => void;
}) {
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState<'ALL' | SnippetGroup>('ALL');
  const [scopeFilter, setScopeFilter] = useState<'ALL' | SdkScope>('ALL');
  const [customText, setCustomText] = useState('');
  const [customSdkObj, setCustomSdkObj] = useState('app');
  const [customSdkMember, setCustomSdkMember] = useState('');
  const [customSdkKind, setCustomSdkKind] = useState<SdkMemberKind>('method');

  const [tokenTextDraft, setTokenTextDraft] = useState(editingToken?.text ?? '');
  const [tokenSdkObjDraft, setTokenSdkObjDraft] = useState(editingToken?.sdkObj ?? 'app');
  const [tokenSdkKindDraft, setTokenSdkKindDraft] = useState<SdkMemberKind>(
    editingToken?.memberKind ?? 'method'
  );
  const [confirmDelTok, setConfirmDelTok] = useState(false);

  React.useEffect(() => {
    if (open) {
      setSearch('');
      setGroupFilter('ALL');
      setScopeFilter('ALL');
      setCustomText('');
      setConfirmDelTok(false);
      if (editingToken) {
        setTokenTextDraft(editingToken.text);
        setTokenSdkObjDraft(editingToken.sdkObj || 'app');
        setTokenSdkKindDraft(editingToken.memberKind || 'method');
      }
    }
  }, [open, editingToken]);

  const declaredVars = useMemo(() => discoverDeclaredVars(lines), [lines]);
  const baseItems = useMemo(() => buildBasePickerItems(), []);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const isLine = mode === 'line';
    return baseItems.filter((item) => {
      if (isLine && !item.forLine) return false;
      if (!isLine && !item.forToken) return false;
      if (groupFilter !== 'ALL' && item.group !== groupFilter) return false;
      if (groupFilter === 'F' && scopeFilter !== 'ALL' && item.scope !== scopeFilter) return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.desc.toLowerCase().includes(q) ||
        item.group.toLowerCase() === q ||
        (item.scope && item.scope.toLowerCase().includes(q))
      );
    });
  }, [baseItems, groupFilter, mode, scopeFilter, search]);

  const filteredVars = useMemo(() => {
    if (groupFilter !== 'ALL' && groupFilter !== 'V') return [];
    const q = search.trim().toLowerCase();
    return declaredVars.filter((v) => !q || v.toLowerCase().includes(q));
  }, [declaredVars, groupFilter, search]);

  const suggestedLibraries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return libraries.filter((lib) => !q || lib.name.toLowerCase().includes(q));
  }, [libraries, search]);

  const matchedHintLib = useMemo(() => {
    const hint = (slotContext?.libraryHint || '').trim().toLowerCase();
    if (!hint) return null;
    return libraries.find(
      (l) => l.name.toLowerCase() === hint || l.id.toLowerCase() === hint
    ) || null;
  }, [libraries, slotContext?.libraryHint]);

  const suggestedFields = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sourceLibs = matchedHintLib ? [matchedHintLib] : libraries;
    const out: Array<{ key: string; label: string; libName: string }> = [];
    const seen = new Set<string>();
    for (const lib of sourceLibs) {
      for (const f of lib.fields || []) {
        if (f.type.startsWith('layout_')) continue;
        const k = `${lib.id}:${f.key}`;
        if (seen.has(k)) continue;
        seen.add(k);
        if (
          !q ||
          f.key.toLowerCase().includes(q) ||
          f.label.toLowerCase().includes(q) ||
          lib.name.toLowerCase().includes(q)
        ) {
          out.push({ key: f.key, label: f.label, libName: lib.name });
        }
      }
    }
    return out;
  }, [libraries, matchedHintLib, search]);

  if (!open) return null;

  const surface = isDark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900';
  const subtleBg = isDark ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-slate-50 border-slate-200 text-slate-900';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';

  const groupTabs: Array<'ALL' | SnippetGroup> =
    mode === 'line' ? ['ALL', 'V', 'A', 'B', 'C', 'F'] : ['ALL', 'V', 'A', 'B', 'D', 'F'];

  const handleQuickCustom = (kind: 'var' | 'str' | 'num') => {
    const raw = customText.trim();
    if (!raw) return;
    if (mode === 'line') {
      if (kind === 'var') {
        onPickLine({ id: snUid('ln'), group: 'V', kind: 'assign', target: raw, args: [[]] });
      } else if (kind === 'str') {
        const quoted = raw.startsWith('"') && raw.endsWith('"') ? raw : JSON.stringify(raw);
        onPickLine({ id: snUid('ln'), group: 'A', kind: 'literal', text: quoted, args: [] });
      } else {
        const n = Number.isFinite(Number(raw)) ? raw : '0';
        onPickLine({ id: snUid('ln'), group: 'A', kind: 'literal', text: n, args: [] });
      }
    } else {
      if (kind === 'var') onPickToken(makeToken('V', 'var', raw));
      else if (kind === 'str') {
        const quoted = raw.startsWith('"') && raw.endsWith('"') ? raw : JSON.stringify(raw);
        onPickToken(makeToken('A', 'string', quoted));
      } else {
        onPickToken(makeToken('A', 'number', raw));
      }
    }
    setCustomText('');
    onClose();
  };

  const handleAddCustomSdk = () => {
    const obj = customSdkObj.trim() || 'app';
    const member = customSdkMember.trim();
    if (!member) return;
    if (mode === 'line') {
      onPickLine({
        id: snUid('ln'),
        group: 'F',
        kind: 'sdk',
        sdkObj: obj,
        sdkMember: member,
        memberKind: customSdkKind,
        args: customSdkKind === 'prop' ? [] : [[]],
      });
    } else {
      onPickToken(
        makeToken('F', 'sdk', member, {
          sdkObj: obj,
          memberKind: customSdkKind,
          args: customSdkKind === 'prop' ? undefined : [[]],
        })
      );
    }
    setCustomSdkMember('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950 p-0 sm:p-4"
      style={{ backgroundColor: 'rgba(2, 6, 23, 0.55)' }}
      onClick={onClose}
    >
      <div
        className={`w-full sm:max-w-xl max-h-[88dvh] rounded-t-2xl sm:rounded-2xl border shadow-2xl flex flex-col overflow-hidden ${surface}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className={`px-3.5 py-2.5 border-b flex items-center justify-between gap-2 shrink-0 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
          <div className="min-w-0">
            <h3 className="text-[14px] font-bold truncate">
              {mode === 'edit_token'
                ? 'Edit Selected Token'
                : mode === 'line'
                  ? 'Add Snippet Line'
                  : 'Insert Expression Token'}
            </h3>
            <p className={`text-[11px] truncate ${mutedText}`}>
              {mode === 'edit_token'
                ? 'Move, swap operator, edit value, or delete'
                : mode === 'line'
                  ? 'Pick a statement, variable, call, control block, or SDK event'
                  : 'Fill slot with a variable, literal, helper call, operator, or SDK member'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close picker"
            className={`w-9 h-9 rounded-lg border inline-flex items-center justify-center shrink-0 cursor-pointer ${subtleBg}`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Selected Token Controls (when editing an existing token) */}
        {mode === 'edit_token' && editingToken && onUpdateToken && (
          <div className={`p-3 border-b space-y-2.5 shrink-0 ${isDark ? 'border-slate-800 bg-slate-950' : 'border-slate-200 bg-slate-50'}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onMoveToken?.(-1)}
                  className={`h-8 px-2.5 rounded-lg border text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer ${subtleBg}`}
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Left</span>
                </button>
                <button
                  type="button"
                  onClick={() => onMoveToken?.(1)}
                  className={`h-8 px-2.5 rounded-lg border text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer ${subtleBg}`}
                >
                  <span>Right</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              {confirmDelTok ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteToken?.();
                      onClose();
                    }}
                    className="h-8 px-2.5 rounded-lg bg-rose-600 text-white text-[12px] font-bold cursor-pointer"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelTok(false)}
                    className={`h-8 px-2 rounded-lg border text-[12px] cursor-pointer ${subtleBg}`}
                  >
                    No
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelTok(true)}
                  className={`h-8 px-2.5 rounded-lg border text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                    isDark ? 'border-rose-800 bg-rose-950 text-rose-300' : 'border-rose-200 bg-rose-50 text-rose-700'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              )}
            </div>

            {/* Inline value / call name editor */}
            {editingToken.kind !== 'group' &&
              editingToken.kind !== 'ternary' &&
              editingToken.kind !== 'comma' &&
              editingToken.kind !== 'binary' &&
              editingToken.kind !== 'unary' &&
              editingToken.kind !== 'sdk' && (
                <div className="flex gap-1.5">
                  <input
                    value={tokenTextDraft}
                    onChange={(e) => setTokenTextDraft(e.target.value)}
                    placeholder="Token text"
                    className={`flex-1 min-w-0 h-9 px-2.5 rounded-lg border font-mono text-[12.5px] focus:outline-none focus:ring-2 focus:ring-blue-500 ${subtleBg}`}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateToken((t) => ({ ...t, text: tokenTextDraft }));
                      onClose();
                    }}
                    className="h-9 px-3 rounded-lg bg-blue-600 text-white text-[12px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Apply</span>
                  </button>
                </div>
              )}

            {/* Binary operator swapper */}
            {editingToken.kind === 'binary' && (
              <div className="space-y-1">
                <div className={`text-[11px] font-semibold ${mutedText}`}>Swap Binary Operator</div>
                <div className="flex flex-wrap gap-1">
                  {BINARY_OPS.map((op) => (
                    <button
                      key={op}
                      type="button"
                      onClick={() => {
                        onUpdateToken((t) => ({ ...t, text: op }));
                        onClose();
                      }}
                      className={`h-7 px-2 rounded-md border font-mono text-[12px] font-semibold cursor-pointer ${
                        editingToken.text === op
                          ? 'bg-rose-600 text-white border-rose-600'
                          : isDark
                            ? 'bg-slate-900 border-slate-700 text-rose-300'
                            : 'bg-white border-rose-200 text-rose-700'
                      }`}
                    >
                      {op}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Unary operator swapper */}
            {editingToken.kind === 'unary' && (
              <div className="flex flex-wrap gap-1.5">
                {UNARY_OPS.map((u) => (
                  <button
                    key={u.op}
                    type="button"
                    onClick={() => {
                      onUpdateToken((t) => ({ ...t, text: u.op, unary: u.unary }));
                      onClose();
                    }}
                    className={`h-8 px-2.5 rounded-lg border font-mono text-[12px] font-semibold cursor-pointer ${
                      editingToken.text === u.op
                        ? 'bg-rose-600 text-white border-rose-600'
                        : subtleBg
                    }`}
                  >
                    {u.label}
                  </button>
                ))}
              </div>
            )}

            {/* SDK object / member / shape switcher */}
            {editingToken.kind === 'sdk' && (
              <div className="space-y-2">
                <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-1.5">
                  <input
                    value={tokenSdkObjDraft}
                    onChange={(e) => setTokenSdkObjDraft(e.target.value)}
                    placeholder="Object (e.g. Math, event)"
                    className={`h-9 px-2.5 rounded-lg border font-mono text-[12px] ${subtleBg}`}
                  />
                  <input
                    value={tokenTextDraft}
                    onChange={(e) => setTokenTextDraft(e.target.value)}
                    placeholder="Member name"
                    className={`h-9 px-2.5 rounded-lg border font-mono text-[12px] ${subtleBg}`}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    {(['prop', 'method', 'event'] as SdkMemberKind[]).map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setTokenSdkKindDraft(k)}
                        className={`h-8 px-2.5 rounded-lg border text-[11.5px] font-semibold cursor-pointer ${
                          tokenSdkKindDraft === k
                            ? 'bg-cyan-600 text-white border-cyan-600'
                            : subtleBg
                        }`}
                      >
                        {k}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateToken((t) => ({
                        ...t,
                        sdkObj: tokenSdkObjDraft.trim() || 'app',
                        text: tokenTextDraft.trim() || t.text,
                        memberKind: tokenSdkKindDraft,
                        args:
                          tokenSdkKindDraft === 'prop'
                            ? undefined
                            : t.args && t.args.length > 0
                              ? t.args
                              : makeEmptyArgs(1),
                      }));
                      onClose();
                    }}
                    className="h-8 px-3 rounded-lg bg-cyan-600 text-white text-[12px] font-semibold cursor-pointer"
                  >
                    Update SDK
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Search + Group Tabs (for add/insert mode) */}
        {mode !== 'edit_token' && (
          <>
            <div className={`px-3 pt-2.5 pb-2 space-y-2 border-b shrink-0 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <div className="relative">
                <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${mutedText}`} />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search blocks, operators, events..."
                  className={`w-full h-9 pl-8 pr-3 rounded-lg border text-[12.5px] focus:outline-none focus:ring-2 focus:ring-blue-500 ${subtleBg}`}
                />
              </div>

              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                {groupTabs.map((g) => {
                  const active = groupFilter === g;
                  const meta = g === 'ALL' ? null : GROUP_META[g];
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() => {
                        setGroupFilter(g);
                        setScopeFilter('ALL');
                      }}
                      className={`h-8 px-2.5 rounded-lg border text-[11.5px] font-bold shrink-0 cursor-pointer ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                          : isDark
                            ? 'bg-slate-800 border-slate-700 text-slate-300'
                            : 'bg-white border-slate-200 text-slate-700'
                      }`}
                      style={
                        active && meta
                          ? {
                              backgroundColor: isDark ? meta.badgeBgDark : meta.badgeBgLight,
                              color: isDark ? meta.badgeTextDark : meta.badgeTextLight,
                              borderColor: isDark ? meta.badgeBorderDark : meta.badgeBorderLight,
                            }
                          : undefined
                      }
                    >
                      {g === 'ALL' ? 'All' : meta?.code}
                    </button>
                  );
                })}
              </div>

              {groupFilter === 'F' && (
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                  {([
                    ['ALL', 'All F'],
                    ['library', 'Library'],
                    ['field', 'Field'],
                    ['global', 'Global'],
                    ['schedule', 'Schedule'],
                    ['app', 'App'],
                    ['sdk', 'SDK'],
                  ] as Array<['ALL' | SdkScope, string]>).map(([sc, lbl]) => {
                    const active = scopeFilter === sc;
                    return (
                      <button
                        key={sc}
                        type="button"
                        onClick={() => setScopeFilter(sc)}
                        className={`h-7 px-2.5 rounded-md border text-[11px] font-semibold shrink-0 cursor-pointer ${
                          active
                            ? 'bg-cyan-600 text-white border-cyan-600'
                            : isDark
                              ? 'bg-slate-800 border-slate-700 text-slate-300'
                              : 'bg-white border-slate-200 text-slate-700'
                        }`}
                      >
                        {lbl}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Quick custom entry (wraps cleanly below 420px) */}
              <div className="flex flex-col min-[420px]:flex-row gap-1.5">
                <input
                  value={customText}
                  onChange={(e) => setCustomText(e.target.value)}
                  placeholder="Quick custom value..."
                  className={`flex-1 min-w-0 h-8 px-2.5 rounded-lg border font-mono text-[12px] ${subtleBg}`}
                />
                <div className="grid grid-cols-3 gap-1 shrink-0 min-[420px]:w-auto">
                  <button
                    type="button"
                    onClick={() => handleQuickCustom('var')}
                    className={`h-8 px-2.5 rounded-lg border text-[11.5px] font-bold cursor-pointer ${
                      isDark ? 'bg-emerald-950 border-emerald-800 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    }`}
                  >
                    Var
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickCustom('str')}
                    className={`h-8 px-2.5 rounded-lg border text-[11.5px] font-bold cursor-pointer ${
                      isDark ? 'bg-amber-950 border-amber-800 text-amber-300' : 'bg-amber-50 border-amber-200 text-amber-700'
                    }`}
                  >
                    "Str"
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickCustom('num')}
                    className={`h-8 px-2.5 rounded-lg border text-[11.5px] font-bold cursor-pointer ${
                      isDark ? 'bg-blue-950 border-blue-800 text-blue-300' : 'bg-blue-50 border-blue-200 text-blue-700'
                    }`}
                  >
                    #
                  </button>
                </div>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-3 space-y-3">
              {/* Contextual Library Suggestions */}
              {mode === 'token' && slotContext?.argKind === 'library' && suggestedLibraries.length > 0 && (
                <div className="space-y-1.5">
                  <div className={`text-[10.5px] font-bold uppercase tracking-wider ${mutedText}`}>
                    Workspace Libraries
                  </div>
                  <div className="grid grid-cols-1 min-[340px]:grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {suggestedLibraries.map((lib) => (
                      <button
                        key={lib.id}
                        type="button"
                        onClick={() => {
                          onPickToken(makeToken('A', 'string', JSON.stringify(lib.name)));
                          onClose();
                        }}
                        className={`text-left px-2.5 py-2 rounded-lg border font-mono text-[12px] font-semibold cursor-pointer ${
                          isDark
                            ? 'bg-cyan-950 border-cyan-800 text-cyan-200 hover:bg-cyan-900'
                            : 'bg-cyan-50 border-cyan-200 text-cyan-900 hover:bg-cyan-100'
                        }`}
                      >
                        <div className="truncate">{lib.name}</div>
                        <div className={`text-[10px] font-sans font-normal ${mutedText}`}>
                          {(lib.fields || []).filter((f) => !f.type.startsWith('layout_')).length} fields
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Contextual Field Suggestions */}
              {mode === 'token' && slotContext?.argKind === 'field' && suggestedFields.length > 0 && (
                <div className="space-y-1.5">
                  <div className={`text-[10.5px] font-bold uppercase tracking-wider ${mutedText}`}>
                    {matchedHintLib ? `Fields in ${matchedHintLib.name}` : 'Workspace Fields'}
                  </div>
                  <div className="grid grid-cols-1 min-[340px]:grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {suggestedFields.slice(0, 36).map((fld) => (
                      <button
                        key={`${fld.libName}_${fld.key}`}
                        type="button"
                        onClick={() => {
                          onPickToken(makeToken('A', 'string', JSON.stringify(fld.key)));
                          onClose();
                        }}
                        className={`text-left px-2.5 py-2 rounded-lg border font-mono text-[12px] font-semibold cursor-pointer ${
                          isDark
                            ? 'bg-cyan-950 border-cyan-800 text-cyan-200 hover:bg-cyan-900'
                            : 'bg-cyan-50 border-cyan-200 text-cyan-900 hover:bg-cyan-100'
                        }`}
                      >
                        <div className="truncate">{fld.label}</div>
                        <div className={`text-[10px] font-mono font-normal truncate ${mutedText}`}>
                          {fld.key}{matchedHintLib ? '' : ` · ${fld.libName}`}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Auto-discovered declared variables */}
              {filteredVars.length > 0 && (
                <div className="space-y-1.5">
                  <div className={`text-[10.5px] font-bold uppercase tracking-wider ${mutedText}`}>
                    Declared Variables (V)
                  </div>
                  <div className="grid grid-cols-1 min-[340px]:grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {filteredVars.map((vName) => (
                      <button
                        key={vName}
                        type="button"
                        onClick={() => {
                          if (mode === 'line') {
                            onPickLine({
                              id: snUid('ln'),
                              group: 'V',
                              kind: 'assign',
                              target: vName,
                              args: [[]],
                            });
                          } else {
                            onPickToken(makeToken('V', 'var', vName));
                          }
                          onClose();
                        }}
                        className={`text-left px-2.5 py-2 rounded-lg border font-mono text-[12px] font-semibold cursor-pointer ${
                          isDark
                            ? 'bg-emerald-950 border-emerald-800 text-emerald-200 hover:bg-emerald-900'
                            : 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                        }`}
                      >
                        <div className="truncate">{mode === 'line' ? `${vName} = __;` : vName}</div>
                        <div className={`text-[10px] font-sans font-normal ${mutedText}`}>
                          {mode === 'line' ? 'assign variable' : 'variable ref'}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Custom SDK Builder when viewing ALL or F */}
              {(groupFilter === 'ALL' || groupFilter === 'F') && (
                <div className={`p-2.5 rounded-xl border space-y-1.5 ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                  <div className={`text-[10.5px] font-bold uppercase tracking-wider ${mutedText}`}>
                    Custom SDK / Event Member (F)
                  </div>
                  <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-1.5">
                    <input
                      value={customSdkObj}
                      onChange={(e) => setCustomSdkObj(e.target.value)}
                      placeholder="object (event, Math, app)"
                      className={`h-8 px-2 rounded-lg border font-mono text-[11.5px] ${subtleBg}`}
                    />
                    <input
                      value={customSdkMember}
                      onChange={(e) => setCustomSdkMember(e.target.value)}
                      placeholder="member / event name"
                      className={`h-8 px-2 rounded-lg border font-mono text-[11.5px] ${subtleBg}`}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex gap-1">
                      {(['prop', 'method', 'event'] as SdkMemberKind[]).map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setCustomSdkKind(k)}
                          className={`h-7 px-2 rounded-md border text-[11px] font-semibold cursor-pointer ${
                            customSdkKind === k
                              ? 'bg-cyan-600 text-white border-cyan-600'
                              : subtleBg
                          }`}
                        >
                          {k}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={handleAddCustomSdk}
                      className="h-7 px-2.5 rounded-md bg-cyan-600 text-white text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Catalog Grid */}
              <div className="grid grid-cols-1 min-[340px]:grid-cols-2 sm:grid-cols-3 gap-1.5">
                {filteredItems.map((item) => {
                  const meta = GROUP_META[item.group];
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (mode === 'line' && item.makeLine) {
                          onPickLine(item.makeLine());
                          onClose();
                        } else if (mode === 'token' && item.makeToken) {
                          onPickToken(item.makeToken());
                          onClose();
                        }
                      }}
                      className={`text-left px-2.5 py-2 rounded-lg border transition-colors cursor-pointer ${
                        isDark
                          ? 'bg-slate-800 border-slate-700 hover:bg-slate-700'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: isDark ? meta.dotDark : meta.dotLight }}
                        />
                        <span className="font-mono text-[12px] font-semibold truncate">
                          {item.label}
                        </span>
                      </div>
                      <div className={`text-[10.5px] truncate mt-0.5 ${mutedText}`}>
                        {item.desc}
                      </div>
                    </button>
                  );
                })}
              </div>

              {filteredItems.length === 0 && filteredVars.length === 0 && (
                <div className={`py-8 text-center text-[12.5px] ${mutedText}`}>
                  No matching snippet blocks.
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* LineEditSheet                                                              */
/* -------------------------------------------------------------------------- */

export function LineEditSheet({
  open,
  line,
  allLines,
  libraries = [],
  isDark,
  onClose,
  onSave,
  onDelete,
}: {
  open: boolean;
  line: SnippetLine | null;
  allLines: SnippetLine[];
  libraries?: LibraryDef[];
  isDark: boolean;
  onClose: () => void;
  onSave: (patch: Partial<SnippetLine>) => void;
  onDelete: () => void;
}) {
  const [target, setTarget] = useState('');
  const [varType, setVarType] = useState<'var' | 'const'>('var');
  const [hasInit, setHasInit] = useState(true);
  const [callName, setCallName] = useState('');
  const [keyword, setKeyword] = useState('if');
  const [text, setText] = useState('');
  const [sdkObj, setSdkObj] = useState('app');
  const [sdkMember, setSdkMember] = useState('');
  const [memberKind, setMemberKind] = useState<SdkMemberKind>('method');
  const [sdkLibArg, setSdkLibArg] = useState('');
  const [sdkFieldArg, setSdkFieldArg] = useState('');
  const [muted, setMuted] = useState(false);
  const [note, setNote] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);

  const declaredVars = useMemo(() => discoverDeclaredVars(allLines), [allLines]);

  const unquoteArg = (slot?: SnippetToken[]) => {
    const raw = slot?.[0]?.text || '';
    if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
      return raw.slice(1, -1);
    }
    return raw;
  };

  React.useEffect(() => {
    if (open && line) {
      setTarget(line.target || '');
      setVarType(line.varType || 'var');
      setHasInit(Boolean(line.hasInit));
      setCallName(line.callName || '');
      setKeyword(line.keyword || 'if');
      setText(line.text || '');
      setSdkObj(line.sdkObj || 'app');
      setSdkMember(line.sdkMember || '');
      setMemberKind(line.memberKind || 'method');
      const kinds = getSdkArgKinds(line.sdkObj, line.sdkMember);
      const libIdx = kinds.indexOf('library');
      const fieldIdx = kinds.indexOf('field');
      setSdkLibArg(libIdx >= 0 ? unquoteArg(line.args?.[libIdx]) : '');
      setSdkFieldArg(fieldIdx >= 0 ? unquoteArg(line.args?.[fieldIdx]) : '');
      setMuted(Boolean(line.muted));
      setNote(line.note || '');
      setConfirmDel(false);
    }
  }, [open, line]);

  if (!open || !line) return null;

  const surface = isDark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900';
  const inputCls = isDark
    ? 'bg-slate-800 border-slate-700 text-slate-100 placeholder:text-slate-500'
    : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';
  const meta = GROUP_META[line.group];

  const handleSave = () => {
    const patch: Partial<SnippetLine> = { muted, note: note.trim() || undefined };
    if (line.kind === 'declare') {
      patch.varType = varType;
      patch.target = target.trim() || 'x';
      patch.hasInit = hasInit;
      if (hasInit && (!line.args || line.args.length === 0)) patch.args = [[]];
    } else if (line.kind === 'assign' || line.kind === 'input') {
      patch.target = target.trim() || 'x';
    } else if (line.kind === 'call') {
      patch.callName = callName.trim() || 'print';
    } else if (line.kind === 'comment' || line.kind === 'literal' || line.kind === 'raw') {
      patch.text = text;
    } else if (line.kind === 'sdk') {
      const nextObj = sdkObj.trim() || 'app';
      const nextMember = sdkMember.trim() || 'member';
      patch.sdkObj = nextObj;
      patch.sdkMember = nextMember;
      patch.memberKind = memberKind;
      if (memberKind === 'prop') {
        patch.args = [];
      } else {
        const kinds = getSdkArgKinds(nextObj, nextMember);
        const nextArgs = (line.args || []).map((a) => [...a]);
        while (nextArgs.length < Math.max(1, kinds.length)) nextArgs.push([]);
        const libIdx = kinds.indexOf('library');
        if (libIdx >= 0 && sdkLibArg.trim()) {
          nextArgs[libIdx] = [makeToken('A', 'string', JSON.stringify(sdkLibArg.trim()))];
        }
        const fieldIdx = kinds.indexOf('field');
        if (fieldIdx >= 0 && sdkFieldArg.trim()) {
          nextArgs[fieldIdx] = [makeToken('A', 'string', JSON.stringify(sdkFieldArg.trim()))];
        }
        patch.args = nextArgs;
      }
    } else if (line.kind === 'control') {
      patch.keyword = keyword;
      if (keyword === 'function') {
        patch.target = target.trim() || 'myFunc';
      }
      if (keyword === 'else') {
        patch.args = [];
      } else if (!line.args || line.args.length === 0) {
        patch.args = [[]];
      }
    }
    onSave(patch);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{ backgroundColor: 'rgba(2, 6, 23, 0.55)' }}
      onClick={onClose}
    >
      <div
        className={`w-full sm:max-w-md max-h-[88dvh] rounded-t-2xl sm:rounded-2xl border shadow-2xl flex flex-col overflow-hidden ${surface}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`px-3.5 py-2.5 border-b flex items-center justify-between gap-2 shrink-0 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="px-2 py-0.5 rounded-md border text-[11px] font-bold shrink-0"
              style={{
                backgroundColor: isDark ? meta.badgeBgDark : meta.badgeBgLight,
                color: isDark ? meta.badgeTextDark : meta.badgeTextLight,
                borderColor: isDark ? meta.badgeBorderDark : meta.badgeBorderLight,
              }}
            >
              {meta.code}
            </span>
            <h3 className="text-[14px] font-bold truncate">Edit Line</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close line editor"
            className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center cursor-pointer ${inputCls}`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {line.kind === 'declare' && (
            <>
              <div className="space-y-1">
                <label className={`text-[11px] font-semibold ${mutedText}`}>Declaration Keyword</label>
                <div className="flex gap-1.5">
                  {(['var', 'const'] as const).map((kw) => (
                    <button
                      key={kw}
                      type="button"
                      onClick={() => setVarType(kw)}
                      className={`h-8 px-3 rounded-lg border font-mono text-[12px] font-bold cursor-pointer ${
                        varType === kw ? 'bg-emerald-600 text-white border-emerald-600' : inputCls
                      }`}
                    >
                      {kw}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1">
                <label className={`text-[11px] font-semibold ${mutedText}`}>Variable Name</label>
                <input
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  className={`w-full h-9 px-2.5 rounded-lg border font-mono text-[13px] ${inputCls}`}
                />
              </div>
              <label className="flex items-center gap-2 text-[12.5px] font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={hasInit}
                  onChange={(e) => setHasInit(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600"
                />
                <span>Include initial value (<code className="font-mono">= __</code>)</span>
              </label>
            </>
          )}

          {(line.kind === 'assign' || line.kind === 'input') && (
            <div className="space-y-1.5">
              <label className={`text-[11px] font-semibold ${mutedText}`}>Target Variable</label>
              <input
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                className={`w-full h-9 px-2.5 rounded-lg border font-mono text-[13px] ${inputCls}`}
              />
              {declaredVars.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {declaredVars.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setTarget(v)}
                      className={`h-7 px-2 rounded-md border font-mono text-[11px] font-semibold cursor-pointer ${
                        target === v
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : isDark
                            ? 'bg-emerald-950 border-emerald-800 text-emerald-300'
                            : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      }`}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {line.kind === 'call' && (
            <div className="space-y-1">
              <label className={`text-[11px] font-semibold ${mutedText}`}>Function Name</label>
              <input
                value={callName}
                onChange={(e) => setCallName(e.target.value)}
                className={`w-full h-9 px-2.5 rounded-lg border font-mono text-[13px] ${inputCls}`}
              />
            </div>
          )}

          {(line.kind === 'comment' || line.kind === 'literal' || line.kind === 'raw') && (
            <div className="space-y-1">
              <label className={`text-[11px] font-semibold ${mutedText}`}>
                {line.kind === 'comment' ? 'Comment Text' : 'Code / Literal'}
              </label>
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                className={`w-full h-9 px-2.5 rounded-lg border font-mono text-[13px] ${inputCls}`}
              />
            </div>
          )}

          {line.kind === 'sdk' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className={`text-[11px] font-semibold ${mutedText}`}>SDK Object</label>
                  <input
                    value={sdkObj}
                    onChange={(e) => setSdkObj(e.target.value)}
                    className={`w-full h-9 px-2.5 rounded-lg border font-mono text-[12.5px] ${inputCls}`}
                  />
                </div>
                <div className="space-y-1">
                  <label className={`text-[11px] font-semibold ${mutedText}`}>Member / Event</label>
                  <input
                    value={sdkMember}
                    onChange={(e) => setSdkMember(e.target.value)}
                    className={`w-full h-9 px-2.5 rounded-lg border font-mono text-[12.5px] ${inputCls}`}
                  />
                </div>
              </div>
              <div className="flex gap-1.5">
                {(['prop', 'method', 'event'] as SdkMemberKind[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setMemberKind(k)}
                    className={`h-8 px-3 rounded-lg border text-[12px] font-semibold cursor-pointer ${
                      memberKind === k ? 'bg-cyan-600 text-white border-cyan-600' : inputCls
                    }`}
                  >
                    {k}
                  </button>
                ))}
              </div>
              {(() => {
                const kinds = getSdkArgKinds(sdkObj.trim(), sdkMember.trim());
                const needsLib = kinds.includes('library');
                const needsField = kinds.includes('field');
                if (!needsLib && !needsField) return null;
                const matchedLib = libraries.find(
                  (l) => l.name.toLowerCase() === sdkLibArg.trim().toLowerCase()
                );
                const fieldOpts = matchedLib
                  ? (matchedLib.fields || []).filter((f) => !f.type.startsWith('layout_'))
                  : libraries.flatMap((l) =>
                      (l.fields || [])
                        .filter((f) => !f.type.startsWith('layout_'))
                        .map((f) => ({ ...f, label: `${f.label} (${l.name})` }))
                    );
                return (
                  <div className="space-y-2 pt-1">
                    {needsLib && (
                      <div className="space-y-1">
                        <label className={`text-[11px] font-semibold ${mutedText}`}>Target Library</label>
                        <select
                          value={sdkLibArg}
                          onChange={(e) => {
                            setSdkLibArg(e.target.value);
                            setSdkFieldArg('');
                          }}
                          className={`w-full h-9 px-2.5 rounded-lg border text-[12.5px] ${inputCls}`}
                        >
                          <option value="">Choose library…</option>
                          {libraries.map((lib) => (
                            <option key={lib.id} value={lib.name}>
                              {lib.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    {needsField && (
                      <div className="space-y-1">
                        <label className={`text-[11px] font-semibold ${mutedText}`}>
                          Target Field{matchedLib ? ` (${matchedLib.name})` : ''}
                        </label>
                        <select
                          value={sdkFieldArg}
                          onChange={(e) => setSdkFieldArg(e.target.value)}
                          className={`w-full h-9 px-2.5 rounded-lg border text-[12.5px] ${inputCls}`}
                        >
                          <option value="">Choose field…</option>
                          {fieldOpts.map((f, idx) => (
                            <option key={`${f.key}_${idx}`} value={f.key}>
                              {f.label} ({f.key})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {line.kind === 'control' && (
            <div className="space-y-2.5">
              <div className="space-y-1">
                <label className={`text-[11px] font-semibold ${mutedText}`}>Control Keyword</label>
                <div className="flex flex-wrap gap-1.5">
                  {CONTROL_TEMPLATES.map((ct) => (
                    <button
                      key={ct.keyword}
                      type="button"
                      onClick={() => setKeyword(ct.keyword)}
                      className={`h-8 px-2.5 rounded-lg border font-mono text-[12px] font-semibold cursor-pointer ${
                        keyword === ct.keyword ? 'bg-violet-600 text-white border-violet-600' : inputCls
                      }`}
                    >
                      {ct.keyword}
                    </button>
                  ))}
                </div>
              </div>
              {keyword === 'function' && (
                <div className="space-y-1">
                  <label className={`text-[11px] font-semibold ${mutedText}`}>Function Name</label>
                  <input
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                    className={`w-full h-9 px-2.5 rounded-lg border font-mono text-[13px] ${inputCls}`}
                  />
                </div>
              )}
            </div>
          )}

          {/* Note & Mute */}
          <div className="space-y-1">
            <label className={`text-[11px] font-semibold ${mutedText}`}>Inline Note (optional)</label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Short reminder shown next to line"
              className={`w-full h-9 px-2.5 rounded-lg border text-[12.5px] ${inputCls}`}
            />
          </div>

          <label className="flex items-center gap-2 text-[12.5px] font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={muted}
              onChange={(e) => setMuted(e.target.checked)}
              className="w-4 h-4 accent-amber-500"
            />
            <span>Mute / comment out line during execution</span>
          </label>
        </div>

        {/* Footer */}
        <div className={`px-3.5 py-2.5 border-t flex items-center justify-between gap-2 shrink-0 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
          {confirmDel ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onDelete();
                  onClose();
                }}
                className="h-9 px-3 rounded-lg bg-rose-600 text-white text-[12.5px] font-bold cursor-pointer"
              >
                Confirm Delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmDel(false)}
                className={`h-9 px-2.5 rounded-lg border text-[12px] cursor-pointer ${inputCls}`}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDel(true)}
              className={`h-9 px-3 rounded-lg border text-[12.5px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                isDark ? 'border-rose-800 bg-rose-950 text-rose-300' : 'border-rose-200 bg-rose-50 text-rose-700'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSave}
            className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[12.5px] font-bold cursor-pointer"
          >
            Save Line
          </button>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SnippetDocsModal (Switcher, Rename, Templates, Copy Code, JSON I/O)        */
/* -------------------------------------------------------------------------- */

export function SnippetDocsModal({
  open,
  isDark,
  docName,
  lines,
  workflows,
  activeWorkflowId,
  onClose,
  onRename,
  onLoadTemplate,
  onSwitchWorkflow,
  onImportJson,
}: {
  open: boolean;
  isDark: boolean;
  docName: string;
  lines: SnippetLine[];
  workflows: FlowWorkflow[];
  activeWorkflowId: string;
  onClose: () => void;
  onRename: (name: string) => void;
  onLoadTemplate: (tpl: SnippetTemplate) => void;
  onSwitchWorkflow: (wf: FlowWorkflow) => void;
  onImportJson: (parsed: SnippetLine[], importedName?: string) => void;
}) {
  const [nameDraft, setNameDraft] = useState(docName);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (open) {
      setNameDraft(docName);
      setCopied(false);
      setError(null);
    }
  }, [open, docName]);

  if (!open) return null;

  const surface = isDark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900';
  const inputCls = isDark ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-slate-50 border-slate-200 text-slate-900';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';

  const handleCopyCode = async () => {
    const code = serializeSnippetToCode(lines);
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Clipboard unavailable in this browser.');
    }
  };

  const handleExportJson = () => {
    const payload = JSON.stringify({ name: docName, snippetLines: lines }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(docName || 'workflow').replace(/[^a-z0-9_-]/gi, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        const list = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed.snippetLines)
            ? parsed.snippetLines
            : Array.isArray(parsed.lines)
              ? parsed.lines
              : null;
        if (!list) {
          setError('JSON does not contain snippet lines.');
          return;
        }
        onImportJson(list as SnippetLine[], typeof parsed.name === 'string' ? parsed.name : undefined);
        onClose();
      } catch {
        setError('Invalid JSON file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{ backgroundColor: 'rgba(2, 6, 23, 0.55)' }}
      onClick={onClose}
    >
      <div
        className={`w-full sm:max-w-lg max-h-[88dvh] rounded-t-2xl sm:rounded-2xl border shadow-2xl flex flex-col overflow-hidden ${surface}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`px-3.5 py-2.5 border-b flex items-center justify-between gap-2 shrink-0 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
          <div className="flex items-center gap-2">
            <FileCode2 className="w-4 h-4 text-blue-500" />
            <h3 className="text-[14px] font-bold">Workflows &amp; Templates</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center cursor-pointer ${inputCls}`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
          {error && (
            <div className={`p-2.5 rounded-lg border text-[12px] ${isDark ? 'bg-rose-950 border-rose-800 text-rose-200' : 'bg-rose-50 border-rose-200 text-rose-700'}`}>
              {error}
            </div>
          )}

          {/* Rename */}
          <div className="space-y-1.5">
            <div className={`text-[10.5px] font-bold uppercase tracking-wider ${mutedText}`}>
              Workflow Name
            </div>
            <div className="flex gap-1.5">
              <input
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                className={`flex-1 min-w-0 h-9 px-2.5 rounded-lg border text-[13px] ${inputCls}`}
              />
              <button
                type="button"
                onClick={() => {
                  onRename(nameDraft.trim() || 'Untitled Workflow');
                }}
                className="h-9 px-3 rounded-lg bg-blue-600 text-white text-[12px] font-semibold shrink-0 cursor-pointer"
              >
                Rename
              </button>
            </div>
          </div>

          {/* Code & JSON actions */}
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={handleCopyCode}
              className={`h-8 px-3 rounded-lg border text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${inputCls}`}
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied Code' : 'Copy Code'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className={`h-8 px-3 rounded-lg border text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${inputCls}`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export JSON</span>
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className={`h-8 px-3 rounded-lg border text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${inputCls}`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import JSON</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={handleFileImport}
            />
          </div>

          {/* Starter Templates */}
          <div className="space-y-1.5">
            <div className={`text-[10.5px] font-bold uppercase tracking-wider ${mutedText}`}>
              Load Template
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
              {SNIPPET_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    onLoadTemplate(tpl);
                    onClose();
                  }}
                  className={`text-left p-2.5 rounded-xl border cursor-pointer ${
                    isDark ? 'bg-slate-800 border-slate-700 hover:bg-slate-700' : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <div className="text-[12.5px] font-bold">{tpl.name}</div>
                  <div className={`text-[10.5px] mt-0.5 ${mutedText}`}>{tpl.description}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Saved Workflows */}
          {workflows.length > 0 && (
            <div className="space-y-1.5">
              <div className={`text-[10.5px] font-bold uppercase tracking-wider ${mutedText}`}>
                Saved Workflows ({workflows.length})
              </div>
              <div className="space-y-1 max-h-48 overflow-y-auto">
                {workflows.map((wf) => {
                  const active = wf.id === activeWorkflowId;
                  return (
                    <button
                      key={wf.id}
                      type="button"
                      onClick={() => {
                        onSwitchWorkflow(wf);
                        onClose();
                      }}
                      className={`w-full text-left px-3 py-2 rounded-lg border flex items-center justify-between gap-2 cursor-pointer ${
                        active
                          ? isDark
                            ? 'bg-blue-950 border-blue-700 text-blue-200'
                            : 'bg-blue-50 border-blue-300 text-blue-800'
                          : isDark
                            ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                            : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      <span className="text-[12.5px] font-semibold truncate">{wf.name}</span>
                      {active && <span className="text-[10px] font-bold uppercase shrink-0">Active</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
