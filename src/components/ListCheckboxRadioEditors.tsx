/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Check, Plus, X } from 'lucide-react';
import { FieldVisualStyle, fieldStyleToCss, parseMultiValues } from '../types/database';
import { parseSafeInlineCss } from '../utils/security';

export function isListItemDone(item: string): boolean {
  return /^(\[x\]|\[X\]|✓|☑)\s+/.test(item);
}

export function stripListItemPrefix(item: string): string {
  return item.replace(/^(\[x\]|\[X\]|\[ \]|✓|☑)\s+/, '');
}

export function toggleListItemDone(item: string): string {
  const clean = stripListItemPrefix(item);
  return isListItemDone(item) ? clean : `[x] ${clean}`;
}

export interface StyledChoiceFieldLike {
  options?: {
    choiceColors?: Record<string, string>;
    choiceIcons?: Record<string, string>;
    choiceStyles?: Record<string, string>;
    choiceItemStyles?: Record<string, FieldVisualStyle>;
    choiceDisplayAs?: string;
    choiceLayout?: 'vertical' | 'horizontal';
    choiceDirection?: 'start_to_end' | 'top_to_bottom' | 'end_to_start' | 'bottom_to_top';
    allowCreateOption?: boolean;
    placeholder?: string;
  };
}

export function getChoiceContainerClass(field?: StyledChoiceFieldLike, defaultHorizontal = false): string {
  const dir = field?.options?.choiceDirection;
  if (dir === 'start_to_end') return 'flex flex-wrap flex-row gap-1.5';
  if (dir === 'end_to_start') return 'flex flex-wrap flex-row-reverse justify-end gap-1.5';
  if (dir === 'top_to_bottom') return 'flex flex-col items-stretch gap-1.5';
  if (dir === 'bottom_to_top') return 'flex flex-col-reverse items-stretch gap-1.5';
  const isHorizontal = field?.options?.choiceLayout
    ? field.options.choiceLayout === 'horizontal'
    : defaultHorizontal;
  return isHorizontal ? 'flex flex-wrap gap-1.5' : 'flex flex-col items-stretch gap-1.5';
}

export function getChoiceItemInlineStyle(
  field: StyledChoiceFieldLike | undefined,
  opt: string
): React.CSSProperties | undefined {
  const legacy = field?.options?.choiceStyles?.[opt]
    ? parseSafeInlineCss(field.options.choiceStyles[opt])
    : undefined;
  const structured = field?.options?.choiceItemStyles?.[opt]
    ? fieldStyleToCss(field.options.choiceItemStyles[opt])
    : undefined;
  if (!legacy && !structured) return undefined;
  return { ...(legacy || {}), ...(structured || {}) } as React.CSSProperties;
}

function InlineCreateChoiceBar({
  placeholder = 'Add new option...',
  onAdd,
}: {
  placeholder?: string;
  onAdd: (val: string) => void;
}) {
  const [draft, setDraft] = useState('');
  const submit = () => {
    const clean = draft.trim();
    if (!clean) return;
    onAdd(clean);
    setDraft('');
  };
  return (
    <div className="flex items-center gap-1.5 pt-1">
      <input
        type="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            submit();
          }
        }}
        placeholder={placeholder}
        className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
      />
      <button
        type="button"
        disabled={!draft.trim()}
        onClick={submit}
        className="h-8 px-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 text-white text-[12px] font-medium inline-flex items-center gap-1 shrink-0"
      >
        <Plus className="w-3.5 h-3.5" />
        Add
      </button>
    </div>
  );
}

