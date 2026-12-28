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
  const fieldLabel = clampString(body.fieldLabel, 120) || 'Field';
  const fieldType = clampString(body.fieldType, 40) || 'text';
  const currentValue = clampString(body.currentValue, 4000);
  const fieldContext = clampString(body.fieldContext, 2500);
  const action = clampString(body.action, 40) || 'generate';
  const customPrompt = clampString(body.customPrompt, 600);
  const currentDateContext =
    clampString(body.currentDateContext, 240) ||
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
    res.status(200).json({ text });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to generate suggestion.';
    console.error('[/api/ai/field-assist] error:', message);
    res.status(500).json({ error: `AI request failed: ${message.slice(0, 200)}` });
  }
}
