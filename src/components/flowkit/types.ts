/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type FlowCategory = 'actions' | 'logic' | 'data' | 'tools';

export type FlowBlockType =
  // Actions (Blue)
  | 'notification'
  | 'show_message'
  | 'open_screen'
  | 'http_request'
  | 'share'
  | 'log_event'
  | 'delay'
  | 'confirm_dialog'
  | 'copy_clipboard'
  | 'emit_event'
  | 'db_create_record'
  | 'db_update_record'
  | 'db_delete_record'
  | 'db_find_records'
  | 'call_workflow'
  // Logic (Amber)
  | 'if_else'
  | 'choice_branch'
  | 'repeat_loop'
  | 'while_loop'
  | 'for_each'
  | 'try_catch'
  | 'multi_condition'
  | 'break_continue'
  | 'return_value'
  | 'stop_flow'
  | 'compare'
  // Data (Emerald)
  | 'user_input'
  | 'set_variable'
  | 'math_calc'
  | 'advanced_math'
  | 'format_text'
  | 'string_ops'
  | 'int_ops'
  | 'list_append'
  | 'list_ops'
  | 'transform_json'
  | 'json_ops'
  | 'regex_extract'
  | 'date_calc'
  | 'map_lookup'
  | 'boolean_ops'
  // Tools (Violet)
  | 'generate_id'
  | 'timestamp'
  | 'random_value'
  | 'hash_encode'
  | 'type_convert'
  | 'validate_value'
  | 'comment_note';

export type StartTriggerMode = 'manual' | 'auto';

export type StartEventCategory = 'data' | 'field' | 'app' | 'global' | 'schedule' | 'external';

export type StartEventScope = 'global' | 'library' | 'field';

export type StartEventType =
  // Records & Library
  | 'record_created'
  | 'record_duplicated'
  | 'record_updated'
  | 'record_deleted'
  | 'record_restored'
  | 'record_opened'
  | 'record_closed'
  | 'record_favorited'
  | 'record_unfavorited'
  | 'bulk_import'
  | 'export_completed'
  | 'library_created'
  | 'library_deleted'
  | 'library_locked'
  | 'library_unlocked'
  // Fields
  | 'field_changed'
  | 'field_filled'
  | 'field_cleared'
  | 'field_equals'
  | 'field_not_equals'
  | 'status_changed'
  | 'status_left'
  | 'threshold_reached'
  | 'field_below_threshold'
  | 'checkbox_checked'
  | 'checkbox_unchecked'
  | 'date_field_reached'
  | 'date_overdue'
  // App & UI
  | 'app_opened'
  | 'app_backgrounded'
  | 'screen_viewed'
  | 'screen_left'
  | 'button_clicked'
  | 'form_submitted'
  | 'form_cancelled'
  | 'search_performed'
  | 'search_cleared'
  | 'filter_applied'
  | 'filter_cleared'
  | 'file_uploaded'
  | 'file_removed'
  // Global & Account
  | 'online_reconnected'
  | 'gone_offline'
  | 'user_signed_in'
  | 'user_signed_out'
  | 'window_focused'
  | 'window_blurred'
  | 'theme_changed'
  | 'backup_created'
  | 'backup_restored'
  | 'idle_timeout'
  // Schedule & Time
  | 'schedule_interval'
  | 'schedule_daily'
  | 'schedule_weekly'
  | 'schedule_monthly'
  | 'schedule_date_field'
  // Communication & External
  | 'chat_message'
  | 'chat_message_sent'
  | 'comment_edited'
  | 'comment_deleted'
  | 'webhook_received'
  | 'sync_completed'
  | 'sync_failed'
  | 'custom_event';

export interface StartEventMeta {
  type: StartEventType;
  label: string;
  category: StartEventCategory;
  scope: StartEventScope;
  description: string;
  oppositeOf?: StartEventType;
  needsLibrary?: boolean;
  needsField?: boolean;
  needsCondition?: boolean;
  needsSchedule?: 'interval' | 'daily' | 'weekly' | 'monthly' | 'date_field';
  needsTarget?: string; // placeholder label for target input (screen/button/webhook/event name)
  payloadVars: string[];
}

export interface StartTriggerConfig {
  mode: StartTriggerMode;
  enabled: boolean;
  // Manual options
  manualLabel?: string;
  requireConfirm?: boolean;
  manualInputs?: string; // comma-separated var names
  shortcutHint?: string;
  // Auto event options
  eventType?: StartEventType;
  libraryId?: string;
  libraryName?: string;
  fieldKey?: string;
  fieldLabel?: string;
  // Optional filter condition
  filterEnabled?: boolean;
  filterOp?: string;
  filterValue?: string;
  // Target details
  targetValue?: string; // screen name, button ID, webhook path, custom event name
  // Schedule details
  intervalValue?: string;
  intervalUnit?: 'minutes' | 'hours' | 'days';
  timeOfDay?: string; // HH:MM
  dayOfWeek?: string; // Mon..Sun
  dayOfMonth?: string; // 1..31
  daysOffset?: string; // -3..7
  // Execution controls
  cooldownSeconds?: string;
  runOncePerRecord?: boolean;
  description?: string;
}

export interface FlowBranch {
  id: string;
  label: string;
  children: FlowBlock[];
}

export type FlowNoteColor = 'amber' | 'blue' | 'emerald' | 'rose' | 'violet';

export interface FlowBlock {
  id: string;
  type: FlowBlockType;
  label: string;
  muted?: boolean;
  note?: string;
  noteColor?: FlowNoteColor;
  config: Record<string, string>;
  branches?: FlowBranch[];
}

export interface FlowWorkflow {
  id: string;
  name: string;
  trigger: string;
  triggerConfig?: StartTriggerConfig;
  description?: string;
  folder?: string;
  tags?: string[];
  favorite?: boolean;
  updatedAt: string;
  blocks: FlowBlock[];
  snippetLines?: import('./snippet/snippetTypes').SnippetLine[];
}

export interface FlowBlockMeta {
  type: FlowBlockType;
  label: string;
  category: FlowCategory;
  description: string;
  defaultConfig: Record<string, string>;
  branching?: boolean;
  createDefaultBranches?: () => FlowBranch[];
}

export interface CategoryTheme {
  id: FlowCategory;
  label: string;
  borderLight: string;
  borderDark: string;
  tintBgLight: string;
  tintBgDark: string;
  iconBg: string;
  badgeTextLight: string;
  badgeTextDark: string;
  tabActive: string;
}

