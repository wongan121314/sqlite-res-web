/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Bot,
  CheckCheck,
  CheckCircle2,
  Columns3,
  Database,
  ExternalLink,
  FileText,
  FolderPlus,
  History,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Paperclip,
  Pencil,
  Play,
  PlusCircle,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  User,
  X,
  Zap,
} from 'lucide-react';
import {
  AutomationAction,
  AutomationCondition,
  AutomationDef,
  AutomationScope,
  AutomationTriggerType,
  CellValue,
  FieldDef,
  FieldType,
  LibraryDef,
  RecordRow,
  formatNumberDisplay,
  isLayoutFieldType,
  isMediaAsset,
  summarizeRecordTitle,
  uid,
} from '../types/database';
import { ABOUT_APP_CONTEXT, getCurrentDateContextLine } from '../data/appMeta';
import { evaluateSafeFormula } from '../utils/safeFormula';
import { AssistantAttachmentPayload, requestAssistant } from '../services/aiClient';
import { LibraryComment, commentTimestampToDate, toSafeFirestoreId } from '../services/firestoreSharing';
import { MarkdownRenderer } from './MarkdownRenderer';
import { SavedChartDef, aggregateChartData } from './LibraryChartsPanel';
import { ChartAgg, ChartType, SvgChart } from './SvgChart';
import { STORAGE_KEYS } from '../utils/persistence';
import { IconTilePicker } from './IconTilePicker';
import { normalizeDateForField } from '../utils/dateUtils';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  BLOCK_META_MAP,
  FlowBlock,
  FlowBlockType,
  FlowBranch,
  FlowWorkflow,
  START_EVENT_CATALOG,
  StartEventType,
  StartTriggerConfig,
  createBlock,
  fkUid,
  formatTriggerSummary,
  getDefaultTriggerConfig,
} from './flowkit/types';
import {
  deleteWorkflowFromCloud,
  loadStoredWorkflows,
  pushWorkflowToCloud,
  saveStoredWorkflows,
} from './flowkit/storage';
import { LiveFlowCallbacks, executeFlowWorkflowLive } from './flowkit/liveRuntime';

const MAX_ATTACHMENT_BYTES = 1024 * 1024; // 1 MB

const ALLOWED_FIELD_TYPES = new Set<FieldType>([
  // Basic
  'text',
  'textarea',
  'integer',
  'real',
  'checkbox',
  'password',
  // Choice & Scale
  'select',
  'radio',
  'checkbox_group',
  'multiselect',
  'list',
  'range',
  'rating',
  'status',
  'color',
  // Date & Time
  'date',
  'time',
  'datetime',
  'duration',
  'month',
  'week',
  'year',
  // Contact & Location
  'email',
  'tel',
  'url',
  'address',
  'location',
  'contact',
  'barcode',
  // Media & Files
  'file',
  'camera',
  'audio',
  'video',
  'signature',
  'draw',
  // Links & Logic
  'relation',
  'lookup',
  'rollup',
  'formula',
  'json',
  'subform',
  // Layout & UI
  'layout_row',
  'layout_column',
  'layout_page',
  'layout_collapse',
  'layout_accordion',
  'layout_wizard',
  'layout_fork',
  'layout_spacer',
  'layout_text',
]);

const VALID_CHART_TYPES = new Set<ChartType>([
  'bar',
  'line',
  'pie',
  'doughnut',
  'area',
  'scatter',
  'bubble',
  'radar',
  'polar',
  'heatmap',
  'boxplot',
]);

const VALID_CHART_AGGS = new Set<ChartAgg>(['count', 'sum', 'avg', 'min', 'max']);

export interface ProposedLibraryFieldInput {
  key?: string;
  label: string;
  type: FieldType;
  required?: boolean;
  readonly?: boolean;
  hiddenInForm?: boolean;
  width?: 'half' | 'full';
  section?: string;
  isTitle?: boolean;
  showInTable?: boolean;
  showInCard?: boolean;
  showInReminders?: boolean;
  helpText?: string;
  choices?: string[];
  options?: Record<string, unknown>;
}

export interface ProposedLibraryFieldEdit {
  keyOrLabel: string;
  label?: string;
  type?: FieldType;
  required?: boolean;
  readonly?: boolean;
  hiddenInForm?: boolean;
  width?: 'half' | 'full';
  section?: string;
  isTitle?: boolean;
  showInTable?: boolean;
  showInCard?: boolean;
  showInReminders?: boolean;
  helpText?: string;
  choices?: string[];
  options?: Record<string, unknown>;
}

export type AssistantActionStatus = 'pending' | 'saving' | 'saved' | 'dismissed' | 'error';

export type ProposedAssistantAction =
  | {
      id: string;
      type: 'create' | 'update';
      libraryId: string;
      libraryName?: string;
      recordId?: string;
      recordLabel?: string;
      summary?: string;
      fields: Record<string, unknown>;
      status: AssistantActionStatus;
      error?: string;
      savedRecordId?: string;
      savedLibraryId?: string;
    }
  | {
      id: string;
      type: 'create_chart' | 'update_chart';
      chartId?: string;
      libraryId: string;
      libraryName?: string;
      title: string;
      chartType: ChartType;
      xFieldKey: string;
      yFieldKey: string;
      agg: ChartAgg;
      palette: string;
      showValues: boolean;
      onDashboard: boolean;
      summary?: string;
      status: AssistantActionStatus;
      error?: string;
      savedChartId?: string;
    }
  | {
      id: string;
      type: 'create_library';
      name: string;
      singularName?: string;
      group?: string;
      description?: string;
      icon?: string;
      color?: string;
      fields: ProposedLibraryFieldInput[];
      summary?: string;
      status: AssistantActionStatus;
      error?: string;
      savedLibraryId?: string;
    }
  | {
      id: string;
      type: 'update_library';
      libraryId: string;
      libraryName?: string;
      name?: string;
      singularName?: string;
      group?: string;
      description?: string;
      addFields: ProposedLibraryFieldInput[];
      editFields?: ProposedLibraryFieldEdit[];
      summary?: string;
      status: AssistantActionStatus;
      error?: string;
      savedLibraryId?: string;
    }
  | {
      id: string;
      type: 'delete_library';
      libraryId: string;
      libraryName?: string;
      summary?: string;
      status: AssistantActionStatus;
      error?: string;
    }
  | {
      id: string;
      type: 'create_group';
      groupName: string;
      summary?: string;
      status: AssistantActionStatus;
      error?: string;
    }
  | {
      id: string;
      type: 'rename_group';
      groupName: string;
      newGroupName: string;
      summary?: string;
      status: AssistantActionStatus;
      error?: string;
    }
  | {
      id: string;
      type: 'delete_group';
      groupName: string;
      summary?: string;
      status: AssistantActionStatus;
      error?: string;
    }
  | {
      id: string;
      type: 'create_automation';
      name: string;
      description?: string;
      enabled: boolean;
      scope: AutomationScope;
      libraryId?: string;
      fieldKey?: string;
      trigger: AutomationTriggerType;
      triggerValue?: string;
      dailyTime?: string;
      conditions: AutomationCondition[];
      actions: AutomationAction[];
      summary?: string;
      status: AssistantActionStatus;
      error?: string;
    }
  | {
      id: string;
      type: 'update_automation';
      automationId: string;
      automationName?: string;
      patch: Partial<AutomationDef>;
      summary?: string;
      status: AssistantActionStatus;
      error?: string;
    }
  | {
      id: string;
      type: 'toggle_automation';
      automationId: string;
      automationName?: string;
      enabled: boolean;
      summary?: string;
      status: AssistantActionStatus;
      error?: string;
    }
  | {
      id: string;
      type: 'run_automation';
      automationId: string;
      automationName?: string;
      summary?: string;
      status: AssistantActionStatus;
      error?: string;
    }
  | {
      id: string;
      type: 'delete_automation';
      automationId: string;
      automationName?: string;
      summary?: string;
      status: AssistantActionStatus;
      error?: string;
    }
  | {
      id: string;
      type: 'create_workflow';
      name: string;
      description?: string;
      folder?: string;
      tags?: string[];
      favorite?: boolean;
      triggerConfig: StartTriggerConfig;
      blocks: FlowBlock[];
      summary?: string;
      status: AssistantActionStatus;
      error?: string;
    }
  | {
      id: string;
      type: 'update_workflow';
      workflowId: string;
      workflowName?: string;
      patch: {
        name?: string;
        description?: string;
        folder?: string;
        tags?: string[];
        favorite?: boolean;
        triggerConfig?: StartTriggerConfig;
        blocks?: FlowBlock[];
      };
      summary?: string;
      status: AssistantActionStatus;
      error?: string;
    }
  | {
      id: string;
      type: 'toggle_workflow';
      workflowId: string;
      workflowName?: string;
      enabled: boolean;
      summary?: string;
      status: AssistantActionStatus;
      error?: string;
    }
  | {
      id: string;
      type: 'run_workflow';
      workflowId: string;
      workflowName?: string;
      dryRun?: boolean;
      summary?: string;
      status: AssistantActionStatus;
      error?: string;
    }
  | {
      id: string;
      type: 'delete_workflow';
      workflowId: string;
      workflowName?: string;
      summary?: string;
      status: AssistantActionStatus;
      error?: string;
    };

interface LocalAttachment extends AssistantAttachmentPayload {
  id: string;
  size: number;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  attachmentNames?: string[];
  actions?: ProposedAssistantAction[];
  createdAt: string;
}

interface SavedChatSession {
  id: string;
  title: string;
  updatedAt: string;
  messages: ChatMessage[];
}

function loadChatHistory(): SavedChatSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.aiChatHistory);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s): s is SavedChatSession =>
        Boolean(s && typeof s.id === 'string' && Array.isArray(s.messages))
    );
  } catch {
    return [];
  }
}

function saveChatHistory(sessions: SavedChatSession[]) {
  try {
    localStorage.setItem(STORAGE_KEYS.aiChatHistory, JSON.stringify(sessions.slice(0, 40)));
  } catch {
    // ignore quota errors
  }
}

function deriveChatTitle(msgs: ChatMessage[]): string {
  const firstUser = msgs.find((m) => m.role === 'user');
  if (!firstUser) return 'New conversation';
  const cleaned = firstUser.content.replace(/\s+/g, ' ').trim();
  return cleaned.length > 48 ? `${cleaned.slice(0, 48)}…` : cleaned || 'Conversation';
}

interface MentionItem {
  id: string;
  kind: 'library' | 'field';
  libraryId: string;
  label: string;
  sublabel: string;
  insertText: string;
  meta: string;
  libNameLower: string;
  fieldLabelLower: string;
  fieldKeyLower: string;
  searchText: string;
}

interface MentionState {
  query: string;
  start: number;
  end: number;
}

function detectMention(text: string, cursor: number): MentionState | null {
  const safeCursor = Math.max(0, Math.min(cursor, text.length));
  const before = text.slice(0, safeCursor);
  const match = before.match(/(^|\s)@([^\s@]*)$/);
  if (!match) return null;
  const query = match[2] ?? '';
  const start = safeCursor - query.length - 1;
  return { query, start, end: safeCursor };
}

interface SpeechRecognitionAlternative {
  transcript: string;
}
interface SpeechRecognitionResult {
  0: SpeechRecognitionAlternative;
  isFinal: boolean;
}
interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResult>;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export interface SharedLibraryChatMeta {
  libraryId: string;
  name: string;
  isOwner: boolean;
  ownerEmail?: string;
}

export interface AIAssistantViewProps {
  libraries: LibraryDef[];
  recordsByLibrary: Record<string, RecordRow[]>;
  customGroupNames?: string[];
  savedCharts?: SavedChartDef[];
  unlockedLibraryIds?: Set<string>;
  sharedCommentsByLibrary?: Record<string, LibraryComment[]>;
  sharedLibrariesMeta?: SharedLibraryChatMeta[];
  onRefreshSharedChats?: () => Promise<void>;
  onSaveRecord?: (
    libraryId: string,
    draft: Record<string, CellValue>,
    isNew: boolean,
    existingId?: string
  ) => Promise<{ ok: boolean; error?: string; recordId?: string }>;
  onJumpToRecord?: (libraryId: string, recordId: string) => void;
  onSaveChart?: (chart: SavedChartDef) => void;
  onCreateLibrary?: (input: {
    name: string;
    singularName?: string;
    group?: string;
    description?: string;
    icon?: string;
    color?: string;
    fields?: ProposedLibraryFieldInput[];
  }) => { ok: boolean; error?: string; libraryId?: string };
  onUpdateLibrary?: (
    libraryId: string,
    patch: {
      name?: string;
      singularName?: string;
      group?: string;
      description?: string;
      addFields?: ProposedLibraryFieldInput[];
      editFields?: ProposedLibraryFieldEdit[];
    }
  ) => { ok: boolean; error?: string };
  onDeleteLibrary?: (libraryId: string) => { ok: boolean; error?: string };
  onCreateGroup?: (groupName: string) => { ok: boolean; error?: string };
  onRenameGroup?: (groupName: string, newGroupName: string) => { ok: boolean; error?: string };
  onDeleteGroup?: (groupName: string) => { ok: boolean; error?: string };
  automations?: AutomationDef[];
  onCreateAutomation?: (auto: AutomationDef) => { ok: boolean; error?: string };
  onUpdateAutomation?: (auto: AutomationDef) => { ok: boolean; error?: string };
  onToggleAutomation?: (id: string, enabled?: boolean) => { ok: boolean; error?: string };
  onRunAutomation?: (id: string) => { ok: boolean; error?: string };
  onDeleteAutomation?: (id: string) => { ok: boolean; error?: string };
  liveFlowCallbacks?: LiveFlowCallbacks;
  fbUser?: FirebaseUser | null;
  initialDraft?: { id: number; text: string; libraryId?: string } | null;
  onClearInitialDraft?: () => void;
}

const STARTER_PROMPTS = [
  'Give me a complete summary of all my libraries and record counts.',
  'Create a bar chart from one of my libraries so I can review and save it.',
  'Summarize the recent messages and tasks from our shared library chats.',
  'What is new in Fieldbase, and who developed this app?',
];

const READONLY_OR_BINARY_TYPES = new Set([
  'formula',
  'lookup',
  'rollup',
  'camera',
  'file',
  'audio',
  'video',
  'draw',
  'signature',
]);

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function serializeValue(val: unknown): string {
  if (val === null || val === undefined || val === '') return '';
  if (isMediaAsset(val)) return `[File: ${val.name || 'attachment'}]`;
  if (Array.isArray(val)) return val.map(serializeValue).filter(Boolean).join(', ');
  if (typeof val === 'object') return '';
  const s = String(val).trim();
  return s.length > 140 ? `${s.slice(0, 140)}...` : s;
}

