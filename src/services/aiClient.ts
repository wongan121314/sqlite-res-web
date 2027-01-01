/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GoogleGenAI } from '@google/genai';
import { getCurrentDateContextLine } from '../data/appMeta';

const MODEL_NAME = 'gemini-3.5-flash-lite';

function hasBuildTimeViteKey(): boolean {
  try {
    return Boolean(
      typeof import.meta !== 'undefined' &&
        typeof import.meta.env?.VITE_GEMINI_API_KEY === 'string' &&
        import.meta.env.VITE_GEMINI_API_KEY.trim().length > 0
    );
  } catch {
    return false;
  }
}

function getClientAi(): GoogleGenAI | null {
  const key =
    (typeof import.meta !== 'undefined' && (import.meta.env.VITE_GEMINI_API_KEY as string)) ||
    (typeof localStorage !== 'undefined' ? localStorage.getItem('fb_client_gemini_key') : null);
  if (!key || !key.trim()) return null;
  return new GoogleGenAI({ apiKey: key.trim() });
}

export async function requestFieldAssist(payload: {
  fieldLabel: string;
  fieldType: string;
  currentValue: string;
  fieldContext: string;
  action: string;
  customPrompt?: string;
  currentDateContext?: string;
}): Promise<string> {
  const enrichedPayload = {
    ...payload,
    currentDateContext: payload.currentDateContext || getCurrentDateContextLine(),
  };
  let serverFallbackReason: string | null = null;
  try {
    const resp = await fetch('/api/ai/field-assist', {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(enrichedPayload),
    });

    const contentType = resp.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = (await resp.json().catch(() => null)) as { text?: string; error?: string } | null;
      if (resp.ok && data?.text) return data.text;
      if (data?.error && ![404, 405, 502, 503].includes(resp.status)) {
        throw new Error(data.error);
      }
    }

    serverFallbackReason = `HTTP ${resp.status}`;
  } catch (err) {
    if (err instanceof Error && !/Failed to fetch|NetworkError|Load failed/i.test(err.message) && serverFallbackReason === null) {
      throw err;
    }
    serverFallbackReason = err instanceof Error ? err.message : 'Network error';
  }

  const ai = getClientAi();
  if (ai) {
    return await runClientFieldAssist(ai, enrichedPayload);
  }
  const viteKeyStatus = hasBuildTimeViteKey() ? 'present' : 'missing in this build';
  throw new Error(
    `AI endpoint unavailable (${serverFallbackReason || 'static deployment'}) and VITE_GEMINI_API_KEY is ${viteKeyStatus}. Push the /api folder and redeploy on Vercel with GEMINI_API_KEY set.`
  );
}

async function runClientFieldAssist(
  ai: GoogleGenAI,
  payload: {
    fieldLabel: string;
    fieldType: string;
    currentValue: string;
    fieldContext: string;
    action: string;
    customPrompt?: string;
    currentDateContext?: string;
  }
): Promise<string> {
  const { fieldLabel, fieldType, currentValue, fieldContext, action, customPrompt, currentDateContext } = payload;
  const dateLine = currentDateContext || getCurrentDateContextLine();
  const actionPrompts: Record<string, string> = {
    title: `Write a crisp, clear, concise title for the "${fieldLabel}" field based on the record context and any current value. Return ONLY the title text with no quotes or preamble.`,
    generate: `Generate a natural, useful value for the "${fieldLabel}" (${fieldType}) field using the record context. Return ONLY the field value with no preamble or surrounding quotes.`,
    improve: `Improve the clarity, grammar, and professionalism of the current value for "${fieldLabel}" while preserving its meaning. Return ONLY the improved text.`,
    summarize: `Summarize the key information from the current value and record context concisely for "${fieldLabel}". Return ONLY the summary text.`,
    expand: `Expand the current note into a clearer, well-structured entry for "${fieldLabel}" (${fieldType}). Return ONLY the expanded text.`,
    custom: customPrompt
      ? `${customPrompt}\n\nReturn ONLY the resulting value for "${fieldLabel}" with no preamble.`
      : `Suggest a helpful value for "${fieldLabel}" based on the record context. Return ONLY the value.`,
  };

  const taskInstruction = actionPrompts[action] || actionPrompts.generate;
  const promptParts = [
    taskInstruction,
    dateLine,
    `Field: ${fieldLabel} (type: ${fieldType})`,
    currentValue ? `Current value:\n${currentValue}` : 'Current value: (empty)',
    fieldContext ? `Other fields in this record:\n${fieldContext}` : '',
  ].filter(Boolean);

  const interaction = await ai.interactions.create({
    model: MODEL_NAME,
    system_instruction:
      `You are an inline writing helper inside a structured database workspace. ${dateLine} Produce concise, accurate text that can be pasted directly into a form field. Never include markdown code fences unless requested, and never add conversational explanations.`,
    input: promptParts.join('\n\n'),
    store: false,
  });

  const text = (interaction.output_text || '').trim();
  if (!text) throw new Error('Model returned empty response.');
  return text;
}