export const CATEGORY_THEMES: Record<FlowCategory, CategoryTheme> = {
  actions: {
    id: 'actions',
    label: 'Actions',
    borderLight: '#3b82f6',
    borderDark: '#60a5fa',
    tintBgLight: '#eff6ff',
    tintBgDark: 'rgba(59, 130, 246, 0.16)',
    iconBg: '#2563eb',
    badgeTextLight: '#1d4ed8',
    badgeTextDark: '#93c5fd',
    tabActive: 'bg-blue-600 text-white border-blue-600',
  },
  logic: {
    id: 'logic',
    label: 'Logic',
    borderLight: '#f59e0b',
    borderDark: '#fbbf24',
    tintBgLight: '#fffbeb',
    tintBgDark: 'rgba(245, 158, 11, 0.16)',
    iconBg: '#d97706',
    badgeTextLight: '#b45309',
    badgeTextDark: '#fcd34d',
    tabActive: 'bg-amber-500 text-white border-amber-500',
  },
  data: {
    id: 'data',
    label: 'Data',
    borderLight: '#10b981',
    borderDark: '#34d399',
    tintBgLight: '#ecfdf5',
    tintBgDark: 'rgba(16, 185, 129, 0.16)',
    iconBg: '#059669',
    badgeTextLight: '#047857',
    badgeTextDark: '#6ee7b7',
    tabActive: 'bg-emerald-600 text-white border-emerald-600',
  },
  tools: {
    id: 'tools',
    label: 'Tools',
    borderLight: '#8b5cf6',
    borderDark: '#a78bfa',
    tintBgLight: '#f5f3ff',
    tintBgDark: 'rgba(139, 92, 246, 0.16)',
    iconBg: '#7c3aed',
    badgeTextLight: '#6d28d9',
    badgeTextDark: '#c4b5fd',
    tabActive: 'bg-violet-600 text-white border-violet-600',
  },
};

export const FLOW_CATEGORIES: FlowCategory[] = ['actions', 'logic', 'data', 'tools'];

export const START_EVENT_CATEGORIES: { id: StartEventCategory; label: string }[] = [
  { id: 'data', label: 'Library' },
  { id: 'field', label: 'Field' },
  { id: 'app', label: 'App & UI' },
  { id: 'global', label: 'Global' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'external', label: 'External' },
];

