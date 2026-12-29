/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AutomationAction,
  AutomationActionType,
  AutomationCondition,
  AutomationConditionOp,
  AutomationDef,
  AutomationLogEntry,
  AutomationScope,
  AutomationTriggerType,
  CellValue,
  LibraryDef,
  RecordRow,
  uid,
} from '../types/database';

export const AUTOMATION_TRIGGER_META: Array<{
  type: AutomationTriggerType;
  label: string;
  description: string;
  scopes: AutomationScope[];
  needsField?: boolean;
  needsValue?: boolean;
  needsTime?: boolean;
}> = [
  {
    type: 'record_created',
    label: 'When a record is created',
    description: 'Runs automatically after a new entry is saved.',
    scopes: ['global', 'library'],
  },
  {
    type: 'record_updated',
    label: 'When a record is updated',
    description: 'Runs whenever an existing entry is edited and saved.',
    scopes: ['global', 'library'],
  },
  {
    type: 'record_deleted',
    label: 'When a record is deleted',
    description: 'Runs after an entry is moved to the recycle bin.',
    scopes: ['global', 'library'],
  },
  {
    type: 'field_changed',
    label: 'When a field value changes',
    description: 'Runs when the selected field is modified on save or inline edit.',
    scopes: ['field', 'library'],
    needsField: true,
  },
  {
    type: 'field_equals',
    label: 'When a field equals a value',
    description: 'Runs when the selected field is set to a matching value.',
    scopes: ['field', 'library'],
    needsField: true,
    needsValue: true,
  },
  {
    type: 'status_reached',
    label: 'When status reaches stage',
    description: 'Runs when a status/select field reaches a specific stage (e.g. Done).',
    scopes: ['field', 'library'],
    needsField: true,
    needsValue: true,
  },
  {
    type: 'manual_macro',
    label: 'Manual macro (Run on demand)',
    description: 'Trigger anytime with the Run button or via AI Assistant.',
    scopes: ['global', 'library'],
  },
  {
    type: 'app_opened',
    label: 'When Fieldbase opens',
    description: 'Runs once per session when the workspace loads.',
    scopes: ['global'],
  },
  {
    type: 'scheduled_daily',
    label: 'Daily schedule (on app open)',
    description: 'Runs once per day at or after the chosen time when open.',
    scopes: ['global', 'library'],
    needsTime: true,
  },
];

export const AUTOMATION_CONDITION_OPS: Array<{
  op: AutomationConditionOp;
  label: string;
  needsValue: boolean;
}> = [
  { op: 'eq', label: 'equals', needsValue: true },
  { op: 'neq', label: 'does not equal', needsValue: true },
  { op: 'contains', label: 'contains', needsValue: true },
  { op: 'not_contains', label: 'does not contain', needsValue: true },
  { op: 'gt', label: '>', needsValue: true },
  { op: 'gte', label: '>=', needsValue: true },
  { op: 'lt', label: '<', needsValue: true },
  { op: 'lte', label: '<=', needsValue: true },
  { op: 'is_empty', label: 'is empty', needsValue: false },
  { op: 'is_not_empty', label: 'is not empty', needsValue: false },
  { op: 'is_true', label: 'is checked / true', needsValue: false },
  { op: 'is_false', label: 'is unchecked / false', needsValue: false },
];

export const AUTOMATION_ACTION_META: Array<{
  type: AutomationActionType;
  label: string;
  description: string;
}> = [
  {
    type: 'set_field_value',
    label: 'Update field value',
    description: 'Set, clear, append, increment, or stamp today/now on a field.',
  },
  {
    type: 'create_record',
    label: 'Create new record',
    description: 'Add a new entry in any library (supports {field} tokens).',
  },
  {
    type: 'duplicate_record',
    label: 'Duplicate current record',
    description: 'Clone the triggering record inside its library.',
  },
  {
    type: 'favorite_record',
    label: 'Favorite record',
    description: 'Star the triggering record into your Favorites list.',
  },
  {
    type: 'unfavorite_record',
    label: 'Unfavorite record',
    description: 'Remove the triggering record from Favorites.',
  },
  {
    type: 'delete_record',
    label: 'Delete record',
    description: 'Move the triggering record to Recycle Bin.',
  },
  {
    type: 'show_notification',
    label: 'Show notification banner',
    description: 'Display a toast message with optional {field} placeholders.',
  },
  {
    type: 'copy_text',
    label: 'Copy text to clipboard',
    description: 'Copy formatted text (supports {field}, {today}, {now}).',
  },
  {
    type: 'run_macro',
    label: 'Run another macro',
    description: 'Chain into another saved automation or macro.',
  },
];

