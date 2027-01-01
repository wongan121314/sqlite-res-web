/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  Bell,
  BellOff,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Cloud,
  Copy,
  Eraser,
  FoldVertical,
  GitBranch,
  History,
  Indent,
  ListPlus,
  Loader2,
  Minus,
  Moon,
  Outdent,
  PackageOpen,
  Pencil,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Search,
  Sun,
  Trash2,
  Undo2,
  UnfoldVertical,
  Volume2,
  VolumeX,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AutomationDef, LibraryDef, RecordRow } from '../../types/database';
import {
  BLOCK_META_MAP,
  CATEGORY_THEMES,
  FlowBlock,
  FlowBlockType,
  FlowNoteColor,
  FlowWorkflow,
  StartTriggerConfig,
  buildBlankWorkflow,
  createBlock,
  formatTriggerSummary,
  getBlockSummary,
  getDefaultTriggerConfig,
  getTriggerPayloadVars,
} from './types';
import {
  InsertSlot,
  canEngulfNextBlock,
  canIndentBlock,
  canOutdentBlock,
  canUnwrapChildren,
  cloneBlockWithNewIds,
  collectFoldableIds,
  collectUpstreamVariables,
  countAllBlocks,
  countDescendants,
  deleteBlockById,
  engulfAllBelow,
  engulfNextBlock,
  ensureInsideBranch,
  findBlock,
  hasAnyBranches,
  indentBlockIntoPrevBranch,
  insertBlockAt,
  isSpecialBranchBlock,
  moveBlockSibling,
  outdentBlockFromBranch,
  searchBlockIds,
  unwrapBlockChildren,
  updateBlockById,
  wrapBlocksInContainer,
} from './treeOps';
import { BlockIcon } from './BlockIcon';
import {
  NodeInspectorSheet,
  PreviewRunnerModal,
  QuickInsertSheet,
  WorkflowsManagerModal,
} from './FlowKitSheets';
import {
  AuthVaultModal,
  ClassicImportModal,
  ImportJsonModal,
  QuietHoursModal,
  RunHistoryModal,
  SnapshotsModal,
  WrapBlockModal,
  WrapContainerType,
} from './FlowKitExtras';
import { StartTriggerSheet } from './StartTriggerSheet';
import { WorkflowsHomeList } from './WorkflowsHomeList';
import {
  NotifPermissionState,
  getNotificationPermission,
  requestBrowserNotificationPermission,
} from './notifications';
import {
  STORAGE_ACTIVE_KEY,
  STORAGE_WORKFLOWS_KEY,
  VaultSecret,
  WorkflowSnapshot,
  deleteWorkflowFromCloud,
  loadVaultSecrets,
  mergeCloudAndLocalWorkflows,
  pullWorkflowsFromCloud,
  pushWorkflowToCloud,
  saveStoredWorkflows,
  saveWorkflowSnapshot,
} from './storage';
import { BlockValidationIssue, validateWorkflowBlocks } from './validation';
import type { LiveFlowCallbacks, NotificationTarget } from './liveRuntime';

const NOTE_BADGE_STYLES: Record<FlowNoteColor, { light: string; dark: string }> = {
  amber: { light: 'bg-amber-100/90 border-amber-300 text-amber-900', dark: 'bg-amber-950/60 border-amber-700/80 text-amber-200' },
  blue: { light: 'bg-blue-100/90 border-blue-300 text-blue-900', dark: 'bg-blue-950/60 border-blue-700/80 text-blue-200' },
  emerald: { light: 'bg-emerald-100/90 border-emerald-300 text-emerald-900', dark: 'bg-emerald-950/60 border-emerald-700/80 text-emerald-200' },
  rose: { light: 'bg-rose-100/90 border-rose-300 text-rose-900', dark: 'bg-rose-950/60 border-rose-700/80 text-rose-200' },
  violet: { light: 'bg-violet-100/90 border-violet-300 text-violet-900', dark: 'bg-violet-950/60 border-violet-700/80 text-violet-200' },
};

const STORAGE_THEME_KEY = 'fb_v2_flowkit_theme_v1';
const MAX_HISTORY = 20;
const START_NODE_ID = '__flowkit_start__';

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);
  return reduced;
}

function loadInitialWorkflows(): { workflows: FlowWorkflow[]; activeId: string } {
  try {
    const raw = localStorage.getItem(STORAGE_WORKFLOWS_KEY);
    const savedActive = localStorage.getItem(STORAGE_ACTIVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const activeId =
          savedActive && parsed.some((w: FlowWorkflow) => w.id === savedActive)
            ? savedActive
            : parsed[0].id;
        return { workflows: parsed, activeId };
      }
    }
  } catch {
    // ignore storage errors
  }
  const blank = buildBlankWorkflow('Untitled Flow');
  return { workflows: [blank], activeId: blank.id };
}

function loadInitialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(STORAGE_THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore
  }
  return 'light';
}

/* -------------------------------------------------------------------------- */
/* Memoized Icon-Only "+" Insertion Slot                                      */
/* -------------------------------------------------------------------------- */
interface PlusSlotProps {
  parentBranchId: string | null;
  index: number;
  isDark: boolean;
  onOpenInsert: (parentBranchId: string | null, index: number) => void;
}

