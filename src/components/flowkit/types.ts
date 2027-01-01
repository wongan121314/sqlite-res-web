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
  // Logic (Amber)
  | 'if_else'
  | 'choice_branch'
  | 'repeat_loop'
  | 'stop_flow'
  | 'compare'
  // Data (Emerald)
  | 'user_input'
  | 'set_variable'
  | 'math_calc'
  | 'format_text'
  | 'list_append'
  | 'transform_json'
  // Tools (Violet)
  | 'generate_id'
  | 'timestamp'
  | 'random_value'
  | 'comment_note';

export interface FlowBranch {
  id: string;
  label: string;
  children: FlowBlock[];
}

export interface FlowBlock {
  id: string;
  type: FlowBlockType;
  label: string;
  muted?: boolean;
  note?: string;
  config: Record<string, string>;
  branches?: FlowBranch[];
}

export interface FlowWorkflow {
  id: string;
  name: string;
  trigger: string;
  description?: string;
  updatedAt: string;
  blocks: FlowBlock[];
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
    defaultConfig: { title: 'Notice', message: 'Workflow update completed' },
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
    description: 'Log or simulate a REST API request',
    defaultConfig: { method: 'GET', url: 'https://api.example.com/status', body: '', saveAs: 'response' },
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
    type: 'format_text',
    label: 'Format Text',
    category: 'data',
    description: 'Transform casing, trim, or combine text',
    defaultConfig: { mode: 'upper', text: '{{name}}', saveAs: 'formatted' },
  },
  {
    type: 'list_append',
    label: 'Append to List',
    category: 'data',
    description: 'Add an item onto a comma-separated list',
    defaultConfig: { listVar: 'items', item: '{{entry}}' },
  },
  {
    type: 'transform_json',
    label: 'Build JSON',
    category: 'data',
    description: 'Store a JSON template into a variable',
    defaultConfig: { saveAs: 'payload', template: '{"name":"{{name}}"}' },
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
    case 'if_else':
      return `${c.left || '?'} ${c.op || '=='} ${c.right ?? ''}`.trim();
    case 'choice_branch':
      return `Switch on ${c.value || '?'} (${block.branches?.length || 0} paths)`;
    case 'repeat_loop':
      return `Repeat ${c.count || '1'}× (as ${c.indexVar || 'i'})`;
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
    case 'format_text':
      return `${c.saveAs || 'text'} = ${c.mode || 'trim'}(${c.text || ''})`;
    case 'list_append':
      return `${c.listVar || 'items'}.push(${c.item || ''})`;
    case 'transform_json':
      return `${c.saveAs || 'payload'} = ${c.template || '{}'}`;
    case 'generate_id':
      return `${c.saveAs || 'id'} = ${c.prefix || 'ID'}-####`;
    case 'timestamp':
      return `${c.saveAs || 'now'} = ${c.format || 'date'}`;
    case 'random_value':
      return `${c.saveAs || 'rand'} ∈ [${c.min || '1'}, ${c.max || '100'}]`;
    case 'comment_note':
      return c.text || '(note)';
    default:
      return '';
  }
}

export function buildBlankWorkflow(name = 'Untitled Flow'): FlowWorkflow {
  return {
    id: fkUid('wf'),
    name,
    trigger: 'Manual Run',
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
      description: 'Start from an empty canvas with only the Start node.',
      updatedAt: now,
      blocks: [],
    },
    {
      id: 'tpl_order_check',
      name: 'Order Check Flow',
      trigger: 'On Order Submitted',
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