export function RadioGroupField({
  value,
  choices,
  field,
  required,
  disabled,
  allowCreateOption,
  onCreateChoice,
  onChange,
}: {
  value: string;
  choices: string[];
  field?: StyledChoiceFieldLike;
  required?: boolean;
  disabled?: boolean;
  allowCreateOption?: boolean;
  onCreateChoice?: (newOption: string) => void;
  onChange: (next: string) => void;
}) {
  const canCreate = Boolean((allowCreateOption ?? field?.options?.allowCreateOption) && !disabled);
  const allOptions = value && !choices.includes(value) ? [...choices, value] : choices;
  const handleCreate = (item: string) => {
    if (!choices.includes(item)) onCreateChoice?.(item);
    onChange(item);
  };

  if (allOptions.length === 0) {
    return (
      <div className="space-y-1.5">
        <p className="text-[12px] text-[var(--text-muted)]">
          No options configured yet. {canCreate ? 'Add one below:' : 'Open Design Mode to add options.'}
        </p>
        {canCreate && <InlineCreateChoiceBar onAdd={handleCreate} />}
      </div>
    );
  }
  const displayAs = field?.options?.choiceDisplayAs || 'default';
  const containerCls = getChoiceContainerClass(field, false);

  if (displayAs === 'pills') {
    return (
      <div className="space-y-1.5">
        <div
          className={containerCls}
          role="radiogroup"
        >
          {allOptions.map((opt) => {
            const active = value === opt;
            const optColor = field?.options?.choiceColors?.[opt];
            const optIcon = field?.options?.choiceIcons?.[opt];
            const optStyle = getChoiceItemInlineStyle(field, opt);
            return (
              <button
                key={opt}
                type="button"
                disabled={disabled}
                onClick={() => onChange(active && !required ? '' : opt)}
                style={optStyle}
                className={`px-3 py-1.5 rounded-lg border text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                } ${disabled ? 'opacity-60 pointer-events-none' : ''}`}
              >
                {optIcon ? (
                  <span className="text-[14px] leading-none shrink-0">{optIcon}</span>
                ) : (
                  optColor && (
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: optColor }} />
                  )
                )}
                <span>{opt}</span>
              </button>
            );
          })}
        </div>
        {canCreate && <InlineCreateChoiceBar onAdd={handleCreate} />}
      </div>
    );
  }

  return (
    <div className="space-y-1.5" role="radiogroup">
      <div className={containerCls}>
        {allOptions.map((opt) => {
          const active = value === opt;
          const optColor = field?.options?.choiceColors?.[opt];
          const optIcon = field?.options?.choiceIcons?.[opt];
          const optStyle = getChoiceItemInlineStyle(field, opt);
          return (
            <label
              key={opt}
              style={optStyle}
              className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-[13px] cursor-pointer transition-colors ${
                active
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)] font-medium'
                  : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
              } ${disabled ? 'opacity-60 pointer-events-none' : ''}`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {displayAs === 'switch' ? (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={disabled}
                    onClick={() => onChange(active && !required ? '' : opt)}
                    className={`relative w-9 h-5 rounded-full transition-colors shrink-0 ${
                      active ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                        active ? 'left-4' : 'left-0.5'
                      }`}
                    />
                  </button>
                ) : (
                  <input
                    type={displayAs === 'checkbox' ? 'checkbox' : 'radio'}
                    checked={active}
                    disabled={disabled}
                    onChange={() => onChange(active && !required ? '' : opt)}
                    className="accent-[var(--accent)] w-4 h-4 shrink-0"
                  />
                )}
                {optIcon ? (
                  <span className="text-[14px] leading-none shrink-0">{optIcon}</span>
                ) : (
                  optColor && (
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: optColor }} />
                  )
                )}
                <span className="min-w-0 break-words">{opt}</span>
              </div>
            </label>
          );
        })}
      </div>
      {!required && !disabled && value && (
        <button
          type="button"
          onClick={() => onChange('')}
          className="text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--danger)]"
        >
          Clear selection
        </button>
      )}
      {canCreate && <InlineCreateChoiceBar onAdd={handleCreate} />}
    </div>
  );
}

export function CheckboxGroupField({
  value,
  choices,
  field,
  disabled,
  allowCreateOption,
  onCreateChoice,
  onChange,
}: {
  value: string;
  choices: string[];
  field?: StyledChoiceFieldLike;
  disabled?: boolean;
  allowCreateOption?: boolean;
  onCreateChoice?: (newOption: string) => void;
  onChange: (next: string) => void;
}) {
  const selectedArr = parseMultiValues(value);
  const selected = new Set(selectedArr);
  const canCreate = Boolean((allowCreateOption ?? field?.options?.allowCreateOption) && !disabled);
  const allOptions = Array.from(new Set([...choices, ...selectedArr]));

  const handleCreate = (item: string) => {
    if (!choices.includes(item)) onCreateChoice?.(item);
    if (!selected.has(item)) {
      onChange(JSON.stringify([...selectedArr, item]));
    }
  };

  if (allOptions.length === 0) {
    return (
      <div className="space-y-1.5">
        <p className="text-[12px] text-[var(--text-muted)]">
          No options configured yet. {canCreate ? 'Add one below:' : 'Open Design Mode to add options.'}
        </p>
        {canCreate && <InlineCreateChoiceBar onAdd={handleCreate} />}
      </div>
    );
  }

  const displayAs = field?.options?.choiceDisplayAs || 'default';
  const containerCls = getChoiceContainerClass(field, false);

  const toggle = (opt: string) => {
    const next = new Set(selected);
    if (next.has(opt)) next.delete(opt);
    else next.add(opt);
    const ordered = allOptions.filter((c) => next.has(c));
    onChange(ordered.length > 0 ? JSON.stringify(ordered) : '');
  };

  if (displayAs === 'pills') {
    return (
      <div className="space-y-1.5">
        <div
          className={containerCls}
          role="group"
        >
          {allOptions.map((opt) => {
            const checked = selected.has(opt);
            const optColor = field?.options?.choiceColors?.[opt];
            const optIcon = field?.options?.choiceIcons?.[opt];
            const optStyle = getChoiceItemInlineStyle(field, opt);
            return (
              <button
                key={opt}
                type="button"
                disabled={disabled}
                onClick={() => toggle(opt)}
                style={optStyle}
                className={`px-3 py-1.5 rounded-lg border text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-colors ${
                  checked
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                } ${disabled ? 'opacity-60 pointer-events-none' : ''}`}
              >
                {optIcon ? (
                  <span className="text-[14px] leading-none shrink-0">{optIcon}</span>
                ) : (
                  optColor && (
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: optColor }} />
                  )
                )}
                <span>{opt}</span>
              </button>
            );
          })}
        </div>
        {canCreate && <InlineCreateChoiceBar onAdd={handleCreate} />}
      </div>
    );
  }

  return (
    <div className="space-y-1.5" role="group">
      <div className={containerCls}>
        {allOptions.map((opt) => {
          const checked = selected.has(opt);
          const optColor = field?.options?.choiceColors?.[opt];
          const optIcon = field?.options?.choiceIcons?.[opt];
          const optStyle = getChoiceItemInlineStyle(field, opt);
          return (
            <label
              key={opt}
              style={optStyle}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-[13px] cursor-pointer transition-colors ${
                checked
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)] font-medium'
                  : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
              } ${disabled ? 'opacity-60 pointer-events-none' : ''}`}
            >
              {displayAs === 'switch' ? (
                <button
                  type="button"
                  role="switch"
                  aria-checked={checked}
                  disabled={disabled}
                  onClick={() => toggle(opt)}
                  className={`relative w-9 h-5 rounded-full transition-colors shrink-0 ${
                    checked ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                      checked ? 'left-4' : 'left-0.5'
                    }`}
                  />
                </button>
              ) : (
                <input
                  type={displayAs === 'radio' ? 'radio' : 'checkbox'}
                  checked={checked}
                  disabled={disabled}
                  onChange={() => toggle(opt)}
                  className="accent-[var(--accent)] w-4 h-4 rounded shrink-0"
                />
              )}
              {optIcon ? (
                <span className="text-[14px] leading-none shrink-0">{optIcon}</span>
              ) : (
                optColor && (
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: optColor }} />
                )
              )}
              <span className="min-w-0 break-words">{opt}</span>
            </label>
          );
        })}
      </div>
      {canCreate && <InlineCreateChoiceBar onAdd={handleCreate} />}
    </div>
  );
}

