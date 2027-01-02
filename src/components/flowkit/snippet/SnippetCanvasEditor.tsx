/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  ClipboardPaste,
  Copy,
  Eraser,
  Eye,
  EyeOff,
  IndentDecrease,
  IndentIncrease,
  Moon,
  Pencil,
  Play,
  Plus,
  Redo2,
  Save,
  Sun,
  Trash2,
  Undo2,
  VolumeX,
} from 'lucide-react';
import type { LibraryDef } from '../../../types/database';
import type { FlowWorkflow } from '../types';
import {
  GROUP_META,
  NestedSlotStep,
  SdkArgKind,
  SnippetLine,
  SnippetTemplate,
  SnippetToken,
  TokenSlotRef,
  getSdkArgKinds,
  makeToken,
} from './snippetTypes';
import {
  cloneLine,
  collectFoldableLineIds,
  deleteLineById,
  deleteTokenAtRef,
  findLineById,
  findTokenAtRef,
  indentLine,
  insertLineAt,
  insertTokenAtRef,
  isSemicolonLine,
  moveLineVertical,
  moveTokenAtRef,
  outdentLine,
  serializeSnippetToCode,
  setAllCollapsed,
  setTokenListAtRef,
  updateLineById,
  updateTokenAtRef,
} from './snippetTree';
import { LineEditSheet, SnippetDocsModal, SnippetPickerSheet } from './SnippetSheets';
import { SnippetRunDrawer } from './SnippetRunDrawer';

interface HistoryState {
  past: SnippetLine[][];
  present: SnippetLine[];
  future: SnippetLine[][];
}

function sameTokenRef(a: TokenSlotRef | null, b: TokenSlotRef | null): boolean {
  if (!a || !b) return false;
  if (a.lineId !== b.lineId || a.argIndex !== b.argIndex || a.selectedTokenId !== b.selectedTokenId) {
    return false;
  }
  if (a.nested.length !== b.nested.length) return false;
  return a.nested.every(
    (s, i) => s.tokenId === b.nested[i].tokenId && s.argIndex === b.nested[i].argIndex
  );
}

