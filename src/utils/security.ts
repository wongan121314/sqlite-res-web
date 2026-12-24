/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type React from 'react';

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generateSaltHex(length = 16): string {
  const arr = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < length; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  return bytesToHex(arr);
}

/**
 * Hashes a library password using SHA-256 + per-library salt via Web Crypto.
 * Format stored: "sha256$<salt>$<hexDigest>"
 */
export async function hashLibraryPassword(password: string, existingSalt?: string): Promise<string> {
  const salt = existingSalt || generateSaltHex(16);
  const data = new TextEncoder().encode(`${salt}:${password}`);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', data);
    return `sha256$${salt}$${bytesToHex(new Uint8Array(digest))}`;
  }
  // Deterministic fallback only if SubtleCrypto is unavailable (non-HTTPS localhost)
  let h = 2166136261;
  const s = `${salt}:${password}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv1a$${salt}$${(h >>> 0).toString(16).padStart(8, '0')}`;
}

export async function verifyLibraryPassword(password: string, storedHash: string): Promise<boolean> {
  if (!storedHash) return true;
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const [algo, salt] = parts;
  if (algo === 'sha256' && typeof crypto !== 'undefined' && crypto.subtle) {
    const candidate = await hashLibraryPassword(password, salt);
    return candidate === storedHash;
  }
  if (algo === 'fnv1a') {
    let h = 2166136261;
    const s = `${salt}:${password}`;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return `fnv1a$${salt}$${(h >>> 0).toString(16).padStart(8, '0')}` === storedHash;
  }
  return false;
}

const ALLOWED_CSS_PROPS = new Set([
  'color',
  'backgroundColor',
  'background',
  'borderColor',
  'borderWidth',
  'borderStyle',
  'borderRadius',
  'fontSize',
  'fontWeight',
  'fontStyle',
  'fontFamily',
  'letterSpacing',
  'lineHeight',
  'textAlign',
  'textTransform',
  'padding',
  'paddingLeft',
  'paddingRight',
  'paddingTop',
  'paddingBottom',
  'opacity',
]);

function kebabToCamel(prop: string): string {
  return prop.trim().toLowerCase().replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
}

/**
 * Safely parses user-authored CSS declarations (e.g. "color: #1d5ce0; font-weight: 700;")
 * into a restricted React CSSProperties object — blocks url(), expression(), position, z-index, etc.
 */
export function parseSafeInlineCss(raw?: string): React.CSSProperties | undefined {
  if (!raw || !raw.trim()) return undefined;
  const out: Record<string, string> = {};
  raw.split(';').forEach((decl) => {
    const idx = decl.indexOf(':');
    if (idx <= 0) return;
    const prop = kebabToCamel(decl.slice(0, idx));
    const val = decl.slice(idx + 1).trim();
    if (!ALLOWED_CSS_PROPS.has(prop) || !val) return;
    if (/url\s*\(|expression\s*\(|javascript:|@import|behavior/i.test(val)) return;
    out[prop] = val;
  });
  return Object.keys(out).length > 0 ? (out as React.CSSProperties) : undefined;
}

export function generateRandomValue(
  mode: 'random_number' | 'random_string' | 'uuid',
  length = 8
): string {
  const safeLen = Math.max(3, Math.min(32, Math.floor(length || 8)));
  if (mode === 'uuid') {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `id-${Date.now().toString(36)}-${generateSaltHex(6)}`;
  }
  if (mode === 'random_number') {
    const arr = new Uint8Array(safeLen);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(arr);
    } else {
      for (let i = 0; i < safeLen; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    let digits = '';
    for (let i = 0; i < safeLen; i++) {
      const d = arr[i] % 10;
      digits += i === 0 && d === 0 ? '1' : String(d);
    }
    return digits;
  }
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const arr = new Uint8Array(safeLen);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < safeLen; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  let res = '';
  for (let i = 0; i < safeLen; i++) {
    res += alphabet[arr[i] % alphabet.length];
  }
  return res;
}