export function ListItemsField({
  value,
  suggestions,
  field,
  disabled,
  allowCreateOption,
  onCreateChoice,
  onChange,
}: {
  value: string;
  suggestions?: string[];
  field?: StyledChoiceFieldLike;
  disabled?: boolean;
  allowCreateOption?: boolean;
  onCreateChoice?: (newOption: string) => void;
  onChange: (next: string) => void;
}) {
  const items = parseMultiValues(value);
  const [draftItem, setDraftItem] = useState('');
  const canCreate = (allowCreateOption ?? field?.options?.allowCreateOption) !== false;

  const commit = (next: string[]) => {
    onChange(next.length > 0 ? JSON.stringify(next) : '');
  };

  const addItem = (raw: string, saveAsChoice = false) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    if (saveAsChoice && !(suggestions || []).includes(trimmed)) {
      onCreateChoice?.(trimmed);
    }
    commit([...items, trimmed]);
    setDraftItem('');
  };

  const move = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    commit(next);
  };

  const remove = (idx: number) => {
    commit(items.filter((_, i) => i !== idx));
  };

  const remainingSuggestions = (suggestions || []).filter(
    (s) => s.trim() && !items.includes(s.trim())
  );

  return (
    <div className="space-y-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-2.5">
      {!disabled && canCreate && (
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={draftItem}
            onChange={(e) => setDraftItem(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addItem(draftItem, true);
              }
            }}
            placeholder={field?.options?.placeholder || 'Add list item...'}
            className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          />
          <button
            type="button"
            disabled={!draftItem.trim()}
            onClick={() => addItem(draftItem, true)}
            className="h-8 px-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 text-white text-[12px] font-medium inline-flex items-center gap-1 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </div>
      )}

      {!disabled && remainingSuggestions.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {remainingSuggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => addItem(s, false)}
              style={getChoiceItemInlineStyle(field, s)}
              className="px-2 py-0.5 rounded-md border border-dashed border-[var(--border-strong)] hover:border-[var(--accent)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--accent)] inline-flex items-center gap-1"
            >
              {field?.options?.choiceIcons?.[s] ? (
                <span className="text-[12px] leading-none">{field.options.choiceIcons[s]}</span>
              ) : (
                <Plus className="w-3 h-3" />
              )}
              {s}
            </button>
          ))}
        </div>
      )}

      {items.length === 0 ? (
        <p className="text-[12px] text-[var(--text-faint)] px-1 py-0.5">No items yet.</p>
      ) : (
        <ul className={getChoiceContainerClass(field, false)}>
          {items.map((item, idx) => {
            const done = isListItemDone(item);
            const label = stripListItemPrefix(item);
            const optColor = field?.options?.choiceColors?.[label] || field?.options?.choiceColors?.[item];
            const optStyle = getChoiceItemInlineStyle(field, label) || getChoiceItemInlineStyle(field, item);
            const toggleDone = () => {
              const next = items.map((x, i) => (i === idx ? toggleListItemDone(x) : x));
              commit(next);
            };
            return (
              <li
                key={`${item}-${idx}`}
                style={optStyle}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[12.5px] text-[var(--text-primary)]"
              >
                <button
                  type="button"
                  disabled={disabled}
                  onClick={toggleDone}
                  title={done ? 'Mark as incomplete' : 'Mark as done'}
                  aria-label={done ? `Mark ${label} incomplete` : `Mark ${label} done`}
                  className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:cursor-default ${
                    done
                      ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                      : 'border-[var(--border-strong)] bg-[var(--bg-surface)] hover:border-[var(--accent)]'
                  }`}
                >
                  {done && <Check className="w-3 h-3 stroke-[3]" />}
                </button>
                <span className="font-mono text-[10.5px] text-[var(--text-faint)] w-4 shrink-0">
                  {idx + 1}.
                </span>
                {optColor && (
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: optColor }} />
                )}
                <span
                  className={`flex-1 min-w-0 break-words ${
                    done ? 'line-through text-[var(--text-muted)]' : ''
                  }`}
                >
                  {label}
                </span>
                {!disabled && (
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => move(idx, -1)}
                      className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25"
                      aria-label="Move item up"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === items.length - 1}
                      onClick={() => move(idx, 1)}
                      className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25"
                      aria-label="Move item down"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(idx)}
                      className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--danger)]"
                      aria-label="Remove item"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
