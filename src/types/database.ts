/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { MediaAsset, isMediaAsset } from '../components/MediaPickers';

export type { MediaAsset };
export { isMediaAsset };

export type CellValue =
  | string
  | number
  | null
  | { __blob__: true; bytes: number }
  | MediaAsset;

export type FieldType =
  | 'text'
  | 'textarea'
  | 'integer'
  | 'real'
  | 'range'
  | 'rating'
  | 'duration'
  | 'checkbox'
  | 'checkbox_group'
  | 'radio'
  | 'list'
  | 'select'
  | 'multiselect'
  | 'date'
  | 'time'
  | 'datetime'
  | 'month'
  | 'week'
  | 'year'
  | 'color'
  | 'email'
  | 'url'
  | 'tel'
  | 'address'
  | 'contact'
  | 'location'
  | 'json'
  | 'file'
  | 'camera'
  | 'audio'
  | 'video'
  | 'signature'
  | 'draw'
  | 'relation'
  | 'formula'
  | 'password'
  | 'barcode'
  | 'lookup'
  | 'rollup'
  | 'layout_row'
  | 'layout_column'
  | 'layout_page'
  | 'layout_collapse'
  | 'layout_accordion'
  | 'layout_wizard'
  | 'layout_fork'
  | 'layout_spacer'
  | 'layout_text'
  | 'status'
  | 'subform';

