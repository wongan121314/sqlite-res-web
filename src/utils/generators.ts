/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { FieldOptions } from '../types/database';

function secureRandomInt(max: number): number {
  if (max <= 0) return 0;
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] % max;
  }
  return Math.floor(Math.random() * max);
}

export function generateRandomChars(opts?: {
  minLen?: number;
  maxLen?: number;
  includeUpper?: boolean;
  includeLower?: boolean;
  includeDigits?: boolean;
  includeSymbols?: boolean;
}): string {
  const minL = Math.max(1, Math.min(128, Math.floor(opts?.minLen ?? 12)));
  const maxL = Math.max(minL, Math.min(128, Math.floor(opts?.maxLen ?? minL)));
  const length = minL === maxL ? minL : minL + secureRandomInt(maxL - minL + 1);

  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*-_=+?';

  let charset = '';
  const required: string[] = [];

  if (opts?.includeUpper !== false) {
    charset += upper;
    required.push(upper[secureRandomInt(upper.length)]);
  }
  if (opts?.includeLower !== false) {
    charset += lower;
    required.push(lower[secureRandomInt(lower.length)]);
  }
  if (opts?.includeDigits !== false) {
    charset += digits;
    required.push(digits[secureRandomInt(digits.length)]);
  }
  if (opts?.includeSymbols) {
    charset += symbols;
    required.push(symbols[secureRandomInt(symbols.length)]);
  }

  if (!charset) {
    charset = upper + lower + digits;
  }

  const chars: string[] = [];
  for (const r of required) {
    if (chars.length < length) chars.push(r);
  }
  while (chars.length < length) {
    chars.push(charset[secureRandomInt(charset.length)]);
  }

  // Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = secureRandomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

export function generateRandomNumberValue(opts?: {
  min?: number;
  max?: number;
  digits?: number;
}): number {
  if (typeof opts?.min === 'number' && typeof opts?.max === 'number' && opts.max >= opts.min) {
    const minI = Math.floor(opts.min);
    const maxI = Math.floor(opts.max);
    return minI + secureRandomInt(maxI - minI + 1);
  }
  const len = Math.max(1, Math.min(12, Math.floor(opts?.digits ?? 6)));
  const minVal = len === 1 ? 0 : Math.pow(10, len - 1);
  const maxVal = Math.pow(10, len) - 1;
  return minVal + secureRandomInt(maxVal - minVal + 1);
}

export function generateValueFromFieldOptions(options?: FieldOptions, fieldType?: string): string {
  const mode = options?.autoGenerate || (fieldType === 'password' ? 'random_password' : 'random_string');
  const minLen = options?.autoGenMinLength ?? options?.autoGenLength ?? (fieldType === 'password' ? 12 : 8);
  const maxLen = options?.autoGenMaxLength ?? minLen;

  if (mode === 'random_number') {
    return String(
      generateRandomNumberValue({
        min: options?.autoGenMinNum,
        max: options?.autoGenMaxNum,
        digits: options?.autoGenLength ?? 6,
      })
    );
  }
  if (mode === 'uuid') {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `id-${Date.now().toString(36)}-${generateRandomChars({ minLen: 8, maxLen: 8, includeSymbols: false })}`;
  }
  if (mode === 'random_password') {
    return generateRandomChars({
      minLen: Math.max(8, minLen),
      maxLen: Math.max(8, maxLen),
      includeUpper: options?.autoGenIncludeUpper ?? true,
      includeLower: options?.autoGenIncludeLower ?? true,
      includeDigits: options?.autoGenIncludeDigits ?? true,
      includeSymbols: options?.autoGenIncludeSymbols ?? true,
    });
  }
  return generateRandomChars({
    minLen,
    maxLen,
    includeUpper: options?.autoGenIncludeUpper ?? true,
    includeLower: options?.autoGenIncludeLower ?? true,
    includeDigits: options?.autoGenIncludeDigits ?? true,
    includeSymbols: options?.autoGenIncludeSymbols ?? false,
  });
}

export async function sha256Hex(value: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(value);
    const hash = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Simple fallback for non-secure test contexts
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