export interface AutomationEvent {
  trigger: AutomationTriggerType;
  libraryId?: string;
  record?: RecordRow;
  prevRecord?: RecordRow | null;
  changedKeys?: string[];
}

export interface AutomationCallbacks {
  getLibraries: () => LibraryDef[];
  getAutomations: () => AutomationDef[];
  getRecord: (libraryId: string, recordId: string) => RecordRow | undefined;
  updateRecordField: (libraryId: string, recordId: string, fieldKey: string, value: CellValue) => void;
  createRecord: (libraryId: string, values: Record<string, CellValue>) => RecordRow | undefined;
  deleteRecord: (libraryId: string, recordId: string) => void;
  setFavorite: (libraryId: string, recordId: string, fav: boolean) => void;
  notify: (message: string, kind?: 'info' | 'success' | 'warning') => void;
  recordRun: (automationId: string, log: AutomationLogEntry) => void;
}

export function interpolateTemplate(
  template: string,
  library?: LibraryDef,
  record?: RecordRow
): string {
  if (!template) return '';
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const nowStr = `${today} ${now.toTimeString().slice(0, 5)}`;

  return template.replace(/\{([^}]+)\}/g, (match, rawKey) => {
    const key = String(rawKey).trim();
    const low = key.toLowerCase();
    if (low === 'today') return today;
    if (low === 'now') return nowStr;
    if (low === 'library_name' || low === 'library') return library?.name || '';
    if (low === 'record_id' || low === 'id') return record?.__id || '';
    if (record) {
      if (record[key] !== undefined && record[key] !== null) return String(record[key]);
      const matchedField = library?.fields.find(
        (f) => f.key.toLowerCase() === low || f.label.toLowerCase() === low
      );
      if (matchedField && record[matchedField.key] !== undefined && record[matchedField.key] !== null) {
        return String(record[matchedField.key]);
      }
    }
    return match;
  });
}

function evalCondition(
  cond: AutomationCondition,
  record: RecordRow | undefined,
  library: LibraryDef | undefined
): boolean {
  if (!record || !cond.fieldKey) return false;
  const raw = record[cond.fieldKey];
  const str = raw === null || raw === undefined ? '' : typeof raw === 'object' ? JSON.stringify(raw) : String(raw).trim();
  const target = interpolateTemplate(cond.value || '', library, record).trim();
  const lowStr = str.toLowerCase();
  const lowTarget = target.toLowerCase();
  const numA = Number(str);
  const numB = Number(target);
  const isEmpty = str === '' || str === '[]';

  switch (cond.op) {
    case 'is_empty':
      return isEmpty;
    case 'is_not_empty':
      return !isEmpty;
    case 'is_true':
      return str === '1' || lowStr === 'true' || lowStr === 'yes' || lowStr === 'on';
    case 'is_false':
      return isEmpty || str === '0' || lowStr === 'false' || lowStr === 'no' || lowStr === 'off';
    case 'eq':
      return Number.isFinite(numA) && Number.isFinite(numB) && str !== '' && target !== ''
        ? numA === numB
        : lowStr === lowTarget;
    case 'neq':
      return Number.isFinite(numA) && Number.isFinite(numB) && str !== '' && target !== ''
        ? numA !== numB
        : lowStr !== lowTarget;
    case 'contains':
      return lowStr.includes(lowTarget);
    case 'not_contains':
      return !lowStr.includes(lowTarget);
    case 'gt':
      return Number.isFinite(numA) && Number.isFinite(numB) ? numA > numB : lowStr > lowTarget;
    case 'gte':
      return Number.isFinite(numA) && Number.isFinite(numB) ? numA >= numB : lowStr >= lowTarget;
    case 'lt':
      return Number.isFinite(numA) && Number.isFinite(numB) ? numA < numB : lowStr < lowTarget;
    case 'lte':
      return Number.isFinite(numA) && Number.isFinite(numB) ? numA <= numB : lowStr <= lowTarget;
    default:
      return false;
  }
}