export function SnippetCanvasEditor({
  workflow,
  workflows,
  libraries = [],
  isDark,
  onToggleTheme,
  onBack,
  onSave,
  onRename,
  onSwitchWorkflow,
}: {
  workflow: FlowWorkflow;
  workflows: FlowWorkflow[];
  libraries?: LibraryDef[];
  isDark: boolean;
  onToggleTheme: () => void;
  onBack: () => void;
  onSave: (lines: SnippetLine[], name?: string) => void;
  onRename: (name: string) => void;
  onSwitchWorkflow: (wf: FlowWorkflow) => void;
}) {
  const initialLines = useMemo<SnippetLine[]>(
    () => (Array.isArray(workflow.snippetLines) ? workflow.snippetLines : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workflow.id]
  );

  const [history, setHistory] = useState<HistoryState>({
    past: [],
    present: initialLines,
    future: [],
  });
  const lines = history.present;

  const [dirty, setDirty] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [copiedFlash, setCopiedFlash] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);

  // Separate selection state vs open sheet/picker state
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null);
  const [selectedTokenRef, setSelectedTokenRef] = useState<TokenSlotRef | null>(null);
  const [tokenSlotRef, setTokenSlotRef] = useState<TokenSlotRef | null>(null);
  const [pickerMode, setPickerMode] = useState<'line' | 'token' | 'edit_token'>('line');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [lineInsertTarget, setLineInsertTarget] = useState<{ parentId: string | null; index: number }>({
    parentId: null,
    index: initialLines.length,
  });

  const [lineEditOpen, setLineEditOpen] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);
  const [runOpen, setRunOpen] = useState(false);
  const [activeRunLineId, setActiveRunLineId] = useState<string | null>(null);
  const [clipboardLine, setClipboardLine] = useState<SnippetLine | null>(null);
  const [blankConfirm, setBlankConfirm] = useState(false);
  const blankTimerRef = useRef<number | null>(null);
  const [slotContext, setSlotContext] = useState<{ argKind?: SdkArgKind; libraryHint?: string } | null>(null);
  const [dropdownSlot, setDropdownSlot] = useState<{
    lineId: string;
    argIndex: number;
    nested: NestedSlotStep[];
    argKind: 'library' | 'field';
    libraryHint?: string;
    x: number;
    y: number;
  } | null>(null);

  // Close inline dropdown on Escape
  useEffect(() => {
    if (!dropdownSlot) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDropdownSlot(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dropdownSlot]);

  // Reset editor when switching active workflow
  useEffect(() => {
    const next = Array.isArray(workflow.snippetLines) ? workflow.snippetLines : [];
    setHistory({ past: [], present: next, future: [] });
    setDirty(false);
    setSelectedLineId(null);
    setSelectedTokenRef(null);
    setTokenSlotRef(null);
    setSlotContext(null);
    setDropdownSlot(null);
    setPickerOpen(false);
    setLineEditOpen(false);
    setBlankConfirm(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workflow.id]);

  const commitLines = useCallback((nextLines: SnippetLine[]) => {
    setHistory((prev) => ({
      past: [...prev.past.slice(-49), prev.present],
      present: nextLines,
      future: [],
    }));
    setDirty(true);
  }, []);

  const handleUndo = () => {
    setHistory((prev) => {
      if (prev.past.length === 0) return prev;
      const previous = prev.past[prev.past.length - 1];
      return {
        past: prev.past.slice(0, -1),
        present: previous,
        future: [prev.present, ...prev.future.slice(0, 49)],
      };
    });
    setSelectedTokenRef(null);
    setDirty(true);
  };

  const handleRedo = () => {
    setHistory((prev) => {
      if (prev.future.length === 0) return prev;
      const next = prev.future[0];
      return {
        past: [...prev.past.slice(-49), prev.present],
        present: next,
        future: prev.future.slice(1),
      };
    });
    setSelectedTokenRef(null);
    setDirty(true);
  };

  const handleSave = () => {
    onSave(lines);
    setDirty(false);
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 1600);
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(serializeSnippetToCode(lines));
      setCopiedFlash(true);
      window.setTimeout(() => setCopiedFlash(false), 1600);
    } catch {
      // ignore
    }
  };

  const foldableIds = useMemo(() => collectFoldableLineIds(lines), [lines]);
  const allCollapsed = useMemo(() => {
    if (foldableIds.length === 0) return false;
    return foldableIds.every((id) => Boolean(findLineById(lines, id)?.collapsed));
  }, [foldableIds, lines]);

  const handleToggleFoldAll = () => {
    if (foldableIds.length === 0) return;
    commitLines(setAllCollapsed(lines, !allCollapsed));
  };

  const openAddLinePicker = (parentId: string | null, index: number) => {
    setLineInsertTarget({ parentId, index });
    setTokenSlotRef(null);
    setSlotContext(null);
    setDropdownSlot(null);
    setPickerMode('line');
    setPickerOpen(true);
  };

  const openTokenSlotPicker = (
    ref: TokenSlotRef,
    ctx?: { argKind?: SdkArgKind; libraryHint?: string }
  ) => {
    setSelectedLineId(ref.lineId);
    setSelectedTokenRef(null);
    setTokenSlotRef(ref);
    setSlotContext(ctx || null);
    setDropdownSlot(null);
    setPickerMode('token');
    setPickerOpen(true);
  };

  const unquoteTokenText = (slot?: SnippetToken[]): string => {
    if (!slot || slot.length === 0) return '';
    const first = slot[0];
    if (!first) return '';
    if (first.kind === 'string') {
      try {
        const parsed = JSON.parse(first.text);
        if (typeof parsed === 'string') return parsed.trim();
      } catch {
        return first.text.replace(/^["'`]|["'`]$/g, '').trim();
      }
    }
    return first.text.trim();
  };

  const findLibraryMatch = (hint?: string): LibraryDef | undefined => {
    if (!hint) return undefined;
    const h = hint.trim().toLowerCase();
    return libraries.find((l) => l.name.toLowerCase() === h || l.id.toLowerCase() === h);
  };

  const openInlineDropdown = (
    e: React.MouseEvent,
    payload: {
      lineId: string;
      argIndex: number;
      nested: NestedSlotStep[];
      argKind: 'library' | 'field';
      libraryHint?: string;
    }
  ) => {
    e.stopPropagation();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const maxW = 248;
    const x = Math.max(8, Math.min(rect.left, window.innerWidth - maxW - 8));
    const y = Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - 280));
    setSelectedLineId(payload.lineId);
    setSelectedTokenRef(null);
    setDropdownSlot({ ...payload, x, y });
  };

  const applyInlineDropdownValue = (value: string) => {
    if (!dropdownSlot) return;
    commitLines(
      setTokenListAtRef(
        lines,
        {
          lineId: dropdownSlot.lineId,
          argIndex: dropdownSlot.argIndex,
          nested: dropdownSlot.nested,
        },
        () => [makeToken('A', 'string', JSON.stringify(value))]
      )
    );
    setDropdownSlot(null);
  };

  const handleOpenEdit = () => {
    if (selectedTokenRef && findTokenAtRef(lines, selectedTokenRef)) {
      setTokenSlotRef(selectedTokenRef);
      setPickerMode('edit_token');
      setPickerOpen(true);
    } else if (selectedLineId && findLineById(lines, selectedLineId)) {
      setLineEditOpen(true);
    }
  };

  const handleDeleteSelected = () => {
    if (selectedTokenRef && findTokenAtRef(lines, selectedTokenRef)) {
      commitLines(deleteTokenAtRef(lines, selectedTokenRef));
      setSelectedTokenRef(null);
      return;
    }
    if (selectedLineId) {
      commitLines(deleteLineById(lines, selectedLineId));
      setSelectedLineId(null);
      setSelectedTokenRef(null);
    }
  };

  const handleCopyLine = () => {
    if (!selectedLineId) return;
    const found = findLineById(lines, selectedLineId);
    if (found) setClipboardLine(cloneLine(found));
  };

  const handlePasteLine = () => {
    if (!clipboardLine) return;
    const cloned = cloneLine(clipboardLine);
    commitLines(insertLineAt(lines, null, lines.length, cloned));
    setSelectedLineId(cloned.id);
    setSelectedTokenRef(null);
  };

  const handleMuteToggle = () => {
    if (!selectedLineId) return;
    commitLines(updateLineById(lines, selectedLineId, (ln) => ({ ...ln, muted: !ln.muted })));
  };

  const handleBlankConfirm = () => {
    if (!blankConfirm) {
      setBlankConfirm(true);
      if (blankTimerRef.current) window.clearTimeout(blankTimerRef.current);
      blankTimerRef.current = window.setTimeout(() => setBlankConfirm(false), 3000);
      return;
    }
    if (blankTimerRef.current) window.clearTimeout(blankTimerRef.current);
    setBlankConfirm(false);
    commitLines([]);
    setSelectedLineId(null);
    setSelectedTokenRef(null);
  };

  const selectedLine = selectedLineId ? findLineById(lines, selectedLineId) : null;
  const editingToken = tokenSlotRef ? findTokenAtRef(lines, tokenSlotRef) : null;

  /* ------------------------------------------------------------------------ */
  /* Theme Helpers (Pure HEX, zero opacity-slash modifiers)                   */
  /* ------------------------------------------------------------------------ */

  const pageBg = isDark ? 'bg-slate-950 text-slate-100' : 'bg-white text-slate-900';
  const barBg = isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200';
  const btnCls = isDark
    ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100';
  const gutterLineColor = isDark ? '#334155' : '#cbd5e1';

  /* ------------------------------------------------------------------------ */
  /* Token Renderer (syntax-highlighted monospace, NO card chrome)            */
  /* ------------------------------------------------------------------------ */

  const renderTokenSlot = (
    lineId: string,
    argIndex: number,
    nested: NestedSlotStep[],
    tokens: SnippetToken[],
    options?: {
      insideNestedOp?: boolean;
      placeholder?: string;
      slotContext?: { argKind?: SdkArgKind; libraryHint?: string };
    }
  ): React.ReactNode => {
    const insideNestedOp = Boolean(options?.insideNestedOp);
    const placeholder = options?.placeholder || '__';
    const ctx = options?.slotContext;

    if (!tokens || tokens.length === 0) {
      if (previewMode) return <span className={isDark ? 'text-slate-600' : 'text-slate-400'}>{placeholder}</span>;
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openTokenSlotPicker({ lineId, argIndex, nested, insertIndex: 0 }, ctx);
          }}
          className={`px-1.5 py-0.5 rounded border border-dashed font-mono text-[11.5px] leading-none cursor-pointer ${
            isDark
              ? 'border-slate-600 text-slate-400 hover:border-blue-400 hover:text-blue-300'
              : 'border-slate-300 text-slate-500 hover:border-blue-500 hover:text-blue-600'
          }`}
        >
          + {placeholder}
        </button>
      );
    }

    return (
      <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
        {tokens.map((tok, tIdx) => {
          const ref: TokenSlotRef = { lineId, argIndex, nested, selectedTokenId: tok.id };
          const isSel = sameTokenRef(selectedTokenRef, ref);
          const selectOnly = (e: React.MouseEvent) => {
            e.stopPropagation();
            setSelectedLineId(lineId);
            setSelectedTokenRef(ref);
          };

          const selRing = isSel
            ? isDark
              ? 'ring-2 ring-blue-400 bg-blue-950 rounded px-0.5'
              : 'ring-2 ring-blue-500 bg-blue-100 rounded px-0.5'
            : 'rounded px-0.5';

          if (tok.kind === 'group') {
            return (
              <span
                key={tok.id}
                onClick={selectOnly}
                className={`inline-flex items-center gap-0.5 cursor-pointer ${selRing}`}
              >
                <span className={isDark ? 'text-rose-400' : 'text-rose-600'}>(</span>
                {renderTokenSlot(
                  lineId,
                  argIndex,
                  [...nested, { tokenId: tok.id, argIndex: 0 }],
                  tok.args?.[0] || [],
                  { insideNestedOp: true, placeholder: '__' }
                )}
                <span className={isDark ? 'text-rose-400' : 'text-rose-600'}>)</span>
              </span>
            );
          }

          if (tok.kind === 'binary') {
            return (
              <span
                key={tok.id}
                onClick={selectOnly}
                className={`inline-flex items-center gap-1 cursor-pointer ${selRing}`}
              >
                {renderTokenSlot(
                  lineId,
                  argIndex,
                  [...nested, { tokenId: tok.id, argIndex: 0 }],
                  tok.args?.[0] || [],
                  { insideNestedOp: true, placeholder: '__' }
                )}
                <span className={isDark ? 'text-rose-400 font-bold' : 'text-rose-600 font-bold'}>
                  {tok.text}
                </span>
                {renderTokenSlot(
                  lineId,
                  argIndex,
                  [...nested, { tokenId: tok.id, argIndex: 1 }],
                  tok.args?.[1] || [],
                  { insideNestedOp: true, placeholder: '__' }
                )}
              </span>
            );
          }

          if (tok.kind === 'unary') {
            const operandEl = renderTokenSlot(
              lineId,
              argIndex,
              [...nested, { tokenId: tok.id, argIndex: 0 }],
              tok.args?.[0] || [],
              { insideNestedOp: true, placeholder: '__' }
            );
            return (
              <span
                key={tok.id}
                onClick={selectOnly}
                className={`inline-flex items-center gap-0.5 cursor-pointer ${selRing}`}
              >
                {tok.unary === 'postfix' ? (
                  <>
                    {operandEl}
                    <span className={isDark ? 'text-rose-400 font-bold' : 'text-rose-600 font-bold'}>{tok.text}</span>
                  </>
                ) : (
                  <>
                    <span className={isDark ? 'text-rose-400 font-bold' : 'text-rose-600 font-bold'}>{tok.text}</span>
                    {operandEl}
                  </>
                )}
              </span>
            );
          }

          if (tok.kind === 'ternary') {
            return (
              <span
                key={tok.id}
                onClick={selectOnly}
                className={`inline-flex items-center gap-1 cursor-pointer ${selRing}`}
              >
                {renderTokenSlot(
                  lineId,
                  argIndex,
                  [...nested, { tokenId: tok.id, argIndex: 0 }],
                  tok.args?.[0] || [],
                  { insideNestedOp: true, placeholder: 'cond' }
                )}
                <span className={isDark ? 'text-rose-400 font-bold' : 'text-rose-600 font-bold'}>?</span>
                {renderTokenSlot(
                  lineId,
                  argIndex,
                  [...nested, { tokenId: tok.id, argIndex: 1 }],
                  tok.args?.[1] || [],
                  { insideNestedOp: true, placeholder: 'yes' }
                )}
                <span className={isDark ? 'text-rose-400 font-bold' : 'text-rose-600 font-bold'}>:</span>
                {renderTokenSlot(
                  lineId,
                  argIndex,
                  [...nested, { tokenId: tok.id, argIndex: 2 }],
                  tok.args?.[2] || [],
                  { insideNestedOp: true, placeholder: 'no' }
                )}
              </span>
            );
          }

          if (tok.kind === 'call') {
            const callArgs = tok.args || [[]];
            return (
              <span
                key={tok.id}
                onClick={selectOnly}
                className={`inline-flex items-center gap-0.5 cursor-pointer ${selRing}`}
              >
                <span className={isDark ? 'text-blue-400 font-semibold' : 'text-blue-600 font-semibold'}>
                  {tok.text}
                </span>
                <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>(</span>
                {callArgs.map((argTokens, aIdx) => (
                  <React.Fragment key={aIdx}>
                    {aIdx > 0 && <span className={isDark ? 'text-slate-400 mr-0.5' : 'text-slate-500 mr-0.5'}>,</span>}
                    {renderTokenSlot(
                      lineId,
                      argIndex,
                      [...nested, { tokenId: tok.id, argIndex: aIdx }],
                      argTokens,
                      { insideNestedOp: false, placeholder: 'value' }
                    )}
                  </React.Fragment>
                ))}
                <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>)</span>
              </span>
            );
          }

          if (tok.kind === 'sdk') {
            const sdkArgs = tok.args || [];
            const argKinds = getSdkArgKinds(tok.sdkObj, tok.text);
            return (
              <span
                key={tok.id}
                onClick={selectOnly}
                className={`inline-flex items-center gap-0.5 cursor-pointer ${selRing}`}
              >
                <span className={isDark ? 'text-cyan-400 font-semibold' : 'text-cyan-700 font-semibold'}>
                  {tok.sdkObj ? `${tok.sdkObj}.${tok.text}` : tok.text}
                </span>
                {tok.memberKind !== 'prop' && (
                  <>
                    <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>(</span>
                    {sdkArgs.map((argTokens, aIdx) => {
                      const argKind = argKinds[aIdx];
                      const libHint =
                        argKind === 'field' && argKinds[0] === 'library'
                          ? unquoteTokenText(sdkArgs[0])
                          : undefined;
                      const slotNested = [...nested, { tokenId: tok.id, argIndex: aIdx }];
                      const showPickerChevron =
                        !previewMode && (argKind === 'library' || argKind === 'field');
                      return (
                        <React.Fragment key={aIdx}>
                          {aIdx > 0 && <span className={isDark ? 'text-slate-400 mr-0.5' : 'text-slate-500 mr-0.5'}>,</span>}
                          <span className="inline-flex items-center gap-0.5">
                            {renderTokenSlot(lineId, argIndex, slotNested, argTokens, {
                              insideNestedOp: false,
                              placeholder: argKind || 'value',
                              slotContext: argKind ? { argKind, libraryHint: libHint } : undefined,
                            })}
                            {showPickerChevron && (
                              <button
                                type="button"
                                title={argKind === 'library' ? 'Select library' : 'Select field'}
                                aria-label={argKind === 'library' ? 'Select library' : 'Select field'}
                                onClick={(e) =>
                                  openInlineDropdown(e, {
                                    lineId,
                                    argIndex,
                                    nested: slotNested,
                                    argKind,
                                    libraryHint: libHint,
                                  })
                                }
                                className={`w-4 h-4 rounded inline-flex items-center justify-center border shrink-0 cursor-pointer ${
                                  isDark
                                    ? 'bg-slate-800 border-cyan-700 text-cyan-300 hover:bg-cyan-950'
                                    : 'bg-cyan-50 border-cyan-300 text-cyan-700 hover:bg-cyan-100'
                                }`}
                              >
                                <ChevronDown className="w-2.5 h-2.5" />
                              </button>
                            )}
                          </span>
                        </React.Fragment>
                      );
                    })}
                    <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>)</span>
                  </>
                )}
              </span>
            );
          }

          let colorCls = isDark ? 'text-amber-300' : 'text-amber-700';
          if (tok.kind === 'var') colorCls = isDark ? 'text-emerald-300 font-semibold' : 'text-emerald-700 font-semibold';
          else if (tok.kind === 'comma') colorCls = isDark ? 'text-rose-400' : 'text-rose-600';
          else if (tok.kind === 'const') colorCls = isDark ? 'text-amber-400 font-semibold' : 'text-amber-700 font-semibold';
          else if (tok.kind === 'bool' || tok.kind === 'null') colorCls = isDark ? 'text-violet-300' : 'text-violet-700';

          return (
            <span
              key={tok.id}
              onClick={selectOnly}
              className={`cursor-pointer ${colorCls} ${selRing}`}
              data-tidx={tIdx}
            >
              {tok.text}
            </span>
          );
        })}

        {/* Inline trailing (+) ONLY when not nested inside binary/unary/ternary sub-slots */}
        {!previewMode && !insideNestedOp && nested.length > 0 && (
          <button
            type="button"
            title="Append token"
            onClick={(e) => {
              e.stopPropagation();
              openTokenSlotPicker({ lineId, argIndex, nested, insertIndex: tokens.length }, ctx);
            }}
            className={`w-4 h-4 rounded-full border inline-flex items-center justify-center ml-0.5 shrink-0 cursor-pointer ${
              isDark
                ? 'border-slate-600 text-slate-400 hover:border-blue-400 hover:text-blue-300'
                : 'border-slate-300 text-slate-500 hover:border-blue-500 hover:text-blue-600'
            }`}
          >
            <Plus className="w-2.5 h-2.5" />
          </button>
        )}
      </span>
    );
  };

  /* ------------------------------------------------------------------------ */
  /* Recursive Code Line + Gutter Renderer (NO rectangular block cards)       */
  /* ------------------------------------------------------------------------ */

  const renderLineCode = (ln: SnippetLine): React.ReactNode => {
    const semi = isSemicolonLine(ln);
    const showTrailingPlus =
      !previewMode &&
      semi &&
      (ln.kind === 'declare' ? Boolean(ln.hasInit) : ln.kind !== 'break' && ln.kind !== 'continue' && ln.kind !== 'literal' && ln.kind !== 'raw');

    const trailingPlusTargetArg =
      ln.kind === 'sdk' && ln.memberKind === 'prop' ? null : ln.args.length > 0 ? ln.args.length - 1 : 0;

    const trailingPlusBtn =
      showTrailingPlus && trailingPlusTargetArg !== null && ln.args[trailingPlusTargetArg] ? (
        <button
          type="button"
          title="Append token to expression"
          onClick={(e) => {
            e.stopPropagation();
            const cur = ln.args[trailingPlusTargetArg] || [];
            openTokenSlotPicker({
              lineId: ln.id,
              argIndex: trailingPlusTargetArg,
              nested: [],
              insertIndex: cur.length,
            });
          }}
          className={`w-[18px] h-[18px] rounded-full border inline-flex items-center justify-center ml-1.5 shrink-0 cursor-pointer ${
            isDark
              ? 'border-slate-600 text-slate-400 hover:border-blue-400 hover:text-blue-300'
              : 'border-slate-300 text-slate-500 hover:border-blue-500 hover:text-blue-600'
          }`}
        >
          <Plus className="w-2.5 h-2.5" />
        </button>
      ) : null;

    if (ln.kind === 'comment') {
      return <span className={isDark ? 'text-slate-500 italic' : 'text-slate-400 italic'}>// {ln.text}</span>;
    }
    if (ln.kind === 'literal' || ln.kind === 'raw') {
      return <span className={isDark ? 'text-amber-300' : 'text-amber-700'}>{ln.text}</span>;
    }
    if (ln.kind === 'break') {
      return <span className={isDark ? 'text-amber-300 font-semibold' : 'text-amber-700 font-semibold'}>break;</span>;
    }
    if (ln.kind === 'continue') {
      return <span className={isDark ? 'text-amber-300 font-semibold' : 'text-amber-700 font-semibold'}>continue;</span>;
    }
    if (ln.kind === 'declare') {
      return (
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
          <span className={isDark ? 'text-violet-300 font-semibold' : 'text-violet-700 font-semibold'}>
            {ln.varType || 'var'}
          </span>
          <span className={isDark ? 'text-emerald-300 font-semibold' : 'text-emerald-700 font-semibold'}>
            {ln.target || 'x'}
          </span>
          {ln.hasInit && (
            <>
              <span className={isDark ? 'text-rose-400' : 'text-rose-600'}>=</span>
              {renderTokenSlot(ln.id, 0, [], ln.args[0] || [], { placeholder: 'value' })}
            </>
          )}
          <span className={isDark ? 'text-slate-500' : 'text-slate-400'}>;</span>
          {trailingPlusBtn}
        </span>
      );
    }
    if (ln.kind === 'assign') {
      return (
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
          <span className={isDark ? 'text-emerald-300 font-semibold' : 'text-emerald-700 font-semibold'}>
            {ln.target || 'x'}
          </span>
          <span className={isDark ? 'text-rose-400' : 'text-rose-600'}>=</span>
          {renderTokenSlot(ln.id, 0, [], ln.args[0] || [], { placeholder: 'value' })}
          <span className={isDark ? 'text-slate-500' : 'text-slate-400'}>;</span>
          {trailingPlusBtn}
        </span>
      );
    }
    if (ln.kind === 'input') {
      return (
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
          <span className={isDark ? 'text-emerald-300 font-semibold' : 'text-emerald-700 font-semibold'}>
            {ln.target || 'answer'}
          </span>
          <span className={isDark ? 'text-rose-400' : 'text-rose-600'}>=</span>
          <span className={isDark ? 'text-blue-400 font-semibold' : 'text-blue-600 font-semibold'}>input</span>
          <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>(</span>
          {renderTokenSlot(ln.id, 0, [], ln.args[0] || [], { placeholder: 'prompt' })}
          <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>);</span>
          {trailingPlusBtn}
        </span>
      );
    }
    if (ln.kind === 'return') {
      return (
        <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
          <span className={isDark ? 'text-blue-400 font-semibold' : 'text-blue-600 font-semibold'}>return</span>
          <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>(</span>
          {renderTokenSlot(ln.id, 0, [], ln.args[0] || [], { placeholder: 'value' })}
          <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>);</span>
          {trailingPlusBtn}
        </span>
      );
    }
    if (ln.kind === 'call') {
      const callArgs = ln.args.length > 0 ? ln.args : [[]];
      return (
        <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
          <span className={isDark ? 'text-blue-400 font-semibold' : 'text-blue-600 font-semibold'}>
            {ln.callName || 'fn'}
          </span>
          <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>(</span>
          {callArgs.map((slot, aIdx) => (
            <React.Fragment key={aIdx}>
              {aIdx > 0 && <span className={isDark ? 'text-slate-400 mr-1' : 'text-slate-500 mr-1'}>,</span>}
              {renderTokenSlot(ln.id, aIdx, [], slot, { placeholder: 'value' })}
            </React.Fragment>
          ))}
          <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>);</span>
          {trailingPlusBtn}
        </span>
      );
    }
    if (ln.kind === 'sdk') {
      const fullName = ln.sdkObj ? `${ln.sdkObj}.${ln.sdkMember || 'prop'}` : ln.sdkMember || 'prop';
      const sdkArgs = ln.args || [];
      const argKinds = getSdkArgKinds(ln.sdkObj, ln.sdkMember);
      return (
        <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
          <span className={isDark ? 'text-cyan-400 font-semibold' : 'text-cyan-700 font-semibold'}>
            {fullName}
          </span>
          {ln.memberKind !== 'prop' && (
            <>
              <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>(</span>
              {sdkArgs.map((slot, aIdx) => {
                const argKind = argKinds[aIdx];
                const libHint =
                  argKind === 'field' && argKinds[0] === 'library'
                    ? unquoteTokenText(sdkArgs[0])
                    : undefined;
                const showPickerChevron =
                  !previewMode && (argKind === 'library' || argKind === 'field');
                return (
                  <React.Fragment key={aIdx}>
                    {aIdx > 0 && <span className={isDark ? 'text-slate-400 mr-1' : 'text-slate-500 mr-1'}>,</span>}
                    <span className="inline-flex items-center gap-0.5">
                      {renderTokenSlot(ln.id, aIdx, [], slot, {
                        placeholder: argKind || 'arg',
                        slotContext: argKind ? { argKind, libraryHint: libHint } : undefined,
                      })}
                      {showPickerChevron && (
                        <button
                          type="button"
                          title={argKind === 'library' ? 'Select library' : 'Select field'}
                          aria-label={argKind === 'library' ? 'Select library' : 'Select field'}
                          onClick={(e) =>
                            openInlineDropdown(e, {
                              lineId: ln.id,
                              argIndex: aIdx,
                              nested: [],
                              argKind,
                              libraryHint: libHint,
                            })
                          }
                          className={`w-4 h-4 rounded inline-flex items-center justify-center border shrink-0 cursor-pointer ${
                            isDark
                              ? 'bg-slate-800 border-cyan-700 text-cyan-300 hover:bg-cyan-950'
                              : 'bg-cyan-50 border-cyan-300 text-cyan-700 hover:bg-cyan-100'
                          }`}
                        >
                          <ChevronDown className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </span>
                  </React.Fragment>
                );
              })}
              <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>);</span>
              {trailingPlusBtn}
            </>
          )}
          {ln.memberKind === 'prop' && <span className={isDark ? 'text-slate-500' : 'text-slate-400'}>;</span>}
        </span>
      );
    }
    return null;
  };

  const renderLinesList = (list: SnippetLine[], parentId: string | null, depth: number): React.ReactNode => {
    return (
      <div className="relative" style={{ paddingLeft: depth > 0 ? 18 : 0 }}>
        {depth > 0 && (
          <div
            className="absolute top-0 bottom-0"
            style={{ left: 8, width: 1, backgroundColor: gutterLineColor }}
          />
        )}

        {list.map((ln) => {
          const meta = GROUP_META[ln.group];
          const isLineSel = selectedLineId === ln.id && !selectedTokenRef;
          const isRunActive = activeRunLineId === ln.id;
          const rowHighlight = isRunActive
            ? isDark
              ? 'bg-emerald-950'
              : 'bg-emerald-50'
            : isLineSel
              ? isDark
                ? 'bg-slate-800'
                : 'bg-slate-100'
              : '';

          if (ln.kind === 'control') {
            const kw = ln.keyword || 'if';
            const body = ln.body || [];
            return (
              <div key={ln.id} className="relative">
                {/* Control opening line */}
                <div
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedLineId(ln.id);
                    setSelectedTokenRef(null);
                  }}
                  className={`flex items-center gap-2 py-1 pr-3 pl-1 rounded-md cursor-pointer select-none ${rowHighlight} ${
                    ln.muted ? 'opacity-50' : ''
                  }`}
                >
                  <button
                    type="button"
                    aria-label={ln.collapsed ? 'Expand block' : 'Collapse block'}
                    onClick={(e) => {
                      e.stopPropagation();
                      commitLines(
                        updateLineById(lines, ln.id, (cur) => ({ ...cur, collapsed: !cur.collapsed }))
                      );
                    }}
                    className={`w-[18px] h-[18px] rounded-full border inline-flex items-center justify-center text-[12px] font-bold leading-none shrink-0 cursor-pointer ${
                      isDark
                        ? 'bg-slate-900 border-violet-500 text-violet-300'
                        : 'bg-white border-violet-500 text-violet-700'
                    }`}
                  >
                    {ln.collapsed ? '+' : '−'}
                  </button>

                  <div className="font-mono text-[13px] leading-6 inline-flex items-center gap-1 whitespace-nowrap">
                    <span className={isDark ? 'text-violet-300 font-bold' : 'text-violet-700 font-bold'}>
                      {kw}
                    </span>
                    {kw === 'function' && (
                      <span className={isDark ? 'text-blue-300 font-semibold' : 'text-blue-700 font-semibold'}>
                        {ln.target || 'myFunc'}
                      </span>
                    )}
                    {kw !== 'else' && (
                      <>
                        <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>(</span>
                        {renderTokenSlot(ln.id, 0, [], ln.args[0] || [], { placeholder: 'condition' })}
                        <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>)</span>
                      </>
                    )}
                    <span className={isDark ? 'text-violet-400 font-semibold' : 'text-violet-700 font-semibold'}>
                      {ln.collapsed ? `{ … }` : '{'}
                    </span>
                    {ln.note && (
                      <span className={`text-[11px] font-sans ml-1.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        // {ln.note}
                      </span>
                    )}
                  </div>
                </div>

                {/* Expanded body + closing brace aligned with fold circle */}
                {!ln.collapsed && (
                  <>
                    <div className="relative pl-[10px]">
                      {renderLinesList(body, ln.id, depth + 1)}
                    </div>
                    <div className="flex items-center gap-2 py-0.5 pl-1">
                      <span className="w-[18px] flex items-center justify-center shrink-0">
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: isDark ? meta.dotDark : meta.dotLight }}
                        />
                      </span>
                      <span className={`font-mono text-[13px] font-semibold ${isDark ? 'text-violet-400' : 'text-violet-700'}`}>
                        {'}'}
                      </span>
                    </div>
                  </>
                )}
              </div>
            );
          }

          return (
            <div
              key={ln.id}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedLineId(ln.id);
                setSelectedTokenRef(null);
              }}
              className={`flex items-center gap-2 py-1 pr-3 pl-1 rounded-md cursor-pointer select-none ${rowHighlight} ${
                ln.muted ? 'opacity-50 line-through' : ''
              }`}
            >
              <span className="w-[18px] h-[18px] flex items-center justify-center shrink-0">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: isDark ? meta.dotDark : meta.dotLight }}
                />
              </span>
              <div className="font-mono text-[13px] leading-6 inline-flex items-center gap-1.5 whitespace-nowrap">
                {renderLineCode(ln)}
                {ln.muted && (
                  <VolumeX className={`w-3 h-3 shrink-0 ${isDark ? 'text-slate-500' : 'text-slate-400'}`} />
                )}
                {ln.note && (
                  <span className={`text-[11px] font-sans ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                    // {ln.note}
                  </span>
                )}
              </div>
            </div>
          );
        })}

        {/* Circular + insertion button at bottom of root list and each expanded { } body */}
        {!previewMode && (
          <div className="flex items-center gap-2 py-1.5 pl-1">
            <button
              type="button"
              aria-label="Add snippet block"
              onClick={(e) => {
                e.stopPropagation();
                openAddLinePicker(parentId, list.length);
              }}
              className={`w-[22px] h-[22px] rounded-full border inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                isDark
                  ? 'bg-slate-900 border-blue-500 text-blue-300 hover:bg-blue-950'
                  : 'bg-white border-blue-500 text-blue-600 hover:bg-blue-50'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            {parentId === null && list.length === 0 && (
              <span className={`font-mono text-[12px] select-none pointer-events-none ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                // tap + to add a snippet block
              </span>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className={`min-h-dvh h-full w-full flex flex-col overflow-hidden ${pageBg}`}>
      {/* Sticky TopBar (320px+ responsive, NO Cloud Sync button) */}
      <header className={`h-13 px-2 border-b flex items-center justify-between gap-1 shrink-0 ${barBg}`}>
        <div className="flex items-center gap-1 min-w-0 flex-1">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to workflows"
            className={`min-h-[38px] min-w-[36px] px-1.5 rounded-lg border inline-flex items-center justify-center shrink-0 cursor-pointer ${btnCls}`}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setDocsOpen(true)}
            className={`min-h-[38px] min-w-0 px-2 rounded-lg border inline-flex items-center gap-1 cursor-pointer ${btnCls}`}
          >
            <span className="text-[13px] font-bold truncate max-w-[115px] min-[380px]:max-w-[180px] sm:max-w-[260px]">
              {workflow.name || 'Untitled'}
              {dirty ? ' *' : ''}
            </span>
            <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-70" />
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {(selectedLineId || selectedTokenRef) && !previewMode && (
            <button
              type="button"
              onClick={handleOpenEdit}
              className={`min-h-[38px] min-w-[36px] px-2 rounded-lg border text-[12px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
                isDark ? 'bg-blue-950 border-blue-700 text-blue-200' : 'bg-blue-50 border-blue-300 text-blue-700'
              }`}
            >
              <Pencil className="w-3.5 h-3.5" />
              <span className="hidden min-[360px]:inline">Edit</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setPreviewMode((p) => !p)}
            aria-label={previewMode ? 'Exit preview' : 'Preview mode'}
            title={previewMode ? 'Back to Edit' : 'Preview'}
            className={`min-h-[38px] min-w-[36px] px-2 rounded-lg border text-[12px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
              previewMode
                ? isDark
                  ? 'bg-violet-950 border-violet-700 text-violet-200'
                  : 'bg-violet-50 border-violet-300 text-violet-700'
                : btnCls
            }`}
          >
            {previewMode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{previewMode ? 'Edit' : 'Preview'}</span>
          </button>

          <button
            type="button"
            onClick={handleCopyCode}
            aria-label="Copy code"
            title="Copy code"
            className={`hidden min-[480px]:inline-flex min-h-[38px] min-w-[36px] px-2 rounded-lg border items-center justify-center cursor-pointer ${btnCls}`}
          >
            {copiedFlash ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle theme"
            className={`min-h-[38px] min-w-[36px] px-1.5 rounded-lg border inline-flex items-center justify-center cursor-pointer ${btnCls}`}
          >
            {isDark ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={handleSave}
            aria-label="Save workflow"
            className={`min-h-[38px] min-w-[36px] px-2 rounded-lg border text-[12px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
              savedFlash
                ? 'bg-emerald-600 border-emerald-600 text-white'
                : btnCls
            }`}
          >
            {savedFlash ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{savedFlash ? 'Saved' : 'Save'}</span>
          </button>

          <button
            type="button"
            onClick={() => setRunOpen(true)}
            className="min-h-[38px] px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span className="hidden min-[400px]:inline">Run</span>
          </button>
        </div>
      </header>

      {/* Secondary Action Bar: Preview Slim Bar OR SnapActionBar */}
      {previewMode ? (
        <div className={`px-2 py-1.5 border-b flex items-center justify-between gap-1.5 overflow-x-auto no-scrollbar shrink-0 ${barBg}`}>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleToggleFoldAll}
              className={`h-8 px-2 rounded-lg border text-[11.5px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer ${btnCls}`}
            >
              {allCollapsed ? <ChevronsUpDown className="w-3.5 h-3.5" /> : <ChevronsDownUp className="w-3.5 h-3.5" />}
              <span className="hidden min-[380px]:inline">{allCollapsed ? 'Expand' : 'Fold'}</span>
            </button>
            <button
              type="button"
              onClick={handleCopyCode}
              className={`h-8 px-2.5 rounded-lg border text-[11.5px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer ${btnCls}`}
            >
              {copiedFlash ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedFlash ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => setPreviewMode(false)}
            className="h-8 px-2.5 rounded-lg bg-blue-600 text-white text-[11.5px] font-bold shrink-0 cursor-pointer"
          >
            <span className="sm:hidden">Edit</span>
            <span className="hidden sm:inline">Back to Edit</span>
          </button>
        </div>
      ) : (
        <div className={`px-2 py-1.5 border-b flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0 ${barBg}`}>
          <button
            type="button"
            onClick={() => openAddLinePicker(null, lines.length)}
            title="Add line"
            className="h-8 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11.5px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Add</span>
          </button>
          <button
            type="button"
            onClick={handleUndo}
            disabled={history.past.length === 0}
            title="Undo"
            className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40 ${btnCls}`}
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={history.future.length === 0}
            title="Redo"
            className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40 ${btnCls}`}
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => selectedLineId && commitLines(indentLine(lines, selectedLineId))}
            disabled={!selectedLineId}
            title="Indent into previous { } block"
            className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40 ${btnCls}`}
          >
            <IndentIncrease className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => selectedLineId && commitLines(outdentLine(lines, selectedLineId))}
            disabled={!selectedLineId}
            title="Outdent from enclosing { } block"
            className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40 ${btnCls}`}
          >
            <IndentDecrease className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => selectedLineId && commitLines(moveLineVertical(lines, selectedLineId, -1))}
            disabled={!selectedLineId}
            title="Move up"
            className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40 ${btnCls}`}
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => selectedLineId && commitLines(moveLineVertical(lines, selectedLineId, 1))}
            disabled={!selectedLineId}
            title="Move down"
            className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40 ${btnCls}`}
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleOpenEdit}
            disabled={!selectedLineId && !selectedTokenRef}
            title="Edit selected"
            className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40 ${btnCls}`}
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleCopyLine}
            disabled={!selectedLineId}
            title="Copy line"
            className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40 ${btnCls}`}
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handlePasteLine}
            disabled={!clipboardLine}
            title="Paste line"
            className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40 ${btnCls}`}
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleMuteToggle}
            disabled={!selectedLineId}
            title="Mute / enable line"
            className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40 ${btnCls}`}
          >
            <VolumeX className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleDeleteSelected}
            disabled={!selectedLineId && !selectedTokenRef}
            title="Delete selected"
            className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40 ${
              isDark ? 'border-rose-900 text-rose-300 bg-slate-800' : 'border-rose-200 text-rose-600 bg-white'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleToggleFoldAll}
            disabled={foldableIds.length === 0}
            title={allCollapsed ? 'Expand all blocks' : 'Fold all blocks'}
            className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40 ${btnCls}`}
          >
            {allCollapsed ? <ChevronsUpDown className="w-3.5 h-3.5" /> : <ChevronsDownUp className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={handleBlankConfirm}
            title="Clear canvas (tap twice to confirm)"
            className={`h-8 px-2 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer ${
              blankConfirm
                ? 'bg-rose-600 border-rose-600 text-white'
                : btnCls
            }`}
          >
            <Eraser className="w-3.5 h-3.5" />
            <span>{blankConfirm ? 'Clear?' : 'Blank'}</span>
          </button>
        </div>
      )}

      {/* Main Scrollable Code Canvas (horizontal + vertical scroll, tap empty clears selection) */}
      <div
        className="flex-1 overflow-auto p-3 sm:p-5"
        onClick={() => {
          setSelectedLineId(null);
          setSelectedTokenRef(null);
          setDropdownSlot(null);
        }}
      >
        <div className="min-w-max pb-24">
          <div className="relative pl-1">
            {/* Root continuous vertical gutter guide line */}
            <div
              className="absolute top-2 bottom-4"
              style={{ left: 13, width: 1, backgroundColor: gutterLineColor }}
            />
            {renderLinesList(lines, null, 0)}
          </div>
        </div>
      </div>

      {/* Inline Canvas Dropdown for Library / Field Selection */}
      {dropdownSlot && (() => {
        const matchedLib = dropdownSlot.argKind === 'field' ? findLibraryMatch(dropdownSlot.libraryHint) : undefined;
        const fieldItems = matchedLib
          ? matchedLib.fields.map((f) => ({
              key: `${matchedLib.id}_${f.id}`,
              label: f.label,
              sub: `${f.key} · ${f.type}`,
              value: f.key,
            }))
          : libraries.flatMap((lib) =>
              lib.fields.map((f) => ({
                key: `${lib.id}_${f.id}`,
                label: f.label,
                sub: `${lib.name} · ${f.key}`,
                value: f.key,
              }))
            );
        return (
          <>
            <div
              className="fixed inset-0 z-40"
              onClick={() => setDropdownSlot(null)}
            />
            <div
              role="listbox"
              aria-label={dropdownSlot.argKind === 'library' ? 'Workspace libraries' : 'Library fields'}
              style={{ left: dropdownSlot.x, top: dropdownSlot.y, width: 248 }}
              className={`fixed z-50 rounded-xl border shadow-xl overflow-hidden ${
                isDark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              <div
                className={`px-3 py-2 border-b text-[11px] font-bold uppercase tracking-wider flex items-center justify-between ${
                  isDark ? 'bg-slate-800 border-slate-700 text-cyan-300' : 'bg-cyan-50 border-slate-200 text-cyan-800'
                }`}
              >
                <span>
                  {dropdownSlot.argKind === 'library'
                    ? 'Select Library'
                    : matchedLib
                      ? `Fields · ${matchedLib.name}`
                      : 'Select Field'}
                </span>
                <span className="text-[10px] font-mono opacity-75">
                  {dropdownSlot.argKind === 'library' ? libraries.length : fieldItems.length}
                </span>
              </div>
              <div className="max-h-60 overflow-y-auto p-1">
                {dropdownSlot.argKind === 'library' ? (
                  libraries.length === 0 ? (
                    <div className={`px-3 py-4 text-center text-[12px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      No libraries created yet.
                    </div>
                  ) : (
                    libraries.map((lib) => (
                      <button
                        key={lib.id}
                        type="button"
                        onClick={() => applyInlineDropdownValue(lib.name)}
                        className={`w-full text-left px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 text-[12.5px] cursor-pointer ${
                          isDark ? 'hover:bg-slate-800 text-slate-100' : 'hover:bg-cyan-50 text-slate-900'
                        }`}
                      >
                        <span className="font-semibold truncate">{lib.name}</span>
                        <span className={`text-[10.5px] font-mono shrink-0 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                          {lib.fields.length}f
                        </span>
                      </button>
                    ))
                  )
                ) : fieldItems.length === 0 ? (
                  <div className={`px-3 py-4 text-center text-[12px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    No fields found.
                  </div>
                ) : (
                  fieldItems.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => applyInlineDropdownValue(item.value)}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-[12px] cursor-pointer ${
                        isDark ? 'hover:bg-slate-800 text-slate-100' : 'hover:bg-cyan-50 text-slate-900'
                      }`}
                    >
                      <span className="font-semibold truncate">{item.label}</span>
                      <span className={`text-[10px] font-mono truncate max-w-[110px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        {item.sub}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </>
        );
      })()}

      {/* Sheets & Modals */}
      <SnippetPickerSheet
        open={pickerOpen}
        mode={pickerMode}
        isDark={isDark}
        lines={lines}
        libraries={libraries}
        slotContext={slotContext}
        editingToken={editingToken}
        onClose={() => setPickerOpen(false)}
        onPickLine={(newLine) => {
          commitLines(insertLineAt(lines, lineInsertTarget.parentId, lineInsertTarget.index, newLine));
          setSelectedLineId(newLine.id);
          setSelectedTokenRef(null);
        }}
        onPickToken={(newToken) => {
          if (!tokenSlotRef) return;
          commitLines(insertTokenAtRef(lines, tokenSlotRef, newToken));
          setSelectedTokenRef(null);
        }}
        onUpdateToken={(updater) => {
          if (!tokenSlotRef) return;
          commitLines(updateTokenAtRef(lines, tokenSlotRef, updater));
        }}
        onMoveToken={(dir) => {
          if (!tokenSlotRef) return;
          commitLines(moveTokenAtRef(lines, tokenSlotRef, dir));
        }}
        onDeleteToken={() => {
          if (!tokenSlotRef) return;
          commitLines(deleteTokenAtRef(lines, tokenSlotRef));
          setSelectedTokenRef(null);
        }}
      />

      <LineEditSheet
        open={lineEditOpen}
        line={selectedLine}
        allLines={lines}
        libraries={libraries}
        isDark={isDark}
        onClose={() => setLineEditOpen(false)}
        onSave={(patch) => {
          if (!selectedLineId) return;
          commitLines(updateLineById(lines, selectedLineId, (ln) => ({ ...ln, ...patch })));
        }}
        onDelete={() => {
          if (!selectedLineId) return;
          commitLines(deleteLineById(lines, selectedLineId));
          setSelectedLineId(null);
          setSelectedTokenRef(null);
        }}
      />

      <SnippetDocsModal
        open={docsOpen}
        isDark={isDark}
        docName={workflow.name}
        lines={lines}
        workflows={workflows}
        activeWorkflowId={workflow.id}
        onClose={() => setDocsOpen(false)}
        onRename={(newName) => {
          onRename(newName);
          onSave(lines, newName);
        }}
        onLoadTemplate={(tpl: SnippetTemplate) => {
          commitLines(tpl.build());
          setSelectedLineId(null);
          setSelectedTokenRef(null);
        }}
        onSwitchWorkflow={(wf) => {
          setSelectedLineId(null);
          setSelectedTokenRef(null);
          onSwitchWorkflow(wf);
        }}
        onImportJson={(importedLines, importedName) => {
          commitLines(importedLines);
          if (importedName) onRename(importedName);
          setSelectedLineId(null);
          setSelectedTokenRef(null);
        }}
      />

      <SnippetRunDrawer
        open={runOpen}
        isDark={isDark}
        lines={lines}
        onClose={() => setRunOpen(false)}
        onActiveLineChange={setActiveRunLineId}
      />
    </div>
  );
}