function buildWorkspaceSnapshot(
  libraries: LibraryDef[],
  recordsByLibrary: Record<string, RecordRow[]>,
  question: string,
  selectedLibId: string,
  customGroupNames: string[],
  savedCharts: SavedChartDef[],
  activeChart: SavedChartDef | null,
  sharedCommentsByLibrary: Record<string, LibraryComment[]> = {},
  sharedLibrariesMeta: SharedLibraryChatMeta[] = [],
  automations: AutomationDef[] = []
): string {
  const scopeLibs =
    selectedLibId === '__all__'
      ? libraries
      : libraries.filter((l) => l.id === selectedLibId);

  const keywords = question
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);

  const allGroups = Array.from(
    new Set([
      'My Libraries',
      ...customGroupNames,
      ...libraries.map((l) => (l.group || 'My Libraries').trim()).filter(Boolean),
    ])
  );

  const lines: string[] = [];
  lines.push(`=== ABOUT APP ===\n${ABOUT_APP_CONTEXT}`);
  lines.push(`=== CURRENT DATE ===\n${getCurrentDateContextLine()}`);
  lines.push(`Sidebar Groups (${allGroups.length}): ${allGroups.join(', ')}`);
  lines.push(`Total libraries in scope: ${scopeLibs.length}`);

  if (savedCharts.length > 0) {
    lines.push(
      `Saved Charts (${savedCharts.length}): ${savedCharts
        .slice(0, 30)
        .map(
          (c) =>
            `[chartId=${c.id}] "${c.title}" (libraryId=${c.libraryId}, type=${c.chartType}, x=${c.xFieldKey}, y=${c.yFieldKey || 'count'}, agg=${c.agg})`
        )
        .join(' | ')}`
    );
  }

  if (activeChart) {
    lines.push(
      `=== ACTIVE CHART BEING EDITED ===\nchartId=${activeChart.id}, title="${activeChart.title}", libraryId=${activeChart.libraryId}, chartType=${activeChart.chartType}, xFieldKey=${activeChart.xFieldKey}, yFieldKey=${activeChart.yFieldKey || ''}, agg=${activeChart.agg}, palette=${activeChart.palette}, showValues=${activeChart.showValues}, onDashboard=${activeChart.onDashboard !== false}`
    );
  }

  const scopedSharedChats = sharedLibrariesMeta.filter(
    (meta) =>
      selectedLibId === '__all__' ||
      meta.libraryId === selectedLibId ||
      meta.libraryId === toSafeFirestoreId(selectedLibId)
  );
  const sharedChatBudget = scopedSharedChats.length > 0 ? 7000 : 0;
  const perLibCharBudget = Math.max(
    1800,
    Math.floor((44000 - sharedChatBudget) / Math.max(1, scopeLibs.length))
  );

  for (const lib of scopeLibs) {
    const rows = recordsByLibrary[lib.id] || [];
    const dataFields = lib.fields.filter((f) => !isLayoutFieldType(f.type));

    const libBlock: string[] = [];
    libBlock.push(
      `\n=== LIBRARY: ${lib.name} (id: ${lib.id}, group: ${lib.group || 'My Libraries'}, records: ${rows.length}${lib.passwordHash ? ', passwordLocked=true' : ''}) ===`
    );
    if (lib.description) libBlock.push(`Description: ${lib.description}`);
    libBlock.push(
      `Fields: ${dataFields
        .map((f) => {
          const extras: string[] = [];
          if (f.required) extras.push('required');
          if (f.readonly) extras.push('readonly');
          if (f.isTitle) extras.push('title');
          if (f.section && f.section !== 'Details') extras.push(`section=${f.section}`);
          if (f.width) extras.push(`width=${f.width}`);
          if (f.options?.choices && f.options.choices.length > 0) {
            extras.push(`choices=${f.options.choices.slice(0, 12).join('|')}`);
          }
          if (f.options?.statusStages && f.options.statusStages.length > 0) {
            extras.push(`stages=${f.options.statusStages.map((s) => s.label).join('|')}`);
          }
          if (f.options?.expression) extras.push(`formula="${f.options.expression}"`);
          if (f.options?.targetLibraryId) extras.push(`target=${f.options.targetLibraryId}`);
          if (f.options?.displayFormat && f.options.displayFormat !== 'plain') extras.push(`format=${f.options.displayFormat}`);
          if (f.options?.currencySymbol) extras.push(`currency=${f.options.currencySymbol}`);
          if (f.options?.unit) extras.push(`unit=${f.options.unit}`);
          if (f.options?.min !== undefined || f.options?.max !== undefined) {
            extras.push(`range=${f.options.min ?? ''}..${f.options.max ?? ''}`);
          }
          if (f.options?.prefix) extras.push(`prefix="${f.options.prefix}"`);
          if (f.options?.suffix) extras.push(`suffix="${f.options.suffix}"`);
          if (f.options?.defaultChoice) extras.push(`default="${f.options.defaultChoice}"`);
          if (f.options?.defaultValue !== undefined && f.options.defaultValue !== '') {
            extras.push(`default=${String(f.options.defaultValue)}`);
          }
          if (f.options?.decimalPlaces !== undefined) extras.push(`decimals=${f.options.decimalPlaces}`);
          if (f.showInReminders !== undefined) extras.push(`reminders=${f.showInReminders}`);
          if (f.options?.enableCalculatorTile !== undefined) extras.push(`calcTile=${f.options.enableCalculatorTile}`);
          if (f.options?.enableNumberPickerTile !== undefined) extras.push(`numPickerTile=${f.options.enableNumberPickerTile}`);
          if (f.options?.openChildDirectly) extras.push('openChildDirectly=true');
          if (f.options?.lookupTargetFieldKey) extras.push(`lookupField=${f.options.lookupTargetFieldKey}`);
          if (f.options?.rollupAgg) extras.push(`rollup=${f.options.rollupAgg}`);
          if (f.options?.subformLibraryId) extras.push(`subform=${f.options.subformLibraryId}`);
          if (f.options?.booleanOnLabel || f.options?.booleanOffLabel) {
            extras.push(`labels=${f.options.booleanOnLabel || 'Yes'}/${f.options.booleanOffLabel || 'No'}`);
          }
          if (f.options?.minDate || f.options?.maxDate) extras.push(`dates=${f.options.minDate || ''}..${f.options.maxDate || ''}`);
          if (f.hiddenInForm) extras.push('hiddenInForm');
          if (READONLY_OR_BINARY_TYPES.has(f.type)) extras.push('read-only');
          return `${f.label} [${f.key}: ${f.type}${extras.length > 0 ? ` | ${extras.join(', ')}` : ''}]`;
        })
        .join(', ')}`
    );

    const numSummaries: string[] = [];
    for (const f of dataFields) {
      if (!['integer', 'real', 'formula', 'rating'].includes(f.type)) continue;
      const nums: number[] = [];
      for (const r of rows) {
        let raw: unknown = r[f.key];
        if (f.type === 'formula' && f.options?.expression) {
          const ev = evaluateSafeFormula(f.options.expression, r as Record<string, unknown>, dataFields);
          raw = ev.error ? null : ev.value;
        }
        if (raw === null || raw === undefined || raw === '') continue;
        const n = Number(String(raw).replace(/,/g, ''));
        if (Number.isFinite(n)) nums.push(n);
      }
      if (nums.length > 0) {
        const sum = nums.reduce((a, b) => a + b, 0);
        const avg = sum / nums.length;
        const min = Math.min(...nums);
        const max = Math.max(...nums);
        numSummaries.push(
          `${f.label}: count=${nums.length}, sum=${formatNumberDisplay(sum, f.options)}, avg=${formatNumberDisplay(Math.round(avg * 100) / 100, f.options)}, min=${formatNumberDisplay(min, f.options)}, max=${formatNumberDisplay(max, f.options)}`
        );
      }
    }
    if (numSummaries.length > 0) {
      libBlock.push(`Numeric stats: ${numSummaries.join(' | ')}`);
    }

    const scored = rows.map((row, idx) => {
      let score = 0;
      if (keywords.length > 0) {
        const hay = dataFields
          .map((f) => serializeValue(row[f.key]).toLowerCase())
          .join(' ');
        for (const kw of keywords) {
          if (hay.includes(kw)) score += 1;
        }
      }
      return { row, idx, score };
    });
    scored.sort((a, b) => b.score - a.score || a.idx - b.idx);

    let usedChars = libBlock.join('\n').length;
    let included = 0;
    const maxRows = selectedLibId === '__all__' ? 22 : 75;

    for (const item of scored) {
      if (included >= maxRows) break;
      const parts: string[] = [];
      for (const f of dataFields.slice(0, 14)) {
        let val: unknown = item.row[f.key];
        if (f.type === 'formula' && f.options?.expression) {
          const ev = evaluateSafeFormula(f.options.expression, item.row as Record<string, unknown>, dataFields);
          val = ev.error ? '' : ev.value;
        }
        const s = serializeValue(val);
        if (s) parts.push(`${f.label}=${s}`);
      }
      const line = `- [id=${item.row.__id}] ${parts.length > 0 ? parts.join(' | ') : '(empty record)'}`;
      if (usedChars + line.length + 1 > perLibCharBudget && included >= 3) break;
      libBlock.push(line);
      usedChars += line.length + 1;
      included++;
    }

    if (rows.length > included) {
      libBlock.push(`... (${rows.length - included} more record(s) omitted for brevity)`);
    }

    lines.push(libBlock.join('\n'));
  }

  if (scopedSharedChats.length > 0) {
    const chatSection: string[] = ['\n=== SHARED LIBRARY TEAM CHATS ==='];
    let usedChatChars = chatSection[0].length;
    for (const meta of scopedSharedChats) {
      const comments = sharedCommentsByLibrary[meta.libraryId] || [];
      const roleDesc = meta.isOwner ? 'Owner' : `Invited member (owner: ${meta.ownerEmail || 'unknown'})`;
      const header = `\n[Chat: ${meta.name} | libraryId=${meta.libraryId} | ${roleDesc} | messages=${comments.length}]`;
      chatSection.push(header);
      usedChatChars += header.length;

      if (comments.length === 0) {
        chatSection.push('- (No messages yet)');
        usedChatChars += 22;
        continue;
      }

      const recent = comments.slice(-25);
      for (const c of recent) {
        const dt = commentTimestampToDate(c.createdAt);
        const timeStr = dt ? dt.toISOString().slice(0, 16).replace('T', ' ') : 'pending';
        const attTag =
          c.attachmentKind === 'voice'
            ? ` [Voice note: ${c.attachmentName || 'audio'}]`
            : c.attachmentKind === 'file'
              ? ` [File: ${c.attachmentName || 'attachment'}]`
              : '';
        const editedTag = c.editedAt ? ' (edited)' : '';
        const cleanBody = (c.text || '').replace(/\s+/g, ' ').trim().slice(0, 320);
        const line = `- [${timeStr}] ${c.authorName} (${c.authorEmail})${editedTag}: ${cleanBody}${attTag}`;
        if (usedChatChars + line.length + 1 > 8500) break;
        chatSection.push(line);
        usedChatChars += line.length + 1;
      }
    }
    lines.push(chatSection.join('\n'));
  }

  // Automations / Macros snapshot
  const autoSection = ['\n\n=== CLASSIC AUTOMATIONS / MACROS ==='];
  if (automations.length === 0) {
    autoSection.push('(No classic automations or macros saved yet.)');
  } else {
    automations.slice(0, 50).forEach((a) => {
      autoSection.push(
        `- id=${a.id} | name="${a.name}" | enabled=${a.enabled} | scope=${a.scope} | libraryId=${a.libraryId || 'global'} | fieldKey=${a.fieldKey || '-'} | trigger=${a.trigger}${a.triggerValue ? `("${a.triggerValue}")` : ''} | conditions=${a.conditions.length} | actions=${a.actions.length} | ran=${a.runCount}`
      );
    });
  }
  lines.push(autoSection.join('\n'));

  // Visual FlowKit Workflows snapshot
  const flowList = loadStoredWorkflows();
  const flowSection = ['\n\n=== VISUAL WORKFLOWS (FLOWKIT) ==='];
  if (flowList.length === 0) {
    flowSection.push('(No visual FlowKit workflows saved yet.)');
  } else {
    flowList.slice(0, 60).forEach((wf) => {
      const cfg = wf.triggerConfig;
      const evtMeta = cfg?.eventType
        ? START_EVENT_CATALOG.find((e) => e.type === cfg.eventType)
        : undefined;
      const blockTypes: string[] = [];
      const collect = (arr: FlowBlock[]) => {
        for (const b of arr) {
          blockTypes.push(b.type);
          b.branches?.forEach((br) => collect(br.children || []));
        }
      };
      collect(wf.blocks || []);
      flowSection.push(
        `- id=${wf.id} | name="${wf.name}" | enabled=${cfg?.enabled !== false} | mode=${cfg?.mode || 'manual'} | event=${cfg?.eventType || 'manual'} | scope=${evtMeta?.scope || (cfg?.fieldKey ? 'field' : cfg?.libraryId ? 'library' : 'global')} | libraryId=${cfg?.libraryId || '-'} | fieldKey=${cfg?.fieldKey || '-'} | folder="${wf.folder || ''}" | blocks=${blockTypes.length} [${blockTypes.slice(0, 12).join(', ')}${blockTypes.length > 12 ? ', ...' : ''}]`
      );
    });
  }
  lines.push(flowSection.join('\n'));

  return lines.join('\n').slice(0, 58000);
}

function sanitizeFieldInputs(raw: unknown): ProposedLibraryFieldInput[] {
  if (!Array.isArray(raw)) return [];
  const out: ProposedLibraryFieldInput[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const label = typeof obj.label === 'string' ? obj.label.trim() : '';
    if (!label) continue;
    const rawType = typeof obj.type === 'string' ? (obj.type.trim().toLowerCase() as FieldType) : 'text';
    const type: FieldType = ALLOWED_FIELD_TYPES.has(rawType) ? rawType : 'text';
    const choices = Array.isArray(obj.choices)
      ? obj.choices.map((c) => String(c).trim()).filter(Boolean)
      : undefined;
    const options =
      obj.options && typeof obj.options === 'object' && !Array.isArray(obj.options)
        ? (obj.options as Record<string, unknown>)
        : undefined;
    const width = obj.width === 'half' || obj.width === 'full' ? obj.width : undefined;
    out.push({
      key: typeof obj.key === 'string' && obj.key.trim() ? obj.key.trim() : undefined,
      label,
      type,
      required: typeof obj.required === 'boolean' ? obj.required : Boolean(obj.required),
      readonly: typeof obj.readonly === 'boolean' ? obj.readonly : undefined,
      hiddenInForm: typeof obj.hiddenInForm === 'boolean' ? obj.hiddenInForm : undefined,
      width,
      section: typeof obj.section === 'string' && obj.section.trim() ? obj.section.trim() : undefined,
      isTitle: typeof obj.isTitle === 'boolean' ? obj.isTitle : undefined,
      showInTable: typeof obj.showInTable === 'boolean' ? obj.showInTable : undefined,
      showInCard: typeof obj.showInCard === 'boolean' ? obj.showInCard : undefined,
      showInReminders: typeof obj.showInReminders === 'boolean' ? obj.showInReminders : undefined,
      helpText: typeof obj.helpText === 'string' ? obj.helpText : undefined,
      choices: choices && choices.length > 0 ? choices : undefined,
      options,
    });
  }
  return out;
}

