/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Check,
  Copy,
  KeyRound,
  Lock,
  Plus,
  Save,
  Star,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { InfoTooltip } from './InfoTooltip';
import {
  ChoiceDisplayAs,
  FIELD_PALETTE,
  FIELD_VALIDATION_OP_OPTIONS,
  FieldDef,
  FieldPaletteItem,
  FieldType,
  FieldValidationOp,
  FieldValidationRule,
  FieldValueRule,
  LIBRARY_COLORS,
  LayoutContainerStyle,
  LibraryDef,
  NumberValidationOp,
  RatingShape,
  ValueRuleAction,
  ViewMode,
  VisibilityOp,
  WorkflowStage,
  fieldStyleToCss,
  getStatusStages,
  isContainerLayoutType,
  isLayoutFieldType,
  slugifyKey,
  uid,
} from '../types/database';
import { hashLibraryPassword } from '../utils/security';
import { LIBRARY_ICON_OPTIONS, LibraryIcon } from './LibraryIcon';
import { VisualStyleEditor } from './VisualStyleEditor';
import { FORMULA_FUNCTION_GROUPS } from '../utils/safeFormula';
import { isDateLikeField } from '../utils/dateUtils';
import { IconTilePicker } from './IconTilePicker';

interface FieldDesignerModalProps {
  library: LibraryDef;
  allLibraries: LibraryDef[];
  customGroupNames?: string[];
  recordCount: number;
  onClose: () => void;
  onSaveLibrary: (updated: LibraryDef) => void;
  onDeleteLibrary: (libraryId: string) => void;
  onCopyLibrary?: (source: LibraryDef, options: { includeRecords: boolean }) => void;
}

const INPUT_SM =
  'w-full h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] transition-colors';

const COMPATIBLE_CONVERSIONS: Partial<Record<FieldType, FieldType[]>> = {
  text: ['textarea', 'email', 'tel', 'url', 'password', 'barcode', 'address', 'select', 'radio', 'list', 'status', 'color', 'integer', 'real', 'date', 'datetime', 'month', 'week', 'year', 'json'],
  textarea: ['text', 'address', 'json', 'email', 'url', 'list'],
  email: ['text', 'textarea', 'url'],
  tel: ['text', 'textarea', 'integer'],
  url: ['text', 'textarea', 'email'],
  password: ['text', 'textarea'],
  barcode: ['text', 'integer', 'url'],
  address: ['text', 'textarea', 'location'],
  location: ['text', 'address'],
  contact: ['text', 'textarea', 'json'],
  json: ['textarea', 'text'],
  integer: ['real', 'range', 'rating', 'duration', 'year', 'text', 'select', 'radio'],
  real: ['integer', 'range', 'rating', 'duration', 'text', 'select'],
  range: ['integer', 'real', 'rating', 'text'],
  rating: ['integer', 'real', 'range', 'select', 'radio'],
  duration: ['integer', 'real', 'time', 'text'],
  checkbox: ['select', 'radio', 'status', 'text', 'integer'],
  select: ['radio', 'status', 'multiselect', 'checkbox_group', 'list', 'text', 'textarea', 'checkbox'],
  radio: ['select', 'status', 'multiselect', 'checkbox_group', 'list', 'text', 'checkbox'],
  status: ['select', 'radio', 'multiselect', 'checkbox_group', 'list', 'text'],
  multiselect: ['checkbox_group', 'list', 'select', 'radio', 'textarea', 'text'],
  checkbox_group: ['multiselect', 'list', 'select', 'radio', 'textarea', 'text'],
  list: ['multiselect', 'checkbox_group', 'select', 'radio', 'textarea', 'text'],
  color: ['text', 'select'],
  date: ['datetime', 'month', 'week', 'year', 'time', 'text'],
  datetime: ['date', 'time', 'month', 'week', 'year', 'text'],
  time: ['datetime', 'date', 'duration', 'text'],
  month: ['date', 'datetime', 'week', 'year', 'text'],
  week: ['date', 'datetime', 'month', 'year', 'text'],
  year: ['integer', 'date', 'month', 'select', 'text'],
  file: ['camera', 'audio', 'video', 'signature', 'draw'],
  camera: ['file', 'draw', 'signature'],
  audio: ['file', 'video'],
  video: ['file', 'audio', 'camera'],
  signature: ['draw', 'camera', 'file'],
  draw: ['signature', 'camera', 'file'],
  layout_row: ['layout_column', 'layout_collapse', 'layout_accordion', 'layout_page'],
  layout_column: ['layout_row', 'layout_collapse', 'layout_accordion', 'layout_page'],
  layout_collapse: ['layout_accordion', 'layout_row', 'layout_column', 'layout_page'],
  layout_accordion: ['layout_collapse', 'layout_row', 'layout_column', 'layout_page'],
  layout_page: ['layout_collapse', 'layout_accordion', 'layout_row'],
};

function getFieldTypeLabel(type: FieldType): string {
  return FIELD_PALETTE.find((p) => p.type === type)?.label || type;
}

const PALETTE_CATEGORIES: FieldPaletteItem['category'][] = [
  'Basic',
  'Choice & Scale',
  'Date & Time',
  'Contact & Location',
  'Media & Files',
  'Links & Logic',
  'Layout & UI',
];

