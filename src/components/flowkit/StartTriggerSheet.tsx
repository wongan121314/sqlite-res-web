/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Clock,
  Database,
  Globe,
  Hand,
  PauseCircle,
  Play,
  PlayCircle,
  Search,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import type { LibraryDef } from '../../types/database';
import {
  START_EVENT_CATALOG,
  START_EVENT_CATEGORIES,
  START_EVENT_MAP,
  StartEventCategory,
  StartTriggerConfig,
  formatTriggerSummary,
  getDefaultTriggerConfig,
  getTriggerPayloadVars,
} from './types';

const FILTER_OPS = [
  ['==', '== equals'],
  ['!=', '!= not equal'],
  ['>', '> greater'],
  ['>=', '>= greater or equal'],
  ['<', '< less'],
  ['<=', '<= less or equal'],
  ['contains', 'contains'],
  ['not_contains', 'does not contain'],
  ['starts_with', 'starts with'],
  ['ends_with', 'ends with'],
  ['in_list', 'is in list (a, b)'],
  ['empty', 'is empty'],
  ['not_empty', 'is not empty'],
  ['is_true', 'is true'],
  ['is_false', 'is false'],
];

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function EventCategoryIcon({ id, className }: { id: StartEventCategory; className?: string }) {
  switch (id) {
    case 'data':
      return <Database className={className} />;
    case 'field':
      return <SlidersHorizontal className={className} />;
    case 'app':
      return <Smartphone className={className} />;
    case 'global':
      return <Sparkles className={className} />;
    case 'schedule':
      return <Clock className={className} />;
    case 'external':
      return <Globe className={className} />;
  }
}

