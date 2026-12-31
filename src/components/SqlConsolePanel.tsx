/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Columns3,
  Copy,
  Database,
  Download,
  FileSpreadsheet,
  History,
  Loader2,
  Play,
  Printer,
  Share2,
  Sparkles,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { LibraryDef, RecordRow, isLayoutFieldType } from '../types/database';
import { requestFieldAssist } from '../services/aiClient';
import { ExcelWorkspaceView } from './ExcelWorkspaceView';
import type { ActivityEntry } from './WorkspaceSettings';

interface SqlResultSet {
  id: string;
  query: string;
  title: string;
  columns: string[];
  rows: Array<Record<string, string>>;
  message?: string;
  error?: string;
  durationMs: number;
}

interface SqlSuggestion {
  id: string;
  kind: 'command' | 'table' | 'column' | 'keyword';
  label: string;
  insertText: string;
  detail: string;
}

interface SqlConsolePanelProps {
  libraries: LibraryDef[];
  records: Record<string, RecordRow[]>;
  activity: ActivityEntry[];
  onLogActivity: (kind: ActivityEntry['kind'], summary: string) => void;
}

const HISTORY_KEY = 'fb_v2_sql_history';

const SQL_KEYWORDS: Array<{ word: string; detail: string }> = [
  { word: 'SELECT', detail: 'Select columns from a library' },
  { word: 'SELECT DISTINCT', detail: 'Select unique rows' },
  { word: 'FROM', detail: 'Specify source library/table' },
  { word: 'WHERE', detail: 'Filter matching rows' },
  { word: 'AND', detail: 'Combine conditions (all true)' },
  { word: 'OR', detail: 'Combine conditions (any true)' },
  { word: 'NOT', detail: 'Negate condition' },
  { word: 'LIKE', detail: 'Pattern match (% wildcard)' },
  { word: 'NOT LIKE', detail: 'Exclude pattern match' },
  { word: 'IS NULL', detail: 'Check empty field' },
  { word: 'IS NOT NULL', detail: 'Check non-empty field' },
  { word: 'ORDER BY', detail: 'Sort result rows' },
  { word: 'ASC', detail: 'Sort ascending' },
  { word: 'DESC', detail: 'Sort descending' },
  { word: 'LIMIT', detail: 'Limit number of rows' },
  { word: 'AS', detail: 'Alias column name' },
  { word: 'COUNT(*)', detail: 'Count matching rows' },
  { word: 'SHOW TABLES', detail: 'List all libraries & row counts' },
  { word: 'DESCRIBE', detail: 'Inspect table columns' },
  { word: 'GROUP BY', detail: 'Group rows (export SQL)' },
  { word: 'JOIN', detail: 'Join tables (export SQL)' },
  { word: 'SUM(', detail: 'Sum numeric values' },
  { word: 'AVG(', detail: 'Average numeric values' },
  { word: 'MIN(', detail: 'Minimum value' },
  { word: 'MAX(', detail: 'Maximum value' },
];