export const START_EVENT_CATALOG: StartEventMeta[] = [
  // Records & Library (scope: library)
  {
    type: 'record_created',
    label: 'Record Created',
    category: 'data',
    scope: 'library',
    description: 'Fires when a new entry is added to a library',
    needsLibrary: true,
    needsCondition: true,
    payloadVars: ['event.type', 'event.library', 'event.recordId', 'event.value', 'event.user', 'event.timestamp'],
  },
  {
    type: 'record_duplicated',
    label: 'Record Duplicated',
    category: 'data',
    scope: 'library',
    description: 'Fires when an existing record is cloned',
    needsLibrary: true,
    payloadVars: ['event.type', 'event.library', 'event.recordId', 'event.user', 'event.timestamp'],
  },
  {
    type: 'record_updated',
    label: 'Record Updated',
    category: 'data',
    scope: 'library',
    description: 'Fires whenever an existing entry is saved/edited',
    needsLibrary: true,
    needsCondition: true,
    payloadVars: ['event.type', 'event.library', 'event.recordId', 'event.field', 'event.oldValue', 'event.value', 'event.user', 'event.timestamp'],
  },
  {
    type: 'record_deleted',
    label: 'Record Deleted',
    category: 'data',
    scope: 'library',
    oppositeOf: 'record_restored',
    description: 'Fires when a record is moved to Trash or deleted',
    needsLibrary: true,
    payloadVars: ['event.type', 'event.library', 'event.recordId', 'event.user', 'event.timestamp'],
  },
  {
    type: 'record_restored',
    label: 'Record Restored',
    category: 'data',
    scope: 'library',
    oppositeOf: 'record_deleted',
    description: 'Fires when a record is restored from Trash / Recycle Bin',
    needsLibrary: true,
    payloadVars: ['event.type', 'event.library', 'event.recordId', 'event.user', 'event.timestamp'],
  },
  {
    type: 'record_opened',
    label: 'Record Opened',
    category: 'data',
    scope: 'library',
    oppositeOf: 'record_closed',
    description: 'Fires when a user opens an entry form or detail view',
    needsLibrary: true,
    payloadVars: ['event.type', 'event.library', 'event.recordId', 'event.user'],
  },
  {
    type: 'record_closed',
    label: 'Record Closed',
    category: 'data',
    scope: 'library',
    oppositeOf: 'record_opened',
    description: 'Fires when a user closes an entry form or detail view',
    needsLibrary: true,
    payloadVars: ['event.type', 'event.library', 'event.recordId', 'event.user'],
  },
  {
    type: 'record_favorited',
    label: 'Record Favorited',
    category: 'data',
    scope: 'library',
    oppositeOf: 'record_unfavorited',
    description: 'Fires when a record is starred or pinned as favorite',
    needsLibrary: true,
    payloadVars: ['event.type', 'event.library', 'event.recordId', 'event.user'],
  },
  {
    type: 'record_unfavorited',
    label: 'Record Unfavorited',
    category: 'data',
    scope: 'library',
    oppositeOf: 'record_favorited',
    description: 'Fires when a record is removed from favorites',
    needsLibrary: true,
    payloadVars: ['event.type', 'event.library', 'event.recordId', 'event.user'],
  },
  {
    type: 'bulk_import',
    label: 'Records Imported',
    category: 'data',
    scope: 'library',
    oppositeOf: 'export_completed',
    description: 'Fires after CSV, JSON, or Excel rows are imported',
    needsLibrary: true,
    payloadVars: ['event.type', 'event.library', 'event.count', 'event.user', 'event.timestamp'],
  },
  {
    type: 'export_completed',
    label: 'Records Exported',
    category: 'data',
    scope: 'library',
    oppositeOf: 'bulk_import',
    description: 'Fires after a library or view is exported',
    needsLibrary: true,
    payloadVars: ['event.type', 'event.library', 'event.count', 'event.format', 'event.timestamp'],
  },
  {
    type: 'library_created',
    label: 'Library Created',
    category: 'data',
    scope: 'library',
    oppositeOf: 'library_deleted',
    description: 'Fires when a new library is created in the workspace',
    payloadVars: ['event.type', 'event.library', 'event.user', 'event.timestamp'],
  },
  {
    type: 'library_deleted',
    label: 'Library Deleted',
    category: 'data',
    scope: 'library',
    oppositeOf: 'library_created',
    description: 'Fires when a library is permanently deleted',
    payloadVars: ['event.type', 'event.library', 'event.user', 'event.timestamp'],
  },
  {
    type: 'library_locked',
    label: 'Library Locked',
    category: 'data',
    scope: 'library',
    oppositeOf: 'library_unlocked',
    description: 'Fires when a password-protected library is locked',
    needsLibrary: true,
    payloadVars: ['event.type', 'event.library', 'event.timestamp'],
  },
  {
    type: 'library_unlocked',
    label: 'Library Unlocked',
    category: 'data',
    scope: 'library',
    oppositeOf: 'library_locked',
    description: 'Fires when a password-protected library is unlocked',
    needsLibrary: true,
    payloadVars: ['event.type', 'event.library', 'event.timestamp'],
  },

  // Fields (scope: field)
  {
    type: 'field_changed',
    label: 'Field Value Changed',
    category: 'field',
    scope: 'field',
    description: 'Fires when a specific field changes to any new value',
    needsLibrary: true,
    needsField: true,
    needsCondition: true,
    payloadVars: ['event.type', 'event.library', 'event.recordId', 'event.field', 'event.oldValue', 'event.value', 'event.timestamp'],
  },
  {
    type: 'field_filled',
    label: 'Field Filled (Not Empty)',
    category: 'field',
    scope: 'field',
    oppositeOf: 'field_cleared',
    description: 'Fires when a blank field receives a value',
    needsLibrary: true,
    needsField: true,
    payloadVars: ['event.type', 'event.library', 'event.recordId', 'event.field', 'event.value', 'event.timestamp'],
  },
  {
    type: 'field_cleared',
    label: 'Field Cleared (Emptied)',
    category: 'field',
    scope: 'field',
    oppositeOf: 'field_filled',
    description: 'Fires when a previously filled field becomes empty',
    needsLibrary: true,
    needsField: true,
    payloadVars: ['event.type', 'event.library', 'event.recordId', 'event.field', 'event.oldValue', 'event.timestamp'],
  },
  {
    type: 'field_equals',
    label: 'Field Equals Value',
    category: 'field',
    scope: 'field',
    oppositeOf: 'field_not_equals',
    description: 'Fires when a field transitions to match a target value',
    needsLibrary: true,
    needsField: true,
    needsCondition: true,
    payloadVars: ['event.type', 'event.library', 'event.recordId', 'event.field', 'event.oldValue', 'event.value'],
  },
  {
    type: 'field_not_equals',
    label: 'Field No Longer Equals',
    category: 'field',
    scope: 'field',
    oppositeOf: 'field_equals',
    description: 'Fires when a field changes away from a target value',
    needsLibrary: true,
    needsField: true,
    needsCondition: true,
    payloadVars: ['event.type', 'event.library', 'event.recordId', 'event.field', 'event.oldValue', 'event.value'],
  },
  {
    type: 'status_changed',
    label: 'Status Entered',
    category: 'field',
    scope: 'field',
    oppositeOf: 'status_left',
    description: 'Fires when a status or choice field enters a target stage',
    needsLibrary: true,
    needsField: true,
    needsCondition: true,
    payloadVars: ['event.type', 'event.library', 'event.recordId', 'event.field', 'event.oldValue', 'event.value'],
  },
  {
    type: 'status_left',
    label: 'Status Left',
    category: 'field',
    scope: 'field',
    oppositeOf: 'status_changed',
    description: 'Fires when a status or choice field leaves a stage',
    needsLibrary: true,
    needsField: true,
    needsCondition: true,
    payloadVars: ['event.type', 'event.library', 'event.recordId', 'event.field', 'event.oldValue', 'event.value'],
  },
  {
    type: 'threshold_reached',
    label: 'Number Above Threshold',
    category: 'field',
    scope: 'field',
    oppositeOf: 'field_below_threshold',
    description: 'Fires when a numeric field rises at or above a threshold',
    needsLibrary: true,
    needsField: true,
    needsCondition: true,
    payloadVars: ['event.type', 'event.library', 'event.recordId', 'event.field', 'event.oldValue', 'event.value'],
  },
  {
    type: 'field_below_threshold',
    label: 'Number Below Threshold',
    category: 'field',
    scope: 'field',
    oppositeOf: 'threshold_reached',
    description: 'Fires when a numeric field drops below a threshold',
    needsLibrary: true,
    needsField: true,
    needsCondition: true,
    payloadVars: ['event.type', 'event.library', 'event.recordId', 'event.field', 'event.oldValue', 'event.value'],
  },
  {
    type: 'checkbox_checked',
    label: 'Checkbox / Switch On',
    category: 'field',
    scope: 'field',
    oppositeOf: 'checkbox_unchecked',
    description: 'Fires when a boolean field is turned ON / checked',
    needsLibrary: true,
    needsField: true,
    payloadVars: ['event.type', 'event.library', 'event.recordId', 'event.field', 'event.value'],
  },
  {
    type: 'checkbox_unchecked',
    label: 'Checkbox / Switch Off',
    category: 'field',
    scope: 'field',
    oppositeOf: 'checkbox_checked',
    description: 'Fires when a boolean field is turned OFF / unchecked',
    needsLibrary: true,
    needsField: true,
    payloadVars: ['event.type', 'event.library', 'event.recordId', 'event.field', 'event.value'],
  },
  {
    type: 'date_field_reached',
    label: 'Date Field Reached',
    category: 'field',
    scope: 'field',
    oppositeOf: 'date_overdue',
    description: 'Fires when a record date field equals today',
    needsLibrary: true,
    needsField: true,
    payloadVars: ['event.type', 'event.library', 'event.recordId', 'event.field', 'event.value'],
  },
  {
    type: 'date_overdue',
    label: 'Date Field Overdue',
    category: 'field',
    scope: 'field',
    oppositeOf: 'date_field_reached',
    description: 'Fires when a record date field is past due',
    needsLibrary: true,
    needsField: true,
    payloadVars: ['event.type', 'event.library', 'event.recordId', 'event.field', 'event.value'],
  },

  // App & UI
  {
    type: 'app_opened',
    label: 'App Opened',
    category: 'app',
    scope: 'global',
    oppositeOf: 'app_backgrounded',
    description: 'Fires when the workspace loads or comes back to foreground',
    payloadVars: ['event.type', 'event.user', 'event.timestamp'],
  },
  {
    type: 'app_backgrounded',
    label: 'App Backgrounded / Hidden',
    category: 'app',
    scope: 'global',
    oppositeOf: 'app_opened',
    description: 'Fires when the user switches away or minimizes the app',
    payloadVars: ['event.type', 'event.user', 'event.timestamp'],
  },
  {
    type: 'screen_viewed',
    label: 'Screen / View Opened',
    category: 'app',
    scope: 'global',
    oppositeOf: 'screen_left',
    description: 'Fires when navigating to a specific screen or view',
    needsTarget: 'Screen or View name (e.g. dashboard, excel, settings)',
    payloadVars: ['event.type', 'event.target', 'event.user', 'event.timestamp'],
  },
  {
    type: 'screen_left',
    label: 'Screen / View Left',
    category: 'app',
    scope: 'global',
    oppositeOf: 'screen_viewed',
    description: 'Fires when leaving a specific screen or view',
    needsTarget: 'Screen or View name (e.g. dashboard, excel, settings)',
    payloadVars: ['event.type', 'event.target', 'event.user', 'event.timestamp'],
  },
  {
    type: 'button_clicked',
    label: 'Button / Action Clicked',
    category: 'app',
    scope: 'library',
    description: 'Fires when a named button or quick action is tapped',
    needsTarget: 'Button or action ID (e.g. approve_btn)',
    payloadVars: ['event.type', 'event.target', 'event.recordId', 'event.user'],
  },
  {
    type: 'form_submitted',
    label: 'Form Submitted',
    category: 'app',
    scope: 'library',
    oppositeOf: 'form_cancelled',
    description: 'Fires when a user submits a record form',
    needsLibrary: true,
    needsCondition: true,
    payloadVars: ['event.type', 'event.library', 'event.recordId', 'event.value', 'event.user'],
  },
  {
    type: 'form_cancelled',
    label: 'Form Cancelled',
    category: 'app',
    scope: 'library',
    oppositeOf: 'form_submitted',
    description: 'Fires when a user cancels or discards a record form',
    needsLibrary: true,
    payloadVars: ['event.type', 'event.library', 'event.recordId', 'event.user'],
  },
  {
    type: 'search_performed',
    label: 'Search Performed',
    category: 'app',
    scope: 'library',
    oppositeOf: 'search_cleared',
    description: 'Fires when a search query is executed',
    needsTarget: 'Optional query filter',
    payloadVars: ['event.type', 'event.value', 'event.library', 'event.timestamp'],
  },
  {
    type: 'search_cleared',
    label: 'Search Cleared',
    category: 'app',
    scope: 'library',
    oppositeOf: 'search_performed',
    description: 'Fires when an active search query is cleared',
    payloadVars: ['event.type', 'event.library', 'event.timestamp'],
  },
  {
    type: 'filter_applied',
    label: 'Filter / View Applied',
    category: 'app',
    scope: 'library',
    oppositeOf: 'filter_cleared',
    description: 'Fires when a filter or saved view is applied',
    needsLibrary: true,
    payloadVars: ['event.type', 'event.library', 'event.value', 'event.timestamp'],
  },
  {
    type: 'filter_cleared',
    label: 'Filter / View Cleared',
    category: 'app',
    scope: 'library',
    oppositeOf: 'filter_applied',
    description: 'Fires when filters or a saved view are reset',
    needsLibrary: true,
    payloadVars: ['event.type', 'event.library', 'event.timestamp'],
  },
  {
    type: 'file_uploaded',
    label: 'File Uploaded',
    category: 'app',
    scope: 'library',
    oppositeOf: 'file_removed',
    description: 'Fires when an image, PDF, or attachment is added',
    needsLibrary: true,
    payloadVars: ['event.type', 'event.library', 'event.recordId', 'event.value', 'event.timestamp'],
  },
  {
    type: 'file_removed',
    label: 'File Removed',
    category: 'app',
    scope: 'library',
    oppositeOf: 'file_uploaded',
    description: 'Fires when an attachment is removed from a record',
    needsLibrary: true,
    payloadVars: ['event.type', 'event.library', 'event.recordId', 'event.value', 'event.timestamp'],
  },

  // Global & Account
  {
    type: 'online_reconnected',
    label: 'Back Online',
    category: 'global',
    scope: 'global',
    oppositeOf: 'gone_offline',
    description: 'Fires when the device reconnects after being offline',
    payloadVars: ['event.type', 'event.timestamp'],
  },
  {
    type: 'gone_offline',
    label: 'Went Offline',
    category: 'global',
    scope: 'global',
    oppositeOf: 'online_reconnected',
    description: 'Fires when the device loses internet connection',
    payloadVars: ['event.type', 'event.timestamp'],
  },
  {
    type: 'user_signed_in',
    label: 'User Signed In',
    category: 'global',
    scope: 'global',
    oppositeOf: 'user_signed_out',
    description: 'Fires when a user logs into their account',
    payloadVars: ['event.type', 'event.user', 'event.timestamp'],
  },
  {
    type: 'user_signed_out',
    label: 'User Signed Out',
    category: 'global',
    scope: 'global',
    oppositeOf: 'user_signed_in',
    description: 'Fires when a user signs out of their account',
    payloadVars: ['event.type', 'event.user', 'event.timestamp'],
  },
  {
    type: 'window_focused',
    label: 'Window Focused',
    category: 'global',
    scope: 'global',
    oppositeOf: 'window_blurred',
    description: 'Fires when the browser tab/window gains focus',
    payloadVars: ['event.type', 'event.timestamp'],
  },
  {
    type: 'window_blurred',
    label: 'Window Blurred',
    category: 'global',
    scope: 'global',
    oppositeOf: 'window_focused',
    description: 'Fires when the browser tab/window loses focus',
    payloadVars: ['event.type', 'event.timestamp'],
  },
  {
    type: 'theme_changed',
    label: 'Theme Changed',
    category: 'global',
    scope: 'global',
    description: 'Fires when switching between light and dark mode',
    payloadVars: ['event.type', 'event.value', 'event.timestamp'],
  },
  {
    type: 'backup_created',
    label: 'Backup Created',
    category: 'global',
    scope: 'global',
    oppositeOf: 'backup_restored',
    description: 'Fires when a workspace backup snapshot is saved',
    payloadVars: ['event.type', 'event.value', 'event.timestamp'],
  },
  {
    type: 'backup_restored',
    label: 'Backup Restored',
    category: 'global',
    scope: 'global',
    oppositeOf: 'backup_created',
    description: 'Fires when a workspace backup snapshot is restored',
    payloadVars: ['event.type', 'event.value', 'event.timestamp'],
  },
  {
    type: 'idle_timeout',
    label: 'User Idle',
    category: 'global',
    scope: 'global',
    description: 'Fires after a period of inactivity in the workspace',
    payloadVars: ['event.type', 'event.timestamp'],
  },

  // Schedule & Time
  {
    type: 'schedule_interval',
    label: 'Every N Interval',
    category: 'schedule',
    scope: 'global',
    description: 'Runs automatically on a repeating timer',
    needsSchedule: 'interval',
    payloadVars: ['event.type', 'event.timestamp', 'event.runCount'],
  },
  {
    type: 'schedule_daily',
    label: 'Daily at Time',
    category: 'schedule',
    scope: 'global',
    description: 'Runs once every day at a chosen time',
    needsSchedule: 'daily',
    payloadVars: ['event.type', 'event.timestamp'],
  },
  {
    type: 'schedule_weekly',
    label: 'Weekly on Day',
    category: 'schedule',
    scope: 'global',
    description: 'Runs on a chosen weekday and time',
    needsSchedule: 'weekly',
    payloadVars: ['event.type', 'event.timestamp'],
  },
  {
    type: 'schedule_monthly',
    label: 'Monthly on Day',
    category: 'schedule',
    scope: 'global',
    description: 'Runs once per month on a chosen day',
    needsSchedule: 'monthly',
    payloadVars: ['event.type', 'event.timestamp'],
  },
  {
    type: 'schedule_date_field',
    label: 'On Date Field Due',
    category: 'schedule',
    scope: 'field',
    description: 'Runs before, on, or after a record date/reminder field',
    needsLibrary: true,
    needsField: true,
    needsSchedule: 'date_field',
    payloadVars: ['event.type', 'event.library', 'event.field', 'event.recordId', 'event.value', 'event.timestamp'],
  },

  // External & Sync
  {
    type: 'sync_completed',
    label: 'Sync Completed',
    category: 'external',
    scope: 'global',
    oppositeOf: 'sync_failed',
    description: 'Fires after cloud / Google Drive sync finishes',
    payloadVars: ['event.type', 'event.status', 'event.value', 'event.timestamp'],
  },
  {
    type: 'sync_failed',
    label: 'Sync Failed',
    category: 'external',
    scope: 'global',
    oppositeOf: 'sync_completed',
    description: 'Fires when cloud / Google Drive sync encounters an error',
    payloadVars: ['event.type', 'event.status', 'event.value', 'event.timestamp'],
  },
  {
    type: 'chat_message',
    label: 'Chat Message Received',
    category: 'external',
    scope: 'library',
    oppositeOf: 'chat_message_sent',
    description: 'Fires when a new message arrives in shared library chat',
    needsLibrary: true,
    needsCondition: true,
    payloadVars: ['event.type', 'event.library', 'event.value', 'event.user', 'event.timestamp'],
  },
  {
    type: 'chat_message_sent',
    label: 'Chat Message Sent',
    category: 'external',
    scope: 'library',
    oppositeOf: 'chat_message',
    description: 'Fires when you send a message in shared library chat',
    needsLibrary: true,
    payloadVars: ['event.type', 'event.library', 'event.value', 'event.user', 'event.timestamp'],
  },
  {
    type: 'comment_edited',
    label: 'Chat Message Edited',
    category: 'external',
    scope: 'library',
    oppositeOf: 'comment_deleted',
    description: 'Fires when a message in shared chat is edited',
    needsLibrary: true,
    payloadVars: ['event.type', 'event.library', 'event.value', 'event.user', 'event.timestamp'],
  },
  {
    type: 'comment_deleted',
    label: 'Chat Message Deleted',
    category: 'external',
    scope: 'library',
    oppositeOf: 'comment_edited',
    description: 'Fires when a message in shared chat is deleted',
    needsLibrary: true,
    payloadVars: ['event.type', 'event.library', 'event.user', 'event.timestamp'],
  },
  {
    type: 'webhook_received',
    label: 'Webhook / API Event',
    category: 'external',
    scope: 'global',
    description: 'Fires when an external webhook or HTTP trigger hits this flow',
    needsTarget: 'Webhook path or key (e.g. /hooks/order)',
    payloadVars: ['event.type', 'event.target', 'event.value', 'event.timestamp'],
  },
  {
    type: 'custom_event',
    label: 'Custom Event',
    category: 'external',
    scope: 'global',
    description: 'Fires when another workflow emits a matching event name',
    needsTarget: 'Custom event name (e.g. order_ready)',
    needsCondition: true,
    payloadVars: ['event.type', 'event.target', 'event.value', 'event.timestamp'],
  },
];

