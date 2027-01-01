/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_NAME = 'gemini-3.5-flash-lite';

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) return null;
  return new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function clampString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '3mb' }));

  // Prevent browser/service-worker caching of dynamic API responses
  app.use('/api', (_req: Request, res: Response, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  // Lightweight health endpoints
  app.get(['/api/health', '/api/ai/health'], (_req: Request, res: Response) => {
    const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY?.trim());
    const hasViteGeminiKey = Boolean(process.env.VITE_GEMINI_API_KEY?.trim());
    res.json({
      ok: true,
      runtime: 'express-node',
      aiConfigured: hasGeminiKey || hasViteGeminiKey,
      hasGeminiKey,
      hasViteGeminiKey,
    });
  });

  // AI Field Assist (titles, drafts, improvements, summaries, custom prompts)
  app.post('/api/ai/field-assist', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'AI service is not configured on this server yet.',
      });
      return;
    }

    const fieldLabel = clampString(req.body?.fieldLabel, 120) || 'Field';
    const fieldType = clampString(req.body?.fieldType, 40) || 'text';
    const currentValue = clampString(req.body?.currentValue, 4000);
    const fieldContext = clampString(req.body?.fieldContext, 2500);
    const action = clampString(req.body?.action, 40) || 'generate';
    const customPrompt = clampString(req.body?.customPrompt, 600);
    const currentDateContext =
      clampString(req.body?.currentDateContext, 240) ||
      `Today's date (UTC) is ${new Date().toISOString().slice(0, 10)}.`;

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
      currentDateContext,
      `Field: ${fieldLabel} (type: ${fieldType})`,
      currentValue ? `Current value:\n${currentValue}` : 'Current value: (empty)',
      fieldContext ? `Other fields in this record:\n${fieldContext}` : '',
    ].filter(Boolean);

    try {
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        system_instruction:
          `You are an inline writing helper inside a structured database workspace. ${currentDateContext} Produce concise, accurate text that can be pasted directly into a form field. Never include markdown code fences unless requested, and never add conversational explanations.`,
        input: promptParts.join('\n\n'),
        store: false,
      });

      const text = (interaction.output_text || '').trim();
      if (!text) {
        res.status(502).json({ error: 'The model returned an empty response. Please try again.' });
        return;
      }
      res.json({ text });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to generate suggestion.';
      console.error('[/api/ai/field-assist] error:', message);
      res.status(500).json({ error: `AI request failed: ${message.slice(0, 200)}` });
    }
  });

  // AI Workspace Assistant (answers questions across user libraries & records)
  app.post('/api/ai/assistant', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'AI assistant is not configured on this server yet.',
      });
      return;
    }

    const question = clampString(req.body?.question, 2500);
    if (!question) {
      res.status(400).json({ error: 'Please enter a question.' });
      return;
    }

    const workspaceContext = clampString(req.body?.workspaceContext, 60000);
    const currentDateContext =
      clampString(req.body?.currentDateContext, 240) ||
      `Today's date (UTC) is ${new Date().toISOString().slice(0, 10)}.`;
    const rawHistory = Array.isArray(req.body?.history) ? req.body.history.slice(-10) : [];
    const formattedHistory = rawHistory
      .map((item: unknown) => {
        if (!item || typeof item !== 'object') return '';
        const role = (item as { role?: unknown }).role === 'assistant' ? 'Assistant' : 'User';
        const content = clampString((item as { content?: unknown }).content, 1800);
        return content ? `${role}: ${content}` : '';
      })
      .filter(Boolean)
      .join('\n\n');

    interface RawAtt {
      name?: unknown;
      mimeType?: unknown;
      kind?: unknown;
      content?: unknown;
    }
    const rawAttachments: RawAtt[] = Array.isArray(req.body?.attachments)
      ? req.body.attachments.slice(0, 3)
      : [];
    const pdfBlocks: Array<{ type: 'document'; mime_type: string; data: string }> = [];
    const textAttachments: string[] = [];

    for (const att of rawAttachments) {
      if (!att || typeof att !== 'object') continue;
      const name = clampString(att.name, 140) || 'file';
      const kind = att.kind === 'pdf' ? 'pdf' : 'text';
      const content = typeof att.content === 'string' ? att.content.slice(0, 1500000) : '';
      if (!content) continue;
      if (kind === 'pdf') {
        pdfBlocks.push({
          type: 'document',
          mime_type: 'application/pdf',
          data: content,
        });
      } else {
        textAttachments.push(`ATTACHED TEXT FILE (${name}):\n${content.slice(0, 45000)}`);
      }
    }

    const promptSections = [
      `CURRENT DATE & TIME:\n${currentDateContext}`,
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

    try {
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        system_instruction: [
          'You are the built-in Fieldbase Workspace Assistant.',
          currentDateContext,
          'Help the user analyze, query, summarize, calculate, brainstorm formulas, analyze uploaded text/PDF files, review SHARED LIBRARY TEAM CHATS, manage charts, manage workflow automations/macros, and create/edit/delete records, libraries, or sidebar groups.',
          'Ground every factual answer about the app (version, developer, features), libraries, shared chats, automations, counts, totals, dates, or records strictly in the provided WORKSPACE DATA SNAPSHOT, CURRENT DATE & TIME, and attachments.',
          'If a detail is not present in the snapshot, say so clearly instead of guessing.',
          'Format your answers using clean Markdown (headings, bold labels, bullet lists, and Markdown tables when helpful).',
          'When asked about formulas for Fieldbase, recommend safe Fieldbase formula syntax using {field_key} or {Field Label} and functions like ROUND, SUM, AVG, MIN, MAX, IF, AND, OR, CONCAT, LOWER, UPPER, TRIM, SLICE, REPLACE, DATEDIFF, DATEADD, TODAY, NOW, FORMATDATE, COALESCE.',
          'When the user asks to create/edit records, create/update charts, create/edit/delete libraries or groups, or create/edit/toggle/run/delete workflow automations/macros, FIRST briefly summarize the proposed change(s) in Markdown and ask them to confirm below, THEN include ONE fenced code block tagged `fieldbase-action` containing JSON (use a JSON array when proposing multiple entries/changes so the user can Confirm All in one click). Never claim a change is already saved before user confirmation.',
          'Supported `fieldbase-action` schemas:',
          '1) Record: { "type": "create"|"update", "libraryId": "<exact id>", "libraryName": "<name>", "recordId": "<exact __id for update>", "recordLabel": "<title>", "summary": "<short label>", "fields": { "<exact field key>": <value> } }.',
          '2) Chart: { "type": "create_chart"|"update_chart", "chartId": "<exact chart id for update_chart>", "libraryId": "<exact library id>", "libraryName": "<name>", "title": "<chart title>", "chartType": "bar"|"line"|"area"|"pie"|"doughnut"|"polar"|"scatter"|"bubble"|"radar"|"heatmap"|"boxplot", "xFieldKey": "<exact field key>", "yFieldKey": "<numeric field key or empty>", "agg": "count"|"sum"|"avg"|"min"|"max", "palette": "fieldbase", "showValues": true, "onDashboard": true, "summary": "<short label>" }.',
          '3) Library: { "type": "create_library", "name": "<name>", "singularName": "<singular>", "group": "<group name>", "description": "<desc>", "icon": "building|users|checkSquare|clipboard|package|wallet|fileText|layers|calendar|briefcase|compass|bookmark|...", "color": "#1d5ce0", "fields": [<FieldDefSpec>], "summary": "<short label>" }; OR { "type": "update_library", "libraryId": "<exact id>", "libraryName": "<current name>", "name": "<optional new name>", "singularName": "<optional>", "group": "<optional>", "description": "<optional>", "addFields": [<FieldDefSpec>], "editFields": [{ "keyOrLabel": "<existing key or label>", "label": "<optional>", "type": "<optional FieldType>", "required": <optional bool>, "readonly": <optional bool>, "hiddenInForm": <optional bool>, "width": "half"|"full", "section": "<optional>", "isTitle": <optional bool>, "showInTable": <optional bool>, "helpText": "<optional>", "choices": ["..."], "options": { ... } }], "summary": "<short label>" }; OR { "type": "delete_library", "libraryId": "<exact id>", "libraryName": "<name>", "summary": "<short label>" }.',
          'FieldDefSpec: { "label": "<Label>", "key": "<optional snake_case>", "type": "<FieldType>", "required": false, "readonly": false, "hiddenInForm": false, "width": "half"|"full", "section": "<section name>", "isTitle": false, "showInTable": true, "showInCard": true, "showInReminders": false, "helpText": "<optional>", "choices": ["..."], "options": { ... } }.',
          'All supported FieldType values: Basic (text, textarea, integer, real, checkbox, password); Choice & Scale (select, radio, checkbox_group, multiselect, list, range, rating, status, color); Date & Time (date, time, datetime, duration, month, week, year); Contact & Location (email, tel, url, address, location, contact, barcode); Media & Files (file, camera, audio, video, signature, draw); Links & Logic (relation, lookup, rollup, formula, json, subform); Layout & UI (layout_row, layout_column, layout_page, layout_collapse, layout_accordion, layout_wizard, layout_fork, layout_spacer, layout_text).',
          'Key options properties you can pass inside `options` (any valid FieldOptions property is supported): choices (string[]), displayMode ("dropdown"|"radio"), choiceDisplayAs, choiceLayout ("vertical"|"horizontal"), choiceColors (Record<string,string>), choiceIcons (Record<string,string>), defaultChoice (string), defaultChoices (string[]), allowCreateOption (bool), directEdit (bool), statusStages ([{label,color,category:"todo"|"in_progress"|"done"|"blocked"}]), statusStrictFlow (bool), min, max, step, unit, defaultValue, showValue (bool), showNumberInput (bool), ratingShape, ratingEmoji, displayFormat ("plain"|"currency"|"percent"), currencySymbol, decimalPlaces, thousandsSeparator (bool), numberValidation, validationRules ([{id,op:"not_empty"|"eq"|"neq"|"gt"|"gte"|"lt"|"lte"|"between"|"not_between"|"contains"|"not_contains"|"starts_with"|"ends_with"|"regex"|"min_length"|"max_length"|"in_list"|"not_in_list",value,value2,caseSensitive,message}]), minLength, maxLength, maxWords, placeholder, booleanFormat ("switch"|"checkbox"|"radio"), booleanOnLabel, booleanOffLabel, booleanDefault ("on"|"off"), markdown (bool), unique (bool), autoIncrement (bool), usePreviousValue (bool), autoGenerate, autoGenLength, autocomplete (bool), prefix, suffix, recordPrefixSuffix (bool), targetLibraryId, displayField, onDelete ("SET NULL"|"CASCADE"|"RESTRICT"), openChildDirectly (bool), expression (formula), formulaRealtime (bool), lookupRelationKey, lookupTargetFieldKey, rollupLibraryId, rollupRelationKey, rollupTargetFieldKey, rollupAgg ("count"|"sum"|"avg"|"min"|"max"), subformLibraryId, subformColumns (string[]), subformRepeatable (bool), subformOnDelete, dateFormat, timeFormat, showSeconds (bool), minuteStep, defaultToNow (bool), enableRepeat (bool), minDate, maxDate, minTime, maxTime, enableCalculatorTile (bool), enableNumberPickerTile (bool), enableVoiceInput (bool), voiceMode, enableOcrTile (bool), enableColorTile (bool), enableContactPicker (bool), enableIconTile (bool), enableAiAssist (bool), enableSetEventTile (bool), enablePasteTile (bool), enableSpellcheckTile (bool), enableHelpTile (bool), enableCaseConvertTile (bool), enableClearTile (bool), helpExample, tilePosition, visibilityRule, valueRules, layoutColumns, defaultCollapsed (bool), spacerHeight, showDivider (bool), pageTitle, freeTextContent, freeTextTag, drawBgColor, drawHeight.',
          '4) Group: { "type": "create_group", "groupName": "<name>", "summary": "<short label>" }; OR { "type": "rename_group", "groupName": "<old name>", "newGroupName": "<new name>", "summary": "<short label>" }; OR { "type": "delete_group", "groupName": "<name>", "summary": "<short label>" }.',
          '5) Classic Automations / Macros: { "type": "create_automation", "name": "<name>", "description": "<optional>", "enabled": true, "scope": "global"|"library"|"field", "libraryId": "<exact id or empty for global>", "fieldKey": "<optional field key>", "trigger": "record_created"|"record_updated"|"record_deleted"|"field_changed"|"field_equals"|"status_reached"|"manual_macro"|"app_opened"|"scheduled_daily", "triggerValue": "<optional>", "dailyTime": "09:00", "conditions": [{ "fieldKey": "<key>", "op": "eq"|"neq"|"contains"|"not_contains"|"gt"|"gte"|"lt"|"lte"|"is_empty"|"is_not_empty"|"is_true"|"is_false", "value": "<val>" }], "actions": [{ "type": "set_field_value"|"create_record"|"duplicate_record"|"delete_record"|"favorite_record"|"unfavorite_record"|"show_notification"|"copy_text"|"run_macro", "targetLibraryId": "<optional>", "fieldKey": "<optional>", "valueMode": "set"|"append"|"increment"|"clear"|"today"|"now", "value": "<optional>", "message": "<optional>", "macroId": "<optional>" }], "summary": "<short label>" }; OR { "type": "update_automation", "automationId": "<exact id>", "automationName": "<current name>", "name": "<optional>", "description": "<optional>", "enabled": <optional bool>, "scope": "<optional>", "libraryId": "<optional>", "fieldKey": "<optional>", "trigger": "<optional>", "triggerValue": "<optional>", "dailyTime": "<optional>", "conditions": [...], "actions": [...], "summary": "<short label>" }; OR { "type": "toggle_automation", "automationId": "<exact id>", "automationName": "<name>", "enabled": <bool>, "summary": "<short label>" }; OR { "type": "run_automation", "automationId": "<exact id>", "automationName": "<name>", "summary": "<short label>" }; OR { "type": "delete_automation", "automationId": "<exact id>", "automationName": "<name>", "summary": "<short label>" }.',
          '6) Visual FlowKit Workflows (preferred for multi-step logic, branching, loops, string/int/date/list/json/boolean/convert methods, and global/library/field/opposite events): { "type": "create_workflow", "name": "<name>", "description": "<optional>", "folder": "<optional>", "tags": ["..."], "favorite": false, "triggerConfig": { "mode": "manual"|"auto", "enabled": true, "eventType": "<StartEventType>", "libraryId": "<optional exact id>", "libraryName": "<optional>", "fieldKey": "<optional>", "fieldLabel": "<optional>", "filterEnabled": false, "filterOp": "eq|neq|contains|gt|gte|lt|lte|is_empty|is_not_empty", "filterValue": "<optional>", "targetValue": "<optional screen/button/webhook/event>", "intervalValue": "<optional>", "intervalUnit": "minutes|hours|days", "timeOfDay": "09:00", "dayOfWeek": "Mon", "dayOfMonth": "1", "cooldownSeconds": "<optional>", "runOncePerRecord": false }, "blocks": [{ "type": "<FlowBlockType>", "label": "<short label>", "note": "<optional>", "config": { ... }, "branches": [{ "label": "True|False|...", "children": [...] }] }], "summary": "<short label>" }; OR { "type": "update_workflow", "workflowId": "<exact id>", "workflowName": "<name>", "name": "<optional>", "description": "<optional>", "folder": "<optional>", "tags": ["..."], "favorite": <optional bool>, "triggerConfig": { ... }, "blocks": [...], "summary": "<short label>" }; OR { "type": "toggle_workflow", "workflowId": "<exact id>", "workflowName": "<name>", "enabled": <bool>, "summary": "<short label>" }; OR { "type": "run_workflow", "workflowId": "<exact id>", "workflowName": "<name>", "dryRun": false, "summary": "<short label>" }; OR { "type": "delete_workflow", "workflowId": "<exact id>", "workflowName": "<name>", "summary": "<short label>" }.',
          'FlowKit StartEventType values by scope & opposite pairs: Library (record_created, record_duplicated, record_updated, record_deleted↔record_restored, record_opened↔record_closed, record_favorited↔record_unfavorited, bulk_import↔export_completed, library_created↔library_deleted, library_locked↔library_unlocked); Field (field_changed, field_filled↔field_cleared, field_equals↔field_not_equals, status_changed↔status_left, threshold_reached↔field_below_threshold, checkbox_checked↔checkbox_unchecked, date_field_reached↔date_overdue); App & UI (app_opened↔app_backgrounded, screen_viewed↔screen_left, button_clicked, form_submitted↔form_cancelled, search_performed↔search_cleared, filter_applied↔filter_cleared, file_uploaded↔file_removed); Global (online_reconnected↔gone_offline, user_signed_in↔user_signed_out, window_focused↔window_blurred, theme_changed, backup_created↔backup_restored, idle_timeout); Schedule (schedule_interval, schedule_daily, schedule_weekly, schedule_monthly, schedule_date_field); External (sync_completed↔sync_failed, chat_message↔chat_message_sent, comment_edited↔comment_deleted, webhook_received, custom_event).',
          'FlowKit FlowBlockType values: Actions (notification, show_message, open_screen, http_request, share, log_event, delay, confirm_dialog, copy_clipboard, emit_event, db_create_record, db_update_record, db_delete_record, db_find_records, call_workflow); Logic (if_else, choice_branch, repeat_loop, while_loop, for_each, try_catch, multi_condition, break_continue, return_value, stop_flow, compare); Data & Methods (user_input, set_variable, math_calc, advanced_math, format_text, string_ops, int_ops, list_append, list_ops, transform_json, json_ops, regex_extract, date_calc, map_lookup, boolean_ops); Tools (generate_id, timestamp, random_value, hash_encode, type_convert, validate_value, comment_note). Method blocks store result in config.saveAs and take config.op/config.input/config.value/config.arg/config.arg2. Variables use {{varName}} syntax.',
          'For numeric fields use numbers; for boolean/checkbox use true/false; for date use YYYY-MM-DD; for datetime use YYYY-MM-DDTHH:MM; for time use HH:MM; for month use YYYY-MM; for week use YYYY-Www; for year use YYYY; never invent libraryId, recordId, automationId, or workflowId; never put file/media payloads inside record create/update actions (though you may define media fields in create_library/update_library when requested).',
        ].join(' '),
        input: interactionInput,
        store: false,
      });

      const reply = (interaction.output_text || '').trim();
      if (!reply) {
        res.status(502).json({ error: 'The assistant returned an empty response. Please try again.' });
        return;
      }
      res.json({ reply });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Assistant request failed.';
      console.error('[/api/ai/assistant] error:', message);
      res.status(500).json({ error: `AI request failed: ${message.slice(0, 200)}` });
    }
  });

  // Image-to-Text / OCR via Gemini Vision (server-side)
  app.post('/api/ai/ocr', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({ error: 'OCR service is not configured on this server yet.' });
      return;
    }
    const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64.trim() : '';
    const mimeType = clampString(req.body?.mimeType, 60) || 'image/jpeg';
    const hint = clampString(req.body?.hint, 200);
    if (!imageBase64) {
      res.status(400).json({ error: 'No image data provided.' });
      return;
    }
    if (!/^image\/(png|jpeg|jpg|webp|gif|bmp)$/i.test(mimeType)) {
      res.status(400).json({ error: 'Unsupported image format for OCR.' });
      return;
    }
    const stripped = imageBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
    if (stripped.length > 6_000_000) {
      res.status(413).json({ error: 'Image is too large for OCR (max ~4 MB).' });
      return;
    }
    try {
      const prompt = hint
        ? `Extract all visible text from this image accurately, preserving line breaks where helpful. Focus hint: ${hint}. Return ONLY the extracted text with no preamble or markdown fences.`
        : 'Extract all visible text from this image accurately, preserving line breaks where helpful. Return ONLY the extracted text with no preamble or markdown fences.';
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input: [
          {
            type: 'image',
            mime_type: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
            data: stripped,
          },
          {
            type: 'text',
            text: prompt,
          },
        ],
        store: false,
      });
      const text = (interaction.output_text || '').trim();
      res.json({ text });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'OCR failed.';
      console.error('[/api/ai/ocr] error:', msg);
      res.status(502).json({ error: msg });
    }
  });

  // REST API / Webhook proxy for Workflow Automations (with basic SSRF guards)
  app.post('/api/automation/webhook', async (req: Request, res: Response) => {
    const rawUrl = clampString(req.body?.url, 2000);
    const method = (clampString(req.body?.method, 10) || 'GET').toUpperCase();
    const allowedMethods = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
    if (!allowedMethods.has(method)) {
      res.status(400).json({ error: `Unsupported HTTP method: ${method}` });
      return;
    }
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'Invalid webhook URL.' });
      return;
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      res.status(400).json({ error: 'Only http:// and https:// URLs are allowed.' });
      return;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.startsWith('169.254.') ||
      host.startsWith('10.') ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      res.status(400).json({ error: 'Private or local network URLs are blocked for safety.' });
      return;
    }

    const headers: Record<string, string> = {};
    if (req.body?.headers && typeof req.body.headers === 'object' && !Array.isArray(req.body.headers)) {
      for (const [k, v] of Object.entries(req.body.headers)) {
        const key = clampString(k, 80);
        if (!key || key.toLowerCase() === 'host') continue;
        headers[key] = clampString(String(v ?? ''), 1000);
      }
    }

    const init: RequestInit = {
      method,
      headers,
      signal: AbortSignal.timeout(12000),
    };
    if (method !== 'GET' && req.body?.body !== undefined && req.body?.body !== null && String(req.body.body).length > 0) {
      const bodyStr = typeof req.body.body === 'string' ? req.body.body : JSON.stringify(req.body.body);
      init.body = bodyStr.slice(0, 200_000);
      if (!Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) {
        headers['Content-Type'] = 'application/json';
      }
    }

    try {
      const upstream = await fetch(parsed.toString(), init);
      const rawText = await upstream.text();
      let data: unknown = rawText.slice(0, 50_000);
      try {
        data = JSON.parse(rawText);
      } catch {
        // leave as text
      }
      res.json({
        ok: upstream.ok,
        status: upstream.status,
        statusText: upstream.statusText,
        data,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'REST API request failed.';
      res.status(502).json({ ok: false, error: msg });
    }
  });

  // Unknown /api routes always return JSON (never fall through to index.html)
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Frontend serving: Vite middleware in development, static dist/ in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    // With HMR disabled in middleware mode, Vite's client still tries to open a
    // WebSocket to port 24678, which fails behind the HTTPS proxy. Omit only the
    // socket connect call while preserving createHotContext/updateStyle exports.
    app.get('/@vite/client', async (_req: Request, res: Response, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) return next();
        const patched = result.code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          '/* HMR disabled in middleware mode */'
        );
        res
          .status(200)
          .type('application/javascript')
          .setHeader('Cache-Control', 'no-store')
          .send(patched);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Fieldbase server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
