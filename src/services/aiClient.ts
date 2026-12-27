/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GoogleGenAI } from '@google/genai';

const MODEL_NAME = 'gemini-3.5-flash-lite';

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
    if (resp.ok && contentType.includes('application/json')) {
      const data = (await resp.json().catch(() => null)) as { text?: string; error?: string } | null;
      if (data?.text) return data.text;
      if (data?.error) throw new Error(data.error);
    }

    if ([404, 405, 502, 503].includes(resp.status)) {
      const ai = getClientAi();
      if (ai) {
        return await runClientFieldAssist(ai, payload);
      }
      throw new Error(
        'AI backend server is not running on this static URL (HTTP 405). To use AI features in static deployment mode, configure VITE_GEMINI_API_KEY or run the Node.js server.'
      );
    }

    const text = await resp.text().catch(() => '');
    throw new Error(`Server returned HTTP ${resp.status}${text ? `: ${text.slice(0, 100)}` : ''}`);
  } catch (err) {
    const ai = getClientAi();
    if (ai) {
      return await runClientFieldAssist(ai, payload);
    }
    if (err instanceof Error && err.message.includes('AI backend server')) {
      throw err;
    }
    throw new Error(
      'Could not reach AI backend (HTTP 405 / static mode). Please run using the development server or configure an API key.'
    );
  }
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
    if (resp.ok && contentType.includes('application/json')) {
      const data = (await resp.json().catch(() => null)) as { reply?: string; error?: string } | null;
      if (data?.reply) return data.reply;
      if (data?.error) throw new Error(data.error);
    }

    if ([404, 405, 502, 503].includes(resp.status)) {
      const ai = getClientAi();
      if (ai) {
        return await runClientAssistant(ai, payload);
      }
      throw new Error(
        'AI backend server is not running on this static URL (HTTP 405). To use AI assistant in static deployment mode, configure VITE_GEMINI_API_KEY or run the Node.js server.'
      );
    }

    const text = await resp.text().catch(() => '');
    throw new Error(`Server returned HTTP ${resp.status}${text ? `: ${text.slice(0, 100)}` : ''}`);
  } catch (err) {
    const ai = getClientAi();
    if (ai) {
      return await runClientAssistant(ai, payload);
    }
    if (err instanceof Error && err.message.includes('AI backend server')) {
      throw err;
    }
    throw new Error(
      'Could not reach AI assistant (HTTP 405 / static deployment mode). Please run using the development server or configure an API key.'
    );
  }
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
      'Help the user analyze, query, summarize, calculate, brainstorm formulas, and understand their database libraries and records.',
      'Ground every factual answer about their libraries, counts, totals, dates, or specific records strictly in the provided WORKSPACE DATA SNAPSHOT.',
      'If a detail is not present in the snapshot, say so clearly instead of guessing.',
      'Use clear, well-structured plain text with short headings or bullet points when helpful.',
      'When asked about formulas for Fieldbase, recommend safe Fieldbase formula syntax using {field_key} or {Field Label} and functions like ROUND, SUM, AVG, MIN, MAX, IF, AND, OR, CONCAT, LOWER, UPPER, TRIM, SLICE, REPLACE, DATEDIFF, DATEADD, TODAY, NOW, FORMATDATE, COALESCE.',
    ].join(' '),
    input: promptSections.join('\n\n---\n\n'),
    store: false,
  });

  const reply = (interaction.output_text || '').trim();
  if (!reply) throw new Error('Assistant returned empty response.');
  return reply;
}
