/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GoogleGenAI } from '@google/genai';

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
}): Promise<string> {
  let serverFallbackReason: string | null = null;
  try {
    const resp = await fetch('/api/ai/field-assist', {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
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
    return await runClientFieldAssist(ai, payload);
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
  }
): Promise<string> {
  const { fieldLabel, fieldType, currentValue, fieldContext, action, customPrompt } = payload;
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
    `Field: ${fieldLabel} (type: ${fieldType})`,
    currentValue ? `Current value:\n${currentValue}` : 'Current value: (empty)',
    fieldContext ? `Other fields in this record:\n${fieldContext}` : '',
  ].filter(Boolean);

  const interaction = await ai.interactions.create({
    model: MODEL_NAME,
    system_instruction:
      'You are an inline writing helper inside a structured database workspace. Produce concise, accurate text that can be pasted directly into a form field. Never include markdown code fences unless requested, and never add conversational explanations.',
    input: promptParts.join('\n\n'),
    store: false,
  });

  const text = (interaction.output_text || '').trim();
  if (!text) throw new Error('Model returned empty response.');
  return text;
}

export async function requestAssistant(payload: {
  question: string;
  history: Array<{ role: string; content: string }>;
  workspaceContext: string;
}): Promise<string> {
  let serverFallbackReason: string | null = null;
  try {
    const resp = await fetch('/api/ai/assistant', {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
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
    return await runClientAssistant(ai, payload);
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
  }
): Promise<string> {
  const { question, history, workspaceContext } = payload;
  const formattedHistory = history
    .map((item) => {
      const role = item.role === 'assistant' ? 'Assistant' : 'User';
      return `${role}: ${item.content}`;
    })
    .join('\n\n');

  const promptSections = [
    workspaceContext ? `WORKSPACE DATA SNAPSHOT:\n${workspaceContext}` : 'WORKSPACE DATA SNAPSHOT: No libraries or records provided.',
    formattedHistory ? `RECENT CONVERSATION:\n${formattedHistory}` : '',
    `USER QUESTION:\n${question}`,
  ].filter(Boolean);

  const interaction = await ai.interactions.create({
    model: MODEL_NAME,
    system_instruction: [
      'You are the built-in Fieldbase Workspace Assistant.',
      'Help the user analyze, query, summarize, calculate, brainstorm formulas, and create or edit entries in their database libraries.',
      'Ground every factual answer about their libraries, counts, totals, dates, or specific records strictly in the provided WORKSPACE DATA SNAPSHOT.',
      'If a detail is not present in the snapshot, say so clearly instead of guessing.',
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
  if (!reply) throw new Error('Assistant returned empty response.');
  return reply;
}