export const START_EVENT_MAP: Record<StartEventType, StartEventMeta> = Object.fromEntries(
  START_EVENT_CATALOG.map((e) => [e.type, e])
) as Record<StartEventType, StartEventMeta>;

export function getDefaultTriggerConfig(existingLabel?: string): StartTriggerConfig {
  return {
    mode: 'manual',
    enabled: true,
    manualLabel: existingLabel || 'Manual Run',
    requireConfirm: false,
    manualInputs: '',
    shortcutHint: '',
    eventType: 'record_created',
    filterEnabled: false,
    filterOp: '==',
    filterValue: '',
    targetValue: '',
    intervalValue: '15',
    intervalUnit: 'minutes',
    timeOfDay: '09:00',
    dayOfWeek: 'Mon',
    dayOfMonth: '1',
    daysOffset: '0',
    cooldownSeconds: '0',
    runOncePerRecord: false,
    description: '',
  };
}

export function formatTriggerSummary(cfg: StartTriggerConfig | undefined, fallback = 'Manual Run'): string {
  if (!cfg) return fallback;
  if (cfg.mode === 'manual') {
    return (cfg.manualLabel || '').trim() || 'Manual Run';
  }
  const ev = cfg.eventType ? START_EVENT_MAP[cfg.eventType] : undefined;
  const base = ev ? ev.label : 'Auto Event';
  if (cfg.eventType === 'schedule_interval') {
    return `Every ${cfg.intervalValue || '15'} ${cfg.intervalUnit || 'minutes'}`;
  }
  if (cfg.eventType === 'schedule_daily') {
    return `Daily @ ${cfg.timeOfDay || '09:00'}`;
  }
  if (cfg.eventType === 'schedule_weekly') {
    return `Weekly ${cfg.dayOfWeek || 'Mon'} @ ${cfg.timeOfDay || '09:00'}`;
  }
  if (cfg.eventType === 'schedule_monthly') {
    return `Monthly day ${cfg.dayOfMonth || '1'} @ ${cfg.timeOfDay || '09:00'}`;
  }
  if (cfg.eventType === 'schedule_date_field') {
    const off = Number(cfg.daysOffset || 0);
    const when = off === 0 ? 'on date' : off < 0 ? `${Math.abs(off)}d before` : `${off}d after`;
    const where = cfg.fieldLabel || cfg.fieldKey || cfg.libraryName || 'date';
    return `${where} (${when})`;
  }
  const details: string[] = [];
  if (cfg.libraryName) details.push(cfg.libraryName);
  if (cfg.fieldLabel || cfg.fieldKey) details.push(cfg.fieldLabel || cfg.fieldKey || '');
  if (cfg.targetValue) details.push(cfg.targetValue);
  if (cfg.filterEnabled && cfg.filterOp) {
    details.push(`${cfg.filterOp}${cfg.filterValue ? ` ${cfg.filterValue}` : ''}`);
  }
  return details.length > 0 ? `${base} · ${details.join(' ')}` : base;
}

