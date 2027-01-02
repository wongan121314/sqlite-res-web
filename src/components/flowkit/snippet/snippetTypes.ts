/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { FlowBlock } from '../types';

export type SnippetGroup = 'A' | 'V' | 'B' | 'C' | 'D' | 'F';

export type SnippetLineKind =
  | 'literal'
  | 'comment'
  | 'raw'
  | 'break'
  | 'continue'
  | 'declare'
  | 'assign'
  | 'call'
  | 'input'
  | 'return'
  | 'sdk'
  | 'control';

export type ControlKeyword =
  | 'if'
  | 'else if'
  | 'else'
  | 'when'
  | 'for'
  | 'while'
  | 'function';

export type SdkMemberKind = 'prop' | 'method' | 'event';

export interface SnippetToken {
  id: string;
  group: SnippetGroup;
  text: string;
  /** Semantic token kind */
  kind:
    | 'string'
    | 'number'
    | 'bool'
    | 'null'
    | 'const'
    | 'var'
    | 'call'
    | 'group'
    | 'binary'
    | 'unary'
    | 'ternary'
    | 'comma'
    | 'sdk'
    | 'raw';
  /** Nested argument slots: call args, group inner [0], binary [left, right], unary [op], ternary [cond, yes, no] */
  args?: SnippetToken[][];
  isBinary?: boolean;
  unary?: 'prefix' | 'postfix';
  sdkObj?: string;
  memberKind?: SdkMemberKind;
}

export interface SnippetLine {
  id: string;
  group: SnippetGroup;
  kind: SnippetLineKind;
  /** Optional keyword for control blocks or declaration (`var` / `const`) */
  keyword?: string;
  /** Target variable name for declare/assign/input or function name for `function` */
  target?: string;
  /** Variable declaration type (`var` | `const`) */
  varType?: 'var' | 'const';
  /** Whether a `var` declaration includes `= __` initializer */
  hasInit?: boolean;
  /** Call name for `call` lines (`print`, `showMessage`, `fn`, etc.) */
  callName?: string;
  /** Raw text / comment text / literal text */
  text?: string;
  /** SDK object/member/shape for `sdk` lines */
  sdkObj?: string;
  sdkMember?: string;
  memberKind?: SdkMemberKind;
  /** Primary expression slots for this line:
   *  - declare/assign: [rhs]
   *  - call/input/return/sdk(method/event): [arg0, arg1, ...]
   *  - control (`if`/`else if`/`when`/`for`/`while`/`function`): [headerExpr]
   */
  args: SnippetToken[][];
  /** Nested body lines for collapsible `{ }` control blocks */
  body?: SnippetLine[];
  collapsed?: boolean;
  muted?: boolean;
  note?: string;
}

export interface NestedSlotStep {
  tokenId: string;
  argIndex: number;
}

export interface TokenSlotRef {
  lineId: string;
  argIndex: number;
  nested: NestedSlotStep[];
  insertIndex?: number;
  selectedTokenId?: string;
}

export interface SnippetDoc {
  id: string;
  name: string;
  updatedAt: string;
  lines: SnippetLine[];
}

export interface GroupStyleMeta {
  code: SnippetGroup;
  label: string;
  shortLabel: string;
  dotLight: string;
  dotDark: string;
  badgeBgLight: string;
  badgeBgDark: string;
  badgeTextLight: string;
  badgeTextDark: string;
  badgeBorderLight: string;
  badgeBorderDark: string;
}