export function evaluateAutomationConditions(
  automation: AutomationDef,
  record: RecordRow | undefined,
  library: LibraryDef | undefined
): boolean {
  if (!automation.conditions || automation.conditions.length === 0) return true;
  if (!record) return false;
  return automation.conditions.every((c) => evalCondition(c, record, library));
}

export function matchesAutomationTrigger(
  automation: AutomationDef,
  event: AutomationEvent
): boolean {
  if (!automation.enabled) return false;
  if (automation.scope !== 'global' && automation.libraryId && automation.libraryId !== event.libraryId) {
    return false;
  }

  // Exact trigger match OR field-level derived matches on update/create
  if (automation.trigger === event.trigger) {
    if (
      (automation.trigger === 'field_changed' ||
        automation.trigger === 'field_equals' ||
        automation.trigger === 'status_reached') &&
      automation.fieldKey
    ) {
      if (event.changedKeys && !event.changedKeys.includes(automation.fieldKey)) return false;
      if (
        (automation.trigger === 'field_equals' || automation.trigger === 'status_reached') &&
        automation.triggerValue !== undefined &&
        automation.triggerValue !== ''
      ) {
        const cur = String(event.record?.[automation.fieldKey] ?? '').trim().toLowerCase();
        return cur === automation.triggerValue.trim().toLowerCase();
      }
    }
    return true;
  }

  // Automatically allow field-level triggers when a record is created or updated
  if (event.trigger === 'record_updated' || event.trigger === 'record_created') {
    if (!automation.fieldKey) return false;
    const prevVal = String(event.prevRecord?.[automation.fieldKey] ?? '').trim();
    const curVal = String(event.record?.[automation.fieldKey] ?? '').trim();
    const changed =
      event.trigger === 'record_created'
        ? curVal !== ''
        : event.changedKeys
          ? event.changedKeys.includes(automation.fieldKey)
          : prevVal !== curVal;

    if (!changed) return false;
    if (automation.trigger === 'field_changed') return true;
    if (automation.trigger === 'field_equals' || automation.trigger === 'status_reached') {
      const target = (automation.triggerValue || '').trim().toLowerCase();
      if (!target) return false;
      return curVal.toLowerCase() === target;
    }
  }

  return false;
}

export function executeAutomation(
  automation: AutomationDef,
  event: AutomationEvent,
  callbacks: AutomationCallbacks,
  depth = 0
): AutomationLogEntry {
  const at = new Date().toISOString();
  if (depth > 4) {
    const log: AutomationLogEntry = {
      id: uid('alog'),
      automationId: automation.id,
      automationName: automation.name,
      trigger: event.trigger,
      libraryId: event.libraryId,
      recordId: event.record?.__id,
      status: 'error',
      summary: 'Stopped to prevent nested macro loop (depth > 4).',
      at,
    };
    callbacks.recordRun(automation.id, log);
    return log;
  }

  const libs = callbacks.getLibraries();
  const lib = libs.find((l) => l.id === (event.libraryId || automation.libraryId));
  const record = event.record;

  if (!evaluateAutomationConditions(automation, record, lib)) {
    const log: AutomationLogEntry = {
      id: uid('alog'),
      automationId: automation.id,
      automationName: automation.name,
      trigger: event.trigger,
      libraryId: lib?.id,
      recordId: record?.__id,
      status: 'skipped',
      summary: 'Conditions did not match.',
      at,
    };
    callbacks.recordRun(automation.id, log);
    return log;
  }

  const notes: string[] = [];
  let status: AutomationLogEntry['status'] = 'success';

  try {
    for (const action of automation.actions) {
      executeSingleAction(action, lib, record, callbacks, depth, notes);
    }
  } catch (err) {
    status = 'error';
    notes.push(err instanceof Error ? err.message : 'Action failed');
  }

  const log: AutomationLogEntry = {
    id: uid('alog'),
    automationId: automation.id,
    automationName: automation.name,
    trigger: event.trigger,
    libraryId: lib?.id,
    recordId: record?.__id,
    status,
    summary: notes.length > 0 ? notes.join(' · ') : `Completed ${automation.actions.length} action(s).`,
    at,
  };
  callbacks.recordRun(automation.id, log);
  return log;
}