function sanitizeEditFieldInputs(raw: unknown): ProposedLibraryFieldEdit[] {
  if (!Array.isArray(raw)) return [];
  const out: ProposedLibraryFieldEdit[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const keyOrLabel =
      (typeof obj.keyOrLabel === 'string' && obj.keyOrLabel.trim()) ||
      (typeof obj.key === 'string' && obj.key.trim()) ||
      (typeof obj.label === 'string' && obj.label.trim()) ||
      '';
    if (!keyOrLabel) continue;
    const rawType = typeof obj.type === 'string' ? (obj.type.trim().toLowerCase() as FieldType) : undefined;
    const type: FieldType | undefined = rawType && ALLOWED_FIELD_TYPES.has(rawType) ? rawType : undefined;
    const choices = Array.isArray(obj.choices)
      ? obj.choices.map((c) => String(c).trim()).filter(Boolean)
      : undefined;
    const options =
      obj.options && typeof obj.options === 'object' && !Array.isArray(obj.options)
        ? (obj.options as Record<string, unknown>)
        : undefined;
    const width = obj.width === 'half' || obj.width === 'full' ? obj.width : undefined;
    out.push({
      keyOrLabel,
      label: typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim() : undefined,
      type,
      required: typeof obj.required === 'boolean' ? obj.required : undefined,
      readonly: typeof obj.readonly === 'boolean' ? obj.readonly : undefined,
      hiddenInForm: typeof obj.hiddenInForm === 'boolean' ? obj.hiddenInForm : undefined,
      width,
      section: typeof obj.section === 'string' && obj.section.trim() ? obj.section.trim() : undefined,
      isTitle: typeof obj.isTitle === 'boolean' ? obj.isTitle : undefined,
      showInTable: typeof obj.showInTable === 'boolean' ? obj.showInTable : undefined,
      showInCard: typeof obj.showInCard === 'boolean' ? obj.showInCard : undefined,
      showInReminders: typeof obj.showInReminders === 'boolean' ? obj.showInReminders : undefined,
      helpText: typeof obj.helpText === 'string' ? obj.helpText : undefined,
      choices: choices && choices.length > 0 ? choices : undefined,
      options,
    });
  }
  return out;
}

const VALID_FLOW_EVENTS = new Set<StartEventType>(START_EVENT_CATALOG.map((e) => e.type));

function countFlowBlocks(blocks: FlowBlock[]): number {
  let count = 0;
  for (const b of blocks) {
    count += 1;
    if (b.branches) {
      for (const br of b.branches) count += countFlowBlocks(br.children || []);
    }
  }
  return count;
}

function sanitizeFlowBlocks(raw: unknown): FlowBlock[] {
  if (!Array.isArray(raw)) return [];
  const out: FlowBlock[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawType = typeof obj.type === 'string' ? (obj.type.trim() as FlowBlockType) : null;
    if (!rawType || !(rawType in BLOCK_META_MAP)) continue;
    const configPatch: Record<string, string> = {};
    if (obj.config && typeof obj.config === 'object' && !Array.isArray(obj.config)) {
      for (const [k, v] of Object.entries(obj.config as Record<string, unknown>)) {
        if (v !== undefined && v !== null) configPatch[k] = String(v);
      }
    }
    const base = createBlock(rawType, {
      label: typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim() : undefined,
      muted: typeof obj.muted === 'boolean' ? obj.muted : undefined,
      note: typeof obj.note === 'string' && obj.note.trim() ? obj.note.trim() : undefined,
    });
    base.config = { ...base.config, ...configPatch };
    if (Array.isArray(obj.branches)) {
      const sanitizedBranches: FlowBranch[] = [];
      obj.branches.forEach((br, idx) => {
        if (!br || typeof br !== 'object') return;
        const bObj = br as Record<string, unknown>;
        const label =
          typeof bObj.label === 'string' && bObj.label.trim()
            ? bObj.label.trim()
            : base.branches?.[idx]?.label || `Path ${idx + 1}`;
        sanitizedBranches.push({
          id: base.branches?.[idx]?.id || fkUid('br'),
          label,
          children: sanitizeFlowBlocks(bObj.children),
        });
      });
      if (sanitizedBranches.length > 0) base.branches = sanitizedBranches;
    }
    out.push(base);
  }
  return out;
}

function sanitizeTriggerConfig(raw: unknown): StartTriggerConfig {
  const def = getDefaultTriggerConfig('Manual Run');
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def;
  const obj = raw as Record<string, unknown>;
  const mode = obj.mode === 'auto' ? 'auto' : 'manual';
  const rawEvt = typeof obj.eventType === 'string' ? (obj.eventType.trim() as StartEventType) : undefined;
  const eventType = rawEvt && VALID_FLOW_EVENTS.has(rawEvt) ? rawEvt : undefined;
  return {
    ...def,
    mode,
    enabled: obj.enabled !== false,
    manualLabel: typeof obj.manualLabel === 'string' ? obj.manualLabel : undefined,
    requireConfirm: typeof obj.requireConfirm === 'boolean' ? obj.requireConfirm : undefined,
    manualInputs: typeof obj.manualInputs === 'string' ? obj.manualInputs : undefined,
    shortcutHint: typeof obj.shortcutHint === 'string' ? obj.shortcutHint : undefined,
    eventType: mode === 'auto' ? eventType || 'record_created' : undefined,
    libraryId: typeof obj.libraryId === 'string' && obj.libraryId.trim() ? obj.libraryId.trim() : undefined,
    libraryName: typeof obj.libraryName === 'string' && obj.libraryName.trim() ? obj.libraryName.trim() : undefined,
    fieldKey: typeof obj.fieldKey === 'string' && obj.fieldKey.trim() ? obj.fieldKey.trim() : undefined,
    fieldLabel: typeof obj.fieldLabel === 'string' && obj.fieldLabel.trim() ? obj.fieldLabel.trim() : undefined,
    filterEnabled: typeof obj.filterEnabled === 'boolean' ? obj.filterEnabled : undefined,
    filterOp: typeof obj.filterOp === 'string' ? obj.filterOp : undefined,
    filterValue: obj.filterValue !== undefined ? String(obj.filterValue) : undefined,
    targetValue: obj.targetValue !== undefined ? String(obj.targetValue) : undefined,
    intervalValue: obj.intervalValue !== undefined ? String(obj.intervalValue) : undefined,
    intervalUnit:
      obj.intervalUnit === 'minutes' || obj.intervalUnit === 'hours' || obj.intervalUnit === 'days'
        ? obj.intervalUnit
        : undefined,
    timeOfDay: typeof obj.timeOfDay === 'string' ? obj.timeOfDay : undefined,
    dayOfWeek: typeof obj.dayOfWeek === 'string' ? obj.dayOfWeek : undefined,
    dayOfMonth: obj.dayOfMonth !== undefined ? String(obj.dayOfMonth) : undefined,
    daysOffset: obj.daysOffset !== undefined ? String(obj.daysOffset) : undefined,
    cooldownSeconds: obj.cooldownSeconds !== undefined ? String(obj.cooldownSeconds) : undefined,
    runOncePerRecord: typeof obj.runOncePerRecord === 'boolean' ? obj.runOncePerRecord : undefined,
    description: typeof obj.description === 'string' ? obj.description : undefined,
  };
}

const VALID_ACTION_TYPES = new Set([
  'create',
  'update',
  'create_chart',
  'update_chart',
  'create_library',
  'update_library',
  'delete_library',
  'create_group',
  'rename_group',
  'delete_group',
  'create_automation',
  'update_automation',
  'toggle_automation',
  'run_automation',
  'delete_automation',
  'create_workflow',
  'update_workflow',
  'toggle_workflow',
  'run_workflow',
  'delete_workflow',
]);