export function StartTriggerSheet({
  initialConfig,
  fallbackLabel,
  libraries = [],
  isDark,
  onClose,
  onSave,
}: {
  initialConfig?: StartTriggerConfig;
  fallbackLabel?: string;
  libraries?: LibraryDef[];
  isDark: boolean;
  onClose: () => void;
  onSave: (cfg: StartTriggerConfig, summary: string) => void;
}) {
  const [cfg, setCfg] = useState<StartTriggerConfig>(() => ({
    ...getDefaultTriggerConfig(fallbackLabel),
    ...(initialConfig || {}),
  }));
  const [evCat, setEvCat] = useState<StartEventCategory>(() => {
    const cur = initialConfig?.eventType ? START_EVENT_MAP[initialConfig.eventType] : undefined;
    return cur?.category || 'data';
  });
  const [evSearch, setEvSearch] = useState('');

  const update = <K extends keyof StartTriggerConfig>(key: K, val: StartTriggerConfig[K]) => {
    setCfg((prev) => ({ ...prev, [key]: val }));
  };

  const selectedEvent = cfg.eventType ? START_EVENT_MAP[cfg.eventType] : START_EVENT_MAP.record_created;
  const selectedLib = useMemo(
    () => libraries.find((l) => l.id === cfg.libraryId || l.name === cfg.libraryName),
    [libraries, cfg.libraryId, cfg.libraryName]
  );

  const visibleEvents = useMemo(() => {
    const q = evSearch.trim().toLowerCase();
    if (q) {
      return START_EVENT_CATALOG.filter(
        (e) =>
          e.label.toLowerCase().includes(q) ||
          e.description.toLowerCase().includes(q) ||
          e.type.toLowerCase().includes(q)
      );
    }
    return START_EVENT_CATALOG.filter((e) => e.category === evCat);
  }, [evCat, evSearch]);

  const previewSummary = useMemo(() => formatTriggerSummary(cfg, fallbackLabel), [cfg, fallbackLabel]);
  const payloadVars = useMemo(() => getTriggerPayloadVars(cfg), [cfg]);

  const inputCls = `w-full h-11 px-3 rounded-xl border text-[13px] outline-none focus:ring-2 focus:ring-amber-500/40 ${
    isDark
      ? 'bg-slate-800 border-slate-700 text-slate-100 placeholder:text-slate-500'
      : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'
  }`;

  return (
    <div
      className="fixed inset-0 z-[92] flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Edit Start Trigger"
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-xl max-h-[90vh] rounded-t-2xl sm:rounded-2xl border shadow-2xl flex flex-col overflow-hidden ${
          isDark
            ? 'bg-slate-900 border-slate-700 text-slate-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div className="sm:hidden flex justify-center pt-2 pb-1">
          <div className={`w-10 h-1 rounded-full ${isDark ? 'bg-slate-700' : 'bg-slate-300'}`} />
        </div>

        {/* Header */}
        <div
          className={`px-4 py-3 border-b-2 flex items-center justify-between gap-2 shrink-0 ${
            cfg.mode === 'auto'
              ? isDark
                ? 'bg-emerald-950/40 border-emerald-500'
                : 'bg-emerald-50 border-emerald-500'
              : isDark
                ? 'bg-amber-950/40 border-amber-500'
                : 'bg-amber-50 border-amber-500'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-9 h-9 rounded-lg text-slate-950 flex items-center justify-center shrink-0 ${
                cfg.mode === 'auto' ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            >
              {cfg.mode === 'auto' ? <Zap className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
            </span>
            <div className="min-w-0">
              <div className="text-[15px] font-bold truncate">Edit Start Trigger</div>
              <div className="text-[11px] font-mono truncate opacity-80">{previewSummary}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`w-10 h-10 rounded-xl flex items-center justify-center cursor-pointer ${
              isDark ? 'hover:bg-slate-800 text-slate-300' : 'hover:bg-white/70 text-slate-600'
            }`}
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto space-y-4 flex-1">
          {/* Mode selector: Manual vs Auto (Event) + Enabled switch */}
          <div className="flex items-stretch gap-2">
            <div className="grid grid-cols-2 gap-1.5 flex-1">
              <button
                type="button"
                onClick={() => update('mode', 'manual')}
                className={`h-12 px-3 rounded-xl border-2 text-[13px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                  cfg.mode === 'manual'
                    ? 'border-amber-500 bg-amber-500 text-slate-950'
                    : isDark
                      ? 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Hand className="w-4 h-4" /> Manual
              </button>
              <button
                type="button"
                onClick={() => update('mode', 'auto')}
                className={`h-12 px-3 rounded-xl border-2 text-[13px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                  cfg.mode === 'auto'
                    ? 'border-emerald-500 bg-emerald-500 text-white'
                    : isDark
                      ? 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Zap className="w-4 h-4" /> Auto (Event)
              </button>
            </div>

            <button
              type="button"
              onClick={() => update('enabled', !cfg.enabled)}
              className={`h-12 px-3 rounded-xl border-2 text-[12px] font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
                cfg.enabled
                  ? isDark
                    ? 'border-emerald-600 bg-emerald-950/50 text-emerald-300'
                    : 'border-emerald-500 bg-emerald-50 text-emerald-800'
                  : isDark
                    ? 'border-slate-600 bg-slate-800 text-slate-400'
                    : 'border-slate-300 bg-slate-100 text-slate-500'
              }`}
              title={cfg.enabled ? 'Trigger is active' : 'Trigger is paused'}
            >
              {cfg.enabled ? <PlayCircle className="w-4 h-4" /> : <PauseCircle className="w-4 h-4" />}
              {cfg.enabled ? 'Active' : 'Paused'}
            </button>
          </div>

          {cfg.mode === 'manual' ? (
            <div className="space-y-3.5">
              <div>
                <label className={`block text-[11.5px] font-semibold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                  Start Label
                </label>
                <input
                  type="text"
                  value={cfg.manualLabel || ''}
                  onChange={(e) => update('manualLabel', e.target.value)}
                  placeholder="e.g. Manual Run, Check Inventory, Quick Action"
                  className={inputCls}
                />
              </div>

              <div>
                <label className={`block text-[11.5px] font-semibold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                  Optional Startup Variables (comma-separated)
                </label>
                <input
                  type="text"
                  value={cfg.manualInputs || ''}
                  onChange={(e) => update('manualInputs', e.target.value)}
                  placeholder="e.g. customerName, amount, status"
                  className={`${inputCls} font-mono`}
                />
                <p className={`text-[11px] mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  These become tappable {`{{variable}}`} chips in your workflow blocks and editable inputs in Preview.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className={`block text-[11.5px] font-semibold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                    Shortcut Hint (optional)
                  </label>
                  <input
                    type="text"
                    value={cfg.shortcutHint || ''}
                    onChange={(e) => update('shortcutHint', e.target.value)}
                    placeholder="e.g. Ctrl+Shift+R"
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <label
                  className={`h-11 mt-auto px-3 rounded-xl border flex items-center gap-2.5 text-[12.5px] font-semibold cursor-pointer ${
                    isDark ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={Boolean(cfg.requireConfirm)}
                    onChange={(e) => update('requireConfirm', e.target.checked)}
                    className="w-4 h-4 accent-amber-500"
                  />
                  Ask confirmation before run
                </label>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Event Search + Category Tabs */}
              <div className="space-y-2">
                <div className="relative">
                  <Search className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${isDark ? 'text-slate-500' : 'text-slate-400'}`} />
                  <input
                    type="search"
                    value={evSearch}
                    onChange={(e) => setEvSearch(e.target.value)}
                    placeholder={`Search all ${START_EVENT_CATALOG.length} events (global, library, field, offline, opposite...)`}
                    className={`${inputCls} pl-9`}
                  />
                </div>

                {!evSearch.trim() && (
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                    {START_EVENT_CATEGORIES.map((c) => {
                      const active = evCat === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setEvCat(c.id)}
                          className={`h-9 px-1.5 rounded-xl border text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
                            active
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : isDark
                                ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <EventCategoryIcon id={c.id} className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{c.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[210px] overflow-y-auto pr-0.5">
                  {visibleEvents.map((ev) => {
                    const active = cfg.eventType === ev.type;
                    const scopeCls =
                      ev.scope === 'global'
                        ? isDark
                          ? 'bg-violet-950/60 text-violet-300 border-violet-800'
                          : 'bg-violet-50 text-violet-700 border-violet-200'
                        : ev.scope === 'field'
                          ? isDark
                            ? 'bg-amber-950/60 text-amber-300 border-amber-800'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                          : isDark
                            ? 'bg-blue-950/60 text-blue-300 border-blue-800'
                            : 'bg-blue-50 text-blue-700 border-blue-200';
                    return (
                      <button
                        key={ev.type}
                        type="button"
                        onClick={() => update('eventType', ev.type)}
                        className={`p-2.5 rounded-xl border-2 text-left transition-colors cursor-pointer ${
                          active
                            ? isDark
                              ? 'border-emerald-400 bg-emerald-950/50 text-emerald-100'
                              : 'border-emerald-500 bg-emerald-50 text-emerald-950'
                            : isDark
                              ? 'border-slate-800 bg-slate-800/50 hover:border-slate-600 text-slate-200'
                              : 'border-slate-200 bg-white hover:border-slate-300 text-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="text-[12.5px] font-bold leading-tight truncate">{ev.label}</div>
                          <span className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold uppercase shrink-0 ${scopeCls}`}>
                            {ev.scope}
                          </span>
                        </div>
                        <div className={`text-[11px] leading-snug line-clamp-1 mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                          {ev.description}
                        </div>
                        {ev.oppositeOf && START_EVENT_MAP[ev.oppositeOf] && (
                          <div className={`mt-1 text-[10px] inline-flex items-center gap-1 ${isDark ? 'text-emerald-300/80' : 'text-emerald-700'}`}>
                            <ArrowLeftRight className="w-2.5 h-2.5" />
                            <span>Pair: {START_EVENT_MAP[ev.oppositeOf].label}</span>
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Event-specific configuration */}
              <div className={`p-3 rounded-xl border space-y-3 ${isDark ? 'bg-slate-800/50 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                    {selectedEvent.label} Settings
                  </div>
                  {selectedEvent.oppositeOf && START_EVENT_MAP[selectedEvent.oppositeOf] && (
                    <button
                      type="button"
                      onClick={() => {
                        const opp = selectedEvent.oppositeOf!;
                        update('eventType', opp);
                        setEvCat(START_EVENT_MAP[opp].category);
                      }}
                      className={`h-7 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                        isDark
                          ? 'border-emerald-700 bg-emerald-950/60 text-emerald-200 hover:bg-emerald-900/60'
                          : 'border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50'
                      }`}
                      title="Switch to opposite event"
                    >
                      <ArrowLeftRight className="w-3 h-3" />
                      Switch to {START_EVENT_MAP[selectedEvent.oppositeOf].label}
                    </button>
                  )}
                </div>

                {/* Library picker */}
                {selectedEvent.needsLibrary && (
                  <div>
                    <label className={`block text-[11.5px] font-semibold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                      Library
                    </label>
                    {libraries.length > 0 ? (
                      <select
                        value={cfg.libraryId || ''}
                        onChange={(e) => {
                          const found = libraries.find((l) => l.id === e.target.value);
                          setCfg((prev) => ({
                            ...prev,
                            libraryId: e.target.value,
                            libraryName: found ? found.name : '',
                            fieldKey: '',
                            fieldLabel: '',
                          }));
                        }}
                        className={inputCls}
                      >
                        <option value="">Any library</option>
                        {libraries.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={cfg.libraryName || ''}
                        onChange={(e) => update('libraryName', e.target.value)}
                        placeholder="Library name (e.g. Orders, Tasks)"
                        className={inputCls}
                      />
                    )}
                  </div>
                )}

                {/* Field picker */}
                {selectedEvent.needsField && (
                  <div>
                    <label className={`block text-[11.5px] font-semibold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                      Field
                    </label>
                    {selectedLib && selectedLib.fields.length > 0 ? (
                      <select
                        value={cfg.fieldKey || ''}
                        onChange={(e) => {
                          const f = selectedLib.fields.find((x) => x.key === e.target.value);
                          setCfg((prev) => ({
                            ...prev,
                            fieldKey: e.target.value,
                            fieldLabel: f ? f.label : e.target.value,
                          }));
                        }}
                        className={inputCls}
                      >
                        <option value="">Any field</option>
                        {selectedLib.fields.map((f) => (
                          <option key={f.key} value={f.key}>
                            {f.label} ({f.type})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={cfg.fieldLabel || cfg.fieldKey || ''}
                        onChange={(e) =>
                          setCfg((prev) => ({ ...prev, fieldKey: e.target.value, fieldLabel: e.target.value }))
                        }
                        placeholder="Field name (e.g. status, amount, due_date)"
                        className={inputCls}
                      />
                    )}
                  </div>
                )}

                {/* Target input (screen/button/webhook/custom event) */}
                {selectedEvent.needsTarget && (
                  <div>
                    <label className={`block text-[11.5px] font-semibold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                      {selectedEvent.needsTarget}
                    </label>
                    <input
                      type="text"
                      value={cfg.targetValue || ''}
                      onChange={(e) => update('targetValue', e.target.value)}
                      placeholder={selectedEvent.needsTarget}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                )}

                {/* Schedule settings */}
                {selectedEvent.needsSchedule === 'interval' && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className={`block text-[11.5px] font-semibold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                        Every
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={cfg.intervalValue || '15'}
                        onChange={(e) => update('intervalValue', e.target.value)}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={`block text-[11.5px] font-semibold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                        Unit
                      </label>
                      <select
                        value={cfg.intervalUnit || 'minutes'}
                        onChange={(e) => update('intervalUnit', e.target.value as 'minutes' | 'hours' | 'days')}
                        className={inputCls}
                      >
                        <option value="minutes">Minutes</option>
                        <option value="hours">Hours</option>
                        <option value="days">Days</option>
                      </select>
                    </div>
                  </div>
                )}

                {(selectedEvent.needsSchedule === 'daily' ||
                  selectedEvent.needsSchedule === 'weekly' ||
                  selectedEvent.needsSchedule === 'monthly') && (
                  <div className="grid grid-cols-2 gap-2">
                    {selectedEvent.needsSchedule === 'weekly' && (
                      <div>
                        <label className={`block text-[11.5px] font-semibold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                          Day of week
                        </label>
                        <select
                          value={cfg.dayOfWeek || 'Mon'}
                          onChange={(e) => update('dayOfWeek', e.target.value)}
                          className={inputCls}
                        >
                          {WEEKDAYS.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    {selectedEvent.needsSchedule === 'monthly' && (
                      <div>
                        <label className={`block text-[11.5px] font-semibold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                          Day of month (1–31)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={31}
                          value={cfg.dayOfMonth || '1'}
                          onChange={(e) => update('dayOfMonth', e.target.value)}
                          className={inputCls}
                        />
                      </div>
                    )}
                    <div>
                      <label className={`block text-[11.5px] font-semibold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                        Time of day
                      </label>
                      <input
                        type="time"
                        value={cfg.timeOfDay || '09:00'}
                        onChange={(e) => update('timeOfDay', e.target.value)}
                        className={inputCls}
                      />
                    </div>
                  </div>
                )}

                {selectedEvent.needsSchedule === 'date_field' && (
                  <div>
                    <label className={`block text-[11.5px] font-semibold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                      Days offset (0 = on date, -1 = 1 day before, 2 = 2 days after)
                    </label>
                    <input
                      type="number"
                      value={cfg.daysOffset || '0'}
                      onChange={(e) => update('daysOffset', e.target.value)}
                      className={inputCls}
                    />
                  </div>
                )}

                {/* Optional filter condition */}
                {selectedEvent.needsCondition && (
                  <div className="space-y-2 pt-1 border-t border-slate-200 dark:border-slate-700">
                    <label className="inline-flex items-center gap-2 text-[12px] font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(cfg.filterEnabled)}
                        onChange={(e) => update('filterEnabled', e.target.checked)}
                        className="w-4 h-4 accent-emerald-600"
                      />
                      Only run when event value matches filter
                    </label>
                    {cfg.filterEnabled && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <select
                          value={cfg.filterOp || '=='}
                          onChange={(e) => update('filterOp', e.target.value)}
                          className={`${inputCls} font-mono`}
                        >
                          {FILTER_OPS.map(([v, txt]) => (
                            <option key={v} value={v}>
                              {txt}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={cfg.filterValue || ''}
                          onChange={(e) => update('filterValue', e.target.value)}
                          placeholder="Target value (e.g. Approved, 100)"
                          className={`${inputCls} font-mono`}
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* Execution controls */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 border-t border-slate-200 dark:border-slate-700">
                  <div>
                    <label className={`block text-[11px] font-semibold mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Cooldown / debounce (sec)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={cfg.cooldownSeconds || '0'}
                      onChange={(e) => update('cooldownSeconds', e.target.value)}
                      className={`${inputCls} h-10`}
                    />
                  </div>
                  <label
                    className={`h-10 mt-auto px-3 rounded-xl border flex items-center gap-2 text-[12px] font-semibold cursor-pointer ${
                      isDark ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-200'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(cfg.runOncePerRecord)}
                      onChange={(e) => update('runOncePerRecord', e.target.checked)}
                      className="w-4 h-4 accent-emerald-600"
                    />
                    Run once per record
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* Available Start variables */}
          {payloadVars.length > 0 && (
            <div className="space-y-1">
              <div className={`text-[11px] font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Variables exposed to workflow
              </div>
              <div className="flex flex-wrap gap-1.5">
                {payloadVars.map((v) => (
                  <span
                    key={v}
                    className={`px-2 py-1 rounded-lg border font-mono text-[11px] font-semibold ${
                      isDark
                        ? 'border-emerald-800 bg-emerald-950/50 text-emerald-300'
                        : 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    }`}
                  >
                    {`{{${v}}}`}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Optional description */}
          <div>
            <label className={`block text-[11.5px] font-semibold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
              Notes (optional)
            </label>
            <textarea
              rows={2}
              value={cfg.description || ''}
              onChange={(e) => update('description', e.target.value)}
              placeholder="Describe when and why this workflow runs..."
              className={`w-full p-3 rounded-xl border text-[12.5px] outline-none focus:ring-2 focus:ring-amber-500/40 resize-none ${
                isDark
                  ? 'bg-slate-800 border-slate-700 text-slate-100 placeholder:text-slate-500'
                  : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'
              }`}
            />
          </div>
        </div>

        {/* Footer */}
        <div
          className={`px-4 py-3 border-t flex items-center justify-end gap-2 shrink-0 ${
            isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            className={`h-11 px-4 rounded-xl border text-[13px] font-semibold cursor-pointer ${
              isDark
                ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onSave(cfg, previewSummary)}
            className="h-11 px-5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-4 h-4" /> Save Trigger
          </button>
        </div>
      </div>
    </div>
  );
}
