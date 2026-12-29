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
          'FieldDefSpec: { "label": "<Label>", "key": "<optional snake_case>", "type": "<FieldType>", "required": false, "readonly": false, "hiddenInForm": false, "width": "half"|"full", "section": "<section name>", "isTitle": false, "showInTable": true, "helpText": "<optional>", "choices": ["..."], "options": { ... } }.',
          'All supported FieldType values: Basic (text, textarea, integer, real, checkbox, password); Choice & Scale (select, radio, checkbox_group, multiselect, list, range, rating, status, color); Date & Time (date, time, datetime, duration, month, week); Contact & Location (email, tel, url, address, location, contact, barcode); Media & Files (file, camera, audio, video, signature, draw); Links & Logic (relation, lookup, rollup, formula, json, subform); Layout & UI (layout_row, layout_column, layout_page, layout_collapse, layout_spacer, layout_text).',
          'Key options properties you can pass inside `options`: choices (string[]), displayMode ("dropdown"|"radio"), choiceDisplayAs, choiceLayout ("vertical"|"horizontal"), choiceColors (Record<string,string>), choiceIcons (Record<string,string>), defaultChoice (string), defaultChoices (string[]), allowCreateOption (bool), directEdit (bool), statusStages ([{label,color,category:"todo"|"in_progress"|"done"|"blocked"}]), statusStrictFlow (bool), min, max, step, unit, defaultValue, showValue (bool), showNumberInput (bool), ratingShape, ratingEmoji, displayFormat ("plain"|"currency"|"percent"), currencySymbol, decimalPlaces, thousandsSeparator (bool), numberValidation, validationRules ([{id,op:"not_empty"|"eq"|"neq"|"gt"|"gte"|"lt"|"lte"|"between"|"not_between"|"contains"|"not_contains"|"starts_with"|"ends_with"|"regex"|"min_length"|"max_length"|"in_list"|"not_in_list",value,value2,caseSensitive,message}]), minLength, maxLength, maxWords, placeholder, booleanFormat ("switch"|"checkbox"|"radio"), booleanOnLabel, booleanOffLabel, booleanDefault ("on"|"off"), markdown (bool), unique (bool), autoGenerate, autoGenLength, prefix, suffix, targetLibraryId, displayField, onDelete ("SET NULL"|"CASCADE"|"RESTRICT"), expression (formula), formulaRealtime (bool), lookupRelationKey, lookupTargetFieldKey, rollupLibraryId, rollupRelationKey, rollupTargetFieldKey, rollupAgg ("count"|"sum"|"avg"|"min"|"max"), subformLibraryId, subformColumns (string[]), subformRepeatable (bool), subformOnDelete, dateFormat, timeFormat, showSeconds (bool), defaultToNow (bool), enableRepeat (bool), minDate, maxDate, minTime, maxTime, visibilityRule, valueRules, layoutColumns, defaultCollapsed (bool), spacerHeight, showDivider (bool), pageTitle, freeTextContent, freeTextTag, drawBgColor, drawHeight.',
          '4) Group: { "type": "create_group", "groupName": "<name>", "summary": "<short label>" }; OR { "type": "rename_group", "groupName": "<old name>", "newGroupName": "<new name>", "summary": "<short label>" }; OR { "type": "delete_group", "groupName": "<name>", "summary": "<short label>" }.',
          '5) Workflow Automations / Macros: { "type": "create_automation", "name": "<name>", "description": "<optional>", "enabled": true, "scope": "global"|"library"|"field", "libraryId": "<exact id or empty for global>", "fieldKey": "<optional field key>", "trigger": "record_created"|"record_updated"|"record_deleted"|"field_changed"|"field_equals"|"status_reached"|"manual_macro"|"app_opened"|"scheduled_daily", "triggerValue": "<optional>", "dailyTime": "09:00", "conditions": [{ "fieldKey": "<key>", "op": "eq"|"neq"|"contains"|"not_contains"|"gt"|"gte"|"lt"|"lte"|"is_empty"|"is_not_empty"|"is_true"|"is_false", "value": "<val>" }], "actions": [{ "type": "set_field_value"|"create_record"|"duplicate_record"|"delete_record"|"favorite_record"|"unfavorite_record"|"show_notification"|"copy_text"|"run_macro", "targetLibraryId": "<optional>", "fieldKey": "<optional>", "valueMode": "set"|"append"|"increment"|"clear"|"today"|"now", "value": "<optional>", "message": "<optional>", "macroId": "<optional>" }], "summary": "<short label>" }; OR { "type": "update_automation", "automationId": "<exact id>", "automationName": "<current name>", "name": "<optional>", "description": "<optional>", "enabled": <optional bool>, "scope": "<optional>", "libraryId": "<optional>", "fieldKey": "<optional>", "trigger": "<optional>", "triggerValue": "<optional>", "dailyTime": "<optional>", "conditions": [...], "actions": [...], "summary": "<short label>" }; OR { "type": "toggle_automation", "automationId": "<exact id>", "automationName": "<name>", "enabled": <bool>, "summary": "<short label>" }; OR { "type": "run_automation", "automationId": "<exact id>", "automationName": "<name>", "summary": "<short label>" }; OR { "type": "delete_automation", "automationId": "<exact id>", "automationName": "<name>", "summary": "<short label>" }.',
          'For numeric fields use numbers; for boolean/checkbox use true/false; for date use YYYY-MM-DD; never invent libraryId, recordId, or automationId; never put file/media payloads inside record create/update actions (though you may define media fields in create_library/update_library when requested).',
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
        watch: null,
      },
      appType: 'spa',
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
