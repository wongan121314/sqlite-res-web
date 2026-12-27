/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { CellValue, FieldDef, isSafeHttpUrl } from '../types/database';

function isSafeMailtoOrTel(href: string): boolean {
  const lower = href.trim().toLowerCase();
  return lower.startsWith('mailto:') || lower.startsWith('tel:');
}

export function normalizeExternalUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (isSafeHttpUrl(trimmed) || isSafeMailtoOrTel(trimmed)) {
    return trimmed;
  }
  // Support bare domains like www.example.com or example.com/path
  if (/^www\.[^\s]+\.[^\s]+/i.test(trimmed)) {
    const candidate = `https://${trimmed}`;
    return isSafeHttpUrl(candidate) ? candidate : null;
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/[^\s]*)?$/i.test(trimmed) && !trimmed.includes(' ')) {
    const candidate = `https://${trimmed}`;
    return isSafeHttpUrl(candidate) ? candidate : null;
  }
  return null;
}

const LINK_TOKEN_RE =
  /(\[[^\]]+\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+|tel:[^\s)]+)\)|https?:\/\/[^\s<>"')]+|\bwww\.[^\s<>"')]+|\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b)/gi;

/**
 * Renders text with clickable <a> tags so exported PDFs keep real hyperlinks.
 * Safe against XSS: never uses dangerouslySetInnerHTML.
 */
export function renderTextWithClickableLinks(text: string): React.ReactNode {
  if (!text) return null;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  const re = new RegExp(LINK_TOKEN_RE.source, 'gi');
  let keyIdx = 0;

  while ((match = re.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const full = match[0];

    // Markdown link: [label](url)
    const mdMatch = full.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (mdMatch) {
      const label = mdMatch[1];
      const target = normalizeExternalUrl(mdMatch[2]);
      if (target) {
        parts.push(
          <a
            key={`lnk-${keyIdx++}`}
            href={target}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: '#1d5ce0', textDecoration: 'underline', wordBreak: 'break-word' }}
          >
            {label}
          </a>
        );
      } else {
        parts.push(full);
      }
    } else if (/^https?:\/\//i.test(full) || /^www\./i.test(full)) {
      // Strip trailing sentence punctuation
      const cleaned = full.replace(/[.,;:!?]+$/, '');
      const trailing = full.slice(cleaned.length);
      const target = normalizeExternalUrl(cleaned);
      if (target) {
        parts.push(
          <a
            key={`lnk-${keyIdx++}`}
            href={target}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: '#1d5ce0', textDecoration: 'underline', wordBreak: 'break-all' }}
          >
            {cleaned}
          </a>
        );
        if (trailing) parts.push(trailing);
      } else {
        parts.push(full);
      }
    } else if (full.includes('@')) {
      parts.push(
        <a
          key={`lnk-${keyIdx++}`}
          href={`mailto:${full}`}
          style={{ color: '#1d5ce0', textDecoration: 'underline', wordBreak: 'break-all' }}
        >
          {full}
        </a>
      );
    } else {
      parts.push(full);
    }

    lastIndex = match.index + full.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts.length === 1 ? parts[0] : parts;
}

/**
 * Renders a single field value cleanly for PDF / Print with clickable links
 * for URL, email, phone, and any embedded links inside text/notes fields.
 */
export function renderFieldValueForPdf(field: FieldDef, raw: CellValue | undefined): React.ReactNode {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'object') return null;
  const str = String(raw);

  if (field.type === 'url') {
    const href = normalizeExternalUrl(str);
    if (href) {
      return (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: '#1d5ce0', textDecoration: 'underline', wordBreak: 'break-all' }}
        >
          {str}
        </a>
      );
    }
    return str;
  }

  if (field.type === 'email') {
    return (
      <a
        href={`mailto:${str.trim()}`}
        style={{ color: '#1d5ce0', textDecoration: 'underline', wordBreak: 'break-all' }}
      >
        {str}
      </a>
    );
  }

  if (field.type === 'tel') {
    const telHref = `tel:${str.replace(/[^\d+]/g, '')}`;
    return (
      <a
        href={telHref}
        style={{ color: '#1d5ce0', textDecoration: 'underline' }}
      >
        {str}
      </a>
    );
  }

  return renderTextWithClickableLinks(str);
}

/**
 * Escapes HTML special chars for safe self-contained HTML report exports.
 */
export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Converts plain text into safe HTML with clickable <a> links.
 */
export function textToClickableHtml(raw: string, fieldType?: FieldDef['type']): string {
  const str = String(raw ?? '');
  if (!str) return '';
  if (fieldType === 'url') {
    const href = normalizeExternalUrl(str);
    if (href) {
      return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" style="color:#1d5ce0;text-decoration:underline;word-break:break-all;">${escapeHtml(str)}</a>`;
    }
  }
  if (fieldType === 'email') {
    return `<a href="mailto:${escapeHtml(str.trim())}" style="color:#1d5ce0;text-decoration:underline;word-break:break-all;">${escapeHtml(str)}</a>`;
  }
  if (fieldType === 'tel') {
    const cleaned = str.replace(/[^\d+]/g, '');
    return `<a href="tel:${escapeHtml(cleaned)}" style="color:#1d5ce0;text-decoration:underline;">${escapeHtml(str)}</a>`;
  }

  const re = new RegExp(LINK_TOKEN_RE.source, 'gi');
  let out = '';
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(str)) !== null) {
    if (match.index > lastIndex) {
      out += escapeHtml(str.slice(lastIndex, match.index));
    }
    const full = match[0];
    const mdMatch = full.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (mdMatch) {
      const target = normalizeExternalUrl(mdMatch[2]);
      if (target) {
        out += `<a href="${escapeHtml(target)}" target="_blank" rel="noopener noreferrer" style="color:#1d5ce0;text-decoration:underline;">${escapeHtml(mdMatch[1])}</a>`;
      } else {
        out += escapeHtml(full);
      }
    } else if (/^https?:\/\//i.test(full) || /^www\./i.test(full)) {
      const cleaned = full.replace(/[.,;:!?]+$/, '');
      const trailing = full.slice(cleaned.length);
      const target = normalizeExternalUrl(cleaned);
      if (target) {
        out += `<a href="${escapeHtml(target)}" target="_blank" rel="noopener noreferrer" style="color:#1d5ce0;text-decoration:underline;word-break:break-all;">${escapeHtml(cleaned)}</a>${escapeHtml(trailing)}`;
      } else {
        out += escapeHtml(full);
      }
    } else if (full.includes('@')) {
      out += `<a href="mailto:${escapeHtml(full)}" style="color:#1d5ce0;text-decoration:underline;">${escapeHtml(full)}</a>`;
    } else {
      out += escapeHtml(full);
    }
    lastIndex = match.index + full.length;
  }
  if (lastIndex < str.length) {
    out += escapeHtml(str.slice(lastIndex));
  }
  return out.replace(/\n/g, '<br/>');
}
