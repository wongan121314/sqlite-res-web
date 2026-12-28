/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GoogleGenAI } from '@google/genai';

const MODEL_NAME = 'gemini-3.5-flash-lite';

interface VercelLikeRequest {
  method?: string;
  body?: unknown;
}

interface VercelLikeResponse {
  status: (code: number) => VercelLikeResponse;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

function clampString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function parseBody(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
}

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }

  const apiKey = (process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured in Vercel Environment Variables.',
    });
    return;
  }

  const body = parseBody(req.body);
  const question = clampString(body.question, 2500);
  if (!question) {
    res.status(400).json({ error: 'Please enter a question.' });
    return;
  }

  const workspaceContext = clampString(body.workspaceContext, 60000);
  const currentDateContext =
    clampString(body.currentDateContext, 240) ||
    `Today's date (UTC) is ${new Date().toISOString().slice(0, 10)}.`;
  const rawHistory = Array.isArray(body.history) ? body.history.slice(-10) : [];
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
    kind?: unknown;
    content?: unknown;
  }
  const rawAttachments: RawAtt[] = Array.isArray(body.attachments) ? body.attachments.slice(0, 3) : [];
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
    workspaceContext
      ? `WORKSPACE DATA SNAPSHOT:\n${workspaceContext}`
      : 'WORKSPACE DATA SNAPSHOT: No libraries or records provided.',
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
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      system_instruction: [
        'You are the built-in Fieldbase Workspace Assistant.',
        currentDateContext,
        'Help the user analyze, query, summarize, calculate, brainstorm formulas, analyze uploaded text/PDF files, review SHARED LIBRARY TEAM CHATS, manage charts, and create/edit/delete records, libraries, or sidebar groups.',
        'Ground every factual answer about the app (version, developer, features), libraries, shared chats, counts, totals, dates, or records strictly in the provided WORKSPACE DATA SNAPSHOT, CURRENT DATE & TIME, and attachments.',
        'If a detail is not present in the snapshot, say so clearly instead of guessing.',
        'Format your answers using clean Markdown (headings, bold labels, bullet lists, and Markdown tables when helpful).',
        'When asked about formulas for Fieldbase, recommend safe Fieldbase formula syntax using {field_key} or {Field Label} and functions like ROUND, SUM, AVG, MIN, MAX, IF, AND, OR, CONCAT, LOWER, UPPER, TRIM, SLICE, REPLACE, DATEDIFF, DATEADD, TODAY, NOW, FORMATDATE, COALESCE.',
        'When the user asks to create/edit records, create/update charts, or create/edit/delete libraries or groups, FIRST briefly summarize the proposed change(s) in Markdown and ask them to confirm below, THEN include ONE fenced code block tagged `fieldbase-action` containing JSON (use a JSON array when proposing multiple entries/changes so the user can Confirm All in one click). Never claim a change is already saved before user confirmation.',
        'Supported `fieldbase-action` schemas:',
        '1) Record: { "type": "create"|"update", "libraryId": "<exact id>", "libraryName": "<name>", "recordId": "<exact __id for update>", "recordLabel": "<title>", "summary": "<short label>", "fields": { "<exact field key>": <value> } }.',
        '2) Chart: { "type": "create_chart"|"update_chart", "chartId": "<exact chart id for update_chart>", "libraryId": "<exact library id>", "libraryName": "<name>", "title": "<chart title>", "chartType": "bar"|"line"|"area"|"pie"|"doughnut"|"polar"|"scatter"|"bubble"|"radar"|"heatmap"|"boxplot", "xFieldKey": "<exact field key>", "yFieldKey": "<numeric field key or empty>", "agg": "count"|"sum"|"avg"|"min"|"max", "palette": "fieldbase", "showValues": true, "onDashboard": true, "summary": "<short label>" }.',
        '3) Library: { "type": "create_library", "name": "<name>", "singularName": "<singular>", "group": "<group name>", "description": "<desc>", "fields": [{ "label": "<Label>", "type": "text"|"textarea"|"integer"|"real"|"date"|"checkbox"|"select"|"email"|"tel"|"url", "required": false, "choices": ["..."] }], "summary": "<short label>" }; OR { "type": "update_library", "libraryId": "<exact id>", "libraryName": "<current name>", "name": "<optional new name>", "singularName": "<optional>", "group": "<optional>", "description": "<optional>", "addFields": [{ "label": "<Label>", "type": "text", "choices": [] }], "summary": "<short label>" }; OR { "type": "delete_library", "libraryId": "<exact id>", "libraryName": "<name>", "summary": "<short label>" }.',
        '4) Group: { "type": "create_group", "groupName": "<name>", "summary": "<short label>" }; OR { "type": "rename_group", "groupName": "<old name>", "newGroupName": "<new name>", "summary": "<short label>" }; OR { "type": "delete_group", "groupName": "<name>", "summary": "<short label>" }.',
        'For numeric fields use numbers; for boolean/checkbox use true/false; for date use YYYY-MM-DD; never invent libraryId or recordId; never include file/media fields.',
      ].join(' '),
      input: interactionInput,
      store: false,
    });

    const reply = (interaction.output_text || '').trim();
    if (!reply) {
      res.status(502).json({ error: 'The assistant returned an empty response. Please try again.' });
      return;
    }
    res.status(200).json({ reply });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Assistant request failed.';
    console.error('[/api/ai/assistant] error:', message);
    res.status(500).json({ error: `AI request failed: ${message.slice(0, 200)}` });
  }
}
