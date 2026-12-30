/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { FieldDef, LibraryDef, RecordRow } from '../types/database';
import { escapeHtml, textToClickableHtml } from './pdfLinks';

export interface TemplateImageEntry {
  id: string;
  name: string;
  src: string; // blob: URL, data:image/*;base64, or https: URL
  width?: number;
  align?: 'left' | 'center' | 'right';
}

export interface CustomReportRenderContext {
  library: LibraryDef;
  fields: FieldDef[];
  rows: RecordRow[];
  reportTitle: string;
  reportSubtitle: string;
  accentColor: string;
  orientation: 'portrait' | 'landscape';
  pageSize?: string;
  scopeLabel: string;
  selectedCount: number;
  images: TemplateImageEntry[];
  getDisplayValue: (field: FieldDef, row: RecordRow) => string;
  getNumericValue: (field: FieldDef, row: RecordRow) => number | null;
  formatAgg: (field: FieldDef, value: number) => string;
}

const DISALLOWED_TAGS = new Set([
  'script',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'applet',
  'meta',
  'base',
  'link',
  'form',
  'input',
  'button',
  'select',
  'option',
  'textarea',
  'noscript',
  'template',
  'style',
  'svg',
  'math',
  'audio',
  'video',
  'source',
  'track',
]);

const URL_ATTRS = new Set(['href', 'src', 'xlink:href', 'action', 'formaction', 'poster', 'background']);

export function isSafeReportUrl(raw: string, allowImageData = false): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('#') || trimmed.startsWith('/') || trimmed.startsWith('./') || trimmed.startsWith('../')) {
    return true;
  }
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('http://') || lower.startsWith('https://') || lower.startsWith('mailto:') || lower.startsWith('tel:')) {
    return true;
  }
  if (lower.startsWith('blob:')) {
    return true;
  }
  if (
    allowImageData &&
    /^data:image\/(png|jpe?g|gif|webp|avif|bmp);base64,[a-z0-9+/=\s]+$/i.test(trimmed)
  ) {
    return true;
  }
  return false;
}

