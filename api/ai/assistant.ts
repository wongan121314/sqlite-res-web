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

  const promptSections = [
    workspaceContext
      ? `WORKSPACE DATA SNAPSHOT:\n${workspaceContext}`
      : 'WORKSPACE DATA SNAPSHOT: No libraries or records provided.',
    formattedHistory ? `RECENT CONVERSATION:\n${formattedHistory}` : '',
    `USER QUESTION:\n${question}`,
  ].filter(Boolean);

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
        'Help the user analyze, query, summarize, calculate, brainstorm formulas, and create or edit entries in their database libraries.',
        'Ground every factual answer about their libraries, counts, totals, dates, or specific records strictly in the provided WORKSPACE DATA SNAPSHOT.',
        'If a detail is not present in the snapshot (for example, if records were truncated or a library is empty), say so clearly instead of guessing.',
        'Format your answers using clean Markdown (headings, bold labels, bullet lists, and Markdown tables when helpful).',
        'When asked about formulas for Fieldbase, recommend safe Fieldbase formula syntax using {field_key} or {Field Label} and functions like ROUND, SUM, AVG, MIN, MAX, IF, AND, OR, CONCAT, LOWER, UPPER, TRIM, SLICE, REPLACE, DATEDIFF, DATEADD, TODAY, NOW, FORMATDATE, COALESCE.',
        'When the user asks you to create/add new record(s) or edit/update existing record(s), first briefly summarize the proposed change(s) in Markdown and ask them to confirm below, then include a fenced code block tagged `fieldbase-action` containing JSON (either a single object or an array of objects).',
        'Each action object MUST use exact IDs and field keys from WORKSPACE DATA SNAPSHOT: { "type": "create" | "update", "libraryId": "<exact library id>", "libraryName": "<library name>", "recordId": "<exact __id when type is update>", "recordLabel": "<human title when updating>", "summary": "<short action label>", "fields": { "<exact field key>": <value> } }.',
        'For numeric fields use numbers; for boolean/checkbox use true/false; for date use YYYY-MM-DD; do not invent libraryId or recordId; never include file/media fields; never claim a record is already saved before confirmation.',
      ].join(' '),
      input: promptSections.join('\n\n---\n\n'),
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
