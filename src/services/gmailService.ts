/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Client-side Gmail API sending helper using least-privilege `gmail.send` scope.
 * Uses the same in-memory Google access token managed by `googleDriveSync.ts`.
 */

import { getCachedDriveToken, signInForDriveSync } from './googleDriveSync';

export interface GmailSendParams {
  to: string;
  subject: string;
  htmlBody: string;
  textBody?: string;
  fromEmail?: string | null;
  cc?: string;
  bcc?: string;
  accessToken?: string | null;
}

export interface GmailSendResult {
  id: string;
  threadId?: string;
}

function encodeBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeMimeHeader(value: string): string {
  if (/^[\x20-\x7E]*$/.test(value)) return value;
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

export function buildRfc2822Message(params: GmailSendParams): string {
  const boundary = `fb_boundary_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const to = sanitizeHeaderValue(params.to);
  const subject = encodeMimeHeader(sanitizeHeaderValue(params.subject || '(No Subject)'));
  const headers: string[] = [
    `To: ${to}`,
    `Subject: ${subject}`,
    'MIME-Version: 1.0',
  ];
  if (params.fromEmail) {
    headers.push(`From: ${sanitizeHeaderValue(params.fromEmail)}`);
  }
  if (params.cc) {
    headers.push(`Cc: ${sanitizeHeaderValue(params.cc)}`);
  }
  if (params.bcc) {
    headers.push(`Bcc: ${sanitizeHeaderValue(params.bcc)}`);
  }

  const plainText =
    params.textBody ??
    params.htmlBody
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n\n')
      .replace(/<[^>]+>/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

  headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);

  const body = [
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 7bit',
    '',
    plainText,
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: 7bit',
    '',
    params.htmlBody,
    '',
    `--${boundary}--`,
  ].join('\r\n');

  return `${headers.join('\r\n')}\r\n\r\n${body}`;
}

export async function ensureGmailAccessToken(loginHint?: string | null): Promise<{
  accessToken: string;
  email: string | null;
}> {
  const existing = getCachedDriveToken();
  if (existing) {
    return { accessToken: existing, email: loginHint || null };
  }
  const signed = await signInForDriveSync({ loginHint });
  return { accessToken: signed.accessToken, email: signed.email };
}

export async function sendGmailMessage(params: GmailSendParams): Promise<GmailSendResult> {
  const token = params.accessToken || getCachedDriveToken();
  if (!token) {
    throw new Error('Please connect your Google account (Drive & Gmail) before sending emails.');
  }

  const raw = encodeBase64Url(buildRfc2822Message(params));
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  if (res.status === 401 || res.status === 403) {
    throw new Error(
      'Gmail permission expired or missing. Please reconnect Google Drive & Gmail to grant email sending access.'
    );
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gmail send failed (${res.status}): ${errText.slice(0, 180) || res.statusText}`);
  }
  const data = (await res.json()) as { id?: string; threadId?: string };
  return { id: data.id || '', threadId: data.threadId };
}
