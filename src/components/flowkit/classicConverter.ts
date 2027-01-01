/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { AutomationAction, AutomationDef, LibraryDef } from '../../types/database';
import {
  FlowBlock,
  FlowWorkflow,
  StartEventType,
  StartTriggerConfig,
  createBlock,
  fkUid,
  formatTriggerSummary,
  getDefaultTriggerConfig,
} from './types';

function mapConditionOp(op?: string): string {
  switch (op) {
    case 'eq':
      return '==';
    case 'neq':
      return '!=';
    case 'gt':
      return '>';
    case 'gte':
      return '>=';
    case 'lt':
      return '<';
    case 'lte':
      return '<=';
    case 'regex':
      return 'matches_regex';
    case 'is_empty':
      return 'empty';
    case 'is_not_empty':
      return 'not_empty';
    default:
      return op || '==';
  }
}

function mapClassicTrigger(auto: AutomationDef, libraries: LibraryDef[]): StartTriggerConfig {
  const lib = libraries.find((l) => l.id === auto.libraryId);
  const base = getDefaultTriggerConfig(auto.name);

  if (auto.trigger === 'manual_macro') {
    return {
      ...base,
      mode: 'manual',
      enabled: auto.enabled,
      manualLabel: auto.name,
      manualInputs: (auto.inputs || []).map((i) => i.name).join(', '),
      description: auto.description || '',
    };
  }

  let eventType: StartEventType = 'record_created';
  if (auto.trigger === 'record_updated') eventType = 'record_updated';
  else if (auto.trigger === 'record_deleted') eventType = 'record_deleted';
  else if (auto.trigger === 'field_changed') eventType = 'field_changed';
  else if (auto.trigger === 'field_equals') eventType = 'field_changed';
  else if (auto.trigger === 'status_reached') eventType = 'status_changed';
  else if (auto.trigger === 'app_opened') eventType = 'app_opened';
  else if (auto.trigger === 'scheduled_daily') eventType = 'schedule_daily';
  else if (auto.trigger === 'scheduled_weekly') eventType = 'schedule_weekly';
  else if (auto.trigger === 'scheduled_interval') eventType = 'schedule_interval';

  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const field = lib?.fields.find((f) => f.key === auto.fieldKey);

  return {
    ...base,
    mode: 'auto',
    enabled: auto.enabled,
    eventType,
    libraryId: lib?.id || auto.libraryId || '',
    libraryName: lib?.name || '',
    fieldKey: auto.fieldKey || '',
    fieldLabel: field?.label || auto.fieldKey || '',
    filterEnabled: Boolean(auto.triggerValue),
    filterOp: '==',
    filterValue: auto.triggerValue || '',
    timeOfDay: auto.dailyTime || '09:00',
    dayOfWeek: auto.weeklyDay !== undefined ? days[auto.weeklyDay] || 'Mon' : 'Mon',
    intervalValue: String(auto.intervalMinutes || 60),
    intervalUnit: 'minutes',
    description: auto.description || '',
  };
}