export function sanitizeReportCss(rawCss: string): string {
  if (!rawCss) return '';
  let css = rawCss
    // Prevent breaking out of <style> element
    .replace(/<\/?\s*style[^>]*>/gi, '')
    // Strip HTML comments
    .replace(/<!--|-->/g, '')
    // Strip dangerous at-rules that load external resources or scripts
    .replace(/@import\b[^;]*;?/gi, '')
    .replace(/@charset\b[^;]*;?/gi, '')
    .replace(/@namespace\b[^;]*;?/gi, '')
    // Strip legacy IE script execution / bindings
    .replace(/expression\s*\(/gi, 'invalid(')
    .replace(/behavior\s*:/gi, 'invalid:')
    .replace(/-moz-binding\s*:/gi, 'invalid:')
    // Block javascript/vbscript/data:text/html inside url(...)
    .replace(/url\s*\(\s*(['"]?)([\s\S]*?)\1\s*\)/gi, (_m, _q, inner: string) => {
      const candidate = inner.trim();
      if (isSafeReportUrl(candidate, true)) {
        const safe = candidate.replace(/["'()\\\n\r]/g, '');
        return `url("${safe}")`;
      }
      return 'none';
    });

  // Cap excessively long stylesheets defensively
  if (css.length > 60000) {
    css = css.slice(0, 60000);
  }
  return css;
}

export function sanitizeReportHtmlFragment(rawHtml: string): string {
  if (!rawHtml) return '';
  if (typeof DOMParser === 'undefined') {
    return escapeHtml(rawHtml);
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${rawHtml}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';

  const walk = (node: Node) => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.COMMENT_NODE) {
        child.remove();
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = child as Element;
      const tag = el.tagName.toLowerCase();
      if (DISALLOWED_TAGS.has(tag)) {
        el.remove();
        continue;
      }
      // Clean attributes
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const val = attr.value || '';
        if (name.startsWith('on') || name === 'srcdoc' || name === 'formaction' || name === 'srcset') {
          el.removeAttribute(attr.name);
          continue;
        }
        if (name === 'style') {
          const cleaned = sanitizeReportCss(val);
          if (cleaned.trim()) {
            el.setAttribute('style', cleaned);
          } else {
            el.removeAttribute('style');
          }
          continue;
        }
        if (URL_ATTRS.has(name)) {
          const allowImgData = tag === 'img' && name === 'src';
          if (!isSafeReportUrl(val, allowImgData)) {
            el.removeAttribute(attr.name);
          }
        }
      }
      // Ensure external anchor tags open safely
      if (tag === 'a' && el.hasAttribute('href')) {
        const href = el.getAttribute('href') || '';
        if (/^https?:\/\//i.test(href)) {
          el.setAttribute('target', '_blank');
          el.setAttribute('rel', 'noopener noreferrer');
        }
      }
      walk(el);
    }
  };

  walk(root);
  return root.innerHTML;
}

function buildImageTag(img: TemplateImageEntry | undefined): string {
  if (!img || !isSafeReportUrl(img.src, true)) return '';
  const widthStyle = img.width && Number.isFinite(img.width) ? `max-width:${Math.max(24, Math.min(1200, Math.round(img.width)))}px;` : 'max-width:220px;';
  return `<img src="${escapeHtml(img.src)}" alt="${escapeHtml(img.name)}" style="${widthStyle}height:auto;display:inline-block;object-fit:contain;" />`;
}

function findFieldByToken(fields: FieldDef[], token: string): FieldDef | undefined {
  const norm = token.trim().toLowerCase();
  if (!norm) return undefined;
  return (
    fields.find((f) => f.key.toLowerCase() === norm) ||
    fields.find((f) => f.label.toLowerCase() === norm)
  );
}

function computeAggregateValue(
  fn: 'sum' | 'avg' | 'min' | 'max' | 'count',
  field: FieldDef,
  ctx: CustomReportRenderContext
): string {
  if (fn === 'count') {
    const count = ctx.rows.filter((r) => ctx.getDisplayValue(field, r).trim() !== '').length;
    return String(count);
  }
  const nums = ctx.rows
    .map((r) => ctx.getNumericValue(field, r))
    .filter((n): n is number => n !== null && Number.isFinite(n));
  if (nums.length === 0) return '—';
  let result = 0;
  if (fn === 'sum') result = nums.reduce((a, b) => a + b, 0);
  else if (fn === 'avg') result = nums.reduce((a, b) => a + b, 0) / nums.length;
  else if (fn === 'min') result = Math.min(...nums);
  else if (fn === 'max') result = Math.max(...nums);
  return ctx.formatAgg(field, Number(result.toFixed(2)));
}

function replaceAtToken(rawExpr: string, ctx: CustomReportRenderContext, rowIndex?: number): string | null {
  const expr = rawExpr.trim();
  const lower = expr.toLowerCase();
  const now = new Date();

  if (lower === 'date') return escapeHtml(now.toLocaleDateString());
  if (lower === 'time') return escapeHtml(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  if (lower === 'datetime') return escapeHtml(now.toLocaleString());
  if (lower === 'year') return escapeHtml(String(now.getFullYear()));
  if (lower === 'libraryname') return escapeHtml(ctx.library.name);
  if (lower === 'librarydescription') return escapeHtml(ctx.library.description || '');
  if (lower === 'reporttitle') return escapeHtml(ctx.reportTitle || ctx.library.name);
  if (lower === 'reportsubtitle') return escapeHtml(ctx.reportSubtitle || '');
  if (lower === 'recordcount' || lower === 'count') return escapeHtml(String(ctx.rows.length));
  if (lower === 'selectedcount') return escapeHtml(String(ctx.selectedCount));
  if (lower === 'scope') return escapeHtml(ctx.scopeLabel);
  if (lower === 'rownumber' || lower === 'index') {
    return escapeHtml(rowIndex !== undefined ? String(rowIndex + 1) : '1');
  }
  if (lower === 'logo') {
    return buildImageTag(ctx.images[0]);
  }
  if (lower === 'images') {
    return ctx.images.map((img) => buildImageTag(img)).join(' ');
  }
  const imgMatch = /^image\s*:\s*(\d+)$/i.exec(expr);
  if (imgMatch) {
    const idx = Math.max(1, parseInt(imgMatch[1], 10)) - 1;
    return buildImageTag(ctx.images[idx]);
  }
  const aggMatch = /^(sum|avg|min|max|count)\s*:\s*(.+)$/i.exec(expr);
  if (aggMatch) {
    const fn = aggMatch[1].toLowerCase() as 'sum' | 'avg' | 'min' | 'max' | 'count';
    const fieldRef = aggMatch[2].trim();
    const field = findFieldByToken(ctx.fields, fieldRef);
    if (!field) return '—';
    return escapeHtml(computeAggregateValue(fn, field, ctx));
  }
  return null;
}

function replaceTokensForRow(
  templateFragment: string,
  ctx: CustomReportRenderContext,
  row: RecordRow | null,
  rowIndex?: number
): string {
  return templateFragment.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (match, rawToken: string) => {
    const token = rawToken.trim();
    if (token.startsWith('@')) {
      const resolved = replaceAtToken(token.slice(1), ctx, rowIndex);
      return resolved !== null ? resolved : escapeHtml(match);
    }
    if (!row) return '';
    if (token.toLowerCase() === 'id') return escapeHtml(row.__id);
    if (token.toLowerCase() === 'createdat') {
      const d = new Date(row.__createdAt);
      return escapeHtml(Number.isNaN(d.getTime()) ? row.__createdAt : d.toLocaleDateString());
    }
    if (token.toLowerCase() === 'updatedat') {
      const d = new Date(row.__updatedAt);
      return escapeHtml(Number.isNaN(d.getTime()) ? row.__updatedAt : d.toLocaleDateString());
    }
    const field = findFieldByToken(ctx.fields, token);
    if (!field) return '';
    const display = ctx.getDisplayValue(field, row);
    if (!display) return '';
    return textToClickableHtml(display, field.type);
  });
}

export function renderCustomReportBodyHtml(
  rawHtml: string,
  ctx: CustomReportRenderContext
): string {
  // Helper: replace href="{{token}}" with a safe plain URL when inside an anchor tag
  const resolvePlainHrefTokens = (fragment: string, row: RecordRow | null): string =>
    fragment.replace(/\bhref\s*=\s*(["'])\{\{\s*([^{}]+?)\s*\}\}\1/gi, (_m, q: string, rawTok: string) => {
      const tok = rawTok.trim();
      if (!row || tok.startsWith('@') || tok.startsWith('#') || tok.startsWith('/')) return `href=${q}${q}`;
      const field = findFieldByToken(ctx.fields, tok);
      if (!field) return `href=${q}${q}`;
      const val = ctx.getDisplayValue(field, row).trim();
      const candidate =
        field.type === 'email' && !val.toLowerCase().startsWith('mailto:')
          ? `mailto:${val}`
          : field.type === 'tel' && !val.toLowerCase().startsWith('tel:')
            ? `tel:${val}`
            : val && !/^[a-z]+:/i.test(val) && /^www\./i.test(val)
              ? `https://${val}`
              : val;
      return isSafeReportUrl(candidate, false) ? `href=${q}${escapeHtml(candidate)}${q}` : `href=${q}${q}`;
    });

  // First sanitize the template structure (keeping {{...}} tokens intact in text nodes and safe hrefs)
  const preCleaned = rawHtml.replace(/\bhref\s*=\s*(["'])\{\{\s*([^{}]+?)\s*\}\}\1/gi, (_m, q: string, tok: string) =>
    `data-fb-href-token=${q}${escapeHtml(tok.trim())}${q}`
  );
  const safeTemplate = sanitizeReportHtmlFragment(preCleaned).replace(
    /\bdata-fb-href-token\s*=\s*(["'])([\s\S]*?)\1/gi,
    (_m, q: string, tok: string) => `href=${q}{{${tok}}}${q}`
  );

  const loopRegex = /\{\{\s*#rows\s*\}\}([\s\S]*?)\{\{\s*\/rows\s*\}\}/gi;

  let rendered = '';
  if (loopRegex.test(safeTemplate)) {
    loopRegex.lastIndex = 0;
    rendered = safeTemplate.replace(loopRegex, (_full, inner: string) => {
      if (ctx.rows.length === 0) {
        return '<div class="fb-empty-rows">No records match the current filter.</div>';
      }
      return ctx.rows
        .map((row, idx) => replaceTokensForRow(resolvePlainHrefTokens(inner, row), ctx, row, idx))
        .join('');
    });
    // Replace remaining header/footer @tokens outside the loop
    rendered = replaceTokensForRow(
      resolvePlainHrefTokens(rendered, ctx.rows[0] || null),
      ctx,
      ctx.rows[0] || null,
      0
    );
  } else {
    // Check if the template references any column token (non-@ token)
    const hasColumnToken = /\{\{\s*(?!@|#|\/)([^{}]+?)\s*\}\}/.test(safeTemplate);
    if (hasColumnToken) {
      if (ctx.rows.length === 0) {
        rendered = '<div class="fb-empty-rows">No records match the current filter.</div>';
      } else {
        rendered = ctx.rows
          .map(
            (row, idx) =>
              `<div class="fb-custom-record-page" style="page-break-inside:avoid;">${replaceTokensForRow(resolvePlainHrefTokens(safeTemplate, row), ctx, row, idx)}</div>`
          )
          .join('');
      }
    } else {
      rendered = replaceTokensForRow(safeTemplate, ctx, null, 0);
    }
  }

  return sanitizeReportHtmlFragment(rendered);
}

export function buildCustomReportDocument(
  rawHtml: string,
  rawCss: string,
  ctx: CustomReportRenderContext
): string {
  const bodyHtml = renderCustomReportBodyHtml(rawHtml, ctx);
  const safeCss = sanitizeReportCss(rawCss);
  const safeTitle = escapeHtml(ctx.reportTitle || ctx.library.name);
  const safeAccent = /^#[0-9a-fA-F]{3,8}$/.test(ctx.accentColor) ? ctx.accentColor : '#1d5ce0';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: http: data: blob:; style-src 'unsafe-inline'; font-src data:;" />
<title>${safeTitle}</title>
<style>
  @page { size: ${ctx.pageSize || 'A4'} ${ctx.orientation}; margin: 12mm; }
  *, *::before, *::after { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #ffffff; color: #0f172a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.45; }
  body { padding: 24px; }
  a { color: ${safeAccent}; text-decoration: underline; }
  img { max-width: 100%; height: auto; }
  table { border-collapse: collapse; width: 100%; }
  .fb-empty-rows { padding: 24px; text-align: center; color: #64748b; border: 1px dashed #cbd5e1; border-radius: 8px; }
  .fb-custom-record-page + .fb-custom-record-page { margin-top: 24px; padding-top: 24px; border-top: 1px dashed #cbd5e1; }
  @media print {
    body { padding: 0; }
    a[href] { color: ${safeAccent}; text-decoration: underline; }
    .fb-custom-record-page + .fb-custom-record-page { page-break-before: always; border-top: none; margin-top: 0; padding-top: 0; }
  }
</style>
<style>${safeCss}</style>
</head>
<body>${bodyHtml}</body>
</html>`;
}

export function buildStarterCustomTemplate(
  library: LibraryDef,
  fields: FieldDef[]
): { html: string; css: string } {
  const cols = fields.filter((f) => f.type !== 'password').slice(0, 6);
  const firstNum = cols.find((f) => ['integer', 'real', 'range', 'rating', 'formula', 'rollup'].includes(f.type));
  const headers = cols.map((f) => `        <th>${escapeHtml(f.label)}</th>`).join('\n');
  const cells = cols.map((f) => `        <td>{{${f.key}}}</td>`).join('\n');

  const html = `<div class="report">
  <header class="report-header">
    <div class="brand">
      {{@logo}}
      <div>
        <div class="eyebrow">{{@libraryName}}</div>
        <h1>{{@reportTitle}}</h1>
        <p class="subtitle">{{@reportSubtitle}}</p>
      </div>
    </div>
    <div class="meta">
      <div><strong>Date:</strong> {{@Date}}</div>
      <div><strong>Time:</strong> {{@Time}}</div>
      <div><strong>Records:</strong> {{@recordCount}}</div>
      <div><strong>Scope:</strong> {{@scope}}</div>
    </div>
  </header>

  <table class="data-table">
    <thead>
      <tr>
        <th class="num">#</th>
${headers}
      </tr>
    </thead>
    <tbody>
      {{#rows}}
      <tr>
        <td class="num">{{@rowNumber}}</td>
${cells}
      </tr>
      {{/rows}}
    </tbody>
  </table>

  ${
    firstNum
      ? `<div class="summary-strip">
    <div class="summary-card">
      <div class="summary-label">Total ${escapeHtml(firstNum.label)}</div>
      <div class="summary-value">{{@sum:${firstNum.key}}}</div>
    </div>
    <div class="summary-card">
      <div class="summary-label">Average ${escapeHtml(firstNum.label)}</div>
      <div class="summary-value">{{@avg:${firstNum.key}}}</div>
    </div>
  </div>`
      : ''
  }

  <footer class="report-footer">
    <span>{{@libraryName}} · Generated {{@DateTime}}</span>
    <span>{{@recordCount}} records</span>
  </footer>
</div>`;

  const accent = library.color || '#1d5ce0';
  const css = `.report {
  max-width: 960px;
  margin: 0 auto;
  color: #0f172a;
}
.report-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 16px;
  padding-bottom: 14px;
  margin-bottom: 20px;
  border-bottom: 3px solid ${accent};
}
.brand {
  display: flex;
  align-items: center;
  gap: 14px;
}
.eyebrow {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: ${accent};
}
.report-header h1 {
  margin: 2px 0 4px;
  font-size: 24px;
  line-height: 1.2;
}
.subtitle {
  margin: 0;
  font-size: 12px;
  color: #475569;
}
.meta {
  font-size: 11px;
  color: #475569;
  text-align: right;
  line-height: 1.6;
}
.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}
.data-table th {
  background: ${accent};
  color: #ffffff;
  text-align: left;
  padding: 8px 10px;
  font-size: 10.5px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}
.data-table td {
  padding: 8px 10px;
  border-bottom: 1px solid #e2e8f0;
  vertical-align: top;
}
.data-table tbody tr:nth-child(even) {
  background: #f8fafc;
}
.data-table .num {
  width: 36px;
  color: #64748b;
  font-family: ui-monospace, monospace;
}
.summary-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 18px;
}
.summary-card {
  padding: 10px 14px;
  border: 1px solid #cbd5e1;
  border-top: 3px solid ${accent};
  border-radius: 6px;
  background: #f8fafc;
}
.summary-label {
  font-size: 10px;
  text-transform: uppercase;
  color: #64748b;
  font-weight: 600;
}
.summary-value {
  font-size: 18px;
  font-weight: 700;
  color: ${accent};
  margin-top: 2px;
}
.report-footer {
  margin-top: 24px;
  padding-top: 10px;
  border-top: 1px solid #e2e8f0;
  display: flex;
  justify-content: space-between;
  font-size: 10.5px;
  color: #64748b;
}`;

  return { html, css };
}
