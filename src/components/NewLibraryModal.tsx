/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Check, FolderPlus, Pipette, Plus, Search, X } from 'lucide-react';
import {
  LIBRARY_TEMPLATES,
  LibraryTemplate,
  TEMPLATE_CATEGORIES,
  TemplateCategory,
} from '../data/libraryTemplates';
import {
  CellValue,
  LIBRARY_COLORS,
  LibraryDef,
  LibraryIconName,
  uid,
} from '../types/database';
import { LIBRARY_ICON_OPTIONS, LibraryIcon } from './LibraryIcon';

const NEW_GROUP_SENTINEL = '__create_new_group__';

interface NewLibraryModalProps {
  initialTemplateId?: string;
  initialGroup?: string;
  existingGroups: string[];
  onClose: () => void;
  onCreate: (lib: LibraryDef, sampleRecords?: Array<Record<string, CellValue>>) => void;
}

export function NewLibraryModal({
  initialTemplateId,
  initialGroup,
  existingGroups,
  onClose,
  onCreate,
}: NewLibraryModalProps) {
  const initialTemplate =
    LIBRARY_TEMPLATES.find((t) => t.id === initialTemplateId) || LIBRARY_TEMPLATES[0];

  const [templateId, setTemplateId] = useState(initialTemplate.id);
  const [templateCategory, setTemplateCategory] = useState<TemplateCategory>('All');
  const [templateSearch, setTemplateSearch] = useState('');
  const [name, setName] = useState(
    initialTemplate.id === 'blank' ? '' : initialTemplate.name
  );
  const [singularName, setSingularName] = useState(
    initialTemplate.id === 'blank' ? 'Record' : initialTemplate.singularName
  );
  const [group, setGroup] = useState(initialGroup || initialTemplate.group || 'My Libraries');
  const [creatingNewGroup, setCreatingNewGroup] = useState(false);
  const [newGroupDraft, setNewGroupDraft] = useState('');
  const [description, setDescription] = useState(initialTemplate.description);
  const [icon, setIcon] = useState<LibraryIconName>(initialTemplate.icon);
  const [color, setColor] = useState(initialTemplate.color);
  const [includeExamples, setIncludeExamples] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const groupSuggestions = useMemo(() => {
    const list = [
      'My Libraries',
      'Operations',
      'Field Work',
      'Sales',
      'Finance',
      'Engineering',
      'Events',
      'Personal',
      ...existingGroups.map((g) => g.trim()).filter(Boolean),
    ];
    if (group.trim()) list.push(group.trim());
    return Array.from(new Set(list));
  }, [existingGroups, group]);

  const filteredTemplates = useMemo(() => {
    const q = templateSearch.trim().toLowerCase();
    return LIBRARY_TEMPLATES.filter((tpl) => {
      if (templateCategory !== 'All' && tpl.category !== templateCategory) return false;
      if (!q) return true;
      return (
        tpl.name.toLowerCase().includes(q) ||
        tpl.description.toLowerCase().includes(q) ||
        tpl.category.toLowerCase().includes(q) ||
        tpl.group.toLowerCase().includes(q)
      );
    });
  }, [templateCategory, templateSearch]);

  const applyTemplate = (tpl: LibraryTemplate) => {
    setTemplateId(tpl.id);
    setName(tpl.id === 'blank' ? '' : tpl.name);
    setSingularName(tpl.singularName);
    if (!creatingNewGroup) {
      setGroup(initialGroup || tpl.group || 'My Libraries');
    }
    setDescription(tpl.description);
    setIcon(tpl.icon);
    setColor(tpl.color);
    setError(null);
  };

  const handleConfirmNewGroup = () => {
    const clean = newGroupDraft.trim();
    if (!clean) return;
    setGroup(clean);
    setNewGroupDraft('');
    setCreatingNewGroup(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Give your library a name.');
      return;
    }
    const resolvedGroup = creatingNewGroup
      ? newGroupDraft.trim() || group.trim() || 'My Libraries'
      : group.trim() || 'My Libraries';
    const tpl = LIBRARY_TEMPLATES.find((t) => t.id === templateId) || LIBRARY_TEMPLATES[0];
    const now = new Date().toISOString();
    const newLib: LibraryDef = {
      id: uid('lib'),
      name: cleanName,
      singularName: singularName.trim() || cleanName.replace(/s$/i, '') || 'Record',
      group: resolvedGroup,
      icon,
      color: /^#[0-9a-f]{3,8}$/i.test(color) ? color : '#1d5ce0',
      description: description.trim() || `${cleanName} library`,
      isStarter: false,
      locked: false,
      defaultView: tpl.defaultView,
      kanbanFieldKey: tpl.kanbanFieldKey,
      calendarFieldKey: tpl.calendarFieldKey,
      fields: tpl.buildFields(),
      createdAt: now,
      updatedAt: now,
    };
    onCreate(
      newLib,
      includeExamples && tpl.sampleRecords && tpl.sampleRecords.length > 0
        ? tpl.sampleRecords
        : undefined
    );
  };

  const isCustomColor = !LIBRARY_COLORS.some(
    (hex) => hex.toLowerCase() === color.toLowerCase()
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 sm:backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Create new library"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[760px] max-h-[92vh] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 shadow-sm"
              style={{ backgroundColor: color }}
            >
              <LibraryIcon name={icon} className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[16px] font-bold text-[var(--text-primary)] truncate">
                Create new library
              </h2>
              <p className="text-[12.5px] text-[var(--text-muted)] truncate">
                Pick from {LIBRARY_TEMPLATES.length} templates or start blank, then customize anytime.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] flex items-center justify-center shrink-0 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Template picker */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-[12px] font-semibold text-[var(--text-secondary)]">
                Template ({filteredTemplates.length})
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="flex items-center gap-1 overflow-x-auto">
                  {TEMPLATE_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setTemplateCategory(cat)}
                      className={`px-2.5 py-1 rounded-md text-[11.5px] font-medium transition-colors cursor-pointer ${
                        templateCategory === cat
                          ? 'bg-[var(--accent)] text-white'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[var(--text-faint)] absolute left-2 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={templateSearch}
                    onChange={(e) => setTemplateSearch(e.target.value)}
                    placeholder="Filter templates..."
                    className="h-7 pl-7 pr-2 w-36 sm:w-44 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[11.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  />
                </div>
              </div>
            </div>

            {filteredTemplates.length === 0 ? (
              <div className="py-6 text-center rounded-xl border border-dashed border-[var(--border-default)] text-[12.5px] text-[var(--text-muted)]">
                No templates match your search.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[250px] overflow-y-auto pr-1">
                {filteredTemplates.map((tpl) => {
                  const active = tpl.id === templateId;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => applyTemplate(tpl)}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border-default)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <div
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0"
                          style={{ backgroundColor: tpl.color }}
                        >
                          <LibraryIcon name={tpl.icon} className="w-3.5 h-3.5" />
                        </div>
                        <div className="flex items-center gap-1">
                          <span className="text-[10px] font-medium text-[var(--text-faint)]">
                            {tpl.category}
                          </span>
                          {active && <Check className="w-3.5 h-3.5 text-[var(--accent)]" />}
                        </div>
                      </div>
                      <div className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">
                        {tpl.name}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] line-clamp-2 mt-0.5 leading-snug">
                        {tpl.description}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {error && (
            <div className="px-3 py-2 rounded-lg bg-[var(--danger-soft)] text-[13px] text-[var(--danger)]">
              {error}
            </div>
          )}

          {/* Core info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                Library name <span className="text-[var(--danger)]">*</span>
              </label>
              <input
                type="text"
                autoFocus
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError(null);
                }}
                placeholder="e.g. Equipment Inspections"
                className="w-full h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[13.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                Single record label
              </label>
              <input
                type="text"
                value={singularName}
                onChange={(e) => setSingularName(e.target.value)}
                placeholder="e.g. Inspection"
                className="w-full h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[13.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </div>

            {/* Group Picker / Creator */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[12px] font-medium text-[var(--text-secondary)]">
                  Group
                </label>
                {!creatingNewGroup && (
                  <button
                    type="button"
                    onClick={() => {
                      setCreatingNewGroup(true);
                      setNewGroupDraft('');
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    <FolderPlus className="w-3 h-3" /> New group
                  </button>
                )}
              </div>

              {creatingNewGroup ? (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={newGroupDraft}
                    onChange={(e) => setNewGroupDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleConfirmNewGroup();
                      } else if (e.key === 'Escape') {
                        e.stopPropagation();
                        setCreatingNewGroup(false);
                      }
                    }}
                    placeholder="New group name..."
                    className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-[var(--accent)] bg-[var(--bg-surface)] text-[13px] text-[var(--text-primary)] outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleConfirmNewGroup}
                    disabled={!newGroupDraft.trim()}
                    className="h-9 px-2.5 rounded-lg bg-[var(--accent)] text-white text-[12px] font-semibold disabled:opacity-45 cursor-pointer"
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreatingNewGroup(false)}
                    className="h-9 px-2 rounded-lg border border-[var(--border-default)] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] cursor-pointer"
                    aria-label="Cancel new group"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <select
                  value={group}
                  onChange={(e) => {
                    if (e.target.value === NEW_GROUP_SENTINEL) {
                      setCreatingNewGroup(true);
                      setNewGroupDraft('');
                      return;
                    }
                    setGroup(e.target.value);
                  }}
                  className="w-full h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[13.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] cursor-pointer"
                >
                  {groupSuggestions.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                  <option value={NEW_GROUP_SENTINEL}>+ Create new group…</option>
                </select>
              )}
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                Description
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Short summary..."
                className="w-full h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[13.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>

          {/* Icon & Accent Color */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5">
                Icon ({LIBRARY_ICON_OPTIONS.length})
              </label>
              <div className="flex flex-wrap gap-1.5 max-h-[126px] overflow-y-auto pr-1">
                {LIBRARY_ICON_OPTIONS.map((opt) => (
                  <button
                    key={opt.name}
                    type="button"
                    onClick={() => setIcon(opt.name)}
                    title={opt.label}
                    aria-label={opt.label}
                    className={`w-8 h-8 rounded-lg flex items-center justify-center border transition-colors cursor-pointer ${
                      icon === opt.name
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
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
                  {color}
                </span>
              </div>
              <div className="flex flex-wrap gap-2 items-center">
                {LIBRARY_COLORS.map((hex) => {
                  const active = color.toLowerCase() === hex.toLowerCase();
                  return (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setColor(hex)}
                      className={`w-7 h-7 rounded-full transition-transform flex items-center justify-center cursor-pointer ${
                        active ? 'ring-2 ring-offset-2 ring-[var(--accent)] scale-105' : 'hover:scale-105'
                      }`}
                      style={{ backgroundColor: hex }}
                      aria-label={`Color ${hex}`}
                      title={hex}
                    >
                      {active && <Check className="w-3.5 h-3.5 text-white" />}
                    </button>
                  );
                })}

                {/* Custom Color Picker Tile */}
                <label
                  title="Pick any custom accent color"
                  className={`relative h-7 px-2 rounded-full border flex items-center gap-1.5 text-[11px] font-medium cursor-pointer transition-all ${
                    isCustomColor
                      ? 'border-[var(--accent)] ring-2 ring-offset-1 ring-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--accent)]'
                  }`}
                >
                  <span
                    className="w-4 h-4 rounded-full border border-black/15 shrink-0 flex items-center justify-center"
                    style={{ backgroundColor: color }}
                  >
                    <Pipette className="w-2.5 h-2.5 text-white drop-shadow" />
                  </span>
                  <span>Custom</span>
                  <input
                    type="color"
                    value={/^#[0-9a-f]{6}$/i.test(color) ? color : '#1d5ce0'}
                    onChange={(e) => setColor(e.target.value)}
                    aria-label="Custom accent color picker"
                    className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                  />
                </label>
              </div>
            </div>
          </div>

          {(() => {
            const activeTpl = LIBRARY_TEMPLATES.find((t) => t.id === templateId);
            const exampleCount = activeTpl?.sampleRecords?.length || 0;
            if (exampleCount === 0) return null;
            return (
              <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[12.5px] text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeExamples}
                  onChange={(e) => setIncludeExamples(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                <span>
                  Include <strong>{exampleCount}</strong> sample example {exampleCount === 1 ? 'record' : 'records'} to explore right away
                </span>
              </label>
            );
          })()}

          <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg border border-[var(--border-default)] text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create Library
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