const PlusSlot = memo(function PlusSlot({
  parentBranchId,
  index,
  isDark,
  onOpenInsert,
}: PlusSlotProps) {
  const handleClick = useCallback(() => {
    onOpenInsert(parentBranchId, index);
  }, [onOpenInsert, parentBranchId, index]);

  return (
    <div className="flex items-center">
      <button
        type="button"
        onClick={handleClick}
        aria-label="Insert block here"
        title="Insert block here"
        className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border-2 border-dotted flex items-center justify-center transition-colors shrink-0 cursor-pointer active:scale-95 ${
          isDark
            ? 'border-slate-600 bg-slate-900/80 text-slate-300 hover:border-blue-400 hover:text-blue-300 hover:bg-blue-950/40'
            : 'border-slate-400 bg-white text-slate-600 hover:border-blue-600 hover:text-blue-600 hover:bg-blue-50'
        }`}
      >
        <Plus className="w-4 h-4 stroke-[2.5]" />
      </button>
    </div>
  );
});

/* -------------------------------------------------------------------------- */
/* Memoized Tree Block Row (Recursive split-block tree with fold controls)    */
/* -------------------------------------------------------------------------- */
interface TreeBlockRowProps {
  block: FlowBlock;
  parentBranchId: string | null;
  index: number;
  siblingCount: number;
  selectedId: string | null;
  multiSelectedIds: ReadonlySet<string>;
  justAddedId: string | null;
  activeDebugBlockId: string | null;
  searchHitId: string | null;
  searchMatches: ReadonlySet<string>;
  validationMap: Record<string, BlockValidationIssue[]>;
  collapsedIds: ReadonlySet<string>;
  isDark: boolean;
  reducedMotion: boolean;
  onSelect: (id: string) => void;
  onToggleCollapse: (id: string) => void;
  onOpenInsert: (parentBranchId: string | null, index: number) => void;
  onOpenEdit: (id: string) => void;
  onEngulfNext: (id: string) => void;
}

const TreeBlockRow = memo(function TreeBlockRow({
  block,
  parentBranchId,
  index,
  siblingCount,
  selectedId,
  multiSelectedIds,
  justAddedId,
  activeDebugBlockId,
  searchHitId,
  searchMatches,
  validationMap,
  collapsedIds,
  isDark,
  reducedMotion,
  onSelect,
  onToggleCollapse,
  onOpenInsert,
  onOpenEdit,
  onEngulfNext,
}: TreeBlockRowProps) {
  const meta = BLOCK_META_MAP[block.type];
  const th = CATEGORY_THEMES[meta.category];
  const isSelected = selectedId === block.id || multiSelectedIds.has(block.id);
  const isJustAdded = justAddedId === block.id;
  const isDebugging = activeDebugBlockId === block.id;
  const isSearchFocus = searchHitId === block.id;
  const isSearchMatch = searchMatches.has(block.id);
  const issues = validationMap[block.id] || [];
  const hasError = issues.some((i) => i.severity === 'error');
  const isMuted = Boolean(block.muted);
  const hasBranches = Boolean(block.branches && block.branches.length > 0);
  const isRegularEngulf = hasBranches && !isSpecialBranchBlock(block.type);
  const hasSiblingBelow = index < siblingCount - 1;
  const isCollapsed = collapsedIds.has(block.id);
  const summary = getBlockSummary(block);
  const borderColor = isDark ? th.borderDark : th.borderLight;
  const tintBg = isDark ? th.tintBgDark : th.tintBgLight;
  const badgeText = isDark ? th.badgeTextDark : th.badgeTextLight;
  const hiddenCount = isCollapsed && hasBranches ? countDescendants(block) : 0;
  const notePalette = NOTE_BADGE_STYLES[block.noteColor || 'amber'];

  const rowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if ((isJustAdded || isDebugging || isSearchFocus) && rowRef.current) {
      rowRef.current.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        block: 'nearest',
        inline: 'nearest',
      });
    }
  }, [isJustAdded, isDebugging, isSearchFocus, reducedMotion]);

  const handleSelect = useCallback(() => {
    onSelect(block.id);
  }, [onSelect, block.id]);

  const handleToggleSelf = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      onToggleCollapse(block.id);
    },
    [onToggleCollapse, block.id]
  );

  const handleEdit = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      onOpenEdit(block.id);
    },
    [onOpenEdit, block.id]
  );

  const handleEngulf = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      onEngulfNext(block.id);
    },
    [onEngulfNext, block.id]
  );

  return (
    <div ref={rowRef} className="flex flex-col">
      {/* Connector stem above the block + split block row */}
      <div className="flex items-center">
        {/* Horizontal dotted tree branch arm */}
        <div
          className={`w-3.5 sm:w-5 border-t-2 border-dotted shrink-0 ${
            isDark ? 'border-slate-600' : 'border-slate-400'
          }`}
        />

        {/* Fold toggle for branching blocks */}
        {hasBranches && (
          <button
            type="button"
            onClick={handleToggleSelf}
            aria-label={isCollapsed ? 'Expand branches' : 'Collapse branches'}
            className={`w-6 h-6 sm:w-7 sm:h-7 mr-1 sm:mr-1.5 rounded-md border flex items-center justify-center shrink-0 cursor-pointer ${
              isDark
                ? 'border-slate-600 bg-slate-800 text-slate-200 hover:bg-slate-700'
                : 'border-slate-400 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            {isCollapsed ? <Plus className="w-3 h-3 sm:w-3.5 sm:h-3.5" /> : <Minus className="w-3 h-3 sm:w-3.5 sm:h-3.5" />}
          </button>
        )}

        {/* Two-tone split block */}
        <button
          type="button"
          onClick={handleSelect}
          style={{
            borderColor: isMuted
              ? isDark
                ? '#475569'
                : '#94a3b8'
              : borderColor,
          }}
          className={`group flex items-stretch rounded-xl border-2 text-left overflow-hidden min-h-[40px] sm:min-h-[44px] max-w-none whitespace-nowrap shrink-0 cursor-pointer transition-shadow ${
            isMuted ? 'border-dashed opacity-65' : 'shadow-sm'
          } ${
            isDebugging
              ? 'ring-4 ring-emerald-400 ring-offset-2 ring-offset-slate-950 shadow-lg'
              : isSearchFocus
                ? 'ring-4 ring-amber-400 ring-offset-2 ring-offset-slate-950 shadow-lg'
                : isSearchMatch
                  ? 'ring-2 ring-amber-400/70'
                  : isSelected
                    ? isDark
                      ? 'ring-2 ring-blue-400 ring-offset-2 ring-offset-slate-950 shadow-md'
                      : 'ring-2 ring-blue-600 ring-offset-2 ring-offset-slate-100 shadow-md'
                    : ''
          } ${
            isJustAdded && !reducedMotion ? 'animate-pulse' : ''
          }`}
        >
          {/* Left pane: category-tinted bg + solid colored icon tile + bold label */}
          <div
            style={{ backgroundColor: isMuted ? (isDark ? '#1e293b' : '#f1f5f9') : tintBg }}
            className="px-2 sm:px-3 py-1 sm:py-1.5 flex items-center gap-1.5 sm:gap-2 shrink-0"
          >
            <span
              style={{
                backgroundColor: isMuted ? (isDark ? '#475569' : '#94a3b8') : th.iconBg,
              }}
              className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg text-white flex items-center justify-center shrink-0"
            >
              <BlockIcon type={block.type} className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            </span>
            <span
              className={`text-[12px] sm:text-[13px] font-bold tracking-tight ${
                isMuted ? 'line-through' : ''
              } ${isDark ? 'text-slate-100' : 'text-slate-900'}`}
            >
              {block.label}
            </span>
            {isMuted && (
              <span
                className={`text-[9.5px] sm:text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded border ${
                  isDark
                    ? 'border-slate-600 bg-slate-800 text-slate-300'
                    : 'border-slate-300 bg-slate-200/80 text-slate-600'
                }`}
              >
                Muted
              </span>
            )}
          </div>

          {/* Right pane: pure white (or dark slate-900) separated by colored border + monospace summary */}
          <div
            style={{
              borderLeftColor: isMuted
                ? isDark
                  ? '#475569'
                  : '#94a3b8'
                : borderColor,
            }}
            className={`px-2 sm:px-3 py-1 sm:py-1.5 border-l-2 flex items-center gap-1.5 sm:gap-2 shrink-0 ${
              isDark ? 'bg-slate-900 text-slate-200' : 'bg-white text-slate-700'
            }`}
          >
            <span
              className={`text-[11px] sm:text-[12px] font-mono ${
                isMuted ? 'line-through opacity-75' : ''
              }`}
            >
              {summary || meta.description}
            </span>
            {isCollapsed && hasBranches && (
              <span
                style={{ color: badgeText }}
                className="text-[10.5px] sm:text-[11px] font-mono font-semibold"
              >
                ({hiddenCount} hidden)
              </span>
            )}
          </div>
        </button>

        {/* Validation warning/error badge */}
        {issues.length > 0 && (
          <button
            type="button"
            onClick={handleEdit}
            title={issues.map((i) => i.message).join(' • ')}
            aria-label={issues[0].message}
            className={`ml-1.5 w-6 h-6 sm:w-7 sm:h-7 rounded-full border text-[11px] font-black flex items-center justify-center shrink-0 cursor-pointer ${
              hasError
                ? 'bg-red-500 border-red-600 text-white'
                : 'bg-amber-400 border-amber-500 text-slate-950'
            }`}
          >
            !
          </button>
        )}

        {/* Contextual inline actions beside selected block */}
        {selectedId === block.id && (
          <div className="ml-1.5 sm:ml-2 inline-flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleEdit}
              aria-label="Edit block"
              title="Edit block"
              className="h-9 w-9 sm:w-auto sm:h-10 sm:px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer shadow-sm"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Edit</span>
            </button>
            {hasSiblingBelow && (
              <button
                type="button"
                onClick={handleEngulf}
                aria-label="Engulf block below"
                title="Engulf block below inside this block"
                className={`h-9 w-9 sm:w-auto sm:h-10 sm:px-2.5 rounded-xl border text-[12px] font-semibold inline-flex items-center justify-center gap-1 shrink-0 cursor-pointer shadow-sm ${
                  isDark
                    ? 'border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Engulf</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Pinned sticky note beneath block */}
      {block.note && block.note.trim() && (
        <div
          className={`ml-6 sm:ml-10 mt-1 px-2.5 py-1 rounded-lg border text-[11px] max-w-[340px] whitespace-normal leading-snug shadow-xs ${
            isDark ? notePalette.dark : notePalette.light
          }`}
        >
          {block.note.trim()}
        </div>
      )}

      {/* Expanded branches subtree */}
      {hasBranches && !isCollapsed && block.branches && (
        <div
          className={`ml-5 sm:ml-8 pl-2.5 sm:pl-4 pt-2 pb-1 border-l-2 border-dotted flex flex-col gap-2 sm:gap-2.5 ${
            isDark ? 'border-slate-600' : 'border-slate-400'
          }`}
        >
          {block.branches.map((br) => {
            const brCollapsed = collapsedIds.has(br.id);
            const brCount = br.children.length;
            return (
              <div key={br.id} className="flex flex-col">
                {/* Branch path header */}
                <div className="flex items-center">
                  <div
                    className={`w-4 border-t-2 border-dotted shrink-0 ${
                      isDark ? 'border-slate-600' : 'border-slate-400'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => onToggleCollapse(br.id)}
                    aria-label={brCollapsed ? `Expand ${br.label}` : `Collapse ${br.label}`}
                    style={
                      isRegularEngulf
                        ? { borderColor, backgroundColor: tintBg, color: badgeText }
                        : undefined
                    }
                    className={`w-6 h-6 sm:w-7 sm:h-7 mr-1 sm:mr-1.5 rounded-md border flex items-center justify-center shrink-0 cursor-pointer ${
                      isRegularEngulf
                        ? ''
                        : isDark
                          ? 'border-amber-700/70 bg-amber-950/50 text-amber-300'
                          : 'border-amber-400 bg-amber-50 text-amber-800'
                    }`}
                  >
                    {brCollapsed ? <Plus className="w-3 h-3 sm:w-3.5 sm:h-3.5" /> : <Minus className="w-3 h-3 sm:w-3.5 sm:h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleCollapse(br.id)}
                    style={
                      isRegularEngulf
                        ? { borderColor, backgroundColor: tintBg, color: badgeText }
                        : undefined
                    }
                    className={`h-7 sm:h-8 px-2 sm:px-2.5 rounded-lg border text-[11px] sm:text-[12px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      isRegularEngulf
                        ? ''
                        : isDark
                          ? 'border-amber-700/60 bg-slate-900 text-amber-200'
                          : 'border-amber-300 bg-amber-50/90 text-amber-900'
                    }`}
                  >
                    <span>{br.label}</span>
                    <span className="font-mono text-[10px] sm:text-[11px] opacity-75">
                      {brCollapsed ? `(${brCount} hidden)` : `(${brCount})`}
                    </span>
                  </button>
                </div>

                {/* Branch children */}
                {!brCollapsed && (
                  <div
                    className={`ml-5 sm:ml-7 pl-0 pt-2 border-l-2 border-dotted flex flex-col gap-2 sm:gap-2.5 ${
                      isDark ? 'border-slate-600' : 'border-slate-400'
                    }`}
                  >
                    {br.children.map((child, childIdx) => (
                      <TreeBlockRow
                        key={child.id}
                        block={child}
                        parentBranchId={br.id}
                        index={childIdx}
                        siblingCount={br.children.length}
                        selectedId={selectedId}
                        multiSelectedIds={multiSelectedIds}
                        justAddedId={justAddedId}
                        activeDebugBlockId={activeDebugBlockId}
                        searchHitId={searchHitId}
                        searchMatches={searchMatches}
                        validationMap={validationMap}
                        collapsedIds={collapsedIds}
                        isDark={isDark}
                        reducedMotion={reducedMotion}
                        onSelect={onSelect}
                        onToggleCollapse={onToggleCollapse}
                        onOpenInsert={onOpenInsert}
                        onOpenEdit={onOpenEdit}
                        onEngulfNext={onEngulfNext}
                      />
                    ))}

                    {/* Nested "+" slot at the end of this branch path */}
                    <div className="flex items-center">
                      <div
                        className={`w-3.5 sm:w-5 border-t-2 border-dotted shrink-0 ${
                          isDark ? 'border-slate-600' : 'border-slate-400'
                        }`}
                      />
                      <PlusSlot
                        parentBranchId={br.id}
                        index={br.children.length}
                        isDark={isDark}
                        onOpenInsert={onOpenInsert}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Keeps parentBranchId / index stable for memo comparison */}
      <span className="hidden" data-slot={`${parentBranchId ?? 'root'}:${index}`} />
    </div>
  );
});

/* -------------------------------------------------------------------------- */
/* Main FlowKitEditor Component                                               */
/* -------------------------------------------------------------------------- */
export function FlowKitEditor({
  libraries = [],
  recordsByLibrary = {},
  classicAutomations = [],
  fbUser = null,
  liveCallbacks,
  onOpenRecord,
  onSwitchClassic,
}: {
  libraries?: LibraryDef[];
  recordsByLibrary?: Record<string, RecordRow[]>;
  classicAutomations?: AutomationDef[];
  fbUser?: User | null;
  liveCallbacks?: LiveFlowCallbacks;
  onOpenRecord?: (target: NotificationTarget) => void;
  onSwitchClassic?: () => void;
}) {
  const reducedMotion = usePrefersReducedMotion();

  const [initial] = useState(() => loadInitialWorkflows());
  const [workflows, setWorkflows] = useState<FlowWorkflow[]>(initial.workflows);
  const [activeId, setActiveId] = useState<string>(initial.activeId);
  const [viewMode, setViewMode] = useState<'list' | 'canvas'>('list');
  const [previewTarget, setPreviewTarget] = useState<FlowWorkflow | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(loadInitialTheme);
  const isDark = theme === 'dark';

  const fallbackWorkflow = useMemo(() => buildBlankWorkflow('Untitled Flow'), []);
  const activeWorkflow = useMemo(
    () => workflows.find((w) => w.id === activeId) || workflows[0] || fallbackWorkflow,
    [workflows, activeId, fallbackWorkflow]
  );

  // Editing working copy of blocks for active workflow + undo/redo stack
  const [blocks, setBlocks] = useState<FlowBlock[]>(activeWorkflow?.blocks || []);
  const [past, setPast] = useState<FlowBlock[][]>([]);
  const [future, setFuture] = useState<FlowBlock[][]>([]);
  const [dirty, setDirty] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);

  // Selection / UI state
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [multiSelectedIds, setMultiSelectedIds] = useState<Set<string>>(() => new Set());
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const [activeDebugBlockId, setActiveDebugBlockId] = useState<string | null>(null);
  const [clipboard, setClipboard] = useState<FlowBlock | null>(null);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());

  // Canvas search & zoom
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchIdx, setSearchIdx] = useState(0);
  const [zoom, setZoom] = useState(1);

  // Action toast feedback for icon-only buttons
  const [actionToast, setActionToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const showActionToast = useCallback((msg: string) => {
    setActionToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setActionToast(null), 1600);
  }, []);

  // Cloud sync state
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [vaultSecrets, setVaultSecrets] = useState<VaultSecret[]>(() => loadVaultSecrets());

  // Confirm states for destructive toolbar actions
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmBlank, setConfirmBlank] = useState(false);

  // Move dropdown (Indent / Outdent / Up / Down)
  const [moveMenuOpen, setMoveMenuOpen] = useState(false);
  const [moveMenuPos, setMoveMenuPos] = useState<{ top: number; left: number } | null>(null);
  const moveBtnRef = useRef<HTMLButtonElement | null>(null);
  const moveMenuRef = useRef<HTMLDivElement | null>(null);

  // Notification permission state
  const [notifPerm, setNotifPerm] = useState<NotifPermissionState>(() => getNotificationPermission());
  const [notifTip, setNotifTip] = useState<string | null>(null);

  // Sheets / Modals
  const [insertSlot, setInsertSlot] = useState<InsertSlot | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingStart, setEditingStart] = useState(false);
  const [managerOpen, setManagerOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [snapshotsOpen, setSnapshotsOpen] = useState(false);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [quietOpen, setQuietOpen] = useState(false);
  const [classicImportOpen, setClassicImportOpen] = useState(false);
  const [importJsonOpen, setImportJsonOpen] = useState(false);
  const [wrapOpen, setWrapOpen] = useState(false);

  const isStartSelected = selectedId === START_NODE_ID;
  const activeTriggerConfig = useMemo(
    () => activeWorkflow.triggerConfig || getDefaultTriggerConfig(activeWorkflow.trigger),
    [activeWorkflow.trigger, activeWorkflow.triggerConfig]
  );
  const startPayloadVars = useMemo(
    () => getTriggerPayloadVars(activeTriggerConfig),
    [activeTriggerConfig]
  );

  // Live validation map for amber/red badges
  const otherWorkflowIds = useMemo(() => workflows.map((w) => w.id), [workflows]);
  const vaultSecretNames = useMemo(() => vaultSecrets.map((s) => s.name), [vaultSecrets]);
  const validationMap = useMemo(
    () => validateWorkflowBlocks(blocks, startPayloadVars, otherWorkflowIds, vaultSecretNames),
    [blocks, startPayloadVars, otherWorkflowIds, vaultSecretNames]
  );

  // Canvas search hits
  const searchMatchesList = useMemo(() => searchBlockIds(blocks, searchQuery), [blocks, searchQuery]);
  const searchMatchesSet = useMemo(() => new Set(searchMatchesList), [searchMatchesList]);
  const activeSearchHitId = searchMatchesList.length > 0 ? searchMatchesList[searchIdx % searchMatchesList.length] : null;

  const deleteTimerRef = useRef<number | null>(null);
  const blankTimerRef = useRef<number | null>(null);
  const savedTimerRef = useRef<number | null>(null);
  const pulseTimerRef = useRef<number | null>(null);

  // Persist theme
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Lock body scroll on small screens when canvas is full-screen
  useEffect(() => {
    if (viewMode !== 'canvas') return;
    const apply = () => {
      if (window.innerWidth < 640) {
        document.body.style.overflow = 'hidden';
      } else {
        document.body.style.overflow = '';
      }
    };
    apply();
    window.addEventListener('resize', apply);
    return () => {
      window.removeEventListener('resize', apply);
      document.body.style.overflow = '';
    };
  }, [viewMode]);

  // Warn before closing tab with unsaved workflow edits
  useEffect(() => {
    if (!dirty || viewMode !== 'canvas') return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty, viewMode]);

  // Sync workflows with Firestore
  const handleCloudSync = useCallback(async () => {
    if (!fbUser) return;
    setSyncStatus('syncing');
    setSyncMessage(null);
    try {
      const remote = await pullWorkflowsFromCloud(fbUser);
      const merged = mergeCloudAndLocalWorkflows(workflows, remote);
      setWorkflows(merged);
      saveStoredWorkflows(merged, activeId);
      // Push any newer local workflows back up
      const remoteMap = new Map(remote.map((r) => [r.id, Date.parse(r.updatedAt) || 0]));
      for (const wf of merged) {
        const remTs = remoteMap.get(wf.id) || 0;
        if ((Date.parse(wf.updatedAt) || 0) > remTs) {
          await pushWorkflowToCloud(fbUser, wf);
        }
      }
      setSyncStatus('synced');
      setSyncMessage('Synced');
      showActionToast('Synced with cloud');
    } catch {
      setSyncStatus('error');
      setSyncMessage('Sync failed');
      showActionToast('Cloud sync failed');
    }
  }, [activeId, fbUser, showActionToast, workflows]);

  // Auto-pull cloud workflows once when signed in
  const didInitialPullRef = useRef<string | null>(null);
  useEffect(() => {
    if (!fbUser || didInitialPullRef.current === fbUser.uid) return;
    didInitialPullRef.current = fbUser.uid;
    void (async () => {
      try {
        const remote = await pullWorkflowsFromCloud(fbUser);
        if (remote.length > 0) {
          setWorkflows((local) => {
            const merged = mergeCloudAndLocalWorkflows(local, remote);
            saveStoredWorkflows(merged, activeId);
            return merged;
          });
          setSyncStatus('synced');
          setSyncMessage('Synced');
        }
      } catch {
        // silent initial pull
      }
    })();
  }, [fbUser, activeId]);

  // Close Move dropdown on outside click / resize / scroll
  useEffect(() => {
    if (!moveMenuOpen) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        !moveMenuRef.current?.contains(target) &&
        !moveBtnRef.current?.contains(target)
      ) {
        setMoveMenuOpen(false);
      }
    };
    const onResize = () => setMoveMenuOpen(false);
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('resize', onResize);
    };
  }, [moveMenuOpen]);

  const handleToggleMoveMenu = useCallback(() => {
    setMoveMenuOpen((prev) => {
      if (prev) return false;
      const rect = moveBtnRef.current?.getBoundingClientRect();
      if (rect) {
        const menuW = 204;
        const left = Math.min(Math.max(8, rect.left), window.innerWidth - menuW - 8);
        const top = Math.min(rect.bottom + 6, Math.max(8, window.innerHeight - 340));
        setMoveMenuPos({ top, left });
      }
      return true;
    });
  }, []);

  const handleNotifBellClick = useCallback(async () => {
    const current = getNotificationPermission();
    setNotifPerm(current);
    if (current === 'granted') {
      setNotifTip('Notifications are enabled.');
      return;
    }
    if (current === 'denied') {
      setNotifTip(
        'Notifications are blocked in your browser. Open site settings (lock/info icon next to the address bar) and allow Notifications.'
      );
      return;
    }
    if (current === 'unsupported') {
      setNotifTip('Browser notifications are unavailable here — alerts will appear inside the app.');
      return;
    }
    const next = await requestBrowserNotificationPermission();
    setNotifPerm(next);
    if (next === 'granted') {
      setNotifTip('Notifications enabled!');
    } else if (next === 'denied') {
      setNotifTip(
        'Notifications were blocked. Allow them in browser site settings to receive alerts.'
      );
    }
  }, []);

  // Helper to commit a tree edit with undo history (max 20 states)
  const commitBlocks = useCallback((next: FlowBlock[]) => {
    setBlocks((prev) => {
      setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), prev]);
      setFuture([]);
      return next;
    });
    setDirty(true);
    setConfirmDelete(false);
    setConfirmBlank(false);
  }, []);

  // Save active workflow to localStorage + Snapshot + optional Firestore sync
  const handleSave = useCallback(() => {
    const now = new Date().toISOString();
    let savedWf: FlowWorkflow | null = null;
    setWorkflows((prev) => {
      const next = prev.map((w) => {
        if (w.id !== activeId) return w;
        savedWf = { ...w, blocks, updatedAt: now };
        return savedWf;
      });
      saveStoredWorkflows(next, activeId);
      return next;
    });
    if (savedWf) {
      saveWorkflowSnapshot(savedWf, 'Manual save');
      if (fbUser) {
        void pushWorkflowToCloud(fbUser, savedWf)
          .then(() => {
            setSyncStatus('synced');
            setSyncMessage('Synced');
          })
          .catch(() => {
            setSyncStatus('error');
            setSyncMessage('Sync failed');
          });
      }
    }
    setDirty(false);
    setSavedFeedback(true);
    showActionToast('Saved workflow');
    if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
    savedTimerRef.current = window.setTimeout(() => setSavedFeedback(false), 1800);
  }, [activeId, blocks, fbUser, showActionToast]);

  // Persist workflows metadata changes
  const persistWorkflows = useCallback((nextList: FlowWorkflow[], nextActiveId: string) => {
    setWorkflows(nextList);
    setActiveId(nextActiveId);
    saveStoredWorkflows(nextList, nextActiveId);
  }, []);

  const flashJustAdded = useCallback((id: string) => {
    setJustAddedId(id);
    if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = window.setTimeout(() => setJustAddedId(null), 1200);
  }, []);

  // Undo / Redo
  const handleUndo = useCallback(() => {
    setPast((p) => {
      if (p.length === 0) return p;
      const previous = p[p.length - 1];
      setBlocks((curr) => {
        setFuture((f) => [curr, ...f].slice(0, MAX_HISTORY));
        return previous;
      });
      setDirty(true);
      showActionToast('Undone');
      return p.slice(0, -1);
    });
  }, [showActionToast]);

  const handleRedo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) return f;
      const next = f[0];
      setBlocks((curr) => {
        setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), curr]);
        return next;
      });
      setDirty(true);
      showActionToast('Redone');
      return f.slice(1);
    });
  }, [showActionToast]);

  // Stable callbacks for memoized tree rows
  const handleSelectBlock = useCallback(
    (id: string) => {
      if (multiSelectMode) {
        setMultiSelectedIds((prev) => {
          const next = new Set(prev);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        });
      }
      setSelectedId(id);
      setConfirmDelete(false);
    },
    [multiSelectMode]
  );

  const handleToggleCollapse = useCallback((id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleOpenInsert = useCallback((parentBranchId: string | null, index: number) => {
    setInsertSlot({ parentBranchId, index });
  }, []);

  const handleOpenEdit = useCallback((id: string) => {
    setSelectedId(id);
    setEditingId(id);
  }, []);

  // Toolbar Add button inserts after selected block (or at root end)
  const handleToolbarAdd = useCallback(() => {
    if (selectedId) {
      const found = findBlock(blocks, selectedId);
      if (found) {
        setInsertSlot({ parentBranchId: found.parentBranchId, index: found.index + 1 });
        return;
      }
    }
    setInsertSlot({ parentBranchId: null, index: blocks.length });
  }, [blocks, selectedId]);

  const handlePickBlockType = useCallback(
    (type: FlowBlockType) => {
      if (!insertSlot) return;
      const created = createBlock(type);
      const next = insertBlockAt(blocks, insertSlot, created);
      commitBlocks(next);
      setSelectedId(created.id);
      flashJustAdded(created.id);
      setInsertSlot(null);
      // Ensure Start node is expanded when adding beneath it
      setCollapsedIds((prev) => {
        if (!prev.has(START_NODE_ID)) return prev;
        const n = new Set(prev);
        n.delete(START_NODE_ID);
        return n;
      });
    },
    [blocks, commitBlocks, flashJustAdded, insertSlot]
  );

  // Save Start trigger configuration
  const handleSaveStartTrigger = useCallback(
    (nextCfg: StartTriggerConfig, summary: string) => {
      const next = workflows.map((w) =>
        w.id === activeId
          ? {
              ...w,
              trigger: summary,
              triggerConfig: nextCfg,
              updatedAt: new Date().toISOString(),
            }
          : w
      );
      persistWorkflows(next, activeId);
      setEditingStart(false);
      setDirty(true);
    },
    [activeId, persistWorkflows, workflows]
  );

  // Move / Indent / Outdent
  const selectedFound = useMemo(
    () => (selectedId && selectedId !== START_NODE_ID ? findBlock(blocks, selectedId) : null),
    [blocks, selectedId]
  );
  const canIndent = useMemo(() => canIndentBlock(blocks, selectedId), [blocks, selectedId]);
  const canOutdent = useMemo(() => canOutdentBlock(blocks, selectedId), [blocks, selectedId]);
  const canEngulf = useMemo(() => canEngulfNextBlock(blocks, selectedId), [blocks, selectedId]);
  const canUnwrap = useMemo(() => canUnwrapChildren(blocks, selectedId), [blocks, selectedId]);
  const selectedHasBranches = Boolean(selectedFound?.block.branches && selectedFound.block.branches.length > 0);
  const canMoveUp = Boolean(selectedFound && selectedFound.index > 0);
  const canMoveDown = Boolean(
    selectedFound && selectedFound.index < selectedFound.list.length - 1
  );
  const anyBranches = useMemo(() => hasAnyBranches(blocks), [blocks]);

  const handleIndent = useCallback(() => {
    if (!selectedId || !canIndent) return;
    commitBlocks(indentBlockIntoPrevBranch(blocks, selectedId));
    showActionToast('Indented inside block above');
  }, [blocks, canIndent, commitBlocks, selectedId, showActionToast]);

  const handleOutdent = useCallback(() => {
    if (!selectedId || !canOutdent) return;
    commitBlocks(outdentBlockFromBranch(blocks, selectedId));
    showActionToast('Outdented');
  }, [blocks, canOutdent, commitBlocks, selectedId, showActionToast]);

  const handleMoveUp = useCallback(() => {
    if (!selectedId || !canMoveUp) return;
    commitBlocks(moveBlockSibling(blocks, selectedId, -1));
    showActionToast('Moved up');
  }, [blocks, canMoveUp, commitBlocks, selectedId, showActionToast]);

  const handleMoveDown = useCallback(() => {
    if (!selectedId || !canMoveDown) return;
    commitBlocks(moveBlockSibling(blocks, selectedId, 1));
    showActionToast('Moved down');
  }, [blocks, canMoveDown, commitBlocks, selectedId, showActionToast]);

  const handleEngulfNextById = useCallback(
    (id: string) => {
      const next = engulfNextBlock(blocks, id);
      if (next === blocks) return;
      commitBlocks(next);
      setCollapsedIds((prev) => {
        if (!prev.has(id)) return prev;
        const n = new Set(prev);
        n.delete(id);
        return n;
      });
      setSelectedId(id);
      showActionToast('Engulfed block below');
    },
    [blocks, commitBlocks, showActionToast]
  );

  const handleEngulfAllBelow = useCallback(() => {
    if (!selectedId || !canEngulf) return;
    commitBlocks(engulfAllBelow(blocks, selectedId));
    setCollapsedIds((prev) => {
      if (!prev.has(selectedId)) return prev;
      const n = new Set(prev);
      n.delete(selectedId);
      return n;
    });
    showActionToast('Engulfed all blocks below');
  }, [blocks, canEngulf, commitBlocks, selectedId, showActionToast]);

  const handleAddInsideSlot = useCallback(() => {
    if (!selectedId || isStartSelected) return;
    const { next, branchId } = ensureInsideBranch(blocks, selectedId);
    if (next !== blocks) {
      commitBlocks(next);
    }
    if (branchId) {
      setCollapsedIds((prev) => {
        const n = new Set(prev);
        n.delete(selectedId);
        n.delete(branchId);
        return n;
      });
      showActionToast('Added Inside slot');
    }
  }, [blocks, commitBlocks, isStartSelected, selectedId, showActionToast]);

  const handleUnwrapChildren = useCallback(() => {
    if (!selectedId || !canUnwrap) return;
    commitBlocks(unwrapBlockChildren(blocks, selectedId));
    showActionToast('Released nested blocks');
  }, [blocks, canUnwrap, commitBlocks, selectedId, showActionToast]);

  const handleCopy = useCallback(() => {
    if (!selectedFound) return;
    setClipboard(cloneBlockWithNewIds(selectedFound.block));
    showActionToast('Copied block');
  }, [selectedFound, showActionToast]);

  const handlePaste = useCallback(() => {
    if (!clipboard) return;
    const copy = cloneBlockWithNewIds(clipboard);
    const slot: InsertSlot = selectedFound
      ? { parentBranchId: selectedFound.parentBranchId, index: selectedFound.index + 1 }
      : { parentBranchId: null, index: blocks.length };
    commitBlocks(insertBlockAt(blocks, slot, copy));
    setSelectedId(copy.id);
    flashJustAdded(copy.id);
    showActionToast('Pasted block');
  }, [blocks, clipboard, commitBlocks, flashJustAdded, selectedFound, showActionToast]);

  const handleToggleMute = useCallback(() => {
    if (!selectedId) return;
    const willMute = !selectedFound?.block.muted;
    commitBlocks(
      updateBlockById(blocks, selectedId, (b) => ({ ...b, muted: !b.muted }))
    );
    showActionToast(willMute ? 'Muted block' : 'Unmuted block');
  }, [blocks, commitBlocks, selectedFound?.block.muted, selectedId, showActionToast]);

  const handleWrapSelection = useCallback(
    (containerType: WrapContainerType) => {
      const targets =
        multiSelectMode && multiSelectedIds.size > 0
          ? Array.from(multiSelectedIds)
          : selectedId && selectedId !== START_NODE_ID
            ? [selectedId]
            : [];
      if (targets.length === 0) return;
      const { next, wrappedId } = wrapBlocksInContainer(blocks, targets, containerType);
      if (wrappedId) {
        commitBlocks(next);
        setSelectedId(wrappedId);
        setMultiSelectedIds(new Set());
        setMultiSelectMode(false);
        flashJustAdded(wrappedId);
        showActionToast(`Wrapped in ${BLOCK_META_MAP[containerType].label}`);
      }
    },
    [blocks, commitBlocks, flashJustAdded, multiSelectMode, multiSelectedIds, selectedId, showActionToast]
  );

  const handleDeleteSelected = useCallback(() => {
    if (!selectedId) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      if (deleteTimerRef.current) window.clearTimeout(deleteTimerRef.current);
      deleteTimerRef.current = window.setTimeout(() => setConfirmDelete(false), 3200);
      return;
    }
    commitBlocks(deleteBlockById(blocks, selectedId));
    setSelectedId(null);
    setConfirmDelete(false);
  }, [blocks, commitBlocks, confirmDelete, selectedId]);

  const foldableIds = useMemo(() => collectFoldableIds(blocks), [blocks]);
  const allFolded = useMemo(
    () => foldableIds.length > 0 && foldableIds.every((id) => collapsedIds.has(id)),
    [collapsedIds, foldableIds]
  );

  const handleToggleFoldAll = useCallback(() => {
    setCollapsedIds((prev) => {
      if (allFolded) return new Set();
      return new Set([...prev, ...foldableIds]);
    });
  }, [allFolded, foldableIds]);

  const handleBlankConfirm = useCallback(() => {
    if (!confirmBlank) {
      setConfirmBlank(true);
      if (blankTimerRef.current) window.clearTimeout(blankTimerRef.current);
      blankTimerRef.current = window.setTimeout(() => setConfirmBlank(false), 3200);
      return;
    }
    commitBlocks([]);
    setSelectedId(null);
    setCollapsedIds(new Set());
    setConfirmBlank(false);
  }, [commitBlocks, confirmBlank]);

  // Save/delete from inspector dialog
  const editingFound = useMemo(
    () => (editingId ? findBlock(blocks, editingId) : null),
    [blocks, editingId]
  );
  const editingUpstreamVars = useMemo(
    () => (editingId ? collectUpstreamVariables(blocks, editingId, startPayloadVars) : []),
    [blocks, editingId, startPayloadVars]
  );

  const handleSaveEditedBlock = useCallback(
    (updated: FlowBlock) => {
      commitBlocks(updateBlockById(blocks, updated.id, () => updated));
      setEditingId(null);
    },
    [blocks, commitBlocks]
  );

  const handleDeleteFromInspector = useCallback(
    (id: string) => {
      commitBlocks(deleteBlockById(blocks, id));
      if (selectedId === id) setSelectedId(null);
      setEditingId(null);
    },
    [blocks, commitBlocks, selectedId]
  );

  // Workflows Manager & List actions
  const switchToWorkflow = useCallback((wf: FlowWorkflow) => {
    setActiveId(wf.id);
    setBlocks(wf.blocks);
    setPast([]);
    setFuture([]);
    setDirty(false);
    setSelectedId(null);
    setCollapsedIds(new Set());
    setManagerOpen(false);
    setViewMode('canvas');
    try {
      localStorage.setItem(STORAGE_ACTIVE_KEY, wf.id);
    } catch {
      // ignore
    }
  }, []);

  const handleBackToList = useCallback(() => {
    // Auto-save current canvas changes before returning to the list
    if (dirty && workflows.some((w) => w.id === activeId)) {
      const now = new Date().toISOString();
      const next = workflows.map((w) =>
        w.id === activeId ? { ...w, blocks, updatedAt: now } : w
      );
      persistWorkflows(next, activeId);
      setDirty(false);
    }
    setSelectedId(null);
    setEditingId(null);
    setEditingStart(false);
    setInsertSlot(null);
    setManagerOpen(false);
    setPreviewOpen(false);
    setViewMode('list');
  }, [activeId, blocks, dirty, persistWorkflows, workflows]);

  const handleCreateBlankWorkflow = useCallback(
    (name?: string) => {
      const wf = buildBlankWorkflow(name?.trim() || `Workflow ${workflows.length + 1}`);
      const next = [wf, ...workflows];
      persistWorkflows(next, wf.id);
      setBlocks([]);
      setPast([]);
      setFuture([]);
      setDirty(false);
      setSelectedId(null);
      setCollapsedIds(new Set());
      setManagerOpen(false);
      setViewMode('canvas');
    },
    [persistWorkflows, workflows]
  );

  const handleDuplicateWorkflow = useCallback(
    (wf: FlowWorkflow) => {
      const copy: FlowWorkflow = {
        ...wf,
        id: buildBlankWorkflow().id,
        name: `${wf.name} (Copy)`,
        updatedAt: new Date().toISOString(),
        blocks: wf.blocks.map(cloneBlockWithNewIds),
        triggerConfig: wf.triggerConfig ? { ...wf.triggerConfig } : undefined,
      };
      const next = [copy, ...workflows];
      persistWorkflows(next, activeId || copy.id);
    },
    [activeId, persistWorkflows, workflows]
  );

  const handleToggleWorkflowEnabled = useCallback(
    (id: string) => {
      const next = workflows.map((w) => {
        if (w.id !== id) return w;
        const cfg = w.triggerConfig || getDefaultTriggerConfig(w.trigger);
        return {
          ...w,
          triggerConfig: { ...cfg, enabled: cfg.enabled === false },
          updatedAt: new Date().toISOString(),
        };
      });
      persistWorkflows(next, activeId);
    },
    [activeId, persistWorkflows, workflows]
  );

  const handleLoadTemplate = useCallback(
    (tpl: FlowWorkflow) => {
      const fresh: FlowWorkflow = {
        ...tpl,
        id: buildBlankWorkflow().id,
        updatedAt: new Date().toISOString(),
        blocks: tpl.blocks.map(cloneBlockWithNewIds),
        triggerConfig: tpl.triggerConfig ? { ...tpl.triggerConfig } : undefined,
      };
      const next = [fresh, ...workflows];
      persistWorkflows(next, fresh.id);
      setBlocks(fresh.blocks);
      setPast([]);
      setFuture([]);
      setDirty(false);
      setSelectedId(null);
      setCollapsedIds(new Set());
      setManagerOpen(false);
      setViewMode('canvas');
    },
    [persistWorkflows, workflows]
  );

  const handleRenameOrTrigger = useCallback(
    (id: string, name: string, trigger: string) => {
      const next = workflows.map((w) =>
        w.id === id ? { ...w, name, trigger, updatedAt: new Date().toISOString() } : w
      );
      persistWorkflows(next, activeId);
    },
    [activeId, persistWorkflows, workflows]
  );

  const handleToggleFavorite = useCallback(
    (id: string) => {
      const next = workflows.map((w) =>
        w.id === id ? { ...w, favorite: !w.favorite, updatedAt: new Date().toISOString() } : w
      );
      persistWorkflows(next, activeId);
    },
    [activeId, persistWorkflows, workflows]
  );

  const handleUpdateMetadata = useCallback(
    (
      id: string,
      meta: { name: string; trigger: string; folder?: string; tags?: string[]; favorite?: boolean }
    ) => {
      const next = workflows.map((w) =>
        w.id === id ? { ...w, ...meta, updatedAt: new Date().toISOString() } : w
      );
      persistWorkflows(next, activeId);
      showActionToast('Updated details');
    },
    [activeId, persistWorkflows, showActionToast, workflows]
  );

  const handleImportWorkflows = useCallback(
    (imported: FlowWorkflow[]) => {
      const next = [...imported, ...workflows];
      persistWorkflows(next, imported[0]?.id || activeId);
      if (imported[0] && viewMode === 'canvas') {
        setBlocks(imported[0].blocks);
        setDirty(false);
        setSelectedId(null);
      }
      showActionToast(`Imported ${imported.length} workflow${imported.length === 1 ? '' : 's'}`);
    },
    [activeId, persistWorkflows, showActionToast, viewMode, workflows]
  );

  const handleRestoreSnapshot = useCallback(
    (snap: WorkflowSnapshot) => {
      commitBlocks(JSON.parse(JSON.stringify(snap.blocks)) as FlowBlock[]);
      showActionToast('Restored version');
    },
    [commitBlocks, showActionToast]
  );

  const handleDeleteWorkflow = useCallback(
    (id: string) => {
      const next = workflows.filter((w) => w.id !== id);
      const nextActiveId = next[0]?.id || '';
      setWorkflows(next);
      setActiveId(nextActiveId);
      saveStoredWorkflows(next, nextActiveId);
      if (fbUser) {
        void deleteWorkflowFromCloud(fbUser, id).catch(() => undefined);
      }
      if (id === activeId) {
        if (next[0]) {
          setBlocks(next[0].blocks);
        } else {
          setBlocks([]);
          setViewMode('list');
        }
        setPast([]);
        setFuture([]);
        setDirty(false);
        setSelectedId(null);
      }
    },
    [activeId, fbUser, workflows]
  );

  const handleExportJson = useCallback(() => {
    const payload: FlowWorkflow = {
      ...activeWorkflow,
      blocks,
      updatedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(activeWorkflow.name || 'workflow').toLowerCase().replace(/[^a-z0-9]+/g, '_')}.flowkit.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, [activeWorkflow, blocks]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const isInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
        return;
      }

      if (e.key === 'Escape') {
        if (moveMenuOpen) setMoveMenuOpen(false);
        else if (previewOpen) setPreviewOpen(false);
        else if (editingStart) setEditingStart(false);
        else if (editingId) setEditingId(null);
        else if (insertSlot) setInsertSlot(null);
        else if (managerOpen) setManagerOpen(false);
        else setSelectedId(null);
        return;
      }

      if (isInput || previewOpen || editingStart || editingId || insertSlot || managerOpen) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingId, editingStart, handleRedo, handleSave, handleUndo, insertSlot, managerOpen, moveMenuOpen, previewOpen]);

  // Cleanup timers
  useEffect(() => {
    return () => {
      if (deleteTimerRef.current) window.clearTimeout(deleteTimerRef.current);
      if (blankTimerRef.current) window.clearTimeout(blankTimerRef.current);
      if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
      if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const startCollapsed = collapsedIds.has(START_NODE_ID);
  const totalBlockCount = useMemo(() => countAllBlocks(blocks), [blocks]);

  const previewWorkflowObj = useMemo<FlowWorkflow>(
    () => ({ ...activeWorkflow, blocks }),
    [activeWorkflow, blocks]
  );

  const actionBtnBase = `w-9 h-9 sm:w-10 sm:h-10 rounded-xl border inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed`;
  const actionBtnNeutral = isDark
    ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50';
  const canMoveAny = canIndent || canOutdent || canMoveUp || canMoveDown || canEngulf || canUnwrap;
  const wrapCount =
    multiSelectMode && multiSelectedIds.size > 0
      ? multiSelectedIds.size
      : selectedId && selectedId !== START_NODE_ID
        ? 1
        : 0;

  if (viewMode === 'list') {
    return (
      <>
        <WorkflowsHomeList
          workflows={workflows}
          isDark={isDark}
          fbUser={fbUser}
          syncStatus={syncStatus}
          syncMessage={syncMessage}
          classicCount={classicAutomations.length}
          onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          onEdit={switchToWorkflow}
          onCreateNew={handleCreateBlankWorkflow}
          onLoadTemplate={handleLoadTemplate}
          onDuplicate={handleDuplicateWorkflow}
          onDelete={handleDeleteWorkflow}
          onToggleEnabled={handleToggleWorkflowEnabled}
          onToggleFavorite={handleToggleFavorite}
          onPreview={(wf) => setPreviewTarget(wf)}
          onSwitchClassic={onSwitchClassic}
          onCloudSync={() => void handleCloudSync()}
          onOpenHistory={() => setHistoryOpen(true)}
          onOpenVault={() => setVaultOpen(true)}
          onOpenQuietHours={() => setQuietOpen(true)}
          onOpenImportJson={() => setImportJsonOpen(true)}
          onOpenImportClassic={() => setClassicImportOpen(true)}
        />
        {previewTarget && (
          <PreviewRunnerModal
            workflow={previewTarget}
            isDark={isDark}
            libraries={libraries}
            recordsByLibrary={recordsByLibrary}
            liveCallbacks={liveCallbacks}
            onNavigateTarget={onOpenRecord || liveCallbacks?.navigateTo}
            onClose={() => setPreviewTarget(null)}
          />
        )}
        {historyOpen && (
          <RunHistoryModal
            isDark={isDark}
            workflows={workflows}
            onClose={() => setHistoryOpen(false)}
          />
        )}
        {vaultOpen && (
          <AuthVaultModal
            isDark={isDark}
            onChange={setVaultSecrets}
            onClose={() => setVaultOpen(false)}
          />
        )}
        {quietOpen && (
          <QuietHoursModal
            isDark={isDark}
            onClose={() => setQuietOpen(false)}
          />
        )}
        {importJsonOpen && (
          <ImportJsonModal
            isDark={isDark}
            onImport={handleImportWorkflows}
            onClose={() => setImportJsonOpen(false)}
          />
        )}
        {classicImportOpen && (
          <ClassicImportModal
            isDark={isDark}
            classicAutomations={classicAutomations}
            libraries={libraries}
            onImportWorkflow={(wf) => handleImportWorkflows([wf])}
            onClose={() => setClassicImportOpen(false)}
          />
        )}
      </>
    );
  }

  return (
    <div
      className={`fixed inset-0 z-[70] w-full max-w-full min-w-0 h-[100dvh] rounded-none border-0 sm:relative sm:inset-auto sm:z-auto sm:h-auto sm:min-h-[72vh] sm:rounded-2xl sm:border flex flex-col overflow-hidden ${
        isDark
          ? 'bg-slate-950 border-slate-800 text-slate-100'
          : 'bg-slate-100 border-slate-200 text-slate-900'
      }`}
    >
      {/* TopBar (horizontally scrollable on small screens, compact icon-only controls) */}
      <header
        className={`relative z-20 w-full max-w-full min-w-0 h-12 sm:h-14 px-2 sm:px-3.5 border-b overflow-x-auto overflow-y-hidden touch-pan-x overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden shrink-0 ${
          isDark
            ? 'bg-slate-900/95 border-slate-800'
            : 'bg-white/95 border-slate-200'
        } backdrop-blur`}
      >
        <div className="flex items-center gap-1.5 flex-nowrap h-full w-max min-w-full">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleBackToList}
            aria-label="Back to workflows"
            title="Save and return to workflows list"
            className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border inline-flex items-center justify-center shrink-0 cursor-pointer ${
              isDark
                ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setManagerOpen(true)}
            className={`h-9 sm:h-10 px-2 sm:px-2.5 rounded-xl border text-[12px] sm:text-[13.5px] font-bold inline-flex items-center gap-1 max-w-[135px] sm:max-w-[240px] shrink-0 cursor-pointer ${
              isDark
                ? 'border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700'
                : 'border-slate-200 bg-slate-50 text-slate-900 hover:bg-slate-100'
            }`}
            title="Switch workflow, rename, export, or load template"
          >
            <span className="truncate">
              {activeWorkflow.name}
              {dirty ? ' *' : ''}
            </span>
            <ChevronDown className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 opacity-70" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 ml-auto">
          {/* Contextual Edit button ONLY when a block or Start node is selected */}
          {selectedId && (
            <button
              type="button"
              onClick={() => {
                if (isStartSelected) setEditingStart(true);
                else setEditingId(selectedId);
              }}
              aria-label={isStartSelected ? 'Edit Start trigger' : 'Edit selected block'}
              title={isStartSelected ? 'Edit Start trigger' : 'Edit selected block'}
              className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border inline-flex items-center justify-center shrink-0 cursor-pointer ${
                isDark
                  ? 'border-blue-500/70 bg-blue-950/60 text-blue-200 hover:bg-blue-900/60'
                  : 'border-blue-500 bg-blue-50 text-blue-700 hover:bg-blue-100'
              }`}
            >
              <Pencil className="w-4 h-4" />
            </button>
          )}

          {/* Search blocks toggle */}
          <button
            type="button"
            onClick={() => setSearchOpen((o) => !o)}
            aria-label="Search blocks"
            title="Search blocks & variables"
            className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border inline-flex items-center justify-center shrink-0 cursor-pointer ${
              searchOpen
                ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-300'
                : isDark
                  ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Search className="w-4 h-4" />
          </button>

          {/* Snapshots / Version history */}
          <button
            type="button"
            onClick={() => setSnapshotsOpen(true)}
            aria-label="Version history"
            title="Version snapshots & rollback"
            className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border inline-flex items-center justify-center shrink-0 cursor-pointer ${
              isDark
                ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          {/* Cloud sync */}
          {fbUser && (
            <button
              type="button"
              onClick={() => void handleCloudSync()}
              aria-label="Sync with cloud"
              title={syncMessage || 'Sync workflows to cloud'}
              className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border inline-flex items-center justify-center shrink-0 cursor-pointer ${
                syncStatus === 'synced'
                  ? isDark
                    ? 'border-emerald-700/70 bg-emerald-950/40 text-emerald-300'
                    : 'border-emerald-300 bg-emerald-50 text-emerald-700'
                  : syncStatus === 'error'
                    ? 'border-red-500/60 bg-red-500/10 text-red-500'
                    : isDark
                      ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              {syncStatus === 'syncing' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Cloud className="w-4 h-4" />
              )}
            </button>
          )}

          {/* Browser notification permission button */}
          {notifPerm !== 'unsupported' && (
            <button
              type="button"
              onClick={handleNotifBellClick}
              aria-label={
                notifPerm === 'granted'
                  ? 'Notifications enabled'
                  : notifPerm === 'denied'
                    ? 'Notifications blocked — tap for help'
                    : 'Enable browser notifications'
              }
              title={
                notifPerm === 'granted'
                  ? 'Notifications enabled'
                  : notifPerm === 'denied'
                    ? 'Notifications blocked — tap for help'
                    : 'Allow notifications'
              }
              className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border inline-flex items-center justify-center shrink-0 cursor-pointer ${
                notifPerm === 'granted'
                  ? isDark
                    ? 'border-emerald-700/70 bg-emerald-950/40 text-emerald-300'
                    : 'border-emerald-300 bg-emerald-50 text-emerald-700'
                  : notifPerm === 'denied'
                    ? isDark
                      ? 'border-red-800/70 bg-red-950/40 text-red-300'
                      : 'border-red-200 bg-red-50 text-red-600'
                    : isDark
                      ? 'border-amber-600/70 bg-amber-950/50 text-amber-300'
                      : 'border-amber-400 bg-amber-50 text-amber-700'
              }`}
            >
              {notifPerm === 'denied' ? <BellOff className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
            </button>
          )}

          {/* Theme toggle */}
          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            title={isDark ? 'Light theme' : 'Dark theme'}
            className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer ${
              isDark
                ? 'border-slate-700 bg-slate-800 text-amber-300 hover:bg-slate-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {/* Save */}
          <button
            type="button"
            onClick={handleSave}
            aria-label={savedFeedback ? 'Saved' : 'Save workflow'}
            title={savedFeedback ? 'Saved' : 'Save workflow (Ctrl+S)'}
            className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
              savedFeedback
                ? 'border-emerald-500 bg-emerald-600 text-white'
                : isDark
                  ? 'border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700'
                  : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-100'
            }`}
          >
            {savedFeedback ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
          </button>

          {/* Primary Preview */}
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            aria-label="Preview and run workflow"
            title="Preview / Run workflow"
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center justify-center shrink-0 cursor-pointer shadow-sm"
          >
            <Play className="w-4 h-4 fill-current" />
          </button>
        </div>
        </div>
      </header>

      {/* ActionBar (icon-only, smooth touch horizontal scroll on small screens, Move/Engulf dropdown) */}
      <div
        onScroll={() => {
          if (moveMenuOpen) setMoveMenuOpen(false);
        }}
        className={`relative z-10 w-full max-w-full min-w-0 px-2 sm:px-3.5 py-1.5 sm:py-2 border-b overflow-x-auto overflow-y-hidden touch-pan-x overscroll-x-contain shrink-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
          isDark
            ? 'bg-slate-900/90 border-slate-800'
            : 'bg-slate-50/95 border-slate-200'
        } backdrop-blur`}
      >
        <div className="flex items-center gap-1.5 flex-nowrap w-max min-w-full pr-2">
        <button
          type="button"
          onClick={handleToolbarAdd}
          aria-label="Add block"
          title="Add block"
          className="snap-start w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-blue-600 hover:bg-blue-700 border border-blue-600 text-white inline-flex items-center justify-center shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
        </button>

        <button
          type="button"
          onClick={handleUndo}
          disabled={past.length === 0}
          aria-label="Undo"
          title="Undo (Ctrl+Z)"
          className={`${actionBtnBase} ${actionBtnNeutral}`}
        >
          <Undo2 className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={handleRedo}
          disabled={future.length === 0}
          aria-label="Redo"
          title="Redo (Ctrl+Shift+Z)"
          className={`${actionBtnBase} ${actionBtnNeutral}`}
        >
          <Redo2 className="w-4 h-4" />
        </button>

        {/* Grouped Move / Engulf dropdown: Indent / Outdent / Up / Down / Engulf / Release */}
        <button
          ref={moveBtnRef}
          type="button"
          onClick={handleToggleMoveMenu}
          disabled={!selectedId || isStartSelected}
          aria-haspopup="menu"
          aria-expanded={moveMenuOpen}
          aria-label="Move, nest, or engulf block"
          title="Move & Engulf (Indent, Outdent, Up, Down, Engulf)"
          className={`h-9 sm:h-10 px-2 rounded-xl border inline-flex items-center justify-center gap-0.5 shrink-0 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
            moveMenuOpen || (canMoveAny && selectedId && !isStartSelected)
              ? isDark
                ? 'border-blue-500/60 bg-blue-950/40 text-blue-200 hover:bg-blue-900/50'
                : 'border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100'
              : actionBtnNeutral
          }`}
        >
          <ArrowUpDown className="w-4 h-4" />
          <ChevronDown className="w-3 h-3 opacity-80" />
        </button>

        <button
          type="button"
          onClick={() => {
            if (isStartSelected) setEditingStart(true);
            else if (selectedId) setEditingId(selectedId);
          }}
          disabled={!selectedId}
          aria-label="Edit selected"
          title="Edit selected"
          className={`${actionBtnBase} ${actionBtnNeutral}`}
        >
          <Pencil className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={handleCopy}
          disabled={!selectedId || isStartSelected}
          aria-label="Copy block"
          title="Copy block"
          className={`${actionBtnBase} ${actionBtnNeutral}`}
        >
          <Copy className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={handlePaste}
          disabled={!clipboard}
          aria-label="Paste block"
          title="Paste block"
          className={`${actionBtnBase} ${
            clipboard
              ? 'border-blue-500 bg-blue-600/15 text-blue-600 dark:text-blue-300 hover:bg-blue-600/25'
              : actionBtnNeutral
          }`}
        >
          <ClipboardPaste className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={handleToggleMute}
          disabled={!selectedId || isStartSelected}
          aria-label={selectedFound?.block.muted ? 'Enable block' : 'Mute block'}
          title={selectedFound?.block.muted ? 'Enable block' : 'Mute block'}
          className={`${actionBtnBase} ${
            selectedFound?.block.muted
              ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-300'
              : actionBtnNeutral
          }`}
        >
          {selectedFound?.block.muted ? (
            <Volume2 className="w-4 h-4" />
          ) : (
            <VolumeX className="w-4 h-4" />
          )}
        </button>

        <button
          type="button"
          onClick={handleDeleteSelected}
          disabled={!selectedId || isStartSelected}
          aria-label={confirmDelete ? 'Tap again to confirm delete' : 'Delete block'}
          title={confirmDelete ? 'Tap again to delete' : 'Delete block'}
          className={`snap-start h-9 sm:h-10 ${confirmDelete ? 'px-2.5 gap-1' : 'w-9 sm:w-10'} rounded-xl border text-[11px] font-bold inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
            confirmDelete
              ? 'border-red-600 bg-red-600 text-white'
              : isDark
                ? 'border-red-900/70 bg-slate-800 text-red-400 hover:bg-red-950/40'
                : 'border-red-200 bg-white text-red-600 hover:bg-red-50'
          }`}
        >
          <Trash2 className="w-4 h-4" />
          {confirmDelete && <span>?</span>}
        </button>

        {anyBranches && (
          <button
            type="button"
            onClick={handleToggleFoldAll}
            aria-label={allFolded ? 'Expand all branches' : 'Fold all branches'}
            title={allFolded ? 'Expand all branches' : 'Fold all branches'}
            className={`${actionBtnBase} ${actionBtnNeutral}`}
          >
            {allFolded ? (
              <UnfoldVertical className="w-4 h-4" />
            ) : (
              <FoldVertical className="w-4 h-4" />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            setMultiSelectMode((m) => {
              if (m) setMultiSelectedIds(new Set());
              return !m;
            });
          }}
          aria-label="Toggle multi-select"
          title="Multi-select blocks (to wrap in If/Loop)"
          className={`${actionBtnBase} ${
            multiSelectMode
              ? 'border-orange-500 bg-orange-500/15 text-orange-600 dark:text-orange-300'
              : actionBtnNeutral
          }`}
        >
          <CheckSquare className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setWrapOpen(true)}
          disabled={wrapCount === 0}
          aria-label="Wrap selection in logic block"
          title="Wrap selected block(s) in If/Else, Try/Catch, or Loop"
          className={`${actionBtnBase} ${actionBtnNeutral}`}
        >
          <GitBranch className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setHistoryOpen(true)}
          aria-label="Run history"
          title="Execution history log"
          className={`${actionBtnBase} ${actionBtnNeutral}`}
        >
          <History className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={handleBlankConfirm}
          aria-label={confirmBlank ? 'Tap again to clear workflow' : 'Clear to blank workflow'}
          title={confirmBlank ? 'Tap again to clear' : 'Clear workflow back to Start only'}
          className={`snap-start h-9 sm:h-10 ${confirmBlank ? 'px-2.5 gap-1' : 'w-9 sm:w-10'} rounded-xl border text-[11px] font-bold inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
            confirmBlank
              ? 'border-amber-600 bg-amber-500 text-white'
              : actionBtnNeutral
          }`}
        >
          <Eraser className="w-4 h-4" />
          {confirmBlank && <span>?</span>}
        </button>
        </div>
      </div>

      {/* Canvas Search bar */}
      {searchOpen && (
        <div
          className={`px-3 py-2 border-b flex items-center gap-2 shrink-0 ${
            isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
          }`}
        >
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="search"
            autoFocus
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSearchIdx(0);
            }}
            placeholder="Find block, label, note, or {{variable}}..."
            className={`flex-1 min-w-0 h-8 px-2 rounded-lg border text-[12.5px] outline-none ${
              isDark ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-slate-50 border-slate-200 text-slate-900'
            }`}
          />
          <span className="text-[11px] font-mono text-slate-400 shrink-0">
            {searchMatchesList.length > 0 ? `${(searchIdx % searchMatchesList.length) + 1}/${searchMatchesList.length}` : '0'}
          </span>
          <button
            type="button"
            disabled={searchMatchesList.length === 0}
            onClick={() => setSearchIdx((i) => (i - 1 + searchMatchesList.length) % searchMatchesList.length)}
            className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-700 flex items-center justify-center disabled:opacity-35 cursor-pointer"
            aria-label="Previous match"
          >
            <ChevronUp className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={searchMatchesList.length === 0}
            onClick={() => setSearchIdx((i) => (i + 1) % searchMatchesList.length)}
            className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-700 flex items-center justify-center disabled:opacity-35 cursor-pointer"
            aria-label="Next match"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setSearchOpen(false);
              setSearchQuery('');
            }}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 cursor-pointer"
            aria-label="Close search"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Optional inline notification permission hint */}
      {notifTip && (
        <div
          className={`px-3 py-2 border-b text-[11.5px] sm:text-[12px] flex items-center justify-between gap-2 shrink-0 ${
            notifPerm === 'granted'
              ? isDark
                ? 'bg-emerald-950/60 border-emerald-800 text-emerald-200'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : isDark
                ? 'bg-amber-950/50 border-amber-800/70 text-amber-200'
                : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <span className="leading-snug">{notifTip}</span>
          <button
            type="button"
            onClick={() => setNotifTip(null)}
            aria-label="Dismiss notification message"
            className="w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0 opacity-75 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Floating Move & Engulf dropdown (fixed positioning prevents overflow-x-auto clipping) */}
      {moveMenuOpen && moveMenuPos && (
        <div
          ref={moveMenuRef}
          role="menu"
          style={{ top: moveMenuPos.top, left: moveMenuPos.left }}
          className={`fixed z-[95] w-[204px] max-h-[70vh] overflow-y-auto rounded-xl border p-1.5 shadow-xl flex flex-col gap-1 ${
            isDark
              ? 'bg-slate-900 border-slate-700 text-slate-100'
              : 'bg-white border-slate-200 text-slate-800'
          }`}
        >
          <button
            type="button"
            role="menuitem"
            disabled={!canIndent}
            onClick={() => {
              handleIndent();
              setMoveMenuOpen(false);
            }}
            className={`h-10 px-2.5 rounded-lg text-[12.5px] font-semibold inline-flex items-center gap-2.5 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
              isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
            }`}
          >
            <Indent className="w-4 h-4 shrink-0" />
            <span>Indent Inside Above</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!canOutdent}
            onClick={() => {
              handleOutdent();
              setMoveMenuOpen(false);
            }}
            className={`h-10 px-2.5 rounded-lg text-[12.5px] font-semibold inline-flex items-center gap-2.5 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
              isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
            }`}
          >
            <Outdent className="w-4 h-4 shrink-0" />
            <span>Outdent</span>
          </button>
          <div className={`my-0.5 border-t ${isDark ? 'border-slate-800' : 'border-slate-100'}`} />
          <button
            type="button"
            role="menuitem"
            disabled={!canMoveUp}
            onClick={() => {
              handleMoveUp();
              setMoveMenuOpen(false);
            }}
            className={`h-10 px-2.5 rounded-lg text-[12.5px] font-semibold inline-flex items-center gap-2.5 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
              isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
            }`}
          >
            <ArrowUp className="w-4 h-4 shrink-0" />
            <span>Move Up</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!canMoveDown}
            onClick={() => {
              handleMoveDown();
              setMoveMenuOpen(false);
            }}
            className={`h-10 px-2.5 rounded-lg text-[12.5px] font-semibold inline-flex items-center gap-2.5 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
              isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
            }`}
          >
            <ArrowDown className="w-4 h-4 shrink-0" />
            <span>Move Down</span>
          </button>
          <div className={`my-0.5 border-t ${isDark ? 'border-slate-800' : 'border-slate-100'}`} />
          <button
            type="button"
            role="menuitem"
            disabled={!canEngulf}
            onClick={() => {
              if (selectedId) handleEngulfNextById(selectedId);
              setMoveMenuOpen(false);
            }}
            className={`h-10 px-2.5 rounded-lg text-[12.5px] font-semibold inline-flex items-center gap-2.5 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
              isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
            }`}
          >
            <ArrowDownToLine className="w-4 h-4 shrink-0" />
            <span>Engulf Next Block</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!canEngulf}
            onClick={() => {
              handleEngulfAllBelow();
              setMoveMenuOpen(false);
            }}
            className={`h-10 px-2.5 rounded-lg text-[12.5px] font-semibold inline-flex items-center gap-2.5 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
              isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
            }`}
          >
            <ArrowDownToLine className="w-4 h-4 shrink-0" />
            <span>Engulf All Below</span>
          </button>
          {!selectedHasBranches && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                handleAddInsideSlot();
                setMoveMenuOpen(false);
              }}
              className={`h-10 px-2.5 rounded-lg text-[12.5px] font-semibold inline-flex items-center gap-2.5 cursor-pointer ${
                isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
              }`}
            >
              <ListPlus className="w-4 h-4 shrink-0" />
              <span>Add Inside Slot</span>
            </button>
          )}
          {canUnwrap && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                handleUnwrapChildren();
                setMoveMenuOpen(false);
              }}
              className={`h-10 px-2.5 rounded-lg text-[12.5px] font-semibold inline-flex items-center gap-2.5 cursor-pointer ${
                isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
              }`}
            >
              <PackageOpen className="w-4 h-4 shrink-0" />
              <span>Release Children</span>
            </button>
          )}
        </div>
      )}

      {/* Drafting Dot-Grid Canvas (smooth horizontal scrolling) */}
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) setSelectedId(null);
        }}
        style={{
          backgroundImage: isDark
            ? 'radial-gradient(rgba(148,163,184,0.22) 1.2px, transparent 1.2px)'
            : 'radial-gradient(rgba(100,116,139,0.28) 1.2px, transparent 1.2px)',
          backgroundSize: '20px 20px',
        }}
        className="relative flex-1 w-full min-w-0 overflow-auto p-3 sm:p-8"
      >
        <div
          style={{ zoom }}
          className="inline-flex flex-col items-start min-w-max pb-20"
        >
          {/* High-contrast amber Start root node */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => handleToggleCollapse(START_NODE_ID)}
              aria-label={startCollapsed ? 'Expand Start flow' : 'Collapse Start flow'}
              className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg border-2 flex items-center justify-center shrink-0 cursor-pointer ${
                isDark
                  ? 'border-amber-500/80 bg-slate-900 text-amber-300 hover:bg-slate-800'
                  : 'border-amber-600 bg-white text-amber-700 hover:bg-amber-50'
              }`}
            >
              {startCollapsed ? <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Minus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setSelectedId(START_NODE_ID)}
              className={`h-[42px] sm:h-[48px] px-2.5 sm:px-3.5 rounded-xl border-2 text-slate-950 shadow-md flex items-center gap-1.5 sm:gap-2.5 shrink-0 cursor-pointer transition-shadow ${
                activeTriggerConfig.mode === 'auto'
                  ? activeTriggerConfig.enabled === false
                    ? 'bg-slate-300 border-slate-500 border-dashed opacity-80'
                    : 'bg-emerald-500 border-emerald-600 text-white'
                  : activeTriggerConfig.enabled === false
                    ? 'bg-amber-300 border-amber-500 border-dashed opacity-80'
                    : 'bg-amber-500 border-amber-600'
              } ${
                isStartSelected
                  ? isDark
                    ? 'ring-2 ring-blue-400 ring-offset-2 ring-offset-slate-950'
                    : 'ring-2 ring-blue-600 ring-offset-2 ring-offset-slate-100'
                  : ''
              }`}
              title="Tap to select Start trigger, then tap Edit to switch Manual / Auto events"
            >
              <span
                className={`w-6 h-6 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center shrink-0 ${
                  activeTriggerConfig.mode === 'auto' && activeTriggerConfig.enabled !== false
                    ? 'bg-white text-emerald-700'
                    : 'bg-slate-950 text-amber-400'
                }`}
              >
                {activeTriggerConfig.mode === 'auto' ? (
                  <Zap className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-current" />
                ) : (
                  <Play className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-current" />
                )}
              </span>
              <span className="text-[12.5px] sm:text-[14px] font-extrabold tracking-tight">Start</span>
              <span
                className={`text-[9.5px] sm:text-[10px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                  activeTriggerConfig.mode === 'auto' && activeTriggerConfig.enabled !== false
                    ? 'bg-emerald-950/25 text-white'
                    : 'bg-slate-950/15 text-slate-950'
                }`}
              >
                {activeTriggerConfig.enabled === false
                  ? 'PAUSED'
                  : activeTriggerConfig.mode === 'auto'
                    ? 'AUTO'
                    : 'MANUAL'}
              </span>
              <span
                className={`text-[10.5px] sm:text-[11.5px] font-mono font-semibold px-1.5 sm:px-2 py-0.5 rounded-md ${
                  activeTriggerConfig.mode === 'auto' && activeTriggerConfig.enabled !== false
                    ? 'bg-emerald-700/60 text-white'
                    : 'bg-amber-400/80 text-slate-950'
                }`}
              >
                {formatTriggerSummary(activeTriggerConfig, activeWorkflow.trigger)}
              </span>
              {startCollapsed && totalBlockCount > 0 && (
                <span className="text-[10.5px] sm:text-[11.5px] font-mono font-bold">
                  ({totalBlockCount} hidden)
                </span>
              )}
            </button>

            {isStartSelected && (
              <button
                type="button"
                onClick={() => setEditingStart(true)}
                aria-label="Edit Start trigger"
                title="Edit Start trigger"
                className="h-9 w-9 sm:w-auto sm:h-10 sm:px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-[12px] font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer shadow-sm"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Edit Start</span>
              </button>
            )}
          </div>

          {/* Root dotted vertical connector line + children + final "+" slot */}
          {!startCollapsed && (
            <div
              className={`ml-3.5 sm:ml-4 pl-0 pt-2.5 sm:pt-3 border-l-2 border-dotted flex flex-col gap-2.5 sm:gap-3 ${
                isDark ? 'border-slate-600' : 'border-slate-400'
              }`}
            >
              {blocks.map((blk, idx) => (
                <TreeBlockRow
                  key={blk.id}
                  block={blk}
                  parentBranchId={null}
                  index={idx}
                  siblingCount={blocks.length}
                  selectedId={selectedId}
                  multiSelectedIds={multiSelectedIds}
                  justAddedId={justAddedId}
                  activeDebugBlockId={activeDebugBlockId}
                  searchHitId={activeSearchHitId}
                  searchMatches={searchMatchesSet}
                  validationMap={validationMap}
                  collapsedIds={collapsedIds}
                  isDark={isDark}
                  reducedMotion={reducedMotion}
                  onSelect={handleSelectBlock}
                  onToggleCollapse={handleToggleCollapse}
                  onOpenInsert={handleOpenInsert}
                  onOpenEdit={handleOpenEdit}
                  onEngulfNext={handleEngulfNextById}
                />
              ))}

              {/* Single icon-only square "+" button beneath the last block */}
              <div className="flex items-center">
                <div
                  className={`w-3.5 sm:w-5 border-t-2 border-dotted shrink-0 ${
                    isDark ? 'border-slate-600' : 'border-slate-400'
                  }`}
                />
                <PlusSlot
                  parentBranchId={null}
                  index={blocks.length}
                  isDark={isDark}
                  onOpenInsert={handleOpenInsert}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Floating Zoom Controls + Action Toast */}
      <div className="pointer-events-none fixed sm:absolute bottom-3 right-3 z-[72] flex items-center gap-2">
        {actionToast && (
          <div className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-[12px] font-semibold shadow-lg">
            {actionToast}
          </div>
        )}
        <div
          className={`pointer-events-auto flex items-center gap-0.5 p-1 rounded-xl border shadow-md backdrop-blur ${
            isDark
              ? 'bg-slate-900/90 border-slate-700 text-slate-200'
              : 'bg-white/95 border-slate-200 text-slate-700'
          }`}
        >
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.1) * 10) / 10))}
            aria-label="Zoom out"
            className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            title="Reset zoom"
            className="px-1.5 h-7 rounded-lg font-mono text-[11px] font-bold hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.4, Math.round((z + 0.1) * 10) / 10))}
            aria-label="Zoom in"
            className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Component selector sheet */}
      {insertSlot && (
        <QuickInsertSheet
          isDark={isDark}
          onClose={() => setInsertSlot(null)}
          onPick={handlePickBlockType}
        />
      )}

      {/* Block settings dialog (ALWAYS bottom sheet mobile, centered modal sm+) */}
      {editingFound && (
        <NodeInspectorSheet
          block={editingFound.block}
          upstreamVars={editingUpstreamVars}
          isDark={isDark}
          libraries={libraries}
          allWorkflows={workflows}
          vaultSecrets={vaultSecrets}
          validationIssues={validationMap[editingFound.block.id] || []}
          onClose={() => setEditingId(null)}
          onSave={handleSaveEditedBlock}
          onDelete={handleDeleteFromInspector}
        />
      )}

      {/* Workflows & templates manager modal */}
      {managerOpen && (
        <WorkflowsManagerModal
          workflows={workflows}
          activeId={activeId}
          isDark={isDark}
          onClose={() => setManagerOpen(false)}
          onSelect={(id) => {
            const found = workflows.find((w) => w.id === id);
            if (found) switchToWorkflow(found);
          }}
          onCreateBlank={handleCreateBlankWorkflow}
          onLoadTemplate={handleLoadTemplate}
          onRenameOrTrigger={handleRenameOrTrigger}
          onUpdateMetadata={handleUpdateMetadata}
          onDelete={handleDeleteWorkflow}
          onExportJson={handleExportJson}
          onOpenImportJson={() => setImportJsonOpen(true)}
          onOpenSnapshots={() => setSnapshotsOpen(true)}
          onEditStartTrigger={() => setEditingStart(true)}
          onSwitchClassic={
            onSwitchClassic
              ? () => {
                  setManagerOpen(false);
                  onSwitchClassic();
                }
              : undefined
          }
        />
      )}

      {/* Editable Start Trigger dialog (Manual or Auto with 24 event types) */}
      {editingStart && (
        <StartTriggerSheet
          initialConfig={activeTriggerConfig}
          fallbackLabel={activeWorkflow.trigger}
          libraries={libraries}
          isDark={isDark}
          onClose={() => setEditingStart(false)}
          onSave={handleSaveStartTrigger}
        />
      )}

      {/* Interactive step-by-step preview runner */}
      {previewOpen && (
        <PreviewRunnerModal
          workflow={previewWorkflowObj}
          isDark={isDark}
          libraries={libraries}
          recordsByLibrary={recordsByLibrary}
          liveCallbacks={liveCallbacks}
          onActiveBlockChange={setActiveDebugBlockId}
          onNavigateTarget={onOpenRecord || liveCallbacks?.navigateTo}
          onClose={() => setPreviewOpen(false)}
        />
      )}

      {/* Extra feature modals */}
      {historyOpen && (
        <RunHistoryModal
          isDark={isDark}
          workflows={workflows}
          initialWorkflowId={activeId}
          onClose={() => setHistoryOpen(false)}
        />
      )}
      {snapshotsOpen && (
        <SnapshotsModal
          isDark={isDark}
          workflow={previewWorkflowObj}
          onRestore={handleRestoreSnapshot}
          onClose={() => setSnapshotsOpen(false)}
        />
      )}
      {vaultOpen && (
        <AuthVaultModal
          isDark={isDark}
          onChange={setVaultSecrets}
          onClose={() => setVaultOpen(false)}
        />
      )}
      {quietOpen && (
        <QuietHoursModal
          isDark={isDark}
          onClose={() => setQuietOpen(false)}
        />
      )}
      {importJsonOpen && (
        <ImportJsonModal
          isDark={isDark}
          onImport={handleImportWorkflows}
          onClose={() => setImportJsonOpen(false)}
        />
      )}
      {classicImportOpen && (
        <ClassicImportModal
          isDark={isDark}
          classicAutomations={classicAutomations}
          libraries={libraries}
          onImportWorkflow={(wf) => handleImportWorkflows([wf])}
          onClose={() => setClassicImportOpen(false)}
        />
      )}
      {wrapOpen && (
        <WrapBlockModal
          isDark={isDark}
          selectedCount={wrapCount}
          onSelect={handleWrapSelection}
          onClose={() => setWrapOpen(false)}
        />
      )}
    </div>
  );
}