function executeSingleAction(
  action: AutomationAction,
  lib: LibraryDef | undefined,
  record: RecordRow | undefined,
  callbacks: AutomationCallbacks,
  depth: number,
  notes: string[]
) {
  switch (action.type) {
    case 'set_field_value': {
      const targetLibId = action.targetLibraryId || lib?.id;
      if (!targetLibId || !record?.__id || !action.fieldKey) {
        notes.push('Skipped update field (missing record/field)');
        return;
      }
      const fresh = callbacks.getRecord(targetLibId, record.__id) || record;
      const mode = action.valueMode || 'set';
      let nextVal: CellValue = '';
      if (mode === 'clear') {
        nextVal = '';
      } else if (mode === 'today') {
        nextVal = new Date().toISOString().slice(0, 10);
      } else if (mode === 'now') {
        const d = new Date();
        nextVal = `${d.toISOString().slice(0, 10)}T${d.toTimeString().slice(0, 5)}`;
      } else if (mode === 'increment') {
        const cur = Number(fresh[action.fieldKey] ?? 0);
        const delta = Number(action.value ?? 1);
        nextVal = (Number.isFinite(cur) ? cur : 0) + (Number.isFinite(delta) ? delta : 1);
      } else if (mode === 'append') {
        const cur = String(fresh[action.fieldKey] ?? '');
        const add = interpolateTemplate(action.value || '', lib, fresh);
        nextVal = cur ? `${cur}${add}` : add;
      } else {
        nextVal = interpolateTemplate(action.value || '', lib, fresh);
      }
      callbacks.updateRecordField(targetLibId, record.__id, action.fieldKey, nextVal);
      notes.push(`Set ${action.fieldKey} → "${String(nextVal).slice(0, 32)}"`);
      break;
    }
    case 'create_record': {
      const targetLibId = action.targetLibraryId || lib?.id;
      if (!targetLibId) {
        notes.push('Skipped create record (no target library)');
        return;
      }
      const targetLib = callbacks.getLibraries().find((l) => l.id === targetLibId);
      const vals: Record<string, CellValue> = {};
      Object.entries(action.recordValues || {}).forEach(([k, v]) => {
        vals[k] = interpolateTemplate(v, lib, record);
      });
      if (Object.keys(vals).length === 0 && targetLib) {
        const titleField = targetLib.fields.find((f) => f.isTitle) || targetLib.fields[0];
        if (titleField) {
          vals[titleField.key] = interpolateTemplate(
            action.message || action.value || `Auto entry ({today})`,
            lib,
            record
          );
        }
      }
      callbacks.createRecord(targetLibId, vals);
      notes.push(`Created record in ${targetLib?.name || targetLibId}`);
      break;
    }
    case 'duplicate_record': {
      if (!lib || !record) {
        notes.push('Skipped duplicate (no triggering record)');
        return;
      }
      const copy: Record<string, CellValue> = {};
      Object.entries(record).forEach(([k, v]) => {
        if (!k.startsWith('__') && v !== undefined) copy[k] = v;
      });
      callbacks.createRecord(lib.id, copy);
      notes.push(`Duplicated record in ${lib.name}`);
      break;
    }
    case 'delete_record': {
      if (!lib || !record?.__id) {
        notes.push('Skipped delete (no triggering record)');
        return;
      }
      callbacks.deleteRecord(lib.id, record.__id);
      notes.push(`Deleted record from ${lib.name}`);
      break;
    }
    case 'favorite_record': {
      if (!lib || !record?.__id) return;
      callbacks.setFavorite(lib.id, record.__id, true);
      notes.push('Added to Favorites');
      break;
    }
    case 'unfavorite_record': {
      if (!lib || !record?.__id) return;
      callbacks.setFavorite(lib.id, record.__id, false);
      notes.push('Removed from Favorites');
      break;
    }
    case 'show_notification': {
      const msg = interpolateTemplate(
        action.message || action.value || 'Automation executed.',
        lib,
        record
      );
      callbacks.notify(msg, 'success');
      notes.push(`Notified: "${msg.slice(0, 40)}"`);
      break;
    }
    case 'copy_text': {
      const text = interpolateTemplate(action.value || action.message || '', lib, record);
      if (text && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).catch(() => undefined);
      }
      notes.push(`Copied ${text.length} chars`);
      break;
    }
    case 'run_macro': {
      if (!action.macroId) return;
      const target = callbacks.getAutomations().find((a) => a.id === action.macroId);
      if (!target) {
        notes.push('Linked macro not found');
        return;
      }
      executeAutomation(
        target,
        { trigger: 'manual_macro', libraryId: lib?.id, record },
        callbacks,
        depth + 1
      );
      notes.push(`Ran macro "${target.name}"`);
      break;
    }
  }
}