function parseAssistantResponse(
  rawReply: string,
  msgId: string
): {
  content: string;
  actions: ProposedAssistantAction[];
} {
  const actions: ProposedAssistantAction[] = [];
  const blockRegex = /```(fieldbase-action(?:\s+json)?|json)?[ \t]*\r?\n?([\s\S]*?)```/gi;
  let actionIdx = 0;

  const cleaned = rawReply
    .replace(blockRegex, (fullMatch, langTag: string | undefined, jsonText: string) => {
      const isExplicitActionTag = Boolean(langTag && langTag.toLowerCase().startsWith('fieldbase-action'));
      const trimmed = (jsonText || '').trim();
      if (!trimmed) return fullMatch;
      // Only inspect generic/json fences if they look like a JSON object or array
      if (!isExplicitActionTag && !trimmed.startsWith('{') && !trimmed.startsWith('[')) {
        return fullMatch;
      }
      try {
        const parsed = JSON.parse(trimmed);
        const items = Array.isArray(parsed) ? parsed : [parsed];
        const hasValidAction = items.some(
          (it) =>
            it &&
            typeof it === 'object' &&
            typeof (it as Record<string, unknown>).type === 'string' &&
            VALID_ACTION_TYPES.has(((it as Record<string, unknown>).type as string).trim())
        );
        if (!hasValidAction) {
          return isExplicitActionTag ? '' : fullMatch;
        }
        for (const item of items) {
          if (!item || typeof item !== 'object') continue;
          const obj = item as Record<string, unknown>;
          const rawType = typeof obj.type === 'string' ? obj.type.trim() : '';
          const id = `${msgId}_act_${actionIdx++}`;
          const summary = typeof obj.summary === 'string' ? obj.summary.trim() : undefined;

          if (rawType === 'create' || rawType === 'update') {
            const fields =
              obj.fields && typeof obj.fields === 'object' && !Array.isArray(obj.fields)
                ? (obj.fields as Record<string, unknown>)
                : {};
            actions.push({
              id,
              type: rawType,
              libraryId: typeof obj.libraryId === 'string' ? obj.libraryId.trim() : '',
              libraryName: typeof obj.libraryName === 'string' ? obj.libraryName.trim() : undefined,
              recordId: typeof obj.recordId === 'string' ? obj.recordId.trim() : undefined,
              recordLabel: typeof obj.recordLabel === 'string' ? obj.recordLabel.trim() : undefined,
              summary,
              fields,
              status: 'pending',
            });
          } else if (rawType === 'create_chart' || rawType === 'update_chart') {
            const cType = typeof obj.chartType === 'string' ? (obj.chartType.trim().toLowerCase() as ChartType) : 'bar';
            const aggRaw = typeof obj.agg === 'string' ? (obj.agg.trim().toLowerCase() as ChartAgg) : 'count';
            actions.push({
              id,
              type: rawType,
              chartId: typeof obj.chartId === 'string' ? obj.chartId.trim() : undefined,
              libraryId: typeof obj.libraryId === 'string' ? obj.libraryId.trim() : '',
              libraryName: typeof obj.libraryName === 'string' ? obj.libraryName.trim() : undefined,
              title: typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : 'AI Chart',
              chartType: VALID_CHART_TYPES.has(cType) ? cType : 'bar',
              xFieldKey: typeof obj.xFieldKey === 'string' ? obj.xFieldKey.trim() : '',
              yFieldKey: typeof obj.yFieldKey === 'string' ? obj.yFieldKey.trim() : '',
              agg: VALID_CHART_AGGS.has(aggRaw) ? aggRaw : 'count',
              palette: typeof obj.palette === 'string' && obj.palette.trim() ? obj.palette.trim() : 'fieldbase',
              showValues: obj.showValues !== false,
              onDashboard: obj.onDashboard !== false,
              summary,
              status: 'pending',
            });
          } else if (rawType === 'create_library') {
            const name = typeof obj.name === 'string' ? obj.name.trim() : '';
            if (!name) continue;
            actions.push({
              id,
              type: 'create_library',
              name,
              singularName: typeof obj.singularName === 'string' ? obj.singularName.trim() : undefined,
              group: typeof obj.group === 'string' ? obj.group.trim() : undefined,
              description: typeof obj.description === 'string' ? obj.description.trim() : undefined,
              icon: typeof obj.icon === 'string' ? obj.icon.trim() : undefined,
              color: typeof obj.color === 'string' ? obj.color.trim() : undefined,
              fields: sanitizeFieldInputs(obj.fields),
              summary,
              status: 'pending',
            });
          } else if (rawType === 'update_library') {
            actions.push({
              id,
              type: 'update_library',
              libraryId: typeof obj.libraryId === 'string' ? obj.libraryId.trim() : '',
              libraryName: typeof obj.libraryName === 'string' ? obj.libraryName.trim() : undefined,
              name: typeof obj.name === 'string' ? obj.name.trim() : undefined,
              singularName: typeof obj.singularName === 'string' ? obj.singularName.trim() : undefined,
              group: typeof obj.group === 'string' ? obj.group.trim() : undefined,
              description: typeof obj.description === 'string' ? obj.description.trim() : undefined,
              addFields: sanitizeFieldInputs(obj.addFields),
              editFields: sanitizeEditFieldInputs(obj.editFields),
              summary,
              status: 'pending',
            });
          } else if (rawType === 'delete_library') {
            actions.push({
              id,
              type: 'delete_library',
              libraryId: typeof obj.libraryId === 'string' ? obj.libraryId.trim() : '',
              libraryName: typeof obj.libraryName === 'string' ? obj.libraryName.trim() : undefined,
              summary,
              status: 'pending',
            });
          } else if (rawType === 'create_group') {
            const groupName = typeof obj.groupName === 'string' ? obj.groupName.trim() : '';
            if (!groupName) continue;
            actions.push({
              id,
              type: 'create_group',
              groupName,
              summary,
              status: 'pending',
            });
          } else if (rawType === 'rename_group') {
            const groupName = typeof obj.groupName === 'string' ? obj.groupName.trim() : '';
            const newGroupName = typeof obj.newGroupName === 'string' ? obj.newGroupName.trim() : '';
            if (!groupName || !newGroupName) continue;
            actions.push({
              id,
              type: 'rename_group',
              groupName,
              newGroupName,
              summary,
              status: 'pending',
            });
          } else if (rawType === 'delete_group') {
            const groupName = typeof obj.groupName === 'string' ? obj.groupName.trim() : '';
            if (!groupName) continue;
            actions.push({
              id,
              type: 'delete_group',
              groupName,
              summary,
              status: 'pending',
            });
          } else if (rawType === 'create_automation') {
            const name = typeof obj.name === 'string' ? obj.name.trim() : '';
            if (!name) continue;
            const scope: AutomationScope =
              obj.scope === 'global' || obj.scope === 'field' ? obj.scope : 'library';
            const trigger = (typeof obj.trigger === 'string'
              ? obj.trigger
              : 'record_created') as AutomationTriggerType;
            const rawConds = Array.isArray(obj.conditions) ? obj.conditions : [];
            const conditions: AutomationCondition[] = rawConds
              .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
              .map((c) => ({
                id: uid('cond'),
                fieldKey: typeof c.fieldKey === 'string' ? c.fieldKey : '',
                op: (typeof c.op === 'string' ? c.op : 'eq') as AutomationCondition['op'],
                value: c.value !== undefined ? String(c.value) : '',
              }));
            const rawActs = Array.isArray(obj.actions) ? obj.actions : [];
            const acts: AutomationAction[] = rawActs
              .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
              .map((a) => ({
                id: uid('act'),
                type: (typeof a.type === 'string' ? a.type : 'show_notification') as AutomationAction['type'],
                targetLibraryId: typeof a.targetLibraryId === 'string' ? a.targetLibraryId : undefined,
                fieldKey: typeof a.fieldKey === 'string' ? a.fieldKey : undefined,
                valueMode: typeof a.valueMode === 'string' ? (a.valueMode as AutomationAction['valueMode']) : undefined,
                value: a.value !== undefined ? String(a.value) : undefined,
                message: typeof a.message === 'string' ? a.message : undefined,
                macroId: typeof a.macroId === 'string' ? a.macroId : undefined,
              }));
            if (acts.length === 0) {
              acts.push({ id: uid('act'), type: 'show_notification', message: `Ran ${name}.` });
            }
            actions.push({
              id,
              type: 'create_automation',
              name,
              description: typeof obj.description === 'string' ? obj.description : undefined,
              enabled: obj.enabled !== false,
              scope,
              libraryId: typeof obj.libraryId === 'string' ? obj.libraryId : undefined,
              fieldKey: typeof obj.fieldKey === 'string' ? obj.fieldKey : undefined,
              trigger,
              triggerValue: typeof obj.triggerValue === 'string' ? obj.triggerValue : undefined,
              dailyTime: typeof obj.dailyTime === 'string' ? obj.dailyTime : undefined,
              conditions,
              actions: acts,
              summary,
              status: 'pending',
            });
          } else if (rawType === 'update_automation') {
            const automationId = typeof obj.automationId === 'string' ? obj.automationId.trim() : '';
            const automationName = typeof obj.automationName === 'string' ? obj.automationName.trim() : undefined;
            if (!automationId && !automationName) continue;
            const patch: Partial<AutomationDef> = {};
            if (typeof obj.name === 'string') patch.name = obj.name.trim();
            if (typeof obj.description === 'string') patch.description = obj.description;
            if (typeof obj.enabled === 'boolean') patch.enabled = obj.enabled;
            if (obj.scope === 'global' || obj.scope === 'library' || obj.scope === 'field') patch.scope = obj.scope;
            if (typeof obj.libraryId === 'string') patch.libraryId = obj.libraryId;
            if (typeof obj.fieldKey === 'string') patch.fieldKey = obj.fieldKey;
            if (typeof obj.trigger === 'string') patch.trigger = obj.trigger as AutomationTriggerType;
            if (typeof obj.triggerValue === 'string') patch.triggerValue = obj.triggerValue;
            if (typeof obj.dailyTime === 'string') patch.dailyTime = obj.dailyTime;
            if (Array.isArray(obj.conditions)) {
              patch.conditions = obj.conditions
                .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
                .map((c) => ({
                  id: uid('cond'),
                  fieldKey: typeof c.fieldKey === 'string' ? c.fieldKey : '',
                  op: (typeof c.op === 'string' ? c.op : 'eq') as AutomationCondition['op'],
                  value: c.value !== undefined ? String(c.value) : '',
                }));
            }
            if (Array.isArray(obj.actions)) {
              patch.actions = obj.actions
                .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
                .map((a) => ({
                  id: uid('act'),
                  type: (typeof a.type === 'string' ? a.type : 'show_notification') as AutomationAction['type'],
                  targetLibraryId: typeof a.targetLibraryId === 'string' ? a.targetLibraryId : undefined,
                  fieldKey: typeof a.fieldKey === 'string' ? a.fieldKey : undefined,
                  valueMode: typeof a.valueMode === 'string' ? (a.valueMode as AutomationAction['valueMode']) : undefined,
                  value: a.value !== undefined ? String(a.value) : undefined,
                  message: typeof a.message === 'string' ? a.message : undefined,
                  macroId: typeof a.macroId === 'string' ? a.macroId : undefined,
                }));
            }
            actions.push({
              id,
              type: 'update_automation',
              automationId,
              automationName,
              patch,
              summary,
              status: 'pending',
            });
          } else if (rawType === 'toggle_automation') {
            const automationId = typeof obj.automationId === 'string' ? obj.automationId.trim() : '';
            const automationName = typeof obj.automationName === 'string' ? obj.automationName.trim() : undefined;
            if (!automationId && !automationName) continue;
            actions.push({
              id,
              type: 'toggle_automation',
              automationId,
              automationName,
              enabled: Boolean(obj.enabled),
              summary,
              status: 'pending',
            });
          } else if (rawType === 'run_automation') {
            const automationId = typeof obj.automationId === 'string' ? obj.automationId.trim() : '';
            const automationName = typeof obj.automationName === 'string' ? obj.automationName.trim() : undefined;
            if (!automationId && !automationName) continue;
            actions.push({
              id,
              type: 'run_automation',
              automationId,
              automationName,
              summary,
              status: 'pending',
            });
          } else if (rawType === 'delete_automation') {
            const automationId = typeof obj.automationId === 'string' ? obj.automationId.trim() : '';
            const automationName = typeof obj.automationName === 'string' ? obj.automationName.trim() : undefined;
            if (!automationId && !automationName) continue;
            actions.push({
              id,
              type: 'delete_automation',
              automationId,
              automationName,
              summary,
              status: 'pending',
            });
          } else if (rawType === 'create_workflow') {
            const name = typeof obj.name === 'string' ? obj.name.trim() : '';
            if (!name) continue;
            const triggerConfig = sanitizeTriggerConfig(obj.triggerConfig || obj);
            const blocks = sanitizeFlowBlocks(obj.blocks);
            actions.push({
              id,
              type: 'create_workflow',
              name,
              description: typeof obj.description === 'string' ? obj.description : undefined,
              folder: typeof obj.folder === 'string' ? obj.folder.trim() : undefined,
              tags: Array.isArray(obj.tags) ? obj.tags.map(String).slice(0, 10) : undefined,
              favorite: typeof obj.favorite === 'boolean' ? obj.favorite : undefined,
              triggerConfig,
              blocks,
              summary,
              status: 'pending',
            });
          } else if (rawType === 'update_workflow') {
            const workflowId = typeof obj.workflowId === 'string' ? obj.workflowId.trim() : '';
            const workflowName = typeof obj.workflowName === 'string' ? obj.workflowName.trim() : undefined;
            if (!workflowId && !workflowName) continue;
            const patch: {
              name?: string;
              description?: string;
              folder?: string;
              tags?: string[];
              favorite?: boolean;
              triggerConfig?: StartTriggerConfig;
              blocks?: FlowBlock[];
            } = {};
            if (typeof obj.name === 'string' && obj.name.trim()) patch.name = obj.name.trim();
            if (typeof obj.description === 'string') patch.description = obj.description;
            if (typeof obj.folder === 'string') patch.folder = obj.folder.trim();
            if (Array.isArray(obj.tags)) patch.tags = obj.tags.map(String).slice(0, 10);
            if (typeof obj.favorite === 'boolean') patch.favorite = obj.favorite;
            if (obj.triggerConfig && typeof obj.triggerConfig === 'object') {
              patch.triggerConfig = sanitizeTriggerConfig(obj.triggerConfig);
            }
            if (Array.isArray(obj.blocks)) {
              patch.blocks = sanitizeFlowBlocks(obj.blocks);
            }
            actions.push({
              id,
              type: 'update_workflow',
              workflowId,
              workflowName,
              patch,
              summary,
              status: 'pending',
            });
          } else if (rawType === 'toggle_workflow') {
            const workflowId = typeof obj.workflowId === 'string' ? obj.workflowId.trim() : '';
            const workflowName = typeof obj.workflowName === 'string' ? obj.workflowName.trim() : undefined;
            if (!workflowId && !workflowName) continue;
            actions.push({
              id,
              type: 'toggle_workflow',
              workflowId,
              workflowName,
              enabled: obj.enabled !== false,
              summary,
              status: 'pending',
            });
          } else if (rawType === 'run_workflow') {
            const workflowId = typeof obj.workflowId === 'string' ? obj.workflowId.trim() : '';
            const workflowName = typeof obj.workflowName === 'string' ? obj.workflowName.trim() : undefined;
            if (!workflowId && !workflowName) continue;
            actions.push({
              id,
              type: 'run_workflow',
              workflowId,
              workflowName,
              dryRun: Boolean(obj.dryRun),
              summary,
              status: 'pending',
            });
          } else if (rawType === 'delete_workflow') {
            const workflowId = typeof obj.workflowId === 'string' ? obj.workflowId.trim() : '';
            const workflowName = typeof obj.workflowName === 'string' ? obj.workflowName.trim() : undefined;
            if (!workflowId && !workflowName) continue;
            actions.push({
              id,
              type: 'delete_workflow',
              workflowId,
              workflowName,
              summary,
              status: 'pending',
            });
          }
        }
        return '';
      } catch {
        // Ignore malformed JSON blocks safely without crashing the chat
        return isExplicitActionTag ? '' : fullMatch;
      }
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { content: cleaned || rawReply.trim(), actions };
}

function resolveLibraryByIdOrName(
  libraryId: string | undefined,
  libraryName: string | undefined,
  libraries: LibraryDef[]
): LibraryDef | null {
  if (libraryId) {
    const byId = libraries.find((l) => l.id === libraryId);
    if (byId) return byId;
  }
  if (libraryName) {
    const target = libraryName.toLowerCase();
    const byName = libraries.find(
      (l) => l.name.toLowerCase() === target || l.singularName.toLowerCase() === target
    );
    if (byName) return byName;
  }
  return null;
}

function findFieldDef(rawKey: string, fields: FieldDef[]): FieldDef | null {
  const exact = fields.find((f) => f.key === rawKey);
  if (exact) return exact;
  const lower = rawKey.toLowerCase();
  return (
    fields.find((f) => f.key.toLowerCase() === lower) ||
    fields.find((f) => f.label.toLowerCase() === lower) ||
    null
  );
}

function coerceFieldValue(field: FieldDef | null, raw: unknown): CellValue {
  if (raw === null || raw === undefined) return '';
  if (!field) {
    if (typeof raw === 'number') return raw;
    if (typeof raw === 'boolean') return raw ? 1 : 0;
    if (Array.isArray(raw)) return raw.map(String).join(', ');
    return String(raw);
  }
  if (field.type === 'integer') {
    const n = Number(String(raw).replace(/,/g, ''));
    return Number.isFinite(n) ? Math.round(n) : '';
  }
  if (field.type === 'real' || field.type === 'rating' || field.type === 'range') {
    const n = Number(String(raw).replace(/,/g, ''));
    return Number.isFinite(n) ? n : '';
  }
  if (field.type === 'checkbox') {
    if (typeof raw === 'boolean') return raw ? 1 : 0;
    const s = String(raw).trim().toLowerCase();
    return s === 'true' || s === 'yes' || s === '1' ? 1 : 0;
  }
  if (field.type === 'multiselect' || field.type === 'checkbox_group' || field.type === 'list') {
    if (Array.isArray(raw)) return raw.map((x) => String(x).trim()).filter(Boolean).join(', ');
    return String(raw);
  }
  if (['date', 'datetime', 'time', 'month', 'week', 'year'].includes(field.type)) {
    return normalizeDateForField(raw, field.type, Boolean(field.options?.showSeconds));
  }
  if (Array.isArray(raw)) return raw.map(String).join(', ');
  if (typeof raw === 'object') return JSON.stringify(raw);
  return String(raw);
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const comma = res.indexOf(',');
      resolve(comma !== -1 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(new Error('Failed to read PDF file.'));
    reader.readAsDataURL(file);
  });
}

function isTextFile(file: File): boolean {
  if (file.type.startsWith('text/')) return true;
  const lower = file.name.toLowerCase();
  return ['.txt', '.md', '.csv', '.json', '.log', '.tsv', '.xml', '.yaml', '.yml'].some((ext) =>
    lower.endsWith(ext)
  );
}

function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

export function AIAssistantView({
  libraries,
  recordsByLibrary,
  customGroupNames = [],
  savedCharts = [],
  unlockedLibraryIds,
  sharedCommentsByLibrary = {},
  sharedLibrariesMeta = [],
  onRefreshSharedChats,
  onSaveRecord,
  onJumpToRecord,
  onSaveChart,
  onCreateLibrary,
  onUpdateLibrary,
  onDeleteLibrary,
  onCreateGroup,
  onRenameGroup,
  onDeleteGroup,
  automations = [],
  onCreateAutomation,
  onUpdateAutomation,
  onToggleAutomation,
  onRunAutomation,
  onDeleteAutomation,
  liveFlowCallbacks,
  fbUser,
  initialDraft,
  onClearInitialDraft,
}: AIAssistantViewProps) {
  const [chatHistory, setChatHistory] = useState<SavedChatSession[]>(() => loadChatHistory());
  const [activeChatId, setActiveChatId] = useState<string>(() => {
    try {
      const savedId = localStorage.getItem(STORAGE_KEYS.aiActiveChatId);
      const history = loadChatHistory();
      if (savedId && history.some((s) => s.id === savedId)) return savedId;
      if (history.length > 0) return history[0].id;
    } catch {
      // ignore
    }
    return `chat_${Date.now().toString(36)}`;
  });
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const history = loadChatHistory();
      const savedId = localStorage.getItem(STORAGE_KEYS.aiActiveChatId);
      const found = (savedId && history.find((s) => s.id === savedId)) || history[0];
      return found ? found.messages : [];
    } catch {
      return [];
    }
  });
  const [input, setInput] = useState('');
  const [scopeLibId, setScopeLibId] = useState<string>('__all__');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mentionState, setMentionState] = useState<MentionState | null>(null);
  const [activeMentionIdx, setActiveMentionIdx] = useState(0);
  const [attachments, setAttachments] = useState<LocalAttachment[]>([]);
  const [listening, setListening] = useState(false);
  const [chartsDrawerOpen, setChartsDrawerOpen] = useState(false);
  const [activeChartId, setActiveChartId] = useState<string | null>(null);
  const [bulkRunningMsgId, setBulkRunningMsgId] = useState<string | null>(null);
  const [refreshingChats, setRefreshingChats] = useState(false);

  const endRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const messagesRef = useRef<ChatMessage[]>(messages);
  messagesRef.current = messages;

  // Apply shared draft content sent from Excel, Reports, or CSV exports
  useEffect(() => {
    if (!initialDraft?.text) return;
    setInput(initialDraft.text);
    if (initialDraft.libraryId && libraries.some((l) => l.id === initialDraft.libraryId)) {
      setScopeLibId(initialDraft.libraryId);
    }
    onClearInitialDraft?.();
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  }, [initialDraft?.id, initialDraft?.text, initialDraft?.libraryId, libraries, onClearInitialDraft]);

  // Auto-save active chat conversation to persistent history
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.aiActiveChatId, activeChatId);
    } catch {
      // ignore
    }
    if (messages.length === 0) return;
    setChatHistory((prev) => {
      const session: SavedChatSession = {
        id: activeChatId,
        title: deriveChatTitle(messages),
        updatedAt: new Date().toISOString(),
        messages,
      };
      const rest = prev.filter((s) => s.id !== activeChatId);
      const next = [session, ...rest].slice(0, 40);
      saveChatHistory(next);
      return next;
    });
  }, [messages, activeChatId]);

  // Auto-resize composer textarea up to 4 lines max
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const maxHeightPx = 104; // ~4 lines at 13.5px font with padding
    const nextHeight = Math.min(el.scrollHeight, maxHeightPx);
    el.style.height = `${Math.max(40, nextHeight)}px`;
    el.style.overflowY = el.scrollHeight > maxHeightPx ? 'auto' : 'hidden';
  }, [input]);

  const handleStartNewChat = () => {
    const nextId = `chat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    setActiveChatId(nextId);
    setMessages([]);
    setError(null);
    setHistoryDrawerOpen(false);
    try {
      localStorage.setItem(STORAGE_KEYS.aiActiveChatId, nextId);
    } catch {
      // ignore
    }
  };

  const handleOpenHistorySession = (session: SavedChatSession) => {
    setActiveChatId(session.id);
    setMessages(session.messages);
    setError(null);
    setHistoryDrawerOpen(false);
    setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
  };

  const handleDeleteHistorySession = (sessionId: string) => {
    setChatHistory((prev) => {
      const next = prev.filter((s) => s.id !== sessionId);
      saveChatHistory(next);
      if (sessionId === activeChatId) {
        if (next.length > 0) {
          setActiveChatId(next[0].id);
          setMessages(next[0].messages);
        } else {
          const freshId = `chat_${Date.now().toString(36)}`;
          setActiveChatId(freshId);
          setMessages([]);
          try {
            localStorage.setItem(STORAGE_KEYS.aiActiveChatId, freshId);
          } catch {
            // ignore
          }
        }
      }
      return next;
    });
  };

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  const activeChart = useMemo(
    () => (activeChartId ? savedCharts.find((c) => c.id === activeChartId) || null : null),
    [savedCharts, activeChartId]
  );

  const totalRecords = useMemo(
    () => Object.values(recordsByLibrary).reduce((acc, rows) => acc + rows.length, 0),
    [recordsByLibrary]
  );

  const allMentions = useMemo<MentionItem[]>(() => {
    const items: MentionItem[] = [];
    for (const lib of libraries) {
      const rowCount = (recordsByLibrary[lib.id] || []).length;
      const libNameLower = lib.name.toLowerCase();
      items.push({
        id: `lib:${lib.id}`,
        kind: 'library',
        libraryId: lib.id,
        label: lib.name,
        sublabel: lib.group || 'Library',
        insertText: `@${lib.name}`,
        meta: `${rowCount} ${rowCount === 1 ? 'record' : 'records'}`,
        libNameLower,
        fieldLabelLower: '',
        fieldKeyLower: '',
        searchText: `${lib.name} ${lib.singularName} ${lib.group || ''}`.toLowerCase(),
      });
      for (const f of lib.fields) {
        if (isLayoutFieldType(f.type)) continue;
        const fieldLabelLower = f.label.toLowerCase();
        const fieldKeyLower = f.key.toLowerCase();
        items.push({
          id: `fld:${lib.id}:${f.key}`,
          kind: 'field',
          libraryId: lib.id,
          label: `${lib.name}.${f.label}`,
          sublabel: f.key,
          insertText: `@${lib.name}.${f.label}`,
          meta: f.type,
          libNameLower,
          fieldLabelLower,
          fieldKeyLower,
          searchText: `${lib.name}.${f.label} ${f.label} ${f.key} ${lib.name} ${f.type}`.toLowerCase(),
        });
      }
    }
    return items;
  }, [libraries, recordsByLibrary]);

  const mentionSuggestions = useMemo<MentionItem[]>(() => {
    if (!mentionState) return [];
    const q = mentionState.query.trim().toLowerCase();
    const hasDot = q.includes('.');
    const dotIdx = q.indexOf('.');
    const libPart = hasDot ? q.slice(0, dotIdx).trim() : '';
    const fieldPart = hasDot ? q.slice(dotIdx + 1).trim() : '';

    const filtered = allMentions.filter((item) => {
      if (!q) return true;
      if (hasDot) {
        if (item.kind !== 'field') return false;
        const libMatch = !libPart || item.libNameLower.includes(libPart);
        const fldMatch =
          !fieldPart ||
          item.fieldLabelLower.includes(fieldPart) ||
          item.fieldKeyLower.includes(fieldPart);
        return libMatch && fldMatch;
      }
      return item.searchText.includes(q);
    });

    const scored = filtered.map((item) => {
      let score = 0;
      if (scopeLibId !== '__all__' && item.libraryId === scopeLibId) score += 50;
      if (!hasDot && item.kind === 'library') score += 20;
      if (hasDot && item.kind === 'field') score += 20;
      if (q) {
        if (item.kind === 'library' && item.libNameLower.startsWith(q)) score += 30;
        if (
          item.kind === 'field' &&
          (item.fieldLabelLower.startsWith(hasDot ? fieldPart : q) ||
            item.fieldKeyLower.startsWith(hasDot ? fieldPart : q))
        ) {
          score += 25;
        }
        if (item.label.toLowerCase().startsWith(q)) score += 15;
      }
      return { item, score };
    });

    scored.sort((a, b) => b.score - a.score || a.item.label.localeCompare(b.item.label));
    return scored.slice(0, 12).map((s) => s.item);
  }, [allMentions, mentionState, scopeLibId]);

  const safeActiveMentionIdx =
    mentionSuggestions.length > 0 ? Math.min(activeMentionIdx, mentionSuggestions.length - 1) : 0;

  const updateMentionFromCursor = (value: string, cursor: number | null) => {
    if (cursor === null) {
      setMentionState(null);
      return;
    }
    const next = detectMention(value, cursor);
    setMentionState(next);
    if (next) setActiveMentionIdx(0);
  };

  const applyMention = (item: MentionItem) => {
    if (!mentionState) return;
    const before = input.slice(0, mentionState.start);
    const after = input.slice(mentionState.end);
    const spacer = after.startsWith(' ') ? '' : ' ';
    const nextText = `${before}${item.insertText}${spacer}${after}`;
    const nextCursor = before.length + item.insertText.length + spacer.length;
    setInput(nextText);
    setMentionState(null);
    setActiveMentionIdx(0);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const handleToggleVoice = () => {
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      setError('Voice-to-text is not supported in this browser.');
      return;
    }
    try {
      setError(null);
      const rec = new SR();
      recognitionRef.current = rec;
      rec.lang = navigator.language || 'en-US';
      rec.continuous = false;
      rec.interimResults = false;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setInput((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
        }
      };
      rec.onerror = (ev) => {
        if (ev.error && ev.error !== 'aborted' && ev.error !== 'no-speech') {
          setError(`Voice input error: ${ev.error}`);
        }
        setListening(false);
      };
      rec.onend = () => {
        setListening(false);
      };
      setListening(true);
      rec.start();
    } catch {
      setError('Could not start voice-to-text recognition.');
      setListening(false);
    }
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const nextItems: LocalAttachment[] = [];
    for (const file of files) {
      if (attachments.length + nextItems.length >= 3) {
        setError('You can attach up to 3 files per message.');
        break;
      }
      if (file.size > MAX_ATTACHMENT_BYTES) {
        setError(
          `"${file.name}" (${formatFileSize(file.size)}) exceeds the 1 MB attachment limit.`
        );
        continue;
      }
      if (isPdfFile(file)) {
        try {
          const base64 = await readFileAsBase64(file);
          nextItems.push({
            id: uid('att'),
            name: file.name,
            mimeType: 'application/pdf',
            kind: 'pdf',
            size: file.size,
            content: base64,
          });
        } catch {
          setError(`Could not read "${file.name}".`);
        }
      } else if (isTextFile(file)) {
        try {
          const text = await file.text();
          nextItems.push({
            id: uid('att'),
            name: file.name,
            mimeType: file.type || 'text/plain',
            kind: 'text',
            size: file.size,
            content: text,
          });
        } catch {
          setError(`Could not read "${file.name}".`);
        }
      } else {
        setError(
          `Unsupported file "${file.name}". Only text files (.txt, .md, .csv, .json, .log) and PDFs (.pdf) up to 1 MB are supported.`
        );
      }
    }

    if (nextItems.length > 0) {
      setAttachments((prev) => [...prev, ...nextItems]);
    }
  };

  const updateActionState = (
    messageId: string,
    actionId: string,
    updater: (act: ProposedAssistantAction) => ProposedAssistantAction
  ) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== messageId || !m.actions) return m;
        return {
          ...m,
          actions: m.actions.map((a) => (a.id === actionId ? updater(a) : a)),
        };
      })
    );
  };

  const handleConfirmAction = async (messageId: string, action: ProposedAssistantAction) => {
    if (action.type === 'create' || action.type === 'update') {
      if (!onSaveRecord) return;
      const targetLib = resolveLibraryByIdOrName(action.libraryId, action.libraryName, libraries);
      if (!targetLib) {
        updateActionState(messageId, action.id, (a) => ({
          ...a,
          status: 'error',
          error: `Could not find library "${action.libraryName || action.libraryId}".`,
        }));
        return;
      }

      if (targetLib.passwordHash && unlockedLibraryIds && !unlockedLibraryIds.has(targetLib.id)) {
        updateActionState(messageId, action.id, (a) => ({
          ...a,
          status: 'error',
          error: `"${targetLib.name}" is password-locked. Unlock it from the library list before saving changes.`,
        }));
        return;
      }

      const libRows = recordsByLibrary[targetLib.id] || [];
      let existingRow: RecordRow | undefined;
      if (action.type === 'update') {
        existingRow = action.recordId
          ? libRows.find((r) => r.__id === action.recordId)
          : undefined;
        if (!existingRow && action.recordLabel) {
          const labelLower = action.recordLabel.toLowerCase();
          existingRow = libRows.find(
            (r) => summarizeRecordTitle(targetLib, r).toLowerCase() === labelLower
          );
        }
        if (!existingRow) {
          updateActionState(messageId, action.id, (a) => ({
            ...a,
            status: 'error',
            error: `Could not find the target record (${action.recordLabel || action.recordId || 'missing ID'}) in "${targetLib.name}".`,
          }));
          return;
        }
      }

      const draft: Record<string, CellValue> = {};
      for (const [rawKey, rawVal] of Object.entries(action.fields || {})) {
        const f = findFieldDef(rawKey, targetLib.fields);
        if (!f || isLayoutFieldType(f.type) || READONLY_OR_BINARY_TYPES.has(f.type)) continue;
        draft[f.key] = coerceFieldValue(f, rawVal);
      }

      if (Object.keys(draft).length === 0) {
        updateActionState(messageId, action.id, (a) => ({
          ...a,
          status: 'error',
          error: `No matching editable fields found in "${targetLib.name}".`,
        }));
        return;
      }

      updateActionState(messageId, action.id, (a) => ({ ...a, status: 'saving', error: undefined }));
      const res = await onSaveRecord(targetLib.id, draft, action.type === 'create', existingRow?.__id);
      if (!res.ok) {
        updateActionState(messageId, action.id, (a) => ({
          ...a,
          status: 'error',
          error: res.error || 'Could not save record.',
        }));
        return;
      }
      updateActionState(messageId, action.id, (a) =>
        a.type === 'create' || a.type === 'update'
          ? {
              ...a,
              status: 'saved',
              savedRecordId: res.recordId || existingRow?.__id,
              savedLibraryId: targetLib.id,
              error: undefined,
            }
          : a
      );
      return;
    }

    if (action.type === 'create_chart' || action.type === 'update_chart') {
      if (!onSaveChart) return;
      const targetLib = resolveLibraryByIdOrName(action.libraryId, action.libraryName, libraries);
      if (!targetLib) {
        updateActionState(messageId, action.id, (a) => ({
          ...a,
          status: 'error',
          error: `Could not find library "${action.libraryName || action.libraryId}" for this chart.`,
        }));
        return;
      }
      const dataFields = targetLib.fields.filter((f) => !isLayoutFieldType(f.type));
      const xField = findFieldDef(action.xFieldKey, dataFields) || dataFields[0];
      const yField = action.yFieldKey ? findFieldDef(action.yFieldKey, dataFields) : null;
      const existing =
        action.type === 'update_chart' && action.chartId
          ? savedCharts.find((c) => c.id === action.chartId)
          : activeChart;
      const nextChartId =
        action.type === 'update_chart' && existing ? existing.id : uid('chart');
      const chartObj: SavedChartDef = {
        id: nextChartId,
        title: action.title,
        libraryId: targetLib.id,
        chartType: action.chartType,
        xFieldKey: xField?.key || action.xFieldKey || '',
        yFieldKey: action.agg === 'count' && !['scatter', 'bubble', 'boxplot'].includes(action.chartType)
          ? ''
          : yField?.key || action.yFieldKey || '',
        agg: action.agg,
        palette: action.palette || 'fieldbase',
        showValues: action.showValues,
        onDashboard: action.onDashboard,
        updatedAt: new Date().toISOString(),
      };
      onSaveChart(chartObj);
      setActiveChartId(chartObj.id);
      updateActionState(messageId, action.id, (a) =>
        a.type === 'create_chart' || a.type === 'update_chart'
          ? { ...a, status: 'saved', savedChartId: chartObj.id, error: undefined }
          : a
      );
      return;
    }

    if (action.type === 'create_library') {
      if (!onCreateLibrary) return;
      const res = onCreateLibrary({
        name: action.name,
        singularName: action.singularName,
        group: action.group,
        description: action.description,
        icon: action.icon,
        color: action.color,
        fields: action.fields,
      });
      if (!res.ok) {
        updateActionState(messageId, action.id, (a) => ({
          ...a,
          status: 'error',
          error: res.error || 'Could not create library.',
        }));
        return;
      }
      updateActionState(messageId, action.id, (a) =>
        a.type === 'create_library'
          ? { ...a, status: 'saved', savedLibraryId: res.libraryId, error: undefined }
          : a
      );
      return;
    }

    if (action.type === 'update_library') {
      if (!onUpdateLibrary) return;
      const targetLib = resolveLibraryByIdOrName(action.libraryId, action.libraryName, libraries);
      if (!targetLib) {
        updateActionState(messageId, action.id, (a) => ({
          ...a,
          status: 'error',
          error: `Could not find library "${action.libraryName || action.libraryId}".`,
        }));
        return;
      }
      if (targetLib.passwordHash && unlockedLibraryIds && !unlockedLibraryIds.has(targetLib.id)) {
        updateActionState(messageId, action.id, (a) => ({
          ...a,
          status: 'error',
          error: `"${targetLib.name}" is password-locked. Unlock it before editing.`,
        }));
        return;
      }
      const res = onUpdateLibrary(targetLib.id, {
        name: action.name,
        singularName: action.singularName,
        group: action.group,
        description: action.description,
        addFields: action.addFields,
        editFields: action.editFields,
      });
      if (!res.ok) {
        updateActionState(messageId, action.id, (a) => ({
          ...a,
          status: 'error',
          error: res.error || 'Could not update library.',
        }));
        return;
      }
      updateActionState(messageId, action.id, (a) =>
        a.type === 'update_library'
          ? { ...a, status: 'saved', savedLibraryId: targetLib.id, error: undefined }
          : a
      );
      return;
    }

    if (action.type === 'delete_library') {
      if (!onDeleteLibrary) return;
      const targetLib = resolveLibraryByIdOrName(action.libraryId, action.libraryName, libraries);
      if (!targetLib) {
        updateActionState(messageId, action.id, (a) => ({
          ...a,
          status: 'error',
          error: `Could not find library "${action.libraryName || action.libraryId}".`,
        }));
        return;
      }
      if (targetLib.passwordHash && unlockedLibraryIds && !unlockedLibraryIds.has(targetLib.id)) {
        updateActionState(messageId, action.id, (a) => ({
          ...a,
          status: 'error',
          error: `"${targetLib.name}" is password-locked. Unlock it or delete it in Settings.`,
        }));
        return;
      }
      const res = onDeleteLibrary(targetLib.id);
      if (!res.ok) {
        updateActionState(messageId, action.id, (a) => ({
          ...a,
          status: 'error',
          error: res.error || 'Could not delete library.',
        }));
        return;
      }
      updateActionState(messageId, action.id, (a) => ({ ...a, status: 'saved', error: undefined }));
      return;
    }

    if (action.type === 'create_group') {
      if (!onCreateGroup) return;
      const res = onCreateGroup(action.groupName);
      if (!res.ok) {
        updateActionState(messageId, action.id, (a) => ({
          ...a,
          status: 'error',
          error: res.error || 'Could not create group.',
        }));
        return;
      }
      updateActionState(messageId, action.id, (a) => ({ ...a, status: 'saved', error: undefined }));
      return;
    }

    if (action.type === 'rename_group') {
      if (!onRenameGroup) return;
      const res = onRenameGroup(action.groupName, action.newGroupName);
      if (!res.ok) {
        updateActionState(messageId, action.id, (a) => ({
          ...a,
          status: 'error',
          error: res.error || 'Could not rename group.',
        }));
        return;
      }
      updateActionState(messageId, action.id, (a) => ({ ...a, status: 'saved', error: undefined }));
      return;
    }

    if (action.type === 'delete_group') {
      if (!onDeleteGroup) return;
      const res = onDeleteGroup(action.groupName);
      if (!res.ok) {
        updateActionState(messageId, action.id, (a) => ({
          ...a,
          status: 'error',
          error: res.error || 'Could not delete group.',
        }));
        return;
      }
      updateActionState(messageId, action.id, (a) => ({ ...a, status: 'saved', error: undefined }));
      return;
    }

    const resolveAuto = (id?: string, name?: string) =>
      automations.find((a) => a.id === id) ||
      (name ? automations.find((a) => a.name.toLowerCase() === name.toLowerCase()) : undefined);

    if (action.type === 'create_automation') {
      if (!onCreateAutomation) return;
      const now = new Date().toISOString();
      const created: AutomationDef = {
        id: uid('auto'),
        name: action.name,
        description: action.description,
        enabled: action.enabled,
        scope: action.scope,
        libraryId: action.libraryId,
        fieldKey: action.fieldKey,
        trigger: action.trigger,
        triggerValue: action.triggerValue,
        dailyTime: action.dailyTime,
        conditions: action.conditions,
        actions: action.actions,
        runCount: 0,
        createdAt: now,
        updatedAt: now,
      };
      const res = onCreateAutomation(created);
      updateActionState(messageId, action.id, (a) =>
        res.ok ? { ...a, status: 'saved', error: undefined } : { ...a, status: 'error', error: res.error || 'Could not create automation.' }
      );
      return;
    }

    if (action.type === 'update_automation') {
      if (!onUpdateAutomation) return;
      const target = resolveAuto(action.automationId, action.automationName);
      if (!target) {
        updateActionState(messageId, action.id, (a) => ({
          ...a,
          status: 'error',
          error: 'Could not find that automation.',
        }));
        return;
      }
      const res = onUpdateAutomation({
        ...target,
        ...action.patch,
        id: target.id,
        updatedAt: new Date().toISOString(),
      });
      updateActionState(messageId, action.id, (a) =>
        res.ok ? { ...a, status: 'saved', error: undefined } : { ...a, status: 'error', error: res.error || 'Could not update automation.' }
      );
      return;
    }

    if (action.type === 'toggle_automation') {
      if (!onToggleAutomation) return;
      const target = resolveAuto(action.automationId, action.automationName);
      if (!target) {
        updateActionState(messageId, action.id, (a) => ({ ...a, status: 'error', error: 'Automation not found.' }));
        return;
      }
      const res = onToggleAutomation(target.id, action.enabled);
      updateActionState(messageId, action.id, (a) =>
        res.ok ? { ...a, status: 'saved', error: undefined } : { ...a, status: 'error', error: res.error || 'Could not toggle automation.' }
      );
      return;
    }

    if (action.type === 'run_automation') {
      if (!onRunAutomation) return;
      const target = resolveAuto(action.automationId, action.automationName);
      if (!target) {
        updateActionState(messageId, action.id, (a) => ({ ...a, status: 'error', error: 'Automation not found.' }));
        return;
      }
      const res = onRunAutomation(target.id);
      updateActionState(messageId, action.id, (a) =>
        res.ok ? { ...a, status: 'saved', error: undefined } : { ...a, status: 'error', error: res.error || 'Could not run automation.' }
      );
      return;
    }

    if (action.type === 'delete_automation') {
      if (!onDeleteAutomation) return;
      const target = resolveAuto(action.automationId, action.automationName);
      if (!target) {
        updateActionState(messageId, action.id, (a) => ({ ...a, status: 'error', error: 'Automation not found.' }));
        return;
      }
      const res = onDeleteAutomation(target.id);
      updateActionState(messageId, action.id, (a) =>
        res.ok ? { ...a, status: 'saved', error: undefined } : { ...a, status: 'error', error: res.error || 'Could not delete automation.' }
      );
      return;
    }

    const resolveWorkflow = (id?: string, name?: string) => {
      const list = loadStoredWorkflows();
      const found =
        (id ? list.find((w) => w.id === id) : undefined) ||
        (name ? list.find((w) => w.name.toLowerCase() === name.toLowerCase()) : undefined);
      return { list, found };
    };

    if (action.type === 'create_workflow') {
      const list = loadStoredWorkflows();
      const newWf: FlowWorkflow = {
        id: fkUid('wf'),
        name: action.name,
        description: action.description || '',
        folder: action.folder,
        tags: action.tags,
        favorite: action.favorite,
        trigger: formatTriggerSummary(action.triggerConfig),
        triggerConfig: action.triggerConfig,
        blocks: action.blocks,
        updatedAt: new Date().toISOString(),
      };
      const next = [newWf, ...list];
      saveStoredWorkflows(next, newWf.id);
      if (fbUser) void pushWorkflowToCloud(fbUser, newWf).catch(() => {});
      updateActionState(messageId, action.id, (a) => ({ ...a, status: 'saved', error: undefined }));
      return;
    }

    if (action.type === 'update_workflow') {
      const { list, found } = resolveWorkflow(action.workflowId, action.workflowName);
      if (!found) {
        updateActionState(messageId, action.id, (a) => ({ ...a, status: 'error', error: 'Visual workflow not found.' }));
        return;
      }
      const nextCfg = action.patch.triggerConfig || found.triggerConfig;
      const updated: FlowWorkflow = {
        ...found,
        ...(action.patch.name !== undefined ? { name: action.patch.name } : {}),
        ...(action.patch.description !== undefined ? { description: action.patch.description } : {}),
        ...(action.patch.folder !== undefined ? { folder: action.patch.folder } : {}),
        ...(action.patch.tags !== undefined ? { tags: action.patch.tags } : {}),
        ...(action.patch.favorite !== undefined ? { favorite: action.patch.favorite } : {}),
        ...(nextCfg ? { triggerConfig: nextCfg, trigger: formatTriggerSummary(nextCfg, found.trigger) } : {}),
        ...(action.patch.blocks ? { blocks: action.patch.blocks } : {}),
        updatedAt: new Date().toISOString(),
      };
      const next = list.map((w) => (w.id === found.id ? updated : w));
      saveStoredWorkflows(next);
      if (fbUser) void pushWorkflowToCloud(fbUser, updated).catch(() => {});
      updateActionState(messageId, action.id, (a) => ({ ...a, status: 'saved', error: undefined }));
      return;
    }

    if (action.type === 'toggle_workflow') {
      const { list, found } = resolveWorkflow(action.workflowId, action.workflowName);
      if (!found) {
        updateActionState(messageId, action.id, (a) => ({ ...a, status: 'error', error: 'Visual workflow not found.' }));
        return;
      }
      const cfg: StartTriggerConfig = {
        ...(found.triggerConfig || getDefaultTriggerConfig(found.trigger)),
        enabled: action.enabled,
      };
      const updated: FlowWorkflow = {
        ...found,
        triggerConfig: cfg,
        trigger: formatTriggerSummary(cfg, found.trigger),
        updatedAt: new Date().toISOString(),
      };
      saveStoredWorkflows(list.map((w) => (w.id === found.id ? updated : w)));
      if (fbUser) void pushWorkflowToCloud(fbUser, updated).catch(() => {});
      updateActionState(messageId, action.id, (a) => ({ ...a, status: 'saved', error: undefined }));
      return;
    }

    if (action.type === 'run_workflow') {
      const { list, found } = resolveWorkflow(action.workflowId, action.workflowName);
      if (!found) {
        updateActionState(messageId, action.id, (a) => ({ ...a, status: 'error', error: 'Visual workflow not found.' }));
        return;
      }
      if (!liveFlowCallbacks) {
        updateActionState(messageId, action.id, (a) => ({ ...a, status: 'error', error: 'Workflow runner unavailable.' }));
        return;
      }
      updateActionState(messageId, action.id, (a) => ({ ...a, status: 'saving', error: undefined }));
      try {
        const log = await executeFlowWorkflowLive(found, liveFlowCallbacks, {
          triggerSource: 'AI Assistant',
          dryRun: action.dryRun,
          allWorkflows: list,
          recordLog: true,
        });
        updateActionState(messageId, action.id, (a) =>
          log.status === 'error'
            ? { ...a, status: 'error', error: log.errorMessage || 'Workflow run failed.' }
            : { ...a, status: 'saved', error: undefined }
        );
      } catch (err) {
        updateActionState(messageId, action.id, (a) => ({
          ...a,
          status: 'error',
          error: (err as Error).message || 'Workflow run failed.',
        }));
      }
      return;
    }

    if (action.type === 'delete_workflow') {
      const { list, found } = resolveWorkflow(action.workflowId, action.workflowName);
      if (!found) {
        updateActionState(messageId, action.id, (a) => ({ ...a, status: 'error', error: 'Visual workflow not found.' }));
        return;
      }
      saveStoredWorkflows(list.filter((w) => w.id !== found.id));
      if (fbUser) void deleteWorkflowFromCloud(fbUser, found.id).catch(() => {});
      updateActionState(messageId, action.id, (a) => ({ ...a, status: 'saved', error: undefined }));
    }
  };

  const handleConfirmAllActions = async (messageId: string) => {
    if (bulkRunningMsgId) return;
    const msg = messagesRef.current.find((m) => m.id === messageId);
    if (!msg?.actions) return;
    const targetIds = msg.actions
      .filter((a) => a.status === 'pending' || a.status === 'error')
      .map((a) => a.id);
    if (targetIds.length === 0) return;

    setBulkRunningMsgId(messageId);
    try {
      for (const actId of targetIds) {
        const latestMsg = messagesRef.current.find((m) => m.id === messageId);
        const latestAct = latestMsg?.actions?.find((a) => a.id === actId);
        if (!latestAct || (latestAct.status !== 'pending' && latestAct.status !== 'error')) {
          continue;
        }
        await handleConfirmAction(messageId, latestAct);
      }
    } finally {
      setBulkRunningMsgId(null);
    }
  };

  const handleDismissAllActions = (messageId: string) => {
    if (bulkRunningMsgId === messageId) return;
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== messageId || !m.actions) return m;
        return {
          ...m,
          actions: m.actions.map((a) =>
            a.status === 'pending' || a.status === 'error'
              ? { ...a, status: 'dismissed', error: undefined }
              : a
          ),
        };
      })
    );
  };

  const handleRefreshChats = async () => {
    if (!onRefreshSharedChats || refreshingChats) return;
    setRefreshingChats(true);
    try {
      await onRefreshSharedChats();
    } finally {
      setRefreshingChats(false);
    }
  };

  const handleResumeChart = (chart: SavedChartDef) => {
    setActiveChartId(chart.id);
    setChartsDrawerOpen(false);
    setScopeLibId(chart.libraryId || '__all__');
    const lib = libraries.find((l) => l.id === chart.libraryId);
    setInput((prev) =>
      prev.trim()
        ? prev
        : `Update the chart "${chart.title}" (${chart.chartType}, ${chart.agg}) for ${lib?.name || 'its library'}: `
    );
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const sendQuestion = async (rawText: string) => {
    const trimmed = rawText.trim();
    if ((!trimmed && attachments.length === 0) || loading) return;
    const question =
      trimmed ||
      `Analyze the attached file${attachments.length === 1 ? '' : 's'} (${attachments.map((a) => a.name).join(', ')}) in the context of my Fieldbase workspace.`;

    const sentAttachments = [...attachments];
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: question,
      attachmentNames: sentAttachments.map((a) => `${a.name} (${formatFileSize(a.size)})`),
      createdAt: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setAttachments([]);
    setMentionState(null);
    setActiveMentionIdx(0);
    setError(null);
    setLoading(true);
    setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 30);

    try {
      const workspaceContext = buildWorkspaceSnapshot(
        libraries,
        recordsByLibrary,
        question,
        scopeLibId,
        customGroupNames,
        savedCharts,
        activeChart,
        sharedCommentsByLibrary,
        sharedLibrariesMeta,
        automations
      );

      const reply = await requestAssistant({
        question,
        history: messages.slice(-8).map((m) => ({ role: m.role, content: m.content })),
        workspaceContext,
        attachments: sentAttachments.map(({ name, mimeType, kind, content }) => ({
          name,
          mimeType,
          kind,
          content,
        })),
      });

      const msgId = `a_${Date.now()}`;
      const parsed = parseAssistantResponse(reply, msgId);
      const assistantMsg: ChatMessage = {
        id: msgId,
        role: 'assistant',
        content: parsed.content,
        actions: parsed.actions.length > 0 ? parsed.actions : undefined,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
    } catch (err) {
      console.error('[AI Assistant] Error:', err);
      setError(
        err instanceof Error
          ? err.message
          : 'Could not connect to the AI assistant. Check your connection and try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex-1 min-h-0 flex flex-col bg-[var(--bg-canvas)] overflow-hidden">
      {/* Header */}
      <header className="px-3 sm:px-6 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col items-stretch sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3 shrink-0 min-w-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-lg bg-[var(--accent)] text-white flex items-center justify-center shrink-0">
            <Bot className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h1 className="text-[17px] font-bold tracking-tight text-[var(--text-primary)] truncate">
              AI Assistant
            </h1>
            <p className="text-[12px] text-[var(--text-muted)] truncate">
              Ask questions, upload PDFs/text, build charts, or manage libraries across {libraries.length} librar
              {libraries.length === 1 ? 'y' : 'ies'} ({totalRecords.toLocaleString()} records)
            </p>
          </div>
        </div>

        <div className="flex flex-nowrap overflow-x-auto items-center gap-2 w-full sm:w-auto min-w-0 pb-0.5 sm:pb-0">
          <div className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)] shrink-0">
            <Database className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
            <select
              value={scopeLibId}
              onChange={(e) => setScopeLibId(e.target.value)}
              aria-label="Assistant library scope"
              className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] max-w-[180px] shrink-0"
            >
              <option value="__all__">All libraries ({libraries.length})</option>
              {libraries.map((lib) => (
                <option key={lib.id} value={lib.id}>
                  {lib.name} ({(recordsByLibrary[lib.id] || []).length})
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setChartsDrawerOpen((v) => !v)}
            className={`h-8 px-2.5 rounded-lg border text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap ${
              chartsDrawerOpen || activeChart
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]'
            }`}
            title="View and resume previous saved charts"
          >
            <BarChart3 className="w-3.5 h-3.5 shrink-0" />
            <span>Saved Charts ({savedCharts.length})</span>
          </button>

          {sharedLibrariesMeta.length > 0 && (
            <button
              type="button"
              disabled={!onRefreshSharedChats || refreshingChats}
              onClick={() => void handleRefreshChats()}
              className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12px] font-medium text-[var(--text-secondary)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0 whitespace-nowrap"
              title="Shared library team chats are included in AI context. Click to refresh latest messages."
            >
              {refreshingChats ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)] shrink-0" />
              ) : (
                <MessageSquare className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
              )}
              <span>
                Shared Chats ({sharedLibrariesMeta.length})
              </span>
              {onRefreshSharedChats && !refreshingChats && (
                <RefreshCw className="w-3 h-3 opacity-70 shrink-0" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setHistoryDrawerOpen((v) => !v)}
            className={`h-8 px-2.5 rounded-lg border text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap ${
              historyDrawerOpen
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]'
            }`}
            title="View and manage saved conversation history"
          >
            <History className="w-3.5 h-3.5 shrink-0" />
            <span>History</span>
            <span>({chatHistory.length})</span>
          </button>

          <button
            type="button"
            onClick={handleStartNewChat}
            className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12px] font-medium text-[var(--text-secondary)] inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            title="Start a new conversation (current chat stays saved in History)"
          >
            <PlusCircle className="w-3.5 h-3.5 shrink-0" />
            <span>New Chat</span>
          </button>
        </div>
      </header>

      {/* Saved Chat History Panel */}
      {historyDrawerOpen && (
        <div className="px-4 sm:px-6 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/95 shrink-0">
          <div className="max-w-3xl mx-auto space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                Conversation History ({chatHistory.length})
              </span>
              <div className="flex items-center gap-3">
                {chatHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setChatHistory([]);
                      saveChatHistory([]);
                      handleStartNewChat();
                    }}
                    className="text-[11.5px] text-[var(--danger)] hover:underline cursor-pointer"
                  >
                    Delete all history
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setHistoryDrawerOpen(false)}
                  className="text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
            {chatHistory.length === 0 ? (
              <p className="text-[12px] text-[var(--text-muted)]">
                No saved conversations yet. Your chats auto-save here automatically.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] max-h-56 overflow-y-auto">
                {chatHistory.map((sess) => {
                  const isCurrent = sess.id === activeChatId;
                  return (
                    <div
                      key={sess.id}
                      className={`px-3 py-2 flex items-center justify-between gap-2 ${
                        isCurrent ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenHistorySession(sess)}
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="text-[12.5px] font-medium text-[var(--text-primary)] truncate">
                          {sess.title}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">
                          {sess.messages.length} msg{sess.messages.length === 1 ? '' : 's'} ·{' '}
                          {new Date(sess.updatedAt).toLocaleString()}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteHistorySession(sess.id)}
                        className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer shrink-0"
                        title="Delete conversation"
                        aria-label={`Delete conversation ${sess.title}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Saved Charts Resume Panel */}
      {chartsDrawerOpen && (
        <div className="px-4 sm:px-6 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/90 shrink-0">
          <div className="max-w-3xl mx-auto space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                Resume a saved chart in AI Assistant
              </span>
              <button
                type="button"
                onClick={() => setChartsDrawerOpen(false)}
                className="text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Close
              </button>
            </div>
            {savedCharts.length === 0 ? (
              <p className="text-[12px] text-[var(--text-muted)]">
                No saved charts yet. Ask the assistant to build a chart for any library and save it!
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto">
                {savedCharts.map((c) => {
                  const lib = libraries.find((l) => l.id === c.libraryId);
                  const isActive = c.id === activeChartId;
                  return (
                    <div
                      key={c.id}
                      className={`rounded-xl border p-2.5 bg-[var(--bg-surface)] flex items-center justify-between gap-2 ${
                        isActive ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]/30' : 'border-[var(--border-default)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">
                          {c.title}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">
                          {lib?.name || 'Unknown'} · {c.chartType} · {c.agg}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleResumeChart(c)}
                        className="h-7 px-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        Resume
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Messages area */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-5">
        <div className="max-w-3xl mx-auto space-y-4">
          {messages.length === 0 ? (
            <div className="py-10 space-y-6">
              <div className="text-center space-y-2">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
                  <Sparkles className="w-6 h-6" />
                </div>
                <h2 className="text-[19px] font-bold tracking-tight text-[var(--text-primary)]">
                  What would you like to know or build?
                </h2>
                <p className="text-[13px] text-[var(--text-muted)] max-w-md mx-auto">
                  Attach text or PDF files, dictate with voice, resume saved charts, or ask me to
                  create, edit, or delete records, libraries, and groups—with confirmation before saving.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendQuestion(prompt)}
                    className="p-3.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]/50 text-left text-[12.5px] font-medium text-[var(--text-primary)] transition-colors cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex items-start gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  {!isUser && (
                    <span className="w-7 h-7 rounded-lg bg-[var(--accent)] text-white flex items-center justify-center shrink-0 mt-0.5">
                      <Bot className="w-4 h-4" />
                    </span>
                  )}
                  <div
                    className={`min-w-0 max-w-[calc(100%-2.5rem)] sm:max-w-[88%] space-y-3 overflow-x-hidden ${
                      isUser
                        ? 'rounded-2xl rounded-br-md px-4 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap break-words bg-[var(--accent)] text-white'
                        : 'rounded-2xl rounded-bl-md px-3 sm:px-4 py-3 bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-primary)] break-words'
                    }`}
                  >
                    {isUser ? (
                      <div className="space-y-1.5">
                        <div>{msg.content}</div>
                        {msg.attachmentNames && msg.attachmentNames.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {msg.attachmentNames.map((n) => (
                              <span
                                key={n}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/15 text-[11px] font-medium"
                              >
                                <FileText className="w-3 h-3" />
                                {n}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <MarkdownRenderer content={msg.content} />
                    )}

                    {!isUser && msg.actions && msg.actions.length > 0 && (() => {
                      const actionable = msg.actions.filter(
                        (a) => a.status === 'pending' || a.status === 'error'
                      );
                      const hasDestructive = actionable.some(
                        (a) => a.type === 'delete_library' || a.type === 'delete_group'
                      );
                      const isBulkRunning = bulkRunningMsgId === msg.id;
                      const savedCount = msg.actions.filter((a) => a.status === 'saved').length;

                      return (
                        <div className="space-y-2.5 pt-1 border-t border-[var(--border-subtle)]">
                          {msg.actions.length >= 2 && actionable.length >= 2 && (
                            <div
                              className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border ${
                                hasDestructive
                                  ? 'border-[var(--danger)]/40 bg-[var(--danger-soft)]/50'
                                  : 'border-[var(--accent)]/35 bg-[var(--accent-soft)]/60'
                              }`}
                            >
                              <div className="text-[12px] font-semibold text-[var(--text-primary)]">
                                {actionable.length} changes awaiting confirmation
                                {savedCount > 0 ? ` (${savedCount} saved)` : ''}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
                                <button
                                  type="button"
                                  disabled={isBulkRunning || Boolean(bulkRunningMsgId)}
                                  onClick={() => void handleConfirmAllActions(msg.id)}
                                  className={`h-8 sm:h-7 px-3 rounded-lg text-[12px] sm:text-[11.5px] font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-55 shrink-0 whitespace-nowrap ${
                                    hasDestructive
                                      ? 'bg-[var(--danger)] hover:opacity-90'
                                      : 'bg-[var(--accent)] hover:bg-[var(--accent-hover)]'
                                  }`}
                                >
                                  {isBulkRunning ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                                  ) : (
                                    <CheckCheck className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                  {isBulkRunning
                                    ? 'Applying All…'
                                    : `Confirm All (${actionable.length})`}
                                </button>
                                <button
                                  type="button"
                                  disabled={isBulkRunning}
                                  onClick={() => handleDismissAllActions(msg.id)}
                                  className="h-8 sm:h-7 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[12px] sm:text-[11.5px] font-medium text-[var(--text-secondary)] cursor-pointer disabled:opacity-50 shrink-0 whitespace-nowrap"
                                >
                                  Cancel All
                                </button>
                              </div>
                            </div>
                          )}

                          {msg.actions.map((act) => (
                            <ActionConfirmationCard
                              key={act.id}
                              action={act}
                              libraries={libraries}
                              recordsByLibrary={recordsByLibrary}
                              onUpdateFieldValue={(rawKey, nextVal) => {
                                updateActionState(msg.id, act.id, (prev) =>
                                  prev.type === 'create' || prev.type === 'update'
                                    ? {
                                        ...prev,
                                        fields: { ...prev.fields, [rawKey]: nextVal },
                                      }
                                    : prev
                                );
                              }}
                              onConfirm={() => void handleConfirmAction(msg.id, act)}
                              onDismiss={() =>
                                updateActionState(msg.id, act.id, (prev) => ({
                                  ...prev,
                                  status: 'dismissed',
                                  error: undefined,
                                }))
                              }
                              onJumpToRecord={onJumpToRecord}
                            />
                          ))}
                        </div>
                      );
                    })()}
                  </div>
                  {isUser && (
                    <span className="w-7 h-7 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[var(--text-secondary)] flex items-center justify-center shrink-0 mt-0.5">
                      <User className="w-4 h-4" />
                    </span>
                  )}
                </div>
              );
            })
          )}

          {loading && (
            <div className="flex items-start gap-2.5">
              <span className="w-7 h-7 rounded-lg bg-[var(--accent)] text-white flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4" />
              </span>
              <div className="rounded-2xl rounded-bl-md px-4 py-3 bg-[var(--bg-surface)] border border-[var(--border-default)] text-[13px] text-[var(--text-muted)] inline-flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                Analyzing your workspace data...
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-4 py-2.5 text-[12.5px] text-[var(--danger)] flex items-center justify-between gap-2">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setError(null)}
                className="p-0.5 rounded hover:bg-black/5 cursor-pointer"
                aria-label="Dismiss error"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          <div ref={endRef} />
        </div>
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendQuestion(input);
        }}
        className="px-4 sm:px-6 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] shrink-0"
      >
        <div className="max-w-3xl mx-auto relative space-y-2">
          {/* Active resumed chart banner */}
          {activeChart && (
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg border border-[var(--accent)]/35 bg-[var(--accent-soft)] text-[12px]">
              <div className="flex items-center gap-2 min-w-0">
                <BarChart3 className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                <span className="font-medium text-[var(--text-primary)] truncate">
                  Resumed chart: <strong>{activeChart.title}</strong> ({activeChart.chartType} · {activeChart.agg})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveChartId(null)}
                className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                title="Stop working on this chart"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Pending file attachments */}
          {attachments.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {attachments.map((att) => (
                <span
                  key={att.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[11.5px] text-[var(--text-primary)]"
                >
                  <FileText className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                  <span className="truncate max-w-[180px] font-medium">{att.name}</span>
                  <span className="text-[10.5px] text-[var(--text-muted)]">{formatFileSize(att.size)}</span>
                  <button
                    type="button"
                    onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                    className="text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                    aria-label={`Remove ${att.name}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {mentionState && mentionSuggestions.length > 0 && (
            <div
              role="listbox"
              aria-label="Library and field suggestions"
              className="absolute bottom-full left-0 right-0 mb-2 z-30 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-xl overflow-hidden"
            >
              <div className="px-3 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 flex items-center justify-between text-[11px] font-medium text-[var(--text-muted)]">
                <span>
                  Libraries &amp; Fields{mentionState.query ? ` matching “@${mentionState.query}”` : ''}
                </span>
                <span className="hidden sm:inline">↑↓ navigate · Enter/Tab insert · Esc close</span>
              </div>
              <div className="max-h-64 overflow-y-auto py-1">
                {mentionSuggestions.map((item, idx) => {
                  const isActive = idx === safeActiveMentionIdx;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      onMouseEnter={() => setActiveMentionIdx(idx)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        applyMention(item);
                      }}
                      className={`w-full px-3 py-2 flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                          : 'hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
                      }`}
                    >
                      <span
                        className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${
                          item.kind === 'library'
                            ? 'bg-[var(--accent)]/15 text-[var(--accent)]'
                            : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-subtle)]'
                        }`}
                      >
                        {item.kind === 'library' ? (
                          <Database className="w-3.5 h-3.5" />
                        ) : (
                          <Columns3 className="w-3.5 h-3.5" />
                        )}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="text-[12.5px] font-medium truncate">
                          @{item.label}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">
                          {item.kind === 'library' ? `Library · ${item.sublabel}` : `Field key: ${item.sublabel}`}
                        </div>
                      </div>
                      <span className="text-[11px] font-medium text-[var(--text-faint)] shrink-0">
                        {item.meta}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-end gap-2 min-w-0">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".txt,.md,.csv,.json,.log,.tsv,.xml,.yaml,.yml,.pdf,text/*,application/pdf"
              onChange={(e) => void handleFilesSelected(e)}
              className="sr-only"
            />
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => {
                const val = e.target.value;
                setInput(val);
                updateMentionFromCursor(val, e.target.selectionStart);
              }}
              onClick={(e) => {
                updateMentionFromCursor(e.currentTarget.value, e.currentTarget.selectionStart);
              }}
              onKeyUp={(e) => {
                if (['ArrowDown', 'ArrowUp', 'Enter', 'Escape', 'Tab'].includes(e.key)) return;
                updateMentionFromCursor(e.currentTarget.value, e.currentTarget.selectionStart);
              }}
              onBlur={() => {
                setMentionState(null);
              }}
              onKeyDown={(e) => {
                if (mentionState && mentionSuggestions.length > 0) {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActiveMentionIdx((i) => (i + 1) % mentionSuggestions.length);
                    return;
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActiveMentionIdx(
                      (i) => (i - 1 + mentionSuggestions.length) % mentionSuggestions.length
                    );
                    return;
                  }
                  if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
                    e.preventDefault();
                    const picked = mentionSuggestions[safeActiveMentionIdx];
                    if (picked) applyMention(picked);
                    return;
                  }
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setMentionState(null);
                    return;
                  }
                }
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendQuestion(input);
                }
              }}
              placeholder="Ask about your workspace, attach PDF/text (<=1 MB), type @ for libraries/fields..."
              disabled={loading}
              className="w-full sm:flex-1 sm:order-2 min-w-0 min-h-[42px] sm:min-h-[40px] max-h-[104px] leading-[1.45] px-3.5 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-faint)] outline-none focus:border-[var(--accent)] resize-none overflow-y-hidden"
            />
            <div className="flex items-center justify-between gap-2 sm:contents">
              <div className="flex items-center gap-1.5 sm:gap-2 sm:order-1 shrink-0">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => fileInputRef.current?.click()}
                  title="Attach text or PDF file (max 1 MB)"
                  aria-label="Attach text or PDF file"
                  className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45"
                >
                  <Paperclip className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleToggleVoice}
                  title={listening ? 'Stop voice-to-text' : 'Voice-to-text input'}
                  aria-label={listening ? 'Stop voice-to-text' : 'Voice-to-text input'}
                  className={`h-9 w-9 sm:h-10 sm:w-10 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45 transition-colors ${
                    listening
                      ? 'border-red-500 bg-red-500/15 text-red-600 animate-pulse'
                      : 'border-[var(--border-default)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>
                <IconTilePicker
                  disabled={loading}
                  placement="up"
                  title="Insert icon or emoji"
                  onPick={(glyph) => {
                    const el = textareaRef.current;
                    if (el && typeof el.selectionStart === 'number') {
                      const start = el.selectionStart;
                      const end = el.selectionEnd ?? start;
                      const next = `${input.slice(0, start)}${glyph}${input.slice(end)}`;
                      setInput(next);
                      requestAnimationFrame(() => {
                        el.focus();
                        const pos = start + glyph.length;
                        el.setSelectionRange(pos, pos);
                      });
                    } else {
                      setInput((prev) => `${prev}${glyph}`);
                    }
                  }}
                />
              </div>
              <button
                type="submit"
                disabled={loading || (!input.trim() && attachments.length === 0)}
                className="h-9 sm:h-10 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 sm:order-3 disabled:opacity-45 cursor-pointer whitespace-nowrap"
              >
                <Send className="w-4 h-4" />
                <span>Ask</span>
              </button>
            </div>
          </div>
        </div>
      </form>
    </main>
  );
}

/* -------------------------------------------------------------------------- */
/* Confirmation Card Renderer                                                 */
/* -------------------------------------------------------------------------- */

function ActionConfirmationCard({
  action,
  libraries,
  recordsByLibrary,
  onUpdateFieldValue,
  onConfirm,
  onDismiss,
  onJumpToRecord,
}: {
  action: ProposedAssistantAction;
  libraries: LibraryDef[];
  recordsByLibrary: Record<string, RecordRow[]>;
  onUpdateFieldValue: (rawKey: string, val: string) => void;
  onConfirm: () => void;
  onDismiss: () => void;
  onJumpToRecord?: (libraryId: string, recordId: string) => void;
}) {
  const isDestructive =
    action.type === 'delete_library' ||
    action.type === 'delete_group' ||
    action.type === 'delete_automation' ||
    action.type === 'delete_workflow';
  const editable = action.status === 'pending' || action.status === 'error';

  const getBadge = () => {
    switch (action.type) {
      case 'create':
        return { label: 'New Record', icon: <PlusCircle className="w-3 h-3" />, tone: 'accent' };
      case 'update':
        return { label: 'Edit Record', icon: <Pencil className="w-3 h-3" />, tone: 'amber' };
      case 'create_chart':
        return { label: 'New Chart', icon: <BarChart3 className="w-3 h-3" />, tone: 'accent' };
      case 'update_chart':
        return { label: 'Update Chart', icon: <BarChart3 className="w-3 h-3" />, tone: 'amber' };
      case 'create_library':
        return { label: 'New Library', icon: <Database className="w-3 h-3" />, tone: 'accent' };
      case 'update_library':
        return { label: 'Edit Library', icon: <Database className="w-3 h-3" />, tone: 'amber' };
      case 'delete_library':
        return { label: 'Delete Library', icon: <Trash2 className="w-3 h-3" />, tone: 'danger' };
      case 'create_group':
        return { label: 'New Group', icon: <FolderPlus className="w-3 h-3" />, tone: 'accent' };
      case 'rename_group':
        return { label: 'Rename Group', icon: <FolderPlus className="w-3 h-3" />, tone: 'amber' };
      case 'delete_group':
        return { label: 'Delete Group', icon: <Trash2 className="w-3 h-3" />, tone: 'danger' };
      case 'create_automation':
        return { label: 'New Automation', icon: <Zap className="w-3 h-3" />, tone: 'accent' };
      case 'update_automation':
        return { label: 'Edit Automation', icon: <Zap className="w-3 h-3" />, tone: 'amber' };
      case 'toggle_automation':
        return { label: action.enabled ? 'Enable Macro' : 'Disable Macro', icon: <Zap className="w-3 h-3" />, tone: 'amber' };
      case 'run_automation':
        return { label: 'Run Macro', icon: <Play className="w-3 h-3" />, tone: 'accent' };
      case 'delete_automation':
        return { label: 'Delete Macro', icon: <Trash2 className="w-3 h-3" />, tone: 'danger' };
      case 'create_workflow':
        return { label: 'New Workflow', icon: <Zap className="w-3 h-3" />, tone: 'accent' };
      case 'update_workflow':
        return { label: 'Edit Workflow', icon: <Zap className="w-3 h-3" />, tone: 'amber' };
      case 'toggle_workflow':
        return { label: action.enabled ? 'Enable Workflow' : 'Disable Workflow', icon: <Zap className="w-3 h-3" />, tone: 'amber' };
      case 'run_workflow':
        return { label: action.dryRun ? 'Test Workflow' : 'Run Workflow', icon: <Play className="w-3 h-3" />, tone: 'accent' };
      case 'delete_workflow':
        return { label: 'Delete Workflow', icon: <Trash2 className="w-3 h-3" />, tone: 'danger' };
    }
  };

  const badge = getBadge();
  const badgeToneCls =
    badge.tone === 'danger'
      ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
      : badge.tone === 'amber'
        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
        : 'bg-[var(--accent-soft)] text-[var(--accent)]';

  const targetLib =
    'libraryId' in action
      ? resolveLibraryByIdOrName(
          action.libraryId,
          'libraryName' in action ? action.libraryName : undefined,
          libraries
        )
      : null;

  const chartPreview = useMemo(() => {
    if (action.type !== 'create_chart' && action.type !== 'update_chart') return null;
    if (!targetLib) return null;
    const tempDef: SavedChartDef = {
      id: action.id,
      title: action.title,
      libraryId: targetLib.id,
      chartType: action.chartType,
      xFieldKey: action.xFieldKey,
      yFieldKey: action.yFieldKey,
      agg: action.agg,
      palette: action.palette,
      showValues: action.showValues,
    };
    return aggregateChartData(tempDef, targetLib, libraries, recordsByLibrary);
  }, [action, targetLib, libraries, recordsByLibrary]);

  const titleText = (() => {
    switch (action.type) {
      case 'create':
      case 'update':
        return targetLib?.name || action.libraryName || action.libraryId || 'Unknown library';
      case 'create_chart':
      case 'update_chart':
        return action.title;
      case 'create_library':
        return action.name;
      case 'update_library':
      case 'delete_library':
        return targetLib?.name || action.libraryName || action.libraryId || 'Unknown library';
      case 'rename_group':
        return `${action.groupName} → ${action.newGroupName}`;
      case 'create_group':
      case 'delete_group':
        return action.groupName;
      case 'create_automation':
        return action.name;
      case 'update_automation':
      case 'toggle_automation':
      case 'run_automation':
      case 'delete_automation':
        return action.automationName || action.automationId || 'Automation';
      case 'create_workflow':
        return action.name;
      case 'update_workflow':
      case 'toggle_workflow':
      case 'run_workflow':
      case 'delete_workflow':
        return action.workflowName || action.workflowId || 'Workflow';
    }
  })();

  const existingRow =
    action.type === 'update' && targetLib
      ? (recordsByLibrary[targetLib.id] || []).find(
          (r) =>
            (action.recordId && r.__id === action.recordId) ||
            (action.recordLabel &&
              summarizeRecordTitle(targetLib, r).toLowerCase() === action.recordLabel.toLowerCase())
        )
      : undefined;

  return (
    <div className="w-full min-w-0 rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 space-y-2.5 text-[12.5px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${badgeToneCls}`}>
            {badge.icon} {badge.label}
          </span>
          <span className="font-semibold text-[var(--text-primary)] truncate">{titleText}</span>
        </div>
        {action.status === 'saved' && (
          <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[var(--success)]">
            <CheckCircle2 className="w-3.5 h-3.5" /> Applied
          </span>
        )}
        {action.status === 'dismissed' && (
          <span className="text-[11.5px] text-[var(--text-muted)]">Cancelled</span>
        )}
      </div>

      {action.summary && <p className="text-[12px] text-[var(--text-secondary)]">{action.summary}</p>}

      {(action.type === 'create' || action.type === 'update') && (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
          {Object.entries(action.fields || {}).map(([rawKey, rawVal]) => {
            const fieldDef = targetLib ? findFieldDef(rawKey, targetLib.fields) : null;
            const label = fieldDef?.label || rawKey;
            const prevVal =
              existingRow && fieldDef ? serializeValue(existingRow[fieldDef.key]) : '';
            return (
              <div
                key={rawKey}
                className="px-2.5 py-1.5 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3"
              >
                <span className="sm:w-36 shrink-0 text-[11.5px] font-medium text-[var(--text-muted)] truncate">
                  {label}
                </span>
                <div className="flex-1 min-w-0 space-y-0.5">
                  {editable ? (
                    <input
                      type="text"
                      value={Array.isArray(rawVal) ? rawVal.join(', ') : String(rawVal ?? '')}
                      onChange={(e) => onUpdateFieldValue(rawKey, e.target.value)}
                      className="w-full h-7 px-2 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                    />
                  ) : (
                    <div className="text-[12px] text-[var(--text-primary)] font-medium">
                      {Array.isArray(rawVal) ? rawVal.join(', ') : String(rawVal ?? '')}
                    </div>
                  )}
                  {action.type === 'update' && prevVal && (
                    <div className="text-[11px] text-[var(--text-faint)] truncate">
                      Previous: {prevVal}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {(action.type === 'create_chart' || action.type === 'update_chart') && (
        <div className="space-y-2">
          <div className="text-[11.5px] text-[var(--text-secondary)]">
            Library: <strong>{targetLib?.name || action.libraryName || action.libraryId}</strong> · Type:{' '}
            <strong>{action.chartType}</strong> · X: <strong>{action.xFieldKey}</strong>
            {action.yFieldKey ? ` · Y: ${action.yFieldKey}` : ''} · Aggregate: <strong>{action.agg}</strong>
          </div>
          {chartPreview && (
            <div className="rounded-lg border border-[var(--border-subtle)] bg-white p-2.5 text-[#1f2937]">
              <SvgChart
                chartType={action.chartType}
                points={chartPreview.points}
                scatterPoints={chartPreview.scatterPoints}
                boxStats={chartPreview.boxStats}
                seriesNames={chartPreview.seriesNames}
                palette={action.palette}
                showValues={action.showValues}
                height={180}
              />
            </div>
          )}
        </div>
      )}

      {action.type === 'create_library' && (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 space-y-1 text-[11.5px]">
          <div>
            Group: <strong>{action.group || 'My Libraries'}</strong>
            {action.singularName ? ` · Singular: ${action.singularName}` : ''}
          </div>
          {action.description && <div className="text-[var(--text-muted)]">{action.description}</div>}
          {action.fields.length > 0 && (
            <div className="pt-1 flex flex-wrap gap-1">
              {action.fields.map((f, i) => (
                <span
                  key={`${f.label}_${i}`}
                  className="px-2 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[11px]"
                >
                  {f.label} ({f.type})
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {action.type === 'update_library' && (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 space-y-1 text-[11.5px]">
          {action.name && <div>New name: <strong>{action.name}</strong></div>}
          {action.group && <div>New group: <strong>{action.group}</strong></div>}
          {action.description !== undefined && <div>Description: {action.description}</div>}
          {action.addFields.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              <span className="text-[var(--text-muted)]">Add fields:</span>
              {action.addFields.map((f, i) => (
                <span
                  key={`${f.label}_${i}`}
                  className="px-2 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[11px]"
                >
                  {f.label} ({f.type})
                </span>
              ))}
            </div>
          )}
          {action.editFields && action.editFields.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              <span className="text-[var(--text-muted)]">Edit fields:</span>
              {action.editFields.map((f, i) => (
                <span
                  key={`${f.keyOrLabel}_${i}`}
                  className="px-2 py-0.5 rounded bg-[var(--accent-soft)] border border-[var(--accent)]/25 text-[11px]"
                >
                  {f.label || f.keyOrLabel}
                  {f.type ? ` (${f.type})` : ''}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {action.type === 'delete_library' && targetLib && (
        <p className="text-[11.5px] text-[var(--danger)]">
          This will permanently delete “{targetLib.name}” and its {(recordsByLibrary[targetLib.id] || []).length} record(s).
        </p>
      )}

      {action.type === 'delete_group' && (
        <p className="text-[11.5px] text-[var(--danger)]">
          Libraries currently in “{action.groupName}” will be moved back to “My Libraries”.
        </p>
      )}

      {action.type === 'create_automation' && (
        <div className="text-[11.5px] text-[var(--text-secondary)] space-y-0.5">
          <div>
            <strong>Scope:</strong> {action.scope} · <strong>Trigger:</strong> {action.trigger}
            {action.triggerValue ? ` ("${action.triggerValue}")` : ''}
          </div>
          <div>
            <strong>Conditions:</strong> {action.conditions.length} · <strong>Actions:</strong>{' '}
            {action.actions.map((a) => a.type).join(' → ')}
          </div>
        </div>
      )}

      {action.type === 'delete_automation' && (
        <p className="text-[11.5px] text-[var(--danger)]">
          Permanently removes this workflow automation / macro from Workspace Settings.
        </p>
      )}

      {action.type === 'create_workflow' && (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 space-y-1 text-[11.5px]">
          <div>
            <strong>Trigger:</strong> {formatTriggerSummary(action.triggerConfig)}
            {action.folder ? ` · Folder: ${action.folder}` : ''}
          </div>
          <div>
            <strong>Blocks ({countFlowBlocks(action.blocks)}):</strong>{' '}
            {action.blocks.map((b) => b.label || b.type).join(' → ') || 'Start only'}
          </div>
        </div>
      )}

      {action.type === 'update_workflow' && (
        <div className="text-[11.5px] text-[var(--text-secondary)] space-y-0.5">
          {action.patch.name && <div><strong>New name:</strong> {action.patch.name}</div>}
          {action.patch.triggerConfig && (
            <div><strong>Trigger:</strong> {formatTriggerSummary(action.patch.triggerConfig)}</div>
          )}
          {action.patch.blocks && (
            <div><strong>Blocks:</strong> {countFlowBlocks(action.patch.blocks)} block(s)</div>
          )}
        </div>
      )}

      {action.type === 'delete_workflow' && (
        <p className="text-[11.5px] text-[var(--danger)]">
          Permanently removes this visual FlowKit workflow from your workspace.
        </p>
      )}

      {action.error && (
        <div className="flex items-start gap-1.5 text-[11.5px] text-[var(--danger)]">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{action.error}</span>
        </div>
      )}

      {(action.status === 'pending' || action.status === 'error' || action.status === 'saving') && (
        <div className="flex flex-wrap items-center gap-2 pt-0.5 w-full">
          <button
            type="button"
            disabled={action.status === 'saving'}
            onClick={onConfirm}
            className={`h-8 sm:h-7 px-3 rounded-lg text-white text-[12px] sm:text-[11.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 whitespace-nowrap ${
              isDestructive
                ? 'bg-[var(--danger)] hover:opacity-90'
                : 'bg-[var(--accent)] hover:bg-[var(--accent-hover)]'
            }`}
          >
            {action.status === 'saving' ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin shrink-0" /> Applying…
              </>
            ) : isDestructive ? (
              <>
                <Trash2 className="w-3 h-3 shrink-0" /> Confirm &amp; Delete
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3 h-3 shrink-0" /> Confirm &amp; Save
              </>
            )}
          </button>
          <button
            type="button"
            disabled={action.status === 'saving'}
            onClick={onDismiss}
            className="h-8 sm:h-7 px-2.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] text-[12px] sm:text-[11.5px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 shrink-0 whitespace-nowrap"
          >
            <X className="w-3 h-3 shrink-0" /> Cancel
          </button>
        </div>
      )}

      {action.status === 'saved' &&
        (action.type === 'create' || action.type === 'update') &&
        action.savedLibraryId &&
        action.savedRecordId &&
        onJumpToRecord && (
          <div>
            <button
              type="button"
              onClick={() => onJumpToRecord(action.savedLibraryId!, action.savedRecordId!)}
              className="h-7 px-2.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--accent)] text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <ExternalLink className="w-3 h-3" /> Open record
            </button>
          </div>
        )}
    </div>
  );
}