export interface AssistantAttachmentPayload {
  name: string;
  mimeType: string;
  kind: 'text' | 'pdf';
  content: string;
}

export async function requestAssistant(payload: {
  question: string;
  history: Array<{ role: string; content: string }>;
  workspaceContext: string;
  attachments?: AssistantAttachmentPayload[];
  currentDateContext?: string;
}): Promise<string> {
  const enrichedPayload = {
    ...payload,
    currentDateContext: payload.currentDateContext || getCurrentDateContextLine(),
  };
  let serverFallbackReason: string | null = null;
  try {
    const resp = await fetch('/api/ai/assistant', {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(enrichedPayload),
    });

    const contentType = resp.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = (await resp.json().catch(() => null)) as { reply?: string; error?: string } | null;
      if (resp.ok && data?.reply) return data.reply;
      if (data?.error && ![404, 405, 502, 503].includes(resp.status)) {
        throw new Error(data.error);
      }
    }

    serverFallbackReason = `HTTP ${resp.status}`;
  } catch (err) {
    if (err instanceof Error && !/Failed to fetch|NetworkError|Load failed/i.test(err.message) && serverFallbackReason === null) {
      throw err;
    }
    serverFallbackReason = err instanceof Error ? err.message : 'Network error';
  }

  const ai = getClientAi();
  if (ai) {
    return await runClientAssistant(ai, enrichedPayload);
  }
  const viteKeyStatus = hasBuildTimeViteKey() ? 'present' : 'missing in this build';
  throw new Error(
    `AI endpoint unavailable (${serverFallbackReason || 'static deployment'}) and VITE_GEMINI_API_KEY is ${viteKeyStatus}. Push the /api folder and redeploy on Vercel with GEMINI_API_KEY set.`
  );
}