export const LAYOUT_FIELD_TYPES: ReadonlySet<FieldType> = new Set<FieldType>([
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

export function isLayoutFieldType(type: FieldType): boolean {
  return LAYOUT_FIELD_TYPES.has(type);
}

export function isContainerLayoutType(type: FieldType): boolean {
  return (
    type === 'layout_row' ||
    type === 'layout_column' ||
    type === 'layout_page' ||
    type === 'layout_collapse' ||
    type === 'layout_accordion' ||
    type === 'layout_wizard' ||
    type === 'layout_fork'
  );
}

export type LibraryIconName =
  | 'building'
  | 'users'
  | 'checkSquare'
  | 'clipboard'
  | 'package'
  | 'wallet'
  | 'fileText'
  | 'layers'
  | 'calendar'
  | 'briefcase'
  | 'compass'
  | 'bookmark'
  | 'home'
  | 'heart'
  | 'star'
  | 'shoppingCart'
  | 'truck'
  | 'wrench'
  | 'cpu'
  | 'globe'
  | 'mapPin'
  | 'camera'
  | 'music'
  | 'bookOpen'
  | 'graduationCap'
  | 'stethoscope'
  | 'utensils'
  | 'car'
  | 'plane'
  | 'shield'
  | 'key'
  | 'tag'
  | 'clock'
  | 'flame'
  | 'leaf'
  | 'database';

export type ViewMode = 'table' | 'kanban' | 'gallery' | 'split' | 'calendar' | 'timeline' | 'matrix' | 'feed' | 'slides' | 'reports' | 'charts' | 'excel' | 'doc';

export interface LayoutContainerStyle {
  bgColor?: string;
  borderColor?: string;
  borderWidth?: string;
  borderRadius?: string;
  textColor?: string;
  padding?: string;
  gap?: string;
  align?: 'start' | 'center' | 'end' | 'stretch';
  justify?: 'start' | 'center' | 'end' | 'between';
}

export interface FieldVisualStyle {
  width?: string; // percentage or px relative to form container, e.g. '100%' or '50%'
  height?: string; // percentage or px relative to form container, e.g. 'auto' or '80px'
  textColor?: string;
  bgColor?: string;
  fontWeight?: 'normal' | 'medium' | 'semibold' | 'bold' | '';
  fontSize?: string; // e.g. '14px'
  borderStyle?: 'none' | 'solid' | 'dashed' | 'dotted' | '';
  borderWidth?: string; // e.g. '1px'
  borderColor?: string;
  borderRadius?: string; // e.g. '8px'
  padding?: string; // e.g. '10px'
  margin?: string; // e.g. '4px 0'
  placeholderColor?: string;
  textAlign?: 'start' | 'center' | 'end';
}

export interface WorkflowStage {
  label: string;
  color?: string;
  category?: 'todo' | 'in_progress' | 'done' | 'blocked';
  allowedNext?: string[];
}

export type NumberValidationOp =
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'eq'
  | 'neq'
  | 'between'
  | 'not_between'
  | 'contains'
  | 'not_contains';

export interface NumberValidationRule {
  op: NumberValidationOp;
  value?: string;
  value2?: string;
  message?: string;
}

export type FieldValidationOp =
  | 'not_empty'
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'between'
  | 'not_between'
  | 'contains'
  | 'not_contains'
  | 'starts_with'
  | 'ends_with'
  | 'regex'
  | 'min_length'
  | 'max_length'
  | 'in_list'
  | 'not_in_list';

export interface FieldValidationRule {
  id: string;
  op: FieldValidationOp;
  value?: string;
  value2?: string;
  caseSensitive?: boolean;
  message?: string;
}

export const FIELD_VALIDATION_OP_OPTIONS: Array<{
  op: FieldValidationOp;
  label: string;
  needsValue: boolean;
  needsValue2?: boolean;
  hint?: string;
}> = [
  { op: 'not_empty', label: 'Must not be empty', needsValue: false },
  { op: 'eq', label: 'Equal to (=)', needsValue: true },
  { op: 'neq', label: 'Not equal to (!=)', needsValue: true },
  { op: 'gt', label: 'Greater than (>)', needsValue: true },
  { op: 'gte', label: 'Greater than or equal (>=)', needsValue: true },
  { op: 'lt', label: 'Less than (<)', needsValue: true },
  { op: 'lte', label: 'Less than or equal (<=)', needsValue: true },
  { op: 'between', label: 'Between (inclusive)', needsValue: true, needsValue2: true },
  { op: 'not_between', label: 'Not between', needsValue: true, needsValue2: true },
  { op: 'contains', label: 'Contains', needsValue: true },
  { op: 'not_contains', label: 'Does not contain', needsValue: true },
  { op: 'starts_with', label: 'Starts with', needsValue: true },
  { op: 'ends_with', label: 'Ends with', needsValue: true },
  { op: 'regex', label: 'Matches pattern (regex)', needsValue: true, hint: 'e.g. ^[A-Z]{2}-\\d{4}$' },
  { op: 'min_length', label: 'Minimum length (chars)', needsValue: true },
  { op: 'max_length', label: 'Maximum length (chars)', needsValue: true },
  { op: 'in_list', label: 'Is one of (comma-separated)', needsValue: true, hint: 'e.g. Red, Green, Blue' },
  { op: 'not_in_list', label: 'Is not one of (comma-separated)', needsValue: true, hint: 'e.g. Test, Demo' },
];

export type ChoiceDisplayAs =
  | 'default'
  | 'select'
  | 'combobox'
  | 'radio'
  | 'checkbox'
  | 'switch'
  | 'pills'
  | 'list';

export type RatingShape =
  | 'star'
  | 'heart'
  | 'thumbs'
  | 'flame'
  | 'trophy'
  | 'crown'
  | 'circle'
  | 'smile'
  | 'emoji';

export interface FieldOptions {
  // Range & Rating
  min?: number;
  max?: number;
  step?: number;
  defaultValue?: number | string;
  showValue?: boolean;
  showNumberInput?: boolean;
  unit?: string;
  ratingLabels?: Record<number, string>;
  ratingShape?: RatingShape;
  ratingEmoji?: string;

  // Choice & Multi-choice
  choices?: string[];
  displayMode?: 'dropdown' | 'radio';
  choiceDisplayAs?: ChoiceDisplayAs;
  choiceLayout?: 'vertical' | 'horizontal';
  choiceDirection?: 'start_to_end' | 'top_to_bottom' | 'end_to_start' | 'bottom_to_top';
  choiceColors?: Record<string, string>;
  choiceIcons?: Record<string, string>;
  choiceStyles?: Record<string, string>; // legacy per-choice style string
  choiceItemStyles?: Record<string, FieldVisualStyle>; // structured per-choice styling
  defaultChoice?: string; // optional default option for single-choice / select / radio / status
  defaultChoices?: string[]; // optional default options for multiselect / checkbox_group / list
  allowCreateOption?: boolean; // allow creating new items/options directly while entering data
  directEdit?: boolean; // allow inline editing directly in table/card/list views

  // Number formatting & validation
  displayFormat?: 'plain' | 'currency' | 'percent';
  currencySymbol?: string;
  decimalPlaces?: number;
  thousandsSeparator?: boolean;
  numberValidation?: NumberValidationRule;
  validationRules?: FieldValidationRule[];

  // Text validation & counters
  minLength?: number;
  maxLength?: number;
  maxWords?: number;
  showCharCount?: boolean;
  showWordCount?: boolean;
  placeholder?: string;

  // Boolean (internal type: 'checkbox')
  allowNull?: boolean;
  booleanFormat?: 'switch' | 'checkbox' | 'radio';
  booleanOnLabel?: string;
  booleanOffLabel?: string;
  booleanDefault?: 'on' | 'off';

  // Files & Media
  multiple?: boolean;
  allowedMimeTypes?: string[];
  allowedExtensions?: string[];
  maxFileSizeMb?: number;
  storageMode?: 'managed' | 'blob';
  videoFacingMode?: 'default' | 'environment' | 'user';
  isGalleryPlaceholder?: boolean;

  // Relation (1:1 / 1:N / M:N foreign key)
  targetLibraryId?: string;
  displayField?: string;
  relationCardinality?: '1:1' | '1:N' | 'M:N';
  onDelete?: 'SET NULL' | 'RESTRICT' | 'CASCADE';
  openChildDirectly?: boolean;

  // Formula (safe AST expression)
  expression?: string;
  formulaRealtime?: boolean;

  // Markdown (for textarea / notes)
  markdown?: boolean;

  // Validation & automation
  unique?: boolean;
  autoGenerate?: 'none' | 'random_number' | 'random_string' | 'random_password' | 'uuid';
  autoGenLength?: number;
  autoGenMinLength?: number;
  autoGenMaxLength?: number;
  autoGenMinNum?: number;
  autoGenMaxNum?: number;
  autoGenIncludeUpper?: boolean;
  autoGenIncludeLower?: boolean;
  autoGenIncludeDigits?: boolean;
  autoGenIncludeSymbols?: boolean;
  prefix?: string;
  suffix?: string;
  recordPrefixSuffix?: boolean; // when true, prepend/append prefix & suffix into saved record value
  autocompleteSource?: { libraryId: string; fieldKey: string };
  autocompleteEnabled?: boolean;
  autocompleteSourceFieldKey?: string; // column in current library for autocomplete suggestions
  autoIncrement?: boolean;
  usePreviousValue?: boolean;
  customCss?: string; // deprecated; kept optional for reading older records safely
  fieldStyle?: FieldVisualStyle;

  // Optional input tiles
  enableVoiceInput?: boolean;
  voiceMode?: 'toggle' | 'hold'; // normal tap toggle vs hold-and-speak / release-to-save
  enableOcrTile?: boolean; // image-to-text / text recognition tile
  enableColorTile?: boolean;
  enableContactPicker?: boolean;
  enableIconTile?: boolean;
  enableCalculatorTile?: boolean;
  enableNumberPickerTile?: boolean;
  enableAiAssist?: boolean;
  enableSetEventTile?: boolean;
  enablePasteTile?: boolean;
  enableSpellcheckTile?: boolean;
  enableHelpTile?: boolean;
  enableCaseConvertTile?: boolean;
  enableClearTile?: boolean;
  enablePasswordGenTile?: boolean;
  enableFullscreenCanvasTile?: boolean;
  helpExample?: string;
  tilePosition?: 'top' | 'bottom' | 'left' | 'right';

  // Status / workflow field
  statusStages?: WorkflowStage[];
  statusStrictFlow?: boolean;

  // Repeating group / subform field
  subformLibraryId?: string;
  subformColumns?: string[];
  subformRepeatable?: boolean;
  subformOnDelete?: 'keep' | 'delete';
  subformLayout?: 'grid' | 'table' | 'stacked';
  subformGridCols?: 1 | 2 | 3;
  subformDensity?: 'comfortable' | 'compact';
  subformShowLabels?: boolean;
  subformHeaderBg?: string;
  subformBordered?: boolean;

  // Lookup (pulls column from a related record)
  lookupRelationKey?: string;
  lookupTargetFieldKey?: string;

  // Rollup (aggregates column from linked child records)
  rollupLibraryId?: string;
  rollupRelationKey?: string;
  rollupTargetFieldKey?: string;
  rollupAgg?: 'count' | 'sum' | 'avg' | 'min' | 'max';

  // Date & Time customization
  dateFormat?: 'iso' | 'dmy' | 'mdy' | 'long' | 'custom';
  customDateFormat?: string;
  timeFormat?: '24h' | '12h' | 'custom';
  showSeconds?: boolean;
  minuteStep?: number;
  allowCustomInput?: boolean;
  defaultToNow?: boolean;
  enableRepeat?: boolean;
  defaultRepeat?: 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';
  minDate?: string;
  maxDate?: string;
  minTime?: string;
  maxTime?: string;

  // Conditional field visibility / dependency
  visibilityRule?: FieldVisibilityRule;

  // Conditional value / behavior dependency
  valueRule?: FieldValueRule;
  valueRules?: FieldValueRule[];

  // UI / Layout container options
  layoutStyle?: LayoutContainerStyle;
  layoutColumns?: number; // for layout_row (1-4)
  defaultCollapsed?: boolean; // for layout_collapse
  spacerHeight?: number; // for layout_spacer (px)
  showDivider?: boolean; // for layout_spacer
  pageTitle?: string; // for layout_page
  wizardStepTitle?: string; // for layout_wizard
  accordionTitle?: string; // for layout_accordion
  forkFieldKey?: string; // for layout_fork branching condition
  forkOp?: 'eq' | 'neq' | 'contains' | 'not_contains' | 'is_not_empty' | 'is_empty';
  forkValue?: string;
  freeTextContent?: string; // for layout_text
  freeTextTag?: 'p' | 'h2' | 'h3' | 'callout'; // for layout_text

  // Drawing canvas options
  drawBgColor?: string;
  drawHeight?: number;
}

export type VisibilityOp =
  | 'is_not_empty'
  | 'is_empty'
  | 'eq'
  | 'neq'
  | 'contains'
  | 'gt'
  | 'lt'
  | 'is_true'
  | 'is_false';

export interface FieldVisibilityRule {
  fieldKey: string;
  op: VisibilityOp;
  value?: string;
}

export type ValueRuleAction =
  | 'set_value'
  | 'copy_from_field'
  | 'clear_value'
  | 'make_required'
  | 'make_readonly'
  | 'append_text';

export interface FieldValueRule {
  id?: string;
  fieldKey: string;
  op: VisibilityOp;
  value?: string;
  action: ValueRuleAction;
  targetValue?: string;
  sourceFieldKey?: string;
}

export interface FieldDef {
  id: string;
  key: string;
  label: string;
  type: FieldType;
  section?: string;
  width?: 'half' | 'full';
  required?: boolean;
  readonly?: boolean;
  isTitle?: boolean;
  showInTable?: boolean;
  showInCard?: boolean;
  showInReminders?: boolean;
  hiddenInForm?: boolean;
  helpText?: string;
  parentId?: string;
  options?: FieldOptions;
}

export interface LibraryDef {
  id: string;
  name: string;
  singularName: string;
  group: string;
  icon: LibraryIconName;
  color: string;
  description: string;
  isStarter?: boolean;
  locked?: boolean;
  lockStructure?: boolean;
  passwordHash?: string;
  defaultView: ViewMode;
  kanbanFieldKey?: string;
  calendarFieldKey?: string;
  timelineStartFieldKey?: string;
  timelineEndFieldKey?: string;
  timelineGroupFieldKey?: string;
  splitLeftFieldKey?: string;
  splitRightFieldKey?: string;
  isPortfolio?: boolean;
  portfolioUsernameFieldKey?: string;
  portfolioPasswordFieldKey?: string;
  fields: FieldDef[];
  formCss?: string; // deprecated; kept optional for backward compatibility
  formStyle?: FieldVisualStyle;
  formTheme?: {
    bgColor?: string;
    accentColor?: string;
    labelColor?: string;
    borderRadius?: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface RecordRow {
  __id: string;
  __createdAt: string;
  __updatedAt: string;
  [fieldKey: string]: CellValue | undefined;
}

export interface FilterCondition {
  id: string;
  fieldKey: string;
  op:
    | 'contains'
    | 'not_contains'
    | 'eq'
    | 'neq'
    | 'gt'
    | 'lt'
    | 'is_empty'
    | 'is_not_empty'
    | 'today'
    | 'yesterday'
    | 'this_week'
    | 'last_week'
    | 'this_month'
    | 'last_month'
    | 'this_year'
    | 'last_year'
    | 'last_7_days'
    | 'last_30_days'
    | 'on_or_after'
    | 'on_or_before';
  value: string;
}

export interface SortRule {
  fieldKey: string;
  dir: 'asc' | 'desc';
}

export type DashboardSummaryRefresh = 'manual' | 'on_online' | 'daily_online';

export type DashboardSummaryStylePreset = 'clean' | 'tinted' | 'accent_border' | 'dark' | 'compact';

export interface DashboardSummaryDef {
  id: string;
  title: string;
  libraryId: string;
  prompt: string;
  summaryText: string;
  refreshSchedule: DashboardSummaryRefresh;
  width?: 'half' | 'full';
  stylePreset?: DashboardSummaryStylePreset;
  accentColor?: string;
  lastRefreshedAt?: string;
  createdAt: string;
}

export interface PendingSyncState {
  queuedAt: string;
  reason: string;
  targetLibraryId?: string;
  targetLibraryName?: string;
}

export interface FavoriteEntryRef {
  libraryId: string;
  recordId: string;
  addedAt: string;
}

export type RecycleBinItem =
  | {
      id: string;
      kind: 'library';
      deletedAt: string;
      library: LibraryDef;
      records: RecordRow[];
    }
  | {
      id: string;
      kind: 'record';
      deletedAt: string;
      libraryId: string;
      libraryName: string;
      title: string;
      record: RecordRow;
    };

export interface KpiGoalDef {
  id: string;
  label: string;
  libraryId: string;
  fieldKey?: string;
  agg: 'count' | 'sum' | 'avg' | 'min' | 'max';
  target: number;
  prefix?: string;
  suffix?: string;
  color?: string;
}

export interface DashboardCrossFilter {
  libraryId: string;
  fieldKey: string;
  value: string;
  chartTitle: string;
}

export interface RecordRevisionChange {
  fieldKey: string;
  label: string;
  oldValue: string;
  newValue: string;
}

export interface RecordRevisionEntry {
  id: string;
  libraryId: string;
  recordId: string;
  timestamp: string;
  author?: string;
  changes: RecordRevisionChange[];
  snapshot: RecordRow;
}

export interface SyncConflictItem {
  id: string;
  libraryId: string;
  libraryName: string;
  recordId: string;
  title: string;
  detectedAt: string;
  localRow: RecordRow;
  remoteRow: RecordRow;
  isShared?: boolean;
}

export interface SavedViewDef {
  id: string;
  name: string;
  search: string;
  filters: FilterCondition[];
  sort: SortRule | null;
  hiddenCols?: Record<string, boolean>;
  colOrder?: string[];
  groupByFieldKey?: string;
  isDefault?: boolean;
  updatedAt?: string;
}

export interface FieldPaletteItem {
  type: FieldType;
  label: string;
  category: 'Basic' | 'Choice & Scale' | 'Date & Time' | 'Contact & Location' | 'Media & Files' | 'Links & Logic' | 'Layout & UI';
  defaultSection: string;
  defaultWidth: 'half' | 'full';
  description: string;
  defaultOptions?: FieldOptions;
}

export const FIELD_PALETTE: FieldPaletteItem[] = [
  // Basic
  { type: 'text', label: 'Single line text', category: 'Basic', defaultSection: 'Details', defaultWidth: 'half', description: 'Names, titles, codes, and short entries' },
  { type: 'textarea', label: 'Long text / notes', category: 'Basic', defaultSection: 'Details', defaultWidth: 'full', description: 'Multi-line descriptions and field notes' },
  { type: 'integer', label: 'Integer number', category: 'Basic', defaultSection: 'Details', defaultWidth: 'half', description: 'Whole numbers with calculator helper' },
  { type: 'real', label: 'Decimal / currency', category: 'Basic', defaultSection: 'Details', defaultWidth: 'half', description: 'Decimals, currency, or percentages', defaultOptions: { displayFormat: 'plain' } },
  {
    type: 'checkbox',
    label: 'Boolean',
    category: 'Basic',
    defaultSection: 'Details',
    defaultWidth: 'half',
    description: 'Switch, checkbox, or radio with custom on/off labels',
    defaultOptions: {
      booleanFormat: 'switch',
      booleanOnLabel: 'Yes',
      booleanOffLabel: 'No',
      booleanDefault: 'off',
    },
  },

  // Choice & Scale
  { type: 'select', label: 'Single choice', category: 'Choice & Scale', defaultSection: 'Details', defaultWidth: 'half', description: 'Dropdown selector or radio buttons', defaultOptions: { choices: ['Option A', 'Option B', 'Option C'], displayMode: 'dropdown' } },
  { type: 'radio', label: 'Radio buttons', category: 'Choice & Scale', defaultSection: 'Details', defaultWidth: 'full', description: 'Pick one option from visible radio boxes', defaultOptions: { choices: ['Option A', 'Option B', 'Option C'] } },
  { type: 'checkbox_group', label: 'Checkbox group', category: 'Choice & Scale', defaultSection: 'Details', defaultWidth: 'full', description: 'Pick multiple options with checkboxes', defaultOptions: { choices: ['Choice 1', 'Choice 2', 'Choice 3'] } },
  { type: 'multiselect', label: 'Multiple choice', category: 'Choice & Scale', defaultSection: 'Details', defaultWidth: 'full', description: 'Checkboxes and tags stored as JSON array', defaultOptions: { choices: ['Tag 1', 'Tag 2', 'Tag 3'] } },
  { type: 'list', label: 'List items', category: 'Choice & Scale', defaultSection: 'Details', defaultWidth: 'full', description: 'Ordered list of custom items (add, remove, reorder)', defaultOptions: { choices: [] } },
  { type: 'range', label: 'Range slider', category: 'Choice & Scale', defaultSection: 'Measurements', defaultWidth: 'full', description: 'Slider with min, max, step/stage, unit & live value', defaultOptions: { min: 0, max: 100, step: 5, unit: '%', showValue: true, showNumberInput: true } },
  { type: 'rating', label: 'Star rating', category: 'Choice & Scale', defaultSection: 'Measurements', defaultWidth: 'half', description: 'Interactive star score (1–5 or 1–10)', defaultOptions: { min: 1, max: 5 } },
  {
    type: 'status',
    label: 'Status / workflow',
    category: 'Choice & Scale',
    defaultSection: 'Details',
    defaultWidth: 'full',
    description: 'Configurable workflow stages with colors and optional step flow',
    defaultOptions: {
      statusStrictFlow: false,
      directEdit: true,
      statusStages: [
        { label: 'To Do', color: '#64748b', category: 'todo' },
        { label: 'In Progress', color: '#1d5ce0', category: 'in_progress' },
        { label: 'Review', color: '#b45309', category: 'in_progress' },
        { label: 'Done', color: '#15803d', category: 'done' },
      ],
    },
  },
  {
    type: 'subform',
    label: 'Repeating group / subform',
    category: 'Links & Logic',
    defaultSection: 'Details',
    defaultWidth: 'full',
    description: 'Embed rows from another table with selectable columns and optional repetition',
    defaultOptions: {
      subformRepeatable: true,
      subformColumns: [],
    },
  },
  { type: 'color', label: 'Color swatch', category: 'Choice & Scale', defaultSection: 'Details', defaultWidth: 'half', description: 'Hex color picker (#RRGGBB)' },

  // Date & Time
  { type: 'date', label: 'Date', category: 'Date & Time', defaultSection: 'Schedule', defaultWidth: 'half', description: 'ISO YYYY-MM-DD calendar picker' },
  { type: 'time', label: 'Time', category: 'Date & Time', defaultSection: 'Schedule', defaultWidth: 'half', description: '24-hour HH:MM:SS time picker' },
  { type: 'datetime', label: 'Date & time', category: 'Date & Time', defaultSection: 'Schedule', defaultWidth: 'half', description: 'Combined timestamp picker' },
  { type: 'duration', label: 'Duration', category: 'Date & Time', defaultSection: 'Schedule', defaultWidth: 'half', description: 'Hours / minutes / seconds stored as seconds' },
  { type: 'month', label: 'Month', category: 'Date & Time', defaultSection: 'Schedule', defaultWidth: 'half', description: 'Year & month picker' },
  { type: 'week', label: 'Week', category: 'Date & Time', defaultSection: 'Schedule', defaultWidth: 'half', description: 'ISO week picker' },
  { type: 'year', label: 'Year picker', category: 'Date & Time', defaultSection: 'Schedule', defaultWidth: 'half', description: 'Interactive year grid & stepper picker (YYYY)', defaultOptions: { min: 1900, max: 2100, enableNumberPickerTile: true } },

  // Contact & Location
  { type: 'email', label: 'Email', category: 'Contact & Location', defaultSection: 'Contact', defaultWidth: 'half', description: 'Validated email with mailto launcher' },
  { type: 'tel', label: 'Phone', category: 'Contact & Location', defaultSection: 'Contact', defaultWidth: 'half', description: 'Phone number with dialer launcher' },
  { type: 'url', label: 'Website URL', category: 'Contact & Location', defaultSection: 'Contact', defaultWidth: 'half', description: 'Safe http/https link launcher' },
  { type: 'address', label: 'Address', category: 'Contact & Location', defaultSection: 'Contact', defaultWidth: 'full', description: 'Street, city, postal code, and country' },
  { type: 'location', label: 'GPS location', category: 'Contact & Location', defaultSection: 'Contact', defaultWidth: 'full', description: 'Latitude / longitude coordinates with GPS capture' },
  { type: 'contact', label: 'Contact card', category: 'Contact & Location', defaultSection: 'Contact', defaultWidth: 'full', description: 'Structured name, email, and phone JSON' },

  // Media & Files
  { type: 'file', label: 'File attachment', category: 'Media & Files', defaultSection: 'Media & Files', defaultWidth: 'full', description: 'File upload with MIME type & size rules', defaultOptions: { allowedMimeTypes: ['application/pdf', 'image/*'], maxFileSizeMb: 25, storageMode: 'managed', multiple: false } },
  { type: 'camera', label: 'Image / camera', category: 'Media & Files', defaultSection: 'Media & Files', defaultWidth: 'full', description: 'Photo upload or live browser camera snapshot', defaultOptions: { allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp'], maxFileSizeMb: 15, storageMode: 'managed' } },
  { type: 'audio', label: 'Audio recording', category: 'Media & Files', defaultSection: 'Media & Files', defaultWidth: 'full', description: 'Record voice memos or upload audio files', defaultOptions: { allowedMimeTypes: ['audio/*'], maxFileSizeMb: 50, storageMode: 'managed' } },
  { type: 'video', label: 'Video recording', category: 'Media & Files', defaultSection: 'Media & Files', defaultWidth: 'full', description: 'Record video clips or upload video files', defaultOptions: { allowedMimeTypes: ['video/*'], maxFileSizeMb: 100, storageMode: 'managed' } },
  { type: 'signature', label: 'Signature pad', category: 'Media & Files', defaultSection: 'Media & Files', defaultWidth: 'full', description: 'Touch & mouse drawing canvas saved as PNG', defaultOptions: { allowedMimeTypes: ['image/png'], maxFileSizeMb: 5, storageMode: 'managed' } },
  { type: 'draw', label: 'Drawing canvas', category: 'Media & Files', defaultSection: 'Media & Files', defaultWidth: 'full', description: 'Full drawing pad with colors, brushes, shapes & undo', defaultOptions: { allowedMimeTypes: ['image/png'], maxFileSizeMb: 10, storageMode: 'managed', drawBgColor: '#ffffff', drawHeight: 280 } },

  // Links & Logic
  { type: 'relation', label: 'Link to library', category: 'Links & Logic', defaultSection: 'Links', defaultWidth: 'half', description: 'Relational link to a record in another library', defaultOptions: { onDelete: 'SET NULL' } },
  { type: 'lookup', label: 'Lookup field', category: 'Links & Logic', defaultSection: 'Calculations', defaultWidth: 'half', description: 'Display a column from a linked record' },
  { type: 'rollup', label: 'Rollup summary', category: 'Links & Logic', defaultSection: 'Calculations', defaultWidth: 'half', description: 'Aggregate count, sum, avg, min, or max from child records', defaultOptions: { rollupAgg: 'count' } },
  { type: 'formula', label: 'Calculated formula', category: 'Links & Logic', defaultSection: 'Calculations', defaultWidth: 'half', description: 'Safe formula e.g. ROUND({hours} * 95, 2)', defaultOptions: { expression: '' } },
  { type: 'password', label: 'Password / secret', category: 'Basic', defaultSection: 'Security', defaultWidth: 'half', description: 'Masked password input with reveal & copy controls' },
  { type: 'barcode', label: 'Barcode / QR code', category: 'Contact & Location', defaultSection: 'Details', defaultWidth: 'half', description: 'Scan with camera or type barcode / QR values' },
  { type: 'json', label: 'JSON data', category: 'Links & Logic', defaultSection: 'Advanced', defaultWidth: 'full', description: 'Structured validated JSON payload' },

  // Layout & UI containers
  { type: 'layout_row', label: 'Row layout', category: 'Layout & UI', defaultSection: 'Details', defaultWidth: 'full', description: 'Side-by-side horizontal row container with styling', defaultOptions: { layoutColumns: 2, layoutStyle: { gap: '12px', padding: '12px', borderRadius: '10px', borderWidth: '1px', borderColor: '#e2e8f0' } } },
  { type: 'layout_column', label: 'Column layout', category: 'Layout & UI', defaultSection: 'Details', defaultWidth: 'half', description: 'Vertical stacked column group with custom styles', defaultOptions: { layoutStyle: { gap: '12px', padding: '12px', borderRadius: '10px', borderWidth: '1px', borderColor: '#e2e8f0' } } },
  { type: 'layout_page', label: 'Page / tab layout', category: 'Layout & UI', defaultSection: 'Details', defaultWidth: 'full', description: 'Organize fields into tabbed pages with Next/Prev', defaultOptions: { pageTitle: 'Page', layoutStyle: { gap: '14px', padding: '14px', borderRadius: '12px' } } },
  { type: 'layout_collapse', label: 'Expand / collapse', category: 'Layout & UI', defaultSection: 'Details', defaultWidth: 'full', description: 'Collapsible section to hide/show fields', defaultOptions: { defaultCollapsed: false, layoutStyle: { gap: '12px', padding: '12px', borderRadius: '10px', borderWidth: '1px', borderColor: '#e2e8f0' } } },
  { type: 'layout_accordion', label: 'Accordion group', category: 'Layout & UI', defaultSection: 'Details', defaultWidth: 'full', description: 'Exclusive expandable accordion panel (opening one closes siblings)', defaultOptions: { accordionTitle: 'Section', defaultCollapsed: true, layoutStyle: { gap: '12px', padding: '12px', borderRadius: '10px', borderWidth: '1px', borderColor: '#e2e8f0' } } },
  { type: 'layout_wizard', label: 'Wizard step', category: 'Layout & UI', defaultSection: 'Details', defaultWidth: 'full', description: 'Guided step-by-step form flow with Back / Next and progress bar', defaultOptions: { wizardStepTitle: 'Step', layoutStyle: { gap: '14px', padding: '14px', borderRadius: '12px', borderWidth: '1px', borderColor: '#e2e8f0' } } },
  { type: 'layout_fork', label: 'Fork / conditional branch', category: 'Layout & UI', defaultSection: 'Details', defaultWidth: 'full', description: 'Show or hide nested fields dynamically based on a controlling field', defaultOptions: { forkOp: 'eq', forkValue: '', layoutStyle: { gap: '12px', padding: '12px', borderRadius: '10px', borderWidth: '1px', borderColor: '#cbd5e1' } } },
  { type: 'layout_spacer', label: 'Spacer / divider', category: 'Layout & UI', defaultSection: 'Details', defaultWidth: 'full', description: 'Add vertical space and optional styled divider line', defaultOptions: { spacerHeight: 24, showDivider: true, layoutStyle: { borderColor: '#e2e8f0' } } },
  { type: 'layout_text', label: 'Free text', category: 'Layout & UI', defaultSection: 'Details', defaultWidth: 'full', description: 'Display styled headings, instructions, notes, or callouts in the form', defaultOptions: { freeTextContent: 'Add heading, instructions, or notes here.', freeTextTag: 'p' } },
];

export const LIBRARY_COLORS = [
  '#1d5ce0', // Cobalt
  '#2563eb', // Royal
  '#0284c7', // Sky
  '#0f766e', // Teal
  '#059669', // Emerald
  '#15803d', // Forest
  '#65a30d', // Lime
  '#b45309', // Amber
  '#ea580c', // Orange
  '#dc2626', // Crimson
  '#be123c', // Rose
  '#db2777', // Pink
  '#9333ea', // Purple
  '#4f46e5', // Indigo
  '#475467', // Slate
  '#1f2937', // Charcoal
];

export const CHOICE_DOT_COLORS: Record<string, string> = {
  Open: '#1d5ce0',
  'In Progress': '#b45309',
  Blocked: '#be123c',
  Completed: '#15803d',
  Done: '#15803d',
  Pass: '#15803d',
  Review: '#b45309',
  Fail: '#be123c',
  High: '#be123c',
  Medium: '#b45309',
  Low: '#475467',
  Active: '#15803d',
  Paused: '#b45309',
  Archived: '#667085',
};

export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function slugifyKey(label: string): string {
  return (
    label
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'field'
  );
}

export function parseMultiValues(raw: CellValue | undefined): string[] {
  if (raw === null || raw === undefined || raw === '') return [];
  if (typeof raw !== 'string') return [String(raw)];
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map((v) => String(v).trim()).filter(Boolean);
      }
    } catch {
      // fall back to comma split
    }
  }
  return trimmed
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function getTitleField(lib: LibraryDef): FieldDef | undefined {
  const dataFields = lib.fields.filter((f) => !isLayoutFieldType(f.type));
  return (
    dataFields.find((f) => f.isTitle) ||
    dataFields.find((f) => f.type === 'text') ||
    dataFields[0]
  );
}

export function summarizeRecordTitle(lib: LibraryDef, row: RecordRow): string {
  const titleField = getTitleField(lib);
  if (titleField) {
    const val = row[titleField.key];
    if (isMediaAsset(val)) {
      if (val.name && val.name !== val.id && val.name !== val.driveFileName) {
        return val.name;
      }
      return val.name || 'Attachment';
    }
    if (val !== null && val !== undefined && val !== '' && typeof val !== 'object') {
      return String(val);
    }
  }
  return `${lib.singularName} ${row.__id.slice(-5)}`;
}

export function formatCellText(value: CellValue | undefined, field?: FieldDef): string {
  if (value === null || value === undefined || value === '') return '';
  if (isMediaAsset(value)) return value.name || 'Attachment';
  if (typeof value === 'object') {
    if ('__blob__' in value) return '[Binary]';
    return JSON.stringify(value);
  }
  if (field && (field.type === 'integer' || field.type === 'real' || field.type === 'range' || field.type === 'rating')) {
    return formatNumberDisplay(value, field.options);
  }
  if (field?.type === 'checkbox') {
    return value === 1 || value === '1' || value === 'true' ? 'Yes' : 'No';
  }
  if (field?.type === 'password') {
    return '••••••';
  }
  return String(value);
}

export function applyPrefixSuffix(text: string, opts?: FieldOptions): string {
  if (!text) return text;
  const pre = opts?.prefix || '';
  const suf = opts?.suffix || '';
  const withPre = pre && !text.startsWith(pre) ? `${pre}${text}` : text;
  return suf && !withPre.endsWith(suf) ? `${withPre}${suf}` : withPre;
}

export function formatNumberDisplay(
  value: CellValue | undefined,
  opts?: FieldOptions
): string {
  if (value === null || value === undefined || value === '') return '';
  const n = Number(typeof value === 'string' ? value.replace(/,/g, '') : value);
  if (!Number.isFinite(n)) return applyPrefixSuffix(String(value), opts);
  const hasFixedDecimals = typeof opts?.decimalPlaces === 'number' && Number.isFinite(opts.decimalPlaces);
  const dec = hasFixedDecimals ? Math.max(0, Math.min(10, Math.floor(opts!.decimalPlaces!))) : undefined;
  const useGrouping =
    typeof opts?.thousandsSeparator === 'boolean'
      ? opts.thousandsSeparator
      : true;
  const fmt = (minDec: number, maxDec: number) =>
    n.toLocaleString(undefined, {
      useGrouping,
      minimumFractionDigits: minDec,
      maximumFractionDigits: maxDec,
    });

  let core: string;
  if (opts?.displayFormat === 'currency') {
    const sym = opts.currencySymbol || '$';
    core = `${sym}${fmt(dec ?? 0, dec ?? 2)}`;
  } else if (opts?.displayFormat === 'percent') {
    core = `${fmt(dec ?? 0, dec ?? 4)}%`;
  } else if (opts?.unit) {
    core = `${fmt(dec ?? 0, dec ?? 4)}${opts.unit}`;
  } else {
    core = fmt(dec ?? 0, dec ?? 4);
  }
  return applyPrefixSuffix(core, opts);
}

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isIsoDateLike(raw: string): boolean {
  return /^\d{4}-\d{2}-\d{2}/.test(raw.trim());
}

export function getChoicesForField(field: FieldDef): string[] {
  return field.options?.choices || [];
}

export function buildAcceptString(
  fallback: string,
  allowedMimeTypes?: string[],
  allowedExtensions?: string[]
): string {
  const parts: string[] = [];
  (allowedMimeTypes || []).forEach((m) => {
    const clean = m.trim().toLowerCase();
    if (clean) parts.push(clean);
  });
  (allowedExtensions || []).forEach((e) => {
    const clean = e.trim().toLowerCase();
    if (clean) parts.push(clean.startsWith('.') ? clean : `.${clean}`);
  });
  return parts.length > 0 ? Array.from(new Set(parts)).join(',') : fallback;
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function computeRecordChangesCount(
  lib: LibraryDef,
  row: RecordRow,
  targetLibId: string,
  allRecords: Record<string, RecordRow[]>,
  allLibraries: LibraryDef[]
): number {
  const targetLib = allLibraries.find((l) => l.id === targetLibId);
  if (!targetLib) return 0;
  const fkField = targetLib.fields.find(
    (f) => f.type === 'relation' && f.options?.targetLibraryId === lib.id
  );
  if (!fkField) return 0;
  const rows = allRecords[targetLibId] || [];
  return rows.filter((r) => String(r[fkField.key] ?? '') === row.__id).length;
}

/**
 * Evaluates a single condition rule against the current record draft.
 */
export function evaluateConditionRule(
  rule: { fieldKey?: string; op?: VisibilityOp; value?: string } | undefined,
  targetFieldKey: string,
  draft: Record<string, CellValue | undefined>,
  fallbackOnEmpty = true
): boolean {
  if (!rule || !rule.fieldKey) return fallbackOnEmpty;
  if (rule.fieldKey === targetFieldKey) return fallbackOnEmpty; // avoid self-dependency

  const raw = draft[rule.fieldKey];
  const str =
    raw === null || raw === undefined
      ? ''
      : typeof raw === 'object'
        ? JSON.stringify(raw)
        : String(raw).trim();
  const isEmpty = str === '' || str === '[]';
  const target = (rule.value ?? '').trim();

  switch (rule.op) {
    case 'is_not_empty':
      return !isEmpty;
    case 'is_empty':
      return isEmpty;
    case 'is_true':
      return str === '1' || str.toLowerCase() === 'true' || str.toLowerCase() === 'yes';
    case 'is_false':
      return isEmpty || str === '0' || str.toLowerCase() === 'false' || str.toLowerCase() === 'no';
    case 'eq':
      return str.toLowerCase() === target.toLowerCase();
    case 'neq':
      return str.toLowerCase() !== target.toLowerCase();
    case 'contains':
      return target === '' ? !isEmpty : str.toLowerCase().includes(target.toLowerCase());
    case 'gt': {
      const a = Number(str);
      const b = Number(target);
      return Number.isFinite(a) && Number.isFinite(b) ? a > b : str > target;
    }
    case 'lt': {
      const a = Number(str);
      const b = Number(target);
      return Number.isFinite(a) && Number.isFinite(b) ? a < b : str < target;
    }
    default:
      return fallbackOnEmpty;
  }
}

/**
 * Evaluates a field's optional visibility/dependency rule against the current record draft.
 * Returns true if the field should be shown (and validated).
 */
export function evaluateFieldVisibility(
  field: FieldDef,
  draft: Record<string, CellValue | undefined>
): boolean {
  return evaluateConditionRule(field.options?.visibilityRule, field.key, draft, true);
}

export function getFieldValueRules(field: FieldDef): FieldValueRule[] {
  const list = Array.isArray(field.options?.valueRules) ? field.options!.valueRules! : [];
  if (list.length > 0) return list;
  if (field.options?.valueRule?.fieldKey) return [field.options.valueRule];
  return [];
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export interface TextLimitStatus {
  chars: number;
  words: number;
  maxChars?: number;
  maxWords?: number;
  charsAtLimit: boolean;
  charsExceeded: boolean;
  wordsAtLimit: boolean;
  wordsExceeded: boolean;
  hasWarning: boolean;
  hasError: boolean;
  warningMessage: string | null;
}

export function getTextLimitStatus(
  field: FieldDef,
  raw: CellValue | undefined
): TextLimitStatus {
  const text =
    raw === null || raw === undefined || typeof raw === 'object' ? '' : String(raw);
  const chars = text.length;
  const words = countWords(text);
  const maxChars =
    typeof field.options?.maxLength === 'number' && field.options.maxLength > 0
      ? Math.floor(field.options.maxLength)
      : undefined;
  const maxWords =
    typeof field.options?.maxWords === 'number' && field.options.maxWords > 0
      ? Math.floor(field.options.maxWords)
      : undefined;

  const charsAtLimit = Boolean(maxChars && chars === maxChars);
  const charsExceeded = Boolean(maxChars && chars > maxChars);
  const wordsAtLimit = Boolean(maxWords && words === maxWords);
  const wordsExceeded = Boolean(maxWords && words > maxWords);

  const warnings: string[] = [];
  if (charsExceeded && maxChars) {
    warnings.push(`Max characters exceeded (${chars} / ${maxChars})`);
  } else if (charsAtLimit && maxChars) {
    warnings.push(`Max character limit reached (${chars} / ${maxChars})`);
  }
  if (wordsExceeded && maxWords) {
    warnings.push(`Max words exceeded (${words} / ${maxWords})`);
  } else if (wordsAtLimit && maxWords) {
    warnings.push(`Max word limit reached (${words} / ${maxWords})`);
  }

  return {
    chars,
    words,
    maxChars,
    maxWords,
    charsAtLimit,
    charsExceeded,
    wordsAtLimit,
    wordsExceeded,
    hasWarning: charsAtLimit || charsExceeded || wordsAtLimit || wordsExceeded,
    hasError: charsExceeded || wordsExceeded,
    warningMessage: warnings.length > 0 ? warnings.join(' · ') : null,
  };
}

/**
 * Normalizes a cell value so uniqueness checks catch identical or near-identical
 * entries (extra spaces, casing, phone formatting, numeric equivalents, list order).
 */
export function normalizeValueForUniqueness(raw: CellValue | undefined, field: FieldDef): string {
  if (raw === null || raw === undefined || raw === '') return '';
  if (typeof raw === 'object') {
    if (isMediaAsset(raw)) return (raw.name || '').trim().toLowerCase();
    return '';
  }
  const str = String(raw).trim();
  if (!str) return '';

  if (field.type === 'integer' || field.type === 'real' || field.type === 'range' || field.type === 'rating') {
    const n = Number(str);
    return Number.isFinite(n) ? String(n) : str.toLowerCase();
  }
  if (field.type === 'tel') {
    const digits = str.replace(/\D+/g, '');
    return digits || str.toLowerCase();
  }
  if (field.type === 'multiselect' || field.type === 'checkbox_group' || field.type === 'list') {
    const items = parseMultiValues(str).map((s) => s.toLowerCase().replace(/\s+/g, ' ')).sort();
    return items.join('|');
  }
  return str.toLowerCase().replace(/\s+/g, ' ');
}

export function findUniqueConflict(
  field: FieldDef,
  value: CellValue | undefined,
  rows: RecordRow[],
  excludeRecordId?: string
): RecordRow | null {
  if (!field.options?.unique) return null;
  const norm = normalizeValueForUniqueness(value, field);
  if (!norm) return null;
  return (
    rows.find(
      (r) =>
        r.__id !== excludeRecordId &&
        normalizeValueForUniqueness(r[field.key], field) === norm
    ) || null
  );
}

/**
 * Converts structured FieldVisualStyle into safe React CSSProperties.
 * Never parses raw user CSS strings.
 */
export function fieldStyleToCss(style?: FieldVisualStyle): Record<string, string | number> {
  if (!style) return {};
  const out: Record<string, string | number> = {};
  if (style.width && style.width.trim()) out.width = style.width.trim();
  if (style.height && style.height.trim()) out.height = style.height.trim();
  if (style.textColor && style.textColor.trim()) out.color = style.textColor.trim();
  if (style.bgColor && style.bgColor.trim()) out.backgroundColor = style.bgColor.trim();
  if (style.fontSize && style.fontSize.trim()) out.fontSize = style.fontSize.trim();
  if (style.fontWeight) {
    const map: Record<string, number> = { normal: 400, medium: 500, semibold: 600, bold: 700 };
    if (map[style.fontWeight]) out.fontWeight = map[style.fontWeight];
  }
  if (style.borderStyle) {
    out.borderStyle = style.borderStyle;
    if (style.borderStyle === 'none') {
      out.borderWidth = '0px';
    }
  }
  if (style.borderWidth && style.borderWidth.trim() && style.borderStyle !== 'none') {
    out.borderWidth = style.borderWidth.trim();
    if (!style.borderStyle) out.borderStyle = 'solid';
  }
  if (style.borderColor && style.borderColor.trim() && style.borderStyle !== 'none') {
    out.borderColor = style.borderColor.trim();
    if (!style.borderStyle) out.borderStyle = 'solid';
    if (!style.borderWidth) out.borderWidth = '1px';
  }
  if (style.borderRadius && style.borderRadius.trim()) out.borderRadius = style.borderRadius.trim();
  if (style.padding && style.padding.trim()) out.padding = style.padding.trim();
  if (style.margin && style.margin.trim()) out.margin = style.margin.trim();
  if (style.placeholderColor && style.placeholderColor.trim()) {
    out['--fb-placeholder-color'] = style.placeholderColor.trim();
  }
  if (style.textAlign) {
    out.textAlign = style.textAlign;
  }
  return out;
}

export function getStatusStages(field: FieldDef): WorkflowStage[] {
  const configured = field.options?.statusStages;
  if (Array.isArray(configured) && configured.length > 0) {
    return configured;
  }
  return [
    { label: 'To Do', color: '#64748b', category: 'todo' },
    { label: 'In Progress', color: '#1d5ce0', category: 'in_progress' },
    { label: 'Review', color: '#b45309', category: 'in_progress' },
    { label: 'Done', color: '#15803d', category: 'done' },
  ];
}

export function getStatusStageColor(field: FieldDef, label: string): string {
  const stages = getStatusStages(field);
  const found = stages.find((s) => s.label === label);
  return found?.color || CHOICE_DOT_COLORS[label] || '#64748b';
}

/**
 * Validates a numeric field value against its optional numberValidation rule.
 * Returns an error string when invalid, or null when valid.
 */
export function validateNumberField(
  field: FieldDef,
  raw: CellValue | undefined
): string | null {
  const rule = field.options?.numberValidation;
  if (!rule || !rule.op) return null;
  if (raw === null || raw === undefined || raw === '') return null;

  const str = String(raw).trim();
  if (!str) return null;
  const num = Number(str);
  const v1Str = (rule.value ?? '').trim();
  const v2Str = (rule.value2 ?? '').trim();
  const v1 = Number(v1Str);
  const v2 = Number(v2Str);

  const fallback = (msg: string) => (rule.message?.trim() ? rule.message.trim() : `${field.label}: ${msg}`);

  switch (rule.op) {
    case 'gt':
      if (!v1Str || !Number.isFinite(v1)) return null;
      return Number.isFinite(num) && num > v1 ? null : fallback(`must be greater than ${v1Str}.`);
    case 'gte':
      if (!v1Str || !Number.isFinite(v1)) return null;
      return Number.isFinite(num) && num >= v1 ? null : fallback(`must be at least ${v1Str}.`);
    case 'lt':
      if (!v1Str || !Number.isFinite(v1)) return null;
      return Number.isFinite(num) && num < v1 ? null : fallback(`must be less than ${v1Str}.`);
    case 'lte':
      if (!v1Str || !Number.isFinite(v1)) return null;
      return Number.isFinite(num) && num <= v1 ? null : fallback(`must be at most ${v1Str}.`);
    case 'eq':
      if (!v1Str) return null;
      return Number.isFinite(num) && Number.isFinite(v1)
        ? num === v1
          ? null
          : fallback(`must equal ${v1Str}.`)
        : str === v1Str
        ? null
        : fallback(`must equal ${v1Str}.`);
    case 'neq':
      if (!v1Str) return null;
      return Number.isFinite(num) && Number.isFinite(v1)
        ? num !== v1
          ? null
          : fallback(`must not equal ${v1Str}.`)
        : str !== v1Str
        ? null
        : fallback(`must not equal ${v1Str}.`);
    case 'between': {
      if (!v1Str || !v2Str || !Number.isFinite(v1) || !Number.isFinite(v2)) return null;
      const lo = Math.min(v1, v2);
      const hi = Math.max(v1, v2);
      return Number.isFinite(num) && num >= lo && num <= hi
        ? null
        : fallback(`must be between ${lo} and ${hi}.`);
    }
    case 'not_between': {
      if (!v1Str || !v2Str || !Number.isFinite(v1) || !Number.isFinite(v2)) return null;
      const lo = Math.min(v1, v2);
      const hi = Math.max(v1, v2);
      return Number.isFinite(num) && (num < lo || num > hi)
        ? null
        : fallback(`must not be between ${lo} and ${hi}.`);
    }
    case 'contains':
      if (!v1Str) return null;
      return str.includes(v1Str) ? null : fallback(`must contain "${v1Str}".`);
    case 'not_contains':
      if (!v1Str) return null;
      return !str.includes(v1Str) ? null : fallback(`must not contain "${v1Str}".`);
    default:
      return null;
  }
}

export function getBooleanLabels(field: FieldDef): { on: string; off: string } {
  return {
    on: (field.options?.booleanOnLabel || 'Yes').trim() || 'Yes',
    off: (field.options?.booleanOffLabel || 'No').trim() || 'No',
  };
}

/**
 * Extracts a comparable string (ISO date / HH:mm time / datetime) for min/max checks.
 */
function extractDateComparable(raw: string, fieldType: FieldType): string {
  const s = raw.trim();
  if (!s) return '';
  if (s.startsWith('{') && s.includes('"__schedule__"')) {
    try {
      const parsed = JSON.parse(s) as { date?: string; time?: string };
      if (fieldType === 'datetime' && parsed.date) {
        return `${parsed.date}T${(parsed.time || '00:00').slice(0, 5)}`;
      }
      return parsed.date || '';
    } catch {
      // fall through
    }
  }
  if (fieldType === 'datetime') return s.replace(' ', 'T').slice(0, 16);
  if (fieldType === 'time') return s.slice(0, 5);
  return s;
}

/**
 * Universal field validator covering date/time min/max, legacy numberValidation,
 * and universal FieldValidationRule[] across ALL field types.
 * Returns an error message string when invalid, or null when valid.
 */
export function validateFieldValue(
  field: FieldDef,
  raw: CellValue | undefined
): string | null {
  const str =
    raw === null || raw === undefined
      ? ''
      : typeof raw === 'object'
        ? JSON.stringify(raw)
        : String(raw).trim();
  const isEmptyList =
    ['multiselect', 'checkbox_group', 'list'].includes(field.type) &&
    (str === '' || str === '[]');
  const isEmpty = str === '' || isEmptyList;

  // Date/Time min & max constraints
  if (!isEmpty && ['date', 'time', 'datetime', 'month', 'week'].includes(field.type)) {
    const cmp = extractDateComparable(str, field.type);
    const minVal =
      field.type === 'time' ? field.options?.minTime?.trim() : field.options?.minDate?.trim();
    const maxVal =
      field.type === 'time' ? field.options?.maxTime?.trim() : field.options?.maxDate?.trim();
    if (cmp && minVal && cmp < (field.type === 'datetime' ? minVal.replace(' ', 'T').slice(0, 16) : minVal)) {
      return `${field.label}: must be on or after ${minVal.replace('T', ' ')}.`;
    }
    if (cmp && maxVal && cmp > (field.type === 'datetime' ? maxVal.replace(' ', 'T').slice(0, 16) : maxVal)) {
      return `${field.label}: must be on or before ${maxVal.replace('T', ' ')}.`;
    }
  }

  // Legacy single numberValidation rule
  if (!isEmpty && ['integer', 'real', 'range'].includes(field.type)) {
    const legacyErr = validateNumberField(field, raw);
    if (legacyErr) return legacyErr;
  }

  const rules = field.options?.validationRules;
  if (!Array.isArray(rules) || rules.length === 0) return null;

  for (const rule of rules) {
    if (!rule || !rule.op) continue;
    const fallback = (msg: string) =>
      rule.message?.trim() ? rule.message.trim() : `${field.label}: ${msg}`;

    if (rule.op === 'not_empty') {
      if (isEmpty) return fallback('must not be empty.');
      continue;
    }

    // All other operators skip empty values (pair with Required or not_empty rule)
    if (isEmpty) continue;

    const v1Raw = (rule.value ?? '').trim();
    const v2Raw = (rule.value2 ?? '').trim();
    const cs = Boolean(rule.caseSensitive);
    const sCmp = cs ? str : str.toLowerCase();
    const v1Cmp = cs ? v1Raw : v1Raw.toLowerCase();

    const numVal = Number(str);
    const isDateLike = ['date', 'time', 'datetime', 'month', 'week'].includes(field.type);
    const dateCmp = isDateLike ? extractDateComparable(str, field.type) : '';
    const v1Date = isDateLike ? v1Raw.replace(' ', 'T') : '';
    const v2Date = isDateLike ? v2Raw.replace(' ', 'T') : '';
    const v1Num = Number(v1Raw);
    const v2Num = Number(v2Raw);

    const compareOrdered = (
      mode: 'gt' | 'gte' | 'lt' | 'lte' | 'between' | 'not_between'
    ): boolean | null => {
      if (isDateLike && dateCmp && v1Date) {
        if (mode === 'gt') return dateCmp > v1Date;
        if (mode === 'gte') return dateCmp >= v1Date;
        if (mode === 'lt') return dateCmp < v1Date;
        if (mode === 'lte') return dateCmp <= v1Date;
        if (!v2Date) return null;
        const lo = v1Date <= v2Date ? v1Date : v2Date;
        const hi = v1Date <= v2Date ? v2Date : v1Date;
        return mode === 'between' ? dateCmp >= lo && dateCmp <= hi : dateCmp < lo || dateCmp > hi;
      }
      if (Number.isFinite(numVal) && v1Raw !== '' && Number.isFinite(v1Num)) {
        if (mode === 'gt') return numVal > v1Num;
        if (mode === 'gte') return numVal >= v1Num;
        if (mode === 'lt') return numVal < v1Num;
        if (mode === 'lte') return numVal <= v1Num;
        if (v2Raw === '' || !Number.isFinite(v2Num)) return null;
        const lo = Math.min(v1Num, v2Num);
        const hi = Math.max(v1Num, v2Num);
        return mode === 'between' ? numVal >= lo && numVal <= hi : numVal < lo || numVal > hi;
      }
      if (mode === 'gt' || mode === 'gte' || mode === 'lt' || mode === 'lte') {
        if (!v1Raw) return null;
        if (mode === 'gt') return sCmp > v1Cmp;
        if (mode === 'gte') return sCmp >= v1Cmp;
        if (mode === 'lt') return sCmp < v1Cmp;
        return sCmp <= v1Cmp;
      }
      return null;
    };

    switch (rule.op) {
      case 'eq':
        if (!v1Raw) break;
        if (Number.isFinite(numVal) && Number.isFinite(v1Num)) {
          if (numVal !== v1Num) return fallback(`must equal ${v1Raw}.`);
        } else if (sCmp !== v1Cmp) {
          return fallback(`must equal "${v1Raw}".`);
        }
        break;
      case 'neq':
        if (!v1Raw) break;
        if (Number.isFinite(numVal) && Number.isFinite(v1Num)) {
          if (numVal === v1Num) return fallback(`must not equal ${v1Raw}.`);
        } else if (sCmp === v1Cmp) {
          return fallback(`must not equal "${v1Raw}".`);
        }
        break;
      case 'gt': {
        const res = compareOrdered('gt');
        if (res === false) return fallback(`must be greater than ${v1Raw}.`);
        break;
      }
      case 'gte': {
        const res = compareOrdered('gte');
        if (res === false) return fallback(`must be at least ${v1Raw}.`);
        break;
      }
      case 'lt': {
        const res = compareOrdered('lt');
        if (res === false) return fallback(`must be less than ${v1Raw}.`);
        break;
      }
      case 'lte': {
        const res = compareOrdered('lte');
        if (res === false) return fallback(`must be at most ${v1Raw}.`);
        break;
      }
      case 'between': {
        const res = compareOrdered('between');
        if (res === false) return fallback(`must be between ${v1Raw} and ${v2Raw}.`);
        break;
      }
      case 'not_between': {
        const res = compareOrdered('not_between');
        if (res === false) return fallback(`must not be between ${v1Raw} and ${v2Raw}.`);
        break;
      }
      case 'contains':
        if (v1Raw && !sCmp.includes(v1Cmp)) return fallback(`must contain "${v1Raw}".`);
        break;
      case 'not_contains':
        if (v1Raw && sCmp.includes(v1Cmp)) return fallback(`must not contain "${v1Raw}".`);
        break;
      case 'starts_with':
        if (v1Raw && !sCmp.startsWith(v1Cmp)) return fallback(`must start with "${v1Raw}".`);
        break;
      case 'ends_with':
        if (v1Raw && !sCmp.endsWith(v1Cmp)) return fallback(`must end with "${v1Raw}".`);
        break;
      case 'regex':
        if (!v1Raw) break;
        try {
          const re = new RegExp(v1Raw, cs ? '' : 'i');
          if (!re.test(str)) return fallback(`does not match the required format.`);
        } catch {
          // Ignore malformed regex pattern
        }
        break;
      case 'min_length': {
        const minLen = Number(v1Raw);
        if (v1Raw && Number.isFinite(minLen) && str.length < minLen) {
          return fallback(`must be at least ${minLen} characters.`);
        }
        break;
      }
      case 'max_length': {
        const maxLen = Number(v1Raw);
        if (v1Raw && Number.isFinite(maxLen) && str.length > maxLen) {
          return fallback(`must be at most ${maxLen} characters.`);
        }
        break;
      }
      case 'in_list': {
        const list = v1Raw
          .split(',')
          .map((s) => (cs ? s.trim() : s.trim().toLowerCase()))
          .filter(Boolean);
        if (list.length > 0 && !list.includes(sCmp)) {
          return fallback(`must be one of: ${v1Raw}.`);
        }
        break;
      }
      case 'not_in_list': {
        const list = v1Raw
          .split(',')
          .map((s) => (cs ? s.trim() : s.trim().toLowerCase()))
          .filter(Boolean);
        if (list.length > 0 && list.includes(sCmp)) {
          return fallback(`cannot be one of: ${v1Raw}.`);
        }
        break;
      }
      default:
        break;
    }
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/* Workflow Automations / Macros                                              */
/* -------------------------------------------------------------------------- */

export type AutomationScope = 'global' | 'library' | 'field';

export type AutomationTriggerType =
  | 'record_created'
  | 'record_updated'
  | 'record_deleted'
  | 'field_changed'
  | 'field_equals'
  | 'status_reached'
  | 'manual_macro'
  | 'app_opened'
  | 'scheduled_daily'
  | 'scheduled_weekly'
  | 'scheduled_interval';

export type AutomationDataType =
  | 'string'
  | 'number'
  | 'integer'
  | 'boolean'
  | 'date'
  | 'json'
  | 'list';

export interface AutomationInputDef {
  id: string;
  name: string;
  label: string;
  dataType: AutomationDataType;
  defaultValue?: string;
  required?: boolean;
}

export interface AutomationOutputDef {
  id: string;
  name: string;
  label: string;
  dataType: AutomationDataType;
}

export type AutomationConditionOp =
  | 'eq'
  | 'neq'
  | 'contains'
  | 'not_contains'
  | 'starts_with'
  | 'ends_with'
  | 'regex'
  | 'in_list'
  | 'not_in_list'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'is_empty'
  | 'is_not_empty'
  | 'is_true'
  | 'is_false';

export interface AutomationCondition {
  id: string;
  fieldKey: string;
  op: AutomationConditionOp;
  value?: string;
}

export type AutomationActionType =
  | 'set_field_value'
  | 'create_record'
  | 'duplicate_record'
  | 'delete_record'
  | 'favorite_record'
  | 'unfavorite_record'
  | 'show_notification'
  | 'device_notification'
  | 'send_email'
  | 'send_sms'
  | 'copy_text'
  | 'run_macro'
  | 'set_variable'
  | 'compute_expr'
  | 'if_branch'
  | 'for_each_record'
  | 'repeat_n'
  | 'wait_delay'
  | 'http_request'
  | 'return_output'
  | 'stop_flow';

export interface AutomationAction {
  id: string;
  type: AutomationActionType;
  targetLibraryId?: string;
  fieldKey?: string;
  valueMode?: 'set' | 'append' | 'increment' | 'decrement' | 'expression' | 'clear' | 'today' | 'now';
  value?: string;
  recordValues?: Record<string, string>;
  message?: string;
  macroId?: string;
  // Variables / expressions / data types
  varName?: string;
  varType?: AutomationDataType;
  expression?: string;
  // Control flow / branching
  condition?: AutomationCondition;
  thenActions?: AutomationAction[];
  elseActions?: AutomationAction[];
  // Loops / iteration
  repeatCount?: number;
  loopActions?: AutomationAction[];
  // Waits
  waitAmount?: number;
  waitUnit?: 'ms' | 'seconds' | 'minutes';
  // Error handling / retry
  onErrorMode?: 'stop' | 'continue' | 'notify';
  retryCount?: number;
  retryDelayMs?: number;
  // Email / SMS / Device notification
  toField?: string;
  subject?: string;
  body?: string;
  // REST API / Webhook
  httpMethod?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  httpUrl?: string;
  httpHeaders?: string;
  httpBody?: string;
  responseVar?: string;
  // Outputs / Stop
  outputKey?: string;
  stopReason?: string;
}

export interface AutomationDef {
  id: string;
  name: string;
  description?: string;
  enabled: boolean;
  scope: AutomationScope;
  libraryId?: string;
  fieldKey?: string;
  trigger: AutomationTriggerType;
  triggerValue?: string;
  dailyTime?: string;
  weeklyDay?: number; // 0 (Sun) - 6 (Sat)
  intervalMinutes?: number;
  inputs?: AutomationInputDef[];
  outputs?: AutomationOutputDef[];
  conditions: AutomationCondition[];
  actions: AutomationAction[];
  runCount: number;
  lastRunAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AutomationStepTrace {
  id: string;
  phase: 'trigger' | 'condition' | 'action';
  label: string;
  status: 'passed' | 'skipped' | 'error' | 'simulated';
  detail?: string;
  attempts?: number;
}

export interface AutomationLogEntry {
  id: string;
  automationId: string;
  automationName: string;
  trigger: AutomationTriggerType;
  libraryId?: string;
  recordId?: string;
  status: 'success' | 'skipped' | 'error';
  summary: string;
  outputs?: Record<string, unknown>;
  steps?: AutomationStepTrace[];
  dryRun?: boolean;
  at: string;
}