export function FieldDesignerModal({
  library,
  allLibraries,
  customGroupNames = [],
  recordCount,
  onClose,
  onSaveLibrary,
  onDeleteLibrary,
  onCopyLibrary,
}: FieldDesignerModalProps) {
  const [tab, setTab] = useState<'fields' | 'settings'>('fields');
  const [mobilePane, setMobilePane] = useState<'palette' | 'list' | 'inspector'>('list');
  const [draftLib, setDraftLib] = useState<LibraryDef>(() =>
    JSON.parse(JSON.stringify(library))
  );
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(
    library.fields[0]?.id || null
  );
  const [paletteSearch, setPaletteSearch] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const formulaTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const formulaCursorRef = useRef<{ start: number; end: number } | null>(null);

  // Raw text buffers for comma/newline editors so typing commas feels natural
  const [choicesText, setChoicesText] = useState('');
  const [mimeText, setMimeText] = useState('');
  const [extText, setExtText] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwNotice, setPwNotice] = useState<string | null>(null);

  const selectedField = draftLib.fields.find((f) => f.id === selectedFieldId) || null;

  useEffect(() => {
    setChoicesText((selectedField?.options?.choices || []).join('\n'));
    setMimeText((selectedField?.options?.allowedMimeTypes || []).join(', '));
    setExtText((selectedField?.options?.allowedExtensions || []).join(', '));
  }, [selectedFieldId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const updateField = (id: string, patch: Partial<FieldDef>) => {
    setDraftLib((prev) => ({
      ...prev,
      fields: prev.fields.map((f) => (f.id === id ? { ...f, ...patch } : f)),
    }));
  };

  const updateFieldOptions = (
    id: string,
    optPatch: Partial<NonNullable<FieldDef['options']>>
  ) => {
    setDraftLib((prev) => ({
      ...prev,
      fields: prev.fields.map((f) =>
        f.id === id ? { ...f, options: { ...(f.options || {}), ...optPatch } } : f
      ),
    }));
  };

  const [convertNotice, setConvertNotice] = useState<string | null>(null);
  const convertFieldType = (field: FieldDef, targetType: FieldType) => {
    if (draftLib.lockStructure || field.type === targetType) return;
    const paletteItem = FIELD_PALETTE.find((p) => p.type === targetType);
    const prevOpts = field.options || {};
    const nextOpts: NonNullable<FieldDef['options']> = {
      ...(paletteItem?.defaultOptions || {}),
      ...prevOpts,
    };
    // Preserve & adapt choice lists <-> status stages
    const choiceTypes = new Set<FieldType>(['select', 'radio', 'multiselect', 'checkbox_group', 'list']);
    if (targetType === 'status' && !prevOpts.statusStages?.length) {
      const seed = prevOpts.choices?.length
        ? prevOpts.choices
        : field.type === 'checkbox'
        ? [prevOpts.booleanOnLabel || 'Yes', prevOpts.booleanOffLabel || 'No']
        : ['To Do', 'In Progress', 'Done'];
      const stagePalette = ['#64748b', '#2563eb', '#d97706', '#16a34a', '#dc2626', '#7c3aed'];
      nextOpts.statusStages = seed.map((label, i) => ({
        label,
        color: stagePalette[i % stagePalette.length],
        category: i === 0 ? 'todo' : i === seed.length - 1 ? 'done' : 'in_progress',
      }));
    } else if (choiceTypes.has(targetType) && !prevOpts.choices?.length) {
      if (field.type === 'status' && prevOpts.statusStages?.length) {
        nextOpts.choices = prevOpts.statusStages.map((s) => s.label);
      } else if (field.type === 'checkbox') {
        nextOpts.choices = [prevOpts.booleanOnLabel || 'Yes', prevOpts.booleanOffLabel || 'No'];
      }
    }
    if (targetType === 'year') {
      nextOpts.min = prevOpts.min ?? 1900;
      nextOpts.max = prevOpts.max ?? 2100;
      nextOpts.enableNumberPickerTile = prevOpts.enableNumberPickerTile ?? true;
    }
    updateField(field.id, { type: targetType, options: nextOpts });
    setConvertNotice(`Converted "${field.label}" to ${getFieldTypeLabel(targetType)}.`);
    setTimeout(() => setConvertNotice(null), 2600);
  };

  const addFieldFromPalette = (item: FieldPaletteItem) => {
    if (draftLib.lockStructure) return;
    const existingKeys = new Set(draftLib.fields.map((f) => f.key));
    let baseKey = slugifyKey(item.label);
    let candidate = baseKey;
    let i = 2;
    while (existingKeys.has(candidate)) {
      candidate = `${baseKey}_${i++}`;
    }
    const isLayout = isLayoutFieldType(item.type);
    const newField: FieldDef = {
      id: uid('f'),
      key: candidate,
      label: item.label,
      type: item.type,
      section: item.defaultSection,
      width: item.defaultWidth,
      showInTable: !isLayout,
      showInCard: !isLayout,
      options: item.defaultOptions ? JSON.parse(JSON.stringify(item.defaultOptions)) : {},
    };
    setDraftLib((prev) => ({
      ...prev,
      fields: [...prev.fields, newField],
    }));
    setSelectedFieldId(newField.id);
    setMobilePane('inspector');
  };

  const moveField = (idx: number, delta: -1 | 1) => {
    if (draftLib.lockStructure) return;
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= draftLib.fields.length) return;
    setDraftLib((prev) => {
      const next = [...prev.fields];
      const [moved] = next.splice(idx, 1);
      next.splice(nextIdx, 0, moved);
      return { ...prev, fields: next };
    });
  };

  const duplicateField = (field: FieldDef) => {
    if (draftLib.lockStructure) return;
    const existingKeys = new Set(draftLib.fields.map((f) => f.key));
    let candidate = `${field.key}_copy`;
    let i = 2;
    while (existingKeys.has(candidate)) {
      candidate = `${field.key}_copy_${i++}`;
    }
    const clone: FieldDef = {
      ...JSON.parse(JSON.stringify(field)),
      id: uid('f'),
      key: candidate,
      label: `${field.label} (Copy)`,
      isTitle: false,
    };
    setDraftLib((prev) => ({ ...prev, fields: [...prev.fields, clone] }));
    setSelectedFieldId(clone.id);
  };

  const removeField = (id: string) => {
    if (draftLib.lockStructure) return;
    if (draftLib.fields.length <= 1) return;
    setDraftLib((prev) => {
      const next = prev.fields
        .filter((f) => f.id !== id)
        .map((f) => (f.parentId === id ? { ...f, parentId: undefined } : f));
      if (selectedFieldId === id) {
        setSelectedFieldId(next[0]?.id || null);
      }
      return { ...prev, fields: next };
    });
  };

  const setTitleField = (id: string) => {
    if (draftLib.lockStructure) return;
    setDraftLib((prev) => ({
      ...prev,
      fields: prev.fields.map((f) => ({ ...f, isTitle: f.id === id })),
    }));
  };

  const handleSave = () => {
    onSaveLibrary({
      ...draftLib,
      updatedAt: new Date().toISOString(),
    });
    onClose();
  };

  const otherLibraries = allLibraries.filter((l) => l.id !== draftLib.id);
  const filteredPalette = useMemo(() => {
    const q = paletteSearch.trim().toLowerCase();
    if (!q) return FIELD_PALETTE;
    return FIELD_PALETTE.filter(
      (p) =>
        p.label.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [paletteSearch]);

  const selectFields = draftLib.fields.filter((f) => f.type === 'select');
  const dateFields = draftLib.fields.filter((f) => isDateLikeField(f));
  const fieldById = useMemo(
    () => new Map(draftLib.fields.map((f) => [f.id, f])),
    [draftLib.fields]
  );

  const getFieldDepth = (f: FieldDef): number => {
    let depth = 0;
    let cur = f.parentId;
    const seen = new Set<string>([f.id]);
    while (cur && fieldById.has(cur) && !seen.has(cur) && depth < 12) {
      seen.add(cur);
      depth += 1;
      cur = fieldById.get(cur)?.parentId;
    }
    return depth;
  };

  const getValidParentContainers = (field: FieldDef): FieldDef[] => {
    const isDescendant = (candidateId: string): boolean => {
      let cur: string | undefined = candidateId;
      const seen = new Set<string>();
      while (cur && !seen.has(cur)) {
        if (cur === field.id) return true;
        seen.add(cur);
        cur = fieldById.get(cur)?.parentId;
      }
      return false;
    };
    return draftLib.fields.filter(
      (f) => f.id !== field.id && isContainerLayoutType(f.type) && !isDescendant(f.id)
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 sm:backdrop-blur-[1px] flex items-center justify-center p-1.5 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label={`Design ${draftLib.name}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[1180px] h-full max-h-[98%] sm:h-[94%] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Top bar */}
        <div className="px-3 sm:px-5 py-2.5 sm:py-3 border-b border-[var(--border-default)] flex flex-wrap items-center gap-2 sm:gap-3 shrink-0 bg-[var(--bg-surface)]">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0"
            style={{ backgroundColor: draftLib.color }}
          >
            <LibraryIcon name={draftLib.icon} className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1 sm:flex-initial">
            <h2 className="text-[14px] sm:text-[15px] font-bold text-[var(--text-primary)] truncate">
              Design: {draftLib.name}
            </h2>
            <p className="text-[11px] sm:text-[11.5px] text-[var(--text-muted)]">
              {draftLib.fields.length} fields · {recordCount} records
            </p>
          </div>

          <div className="ml-auto flex items-center gap-1.5 sm:gap-2 order-2 sm:order-3">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-2.5 sm:px-3 rounded-lg border border-[var(--border-default)] text-[12px] sm:text-[12.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="h-8 px-3 sm:px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12px] sm:text-[12.5px] font-semibold inline-flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save</span>
              <span className="hidden sm:inline">Design</span>
            </button>
          </div>

          <div className="w-full sm:w-auto sm:ml-4 flex items-center rounded-lg bg-[var(--bg-subtle)] p-0.5 order-3 sm:order-2">
            <button
              type="button"
              onClick={() => setTab('fields')}
              className={`flex-1 sm:flex-initial h-7 px-3 rounded-md text-[12px] sm:text-[12.5px] font-medium transition-colors ${
                tab === 'fields'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Fields &amp; Form
            </button>
            <button
              type="button"
              onClick={() => setTab('settings')}
              className={`flex-1 sm:flex-initial h-7 px-3 rounded-md text-[12px] sm:text-[12.5px] font-medium transition-colors ${
                tab === 'settings'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Library Settings
            </button>
          </div>
        </div>

        {/* Body */}
        {tab === 'fields' ? (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {draftLib.lockStructure && (
              <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/30 text-[12px] text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2 shrink-0">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  Library structure is locked. Adding, duplicating, reordering, or deleting fields is disabled.
                </span>
                <button
                  type="button"
                  onClick={() => setTab('settings')}
                  className="text-[11.5px] font-semibold underline shrink-0"
                >
                  Unlock in Settings
                </button>
              </div>
            )}
            <div className="flex-1 flex flex-col lg:grid lg:grid-cols-[260px_1fr_340px] lg:grid-rows-[minmax(0,1fr)] min-h-0 overflow-hidden">
            {/* Mobile pane switcher */}
            <div className="lg:hidden flex items-center gap-1 p-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] shrink-0">
              {(
                [
                  { id: 'palette', label: 'Add Field' },
                  { id: 'list', label: `Fields (${draftLib.fields.length})` },
                  { id: 'inspector', label: 'Options' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setMobilePane(p.id)}
                  className={`flex-1 h-7 rounded-md text-[12px] font-medium transition-colors ${
                    mobilePane === p.id
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* LEFT: Field Palette */}
            <div
              className={`${
                mobilePane === 'palette' ? 'flex' : 'hidden'
              } lg:flex flex-1 lg:flex-initial lg:h-full border-r border-[var(--border-subtle)] bg-[var(--bg-canvas)] flex-col min-h-0 overflow-hidden`}
            >
              <div className="p-3 border-b border-[var(--border-subtle)] shrink-0">
                <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)] mb-2">
                  Add Field
                </div>
                <input
                  type="search"
                  value={paletteSearch}
                  onChange={(e) => setPaletteSearch(e.target.value)}
                  placeholder="Filter field types..."
                  className={INPUT_SM}
                />
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto touch-pan-y p-3 pb-10 space-y-4">
                {PALETTE_CATEGORIES.map((cat) => {
                  const items = filteredPalette.filter((p) => p.category === cat);
                  if (items.length === 0) return null;
                  return (
                    <div key={cat}>
                      <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-faint)] px-1 mb-1.5">
                        {cat}
                      </div>
                      <div className="space-y-1">
                        {items.map((item) => (
                          <button
                            key={item.type}
                            type="button"
                            onClick={() => addFieldFromPalette(item)}
                            className="w-full px-2.5 py-2 rounded-lg text-left bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors group"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[12.5px] font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)]">
                                {item.label}
                              </span>
                              <Plus className="w-3.5 h-3.5 text-[var(--text-faint)] group-hover:text-[var(--accent)] shrink-0" />
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)] leading-snug mt-0.5 line-clamp-1">
                              {item.description}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* CENTER: Ordered Field List */}
            <div
              className={`${
                mobilePane === 'list' ? 'block' : 'hidden'
              } lg:block flex-1 lg:flex-initial lg:h-full bg-[var(--bg-canvas)]/50 overflow-y-auto touch-pan-y p-3 sm:p-4 pb-10 min-h-0`}
            >
              <div className="flex items-center justify-between mb-3 px-1">
                <span className="text-[12px] font-semibold text-[var(--text-secondary)]">
                  Fields order ({draftLib.fields.length})
                </span>
                <span className="text-[11.5px] text-[var(--text-faint)]">
                  Tap a field to edit
                </span>
              </div>
              <div className="space-y-1.5">
                {draftLib.fields.map((field, idx) => {
                  const selected = field.id === selectedFieldId;
                  const depth = getFieldDepth(field);
                  const isLayout = isLayoutFieldType(field.type);
                  const parentLabel = field.parentId ? fieldById.get(field.parentId)?.label : undefined;
                  return (
                    <div
                      key={field.id}
                      onClick={() => {
                        setSelectedFieldId(field.id);
                        setMobilePane('inspector');
                      }}
                      style={depth > 0 ? { marginLeft: Math.min(depth * 18, 180) } : undefined}
                      className={`px-3 py-2.5 rounded-xl border flex items-center gap-3 cursor-pointer transition-all ${
                        selected
                          ? 'bg-[var(--bg-surface)] border-[var(--accent)] ring-1 ring-[var(--accent)] shadow-xs'
                          : isLayout
                          ? 'bg-[var(--bg-subtle)]/70 border-dashed border-[var(--border-strong)] hover:border-[var(--accent)]'
                          : 'bg-[var(--bg-surface)] border-[var(--border-default)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex flex-col shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={(e) => {
                            e.stopPropagation();
                            moveField(idx, -1);
                          }}
                          className="p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-20"
                          title="Move up"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === draftLib.fields.length - 1}
                          onClick={(e) => {
                            e.stopPropagation();
                            moveField(idx, 1);
                          }}
                          className="p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-20"
                          title="Move down"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[13.5px] font-semibold text-[var(--text-primary)] truncate">
                            {field.label}
                          </span>
                          {isLayout && (
                            <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] shrink-0">
                              UI
                            </span>
                          )}
                          {field.isTitle && !isLayout && (
                            <span className="text-[10.5px] font-mono text-[var(--accent)]" title="Title field">
                              TITLE
                            </span>
                          )}
                          {field.required && !isLayout && (
                            <span className="text-[11px] font-semibold text-[var(--danger)]">*</span>
                          )}
                        </div>
                        <div className="text-[11.5px] text-[var(--text-muted)] font-mono truncate">
                          {field.type} · {parentLabel ? `in ${parentLabel}` : (field.section || 'Details')} · {field.key}
                        </div>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        {!isLayout && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setTitleField(field.id);
                            }}
                            className={`p-1.5 rounded-md transition-colors ${
                              field.isTitle
                                ? 'text-amber-500'
                                : 'text-[var(--text-faint)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                            }`}
                            title="Use as primary record title"
                          >
                            <Star className={`w-3.5 h-3.5 ${field.isTitle ? 'fill-amber-400' : ''}`} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            duplicateField(field);
                          }}
                          className="p-1.5 rounded-md text-[var(--text-faint)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                          title="Duplicate field"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={draftLib.fields.length <= 1}
                          onClick={(e) => {
                            e.stopPropagation();
                            removeField(field.id);
                          }}
                          className="p-1.5 rounded-md text-[var(--text-faint)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] disabled:opacity-20"
                          title="Delete field"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* RIGHT: Property Inspector */}
            <div
              className={`${
                mobilePane === 'inspector' ? 'block' : 'hidden'
              } lg:block flex-1 lg:flex-initial lg:h-full border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-y-auto touch-pan-y p-4 pb-10 space-y-5 min-h-0`}
            >
              {!selectedField ? (
                <p className="text-[13px] text-[var(--text-muted)]">Select a field to configure.</p>
              ) : (
                <>
                  <div className="pb-2.5 border-b border-[var(--border-subtle)] space-y-2">
                    <div>
                      <div className="text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--accent)]">
                        {selectedField.type}
                      </div>
                      <h3 className="text-[15px] font-bold text-[var(--text-primary)] truncate">
                        {selectedField.label}
                      </h3>
                    </div>
                    {!draftLib.lockStructure && (COMPATIBLE_CONVERSIONS[selectedField.type]?.length ?? 0) > 0 && (
                      <div className="flex items-center gap-1.5 pt-0.5">
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[var(--text-muted)] shrink-0">
                          <ArrowLeftRight className="w-3 h-3" /> Convert to:
                        </span>
                        <select
                          value=""
                          onChange={(e) => {
                            const nextType = e.target.value as FieldType;
                            if (nextType) convertFieldType(selectedField, nextType);
                          }}
                          className="flex-1 min-w-0 h-7 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[11.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] cursor-pointer"
                          title="Convert this field to another compatible type while keeping its label, key, and compatible options"
                        >
                          <option value="">Choose compatible type…</option>
                          {(COMPATIBLE_CONVERSIONS[selectedField.type] || []).map((t) => (
                            <option key={t} value={t}>
                              {getFieldTypeLabel(t)} ({t})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    {convertNotice && (
                      <div className="text-[11px] font-medium text-[var(--success)]">
                        {convertNotice}
                      </div>
                    )}
                  </div>

                  {/* General */}
                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11.5px] font-medium text-[var(--text-secondary)] mb-1">
                        Field label
                      </label>
                      <input
                        type="text"
                        value={selectedField.label}
                        onChange={(e) => updateField(selectedField.id, { label: e.target.value })}
                        className={INPUT_SM}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11.5px] font-medium text-[var(--text-secondary)] mb-1">
                          Section
                        </label>
                        <input
                          type="text"
                          value={selectedField.section || ''}
                          onChange={(e) => updateField(selectedField.id, { section: e.target.value })}
                          placeholder="Details"
                          className={INPUT_SM}
                        />
                      </div>
                      <div>
                        <label className="block text-[11.5px] font-medium text-[var(--text-secondary)] mb-1">
                          Form width
                        </label>
                        <select
                          value={selectedField.width || 'half'}
                          onChange={(e) =>
                            updateField(selectedField.id, {
                              width: e.target.value as 'half' | 'full',
                            })
                          }
                          className={INPUT_SM}
                        >
                          <option value="half">Half (1 col)</option>
                          <option value="full">Full (2 cols)</option>
                        </select>
                      </div>
                    </div>
                    {(() => {
                      const validParents = getValidParentContainers(selectedField);
                      if (validParents.length === 0) return null;
                      return (
                        <div>
                          <label className="block text-[11.5px] font-medium text-[var(--text-secondary)] mb-1">
                            Inside layout container
                          </label>
                          <select
                            value={selectedField.parentId || ''}
                            onChange={(e) =>
                              updateField(selectedField.id, {
                                parentId: e.target.value || undefined,
                              })
                            }
                            className={INPUT_SM}
                          >
                            <option value="">None (top-level section)</option>
                            {validParents.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.label} ({p.type.replace('layout_', '')})
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })()}
                    {!isLayoutFieldType(selectedField.type) && (
                      <>
                        <div>
                          <label className="flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--text-secondary)] mb-1">
                            Placeholder / hint
                            <InfoTooltip text="Faded example text shown inside the input before anything is typed." />
                          </label>
                          <input
                            type="text"
                            value={selectedField.options?.placeholder || ''}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, { placeholder: e.target.value })
                            }
                            placeholder="Text shown inside empty field..."
                            className={INPUT_SM}
                          />
                        </div>
                        <div>
                          <label className="flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--text-secondary)] mb-1">
                            Help text
                            <InfoTooltip text="Short guidance displayed permanently beneath the field in forms." />
                          </label>
                          <input
                            type="text"
                            value={selectedField.helpText || ''}
                            onChange={(e) => updateField(selectedField.id, { helpText: e.target.value })}
                            placeholder="Optional guidance shown under the input"
                            className={INPUT_SM}
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-[12px] text-[var(--text-secondary)] pt-1">
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(selectedField.required)}
                              onChange={(e) => updateField(selectedField.id, { required: e.target.checked })}
                              className="accent-[var(--accent)]"
                            />
                            <span>Required</span>
                            <InfoTooltip text="Prevents saving a record when this field is left empty." />
                          </label>
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(selectedField.readonly)}
                              onChange={(e) => updateField(selectedField.id, { readonly: e.target.checked })}
                              className="accent-[var(--accent)]"
                            />
                            <span>Read-only</span>
                            <InfoTooltip text="Shows the value in forms and views but prevents editing." />
                          </label>
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selectedField.showInTable !== false}
                              onChange={(e) =>
                                updateField(selectedField.id, { showInTable: e.target.checked })
                              }
                              className="accent-[var(--accent)]"
                            />
                            <span>Show in Table</span>
                            <InfoTooltip text="Displays this field as a default column in Table view." />
                          </label>
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selectedField.showInCard !== false}
                              onChange={(e) =>
                                updateField(selectedField.id, { showInCard: e.target.checked })
                              }
                              className="accent-[var(--accent)]"
                            />
                            <span>Show in Card</span>
                            <InfoTooltip text="Displays this field inside Card/Gallery and Kanban cards." />
                          </label>
                          <label className="flex items-center gap-2 cursor-pointer col-span-2">
                            <input
                              type="checkbox"
                              checked={Boolean(selectedField.hiddenInForm)}
                              onChange={(e) =>
                                updateField(selectedField.id, { hiddenInForm: e.target.checked })
                              }
                              className="accent-[var(--accent)]"
                            />
                            <span>Hide in Entry Form</span>
                            <InfoTooltip text="Hides this field when creating or editing records in the form drawer (values remain visible in Table/Card/SQL/Automations)." />
                          </label>
                          <label className="flex items-center gap-2 cursor-pointer col-span-2 pt-1 border-t border-[var(--border-subtle)]">
                            <input
                              type="checkbox"
                              checked={Boolean(selectedField.options?.directEdit)}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, { directEdit: e.target.checked })
                              }
                              className="accent-[var(--accent)]"
                            />
                            <span>Direct edit in table &amp; card views (click to edit inline)</span>
                            <InfoTooltip text="Lets you toggle, cycle, or edit this field directly from Table, Board, or Card views without opening the full record form." />
                          </label>
                        </div>
                      </>
                    )}
                  </div>

                  {/* UI / LAYOUT CONTAINER OPTIONS */}
                  {isLayoutFieldType(selectedField.type) && (() => {
                    const ls = selectedField.options?.layoutStyle || {};
                    const patchStyle = (patch: Partial<LayoutContainerStyle>) => {
                      updateFieldOptions(selectedField.id, {
                        layoutStyle: { ...ls, ...patch },
                      });
                    };
                    return (
                      <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
                        <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                          Layout &amp; Container Styling
                        </div>

                        {selectedField.type === 'layout_row' && (
                          <div>
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                              Columns per row (on wider screens)
                            </label>
                            <select
                              value={selectedField.options?.layoutColumns ?? 2}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, {
                                  layoutColumns: Number(e.target.value),
                                })
                              }
                              className={INPUT_SM}
                            >
                              <option value={1}>1 column</option>
                              <option value={2}>2 columns</option>
                              <option value={3}>3 columns</option>
                              <option value={4}>4 columns</option>
                            </select>
                          </div>
                        )}

                        {selectedField.type === 'layout_page' && (
                          <div>
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                              Page / tab title
                            </label>
                            <input
                              type="text"
                              value={selectedField.options?.pageTitle || ''}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, {
                                  pageTitle: e.target.value,
                                })
                              }
                              placeholder={selectedField.label}
                              className={INPUT_SM}
                            />
                          </div>
                        )}

                        {selectedField.type === 'layout_collapse' && (
                          <label className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(selectedField.options?.defaultCollapsed)}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, {
                                  defaultCollapsed: e.target.checked,
                                })
                              }
                              className="accent-[var(--accent)]"
                            />
                            Collapsed by default when opening form
                          </label>
                        )}

                        {selectedField.type === 'layout_accordion' && (
                          <div className="space-y-2">
                            <div>
                              <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                                Accordion title
                              </label>
                              <input
                                type="text"
                                value={selectedField.options?.accordionTitle || ''}
                                onChange={(e) =>
                                  updateFieldOptions(selectedField.id, {
                                    accordionTitle: e.target.value,
                                  })
                                }
                                placeholder={selectedField.label}
                                className={INPUT_SM}
                              />
                            </div>
                            <label className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(selectedField.options?.defaultCollapsed)}
                                onChange={(e) =>
                                  updateFieldOptions(selectedField.id, {
                                    defaultCollapsed: e.target.checked,
                                  })
                                }
                                className="accent-[var(--accent)]"
                              />
                              Start collapsed (opening one accordion closes siblings)
                            </label>
                          </div>
                        )}

                        {selectedField.type === 'layout_wizard' && (
                          <div>
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                              Wizard step title
                            </label>
                            <input
                              type="text"
                              value={selectedField.options?.wizardStepTitle || ''}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, {
                                  wizardStepTitle: e.target.value,
                                })
                              }
                              placeholder={selectedField.label}
                              className={INPUT_SM}
                            />
                          </div>
                        )}

                        {selectedField.type === 'layout_fork' && (
                          <div className="space-y-2">
                            <div className="text-[11px] text-[var(--text-muted)]">
                              Show fields inside this branch only when the condition matches:
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <select
                                value={selectedField.options?.forkFieldKey || ''}
                                onChange={(e) =>
                                  updateFieldOptions(selectedField.id, {
                                    forkFieldKey: e.target.value,
                                  })
                                }
                                className={INPUT_SM}
                              >
                                <option value="">Trigger field...</option>
                                {draftLib.fields
                                  .filter((f) => f.id !== selectedField.id && !isLayoutFieldType(f.type))
                                  .map((f) => (
                                    <option key={f.id} value={f.key}>
                                      {f.label}
                                    </option>
                                  ))}
                              </select>
                              <select
                                value={selectedField.options?.forkOp || 'eq'}
                                onChange={(e) =>
                                  updateFieldOptions(selectedField.id, {
                                    forkOp: e.target.value as
                                      | 'eq'
                                      | 'neq'
                                      | 'contains'
                                      | 'not_contains'
                                      | 'is_not_empty'
                                      | 'is_empty',
                                  })
                                }
                                className={INPUT_SM}
                              >
                                <option value="eq">equals</option>
                                <option value="neq">does not equal</option>
                                <option value="contains">contains</option>
                                <option value="not_contains">does not contain</option>
                                <option value="is_not_empty">is not empty</option>
                                <option value="is_empty">is empty</option>
                              </select>
                            </div>
                            {!['is_not_empty', 'is_empty'].includes(
                              selectedField.options?.forkOp || 'eq'
                            ) && (
                              <input
                                type="text"
                                value={selectedField.options?.forkValue || ''}
                                onChange={(e) =>
                                  updateFieldOptions(selectedField.id, {
                                    forkValue: e.target.value,
                                  })
                                }
                                placeholder="Match value..."
                                className={INPUT_SM}
                              />
                            )}
                          </div>
                        )}

                        {selectedField.type === 'layout_spacer' && (
                          <div className="space-y-2.5">
                            <div>
                              <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                                Spacer height (px)
                              </label>
                              <input
                                type="number"
                                min={4}
                                max={240}
                                value={selectedField.options?.spacerHeight ?? 24}
                                onChange={(e) =>
                                  updateFieldOptions(selectedField.id, {
                                    spacerHeight: Math.max(4, Number(e.target.value) || 24),
                                  })
                                }
                                className={`${INPUT_SM} font-mono`}
                              />
                            </div>
                            <label className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={selectedField.options?.showDivider !== false}
                                onChange={(e) =>
                                  updateFieldOptions(selectedField.id, {
                                    showDivider: e.target.checked,
                                  })
                                }
                                className="accent-[var(--accent)]"
                              />
                              Show horizontal divider line
                            </label>
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                              Background color
                            </label>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="color"
                                value={ls.bgColor || '#f8fafc'}
                                onChange={(e) => patchStyle({ bgColor: e.target.value })}
                                className="w-7 h-7 p-0 border border-[var(--border-default)] rounded cursor-pointer shrink-0"
                              />
                              <input
                                type="text"
                                value={ls.bgColor || ''}
                                onChange={(e) => patchStyle({ bgColor: e.target.value || undefined })}
                                placeholder="Auto"
                                className={`${INPUT_SM} font-mono text-[11px]`}
                              />
                            </div>
                          </div>
                          <div>
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                              Border color
                            </label>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="color"
                                value={ls.borderColor || '#cbd5e1'}
                                onChange={(e) => patchStyle({ borderColor: e.target.value })}
                                className="w-7 h-7 p-0 border border-[var(--border-default)] rounded cursor-pointer shrink-0"
                              />
                              <input
                                type="text"
                                value={ls.borderColor || ''}
                                onChange={(e) => patchStyle({ borderColor: e.target.value || undefined })}
                                placeholder="Auto"
                                className={`${INPUT_SM} font-mono text-[11px]`}
                              />
                            </div>
                          </div>
                          <div>
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                              Text / label color
                            </label>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="color"
                                value={ls.textColor || '#1e293b'}
                                onChange={(e) => patchStyle({ textColor: e.target.value })}
                                className="w-7 h-7 p-0 border border-[var(--border-default)] rounded cursor-pointer shrink-0"
                              />
                              <input
                                type="text"
                                value={ls.textColor || ''}
                                onChange={(e) => patchStyle({ textColor: e.target.value || undefined })}
                                placeholder="Auto"
                                className={`${INPUT_SM} font-mono text-[11px]`}
                              />
                            </div>
                          </div>
                          <div>
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                              Border width
                            </label>
                            <input
                              type="text"
                              value={ls.borderWidth || ''}
                              onChange={(e) => patchStyle({ borderWidth: e.target.value || undefined })}
                              placeholder="1px"
                              className={`${INPUT_SM} font-mono`}
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                              Border radius
                            </label>
                            <input
                              type="text"
                              value={ls.borderRadius || ''}
                              onChange={(e) => patchStyle({ borderRadius: e.target.value || undefined })}
                              placeholder="10px"
                              className={`${INPUT_SM} font-mono`}
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                              Padding
                            </label>
                            <input
                              type="text"
                              value={ls.padding || ''}
                              onChange={(e) => patchStyle({ padding: e.target.value || undefined })}
                              placeholder="12px"
                              className={`${INPUT_SM} font-mono`}
                            />
                          </div>
                          {selectedField.type !== 'layout_spacer' && (
                            <>
                              <div>
                                <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                                  Inner gap
                                </label>
                                <input
                                  type="text"
                                  value={ls.gap || ''}
                                  onChange={(e) => patchStyle({ gap: e.target.value || undefined })}
                                  placeholder="12px"
                                  className={`${INPUT_SM} font-mono`}
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                                  Align items
                                </label>
                                <select
                                  value={ls.align || 'stretch'}
                                  onChange={(e) =>
                                    patchStyle({
                                      align: e.target.value as LayoutContainerStyle['align'],
                                    })
                                  }
                                  className={INPUT_SM}
                                >
                                  <option value="stretch">Stretch</option>
                                  <option value="start">Start</option>
                                  <option value="center">Center</option>
                                  <option value="end">End</option>
                                </select>
                              </div>
                            </>
                          )}
                        </div>

                        {selectedField.type === 'layout_text' && (
                          <div className="space-y-2.5">
                            <div>
                              <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                                Text style
                              </label>
                              <select
                                value={selectedField.options?.freeTextTag || 'p'}
                                onChange={(e) =>
                                  updateFieldOptions(selectedField.id, {
                                    freeTextTag: e.target.value as 'p' | 'h2' | 'h3' | 'callout',
                                  })
                                }
                                className={INPUT_SM}
                              >
                                <option value="p">Paragraph / note</option>
                                <option value="h2">Large heading</option>
                                <option value="h3">Section subheading</option>
                                <option value="callout">Callout box</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                                Free text content
                              </label>
                              <textarea
                                rows={4}
                                value={selectedField.options?.freeTextContent || ''}
                                onChange={(e) =>
                                  updateFieldOptions(selectedField.id, {
                                    freeTextContent: e.target.value,
                                  })
                                }
                                placeholder="Write heading, instructions, or notes to display in the form..."
                                className="w-full p-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                              />
                            </div>
                          </div>
                        )}

                        <VisualStyleEditor
                          title="Styling"
                          subtitle="Applies to this layout element relative to the form."
                          value={selectedField.options?.fieldStyle}
                          showPlaceholderColor={false}
                          onChange={(next) =>
                            updateFieldOptions(selectedField.id, { fieldStyle: next })
                          }
                        />
                      </div>
                    );
                  })()}

                  {/* RANGE OPTIONS */}
                  {selectedField.type === 'range' && (
                    <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                        Range Slider Settings
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">Min</label>
                          <input
                            type="number"
                            value={selectedField.options?.min ?? 0}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                min: Number(e.target.value),
                              })
                            }
                            className={`${INPUT_SM} font-mono`}
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">Max</label>
                          <input
                            type="number"
                            value={selectedField.options?.max ?? 100}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                max: Number(e.target.value),
                              })
                            }
                            className={`${INPUT_SM} font-mono`}
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">Step</label>
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            value={selectedField.options?.step ?? 1}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                step: Number(e.target.value),
                              })
                            }
                            className={`${INPUT_SM} font-mono`}
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                          Unit suffix (e.g. %, °C, km)
                        </label>
                        <input
                          type="text"
                          value={selectedField.options?.unit || ''}
                          onChange={(e) =>
                            updateFieldOptions(selectedField.id, { unit: e.target.value })
                          }
                          placeholder="%"
                          className={INPUT_SM}
                        />
                      </div>
                      <div className="flex flex-col gap-2 text-[12px] text-[var(--text-secondary)]">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedField.options?.showValue !== false}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, { showValue: e.target.checked })
                            }
                            className="accent-[var(--accent)]"
                          />
                          Show live value label
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedField.options?.showNumberInput !== false}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                showNumberInput: e.target.checked,
                              })
                            }
                            className="accent-[var(--accent)]"
                          />
                          Show paired number input
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedField.options?.enableCalculatorTile !== false}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                enableCalculatorTile: e.target.checked,
                              })
                            }
                            className="accent-[var(--accent)]"
                          />
                          Show optional calculator tile
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedField.options?.enableNumberPickerTile !== false}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                enableNumberPickerTile: e.target.checked,
                              })
                            }
                            className="accent-[var(--accent)]"
                          />
                          Show number picker tile
                        </label>
                      </div>
                    </div>
                  )}

                  {/* CHOICE, RADIO, CHECKBOX GROUP, MULTISELECT & LIST */}
                  {(selectedField.type === 'select' ||
                    selectedField.type === 'radio' ||
                    selectedField.type === 'checkbox_group' ||
                    selectedField.type === 'multiselect' ||
                    selectedField.type === 'list') && (
                    <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                        {selectedField.type === 'list' ? 'List Items & Display' : 'Choices & Display'}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                            Show as
                          </label>
                          <select
                            value={selectedField.options?.choiceDisplayAs || 'default'}
                            onChange={(e) => {
                              const val = e.target.value as ChoiceDisplayAs;
                              updateFieldOptions(selectedField.id, {
                                choiceDisplayAs: val,
                                ...(selectedField.type === 'select'
                                  ? { displayMode: val === 'radio' ? 'radio' : 'dropdown' }
                                  : {}),
                              });
                            }}
                            className={INPUT_SM}
                          >
                            <option value="default">Default</option>
                            {selectedField.type === 'select' && (
                              <>
                                <option value="select">Dropdown selector</option>
                                <option value="combobox">Combobox (searchable / custom)</option>
                              </>
                            )}
                            <option value="radio">Radio buttons</option>
                            <option value="checkbox">Checkboxes</option>
                            <option value="switch">Switches / toggles</option>
                            <option value="pills">Styled pills / chips</option>
                            <option value="list">List items</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                            Item direction
                          </label>
                          <select
                            value={
                              selectedField.options?.choiceDirection ||
                              (selectedField.options?.choiceLayout === 'horizontal'
                                ? 'start_to_end'
                                : 'top_to_bottom')
                            }
                            onChange={(e) => {
                              const dir = e.target.value as
                                | 'start_to_end'
                                | 'top_to_bottom'
                                | 'end_to_start'
                                | 'bottom_to_top';
                              updateFieldOptions(selectedField.id, {
                                choiceDirection: dir,
                                choiceLayout:
                                  dir === 'start_to_end' || dir === 'end_to_start'
                                    ? 'horizontal'
                                    : 'vertical',
                              });
                            }}
                            className={INPUT_SM}
                          >
                            <option value="top_to_bottom">Top to Bottom</option>
                            <option value="start_to_end">Start to End</option>
                            <option value="bottom_to_top">Bottom to Top</option>
                            <option value="end_to_start">End to Start</option>
                          </select>
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                          {selectedField.type === 'list'
                            ? 'Optional quick-add suggestions (one per line)'
                            : 'One option per line'}
                        </label>
                        <textarea
                          rows={5}
                          value={choicesText}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setChoicesText(raw);
                            const list = raw
                              .split('\n')
                              .map((s) => s.trim())
                              .filter(Boolean);
                            updateFieldOptions(selectedField.id, { choices: list });
                          }}
                          placeholder={selectedField.type === 'list' ? 'Item 1\nItem 2\nItem 3' : 'Open\nIn Progress\nDone'}
                          className="w-full p-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] font-mono"
                        />
                      </div>

                      {/* Optional Default Choice(s) */}
                      {(selectedField.options?.choices || []).length > 0 && (
                        <div className="space-y-1.5">
                          <label className="block text-[11px] text-[var(--text-muted)]">
                            {['multiselect', 'checkbox_group', 'list'].includes(selectedField.type)
                              ? 'Optional default option(s) for new records'
                              : 'Optional default option for new records'}
                          </label>
                          {['multiselect', 'checkbox_group', 'list'].includes(selectedField.type) ? (
                            <div className="flex flex-wrap gap-1.5">
                              {(selectedField.options?.choices || []).map((opt) => {
                                const current = selectedField.options?.defaultChoices || [];
                                const active = current.includes(opt);
                                return (
                                  <button
                                    key={`def-${opt}`}
                                    type="button"
                                    onClick={() => {
                                      const next = active
                                        ? current.filter((x) => x !== opt)
                                        : [...current, opt];
                                      updateFieldOptions(selectedField.id, { defaultChoices: next });
                                    }}
                                    className={`px-2 py-1 rounded-md border text-[11.5px] font-medium cursor-pointer transition-colors ${
                                      active
                                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                        : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                                    }`}
                                  >
                                    {selectedField.options?.choiceIcons?.[opt] ? `${selectedField.options.choiceIcons[opt]} ` : ''}
                                    {opt}
                                  </button>
                                );
                              })}
                            </div>
                          ) : (
                            <select
                              value={selectedField.options?.defaultChoice || ''}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, {
                                  defaultChoice: e.target.value || undefined,
                                })
                              }
                              className={INPUT_SM}
                            >
                              <option value="">No default (empty)</option>
                              {(selectedField.options?.choices || []).map((opt) => (
                                <option key={`def-${opt}`} value={opt}>
                                  {selectedField.options?.choiceIcons?.[opt] ? `${selectedField.options.choiceIcons[opt]} ` : ''}
                                  {opt}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      )}

                      <label className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={
                            selectedField.type === 'list'
                              ? selectedField.options?.allowCreateOption !== false
                              : Boolean(selectedField.options?.allowCreateOption)
                          }
                          onChange={(e) =>
                            updateFieldOptions(selectedField.id, {
                              allowCreateOption: e.target.checked,
                            })
                          }
                          className="accent-[var(--accent)]"
                        />
                        <span>Allow creating new items while entering data</span>
                        <InfoTooltip text="When enabled, users can type and add new options right inside the record form; newly created options are saved to this field for reuse." />
                      </label>

                      {/* Per-option icon & styling */}
                      {(selectedField.options?.choices || []).length > 0 && (
                        <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                          <div className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                            Per-Item Icon &amp; Styling
                          </div>
                          <div className="space-y-2 max-h-[290px] overflow-y-auto pr-0.5">
                            {(selectedField.options?.choices || []).map((opt) => {
                              const itemStyle = selectedField.options?.choiceItemStyles?.[opt] || {};
                              const itemIcon = selectedField.options?.choiceIcons?.[opt] || '';
                              return (
                                <details
                                  key={opt}
                                  className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)]/50 px-2.5 py-2"
                                >
                                  <summary className="cursor-pointer text-[12px] font-medium text-[var(--text-primary)] flex items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-2 truncate">
                                      {itemIcon ? (
                                        <span className="text-[14px] leading-none shrink-0">{itemIcon}</span>
                                      ) : (
                                        <span
                                          className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/10"
                                          style={{
                                            backgroundColor:
                                              itemStyle.bgColor ||
                                              selectedField.options?.choiceColors?.[opt] ||
                                              '#94a3b8',
                                          }}
                                        />
                                      )}
                                      <span className="truncate">{opt}</span>
                                    </span>
                                    <span className="text-[10.5px] text-[var(--text-muted)]">Icon &amp; Style</span>
                                  </summary>
                                  <div className="pt-2.5 space-y-2">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[11px] text-[var(--text-muted)]">Option icon</span>
                                      <div className="flex items-center gap-1.5">
                                        {itemIcon && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              const next = { ...(selectedField.options?.choiceIcons || {}) };
                                              delete next[opt];
                                              updateFieldOptions(selectedField.id, { choiceIcons: next });
                                            }}
                                            className="h-7 px-2 rounded-md border border-[var(--border-default)] text-[11px] text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                                          >
                                            Clear ({itemIcon})
                                          </button>
                                        )}
                                        <IconTilePicker
                                          size="sm"
                                          title={`Pick icon for "${opt}"`}
                                          onPick={(glyph) =>
                                            updateFieldOptions(selectedField.id, {
                                              choiceIcons: {
                                                ...(selectedField.options?.choiceIcons || {}),
                                                [opt]: glyph,
                                              },
                                            })
                                          }
                                        />
                                      </div>
                                    </div>
                                    <VisualStyleEditor
                                      title=""
                                      compact
                                      showDimensions={false}
                                      showPlaceholderColor={false}
                                      value={itemStyle}
                                      onChange={(nextStyle) =>
                                        updateFieldOptions(selectedField.id, {
                                          choiceItemStyles: {
                                            ...(selectedField.options?.choiceItemStyles || {}),
                                            [opt]: nextStyle,
                                          },
                                        })
                                      }
                                    />
                                  </div>
                                </details>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* DRAWING CANVAS OPTIONS */}
                  {selectedField.type === 'draw' && (
                    <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                        Drawing Canvas Settings
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                            Default background
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="color"
                              value={selectedField.options?.drawBgColor || '#ffffff'}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, { drawBgColor: e.target.value })
                              }
                              className="w-7 h-7 p-0 border border-[var(--border-default)] rounded cursor-pointer shrink-0"
                            />
                            <input
                              type="text"
                              value={selectedField.options?.drawBgColor || '#ffffff'}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, { drawBgColor: e.target.value })
                              }
                              className={`${INPUT_SM} font-mono text-[11px]`}
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                            Canvas height (px)
                          </label>
                          <input
                            type="number"
                            min={180}
                            max={600}
                            value={selectedField.options?.drawHeight ?? 280}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                drawHeight: Math.max(180, Math.min(600, Number(e.target.value) || 280)),
                              })
                            }
                            className={`${INPUT_SM} font-mono`}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* FILE / MEDIA MIME OPTIONS */}
                  {['file', 'camera', 'audio', 'video', 'signature', 'draw'].includes(selectedField.type) && (
                    <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                        MIME Types & Upload Rules
                      </div>
                      {['camera', 'image', 'file', 'draw'].includes(selectedField.type) && (
                        <label className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedField.options?.isGalleryPlaceholder)}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                isGalleryPlaceholder: e.target.checked,
                              })
                            }
                            className="accent-[var(--accent)]"
                          />
                          <span>Use as Gallery View placeholder image</span>
                        </label>
                      )}
                      {['signature', 'draw'].includes(selectedField.type) && (
                        <label className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedField.options?.enableFullscreenCanvasTile)}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                enableFullscreenCanvasTile: e.target.checked,
                              })
                            }
                            className="accent-[var(--accent)]"
                          />
                          <span>Enable full-screen drawing/signature tile</span>
                        </label>
                      )}
                      <div>
                        <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                          Allowed MIME types (comma-separated)
                        </label>
                        <input
                          type="text"
                          value={mimeText}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setMimeText(raw);
                            const list = raw
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean);
                            updateFieldOptions(selectedField.id, { allowedMimeTypes: list });
                          }}
                          placeholder="application/pdf, image/*"
                          className={`${INPUT_SM} font-mono`}
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                          Allowed extensions (comma-separated)
                        </label>
                        <input
                          type="text"
                          value={extText}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setExtText(raw);
                            const list = raw
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean);
                            updateFieldOptions(selectedField.id, { allowedExtensions: list });
                          }}
                          placeholder=".pdf, .png, .jpg"
                          className={`${INPUT_SM} font-mono`}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] mb-1">
                            Max size (MB)
                            <InfoTooltip text="Enforced immediately when choosing a file, taking a photo/drawing, or recording audio/video. Files larger than this limit are rejected." />
                          </label>
                          <input
                            type="number"
                            min="0.1"
                            step="any"
                            value={selectedField.options?.maxFileSizeMb ?? 25}
                            onChange={(e) => {
                              const parsed = Number(e.target.value);
                              updateFieldOptions(selectedField.id, {
                                maxFileSizeMb: Number.isFinite(parsed) && parsed > 0 ? parsed : 1,
                              });
                            }}
                            className={`${INPUT_SM} font-mono`}
                          />
                        </div>
                        <div>
                          <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] mb-1">
                            Storage mode
                            <InfoTooltip text="Files are always saved locally as raw binary Blobs in IndexedDB (no base64 bloat) and synced to your Google Drive 'Fieldbase Files' folder on manual Sync." />
                          </label>
                          <select
                            value={selectedField.options?.storageMode || 'managed'}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                storageMode: e.target.value as 'managed' | 'blob',
                              })
                            }
                            className={INPUT_SM}
                          >
                            <option value="managed">Managed file (IndexedDB Blob)</option>
                            <option value="blob">SQLite BLOB (IndexedDB Blob in browser)</option>
                          </select>
                        </div>
                      </div>
                      {selectedField.type === 'file' && (
                        <label className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedField.options?.multiple)}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, { multiple: e.target.checked })
                            }
                            className="accent-[var(--accent)]"
                          />
                          Allow multiple files
                        </label>
                      )}
                      {selectedField.type === 'video' && (
                        <div>
                          <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] mb-1">
                            Default camera
                            <InfoTooltip text="Choose whether video recording opens the device default camera, front-facing (selfie) camera, or rear-facing camera by default. Users can also switch cameras during data entry." />
                          </label>
                          <select
                            value={selectedField.options?.videoFacingMode || 'default'}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                videoFacingMode: e.target.value as 'default' | 'environment' | 'user',
                              })
                            }
                            className={INPUT_SM}
                          >
                            <option value="default">Default (Browser automatic)</option>
                            <option value="user">Front-facing (Selfie)</option>
                            <option value="environment">Rear-facing (Back)</option>
                          </select>
                        </div>
                      )}
                    </div>
                  )}

                  {/* NUMBER FORMAT & AUTOMATION */}
                  {(selectedField.type === 'integer' || selectedField.type === 'real') && (
                    <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                        Number Settings
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={selectedField.options?.displayFormat || 'plain'}
                          onChange={(e) =>
                            updateFieldOptions(selectedField.id, {
                              displayFormat: e.target.value as 'plain' | 'currency' | 'percent',
                            })
                          }
                          className={INPUT_SM}
                        >
                          <option value="plain">Plain number</option>
                          <option value="currency">Currency</option>
                          <option value="percent">Percent</option>
                        </select>
                        {selectedField.options?.displayFormat === 'currency' ? (
                          <input
                            type="text"
                            value={selectedField.options?.currencySymbol || '$'}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                currencySymbol: e.target.value,
                              })
                            }
                            placeholder="$"
                            className={`${INPUT_SM} font-mono`}
                          />
                        ) : (
                          <input
                            type="number"
                            min="0.001"
                            step="any"
                            value={selectedField.options?.step ?? (selectedField.type === 'integer' ? 1 : 0.01)}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                step: Number(e.target.value),
                              })
                            }
                            placeholder="Step"
                            title="Step increment"
                            className={`${INPUT_SM} font-mono`}
                          />
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                            Decimal places
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={10}
                            step={1}
                            value={
                              selectedField.options?.decimalPlaces !== undefined
                                ? selectedField.options.decimalPlaces
                                : ''
                            }
                            onChange={(e) => {
                              const raw = e.target.value;
                              updateFieldOptions(selectedField.id, {
                                decimalPlaces:
                                  raw === ''
                                    ? undefined
                                    : Math.max(0, Math.min(10, Math.floor(Number(raw)))),
                              });
                            }}
                            placeholder="Auto"
                            className={`${INPUT_SM} font-mono`}
                          />
                        </div>
                        <div className="flex items-end pb-1">
                          <label className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selectedField.options?.thousandsSeparator !== false}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, {
                                  thousandsSeparator: e.target.checked,
                                })
                              }
                              className="accent-[var(--accent)]"
                            />
                            <span>Thousands sep. (1,000)</span>
                          </label>
                        </div>
                      </div>
                      <div className="space-y-1.5 text-[12px] text-[var(--text-secondary)]">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedField.options?.enableCalculatorTile !== false}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                enableCalculatorTile: e.target.checked,
                              })
                            }
                            className="accent-[var(--accent)]"
                          />
                          Show calculator tile
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedField.options?.enableNumberPickerTile !== false}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                enableNumberPickerTile: e.target.checked,
                              })
                            }
                            className="accent-[var(--accent)]"
                          />
                          Show number picker tile
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedField.options?.autoIncrement)}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                autoIncrement: e.target.checked,
                              })
                            }
                            className="accent-[var(--accent)]"
                          />
                          Auto-increment on new records
                        </label>
                      </div>
                    </div>
                  )}

                  {/* RATING */}
                  {selectedField.type === 'rating' && (() => {
                    const shape = selectedField.options?.ratingShape || 'star';
                    const emojiGlyph = selectedField.options?.ratingEmoji || '⭐';
                    const shapeSymbolMap: Record<RatingShape, string> = {
                      star: '★',
                      heart: '♥',
                      thumbs: '👍',
                      flame: '🔥',
                      trophy: '🏆',
                      crown: '👑',
                      circle: '●',
                      smile: '☺',
                      emoji: emojiGlyph,
                    };
                    const symbol = shapeSymbolMap[shape] || '★';
                    return (
                      <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Min</label>
                            <input
                              type="number"
                              value={selectedField.options?.min ?? 1}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, { min: Number(e.target.value) })
                              }
                              className={`${INPUT_SM} font-mono`}
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">Max</label>
                            <input
                              type="number"
                              min="2"
                              max="10"
                              value={selectedField.options?.max ?? 5}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, { max: Number(e.target.value) })
                              }
                              className={`${INPUT_SM} font-mono`}
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                            Rating Shape
                          </label>
                          <select
                            value={shape}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                ratingShape: e.target.value as RatingShape,
                              })
                            }
                            className={INPUT_SM}
                          >
                            <option value="star">Stars (★)</option>
                            <option value="heart">Hearts (♥)</option>
                            <option value="thumbs">Thumbs Up (👍)</option>
                            <option value="flame">Flames (🔥)</option>
                            <option value="trophy">Trophies (🏆)</option>
                            <option value="crown">Crowns (👑)</option>
                            <option value="smile">Smiles (☺)</option>
                            <option value="circle">Dots / Circles (●)</option>
                            <option value="emoji">Custom Emoji</option>
                          </select>
                        </div>

                        {shape === 'emoji' && (
                          <div className="space-y-1.5">
                            <label className="block text-[11px] text-[var(--text-muted)]">
                              Custom Emoji
                            </label>
                            <input
                              type="text"
                              value={selectedField.options?.ratingEmoji || '⭐'}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, {
                                  ratingEmoji: e.target.value.slice(0, 8) || '⭐',
                                })
                              }
                              placeholder="⭐"
                              className={INPUT_SM}
                            />
                            <div className="flex flex-wrap gap-1">
                              {['⭐', '❤️', '👍', '🔥', '😊', '🤩', '🏆', '🚀', '✅', '💯'].map((em) => (
                                <button
                                  key={em}
                                  type="button"
                                  onClick={() =>
                                    updateFieldOptions(selectedField.id, { ratingEmoji: em })
                                  }
                                  className={`h-7 w-7 rounded-md border text-[14px] flex items-center justify-center transition-colors ${
                                    emojiGlyph === em
                                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                                      : 'border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)]'
                                  }`}
                                  title={`Use ${em}`}
                                >
                                  {em}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {(() => {
                          const minVal = selectedField.options?.min ?? 1;
                          const maxVal = selectedField.options?.max ?? 5;
                          const count = Math.round(maxVal - minVal + 1);
                          if (!Number.isInteger(minVal) || !Number.isInteger(maxVal) || count < 1 || count > 10) {
                            return null;
                          }
                          const currentLabels = selectedField.options?.ratingLabels || {};
                          return (
                            <div className="space-y-1.5">
                              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)] flex items-center gap-1.5">
                                <span>Rating Labels</span>
                                <InfoTooltip text="Optional label shown beside and on hover for each rating value." />
                              </div>
                              <div className="space-y-1">
                                {Array.from({ length: count }, (_, i) => {
                                  const starNum = minVal + i;
                                  return (
                                    <div key={starNum} className="flex items-center gap-2">
                                      <span className="w-12 text-[11.5px] font-mono text-[var(--text-muted)] shrink-0">
                                        {starNum} {symbol}
                                      </span>
                                      <input
                                        type="text"
                                        value={currentLabels[starNum] || ''}
                                        onChange={(e) => {
                                          const nextLabels: Record<number, string> = { ...currentLabels };
                                          if (e.target.value) nextLabels[starNum] = e.target.value;
                                          else delete nextLabels[starNum];
                                          updateFieldOptions(selectedField.id, { ratingLabels: nextLabels });
                                        }}
                                        placeholder={`Label for ${starNum}…`}
                                        className={INPUT_SM}
                                      />
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })()}

                  {/* STATUS / WORKFLOW */}
                  {selectedField.type === 'status' && (() => {
                    const stages = getStatusStages(selectedField);
                    const setStages = (next: WorkflowStage[]) =>
                      updateFieldOptions(selectedField.id, { statusStages: next });
                    return (
                      <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)] flex items-center gap-1.5">
                            <span>Workflow Stages</span>
                            <InfoTooltip text="Define ordered status stages with colors and categories. Enable strict flow to restrict stage jumps." />
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setStages([
                                ...stages,
                                { label: `Stage ${stages.length + 1}`, color: '#1d5ce0', category: 'in_progress' },
                              ])
                            }
                            className="h-6 px-2 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" /> Add stage
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                              Default stage
                            </label>
                            <select
                              value={selectedField.options?.defaultChoice || ''}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, {
                                  defaultChoice: e.target.value || undefined,
                                })
                              }
                              className={INPUT_SM}
                            >
                              <option value="">No default</option>
                              {stages.map((st) => (
                                <option key={st.label} value={st.label}>
                                  {selectedField.options?.choiceIcons?.[st.label] ? `${selectedField.options.choiceIcons[st.label]} ` : ''}
                                  {st.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                              Item direction
                            </label>
                            <select
                              value={
                                selectedField.options?.choiceDirection ||
                                (selectedField.options?.choiceLayout === 'vertical'
                                  ? 'top_to_bottom'
                                  : 'start_to_end')
                              }
                              onChange={(e) => {
                                const dir = e.target.value as
                                  | 'start_to_end'
                                  | 'top_to_bottom'
                                  | 'end_to_start'
                                  | 'bottom_to_top';
                                updateFieldOptions(selectedField.id, {
                                  choiceDirection: dir,
                                  choiceLayout:
                                    dir === 'start_to_end' || dir === 'end_to_start'
                                      ? 'horizontal'
                                      : 'vertical',
                                });
                              }}
                              className={INPUT_SM}
                            >
                              <option value="start_to_end">Start to End</option>
                              <option value="top_to_bottom">Top to Bottom</option>
                              <option value="end_to_start">End to Start</option>
                              <option value="bottom_to_top">Bottom to Top</option>
                            </select>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          {stages.map((st, idx) => (
                            <div key={`stage-${idx}`} className="flex items-center gap-1.5">
                              <input
                                type="color"
                                value={st.color || '#64748b'}
                                onChange={(e) =>
                                  setStages(
                                    stages.map((s, i) => (i === idx ? { ...s, color: e.target.value } : s))
                                  )
                                }
                                className="w-7 h-7 rounded border border-[var(--border-default)] bg-transparent cursor-pointer shrink-0"
                                title="Stage color"
                              />
                              <IconTilePicker
                                size="sm"
                                title={`Pick icon for "${st.label}"`}
                                onPick={(glyph) =>
                                  updateFieldOptions(selectedField.id, {
                                    choiceIcons: {
                                      ...(selectedField.options?.choiceIcons || {}),
                                      [st.label]: glyph,
                                    },
                                  })
                                }
                              />
                              <input
                                type="text"
                                value={st.label}
                                onChange={(e) =>
                                  setStages(
                                    stages.map((s, i) => (i === idx ? { ...s, label: e.target.value } : s))
                                  )
                                }
                                placeholder="Stage name"
                                className={`${INPUT_SM} flex-1 min-w-0`}
                              />
                              <select
                                value={st.category || 'in_progress'}
                                onChange={(e) =>
                                  setStages(
                                    stages.map((s, i) =>
                                      i === idx
                                        ? { ...s, category: e.target.value as WorkflowStage['category'] }
                                        : s
                                    )
                                  )
                                }
                                className="h-8 px-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[11px] text-[var(--text-primary)] shrink-0"
                                aria-label="Stage category"
                              >
                                <option value="todo">To Do</option>
                                <option value="in_progress">Active</option>
                                <option value="blocked">Blocked</option>
                                <option value="done">Done</option>
                              </select>
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => {
                                  const copy = [...stages];
                                  [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                                  setStages(copy);
                                }}
                                className="p-1 rounded text-[var(--text-muted)] hover:bg-[var(--bg-hover)] disabled:opacity-30 cursor-pointer shrink-0"
                                title="Move up"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === stages.length - 1}
                                onClick={() => {
                                  const copy = [...stages];
                                  [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                                  setStages(copy);
                                }}
                                className="p-1 rounded text-[var(--text-muted)] hover:bg-[var(--bg-hover)] disabled:opacity-30 cursor-pointer shrink-0"
                                title="Move down"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={stages.length <= 1}
                                onClick={() => setStages(stages.filter((_, i) => i !== idx))}
                                className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] disabled:opacity-30 cursor-pointer shrink-0"
                                title="Remove stage"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>

                        <label className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedField.options?.statusStrictFlow)}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, { statusStrictFlow: e.target.checked })
                            }
                            className="accent-[var(--accent)]"
                          />
                          <span>Enforce step-by-step workflow transitions</span>
                          <InfoTooltip text="When enabled, records can only move one stage forward or backward at a time." />
                        </label>
                      </div>
                    );
                  })()}

                  {/* REPEATING GROUP / SUBFORM */}
                  {selectedField.type === 'subform' && (() => {
                    const sourceLibId = selectedField.options?.subformLibraryId || '';
                    const sourceLib = allLibraries.find((l) => l.id === sourceLibId);
                    const sourceFields = sourceLib
                      ? sourceLib.fields.filter(
                          (f) =>
                            !isLayoutFieldType(f.type) &&
                            !['formula', 'lookup', 'rollup', 'subform'].includes(f.type)
                        )
                      : [];
                    const selectedCols = selectedField.options?.subformColumns || [];
                    const repeatable = selectedField.options?.subformRepeatable !== false;

                    const toggleCol = (key: string) => {
                      const next = selectedCols.includes(key)
                        ? selectedCols.filter((k) => k !== key)
                        : [...selectedCols, key];
                      updateFieldOptions(selectedField.id, { subformColumns: next });
                    };

                    return (
                      <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
                        <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)] flex items-center gap-1.5">
                          <span>Subform Settings</span>
                          <InfoTooltip text="Choose a source table and the columns to display inline inside this record. Toggle repetition off to show only a single entry." />
                        </div>

                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                            Source table / library
                          </label>
                          <select
                            value={sourceLibId}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                subformLibraryId: e.target.value || undefined,
                                subformColumns: [],
                              })
                            }
                            className={INPUT_SM}
                          >
                            <option value="">— Select source table —</option>
                            {allLibraries.map((lib) => (
                              <option key={lib.id} value={lib.id}>
                                {lib.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <label className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={repeatable}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, { subformRepeatable: e.target.checked })
                            }
                            className="accent-[var(--accent)]"
                          />
                          <span>Enable repetition (allow multiple rows)</span>
                          <InfoTooltip text="When unchecked, only a single inline entry is shown in the form." />
                        </label>

                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                            When parent record is deleted
                          </label>
                          <select
                            value={selectedField.options?.subformOnDelete || 'keep'}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                subformOnDelete: e.target.value as 'keep' | 'delete',
                              })
                            }
                            className={INPUT_SM}
                          >
                            <option value="keep">Keep linked child records</option>
                            <option value="delete">Delete linked child records</option>
                          </select>
                        </div>

                        {sourceLib && (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                              <span>Columns to display ({selectedCols.length || 'auto'})</span>
                              {sourceFields.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateFieldOptions(selectedField.id, {
                                      subformColumns:
                                        selectedCols.length === sourceFields.length
                                          ? []
                                          : sourceFields.map((f) => f.key),
                                    })
                                  }
                                  className="text-[var(--accent)] hover:underline cursor-pointer"
                                >
                                  {selectedCols.length === sourceFields.length ? 'Clear' : 'Select all'}
                                </button>
                              )}
                            </div>
                            <div className="max-h-40 overflow-y-auto rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-2 space-y-1">
                              {sourceFields.length === 0 ? (
                                <div className="text-[11.5px] text-[var(--text-faint)] py-1">
                                  No editable columns in this table.
                                </div>
                              ) : (
                                sourceFields.map((f) => (
                                  <label
                                    key={f.id}
                                    className="flex items-center gap-2 text-[12px] text-[var(--text-primary)] cursor-pointer py-0.5"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={selectedCols.includes(f.key)}
                                      onChange={() => toggleCol(f.key)}
                                      className="accent-[var(--accent)]"
                                    />
                                    <span className="truncate">{f.label}</span>
                                    <span className="ml-auto text-[10px] font-mono text-[var(--text-faint)]">
                                      {f.type}
                                    </span>
                                  </label>
                                ))
                              )}
                            </div>
                            <p className="text-[10.5px] text-[var(--text-faint)]">
                              Leave empty to automatically show the first 4 columns.
                            </p>
                          </div>
                        )}

                        <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-2.5">
                          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                            Column Display Style
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                                Layout
                              </label>
                              <select
                                value={selectedField.options?.subformLayout || 'grid'}
                                onChange={(e) =>
                                  updateFieldOptions(selectedField.id, {
                                    subformLayout: e.target.value as 'grid' | 'table' | 'stacked',
                                  })
                                }
                                className={INPUT_SM}
                              >
                                <option value="grid">Grid cards</option>
                                <option value="table">Table rows</option>
                                <option value="stacked">Stacked list</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                                Density
                              </label>
                              <select
                                value={selectedField.options?.subformDensity || 'comfortable'}
                                onChange={(e) =>
                                  updateFieldOptions(selectedField.id, {
                                    subformDensity: e.target.value as 'comfortable' | 'compact',
                                  })
                                }
                                className={INPUT_SM}
                              >
                                <option value="comfortable">Comfortable</option>
                                <option value="compact">Compact</option>
                              </select>
                            </div>
                          </div>

                          {(selectedField.options?.subformLayout || 'grid') === 'grid' && (
                            <div>
                              <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                                Columns per row (tablet/desktop)
                              </label>
                              <div className="grid grid-cols-3 gap-1.5">
                                {([1, 2, 3] as const).map((cols) => {
                                  const active = (selectedField.options?.subformGridCols || 2) === cols;
                                  return (
                                    <button
                                      key={cols}
                                      type="button"
                                      onClick={() =>
                                        updateFieldOptions(selectedField.id, { subformGridCols: cols })
                                      }
                                      className={`h-7 rounded-md border text-[11.5px] font-medium cursor-pointer transition-colors ${
                                        active
                                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                          : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                                      }`}
                                    >
                                      {cols} {cols === 1 ? 'col' : 'cols'}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                            <label className="flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={selectedField.options?.subformShowLabels !== false}
                                onChange={(e) =>
                                  updateFieldOptions(selectedField.id, {
                                    subformShowLabels: e.target.checked,
                                  })
                                }
                                className="accent-[var(--accent)]"
                              />
                              Show labels
                            </label>
                            <label className="flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={selectedField.options?.subformBordered !== false}
                                onChange={(e) =>
                                  updateFieldOptions(selectedField.id, {
                                    subformBordered: e.target.checked,
                                  })
                                }
                                className="accent-[var(--accent)]"
                              />
                              Row borders
                            </label>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <label className="text-[11px] text-[var(--text-muted)]">
                              Header / accent tint
                            </label>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="color"
                                value={selectedField.options?.subformHeaderBg || '#f1f5f9'}
                                onChange={(e) =>
                                  updateFieldOptions(selectedField.id, {
                                    subformHeaderBg: e.target.value,
                                  })
                                }
                                className="h-7 w-9 rounded border border-[var(--border-default)] bg-transparent cursor-pointer p-0.5"
                                title="Pick header/row tint color"
                              />
                              {selectedField.options?.subformHeaderBg && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateFieldOptions(selectedField.id, {
                                      subformHeaderBg: undefined,
                                    })
                                  }
                                  className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] underline cursor-pointer"
                                >
                                  Reset
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* BOOLEAN (internal type: checkbox) */}
                  {selectedField.type === 'checkbox' && (
                    <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                        Boolean Settings
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                            Format
                          </label>
                          <select
                            value={selectedField.options?.booleanFormat || 'switch'}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                booleanFormat: e.target.value as 'switch' | 'checkbox' | 'radio',
                              })
                            }
                            className={INPUT_SM}
                          >
                            <option value="switch">Switch</option>
                            <option value="checkbox">Checkbox</option>
                            <option value="radio">Radio button</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                            Default state
                          </label>
                          <select
                            value={selectedField.options?.booleanDefault || 'off'}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                booleanDefault: e.target.value as 'on' | 'off',
                              })
                            }
                            className={INPUT_SM}
                          >
                            <option value="off">Off ({selectedField.options?.booleanOffLabel || 'No'})</option>
                            <option value="on">On ({selectedField.options?.booleanOnLabel || 'Yes'})</option>
                          </select>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                            On label
                          </label>
                          <input
                            type="text"
                            value={selectedField.options?.booleanOnLabel ?? ''}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                booleanOnLabel: e.target.value,
                              })
                            }
                            placeholder="Yes"
                            className={INPUT_SM}
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                            Off label
                          </label>
                          <input
                            type="text"
                            value={selectedField.options?.booleanOffLabel ?? ''}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                booleanOffLabel: e.target.value,
                              })
                            }
                            placeholder="No"
                            className={INPUT_SM}
                          />
                        </div>
                      </div>
                      <label className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedField.options?.allowNull)}
                          onChange={(e) =>
                            updateFieldOptions(selectedField.id, { allowNull: e.target.checked })
                          }
                          className="accent-[var(--accent)]"
                        />
                        Allow empty (unknown) third state
                      </label>
                      <p className="text-[11px] text-[var(--text-muted)] leading-snug">
                        Tip: Enable <strong>Direct edit</strong> above to click and toggle this {selectedField.options?.booleanFormat || 'switch'} directly in Table, Board, and Card views.
                      </p>
                    </div>
                  )}

                  {/* DATE & TIME OPTIONS */}
                  {['date', 'time', 'datetime', 'month', 'week'].includes(selectedField.type) && (
                    <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                        Date &amp; Time Options
                      </div>
                      {selectedField.type !== 'time' && (
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                            Display format
                          </label>
                          <select
                            value={selectedField.options?.dateFormat || 'iso'}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                dateFormat: e.target.value as 'iso' | 'dmy' | 'mdy' | 'long' | 'custom',
                              })
                            }
                            className={INPUT_SM}
                          >
                            <option value="iso">ISO (2026-12-25)</option>
                            <option value="dmy">DD/MM/YYYY (25/12/2026)</option>
                            <option value="mdy">MM/DD/YYYY (12/25/2026)</option>
                            <option value="long">Long (Dec 25, 2026)</option>
                            <option value="custom">Custom pattern…</option>
                          </select>
                        </div>
                      )}
                      {(selectedField.type === 'time' || selectedField.type === 'datetime') && (
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                              Time format
                            </label>
                            <select
                              value={selectedField.options?.timeFormat || '24h'}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, {
                                  timeFormat: e.target.value as '24h' | '12h' | 'custom',
                                })
                              }
                              className={INPUT_SM}
                            >
                              <option value="24h">24-hour (14:30)</option>
                              <option value="12h">12-hour (2:30 PM)</option>
                              <option value="custom">Custom…</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                              Minute step
                            </label>
                            <input
                              type="number"
                              min="1"
                              max="60"
                              value={selectedField.options?.minuteStep ?? 1}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, {
                                  minuteStep: Math.max(1, Number(e.target.value) || 1),
                                })
                              }
                              className={`${INPUT_SM} font-mono`}
                            />
                          </div>
                        </div>
                      )}
                      {(selectedField.options?.dateFormat === 'custom' ||
                        selectedField.options?.timeFormat === 'custom') && (
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                            Custom format tokens (YYYY, MMM, MM, DD, HH, hh, mm, ss, A)
                          </label>
                          <input
                            type="text"
                            value={selectedField.options?.customDateFormat || ''}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                customDateFormat: e.target.value,
                              })
                            }
                            placeholder={
                              selectedField.type === 'time' ? 'hh:mm A' : 'DD MMM YYYY HH:mm'
                            }
                            className={`${INPUT_SM} font-mono`}
                          />
                        </div>
                      )}
                      <div className="space-y-1.5 text-[12px] text-[var(--text-secondary)]">
                        {(selectedField.type === 'time' || selectedField.type === 'datetime') && (
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(selectedField.options?.showSeconds)}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, {
                                  showSeconds: e.target.checked,
                                })
                              }
                              className="accent-[var(--accent)]"
                            />
                            Show seconds
                          </label>
                        )}
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedField.options?.allowCustomInput)}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                allowCustomInput: e.target.checked,
                              })
                            }
                            className="accent-[var(--accent)]"
                          />
                          Allow typing custom date/time text
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedField.options?.defaultToNow)}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                defaultToNow: e.target.checked,
                              })
                            }
                            className="accent-[var(--accent)]"
                          />
                          Default new records to current date/time
                        </label>
                        {(selectedField.type === 'date' || selectedField.type === 'datetime') && (
                          <>
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={selectedField.options?.enableRepeat !== false}
                                onChange={(e) =>
                                  updateFieldOptions(selectedField.id, {
                                    enableRepeat: e.target.checked,
                                  })
                                }
                                className="accent-[var(--accent)]"
                              />
                              Allow repeat &amp; multiple dates (tasks/events style)
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer pt-1">
                              <input
                                type="checkbox"
                                checked={selectedField.showInReminders !== false}
                                onChange={(e) =>
                                  updateField(selectedField.id, {
                                    showInReminders: e.target.checked,
                                  })
                                }
                                className="accent-[var(--accent)]"
                              />
                              Show in Reminders section
                            </label>
                            {selectedField.options?.enableRepeat !== false && (
                              <div className="pt-1">
                                <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                                  Default repeat rule for new records
                                </label>
                                <select
                                  value={selectedField.options?.defaultRepeat || 'none'}
                                  onChange={(e) =>
                                    updateFieldOptions(selectedField.id, {
                                      defaultRepeat: e.target.value as
                                        | 'none'
                                        | 'daily'
                                        | 'weekly'
                                        | 'monthly'
                                        | 'yearly',
                                    })
                                  }
                                  className={INPUT_SM}
                                >
                                  <option value="none">Does not repeat</option>
                                  <option value="daily">Daily</option>
                                  <option value="weekly">Weekly</option>
                                  <option value="monthly">Monthly</option>
                                  <option value="yearly">Yearly</option>
                                </select>
                              </div>
                            )}
                          </>
                        )}
                      </div>

                      {/* Min / Max constraints for Date & Time fields */}
                      <div className="pt-2 border-t border-[var(--border-subtle)] grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                            {selectedField.type === 'time' ? 'Earliest time (Min)' : 'Minimum date'}
                          </label>
                          <input
                            type={
                              selectedField.type === 'datetime'
                                ? 'datetime-local'
                                : selectedField.type
                            }
                            value={
                              selectedField.type === 'time'
                                ? selectedField.options?.minTime || ''
                                : selectedField.options?.minDate || ''
                            }
                            onChange={(e) =>
                              updateFieldOptions(
                                selectedField.id,
                                selectedField.type === 'time'
                                  ? { minTime: e.target.value || undefined }
                                  : { minDate: e.target.value || undefined }
                              )
                            }
                            className={`${INPUT_SM} font-mono text-[11.5px]`}
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                            {selectedField.type === 'time' ? 'Latest time (Max)' : 'Maximum date'}
                          </label>
                          <input
                            type={
                              selectedField.type === 'datetime'
                                ? 'datetime-local'
                                : selectedField.type
                            }
                            value={
                              selectedField.type === 'time'
                                ? selectedField.options?.maxTime || ''
                                : selectedField.options?.maxDate || ''
                            }
                            onChange={(e) =>
                              updateFieldOptions(
                                selectedField.id,
                                selectedField.type === 'time'
                                  ? { maxTime: e.target.value || undefined }
                                  : { maxDate: e.target.value || undefined }
                              )
                            }
                            className={`${INPUT_SM} font-mono text-[11.5px]`}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* RELATION */}
                  {selectedField.type === 'relation' && (() => {
                    const targetLib = otherLibraries.find(
                      (l) => l.id === selectedField.options?.targetLibraryId
                    );
                    return (
                      <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
                        <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                          Relationship
                        </div>
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                            Target library
                          </label>
                          <select
                            value={selectedField.options?.targetLibraryId || ''}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                targetLibraryId: e.target.value,
                                displayField: undefined,
                              })
                            }
                            className={INPUT_SM}
                          >
                            <option value="">— Choose library —</option>
                            {otherLibraries.map((l) => (
                              <option key={l.id} value={l.id}>
                                {l.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        {targetLib && (
                          <div>
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                              Display column
                            </label>
                            <select
                              value={selectedField.options?.displayField || ''}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, {
                                  displayField: e.target.value || undefined,
                                })
                              }
                              className={INPUT_SM}
                            >
                              <option value="">Auto (library title field)</option>
                              {targetLib.fields.map((f) => (
                                <option key={f.id} value={f.key}>
                                  {f.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                            Relationship cardinality
                          </label>
                          <select
                            value={selectedField.options?.relationCardinality || '1:N'}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                relationCardinality: e.target.value as '1:1' | '1:N' | 'M:N',
                              })
                            }
                            className={INPUT_SM}
                          >
                            <option value="1:1">1 to 1 (single linked record)</option>
                            <option value="1:N">1 to many (multiple records)</option>
                            <option value="M:N">Many to many (shared links)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                            On delete behavior
                          </label>
                          <select
                            value={selectedField.options?.onDelete || 'SET NULL'}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                onDelete: e.target.value as 'SET NULL' | 'RESTRICT' | 'CASCADE',
                              })
                            }
                            className={INPUT_SM}
                          >
                            <option value="SET NULL">Set null (keep child)</option>
                            <option value="RESTRICT">Restrict (block delete)</option>
                            <option value="CASCADE">Cascade (delete child)</option>
                          </select>
                        </div>
                        <label className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer pt-1">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedField.options?.openChildDirectly)}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                openChildDirectly: e.target.checked,
                              })
                            }
                            className="accent-[var(--accent)]"
                          />
                          <span>Open child form entry directly (returns to parent on save/discard)</span>
                        </label>
                      </div>
                    );
                  })()}

                  {/* LOOKUP */}
                  {selectedField.type === 'lookup' && (() => {
                    const relationFields = draftLib.fields.filter((f) => f.type === 'relation');
                    const chosenRel = relationFields.find(
                      (f) => f.key === selectedField.options?.lookupRelationKey
                    );
                    const targetLib = allLibraries.find(
                      (l) => l.id === chosenRel?.options?.targetLibraryId
                    );
                    return (
                      <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
                        <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                          Lookup Settings
                        </div>
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                            Link field in this library
                          </label>
                          <select
                            value={selectedField.options?.lookupRelationKey || ''}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                lookupRelationKey: e.target.value,
                                lookupTargetFieldKey: undefined,
                              })
                            }
                            className={INPUT_SM}
                          >
                            <option value="">— Select link field —</option>
                            {relationFields.map((f) => (
                              <option key={f.id} value={f.key}>
                                {f.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        {targetLib && (
                          <div>
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                              Column to display from {targetLib.name}
                            </label>
                            <select
                              value={selectedField.options?.lookupTargetFieldKey || ''}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, {
                                  lookupTargetFieldKey: e.target.value,
                                })
                              }
                              className={INPUT_SM}
                            >
                              <option value="">— Choose column —</option>
                              {targetLib.fields.map((f) => (
                                <option key={f.id} value={f.key}>
                                  {f.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* ROLLUP */}
                  {selectedField.type === 'rollup' && (() => {
                    const childLib = allLibraries.find(
                      (l) => l.id === selectedField.options?.rollupLibraryId
                    );
                    const backLinks = childLib
                      ? childLib.fields.filter(
                          (f) => f.type === 'relation' && f.options?.targetLibraryId === draftLib.id
                        )
                      : [];
                    return (
                      <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
                        <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                          Rollup Settings
                        </div>
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                            Child library
                          </label>
                          <select
                            value={selectedField.options?.rollupLibraryId || ''}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                rollupLibraryId: e.target.value,
                                rollupRelationKey: undefined,
                                rollupTargetFieldKey: undefined,
                              })
                            }
                            className={INPUT_SM}
                          >
                            <option value="">— Choose library —</option>
                            {otherLibraries.map((l) => (
                              <option key={l.id} value={l.id}>
                                {l.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        {childLib && (
                          <>
                            <div>
                              <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                                Link field pointing back here
                              </label>
                              <select
                                value={selectedField.options?.rollupRelationKey || ''}
                                onChange={(e) =>
                                  updateFieldOptions(selectedField.id, {
                                    rollupRelationKey: e.target.value,
                                  })
                                }
                                className={INPUT_SM}
                              >
                                <option value="">— Select link field —</option>
                                {backLinks.map((f) => (
                                  <option key={f.id} value={f.key}>
                                    {f.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                                  Aggregate
                                </label>
                                <select
                                  value={selectedField.options?.rollupAgg || 'count'}
                                  onChange={(e) =>
                                    updateFieldOptions(selectedField.id, {
                                      rollupAgg: e.target.value as 'count' | 'sum' | 'avg' | 'min' | 'max',
                                    })
                                  }
                                  className={INPUT_SM}
                                >
                                  <option value="count">Count</option>
                                  <option value="sum">Sum</option>
                                  <option value="avg">Average</option>
                                  <option value="min">Min</option>
                                  <option value="max">Max</option>
                                </select>
                              </div>
                              <div>
                                <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                                  Field
                                </label>
                                <select
                                  value={selectedField.options?.rollupTargetFieldKey || ''}
                                  onChange={(e) =>
                                    updateFieldOptions(selectedField.id, {
                                      rollupTargetFieldKey: e.target.value,
                                    })
                                  }
                                  className={INPUT_SM}
                                >
                                  <option value="">Any record</option>
                                  {childLib.fields.map((f) => (
                                    <option key={f.id} value={f.key}>
                                      {f.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })()}

                  {/* FORMULA */}
                  {selectedField.type === 'formula' && (() => {
                    const currentExpr = selectedField.options?.expression || '';
                    const saveFormulaCursor = (el: HTMLTextAreaElement | null) => {
                      if (!el) return;
                      formulaCursorRef.current = {
                        start: el.selectionStart ?? currentExpr.length,
                        end: el.selectionEnd ?? currentExpr.length,
                      };
                    };
                    const insertToken = (snippet: string) => {
                      const el = formulaTextareaRef.current;
                      const start =
                        el && document.activeElement === el
                          ? el.selectionStart
                          : formulaCursorRef.current
                            ? Math.min(formulaCursorRef.current.start, currentExpr.length)
                            : currentExpr.length;
                      const end =
                        el && document.activeElement === el
                          ? el.selectionEnd
                          : formulaCursorRef.current
                            ? Math.min(formulaCursorRef.current.end, currentExpr.length)
                            : currentExpr.length;
                      const next = currentExpr.slice(0, start) + snippet + currentExpr.slice(end);
                      updateFieldOptions(selectedField.id, { expression: next });

                      // Place cursor inside parentheses for function snippets like ROUND(, 2)
                      const parenIdx = snippet.indexOf('(');
                      const targetCaret =
                        parenIdx !== -1 && (snippet.slice(parenIdx + 1, parenIdx + 2) === ',' || snippet.slice(parenIdx + 1, parenIdx + 2) === ')')
                          ? start + parenIdx + 1
                          : start + snippet.length;
                      formulaCursorRef.current = { start: targetCaret, end: targetCaret };
                      requestAnimationFrame(() => {
                        if (formulaTextareaRef.current) {
                          formulaTextareaRef.current.focus();
                          formulaTextareaRef.current.setSelectionRange(targetCaret, targetCaret);
                        }
                      });
                    };
                    const availableFields = draftLib.fields.filter(
                      (f) => f.id !== selectedField.id && !isLayoutFieldType(f.type)
                    );
                    return (
                      <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
                        <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                          Safe Formula Expression
                        </div>

                        <textarea
                          ref={formulaTextareaRef}
                          rows={4}
                          value={currentExpr}
                          onChange={(e) => {
                            saveFormulaCursor(e.currentTarget);
                            updateFieldOptions(selectedField.id, { expression: e.target.value });
                          }}
                          onClick={(e) => saveFormulaCursor(e.currentTarget)}
                          onKeyUp={(e) => saveFormulaCursor(e.currentTarget)}
                          onSelect={(e) => saveFormulaCursor(e.currentTarget)}
                          onBlur={(e) => saveFormulaCursor(e.currentTarget)}
                          placeholder='e.g. ROUND({hours} * {rate}, 2) or "INV-" + PADSTART({id}, 4, "0")'
                          className="w-full p-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12.5px] text-[var(--text-primary)] font-mono outline-none focus:border-[var(--accent)]"
                        />

                        {/* Field & Function Pickers */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                              Insert Field
                            </label>
                            <select
                              defaultValue=""
                              onChange={(e) => {
                                if (!e.target.value) return;
                                insertToken(`{${e.target.value}}`);
                                e.target.value = '';
                              }}
                              className={INPUT_SM}
                            >
                              <option value="">+ Choose field…</option>
                              {availableFields.map((f) => (
                                <option key={f.id} value={f.key}>
                                  {f.label} ({`{${f.key}}`})
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                              Insert Function
                            </label>
                            <select
                              defaultValue=""
                              onChange={(e) => {
                                if (!e.target.value) return;
                                insertToken(e.target.value);
                                e.target.value = '';
                              }}
                              className={INPUT_SM}
                            >
                              <option value="">+ Choose function…</option>
                              {FORMULA_FUNCTION_GROUPS.map((grp) => (
                                <optgroup key={grp.id} label={grp.label}>
                                  {grp.functions.map((fn) => (
                                    <option
                                      key={fn.name}
                                      value={fn.snippet}
                                      title={fn.description}
                                    >
                                      {fn.signature} — {fn.description}
                                    </option>
                                  ))}
                                </optgroup>
                              ))}
                            </select>
                          </div>
                        </div>

                        {/* Quick operators */}
                        <div className="flex flex-wrap gap-1">
                          {['+', '-', '*', '/', '%', '==', '!=', '<', '>', '&&', '||', '!', '"text" + '].map((op) => (
                            <button
                              key={op}
                              type="button"
                              onClick={() => insertToken(op)}
                              className="h-6 px-2 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[11px] font-mono text-[var(--text-secondary)] cursor-pointer"
                            >
                              {op.trim() || op}
                            </button>
                          ))}
                        </div>

                        <label className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedField.options?.formulaRealtime !== false}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                formulaRealtime: e.target.checked,
                              })
                            }
                            className="accent-[var(--accent)]"
                          />
                          <span>Execute in real time while editing</span>
                          <InfoTooltip text="When enabled, the formula updates immediately as you type in any referenced field inside the record form." />
                        </label>

                        {/* Result formatting: Prefix / Suffix / Currency / Decimals / Thousands */}
                        <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                            Result Formatting
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                                Prefix
                              </label>
                              <input
                                type="text"
                                value={selectedField.options?.prefix || ''}
                                onChange={(e) =>
                                  updateFieldOptions(selectedField.id, { prefix: e.target.value })
                                }
                                placeholder="e.g. $, INV-"
                                className={`${INPUT_SM} font-mono`}
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                                Suffix
                              </label>
                              <input
                                type="text"
                                value={selectedField.options?.suffix || ''}
                                onChange={(e) =>
                                  updateFieldOptions(selectedField.id, { suffix: e.target.value })
                                }
                                placeholder="e.g. %, USD, kg"
                                className={`${INPUT_SM} font-mono`}
                              />
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <select
                              value={selectedField.options?.displayFormat || 'plain'}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, {
                                  displayFormat: e.target.value as 'plain' | 'currency' | 'percent',
                                })
                              }
                              className={INPUT_SM}
                            >
                              <option value="plain">Plain / Text</option>
                              <option value="currency">Currency</option>
                              <option value="percent">Percent</option>
                            </select>
                            {selectedField.options?.displayFormat === 'currency' ? (
                              <input
                                type="text"
                                value={selectedField.options?.currencySymbol || '$'}
                                onChange={(e) =>
                                  updateFieldOptions(selectedField.id, {
                                    currencySymbol: e.target.value,
                                  })
                                }
                                placeholder="$"
                                className={`${INPUT_SM} font-mono`}
                              />
                            ) : (
                              <input
                                type="number"
                                min={0}
                                max={10}
                                step={1}
                                value={
                                  selectedField.options?.decimalPlaces !== undefined
                                    ? selectedField.options.decimalPlaces
                                    : ''
                                }
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  updateFieldOptions(selectedField.id, {
                                    decimalPlaces:
                                      raw === ''
                                        ? undefined
                                        : Math.max(0, Math.min(10, Math.floor(Number(raw)))),
                                  });
                                }}
                                placeholder="Decimals (auto)"
                                title="Decimal places (0–10)"
                                className={`${INPUT_SM} font-mono`}
                              />
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-2 items-center">
                            {selectedField.options?.displayFormat === 'currency' && (
                              <input
                                type="number"
                                min={0}
                                max={10}
                                step={1}
                                value={
                                  selectedField.options?.decimalPlaces !== undefined
                                    ? selectedField.options.decimalPlaces
                                    : ''
                                }
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  updateFieldOptions(selectedField.id, {
                                    decimalPlaces:
                                      raw === ''
                                        ? undefined
                                        : Math.max(0, Math.min(10, Math.floor(Number(raw)))),
                                  });
                                }}
                                placeholder="Decimals (auto)"
                                className={`${INPUT_SM} font-mono`}
                              />
                            )}
                            <label className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer col-span-1">
                              <input
                                type="checkbox"
                                checked={selectedField.options?.thousandsSeparator !== false}
                                onChange={(e) =>
                                  updateFieldOptions(selectedField.id, {
                                    thousandsSeparator: e.target.checked,
                                  })
                                }
                                className="accent-[var(--accent)]"
                              />
                              <span>Thousands sep.</span>
                            </label>
                          </div>
                        </div>

                        <p className="text-[11px] text-[var(--text-faint)] leading-relaxed">
                          Reference fields by key or label, e.g. {'{price}'} or {'{Unit Price}'}. Supports string concatenation like &quot;Item #&quot; + 3, Math, Date/Time, Strings, and Logical functions.
                        </p>
                      </div>
                    );
                  })()}

                  {/* TEXT / MARKDOWN / INPUT TILES */}
                  {['text', 'textarea', 'email', 'url', 'tel', 'barcode', 'list', 'select', 'multiselect', 'radio', 'checkbox_group'].includes(selectedField.type) && (
                    <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2 text-[12px] text-[var(--text-secondary)]">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                        Input Tiles &amp; Formatting
                      </div>
                      {selectedField.type === 'tel' && (
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedField.options?.enableContactPicker !== false}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                enableContactPicker: e.target.checked,
                              })
                            }
                            className="accent-[var(--accent)]"
                          />
                          <span>Show Contact Picker button</span>
                          <InfoTooltip text="Opens your phone's native Contacts picker on supported mobile browsers, or lets you pick a .vcf contact card on desktop." />
                        </label>
                      )}
                      {selectedField.type === 'textarea' && (
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedField.options?.markdown !== false}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, { markdown: e.target.checked })
                            }
                            className="accent-[var(--accent)]"
                          />
                          <span>Enable Markdown &amp; preview mode</span>
                          <InfoTooltip text="Allows bold, lists, links, and headings with a quick preview modal." />
                        </label>
                      )}
                      {['text', 'textarea', 'email', 'url', 'tel', 'barcode'].includes(selectedField.type) && (
                        <>
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selectedField.options?.enableVoiceInput !== false}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, {
                                  enableVoiceInput: e.target.checked,
                                })
                              }
                              className="accent-[var(--accent)]"
                            />
                            <span>Show voice-to-text microphone tile</span>
                            <InfoTooltip text="Adds a dictation microphone button inside the form field." />
                          </label>
                          {selectedField.options?.enableVoiceInput !== false && (
                            <div className="pl-6">
                              <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                                Voice tile interaction mode
                              </label>
                              <select
                                value={selectedField.options?.voiceMode || 'toggle'}
                                onChange={(e) =>
                                  updateFieldOptions(selectedField.id, {
                                    voiceMode: e.target.value as 'toggle' | 'hold',
                                  })
                                }
                                className={INPUT_SM}
                              >
                                <option value="toggle">Tap to start / tap to stop</option>
                                <option value="hold">Hold to speak, release to save</option>
                              </select>
                            </div>
                          )}
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(selectedField.options?.enableOcrTile)}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, {
                                  enableOcrTile: e.target.checked,
                                })
                              }
                              className="accent-[var(--accent)]"
                            />
                            <span>Show image-to-text (OCR) tile</span>
                            <InfoTooltip text="Extracts printed or handwritten text from a photo or camera image." />
                          </label>
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(selectedField.options?.enableColorTile)}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, {
                                  enableColorTile: e.target.checked,
                                })
                              }
                              className="accent-[var(--accent)]"
                            />
                            <span>Show optional color picker tile</span>
                            <InfoTooltip text="Adds a quick hex color swatch picker beside the input." />
                          </label>
                        </>
                      )}
                      {['text', 'textarea', 'list', 'select', 'multiselect', 'radio', 'checkbox_group'].includes(selectedField.type) && (
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedField.options?.enableIconTile)}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                enableIconTile: e.target.checked,
                              })
                            }
                            className="accent-[var(--accent)]"
                          />
                          <span>Show icon tile picker</span>
                          <InfoTooltip text="Adds a quick icon/symbol picker button beside this field to insert or tag icons while entering data." />
                        </label>
                      )}
                      {['text', 'textarea', 'email', 'url', 'list'].includes(selectedField.type) && (
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedField.options?.enableAiAssist !== false}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                enableAiAssist: e.target.checked,
                              })
                            }
                            className="accent-[var(--accent)]"
                          />
                          <span>Show AI assist tile</span>
                          <InfoTooltip text="Adds a sparkles button beside this field to suggest titles, draft values, polish, or summarize text." />
                        </label>
                      )}
                      {['text', 'textarea', 'email', 'url', 'tel', 'barcode', 'password', 'json', 'address', 'integer', 'real'].includes(selectedField.type) && (
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedField.options?.enablePasteTile)}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                enablePasteTile: e.target.checked,
                              })
                            }
                            className="accent-[var(--accent)]"
                          />
                          <span>Show Paste / Clipboard tile</span>
                          <InfoTooltip text="Adds a one-tap button to paste text directly from your device clipboard into this field." />
                        </label>
                      )}
                      {['text', 'textarea'].includes(selectedField.type) && (
                        <>
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(selectedField.options?.enableSpellcheckTile)}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, {
                                  enableSpellcheckTile: e.target.checked,
                                })
                              }
                              className="accent-[var(--accent)]"
                            />
                            <span>Show Spellcheck tile</span>
                            <InfoTooltip text="Adds a toggle button to turn native browser spellchecking on or off for this field." />
                          </label>
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(selectedField.options?.enableCaseConvertTile)}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, {
                                  enableCaseConvertTile: e.target.checked,
                                })
                              }
                              className="accent-[var(--accent)]"
                            />
                            <span>Show Case Convert tile</span>
                            <InfoTooltip text="Adds a quick menu to convert text to UPPERCASE, lowercase, Title Case, or Sentence case." />
                          </label>
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(selectedField.options?.enableSetEventTile)}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, {
                                  enableSetEventTile: e.target.checked,
                                })
                              }
                              className="accent-[var(--accent)]"
                            />
                            <span>Show Set Event tile</span>
                            <InfoTooltip text="Opens a universal calendar event creator (.ics download, Google Calendar, Outlook) pre-filled from this record." />
                          </label>
                        </>
                      )}
                    </div>
                  )}

                  {/* DATE/TIME & UNIVERSAL FIELD TILES (Set Event, Help/Example, Clear/Reset) */}
                  {!isLayoutFieldType(selectedField.type) &&
                    !['formula', 'lookup', 'rollup'].includes(selectedField.type) && (
                      <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2 text-[12px] text-[var(--text-secondary)]">
                        <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                          Field Utility Tiles
                        </div>
                        {['date', 'datetime', 'time'].includes(selectedField.type) && (
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selectedField.options?.enableSetEventTile !== false}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, {
                                  enableSetEventTile: e.target.checked,
                                })
                              }
                              className="accent-[var(--accent)]"
                            />
                            <span>Show Set Event tile</span>
                            <InfoTooltip text="Opens a universal native calendar event creator (.ics file, Google Calendar, and Outlook) pre-filled with this date/time." />
                          </label>
                        )}
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedField.options?.enableClearTile !== false}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                enableClearTile: e.target.checked,
                              })
                            }
                            className="accent-[var(--accent)]"
                          />
                          <span>Show Clear / Reset tile</span>
                          <InfoTooltip text="Adds a compact reset button on the field header to clear its value (or restore its default)." />
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedField.options?.enableHelpTile)}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                enableHelpTile: e.target.checked,
                              })
                            }
                            className="accent-[var(--accent)]"
                          />
                          <span>Show Help / Example tile</span>
                          <InfoTooltip text="Adds a compact help icon on the field header displaying guidance and a one-click example value." />
                        </label>
                        {Boolean(selectedField.options?.enableHelpTile) && (
                          <div className="pl-6 space-y-1">
                            <label className="block text-[11px] text-[var(--text-muted)]">
                              Example value (optional)
                            </label>
                            <input
                              type="text"
                              value={selectedField.options?.helpExample || ''}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, {
                                  helpExample: e.target.value,
                                })
                              }
                              placeholder="e.g. INV-2026-0042"
                              className="w-full h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                            />
                          </div>
                        )}
                        <div className="pt-2 border-t border-[var(--border-subtle)]/70 flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)]">
                            Tile position
                            <InfoTooltip text="Choose where action tiles appear relative to this input field." />
                          </span>
                          <select
                            value={selectedField.options?.tilePosition || 'right'}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                tilePosition: e.target.value as 'top' | 'bottom' | 'left' | 'right',
                              })
                            }
                            className="h-7 px-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[11.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                          >
                            <option value="right">Right (default)</option>
                            <option value="left">Left</option>
                            <option value="top">Top</option>
                            <option value="bottom">Bottom</option>
                          </select>
                        </div>
                      </div>
                    )}

                  {/* CHARACTER / WORD COUNT & MAX LIMITS */}
                  {['text', 'textarea', 'email', 'url', 'tel', 'address'].includes(selectedField.type) && (
                    <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5 text-[12px] text-[var(--text-secondary)]">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)] flex items-center gap-1.5">
                        <span>Character &amp; Word Limits</span>
                        <InfoTooltip text="Show live character/word counts and optionally enforce maximum limits with a red outline warning in forms." />
                      </div>
                      <div className="space-y-1.5">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedField.options?.showCharCount)}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                showCharCount: e.target.checked,
                              })
                            }
                            className="accent-[var(--accent)]"
                          />
                          <span>Show character count</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedField.options?.showWordCount)}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                showWordCount: e.target.checked,
                              })
                            }
                            className="accent-[var(--accent)]"
                          />
                          <span>Show word count</span>
                        </label>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                            Max characters
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={selectedField.options?.maxLength ?? ''}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const n = Number(raw);
                              updateFieldOptions(selectedField.id, {
                                maxLength: raw === '' || !Number.isFinite(n) || n <= 0 ? undefined : Math.floor(n),
                              });
                            }}
                            placeholder="No limit"
                            className={`${INPUT_SM} font-mono`}
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                            Max words
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={selectedField.options?.maxWords ?? ''}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const n = Number(raw);
                              updateFieldOptions(selectedField.id, {
                                maxWords: raw === '' || !Number.isFinite(n) || n <= 0 ? undefined : Math.floor(n),
                              });
                            }}
                            placeholder="No limit"
                            className={`${INPUT_SM} font-mono`}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* UNIVERSAL DEFAULT IS PREVIOUS VALUE */}
                  {!isLayoutFieldType(selectedField.type) &&
                    !['formula', 'lookup', 'rollup'].includes(selectedField.type) && (
                      <div className="pt-3 border-t border-[var(--border-subtle)]">
                        <label className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedField.options?.usePreviousValue)}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                usePreviousValue: e.target.checked,
                              })
                            }
                            className="accent-[var(--accent)]"
                          />
                          <span>Default is previous value</span>
                          <InfoTooltip text="Automatically pre-fill this field on new records using the value from the most recently created record." />
                        </label>
                      </div>
                    )}

                  {/* VALIDATION, DEFAULTS, PREFIX/SUFFIX, AUTO-GEN, AUTOCOMPLETE, CUSTOM CSS */}
                  {!['formula', 'lookup', 'rollup', 'file', 'camera', 'audio', 'video', 'signature'].includes(
                    selectedField.type
                  ) && (
                    <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                        Defaults, Rules &amp; Styling
                      </div>
                      <label className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedField.options?.unique)}
                          onChange={(e) =>
                            updateFieldOptions(selectedField.id, { unique: e.target.checked })
                          }
                          className="accent-[var(--accent)]"
                        />
                        Require unique values
                      </label>
                      <div>
                        <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                          Default value
                        </label>
                        <input
                          type="text"
                          value={selectedField.options?.defaultValue ?? ''}
                          onChange={(e) =>
                            updateFieldOptions(selectedField.id, {
                              defaultValue: e.target.value || undefined,
                            })
                          }
                          placeholder="Initial value for new records"
                          className={INPUT_SM}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                            Prefix
                          </label>
                          <input
                            type="text"
                            value={selectedField.options?.prefix || ''}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, { prefix: e.target.value })
                            }
                            placeholder="e.g. INV-"
                            className={`${INPUT_SM} font-mono`}
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                            Suffix
                          </label>
                          <input
                            type="text"
                            value={selectedField.options?.suffix || ''}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, { suffix: e.target.value })
                            }
                            placeholder="e.g. kg"
                            className={`${INPUT_SM} font-mono`}
                          />
                        </div>
                      </div>
                      {(selectedField.options?.prefix || selectedField.options?.suffix) && (
                        <label className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedField.options?.recordPrefixSuffix)}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                recordPrefixSuffix: e.target.checked,
                              })
                            }
                            className="accent-[var(--accent)]"
                          />
                          Record prefix &amp; suffix into the saved entry value
                        </label>
                      )}
                      {['text', 'barcode', 'password', 'integer', 'real'].includes(selectedField.type) && (
                        <div className="space-y-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)]/60 p-3">
                          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                            Auto-Default &amp; Random Generator
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                                Auto-generate mode
                              </label>
                              <select
                                value={selectedField.options?.autoGenerate || 'none'}
                                onChange={(e) =>
                                  updateFieldOptions(selectedField.id, {
                                    autoGenerate: e.target.value as
                                      | 'none'
                                      | 'random_number'
                                      | 'random_string'
                                      | 'random_password'
                                      | 'uuid',
                                  })
                                }
                                className={INPUT_SM}
                              >
                                <option value="none">None</option>
                                <option value="random_password">Random password (mixed chars)</option>
                                <option value="random_string">Random characters / code</option>
                                <option value="random_number">Random number range</option>
                                <option value="uuid">UUID</option>
                              </select>
                            </div>
                            {selectedField.options?.autoGenerate === 'random_number' ? (
                              <div className="grid grid-cols-2 gap-1.5">
                                <div>
                                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">Min #</label>
                                  <input
                                    type="number"
                                    value={selectedField.options?.autoGenMinNum ?? 1000}
                                    onChange={(e) =>
                                      updateFieldOptions(selectedField.id, {
                                        autoGenMinNum: Number(e.target.value),
                                      })
                                    }
                                    className={`${INPUT_SM} font-mono`}
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">Max #</label>
                                  <input
                                    type="number"
                                    value={selectedField.options?.autoGenMaxNum ?? 999999}
                                    onChange={(e) =>
                                      updateFieldOptions(selectedField.id, {
                                        autoGenMaxNum: Number(e.target.value),
                                      })
                                    }
                                    className={`${INPUT_SM} font-mono`}
                                  />
                                </div>
                              </div>
                            ) : selectedField.options?.autoGenerate &&
                              selectedField.options.autoGenerate !== 'none' &&
                              selectedField.options.autoGenerate !== 'uuid' ? (
                              <div className="grid grid-cols-2 gap-1.5">
                                <div>
                                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">Min len</label>
                                  <input
                                    type="number"
                                    min="3"
                                    max="64"
                                    value={selectedField.options?.autoGenMinLength ?? selectedField.options?.autoGenLength ?? 8}
                                    onChange={(e) =>
                                      updateFieldOptions(selectedField.id, {
                                        autoGenMinLength: Number(e.target.value),
                                      })
                                    }
                                    className={`${INPUT_SM} font-mono`}
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">Max len</label>
                                  <input
                                    type="number"
                                    min="3"
                                    max="64"
                                    value={selectedField.options?.autoGenMaxLength ?? selectedField.options?.autoGenLength ?? 16}
                                    onChange={(e) =>
                                      updateFieldOptions(selectedField.id, {
                                        autoGenMaxLength: Number(e.target.value),
                                      })
                                    }
                                    className={`${INPUT_SM} font-mono`}
                                  />
                                </div>
                              </div>
                            ) : null}
                          </div>

                          {(selectedField.options?.autoGenerate === 'random_password' ||
                            selectedField.options?.autoGenerate === 'random_string') && (
                            <div className="flex flex-wrap gap-3 text-[11.5px] text-[var(--text-secondary)]">
                              <label className="inline-flex items-center gap-1 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={selectedField.options?.autoGenIncludeUpper !== false}
                                  onChange={(e) => updateFieldOptions(selectedField.id, { autoGenIncludeUpper: e.target.checked })}
                                />
                                A–Z
                              </label>
                              <label className="inline-flex items-center gap-1 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={selectedField.options?.autoGenIncludeLower !== false}
                                  onChange={(e) => updateFieldOptions(selectedField.id, { autoGenIncludeLower: e.target.checked })}
                                />
                                a–z
                              </label>
                              <label className="inline-flex items-center gap-1 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={selectedField.options?.autoGenIncludeDigits !== false}
                                  onChange={(e) => updateFieldOptions(selectedField.id, { autoGenIncludeDigits: e.target.checked })}
                                />
                                0–9
                              </label>
                              <label className="inline-flex items-center gap-1 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(selectedField.options?.autoGenIncludeSymbols)}
                                  onChange={(e) => updateFieldOptions(selectedField.id, { autoGenIncludeSymbols: e.target.checked })}
                                />
                                !@#
                              </label>
                            </div>
                          )}

                          <label className="flex items-center gap-2 text-[11.5px] text-[var(--text-secondary)] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selectedField.options?.enablePasswordGenTile !== false}
                              onChange={(e) => updateFieldOptions(selectedField.id, { enablePasswordGenTile: e.target.checked })}
                              className="accent-[var(--accent)]"
                            />
                            <span>Show quick &ldquo;Generate&rdquo; button in form entry</span>
                          </label>
                        </div>
                      )}
                      {['integer', 'real', 'range'].includes(selectedField.type) && (
                        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)]/60 p-3 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                              Number Data Validation
                            </span>
                            {selectedField.options?.numberValidation && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateFieldOptions(selectedField.id, { numberValidation: undefined })
                                }
                                className="text-[11px] text-[var(--danger)] hover:underline"
                              >
                                Clear
                              </button>
                            )}
                          </div>
                          <select
                            value={selectedField.options?.numberValidation?.op || ''}
                            onChange={(e) => {
                              const op = e.target.value as NumberValidationOp | '';
                              updateFieldOptions(selectedField.id, {
                                numberValidation: op
                                  ? {
                                      ...(selectedField.options?.numberValidation || {}),
                                      op,
                                    }
                                  : undefined,
                              });
                            }}
                            className={INPUT_SM}
                          >
                            <option value="">No validation rule</option>
                            <option value="gt">Greater than (&gt;)</option>
                            <option value="gte">Greater than or equal (&gt;=)</option>
                            <option value="lt">Less than (&lt;)</option>
                            <option value="lte">Less than or equal (&lt;=)</option>
                            <option value="eq">Equal to (=)</option>
                            <option value="neq">Not equal to (!=)</option>
                            <option value="between">Between (inclusive)</option>
                            <option value="not_between">Not between</option>
                            <option value="contains">Contains digits/text</option>
                            <option value="not_contains">Does not contain</option>
                          </select>
                          {selectedField.options?.numberValidation?.op && (
                            <>
                              <div className="grid grid-cols-2 gap-2">
                                <input
                                  type="text"
                                  value={selectedField.options.numberValidation.value || ''}
                                  onChange={(e) =>
                                    updateFieldOptions(selectedField.id, {
                                      numberValidation: {
                                        ...selectedField.options!.numberValidation!,
                                        value: e.target.value,
                                      },
                                    })
                                  }
                                  placeholder={
                                    selectedField.options.numberValidation.op === 'between' ||
                                    selectedField.options.numberValidation.op === 'not_between'
                                      ? 'Min value'
                                      : 'Value'
                                  }
                                  className={`${INPUT_SM} font-mono`}
                                />
                                {(selectedField.options.numberValidation.op === 'between' ||
                                  selectedField.options.numberValidation.op === 'not_between') && (
                                  <input
                                    type="text"
                                    value={selectedField.options.numberValidation.value2 || ''}
                                    onChange={(e) =>
                                      updateFieldOptions(selectedField.id, {
                                        numberValidation: {
                                          ...selectedField.options!.numberValidation!,
                                          value2: e.target.value,
                                        },
                                      })
                                    }
                                    placeholder="Max value"
                                    className={`${INPUT_SM} font-mono`}
                                  />
                                )}
                              </div>
                              <input
                                type="text"
                                value={selectedField.options.numberValidation.message || ''}
                                onChange={(e) =>
                                  updateFieldOptions(selectedField.id, {
                                    numberValidation: {
                                      ...selectedField.options!.numberValidation!,
                                      message: e.target.value,
                                    },
                                  })
                                }
                                placeholder="Optional custom error message..."
                                className={INPUT_SM}
                              />
                            </>
                          )}
                        </div>
                      )}

                      {/* Universal Validity / Validation Rules (ALL editable field types) */}
                      {!['formula', 'lookup', 'rollup'].includes(selectedField.type) && (() => {
                        const rules: FieldValidationRule[] = selectedField.options?.validationRules || [];
                        const setRules = (next: FieldValidationRule[]) =>
                          updateFieldOptions(selectedField.id, { validationRules: next });
                        return (
                          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)]/60 p-3 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)] inline-flex items-center gap-1.5">
                                Validity / Validation Rules
                                <InfoTooltip text="Add one or more validation rules (between, min/max, contains, regex pattern, length, allowed list, and more). Checked live in forms and on save." />
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setRules([
                                    ...rules,
                                    { id: uid('val'), op: 'contains', value: '', message: '' },
                                  ])
                                }
                                className="h-6 px-2 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" /> Add rule
                              </button>
                            </div>
                            {rules.length === 0 ? (
                              <p className="text-[11.5px] text-[var(--text-faint)]">
                                No custom validity rules yet. Add rules for ranges, comparisons, text checks, or regex patterns.
                              </p>
                            ) : (
                              <div className="space-y-2.5">
                                {rules.map((rule, rIdx) => {
                                  const meta =
                                    FIELD_VALIDATION_OP_OPTIONS.find((o) => o.op === rule.op) ||
                                    FIELD_VALIDATION_OP_OPTIONS[0];
                                  return (
                                    <div
                                      key={rule.id || rIdx}
                                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 space-y-2"
                                    >
                                      <div className="flex items-center gap-1.5">
                                        <select
                                          value={rule.op}
                                          onChange={(e) => {
                                            const op = e.target.value as FieldValidationOp;
                                            setRules(
                                              rules.map((r, i) => (i === rIdx ? { ...r, op } : r))
                                            );
                                          }}
                                          className={`${INPUT_SM} flex-1 min-w-0`}
                                        >
                                          {FIELD_VALIDATION_OP_OPTIONS.map((opt) => (
                                            <option key={opt.op} value={opt.op}>
                                              {opt.label}
                                            </option>
                                          ))}
                                        </select>
                                        <button
                                          type="button"
                                          onClick={() => setRules(rules.filter((_, i) => i !== rIdx))}
                                          className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer shrink-0"
                                          aria-label="Remove rule"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                      {meta.needsValue && (
                                        <div className={meta.needsValue2 ? 'grid grid-cols-2 gap-1.5' : ''}>
                                          <input
                                            type="text"
                                            value={rule.value || ''}
                                            onChange={(e) =>
                                              setRules(
                                                rules.map((r, i) =>
                                                  i === rIdx ? { ...r, value: e.target.value } : r
                                                )
                                              )
                                            }
                                            placeholder={
                                              meta.needsValue2
                                                ? 'Min / From'
                                                : meta.hint || 'Value'
                                            }
                                            className={`${INPUT_SM} font-mono text-[11.5px]`}
                                          />
                                          {meta.needsValue2 && (
                                            <input
                                              type="text"
                                              value={rule.value2 || ''}
                                              onChange={(e) =>
                                                setRules(
                                                  rules.map((r, i) =>
                                                    i === rIdx ? { ...r, value2: e.target.value } : r
                                                  )
                                                )
                                              }
                                              placeholder="Max / To"
                                              className={`${INPUT_SM} font-mono text-[11.5px]`}
                                            />
                                          )}
                                        </div>
                                      )}
                                      <div className="flex items-center gap-2">
                                        <input
                                          type="text"
                                          value={rule.message || ''}
                                          onChange={(e) =>
                                            setRules(
                                              rules.map((r, i) =>
                                                i === rIdx ? { ...r, message: e.target.value } : r
                                              )
                                            )
                                          }
                                          placeholder="Optional custom error message..."
                                          className={`${INPUT_SM} flex-1 min-w-0`}
                                        />
                                        {['eq', 'neq', 'contains', 'not_contains', 'starts_with', 'ends_with', 'regex', 'in_list', 'not_in_list'].includes(rule.op) && (
                                          <label className="inline-flex items-center gap-1 text-[10.5px] text-[var(--text-muted)] shrink-0 cursor-pointer" title="Case-sensitive">
                                            <input
                                              type="checkbox"
                                              checked={Boolean(rule.caseSensitive)}
                                              onChange={(e) =>
                                                setRules(
                                                  rules.map((r, i) =>
                                                    i === rIdx
                                                      ? { ...r, caseSensitive: e.target.checked }
                                                      : r
                                                  )
                                                )
                                              }
                                              className="accent-[var(--accent)]"
                                            />
                                            Aa
                                          </label>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {['text', 'email', 'tel', 'url'].includes(selectedField.type) && (
                        <div className="space-y-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)]/60 p-3">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                            Autocomplete Suggestions
                            <InfoTooltip text="Suggests previously saved values from a column in this library or another library while typing." />
                          </div>
                          <label className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(selectedField.options?.autocompleteEnabled)}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, {
                                  autocompleteEnabled: e.target.checked,
                                  autocompleteSourceFieldKey:
                                    e.target.checked && !selectedField.options?.autocompleteSourceFieldKey
                                      ? selectedField.key
                                      : selectedField.options?.autocompleteSourceFieldKey,
                                })
                              }
                              className="accent-[var(--accent)]"
                            />
                            Suggest values from this library
                          </label>
                          {selectedField.options?.autocompleteEnabled && (
                            <select
                              value={selectedField.options?.autocompleteSourceFieldKey || selectedField.key}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, {
                                  autocompleteSourceFieldKey: e.target.value,
                                })
                              }
                              className={INPUT_SM}
                            >
                              {draftLib.fields
                                .filter((f) => !isLayoutFieldType(f.type))
                                .map((f) => (
                                  <option key={f.id} value={f.key}>
                                    {f.label}
                                  </option>
                                ))}
                            </select>
                          )}

                          <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
                            <label className="block text-[11px] text-[var(--text-muted)]">
                              Or suggest from another library
                            </label>
                            <div className="grid grid-cols-2 gap-2">
                              <select
                                value={selectedField.options?.autocompleteSource?.libraryId || ''}
                                onChange={(e) =>
                                  updateFieldOptions(selectedField.id, {
                                    autocompleteSource: e.target.value
                                      ? { libraryId: e.target.value, fieldKey: '' }
                                      : undefined,
                                  })
                                }
                                className={INPUT_SM}
                              >
                                <option value="">None</option>
                                {otherLibraries.map((l) => (
                                  <option key={l.id} value={l.id}>
                                    {l.name}
                                  </option>
                                ))}
                              </select>
                              {selectedField.options?.autocompleteSource?.libraryId && (
                                <select
                                  value={selectedField.options.autocompleteSource.fieldKey || ''}
                                  onChange={(e) =>
                                    updateFieldOptions(selectedField.id, {
                                      autocompleteSource: {
                                        libraryId:
                                          selectedField.options!.autocompleteSource!.libraryId,
                                        fieldKey: e.target.value,
                                      },
                                    })
                                  }
                                  className={INPUT_SM}
                                >
                                  <option value="">Column...</option>
                                  {(
                                    otherLibraries.find(
                                      (l) =>
                                        l.id ===
                                        selectedField.options?.autocompleteSource?.libraryId
                                    )?.fields || []
                                  )
                                    .filter((f) => !isLayoutFieldType(f.type))
                                    .map((f) => (
                                      <option key={f.id} value={f.key}>
                                        {f.label}
                                      </option>
                                    ))}
                                </select>
                              )}
                            </div>
                          </div>
                        </div>
                      )}

                      <VisualStyleEditor
                        title="Styling"
                        subtitle="Width, height, margin, and colors are relative to the form."
                        value={selectedField.options?.fieldStyle}
                        onChange={(next) =>
                          updateFieldOptions(selectedField.id, { fieldStyle: next })
                        }
                      />
                    </div>
                  )}

                  {/* VISIBILITY / DEPENDENCY RULE (ALL FIELD TYPES) */}
                  <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                        Visibility Dependency
                      </span>
                      {selectedField.options?.visibilityRule?.fieldKey && (
                        <button
                          type="button"
                          onClick={() =>
                            updateFieldOptions(selectedField.id, { visibilityRule: undefined })
                          }
                          className="text-[11px] text-[var(--danger)] hover:underline"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-[var(--text-faint)] leading-snug">
                      Only show this field in forms when another field matches a condition.
                    </p>
                    <select
                      value={selectedField.options?.visibilityRule?.fieldKey || ''}
                      onChange={(e) => {
                        const key = e.target.value;
                        if (!key) {
                          updateFieldOptions(selectedField.id, { visibilityRule: undefined });
                        } else {
                          updateFieldOptions(selectedField.id, {
                            visibilityRule: {
                              fieldKey: key,
                              op: selectedField.options?.visibilityRule?.op || 'is_not_empty',
                              value: selectedField.options?.visibilityRule?.value || '',
                            },
                          });
                        }
                      }}
                      className={INPUT_SM}
                    >
                      <option value="">Always visible</option>
                      {draftLib.fields
                        .filter((f) => f.id !== selectedField.id && !isLayoutFieldType(f.type))
                        .map((f) => (
                          <option key={f.id} value={f.key}>
                            Show when "{f.label}"…
                          </option>
                        ))}
                    </select>
                    {selectedField.options?.visibilityRule?.fieldKey && (() => {
                      const op = selectedField.options.visibilityRule.op;
                      const needsVal = ['eq', 'neq', 'contains', 'gt', 'lt'].includes(op);
                      return (
                        <div className="space-y-2">
                          <select
                            value={op}
                            onChange={(e) =>
                              updateFieldOptions(selectedField.id, {
                                visibilityRule: {
                                  ...selectedField.options!.visibilityRule!,
                                  op: e.target.value as VisibilityOp,
                                },
                              })
                            }
                            className={INPUT_SM}
                          >
                            <option value="is_not_empty">is not empty</option>
                            <option value="is_empty">is empty</option>
                            <option value="eq">equals</option>
                            <option value="neq">does not equal</option>
                            <option value="contains">contains</option>
                            <option value="gt">is greater than</option>
                            <option value="lt">is less than</option>
                            <option value="is_true">is checked / Yes</option>
                            <option value="is_false">is unchecked / No</option>
                          </select>
                          {needsVal && (
                            <input
                              type="text"
                              value={selectedField.options.visibilityRule.value || ''}
                              onChange={(e) =>
                                updateFieldOptions(selectedField.id, {
                                  visibilityRule: {
                                    ...selectedField.options!.visibilityRule!,
                                    value: e.target.value,
                                  },
                                })
                              }
                              placeholder="Value to match…"
                              className={INPUT_SM}
                            />
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  {/* VALUE DEPENDENCY RULES */}
                  {!isLayoutFieldType(selectedField.type) &&
                    !['formula', 'lookup', 'rollup'].includes(selectedField.type) && (() => {
                      const rawRules: FieldValueRule[] =
                        selectedField.options?.valueRules && selectedField.options.valueRules.length > 0
                          ? selectedField.options.valueRules
                          : selectedField.options?.valueRule?.fieldKey
                            ? [selectedField.options.valueRule]
                            : [];
                      const otherDataFields = draftLib.fields.filter(
                        (f) => f.id !== selectedField.id && !isLayoutFieldType(f.type)
                      );
                      const setRules = (next: FieldValueRule[]) => {
                        updateFieldOptions(selectedField.id, {
                          valueRules: next.length > 0 ? next : undefined,
                          valueRule: undefined,
                        });
                      };
                      const updateRuleAt = (idx: number, patch: Partial<FieldValueRule>) => {
                        setRules(rawRules.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
                      };
                      return (
                        <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                              Value Dependency
                            </span>
                            <div className="flex items-center gap-2">
                              {rawRules.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setRules([])}
                                  className="text-[11px] text-[var(--danger)] hover:underline"
                                >
                                  Clear
                                </button>
                              )}
                              {otherDataFields.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRules([
                                      ...rawRules,
                                      {
                                        id: uid('vr'),
                                        fieldKey: otherDataFields[0].key,
                                        op: 'is_not_empty',
                                        value: '',
                                        action: 'set_value',
                                        targetValue: '',
                                      },
                                    ])
                                  }
                                  className="text-[11px] font-medium text-[var(--accent)] hover:underline inline-flex items-center gap-0.5"
                                >
                                  <Plus className="w-3 h-3" />
                                  Add rule
                                </button>
                              )}
                            </div>
                          </div>
                          <p className="text-[11px] text-[var(--text-faint)] leading-snug">
                            Automatically set, copy, clear, require, or lock this field depending on another field&apos;s value.
                          </p>
                          {rawRules.length === 0 ? (
                            <div className="text-[11px] text-[var(--text-faint)] italic">
                              No value dependency rules configured.
                            </div>
                          ) : (
                            <div className="space-y-2.5">
                              {rawRules.map((rule, idx) => {
                                const needsCondVal = ['eq', 'neq', 'contains', 'gt', 'lt'].includes(rule.op);
                                const needsActionText =
                                  rule.action === 'set_value' || rule.action === 'append_text';
                                const needsSourceField = rule.action === 'copy_from_field';
                                return (
                                  <div
                                    key={rule.id || idx}
                                    className="p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 space-y-2"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                                        Rule {idx + 1}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => setRules(rawRules.filter((_, i) => i !== idx))}
                                        className="text-[11px] text-[var(--danger)] hover:underline inline-flex items-center gap-0.5"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                        Remove
                                      </button>
                                    </div>
                                    <select
                                      value={rule.fieldKey || ''}
                                      onChange={(e) => updateRuleAt(idx, { fieldKey: e.target.value })}
                                      className={INPUT_SM}
                                    >
                                      {otherDataFields.map((f) => (
                                        <option key={f.id} value={f.key}>
                                          When &quot;{f.label}&quot;…
                                        </option>
                                      ))}
                                    </select>
                                    <select
                                      value={rule.op}
                                      onChange={(e) =>
                                        updateRuleAt(idx, { op: e.target.value as VisibilityOp })
                                      }
                                      className={INPUT_SM}
                                    >
                                      <option value="is_not_empty">is not empty</option>
                                      <option value="is_empty">is empty</option>
                                      <option value="eq">equals</option>
                                      <option value="neq">does not equal</option>
                                      <option value="contains">contains</option>
                                      <option value="gt">is greater than</option>
                                      <option value="lt">is less than</option>
                                      <option value="is_true">is checked / Yes</option>
                                      <option value="is_false">is unchecked / No</option>
                                    </select>
                                    {needsCondVal && (
                                      <input
                                        type="text"
                                        value={rule.value || ''}
                                        onChange={(e) => updateRuleAt(idx, { value: e.target.value })}
                                        placeholder="Condition value to match…"
                                        className={INPUT_SM}
                                      />
                                    )}
                                    <select
                                      value={rule.action}
                                      onChange={(e) =>
                                        updateRuleAt(idx, {
                                          action: e.target.value as ValueRuleAction,
                                        })
                                      }
                                      className={INPUT_SM}
                                    >
                                      <option value="set_value">Set this field&apos;s value to…</option>
                                      <option value="copy_from_field">Copy value from field…</option>
                                      <option value="append_text">Append text to this field…</option>
                                      <option value="clear_value">Clear this field&apos;s value</option>
                                      <option value="make_required">Make this field required</option>
                                      <option value="make_readonly">Make this field read-only</option>
                                    </select>
                                    {needsActionText && (
                                      <input
                                        type="text"
                                        value={rule.targetValue || ''}
                                        onChange={(e) =>
                                          updateRuleAt(idx, { targetValue: e.target.value })
                                        }
                                        placeholder={
                                          rule.action === 'append_text'
                                            ? 'Text to append…'
                                            : 'Value to set…'
                                        }
                                        className={INPUT_SM}
                                      />
                                    )}
                                    {needsSourceField && (
                                      <select
                                        value={rule.sourceFieldKey || ''}
                                        onChange={(e) =>
                                          updateRuleAt(idx, { sourceFieldKey: e.target.value })
                                        }
                                        className={INPUT_SM}
                                      >
                                        <option value="">— Select source field —</option>
                                        {otherDataFields.map((f) => (
                                          <option key={f.id} value={f.key}>
                                            Copy from &quot;{f.label}&quot;
                                          </option>
                                        ))}
                                      </select>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                </>
              )}
            </div>
            </div>
          </div>
        ) : (
          /* LIBRARY SETTINGS TAB */
          <div className="flex-1 min-h-0 overflow-y-auto touch-pan-y p-4 sm:p-6 pb-10">
            <div className="max-w-2xl mx-auto w-full space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                  Library name
                </label>
                <input
                  type="text"
                  value={draftLib.name}
                  onChange={(e) => setDraftLib({ ...draftLib, name: e.target.value })}
                  className={INPUT_SM}
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                  Single record label
                </label>
                <input
                  type="text"
                  value={draftLib.singularName}
                  onChange={(e) => setDraftLib({ ...draftLib, singularName: e.target.value })}
                  className={INPUT_SM}
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                  Group
                </label>
                {(() => {
                  const existingGroups = Array.from(
                    new Set(
                      [
                        'My Libraries',
                        ...customGroupNames,
                        ...allLibraries.filter((l) => !l.isStarter).map((l) => l.group),
                      ]
                        .map((g) => (g || '').trim())
                        .filter(Boolean)
                    )
                  ).sort((a, b) => {
                    if (a === 'My Libraries') return -1;
                    if (b === 'My Libraries') return 1;
                    return a.localeCompare(b);
                  });
                  const matchesExisting = existingGroups.includes(draftLib.group.trim());
                  return (
                    <div className="space-y-1.5">
                      <select
                        value={matchesExisting ? draftLib.group.trim() : '__custom__'}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v !== '__custom__') {
                            setDraftLib({ ...draftLib, group: v });
                          }
                        }}
                        aria-label="Choose existing group"
                        className={INPUT_SM}
                      >
                        {existingGroups.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                        <option value="__custom__">+ Create / custom group…</option>
                      </select>
                      <input
                        type="text"
                        value={draftLib.group}
                        onChange={(e) => setDraftLib({ ...draftLib, group: e.target.value })}
                        placeholder="Enter group name"
                        className={INPUT_SM}
                      />
                    </div>
                  );
                })()}
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                  Default view
                </label>
                <select
                  value={draftLib.defaultView}
                  onChange={(e) =>
                    setDraftLib({ ...draftLib, defaultView: e.target.value as ViewMode })
                  }
                  className={INPUT_SM}
                >
                  <option value="table">Table</option>
                  <option value="kanban">Kanban Board</option>
                  <option value="gallery">Cards / Gallery</option>
                  <option value="calendar">Calendar</option>
                  <option value="timeline">Timeline / Gantt</option>
                  <option value="charts">Charts</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                  Description
                </label>
                <input
                  type="text"
                  value={draftLib.description}
                  onChange={(e) => setDraftLib({ ...draftLib, description: e.target.value })}
                  className={INPUT_SM}
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                  Kanban grouping field
                </label>
                <select
                  value={draftLib.kanbanFieldKey || ''}
                  onChange={(e) =>
                    setDraftLib({ ...draftLib, kanbanFieldKey: e.target.value || undefined })
                  }
                  className={INPUT_SM}
                >
                  <option value="">Auto (first choice field)</option>
                  {selectFields.map((f) => (
                    <option key={f.id} value={f.key}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                  Calendar date field
                </label>
                <select
                  value={draftLib.calendarFieldKey || ''}
                  onChange={(e) =>
                    setDraftLib({ ...draftLib, calendarFieldKey: e.target.value || undefined })
                  }
                  className={INPUT_SM}
                >
                  <option value="">Auto (first date field)</option>
                  {dateFields.map((f) => (
                    <option key={f.id} value={f.key}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                  Split view — left field (list)
                </label>
                <select
                  value={draftLib.splitLeftFieldKey || ''}
                  onChange={(e) =>
                    setDraftLib({ ...draftLib, splitLeftFieldKey: e.target.value || undefined })
                  }
                  className={INPUT_SM}
                >
                  <option value="">Auto (primary field)</option>
                  {draftLib.fields.filter((f) => !isLayoutFieldType(f.type)).map((f) => (
                    <option key={f.id} value={f.key}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                  Split view — right field (detail)
                </label>
                <select
                  value={draftLib.splitRightFieldKey || ''}
                  onChange={(e) =>
                    setDraftLib({ ...draftLib, splitRightFieldKey: e.target.value || undefined })
                  }
                  className={INPUT_SM}
                >
                  <option value="">Auto (second field)</option>
                  {draftLib.fields.filter((f) => !isLayoutFieldType(f.type)).map((f) => (
                    <option key={f.id} value={f.key}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Portfolio / Public Portal Sharing Config */}
            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)]/60 p-3.5 space-y-3">
              <label className="flex items-center gap-2 text-[12.5px] font-semibold text-[var(--text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(draftLib.isPortfolio)}
                  onChange={(e) =>
                    setDraftLib({ ...draftLib, isPortfolio: e.target.checked })
                  }
                  className="accent-[var(--accent)]"
                />
                <span>Enable Portfolio Library Sharing (Public Forms, Reports &amp; Portal Login)</span>
              </label>
              <p className="text-[11.5px] text-[var(--text-muted)]">
                Only libraries marked as Portfolio can publish public forms, public reports, or credential-gated portals.
                Portal passwords are SHA-256 hashed before publishing.
              </p>
              {draftLib.isPortfolio && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11.5px] font-medium text-[var(--text-secondary)] mb-1">
                      Username field
                    </label>
                    <select
                      value={draftLib.portfolioUsernameFieldKey || ''}
                      onChange={(e) =>
                        setDraftLib({
                          ...draftLib,
                          portfolioUsernameFieldKey: e.target.value || undefined,
                        })
                      }
                      className={INPUT_SM}
                    >
                      <option value="">— Select username field —</option>
                      {draftLib.fields.filter((f) => !isLayoutFieldType(f.type)).map((f) => (
                        <option key={f.id} value={f.key}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11.5px] font-medium text-[var(--text-secondary)] mb-1">
                      Password field
                    </label>
                    <select
                      value={draftLib.portfolioPasswordFieldKey || ''}
                      onChange={(e) =>
                        setDraftLib({
                          ...draftLib,
                          portfolioPasswordFieldKey: e.target.value || undefined,
                        })
                      }
                      className={INPUT_SM}
                    >
                      <option value="">— Select password field —</option>
                      {draftLib.fields.filter((f) => !isLayoutFieldType(f.type)).map((f) => (
                        <option key={f.id} value={f.key}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5">
                  Icon
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {LIBRARY_ICON_OPTIONS.map((opt) => (
                    <button
                      key={opt.name}
                      type="button"
                      onClick={() => setDraftLib({ ...draftLib, icon: opt.name })}
                      className={`w-8 h-8 rounded-lg flex items-center justify-center border ${
                        draftLib.icon === opt.name
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border-default)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <LibraryIcon name={opt.name} className="w-4 h-4" />
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[12px] font-medium text-[var(--text-secondary)]">
                    Accent color
                  </label>
                  <span className="text-[11px] font-mono text-[var(--text-muted)] uppercase">
                    {draftLib.color}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 items-center">
                  {LIBRARY_COLORS.map((hex) => {
                    const active = draftLib.color.toLowerCase() === hex.toLowerCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setDraftLib({ ...draftLib, color: hex })}
                        className={`w-6 h-6 rounded-full flex items-center justify-center cursor-pointer ${
                          active ? 'ring-2 ring-offset-2 ring-[var(--accent)]' : 'hover:scale-105'
                        }`}
                        style={{ backgroundColor: hex }}
                        title={hex}
                      >
                        {active && <Check className="w-3.5 h-3.5 text-white mx-auto" />}
                      </button>
                    );
                  })}
                  <label
                    title="Pick any custom accent color"
                    className={`relative h-6 px-2 rounded-full border flex items-center gap-1 text-[11px] font-medium cursor-pointer ${
                      !LIBRARY_COLORS.some((h) => h.toLowerCase() === draftLib.color.toLowerCase())
                        ? 'border-[var(--accent)] ring-2 ring-offset-1 ring-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--accent)]'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                      style={{ backgroundColor: draftLib.color }}
                    />
                    <span>Custom</span>
                    <input
                      type="color"
                      value={/^#[0-9a-f]{6}$/i.test(draftLib.color) ? draftLib.color : '#1d5ce0'}
                      onChange={(e) => setDraftLib({ ...draftLib, color: e.target.value })}
                      aria-label="Custom accent color picker"
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                    />
                  </label>
                </div>
              </div>
            </div>

            {/* Form Styling */}
            <div className="p-4 rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] space-y-3">
              <div>
                <div className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                  Form Styling
                </div>
                <p className="text-[12px] text-[var(--text-muted)] mt-0.5">
                  Customize how this library&apos;s entry form looks using visual controls (no manual CSS needed).
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">Background</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      value={draftLib.formTheme?.bgColor || '#ffffff'}
                      onChange={(e) =>
                        setDraftLib((prev) => ({
                          ...prev,
                          formTheme: { ...(prev.formTheme || {}), bgColor: e.target.value },
                        }))
                      }
                      className="w-7 h-7 p-0 border border-[var(--border-default)] rounded cursor-pointer shrink-0"
                    />
                    <input
                      type="text"
                      value={draftLib.formTheme?.bgColor || ''}
                      onChange={(e) =>
                        setDraftLib((prev) => ({
                          ...prev,
                          formTheme: { ...(prev.formTheme || {}), bgColor: e.target.value || undefined },
                        }))
                      }
                      placeholder="Auto"
                      className={`${INPUT_SM} font-mono text-[11px]`}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">Label color</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      value={draftLib.formTheme?.labelColor || '#475569'}
                      onChange={(e) =>
                        setDraftLib((prev) => ({
                          ...prev,
                          formTheme: { ...(prev.formTheme || {}), labelColor: e.target.value },
                        }))
                      }
                      className="w-7 h-7 p-0 border border-[var(--border-default)] rounded cursor-pointer shrink-0"
                    />
                    <input
                      type="text"
                      value={draftLib.formTheme?.labelColor || ''}
                      onChange={(e) =>
                        setDraftLib((prev) => ({
                          ...prev,
                          formTheme: { ...(prev.formTheme || {}), labelColor: e.target.value || undefined },
                        }))
                      }
                      placeholder="Auto"
                      className={`${INPUT_SM} font-mono text-[11px]`}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">Accent color</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      value={draftLib.formTheme?.accentColor || draftLib.color || '#1d5ce0'}
                      onChange={(e) =>
                        setDraftLib((prev) => ({
                          ...prev,
                          formTheme: { ...(prev.formTheme || {}), accentColor: e.target.value },
                        }))
                      }
                      className="w-7 h-7 p-0 border border-[var(--border-default)] rounded cursor-pointer shrink-0"
                    />
                    <input
                      type="text"
                      value={draftLib.formTheme?.accentColor || ''}
                      onChange={(e) =>
                        setDraftLib((prev) => ({
                          ...prev,
                          formTheme: { ...(prev.formTheme || {}), accentColor: e.target.value || undefined },
                        }))
                      }
                      placeholder="Auto"
                      className={`${INPUT_SM} font-mono text-[11px]`}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">Radius</label>
                  <input
                    type="text"
                    value={draftLib.formTheme?.borderRadius || ''}
                    onChange={(e) =>
                      setDraftLib((prev) => ({
                        ...prev,
                        formTheme: { ...(prev.formTheme || {}), borderRadius: e.target.value || undefined },
                      }))
                    }
                    placeholder="10px"
                    className={`${INPUT_SM} font-mono text-[11px]`}
                  />
                </div>
              </div>

              <VisualStyleEditor
                title="Form Container Styling"
                subtitle="Applies across the entire record entry form."
                value={draftLib.formStyle}
                onChange={(next) => setDraftLib((prev) => ({ ...prev, formStyle: next }))}
              />

              <div
                className="p-3 border border-[var(--border-subtle)] rounded-lg bg-[var(--bg-surface)] space-y-1.5 fb-styled-field"
                style={{
                  backgroundColor: draftLib.formTheme?.bgColor || undefined,
                  borderRadius: draftLib.formTheme?.borderRadius || undefined,
                  ...fieldStyleToCss(draftLib.formStyle),
                }}
              >
                <div
                  className="text-[11px] font-semibold uppercase tracking-[0.05em]"
                  style={{ color: draftLib.formTheme?.labelColor || undefined }}
                >
                  Live Form Preview
                </div>
                <div className="text-[12.5px] text-[var(--text-primary)]">
                  Sample field label &amp; value styling for <strong>{draftLib.name}</strong>.
                </div>
                <div
                  className="inline-block px-2.5 py-1 rounded text-[11px] font-semibold text-white"
                  style={{ backgroundColor: draftLib.formTheme?.accentColor || draftLib.color }}
                >
                  Save button preview
                </div>
              </div>
            </div>

            {/* Optional Password Protection */}
            <div className="p-4 rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] space-y-3">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="text-[13.5px] font-semibold text-[var(--text-primary)] flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-[var(--accent)]" />
                    {draftLib.passwordHash ? 'Password protection enabled' : 'Optional password protection'}
                  </div>
                  <p className="text-[12px] text-[var(--text-muted)] mt-0.5">
                    Protect this library with a salted SHA-256 password hash before viewing or editing records.
                  </p>
                </div>
                {draftLib.passwordHash && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftLib({ ...draftLib, passwordHash: undefined });
                      setPwNotice('Password removed. Save Design to apply.');
                    }}
                    className="h-8 px-3 rounded-lg border border-[var(--danger)]/40 text-[var(--danger)] hover:bg-[var(--danger-soft)] text-[12px] font-medium shrink-0"
                  >
                    Remove
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    setPwNotice(null);
                  }}
                  placeholder={draftLib.passwordHash ? 'Enter new password to change...' : 'Set library password (min 4 chars)...'}
                  className="flex-1 min-w-[200px] h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="button"
                  disabled={newPassword.length < 4}
                  onClick={async () => {
                    const hash = await hashLibraryPassword(newPassword);
                    setDraftLib((prev) => ({ ...prev, passwordHash: hash }));
                    setNewPassword('');
                    setPwNotice('Password set! Click Save Design to apply.');
                  }}
                  className="h-8 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 text-white text-[12px] font-semibold shrink-0"
                >
                  {draftLib.passwordHash ? 'Update Password' : 'Set Password'}
                </button>
              </div>
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 flex items-start gap-2 text-[11.5px] text-amber-800 dark:text-amber-300 leading-relaxed">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  <strong>Important:</strong> Passwords cannot be recovered or reset. If you forget the password for this library, you will need to delete the library in Settings.
                </span>
              </div>
              {pwNotice && <p className="text-[12px] text-[var(--success)]">{pwNotice}</p>}
            </div>

            {/* Lock / Unlock structure */}
            <div className="p-4 rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] flex items-center justify-between gap-4">
              <div>
                <div className="text-[13.5px] font-semibold text-[var(--text-primary)] flex items-center gap-2">
                  {draftLib.lockStructure ? (
                    <Lock className="w-4 h-4 text-amber-500" />
                  ) : (
                    <Unlock className="w-4 h-4 text-[var(--text-muted)]" />
                  )}
                  {draftLib.lockStructure ? 'Structure locked' : 'Structure unlocked'}
                </div>
                <p className="text-[12px] text-[var(--text-muted)] mt-0.5">
                  Prevent adding, reordering, duplicating, or deleting fields until unlocked.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setDraftLib({ ...draftLib, lockStructure: !draftLib.lockStructure })
                }
                className="h-8 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] shrink-0"
              >
                {draftLib.lockStructure ? 'Unlock' : 'Lock'}
              </button>
            </div>

            {/* Lock / Unlock deletion */}
            <div className="p-4 rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] flex items-center justify-between gap-4">
              <div>
                <div className="text-[13.5px] font-semibold text-[var(--text-primary)] flex items-center gap-2">
                  {draftLib.locked ? (
                    <Lock className="w-4 h-4 text-amber-500" />
                  ) : (
                    <Unlock className="w-4 h-4 text-[var(--text-muted)]" />
                  )}
                  {draftLib.locked ? 'Deletion protected (Locked)' : 'Deletion unlocked'}
                </div>
                <p className="text-[12px] text-[var(--text-muted)] mt-0.5">
                  Lock a library to prevent accidental deletion in Design Mode or Settings.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDraftLib({ ...draftLib, locked: !draftLib.locked })}
                className="h-8 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] shrink-0"
              >
                {draftLib.locked ? 'Unlock' : 'Lock'}
              </button>
            </div>

            {onCopyLibrary && (
              <div className="p-4 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                    Copy library
                  </div>
                  <p className="text-[12px] text-[var(--text-muted)]">
                    Create a duplicate of &ldquo;{draftLib.name}&rdquo; with its structure only, or include all {recordCount} records.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onCopyLibrary(draftLib, { includeRecords: false });
                      onClose();
                    }}
                    className="h-8 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer whitespace-nowrap"
                  >
                    Copy structure
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onCopyLibrary(draftLib, { includeRecords: true });
                      onClose();
                    }}
                    className="h-8 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12px] font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Copy with records
                  </button>
                </div>
              </div>
            )}

            {/* Danger zone */}
            <div className="p-4 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-soft)]/50 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-[13.5px] font-semibold text-[var(--danger)]">
                    Delete library
                  </div>
                  <p className="text-[12px] text-[var(--text-secondary)]">
                    {draftLib.locked
                      ? 'Unlock this library above before deleting it.'
                      : `Removes "${draftLib.name}" and all ${recordCount} records.`}
                  </p>
                </div>
                {!confirmDelete && (
                  <button
                    type="button"
                    disabled={Boolean(draftLib.locked)}
                    onClick={() => setConfirmDelete(true)}
                    className="h-8 px-3 rounded-lg bg-[var(--danger)] text-white text-[12.5px] font-medium disabled:opacity-40 shrink-0"
                  >
                    Delete
                  </button>
                )}
              </div>
              {confirmDelete && !draftLib.locked && (
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--danger)]/20">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="h-8 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] text-[12.5px] font-medium text-[var(--text-primary)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteLibrary(draftLib.id)}
                    className="h-8 px-3 rounded-lg bg-[var(--danger)] text-white text-[12.5px] font-semibold"
                  >
                    Confirm Delete
                  </button>
                </div>
              )}
            </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