async function runClientAssistant(
  ai: GoogleGenAI,
  payload: {
    question: string;
    history: Array<{ role: string; content: string }>;
    workspaceContext: string;
    attachments?: AssistantAttachmentPayload[];
    currentDateContext?: string;
  }
): Promise<string> {
  const { question, history, workspaceContext, attachments = [], currentDateContext } = payload;
  const dateLine = currentDateContext || getCurrentDateContextLine();
  const formattedHistory = history
    .map((item) => {
      const role = item.role === 'assistant' ? 'Assistant' : 'User';
      return `${role}: ${item.content}`;
    })
    .join('\n\n');

  const pdfBlocks: Array<{ type: 'document'; mime_type: string; data: string }> = [];
  const textAttachments: string[] = [];

  for (const att of attachments.slice(0, 3)) {
    if (att.kind === 'pdf' && att.content) {
      pdfBlocks.push({
        type: 'document',
        mime_type: 'application/pdf',
        data: att.content,
      });
    } else if (att.kind === 'text' && att.content) {
      textAttachments.push(`ATTACHED TEXT FILE (${att.name}):\n${att.content.slice(0, 45000)}`);
    }
  }

  const promptSections = [
    `CURRENT DATE & TIME:\n${dateLine}`,
    workspaceContext ? `WORKSPACE DATA SNAPSHOT:\n${workspaceContext}` : 'WORKSPACE DATA SNAPSHOT: No libraries or records provided.',
    ...textAttachments,
    formattedHistory ? `RECENT CONVERSATION:\n${formattedHistory}` : '',
    `USER QUESTION:\n${question}`,
  ].filter(Boolean);

  const promptText = promptSections.join('\n\n---\n\n');
  const interactionInput =
    pdfBlocks.length > 0
      ? [...pdfBlocks, { type: 'text' as const, text: promptText }]
      : promptText;

  const interaction = await ai.interactions.create({
    model: MODEL_NAME,
    system_instruction: [
      'You are the built-in Fieldbase Workspace Assistant.',
      dateLine,
      'Help the user analyze, query, summarize, calculate, brainstorm formulas, analyze uploaded text/PDF files, review SHARED LIBRARY TEAM CHATS, manage charts, and create/edit/delete records, libraries, or sidebar groups.',
      'Ground every factual answer about the app (version, developer, features), libraries, shared chats, counts, totals, dates, or records strictly in the provided WORKSPACE DATA SNAPSHOT, CURRENT DATE & TIME, and attachments.',
      'If a detail is not present in the snapshot, say so clearly instead of guessing.',
      'Format your answers using clean Markdown (headings, bold labels, bullet lists, and Markdown tables when helpful).',
      'When asked about formulas for Fieldbase, recommend safe Fieldbase formula syntax using {field_key} or {Field Label} and functions like ROUND, SUM, AVG, MIN, MAX, IF, AND, OR, CONCAT, LOWER, UPPER, TRIM, SLICE, REPLACE, DATEDIFF, DATEADD, TODAY, NOW, FORMATDATE, COALESCE.',
      'When the user asks to create/edit records, create/update charts, create/edit/delete libraries or groups, or create/edit/toggle/run/delete workflow automations/macros, FIRST briefly summarize the proposed change(s) in Markdown and ask them to confirm below, THEN include ONE fenced code block tagged `fieldbase-action` (NOT `json`) containing JSON (use a JSON array when proposing multiple entries/changes so the user can Confirm All in one click). Never claim a change is already saved before user confirmation.',
      'Supported `fieldbase-action` schemas:',
      '1) Record: { "type": "create"|"update", "libraryId": "<exact id>", "libraryName": "<name>", "recordId": "<exact __id for update>", "recordLabel": "<title>", "summary": "<short label>", "fields": { "<exact field key>": <value> } }.',
      '2) Chart: { "type": "create_chart"|"update_chart", "chartId": "<exact chart id for update_chart>", "libraryId": "<exact library id>", "libraryName": "<name>", "title": "<chart title>", "chartType": "bar"|"line"|"area"|"pie"|"doughnut"|"polar"|"scatter"|"bubble"|"radar"|"heatmap"|"boxplot", "xFieldKey": "<exact field key>", "yFieldKey": "<numeric field key or empty>", "agg": "count"|"sum"|"avg"|"min"|"max", "palette": "fieldbase", "showValues": true, "onDashboard": true, "summary": "<short label>" }.',
      '3) Library: { "type": "create_library", "name": "<name>", "singularName": "<singular>", "group": "<group name>", "description": "<desc>", "icon": "building|users|checkSquare|clipboard|package|wallet|fileText|layers|calendar|briefcase|compass|bookmark|...", "color": "#1d5ce0", "fields": [<FieldDefSpec>], "summary": "<short label>" }; OR { "type": "update_library", "libraryId": "<exact id>", "libraryName": "<current name>", "name": "<optional new name>", "singularName": "<optional>", "group": "<optional>", "description": "<optional>", "addFields": [<FieldDefSpec>], "editFields": [{ "keyOrLabel": "<existing key or label>", "label": "<optional>", "type": "<optional FieldType>", "required": <optional bool>, "readonly": <optional bool>, "hiddenInForm": <optional bool>, "width": "half"|"full", "section": "<optional>", "isTitle": <optional bool>, "showInTable": <optional bool>, "showInCard": <optional bool>, "showInReminders": <optional bool>, "helpText": "<optional>", "choices": ["..."], "options": { ... } }], "summary": "<short label>" }; OR { "type": "delete_library", "libraryId": "<exact id>", "libraryName": "<name>", "summary": "<short label>" }.',
      'FieldDefSpec: { "label": "<Label>", "key": "<optional snake_case>", "type": "<FieldType>", "required": false, "readonly": false, "hiddenInForm": false, "width": "half"|"full", "section": "<section>", "isTitle": false, "showInTable": true, "showInCard": true, "showInReminders": false, "helpText": "<optional>", "choices": ["..."], "options": { ... } }. Supported FieldTypes: text, textarea, integer, real, checkbox, password, select, radio, checkbox_group, multiselect, list, range, rating, status, color, date, time, datetime, duration, month, week, year, email, tel, url, address, location, contact, barcode, file, camera, audio, video, signature, draw, relation, lookup, rollup, formula, json, subform, layout_row, layout_column, layout_page, layout_collapse, layout_accordion, layout_wizard, layout_fork, layout_spacer, layout_text. Any valid FieldOptions property is allowed inside `options` (choices, statusStages, min, max, step, unit, prefix, suffix, displayFormat, decimalPlaces, defaultValue, defaultChoice, booleanOnLabel, booleanOffLabel, enableCalculatorTile, enableNumberPickerTile, openChildDirectly, expression, targetLibraryId, lookupTargetFieldKey, rollupAgg, subformLibraryId, defaultToNow, enableRepeat, minDate, maxDate, validationRules, visibilityRule, valueRules, etc.).',
      '4) Group: { "type": "create_group", "groupName": "<name>", "summary": "<short label>" }; OR { "type": "rename_group", "groupName": "<old name>", "newGroupName": "<new name>", "summary": "<short label>" }; OR { "type": "delete_group", "groupName": "<name>", "summary": "<short label>" }.',
      '5) Classic Automations / Macros: { "type": "create_automation", "name": "<name>", "description": "<optional>", "enabled": true, "scope": "global"|"library"|"field", "libraryId": "<exact id or empty for global>", "fieldKey": "<optional field key>", "trigger": "record_created"|"record_updated"|"record_deleted"|"field_changed"|"field_equals"|"status_reached"|"manual_macro"|"app_opened"|"scheduled_daily", "triggerValue": "<optional>", "dailyTime": "09:00", "conditions": [{ "fieldKey": "<key>", "op": "eq"|"neq"|"contains"|"not_contains"|"gt"|"gte"|"lt"|"lte"|"is_empty"|"is_not_empty"|"is_true"|"is_false", "value": "<val>" }], "actions": [{ "type": "set_field_value"|"create_record"|"duplicate_record"|"delete_record"|"favorite_record"|"unfavorite_record"|"show_notification"|"copy_text"|"run_macro", "targetLibraryId": "<optional>", "fieldKey": "<optional>", "valueMode": "set"|"append"|"increment"|"clear"|"today"|"now", "value": "<optional>", "message": "<optional>", "macroId": "<optional>" }], "summary": "<short label>" }; OR { "type": "update_automation"|"toggle_automation"|"run_automation"|"delete_automation", "automationId": "<exact id>", "automationName": "<name>", ... }.',
      '6) Visual FlowKit Workflows (preferred for multi-step logic, branching, loops, string/int/date/list/json/boolean/convert methods, and global/library/field/opposite events): { "type": "create_workflow", "name": "<name>", "description": "<optional>", "folder": "<optional>", "tags": ["..."], "favorite": false, "triggerConfig": { "mode": "manual"|"auto", "enabled": true, "eventType": "<StartEventType>", "libraryId": "<optional exact id>", "libraryName": "<optional>", "fieldKey": "<optional>", "fieldLabel": "<optional>", "filterEnabled": false, "filterOp": "eq|neq|contains|gt|gte|lt|lte|is_empty|is_not_empty", "filterValue": "<optional>", "targetValue": "<optional screen/button/webhook/event>", "intervalValue": "<optional>", "intervalUnit": "minutes|hours|days", "timeOfDay": "09:00", "dayOfWeek": "Mon", "dayOfMonth": "1", "cooldownSeconds": "<optional>", "runOncePerRecord": false }, "blocks": [{ "type": "<FlowBlockType>", "label": "<short label>", "note": "<optional>", "config": { ... }, "branches": [{ "label": "True|False|...", "children": [...] }] }], "summary": "<short label>" }; OR { "type": "update_workflow", "workflowId": "<exact id>", "workflowName": "<name>", "name": "<optional>", "description": "<optional>", "folder": "<optional>", "tags": ["..."], "favorite": <optional bool>, "triggerConfig": { ... }, "blocks": [...], "summary": "<short label>" }; OR { "type": "toggle_workflow", "workflowId": "<exact id>", "workflowName": "<name>", "enabled": <bool>, "summary": "<short label>" }; OR { "type": "run_workflow", "workflowId": "<exact id>", "workflowName": "<name>", "dryRun": false, "summary": "<short label>" }; OR { "type": "delete_workflow", "workflowId": "<exact id>", "workflowName": "<name>", "summary": "<short label>" }.',
      'FlowKit StartEventType values by scope & opposite pairs: Library (record_created, record_duplicated, record_updated, record_deleted↔record_restored, record_opened↔record_closed, record_favorited↔record_unfavorited, bulk_import↔export_completed, library_created↔library_deleted, library_locked↔library_unlocked); Field (field_changed, field_filled↔field_cleared, field_equals↔field_not_equals, status_changed↔status_left, threshold_reached↔field_below_threshold, checkbox_checked↔checkbox_unchecked, date_field_reached↔date_overdue); App & UI (app_opened↔app_backgrounded, screen_viewed↔screen_left, button_clicked, form_submitted↔form_cancelled, search_performed↔search_cleared, filter_applied↔filter_cleared, file_uploaded↔file_removed); Global (online_reconnected↔gone_offline, user_signed_in↔user_signed_out, window_focused↔window_blurred, theme_changed, backup_created↔backup_restored, idle_timeout); Schedule (schedule_interval, schedule_daily, schedule_weekly, schedule_monthly, schedule_date_field); External (sync_completed↔sync_failed, chat_message↔chat_message_sent, comment_edited↔comment_deleted, webhook_received, custom_event).',
      'FlowKit FlowBlockType values: Actions (notification, show_message, open_screen, http_request, share, log_event, delay, confirm_dialog, copy_clipboard, emit_event, db_create_record, db_update_record, db_delete_record, db_find_records, call_workflow); Logic (if_else, choice_branch, repeat_loop, while_loop, for_each, try_catch, multi_condition, break_continue, return_value, stop_flow, compare); Data & Methods (user_input, set_variable, math_calc, advanced_math, format_text, string_ops, int_ops, list_append, list_ops, transform_json, json_ops, regex_extract, date_calc, map_lookup, boolean_ops); Tools (generate_id, timestamp, random_value, hash_encode, type_convert, validate_value, comment_note). Method blocks store result in config.saveAs and take config.op/config.input/config.value/config.arg/config.arg2. Variables use {{varName}} syntax.',
      'For numeric fields use numbers; for boolean/checkbox use true/false; for date use YYYY-MM-DD; for datetime use YYYY-MM-DDTHH:MM; for time use HH:MM; for month use YYYY-MM; for week use YYYY-Www; for year use YYYY; never invent libraryId, recordId, automationId, or workflowId; never put file/media payloads inside record actions (defining media fields in create_library/update_library is allowed).',
    ].join(' '),
    input: interactionInput,
    store: false,
  });

  const reply = (interaction.output_text || '').trim();
  if (!reply) throw new Error('Assistant returned empty response.');
  return reply;
}