function convertAction(act: AutomationAction, libraries: LibraryDef[]): FlowBlock {
  const lib = libraries.find((l) => l.id === act.targetLibraryId);
  const field = lib?.fields.find((f) => f.key === act.fieldKey);

  switch (act.type) {
    case 'set_field_value':
      return createBlock('db_update_record', {
        label: `Update ${field?.label || act.fieldKey || 'field'}`,
        config: {
          libraryId: lib?.id || act.targetLibraryId || '',
          libraryName: lib?.name || '',
          recordId: '{{event.recordId}}',
          fieldKey: act.fieldKey || '',
          fieldLabel: field?.label || act.fieldKey || '',
          value: act.value ?? '',
        },
      });
    case 'create_record':
      return createBlock('db_create_record', {
        label: `Create in ${lib?.name || 'library'}`,
        config: {
          libraryId: lib?.id || act.targetLibraryId || '',
          libraryName: lib?.name || '',
          fieldValues: JSON.stringify(act.recordValues || {}),
          saveAs: 'createdId',
        },
      });
    case 'delete_record':
      return createBlock('db_delete_record', {
        label: 'Delete Record',
        config: {
          libraryId: lib?.id || act.targetLibraryId || '',
          libraryName: lib?.name || '',
          recordId: '{{event.recordId}}',
        },
      });
    case 'device_notification':
    case 'show_notification':
    case 'send_email':
    case 'send_sms':
      return createBlock('notification', {
        label: act.type === 'show_notification' ? 'Show Alert' : 'Notification',
        config: {
          title: act.subject || (act.type === 'send_email' ? 'Email Alert' : 'Automation'),
          message: act.message || act.body || 'Automation executed',
          targetLibraryId: act.targetLibraryId || '',
          targetRecordId: '{{event.recordId}}',
          targetScreen: '',
        },
      });
    case 'copy_text':
      return createBlock('copy_clipboard', {
        config: { text: act.value || act.message || '' },
      });
    case 'http_request':
      return createBlock('http_request', {
        label: `Webhook ${act.httpMethod || 'POST'}`,
        config: {
          method: act.httpMethod || 'POST',
          url: act.httpUrl || '',
          headers: act.httpHeaders || '',
          body: act.httpBody || '',
          timeoutSec: '10',
          retries: String(act.retryCount ?? 1),
          authSecret: '',
          saveAs: act.responseVar || 'response',
        },
      });
    case 'wait_delay':
      return createBlock('delay', {
        config: {
          duration: String(
            act.waitUnit === 'ms' && act.waitAmount
              ? Math.max(1, Math.round(act.waitAmount / 1000))
              : act.waitAmount || 2
          ),
          unit: act.waitUnit === 'minutes' ? 'minutes' : 'seconds',
        },
      });
    case 'set_variable':
      return createBlock('set_variable', {
        config: {
          varName: act.varName || 'var',
          value: act.value ?? '',
        },
      });
    case 'return_output':
      return createBlock('return_value', {
        config: {
          resultName: act.outputKey || 'result',
          value: act.value || act.expression || '',
        },
      });
    case 'stop_flow':
      return createBlock('stop_flow', {
        config: { reason: act.stopReason || 'Stopped by rule' },
      });
    case 'if_branch':
      return createBlock('if_else', {
        label: 'If Condition',
        config: {
          left: act.condition?.fieldKey ? `{{record.${act.condition.fieldKey}}}` : '{{event.value}}',
          op: mapConditionOp(act.condition?.op),
          right: act.condition?.value || '',
        },
        branches: [
          {
            id: fkUid('br'),
            label: 'If true',
            children: (act.thenActions || []).map((sub) => convertAction(sub, libraries)),
          },
          {
            id: fkUid('br'),
            label: 'Else (false)',
            children: (act.elseActions || []).map((sub) => convertAction(sub, libraries)),
          },
        ],
      });
    case 'repeat_n':
      return createBlock('repeat_loop', {
        config: { count: String(act.repeatCount || 3), indexVar: 'i' },
        branches: [
          {
            id: fkUid('br'),
            label: 'Loop body',
            children: (act.loopActions || []).map((sub) => convertAction(sub, libraries)),
          },
        ],
      });
    default:
      return createBlock('log_event', {
        label: `Classic: ${act.type}`,
        config: { event: act.type, detail: act.message || act.value || '' },
      });
  }
}

export function convertClassicAutomationToFlow(
  auto: AutomationDef,
  libraries: LibraryDef[]
): FlowWorkflow {
  const triggerConfig = mapClassicTrigger(auto, libraries);
  const actionBlocks = (auto.actions || []).map((act) => convertAction(act, libraries));

  let blocks: FlowBlock[] = actionBlocks;
  // Wrap actions inside an If/Else guard when classic conditions are present
  if (auto.conditions && auto.conditions.length > 0) {
    const cond = auto.conditions[0];
    blocks = [
      createBlock('if_else', {
        label: 'Rule Condition',
        config: {
          left: cond.fieldKey ? `{{record.${cond.fieldKey}}}` : '{{event.value}}',
          op: mapConditionOp(cond.op),
          right: cond.value || '',
        },
        branches: [
          { id: fkUid('br'), label: 'If true', children: actionBlocks },
          { id: fkUid('br'), label: 'Else (false)', children: [] },
        ],
      }),
    ];
  }

  return {
    id: fkUid('wf'),
    name: `${auto.name} (Visual)`,
    trigger: formatTriggerSummary(triggerConfig),
    triggerConfig,
    description: auto.description || 'Converted from Classic Rule',
    folder: 'Converted',
    updatedAt: new Date().toISOString(),
    blocks,
  };
}
