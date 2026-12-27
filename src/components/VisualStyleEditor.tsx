/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AlignCenter, AlignLeft, AlignRight, RotateCcw } from 'lucide-react';
import { FieldVisualStyle } from '../types/database';

interface VisualStyleEditorProps {
  value?: FieldVisualStyle;
  onChange: (next: FieldVisualStyle) => void;
  title?: string;
  subtitle?: string;
  compact?: boolean;
  showDimensions?: boolean;
  showPlaceholderColor?: boolean;
}

const INPUT_CLS =
  'w-full h-8 px-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]';

const LABEL_CLS = 'block text-[10.5px] font-medium text-[var(--text-muted)] mb-1';

export function VisualStyleEditor({
  value,
  onChange,
  title = 'Styling',
  subtitle,
  compact = false,
  showDimensions = true,
  showPlaceholderColor = true,
}: VisualStyleEditorProps) {
  const style = value || {};

  const patch = (partial: Partial<FieldVisualStyle>) => {
    const merged: FieldVisualStyle = { ...style, ...partial };
    onChange(merged);
  };

  const hasAnyStyle = Object.values(style).some((v) => v !== undefined && v !== '');

  return (
    <div className={compact ? 'space-y-2.5' : 'rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)]/60 p-3 space-y-3'}>
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
            {title}
          </div>
          {subtitle && (
            <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">{subtitle}</p>
          )}
        </div>
        {hasAnyStyle && (
          <button
            type="button"
            onClick={() => onChange({})}
            className="text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-[var(--bg-hover)]"
            title="Reset styling"
          >
            <RotateCcw className="w-3 h-3" /> Reset
          </button>
        )}
      </div>

      {/* Dimensions relative to form */}
      {showDimensions && (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className={LABEL_CLS}>Width (% of form)</label>
            <div className="space-y-1">
              <input
                type="text"
                value={style.width || ''}
                onChange={(e) => patch({ width: e.target.value })}
                placeholder="e.g. 100%"
                className={INPUT_CLS}
              />
              {!compact && (
                <div className="flex flex-wrap gap-1">
                  {['25%', '50%', '75%', '100%'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => patch({ width: preset })}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono border ${
                        style.width === preset
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border-default)] text-[var(--text-muted)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div>
            <label className={LABEL_CLS}>Height (% or px)</label>
            <input
              type="text"
              value={style.height || ''}
              onChange={(e) => patch({ height: e.target.value })}
              placeholder="auto or 80px"
              className={INPUT_CLS}
            />
          </div>
        </div>
      )}

      {/* Typography */}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className={LABEL_CLS}>Font size</label>
          <select
            value={style.fontSize || ''}
            onChange={(e) => patch({ fontSize: e.target.value })}
            className={INPUT_CLS}
          >
            <option value="">Default</option>
            <option value="11px">11px (Small)</option>
            <option value="12px">12px (Compact)</option>
            <option value="13px">13px (Body SM)</option>
            <option value="14px">14px (Normal)</option>
            <option value="15px">15px (Medium)</option>
            <option value="16px">16px (Large)</option>
            <option value="18px">18px (Title SM)</option>
            <option value="20px">20px (Heading)</option>
            <option value="24px">24px (Display)</option>
          </select>
        </div>
        <div>
          <label className={LABEL_CLS}>Font weight</label>
          <select
            value={style.fontWeight || ''}
            onChange={(e) => patch({ fontWeight: e.target.value as FieldVisualStyle['fontWeight'] })}
            className={INPUT_CLS}
          >
            <option value="">Default</option>
            <option value="normal">Normal (400)</option>
            <option value="medium">Medium (500)</option>
            <option value="semibold">Semibold (600)</option>
            <option value="bold">Bold (700)</option>
          </select>
        </div>
      </div>

      {/* Alignment */}
      <div>
        <label className={LABEL_CLS}>Alignment</label>
        <div className="grid grid-cols-4 gap-1">
          {([
            { id: '', label: 'Default', icon: null },
            { id: 'start', label: 'Start', icon: AlignLeft },
            { id: 'center', label: 'Center', icon: AlignCenter },
            { id: 'end', label: 'End', icon: AlignRight },
          ] as const).map((opt) => {
            const active = (style.textAlign || '') === opt.id;
            const Icon = opt.icon;
            return (
              <button
                key={opt.id || 'default'}
                type="button"
                onClick={() => patch({ textAlign: opt.id ? opt.id : undefined })}
                className={`h-8 px-2 rounded-lg border text-[11.5px] font-medium inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Colors */}
      <div className={`grid gap-2 ${showPlaceholderColor && !compact ? 'grid-cols-3' : 'grid-cols-2'}`}>
        <ColorControl
          label="Text color"
          value={style.textColor || ''}
          fallback="#101828"
          onChange={(c) => patch({ textColor: c })}
        />
        <ColorControl
          label="Background"
          value={style.bgColor || ''}
          fallback="#ffffff"
          onChange={(c) => patch({ bgColor: c })}
        />
        {showPlaceholderColor && (
          <ColorControl
            label="Placeholder"
            value={style.placeholderColor || ''}
            fallback="#98a2b3"
            onChange={(c) => patch({ placeholderColor: c })}
          />
        )}
      </div>

      {/* Border */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div>
          <label className={LABEL_CLS}>Border style</label>
          <select
            value={style.borderStyle || ''}
            onChange={(e) => patch({ borderStyle: e.target.value as FieldVisualStyle['borderStyle'] })}
            className={INPUT_CLS}
          >
            <option value="">Default</option>
            <option value="none">None</option>
            <option value="solid">Solid</option>
            <option value="dashed">Dashed</option>
            <option value="dotted">Dotted</option>
          </select>
        </div>
        <div>
          <label className={LABEL_CLS}>Border width</label>
          <select
            value={style.borderWidth || ''}
            onChange={(e) => patch({ borderWidth: e.target.value })}
            className={INPUT_CLS}
          >
            <option value="">Default</option>
            <option value="0px">0px</option>
            <option value="1px">1px</option>
            <option value="2px">2px</option>
            <option value="3px">3px</option>
            <option value="4px">4px</option>
          </select>
        </div>
        <ColorControl
          label="Border color"
          value={style.borderColor || ''}
          fallback="#d0d5dd"
          onChange={(c) => patch({ borderColor: c })}
        />
        <div>
          <label className={LABEL_CLS}>Radius</label>
          <input
            type="text"
            value={style.borderRadius || ''}
            onChange={(e) => patch({ borderRadius: e.target.value })}
            placeholder="8px"
            className={INPUT_CLS}
          />
        </div>
      </div>

      {/* Spacing */}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className={LABEL_CLS}>Padding</label>
          <input
            type="text"
            value={style.padding || ''}
            onChange={(e) => patch({ padding: e.target.value })}
            placeholder="e.g. 10px"
            className={INPUT_CLS}
          />
        </div>
        <div>
          <label className={LABEL_CLS}>Margin</label>
          <input
            type="text"
            value={style.margin || ''}
            onChange={(e) => patch({ margin: e.target.value })}
            placeholder="e.g. 4px 0"
            className={INPUT_CLS}
          />
        </div>
      </div>
    </div>
  );
}

function ColorControl({
  label,
  value,
  fallback,
  onChange,
}: {
  label: string;
  value: string;
  fallback: string;
  onChange: (next: string) => void;
}) {
  return (
    <div className="min-w-0">
      <label className={LABEL_CLS}>{label}</label>
      <div className="flex items-center gap-1.5">
        <input
          type="color"
          value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback}
          onChange={(e) => onChange(e.target.value)}
          className="w-7 h-8 rounded border border-[var(--border-default)] cursor-pointer bg-transparent shrink-0"
        />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Auto"
          className="flex-1 min-w-0 h-8 px-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[11px] font-mono text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
        />
      </div>
    </div>
  );
}