/** Pure HEX styling (WebView-safe, zero oklch or opacity-slash modifiers). */
export const GROUP_META: Record<SnippetGroup, GroupStyleMeta> = {
  A: {
    code: 'A',
    label: 'Regular & Literals',
    shortLabel: 'A · Literal',
    dotLight: '#d97706',
    dotDark: '#fbbf24',
    badgeBgLight: '#fffbeb',
    badgeBgDark: '#451a03',
    badgeTextLight: '#92400e',
    badgeTextDark: '#fde68a',
    badgeBorderLight: '#fcd34d',
    badgeBorderDark: '#b45309',
  },
  V: {
    code: 'V',
    label: 'Variables',
    shortLabel: 'V · Var',
    dotLight: '#059669',
    dotDark: '#34d399',
    badgeBgLight: '#ecfdf5',
    badgeBgDark: '#022c22',
    badgeTextLight: '#065f46',
    badgeTextDark: '#a7f3d0',
    badgeBorderLight: '#6ee7b7',
    badgeBorderDark: '#047857',
  },
  B: {
    code: 'B',
    label: 'Calls & Helpers',
    shortLabel: 'B · Call',
    dotLight: '#2563eb',
    dotDark: '#60a5fa',
    badgeBgLight: '#eff6ff',
    badgeBgDark: '#172554',
    badgeTextLight: '#1e40af',
    badgeTextDark: '#bfdbfe',
    badgeBorderLight: '#93c5fd',
    badgeBorderDark: '#1d4ed8',
  },
  C: {
    code: 'C',
    label: 'Control Blocks',
    shortLabel: 'C · Flow',
    dotLight: '#7c3aed',
    dotDark: '#a78bfa',
    badgeBgLight: '#f5f3ff',
    badgeBgDark: '#2e1065',
    badgeTextLight: '#5b21b6',
    badgeTextDark: '#ddd6fe',
    badgeBorderLight: '#c4b5fd',
    badgeBorderDark: '#6d28d9',
  },
  D: {
    code: 'D',
    label: 'Operators & Group',
    shortLabel: 'D · Op',
    dotLight: '#e11d48',
    dotDark: '#fb7185',
    badgeBgLight: '#fff1f2',
    badgeBgDark: '#4c0519',
    badgeTextLight: '#9f1239',
    badgeTextDark: '#fecdd3',
    badgeBorderLight: '#fda4af',
    badgeBorderDark: '#be123c',
  },
  F: {
    code: 'F',
    label: 'SDK & Events',
    shortLabel: 'F · SDK',
    dotLight: '#0891b2',
    dotDark: '#22d3ee',
    badgeBgLight: '#ecfeff',
    badgeBgDark: '#083344',
    badgeTextLight: '#155e75',
    badgeTextDark: '#a5f3fc',
    badgeBorderLight: '#67e8f9',
    badgeBorderDark: '#0e7490',
  },
};

