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
  app.use(express.json({ limit: '2mb' }));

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

    try {
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        system_instruction:
          'You are an inline writing helper inside a structured database workspace. Produce concise, accurate text that can be pasted directly into a form field. Never include markdown code fences unless requested, and never add conversational explanations.',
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

    const promptSections = [
      workspaceContext ? `WORKSPACE DATA SNAPSHOT:\n${workspaceContext}` : 'WORKSPACE DATA SNAPSHOT: No libraries or records provided.',
      formattedHistory ? `RECENT CONVERSATION:\n${formattedHistory}` : '',
      `USER QUESTION:\n${question}`,
    ].filter(Boolean);

    try {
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