export function runMatchingAutomations(
  event: AutomationEvent,
  callbacks: AutomationCallbacks
): AutomationLogEntry[] {
  const automations = callbacks.getAutomations();
  const logs: AutomationLogEntry[] = [];
  for (const auto of automations) {
    if (matchesAutomationTrigger(auto, event)) {
      logs.push(executeAutomation(auto, event, callbacks));
    }
  }
  return logs;
}

export interface AutomationPreset {
  id: string;
  name: string;
  description: string;
  scope: AutomationScope;
  trigger: AutomationTriggerType;
  actions: AutomationAction[];
}

export const AUTOMATION_PRESETS: AutomationPreset[] = [
  {
    id: 'notify_on_create',
    name: 'Welcome Toast on New Record',
    description: 'Shows a quick confirmation notification whenever a new record is created anywhere.',
    scope: 'global',
    trigger: 'record_created',
    actions: [
      {
        id: 'act_1',
        type: 'show_notification',
        message: 'New entry saved in {library_name} on {today}.',
      },
    ],
  },
  {
    id: 'star_on_status',
    name: 'Auto-Star Important Entries',
    description: 'Automatically marks matching entries as Favorite and displays a reminder banner.',
    scope: 'library',
    trigger: 'field_equals',
    actions: [
      { id: 'act_1', type: 'favorite_record' },
      { id: 'act_2', type: 'show_notification', message: 'Starred record in {library_name}.' },
    ],
  },
  {
    id: 'stamp_date_macro',
    name: 'Daily Workspace Check-in',
    description: 'Runs once per day when you open Fieldbase to display a daily status reminder.',
    scope: 'global',
    trigger: 'scheduled_daily',
    actions: [
      {
        id: 'act_1',
        type: 'show_notification',
        message: 'Good day! Check your overdue reminders for {today}.',
      },
    ],
  },
  {
    id: 'manual_copy_summary',
    name: 'Quick Copy Macro',
    description: 'One-click manual macro that copies today’s date & library summary to clipboard.',
    scope: 'global',
    trigger: 'manual_macro',
    actions: [
      {
        id: 'act_1',
        type: 'copy_text',
        value: 'Fieldbase update · {today} ({now})',
      },
      {
        id: 'act_2',
        type: 'show_notification',
        message: 'Copied quick update stamp to clipboard.',
      },
    ],
  },
];