let seq = 1;
export function snUid(prefix = 'sn'): string {
  seq += 1;
  return `${prefix}_${Date.now().toString(36)}_${seq.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export const BINARY_OPS = [
  '=', '+=', '-=', '*=', '/=',
  '+', '-', '*', '/', '%', '**', '^',
  '==', '===', '!=', '!==', '>', '>=', '<', '<=',
  '&&', '||', '??',
] as const;

export const UNARY_OPS: Array<{ op: string; unary: 'prefix' | 'postfix'; label: string }> = [
  { op: '!', unary: 'prefix', label: '! __' },
  { op: '++', unary: 'postfix', label: '__ ++' },
  { op: '--', unary: 'postfix', label: '__ --' },
];

export const INLINE_HELPERS = [
  { name: 'length', arity: 1, hint: 'length(str)' },
  { name: 'toNumber', arity: 1, hint: 'toNumber(val)' },
  { name: 'toString', arity: 1, hint: 'toString(val)' },
  { name: 'toDecimal', arity: 2, hint: 'toDecimal(num, places)' },
  { name: 'pow', arity: 2, hint: 'pow(base, exp)' },
  { name: 'sqrt', arity: 1, hint: 'sqrt(num)' },
  { name: 'upper', arity: 1, hint: 'upper(str)' },
  { name: 'lower', arity: 1, hint: 'lower(str)' },
  { name: 'trim', arity: 1, hint: 'trim(str)' },
  { name: 'getData', arity: 1, hint: 'getData(key)' },
] as const;

export const CONTROL_TEMPLATES: Array<{
  keyword: ControlKeyword;
  label: string;
  desc: string;
  hasCond: boolean;
}> = [
  { keyword: 'if', label: 'if ( ) { }', desc: 'Run body when condition is true', hasCond: true },
  { keyword: 'else if', label: 'else if ( ) { }', desc: 'Chain after an if block', hasCond: true },
  { keyword: 'else', label: 'else { }', desc: 'Fallback branch when prior if/else if is false', hasCond: false },
  { keyword: 'when', label: 'when ( ) { }', desc: 'Event or condition guard block', hasCond: true },
  { keyword: 'for', label: 'for ( ) { }', desc: 'Loop N times or with init; cond; step', hasCond: true },
  { keyword: 'while', label: 'while ( ) { }', desc: 'Repeat while condition is true', hasCond: true },
  { keyword: 'function', label: 'function name( ) { }', desc: 'Declare reusable function block', hasCond: true },
];

export interface SdkCatalogItem {
  sdkObj: string;
  member: string;
  memberKind: SdkMemberKind;
  desc: string;
  arity?: number;
}

export const SDK_CATALOG: SdkCatalogItem[] = [
  // Global, library & field events
  { sdkObj: 'event', member: 'onRecordCreated', memberKind: 'event', desc: 'Library · when record is created', arity: 0 },
  { sdkObj: 'event', member: 'onRecordUpdated', memberKind: 'event', desc: 'Library · when record is updated', arity: 0 },
  { sdkObj: 'event', member: 'onRecordDeleted', memberKind: 'event', desc: 'Library · when record is deleted', arity: 0 },
  { sdkObj: 'event', member: 'onRecordRestored', memberKind: 'event', desc: 'Library · when record is restored', arity: 0 },
  { sdkObj: 'event', member: 'onFieldChanged', memberKind: 'event', desc: 'Field · when field value changes', arity: 1 },
  { sdkObj: 'event', member: 'onFieldFilled', memberKind: 'event', desc: 'Field · when empty field gets a value', arity: 1 },
  { sdkObj: 'event', member: 'onFieldCleared', memberKind: 'event', desc: 'Field · when field is cleared', arity: 1 },
  { sdkObj: 'event', member: 'onStatusChanged', memberKind: 'event', desc: 'Field · when status updates', arity: 1 },
  { sdkObj: 'event', member: 'onBackOnline', memberKind: 'event', desc: 'Global · when connection restores', arity: 0 },
  { sdkObj: 'event', member: 'onBackOffline', memberKind: 'event', desc: 'Global · when device goes offline', arity: 0 },
  { sdkObj: 'event', member: 'onFormSubmitted', memberKind: 'event', desc: 'App · when form is submitted', arity: 0 },
  { sdkObj: 'event', member: 'onFormCancelled', memberKind: 'event', desc: 'App · when form is cancelled', arity: 0 },
  { sdkObj: 'event', member: 'onChatMessage', memberKind: 'event', desc: 'Global · when new chat message arrives', arity: 0 },
  { sdkObj: 'event', member: 'onSyncCompleted', memberKind: 'event', desc: 'Global · when Drive sync finishes', arity: 0 },
  { sdkObj: 'event', member: 'onSyncFailed', memberKind: 'event', desc: 'Global · when Drive sync fails', arity: 0 },
  { sdkObj: 'event', member: 'onDailySchedule', memberKind: 'event', desc: 'Schedule · daily timer trigger', arity: 1 },
  { sdkObj: 'event', member: 'emit', memberKind: 'method', desc: 'Emit custom workspace event', arity: 1 },
  // Math SDK
  { sdkObj: 'Math', member: 'PI', memberKind: 'prop', desc: '3.141592653589793' },
  { sdkObj: 'Math', member: 'round', memberKind: 'method', desc: 'Round number', arity: 1 },
  { sdkObj: 'Math', member: 'floor', memberKind: 'method', desc: 'Round down', arity: 1 },
  { sdkObj: 'Math', member: 'ceil', memberKind: 'method', desc: 'Round up', arity: 1 },
  { sdkObj: 'Math', member: 'abs', memberKind: 'method', desc: 'Absolute value', arity: 1 },
  { sdkObj: 'Math', member: 'max', memberKind: 'method', desc: 'Largest of two numbers', arity: 2 },
  { sdkObj: 'Math', member: 'min', memberKind: 'method', desc: 'Smallest of two numbers', arity: 2 },
  { sdkObj: 'Math', member: 'pow', memberKind: 'method', desc: 'Power (base, exp)', arity: 2 },
  { sdkObj: 'Math', member: 'sqrt', memberKind: 'method', desc: 'Square root', arity: 1 },
  { sdkObj: 'Math', member: 'random', memberKind: 'method', desc: 'Random 0..1', arity: 0 },
  // Record SDK
  { sdkObj: 'record', member: 'id', memberKind: 'prop', desc: 'Active record ID' },
  { sdkObj: 'record', member: 'title', memberKind: 'prop', desc: 'Active record title' },
  { sdkObj: 'record', member: 'get', memberKind: 'method', desc: 'Read field value', arity: 1 },
  { sdkObj: 'record', member: 'set', memberKind: 'method', desc: 'Set field value', arity: 2 },
  { sdkObj: 'record', member: 'save', memberKind: 'method', desc: 'Save record changes', arity: 0 },
  // App SDK
  { sdkObj: 'app', member: 'notify', memberKind: 'method', desc: 'Send notification', arity: 1 },
  { sdkObj: 'app', member: 'toast', memberKind: 'method', desc: 'Show toast alert', arity: 1 },
  { sdkObj: 'app', member: 'openScreen', memberKind: 'method', desc: 'Navigate to screen', arity: 1 },
  { sdkObj: 'app', member: 'copy', memberKind: 'method', desc: 'Copy text to clipboard', arity: 1 },
  { sdkObj: 'app', member: 'now', memberKind: 'method', desc: 'Current ISO timestamp', arity: 0 },
  { sdkObj: 'app', member: 'log', memberKind: 'method', desc: 'Log message to console', arity: 1 },
];

export interface PickerCatalogItem {
  id: string;
  group: SnippetGroup;
  label: string;
  desc: string;
  /** Applicable when opening in line mode vs token mode */
  forLine?: boolean;
  forToken?: boolean;
  makeLine?: () => SnippetLine;
  makeToken?: () => SnippetToken;
}

export function makeToken(
  group: SnippetGroup,
  kind: SnippetToken['kind'],
  text: string,
  extra?: Partial<SnippetToken>
): SnippetToken {
  return { id: snUid('tok'), group, kind, text, ...extra };
}

export function makeEmptyArgs(count: number): SnippetToken[][] {
  return Array.from({ length: Math.max(0, count) }, () => []);
}

export function buildBasePickerItems(): PickerCatalogItem[] {
  const items: PickerCatalogItem[] = [];

  // A — Regular / literals & flat statements
  items.push(
    {
      id: 'a_str',
      group: 'A',
      label: '"text"',
      desc: 'String literal',
      forLine: true,
      forToken: true,
      makeToken: () => makeToken('A', 'string', '"text"'),
      makeLine: () => ({ id: snUid('ln'), group: 'A', kind: 'literal', text: '"text"', args: [] }),
    },
    {
      id: 'a_num',
      group: 'A',
      label: '0',
      desc: 'Number literal',
      forLine: true,
      forToken: true,
      makeToken: () => makeToken('A', 'number', '0'),
      makeLine: () => ({ id: snUid('ln'), group: 'A', kind: 'literal', text: '0', args: [] }),
    },
    {
      id: 'a_true',
      group: 'A',
      label: 'true',
      desc: 'Boolean true',
      forLine: true,
      forToken: true,
      makeToken: () => makeToken('A', 'bool', 'true'),
      makeLine: () => ({ id: snUid('ln'), group: 'A', kind: 'literal', text: 'true', args: [] }),
    },
    {
      id: 'a_false',
      group: 'A',
      label: 'false',
      desc: 'Boolean false',
      forLine: true,
      forToken: true,
      makeToken: () => makeToken('A', 'bool', 'false'),
      makeLine: () => ({ id: snUid('ln'), group: 'A', kind: 'literal', text: 'false', args: [] }),
    },
    {
      id: 'a_null',
      group: 'A',
      label: 'null',
      desc: 'Null value',
      forLine: true,
      forToken: true,
      makeToken: () => makeToken('A', 'null', 'null'),
      makeLine: () => ({ id: snUid('ln'), group: 'A', kind: 'literal', text: 'null', args: [] }),
    },
    {
      id: 'a_pi',
      group: 'A',
      label: 'PI',
      desc: '3.141592653589793',
      forLine: true,
      forToken: true,
      makeToken: () => makeToken('A', 'const', 'PI'),
      makeLine: () => ({ id: snUid('ln'), group: 'A', kind: 'literal', text: 'PI', args: [] }),
    },
    {
      id: 'a_comment',
      group: 'A',
      label: '// comment',
      desc: 'Single-line comment',
      forLine: true,
      forToken: false,
      makeLine: () => ({ id: snUid('ln'), group: 'A', kind: 'comment', text: 'note here', args: [] }),
    },
    {
      id: 'a_raw',
      group: 'A',
      label: 'raw code line',
      desc: 'Custom statement line',
      forLine: true,
      forToken: true,
      makeToken: () => makeToken('A', 'raw', 'value'),
      makeLine: () => ({ id: snUid('ln'), group: 'A', kind: 'raw', text: '// custom code', args: [] }),
    },
    {
      id: 'a_break',
      group: 'A',
      label: 'break;',
      desc: 'Exit enclosing loop',
      forLine: true,
      forToken: false,
      makeLine: () => ({ id: snUid('ln'), group: 'A', kind: 'break', args: [] }),
    },
    {
      id: 'a_continue',
      group: 'A',
      label: 'continue;',
      desc: 'Skip to next loop iteration',
      forLine: true,
      forToken: false,
      makeLine: () => ({ id: snUid('ln'), group: 'A', kind: 'continue', args: [] }),
    }
  );

  // V — Variables
  items.push(
    {
      id: 'v_decl_empty',
      group: 'V',
      label: 'var __;',
      desc: 'Declare variable',
      forLine: true,
      forToken: false,
      makeLine: () => ({ id: snUid('ln'), group: 'V', kind: 'declare', varType: 'var', target: 'x', hasInit: false, args: [[]] }),
    },
    {
      id: 'v_decl_init',
      group: 'V',
      label: 'var __ = __;',
      desc: 'Declare with initial value',
      forLine: true,
      forToken: false,
      makeLine: () => ({ id: snUid('ln'), group: 'V', kind: 'declare', varType: 'var', target: 'x', hasInit: true, args: [[]] }),
    },
    {
      id: 'v_const_init',
      group: 'V',
      label: 'const __ = __;',
      desc: 'Declare constant',
      forLine: true,
      forToken: false,
      makeLine: () => ({ id: snUid('ln'), group: 'V', kind: 'declare', varType: 'const', target: 'PI_VAL', hasInit: true, args: [[]] }),
    },
    {
      id: 'v_assign',
      group: 'V',
      label: '__ = __;',
      desc: 'Assign variable value',
      forLine: true,
      forToken: false,
      makeLine: () => ({ id: snUid('ln'), group: 'V', kind: 'assign', target: 'x', args: [[]] }),
    }
  );

  // B — Calls & inline helpers
  items.push(
    {
      id: 'b_print',
      group: 'B',
      label: 'print( );',
      desc: 'Write to run console',
      forLine: true,
      forToken: true,
      makeLine: () => ({ id: snUid('ln'), group: 'B', kind: 'call', callName: 'print', args: [[]] }),
      makeToken: () => makeToken('B', 'call', 'print', { args: [[]] }),
    },
    {
      id: 'b_showMessage',
      group: 'B',
      label: 'showMessage( );',
      desc: 'Show toast message',
      forLine: true,
      forToken: true,
      makeLine: () => ({ id: snUid('ln'), group: 'B', kind: 'call', callName: 'showMessage', args: [[]] }),
      makeToken: () => makeToken('B', 'call', 'showMessage', { args: [[]] }),
    },
    {
      id: 'b_input',
      group: 'B',
      label: 'var = input( );',
      desc: 'Prompt user for input value',
      forLine: true,
      forToken: true,
      makeLine: () => ({ id: snUid('ln'), group: 'B', kind: 'input', target: 'answer', args: [[]] }),
      makeToken: () => makeToken('B', 'call', 'input', { args: [[]] }),
    },
    {
      id: 'b_return',
      group: 'B',
      label: 'return( );',
      desc: 'Return value or stop workflow',
      forLine: true,
      forToken: false,
      makeLine: () => ({ id: snUid('ln'), group: 'B', kind: 'return', args: [[]] }),
    },
    {
      id: 'b_fn',
      group: 'B',
      label: 'fn( );',
      desc: 'Call custom function',
      forLine: true,
      forToken: true,
      makeLine: () => ({ id: snUid('ln'), group: 'B', kind: 'call', callName: 'myFn', args: [[]] }),
      makeToken: () => makeToken('B', 'call', 'myFn', { args: [[]] }),
    }
  );

  for (const h of INLINE_HELPERS) {
    items.push({
      id: `b_helper_${h.name}`,
      group: 'B',
      label: h.arity === 2 ? `${h.name}( , )` : `${h.name}( )`,
      desc: h.hint,
      forLine: true,
      forToken: true,
      makeLine: () => ({
        id: snUid('ln'),
        group: 'B',
        kind: 'call',
        callName: h.name,
        args: makeEmptyArgs(h.arity),
      }),
      makeToken: () => makeToken('B', 'call', h.name, { args: makeEmptyArgs(h.arity) }),
    });
  }

  // C — Standalone collapsible { } control blocks
  for (const ctrl of CONTROL_TEMPLATES) {
    items.push({
      id: `c_${ctrl.keyword.replace(/\s+/g, '_')}`,
      group: 'C',
      label: ctrl.label,
      desc: ctrl.desc,
      forLine: true,
      forToken: false,
      makeLine: () => ({
        id: snUid('ln'),
        group: 'C',
        kind: 'control',
        keyword: ctrl.keyword,
        target: ctrl.keyword === 'function' ? 'myFunc' : undefined,
        args: ctrl.hasCond ? [[]] : [],
        body: [],
        collapsed: false,
      }),
    });
  }

  // D — Group & Operators (token mode)
  items.push({
    id: 'd_group',
    group: 'D',
    label: '( __ )',
    desc: 'Grouping parentheses',
    forLine: false,
    forToken: true,
    makeToken: () => makeToken('D', 'group', '()', { args: [[]] }),
  });

  for (const op of BINARY_OPS) {
    items.push({
      id: `d_bin_${op}`,
      group: 'D',
      label: `__ ${op} __`,
      desc: 'Binary operator',
      forLine: false,
      forToken: true,
      makeToken: () => makeToken('D', 'binary', op, { isBinary: true, args: [[], []] }),
    });
  }

  for (const u of UNARY_OPS) {
    items.push({
      id: `d_un_${u.op}`,
      group: 'D',
      label: u.label,
      desc: u.unary === 'prefix' ? 'Prefix unary operator' : 'Postfix unary operator',
      forLine: false,
      forToken: true,
      makeToken: () => makeToken('D', 'unary', u.op, { unary: u.unary, args: [[]] }),
    });
  }

  items.push(
    {
      id: 'd_ternary',
      group: 'D',
      label: '__ ? __ : __',
      desc: 'Ternary conditional',
      forLine: false,
      forToken: true,
      makeToken: () => makeToken('D', 'ternary', '?:', { args: [[], [], []] }),
    },
    {
      id: 'd_comma',
      group: 'D',
      label: ',',
      desc: 'Argument separator',
      forLine: false,
      forToken: true,
      makeToken: () => makeToken('D', 'comma', ','),
    }
  );

  // F — SDK & Events
  for (const s of SDK_CATALOG) {
    const arity = s.arity ?? 0;
    const label =
      s.memberKind === 'prop'
        ? `${s.sdkObj}.${s.member}`
        : `${s.sdkObj}.${s.member}(${arity === 2 ? ' , ' : ''})`;
    items.push({
      id: `f_${s.sdkObj}_${s.member}`,
      group: 'F',
      label,
      desc: s.desc,
      forLine: true,
      forToken: true,
      makeLine: () => ({
        id: snUid('ln'),
        group: 'F',
        kind: 'sdk',
        sdkObj: s.sdkObj,
        sdkMember: s.member,
        memberKind: s.memberKind,
        args: s.memberKind === 'prop' ? [] : makeEmptyArgs(Math.max(0, arity)),
      }),
      makeToken: () =>
        makeToken('F', 'sdk', s.member, {
          sdkObj: s.sdkObj,
          memberKind: s.memberKind,
          args: s.memberKind === 'prop' ? undefined : makeEmptyArgs(Math.max(0, arity)),
        }),
    });
  }

  return items;
}

/** Auto-discover all declared variable names from declare / input / assign targets. */
export function discoverDeclaredVars(lines: SnippetLine[]): string[] {
  const seen = new Set<string>();
  const walk = (list: SnippetLine[]) => {
    for (const ln of list) {
      if ((ln.kind === 'declare' || ln.kind === 'input' || ln.kind === 'assign') && ln.target) {
        const clean = ln.target.trim();
        if (clean) seen.add(clean);
      }
      if (ln.body && ln.body.length > 0) walk(ln.body);
    }
  };
  walk(lines);
  return Array.from(seen).sort((a, b) => a.localeCompare(b));
}

export interface SnippetTemplate {
  id: string;
  name: string;
  description: string;
  build: () => SnippetLine[];
}

export const SNIPPET_TEMPLATES: SnippetTemplate[] = [
  {
    id: 'blank',
    name: 'Blank',
    description: 'Empty canvas ready for + snippet lines',
    build: () => [],
  },
  {
    id: 'cone_volume',
    name: 'Cone Volume',
    description: 'Read radius & height and compute (1/3) * PI * r^2 * h',
    build: () => [
      { id: snUid('ln'), group: 'A', kind: 'comment', text: 'Cone volume calculator', args: [] },
      {
        id: snUid('ln'),
        group: 'B',
        kind: 'input',
        target: 'r',
        args: [[makeToken('A', 'string', '"Enter radius"'), ]],
      },
      {
        id: snUid('ln'),
        group: 'B',
        kind: 'input',
        target: 'h',
        args: [[makeToken('A', 'string', '"Enter height"')]],
      },
      {
        id: snUid('ln'),
        group: 'V',
        kind: 'declare',
        varType: 'var',
        target: 'volume',
        hasInit: true,
        args: [
          [
            makeToken('D', 'binary', '/', {
              isBinary: true,
              args: [
                [
                  makeToken('D', 'binary', '*', {
                    isBinary: true,
                    args: [
                      [
                        makeToken('D', 'binary', '*', {
                          isBinary: true,
                          args: [
                            [makeToken('F', 'sdk', 'PI', { sdkObj: 'Math', memberKind: 'prop' })],
                            [makeToken('B', 'call', 'pow', {
                              args: [
                                [makeToken('B', 'call', 'toNumber', { args: [[makeToken('V', 'var', 'r')]] })],
                                [makeToken('A', 'number', '2')],
                              ],
                            })],
                          ],
                        }),
                      ],
                      [makeToken('B', 'call', 'toNumber', { args: [[makeToken('V', 'var', 'h')]] })],
                    ],
                  }),
                ],
                [makeToken('A', 'number', '3')],
              ],
            }),
          ],
        ],
      },
      {
        id: snUid('ln'),
        group: 'B',
        kind: 'call',
        callName: 'print',
        args: [
          [
            makeToken('D', 'binary', '+', {
              isBinary: true,
              args: [
                [makeToken('A', 'string', '"Volume = "')],
                [makeToken('B', 'call', 'toDecimal', { args: [[makeToken('V', 'var', 'volume')], [makeToken('A', 'number', '2')]] })],
              ],
            }),
          ],
        ],
      },
    ],
  },
  {
    id: 'age_check',
    name: 'Age Check',
    description: 'Standalone if / else if / else branch chain',
    build: () => [
      {
        id: snUid('ln'),
        group: 'B',
        kind: 'input',
        target: 'age',
        args: [[makeToken('A', 'string', '"Enter your age"')]],
      },
      {
        id: snUid('ln'),
        group: 'C',
        kind: 'control',
        keyword: 'if',
        args: [
          [
            makeToken('D', 'binary', '>=', {
              isBinary: true,
              args: [
                [makeToken('B', 'call', 'toNumber', { args: [[makeToken('V', 'var', 'age')]] })],
                [makeToken('A', 'number', '18')],
              ],
            }),
          ],
        ],
        body: [
          {
            id: snUid('ln'),
            group: 'B',
            kind: 'call',
            callName: 'print',
            args: [[makeToken('A', 'string', '"Adult access granted"')]],
          },
        ],
      },
      {
        id: snUid('ln'),
        group: 'C',
        kind: 'control',
        keyword: 'else if',
        args: [
          [
            makeToken('D', 'binary', '>=', {
              isBinary: true,
              args: [
                [makeToken('B', 'call', 'toNumber', { args: [[makeToken('V', 'var', 'age')]] })],
                [makeToken('A', 'number', '13')],
              ],
            }),
          ],
        ],
        body: [
          {
            id: snUid('ln'),
            group: 'B',
            kind: 'call',
            callName: 'print',
            args: [[makeToken('A', 'string', '"Teen restricted mode"')]],
          },
        ],
      },
      {
        id: snUid('ln'),
        group: 'C',
        kind: 'control',
        keyword: 'else',
        args: [],
        body: [
          {
            id: snUid('ln'),
            group: 'B',
            kind: 'call',
            callName: 'print',
            args: [[makeToken('A', 'string', '"Guardian required"')]],
          },
        ],
      },
    ],
  },
];

/** Convert legacy FlowBlock[] workflows into SnippetLine[] so existing workflows open seamlessly. */
export function legacyBlocksToSnippetLines(blocks: FlowBlock[]): SnippetLine[] {
  const out: SnippetLine[] = [];
  for (const b of blocks || []) {
    const cfg = b.config || {};
    if (b.type === 'comment_note') {
      out.push({ id: snUid('ln'), group: 'A', kind: 'comment', text: cfg.note || b.label, args: [], muted: b.muted });
    } else if (b.type === 'set_variable') {
      out.push({
        id: snUid('ln'),
        group: 'V',
        kind: 'declare',
        varType: 'var',
        hasInit: true,
        target: cfg.name || 'val',
        args: [[makeToken('A', 'string', JSON.stringify(cfg.value ?? ''))]],
        muted: b.muted,
        note: b.note,
      });
    } else if (b.type === 'user_input') {
      out.push({
        id: snUid('ln'),
        group: 'B',
        kind: 'input',
        target: cfg.variable || 'inputVal',
        args: [[makeToken('A', 'string', JSON.stringify(cfg.prompt || 'Enter value'))]],
        muted: b.muted,
        note: b.note,
      });
    } else if (b.type === 'show_message' || b.type === 'notification') {
      out.push({
        id: snUid('ln'),
        group: 'B',
        kind: 'call',
        callName: b.type === 'notification' ? 'notify' : 'showMessage',
        args: [[makeToken('A', 'string', JSON.stringify(cfg.message || cfg.title || b.label))]],
        muted: b.muted,
        note: b.note,
      });
    } else if (b.type === 'log_event') {
      out.push({
        id: snUid('ln'),
        group: 'B',
        kind: 'call',
        callName: 'print',
        args: [[makeToken('A', 'string', JSON.stringify(cfg.message || b.label))]],
        muted: b.muted,
        note: b.note,
      });
    } else if (b.type === 'return_value' || b.type === 'stop_flow') {
      out.push({
        id: snUid('ln'),
        group: 'B',
        kind: 'return',
        args: [[makeToken('A', 'string', JSON.stringify(cfg.value ?? ''))]],
        muted: b.muted,
        note: b.note,
      });
    } else if (b.type === 'break_continue') {
      out.push({
        id: snUid('ln'),
        group: 'A',
        kind: cfg.mode === 'continue' ? 'continue' : 'break',
        args: [],
        muted: b.muted,
        note: b.note,
      });
    } else if (b.type === 'if_else') {
      const thenBranch = b.branches?.[0];
      const elseBranch = b.branches?.[1];
      out.push({
        id: snUid('ln'),
        group: 'C',
        kind: 'control',
        keyword: 'if',
        args: [[makeToken('A', 'raw', cfg.left ? `${cfg.left} ${cfg.op || '=='} ${cfg.right || ''}`.trim() : 'true')]],
        body: thenBranch ? legacyBlocksToSnippetLines(thenBranch.children) : [],
        muted: b.muted,
        note: b.note,
      });
      if (elseBranch && elseBranch.children.length > 0) {
        out.push({
          id: snUid('ln'),
          group: 'C',
          kind: 'control',
          keyword: 'else',
          args: [],
          body: legacyBlocksToSnippetLines(elseBranch.children),
          muted: b.muted,
        });
      }
    } else if (b.type === 'repeat_loop' || b.type === 'while_loop' || b.type === 'for_each') {
      const bodyChildren = b.branches?.[0]?.children || [];
      out.push({
        id: snUid('ln'),
        group: 'C',
        kind: 'control',
        keyword: b.type === 'while_loop' ? 'while' : 'for',
        args: [[makeToken('A', 'raw', cfg.count || cfg.condition || '5')]],
        body: legacyBlocksToSnippetLines(bodyChildren),
        muted: b.muted,
        note: b.note,
      });
    } else {
      out.push({
        id: snUid('ln'),
        group: 'F',
        kind: 'sdk',
        sdkObj: 'app',
        sdkMember: b.type,
        memberKind: 'method',
        args: [[makeToken('A', 'string', JSON.stringify(b.label))]],
        body: b.branches?.[0]?.children?.length ? legacyBlocksToSnippetLines(b.branches[0].children) : undefined,
        muted: b.muted,
        note: b.note,
      });
    }
  }
  return out;
}