export function getTriggerPayloadVars(cfg: StartTriggerConfig | undefined): string[] {
  if (!cfg) return [];
  if (cfg.mode === 'manual') {
    return (cfg.manualInputs || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  const ev = cfg.eventType ? START_EVENT_MAP[cfg.eventType] : undefined;
  return ev ? ev.payloadVars : ['event.type', 'event.value', 'event.timestamp'];
}

export function fkUid(prefix = 'blk'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;
}

export const BLOCK_CATALOG: FlowBlockMeta[] = [
  // Actions (Blue)
  {
    type: 'notification',
    label: 'Notification',
    category: 'actions',
    description: 'Send a toast or push alert to the user',
    defaultConfig: {
      title: 'Notice',
      message: 'Workflow update completed',
      targetLibraryId: '',
      targetRecordId: '',
      targetScreen: '',
    },
  },
  {
    type: 'show_message',
    label: 'Show Message',
    category: 'actions',
    description: 'Display output text in the preview runner',
    defaultConfig: { message: 'Hello {{name}}!' },
  },
  {
    type: 'open_screen',
    label: 'Open Screen',
    category: 'actions',
    description: 'Navigate to a library, view, or screen name',
    defaultConfig: { screen: 'Dashboard', params: '' },
  },
  {
    type: 'http_request',
    label: 'HTTP Request',
    category: 'actions',
    description: 'Call a REST API with optional retries, timeout & Auth Vault key',
    defaultConfig: {
      method: 'GET',
      url: 'https://api.example.com/status',
      headers: '',
      body: '',
      timeoutSec: '10',
      retries: '0',
      authSecret: '',
      saveAs: 'response',
    },
  },
  {
    type: 'share',
    label: 'Share',
    category: 'actions',
    description: 'Share formatted text or link output',
    defaultConfig: { title: 'Shared update', text: '{{summary}}' },
  },
  {
    type: 'log_event',
    label: 'Log Event',
    category: 'actions',
    description: 'Record an analytics or audit event',
    defaultConfig: { event: 'workflow_step', detail: '' },
  },
  {
    type: 'delay',
    label: 'Delay / Wait',
    category: 'actions',
    description: 'Pause before running the next block',
    defaultConfig: { duration: '2', unit: 'seconds' },
  },
  {
    type: 'confirm_dialog',
    label: 'Confirm Prompt',
    category: 'actions',
    description: 'Ask Yes/No and branch on the user choice',
    defaultConfig: { title: 'Confirm action', message: 'Are you sure you want to continue?' },
    branching: true,
    createDefaultBranches: () => [
      { id: fkUid('br'), label: 'Confirmed (Yes)', children: [] },
      { id: fkUid('br'), label: 'Cancelled (No)', children: [] },
    ],
  },
  {
    type: 'copy_clipboard',
    label: 'Copy Text',
    category: 'actions',
    description: 'Copy text or result to clipboard',
    defaultConfig: { text: '{{summary}}' },
  },
  {
    type: 'emit_event',
    label: 'Emit Event',
    category: 'actions',
    description: 'Fire a custom event to trigger other flows',
    defaultConfig: { eventName: 'order_ready', payload: '{{orderId}}' },
  },
  {
    type: 'db_create_record',
    label: 'Create Record',
    category: 'actions',
    description: 'Add a new record into a chosen library',
    defaultConfig: {
      libraryId: '',
      libraryName: '',
      fieldValues: '{"Title":"{{name}}"}',
      saveAs: 'createdId',
    },
  },
  {
    type: 'db_update_record',
    label: 'Update Record',
    category: 'actions',
    description: 'Update a field on a record by ID',
    defaultConfig: {
      libraryId: '',
      libraryName: '',
      recordId: '{{event.recordId}}',
      fieldKey: '',
      fieldLabel: '',
      value: '',
    },
  },
  {
    type: 'db_delete_record',
    label: 'Delete Record',
    category: 'actions',
    description: 'Move a record into the Recycle Bin',
    defaultConfig: {
      libraryId: '',
      libraryName: '',
      recordId: '{{event.recordId}}',
    },
  },
  {
    type: 'db_find_records',
    label: 'Find Records',
    category: 'data',
    description: 'Query library records matching a field condition',
    defaultConfig: {
      libraryId: '',
      libraryName: '',
      fieldKey: '',
      fieldLabel: '',
      op: '==',
      value: '',
      saveAs: 'foundCount',
      firstIdVar: 'foundId',
    },
  },
  {
    type: 'call_workflow',
    label: 'Call Workflow',
    category: 'actions',
    description: 'Run another saved workflow as a reusable sub-flow',
    defaultConfig: {
      targetWorkflowId: '',
      targetWorkflowName: '',
      passInput: '',
      saveAs: 'subResult',
    },
  },

  // Logic (Amber)
  {
    type: 'if_else',
    label: 'If / Else',
    category: 'logic',
    description: 'Branch flow based on a condition',
    defaultConfig: { left: '{{amount}}', op: '>=', right: '100' },
    branching: true,
    createDefaultBranches: () => [
      { id: fkUid('br'), label: 'If true', children: [] },
      { id: fkUid('br'), label: 'Else (false)', children: [] },
    ],
  },
  {
    type: 'choice_branch',
    label: 'Choice Branch',
    category: 'logic',
    description: 'Match a value against multiple named paths',
    defaultConfig: { value: '{{role}}' },
    branching: true,
    createDefaultBranches: () => [
      { id: fkUid('br'), label: 'Admin', children: [] },
      { id: fkUid('br'), label: 'Member', children: [] },
      { id: fkUid('br'), label: 'Other', children: [] },
    ],
  },
  {
    type: 'repeat_loop',
    label: 'Repeat Loop',
    category: 'logic',
    description: 'Run child blocks a set number of times',
    defaultConfig: { count: '3', indexVar: 'i' },
    branching: true,
    createDefaultBranches: () => [{ id: fkUid('br'), label: 'Loop body', children: [] }],
  },
  {
    type: 'while_loop',
    label: 'While Loop',
    category: 'logic',
    description: 'Repeat while a condition stays true (max 25×)',
    defaultConfig: { left: '{{count}}', op: '<', right: '5', maxIter: '10' },
    branching: true,
    createDefaultBranches: () => [{ id: fkUid('br'), label: 'While true', children: [] }],
  },
  {
    type: 'for_each',
    label: 'For Each Item',
    category: 'logic',
    description: 'Loop over each item in a comma-separated list',
    defaultConfig: { listVar: '{{items}}', itemVar: 'item', indexVar: 'idx' },
    branching: true,
    createDefaultBranches: () => [{ id: fkUid('br'), label: 'Each item', children: [] }],
  },
  {
    type: 'try_catch',
    label: 'Try / Catch',
    category: 'logic',
    description: 'Run steps safely and handle any error path',
    defaultConfig: { errorVar: 'error' },
    branching: true,
    createDefaultBranches: () => [
      { id: fkUid('br'), label: 'Try', children: [] },
      { id: fkUid('br'), label: 'On error', children: [] },
    ],
  },
  {
    type: 'multi_condition',
    label: 'AND / OR Check',
    category: 'logic',
    description: 'Combine two conditions with AND, OR, or XOR',
    defaultConfig: {
      left: '{{amount}}',
      op: '>=',
      right: '100',
      logicOp: 'AND',
      left2: '{{status}}',
      op2: '==',
      right2: 'active',
      saveAs: 'passed',
    },
  },
  {
    type: 'break_continue',
    label: 'Break / Continue',
    category: 'logic',
    description: 'Exit the current loop or skip to next iteration',
    defaultConfig: { loopAction: 'break' },
  },
  {
    type: 'return_value',
    label: 'Return Value',
    category: 'logic',
    description: 'Finish the flow and output a final result',
    defaultConfig: { resultName: 'result', value: '{{total}}' },
  },
  {
    type: 'compare',
    label: 'Check Condition',
    category: 'logic',
    description: 'Store a true/false check into a variable',
    defaultConfig: { left: '{{email}}', op: 'contains', right: '@', saveAs: 'isValid' },
  },
  {
    type: 'stop_flow',
    label: 'Stop Flow',
    category: 'logic',
    description: 'End workflow execution immediately',
    defaultConfig: { reason: 'Flow completed' },
  },

  // Data (Emerald)
  {
    type: 'user_input',
    label: 'User Input',
    category: 'data',
    description: 'Pause and ask the user to enter a value',
    defaultConfig: { prompt: 'Enter value', varName: 'input', inputType: 'text', defaultValue: '' },
  },
  {
    type: 'set_variable',
    label: 'Set Variable',
    category: 'data',
    description: 'Create or update a named workflow variable',
    defaultConfig: { varName: 'status', value: 'active' },
  },
  {
    type: 'math_calc',
    label: 'Math Calc',
    category: 'data',
    description: 'Compute a numeric formula (+, −, ×, ÷)',
    defaultConfig: { left: '{{price}}', op: '*', right: '{{qty}}', saveAs: 'total' },
  },
  {
    type: 'advanced_math',
    label: 'Math Function',
    category: 'data',
    description: 'Round, floor, ceil, abs, sqrt, min, max, clamp',
    defaultConfig: { mathFn: 'round', value: '{{total}}', extra: '2', saveAs: 'rounded' },
  },
  {
    type: 'format_text',
    label: 'Format Text',
    category: 'data',
    description: 'Transform casing, trim, or combine text',
    defaultConfig: { mode: 'upper', text: '{{name}}', saveAs: 'formatted' },
  },
  {
    type: 'string_ops',
    label: 'String Methods',
    category: 'data',
    description: 'Replace, slice, split, slug, camel/snake case, count, strip HTML, pad',
    defaultConfig: { textFn: 'replace', text: '{{name}}', arg1: ' ', arg2: '-', saveAs: 'result' },
  },
  {
    type: 'int_ops',
    label: 'Number / Int Methods',
    category: 'data',
    description: 'Parse int/float, round, clamp, even/odd, currency, %, ordinal, roman',
    defaultConfig: { intFn: 'to_int', value: '{{amount}}', arg1: '2', arg2: '', saveAs: 'numResult' },
  },
  {
    type: 'list_append',
    label: 'Append to List',
    category: 'data',
    description: 'Add an item onto a comma-separated list',
    defaultConfig: { listVar: 'items', item: '{{entry}}' },
  },
  {
    type: 'list_ops',
    label: 'List / Array Methods',
    category: 'data',
    description: 'Length, first/last, sort, unique, filter, sum, avg, median, min/max',
    defaultConfig: { listFn: 'length', listVar: 'items', arg1: '', arg2: '', saveAs: 'listResult' },
  },
  {
    type: 'transform_json',
    label: 'Build JSON',
    category: 'data',
    description: 'Store a JSON template into a variable',
    defaultConfig: { saveAs: 'payload', template: '{"name":"{{name}}"}' },
  },
  {
    type: 'json_ops',
    label: 'JSON / Object Methods',
    category: 'data',
    description: 'Get/set path, keys, values, merge, delete key, prettify, validate',
    defaultConfig: { jsonFn: 'get_path', source: '{"a":"1"}', arg1: 'a', arg2: '', saveAs: 'jsonResult' },
  },
  {
    type: 'regex_extract',
    label: 'Regex Extract',
    category: 'data',
    description: 'Find or extract text using a regular expression',
    defaultConfig: { text: '{{email}}', pattern: '@(.+)$', saveAs: 'domain' },
  },
  {
    type: 'date_calc',
    label: 'Date & Time Methods',
    category: 'data',
    description: 'Add/diff days/hours/months, format, weekday, quarter, relative, age',
    defaultConfig: { dateValue: '{{today}}', amount: '7', dateUnit: 'days', saveAs: 'dueDate' },
  },
  {
    type: 'map_lookup',
    label: 'Key Lookup',
    category: 'data',
    description: 'Look up a value by key from JSON or key=value pairs',
    defaultConfig: { source: '{"a":"1","b":"2"}', key: 'a', fallback: '', saveAs: 'found' },
  },
  {
    type: 'boolean_ops',
    label: 'Boolean Methods',
    category: 'logic',
    description: 'NOT, AND, OR, XOR, toggle, Yes/No or 1/0 conversion',
    defaultConfig: { boolFn: 'toggle', value: '{{flag}}', arg1: '', saveAs: 'boolResult' },
  },

  // Tools (Violet)
  {
    type: 'generate_id',
    label: 'Generate ID',
    category: 'tools',
    description: 'Create a unique code or reference ID',
    defaultConfig: { prefix: 'ORD', saveAs: 'refId' },
  },
  {
    type: 'timestamp',
    label: 'Timestamp',
    category: 'tools',
    description: 'Capture the current date or time',
    defaultConfig: { format: 'date', saveAs: 'today' },
  },
  {
    type: 'random_value',
    label: 'Random Value',
    category: 'tools',
    description: 'Pick a random number between min and max',
    defaultConfig: { min: '1', max: '100', saveAs: 'rand' },
  },
  {
    type: 'hash_encode',
    label: 'Encode / Decode',
    category: 'tools',
    description: 'Base64, URL encode/decode, or JSON escape text',
    defaultConfig: { encodeMode: 'base64_encode', text: '{{name}}', saveAs: 'encoded' },
  },
  {
    type: 'type_convert',
    label: 'Convert / Cast Type',
    category: 'tools',
    description: 'Convert values to string, int, float, boolean, list, date, JSON, or typeof',
    defaultConfig: { convertTo: 'to_string', value: '{{value}}', fallback: '', saveAs: 'converted' },
  },
  {
    type: 'validate_value',
    label: 'Validate Data',
    category: 'tools',
    description: 'Check email, URL, number, phone, date, or JSON',
    defaultConfig: { validateKind: 'email', value: '{{email}}', extra: '', saveAs: 'isValid' },
  },
  {
    type: 'comment_note',
    label: 'Comment / Note',
    category: 'tools',
    description: 'Leave documentation inside the workflow tree',
    defaultConfig: { text: 'Explain this step here' },
  },
];

export const BLOCK_META_MAP: Record<FlowBlockType, FlowBlockMeta> = Object.fromEntries(
  BLOCK_CATALOG.map((m) => [m.type, m])
) as Record<FlowBlockType, FlowBlockMeta>;

export function createBlock(type: FlowBlockType, overrides?: Partial<FlowBlock>): FlowBlock {
  const meta = BLOCK_META_MAP[type];
  return {
    id: fkUid('blk'),
    type,
    label: overrides?.label ?? meta.label,
    muted: overrides?.muted ?? false,
    note: overrides?.note ?? '',
    noteColor: overrides?.noteColor,
    config: { ...meta.defaultConfig, ...(overrides?.config || {}) },
    branches: meta.branching
      ? overrides?.branches ?? (meta.createDefaultBranches ? meta.createDefaultBranches() : [])
      : undefined,
  };
}

export function getBlockSummary(block: FlowBlock): string {
  const c = block.config || {};
  switch (block.type) {
    case 'notification':
      return `${c.title || 'Alert'}: ${c.message || ''}`.trim();
    case 'show_message':
      return c.message ? `"${c.message}"` : '(empty message)';
    case 'open_screen':
      return `${c.screen || 'Home'}${c.params ? ` (${c.params})` : ''}`;
    case 'http_request':
      return `${(c.method || 'GET').toUpperCase()} ${c.url || ''}`.trim();
    case 'share':
      return `${c.title || 'Share'} → ${c.text || ''}`.trim();
    case 'log_event':
      return `${c.event || 'event'}${c.detail ? `: ${c.detail}` : ''}`;
    case 'delay':
      return `Wait ${c.duration || '1'} ${c.unit || 'seconds'}`;
    case 'confirm_dialog':
      return `Ask: ${c.message || c.title || 'Confirm?'}`;
    case 'copy_clipboard':
      return `Copy "${c.text || ''}"`;
    case 'emit_event':
      return `Emit ${c.eventName || 'event'}${c.payload ? ` (${c.payload})` : ''}`;
    case 'db_create_record':
      return `Add to ${c.libraryName || 'library'} → ${c.saveAs || 'createdId'}`;
    case 'db_update_record':
      return `${c.libraryName || 'library'}.${c.fieldLabel || c.fieldKey || 'field'} = ${c.value ?? ''}`;
    case 'db_delete_record':
      return `Trash ${c.libraryName || 'library'} [${c.recordId || 'id'}]`;
    case 'db_find_records':
      return `Find ${c.libraryName || 'library'} (${c.fieldLabel || c.fieldKey || '*'} ${c.op || '=='} ${c.value || ''})`;
    case 'call_workflow':
      return `Run "${c.targetWorkflowName || 'Select flow'}" → ${c.saveAs || 'subResult'}`;
    case 'if_else':
      return `${c.left || '?'} ${c.op || '=='} ${c.right ?? ''}`.trim();
    case 'choice_branch':
      return `Switch on ${c.value || '?'} (${block.branches?.length || 0} paths)`;
    case 'repeat_loop':
      return `Repeat ${c.count || '1'}× (as ${c.indexVar || 'i'})`;
    case 'while_loop':
      return `While ${c.left || '?'} ${c.op || '<'} ${c.right ?? ''}`.trim();
    case 'for_each':
      return `For each ${c.itemVar || 'item'} in ${c.listVar || 'list'}`;
    case 'try_catch':
      return `Try / Catch (→ ${c.errorVar || 'error'})`;
    case 'multi_condition':
      return `${c.saveAs || 'passed'} = (${c.left || '?'} ${c.op || '=='} ${c.right ?? ''}) ${c.logicOp || 'AND'} (${c.left2 || '?'} ${c.op2 || '=='} ${c.right2 ?? ''})`;
    case 'break_continue':
      return (c.loopAction || 'break') === 'continue' ? 'Continue next loop step' : 'Break out of loop';
    case 'return_value':
      return `Return ${c.resultName || 'result'} = ${c.value ?? ''}`;
    case 'compare':
      return `${c.saveAs || 'result'} = (${c.left || '?'} ${c.op || '=='} ${c.right ?? ''})`;
    case 'stop_flow':
      return c.reason || 'Stop execution';
    case 'user_input':
      return `Ask "${c.prompt || 'Input'}" → ${c.varName || 'input'}`;
    case 'set_variable':
      return `${c.varName || 'var'} = ${c.value ?? ''}`;
    case 'math_calc':
      return `${c.saveAs || 'result'} = ${c.left || '0'} ${c.op || '+'} ${c.right || '0'}`;
    case 'advanced_math':
      return `${c.saveAs || 'rounded'} = ${c.mathFn || 'round'}(${c.value || '0'})`;
    case 'format_text':
      return `${c.saveAs || 'text'} = ${c.mode || 'trim'}(${c.text || ''})`;
    case 'string_ops':
      return `${c.saveAs || 'result'} = ${c.textFn || 'replace'}(${c.text || ''})`;
    case 'int_ops':
      return `${c.saveAs || 'numResult'} = ${c.intFn || 'to_int'}(${c.value || '0'})`;
    case 'list_append':
      return `${c.listVar || 'items'}.push(${c.item || ''})`;
    case 'list_ops':
      return `${c.saveAs || 'listResult'} = ${c.listFn || 'length'}(${c.listVar || 'items'})`;
    case 'transform_json':
      return `${c.saveAs || 'payload'} = ${c.template || '{}'}`;
    case 'json_ops':
      return `${c.saveAs || 'jsonResult'} = ${c.jsonFn || 'get_path'}(${c.arg1 || 'key'})`;
    case 'regex_extract':
      return `${c.saveAs || 'match'} = /${c.pattern || ''}/ on ${c.text || ''}`;
    case 'date_calc':
      return `${c.saveAs || 'dueDate'} = ${c.dateUnit || 'days'}(${c.dateValue || 'today'}${c.amount ? `, ${c.amount}` : ''})`;
    case 'map_lookup':
      return `${c.saveAs || 'found'} = map[${c.key || '?'}]`;
    case 'boolean_ops':
      return `${c.saveAs || 'boolResult'} = ${c.boolFn || 'toggle'}(${c.value || 'false'})`;
    case 'generate_id':
      return `${c.saveAs || 'id'} = ${c.prefix || 'ID'}-####`;
    case 'timestamp':
      return `${c.saveAs || 'now'} = ${c.format || 'date'}`;
    case 'random_value':
      return `${c.saveAs || 'rand'} ∈ [${c.min || '1'}, ${c.max || '100'}]`;
    case 'hash_encode':
      return `${c.saveAs || 'encoded'} = ${c.encodeMode || 'base64_encode'}(${c.text || ''})`;
    case 'type_convert':
      return `${c.saveAs || 'converted'} = ${c.convertTo || 'to_string'}(${c.value || ''})`;
    case 'validate_value':
      return `${c.saveAs || 'isValid'} = is_${c.validateKind || 'email'}(${c.value || ''})`;
    case 'comment_note':
      return c.text || '(note)';
    default:
      return '';
  }
}

export function buildBlankWorkflow(name = 'Untitled Flow'): FlowWorkflow {
  const triggerConfig = getDefaultTriggerConfig('Manual Run');
  return {
    id: fkUid('wf'),
    name,
    trigger: formatTriggerSummary(triggerConfig),
    triggerConfig,
    description: 'Blank workflow starting at Start',
    updatedAt: new Date().toISOString(),
    blocks: [],
  };
}

export function buildStarterTemplates(): FlowWorkflow[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'tpl_blank',
      name: 'Blank Flow',
      trigger: 'Manual Run',
      triggerConfig: getDefaultTriggerConfig('Manual Run'),
      description: 'Start from an empty canvas with only the Start node.',
      updatedAt: now,
      blocks: [],
    },
    {
      id: 'tpl_order_check',
      name: 'Order Check Flow',
      trigger: 'Record Created · Orders',
      triggerConfig: {
        ...getDefaultTriggerConfig('Record Created'),
        mode: 'auto',
        eventType: 'record_created',
        libraryName: 'Orders',
        filterEnabled: false,
      },
      description: 'Calculate order total, apply VIP discount branch, and notify.',
      updatedAt: now,
      blocks: [
        createBlock('user_input', {
          config: { prompt: 'Order subtotal ($)', varName: 'subtotal', inputType: 'number', defaultValue: '120' },
        }),
        createBlock('user_input', {
          config: { prompt: 'Quantity', varName: 'qty', inputType: 'number', defaultValue: '2' },
        }),
        createBlock('math_calc', {
          label: 'Compute Total',
          config: { left: '{{subtotal}}', op: '*', right: '{{qty}}', saveAs: 'total' },
        }),
        createBlock('generate_id', {
          config: { prefix: 'ORD', saveAs: 'orderId' },
        }),
        createBlock('if_else', {
          label: 'High-Value Check',
          config: { left: '{{total}}', op: '>=', right: '200' },
          branches: [
            {
              id: fkUid('br'),
              label: 'If true',
              children: [
                createBlock('set_variable', { config: { varName: 'tier', value: 'Priority Shipping' } }),
                createBlock('notification', {
                  config: { title: 'Priority Order', message: '{{orderId}} total ${{total}} qualifies for free express!' },
                }),
              ],
            },
            {
              id: fkUid('br'),
              label: 'Else (false)',
              children: [
                createBlock('set_variable', { config: { varName: 'tier', value: 'Standard Shipping' } }),
                createBlock('show_message', {
                  config: { message: 'Order {{orderId}} placed: ${{total}} ({{tier}})' },
                }),
              ],
            },
          ],
        }),
      ],
    },
    {
      id: 'tpl_onboarding',
      name: 'Welcome Onboarding',
      trigger: 'New Member Signup',
      description: 'Validate email, greet by role, and log welcome event.',
      updatedAt: now,
      blocks: [
        createBlock('user_input', {
          config: { prompt: 'Your name', varName: 'name', inputType: 'text', defaultValue: 'Alex' },
        }),
        createBlock('user_input', {
          config: { prompt: 'Work email', varName: 'email', inputType: 'text', defaultValue: 'alex@company.com' },
        }),
        createBlock('compare', {
          label: 'Validate Email',
          config: { left: '{{email}}', op: 'contains', right: '@', saveAs: 'emailValid' },
        }),
        createBlock('if_else', {
          label: 'Valid Email?',
          config: { left: '{{emailValid}}', op: '==', right: 'true' },
          branches: [
            {
              id: fkUid('br'),
              label: 'If true',
              children: [
                createBlock('timestamp', { config: { format: 'date', saveAs: 'joinedOn' } }),
                createBlock('show_message', {
                  config: { message: 'Welcome aboard, {{name}}! Joined on {{joinedOn}}.' },
                }),
                createBlock('log_event', {
                  config: { event: 'member_onboarded', detail: '{{email}}' },
                }),
              ],
            },
            {
              id: fkUid('br'),
              label: 'Else (false)',
              children: [
                createBlock('notification', {
                  config: { title: 'Invalid Email', message: 'Please enter a valid email address.' },
                }),
                createBlock('stop_flow', { config: { reason: 'Invalid email address' } }),
              ],
            },
          ],
        }),
      ],
    },
  ];
}
