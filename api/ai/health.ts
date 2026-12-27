/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

interface VercelLikeResponse {
  status: (code: number) => VercelLikeResponse;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

export default async function handler(_req: unknown, res: VercelLikeResponse) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');

  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY?.trim());
  const hasViteGeminiKey = Boolean(process.env.VITE_GEMINI_API_KEY?.trim());

  res.status(200).json({
    ok: true,
    runtime: 'vercel-serverless',
    aiConfigured: hasGeminiKey || hasViteGeminiKey,
    hasGeminiKey,
    hasViteGeminiKey,
  });
}