function normalizeTableToken(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function toSqlIdentifier(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'table';
}

function findLibraryByToken(token: string, libraries: LibraryDef[]): LibraryDef | undefined {
  const clean = token.replace(/^["'`]|["'`]$/g, '').trim();
  const norm = normalizeTableToken(clean);
  const lower = clean.toLowerCase();
  return libraries.find((l) => {
    const lNorm = normalizeTableToken(l.name);
    const lSingular = normalizeTableToken(l.singularName || '');
    return (
      l.id.toLowerCase() === lower ||
      l.name.toLowerCase() === lower ||
      lNorm === norm ||
      toSqlIdentifier(l.name) === lower ||
      (lSingular && lSingular === norm)
    );
  });
}

function formatCellValue(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    if ('__media__' in (v as Record<string, unknown>)) {
      const name = (v as { name?: string }).name;
      return name ? `[media: ${name}]` : '[media]';
    }
    try {
      return JSON.stringify(v);
    } catch {
      return '[object]';
    }
  }
  return String(v);
}

function splitSqlStatements(raw: string): string[] {
  const out: string[] = [];
  let buf = '';
  let quote: string | null = null;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (quote) {
      buf += ch;
      if (ch === quote && raw[i - 1] !== '\\') {
        quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      buf += ch;
      continue;
    }
    if (ch === '-' && raw[i + 1] === '-') {
      while (i < raw.length && raw[i] !== '\n') i++;
      buf += '\n';
      continue;
    }
    if (ch === ';') {
      const stmt = buf.trim();
      if (stmt) out.push(stmt);
      buf = '';
      continue;
    }
    buf += ch;
  }
  const tail = buf.trim();
  if (tail) out.push(tail);
  return out;
}

function parseSelectList(rawCols: string): Array<{ expr: string; alias?: string }> {
  const parts: string[] = [];
  let cur = '';
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < rawCols.length; i++) {
    const ch = rawCols[i];
    if (quote) {
      cur += ch;
      if (ch === quote && rawCols[i - 1] !== '\\') quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === '(') depth++;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) {
      if (cur.trim()) parts.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts.map((p) => {
    const asMatch = p.match(/^(.+?)\s+AS\s+["'`]?([^"'`]+?)["'`]?$/i);
    if (asMatch) return { expr: asMatch[1].trim(), alias: asMatch[2].trim() };
    return { expr: p };
  });
}

function resolveFieldKey(lib: LibraryDef, colToken: string): string | null {
  const clean = colToken.replace(/^["'`]|["'`]$/g, '').trim();
  const dotIdx = clean.indexOf('.');
  const bare = dotIdx !== -1 ? clean.slice(dotIdx + 1).replace(/^["'`]|["'`]$/g, '') : clean;
  const lower = bare.toLowerCase();
  if (lower === '__id' || lower === 'id') return '__id';
  if (lower === '__createdat' || lower === 'created_at' || lower === 'createdat') return '__createdAt';
  if (lower === '__updatedat' || lower === 'updated_at' || lower === 'updatedat') return '__updatedAt';
  const exact = lib.fields.find((f) => f.key.toLowerCase() === lower);
  if (exact) return exact.key;
  const byLabel = lib.fields.find(
    (f) => f.label.toLowerCase() === lower || toSqlIdentifier(f.label) === lower
  );
  if (byLabel) return byLabel.key;
  // Also allow matching common prefix/snake variants
  const norm = normalizeTableToken(bare);
  const byNorm = lib.fields.find(
    (f) => normalizeTableToken(f.label) === norm || normalizeTableToken(f.key) === norm
  );
  return byNorm ? byNorm.key : null;
}

function escapeCsvCell(val: string): string {
  return /[",\n\r]/.test(val) ? `"${val.replace(/"/g, '""')}"` : val;
}

function resultToCsv(rs: SqlResultSet): string {
  const header = rs.columns.map(escapeCsvCell).join(',');
  const lines = rs.rows.map((r) => rs.columns.map((c) => escapeCsvCell(r[c] ?? '')).join(','));
  return [header, ...lines].join('\n');
}

function resultToMarkdown(rs: SqlResultSet): string {
  const head = `| ${rs.columns.join(' | ')} |`;
  const sep = `| ${rs.columns.map(() => '---').join(' | ')} |`;
  const body = rs.rows.map((r) =>
    `| ${rs.columns.map((c) => (r[c] ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ')).join(' | ')} |`
  );
  return [`### ${rs.title}`, '', head, sep, ...body].join('\n');
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function resultToHtmlReport(rs: SqlResultSet): string {
  const ths = rs.columns.map((c) => `<th>${escapeHtml(c)}</th>`).join('');
  const trs = rs.rows
    .map(
      (r) =>
        `<tr>${rs.columns.map((c) => `<td>${escapeHtml(r[c] ?? '')}</td>`).join('')}</tr>`
    )
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(rs.title)}</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;padding:24px;color:#111827;background:#fff}
h1{font-size:20px;margin:0 0 6px}p.meta{font-size:12px;color:#6b7280;margin:0 0 16px}
pre{background:#f3f4f6;padding:10px 12px;border-radius:8px;font-size:12px;overflow:auto}
table{width:100%;border-collapse:collapse;font-size:13px;margin-top:14px}
th,td{border:1px solid #e5e7eb;padding:8px 10px;text-align:left;vertical-align:top}
th{background:#f9fafb;font-weight:600}tr:nth-child(even) td{background:#fcfcfd}</style></head>
<body><h1>${escapeHtml(rs.title)}</h1>
<p class="meta">Generated ${escapeHtml(new Date().toLocaleString())} · ${rs.rows.length} rows</p>
<pre>${escapeHtml(rs.query)}</pre>
<table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></body></html>`;
}

function downloadBlob(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function SqlConsolePanel({
  libraries,
  records,
  activity,
  onLogActivity,
}: SqlConsolePanelProps) {
  const defaultTable = useMemo(() => {
    const first = libraries.find((l) => l.name.toLowerCase().includes('task')) || libraries[0];
    return first ? toSqlIdentifier(first.name) : 'tasks';
  }, [libraries]);

  const [sqlText, setSqlText] = useState(`SELECT * FROM ${defaultTable} LIMIT 10;`);
  const [results, setResults] = useState<SqlResultSet[]>([]);
  const [history, setHistory] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.slice(0, 15);
      }
    } catch {
      // ignore
    }
    return [];
  });
  const [cursorToken, setCursorToken] = useState<{ start: number; end: number; text: string } | null>(null);
  const [activeSugIdx, setActiveSugIdx] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [colWidthsByResult, setColWidthsByResult] = useState<Record<string, Record<string, number>>>({});
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiOutput, setAiOutput] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [excelResult, setExcelResult] = useState<SqlResultSet | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);

  const lineCount = Math.max(4, sqlText.split('\n').length);

  const schemaSnapshot = useMemo(
    () =>
      libraries
        .map((l) => {
          const cols = l.fields
            .filter((f) => !isLayoutFieldType(f.type))
            .map((f) => `${f.key} (${f.type}: "${f.label}")`)
            .join(', ');
          return `Table "${toSqlIdentifier(l.name)}" (Library "${l.name}", ${(records[l.id] || []).length} rows): __id, ${cols}`;
        })
        .join('\n'),
    [libraries, records]
  );

  const runSqlAi = async (mode: 'generate' | 'explain' | 'fix') => {
    setAiBusy(true);
    setAiError(null);
    setAiOutput(null);
    try {
      const lastError = results.find((r) => r.error)?.error || '';
      const task =
        mode === 'generate'
          ? `Write a single read-only SQL query for Fieldbase SQL Console matching this request: "${aiPrompt.trim() || 'show latest 20 records'}". Supported syntax: SELECT <cols|*> FROM <table> [WHERE col op val AND ...] [ORDER BY col ASC|DESC] [LIMIT n], COUNT(*), SHOW TABLES, DESCRIBE <table>. Return ONLY the SQL query (no markdown fences or explanation).`
          : mode === 'fix'
            ? `Fix this Fieldbase SQL query so it runs cleanly. Error: ${lastError || 'check syntax'}. Supported syntax: SELECT <cols|*> FROM <table> [WHERE ...] [ORDER BY col ASC|DESC] [LIMIT n], SHOW TABLES, DESCRIBE <table>. Return ONLY the corrected SQL query.`
            : `Briefly explain what this SQL query returns in plain English (2-3 short sentences).`;
      const text = await requestFieldAssist({
        fieldLabel: 'SQL Query',
        fieldType: 'code',
        currentValue: sqlText,
        fieldContext: schemaSnapshot,
        action: 'custom',
        customPrompt: task,
      });
      const cleaned = text.replace(/^```(?:sql)?\s*/i, '').replace(/```\s*$/i, '').trim();
      setAiOutput(cleaned);
      if (mode === 'generate' || mode === 'fix') {
        setSqlText(cleaned);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI request failed.');
    } finally {
      setAiBusy(false);
    }
  };

  const saveHistory = (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setHistory((prev) => {
      const next = [trimmed, ...prev.filter((item) => item !== trimmed)].slice(0, 15);
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const detectAtToken = (value: string, cursor: number | null) => {
    if (cursor === null) {
      setCursorToken(null);
      return;
    }
    const before = value.slice(0, cursor);
    // Match explicit @token first
    const atMatch = before.match(/(?:^|[\s,(;])(@[a-zA-Z0-9_.\s-]*)$/);
    if (atMatch) {
      const text = atMatch[1];
      setCursorToken({ start: cursor - text.length, end: cursor, text });
      setActiveSugIdx(0);
      return;
    }
    // Live SQL autocomplete for table.col, keywords, tables, and columns
    const wordMatch = before.match(/(?:^|[\s,(;])([a-zA-Z_][a-zA-Z0-9_.]*)$/);
    if (!wordMatch) {
      setCursorToken(null);
      return;
    }
    const text = wordMatch[1];
    if (text.length < 1) {
      setCursorToken(null);
      return;
    }
    setCursorToken({ start: cursor - text.length, end: cursor, text });
    setActiveSugIdx(0);
  };

  const suggestions = useMemo<SqlSuggestion[]>(() => {
    if (!cursorToken) return [];
    const isAt = cursorToken.text.startsWith('@');
    const query = isAt ? cursorToken.text.slice(1) : cursorToken.text;
    const qLower = query.toLowerCase();
    const dotIdx = query.indexOf('.');

    if (dotIdx !== -1) {
      const tablePart = query.slice(0, dotIdx).trim();
      const colPart = query.slice(dotIdx + 1).trim().toLowerCase();
      const lib = findLibraryByToken(tablePart, libraries);
      if (!lib) return [];
      const tableIdent = toSqlIdentifier(lib.name);
      const cols: SqlSuggestion[] = [
        {
          id: `col:${lib.id}:__id`,
          kind: 'column',
          label: `${tableIdent}.__id`,
          insertText: `${tableIdent}.__id`,
          detail: 'Record ID',
        },
        ...lib.fields
          .filter((f) => !isLayoutFieldType(f.type))
          .map((f) => ({
            id: `col:${lib.id}:${f.key}`,
            kind: 'column' as const,
            label: `${tableIdent}.${f.key}`,
            insertText: isAt ? f.key : `${tableIdent}.${f.key}`,
            detail: `${f.label} · ${f.type}`,
          })),
      ];
      return cols.filter(
        (c) =>
          !colPart ||
          c.label.toLowerCase().includes(colPart) ||
          c.detail.toLowerCase().includes(colPart)
      ).slice(0, 18);
    }

    const items: SqlSuggestion[] = [
      {
        id: 'cmd:show-tables',
        kind: 'command',
        label: 'SHOW TABLES',
        insertText: 'SHOW TABLES;',
        detail: 'List all libraries, row & field counts',
      },
      ...SQL_KEYWORDS.map((kw) => ({
        id: `kw:${kw.word}`,
        kind: 'keyword' as const,
        label: kw.word,
        insertText: kw.word,
        detail: kw.detail,
      })),
      ...libraries.map((l) => {
        const ident = toSqlIdentifier(l.name);
        const count = (records[l.id] || []).length;
        return {
          id: `tbl:${l.id}`,
          kind: 'table' as const,
          label: ident,
          insertText: ident,
          detail: `Table · ${l.name} (${count} rows)`,
        };
      }),
    ];

    // Also include column names from any table referenced after FROM in the editor
    const fromMatch = sqlText.match(/\bFROM\s+["'`]?([a-zA-Z0-9_\s-]+?)["'`]?(?:\s|$|;|WHERE|ORDER|LIMIT)/i);
    if (fromMatch) {
      const activeLib = findLibraryByToken(fromMatch[1], libraries);
      if (activeLib) {
        activeLib.fields
          .filter((f) => !isLayoutFieldType(f.type))
          .forEach((f) => {
            items.push({
              id: `actcol:${activeLib.id}:${f.key}`,
              kind: 'column',
              label: f.key,
              insertText: f.key,
              detail: `${activeLib.name} · ${f.label} (${f.type})`,
            });
          });
      }
    }

    if (!qLower.trim()) return items.slice(0, 16);
    const filtered = items.filter(
      (it) =>
        it.label.toLowerCase().includes(qLower) ||
        it.insertText.toLowerCase().includes(qLower) ||
        (isAt && it.detail.toLowerCase().includes(qLower))
    );
    // Avoid popping a single identical word when the user already finished typing it
    if (
      !isAt &&
      filtered.length === 1 &&
      filtered[0].insertText.toLowerCase() === qLower
    ) {
      return [];
    }
    return filtered.sort((a, b) => {
      const aStarts = a.label.toLowerCase().startsWith(qLower) ? 0 : 1;
      const bStarts = b.label.toLowerCase().startsWith(qLower) ? 0 : 1;
      return aStarts - bStarts;
    }).slice(0, 16);
  }, [cursorToken, libraries, records, sqlText]);

  const applySuggestion = (sug: SqlSuggestion) => {
    if (!cursorToken) return;
    const before = sqlText.slice(0, cursorToken.start);
    const after = sqlText.slice(cursorToken.end);
    const next = `${before}${sug.insertText}${after}`;
    const nextPos = before.length + sug.insertText.length;
    setSqlText(next);
    setCursorToken(null);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextPos, nextPos);
      }
    });
  };

  const executeSingleStatement = (rawStmt: string, idx: number): SqlResultSet => {
    const startMs = performance.now();
    const stmt = rawStmt.replace(/^@/, '').trim();
    const id = `rs_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
    const upper = stmt.toUpperCase();

    if (/^(DROP|ALTER|DELETE|UPDATE|INSERT|TRUNCATE|ATTACH|DETACH|PRAGMA\s+WRITABLE)\b/.test(upper)) {
      return {
        id,
        query: rawStmt,
        title: `Query ${idx + 1}`,
        columns: [],
        rows: [],
        error: 'Read-only preview blocks mutating/DDL statements. Export the SQL dump to run structural SQL against SQLite.',
        durationMs: Math.round(performance.now() - startMs),
      };
    }

    // SHOW TABLES
    if (/^SHOW\s+TABLES\b/i.test(stmt)) {
      const rows = libraries.map((l) => ({
        table_name: toSqlIdentifier(l.name),
        display_name: l.name,
        group: l.group || 'My Libraries',
        columns: String(l.fields.filter((f) => !isLayoutFieldType(f.type)).length),
        rows: String((records[l.id] || []).length),
      }));
      return {
        id,
        query: rawStmt,
        title: 'Tables Overview',
        columns: ['table_name', 'display_name', 'group', 'columns', 'rows'],
        rows,
        message: `${rows.length} tables found.`,
        durationMs: Math.round(performance.now() - startMs),
      };
    }

    // DESCRIBE table / DESC table / @table.
    const descMatch =
      stmt.match(/^(?:DESCRIBE|DESC|SHOW\s+COLUMNS\s+FROM)\s+["'`]?([a-zA-Z0-9_\s-]+?)["'`]?$/i) ||
      rawStmt.trim().match(/^@([a-zA-Z0-9_\s-]+?)\.$/i);
    if (descMatch) {
      const lib = findLibraryByToken(descMatch[1], libraries);
      if (!lib) {
        return {
          id,
          query: rawStmt,
          title: `Schema: ${descMatch[1]}`,
          columns: [],
          rows: [],
          error: `Table "${descMatch[1].trim()}" not found.`,
          durationMs: Math.round(performance.now() - startMs),
        };
      }
      const rows = [
        { column_key: '__id', label: 'Record ID', type: 'text', required: 'yes' },
        ...lib.fields
          .filter((f) => !isLayoutFieldType(f.type))
          .map((f) => ({
            column_key: f.key,
            label: f.label,
            type: f.type,
            required: f.required ? 'yes' : 'no',
          })),
      ];
      return {
        id,
        query: rawStmt,
        title: `${lib.name} — Columns`,
        columns: ['column_key', 'label', 'type', 'required'],
        rows,
        message: `${rows.length} columns in ${lib.name}.`,
        durationMs: Math.round(performance.now() - startMs),
      };
    }

    // SELECT [DISTINCT] <cols> FROM <table> [WHERE ...] [ORDER BY ...] [LIMIT n]
    const selectMatch = stmt.match(
      /^SELECT\s+(DISTINCT\s+)?([\s\S]+?)\s+FROM\s+["'`]?([a-zA-Z0-9_\s-]+?)["'`]?(?:\s+WHERE\s+([\s\S]+?))?(?:\s+ORDER\s+BY\s+([\s\S]+?))?(?:\s+LIMIT\s+(\d+))?\s*$/i
    );
    if (!selectMatch) {
      return {
        id,
        query: rawStmt,
        title: `Query ${idx + 1}`,
        columns: [],
        rows: [],
        error:
          'Supported syntax: SELECT <cols|*> FROM <table> [WHERE ...] [ORDER BY col ASC|DESC] [LIMIT n], SHOW TABLES, DESCRIBE <table>, or @show tables / @table.',
        durationMs: Math.round(performance.now() - startMs),
      };
    }

    const isDistinct = Boolean(selectMatch[1]);
    const rawColList = selectMatch[2].trim();
    const rawTable = selectMatch[3].trim();
    const rawWhere = selectMatch[4]?.trim();
    const rawOrder = selectMatch[5]?.trim();
    const limit = selectMatch[6] ? Math.min(500, Math.max(0, parseInt(selectMatch[6], 10))) : 100;

    const lib = findLibraryByToken(rawTable, libraries);
    if (!lib) {
      return {
        id,
        query: rawStmt,
        title: `Query ${idx + 1}`,
        columns: [],
        rows: [],
        error: `Library "${rawTable}" not found. Available: ${libraries.map((l) => toSqlIdentifier(l.name)).join(', ')}`,
        durationMs: Math.round(performance.now() - startMs),
      };
    }

    let sourceRows = [...(records[lib.id] || [])];

    // Basic WHERE support (AND-chained simple predicates)
    if (rawWhere) {
      const clauses = rawWhere.split(/\s+AND\s+/i);
      sourceRows = sourceRows.filter((row) =>
        clauses.every((clause) => {
          const likeM = clause.match(/^["'`]?([a-zA-Z0-9_.]+)["'`]?\s+(NOT\s+)?LIKE\s+['"](.*)['"]$/i);
          if (likeM) {
            const key = resolveFieldKey(lib, likeM[1]);
            if (!key) return true;
            const val = formatCellValue(row[key]).toLowerCase();
            const pattern = likeM[3].toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.');
            const matched = new RegExp(`^${pattern}$`).test(val);
            return likeM[2] ? !matched : matched;
          }
          const nullM = clause.match(/^["'`]?([a-zA-Z0-9_.]+)["'`]?\s+IS\s+(NOT\s+)?NULL$/i);
          if (nullM) {
            const key = resolveFieldKey(lib, nullM[1]);
            if (!key) return true;
            const empty = row[key] === null || row[key] === undefined || row[key] === '';
            return nullM[2] ? !empty : empty;
          }
          const cmpM = clause.match(/^["'`]?([a-zA-Z0-9_.]+)["'`]?\s*(=|!=|<>|>=|<=|>|<)\s*(.+)$/);
          if (cmpM) {
            const key = resolveFieldKey(lib, cmpM[1]);
            if (!key) return true;
            const rhsRaw = cmpM[3].trim().replace(/^['"]|['"]$/g, '');
            const lhsVal = formatCellValue(row[key]);
            const lhsNum = Number(lhsVal);
            const rhsNum = Number(rhsRaw);
            const numeric = lhsVal !== '' && rhsRaw !== '' && Number.isFinite(lhsNum) && Number.isFinite(rhsNum);
            switch (cmpM[2]) {
              case '=':
                return numeric ? lhsNum === rhsNum : lhsVal.toLowerCase() === rhsRaw.toLowerCase();
              case '!=':
              case '<>':
                return numeric ? lhsNum !== rhsNum : lhsVal.toLowerCase() !== rhsRaw.toLowerCase();
              case '>':
                return numeric ? lhsNum > rhsNum : lhsVal > rhsRaw;
              case '>=':
                return numeric ? lhsNum >= rhsNum : lhsVal >= rhsRaw;
              case '<':
                return numeric ? lhsNum < rhsNum : lhsVal < rhsRaw;
              case '<=':
                return numeric ? lhsNum <= rhsNum : lhsVal <= rhsRaw;
              default:
                return true;
            }
          }
          return true;
        })
      );
    }

    // COUNT(*)
    const countMatch = rawColList.match(/^COUNT\(\s*\*\s*\)(?:\s+AS\s+["'`]?([^"'`]+?)["'`]?)?$/i);
    if (countMatch) {
      const colName = countMatch[1]?.trim() || 'count';
      return {
        id,
        query: rawStmt,
        title: `${lib.name} — Count`,
        columns: [colName],
        rows: [{ [colName]: String(sourceRows.length) }],
        message: `Returned 1 row from ${lib.name}.`,
        durationMs: Math.round(performance.now() - startMs),
      };
    }

    // ORDER BY
    if (rawOrder) {
      const oMatch = rawOrder.match(/^["'`]?([a-zA-Z0-9_.]+)["'`]?(?:\s+(ASC|DESC))?/i);
      if (oMatch) {
        const key = resolveFieldKey(lib, oMatch[1]);
        const dir = oMatch[2]?.toUpperCase() === 'DESC' ? -1 : 1;
        if (key) {
          sourceRows.sort((a, b) => {
            const av = formatCellValue(a[key]);
            const bv = formatCellValue(b[key]);
            const an = Number(av);
            const bn = Number(bv);
            if (av !== '' && bv !== '' && Number.isFinite(an) && Number.isFinite(bn)) {
              return (an - bn) * dir;
            }
            return av.localeCompare(bv) * dir;
          });
        }
      }
    }

    // Proper column projection (fixes SELECT title FROM tasks showing as *)
    const parsedCols = parseSelectList(rawColList);
    const dataFields = lib.fields.filter((f) => !isLayoutFieldType(f.type));
    const projections: Array<{ header: string; sourceKey: string | null }> = [];
    const missingCols: string[] = [];

    for (const item of parsedCols) {
      if (item.expr === '*') {
        projections.push({ header: '__id', sourceKey: '__id' });
        dataFields.forEach((f) => projections.push({ header: f.key, sourceKey: f.key }));
      } else {
        const resolved = resolveFieldKey(lib, item.expr);
        if (!resolved) {
          missingCols.push(item.expr);
        } else {
          projections.push({
            header: item.alias || item.expr.replace(/^["'`]|["'`]$/g, '').trim(),
            sourceKey: resolved,
          });
        }
      }
    }

    if (missingCols.length > 0 && projections.length === 0) {
      return {
        id,
        query: rawStmt,
        title: `${lib.name} — Error`,
        columns: [],
        rows: [],
        error: `Unknown column(s): ${missingCols.join(', ')}. Available: __id, ${dataFields.map((f) => f.key).join(', ')}`,
        durationMs: Math.round(performance.now() - startMs),
      };
    }

    const colHeaders = projections.map((p) => p.header);
    let mapped = sourceRows.map((row) => {
      const obj: Record<string, string> = {};
      projections.forEach((p) => {
        obj[p.header] = p.sourceKey ? formatCellValue(row[p.sourceKey]) : '';
      });
      return obj;
    });

    if (isDistinct) {
      const seen = new Set<string>();
      mapped = mapped.filter((r) => {
        const sig = JSON.stringify(colHeaders.map((c) => r[c] ?? ''));
        if (seen.has(sig)) return false;
        seen.add(sig);
        return true;
      });
    }

    const limited = mapped.slice(0, limit);
    return {
      id,
      query: rawStmt,
      title: `${lib.name} — Query Report`,
      columns: colHeaders,
      rows: limited,
      message: `Returned ${limited.length} row${limited.length === 1 ? '' : 's'} from ${lib.name}${
        missingCols.length > 0 ? ` (skipped unknown: ${missingCols.join(', ')})` : ''
      }.`,
      durationMs: Math.round(performance.now() - startMs),
    };
  };

  const handleRunSql = (overrideText?: string) => {
    const raw = (overrideText ?? sqlText).trim();
    if (!raw) {
      setResults([
        {
          id: `rs_err_${Date.now()}`,
          query: '',
          title: 'Query',
          columns: [],
          rows: [],
          error: 'Enter a SQL query first.',
          durationMs: 0,
        },
      ]);
      return;
    }
    const statements = splitSqlStatements(raw);
    const nextResults = statements.map((stmt, idx) => executeSingleStatement(stmt, idx));
    setResults(nextResults);
    saveHistory(raw);
    onLogActivity('sql', `Ran ${statements.length} SQL quer${statements.length === 1 ? 'y' : 'ies'}`);
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // fallback ignore
    }
  };

  const shareResult = async (rs: SqlResultSet) => {
    const text = resultToMarkdown(rs);
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: rs.title, text });
        return;
      } catch {
        // user cancelled or unavailable, fall back to clipboard
      }
    }
    await copyText(`share:${rs.id}`, text);
  };

  const startResizeCol = (
    e: React.PointerEvent<HTMLDivElement>,
    resultId: string,
    col: string,
    thEl: HTMLElement | null
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startW = thEl?.getBoundingClientRect().width || 140;

    const onMove = (ev: PointerEvent) => {
      const nextW = Math.max(70, Math.min(640, Math.round(startW + (ev.clientX - startX))));
      setColWidthsByResult((prev) => ({
        ...prev,
        [resultId]: { ...(prev[resultId] || {}), [col]: nextW },
      }));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.style.userSelect = '';
    };
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[14.5px] font-semibold text-[var(--text-primary)]">
              SQL Console
            </h3>
            <p className="text-[12px] text-[var(--text-muted)]">
              Supports multiple `;`-separated queries, column selection, WHERE, ORDER BY, LIMIT, `@show tables`, and `@table.` column hints.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setAiOpen((o) => !o)}
              className={`h-7 px-2.5 rounded-lg border text-[11.5px] font-semibold cursor-pointer inline-flex items-center gap-1 ${
                aiOpen
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--accent)]/40 bg-[var(--accent-soft)]/60 hover:bg-[var(--accent-soft)] text-[var(--accent)]'
              }`}
              title="AI SQL Assistant — generate, explain or fix SQL"
            >
              <Sparkles className="w-3 h-3" /> AI Assist
            </button>
            <button
              type="button"
              onClick={() => {
                const firstOk = results.find((r) => !r.error && r.columns.length > 0);
                if (firstOk) {
                  setExcelResult(firstOk);
                  return;
                }
                const firstLib = libraries[0];
                if (firstLib) {
                  const dataFields = firstLib.fields.filter((f) => !isLayoutFieldType(f.type));
                  const cols = ['__id', ...dataFields.map((f) => f.key)];
                  const rows = (records[firstLib.id] || []).map((row) => {
                    const obj: Record<string, string> = {};
                    cols.forEach((c) => { obj[c] = formatCellValue(row[c]); });
                    return obj;
                  });
                  setExcelResult({
                    id: 'excel_lib',
                    query: '',
                    title: firstLib.name,
                    columns: cols,
                    rows,
                    durationMs: 0,
                  });
                }
              }}
              className="h-7 px-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-300 cursor-pointer inline-flex items-center gap-1"
              title="Open query results in Excel Workspace Pro"
            >
              <FileSpreadsheet className="w-3 h-3" /> Excel Workspace
            </button>
            <button
              type="button"
              onClick={() => setSqlText('SHOW TABLES;')}
              className="h-7 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)] text-[11.5px] font-mono text-[var(--text-secondary)] cursor-pointer inline-flex items-center gap-1"
            >
              <Table2 className="w-3 h-3" /> SHOW TABLES
            </button>
          </div>
        </div>

        {/* AI SQL Assistant Tile */}
        {aiOpen && (
          <div className="rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)]/35 p-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && aiPrompt.trim() && !aiBusy) void runSqlAi('generate');
                }}
                placeholder="Ask AI in plain English (e.g. show top 15 high priority tasks ordered by date)..."
                className="flex-1 min-w-[200px] h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12.5px] outline-none focus:border-[var(--accent)]"
              />
              <button
                type="button"
                disabled={aiBusy}
                onClick={() => void runSqlAi('generate')}
                className="h-8 px-3 rounded-lg bg-[var(--accent)] text-white text-[12px] font-semibold inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
              >
                {aiBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Generate SQL
              </button>
              <button
                type="button"
                disabled={aiBusy || !sqlText.trim()}
                onClick={() => void runSqlAi('explain')}
                className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[12px] font-medium disabled:opacity-50 cursor-pointer"
              >
                Explain
              </button>
              {results.some((r) => r.error) && (
                <button
                  type="button"
                  disabled={aiBusy}
                  onClick={() => void runSqlAi('fix')}
                  className="h-8 px-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300 text-[12px] font-semibold disabled:opacity-50 cursor-pointer"
                >
                  Fix Error
                </button>
              )}
              <button
                type="button"
                onClick={() => setAiOpen(false)}
                className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {aiError && <p className="text-[12px] text-[var(--danger)]">{aiError}</p>}
            {aiOutput && (
              <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] text-[12px] text-[var(--text-primary)] whitespace-pre-wrap font-mono">
                {aiOutput}
              </div>
            )}
          </div>
        )}

        {/* Line-numbered SQL input */}
        <div className="relative rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] focus-within:border-[var(--accent)] overflow-visible">
          <div className="flex items-stretch max-h-72 overflow-hidden rounded-xl">
            <div
              ref={gutterRef}
              aria-hidden="true"
              className="select-none bg-[var(--bg-subtle)] border-r border-[var(--border-subtle)] px-2.5 py-3 text-right font-mono text-[12px] leading-[1.6] text-[var(--text-faint)] overflow-hidden shrink-0 min-w-[40px]"
            >
              {Array.from({ length: lineCount }, (_, i) => (
                <div key={i}>{i + 1}</div>
              ))}
            </div>
            <textarea
              ref={textareaRef}
              rows={Math.min(10, lineCount)}
              value={sqlText}
              spellCheck={false}
              onScroll={(e) => {
                if (gutterRef.current) gutterRef.current.scrollTop = e.currentTarget.scrollTop;
              }}
              onChange={(e) => {
                setSqlText(e.target.value);
                detectAtToken(e.target.value, e.target.selectionStart);
              }}
              onClick={(e) => detectAtToken(e.currentTarget.value, e.currentTarget.selectionStart)}
              onKeyUp={(e) => {
                if (['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(e.key)) return;
                detectAtToken(e.currentTarget.value, e.currentTarget.selectionStart);
              }}
              onBlur={() => setTimeout(() => setCursorToken(null), 120)}
              onKeyDown={(e) => {
                if (cursorToken && suggestions.length > 0) {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActiveSugIdx((i) => (i + 1) % suggestions.length);
                    return;
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActiveSugIdx((i) => (i - 1 + suggestions.length) % suggestions.length);
                    return;
                  }
                  if (e.key === 'Tab' || e.key === 'Enter') {
                    e.preventDefault();
                    const picked = suggestions[Math.min(activeSugIdx, suggestions.length - 1)];
                    if (picked) applySuggestion(picked);
                    return;
                  }
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setCursorToken(null);
                    return;
                  }
                }
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  handleRunSql();
                  return;
                }
                if (e.key === 'Tab' && !cursorToken) {
                  e.preventDefault();
                  const el = e.currentTarget;
                  const s = el.selectionStart;
                  const end = el.selectionEnd;
                  const next = `${sqlText.slice(0, s)}  ${sqlText.slice(end)}`;
                  setSqlText(next);
                  requestAnimationFrame(() => el.setSelectionRange(s + 2, s + 2));
                }
              }}
              placeholder="SELECT title, date FROM tasks LIMIT 10; (type @show tables or @tasks. for suggestions)"
              className="flex-1 w-full p-3 bg-transparent font-mono text-[13px] leading-[1.6] text-[var(--text-primary)] outline-none resize-none overflow-auto whitespace-pre"
            />
          </div>

          {/* @ Autocomplete popup */}
          {cursorToken && suggestions.length > 0 && (
            <div className="absolute left-10 top-full mt-1.5 z-40 w-[min(420px,90vw)] rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-xl overflow-hidden">
              <div className="px-3 py-1.5 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                <span>SQL suggestions</span>
                <span>↑↓ · Enter/Tab</span>
              </div>
              <div className="max-h-56 overflow-y-auto py-1">
                {suggestions.map((sug, i) => {
                  const active = i === Math.min(activeSugIdx, suggestions.length - 1);
                  return (
                    <button
                      key={sug.id}
                      type="button"
                      onMouseDown={(ev) => {
                        ev.preventDefault();
                        applySuggestion(sug);
                      }}
                      onMouseEnter={() => setActiveSugIdx(i)}
                      className={`w-full px-3 py-1.5 flex items-center gap-2.5 text-left cursor-pointer ${
                        active ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <span className="shrink-0 text-[var(--accent)]">
                        {sug.kind === 'column' ? (
                          <Columns3 className="w-3.5 h-3.5" />
                        ) : sug.kind === 'table' ? (
                          <Database className="w-3.5 h-3.5" />
                        ) : (
                          <Table2 className="w-3.5 h-3.5" />
                        )}
                      </span>
                      <span className="font-mono text-[12px] font-semibold text-[var(--text-primary)] truncate">
                        {sug.label}
                      </span>
                      <span className="ml-auto text-[11px] text-[var(--text-muted)] truncate max-w-[180px]">
                        {sug.detail}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleRunSql()}
            className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            Run {splitSqlStatements(sqlText).length > 1 ? `All (${splitSqlStatements(sqlText).length})` : 'Query'}
          </button>
          <button
            type="button"
            onClick={() => {
              setSqlText('');
              setResults([]);
            }}
            className="h-9 px-3 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12.5px] font-medium text-[var(--text-secondary)] cursor-pointer inline-flex items-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" /> Clear
          </button>
          <span className="text-[12px] text-[var(--text-muted)] ml-auto hidden sm:inline">
            Ctrl+Enter to run · Type <code className="font-mono">@</code> for tables &amp; columns
          </span>
        </div>

        {/* Results */}
        {results.length > 0 && (
          <div className="space-y-4 pt-3">
            {results.map((rs, rsIdx) => {
              const colWidths = colWidthsByResult[rs.id] || {};
              return (
                <div
                  key={rs.id}
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] overflow-hidden"
                >
                  {/* Report title & Share toolbar */}
                  <div className="px-3.5 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="text-[11px] font-mono text-[var(--text-faint)] shrink-0">
                        #{rsIdx + 1}
                      </span>
                      <input
                        type="text"
                        value={rs.title}
                        aria-label="Report title"
                        onChange={(e) => {
                          const nextTitle = e.target.value;
                          setResults((prev) =>
                            prev.map((x) => (x.id === rs.id ? { ...x, title: nextTitle } : x))
                          );
                        }}
                        className="h-7 px-2 rounded-md border border-transparent hover:border-[var(--border-default)] focus:border-[var(--accent)] bg-transparent focus:bg-[var(--bg-surface)] text-[13px] font-semibold text-[var(--text-primary)] outline-none min-w-[140px] flex-1 max-w-[320px]"
                      />
                      <span className="text-[11px] font-mono text-[var(--text-muted)] shrink-0 hidden sm:inline">
                        {rs.durationMs}ms
                      </span>
                    </div>

                    {!rs.error && rs.columns.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void copyText(`csv:${rs.id}`, resultToCsv(rs))}
                          className="h-7 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[11.5px] font-medium text-[var(--text-secondary)] inline-flex items-center gap-1 cursor-pointer"
                          title="Copy CSV"
                        >
                          {copiedId === `csv:${rs.id}` ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                          CSV
                        </button>
                        <button
                          type="button"
                          onClick={() => void copyText(`md:${rs.id}`, resultToMarkdown(rs))}
                          className="h-7 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[11.5px] font-medium text-[var(--text-secondary)] inline-flex items-center gap-1 cursor-pointer"
                          title="Copy Markdown table"
                        >
                          {copiedId === `md:${rs.id}` ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                          MD
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            downloadBlob(
                              `${toSqlIdentifier(rs.title)}.csv`,
                              resultToCsv(rs),
                              'text/csv;charset=utf-8'
                            )
                          }
                          className="h-7 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[11.5px] font-medium text-[var(--text-secondary)] inline-flex items-center gap-1 cursor-pointer"
                          title="Download CSV"
                        >
                          <Download className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            downloadBlob(
                              `${toSqlIdentifier(rs.title)}.html`,
                              resultToHtmlReport(rs),
                              'text/html;charset=utf-8'
                            )
                          }
                          className="h-7 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[11.5px] font-medium text-[var(--text-secondary)] inline-flex items-center gap-1 cursor-pointer"
                          title="Download HTML Report"
                        >
                          <Printer className="w-3 h-3" />
                          Report
                        </button>
                        <button
                          type="button"
                          onClick={() => setExcelResult(rs)}
                          className="h-7 px-2 rounded-md border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-[11.5px] font-medium text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1 cursor-pointer"
                          title="Open this result set in Excel Workspace Pro"
                        >
                          <FileSpreadsheet className="w-3 h-3" />
                          Excel
                        </button>
                        <button
                          type="button"
                          onClick={() => void shareResult(rs)}
                          className="h-7 px-2 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer"
                          title="Share report"
                        >
                          {copiedId === `share:${rs.id}` ? <Check className="w-3 h-3" /> : <Share2 className="w-3 h-3" />}
                          Share
                        </button>
                      </div>
                    )}
                  </div>

                  {rs.error ? (
                    <div className="px-3.5 py-2.5 bg-[var(--danger-soft)] text-[12.5px] text-[var(--danger)]">
                      {rs.error}
                    </div>
                  ) : (
                    <div className="space-y-0">
                      <div className="px-3.5 py-1.5 text-[11.5px] font-mono text-[var(--text-muted)] border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
                        <span className="truncate">{rs.message}</span>
                        <span className="text-[11px] shrink-0 hidden sm:inline">
                          Drag column borders to resize
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-[12px] font-mono border-collapse table-fixed min-w-max">
                          <thead className="bg-[var(--bg-subtle)] border-b border-[var(--border-default)]">
                            <tr>
                              {rs.columns.map((c) => {
                                const w = colWidths[c] || 160;
                                return (
                                  <th
                                    key={c}
                                    style={{ width: `${w}px` }}
                                    className="relative group px-3 py-2 text-left text-[var(--text-secondary)] whitespace-nowrap border-r border-[var(--border-subtle)] last:border-r-0 select-none overflow-hidden text-ellipsis"
                                  >
                                    {c}
                                    <div
                                      role="separator"
                                      aria-orientation="vertical"
                                      title="Drag to resize · Double-click to reset"
                                      onDoubleClick={() =>
                                        setColWidthsByResult((prev) => {
                                          const nextCols = { ...(prev[rs.id] || {}) };
                                          delete nextCols[c];
                                          return { ...prev, [rs.id]: nextCols };
                                        })
                                      }
                                      onPointerDown={(ev) =>
                                        startResizeCol(ev, rs.id, c, ev.currentTarget.parentElement)
                                      }
                                      className="absolute top-0 right-0 h-full w-2 cursor-col-resize hover:bg-[var(--accent)]/40 touch-none"
                                    />
                                  </th>
                                );
                              })}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--border-subtle)] bg-[var(--bg-surface)]">
                            {rs.rows.length === 0 ? (
                              <tr>
                                <td
                                  colSpan={rs.columns.length}
                                  className="px-3 py-4 text-center text-[var(--text-muted)]"
                                >
                                  0 rows returned.
                                </td>
                              </tr>
                            ) : (
                              rs.rows.map((r, i) => (
                                <tr key={i} className="hover:bg-[var(--bg-hover)]">
                                  {rs.columns.map((c) => (
                                    <td
                                      key={c}
                                      style={{ width: `${colWidths[c] || 160}px` }}
                                      title={r[c] || ''}
                                      className="px-3 py-1.5 whitespace-nowrap overflow-hidden text-ellipsis text-[var(--text-primary)] border-r border-[var(--border-subtle)] last:border-r-0"
                                    >
                                      {r[c] || '—'}
                                    </td>
                                  ))}
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Saved Query History */}
      {history.length > 0 && (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] overflow-hidden">
          <div className="px-4 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] flex items-center justify-between">
            <span className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)] inline-flex items-center gap-1.5">
              <History className="w-3.5 h-3.5" /> Query History
            </span>
            <button
              type="button"
              onClick={() => {
                setHistory([]);
                try {
                  localStorage.removeItem(HISTORY_KEY);
                } catch {
                  // ignore
                }
              }}
              className="text-[11px] text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
            >
              Clear history
            </button>
          </div>
          <div className="divide-y divide-[var(--border-subtle)] max-h-48 overflow-y-auto">
            {history.map((q, idx) => (
              <div
                key={`${idx}-${q.slice(0, 20)}`}
                className="px-4 py-2 flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)]"
              >
                <button
                  type="button"
                  onClick={() => setSqlText(q)}
                  className="text-left font-mono text-[12px] text-[var(--text-primary)] truncate flex-1 cursor-pointer"
                  title="Load query into editor"
                >
                  {q.replace(/\n+/g, ' ')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSqlText(q);
                    handleRunSql(q);
                  }}
                  className="h-6 px-2 rounded-md border border-[var(--border-default)] text-[11px] font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)] shrink-0 cursor-pointer"
                >
                  Run
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {activity.length > 0 && (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] overflow-hidden">
          <div className="px-4 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
            Recent activity
          </div>
          <div className="divide-y divide-[var(--border-subtle)] max-h-52 overflow-y-auto">
            {activity.slice(0, 20).map((a) => (
              <div key={a.id} className="px-4 py-2 flex items-center justify-between gap-3 text-[12.5px]">
                <span className="text-[var(--text-primary)]">{a.summary}</span>
                <span className="font-mono text-[11px] text-[var(--text-faint)] shrink-0">
                  {new Date(a.at).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {excelResult &&
        libraries[0] &&
        createPortal(
          <div className="fixed inset-0 z-[95] bg-[var(--bg-canvas)] flex flex-col">
            <div className="h-12 px-4 border-b border-[var(--border-default)] bg-[var(--bg-surface)] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="text-[14px] font-bold text-[var(--text-primary)] truncate">
                  Excel Workspace — {excelResult.title}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setExcelResult(null)}
                className="h-8 px-3 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" /> Close
              </button>
            </div>
            <div className="flex-1 min-h-0 flex flex-col">
              <ExcelWorkspaceView
                library={libraries[0]}
                records={records[libraries[0].id] || []}
                initialData={{
                  title: excelResult.title,
                  columns: excelResult.columns,
                  rows: excelResult.rows,
                }}
              />
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
