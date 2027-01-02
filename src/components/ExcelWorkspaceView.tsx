/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as XLSX from 'xlsx';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDownAZ,
  ArrowLeftRight,
  ArrowUpZA,
  BarChart3,
  Bold,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  ClipboardPaste,
  Columns3,
  Combine,
  Copy,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Filter,
  Grid,
  GripHorizontal,
  Italic,
  Lock,
  Maximize2,
  MessageSquare,
  MoreHorizontal,
  MousePointer2,
  Paintbrush,
  Palette,
  PanelRight,
  Pin,
  Plus,
  Printer,
  Redo2,
  RotateCcw,
  Rows3,
  Save,
  Scissors,
  Search,
  Share2,
  ShieldCheck,
  Sigma,
  Sparkles,
  StickyNote,
  Strikethrough,
  Table2,
  Trash2,
  Underline,
  Undo2,
  Upload,
  WrapText,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  CellValue,
  FieldDef,
  LibraryDef,
  RecordRow,
  isLayoutFieldType,
  uid,
} from '../types/database';
import {
  SavedDocument,
  SavedWorkbook,
  rowsToHtmlTable,
  studioUid,
  upsertSavedDoc,
  upsertSavedWorkbook,
} from '../utils/studioStorage';

export interface ExcelTablePayload {
  title: string;
  headers: string[];
  rows: string[][];
}

interface ExcelWorkspaceViewProps {
  library: LibraryDef;
  records: RecordRow[];
  initialData?: {
    title?: string;
    columns: string[];
    rows: Array<Record<string, string>>;
  };
  savedWorkbook?: SavedWorkbook | null;
  onSavedWorkbook?: (wb: SavedWorkbook) => void;
  onNotify?: (message: string) => void;
  onSendToSharedChat?: (payload: string, title?: string) => void;
  onSendToAiAssistant?: (payload: string, title?: string) => void;
  onSendToReports?: (table: ExcelTablePayload) => void;
  onAddToDoc?: (doc: SavedDocument) => void;
}

type CellBorder = 'none' | 'all' | 'outer' | 'bottom' | 'top' | 'left' | 'right';
type BorderLineStyle = 'solid' | 'dashed' | 'dotted' | 'double';

interface BorderSideSet {
  top?: boolean;
  right?: boolean;
  bottom?: boolean;
  left?: boolean;
}

type BorderSideKey = 'top' | 'right' | 'bottom' | 'left';

interface BorderSideStyle {
  color?: string;
  width?: 1 | 2 | 3 | 4;
  style?: BorderLineStyle;
}

type CellFormat = {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  wrap?: boolean;
  border?: CellBorder;
  borderSides?: BorderSideSet;
  borderSideStyles?: Partial<Record<BorderSideKey, BorderSideStyle>>;
  borderStyle?: BorderLineStyle;
  borderColor?: string;
  borderWidth?: 1 | 2 | 3 | 4;
  fontFamily?: 'default' | 'sans' | 'serif' | 'mono';
  fontSize?: number;
  vAlign?: 'top' | 'middle' | 'bottom';
  align?: 'left' | 'center' | 'right';
  textColor?: string;
  bgColor?: string;
  numFormat?: 'auto' | 'text' | 'number' | 'integer' | 'currency' | 'percent';
};

type CondOp =
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'between'
  | 'eq'
  | 'neq'
  | 'contains'
  | 'not_contains'
  | 'starts_with'
  | 'ends_with'
  | 'duplicate'
  | 'unique'
  | 'above_avg'
  | 'below_avg'
  | 'empty'
  | 'is_not_empty'
  | 'is_error';

interface CondRule {
  id: string;
  colId: string; // '__all__' | '__selection__' | column id
  cellKeys?: string[];
  op: CondOp;
  value: string;
  value2?: string;
  bgColor: string;
  textColor: string;
}

const EXCEL_SYMBOLS = [
  '✓', '✗', '★', '☆', '▲', '▼', '▶', '◀', '→', '←', '↑', '↓',
  '⚠', '●', '○', '◆', '■', '♥', '€', '£', '¥', '¢', '±', '×',
  '÷', '≈', '≠', '≤', '≥', '°', '∑', '∞', '√', 'π', 'µ', '™',
];

interface SheetCol {
  id: string;
  header: string;
  fromDbKey?: string;
  width: number;
}

interface SheetRow {
  id: string;
  fromRecordId?: string;
  height?: number;
  cells: Record<string, string>; // key = col.id
}

interface SheetMerge {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
}

interface CellValidation {
  type: 'list' | 'number' | 'date' | 'text_length';
  options?: string[];
  min?: string;
  max?: string;
  message?: string;
}

interface EmbeddedChartDef {
  id: string;
  title: string;
  type:
    | 'bar'
    | 'horizontal_bar'
    | 'line'
    | 'area'
    | 'stepped_line'
    | 'pie'
    | 'doughnut'
    | 'radar'
    | 'polar'
    | 'scatter';
  r1: number;
  c1: number;
  r2: number;
  c2: number;
  cells?: CellCoord[];
  placement?: 'panel' | 'workspace';
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  xColIdx?: number;
  yColIdx?: number;
  xLabel?: string;
  yLabel?: string;
}

interface SheetState {
  id: string;
  name: string;
  cols: SheetCol[];
  rows: SheetRow[];
  formats: Record<string, CellFormat>;
  condRules: CondRule[];
  merges?: SheetMerge[];
  validations?: Record<string, CellValidation>;
  notes?: Record<string, string>;
  charts?: EmbeddedChartDef[];
}

interface CellCoord {
  r: number;
  c: number;
}

interface CellRange {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
}

interface FormulaRefToken {
  raw: string;
  r1: number;
  c1: number;
  r2: number;
  c2: number;
  color: string;
}

const REF_HIGHLIGHT_COLORS = [
  '#2563eb', // blue
  '#059669', // emerald
  '#d97706', // amber
  '#7c3aed', // violet
  '#e11d48', // rose
  '#0891b2', // cyan
];

const FORMULA_CATALOG: Array<{ name: string; syntax: string; desc: string }> = [
  { name: 'SPARKLINE', syntax: 'SPARKLINE(range)', desc: 'Inline mini trend line chart' },
  { name: 'SUM', syntax: 'SUM(range)', desc: 'Add all numbers in a range' },
  { name: 'SUMIF', syntax: 'SUMIF(range, criteria, [sum_range])', desc: 'Sum cells matching criteria' },
  { name: 'AVERAGE', syntax: 'AVERAGE(range)', desc: 'Arithmetic mean of numbers' },
  { name: 'AVERAGEIF', syntax: 'AVERAGEIF(range, criteria, [avg_range])', desc: 'Average matching criteria' },
  { name: 'MIN', syntax: 'MIN(range)', desc: 'Smallest number' },
  { name: 'MAX', syntax: 'MAX(range)', desc: 'Largest number' },
  { name: 'COUNT', syntax: 'COUNT(range)', desc: 'Count numeric cells' },
  { name: 'COUNTA', syntax: 'COUNTA(range)', desc: 'Count non-empty cells' },
  { name: 'COUNTBLANK', syntax: 'COUNTBLANK(range)', desc: 'Count empty cells' },
  { name: 'COUNTIF', syntax: 'COUNTIF(range, criteria)', desc: 'Count cells matching criteria' },
  { name: 'MEDIAN', syntax: 'MEDIAN(range)', desc: 'Middle value of numbers' },
  { name: 'MODE', syntax: 'MODE(range)', desc: 'Most frequent number' },
  { name: 'PRODUCT', syntax: 'PRODUCT(range)', desc: 'Multiply all numbers' },
  { name: 'STDEV', syntax: 'STDEV(range)', desc: 'Sample standard deviation' },
  { name: 'IF', syntax: 'IF(cond, yes, no)', desc: 'Conditional value' },
  { name: 'IFERROR', syntax: 'IFERROR(val, fallback)', desc: 'Fallback when formula errors' },
  { name: 'AND', syntax: 'AND(cond1, cond2...)', desc: 'TRUE if all are true' },
  { name: 'OR', syntax: 'OR(cond1, cond2...)', desc: 'TRUE if any is true' },
  { name: 'NOT', syntax: 'NOT(cond)', desc: 'Invert boolean value' },
  { name: 'ISBLANK', syntax: 'ISBLANK(cell)', desc: 'TRUE if cell is empty' },
  { name: 'ISNUMBER', syntax: 'ISNUMBER(val)', desc: 'TRUE if value is numeric' },
  { name: 'VLOOKUP', syntax: 'VLOOKUP(key, range, colIdx, [exact])', desc: 'Lookup value vertically' },
  { name: 'INDEX', syntax: 'INDEX(range, row, [col])', desc: 'Value at row/col in range' },
  { name: 'MATCH', syntax: 'MATCH(val, range, [mode])', desc: '1-based position in range' },
  { name: 'RANK', syntax: 'RANK(num, range)', desc: 'Rank of number (descending)' },
  { name: 'ROUND', syntax: 'ROUND(num, digits)', desc: 'Round to decimal digits' },
  { name: 'ROUNDUP', syntax: 'ROUNDUP(num, digits)', desc: 'Round away from zero' },
  { name: 'ROUNDDOWN', syntax: 'ROUNDDOWN(num, digits)', desc: 'Round toward zero' },
  { name: 'INT', syntax: 'INT(num)', desc: 'Round down to integer' },
  { name: 'FLOOR', syntax: 'FLOOR(num)', desc: 'Floor integer' },
  { name: 'CEIL', syntax: 'CEIL(num)', desc: 'Ceiling integer' },
  { name: 'ABS', syntax: 'ABS(num)', desc: 'Absolute value' },
  { name: 'SQRT', syntax: 'SQRT(num)', desc: 'Square root' },
  { name: 'POWER', syntax: 'POWER(base, exp)', desc: 'Raise to power' },
  { name: 'MOD', syntax: 'MOD(num, divisor)', desc: 'Division remainder' },
  { name: 'CONCAT', syntax: 'CONCAT(a, b...)', desc: 'Join text values' },
  { name: 'LEN', syntax: 'LEN(text)', desc: 'Character count' },
  { name: 'UPPER', syntax: 'UPPER(text)', desc: 'Uppercase text' },
  { name: 'LOWER', syntax: 'LOWER(text)', desc: 'Lowercase text' },
  { name: 'PROPER', syntax: 'PROPER(text)', desc: 'Title-case text' },
  { name: 'TRIM', syntax: 'TRIM(text)', desc: 'Trim extra spaces' },
  { name: 'LEFT', syntax: 'LEFT(text, n)', desc: 'First n characters' },
  { name: 'RIGHT', syntax: 'RIGHT(text, n)', desc: 'Last n characters' },
  { name: 'MID', syntax: 'MID(text, start, n)', desc: 'Substring (1-based start)' },
  { name: 'SUBSTITUTE', syntax: 'SUBSTITUTE(text, old, new)', desc: 'Replace matching text' },
  { name: 'FIND', syntax: 'FIND(needle, text)', desc: '1-based position of text' },
  { name: 'VALUE', syntax: 'VALUE(text)', desc: 'Parse text as number' },
  { name: 'TODAY', syntax: 'TODAY()', desc: 'Current date (YYYY-MM-DD)' },
  { name: 'NOW', syntax: 'NOW()', desc: 'Current date & time' },
  { name: 'YEAR', syntax: 'YEAR(date)', desc: 'Year from date' },
  { name: 'MONTH', syntax: 'MONTH(date)', desc: 'Month (1-12) from date' },
  { name: 'DAY', syntax: 'DAY(date)', desc: 'Day of month from date' },
];

const DEFAULT_ROW_HEIGHT = 32;

/* -------------------------------------------------------------------------- */
/* Helpers: column letters, normalization, formula refs & shifting            */
/* -------------------------------------------------------------------------- */

function colIndexToLetter(index: number): string {
  let n = index;
  let out = '';
  while (n >= 0) {
    out = String.fromCharCode((n % 26) + 65) + out;
    n = Math.floor(n / 26) - 1;
  }
  return out;
}

function letterToColIndex(letters: string): number {
  let idx = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i += 1) {
    idx = idx * 26 + (upper.charCodeAt(i) - 64);
  }
  return idx - 1;
}

function normalizeRange(a: CellCoord, b: CellCoord): CellRange {
  return {
    r1: Math.min(a.r, b.r),
    c1: Math.min(a.c, b.c),
    r2: Math.max(a.r, b.r),
    c2: Math.max(a.c, b.c),
  };
}

function isInRange(r: number, c: number, rng: CellRange): boolean {
  return r >= rng.r1 && r <= rng.r2 && c >= rng.c1 && c <= rng.c2;
}

function formatRangeLabel(rng: CellRange): string {
  const start = `${colIndexToLetter(rng.c1)}${rng.r1 + 1}`;
  if (rng.r1 === rng.r2 && rng.c1 === rng.c2) return start;
  return `${start}:${colIndexToLetter(rng.c2)}${rng.r2 + 1}`;
}

function cellValueToString(val: CellValue | undefined, field?: FieldDef): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
  if (typeof val === 'number') return String(val);
  if (Array.isArray(val)) return val.join(', ');
  if (typeof val === 'object') {
    const o = val as Record<string, unknown>;
    if (typeof o.label === 'string') return o.label;
    if (typeof o.name === 'string') return o.name;
    if (typeof o.title === 'string') return o.title;
    return JSON.stringify(val);
  }
  const s = String(val);
  if (field?.type === 'select' || field?.type === 'text') return s;
  return s;
}

function parseNumeric(val: unknown): number | null {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  const isPct = trimmed.endsWith('%');
  const cleaned = trimmed.replace(/[$,%\s]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return null;
  return isPct ? n / 100 : n;
}

function extractFormulaRefs(draft: string): FormulaRefToken[] {
  if (!draft.startsWith('=')) return [];
  // Strip quoted string literals so text like "A1" isn't highlighted
  const sanitized = draft.replace(/"(?:\\.|[^"\\])*"/g, (m) => ' '.repeat(m.length));
  const tokens: FormulaRefToken[] = [];
  const seen = new Map<string, string>();
  const regex = /(\$?[A-Za-z]{1,3}\$?\d+)(?:\s*:\s*(\$?[A-Za-z]{1,3}\$?\d+))?/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(sanitized)) !== null) {
    const full = match[0];
    // Avoid matching function-like words immediately followed by "("
    const afterChar = sanitized[match.index + full.length] || '';
    const beforeChar = match.index > 0 ? sanitized[match.index - 1] : '';
    if (afterChar === '(' || /[A-Za-z0-9_]/.test(beforeChar)) continue;
    const p1 = /^\$?([A-Za-z]+)\$?(\d+)$/.exec(match[1]);
    if (!p1) continue;
    const c1 = letterToColIndex(p1[1]);
    const r1 = parseInt(p1[2], 10) - 1;
    let r2 = r1;
    let c2 = c1;
    if (match[2]) {
      const p2 = /^\$?([A-Za-z]+)\$?(\d+)$/.exec(match[2]);
      if (p2) {
        c2 = letterToColIndex(p2[1]);
        r2 = parseInt(p2[2], 10) - 1;
      }
    }
    const key = full.replace(/\s+/g, '').toUpperCase();
    let color = seen.get(key);
    if (!color) {
      color = REF_HIGHLIGHT_COLORS[seen.size % REF_HIGHLIGHT_COLORS.length];
      seen.set(key, color);
    }
    tokens.push({
      raw: full.replace(/\s+/g, ''),
      r1: Math.min(r1, r2),
      c1: Math.min(c1, c2),
      r2: Math.max(r1, r2),
      c2: Math.max(c1, c2),
      color,
    });
  }
  return tokens;
}

function shiftFormulaRefs(formula: string, dr: number, dc: number): string {
  if (!formula.startsWith('=') || (dr === 0 && dc === 0)) return formula;
  return formula.replace(
    /("(?:\\.|[^"\\])*")|(\$?)([A-Za-z]{1,3})(\$?)(\d+)(?!\s*\()/g,
    (full, quoted: string | undefined, absC: string, colL: string, absR: string, rowS: string) => {
      if (quoted) return quoted;
      const oldC = letterToColIndex(colL);
      const oldR = parseInt(rowS, 10) - 1;
      const newC = absC ? oldC : Math.max(0, oldC + dc);
      const newR = absR ? oldR : Math.max(0, oldR + dr);
      return `${absC}${colIndexToLetter(newC)}${absR}${newR + 1}`;
    }
  );
}

function shouldInsertRefOnClick(draft: string, caret: number): boolean {
  if (!draft.startsWith('=')) return false;
  const before = draft.slice(0, caret).trimEnd();
  if (!before) return false;
  const last = before[before.length - 1];
  return ['=', '(', ',', ';', '+', '-', '*', '/', '^', '&', ':', '<', '>'].includes(last);
}

type FillDirection = 'down' | 'up' | 'right' | 'left' | null;

function getFillDirection(src: CellRange, targetR: number, targetC: number): FillDirection {
  const down = Math.max(0, targetR - src.r2);
  const up = Math.max(0, src.r1 - targetR);
  const right = Math.max(0, targetC - src.c2);
  const left = Math.max(0, src.c1 - targetC);
  const max = Math.max(down, up, right, left);
  if (max === 0) return null;
  if (down === max) return 'down';
  if (right === max) return 'right';
  if (up === max) return 'up';
  return 'left';
}

const WEEKDAYS_SHORT = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const WEEKDAYS_LONG = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS_SHORT = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTHS_LONG = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];

function matchCase(source: string, target: string): string {
  if (source === source.toUpperCase()) return target.toUpperCase();
  if (source[0] && source[0] === source[0].toUpperCase()) {
    return target[0].toUpperCase() + target.slice(1);
  }
  return target;
}

function generateSeriesValue(
  srcVals: string[],
  stepOffset: number,
  sign: 1 | -1
): string | null {
  const len = srcVals.length;
  if (!len) return null;
  const edgeVal = sign === 1 ? srcVals[len - 1] : srcVals[0];
  const trimmed = edgeVal.trim();
  if (!trimmed || trimmed.startsWith('=')) return null;

  // Linear numeric sequence (2+ numeric source cells)
  if (len >= 2) {
    const nums = srcVals.map((v) => (v.startsWith('=') ? null : parseNumeric(v)));
    if (nums.every((n) => n !== null)) {
      const nList = nums as number[];
      const step = nList[nList.length - 1] - nList[nList.length - 2];
      const base = sign === 1 ? nList[nList.length - 1] : nList[0];
      return String(Number((base + sign * step * stepOffset).toFixed(6)));
    }
  }

  // ISO Date sequence (YYYY-MM-DD)
  const isoRe = /^(\d{4})-(\d{2})-(\d{2})$/;
  const isoMatch = isoRe.exec(trimmed);
  if (isoMatch) {
    let dayStep = 1;
    if (len >= 2) {
      const dA = Date.parse(srcVals[len - 2].trim());
      const dB = Date.parse(srcVals[len - 1].trim());
      if (Number.isFinite(dA) && Number.isFinite(dB)) {
        const diffDays = Math.round((dB - dA) / 86400000);
        if (diffDays !== 0) dayStep = diffDays;
      }
    }
    const baseDate = new Date(Date.UTC(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3])));
    baseDate.setUTCDate(baseDate.getUTCDate() + sign * dayStep * stepOffset);
    const y = baseDate.getUTCFullYear();
    const m = String(baseDate.getUTCMonth() + 1).padStart(2, '0');
    const d = String(baseDate.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  // Weekday / Month names (single cell or sequence)
  const lower = trimmed.toLowerCase();
  const lists = [WEEKDAYS_SHORT, WEEKDAYS_LONG, MONTHS_SHORT, MONTHS_LONG];
  for (const list of lists) {
    const idx = list.indexOf(lower);
    if (idx !== -1) {
      const nextIdx = ((idx + sign * stepOffset) % list.length + list.length) % list.length;
      return matchCase(trimmed, list[nextIdx]);
    }
  }

  // Text ending in a number (e.g. "Item 1" -> "Item 2", "INV-001" -> "INV-002")
  const textNumMatch = /^(.*?)(\d+)$/.exec(edgeVal);
  if (textNumMatch && len === 1) {
    const [, prefix, digits] = textNumMatch;
    const nextNum = Math.max(0, parseInt(digits, 10) + sign * stepOffset);
    const padded = String(nextNum).padStart(digits.length, '0');
    return `${prefix}${padded}`;
  }

  return null;
}

function buildHeaderRowFormat(): CellFormat {
  return {
    bold: true,
    bgColor: '#eef2f7',
    borderSides: { bottom: true },
    borderSideStyles: { bottom: { color: '#94a3b8', width: 2, style: 'solid' } },
  };
}

function buildInitialSheet(
  library: LibraryDef,
  records: RecordRow[],
  initialData?: { title?: string; columns: string[]; rows: Array<Record<string, string>> }
): SheetState {
  if (initialData && initialData.columns.length > 0) {
    const cols: SheetCol[] = initialData.columns.map((hdr) => ({
      id: uid('xcol'),
      header: '',
      width: Math.max(120, Math.min(240, hdr.length * 10 + 48)),
    }));
    for (let i = 1; i <= 2; i += 1) {
      cols.push({ id: uid('xcol'), header: '', width: 130 });
    }
    const headerRow: SheetRow = {
      id: uid('xrow'),
      height: DEFAULT_ROW_HEIGHT,
      cells: Object.fromEntries(
        cols.map((c, ci) => [c.id, ci < initialData.columns.length ? initialData.columns[ci] : ''])
      ),
    };
    const formats: Record<string, CellFormat> = {};
    cols.forEach((c, ci) => {
      if (ci < initialData.columns.length) {
        formats[`${headerRow.id}__${c.id}`] = buildHeaderRowFormat();
      }
    });
    const dataRows: SheetRow[] = initialData.rows.map((r) => {
      const cells: Record<string, string> = {};
      cols.forEach((c, ci) => {
        cells[c.id] = ci < initialData.columns.length ? String(r[initialData.columns[ci]] ?? '') : '';
      });
      return { id: uid('xrow'), height: DEFAULT_ROW_HEIGHT, cells };
    });
    const rows: SheetRow[] = [headerRow, ...dataRows];
    for (let r = 0; r < 6; r += 1) {
      const cells: Record<string, string> = {};
      cols.forEach((c) => { cells[c.id] = ''; });
      rows.push({ id: uid('xrow'), height: DEFAULT_ROW_HEIGHT, cells });
    }
    return {
      id: uid('sheet'),
      name: (initialData.title || 'SQL Results').slice(0, 22),
      cols,
      rows,
      formats,
      condRules: [],
    };
  }
  const dataFields = library.fields.filter(
    (f) => !isLayoutFieldType(f.type) && f.type !== 'password'
  );
  const cols: SheetCol[] = dataFields.map((f) => ({
    id: uid('xcol'),
    header: '',
    fromDbKey: f.key,
    width: f.type === 'textarea' ? 200 : Math.max(120, Math.min(240, f.label.length * 9 + 40)),
  }));
  // Add 3 blank scratch columns for helper notes/formulas
  for (let i = 1; i <= 3; i += 1) {
    cols.push({
      id: uid('xcol'),
      header: '',
      width: 130,
    });
  }

  const headerRow: SheetRow = {
    id: uid('xrow'),
    height: DEFAULT_ROW_HEIGHT,
    cells: Object.fromEntries(
      cols.map((c, ci) => [c.id, ci < dataFields.length ? dataFields[ci].label : ''])
    ),
  };
  const formats: Record<string, CellFormat> = {};
  cols.forEach((c, ci) => {
    if (ci < dataFields.length) {
      formats[`${headerRow.id}__${c.id}`] = buildHeaderRowFormat();
    }
  });

  const recordRows: SheetRow[] = records.map((rec) => {
    const cells: Record<string, string> = {};
    cols.forEach((c) => {
      if (c.fromDbKey) {
        const f = dataFields.find((df) => df.key === c.fromDbKey);
        cells[c.id] = cellValueToString(rec[c.fromDbKey], f);
      } else {
        cells[c.id] = '';
      }
    });
    return {
      id: uid('xrow'),
      fromRecordId: rec.__id,
      height: DEFAULT_ROW_HEIGHT,
      cells,
    };
  });

  const rows: SheetRow[] = [headerRow, ...recordRows];

  // Add 8 blank scratch rows for totals, notes, calculations
  for (let r = 0; r < 8; r += 1) {
    const cells: Record<string, string> = {};
    cols.forEach((c) => {
      cells[c.id] = '';
    });
    rows.push({
      id: uid('xrow'),
      height: DEFAULT_ROW_HEIGHT,
      cells,
    });
  }

  return {
    id: uid('sheet'),
    name: library.name.slice(0, 20) || 'Sheet 1',
    cols,
    rows,
    formats,
    condRules: [],
  };
}

function buildBlankSheet(name: string, numCols = 10, numRows = 20): SheetState {
  const cols: SheetCol[] = Array.from({ length: numCols }, () => ({
    id: uid('xcol'),
    header: '',
    width: 120,
  }));
  const rows: SheetRow[] = Array.from({ length: numRows }, () => {
    const cells: Record<string, string> = {};
    cols.forEach((c) => {
      cells[c.id] = '';
    });
    return { id: uid('xrow'), height: DEFAULT_ROW_HEIGHT, cells };
  });
  return { id: uid('sheet'), name, cols, rows, formats: {}, condRules: [] };
}

/* -------------------------------------------------------------------------- */
/* Recursive-descent formula evaluator (zero eval / new Function)             */
/* -------------------------------------------------------------------------- */

function splitTopLevelArgs(raw: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let inStr = false;
  let cur = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === '"' && raw[i - 1] !== '\\') {
      inStr = !inStr;
      cur += ch;
      continue;
    }
    if (!inStr) {
      if (ch === '(') depth += 1;
      else if (ch === ')') depth -= 1;
      else if ((ch === ',' || ch === ';') && depth === 0) {
        out.push(cur.trim());
        cur = '';
        continue;
      }
    }
    cur += ch;
  }
  if (cur.trim() || out.length > 0) out.push(cur.trim());
  return out;
}

type EvalVal = string | number | boolean;

function matchesCriteria(val: EvalVal, criteriaRaw: EvalVal): boolean {
  const crit = String(criteriaRaw ?? '').trim();
  const opMatch = /^(<=|>=|<>|!=|<|>|=)(.*)$/.exec(crit);
  const str = String(val ?? '').trim();
  if (opMatch) {
    const op = opMatch[1];
    const rhs = opMatch[2].trim();
    const nv = parseNumeric(val);
    const nr = parseNumeric(rhs);
    const useNum = nv !== null && nr !== null;
    if (op === '=') return useNum ? nv === nr : str.toLowerCase() === rhs.toLowerCase();
    if (op === '<>' || op === '!=') return useNum ? nv !== nr : str.toLowerCase() !== rhs.toLowerCase();
    if (op === '>') return useNum ? nv > nr : str.toLowerCase() > rhs.toLowerCase();
    if (op === '>=') return useNum ? nv >= nr : str.toLowerCase() >= rhs.toLowerCase();
    if (op === '<') return useNum ? nv < nr : str.toLowerCase() < rhs.toLowerCase();
    if (op === '<=') return useNum ? nv <= nr : str.toLowerCase() <= rhs.toLowerCase();
  }
  // Wildcard support (* and ?)
  if (crit.includes('*') || crit.includes('?')) {
    const esc = crit.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
    return new RegExp(`^${esc}$`, 'i').test(str);
  }
  const nv = parseNumeric(val);
  const nr = parseNumeric(crit);
  if (nv !== null && nr !== null) return nv === nr;
  return str.toLowerCase() === crit.toLowerCase();
}

function evalFormula(
  formulaBody: string,
  resolveCell: (rIdx: number, cIdx: number) => EvalVal,
  expandRange: (r1: number, c1: number, r2: number, c2: number) => EvalVal[],
  expandMatrix: (r1: number, c1: number, r2: number, c2: number) => EvalVal[][]
): EvalVal {
  const s = formulaBody.trim();
  let pos = 0;

  const skipWs = () => {
    while (pos < s.length && /\s/.test(s[pos])) pos += 1;
  };
  const peek = () => s[pos] || '';

  const parseComparison = (): EvalVal => {
    let left = parseAddSub();
    skipWs();
    while (pos < s.length) {
      const two = s.slice(pos, pos + 2);
      const one = s[pos];
      let op = '';
      if (two === '<=' || two === '>=' || two === '<>' || two === '!=' || two === '==') {
        op = two;
        pos += 2;
      } else if (one === '<' || one === '>' || one === '=') {
        op = one;
        pos += 1;
      } else {
        break;
      }
      const right = parseAddSub();
      const ln = parseNumeric(left);
      const rn = parseNumeric(right);
      const useNum = ln !== null && rn !== null;
      if (op === '=' || op === '==') {
        left = useNum ? ln === rn : String(left).toLowerCase() === String(right).toLowerCase();
      } else if (op === '<>' || op === '!=') {
        left = useNum ? ln !== rn : String(left).toLowerCase() !== String(right).toLowerCase();
      } else if (op === '<') {
        left = useNum ? ln < rn : String(left) < String(right);
      } else if (op === '<=') {
        left = useNum ? ln <= rn : String(left) <= String(right);
      } else if (op === '>') {
        left = useNum ? ln > rn : String(left) > String(right);
      } else if (op === '>=') {
        left = useNum ? ln >= rn : String(left) >= String(right);
      }
      skipWs();
    }
    return left;
  };

  const parseAddSub = (): EvalVal => {
    let left = parseMulDiv();
    skipWs();
    while (peek() === '+' || peek() === '-' || peek() === '&') {
      const op = s[pos++];
      const right = parseMulDiv();
      if (op === '&') {
        left = `${left ?? ''}${right ?? ''}`;
      } else {
        const ln = parseNumeric(left) ?? 0;
        const rn = parseNumeric(right) ?? 0;
        left = op === '+' ? ln + rn : ln - rn;
      }
      skipWs();
    }
    return left;
  };

  const parseMulDiv = (): EvalVal => {
    let left = parsePower();
    skipWs();
    while (peek() === '*' || peek() === '/') {
      const op = s[pos++];
      const right = parsePower();
      const ln = parseNumeric(left) ?? 0;
      const rn = parseNumeric(right) ?? 0;
      if (op === '/') {
        if (rn === 0) throw new Error('#DIV/0!');
        left = ln / rn;
      } else {
        left = ln * rn;
      }
      skipWs();
    }
    return left;
  };

  const parsePower = (): EvalVal => {
    let left = parseUnary();
    skipWs();
    if (peek() === '^') {
      pos += 1;
      const right = parsePower();
      left = Math.pow(parseNumeric(left) ?? 0, parseNumeric(right) ?? 0);
    }
    return left;
  };

  const parseUnary = (): EvalVal => {
    skipWs();
    if (peek() === '-') {
      pos += 1;
      return -(parseNumeric(parseUnary()) ?? 0);
    }
    if (peek() === '+') {
      pos += 1;
      return parseNumeric(parseUnary()) ?? 0;
    }
    return parsePrimary();
  };

  const evalExpr = (raw: string): EvalVal =>
    evalFormula(raw, resolveCell, expandRange, expandMatrix);

  const parseRangeCoords = (expr: string): CellRange | null => {
    const trimmed = expr.trim();
    const m = /^\$?([A-Za-z]+)\$?(\d+)\s*:\s*\$?([A-Za-z]+)\$?(\d+)$/.exec(trimmed);
    if (!m) return null;
    const c1 = letterToColIndex(m[1]);
    const r1 = parseInt(m[2], 10) - 1;
    const c2 = letterToColIndex(m[3]);
    const r2 = parseInt(m[4], 10) - 1;
    return {
      r1: Math.min(r1, r2),
      c1: Math.min(c1, c2),
      r2: Math.max(r1, r2),
      c2: Math.max(c1, c2),
    };
  };

  const collectArgValues = (argExpr: string): EvalVal[] => {
    const rng = parseRangeCoords(argExpr);
    if (rng) return expandRange(rng.r1, rng.c1, rng.r2, rng.c2);
    return [evalExpr(argExpr)];
  };

  const toBool = (v: EvalVal): boolean =>
    typeof v === 'boolean'
      ? v
      : typeof v === 'number'
      ? v !== 0
      : v.toUpperCase() === 'TRUE' || (v !== '' && v !== '0' && v.toUpperCase() !== 'FALSE');

  const callFunction = (name: string, rawArgs: string): EvalVal => {
    const fn = name.toUpperCase();
    const args = rawArgs.trim() ? splitTopLevelArgs(rawArgs) : [];
    const flatNums = () =>
      args
        .flatMap(collectArgValues)
        .map((v) => parseNumeric(v))
        .filter((n): n is number => n !== null);
    const flatAll = () => args.flatMap(collectArgValues);

    if (fn === 'SUM') return flatNums().reduce((a, b) => a + b, 0);
    if (fn === 'AVERAGE' || fn === 'AVG') {
      const nums = flatNums();
      return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
    }
    if (fn === 'MIN') {
      const nums = flatNums();
      return nums.length ? Math.min(...nums) : 0;
    }
    if (fn === 'MAX') {
      const nums = flatNums();
      return nums.length ? Math.max(...nums) : 0;
    }
    if (fn === 'PRODUCT') {
      const nums = flatNums();
      return nums.length ? nums.reduce((a, b) => a * b, 1) : 0;
    }
    if (fn === 'STDEV' || fn === 'STDEV.S') {
      const nums = flatNums();
      if (nums.length < 2) return 0;
      const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
      const variance = nums.reduce((acc, x) => acc + (x - mean) ** 2, 0) / (nums.length - 1);
      return Math.sqrt(variance);
    }
    if (fn === 'COUNT') return flatNums().length;
    if (fn === 'COUNTA') return flatAll().filter((v) => String(v).trim() !== '').length;
    if (fn === 'COUNTBLANK') return flatAll().filter((v) => String(v).trim() === '').length;
    if (fn === 'COUNTIF') {
      const vals = args[0] ? collectArgValues(args[0]) : [];
      const crit = args[1] ? evalExpr(args[1]) : '';
      return vals.filter((v) => matchesCriteria(v, crit)).length;
    }
    if (fn === 'SUMIF') {
      const condVals = args[0] ? collectArgValues(args[0]) : [];
      const crit = args[1] ? evalExpr(args[1]) : '';
      const sumVals = args[2] ? collectArgValues(args[2]) : condVals;
      let total = 0;
      condVals.forEach((v, idx) => {
        if (matchesCriteria(v, crit)) {
          total += parseNumeric(sumVals[idx]) ?? 0;
        }
      });
      return total;
    }
    if (fn === 'AVERAGEIF') {
      const condVals = args[0] ? collectArgValues(args[0]) : [];
      const crit = args[1] ? evalExpr(args[1]) : '';
      const targetVals = args[2] ? collectArgValues(args[2]) : condVals;
      let total = 0;
      let count = 0;
      condVals.forEach((v, idx) => {
        if (matchesCriteria(v, crit)) {
          const n = parseNumeric(targetVals[idx]);
          if (n !== null) {
            total += n;
            count += 1;
          }
        }
      });
      return count ? total / count : 0;
    }
    if (fn === 'MEDIAN') {
      const nums = flatNums().sort((a, b) => a - b);
      if (!nums.length) return 0;
      const mid = Math.floor(nums.length / 2);
      return nums.length % 2 === 0 ? (nums[mid - 1] + nums[mid]) / 2 : nums[mid];
    }
    if (fn === 'MODE') {
      const nums = flatNums();
      if (!nums.length) return '#N/A';
      const freq = new Map<number, number>();
      let best = nums[0];
      let bestCount = 0;
      nums.forEach((n) => {
        const c = (freq.get(n) || 0) + 1;
        freq.set(n, c);
        if (c > bestCount) {
          bestCount = c;
          best = n;
        }
      });
      return best;
    }
    if (fn === 'RANK') {
      const target = args[0] ? parseNumeric(evalExpr(args[0])) : null;
      if (target === null) return '#VALUE!';
      const nums = args[1] ? collectArgValues(args[1]).map(parseNumeric).filter((n): n is number => n !== null) : [];
      const asc = args[2] ? toBool(evalExpr(args[2])) : false;
      const sorted = [...nums].sort((a, b) => (asc ? a - b : b - a));
      const idx = sorted.indexOf(target);
      return idx >= 0 ? idx + 1 : '#N/A';
    }
    if (fn === 'IF') {
      const cond = args[0] ? evalExpr(args[0]) : false;
      if (toBool(cond)) return args[1] ? evalExpr(args[1]) : true;
      return args[2] ? evalExpr(args[2]) : false;
    }
    if (fn === 'IFERROR') {
      try {
        const v = args[0] ? evalExpr(args[0]) : '';
        if (typeof v === 'string' && /^#(DIV\/0!|ERR!|REF!|VALUE!|NAME\?|N\/A|CYCLE!)$/.test(v)) {
          return args[1] ? evalExpr(args[1]) : '';
        }
        return v;
      } catch {
        return args[1] ? evalExpr(args[1]) : '';
      }
    }
    if (fn === 'AND') return args.every((a) => toBool(evalExpr(a)));
    if (fn === 'OR') return args.some((a) => toBool(evalExpr(a)));
    if (fn === 'NOT') return !(args[0] ? toBool(evalExpr(args[0])) : false);
    if (fn === 'ISBLANK') return String(args[0] ? evalExpr(args[0]) : '').trim() === '';
    if (fn === 'ISNUMBER') return parseNumeric(args[0] ? evalExpr(args[0]) : '') !== null;
    if (fn === 'VLOOKUP') {
      const key = args[0] ? evalExpr(args[0]) : '';
      const rng = args[1] ? parseRangeCoords(args[1]) : null;
      const colNum = args[2] ? Math.round(parseNumeric(evalExpr(args[2])) ?? 1) : 1;
      if (!rng || colNum < 1) return '#VALUE!';
      const matrix = expandMatrix(rng.r1, rng.c1, rng.r2, rng.c2);
      const keyStr = String(key).toLowerCase();
      for (const row of matrix) {
        if (String(row[0] ?? '').toLowerCase() === keyStr) {
          return row[colNum - 1] ?? '#REF!';
        }
      }
      return '#N/A';
    }
    if (fn === 'INDEX') {
      const rng = args[0] ? parseRangeCoords(args[0]) : null;
      const rNum = args[1] ? Math.round(parseNumeric(evalExpr(args[1])) ?? 1) : 1;
      const cNum = args[2] ? Math.round(parseNumeric(evalExpr(args[2])) ?? 1) : 1;
      if (!rng) return '#VALUE!';
      const matrix = expandMatrix(rng.r1, rng.c1, rng.r2, rng.c2);
      return matrix[rNum - 1]?.[cNum - 1] ?? '#REF!';
    }
    if (fn === 'MATCH') {
      const key = args[0] ? evalExpr(args[0]) : '';
      const vals = args[1] ? collectArgValues(args[1]) : [];
      const keyStr = String(key).toLowerCase();
      const idx = vals.findIndex((v) => String(v ?? '').toLowerCase() === keyStr);
      return idx >= 0 ? idx + 1 : '#N/A';
    }
    if (fn === 'ROUND') {
      const n = args[0] ? parseNumeric(evalExpr(args[0])) ?? 0 : 0;
      const d = args[1] ? parseNumeric(evalExpr(args[1])) ?? 0 : 0;
      const factor = Math.pow(10, Math.max(0, Math.floor(d)));
      return Math.round(n * factor) / factor;
    }
    if (fn === 'ROUNDUP') {
      const n = args[0] ? parseNumeric(evalExpr(args[0])) ?? 0 : 0;
      const d = args[1] ? parseNumeric(evalExpr(args[1])) ?? 0 : 0;
      const factor = Math.pow(10, Math.max(0, Math.floor(d)));
      return (n >= 0 ? Math.ceil(n * factor) : Math.floor(n * factor)) / factor;
    }
    if (fn === 'ROUNDDOWN') {
      const n = args[0] ? parseNumeric(evalExpr(args[0])) ?? 0 : 0;
      const d = args[1] ? parseNumeric(evalExpr(args[1])) ?? 0 : 0;
      const factor = Math.pow(10, Math.max(0, Math.floor(d)));
      return (n >= 0 ? Math.floor(n * factor) : Math.ceil(n * factor)) / factor;
    }
    if (fn === 'INT' || fn === 'FLOOR') {
      return Math.floor(args[0] ? parseNumeric(evalExpr(args[0])) ?? 0 : 0);
    }
    if (fn === 'CEIL' || fn === 'CEILING') {
      return Math.ceil(args[0] ? parseNumeric(evalExpr(args[0])) ?? 0 : 0);
    }
    if (fn === 'ABS') return Math.abs(args[0] ? parseNumeric(evalExpr(args[0])) ?? 0 : 0);
    if (fn === 'SQRT') {
      const n = args[0] ? parseNumeric(evalExpr(args[0])) ?? 0 : 0;
      return n < 0 ? '#NUM!' : Math.sqrt(n);
    }
    if (fn === 'POWER') {
      const a = args[0] ? parseNumeric(evalExpr(args[0])) ?? 0 : 0;
      const b = args[1] ? parseNumeric(evalExpr(args[1])) ?? 0 : 0;
      return Math.pow(a, b);
    }
    if (fn === 'MOD') {
      const a = args[0] ? parseNumeric(evalExpr(args[0])) ?? 0 : 0;
      const b = args[1] ? parseNumeric(evalExpr(args[1])) ?? 0 : 0;
      return b === 0 ? '#DIV/0!' : a % b;
    }
    if (fn === 'VALUE') return parseNumeric(args[0] ? evalExpr(args[0]) : '') ?? '#VALUE!';
    if (fn === 'CONCAT' || fn === 'CONCATENATE') return flatAll().map((v) => String(v ?? '')).join('');
    if (fn === 'LEN') return String(args[0] ? evalExpr(args[0]) : '').length;
    if (fn === 'UPPER') return String(args[0] ? evalExpr(args[0]) : '').toUpperCase();
    if (fn === 'LOWER') return String(args[0] ? evalExpr(args[0]) : '').toLowerCase();
    if (fn === 'PROPER') {
      return String(args[0] ? evalExpr(args[0]) : '').replace(
        /\w\S*/g,
        (t) => t.charAt(0).toUpperCase() + t.slice(1).toLowerCase()
      );
    }
    if (fn === 'TRIM') return String(args[0] ? evalExpr(args[0]) : '').trim().replace(/\s+/g, ' ');
    if (fn === 'LEFT') {
      const str = String(args[0] ? evalExpr(args[0]) : '');
      const n = args[1] ? Math.max(0, Math.floor(parseNumeric(evalExpr(args[1])) ?? 1)) : 1;
      return str.slice(0, n);
    }
    if (fn === 'RIGHT') {
      const str = String(args[0] ? evalExpr(args[0]) : '');
      const n = args[1] ? Math.max(0, Math.floor(parseNumeric(evalExpr(args[1])) ?? 1)) : 1;
      return n === 0 ? '' : str.slice(-n);
    }
    if (fn === 'MID') {
      const str = String(args[0] ? evalExpr(args[0]) : '');
      const start = args[1] ? Math.max(1, Math.floor(parseNumeric(evalExpr(args[1])) ?? 1)) : 1;
      const n = args[2] ? Math.max(0, Math.floor(parseNumeric(evalExpr(args[2])) ?? 0)) : 0;
      return str.slice(start - 1, start - 1 + n);
    }
    if (fn === 'SUBSTITUTE') {
      const str = String(args[0] ? evalExpr(args[0]) : '');
      const oldS = String(args[1] ? evalExpr(args[1]) : '');
      const newS = String(args[2] ? evalExpr(args[2]) : '');
      return oldS ? str.split(oldS).join(newS) : str;
    }
    if (fn === 'FIND') {
      const needle = String(args[0] ? evalExpr(args[0]) : '');
      const hay = String(args[1] ? evalExpr(args[1]) : '');
      const idx = hay.indexOf(needle);
      return idx >= 0 ? idx + 1 : '#VALUE!';
    }
    if (fn === 'TODAY') return new Date().toISOString().slice(0, 10);
    if (fn === 'NOW') {
      const d = new Date();
      return `${d.toISOString().slice(0, 10)} ${d.toTimeString().slice(0, 5)}`;
    }
    if (fn === 'YEAR' || fn === 'MONTH' || fn === 'DAY') {
      const raw = String(args[0] ? evalExpr(args[0]) : '');
      const d = new Date(raw);
      if (Number.isNaN(d.getTime())) return '#VALUE!';
      if (fn === 'YEAR') return d.getFullYear();
      if (fn === 'MONTH') return d.getMonth() + 1;
      return d.getDate();
    }
    if (fn === 'SPARKLINE') {
      const nums = flatNums();
      return `__SPARKLINE__:${JSON.stringify(nums)}`;
    }
    throw new Error('#NAME?');
  };

  const parsePrimary = (): EvalVal => {
    skipWs();
    if (pos >= s.length) return '';

    if (s[pos] === '(') {
      pos += 1;
      const val = parseComparison();
      skipWs();
      if (s[pos] === ')') pos += 1;
      return val;
    }

    if (s[pos] === '"') {
      pos += 1;
      let out = '';
      while (pos < s.length && s[pos] !== '"') {
        if (s[pos] === '\\' && pos + 1 < s.length) {
          pos += 1;
          out += s[pos++];
        } else {
          out += s[pos++];
        }
      }
      if (s[pos] === '"') pos += 1;
      return out;
    }

    const numMatch = /^\d+(\.\d+)?/.exec(s.slice(pos));
    if (numMatch) {
      pos += numMatch[0].length;
      if (s[pos] === '%') {
        pos += 1;
        return Number(numMatch[0]) / 100;
      }
      return Number(numMatch[0]);
    }

    const idMatch = /^\$?[A-Za-z_][A-Za-z0-9_.$]*/.exec(s.slice(pos));
    if (idMatch) {
      const rawId = idMatch[0];
      pos += rawId.length;
      skipWs();

      if (s[pos] === '(') {
        pos += 1;
        let depth = 1;
        const start = pos;
        let inStr = false;
        while (pos < s.length && depth > 0) {
          const ch = s[pos];
          if (ch === '"' && s[pos - 1] !== '\\') inStr = !inStr;
          else if (!inStr) {
            if (ch === '(') depth += 1;
            else if (ch === ')') depth -= 1;
          }
          pos += 1;
        }
        const rawArgs = s.slice(start, Math.max(start, pos - 1));
        return callFunction(rawId.replace(/\$/g, ''), rawArgs);
      }

      const upper = rawId.toUpperCase();
      if (upper === 'TRUE') return true;
      if (upper === 'FALSE') return false;

      const cellMatch = /^\$?([A-Za-z]+)\$?(\d+)$/.exec(rawId);
      if (cellMatch) {
        const cIdx = letterToColIndex(cellMatch[1]);
        const rIdx = parseInt(cellMatch[2], 10) - 1;
        return resolveCell(rIdx, cIdx);
      }
      return rawId;
    }

    throw new Error('#ERR!');
  };

  return parseComparison();
}

function formatComputed(val: EvalVal, fmt?: CellFormat['numFormat']): string {
  if (typeof val === 'string') return val;
  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
  if (!Number.isFinite(val)) return '#ERR!';
  if (fmt === 'text') return String(val);
  if (fmt === 'integer') return Math.round(val).toLocaleString();
  if (fmt === 'currency') {
    return `$${val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (fmt === 'percent') {
    return `${(val * 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}%`;
  }
  if (fmt === 'number') {
    return val.toLocaleString(undefined, { maximumFractionDigits: 4 });
  }
  return Number.isInteger(val) ? String(val) : String(Number(val.toFixed(6)));
}

/* -------------------------------------------------------------------------- */
/* Main Component                                                             */
/* -------------------------------------------------------------------------- */

export function ExcelWorkspaceView({
  library,
  records,
  initialData,
  savedWorkbook,
  onSavedWorkbook,
  onNotify,
  onSendToSharedChat,
  onSendToAiAssistant,
  onSendToReports,
  onAddToDoc,
}: ExcelWorkspaceViewProps) {
  const [sheets, setSheets] = useState<SheetState[]>(() => {
    if (savedWorkbook?.sheetsJson) {
      try {
        const parsed = JSON.parse(savedWorkbook.sheetsJson);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed as SheetState[];
      } catch {
        // fallback to fresh sheet
      }
    }
    return [buildInitialSheet(library, records, initialData)];
  });
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [undoStack, setUndoStack] = useState<SheetState[][]>([]);
  const [redoStack, setRedoStack] = useState<SheetState[][]>([]);
  const [dirty, setDirty] = useState(false);

  const [wbId, setWbId] = useState<string>(() => savedWorkbook?.id || studioUid('wb'));
  const [wbName, setWbName] = useState<string>(() => savedWorkbook?.name || `${library.name} Workbook`);
  const [wbDesc, setWbDesc] = useState<string>(() => savedWorkbook?.description || '');
  const [wbCreatedAt, setWbCreatedAt] = useState<string>(() => savedWorkbook?.createdAt || new Date().toISOString());
  const [wbSaveOpen, setWbSaveOpen] = useState(false);

  const sheet = sheets[Math.min(activeSheetIdx, Math.max(0, sheets.length - 1))];
  const { cols, rows, formats, condRules } = sheet;

  const [anchor, setAnchor] = useState<CellCoord>({ r: 0, c: 0 });
  const [focus, setFocus] = useState<CellCoord>({ r: 0, c: 0 });
  const [extraCells, setExtraCells] = useState<Set<string>>(() => new Set());
  const [rangeSelectMode, setRangeSelectMode] = useState(false); // mobile-friendly range toggle
  const [multiSelectMode, setMultiSelectMode] = useState(false); // mobile-friendly Ctrl+Click toggle
  const [draggingSel, setDraggingSel] = useState(false);
  const [zoom, setZoom] = useState(1);

  const [editing, setEditing] = useState<{ r: number; c: number; draft: string } | null>(null);
  const [editCaret, setEditCaret] = useState(0);
  const [showFormulas, setShowFormulas] = useState(false);
  const [frozenRows, setFrozenRows] = useState(0);
  const [frozenCols, setFrozenCols] = useState(0);
  const [hiddenColIds, setHiddenColIds] = useState<Set<string>>(() => new Set());
  const [openMenu, setOpenMenu] = useState<{
    id: 'format' | 'insert' | 'view' | 'data' | 'math' | 'chart';
    x: number;
    y: number;
  } | null>(null);
  const [theadHeight, setTheadHeight] = useState(46);
  const [formatPainter, setFormatPainter] = useState<CellFormat | null>(null);

  const [filterText, setFilterText] = useState('');
  const [colFilters, setColFilters] = useState<
    Record<string, { hiddenValues: string[]; fillColor?: string }>
  >({});
  const [filterMenu, setFilterMenu] = useState<{ colId: string; x: number; y: number } | null>(null);
  const [filterSearch, setFilterSearch] = useState('');
  const [noteModal, setNoteModal] = useState<{ r: number; c: number; text: string } | null>(null);
  const [validationModal, setValidationModal] = useState<{
    range: CellRange;
    type: CellValidation['type'];
    optionsText: string;
    min: string;
    max: string;
    message: string;
  } | null>(null);
  const [chartsPanelOpen, setChartsPanelOpen] = useState(false);
  const [chartDrag, setChartDrag] = useState<{
    chartId: string;
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);
  const [borderTarget, setBorderTarget] = useState<'active' | BorderSideKey | 'all' | 'outer'>('active');
  const [borderDraftColor, setBorderDraftColor] = useState('#101828');
  const [borderDraftStyle, setBorderDraftStyle] = useState<BorderLineStyle>('solid');
  const [borderDraftWidth, setBorderDraftWidth] = useState<1 | 2 | 3 | 4>(1);
  const [shareChartModal, setShareChartModal] = useState<{
    chart: EmbeddedChartDef;
    pts: Array<{ label: string; value: number; xVal: number }>;
    sourceBadge: string;
    xTitle: string;
    yTitle: string;
    svgMarkup: string;
  } | null>(null);
  const [shareChartCopied, setShareChartCopied] = useState(false);
  const importFileRef = useRef<HTMLInputElement | null>(null);
  const [sortState, setSortState] = useState<{ colId: string; dir: 'asc' | 'desc' } | null>(null);
  const [condOpen, setCondOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [findIdx, setFindIdx] = useState(0);
  const [confirmReset, setConfirmReset] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareFormat, setShareFormat] = useState<'tsv' | 'csv' | 'markdown'>('tsv');
  const [shareScope, setShareScope] = useState<'selection' | 'sheet'>('selection');
  const [shareCopied, setShareCopied] = useState(false);
  const [tempReportOpen, setTempReportOpen] = useState(false);
  const [tempReportScope, setTempReportScope] = useState<'selection' | 'sheet'>('selection');
  const [tempReportTitle, setTempReportTitle] = useState('');
  const [tempReportSubtitle, setTempReportSubtitle] = useState('');
  const [tempReportNotes, setTempReportNotes] = useState('');
  const [tempReportPageSize, setTempReportPageSize] = useState<'A4' | 'A3' | 'A5' | 'Letter'>('A4');
  const [tempReportOrientation, setTempReportOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [tempReportShowStats, setTempReportShowStats] = useState(true);
  const [copiedText, setCopiedText] = useState('');
  const [renamingColId, setRenamingColId] = useState<string | null>(null);
  const [renamingSheetId, setRenamingSheetId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; anchorY?: number } | null>(null);
  const [fillDragging, setFillDragging] = useState<{ targetR: number; targetC: number } | null>(null);
  const [resizingCol, setResizingCol] = useState<{
    colId: string;
    startX: number;
    startWidth: number;
  } | null>(null);
  const [resizingRow, setResizingRow] = useState<{
    rowId: string;
    startY: number;
    startHeight: number;
  } | null>(null);

  const formulaInputRef = useRef<HTMLInputElement | null>(null);
  const cellInputRef = useRef<HTMLInputElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const gridContainerRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const theadRef = useRef<HTMLTableSectionElement | null>(null);
  const fillDraggingRef = useRef<{ targetR: number; targetC: number } | null>(null);
  const multiDragRef = useRef<{
    baseSet: Set<string>;
    startR: number;
    startC: number;
    mode: 'add' | 'remove';
  } | null>(null);
  const dragPointerRef = useRef<{ x: number; y: number } | null>(null);

  const adjustZoom = useCallback((next: number) => {
    setZoom(Math.round(Math.max(0.5, Math.min(2, next)) * 100) / 100);
  }, []);

  const scrollGridBy = useCallback((dx: number, dy = 0) => {
    gridContainerRef.current?.scrollBy({ left: dx, top: dy, behavior: 'smooth' });
  }, []);

  // Measure thead height so frozen rows stick snugly right under column headers
  useLayoutEffect(() => {
    if (!theadRef.current) return;
    const h = theadRef.current.offsetHeight;
    if (h > 0 && Math.abs(h - theadHeight) > 0.5) {
      setTheadHeight(h);
    }
  });

  // Visible columns (preserving true original cIdx for letters & formulas)
  const visibleCols = useMemo(
    () =>
      cols
        .map((col, cIdx) => ({ col, cIdx }))
        .filter(({ col }) => !hiddenColIds.has(col.id)),
    [cols, hiddenColIds]
  );

  // Cumulative sticky left offsets for frozen visible columns
  const stickyLeftOffsets = useMemo(() => {
    const map = new Map<string, number>();
    let acc = 40; // row-number gutter width (w-10)
    for (let i = 0; i < Math.min(frozenCols, visibleCols.length); i += 1) {
      const { col } = visibleCols[i];
      map.set(col.id, acc);
      acc += col.width;
    }
    return map;
  }, [frozenCols, visibleCols]);

  const showAllCols = useCallback(() => {
    setHiddenColIds(new Set());
    onNotify?.('All columns shown');
  }, [onNotify]);

  const showSingleCol = useCallback((colId: string) => {
    setHiddenColIds((prev) => {
      const next = new Set(prev);
      next.delete(colId);
      return next;
    });
  }, []);

  const toggleRibbonMenu = useCallback(
    (id: 'format' | 'insert' | 'view' | 'data' | 'math', el: HTMLElement) => {
      if (openMenu?.id === id) {
        setOpenMenu(null);
        return;
      }
      const rect = el.getBoundingClientRect();
      const menuW = id === 'format' ? 272 : id === 'math' ? 245 : 240;
      setOpenMenu({
        id,
        x: Math.max(8, Math.min(window.innerWidth - menuW - 8, rect.left)),
        y: Math.min(window.innerHeight - 120, rect.bottom + 4),
      });
    },
    [openMenu?.id]
  );

  // Reset if user switches to a completely different library
  const prevLibIdRef = useRef(library.id);
  const prevWbIdRef = useRef(savedWorkbook?.id || '');
  useEffect(() => {
    if (savedWorkbook?.id && prevWbIdRef.current !== savedWorkbook.id) {
      prevWbIdRef.current = savedWorkbook.id;
      try {
        const parsed = JSON.parse(savedWorkbook.sheetsJson);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setSheets(parsed as SheetState[]);
          setWbId(savedWorkbook.id);
          setWbName(savedWorkbook.name);
          setWbDesc(savedWorkbook.description || '');
          setWbCreatedAt(savedWorkbook.createdAt);
          setActiveSheetIdx(0);
          setDirty(false);
          return;
        }
      } catch {
        // ignore parse errors
      }
    }
    if (prevLibIdRef.current !== library.id && !savedWorkbook?.id) {
      prevLibIdRef.current = library.id;
      setSheets([buildInitialSheet(library, records)]);
      setWbId(studioUid('wb'));
      setWbName(`${library.name} Workbook`);
      setWbDesc('');
      setWbCreatedAt(new Date().toISOString());
      setActiveSheetIdx(0);
      setUndoStack([]);
      setRedoStack([]);
      setAnchor({ r: 0, c: 0 });
      setFocus({ r: 0, c: 0 });
      setExtraCells(new Set());
      setHiddenColIds(new Set());
      setFrozenRows(0);
      setFrozenCols(0);
      setEditing(null);
      setFilterText('');
      setSortState(null);
      setDirty(false);
    }
  }, [library, records, savedWorkbook]);

  // Ctrl/Cmd + Wheel zoom inside grid
  useEffect(() => {
    const el = gridContainerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        setZoom((z) => {
          const delta = e.deltaY < 0 ? 0.1 : -0.1;
          return Math.round(Math.max(0.5, Math.min(2, z + delta)) * 100) / 100;
        });
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Close context menu or ribbon dropdown on outside click
  useEffect(() => {
    if (!contextMenu && !openMenu) return;
    const close = () => {
      setContextMenu(null);
      setOpenMenu(null);
    };
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [contextMenu, openMenu]);

  // Smart clamp & upward auto-flip for context menu so bottom items are never cut off
  useLayoutEffect(() => {
    if (!contextMenu || !menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    const pad = 8;
    let nextX = contextMenu.x;
    let nextY = contextMenu.y;
    if (nextX + rect.width > window.innerWidth - pad) {
      nextX = Math.max(pad, window.innerWidth - rect.width - pad);
    }
    if (nextY + rect.height > window.innerHeight - pad) {
      const anchorY = contextMenu.anchorY ?? contextMenu.y;
      const flipped = anchorY - rect.height;
      nextY = flipped >= pad ? flipped : Math.max(pad, window.innerHeight - rect.height - pad);
    }
    if (Math.abs(nextX - contextMenu.x) > 1 || Math.abs(nextY - contextMenu.y) > 1) {
      setContextMenu((prev) => (prev ? { ...prev, x: nextX, y: nextY } : null));
    }
  }, [contextMenu]);

  // Pointer listeners for column & row resizing
  useEffect(() => {
    if (!resizingCol && !resizingRow) return;
    const onMove = (e: PointerEvent) => {
      if (resizingCol) {
        const dx = e.clientX - resizingCol.startX;
        const nextW = Math.max(56, Math.min(520, Math.round(resizingCol.startWidth + dx)));
        setSheets((prev) =>
          prev.map((s, idx) =>
            idx !== activeSheetIdx
              ? s
              : {
                  ...s,
                  cols: s.cols.map((c) => (c.id === resizingCol.colId ? { ...c, width: nextW } : c)),
                }
          )
        );
      } else if (resizingRow) {
        const dy = e.clientY - resizingRow.startY;
        const nextH = Math.max(24, Math.min(200, Math.round(resizingRow.startHeight + dy)));
        setSheets((prev) =>
          prev.map((s, idx) =>
            idx !== activeSheetIdx
              ? s
              : {
                  ...s,
                  rows: s.rows.map((r) => (r.id === resizingRow.rowId ? { ...r, height: nextH } : r)),
                }
          )
        );
      }
    };
    const onUp = () => {
      setResizingCol(null);
      setResizingRow(null);
      setDirty(true);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [resizingCol, resizingRow, activeSheetIdx]);

  // Global drag selection: supports mouse + touch, multi-select drag, and edge auto-scroll
  useEffect(() => {
    if (!draggingSel) return;
    let rafId = 0;

    const updateSelectionAtPoint = (clientX: number, clientY: number) => {
      const hit = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
      const cellEl = hit?.closest('[data-cell-r][data-cell-c]') as HTMLElement | null;
      if (!cellEl) return;
      const r = Number(cellEl.getAttribute('data-cell-r'));
      const c = Number(cellEl.getAttribute('data-cell-c'));
      if (!Number.isFinite(r) || !Number.isFinite(c)) return;
      const md = multiDragRef.current;
      if (md) {
        const nextSet = new Set<string>(md.baseSet);
        const r1 = Math.min(md.startR, r);
        const r2 = Math.max(md.startR, r);
        const c1 = Math.min(md.startC, c);
        const c2 = Math.max(md.startC, c);
        for (let rr = r1; rr <= r2; rr += 1) {
          for (let cc = c1; cc <= c2; cc += 1) {
            const k = `${rr}:${cc}`;
            if (md.mode === 'add') nextSet.add(k);
            else if (nextSet.size > 1) nextSet.delete(k);
          }
        }
        setExtraCells(nextSet);
        setAnchor({ r: md.startR, c: md.startC });
        setFocus({ r, c });
      } else {
        setFocus({ r, c });
      }
    };

    const tickAutoScroll = () => {
      const pt = dragPointerRef.current;
      const el = gridContainerRef.current;
      if (pt && el) {
        const rect = el.getBoundingClientRect();
        const edge = 44;
        let dx = 0;
        let dy = 0;
        if (pt.y > rect.bottom - edge) dy = Math.min(24, Math.ceil(((pt.y - (rect.bottom - edge)) / edge) * 20) + 4);
        else if (pt.y < rect.top + edge + 28) dy = -Math.min(24, Math.ceil((((rect.top + edge + 28) - pt.y) / edge) * 20) + 4);
        if (pt.x > rect.right - edge) dx = Math.min(24, Math.ceil(((pt.x - (rect.right - edge)) / edge) * 20) + 4);
        else if (pt.x < rect.left + edge + 36) dx = -Math.min(24, Math.ceil((((rect.left + edge + 36) - pt.x) / edge) * 20) + 4);
        if (dx !== 0 || dy !== 0) {
          el.scrollLeft += dx;
          el.scrollTop += dy;
          updateSelectionAtPoint(pt.x, pt.y);
        }
      }
      rafId = requestAnimationFrame(tickAutoScroll);
    };

    const onMove = (e: PointerEvent) => {
      dragPointerRef.current = { x: e.clientX, y: e.clientY };
      updateSelectionAtPoint(e.clientX, e.clientY);
    };

    const up = () => {
      dragPointerRef.current = null;
      multiDragRef.current = null;
      setDraggingSel(false);
    };

    rafId = requestAnimationFrame(tickAutoScroll);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [draggingSel]);

  const cellKey = (rowId: string, colId: string) => `${rowId}__${colId}`;
  const selRange = useMemo(() => normalizeRange(anchor, focus), [anchor, focus]);

  const hideSelectedCols = useCallback(() => {
    const toHide = new Set<string>();
    for (let c = selRange.c1; c <= selRange.c2; c += 1) {
      if (cols[c]) toHide.add(cols[c].id);
    }
    setHiddenColIds((prev) => {
      const next = new Set(prev);
      toHide.forEach((id) => {
        if (cols.length - next.size > 1) next.add(id);
      });
      return next;
    });
    setExtraCells(new Set());
    onNotify?.(`Hidden ${toHide.size} column(s)`);
  }, [selRange.c1, selRange.c2, cols, onNotify]);

  const updateActiveSheet = useCallback(
    (updater: (s: SheetState) => SheetState, pushUndo = true) => {
      setSheets((prev) => {
        if (pushUndo) {
          setUndoStack((u) => [...u.slice(-39), prev]);
          setRedoStack([]);
        }
        return prev.map((s, idx) => (idx === activeSheetIdx ? updater(s) : s));
      });
      setDirty(true);
    },
    [activeSheetIdx]
  );

  const handleUndo = useCallback(() => {
    setUndoStack((u) => {
      if (u.length === 0) return u;
      const last = u[u.length - 1];
      setSheets((cur) => {
        setRedoStack((r) => [...r.slice(-39), cur]);
        return last;
      });
      return u.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((r) => {
      if (r.length === 0) return r;
      const next = r[r.length - 1];
      setSheets((cur) => {
        setUndoStack((u) => [...u.slice(-39), cur]);
        return next;
      });
      return r.slice(0, -1);
    });
  }, []);

  // Memoized formula evaluator across the active sheet
  const evalCache = useMemo(() => {
    const cache = new Map<string, EvalVal>();
    const visiting = new Set<string>();

    const evaluateAt = (rIdx: number, cIdx: number): EvalVal => {
      if (rIdx < 0 || rIdx >= rows.length || cIdx < 0 || cIdx >= cols.length) {
        return '#REF!';
      }
      const r = rows[rIdx];
      const c = cols[cIdx];
      const k = cellKey(r.id, c.id);
      if (cache.has(k)) return cache.get(k)!;
      if (visiting.has(k)) return '#CYCLE!';

      const raw = r.cells[c.id] ?? '';
      if (!raw.startsWith('=')) {
        cache.set(k, raw);
        return raw;
      }

      visiting.add(k);
      let result: EvalVal = '#ERR!';
      try {
        result = evalFormula(
          raw.slice(1),
          (rr, cc) => evaluateAt(rr, cc),
          (r1, c1, r2, c2) => {
            const vals: EvalVal[] = [];
            for (let rr = Math.max(0, r1); rr <= Math.min(rows.length - 1, r2); rr += 1) {
              for (let cc = Math.max(0, c1); cc <= Math.min(cols.length - 1, c2); cc += 1) {
                vals.push(evaluateAt(rr, cc));
              }
            }
            return vals;
          },
          (r1, c1, r2, c2) => {
            const mat: EvalVal[][] = [];
            for (let rr = Math.max(0, r1); rr <= Math.min(rows.length - 1, r2); rr += 1) {
              const line: EvalVal[] = [];
              for (let cc = Math.max(0, c1); cc <= Math.min(cols.length - 1, c2); cc += 1) {
                line.push(evaluateAt(rr, cc));
              }
              mat.push(line);
            }
            return mat;
          }
        );
      } catch (err) {
        result = err instanceof Error ? err.message : '#ERR!';
      }
      visiting.delete(k);
      cache.set(k, result);
      return result;
    };

    for (let r = 0; r < rows.length; r += 1) {
      for (let c = 0; c < cols.length; c += 1) {
        evaluateAt(r, c);
      }
    }
    return cache;
  }, [rows, cols]);

  // Highlighted affected cells while editing a formula (OR when viewing formula in formula bar)
  const activeDraftForRefs = editing ? editing.draft : '';
  const activeRefTokens = useMemo(
    () => extractFormulaRefs(activeDraftForRefs),
    [activeDraftForRefs]
  );

  // Live preview result when typing a formula
  const liveFormulaPreview = useMemo<string | null>(() => {
    if (!editing || !editing.draft.startsWith('=') || editing.draft.length < 2) return null;
    try {
      const val = evalFormula(
        editing.draft.slice(1),
        (rr, cc) => {
          const r = rows[rr];
          const c = cols[cc];
          if (!r || !c) return '#REF!';
          return evalCache.get(cellKey(r.id, c.id)) ?? r.cells[c.id] ?? '';
        },
        (r1, c1, r2, c2) => {
          const vals: EvalVal[] = [];
          for (let rr = Math.max(0, r1); rr <= Math.min(rows.length - 1, r2); rr += 1) {
            for (let cc = Math.max(0, c1); cc <= Math.min(cols.length - 1, c2); cc += 1) {
              const r = rows[rr];
              const c = cols[cc];
              vals.push(evalCache.get(cellKey(r.id, c.id)) ?? r.cells[c.id] ?? '');
            }
          }
          return vals;
        },
        (r1, c1, r2, c2) => {
          const mat: EvalVal[][] = [];
          for (let rr = Math.max(0, r1); rr <= Math.min(rows.length - 1, r2); rr += 1) {
            const line: EvalVal[] = [];
            for (let cc = Math.max(0, c1); cc <= Math.min(cols.length - 1, c2); cc += 1) {
              const r = rows[rr];
              const c = cols[cc];
              line.push(evalCache.get(cellKey(r.id, c.id)) ?? r.cells[c.id] ?? '');
            }
            mat.push(line);
          }
          return mat;
        }
      );
      return formatComputed(val);
    } catch (err) {
      return err instanceof Error ? err.message : '#ERR!';
    }
  }, [editing, rows, cols, evalCache]);

  // Autocomplete suggestions for function names
  const autocompleteInfo = useMemo(() => {
    if (!editing || !editing.draft.startsWith('=')) return null;
    const beforeCaret = editing.draft.slice(0, editCaret || editing.draft.length);
    const m = /([A-Za-z][A-Za-z0-9.]*)$/.exec(beforeCaret);
    if (!m) return null;
    const prefix = m[1].toUpperCase();
    // Skip if it looks like a cell reference like A1
    if (/^[A-Z]+\d+$/.test(prefix)) return null;
    const matches = FORMULA_CATALOG.filter((f) => f.name.startsWith(prefix)).slice(0, 8);
    if (!matches.length) return null;
    return { prefix: m[1], matches, startIdx: beforeCaret.length - m[1].length };
  }, [editing, editCaret]);

  // Visible rows (after non-destructive search, column AutoFilters & sort)
  const visibleRowIndices = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    let indices = rows.map((_, i) => i);
    if (q) {
      indices = indices.filter((rIdx) => {
        const row = rows[rIdx];
        return cols.some((col) => {
          const val = evalCache.get(cellKey(row.id, col.id)) ?? row.cells[col.id] ?? '';
          return String(val).toLowerCase().includes(q);
        });
      });
    }
    const activeColFilterEntries = Object.entries(colFilters).filter(
      ([, f]) => f.hiddenValues.length > 0 || Boolean(f.fillColor)
    );
    if (activeColFilterEntries.length > 0) {
      indices = indices.filter((rIdx) => {
        const row = rows[rIdx];
        for (const [colId, f] of activeColFilterEntries) {
          const k = cellKey(row.id, colId);
          const rawVal = evalCache.get(k) ?? row.cells[colId] ?? '';
          const strVal = String(rawVal ?? '').trim();
          const label = strVal === '' ? '(Blanks)' : strVal;
          if (f.hiddenValues.includes(label)) return false;
          if (f.fillColor) {
            const bg = formats[k]?.bgColor || '';
            if (f.fillColor === '__none__' ? Boolean(bg) : bg !== f.fillColor) return false;
          }
        }
        return true;
      });
    }
    if (sortState) {
      const { colId, dir } = sortState;
      indices = [...indices].sort((aIdx, bIdx) => {
        const va = evalCache.get(cellKey(rows[aIdx].id, colId)) ?? rows[aIdx].cells[colId] ?? '';
        const vb = evalCache.get(cellKey(rows[bIdx].id, colId)) ?? rows[bIdx].cells[colId] ?? '';
        const aEmpty = String(va ?? '').trim() === '';
        const bEmpty = String(vb ?? '').trim() === '';
        // Always keep blank rows anchored at the bottom so real data starts at row 1
        if (aEmpty && bEmpty) return aIdx - bIdx;
        if (aEmpty) return 1;
        if (bEmpty) return -1;
        const na = parseNumeric(va);
        const nb = parseNumeric(vb);
        let cmp = 0;
        if (na !== null && nb !== null) cmp = na - nb;
        else cmp = String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: 'base' });
        return cmp !== 0 ? (dir === 'asc' ? cmp : -cmp) : aIdx - bIdx;
      });
    }
    return indices;
  }, [rows, cols, evalCache, filterText, colFilters, formats, sortState]);

  // Merge lookup map (skips covered cells and sets rowSpan/colSpan on anchors)
  const mergeMap = useMemo(() => {
    const map = new Map<string, { anchor: boolean; rowSpan: number; colSpan: number; merge: SheetMerge }>();
    const canApplyMerges =
      filterText.trim() === '' &&
      !sortState &&
      Object.values(colFilters).every((f) => f.hiddenValues.length === 0 && !f.fillColor);
    if (!canApplyMerges || !sheet.merges?.length) return map;
    for (const m of sheet.merges) {
      const r1 = Math.max(0, Math.min(m.r1, m.r2));
      const r2 = Math.min(rows.length - 1, Math.max(m.r1, m.r2));
      const c1 = Math.max(0, Math.min(m.c1, m.c2));
      const c2 = Math.min(cols.length - 1, Math.max(m.c1, m.c2));
      if (r2 < r1 || c2 < c1 || (r1 === r2 && c1 === c2)) continue;
      let visColsSpan = 0;
      let firstVisC = -1;
      for (let c = c1; c <= c2; c += 1) {
        if (!hiddenColIds.has(cols[c].id)) {
          if (firstVisC === -1) firstVisC = c;
          visColsSpan += 1;
        }
      }
      if (visColsSpan === 0 || firstVisC === -1) continue;
      for (let r = r1; r <= r2; r += 1) {
        for (let c = c1; c <= c2; c += 1) {
          if (r === r1 && c === firstVisC) {
            map.set(`${r}:${c}`, { anchor: true, rowSpan: r2 - r1 + 1, colSpan: visColsSpan, merge: m });
          } else {
            map.set(`${r}:${c}`, { anchor: false, rowSpan: 1, colSpan: 1, merge: m });
          }
        }
      }
    }
    return map;
  }, [sheet.merges, rows.length, cols, hiddenColIds, filterText, sortState, colFilters]);

  const validateCell = (rawVal: string, rule?: CellValidation): string | null => {
    if (!rule) return null;
    const s = String(rawVal ?? '').trim();
    if (!s) return null;
    if (rule.type === 'list') {
      const opts = rule.options || [];
      if (opts.length > 0 && !opts.includes(s)) {
        return rule.message || `Value must be one of: ${opts.join(', ')}`;
      }
    } else if (rule.type === 'number') {
      const n = Number(s.replace(/,/g, ''));
      if (!Number.isFinite(n)) return rule.message || 'Must be a valid number';
      if (rule.min !== undefined && rule.min !== '' && n < Number(rule.min)) {
        return rule.message || `Must be ≥ ${rule.min}`;
      }
      if (rule.max !== undefined && rule.max !== '' && n > Number(rule.max)) {
        return rule.message || `Must be ≤ ${rule.max}`;
      }
    } else if (rule.type === 'date') {
      const d = Date.parse(s);
      if (Number.isNaN(d)) return rule.message || 'Must be a valid date';
      if (rule.min && d < Date.parse(rule.min)) return rule.message || `Date must be on/after ${rule.min}`;
      if (rule.max && d > Date.parse(rule.max)) return rule.message || `Date must be on/before ${rule.max}`;
    } else if (rule.type === 'text_length') {
      const len = s.length;
      if (rule.min !== undefined && rule.min !== '' && len < Number(rule.min)) {
        return rule.message || `Minimum ${rule.min} characters`;
      }
      if (rule.max !== undefined && rule.max !== '' && len > Number(rule.max)) {
        return rule.message || `Maximum ${rule.max} characters`;
      }
    }
    return null;
  };

  const handleMergeSelection = () => {
    if (selRange.r1 === selRange.r2 && selRange.c1 === selRange.c2) {
      onNotify?.('Select at least 2 cells to merge.');
      return;
    }
    const newMerge: SheetMerge = { r1: selRange.r1, c1: selRange.c1, r2: selRange.r2, c2: selRange.c2 };
    updateActiveSheet((s) => {
      const overlaps = (m: SheetMerge) =>
        !(m.r2 < newMerge.r1 || m.r1 > newMerge.r2 || m.c2 < newMerge.c1 || m.c1 > newMerge.c2);
      return {
        ...s,
        merges: [...(s.merges || []).filter((m) => !overlaps(m)), newMerge],
      };
    });
    onNotify?.(`Merged ${selRange.r2 - selRange.r1 + 1}×${selRange.c2 - selRange.c1 + 1} cells.`);
  };

  const handleUnmergeSelection = () => {
    updateActiveSheet((s) => ({
      ...s,
      merges: (s.merges || []).filter(
        (m) => m.r2 < selRange.r1 || m.r1 > selRange.r2 || m.c2 < selRange.c1 || m.c1 > selRange.c2
      ),
    }));
    onNotify?.('Unmerged selected cells.');
  };

  const handleAddChartFromSelection = (
    type: EmbeddedChartDef['type'] = 'bar',
    placement: 'panel' | 'workspace' = 'panel'
  ) => {
    const selectedCoords = getSelectedCoords();
    if (selectedCoords.length < 2) {
      onNotify?.('Select 2 or more cells (drag or Ctrl+Click) to create a chart.');
      return;
    }
    const isMulti = extraCells.size > 0;
    const minR = Math.min(...selectedCoords.map((pt) => pt.r));
    const maxR = Math.max(...selectedCoords.map((pt) => pt.r));
    const minC = Math.min(...selectedCoords.map((pt) => pt.c));
    const maxC = Math.max(...selectedCoords.map((pt) => pt.c));
    const existingFloating = (sheet.charts || []).filter((c) => c.placement === 'workspace').length;
    const stagger = (existingFloating % 5) * 28;
    const titleBase = isMulti
      ? `${cols[maxC]?.header || 'Selection'} (${selectedCoords.length})`
      : cols[maxC]?.header || 'Series';
    const chart: EmbeddedChartDef = {
      id: uid('cht'),
      title: `${titleBase} Chart`,
      type,
      r1: minR,
      c1: minC,
      r2: maxR,
      c2: maxC,
      cells: isMulti ? selectedCoords : undefined,
      placement,
      x: placement === 'workspace' ? 24 + stagger : undefined,
      y: placement === 'workspace' ? 24 + stagger : undefined,
      w: placement === 'workspace' ? 320 : undefined,
      h: placement === 'workspace' ? 220 : undefined,
    };
    updateActiveSheet((s) => ({
      ...s,
      charts: [...(s.charts || []), chart],
    }));
    if (placement === 'panel') {
      setChartsPanelOpen(true);
      onNotify?.(
        isMulti
          ? `Added chart from ${selectedCoords.length} multi-selected cells to side panel.`
          : 'Added live range chart to side panel.'
      );
    } else {
      onNotify?.(
        isMulti
          ? `Inserted chart from ${selectedCoords.length} multi-selected cells onto workspace.`
          : 'Inserted floating chart onto workspace — drag header to move.'
      );
    }
  };

  useEffect(() => {
    if (!chartDrag) return;
    const onMove = (e: PointerEvent) => {
      const dx = e.clientX - chartDrag.startX;
      const dy = e.clientY - chartDrag.startY;
      updateActiveSheet(
        (s) => ({
          ...s,
          charts: (s.charts || []).map((c) => {
            if (c.id !== chartDrag.chartId) return c;
            if (chartDrag.mode === 'move') {
              return {
                ...c,
                x: Math.max(4, Math.round(chartDrag.origX + dx)),
                y: Math.max(4, Math.round(chartDrag.origY + dy)),
              };
            }
            return {
              ...c,
              w: Math.max(220, Math.min(720, Math.round(chartDrag.origW + dx))),
              h: Math.max(180, Math.min(540, Math.round(chartDrag.origH + dy))),
            };
          }),
        }),
        false
      );
    };
    const onUp = () => setChartDrag(null);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [chartDrag]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleOpenNoteEditor = () => {
    const row = rows[anchor.r];
    const col = cols[anchor.c];
    if (!row || !col) return;
    const existing = sheet.notes?.[cellKey(row.id, col.id)] || '';
    setNoteModal({ r: anchor.r, c: anchor.c, text: existing });
  };

  const handleOpenValidationEditor = () => {
    const row = rows[anchor.r];
    const col = cols[anchor.c];
    if (!row || !col) return;
    const existing = sheet.validations?.[cellKey(row.id, col.id)];
    setValidationModal({
      range: { ...selRange },
      type: existing?.type || 'list',
      optionsText: (existing?.options || []).join(', '),
      min: existing?.min || '',
      max: existing?.max || '',
      message: existing?.message || '',
    });
  };

  // Find matches
  const findMatches = useMemo<CellCoord[]>(() => {
    const q = findQuery.trim().toLowerCase();
    if (!findOpen || !q) return [];
    const hits: CellCoord[] = [];
    rows.forEach((row, r) => {
      cols.forEach((col, c) => {
        const computed = String(evalCache.get(cellKey(row.id, col.id)) ?? '');
        const raw = row.cells[col.id] ?? '';
        if (computed.toLowerCase().includes(q) || raw.toLowerCase().includes(q)) {
          hits.push({ r, c });
        }
      });
    });
    return hits;
  }, [findOpen, findQuery, rows, cols, evalCache]);

  // Resolve all currently selected coordinates (supports Ctrl/Cmd non-contiguous selection)
  const getSelectedCoords = useCallback((): CellCoord[] => {
    if (extraCells.size > 0) {
      const coords: CellCoord[] = [];
      extraCells.forEach((key) => {
        const [rs, cs] = key.split(':');
        const r = parseInt(rs, 10);
        const c = parseInt(cs, 10);
        if (r >= 0 && r < rows.length && c >= 0 && c < cols.length) {
          coords.push({ r, c });
        }
      });
      coords.sort((a, b) => a.r - b.r || a.c - b.c);
      return coords;
    }
    const coords: CellCoord[] = [];
    for (let r = selRange.r1; r <= selRange.r2; r += 1) {
      for (let c = selRange.c1; c <= selRange.c2; c += 1) {
        if (r >= 0 && r < rows.length && c >= 0 && c < cols.length) {
          coords.push({ r, c });
        }
      }
    }
    return coords;
  }, [extraCells, selRange, rows.length, cols.length]);

  const isCellSelected = useCallback(
    (r: number, c: number) =>
      extraCells.size > 0 ? extraCells.has(`${r}:${c}`) : isInRange(r, c, selRange),
    [extraCells, selRange]
  );

  // Live selection statistics (SUM, AVG, MIN, MAX, COUNT) across contiguous or Ctrl multi-select
  const selectionStats = useMemo(() => {
    const coords = getSelectedCoords();
    if (coords.length <= 1) return null;
    const nums: number[] = [];
    let nonEmpty = 0;
    for (const { r, c } of coords) {
      const row = rows[r];
      const col = cols[c];
      if (!row || !col) continue;
      const v = evalCache.get(cellKey(row.id, col.id)) ?? row.cells[col.id] ?? '';
      if (String(v).trim() !== '') nonEmpty += 1;
      const n = parseNumeric(v);
      if (n !== null) nums.push(n);
    }
    const sum = nums.reduce((a, b) => a + b, 0);
    return {
      cellCount: coords.length,
      nonEmpty,
      numCount: nums.length,
      sum,
      avg: nums.length ? sum / nums.length : 0,
      min: nums.length ? Math.min(...nums) : 0,
      max: nums.length ? Math.max(...nums) : 0,
    };
  }, [getSelectedCoords, rows, cols, evalCache]);

  const activeRow = rows[anchor.r];
  const activeCol = cols[anchor.c];
  const activeKey = activeRow && activeCol ? cellKey(activeRow.id, activeCol.id) : '';
  const activeFmt = activeKey ? formats[activeKey] || {} : {};
  const activeRawValue = activeRow && activeCol ? activeRow.cells[activeCol.id] ?? '' : '';
  const activeRefLabel = useMemo(() => {
    if (extraCells.size > 1) {
      const coords = getSelectedCoords();
      const firstTwo = coords
        .slice(0, 2)
        .map((pt) => `${colIndexToLetter(pt.c)}${pt.r + 1}`)
        .join(', ');
      return coords.length > 2 ? `${firstTwo} (+${coords.length - 2})` : firstTwo;
    }
    return formatRangeLabel(selRange);
  }, [extraCells.size, getSelectedCoords, selRange]);

  const setCellRaw = useCallback(
    (rIdx: number, cIdx: number, value: string) => {
      updateActiveSheet((s) => {
        if (!s.rows[rIdx] || !s.cols[cIdx]) return s;
        const colId = s.cols[cIdx].id;
        const nextRows = [...s.rows];
        nextRows[rIdx] = {
          ...nextRows[rIdx],
          cells: { ...nextRows[rIdx].cells, [colId]: value },
        };
        return { ...s, rows: nextRows };
      });
    },
    [updateActiveSheet]
  );

  const commitEdit = useCallback(() => {
    if (!editing) return;
    const prevRaw = rows[editing.r]?.cells[cols[editing.c]?.id] ?? '';
    if (prevRaw !== editing.draft) {
      setCellRaw(editing.r, editing.c, editing.draft);
    }
    setEditing(null);
  }, [editing, rows, cols, setCellRaw]);

  const commitEditAndMoveDown = useCallback(
    (rIdx: number, cIdx: number, openEditor = true) => {
      const hasEdit = editing && editing.r === rIdx && editing.c === cIdx;
      const draftVal = hasEdit ? editing.draft : undefined;
      const isLastRow = rIdx >= rows.length - 1;
      const nextR = rIdx + 1;

      if (hasEdit || isLastRow) {
        updateActiveSheet((s) => {
          const nextRows = [...s.rows];
          const colId = s.cols[cIdx]?.id;
          if (hasEdit && colId && nextRows[rIdx] && (nextRows[rIdx].cells[colId] ?? '') !== draftVal) {
            nextRows[rIdx] = {
              ...nextRows[rIdx],
              cells: { ...nextRows[rIdx].cells, [colId]: draftVal ?? '' },
            };
          }
          if (nextR >= nextRows.length) {
            const cells: Record<string, string> = {};
            s.cols.forEach((c) => {
              cells[c.id] = '';
            });
            nextRows.push({ id: uid('xrow'), height: DEFAULT_ROW_HEIGHT, cells });
          }
          return { ...s, rows: nextRows };
        });
      }

      const nextRowObj = rows[nextR];
      const nextColObj = cols[cIdx];
      const nextRaw = nextRowObj && nextColObj ? nextRowObj.cells[nextColObj.id] ?? '' : '';

      setExtraCells(new Set());
      setAnchor({ r: nextR, c: cIdx });
      setFocus({ r: nextR, c: cIdx });
      if (openEditor) {
        setEditing({ r: nextR, c: cIdx, draft: nextRaw });
        setEditCaret(nextRaw.length);
        requestAnimationFrame(() => {
          const el = cellInputRef.current;
          if (el) {
            el.focus();
            el.setSelectionRange(nextRaw.length, nextRaw.length);
          }
        });
      } else {
        setEditing(null);
      }
    },
    [editing, rows, cols, updateActiveSheet]
  );

  const extractScopeTable = useCallback(
    (scope: 'selection' | 'sheet'): ExcelTablePayload => {
      if (scope === 'selection') {
        const coords = getSelectedCoords();
        if (coords.length > 0) {
          const colSet = Array.from(new Set(coords.map((c) => c.c))).sort((a, b) => a - b);
          const rowSet = Array.from(new Set(coords.map((c) => c.r))).sort((a, b) => a - b);
          const headers = colSet.map((ci) => cols[ci]?.header || `Col ${ci + 1}`);
          const tableRows = rowSet.map((ri) =>
            colSet.map((ci) => {
              const col = cols[ci];
              const row = rows[ri];
              return col && row ? String(row.cells[col.id] ?? '') : '';
            })
          );
          return {
            title: `${wbName || library.name} — ${sheet.name} (Selection)`,
            headers,
            rows: tableRows,
          };
        }
      }
      const headers = cols.map((c) => c.header);
      const tableRows = rows.map((r) => cols.map((c) => String(r.cells[c.id] ?? '')));
      return {
        title: `${wbName || library.name} — ${sheet.name}`,
        headers,
        rows: tableRows,
      };
    },
    [cols, rows, wbName, library.name, sheet.name, getSelectedCoords]
  );

  const handleSaveWorkbookToStudio = useCallback(() => {
    const now = new Date().toISOString();
    const totalRows = sheets.reduce((sum, s) => sum + s.rows.length, 0);
    const saved: SavedWorkbook = {
      id: wbId,
      name: wbName.trim() || `${library.name} Workbook`,
      description: wbDesc.trim(),
      sourceLibraryId: library.id,
      sourceLibraryName: library.name,
      sheetsJson: JSON.stringify(sheets),
      rowCount: totalRows,
      sheetCount: sheets.length,
      createdAt: wbCreatedAt,
      updatedAt: now,
    };
    upsertSavedWorkbook(saved);
    setDirty(false);
    setWbSaveOpen(false);
    onSavedWorkbook?.(saved);
    onNotify?.(`Saved "${saved.name}" to Excel Workbooks.`);
  }, [sheets, wbId, wbName, wbDesc, wbCreatedAt, library.id, library.name, onSavedWorkbook, onNotify]);

  const handleSendScopeToDoc = useCallback(
    (scope: 'selection' | 'sheet') => {
      const table = extractScopeTable(scope);
      const html = rowsToHtmlTable(table.headers, table.rows, table.title);
      const now = new Date().toISOString();
      const doc: SavedDocument = {
        id: studioUid('doc'),
        name: table.title,
        description: `Imported from Excel (${table.rows.length} rows)`,
        htmlContent: html,
        plainPreview: `${table.headers.join(', ')} (${table.rows.length} rows)`.slice(0, 180),
        wordCount: html.replace(/<[^>]+>/g, ' ').trim().split(/\s+/).filter(Boolean).length,
        createdAt: now,
        updatedAt: now,
      };
      upsertSavedDoc(doc);
      setShareOpen(false);
      onAddToDoc?.(doc);
      onNotify?.(`Added table to Documents as "${doc.name}".`);
    },
    [extractScopeTable, onAddToDoc, onNotify]
  );

  const openTempReport = useCallback(
    (scope: 'selection' | 'sheet') => {
      if (onSendToReports) {
        const table = extractScopeTable(scope);
        setShareOpen(false);
        setContextMenu(null);
        onSendToReports(table);
        onNotify?.('Sent table to Reports section.');
        return;
      }
      setTempReportScope(scope);
      const baseTitle = initialData?.title || `${library.name} — ${sheet.name}`;
      setTempReportTitle(baseTitle);
      setTempReportSubtitle(
        scope === 'selection'
          ? `Temporary Workspace Report · Selected range (${getSelectedCoords().length} cells)`
          : `Temporary Workspace Report · Full Sheet (${rows.length} rows × ${cols.length} cols)`
      );
      setTempReportNotes('');
      setShareOpen(false);
      setContextMenu(null);
      setTempReportOpen(true);
    },
    [onSendToReports, extractScopeTable, onNotify, initialData?.title, library.name, sheet.name, getSelectedCoords, rows.length, cols.length]
  );

  const insertRefIntoFormula = useCallback(
    (refText: string) => {
      if (!editing) return;
      const pos = Math.min(editCaret || editing.draft.length, editing.draft.length);
      const next = editing.draft.slice(0, pos) + refText + editing.draft.slice(pos);
      const nextPos = pos + refText.length;
      setEditing({ ...editing, draft: next });
      setEditCaret(nextPos);
      requestAnimationFrame(() => {
        const el = cellInputRef.current || formulaInputRef.current;
        if (el) {
          el.focus();
          el.setSelectionRange(nextPos, nextPos);
        }
      });
    },
    [editing, editCaret]
  );

  const applyAutocomplete = (fnName: string) => {
    if (!editing || !autocompleteInfo) return;
    const { startIdx, prefix } = autocompleteInfo;
    const before = editing.draft.slice(0, startIdx);
    const after = editing.draft.slice(startIdx + prefix.length);
    const insertion = `${fnName}(`;
    const next = `${before}${insertion}${after}`;
    const nextPos = before.length + insertion.length;
    setEditing({ ...editing, draft: next });
    setEditCaret(nextPos);
    requestAnimationFrame(() => {
      const el = cellInputRef.current || formulaInputRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextPos, nextPos);
      }
    });
  };

  const applyFormatToSelection = useCallback(
    (patch: Partial<CellFormat> | 'clear') => {
      const coords = getSelectedCoords();
      updateActiveSheet((s) => {
        const nextFormats = { ...s.formats };
        for (const { r, c } of coords) {
          const row = s.rows[r];
          const col = s.cols[c];
          if (!row || !col) continue;
          const k = cellKey(row.id, col.id);
          if (patch === 'clear') {
            delete nextFormats[k];
          } else {
            nextFormats[k] = { ...(nextFormats[k] || {}), ...patch };
          }
        }
        return { ...s, formats: nextFormats };
      });
    },
    [getSelectedCoords, updateActiveSheet]
  );

  const applyBorderToSelection = useCallback(
    (
      preset: CellBorder,
      opts?: { style?: BorderLineStyle; color?: string; width?: 1 | 2 | 3 | 4; toggleSingle?: boolean }
    ) => {
      const coords = getSelectedCoords();
      if (coords.length === 0) return;
      const rMin = Math.min(...coords.map((p) => p.r));
      const rMax = Math.max(...coords.map((p) => p.r));
      const cMin = Math.min(...coords.map((p) => p.c));
      const cMax = Math.max(...coords.map((p) => p.c));
      const selectedCoordSet = new Set(coords.map((p) => `${p.r}:${p.c}`));
      const bStyle = opts?.style ?? borderDraftStyle;
      const bColor = opts?.color ?? borderDraftColor;
      const bWidth = opts?.width ?? borderDraftWidth;
      const isSingleSide = preset === 'top' || preset === 'right' || preset === 'bottom' || preset === 'left';

      updateActiveSheet((s) => {
        const nextFormats = { ...s.formats };
        let shouldTurnOff = false;
        if (isSingleSide && opts?.toggleSingle) {
          shouldTurnOff = coords.every(({ r, c }) => {
            const row = s.rows[r];
            const col = s.cols[c];
            if (!row || !col) return false;
            const prev = nextFormats[cellKey(row.id, col.id)];
            return Boolean(prev?.borderSides?.[preset]);
          });
        }
        for (const { r, c } of coords) {
          const row = s.rows[r];
          const col = s.cols[c];
          if (!row || !col) continue;
          const k = cellKey(row.id, col.id);
          const prev = nextFormats[k] || {};
          const prevSides: BorderSideSet = { ...(prev.borderSides || {}) };
          const prevSideStyles: Partial<Record<BorderSideKey, BorderSideStyle>> = {
            ...(prev.borderSideStyles || {}),
          };
          const patchStyle: BorderSideStyle = { color: bColor, width: bWidth, style: bStyle };
          let borderSides: BorderSideSet | undefined;
          let borderSideStyles: Partial<Record<BorderSideKey, BorderSideStyle>> | undefined = prevSideStyles;

          if (preset === 'none') {
            borderSides = undefined;
            borderSideStyles = undefined;
          } else if (preset === 'all') {
            borderSides = { top: true, right: true, bottom: true, left: true };
            borderSideStyles = {
              top: { ...patchStyle },
              right: { ...patchStyle },
              bottom: { ...patchStyle },
              left: { ...patchStyle },
            };
          } else if (preset === 'outer') {
            // Treat the entire selection as one unified region matching the blue outline
            const isT = !selectedCoordSet.has(`${r - 1}:${c}`);
            const isB = !selectedCoordSet.has(`${r + 1}:${c}`);
            const isL = !selectedCoordSet.has(`${r}:${c - 1}`);
            const isR = !selectedCoordSet.has(`${r}:${c + 1}`);
            const nextSides: BorderSideSet = {
              top: isT,
              bottom: isB,
              left: isL,
              right: isR,
            };
            const nextSideStyles: Partial<Record<BorderSideKey, BorderSideStyle>> = {};
            if (isT) nextSideStyles.top = { ...patchStyle };
            if (isB) nextSideStyles.bottom = { ...patchStyle };
            if (isL) nextSideStyles.left = { ...patchStyle };
            if (isR) nextSideStyles.right = { ...patchStyle };
            const hasAny = isT || isB || isL || isR;
            borderSides = hasAny ? nextSides : undefined;
            borderSideStyles = hasAny ? nextSideStyles : undefined;
          } else if (isSingleSide) {
            if (shouldTurnOff) {
              prevSides[preset] = false;
              delete prevSideStyles[preset];
            } else {
              prevSides[preset] = true;
              prevSideStyles[preset] = { ...patchStyle };
            }
            const hasAny = Boolean(prevSides.top || prevSides.right || prevSides.bottom || prevSides.left);
            borderSides = hasAny ? prevSides : undefined;
            borderSideStyles = hasAny ? prevSideStyles : undefined;
          }
          nextFormats[k] = {
            ...prev,
            border: borderSides ? preset : 'none',
            borderSides,
            borderSideStyles,
            borderStyle: bStyle,
            borderColor: bColor,
            borderWidth: bWidth,
          };
        }
        return { ...s, formats: nextFormats };
      });
    },
    [getSelectedCoords, updateActiveSheet, borderDraftStyle, borderDraftColor, borderDraftWidth]
  );

  const applyBorderStyleToTarget = useCallback(
    (
      target: 'active' | BorderSideKey | 'all' | 'outer',
      patch: { style?: BorderLineStyle; color?: string; width?: 1 | 2 | 3 | 4 }
    ) => {
      if (target === 'top' || target === 'right' || target === 'bottom' || target === 'left' || target === 'all' || target === 'outer') {
        applyBorderToSelection(target, { ...patch, toggleSingle: false });
        return;
      }
      const coords = getSelectedCoords();
      if (coords.length === 0) return;
      updateActiveSheet((s) => {
        const nextFormats = { ...s.formats };
        for (const { r, c } of coords) {
          const row = s.rows[r];
          const col = s.cols[c];
          if (!row || !col) continue;
          const k = cellKey(row.id, col.id);
          const prev = nextFormats[k] || {};
          const prevSides = prev.borderSides;
          const activeSides = (['top', 'right', 'bottom', 'left'] as BorderSideKey[]).filter(
            (side) => Boolean(prevSides?.[side])
          );
          if (activeSides.length === 0) {
            nextFormats[k] = {
              ...prev,
              border: 'all',
              borderSides: { top: true, right: true, bottom: true, left: true },
              borderSideStyles: {
                top: { color: patch.color ?? borderDraftColor, width: patch.width ?? borderDraftWidth, style: patch.style ?? borderDraftStyle },
                right: { color: patch.color ?? borderDraftColor, width: patch.width ?? borderDraftWidth, style: patch.style ?? borderDraftStyle },
                bottom: { color: patch.color ?? borderDraftColor, width: patch.width ?? borderDraftWidth, style: patch.style ?? borderDraftStyle },
                left: { color: patch.color ?? borderDraftColor, width: patch.width ?? borderDraftWidth, style: patch.style ?? borderDraftStyle },
              },
              borderStyle: patch.style ?? prev.borderStyle ?? borderDraftStyle,
              borderColor: patch.color ?? prev.borderColor ?? borderDraftColor,
              borderWidth: patch.width ?? prev.borderWidth ?? borderDraftWidth,
            };
          } else {
            const nextSideStyles = { ...(prev.borderSideStyles || {}) };
            for (const side of activeSides) {
              const cur = nextSideStyles[side] || {
                color: prev.borderColor ?? borderDraftColor,
                width: prev.borderWidth ?? borderDraftWidth,
                style: prev.borderStyle ?? borderDraftStyle,
              };
              nextSideStyles[side] = {
                color: patch.color ?? cur.color ?? borderDraftColor,
                width: patch.width ?? cur.width ?? borderDraftWidth,
                style: patch.style ?? cur.style ?? borderDraftStyle,
              };
            }
            nextFormats[k] = {
              ...prev,
              borderSideStyles: nextSideStyles,
              borderStyle: patch.style ?? prev.borderStyle ?? borderDraftStyle,
              borderColor: patch.color ?? prev.borderColor ?? borderDraftColor,
              borderWidth: patch.width ?? prev.borderWidth ?? borderDraftWidth,
            };
          }
        }
        return { ...s, formats: nextFormats };
      });
    },
    [applyBorderToSelection, getSelectedCoords, updateActiveSheet, borderDraftColor, borderDraftStyle, borderDraftWidth]
  );

  const transformSelectionCase = useCallback(
    (mode: 'upper' | 'lower' | 'title') => {
      const coords = getSelectedCoords();
      updateActiveSheet((s) => {
        const nextRows = [...s.rows];
        for (const { r, c } of coords) {
          const row = nextRows[r];
          const col = s.cols[c];
          if (!row || !col) continue;
          const raw = row.cells[col.id] ?? '';
          if (!raw || raw.startsWith('=')) continue;
          const next =
            mode === 'upper'
              ? raw.toUpperCase()
              : mode === 'lower'
                ? raw.toLowerCase()
                : raw.replace(/\w\S*/g, (t) => t.charAt(0).toUpperCase() + t.slice(1).toLowerCase());
          nextRows[r] = { ...row, cells: { ...row.cells, [col.id]: next } };
        }
        return { ...s, rows: nextRows };
      });
    },
    [getSelectedCoords, updateActiveSheet]
  );

  const insertSymbolIntoActiveCell = useCallback(
    (symbol: string) => {
      const row = rows[anchor.r];
      const col = cols[anchor.c];
      if (!row || !col) return;
      updateActiveSheet((s) => {
        const nextRows = [...s.rows];
        const cur = nextRows[anchor.r]?.cells[col.id] ?? '';
        nextRows[anchor.r] = {
          ...nextRows[anchor.r],
          cells: { ...nextRows[anchor.r].cells, [col.id]: cur ? `${cur}${symbol}` : symbol },
        };
        return { ...s, rows: nextRows };
      });
    },
    [anchor, rows, cols, updateActiveSheet]
  );

  const clearSelectionAll = useCallback(() => {
    const coords = getSelectedCoords();
    updateActiveSheet((s) => {
      const nextRows = [...s.rows];
      const nextFormats = { ...s.formats };
      for (const { r, c } of coords) {
        const row = nextRows[r];
        const col = s.cols[c];
        if (!row || !col) continue;
        nextRows[r] = { ...row, cells: { ...row.cells, [col.id]: '' } };
        delete nextFormats[cellKey(row.id, col.id)];
      }
      return { ...s, rows: nextRows, formats: nextFormats };
    });
  }, [getSelectedCoords, updateActiveSheet]);

  const clearSelectionContents = useCallback(() => {
    const coords = getSelectedCoords();
    updateActiveSheet((s) => {
      const nextRows = [...s.rows];
      const byRow = new Map<number, number[]>();
      for (const pt of coords) {
        const list = byRow.get(pt.r) || [];
        list.push(pt.c);
        byRow.set(pt.r, list);
      }
      byRow.forEach((colIdxs, r) => {
        if (!nextRows[r]) return;
        const cells = { ...nextRows[r].cells };
        colIdxs.forEach((c) => {
          const col = s.cols[c];
          if (col) cells[col.id] = '';
        });
        nextRows[r] = { ...nextRows[r], cells };
      });
      return { ...s, rows: nextRows };
    });
  }, [getSelectedCoords, updateActiveSheet]);

  const applyFillHandle = useCallback(
    (targetR: number, targetC: number) => {
      const srcRange = selRange;
      const dir = getFillDirection(srcRange, targetR, targetC);
      if (!dir) return;

      updateActiveSheet((s) => {
        const nextRows = [...s.rows];
        const nextCols = [...s.cols];
        const srcH = srcRange.r2 - srcRange.r1 + 1;
        const srcW = srcRange.c2 - srcRange.c1 + 1;

        if (dir === 'down') {
          for (let c = srcRange.c1; c <= srcRange.c2; c += 1) {
            const colId = nextCols[c]?.id;
            if (!colId) continue;
            const srcVals: string[] = [];
            for (let r = srcRange.r1; r <= srcRange.r2; r += 1) {
              srcVals.push(nextRows[r]?.cells[colId] ?? '');
            }
            for (let r = srcRange.r2 + 1; r <= targetR; r += 1) {
              if (!nextRows[r]) continue;
              const offset = r - srcRange.r2;
              const srcIdx = (offset - 1) % srcH;
              const baseVal = srcVals[srcIdx];
              let nextVal = baseVal;
              if (baseVal.startsWith('=')) {
                nextVal = shiftFormulaRefs(baseVal, r - (srcRange.r1 + srcIdx), 0);
              } else {
                const seriesVal = generateSeriesValue(srcVals, offset, 1);
                if (seriesVal !== null) nextVal = seriesVal;
              }
              nextRows[r] = {
                ...nextRows[r],
                cells: { ...nextRows[r].cells, [colId]: nextVal },
              };
            }
          }
          setFocus({ r: targetR, c: srcRange.c2 });
        } else if (dir === 'up') {
          for (let c = srcRange.c1; c <= srcRange.c2; c += 1) {
            const colId = nextCols[c]?.id;
            if (!colId) continue;
            const srcVals: string[] = [];
            for (let r = srcRange.r1; r <= srcRange.r2; r += 1) {
              srcVals.push(nextRows[r]?.cells[colId] ?? '');
            }
            for (let r = srcRange.r1 - 1; r >= targetR; r -= 1) {
              if (!nextRows[r]) continue;
              const offset = srcRange.r1 - r;
              const srcIdx = (srcH - (offset % srcH)) % srcH;
              const baseVal = srcVals[srcIdx];
              let nextVal = baseVal;
              if (baseVal.startsWith('=')) {
                nextVal = shiftFormulaRefs(baseVal, r - (srcRange.r1 + srcIdx), 0);
              } else {
                const seriesVal = generateSeriesValue(srcVals, offset, -1);
                if (seriesVal !== null) nextVal = seriesVal;
              }
              nextRows[r] = {
                ...nextRows[r],
                cells: { ...nextRows[r].cells, [colId]: nextVal },
              };
            }
          }
          setAnchor({ r: targetR, c: srcRange.c1 });
        } else if (dir === 'right') {
          for (let r = srcRange.r1; r <= srcRange.r2; r += 1) {
            if (!nextRows[r]) continue;
            const srcVals: string[] = [];
            for (let c = srcRange.c1; c <= srcRange.c2; c += 1) {
              srcVals.push(nextRows[r].cells[nextCols[c].id] ?? '');
            }
            const updatedCells = { ...nextRows[r].cells };
            for (let c = srcRange.c2 + 1; c <= targetC; c += 1) {
              const colId = nextCols[c]?.id;
              if (!colId) continue;
              const offset = c - srcRange.c2;
              const srcIdx = (offset - 1) % srcW;
              const baseVal = srcVals[srcIdx];
              if (baseVal.startsWith('=')) {
                updatedCells[colId] = shiftFormulaRefs(baseVal, 0, c - (srcRange.c1 + srcIdx));
              } else {
                const seriesVal = generateSeriesValue(srcVals, offset, 1);
                updatedCells[colId] = seriesVal !== null ? seriesVal : baseVal;
              }
            }
            nextRows[r] = { ...nextRows[r], cells: updatedCells };
          }
          setFocus({ r: srcRange.r2, c: targetC });
        } else if (dir === 'left') {
          for (let r = srcRange.r1; r <= srcRange.r2; r += 1) {
            if (!nextRows[r]) continue;
            const srcVals: string[] = [];
            for (let c = srcRange.c1; c <= srcRange.c2; c += 1) {
              srcVals.push(nextRows[r].cells[nextCols[c].id] ?? '');
            }
            const updatedCells = { ...nextRows[r].cells };
            for (let c = srcRange.c1 - 1; c >= targetC; c -= 1) {
              const colId = nextCols[c]?.id;
              if (!colId) continue;
              const offset = srcRange.c1 - c;
              const srcIdx = (srcW - (offset % srcW)) % srcW;
              const baseVal = srcVals[srcIdx];
              if (baseVal.startsWith('=')) {
                updatedCells[colId] = shiftFormulaRefs(baseVal, 0, c - (srcRange.c1 + srcIdx));
              } else {
                const seriesVal = generateSeriesValue(srcVals, offset, -1);
                updatedCells[colId] = seriesVal !== null ? seriesVal : baseVal;
              }
            }
            nextRows[r] = { ...nextRows[r], cells: updatedCells };
          }
          setAnchor({ r: srcRange.r1, c: targetC });
        }
        return { ...s, rows: nextRows, cols: nextCols };
      });
      setExtraCells(new Set());
      onNotify?.('Auto-filled selection');
    },
    [selRange, updateActiveSheet, onNotify]
  );

  // Double-click fill handle to auto-fill down to match contiguous adjacent column
  const handleFillDoubleClick = useCallback(() => {
    const checkCol = selRange.c1 > 0 ? selRange.c1 - 1 : selRange.c2 + 1 < cols.length ? selRange.c2 + 1 : -1;
    if (checkCol < 0) return;
    const colId = cols[checkCol]?.id;
    if (!colId) return;
    let endR = selRange.r2;
    while (endR + 1 < rows.length && String(rows[endR + 1]?.cells[colId] ?? '').trim() !== '') {
      endR += 1;
    }
    if (endR > selRange.r2) {
      applyFillHandle(endR, selRange.c2);
    }
  }, [selRange, cols, rows, applyFillHandle]);

  // Track fill-handle dragging via window pointermove + elementFromPoint (no setPointerCapture trap!)
  const isFillDragging = fillDragging !== null;
  useEffect(() => {
    if (!isFillDragging) return;
    const onMove = (e: PointerEvent) => {
      const container = gridContainerRef.current;
      if (container) {
        const rect = container.getBoundingClientRect();
        if (e.clientY > rect.bottom - 28) container.scrollTop += 18;
        else if (e.clientY < rect.top + 36) container.scrollTop -= 18;
        if (e.clientX > rect.right - 28) container.scrollLeft += 24;
        else if (e.clientX < rect.left + 44) container.scrollLeft -= 24;
      }
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('td[data-cell-r]') as HTMLElement | null;
      if (el) {
        const nr = Number(el.dataset.cellR);
        const nc = Number(el.dataset.cellC);
        if (Number.isFinite(nr) && Number.isFinite(nc)) {
          const prev = fillDraggingRef.current;
          if (!prev || prev.targetR !== nr || prev.targetC !== nc) {
            const next = { targetR: nr, targetC: nc };
            fillDraggingRef.current = next;
            setFillDragging(next);
          }
        }
      }
    };
    const onUp = () => {
      const finalTarget = fillDraggingRef.current;
      fillDraggingRef.current = null;
      setFillDragging(null);
      if (finalTarget) {
        applyFillHandle(finalTarget.targetR, finalTarget.targetC);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [isFillDragging, applyFillHandle]);

  const handleAutoFitCol = useCallback(
    (colId: string) => {
      const col = cols.find((c) => c.id === colId);
      if (!col) return;
      let maxLen = col.header.length;
      rows.forEach((r) => {
        const val = String(evalCache.get(cellKey(r.id, colId)) ?? r.cells[colId] ?? '');
        if (val.length > maxLen) maxLen = val.length;
      });
      const width = Math.max(72, Math.min(420, Math.round(maxLen * 8 + 28)));
      updateActiveSheet(
        (s) => ({ ...s, cols: s.cols.map((c) => (c.id === colId ? { ...c, width } : c)) }),
        false
      );
    },
    [cols, rows, evalCache, updateActiveSheet]
  );

  // Build formatted matrix for copy or sharing (supports contiguous & non-contiguous Ctrl selection)
  const buildFormattedExport = useCallback(
    (format: 'tsv' | 'csv' | 'markdown', scope: 'selection' | 'sheet', rawFormulas = false) => {
      const coords =
        scope === 'sheet'
          ? rows.flatMap((_, r) => cols.map((__, c) => ({ r, c })))
          : getSelectedCoords();
      if (!coords.length) return '';

      const selectedSet = new Set(coords.map((pt) => `${pt.r}:${pt.c}`));
      const uniqueRows = Array.from(new Set(coords.map((pt) => pt.r))).sort((a, b) => a - b);
      const uniqueCols = Array.from(new Set(coords.map((pt) => pt.c))).sort((a, b) => a - b);

      const matrix: string[][] = [];
      if (scope === 'sheet') {
        matrix.push(uniqueCols.map((c) => cols[c]?.header ?? ''));
      }
      for (const r of uniqueRows) {
        const row = rows[r];
        if (!row) continue;
        matrix.push(
          uniqueCols.map((c) => {
            if (!selectedSet.has(`${r}:${c}`)) return '';
            const col = cols[c];
            if (!col) return '';
            const raw = row.cells[col.id] ?? '';
            const computed = evalCache.get(cellKey(row.id, col.id)) ?? raw;
            return String(rawFormulas && raw.startsWith('=') ? raw : formatComputed(computed, formats[cellKey(row.id, col.id)]?.numFormat));
          })
        );
      }

      if (format === 'tsv') {
        return matrix.map((line) => line.join('\t')).join('\n');
      }
      if (format === 'csv') {
        const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
        return matrix.map((line) => line.map(esc).join(',')).join('\n');
      }
      // Markdown table
      if (!matrix.length) return '';
      const escMd = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
      const header = scope === 'sheet' ? matrix[0] : uniqueCols.map((c) => cols[c]?.header ?? colIndexToLetter(c));
      const body = scope === 'sheet' ? matrix.slice(1) : matrix;
      return [
        `| ${header.map(escMd).join(' | ')} |`,
        `| ${header.map(() => '---').join(' | ')} |`,
        ...body.map((line) => `| ${line.map(escMd).join(' | ')} |`),
      ].join('\n');
    },
    [rows, cols, getSelectedCoords, evalCache, formats]
  );

  const sharePayload = useMemo(
    () => (shareOpen ? buildFormattedExport(shareFormat, shareScope, false) : ''),
    [shareOpen, shareFormat, shareScope, buildFormattedExport]
  );

  const tempReportData = useMemo(() => {
    if (!tempReportOpen) {
      return {
        headers: [] as string[],
        rows: [] as string[][],
        stats: [] as Array<{ label: string; sum: number; avg: number; min: number; max: number; count: number }>,
        markdown: '',
        csv: '',
      };
    }

    let colIndices: number[] = [];
    let rowIndices: number[] = [];
    let selectedSet: Set<string> | null = null;

    if (tempReportScope === 'selection') {
      const coords = getSelectedCoords();
      if (coords.length > 0) {
        rowIndices = Array.from(new Set(coords.map((p) => p.r))).sort((a, b) => a - b);
        colIndices = Array.from(new Set(coords.map((p) => p.c))).sort((a, b) => a - b);
        selectedSet = new Set(coords.map((p) => `${p.r}:${p.c}`));
      }
    }
    if (rowIndices.length === 0 || colIndices.length === 0) {
      rowIndices = visibleRowIndices;
      colIndices = visibleCols.map((vc) => vc.cIdx);
      selectedSet = null;
    }

    const headers = colIndices.map((c) => cols[c]?.header ?? colIndexToLetter(c));
    const reportRows = rowIndices.map((r) => {
      const row = rows[r];
      return colIndices.map((c) => {
        if (!row) return '';
        if (selectedSet && !selectedSet.has(`${r}:${c}`)) return '';
        const col = cols[c];
        if (!col) return '';
        const k = cellKey(row.id, col.id);
        const raw = row.cells[col.id] ?? '';
        const computed = evalCache.get(k) ?? raw;
        return String(formatComputed(computed, formats[k]?.numFormat));
      });
    });

    const stats: Array<{ label: string; sum: number; avg: number; min: number; max: number; count: number }> = [];
    headers.forEach((label, idx) => {
      const nums: number[] = [];
      for (const r of reportRows) {
        const rawCell = r[idx] ?? '';
        const cleaned = rawCell.replace(/[$,€£¥%\s]/g, '');
        if (!cleaned) continue;
        const n = Number(cleaned);
        if (Number.isFinite(n)) nums.push(n);
      }
      if (nums.length > 0) {
        const sum = nums.reduce((a, b) => a + b, 0);
        stats.push({
          label,
          sum,
          avg: sum / nums.length,
          min: Math.min(...nums),
          max: Math.max(...nums),
          count: nums.length,
        });
      }
    });

    const escMd = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
    const markdown = headers.length
      ? [
          `# ${tempReportTitle || 'Report'}`,
          tempReportSubtitle ? `*${tempReportSubtitle}*` : '',
          tempReportNotes ? `\n${tempReportNotes}\n` : '',
          `| ${headers.map(escMd).join(' | ')} |`,
          `| ${headers.map(() => '---').join(' | ')} |`,
          ...reportRows.map((line) => `| ${line.map(escMd).join(' | ')} |`),
        ]
          .filter(Boolean)
          .join('\n')
      : '';

    const escCsv = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    const csv = headers.length
      ? [headers.map(escCsv).join(','), ...reportRows.map((line) => line.map(escCsv).join(','))].join('\n')
      : '';

    return { headers, rows: reportRows, stats, markdown, csv };
  }, [
    tempReportOpen,
    tempReportScope,
    tempReportTitle,
    tempReportSubtitle,
    tempReportNotes,
    getSelectedCoords,
    visibleRowIndices,
    visibleCols,
    rows,
    cols,
    evalCache,
    formats,
  ]);

  const handleDownloadTempReportCsv = () => {
    if (!tempReportData.csv) return;
    const blob = new Blob([tempReportData.csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(tempReportTitle || 'temp_report').replace(/[^a-z0-9_-]+/gi, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.('Report CSV downloaded');
  };

  const handlePrintTempReport = () => {
    const escHtml = (s: string) =>
      s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    const kpiHtml =
      tempReportShowStats && tempReportData.stats.length > 0
        ? `<div class="kpis">
            <div class="kpi"><div class="kpi-label">Rows</div><div class="kpi-val">${tempReportData.rows.length.toLocaleString()}</div></div>
            <div class="kpi"><div class="kpi-label">Columns</div><div class="kpi-val">${tempReportData.headers.length.toLocaleString()}</div></div>
            ${tempReportData.stats
              .slice(0, 6)
              .map(
                (st) =>
                  `<div class="kpi"><div class="kpi-label">${escHtml(st.label)} (Sum)</div><div class="kpi-val">${Number(st.sum.toFixed(2)).toLocaleString()}</div><div class="kpi-sub">Avg ${Number(st.avg.toFixed(2)).toLocaleString()} · n=${st.count}</div></div>`
              )
              .join('')}
          </div>`
        : '';

    const html = `<!doctype html><html><head><meta charset="utf-8" /><title>${escHtml(
      tempReportTitle || 'Temporary Report'
    )}</title><style>
      @page { size: ${tempReportPageSize} ${tempReportOrientation}; margin: 14mm; }
      * { box-sizing: border-box; }
      body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; padding: 0; font-size: 11px; }
      .header { border-bottom: 2px solid #2563eb; padding-bottom: 10px; margin-bottom: 14px; }
      .title { font-size: 20px; font-weight: 800; margin: 0 0 3px; }
      .subtitle { font-size: 12px; color: #475569; margin: 0; }
      .meta { font-size: 10px; color: #64748b; margin-top: 6px; }
      .notes { background: #f8fafc; border-left: 3px solid #2563eb; padding: 8px 12px; margin: 12px 0; white-space: pre-wrap; font-size: 11px; }
      .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 8px; margin-bottom: 14px; }
      .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 10px; background: #f8fafc; }
      .kpi-label { font-size: 9px; text-transform: uppercase; letter-spacing: 0.04em; color: #64748b; font-weight: 700; }
      .kpi-val { font-size: 15px; font-weight: 800; color: #0f172a; margin-top: 2px; }
      .kpi-sub { font-size: 9px; color: #64748b; margin-top: 2px; }
      table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 10px; }
      thead { display: table-header-group; }
      tr { page-break-inside: avoid; }
      th { background: #f1f5f9; color: #0f172a; text-align: left; font-weight: 700; border: 1px solid #cbd5e1; padding: 5px 6px; }
      td { border: 1px solid #e2e8f0; padding: 4px 6px; vertical-align: top; word-break: break-word; }
      tbody tr:nth-child(even) { background: #f8fafc; }
      .footer { margin-top: 14px; padding-top: 8px; border-top: 1px solid #e2e8f0; font-size: 9px; color: #64748b; display: flex; justify-content: space-between; }
    </style></head><body>
      <div class="header">
        <div class="title">${escHtml(tempReportTitle || 'Temporary Report')}</div>
        ${tempReportSubtitle ? `<div class="subtitle">${escHtml(tempReportSubtitle)}</div>` : ''}
        <div class="meta">Generated ${escHtml(new Date().toLocaleString())} · Source: ${escHtml(library.name)} / ${escHtml(sheet.name)}</div>
      </div>
      ${tempReportNotes ? `<div class="notes">${escHtml(tempReportNotes)}</div>` : ''}
      ${kpiHtml}
      <table>
        <thead><tr>${tempReportData.headers.map((h) => `<th>${escHtml(h)}</th>`).join('')}</tr></thead>
        <tbody>${tempReportData.rows
          .map((row) => `<tr>${row.map((cell) => `<td>${escHtml(cell)}</td>`).join('')}</tr>`)
          .join('')}</tbody>
      </table>
      <div class="footer"><span>Temporary Report Workspace (read-only snapshot)</span><span>${tempReportData.rows.length} rows × ${tempReportData.headers.length} columns</span></div>
    </body></html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const cleanup = () => {
      setTimeout(() => {
        iframe.remove();
      }, 1500);
    };
    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        // ignore print errors in sandboxed iframes
      } finally {
        cleanup();
      }
    };
    iframe.srcdoc = html;
    onNotify?.(`Preparing ${tempReportPageSize} ${tempReportOrientation} report for print/PDF`);
  };

  const handleCopy = useCallback(
    async (cut = false) => {
      const txt = buildFormattedExport('tsv', 'selection', true);
      setCopiedText(txt);
      try {
        await navigator.clipboard.writeText(txt);
      } catch {
        // fallback internal clipboard
      }
      if (cut) clearSelectionContents();
      onNotify?.(`${cut ? 'Cut' : 'Copied'} ${activeRefLabel}`);
    },
    [buildFormattedExport, activeRefLabel, clearSelectionContents, onNotify]
  );

  const handlePaste = useCallback(async () => {
    let text = copiedText;
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) text = clip;
    } catch {
      // fallback internal clipboard
    }
    if (!text) return;
    const matrix = text.replace(/\r\n/g, '\n').split('\n').map((l) => l.split('\t'));
    updateActiveSheet((s) => {
      const nextRows = [...s.rows];
      matrix.forEach((rVals, dr) => {
        const rr = anchor.r + dr;
        if (rr >= nextRows.length) {
          const blankCells: Record<string, string> = {};
          s.cols.forEach((col) => {
            blankCells[col.id] = '';
          });
          nextRows.push({ id: uid('xrow'), height: DEFAULT_ROW_HEIGHT, cells: blankCells });
        }
        const updatedCells = { ...nextRows[rr].cells };
        rVals.forEach((v, dc) => {
          const cc = anchor.c + dc;
          if (cc < s.cols.length) updatedCells[s.cols[cc].id] = v;
        });
        nextRows[rr] = { ...nextRows[rr], cells: updatedCells };
      });
      return { ...s, rows: nextRows };
    });
    onNotify?.(`Pasted ${matrix.length} row(s) at ${colIndexToLetter(anchor.c)}${anchor.r + 1}`);
  }, [copiedText, anchor, updateActiveSheet, onNotify]);

  // Row & Column Mutations
  const insertRowAt = (idx: number) => {
    updateActiveSheet((s) => {
      const cells: Record<string, string> = {};
      s.cols.forEach((c) => {
        cells[c.id] = '';
      });
      const nextRows = [...s.rows];
      nextRows.splice(idx, 0, { id: uid('xrow'), height: DEFAULT_ROW_HEIGHT, cells });
      return { ...s, rows: nextRows };
    });
  };

  const deleteSelectedRows = () => {
    if (rows.length <= 1) return;
    updateActiveSheet((s) => {
      const nextRows = s.rows.filter((_, i) => i < selRange.r1 || i > selRange.r2);
      return nextRows.length ? { ...s, rows: nextRows } : s;
    });
    const nextR = Math.max(0, Math.min(selRange.r1, rows.length - 2));
    setAnchor({ r: nextR, c: anchor.c });
    setFocus({ r: nextR, c: anchor.c });
  };

  const insertColAt = (idx: number) => {
    const newCol: SheetCol = {
      id: uid('xcol'),
      header: `Column ${cols.length + 1}`,
      width: 130,
    };
    updateActiveSheet((s) => {
      const nextCols = [...s.cols];
      nextCols.splice(idx, 0, newCol);
      const nextRows = s.rows.map((r) => ({ ...r, cells: { ...r.cells, [newCol.id]: '' } }));
      return { ...s, cols: nextCols, rows: nextRows };
    });
  };

  const deleteSelectedCols = () => {
    if (cols.length <= 1) return;
    const removeIds = new Set(
      cols.slice(selRange.c1, selRange.c2 + 1).map((c) => c.id)
    );
    updateActiveSheet((s) => {
      const nextCols = s.cols.filter((c) => !removeIds.has(c.id));
      if (!nextCols.length) return s;
      const nextRows = s.rows.map((r) => {
        const nextCells = { ...r.cells };
        removeIds.forEach((id) => delete nextCells[id]);
        return { ...r, cells: nextCells };
      });
      return { ...s, cols: nextCols, rows: nextRows };
    });
    const nextC = Math.max(0, Math.min(selRange.c1, cols.length - 2));
    setAnchor({ r: anchor.r, c: nextC });
    setFocus({ r: anchor.r, c: nextC });
  };

  const toggleSortCol = (colId: string, forceDir?: 'asc' | 'desc') => {
    setSortState((prev) => {
      if (forceDir) return { colId, dir: forceDir };
      if (!prev || prev.colId !== colId) return { colId, dir: 'asc' };
      if (prev.dir === 'asc') return { colId, dir: 'desc' };
      return null;
    });
  };

  const handleAutoMath = useCallback(
    (fnName = 'SUM') => {
      // Look up contiguous numeric cells directly above
      let startR = anchor.r - 1;
      while (startR >= 0) {
        const v = evalCache.get(cellKey(rows[startR].id, cols[anchor.c].id));
        if (parseNumeric(v) === null) break;
        startR -= 1;
      }
      const letter = colIndexToLetter(anchor.c);
      let formula = '';
      if (startR < anchor.r - 1) {
        formula = `=${fnName}(${letter}${startR + 2}:${letter}${anchor.r})`;
      } else {
        // Otherwise look left
        let startC = anchor.c - 1;
        while (startC >= 0) {
          const v = evalCache.get(cellKey(rows[anchor.r].id, cols[startC].id));
          if (parseNumeric(v) === null) break;
          startC -= 1;
        }
        if (startC < anchor.c - 1) {
          formula = `=${fnName}(${colIndexToLetter(startC + 1)}${anchor.r + 1}:${colIndexToLetter(anchor.c - 1)}${anchor.r + 1})`;
        } else {
          formula = `=${fnName}(${letter}1:${letter}${Math.max(1, anchor.r)})`;
        }
      }
      setEditing({ r: anchor.r, c: anchor.c, draft: formula });
      setEditCaret(formula.length);
      requestAnimationFrame(() => formulaInputRef.current?.focus());
    },
    [anchor.r, anchor.c, evalCache, rows, cols]
  );

  const handleAutoSum = useCallback(() => handleAutoMath('SUM'), [handleAutoMath]);

  const handleReplaceAll = () => {
    const q = findQuery;
    if (!q) return;
    let count = 0;
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(escaped, 'gi');
    updateActiveSheet((s) => {
      const nextRows = s.rows.map((r) => {
        const nextCells = { ...r.cells };
        s.cols.forEach((c) => {
          const cur = nextCells[c.id] ?? '';
          if (re.test(cur)) {
            re.lastIndex = 0;
            nextCells[c.id] = cur.replace(re, () => {
              count += 1;
              return replaceQuery;
            });
          }
        });
        return { ...r, cells: nextCells };
      });
      return { ...s, rows: nextRows };
    });
    onNotify?.(`Replaced ${count} occurrence(s).`);
  };

  const handleResetWorkspace = () => {
    setSheets([buildInitialSheet(library, records)]);
    setActiveSheetIdx(0);
    setUndoStack([]);
    setRedoStack([]);
    setAnchor({ r: 0, c: 0 });
    setFocus({ r: 0, c: 0 });
    setExtraCells(new Set());
    setHiddenColIds(new Set());
    setFrozenRows(0);
    setFrozenCols(0);
    setEditing(null);
    setFilterText('');
    setSortState(null);
    setDirty(false);
    setConfirmReset(false);
    onNotify?.('Workspace reset to original library data.');
  };

  const handleExportCsv = () => {
    const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    const hasColHeaders = cols.some((c) => (c.header || '').trim() !== '');
    const lines: string[] = [];
    if (hasColHeaders) {
      lines.push(cols.map((c) => esc(c.header)).join(','));
    }
    visibleRowIndices.forEach((rIdx) => {
      const row = rows[rIdx];
      lines.push(
        cols
          .map((c) => {
            const k = cellKey(row.id, c.id);
            const v = evalCache.get(k) ?? row.cells[c.id] ?? '';
            return esc(formatComputed(v, formats[k]?.numFormat));
          })
          .join(',')
      );
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sheet.name.toLowerCase().replace(/\s+/g, '_')}_workspace.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.('Exported active sheet as CSV.');
  };

  const handleExportXlsx = () => {
    try {
      const wb = XLSX.utils.book_new();
      sheets.forEach((sh) => {
        const hasColHeaders = sh.cols.some((c) => (c.header || '').trim() !== '');
        const rowOffset = hasColHeaders ? 1 : 0;
        const aoa: (string | number)[][] = hasColHeaders ? [sh.cols.map((c) => c.header)] : [];
        sh.rows.forEach((r) => {
          aoa.push(
            sh.cols.map((c) => {
              const raw = r.cells[c.id] ?? '';
              if (raw.startsWith('=')) return '';
              const n = raw.trim() !== '' ? Number(raw.replace(/,/g, '')) : NaN;
              return Number.isFinite(n) && !raw.includes('/') && !raw.includes('-') ? n : raw;
            })
          );
        });
        const ws = XLSX.utils.aoa_to_sheet(aoa);
        // Attach live formulas shifted by rowOffset only if separate column headers exist
        sh.rows.forEach((r, rIdx) => {
          sh.cols.forEach((c, cIdx) => {
            const raw = r.cells[c.id] ?? '';
            if (raw.startsWith('=')) {
              const addr = XLSX.utils.encode_cell({ r: rIdx + rowOffset, c: cIdx });
              ws[addr] = { t: 'n', f: raw.slice(1) };
            }
          });
        });
        if (sh.merges?.length) {
          ws['!merges'] = sh.merges.map((m) => ({
            s: { r: m.r1 + rowOffset, c: m.c1 },
            e: { r: m.r2 + rowOffset, c: m.c2 },
          }));
        }
        ws['!cols'] = sh.cols.map((c) => ({ wpx: Math.max(60, c.width || 120) }));
        ws['!rows'] = hasColHeaders
          ? [{ hpx: 28 }, ...sh.rows.map((r) => ({ hpx: Math.max(22, r.height || DEFAULT_ROW_HEIGHT) }))]
          : sh.rows.map((r) => ({ hpx: Math.max(22, r.height || DEFAULT_ROW_HEIGHT) }));
        const safeName = (sh.name || 'Sheet').slice(0, 31).replace(/[\\/?*[\]:]/g, '_');
        XLSX.utils.book_append_sheet(wb, ws, safeName);
      });
      const base = (library.name || 'fieldbase').toLowerCase().replace(/\s+/g, '_');
      XLSX.writeFile(wb, `${base}_workbook.xlsx`);
      onNotify?.(`Exported ${sheets.length} sheet(s) to .xlsx with formulas & merges.`);
    } catch {
      onNotify?.('Could not export .xlsx workbook.');
    }
  };

  const handleImportWorkbook = async (file: File) => {
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      if (!wb.SheetNames.length) {
        onNotify?.('No sheets found in the imported file.');
        return;
      }
      const importedSheets: SheetState[] = wb.SheetNames.map((name, sIdx) => {
        const ws = wb.Sheets[name];
        const ref = ws['!ref'] ? XLSX.utils.decode_range(ws['!ref']) : { s: { r: 0, c: 0 }, e: { r: 0, c: 0 } };
        const numCols = Math.max(1, ref.e.c - ref.s.c + 1);
        const colWidths = ws['!cols'] || [];
        const newCols: SheetCol[] = Array.from({ length: numCols }, (_, ci) => {
          const wpx = colWidths[ci]?.wpx;
          return {
            id: uid('col'),
            header: '',
            width: wpx && wpx >= 50 ? Math.round(wpx) : 130,
          };
        });
        const newRows: SheetRow[] = [];
        const newFormats: Record<string, CellFormat> = {};
        for (let r = ref.s.r; r <= ref.e.r; r += 1) {
          const rowId = uid('row');
          const cells: Record<string, string> = {};
          newCols.forEach((col, ci) => {
            const addr = XLSX.utils.encode_cell({ r, c: ref.s.c + ci });
            const cell = ws[addr];
            if (cell?.f) cells[col.id] = `=${cell.f}`;
            else if (cell?.v !== undefined && cell.v !== null) cells[col.id] = String(cell.v);
            else cells[col.id] = '';
            if (r === ref.s.r && cells[col.id] !== '') {
              newFormats[cellKey(rowId, col.id)] = buildHeaderRowFormat();
            }
          });
          newRows.push({ id: rowId, height: DEFAULT_ROW_HEIGHT, cells });
        }
        if (newRows.length === 0) {
          newRows.push({ id: uid('row'), height: DEFAULT_ROW_HEIGHT, cells: Object.fromEntries(newCols.map((c) => [c.id, ''])) });
        }
        const merges: SheetMerge[] = (ws['!merges'] || []).map((m) => ({
          r1: Math.max(0, m.s.r - ref.s.r),
          c1: Math.max(0, m.s.c - ref.s.c),
          r2: Math.max(0, m.e.r - ref.s.r),
          c2: Math.max(0, m.e.c - ref.s.c),
        }));
        return {
          id: uid(`sh${sIdx}`),
          name: name.slice(0, 31) || `Sheet ${sIdx + 1}`,
          cols: newCols,
          rows: newRows,
          formats: newFormats,
          condRules: [],
          merges,
          validations: {},
          notes: {},
          charts: [],
        };
      });
      setSheets(importedSheets);
      setActiveSheetIdx(0);
      setAnchor({ r: 0, c: 0 });
      setFocus({ r: 0, c: 0 });
      setColFilters({});
      setSortState(null);
      setDirty(true);
      onNotify?.(`Imported ${importedSheets.length} sheet(s) from ${file.name}.`);
    } catch {
      onNotify?.('Failed to import workbook. Please choose a valid .xlsx, .ods, or .csv file.');
    }
  };

  const addNewSheet = () => {
    const nextNum = sheets.length + 1;
    const blank = buildBlankSheet(`Sheet ${nextNum}`);
    setSheets((prev) => [...prev, blank]);
    setActiveSheetIdx(sheets.length);
    setAnchor({ r: 0, c: 0 });
    setFocus({ r: 0, c: 0 });
    setExtraCells(new Set());
    setEditing(null);
    setDirty(true);
  };

  const deleteSheet = (idx: number) => {
    if (sheets.length <= 1) return;
    setSheets((prev) => prev.filter((_, i) => i !== idx));
    setActiveSheetIdx((cur) => Math.max(0, Math.min(cur >= idx ? cur - 1 : cur, sheets.length - 2)));
    setAnchor({ r: 0, c: 0 });
    setFocus({ r: 0, c: 0 });
    setEditing(null);
    setDirty(true);
  };

  // Precompute duplicate counts & column averages for conditional formatting
  const condColStats = useMemo(() => {
    const countsByCol = new Map<string, Map<string, number>>();
    const avgByCol = new Map<string, number>();
    const allCounts = new Map<string, number>();
    const allNums: number[] = [];

    for (const col of cols) {
      const cmap = new Map<string, number>();
      const nums: number[] = [];
      for (const row of rows) {
        const v = evalCache.get(cellKey(row.id, col.id)) ?? row.cells[col.id] ?? '';
        const norm = String(v ?? '').trim().toLowerCase();
        if (norm) {
          cmap.set(norm, (cmap.get(norm) || 0) + 1);
          allCounts.set(norm, (allCounts.get(norm) || 0) + 1);
        }
        const n = parseNumeric(v);
        if (n !== null) {
          nums.push(n);
          allNums.push(n);
        }
      }
      countsByCol.set(col.id, cmap);
      if (nums.length > 0) {
        avgByCol.set(col.id, nums.reduce((a, b) => a + b, 0) / nums.length);
      }
    }
    const globalAvg = allNums.length > 0 ? allNums.reduce((a, b) => a + b, 0) / allNums.length : null;
    return { countsByCol, avgByCol, allCounts, globalAvg };
  }, [cols, rows, evalCache]);

  // Matches conditional formatting rules (supports column, all columns, or multi-selected cells)
  const matchesCondRule = (rule: CondRule, val: EvalVal, colId: string, cKey?: string): boolean => {
    if (rule.colId === '__selection__') {
      if (!cKey || !rule.cellKeys?.includes(cKey)) return false;
    } else if (rule.colId !== '__all__' && rule.colId !== colId) {
      return false;
    }
    const str = String(val ?? '');
    const norm = str.trim().toLowerCase();
    const rv = (rule.value || '').toLowerCase();
    if (rule.op === 'empty') return norm === '';
    if (rule.op === 'is_not_empty') return norm !== '';
    if (rule.op === 'is_error') {
      return /^#(DIV\/0!|ERR!|REF!|VALUE!|NAME\?|N\/A|CYCLE!)$/.test(str);
    }
    if (rule.op === 'duplicate') {
      if (!norm) return false;
      const cmap = rule.colId === '__all__' ? condColStats.allCounts : condColStats.countsByCol.get(colId);
      return (cmap?.get(norm) || 0) > 1;
    }
    if (rule.op === 'unique') {
      if (!norm) return false;
      const cmap = rule.colId === '__all__' ? condColStats.allCounts : condColStats.countsByCol.get(colId);
      return (cmap?.get(norm) || 0) === 1;
    }
    if (rule.op === 'contains') return str.toLowerCase().includes(rv);
    if (rule.op === 'not_contains') return !str.toLowerCase().includes(rv);
    if (rule.op === 'starts_with') return str.toLowerCase().startsWith(rv);
    if (rule.op === 'ends_with') return str.toLowerCase().endsWith(rv);
    const nVal = parseNumeric(val);
    if (rule.op === 'above_avg') {
      const avg = rule.colId === '__all__' ? condColStats.globalAvg : condColStats.avgByCol.get(colId);
      return nVal !== null && avg !== undefined && avg !== null && nVal > avg;
    }
    if (rule.op === 'below_avg') {
      const avg = rule.colId === '__all__' ? condColStats.globalAvg : condColStats.avgByCol.get(colId);
      return nVal !== null && avg !== undefined && avg !== null && nVal < avg;
    }
    const nRule = parseNumeric(rule.value);
    if (rule.op === 'between') {
      const nRule2 = parseNumeric(rule.value2 ?? '');
      if (nVal === null || nRule === null || nRule2 === null) return false;
      const lo = Math.min(nRule, nRule2);
      const hi = Math.max(nRule, nRule2);
      return nVal >= lo && nVal <= hi;
    }
    if (rule.op === 'gt') return nVal !== null && nRule !== null && nVal > nRule;
    if (rule.op === 'gte') return nVal !== null && nRule !== null && nVal >= nRule;
    if (rule.op === 'lt') return nVal !== null && nRule !== null && nVal < nRule;
    if (rule.op === 'lte') return nVal !== null && nRule !== null && nVal <= nRule;
    if (rule.op === 'eq') {
      return nVal !== null && nRule !== null
        ? nVal === nRule
        : norm === rv.trim();
    }
    if (rule.op === 'neq') {
      return nVal !== null && nRule !== null
        ? nVal !== nRule
        : norm !== rv.trim();
    }
    return false;
  };

  // Keyboard shortcuts across the spreadsheet grid
  const handleGridKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const inInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      if (inInput && editing) return;
      e.preventDefault();
      if (e.shiftKey) handleRedo();
      else handleUndo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      handleRedo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      setFindOpen((o) => !o);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === '`') {
      e.preventDefault();
      setShowFormulas((v) => !v);
      return;
    }
    if (inInput) return;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      void handleCopy(false);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x') {
      e.preventDefault();
      void handleCopy(true);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
      e.preventDefault();
      void handlePaste();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      setAnchor({ r: 0, c: 0 });
      setFocus({ r: Math.max(0, rows.length - 1), c: Math.max(0, cols.length - 1) });
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      applyFormatToSelection({ bold: !activeFmt.bold });
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      applyFormatToSelection({ italic: !activeFmt.italic });
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'u') {
      e.preventDefault();
      applyFormatToSelection({ underline: !activeFmt.underline });
      return;
    }

    const move = (dr: number, dc: number) => {
      const base = e.shiftKey ? focus : anchor;
      const nr = Math.max(0, Math.min(rows.length - 1, base.r + dr));
      const nc = Math.max(0, Math.min(cols.length - 1, base.c + dc));
      setExtraCells(new Set());
      if (e.shiftKey) setFocus({ r: nr, c: nc });
      else {
        setAnchor({ r: nr, c: nc });
        setFocus({ r: nr, c: nc });
      }
    };

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      move(1, 0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      move(-1, 0);
    } else if (e.key === 'ArrowRight' || e.key === 'Tab') {
      e.preventDefault();
      move(0, e.shiftKey && e.key === 'Tab' ? -1 : 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      move(0, -1);
    } else if (e.key === 'Enter' || e.key === 'F2') {
      e.preventDefault();
      setEditing({ r: anchor.r, c: anchor.c, draft: activeRawValue });
      setEditCaret(activeRawValue.length);
      requestAnimationFrame(() => cellInputRef.current?.focus());
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      clearSelectionContents();
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      setEditing({ r: anchor.r, c: anchor.c, draft: e.key });
      setEditCaret(1);
      requestAnimationFrame(() => cellInputRef.current?.focus());
    }
  };

  const handleCellPointerDown = (rIdx: number, cIdx: number, e: React.PointerEvent) => {
    if (e.button === 2) return; // right-click handled by contextMenu
    // Format Painter mode!
    if (formatPainter) {
      setAnchor({ r: rIdx, c: cIdx });
      setFocus({ r: rIdx, c: cIdx });
      const row = rows[rIdx];
      const col = cols[cIdx];
      if (row && col) {
        updateActiveSheet((s) => ({
          ...s,
          formats: { ...s.formats, [cellKey(row.id, col.id)]: { ...formatPainter } },
        }));
      }
      setFormatPainter(null);
      onNotify?.('Applied copied formatting');
      return;
    }

    // While editing a formula, tapping a cell inserts its reference!
    if (editing && editing.draft.startsWith('=') && (editing.r !== rIdx || editing.c !== cIdx)) {
      if (shouldInsertRefOnClick(editing.draft, editCaret || editing.draft.length)) {
        e.preventDefault();
        const ref = `${colIndexToLetter(cIdx)}${rIdx + 1}`;
        insertRefIntoFormula(ref);
        return;
      }
      commitEdit();
    } else if (editing && (editing.r !== rIdx || editing.c !== cIdx)) {
      commitEdit();
    }

    if (e.ctrlKey || e.metaKey || multiSelectMode) {
      // Non-contiguous multi-select (supports both click-to-toggle AND drag-to-select ranges!)
      const nextSet = new Set<string>(extraCells);
      if (nextSet.size === 0) {
        for (let r = selRange.r1; r <= selRange.r2; r += 1) {
          for (let c = selRange.c1; c <= selRange.c2; c += 1) {
            nextSet.add(`${r}:${c}`);
          }
        }
      }
      const key = `${rIdx}:${cIdx}`;
      const wasSelected = nextSet.has(key) && nextSet.size > 1;
      const mode: 'add' | 'remove' = wasSelected ? 'remove' : 'add';
      multiDragRef.current = {
        baseSet: new Set(nextSet),
        startR: rIdx,
        startC: cIdx,
        mode,
      };
      if (wasSelected) {
        nextSet.delete(key);
        const first = Array.from(nextSet)[0];
        if (first) {
          const [fr, fc] = first.split(':').map(Number);
          setAnchor({ r: fr, c: fc });
          setFocus({ r: fr, c: fc });
        }
      } else {
        nextSet.add(key);
        setAnchor({ r: rIdx, c: cIdx });
        setFocus({ r: rIdx, c: cIdx });
      }
      setExtraCells(nextSet);
      dragPointerRef.current = { x: e.clientX, y: e.clientY };
      setDraggingSel(true);
    } else if (e.shiftKey || rangeSelectMode) {
      multiDragRef.current = null;
      setExtraCells(new Set());
      setFocus({ r: rIdx, c: cIdx });
      dragPointerRef.current = { x: e.clientX, y: e.clientY };
      setDraggingSel(true);
    } else {
      multiDragRef.current = null;
      setExtraCells(new Set());
      setAnchor({ r: rIdx, c: cIdx });
      setFocus({ r: rIdx, c: cIdx });
      dragPointerRef.current = { x: e.clientX, y: e.clientY };
      setDraggingSel(true);
    }
    gridContainerRef.current?.focus({ preventScroll: true });
  };

  const getHighlightForCell = (rIdx: number, cIdx: number): string | null => {
    for (let i = activeRefTokens.length - 1; i >= 0; i -= 1) {
      const t = activeRefTokens[i];
      if (rIdx >= t.r1 && rIdx <= t.r2 && cIdx >= t.c1 && cIdx <= t.c2) {
        return t.color;
      }
    }
    return null;
  };

  const jumpToMatch = (idx: number) => {
    if (!findMatches.length) return;
    const safe = ((idx % findMatches.length) + findMatches.length) % findMatches.length;
    setFindIdx(safe);
    const hit = findMatches[safe];
    setAnchor(hit);
    setFocus(hit);
  };

  return (
    <div
      ref={rootRef}
      className="flex flex-col h-full min-h-0 bg-[var(--bg-canvas)] min-w-0 select-none"
      onKeyDown={handleGridKeyDown}
    >
      {/* Temporary Workspace Banner (single horizontal scrollable row on mobile) */}
      <div className="px-3 sm:px-4 py-1.5 bg-amber-500/10 border-b border-amber-500/30 flex flex-nowrap overflow-x-auto items-center justify-between gap-2 text-[11.5px] shrink-0 min-w-0">
        <div className="flex items-center gap-1.5 text-amber-800 dark:text-amber-300 font-medium shrink-0 whitespace-nowrap">
          <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
          <span>Temporary Excel Workspace — stays local (never saves to DB)</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setWbSaveOpen(true)}
            className="h-6 px-2 rounded-md border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            title="Save workbook to Excel Workbooks hub (not database)"
          >
            <Save className="w-3 h-3" /> Save
          </button>
          <button
            type="button"
            onClick={() => {
              setShareScope(getSelectedCoords().length > 1 ? 'selection' : 'sheet');
              setShareCopied(false);
              setShareOpen(true);
            }}
            className="h-6 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            title="Share selected cells or full sheet"
          >
            <Share2 className="w-3 h-3" /> Share
          </button>
          <input
            ref={importFileRef}
            type="file"
            accept=".xlsx,.xls,.ods,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImportWorkbook(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
              setOpenMenu((cur) =>
                cur?.id === 'chart'
                  ? null
                  : {
                      id: 'chart',
                      x: Math.max(8, Math.min(window.innerWidth - 260, rect.left)),
                      y: Math.min(rect.bottom + 6, window.innerHeight - 300),
                    }
              );
            }}
            className={`h-6 px-2 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
              openMenu?.id === 'chart'
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
            }`}
            title="Insert chart from range or multi-selected cells (side panel or workspace)"
          >
            <BarChart3 className="w-3 h-3" /> Chart <ChevronDown className="w-2.5 h-2.5 opacity-70" />
          </button>
          <button
            type="button"
            onClick={() => importFileRef.current?.click()}
            className="h-6 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            title="Import .xlsx, .xls, .ods, or .csv into temporary workspace"
          >
            <Upload className="w-3 h-3" /> Import
          </button>
          <button
            type="button"
            onClick={handleExportXlsx}
            className="h-6 px-2 rounded-md border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            title="Export all sheets as real .xlsx workbook with formulas & formatting"
          >
            <Download className="w-3 h-3" /> .xlsx
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="h-6 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3 h-3" /> CSV
          </button>
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => (dirty ? setConfirmReset(true) : handleResetWorkspace())}
              className="h-6 px-2 rounded-md border border-amber-500/40 bg-[var(--bg-surface)] hover:bg-amber-500/15 text-[11px] font-semibold text-amber-800 dark:text-amber-300 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          ) : (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={handleResetWorkspace}
                className="h-6 px-2 rounded-md bg-[var(--danger)] text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="h-6 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] text-[11px] cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Ribbon Toolbar — compact single horizontal scrollable row with grouped dropdowns */}
      <div className="px-2 sm:px-4 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-nowrap overflow-x-auto items-center gap-1.5 shrink-0 min-w-0">
        {/* Undo / Redo */}
        <div className="inline-flex items-center rounded-md border border-[var(--border-default)] overflow-hidden shrink-0">
          <button
            type="button"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            className="h-7 w-7 flex items-center justify-center hover:bg-[var(--bg-hover)] disabled:opacity-35 text-[var(--text-secondary)] cursor-pointer"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            className="h-7 w-7 flex items-center justify-center border-l border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] disabled:opacity-35 text-[var(--text-secondary)] cursor-pointer"
            title="Redo (Ctrl+Y)"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Mobile Range & Ctrl Multi-Select Toggles (clicking again discards selection cleanly) */}
        <button
          type="button"
          onClick={() => {
            if (rangeSelectMode) {
              setRangeSelectMode(false);
              setExtraCells(new Set());
              setFocus(anchor);
            } else {
              setRangeSelectMode(true);
              setMultiSelectMode(false);
            }
          }}
          className={`h-7 px-2 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap ${
            rangeSelectMode
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
          }`}
          title="Select Range mode (tap again to clear range)"
        >
          <MousePointer2 className="w-3 h-3" /> Select
        </button>
        <button
          type="button"
          onClick={() => {
            if (multiSelectMode || extraCells.size > 1) {
              setMultiSelectMode(false);
              setExtraCells(new Set());
              setFocus(anchor);
            } else {
              setMultiSelectMode(true);
              setRangeSelectMode(false);
            }
          }}
          className={`h-7 px-2 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap ${
            multiSelectMode || extraCells.size > 1
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
          }`}
          title="Multi-select cells (tap again to deselect all)"
        >
          {multiSelectMode || extraCells.size > 1 ? (
            <>
              <X className="w-3 h-3" /> Multi{extraCells.size > 1 ? ` (${extraCells.size})` : ''}
            </>
          ) : (
            <>
              <Plus className="w-3 h-3" /> Multi
            </>
          )}
        </button>

        {/* Grouped Dropdowns (Format, Insert, View/Freeze/Hide, Data) */}
        <div className="inline-flex items-center gap-1 shrink-0 pl-1 border-l border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleRibbonMenu('format', e.currentTarget);
            }}
            className={`h-7 px-2.5 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap ${
              openMenu?.id === 'format' || formatPainter
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border-default)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            }`}
            title="Formatting: Bold, Italic, Align, Colors, Borders, Numbers"
          >
            <Bold className="w-3 h-3" /> Format <ChevronDown className="w-3 h-3 opacity-70" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleRibbonMenu('insert', e.currentTarget);
            }}
            className={`h-7 px-2.5 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap ${
              openMenu?.id === 'insert'
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border-default)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            }`}
            title="Rows, Columns & Clipboard actions"
          >
            <Table2 className="w-3 h-3" /> Edit <ChevronDown className="w-3 h-3 opacity-70" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleRibbonMenu('view', e.currentTarget);
            }}
            className={`h-7 px-2.5 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap ${
              openMenu?.id === 'view' || frozenRows > 0 || frozenCols > 0 || hiddenColIds.size > 0 || showFormulas
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border-default)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            }`}
            title="Freeze rows/columns, Hide/Show columns, Show formulas"
          >
            <Pin className="w-3 h-3" /> View
            {hiddenColIds.size > 0 ? ` (${hiddenColIds.size} hid)` : ''}
            <ChevronDown className="w-3 h-3 opacity-70" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleRibbonMenu('data', e.currentTarget);
            }}
            className={`h-7 px-2.5 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap ${
              openMenu?.id === 'data' || condRules.length > 0 || sortState
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border-default)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            }`}
            title="Sort, AutoSum, Find & Replace, Conditional Rules"
          >
            <Sigma className="w-3 h-3" /> Data <ChevronDown className="w-3 h-3 opacity-70" />
          </button>
        </div>

        {/* Quick Search / Find & More */}
        <div className="inline-flex items-center gap-1 shrink-0 pl-1 border-l border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => setFindOpen((v) => !v)}
            className={`h-7 px-2 rounded-md border text-[11px] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
              findOpen
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
            title="Find & Replace (Ctrl+F)"
          >
            <Search className="w-3 h-3" /> Find
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleRibbonMenu('math', e.currentTarget);
            }}
            className={`h-7 px-2 rounded-md border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
              openMenu?.id === 'math'
                ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                : 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]'
            }`}
            title="Insert formula function (SUM, AVERAGE, COUNT, MIN, MAX, MEDIAN...)"
          >
            <Sigma className="w-3 h-3" /> Sum <ChevronDown className="w-3 h-3 opacity-75" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
              setContextMenu({
                x: Math.max(8, Math.min(window.innerWidth - 208, rect.left)),
                y: rect.bottom + 4,
                anchorY: rect.top,
              });
            }}
            className="h-7 w-7 rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] flex items-center justify-center shrink-0 cursor-pointer"
            title="Cell actions menu"
          >
            <MoreHorizontal className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Hidden columns quick restore chip */}
        {hiddenColIds.size > 0 && (
          <button
            type="button"
            onClick={showAllCols}
            className="h-7 px-2 rounded-md border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300 text-[11px] font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
            title="Click to restore all hidden columns"
          >
            <Eye className="w-3 h-3" /> Show {hiddenColIds.size} hidden
          </button>
        )}

        {/* Filter input */}
        <div className="relative shrink-0 w-[130px] sm:w-[160px] ml-auto">
          <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-[var(--text-faint)] pointer-events-none" />
          <input
            type="search"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter rows..."
            className="w-full h-7 pl-6 pr-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[11.5px] outline-none focus:border-[var(--accent)]"
          />
        </div>
      </div>

      {/* Ribbon Fixed Dropdown Popovers (rendered in portal so overflow-x-auto never clips them) */}
      {openMenu &&
        createPortal(
          <div
            style={{ left: openMenu.x, top: openMenu.y }}
            onClick={(e) => e.stopPropagation()}
            className={`fixed z-[130] ${
              openMenu.id === 'format' ? 'w-[272px]' : openMenu.id === 'math' ? 'w-[245px]' : 'w-[240px]'
            } max-h-[min(78vh,460px)] overflow-y-auto overscroll-contain rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xl p-2 text-[12px]`}
          >
            {openMenu.id === 'format' && (
              <div className="flex flex-col gap-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-faint)] px-1">
                  Text Style
                </div>
                <div className="grid grid-cols-4 gap-1">
                  <button
                    type="button"
                    onClick={() => applyFormatToSelection({ bold: !activeFmt.bold })}
                    className={`h-8 rounded-md border flex items-center justify-center cursor-pointer ${activeFmt.bold ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]' : 'border-[var(--border-default)] hover:bg-[var(--bg-hover)]'}`}
                    title="Bold (Ctrl+B)"
                  >
                    <Bold className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormatToSelection({ italic: !activeFmt.italic })}
                    className={`h-8 rounded-md border flex items-center justify-center cursor-pointer ${activeFmt.italic ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]' : 'border-[var(--border-default)] hover:bg-[var(--bg-hover)]'}`}
                    title="Italic (Ctrl+I)"
                  >
                    <Italic className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormatToSelection({ underline: !activeFmt.underline })}
                    className={`h-8 rounded-md border flex items-center justify-center cursor-pointer ${activeFmt.underline ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]' : 'border-[var(--border-default)] hover:bg-[var(--bg-hover)]'}`}
                    title="Underline (Ctrl+U)"
                  >
                    <Underline className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormatToSelection({ strike: !activeFmt.strike })}
                    className={`h-8 rounded-md border flex items-center justify-center cursor-pointer ${activeFmt.strike ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]' : 'border-[var(--border-default)] hover:bg-[var(--bg-hover)]'}`}
                    title="Strikethrough"
                  >
                    <Strikethrough className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-faint)] px-1 pt-1">
                  Alignment &amp; Wrap
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {(['left', 'center', 'right'] as const).map((al) => (
                    <button
                      key={al}
                      type="button"
                      onClick={() => applyFormatToSelection({ align: al })}
                      className={`h-8 rounded-md border flex items-center justify-center cursor-pointer ${
                        (activeFmt.align || 'left') === al
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border-default)] hover:bg-[var(--bg-hover)]'
                      }`}
                      title={`Align ${al}`}
                    >
                      {al === 'left' ? <AlignLeft className="w-3.5 h-3.5" /> : al === 'center' ? <AlignCenter className="w-3.5 h-3.5" /> : <AlignRight className="w-3.5 h-3.5" />}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => applyFormatToSelection({ wrap: !activeFmt.wrap })}
                    className={`h-8 rounded-md border flex items-center justify-center cursor-pointer ${activeFmt.wrap ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]' : 'border-[var(--border-default)] hover:bg-[var(--bg-hover)]'}`}
                    title="Wrap text"
                  >
                    <WrapText className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-faint)] px-1 pt-1">
                  Colors
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="h-8 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] flex items-center justify-between text-[11.5px] cursor-pointer">
                    <span>Text</span>
                    <input
                      type="color"
                      value={activeFmt.textColor || '#101828'}
                      onChange={(e) => applyFormatToSelection({ textColor: e.target.value })}
                      className="w-5 h-5 border-0 p-0 bg-transparent cursor-pointer"
                    />
                  </label>
                  <label className="h-8 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] flex items-center justify-between text-[11.5px] cursor-pointer">
                    <span className="inline-flex items-center gap-1"><Palette className="w-3 h-3" /> Fill</span>
                    <input
                      type="color"
                      value={activeFmt.bgColor || '#ffffff'}
                      onChange={(e) => applyFormatToSelection({ bgColor: e.target.value })}
                      className="w-5 h-5 border-0 p-0 bg-transparent cursor-pointer"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <select
                    value={activeFmt.fontFamily || 'default'}
                    onChange={(e) =>
                      applyFormatToSelection({
                        fontFamily: e.target.value as CellFormat['fontFamily'],
                      })
                    }
                    className="h-8 px-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[11px] text-[var(--text-primary)]"
                    title="Font family"
                  >
                    <option value="default">Font: Default</option>
                    <option value="sans">Sans Serif</option>
                    <option value="serif">Serif</option>
                    <option value="mono">Monospace</option>
                  </select>
                  <select
                    value={activeFmt.fontSize || 12}
                    onChange={(e) =>
                      applyFormatToSelection({ fontSize: Number(e.target.value) })
                    }
                    className="h-8 px-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[11px] text-[var(--text-primary)]"
                    title="Font size"
                  >
                    {[10, 11, 12, 13, 14, 16, 18, 20, 24].map((sz) => (
                      <option key={sz} value={sz}>{sz}px</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-1">
                  {(['top', 'middle', 'bottom'] as const).map((va) => (
                    <button
                      key={va}
                      type="button"
                      onClick={() => applyFormatToSelection({ vAlign: va })}
                      className={`h-7 rounded-md border text-[10.5px] capitalize cursor-pointer ${
                        (activeFmt.vAlign || 'middle') === va
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                          : 'border-[var(--border-default)] hover:bg-[var(--bg-hover)]'
                      }`}
                      title={`Vertical align ${va}`}
                    >
                      {va}
                    </button>
                  ))}
                </div>

                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-faint)] px-1 pt-1 flex items-center justify-between">
                  <span>Borders (Click side to toggle)</span>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      ['none', 'None'],
                      ['all', 'All'],
                      ['outer', 'Outer'],
                    ] as Array<[CellBorder, string]>
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => applyBorderToSelection(id)}
                      className={`h-7 rounded-md border text-[10px] font-medium cursor-pointer ${
                        activeFmt.border === id
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                          : 'border-[var(--border-default)] hover:bg-[var(--bg-hover)]'
                      }`}
                      title={`Border preset: ${label}`}
                    >
                      {label}
                    </button>
                  ))}
                  <label className="h-7 px-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] flex items-center justify-center gap-1 cursor-pointer" title="Border color">
                    <input
                      type="color"
                      value={borderDraftColor}
                      onChange={(e) => {
                        const c = e.target.value;
                        setBorderDraftColor(c);
                        applyBorderStyleToTarget(borderTarget, { color: c });
                      }}
                      className="w-4 h-4 border-0 p-0 bg-transparent cursor-pointer"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      ['top', 'Top'],
                      ['right', 'Right'],
                      ['bottom', 'Bottom'],
                      ['left', 'Left'],
                    ] as Array<[BorderSideKey, string]>
                  ).map(([side, label]) => {
                    const isOn = Boolean(activeFmt.borderSides?.[side]);
                    const sStyle = activeFmt.borderSideStyles?.[side];
                    const dotColor = isOn ? sStyle?.color || activeFmt.borderColor || 'var(--accent)' : undefined;
                    return (
                      <button
                        key={side}
                        type="button"
                        onClick={() => {
                          setBorderTarget(side);
                          applyBorderToSelection(side, { toggleSingle: true });
                        }}
                        className={`h-7 rounded-md border text-[10px] font-medium cursor-pointer flex items-center justify-center gap-1 ${
                          isOn
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                            : 'border-[var(--border-default)] hover:bg-[var(--bg-hover)]'
                        }`}
                        title={`Toggle ${label} border (${isOn ? 'ON' : 'OFF'})`}
                      >
                        {dotColor && (
                          <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: dotColor }} />
                        )}
                        {label}
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-3 gap-1">
                  <select
                    value={borderTarget}
                    onChange={(e) => setBorderTarget(e.target.value as 'active' | BorderSideKey | 'all' | 'outer')}
                    className="h-7 px-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[10.5px] text-[var(--text-primary)]"
                    title="Which side(s) color/style/width updates apply to"
                  >
                    <option value="active">Apply: Active</option>
                    <option value="top">Apply: Top</option>
                    <option value="right">Apply: Right</option>
                    <option value="bottom">Apply: Bottom</option>
                    <option value="left">Apply: Left</option>
                    <option value="all">Apply: All</option>
                    <option value="outer">Apply: Outer</option>
                  </select>
                  <select
                    value={borderDraftStyle}
                    onChange={(e) => {
                      const st = e.target.value as BorderLineStyle;
                      setBorderDraftStyle(st);
                      applyBorderStyleToTarget(borderTarget, { style: st });
                    }}
                    className="h-7 px-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[10.5px] text-[var(--text-primary)]"
                    title="Border line style"
                  >
                    <option value="solid">Solid</option>
                    <option value="dashed">Dashed</option>
                    <option value="dotted">Dotted</option>
                    <option value="double">Double</option>
                  </select>
                  <select
                    value={borderDraftWidth}
                    onChange={(e) => {
                      const w = Number(e.target.value) as 1 | 2 | 3 | 4;
                      setBorderDraftWidth(w);
                      applyBorderStyleToTarget(borderTarget, { width: w });
                    }}
                    className="h-7 px-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[10.5px] text-[var(--text-primary)]"
                    title="Border width"
                  >
                    <option value={1}>1px</option>
                    <option value={2}>2px</option>
                    <option value={3}>3px</option>
                    <option value={4}>4px</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <select
                    value={activeFmt.numFormat || 'auto'}
                    onChange={(e) =>
                      applyFormatToSelection({ numFormat: e.target.value as CellFormat['numFormat'] })
                    }
                    className="h-8 px-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[11px] text-[var(--text-primary)] col-span-2"
                    title="Number format"
                  >
                    <option value="auto">Number: Auto</option>
                    <option value="text">Text</option>
                    <option value="number">Number (1,234.56)</option>
                    <option value="integer">Integer (1,235)</option>
                    <option value="currency">$ Currency</option>
                    <option value="percent">% Percent</option>
                  </select>
                </div>

                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-faint)] px-1 pt-1">
                  Text Case
                </div>
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    onClick={() => transformSelectionCase('upper')}
                    className="h-7 rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[10.5px] font-medium cursor-pointer"
                  >
                    UPPER
                  </button>
                  <button
                    type="button"
                    onClick={() => transformSelectionCase('lower')}
                    className="h-7 rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[10.5px] font-medium cursor-pointer"
                  >
                    lower
                  </button>
                  <button
                    type="button"
                    onClick={() => transformSelectionCase('title')}
                    className="h-7 rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[10.5px] font-medium cursor-pointer"
                  >
                    Title
                  </button>
                </div>

                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-faint)] px-1 pt-1">
                  Insert Symbol / Icon
                </div>
                <div className="grid grid-cols-9 gap-0.5 p-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                  {EXCEL_SYMBOLS.map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => insertSymbolIntoActiveCell(sym)}
                      className="h-6 rounded hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] text-[12px] flex items-center justify-center cursor-pointer"
                      title={`Insert ${sym}`}
                    >
                      {sym}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-1 pt-1 border-t border-[var(--border-subtle)]">
                  <button
                    type="button"
                    onClick={() => {
                      setFormatPainter((fp) => (fp ? null : { ...activeFmt }));
                      setOpenMenu(null);
                    }}
                    className={`h-8 px-1.5 rounded-md border text-[11px] inline-flex items-center justify-center gap-1 cursor-pointer ${
                      formatPainter
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--border-default)] hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    <Paintbrush className="w-3 h-3" /> Painter
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      applyFormatToSelection('clear');
                      setOpenMenu(null);
                    }}
                    className="h-8 px-1.5 rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[11px] inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Eraser className="w-3 h-3" /> Style
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearSelectionAll();
                      setOpenMenu(null);
                    }}
                    className="h-8 px-1.5 rounded-md border border-[var(--danger)]/40 hover:bg-[var(--danger-soft)] text-[var(--danger)] text-[11px] inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" /> All
                  </button>
                </div>
              </div>
            )}

            {openMenu.id === 'insert' && (
              <div className="flex flex-col gap-0.5">
                <button type="button" onClick={() => { void handleCopy(true); setOpenMenu(null); }} className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 cursor-pointer">
                  <Scissors className="w-3.5 h-3.5" /> Cut (Ctrl+X)
                </button>
                <button type="button" onClick={() => { void handleCopy(false); setOpenMenu(null); }} className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 cursor-pointer">
                  <ClipboardCopy className="w-3.5 h-3.5" /> Copy (Ctrl+C)
                </button>
                <button type="button" onClick={() => { void handlePaste(); setOpenMenu(null); }} className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 cursor-pointer">
                  <ClipboardPaste className="w-3.5 h-3.5" /> Paste (Ctrl+V)
                </button>
                <div className="my-1 border-t border-[var(--border-subtle)]" />
                <button type="button" onClick={() => { insertRowAt(anchor.r); setOpenMenu(null); }} className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 cursor-pointer">
                  <Rows3 className="w-3.5 h-3.5" /> Insert row above
                </button>
                <button type="button" onClick={() => { insertRowAt(anchor.r + 1); setOpenMenu(null); }} className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 cursor-pointer">
                  <Rows3 className="w-3.5 h-3.5" /> Insert row below
                </button>
                <button type="button" onClick={() => { insertRowAt(rows.length); setOpenMenu(null); }} className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 cursor-pointer">
                  <Plus className="w-3.5 h-3.5" /> Add row at bottom
                </button>
                <button type="button" onClick={() => { deleteSelectedRows(); setOpenMenu(null); }} className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--danger-soft)] text-[var(--danger)] text-left flex items-center gap-2 cursor-pointer">
                  <Trash2 className="w-3.5 h-3.5" /> Delete row(s)
                </button>
                <div className="my-1 border-t border-[var(--border-subtle)]" />
                <button type="button" onClick={() => { insertColAt(anchor.c); setOpenMenu(null); }} className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 cursor-pointer">
                  <Columns3 className="w-3.5 h-3.5" /> Insert column left
                </button>
                <button type="button" onClick={() => { insertColAt(anchor.c + 1); setOpenMenu(null); }} className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 cursor-pointer">
                  <Columns3 className="w-3.5 h-3.5" /> Insert column right
                </button>
                <button type="button" onClick={() => { insertColAt(cols.length); setOpenMenu(null); }} className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 cursor-pointer">
                  <Plus className="w-3.5 h-3.5" /> Add column at end
                </button>
                <button type="button" onClick={() => { deleteSelectedCols(); setOpenMenu(null); }} className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--danger-soft)] text-[var(--danger)] text-left flex items-center gap-2 cursor-pointer">
                  <Trash2 className="w-3.5 h-3.5" /> Delete column(s)
                </button>
              </div>
            )}

            {openMenu.id === 'view' && (
              <div className="flex flex-col gap-0.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-faint)] px-2 pt-0.5 pb-1">
                  Freeze Panes
                </div>
                <button
                  type="button"
                  onClick={() => { setFrozenRows((v) => (v === 1 ? 0 : 1)); setOpenMenu(null); }}
                  className={`w-full px-2.5 py-1.5 rounded-md text-left flex items-center justify-between gap-2 cursor-pointer ${frozenRows === 1 ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium' : 'hover:bg-[var(--bg-hover)]'}`}
                >
                  <span className="inline-flex items-center gap-2"><Pin className="w-3.5 h-3.5" /> Freeze top row (Row 1)</span>
                  {frozenRows === 1 && <Check className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const rPos = visibleRowIndices.indexOf(anchor.r);
                    const targetCount = rPos >= 0 ? rPos + 1 : 0;
                    setFrozenRows((v) => (v === targetCount ? 0 : targetCount));
                    setOpenMenu(null);
                    if (targetCount > 0) {
                      onNotify?.(
                        frozenRows === targetCount
                          ? 'Unfroze rows'
                          : `Froze entire row${targetCount > 1 ? `s 1–${anchor.r + 1}` : ` ${anchor.r + 1}`}`
                      );
                    }
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-md text-left flex items-center justify-between gap-2 cursor-pointer ${
                    frozenRows > 0 && frozenRows === visibleRowIndices.indexOf(anchor.r) + 1
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                      : 'hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Rows3 className="w-3.5 h-3.5" /> Freeze entire row (1–{anchor.r + 1})
                  </span>
                  {frozenRows > 0 && frozenRows === visibleRowIndices.indexOf(anchor.r) + 1 && (
                    <Check className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => { setFrozenCols((v) => (v === 1 ? 0 : 1)); setOpenMenu(null); }}
                  className={`w-full px-2.5 py-1.5 rounded-md text-left flex items-center justify-between gap-2 cursor-pointer ${frozenCols === 1 ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium' : 'hover:bg-[var(--bg-hover)]'}`}
                >
                  <span className="inline-flex items-center gap-2"><Pin className="w-3.5 h-3.5" /> Freeze 1st column (Col A)</span>
                  {frozenCols === 1 && <Check className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const cPos = visibleCols.findIndex((x) => x.cIdx === anchor.c);
                    const targetCount = cPos >= 0 ? cPos + 1 : 0;
                    setFrozenCols((v) => (v === targetCount ? 0 : targetCount));
                    setOpenMenu(null);
                    if (targetCount > 0) {
                      onNotify?.(
                        frozenCols === targetCount
                          ? 'Unfroze columns'
                          : `Froze entire column${targetCount > 1 ? `s A–${colIndexToLetter(anchor.c)}` : ` ${colIndexToLetter(anchor.c)}`}`
                      );
                    }
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-md text-left flex items-center justify-between gap-2 cursor-pointer ${
                    frozenCols > 0 && frozenCols === visibleCols.findIndex((x) => x.cIdx === anchor.c) + 1
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                      : 'hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Columns3 className="w-3.5 h-3.5" /> Freeze entire column (A–{colIndexToLetter(anchor.c)})
                  </span>
                  {frozenCols > 0 && frozenCols === visibleCols.findIndex((x) => x.cIdx === anchor.c) + 1 && (
                    <Check className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const rPos = visibleRowIndices.indexOf(anchor.r);
                    const cPos = visibleCols.findIndex((x) => x.cIdx === anchor.c);
                    setFrozenRows(rPos >= 0 ? rPos + 1 : 0);
                    setFrozenCols(cPos >= 0 ? cPos + 1 : 0);
                    setOpenMenu(null);
                    onNotify?.(`Frozen up to ${colIndexToLetter(anchor.c)}${anchor.r + 1}`);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 cursor-pointer"
                >
                  <Pin className="w-3.5 h-3.5" /> Freeze to active cell ({colIndexToLetter(anchor.c)}{anchor.r + 1})
                </button>
                {(frozenRows > 0 || frozenCols > 0) && (
                  <button
                    type="button"
                    onClick={() => { setFrozenRows(0); setFrozenCols(0); setOpenMenu(null); }}
                    className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-[var(--danger)] text-left flex items-center gap-2 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" /> Unfreeze all panes
                  </button>
                )}

                <div className="my-1 border-t border-[var(--border-subtle)]" />
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-faint)] px-2 pt-0.5 pb-1">
                  Columns
                </div>
                <button
                  type="button"
                  onClick={() => { hideSelectedCols(); setOpenMenu(null); }}
                  className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 cursor-pointer"
                >
                  <EyeOff className="w-3.5 h-3.5" /> Hide selected column(s)
                </button>
                {hiddenColIds.size > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => { showAllCols(); setOpenMenu(null); }}
                      className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--accent-soft)] text-[var(--accent)] font-medium text-left flex items-center gap-2 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" /> Show all hidden ({hiddenColIds.size})
                    </button>
                    <div className="pl-2 flex flex-col gap-0.5 max-h-28 overflow-y-auto">
                      {cols
                        .filter((c) => hiddenColIds.has(c.id))
                        .map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => showSingleCol(c.id)}
                            className="w-full px-2 py-1 rounded hover:bg-[var(--bg-hover)] text-left text-[11px] flex items-center justify-between gap-2 cursor-pointer text-[var(--text-secondary)]"
                          >
                            <span className="truncate">{c.header}</span>
                            <span className="text-[var(--accent)] shrink-0">Show</span>
                          </button>
                        ))}
                    </div>
                  </>
                )}
                <div className="my-1 border-t border-[var(--border-subtle)]" />
                <button
                  type="button"
                  onClick={() => { activeCol && handleAutoFitCol(activeCol.id); setOpenMenu(null); }}
                  className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 cursor-pointer"
                >
                  <Grid className="w-3.5 h-3.5" /> Auto-fit active column
                </button>
                <button
                  type="button"
                  onClick={() => { setShowFormulas((v) => !v); setOpenMenu(null); }}
                  className={`w-full px-2.5 py-1.5 rounded-md text-left flex items-center justify-between gap-2 cursor-pointer ${showFormulas ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium' : 'hover:bg-[var(--bg-hover)]'}`}
                >
                  <span className="inline-flex items-center gap-2"><Eye className="w-3.5 h-3.5" /> Show formulas (fx)</span>
                  {showFormulas && <Check className="w-3.5 h-3.5" />}
                </button>
              </div>
            )}

            {openMenu.id === 'data' && (
              <div className="flex flex-col gap-0.5">
                {activeCol && (
                  <>
                    <button type="button" onClick={() => { toggleSortCol(activeCol.id, 'asc'); setOpenMenu(null); }} className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 cursor-pointer">
                      <ArrowDownAZ className="w-3.5 h-3.5" /> Sort {activeCol.header} A → Z
                    </button>
                    <button type="button" onClick={() => { toggleSortCol(activeCol.id, 'desc'); setOpenMenu(null); }} className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 cursor-pointer">
                      <ArrowUpZA className="w-3.5 h-3.5" /> Sort {activeCol.header} Z → A
                    </button>
                    {sortState && (
                      <button type="button" onClick={() => { setSortState(null); setOpenMenu(null); }} className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 cursor-pointer text-[var(--text-secondary)]">
                        <X className="w-3.5 h-3.5" /> Clear sort
                      </button>
                    )}
                    <div className="my-1 border-t border-[var(--border-subtle)]" />
                  </>
                )}
                <button type="button" onClick={() => { handleAutoSum(); setOpenMenu(null); }} className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 cursor-pointer">
                  <Sigma className="w-3.5 h-3.5" /> AutoSum adjacent cells
                </button>
                <button type="button" onClick={() => { setFindOpen((v) => !v); setOpenMenu(null); }} className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 cursor-pointer">
                  <Search className="w-3.5 h-3.5" /> Find &amp; Replace (Ctrl+F)
                </button>
                <button type="button" onClick={() => { setCondOpen((o) => !o); setOpenMenu(null); }} className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-left flex items-center justify-between gap-2 cursor-pointer">
                  <span className="inline-flex items-center gap-2"><Sparkles className="w-3.5 h-3.5" /> Conditional rules</span>
                  <span className="text-[11px] font-mono text-[var(--text-muted)]">{condRules.length}</span>
                </button>
                <div className="my-1 border-t border-[var(--border-subtle)]" />
                <button type="button" onClick={() => { handleMergeSelection(); setOpenMenu(null); }} className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 cursor-pointer">
                  <Combine className="w-3.5 h-3.5" /> Merge selected cells
                </button>
                <button type="button" onClick={() => { handleUnmergeSelection(); setOpenMenu(null); }} className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 cursor-pointer">
                  <Grid className="w-3.5 h-3.5" /> Unmerge cells
                </button>
                <button type="button" onClick={() => { handleOpenValidationEditor(); setOpenMenu(null); }} className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 cursor-pointer">
                  <ShieldCheck className="w-3.5 h-3.5" /> Data validation rule…
                </button>
                <button type="button" onClick={() => { handleOpenNoteEditor(); setOpenMenu(null); }} className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 cursor-pointer">
                  <StickyNote className="w-3.5 h-3.5" /> Add / edit cell note…
                </button>
                <button type="button" onClick={() => { handleAddChartFromSelection('bar', 'panel'); setOpenMenu(null); }} className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 cursor-pointer">
                  <PanelRight className="w-3.5 h-3.5" /> Chart selection → Side panel
                </button>
                <button type="button" onClick={() => { handleAddChartFromSelection('bar', 'workspace'); setOpenMenu(null); }} className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-hover)] text-left flex items-center gap-2 cursor-pointer">
                  <Maximize2 className="w-3.5 h-3.5" /> Chart selection → Workspace
                </button>
                {Object.keys(colFilters).length > 0 && (
                  <button type="button" onClick={() => { setColFilters({}); setOpenMenu(null); }} className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--danger-soft)] text-[var(--danger)] text-left flex items-center gap-2 cursor-pointer">
                    <Filter className="w-3.5 h-3.5" /> Clear all column filters
                  </button>
                )}
              </div>
            )}

            {openMenu.id === 'chart' && (
              <div className="flex flex-col gap-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-faint)] px-1">
                  Insert to Side Panel
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {([
                    ['bar', 'Bar'],
                    ['horizontal_bar', 'H-Bar'],
                    ['line', 'Line'],
                    ['area', 'Area'],
                    ['stepped_line', 'Stepped'],
                    ['pie', 'Pie'],
                    ['doughnut', 'Doughnut'],
                    ['radar', 'Radar'],
                    ['polar', 'Polar'],
                    ['scatter', 'Scatter'],
                  ] as const).map(([t, label]) => (
                    <button
                      key={`panel-${t}`}
                      type="button"
                      onClick={() => {
                        handleAddChartFromSelection(t, 'panel');
                        setOpenMenu(null);
                      }}
                      className="h-7 px-2 rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-hover)] hover:border-[var(--accent)] text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <PanelRight className="w-3 h-3 opacity-70" /> {label}
                    </button>
                  ))}
                </div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-faint)] px-1 pt-1 border-t border-[var(--border-subtle)]">
                  Insert on Workspace (Floating)
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {([
                    ['bar', 'Bar'],
                    ['horizontal_bar', 'H-Bar'],
                    ['line', 'Line'],
                    ['area', 'Area'],
                    ['stepped_line', 'Stepped'],
                    ['pie', 'Pie'],
                    ['doughnut', 'Doughnut'],
                    ['radar', 'Radar'],
                    ['polar', 'Polar'],
                    ['scatter', 'Scatter'],
                  ] as const).map(([t, label]) => (
                    <button
                      key={`ws-${t}`}
                      type="button"
                      onClick={() => {
                        handleAddChartFromSelection(t, 'workspace');
                        setOpenMenu(null);
                      }}
                      className="h-7 px-2 rounded-md border border-[var(--accent)]/40 bg-[var(--accent-soft)]/50 hover:bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Maximize2 className="w-3 h-3 opacity-80" /> {label}
                    </button>
                  ))}
                </div>
                <div className="text-[10px] text-[var(--text-faint)] px-1 leading-snug">
                  Works with dragged ranges and Ctrl+Click / Multi-selected cells.
                </div>
              </div>
            )}

            {openMenu.id === 'math' && (
              <div className="flex flex-col gap-0.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-faint)] px-2 pt-0.5 pb-1">
                  Quick Functions (Auto-Range)
                </div>
                {[
                  { fn: 'SUM', label: 'SUM', desc: 'Total of numeric cells' },
                  { fn: 'AVERAGE', label: 'AVERAGE', desc: 'Arithmetic mean' },
                  { fn: 'COUNT', label: 'COUNT', desc: 'Count numbers only' },
                  { fn: 'COUNTA', label: 'COUNTA', desc: 'Count non-empty cells' },
                  { fn: 'COUNTBLANK', label: 'COUNTBLANK', desc: 'Count blank cells' },
                  { fn: 'MIN', label: 'MIN', desc: 'Smallest number' },
                  { fn: 'MAX', label: 'MAX', desc: 'Largest number' },
                  { fn: 'MEDIAN', label: 'MEDIAN', desc: 'Middle value' },
                  { fn: 'PRODUCT', label: 'PRODUCT', desc: 'Multiply values' },
                  { fn: 'STDEV', label: 'STDEV', desc: 'Standard deviation' },
                ].map((item) => (
                  <button
                    key={item.fn}
                    type="button"
                    onClick={() => {
                      handleAutoMath(item.fn);
                      setOpenMenu(null);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-md hover:bg-[var(--accent-soft)] text-left flex items-center justify-between gap-2 cursor-pointer group"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <Sigma className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                      <span className="font-mono font-bold text-[11.5px] text-[var(--text-primary)] group-hover:text-[var(--accent)]">
                        {item.label}
                      </span>
                    </span>
                    <span className="text-[10px] text-[var(--text-faint)] truncate">{item.desc}</span>
                  </button>
                ))}
              </div>
            )}
          </div>,
          document.body
        )}

      {/* Formula Bar with live ref preview & autocomplete */}
      <div className="relative px-2 sm:px-4 py-1.5 border-b border-[var(--border-default)] bg-[var(--bg-surface)] flex flex-col gap-1 shrink-0 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="h-7 px-2 rounded bg-[var(--bg-subtle)] border border-[var(--border-default)] font-mono text-[11px] font-semibold text-[var(--text-primary)] inline-flex items-center justify-center min-w-[46px] shrink-0">
            {activeRefLabel}
          </span>
          <span className="font-mono italic text-[12px] font-bold text-[var(--accent)] shrink-0">
            fx
          </span>
          <input
            ref={formulaInputRef}
            type="text"
            value={editing && editing.r === anchor.r && editing.c === anchor.c ? editing.draft : activeRawValue}
            onFocus={() => {
              if (!editing || editing.r !== anchor.r || editing.c !== anchor.c) {
                setEditing({ r: anchor.r, c: anchor.c, draft: activeRawValue });
                setEditCaret(activeRawValue.length);
              }
            }}
            onChange={(e) => {
              const val = e.target.value;
              setEditCaret(e.target.selectionStart ?? val.length);
              setEditing({ r: anchor.r, c: anchor.c, draft: val });
            }}
            onClick={(e) => setEditCaret((e.target as HTMLInputElement).selectionStart ?? 0)}
            onKeyUp={(e) => setEditCaret((e.target as HTMLInputElement).selectionStart ?? 0)}
            onKeyDown={(e) => {
              if (e.key === 'Tab' && autocompleteInfo?.matches[0]) {
                e.preventDefault();
                applyAutocomplete(autocompleteInfo.matches[0].name);
                return;
              }
              if (e.key === 'Enter') {
                e.preventDefault();
                commitEditAndMoveDown(anchor.r, anchor.c, true);
              } else if (e.key === 'Escape') {
                setEditing(null);
              }
            }}
            placeholder='Value or formula (e.g. =SUM(A1:A5), =IF(B2>10,"High","Low")) — tap cells to insert refs'
            className="flex-1 min-w-0 h-7 px-2.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] font-mono text-[13px] sm:text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          />
          {liveFormulaPreview !== null && (
            <span
              className={`h-7 px-2 rounded-md border font-mono text-[11px] font-semibold inline-flex items-center shrink-0 max-w-[120px] truncate ${
                /^#/.test(liveFormulaPreview)
                  ? 'border-[var(--danger)]/40 bg-[var(--danger-soft)] text-[var(--danger)]'
                  : 'border-[var(--success)]/40 bg-[var(--success-soft)] text-[var(--success)]'
              }`}
              title={`Live result: ${liveFormulaPreview}`}
            >
              = {liveFormulaPreview}
            </span>
          )}
          {editing && (
            <button
              type="button"
              onClick={commitEdit}
              className="h-7 w-7 rounded-md bg-[var(--accent)] text-white flex items-center justify-center shrink-0 cursor-pointer"
              title="Commit formula"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Highlighted Reference Legend chips when editing a formula */}
        {activeRefTokens.length > 0 && (
          <div className="flex flex-nowrap overflow-x-auto items-center gap-1.5 text-[10.5px] font-mono">
            <span className="text-[var(--text-faint)] shrink-0">Refs:</span>
            {activeRefTokens.map((tok, i) => (
              <span
                key={`${tok.raw}-${i}`}
                className="px-1.5 py-0.5 rounded border font-semibold shrink-0"
                style={{
                  borderColor: tok.color,
                  color: tok.color,
                  backgroundColor: `${tok.color}18`,
                }}
              >
                {tok.raw}
              </span>
            ))}
          </div>
        )}

        {/* Formula Autocomplete Dropdown */}
        {autocompleteInfo && (
          <div className="absolute left-4 right-4 sm:left-16 sm:right-auto sm:w-[340px] top-full mt-0.5 z-40 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-xl max-h-56 overflow-y-auto divide-y divide-[var(--border-subtle)]">
            {autocompleteInfo.matches.map((fn) => (
              <button
                key={fn.name}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  applyAutocomplete(fn.name);
                }}
                className="w-full px-3 py-2 text-left hover:bg-[var(--bg-hover)] flex items-start justify-between gap-2 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-[12px] font-mono font-bold text-[var(--accent)]">
                    {fn.syntax}
                  </div>
                  <div className="text-[10.5px] text-[var(--text-muted)] truncate">{fn.desc}</div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Find & Replace Bar */}
      {findOpen && (
        <div className="px-3 sm:px-4 py-2 border-b border-[var(--border-default)] bg-[var(--bg-subtle)]/80 flex flex-wrap items-center gap-1.5 text-[11.5px] shrink-0">
          <input
            type="text"
            value={findQuery}
            onChange={(e) => {
              setFindQuery(e.target.value);
              setFindIdx(0);
            }}
            placeholder="Find..."
            className="h-7 px-2 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] w-32 sm:w-44 outline-none focus:border-[var(--accent)]"
          />
          <input
            type="text"
            value={replaceQuery}
            onChange={(e) => setReplaceQuery(e.target.value)}
            placeholder="Replace with..."
            className="h-7 px-2 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] w-32 sm:w-44 outline-none focus:border-[var(--accent)]"
          />
          <span className="font-mono text-[11px] text-[var(--text-muted)] px-1">
            {findQuery ? `${findMatches.length ? findIdx + 1 : 0}/${findMatches.length}` : '0/0'}
          </span>
          <button
            type="button"
            onClick={() => jumpToMatch(findIdx - 1)}
            disabled={!findMatches.length}
            className="h-7 px-2 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] disabled:opacity-40 cursor-pointer"
          >
            Prev
          </button>
          <button
            type="button"
            onClick={() => jumpToMatch(findIdx + 1)}
            disabled={!findMatches.length}
            className="h-7 px-2 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] disabled:opacity-40 cursor-pointer"
          >
            Next
          </button>
          <button
            type="button"
            onClick={handleReplaceAll}
            disabled={!findQuery}
            className="h-7 px-2.5 rounded bg-[var(--accent)] text-white font-semibold disabled:opacity-40 cursor-pointer"
          >
            Replace All
          </button>
          <button
            type="button"
            onClick={() => setFindOpen(false)}
            className="ml-auto p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Conditional Formatting Drawer */}
      {condOpen && (
        <div className="px-3 sm:px-4 py-2.5 border-b border-[var(--border-default)] bg-[var(--bg-subtle)]/70 space-y-2 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-[var(--accent)]" />
              Conditional formatting rules
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const selCoords = getSelectedCoords();
                  const selCellKeys = selCoords
                    .map(({ r, c }) => (rows[r] && cols[c] ? cellKey(rows[r].id, cols[c].id) : ''))
                    .filter(Boolean);
                  const targetMulti = selCellKeys.length > 1;
                  updateActiveSheet((s) => ({
                    ...s,
                    condRules: [
                      ...s.condRules,
                      {
                        id: uid('cf'),
                        colId: targetMulti ? '__selection__' : activeCol?.id || '__all__',
                        cellKeys: targetMulti ? selCellKeys : undefined,
                        op: 'gt',
                        value: '0',
                        bgColor: '#dcfce7',
                        textColor: '#166534',
                      },
                    ],
                  }));
                }}
                className="h-7 px-2.5 rounded-md bg-[var(--accent)] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" /> Add rule
              </button>
              <button
                type="button"
                onClick={() => setCondOpen(false)}
                className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          {condRules.length === 0 ? (
            <p className="text-[11px] text-[var(--text-muted)]">
              Add a rule to automatically color cells matching numeric or text criteria (works on selected cells, a column, or all columns).
            </p>
          ) : (
            <div className="space-y-1.5 max-h-36 overflow-y-auto">
              {condRules.map((rule) => (
                <div key={rule.id} className="flex flex-nowrap overflow-x-auto items-center gap-1.5 text-[11px]">
                  <select
                    value={rule.colId}
                    onChange={(e) => {
                      const nextColId = e.target.value;
                      const selCellKeys =
                        nextColId === '__selection__'
                          ? getSelectedCoords()
                              .map(({ r, c }) => (rows[r] && cols[c] ? cellKey(rows[r].id, cols[c].id) : ''))
                              .filter(Boolean)
                          : undefined;
                      updateActiveSheet((s) => ({
                        ...s,
                        condRules: s.condRules.map((r) =>
                          r.id === rule.id
                            ? {
                                ...r,
                                colId: nextColId,
                                cellKeys: nextColId === '__selection__' ? selCellKeys : undefined,
                              }
                            : r
                        ),
                      }));
                    }}
                    className="h-7 px-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] shrink-0"
                  >
                    <option value="__all__">All columns</option>
                    <option value="__selection__">
                      Selected cells{rule.cellKeys?.length ? ` (${rule.cellKeys.length})` : ''}
                    </option>
                    {cols.map((c, ci) => (
                      <option key={c.id} value={c.id}>
                        {colIndexToLetter(ci)} · {c.header}
                      </option>
                    ))}
                  </select>
                  <select
                    value={rule.op}
                    onChange={(e) =>
                      updateActiveSheet((s) => ({
                        ...s,
                        condRules: s.condRules.map((r) =>
                          r.id === rule.id ? { ...r, op: e.target.value as CondOp } : r
                        ),
                      }))
                    }
                    className="h-7 px-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] shrink-0"
                  >
                    <option value="gt">&gt; greater</option>
                    <option value="gte">&gt;=</option>
                    <option value="lt">&lt; less</option>
                    <option value="lte">&lt;=</option>
                    <option value="between">between</option>
                    <option value="eq">= equals</option>
                    <option value="neq">!= not equal</option>
                    <option value="contains">contains</option>
                    <option value="not_contains">not contain</option>
                    <option value="starts_with">starts with</option>
                    <option value="ends_with">ends with</option>
                    <option value="duplicate">is duplicate</option>
                    <option value="unique">is unique</option>
                    <option value="above_avg">above average</option>
                    <option value="below_avg">below average</option>
                    <option value="empty">is empty</option>
                    <option value="is_not_empty">is not empty</option>
                    <option value="is_error">is error</option>
                  </select>
                  {!['empty', 'is_not_empty', 'duplicate', 'unique', 'above_avg', 'below_avg', 'is_error'].includes(rule.op) && (
                    <input
                      type="text"
                      value={rule.value}
                      placeholder={rule.op === 'between' ? 'Min' : 'Value'}
                      onChange={(e) =>
                        updateActiveSheet((s) => ({
                          ...s,
                          condRules: s.condRules.map((r) =>
                            r.id === rule.id ? { ...r, value: e.target.value } : r
                          ),
                        }))
                      }
                      className="h-7 px-2 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] w-24 shrink-0"
                    />
                  )}
                  {rule.op === 'between' && (
                    <input
                      type="text"
                      value={rule.value2 || ''}
                      placeholder="Max"
                      onChange={(e) =>
                        updateActiveSheet((s) => ({
                          ...s,
                          condRules: s.condRules.map((r) =>
                            r.id === rule.id ? { ...r, value2: e.target.value } : r
                          ),
                        }))
                      }
                      className="h-7 px-2 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] w-20 shrink-0"
                    />
                  )}
                  <input
                    type="color"
                    value={rule.bgColor}
                    onChange={(e) =>
                      updateActiveSheet((s) => ({
                        ...s,
                        condRules: s.condRules.map((r) =>
                          r.id === rule.id ? { ...r, bgColor: e.target.value } : r
                        ),
                      }))
                    }
                    className="w-6 h-6 border-0 bg-transparent cursor-pointer shrink-0"
                    title="Highlight fill"
                  />
                  <input
                    type="color"
                    value={rule.textColor}
                    onChange={(e) =>
                      updateActiveSheet((s) => ({
                        ...s,
                        condRules: s.condRules.map((r) =>
                          r.id === rule.id ? { ...r, textColor: e.target.value } : r
                        ),
                      }))
                    }
                    className="w-6 h-6 border-0 bg-transparent cursor-pointer shrink-0"
                    title="Highlight text"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateActiveSheet((s) => ({
                        ...s,
                        condRules: s.condRules.filter((r) => r.id !== rule.id),
                      }))
                    }
                    className="p-1 rounded hover:bg-[var(--danger-soft)] text-[var(--danger)] cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Spreadsheet Grid + Optional Live Charts Side Panel */}
      <div className="relative flex-1 min-h-0 flex flex-col lg:flex-row min-w-0 overflow-hidden">
      <div
        ref={gridContainerRef}
        tabIndex={0}
        className="w-full min-w-0 flex-1 min-h-0 overflow-x-auto overflow-y-auto overscroll-contain outline-none bg-[var(--bg-canvas)]"
      >
        <table
          style={{ zoom }}
          className="border-collapse table-fixed w-max min-w-full text-[12.5px]"
        >
          <thead ref={theadRef} className="sticky top-0 z-20">
            <tr className="bg-[var(--bg-subtle)]">
              {/* Top-left Select All corner */}
              <th
                onClick={() => {
                  setExtraCells(new Set());
                  setAnchor({ r: 0, c: 0 });
                  setFocus({ r: Math.max(0, rows.length - 1), c: Math.max(0, cols.length - 1) });
                }}
                title="Select all cells"
                className="sticky left-0 z-30 w-10 min-w-[40px] border-r border-b border-[var(--border-default)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[10px] font-mono text-[var(--text-faint)] cursor-pointer"
              >
                ◢
              </th>
              {visibleCols.map(({ col, cIdx }, visColPos) => {
                const stickyLeft = stickyLeftOffsets.get(col.id);
                const isFrozenCol = stickyLeft !== undefined;
                const isLastFrozenCol = isFrozenCol && visColPos === Math.min(frozenCols, visibleCols.length) - 1;
                const isSorted = sortState?.colId === col.id;
                const colSelected = extraCells.size === 0 && cIdx >= selRange.c1 && cIdx <= selRange.c2;
                return (
                  <th
                    key={col.id}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setExtraCells(new Set());
                      setAnchor({ r: 0, c: cIdx });
                      setFocus({ r: Math.max(0, rows.length - 1), c: cIdx });
                      setContextMenu({
                        x: Math.max(8, Math.min(window.innerWidth - 232, e.clientX)),
                        y: e.clientY,
                        anchorY: e.clientY,
                      });
                    }}
                    style={{
                      width: col.width,
                      minWidth: col.width,
                      maxWidth: col.width,
                      left: isFrozenCol ? stickyLeft : undefined,
                    }}
                    className={`relative border-r border-b border-[var(--border-default)] px-1.5 py-1 font-normal text-left ${
                      isFrozenCol ? 'sticky z-30 bg-[var(--bg-subtle)]' : ''
                    } ${isLastFrozenCol ? 'border-r-2 border-r-[var(--accent)]/50' : ''} ${
                      colSelected ? 'bg-[var(--accent-soft)]/70' : 'bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <div
                      className="flex items-center justify-between gap-1 cursor-pointer"
                      onClick={(e) => {
                        setExtraCells(new Set());
                        if (e.shiftKey) {
                          setFocus({ r: Math.max(0, rows.length - 1), c: cIdx });
                        } else {
                          setAnchor({ r: 0, c: cIdx });
                          setFocus({ r: Math.max(0, rows.length - 1), c: cIdx });
                        }
                      }}
                    >
                      <span className="font-mono text-[10px] font-bold text-[var(--text-muted)]">
                        {colIndexToLetter(cIdx)}
                      </span>
                      <div className="inline-flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                            setFilterSearch('');
                            setFilterMenu((cur) =>
                              cur?.colId === col.id
                                ? null
                                : {
                                    colId: col.id,
                                    x: Math.max(8, Math.min(window.innerWidth - 260, rect.left)),
                                    y: Math.min(rect.bottom + 4, window.innerHeight - 360),
                                  }
                            );
                          }}
                          className={`p-0.5 rounded cursor-pointer transition-colors ${
                            (colFilters[col.id]?.hiddenValues?.length || 0) > 0 || colFilters[col.id]?.fillColor
                              ? 'text-[var(--accent)] bg-[var(--accent-soft)]'
                              : 'text-[var(--text-faint)] hover:text-[var(--accent)]'
                          }`}
                          title={`Filter ${col.header}`}
                          aria-label={`Filter ${col.header}`}
                        >
                          <Filter className="w-2.5 h-2.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSortCol(col.id);
                          }}
                          className="text-[10px] text-[var(--text-faint)] hover:text-[var(--accent)] cursor-pointer px-0.5"
                          title="Sort column"
                        >
                          {isSorted ? (sortState.dir === 'asc' ? '▲' : '▼') : '⇅'}
                        </button>
                      </div>
                    </div>
                    {renamingColId === col.id ? (
                      <input
                        autoFocus
                        value={col.header}
                        onChange={(e) =>
                          updateActiveSheet(
                            (s) => ({
                              ...s,
                              cols: s.cols.map((c) =>
                                c.id === col.id ? { ...c, header: e.target.value } : c
                              ),
                            }),
                            false
                          )
                        }
                        onBlur={() => setRenamingColId(null)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === 'Escape') setRenamingColId(null);
                        }}
                        className="w-full h-5 px-1 rounded bg-[var(--bg-surface)] border border-[var(--accent)] text-[11.5px] font-semibold outline-none"
                      />
                    ) : col.header ? (
                      <div
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setRenamingColId(col.id);
                        }}
                        className="text-[11.5px] font-semibold text-[var(--text-primary)] truncate"
                        title={`${col.header} (double-click to rename)`}
                      >
                        {col.header}
                      </div>
                    ) : null}
                    {/* Column Resize Handle (works with mouse & touch!) */}
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                        setResizingCol({
                          colId: col.id,
                          startX: e.clientX,
                          startWidth: col.width,
                        });
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        handleAutoFitCol(col.id);
                      }}
                      title="Drag to resize · Double-click to auto-fit"
                      className="absolute top-0 right-0 bottom-0 w-2.5 cursor-col-resize touch-none hover:bg-[var(--accent)]/40 active:bg-[var(--accent)]/60 z-10"
                    />
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {(() => {
              let frozenTopAcc = theadHeight;
              return visibleRowIndices.map((rIdx, visRowPos) => {
                const row = rows[rIdx];
                const rowH = row.height || DEFAULT_ROW_HEIGHT;
                const isFrozenRow = visRowPos < frozenRows;
                const isLastFrozenRow = isFrozenRow && visRowPos === Math.min(frozenRows, visibleRowIndices.length) - 1;
                const stickyTop = isFrozenRow ? frozenTopAcc : undefined;
                if (isFrozenRow) frozenTopAcc += rowH;
                const rowSelected = extraCells.size === 0 && rIdx >= selRange.r1 && rIdx <= selRange.r2;
                const firstVisRowInRange = visibleRowIndices.find((ri) => ri >= selRange.r1 && ri <= selRange.r2);
                const lastVisRowInRange = [...visibleRowIndices].reverse().find((ri) => ri >= selRange.r1 && ri <= selRange.r2);
                const firstVisColInRange = visibleCols.find((vc) => vc.cIdx >= selRange.c1 && vc.cIdx <= selRange.c2)?.cIdx;
                const lastVisColInRange = [...visibleCols].reverse().find((vc) => vc.cIdx >= selRange.c1 && vc.cIdx <= selRange.c2)?.cIdx;

                return (
                <tr key={row.id} style={{ height: rowH }}>
                  {/* Row Number Header + Resize Handle */}
                  <td
                    onClick={(e) => {
                      setExtraCells(new Set());
                      if (e.shiftKey) {
                        setFocus({ r: rIdx, c: Math.max(0, cols.length - 1) });
                      } else {
                        setAnchor({ r: rIdx, c: 0 });
                        setFocus({ r: rIdx, c: Math.max(0, cols.length - 1) });
                      }
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setExtraCells(new Set());
                      setAnchor({ r: rIdx, c: 0 });
                      setFocus({ r: rIdx, c: Math.max(0, cols.length - 1) });
                      setContextMenu({
                        x: Math.max(8, Math.min(window.innerWidth - 232, e.clientX)),
                        y: e.clientY,
                        anchorY: e.clientY,
                      });
                    }}
                    style={{ top: stickyTop }}
                    className={`relative sticky left-0 ${isFrozenRow ? 'z-[25]' : 'z-10'} w-10 min-w-[40px] border-r border-b border-[var(--border-default)] text-center font-mono text-[10.5px] cursor-pointer ${
                      isLastFrozenRow ? 'border-b-2 border-b-[var(--accent)]/50' : ''
                    } ${
                      rowSelected
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-bold'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                    }`}
                  >
                    {rIdx + 1}
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                        setResizingRow({
                          rowId: row.id,
                          startY: e.clientY,
                          startHeight: rowH,
                        });
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        updateActiveSheet(
                          (s) => ({
                            ...s,
                            rows: s.rows.map((r) =>
                              r.id === row.id ? { ...r, height: DEFAULT_ROW_HEIGHT } : r
                            ),
                          }),
                          false
                        );
                      }}
                      title="Drag to resize row height · Double-click to reset"
                      className="absolute left-0 right-0 bottom-0 h-1.5 cursor-row-resize touch-none hover:bg-[var(--accent)]/40"
                    />
                  </td>

                  {visibleCols.map(({ col, cIdx }, visColPos) => {
                    const mInfo = mergeMap.get(`${rIdx}:${cIdx}`);
                    if (mInfo && !mInfo.anchor) return null;
                    const k = cellKey(row.id, col.id);
                    const raw = row.cells[col.id] ?? '';
                    const computed = evalCache.get(k) ?? raw;
                    const fmt = formats[k] || {};
                    const cellValidation = sheet.validations?.[k];
                    const valError = validateCell(String(raw ?? ''), cellValidation);
                    const cellNote = sheet.notes?.[k] || '';
                    const sparkNums: number[] | null =
                      typeof computed === 'string' && computed.startsWith('__SPARKLINE__:')
                        ? (() => {
                            try {
                              const arr = JSON.parse(computed.slice('__SPARKLINE__:'.length));
                              return Array.isArray(arr) ? arr.filter((n) => typeof n === 'number' && Number.isFinite(n)) : [];
                            } catch {
                              return [];
                            }
                          })()
                        : null;
                    const isEditingHere = editing?.r === rIdx && editing?.c === cIdx;
                    const isAnchor = anchor.r === rIdx && anchor.c === cIdx;
                    const isSelected = isCellSelected(rIdx, cIdx);
                    const isInContigRange = extraCells.size === 0 && isInRange(rIdx, cIdx, selRange);
                    const isBottomRight =
                      extraCells.size === 0 &&
                      rIdx === (lastVisRowInRange ?? selRange.r2) &&
                      cIdx === (lastVisColInRange ?? selRange.c2);
                    const stickyLeft = stickyLeftOffsets.get(col.id);
                    const isFrozenCol = stickyLeft !== undefined;
                    const isLastFrozenCol = isFrozenCol && visColPos === Math.min(frozenCols, visibleCols.length) - 1;
                    const refColor = getHighlightForCell(rIdx, cIdx);
                    const isFindHit =
                      findOpen &&
                      findQuery &&
                      findMatches.some((h) => h.r === rIdx && h.c === cIdx);
                    const fillDir = fillDragging
                      ? getFillDirection(selRange, fillDragging.targetR, fillDragging.targetC)
                      : null;
                    const isFillPreview =
                      fillDragging &&
                      fillDir &&
                      ((fillDir === 'down' &&
                        rIdx > selRange.r2 &&
                        rIdx <= fillDragging.targetR &&
                        cIdx >= selRange.c1 &&
                        cIdx <= selRange.c2) ||
                        (fillDir === 'up' &&
                          rIdx < selRange.r1 &&
                          rIdx >= fillDragging.targetR &&
                          cIdx >= selRange.c1 &&
                          cIdx <= selRange.c2) ||
                        (fillDir === 'right' &&
                          cIdx > selRange.c2 &&
                          cIdx <= fillDragging.targetC &&
                          rIdx >= selRange.r1 &&
                          rIdx <= selRange.r2) ||
                        (fillDir === 'left' &&
                          cIdx < selRange.c1 &&
                          cIdx >= fillDragging.targetC &&
                          rIdx >= selRange.r1 &&
                          rIdx <= selRange.r2));

                    let bgColor = fmt.bgColor;
                    let textColor = fmt.textColor;
                    for (const rule of condRules) {
                      if (matchesCondRule(rule, computed, col.id, k)) {
                        bgColor = rule.bgColor;
                        textColor = rule.textColor;
                      }
                    }

                    const displayVal = showFormulas && raw.startsWith('=')
                      ? raw
                      : formatComputed(computed, fmt.numFormat);
                    const isErr = typeof computed === 'string' && /^#(DIV\/0!|ERR!|REF!|VALUE!|NAME\?|N\/A|CYCLE!)$/.test(computed);

                    const hasCustomSides = Boolean(fmt.borderSides);
                    const fallbackW = fmt.borderWidth || 1;
                    const fallbackS = fmt.borderStyle || 'solid';
                    const fallbackC = fmt.borderColor || 'var(--text-primary)';
                    const borderInline: React.CSSProperties = {};
                    if (hasCustomSides && fmt.borderSides) {
                      const sideCss = (side: BorderSideKey) => {
                        const ss = fmt.borderSideStyles?.[side];
                        return `${ss?.width ?? fallbackW}px ${ss?.style ?? fallbackS} ${ss?.color ?? fallbackC}`;
                      };
                      if (fmt.borderSides.top) borderInline.borderTop = sideCss('top');
                      if (fmt.borderSides.bottom) borderInline.borderBottom = sideCss('bottom');
                      if (fmt.borderSides.left) borderInline.borderLeft = sideCss('left');
                      if (fmt.borderSides.right) borderInline.borderRight = sideCss('right');
                    }
                    const borderClass = hasCustomSides
                      ? 'border-r border-b border-[var(--border-subtle)]'
                      : fmt.border === 'all'
                      ? 'border border-[var(--text-primary)]/70'
                      : fmt.border === 'outer'
                      ? 'border-2 border-[var(--text-primary)]'
                      : fmt.border === 'bottom'
                      ? 'border-r border-[var(--border-subtle)] border-b-2 border-b-[var(--text-primary)]'
                      : 'border-r border-b border-[var(--border-subtle)]';
                    const fontFamStyle =
                      fmt.fontFamily === 'serif'
                        ? 'Georgia, Cambria, "Times New Roman", serif'
                        : fmt.fontFamily === 'mono'
                        ? 'ui-monospace, SFMono-Regular, Menlo, monospace'
                        : fmt.fontFamily === 'sans'
                        ? 'system-ui, -apple-system, sans-serif'
                        : undefined;

                    // Compute seamless Excel-style perimeter outline around the ENTIRE selected shape
                    // (both contiguous ranges AND multi-select groups) while keeping conditional highlights visible!
                    const shadowParts: string[] = [];
                    if (isSelected && !isAnchor && bgColor) {
                      shadowParts.push('inset 0 0 0 9999px rgba(37, 99, 235, 0.14)');
                    }
                    if (refColor) {
                      shadowParts.push(`inset 0 0 0 2px ${refColor}`);
                    } else if (isFillPreview) {
                      shadowParts.push('inset 0 0 0 1px dashed var(--accent)');
                    } else if (extraCells.size > 0 && isSelected) {
                      if (!extraCells.has(`${rIdx - 1}:${cIdx}`)) shadowParts.push('inset 0 2px 0 0 var(--accent)');
                      if (!extraCells.has(`${rIdx + 1}:${cIdx}`)) shadowParts.push('inset 0 -2px 0 0 var(--accent)');
                      if (!extraCells.has(`${rIdx}:${cIdx - 1}`)) shadowParts.push('inset 2px 0 0 0 var(--accent)');
                      if (!extraCells.has(`${rIdx}:${cIdx + 1}`)) shadowParts.push('inset -2px 0 0 0 var(--accent)');
                    } else if (isInContigRange) {
                      if (rIdx === firstVisRowInRange) shadowParts.push('inset 0 2px 0 0 var(--accent)');
                      if (rIdx === lastVisRowInRange) shadowParts.push('inset 0 -2px 0 0 var(--accent)');
                      if (cIdx === firstVisColInRange) shadowParts.push('inset 2px 0 0 0 var(--accent)');
                      if (cIdx === lastVisColInRange) shadowParts.push('inset -2px 0 0 0 var(--accent)');
                    }
                    const rangeBoxShadow = shadowParts.length > 0 ? shadowParts.join(', ') : undefined;

                    return (
                      <td
                        key={col.id}
                        data-cell-r={rIdx}
                        data-cell-c={cIdx}
                        rowSpan={mInfo?.anchor ? mInfo.rowSpan : undefined}
                        colSpan={mInfo?.anchor ? mInfo.colSpan : undefined}
                        title={valError ? `⚠ ${valError}${cellNote ? ` · Note: ${cellNote}` : ''}` : cellNote || undefined}
                        style={{
                          width: mInfo?.anchor ? undefined : col.width,
                          minWidth: mInfo?.anchor ? undefined : col.width,
                          maxWidth: mInfo?.anchor ? undefined : col.width,
                          left: isFrozenCol ? stickyLeft : undefined,
                          top: isFrozenRow ? stickyTop : undefined,
                          fontFamily: fontFamStyle,
                          fontSize: fmt.fontSize ? `${fmt.fontSize}px` : undefined,
                          backgroundColor: refColor
                            ? `${refColor}1f`
                            : isFillPreview
                            ? 'rgba(37, 99, 235, 0.12)'
                            : isFindHit
                            ? 'rgba(245, 158, 11, 0.25)'
                            : bgColor
                            ? bgColor
                            : isSelected && !isAnchor
                            ? 'var(--accent-soft)'
                            : isFrozenCol || isFrozenRow
                            ? 'var(--bg-surface)'
                            : undefined,
                          color: isErr ? 'var(--danger)' : textColor || undefined,
                          boxShadow: rangeBoxShadow,
                          ...borderInline,
                        }}
                        onPointerDown={(e) => handleCellPointerDown(rIdx, cIdx, e)}
                        onPointerEnter={() => {
                          if (draggingSel && !multiDragRef.current) setFocus({ r: rIdx, c: cIdx });
                        }}
                        onDoubleClick={() => {
                          setEditing({ r: rIdx, c: cIdx, draft: raw });
                          setEditCaret(raw.length);
                          requestAnimationFrame(() => cellInputRef.current?.focus());
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          if (!isSelected) {
                            setExtraCells(new Set());
                            setAnchor({ r: rIdx, c: cIdx });
                            setFocus({ r: rIdx, c: cIdx });
                          }
                          setContextMenu({
                            x: Math.max(8, e.clientX),
                            y: Math.max(8, e.clientY),
                            anchorY: e.clientY,
                          });
                        }}
                        className={`relative px-2 py-0.5 ${
                          fmt.vAlign === 'top'
                            ? 'align-top'
                            : fmt.vAlign === 'bottom'
                            ? 'align-bottom'
                            : 'align-middle'
                        } ${borderClass} ${
                          isFrozenCol && isFrozenRow
                            ? 'sticky z-[22]'
                            : isFrozenCol
                            ? 'sticky z-[14]'
                            : isFrozenRow
                            ? 'sticky z-[12]'
                            : ''
                        } ${isLastFrozenCol ? 'border-r-2 border-r-[var(--accent)]/50' : ''} ${
                          isLastFrozenRow ? 'border-b-2 border-b-[var(--accent)]/50' : ''
                        } ${fmt.bold ? 'font-bold' : ''} ${fmt.italic ? 'italic' : ''} ${
                          fmt.underline ? 'underline' : ''
                        } ${fmt.strike ? 'line-through' : ''} ${
                          fmt.align === 'center'
                            ? 'text-center'
                            : fmt.align === 'right'
                            ? 'text-right'
                            : 'text-left'
                        } ${raw.startsWith('=') && !showFormulas ? 'font-mono' : ''} ${
                          isErr ? 'font-semibold' : ''
                        }`}
                      >
                        {isEditingHere ? (
                          cellValidation?.type === 'list' && (cellValidation.options?.length || 0) > 0 ? (
                            <select
                              autoFocus
                              value={editing.draft}
                              onChange={(e) => {
                                const val = e.target.value;
                                setCellRaw(rIdx, cIdx, val);
                                setEditing(null);
                              }}
                              onBlur={() => setEditing(null)}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') setEditing(null);
                              }}
                              className="w-full h-full bg-[var(--bg-surface)] text-[var(--text-primary)] text-[12px] outline-none cursor-pointer"
                            >
                              <option value="">(select…)</option>
                              {(cellValidation.options || []).map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          ) : (
                          <input
                            ref={cellInputRef}
                            type="text"
                            value={editing.draft}
                            onChange={(e) => {
                              const val = e.target.value;
                              setEditCaret(e.target.selectionStart ?? val.length);
                              setEditing({ ...editing, draft: val });
                            }}
                            onClick={(e) => setEditCaret((e.target as HTMLInputElement).selectionStart ?? 0)}
                            onKeyUp={(e) => setEditCaret((e.target as HTMLInputElement).selectionStart ?? 0)}
                            onKeyDown={(e) => {
                              if (e.key === 'Tab' && autocompleteInfo?.matches[0]) {
                                e.preventDefault();
                                applyAutocomplete(autocompleteInfo.matches[0].name);
                                return;
                              }
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitEditAndMoveDown(rIdx, cIdx, true);
                              } else if (e.key === 'Tab') {
                                e.preventDefault();
                                commitEdit();
                                const nc = Math.max(0, Math.min(cols.length - 1, cIdx + (e.shiftKey ? -1 : 1)));
                                setAnchor({ r: rIdx, c: nc });
                                setFocus({ r: rIdx, c: nc });
                              } else if (e.key === 'Escape') {
                                setEditing(null);
                              }
                            }}
                            className="w-full h-full bg-[var(--bg-surface)] text-[var(--text-primary)] font-mono text-[13px] sm:text-[12px] outline-none"
                          />
                          )
                        ) : sparkNums !== null && !showFormulas ? (
                          sparkNums.length < 2 ? (
                            <span className="text-[10px] text-[var(--text-faint)] font-mono">sparkline (≥2)</span>
                          ) : (
                            <svg viewBox="0 0 100 24" preserveAspectRatio="none" className="w-full h-5 overflow-visible">
                              {(() => {
                                const min = Math.min(...sparkNums);
                                const max = Math.max(...sparkNums);
                                const span = max - min || 1;
                                const pts = sparkNums.map((n, i) => {
                                  const x = (i / (sparkNums.length - 1)) * 96 + 2;
                                  const y = 21 - ((n - min) / span) * 18;
                                  return `${x.toFixed(1)},${y.toFixed(1)}`;
                                });
                                const lastX = 98;
                                const lastY = 21 - ((sparkNums[sparkNums.length - 1] - min) / span) * 18;
                                return (
                                  <>
                                    <polyline fill="none" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" points={pts.join(' ')} />
                                    <circle cx={lastX} cy={lastY} r="2.2" fill="var(--accent)" />
                                  </>
                                );
                              })()}
                            </svg>
                          )
                        ) : (
                          <div className={fmt.wrap ? 'whitespace-normal break-words leading-tight' : 'truncate'}>
                            {displayVal}
                          </div>
                        )}
                        {cellNote && !isEditingHere && (
                          <span
                            className="pointer-events-none absolute top-0 right-0 w-0 h-0 border-t-[7px] border-l-[7px] border-t-amber-500 border-l-transparent"
                            aria-hidden="true"
                          />
                        )}
                        {valError && !isEditingHere && (
                          <span
                            className="pointer-events-none absolute bottom-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-rose-500"
                            aria-hidden="true"
                          />
                        )}

                        {/* Auto-Fill Handle (drag down/up/right/left or double-click to fill down) */}
                        {isBottomRight && !isEditingHere && (
                          <div
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              const initial = { targetR: rIdx, targetC: cIdx };
                              fillDraggingRef.current = initial;
                              setFillDragging(initial);
                            }}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              handleFillDoubleClick();
                            }}
                            title="Drag in any direction to auto-fill & shift formulas · Double-click to fill down"
                            className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 bg-[var(--accent)] border-2 border-white rounded-[2px] cursor-crosshair touch-none z-20 hover:scale-110 transition-transform shadow-sm"
                          />
                        )}
                      </td>
                    );
                  })}
                </tr>
                );
              });
            })()}
          </tbody>
        </table>
      </div>

      {/* Shared Chart Series + Floating Workspace Overlay & Side Panel */}
      {(() => {
        const allCharts = sheet.charts || [];
        const panelCharts = allCharts.filter((c) => c.placement !== 'workspace');
        const workspaceCharts = allCharts.filter((c) => c.placement === 'workspace');
        const palette = ['#2563eb', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4', '#f97316'];

        const colDisplayName = (ci: number) => {
          const col = cols[ci];
          if (!col) return `Col ${colIndexToLetter(ci)}`;
          const r0 = rows[0] ? String(rows[0].cells[col.id] ?? '').trim() : '';
          const lbl = col.header || r0;
          return lbl ? `${colIndexToLetter(ci)}: ${lbl.slice(0, 16)}` : `Col ${colIndexToLetter(ci)}`;
        };

        const resolveAxisCols = (cht: EmbeddedChartDef) => {
          const cStart = Math.max(0, Math.min(cht.c1, cht.c2));
          const cEnd = Math.min(cols.length - 1, Math.max(cht.c1, cht.c2));
          if (cht.cells && cht.cells.length > 0 && cht.xColIdx === undefined && cht.yColIdx === undefined) {
            const validCols = Array.from(
              new Set(cht.cells.filter((pt) => rows[pt.r] && cols[pt.c]).map((pt) => pt.c))
            ).sort((a, b) => a - b);
            return {
              xCol: validCols[0] ?? 0,
              yCol: validCols[validCols.length - 1] ?? validCols[0] ?? 0,
            };
          }
          return {
            xCol: cht.xColIdx !== undefined ? Math.min(cols.length - 1, Math.max(0, cht.xColIdx)) : cStart,
            yCol: cht.yColIdx !== undefined ? Math.min(cols.length - 1, Math.max(0, cht.yColIdx)) : cEnd,
          };
        };

        const buildStandaloneChartSvg = (
          cht: EmbeddedChartDef,
          pts: Array<{ label: string; value: number; xVal: number }>,
          xTitle: string,
          yTitle: string
        ) => {
          const escXml = (s: string) =>
            String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
          const W = 560;
          const H = 340;
          const maxV = Math.max(1, ...pts.map((p) => Math.abs(p.value)));
          const totalV = pts.reduce((a, b) => a + Math.max(0, b.value), 0) || 1;
          let body = `<rect width="${W}" height="${H}" fill="#ffffff" rx="8"/>`;
          body += `<text x="${W / 2}" y="28" text-anchor="middle" font-family="system-ui,sans-serif" font-size="16" font-weight="700" fill="#0f172a">${escXml(cht.title || 'Chart')}</text>`;
          if (pts.length === 0) {
            body += `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="13" fill="#64748b">No numeric data</text>`;
          } else if (cht.type === 'pie' || cht.type === 'doughnut') {
            const cx = 190;
            const cy = 185;
            const r = 110;
            let acc = 0;
            pts.slice(0, 10).forEach((p, i) => {
              const frac = Math.max(0, p.value) / totalV;
              if (frac <= 0) return;
              const a1 = acc * Math.PI * 2 - Math.PI / 2;
              acc += frac;
              const a2 = acc * Math.PI * 2 - Math.PI / 2;
              const x1 = cx + Math.cos(a1) * r;
              const y1 = cy + Math.sin(a1) * r;
              const x2 = cx + Math.cos(a2) * r;
              const y2 = cy + Math.sin(a2) * r;
              const large = frac > 0.5 ? 1 : 0;
              const d =
                frac >= 0.999
                  ? `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`
                  : `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`;
              body += `<path d="${d}" fill="${palette[i % palette.length]}" stroke="#ffffff" stroke-width="1.5"/>`;
              body += `<rect x="335" y="${78 + i * 22}" width="12" height="12" rx="2" fill="${palette[i % palette.length]}"/>`;
              body += `<text x="353" y="${88 + i * 22}" font-family="system-ui,sans-serif" font-size="11.5" fill="#334155">${escXml(p.label)} (${p.value} · ${(frac * 100).toFixed(1)}%)</text>`;
            });
            if (cht.type === 'doughnut') {
              body += `<circle cx="${cx}" cy="${cy}" r="56" fill="#ffffff"/>`;
              body += `<text x="${cx}" y="${cy + 6}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="18" font-weight="700" fill="#0f172a">${totalV >= 1000 ? `${(totalV / 1000).toFixed(1)}k` : Math.round(totalV)}</text>`;
            }
          } else if (cht.type === 'polar') {
            const cx = 190;
            const cy = 185;
            const maxR = 110;
            const slice = pts.slice(0, 10);
            const n = Math.max(1, slice.length);
            slice.forEach((p, i) => {
              const r = Math.max(14, (Math.max(0, p.value) / maxV) * maxR);
              const a1 = (i / n) * Math.PI * 2 - Math.PI / 2;
              const a2 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2;
              const x1 = cx + Math.cos(a1) * r;
              const y1 = cy + Math.sin(a1) * r;
              const x2 = cx + Math.cos(a2) * r;
              const y2 = cy + Math.sin(a2) * r;
              body += `<path d="M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2} Z" fill="${palette[i % palette.length]}" opacity="0.88" stroke="#ffffff" stroke-width="1.5"/>`;
              body += `<rect x="335" y="${78 + i * 22}" width="12" height="12" rx="2" fill="${palette[i % palette.length]}"/>`;
              body += `<text x="353" y="${88 + i * 22}" font-family="system-ui,sans-serif" font-size="11.5" fill="#334155">${escXml(p.label)} (${p.value})</text>`;
            });
          } else if (cht.type === 'radar') {
            const cx = W / 2;
            const cy = 188;
            const maxR = 112;
            const slice = pts.slice(0, 10);
            const n = Math.max(3, slice.length);
            const ring = (frac: number) =>
              Array.from({ length: n }, (_, i) => {
                const ang = (i / n) * Math.PI * 2 - Math.PI / 2;
                return `${cx + Math.cos(ang) * maxR * frac},${cy + Math.sin(ang) * maxR * frac}`;
              }).join(' ');
            [0.33, 0.66, 1].forEach((f) => {
              body += `<polygon points="${ring(f)}" fill="none" stroke="#cbd5e1" stroke-width="1"/>`;
            });
            slice.forEach((p, i) => {
              const ang = (i / n) * Math.PI * 2 - Math.PI / 2;
              body += `<line x1="${cx}" y1="${cy}" x2="${cx + Math.cos(ang) * maxR}" y2="${cy + Math.sin(ang) * maxR}" stroke="#e2e8f0" stroke-width="1"/>`;
              body += `<text x="${cx + Math.cos(ang) * (maxR + 18)}" y="${cy + Math.sin(ang) * (maxR + 18) + 4}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="10.5" fill="#475569">${escXml(p.label.slice(0, 12))}</text>`;
            });
            const dataPoly = slice
              .map((p, i) => {
                const ang = (i / n) * Math.PI * 2 - Math.PI / 2;
                const rr = (Math.max(0, p.value) / maxV) * maxR;
                return `${cx + Math.cos(ang) * rr},${cy + Math.sin(ang) * rr}`;
              })
              .join(' ');
            body += `<polygon points="${dataPoly}" fill="#2563eb" fill-opacity="0.22" stroke="#2563eb" stroke-width="2.2"/>`;
          } else if (cht.type === 'horizontal_bar') {
            const slice = pts.slice(0, 12);
            const rowH = 240 / Math.max(1, slice.length);
            const bh = Math.max(10, rowH - 6);
            slice.forEach((p, i) => {
              const y = 52 + i * rowH;
              const bw = Math.max(4, (Math.max(0, p.value) / maxV) * 350);
              body += `<text x="128" y="${y + bh / 2 + 4}" text-anchor="end" font-family="system-ui,sans-serif" font-size="10.5" fill="#334155">${escXml(p.label.slice(0, 16))}</text>`;
              body += `<rect x="136" y="${y}" width="${bw}" height="${bh}" rx="3" fill="${palette[i % palette.length]}"/>`;
              body += `<text x="${144 + bw}" y="${y + bh / 2 + 4}" font-family="system-ui,sans-serif" font-size="10" fill="#64748b">${p.value}</text>`;
            });
          } else {
            const left = 64;
            const right = 532;
            const top = 52;
            const bottom = 278;
            const plotW = right - left;
            const plotH = bottom - top;
            for (let g = 0; g <= 4; g += 1) {
              const gy = bottom - (g / 4) * plotH;
              const gv = ((g / 4) * maxV).toFixed(maxV >= 10 ? 0 : 1);
              body += `<line x1="${left}" y1="${gy}" x2="${right}" y2="${gy}" stroke="#e2e8f0" stroke-width="1"/>`;
              body += `<text x="${left - 8}" y="${gy + 4}" text-anchor="end" font-family="system-ui,sans-serif" font-size="10" fill="#64748b">${gv}</text>`;
            }
            body += `<line x1="${left}" y1="${top}" x2="${left}" y2="${bottom}" stroke="#94a3b8" stroke-width="1.2"/>`;
            body += `<line x1="${left}" y1="${bottom}" x2="${right}" y2="${bottom}" stroke="#94a3b8" stroke-width="1.2"/>`;
            if (cht.type === 'bar') {
              const sliced = pts.slice(0, 16);
              const count = sliced.length;
              const step = plotW / count;
              const bw = Math.max(8, step - 6);
              sliced.forEach((p, i) => {
                const bx = left + i * step + (step - bw) / 2;
                const bh = Math.max(2, (Math.max(0, p.value) / maxV) * plotH);
                const by = bottom - bh;
                body += `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="2" fill="${palette[i % palette.length]}"/>`;
                if (count <= 10) {
                  body += `<text x="${bx + bw / 2}" y="${bottom + 14}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="9.5" fill="#475569">${escXml(p.label.slice(0, 8))}</text>`;
                }
              });
            } else if (cht.type === 'line' || cht.type === 'area') {
              const lpts = pts.map((p, i) => ({
                x: pts.length === 1 ? left + plotW / 2 : left + (i / (pts.length - 1)) * plotW,
                y: bottom - (Math.max(0, p.value) / maxV) * plotH,
                p,
              }));
              const pStr = lpts.map((pt) => `${pt.x},${pt.y}`).join(' ');
              if (cht.type === 'area' && lpts.length > 0) {
                body += `<polygon points="${lpts[0].x},${bottom} ${pStr} ${lpts[lpts.length - 1].x},${bottom}" fill="#2563eb" opacity="0.18"/>`;
              }
              body += `<polyline fill="none" stroke="#2563eb" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${pStr}"/>`;
              lpts.forEach((pt, i) => {
                body += `<circle cx="${pt.x}" cy="${pt.y}" r="4" fill="#2563eb"/>`;
                if (lpts.length <= 10 || i % Math.ceil(lpts.length / 8) === 0) {
                  body += `<text x="${pt.x}" y="${bottom + 14}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="9.5" fill="#475569">${escXml(pt.p.label.slice(0, 8))}</text>`;
                }
              });
            } else if (cht.type === 'stepped_line') {
              const lpts = pts.map((p, i) => ({
                x: pts.length === 1 ? left + plotW / 2 : left + (i / (pts.length - 1)) * plotW,
                y: bottom - (Math.max(0, p.value) / maxV) * plotH,
                p,
              }));
              let d = '';
              lpts.forEach((pt, i) => {
                d += i === 0 ? `M ${pt.x} ${pt.y}` : ` H ${pt.x} V ${pt.y}`;
              });
              body += `<path d="${d}" fill="none" stroke="#2563eb" stroke-width="2.5" stroke-linejoin="round"/>`;
              lpts.forEach((pt) => {
                body += `<circle cx="${pt.x}" cy="${pt.y}" r="4" fill="#2563eb"/>`;
              });
            } else {
              const xs = pts.map((p) => p.xVal);
              const minX = Math.min(...xs);
              const maxX = Math.max(...xs);
              const spanX = maxX - minX || 1;
              pts.forEach((p, i) => {
                const cx = left + ((p.xVal - minX) / spanX) * plotW;
                const cy = bottom - (Math.max(0, p.value) / maxV) * plotH;
                body += `<circle cx="${cx}" cy="${cy}" r="5" fill="${palette[i % palette.length]}" opacity="0.88"/>`;
              });
            }
            if (xTitle) {
              body += `<text x="${(left + right) / 2}" y="${H - 18}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="11.5" font-weight="600" fill="#334155">${escXml(xTitle)}</text>`;
            }
            if (yTitle) {
              body += `<text x="18" y="${(top + bottom) / 2}" text-anchor="middle" transform="rotate(-90 18 ${(top + bottom) / 2})" font-family="system-ui,sans-serif" font-size="11.5" font-weight="600" fill="#334155">${escXml(yTitle)}</text>`;
            }
          }
          return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${body}</svg>`;
        };

        const computeSeries = (cht: EmbeddedChartDef) => {
          const pts: Array<{ label: string; value: number; xVal: number }> = [];
          let sourceBadge = '';
          const hasExplicitAxes = cht.xColIdx !== undefined || cht.yColIdx !== undefined;
          if (cht.cells && cht.cells.length > 0 && !hasExplicitAxes) {
            const validCells = cht.cells.filter((pt) => rows[pt.r] && cols[pt.c]);
            const byRow = new Map<number, number[]>();
            const uniqueCols = Array.from(new Set(validCells.map((pt) => pt.c))).sort((a, b) => a - b);
            validCells.forEach((pt) => {
              const list = byRow.get(pt.r) || [];
              list.push(pt.c);
              byRow.set(pt.r, list);
            });
            const rowEntries = Array.from(byRow.entries()).sort((a, b) => a[0] - b[0]);
            const allRowsPaired = uniqueCols.length >= 2 && rowEntries.every(([, cs]) => cs.length >= 2);
            if (allRowsPaired) {
              const lblC = uniqueCols[0];
              const valC = uniqueCols[uniqueCols.length - 1];
              rowEntries.forEach(([r], ri) => {
                const row = rows[r];
                if (!row || !cols[lblC] || !cols[valC]) return;
                const lblRaw = evalCache.get(cellKey(row.id, cols[lblC].id)) ?? row.cells[cols[lblC].id] ?? `R${r + 1}`;
                const vRaw = evalCache.get(cellKey(row.id, cols[valC].id)) ?? row.cells[cols[valC].id] ?? '';
                const parsed = parseNumeric(vRaw);
                if (ri === 0 && parsed === null && rowEntries.length > 1) return;
                const vNum = parsed ?? 0;
                const xNum = parseNumeric(lblRaw) ?? pts.length + 1;
                pts.push({ label: String(lblRaw || `R${r + 1}`).slice(0, 14), value: vNum, xVal: xNum });
              });
            } else {
              const sorted = [...validCells].sort((a, b) => a.r - b.r || a.c - b.c);
              sorted.forEach((pt, idx) => {
                const row = rows[pt.r];
                const col = cols[pt.c];
                if (!row || !col) return;
                const vRaw = evalCache.get(cellKey(row.id, col.id)) ?? row.cells[col.id] ?? '';
                const vNum = parseNumeric(vRaw);
                if (vNum === null) return;
                const firstCol = cols[0];
                const rowLbl =
                  pt.c !== 0 && firstCol
                    ? String(evalCache.get(cellKey(row.id, firstCol.id)) ?? row.cells[firstCol.id] ?? '').trim()
                    : '';
                const lbl = rowLbl || `${colIndexToLetter(pt.c)}${pt.r + 1}`;
                pts.push({ label: lbl.slice(0, 14), value: vNum, xVal: idx + 1 });
              });
            }
            sourceBadge = `${validCells.length} multi-selected cells`;
          } else {
            let rStart = Math.max(0, Math.min(cht.r1, cht.r2));
            let rEnd = Math.min(rows.length - 1, Math.max(cht.r1, cht.r2));
            if (cht.cells && cht.cells.length > 0 && hasExplicitAxes) {
              const rs = cht.cells.map((pt) => pt.r);
              rStart = Math.max(0, Math.min(...rs));
              rEnd = Math.min(rows.length - 1, Math.max(...rs));
            }
            const { xCol, yCol } = resolveAxisCols(cht);
            if (!cols[xCol] || !cols[yCol]) return { pts, sourceBadge: 'Invalid range' };
            for (let r = rStart; r <= rEnd; r += 1) {
              const row = rows[r];
              if (!row) continue;
              const lblRaw = evalCache.get(cellKey(row.id, cols[xCol].id)) ?? row.cells[cols[xCol].id] ?? `R${r + 1}`;
              const vRaw = evalCache.get(cellKey(row.id, cols[yCol].id)) ?? row.cells[cols[yCol].id] ?? '';
              const parsed = parseNumeric(vRaw);
              if (r === rStart && parsed === null && rEnd > rStart) continue;
              const vNum = parsed ?? 0;
              const xNum = xCol !== yCol ? parseNumeric(lblRaw) ?? pts.length + 1 : pts.length + 1;
              pts.push({ label: String(lblRaw || `R${r + 1}`).slice(0, 14), value: vNum, xVal: xNum });
            }
            sourceBadge = `${colIndexToLetter(xCol)} → ${colIndexToLetter(yCol)} · R${rStart + 1}:R${rEnd + 1}`;
          }
          return { pts, sourceBadge };
        };

        const renderChartCard = (cht: EmbeddedChartDef, isFloating: boolean) => {
          const { pts, sourceBadge } = computeSeries(cht);
          const { xCol, yCol } = resolveAxisCols(cht);
          const defaultXName = cols[xCol]?.header || (rows[0]?.cells[cols[xCol]?.id] ?? '') || colIndexToLetter(xCol);
          const defaultYName = cols[yCol]?.header || (rows[0]?.cells[cols[yCol]?.id] ?? '') || colIndexToLetter(yCol);
          const xTitle = (cht.xLabel ?? '').trim() || String(defaultXName).slice(0, 20);
          const yTitle = (cht.yLabel ?? '').trim() || String(defaultYName).slice(0, 20);
          const maxV = Math.max(1, ...pts.map((p) => Math.abs(p.value)));
          const totalV = pts.reduce((a, b) => a + Math.max(0, b.value), 0) || 1;
          return (
            <div
              key={cht.id}
              style={
                isFloating
                  ? {
                      left: cht.x ?? 24,
                      top: cht.y ?? 24,
                      width: Math.max(cht.w ?? 340, 260),
                      height: Math.max(cht.h ?? 265, 220),
                    }
                  : undefined
              }
              className={
                isFloating
                  ? 'absolute z-30 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)]/95 backdrop-blur-xs shadow-2xl p-2.5 flex flex-col gap-1.5 overflow-hidden select-none'
                  : 'rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 space-y-1.5'
              }
            >
              <div
                onPointerDown={
                  isFloating
                    ? (e) => {
                        const target = e.target as HTMLElement;
                        if (target.closest('input, select, button')) return;
                        e.preventDefault();
                        e.stopPropagation();
                        setChartDrag({
                          chartId: cht.id,
                          mode: 'move',
                          startX: e.clientX,
                          startY: e.clientY,
                          origX: cht.x ?? 24,
                          origY: cht.y ?? 24,
                          origW: cht.w ?? 340,
                          origH: cht.h ?? 265,
                        });
                      }
                    : undefined
                }
                className={`flex items-center gap-1 shrink-0 ${isFloating ? 'cursor-grab active:cursor-grabbing' : ''}`}
              >
                {isFloating && (
                  <GripHorizontal className="w-3.5 h-3.5 text-[var(--text-faint)] shrink-0" />
                )}
                <input
                  type="text"
                  value={cht.title}
                  onChange={(e) =>
                    updateActiveSheet(
                      (s) => ({
                        ...s,
                        charts: (s.charts || []).map((c) => (c.id === cht.id ? { ...c, title: e.target.value } : c)),
                      }),
                      false
                    )
                  }
                  className="flex-1 min-w-0 bg-transparent text-[12px] font-semibold text-[var(--text-primary)] outline-none border-b border-transparent focus:border-[var(--accent)]"
                />
                <select
                  value={cht.type}
                  onChange={(e) =>
                    updateActiveSheet((s) => ({
                      ...s,
                      charts: (s.charts || []).map((c) =>
                        c.id === cht.id ? { ...c, type: e.target.value as EmbeddedChartDef['type'] } : c
                      ),
                    }))
                  }
                  className="h-6 px-1 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] text-[10.5px] outline-none cursor-pointer"
                >
                  <option value="bar">Bar</option>
                  <option value="horizontal_bar">Horizontal Bar</option>
                  <option value="line">Line</option>
                  <option value="area">Area</option>
                  <option value="stepped_line">Stepped Line</option>
                  <option value="pie">Pie</option>
                  <option value="doughnut">Doughnut</option>
                  <option value="radar">Radar</option>
                  <option value="polar">Polar Area</option>
                  <option value="scatter">Scatter</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const svgMarkup = buildStandaloneChartSvg(cht, pts, xTitle, yTitle);
                    setShareChartCopied(false);
                    setShareChartModal({ chart: cht, pts, sourceBadge, xTitle, yTitle, svgMarkup });
                  }}
                  className="p-1 rounded hover:bg-[var(--accent-soft)] text-[var(--text-faint)] hover:text-[var(--accent)] cursor-pointer"
                  title="Share / export chart (SVG, PNG, print, chat, AI)"
                >
                  <Share2 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextPlacement = isFloating ? 'panel' : 'workspace';
                    updateActiveSheet((s) => ({
                      ...s,
                      charts: (s.charts || []).map((c) =>
                        c.id === cht.id
                          ? {
                              ...c,
                              placement: nextPlacement,
                              x: c.x ?? 24,
                              y: c.y ?? 24,
                              w: c.w ?? 340,
                              h: c.h ?? 265,
                            }
                          : c
                      ),
                    }));
                    if (nextPlacement === 'panel') setChartsPanelOpen(true);
                  }}
                  className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-faint)] hover:text-[var(--accent)] cursor-pointer"
                  title={isFloating ? 'Dock chart in side panel' : 'Float chart onto workspace'}
                >
                  {isFloating ? <PanelRight className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateActiveSheet((s) => ({
                      ...s,
                      charts: (s.charts || []).filter((c) => c.id !== cht.id),
                    }))
                  }
                  className="p-1 rounded hover:bg-[var(--danger-soft)] text-[var(--text-faint)] hover:text-[var(--danger)] cursor-pointer"
                  title="Remove chart"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
              {/* X / Y Axis Selectors + Swap */}
              <div className="flex items-center gap-1 text-[10px] shrink-0">
                <span className="font-semibold text-[var(--text-faint)] shrink-0">X</span>
                <select
                  value={xCol}
                  onChange={(e) => {
                    const nextX = Number(e.target.value);
                    updateActiveSheet((s) => ({
                      ...s,
                      charts: (s.charts || []).map((c) =>
                        c.id === cht.id ? { ...c, xColIdx: nextX, yColIdx: c.yColIdx ?? yCol } : c
                      ),
                    }));
                  }}
                  className="flex-1 min-w-0 h-5 px-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[10px] outline-none cursor-pointer"
                  title="Choose X-axis column"
                >
                  {cols.map((col, ci) => (
                    <option key={col.id} value={ci}>
                      {colDisplayName(ci)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() =>
                    updateActiveSheet((s) => ({
                      ...s,
                      charts: (s.charts || []).map((c) =>
                        c.id === cht.id
                          ? {
                              ...c,
                              xColIdx: yCol,
                              yColIdx: xCol,
                              xLabel: c.yLabel,
                              yLabel: c.xLabel,
                            }
                          : c
                      ),
                    }))
                  }
                  className="h-5 w-5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] flex items-center justify-center shrink-0 cursor-pointer"
                  title="Swap X and Y axes"
                >
                  <ArrowLeftRight className="w-2.5 h-2.5" />
                </button>
                <span className="font-semibold text-[var(--text-faint)] shrink-0">Y</span>
                <select
                  value={yCol}
                  onChange={(e) => {
                    const nextY = Number(e.target.value);
                    updateActiveSheet((s) => ({
                      ...s,
                      charts: (s.charts || []).map((c) =>
                        c.id === cht.id ? { ...c, xColIdx: c.xColIdx ?? xCol, yColIdx: nextY } : c
                      ),
                    }));
                  }}
                  className="flex-1 min-w-0 h-5 px-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[10px] outline-none cursor-pointer"
                  title="Choose Y-axis column"
                >
                  {cols.map((col, ci) => (
                    <option key={col.id} value={ci}>
                      {colDisplayName(ci)}
                    </option>
                  ))}
                </select>
              </div>
              {cht.type !== 'pie' && (
                <div className="flex items-center gap-1 shrink-0">
                  <input
                    type="text"
                    value={cht.xLabel ?? ''}
                    placeholder={`X label (${String(defaultXName).slice(0, 10)})`}
                    onChange={(e) =>
                      updateActiveSheet(
                        (s) => ({
                          ...s,
                          charts: (s.charts || []).map((c) => (c.id === cht.id ? { ...c, xLabel: e.target.value } : c)),
                        }),
                        false
                      )
                    }
                    className="flex-1 min-w-0 h-5 px-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[9.5px] outline-none focus:border-[var(--accent)]"
                  />
                  <input
                    type="text"
                    value={cht.yLabel ?? ''}
                    placeholder={`Y label (${String(defaultYName).slice(0, 10)})`}
                    onChange={(e) =>
                      updateActiveSheet(
                        (s) => ({
                          ...s,
                          charts: (s.charts || []).map((c) => (c.id === cht.id ? { ...c, yLabel: e.target.value } : c)),
                        }),
                        false
                      )
                    }
                    className="flex-1 min-w-0 h-5 px-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[9.5px] outline-none focus:border-[var(--accent)]"
                  />
                </div>
              )}
              <div className="text-[10px] font-mono text-[var(--text-faint)] shrink-0 truncate">
                {sourceBadge} · {pts.length} pts
              </div>
              <div className={isFloating ? 'flex-1 min-h-0 flex items-center justify-center' : ''}>
                {pts.length === 0 ? (
                  <div className="h-28 flex items-center justify-center text-[11px] text-[var(--text-faint)]">
                    No numeric data in Y column
                  </div>
                ) : cht.type === 'bar' ? (
                  <svg viewBox="0 0 280 132" className={isFloating ? 'w-full h-full' : 'w-full h-36'}>
                    <line x1="28" y1="10" x2="28" y2="98" stroke="var(--border-default)" strokeWidth="1" />
                    <line x1="28" y1="98" x2="270" y2="98" stroke="var(--border-default)" strokeWidth="1" />
                    <text x="8" y="54" fontSize="7.5" textAnchor="middle" fill="var(--text-faint)" transform="rotate(-90 8 54)">
                      {yTitle.slice(0, 14)}
                    </text>
                    <text x="149" y="126" fontSize="7.5" textAnchor="middle" fill="var(--text-faint)">
                      {xTitle.slice(0, 22)}
                    </text>
                    {pts.slice(0, 16).map((p, i) => {
                      const count = Math.min(pts.length, 16);
                      const bw = Math.max(6, 236 / count - 4);
                      const x = 32 + i * (236 / count);
                      const bh = Math.max(2, (Math.max(0, p.value) / maxV) * 82);
                      const y = 98 - bh;
                      return (
                        <g key={i}>
                          <rect x={x} y={y} width={bw} height={bh} rx="2" fill={palette[i % palette.length]}>
                            <title>{`${p.label}: ${p.value}`}</title>
                          </rect>
                          {count <= 8 && (
                            <text x={x + bw / 2} y={110} fontSize="7.5" textAnchor="middle" fill="var(--text-muted)">
                              {p.label.slice(0, 6)}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                ) : cht.type === 'line' ? (
                  <svg viewBox="0 0 280 132" className={isFloating ? 'w-full h-full' : 'w-full h-36'}>
                    <line x1="28" y1="10" x2="28" y2="98" stroke="var(--border-default)" strokeWidth="1" />
                    <line x1="28" y1="98" x2="270" y2="98" stroke="var(--border-default)" strokeWidth="1" />
                    <text x="8" y="54" fontSize="7.5" textAnchor="middle" fill="var(--text-faint)" transform="rotate(-90 8 54)">
                      {yTitle.slice(0, 14)}
                    </text>
                    <text x="149" y="126" fontSize="7.5" textAnchor="middle" fill="var(--text-faint)">
                      {xTitle.slice(0, 22)}
                    </text>
                    {(() => {
                      const linePts = pts.map((p, i) => {
                        const x = pts.length === 1 ? 149 : 34 + (i / (pts.length - 1)) * 228;
                        const y = 96 - (Math.max(0, p.value) / maxV) * 80;
                        return { x, y, p };
                      });
                      return (
                        <>
                          <polyline
                            fill="none"
                            stroke="var(--accent)"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={linePts.map((pt) => `${pt.x},${pt.y}`).join(' ')}
                          />
                          {linePts.map((pt, i) => (
                            <circle key={i} cx={pt.x} cy={pt.y} r="3" fill="var(--accent)">
                              <title>{`${pt.p.label}: ${pt.p.value}`}</title>
                            </circle>
                          ))}
                        </>
                      );
                    })()}
                  </svg>
                ) : cht.type === 'pie' ? (
                  <div className="flex items-center gap-2 w-full h-full">
                    <svg viewBox="0 0 110 110" className={isFloating ? 'h-full max-w-[55%] shrink-0' : 'w-28 h-28 shrink-0'}>
                      {(() => {
                        let acc = 0;
                        const cx = 55;
                        const cy = 55;
                        const r = 46;
                        return pts.slice(0, 10).map((p, i) => {
                          const frac = Math.max(0, p.value) / totalV;
                          if (frac <= 0) return null;
                          const a1 = acc * Math.PI * 2 - Math.PI / 2;
                          acc += frac;
                          const a2 = acc * Math.PI * 2 - Math.PI / 2;
                          const x1 = cx + Math.cos(a1) * r;
                          const y1 = cy + Math.sin(a1) * r;
                          const x2 = cx + Math.cos(a2) * r;
                          const y2 = cy + Math.sin(a2) * r;
                          const large = frac > 0.5 ? 1 : 0;
                          const d =
                            frac >= 0.999
                              ? `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`
                              : `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`;
                          return (
                            <path key={i} d={d} fill={palette[i % palette.length]} stroke="var(--bg-canvas)" strokeWidth="1">
                              <title>{`${p.label}: ${p.value} (${(frac * 100).toFixed(1)}%)`}</title>
                            </path>
                          );
                        });
                      })()}
                    </svg>
                    <div className="min-w-0 flex-1 space-y-0.5 text-[10px] max-h-28 overflow-y-auto">
                      {pts.slice(0, 8).map((p, i) => (
                        <div key={i} className="flex items-center gap-1 min-w-0">
                          <span className="w-2 h-2 rounded-sm shrink-0" style={{ backgroundColor: palette[i % palette.length] }} />
                          <span className="truncate text-[var(--text-secondary)]">{p.label}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : cht.type === 'horizontal_bar' ? (
                  <svg viewBox="0 0 280 138" className={isFloating ? 'w-full h-full' : 'w-full h-36'}>
                    {pts.slice(0, 10).map((p, i) => {
                      const count = Math.min(pts.length, 10);
                      const rowH = 112 / count;
                      const bh = Math.max(5, rowH - 4);
                      const y = 10 + i * rowH;
                      const bw = Math.max(3, (Math.max(0, p.value) / maxV) * 190);
                      return (
                        <g key={i}>
                          <text x="64" y={y + bh / 2 + 2.5} fontSize="7.5" textAnchor="end" fill="var(--text-muted)">
                            {p.label.slice(0, 10)}
                          </text>
                          <rect x="68" y={y} width={bw} height={bh} rx="2" fill={palette[i % palette.length]}>
                            <title>{`${p.label}: ${p.value}`}</title>
                          </rect>
                          <text x={72 + bw} y={y + bh / 2 + 2.5} fontSize="7" fill="var(--text-faint)">
                            {Number.isInteger(p.value) ? p.value : p.value.toFixed(1)}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                ) : cht.type === 'area' ? (
                  <svg viewBox="0 0 280 132" className={isFloating ? 'w-full h-full' : 'w-full h-36'}>
                    <line x1="28" y1="10" x2="28" y2="98" stroke="var(--border-default)" strokeWidth="1" />
                    <line x1="28" y1="98" x2="270" y2="98" stroke="var(--border-default)" strokeWidth="1" />
                    <text x="8" y="54" fontSize="7.5" textAnchor="middle" fill="var(--text-faint)" transform="rotate(-90 8 54)">
                      {yTitle.slice(0, 14)}
                    </text>
                    <text x="149" y="126" fontSize="7.5" textAnchor="middle" fill="var(--text-faint)">
                      {xTitle.slice(0, 22)}
                    </text>
                    {(() => {
                      const linePts = pts.map((p, i) => ({
                        x: pts.length === 1 ? 149 : 34 + (i / (pts.length - 1)) * 228,
                        y: 96 - (Math.max(0, p.value) / maxV) * 80,
                        p,
                      }));
                      const polyStr = linePts.map((pt) => `${pt.x},${pt.y}`).join(' ');
                      const firstX = linePts[0]?.x ?? 34;
                      const lastX = linePts[linePts.length - 1]?.x ?? 262;
                      return (
                        <>
                          <polygon points={`${firstX},98 ${polyStr} ${lastX},98`} fill="var(--accent)" opacity="0.2" />
                          <polyline fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" points={polyStr} />
                          {linePts.map((pt, i) => (
                            <circle key={i} cx={pt.x} cy={pt.y} r="2.8" fill="var(--accent)">
                              <title>{`${pt.p.label}: ${pt.p.value}`}</title>
                            </circle>
                          ))}
                        </>
                      );
                    })()}
                  </svg>
                ) : cht.type === 'stepped_line' ? (
                  <svg viewBox="0 0 280 132" className={isFloating ? 'w-full h-full' : 'w-full h-36'}>
                    <line x1="28" y1="10" x2="28" y2="98" stroke="var(--border-default)" strokeWidth="1" />
                    <line x1="28" y1="98" x2="270" y2="98" stroke="var(--border-default)" strokeWidth="1" />
                    <text x="149" y="126" fontSize="7.5" textAnchor="middle" fill="var(--text-faint)">
                      {xTitle.slice(0, 22)}
                    </text>
                    {(() => {
                      const linePts = pts.map((p, i) => ({
                        x: pts.length === 1 ? 149 : 34 + (i / (pts.length - 1)) * 228,
                        y: 96 - (Math.max(0, p.value) / maxV) * 80,
                        p,
                      }));
                      let d = '';
                      linePts.forEach((pt, i) => {
                        d += i === 0 ? `M ${pt.x} ${pt.y}` : ` H ${pt.x} V ${pt.y}`;
                      });
                      return (
                        <>
                          <path d={d} fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinejoin="round" />
                          {linePts.map((pt, i) => (
                            <circle key={i} cx={pt.x} cy={pt.y} r="2.8" fill="var(--accent)">
                              <title>{`${pt.p.label}: ${pt.p.value}`}</title>
                            </circle>
                          ))}
                        </>
                      );
                    })()}
                  </svg>
                ) : cht.type === 'doughnut' ? (
                  <div className="flex items-center gap-2 w-full h-full">
                    <svg viewBox="0 0 110 110" className={isFloating ? 'h-full max-w-[55%] shrink-0' : 'w-28 h-28 shrink-0'}>
                      {(() => {
                        let acc = 0;
                        const cx = 55;
                        const cy = 55;
                        const r = 46;
                        return pts.slice(0, 10).map((p, i) => {
                          const frac = Math.max(0, p.value) / totalV;
                          if (frac <= 0) return null;
                          const a1 = acc * Math.PI * 2 - Math.PI / 2;
                          acc += frac;
                          const a2 = acc * Math.PI * 2 - Math.PI / 2;
                          const x1 = cx + Math.cos(a1) * r;
                          const y1 = cy + Math.sin(a1) * r;
                          const x2 = cx + Math.cos(a2) * r;
                          const y2 = cy + Math.sin(a2) * r;
                          const large = frac > 0.5 ? 1 : 0;
                          const d =
                            frac >= 0.999
                              ? `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`
                              : `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`;
                          return (
                            <path key={i} d={d} fill={palette[i % palette.length]} stroke="var(--bg-canvas)" strokeWidth="1">
                              <title>{`${p.label}: ${p.value} (${(frac * 100).toFixed(1)}%)`}</title>
                            </path>
                          );
                        });
                      })()}
                      <circle cx="55" cy="55" r="24" fill="var(--bg-canvas)" />
                      <text x="55" y="58" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="var(--text-primary)">
                        {totalV >= 1000 ? `${(totalV / 1000).toFixed(1)}k` : Math.round(totalV)}
                      </text>
                    </svg>
                    <div className="min-w-0 flex-1 space-y-0.5 text-[10px] max-h-28 overflow-y-auto">
                      {pts.slice(0, 8).map((p, i) => (
                        <div key={i} className="flex items-center gap-1 min-w-0">
                          <span className="w-2 h-2 rounded-sm shrink-0" style={{ backgroundColor: palette[i % palette.length] }} />
                          <span className="truncate text-[var(--text-secondary)]">{p.label}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : cht.type === 'radar' ? (
                  <svg viewBox="0 0 180 132" className={isFloating ? 'w-full h-full' : 'w-full h-36'}>
                    {(() => {
                      const cx = 90;
                      const cy = 66;
                      const maxR = 46;
                      const slice = pts.slice(0, 10);
                      const n = Math.max(3, slice.length);
                      const ring = (frac: number) =>
                        Array.from({ length: n }, (_, i) => {
                          const ang = (i / n) * Math.PI * 2 - Math.PI / 2;
                          return `${cx + Math.cos(ang) * maxR * frac},${cy + Math.sin(ang) * maxR * frac}`;
                        }).join(' ');
                      const dataPoly = slice
                        .map((p, i) => {
                          const ang = (i / n) * Math.PI * 2 - Math.PI / 2;
                          const rr = (Math.max(0, p.value) / maxV) * maxR;
                          return `${cx + Math.cos(ang) * rr},${cy + Math.sin(ang) * rr}`;
                        })
                        .join(' ');
                      return (
                        <>
                          {[0.33, 0.66, 1].map((f) => (
                            <polygon key={f} points={ring(f)} fill="none" stroke="var(--border-default)" strokeWidth="0.7" />
                          ))}
                          {slice.map((p, i) => {
                            const ang = (i / n) * Math.PI * 2 - Math.PI / 2;
                            return (
                              <g key={i}>
                                <line x1={cx} y1={cy} x2={cx + Math.cos(ang) * maxR} y2={cy + Math.sin(ang) * maxR} stroke="var(--border-subtle)" strokeWidth="0.7" />
                                <text
                                  x={cx + Math.cos(ang) * (maxR + 10)}
                                  y={cy + Math.sin(ang) * (maxR + 10) + 2}
                                  fontSize="6.5"
                                  textAnchor="middle"
                                  fill="var(--text-muted)"
                                >
                                  {p.label.slice(0, 6)}
                                </text>
                              </g>
                            );
                          })}
                          <polygon points={dataPoly} fill="var(--accent)" fillOpacity="0.22" stroke="var(--accent)" strokeWidth="1.8" />
                        </>
                      );
                    })()}
                  </svg>
                ) : cht.type === 'polar' ? (
                  <div className="flex items-center gap-2 w-full h-full">
                    <svg viewBox="0 0 110 110" className={isFloating ? 'h-full max-w-[55%] shrink-0' : 'w-28 h-28 shrink-0'}>
                      {(() => {
                        const cx = 55;
                        const cy = 55;
                        const maxR = 46;
                        const slice = pts.slice(0, 10);
                        const n = Math.max(1, slice.length);
                        return slice.map((p, i) => {
                          const r = Math.max(6, (Math.max(0, p.value) / maxV) * maxR);
                          const a1 = (i / n) * Math.PI * 2 - Math.PI / 2;
                          const a2 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2;
                          const x1 = cx + Math.cos(a1) * r;
                          const y1 = cy + Math.sin(a1) * r;
                          const x2 = cx + Math.cos(a2) * r;
                          const y2 = cy + Math.sin(a2) * r;
                          const d = `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2} Z`;
                          return (
                            <path key={i} d={d} fill={palette[i % palette.length]} opacity="0.88" stroke="var(--bg-canvas)" strokeWidth="1">
                              <title>{`${p.label}: ${p.value}`}</title>
                            </path>
                          );
                        });
                      })()}
                    </svg>
                    <div className="min-w-0 flex-1 space-y-0.5 text-[10px] max-h-28 overflow-y-auto">
                      {pts.slice(0, 8).map((p, i) => (
                        <div key={i} className="flex items-center gap-1 min-w-0">
                          <span className="w-2 h-2 rounded-sm shrink-0" style={{ backgroundColor: palette[i % palette.length] }} />
                          <span className="truncate text-[var(--text-secondary)]">{p.label}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <svg viewBox="0 0 280 132" className={isFloating ? 'w-full h-full' : 'w-full h-36'}>
                    <line x1="28" y1="10" x2="28" y2="98" stroke="var(--border-default)" strokeWidth="1" />
                    <line x1="28" y1="98" x2="270" y2="98" stroke="var(--border-default)" strokeWidth="1" />
                    <text x="8" y="54" fontSize="7.5" textAnchor="middle" fill="var(--text-faint)" transform="rotate(-90 8 54)">
                      {yTitle.slice(0, 14)}
                    </text>
                    <text x="149" y="126" fontSize="7.5" textAnchor="middle" fill="var(--text-faint)">
                      {xTitle.slice(0, 22)}
                    </text>
                    {(() => {
                      const xs = pts.map((p) => p.xVal);
                      const minX = Math.min(...xs);
                      const maxX = Math.max(...xs);
                      const spanX = maxX - minX || 1;
                      return pts.map((p, i) => {
                        const x = 36 + ((p.xVal - minX) / spanX) * 224;
                        const y = 96 - (Math.max(0, p.value) / maxV) * 80;
                        return (
                          <circle key={i} cx={x} cy={y} r="4" fill={palette[i % palette.length]} opacity="0.85">
                            <title>{`${p.label}: (${p.xVal}, ${p.value})`}</title>
                          </circle>
                        );
                      });
                    })()}
                  </svg>
                )}
              </div>
              {isFloating && (
                <div
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setChartDrag({
                      chartId: cht.id,
                      mode: 'resize',
                      startX: e.clientX,
                      startY: e.clientY,
                      origX: cht.x ?? 24,
                      origY: cht.y ?? 24,
                      origW: cht.w ?? 320,
                      origH: cht.h ?? 220,
                    });
                  }}
                  title="Drag to resize chart"
                  className="absolute right-0.5 bottom-0.5 w-4 h-4 cursor-nwse-resize flex items-end justify-end p-0.5 text-[var(--text-faint)] hover:text-[var(--accent)] touch-none"
                >
                  <svg viewBox="0 0 10 10" className="w-2.5 h-2.5">
                    <path d="M9 1L1 9M9 5L5 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                </div>
              )}
            </div>
          );
        };

        return (
          <>
            {workspaceCharts.map((cht) => renderChartCard(cht, true))}

            {(chartsPanelOpen || panelCharts.length > 0) && (
              <aside
                className={`border-t lg:border-t-0 lg:border-l border-[var(--border-default)] bg-[var(--bg-surface)] flex flex-col shrink-0 overflow-hidden transition-all ${
                  chartsPanelOpen ? 'h-64 lg:h-auto lg:w-[320px] xl:w-[360px]' : 'h-8 lg:h-auto lg:w-9'
                }`}
              >
                {!chartsPanelOpen ? (
                  <button
                    type="button"
                    onClick={() => setChartsPanelOpen(true)}
                    className="w-full h-full flex items-center justify-center gap-1.5 text-[11px] font-semibold text-[var(--accent)] hover:bg-[var(--bg-hover)] cursor-pointer lg:flex-col"
                    title="Open embedded charts panel"
                  >
                    <BarChart3 className="w-4 h-4 shrink-0" />
                    <span className="lg:[writing-mode:vertical-rl]">Charts ({panelCharts.length})</span>
                  </button>
                ) : (
                  <>
                    <div className="px-3 py-2 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 shrink-0">
                      <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--text-primary)]">
                        <BarChart3 className="w-3.5 h-3.5 text-[var(--accent)]" />
                        <span>Charts ({panelCharts.length})</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleAddChartFromSelection('bar', 'panel')}
                          className="h-6 px-2 rounded bg-[var(--accent-soft)] text-[var(--accent)] text-[10.5px] font-semibold hover:opacity-90 cursor-pointer"
                          title="Add chart from range or multi-selected cells"
                        >
                          + Panel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddChartFromSelection('bar', 'workspace')}
                          className="h-6 px-2 rounded border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] text-[10.5px] font-semibold cursor-pointer"
                          title="Insert floating chart onto the workspace canvas"
                        >
                          + Sheet
                        </button>
                        <button
                          type="button"
                          onClick={() => setChartsPanelOpen(false)}
                          className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] cursor-pointer"
                          title="Collapse charts panel"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="flex-1 overflow-y-auto p-3 space-y-3">
                      {panelCharts.length === 0 ? (
                        <p className="text-[12px] text-[var(--text-muted)] leading-relaxed">
                          Drag a range or <strong>Ctrl+Click</strong> multiple cells, then click <strong>+ Panel</strong> to dock here or <strong>+ Sheet</strong> to float directly on the workspace.
                        </p>
                      ) : (
                        panelCharts.map((cht) => renderChartCard(cht, false))
                      )}
                    </div>
                  </>
                )}
              </aside>
            )}
          </>
        );
      })()}
      </div>

      {/* Bottom Sheet Tabs + Live Selection Stats Bar (single scrollable row on mobile) */}
      <div className="px-2 sm:px-4 py-1.5 border-t border-[var(--border-default)] bg-[var(--bg-surface)] flex flex-nowrap overflow-x-auto items-center justify-between gap-2 text-[11px] shrink-0 min-w-0">
        <div className="flex items-center gap-1 shrink-0">
          {sheets.map((s, idx) => {
            const active = idx === activeSheetIdx;
            return (
              <div
                key={s.id}
                className={`h-7 px-2.5 rounded-md border inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                    : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                }`}
                onClick={() => {
                  commitEdit();
                  setActiveSheetIdx(idx);
                  setAnchor({ r: 0, c: 0 });
                  setFocus({ r: 0, c: 0 });
                }}
                onDoubleClick={() => setRenamingSheetId(s.id)}
              >
                {renamingSheetId === s.id ? (
                  <input
                    autoFocus
                    value={s.name}
                    onChange={(e) =>
                      setSheets((prev) =>
                        prev.map((sh, i) => (i === idx ? { ...sh, name: e.target.value } : sh))
                      )
                    }
                    onBlur={() => setRenamingSheetId(null)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === 'Escape') setRenamingSheetId(null);
                    }}
                    className="w-20 bg-transparent border-b border-[var(--accent)] outline-none text-[11px]"
                    onClick={(e) => e.stopPropagation()}
                  />
                ) : (
                  <span>{s.name}</span>
                )}
                {idx === 0 && (
                  <span title="Temp snapshot of library" className="inline-flex items-center">
                    <Lock className="w-2.5 h-2.5 opacity-60" />
                  </span>
                )}
                {sheets.length > 1 && idx > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteSheet(idx);
                    }}
                    className="hover:text-[var(--danger)] cursor-pointer"
                    title="Delete sheet"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
          <button
            type="button"
            onClick={addNewSheet}
            className="h-7 px-2 rounded-md border border-dashed border-[var(--border-default)] hover:border-[var(--accent)] text-[var(--text-secondary)] hover:text-[var(--accent)] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            title="Add blank scratch sheet"
          >
            <Plus className="w-3 h-3" /> Sheet
          </button>
        </div>

        <div className="flex items-center gap-2.5 font-mono text-[10.5px] text-[var(--text-muted)] shrink-0 whitespace-nowrap">
          {selectionStats ? (
            <>
              <span>Count: <strong className="text-[var(--text-primary)]">{selectionStats.nonEmpty}</strong></span>
              {selectionStats.numCount > 0 && (
                <>
                  <span>Sum: <strong className="text-[var(--accent)]">{Number(selectionStats.sum.toFixed(4)).toLocaleString()}</strong></span>
                  <span>Avg: <strong className="text-[var(--text-primary)]">{Number(selectionStats.avg.toFixed(4)).toLocaleString()}</strong></span>
                  <span>Min: <strong className="text-[var(--text-primary)]">{Number(selectionStats.min.toFixed(4)).toLocaleString()}</strong></span>
                  <span>Max: <strong className="text-[var(--text-primary)]">{Number(selectionStats.max.toFixed(4)).toLocaleString()}</strong></span>
                </>
              )}
            </>
          ) : (
            <span>
              {rows.length} rows × {cols.length} cols
            </span>
          )}

          {/* Horizontal Scroll Controls */}
          <div className="inline-flex items-center rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] overflow-hidden">
            <button
              type="button"
              onClick={() => scrollGridBy(-260)}
              className="h-6 w-6 flex items-center justify-center hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
              title="Scroll sheet left"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => scrollGridBy(260)}
              className="h-6 w-6 flex items-center justify-center border-l border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
              title="Scroll sheet right"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Zoom Controls */}
          <div className="inline-flex items-center rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] overflow-hidden">
            <button
              type="button"
              onClick={() => adjustZoom(zoom - 0.1)}
              disabled={zoom <= 0.5}
              className="h-6 w-6 flex items-center justify-center hover:bg-[var(--bg-hover)] disabled:opacity-35 text-[var(--text-secondary)] cursor-pointer"
              title="Zoom out (Ctrl + Scroll)"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => adjustZoom(1)}
              className="h-6 px-1.5 border-x border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] text-[10.5px] font-semibold text-[var(--text-primary)] cursor-pointer min-w-[42px]"
              title="Reset zoom to 100%"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => adjustZoom(zoom + 0.1)}
              disabled={zoom >= 2}
              className="h-6 w-6 flex items-center justify-center hover:bg-[var(--bg-hover)] disabled:opacity-35 text-[var(--text-secondary)] cursor-pointer"
              title="Zoom in (Ctrl + Scroll)"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Context Menu (Portaled above all overlays, auto-clamped & flips upward near bottom) */}
      {contextMenu &&
        createPortal(
          <div
            ref={menuRef}
            style={{ left: contextMenu.x, top: contextMenu.y }}
            onClick={(e) => e.stopPropagation()}
            className="fixed z-[130] w-56 max-h-[min(82vh,490px)] overflow-y-auto overscroll-contain rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xl py-1 text-[12px]"
          >
            <button
              type="button"
              onClick={() => { void handleCopy(true); setContextMenu(null); }}
              className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] flex items-center gap-2 cursor-pointer"
            >
              <Scissors className="w-3.5 h-3.5" /> Cut
            </button>
            <button
              type="button"
              onClick={() => { void handleCopy(false); setContextMenu(null); }}
              className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] flex items-center gap-2 cursor-pointer"
            >
              <ClipboardCopy className="w-3.5 h-3.5" /> Copy
            </button>
            <button
              type="button"
              onClick={() => { void handlePaste(); setContextMenu(null); }}
              className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] flex items-center gap-2 cursor-pointer"
            >
              <ClipboardPaste className="w-3.5 h-3.5" /> Paste
            </button>
            <button
              type="button"
              onClick={() => {
                setShareScope('selection');
                setShareCopied(false);
                setShareOpen(true);
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[var(--accent-soft)] text-[var(--accent)] font-medium flex items-center gap-2 cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" /> Share selection…
            </button>
            <button
              type="button"
              onClick={() => {
                handleSendScopeToDoc('selection');
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[#f5f3ff] dark:hover:bg-[#2e1065]/40 text-[#7c3aed] dark:text-[#c4b5fd] font-medium flex items-center gap-2 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" /> Add selection to Doc…
            </button>
            <button
              type="button"
              onClick={() => openTempReport('selection')}
              className="w-full px-3 py-1.5 text-left hover:bg-[var(--accent-soft)] text-[var(--accent)] font-medium flex items-center gap-2 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" /> {onSendToReports ? 'Send to Reports…' : 'Create report (temp)…'}
            </button>
            <div className="my-1 border-t border-[var(--border-subtle)]" />
            <button
              type="button"
              onClick={() => { insertRowAt(anchor.r); setContextMenu(null); }}
              className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] flex items-center gap-2 cursor-pointer"
            >
              <Rows3 className="w-3.5 h-3.5" /> Insert row above
            </button>
            <button
              type="button"
              onClick={() => { insertRowAt(anchor.r + 1); setContextMenu(null); }}
              className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] flex items-center gap-2 cursor-pointer"
            >
              <Rows3 className="w-3.5 h-3.5" /> Insert row below
            </button>
            <button
              type="button"
              onClick={() => { deleteSelectedRows(); setContextMenu(null); }}
              className="w-full px-3 py-1.5 text-left hover:bg-[var(--danger-soft)] text-[var(--danger)] flex items-center gap-2 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete row(s)
            </button>
            <div className="my-1 border-t border-[var(--border-subtle)]" />
            <button
              type="button"
              onClick={() => { insertColAt(anchor.c); setContextMenu(null); }}
              className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] flex items-center gap-2 cursor-pointer"
            >
              <Columns3 className="w-3.5 h-3.5" /> Insert column left
            </button>
            <button
              type="button"
              onClick={() => { insertColAt(anchor.c + 1); setContextMenu(null); }}
              className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] flex items-center gap-2 cursor-pointer"
            >
              <Columns3 className="w-3.5 h-3.5" /> Insert column right
            </button>
            <button
              type="button"
              onClick={() => { deleteSelectedCols(); setContextMenu(null); }}
              className="w-full px-3 py-1.5 text-left hover:bg-[var(--danger-soft)] text-[var(--danger)] flex items-center gap-2 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete column(s)
            </button>
            <button
              type="button"
              onClick={() => { hideSelectedCols(); setContextMenu(null); }}
              className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] flex items-center gap-2 cursor-pointer"
            >
              <EyeOff className="w-3.5 h-3.5" /> Hide column(s)
            </button>
            {hiddenColIds.size > 0 && (
              <button
                type="button"
                onClick={() => { showAllCols(); setContextMenu(null); }}
                className="w-full px-3 py-1.5 text-left hover:bg-[var(--accent-soft)] text-[var(--accent)] flex items-center gap-2 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" /> Show all hidden ({hiddenColIds.size})
              </button>
            )}
            <div className="my-1 border-t border-[var(--border-subtle)]" />
            <button
              type="button"
              onClick={() => {
                const rPos = visibleRowIndices.indexOf(anchor.r);
                const targetCount = rPos >= 0 ? rPos + 1 : 0;
                setFrozenRows((v) => (v === targetCount ? 0 : targetCount));
                setContextMenu(null);
                onNotify?.(
                  frozenRows === targetCount ? 'Unfroze rows' : `Froze entire row(s) 1–${anchor.r + 1}`
                );
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] flex items-center gap-2 cursor-pointer"
            >
              <Rows3 className="w-3.5 h-3.5" /> Freeze entire row (1–{anchor.r + 1})
            </button>
            <button
              type="button"
              onClick={() => {
                const cPos = visibleCols.findIndex((x) => x.cIdx === anchor.c);
                const targetCount = cPos >= 0 ? cPos + 1 : 0;
                setFrozenCols((v) => (v === targetCount ? 0 : targetCount));
                setContextMenu(null);
                onNotify?.(
                  frozenCols === targetCount
                    ? 'Unfroze columns'
                    : `Froze entire column(s) A–${colIndexToLetter(anchor.c)}`
                );
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] flex items-center gap-2 cursor-pointer"
            >
              <Columns3 className="w-3.5 h-3.5" /> Freeze entire column (A–{colIndexToLetter(anchor.c)})
            </button>
            <button
              type="button"
              onClick={() => {
                const rPos = visibleRowIndices.indexOf(anchor.r);
                const cPos = visibleCols.findIndex((x) => x.cIdx === anchor.c);
                setFrozenRows(rPos >= 0 ? rPos + 1 : 0);
                setFrozenCols(cPos >= 0 ? cPos + 1 : 0);
                setContextMenu(null);
                onNotify?.(`Frozen up to ${colIndexToLetter(anchor.c)}${anchor.r + 1}`);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] flex items-center gap-2 cursor-pointer"
            >
              <Pin className="w-3.5 h-3.5" /> Freeze up to here
            </button>
            {(frozenRows > 0 || frozenCols > 0) && (
              <button
                type="button"
                onClick={() => { setFrozenRows(0); setFrozenCols(0); setContextMenu(null); }}
                className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] text-[var(--danger)] flex items-center gap-2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" /> Unfreeze all panes
              </button>
            )}
            <div className="my-1 border-t border-[var(--border-subtle)]" />
            <button
              type="button"
              onClick={() => { handleMergeSelection(); setContextMenu(null); }}
              className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] flex items-center gap-2 cursor-pointer"
            >
              <Combine className="w-3.5 h-3.5" /> Merge cells
            </button>
            <button
              type="button"
              onClick={() => { handleUnmergeSelection(); setContextMenu(null); }}
              className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] flex items-center gap-2 cursor-pointer"
            >
              <Grid className="w-3.5 h-3.5" /> Unmerge cells
            </button>
            <button
              type="button"
              onClick={() => { handleOpenNoteEditor(); setContextMenu(null); }}
              className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] flex items-center gap-2 cursor-pointer"
            >
              <StickyNote className="w-3.5 h-3.5" /> Add / edit cell note…
            </button>
            <button
              type="button"
              onClick={() => { handleOpenValidationEditor(); setContextMenu(null); }}
              className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] flex items-center gap-2 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" /> Data validation…
            </button>
            <div className="px-3 py-1.5 space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-faint)]">
                Toggle border side
              </div>
              <div className="grid grid-cols-4 gap-1">
                {(['top', 'right', 'bottom', 'left'] as BorderSideKey[]).map((side) => (
                  <button
                    key={side}
                    type="button"
                    onClick={() => {
                      applyBorderToSelection(side, { toggleSingle: true });
                      setContextMenu(null);
                    }}
                    className="h-6 rounded border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[10px] capitalize cursor-pointer"
                  >
                    {side[0].toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={() => { handleAddChartFromSelection('bar', 'panel'); setContextMenu(null); }}
              className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] flex items-center gap-2 cursor-pointer"
            >
              <PanelRight className="w-3.5 h-3.5" /> Chart selection → Side panel
            </button>
            <button
              type="button"
              onClick={() => { handleAddChartFromSelection('bar', 'workspace'); setContextMenu(null); }}
              className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] flex items-center gap-2 cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" /> Chart selection → Workspace
            </button>
            <div className="my-1 border-t border-[var(--border-subtle)]" />
            {activeCol && (
              <>
                <button
                  type="button"
                  onClick={() => { toggleSortCol(activeCol.id, 'asc'); setContextMenu(null); }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] flex items-center gap-2 cursor-pointer"
                >
                  <ArrowDownAZ className="w-3.5 h-3.5" /> Sort A → Z
                </button>
                <button
                  type="button"
                  onClick={() => { toggleSortCol(activeCol.id, 'desc'); setContextMenu(null); }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] flex items-center gap-2 cursor-pointer"
                >
                  <ArrowUpZA className="w-3.5 h-3.5" /> Sort Z → A
                </button>
                <button
                  type="button"
                  onClick={() => { handleAutoFitCol(activeCol.id); setContextMenu(null); }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] flex items-center gap-2 cursor-pointer"
                >
                  <Grid className="w-3.5 h-3.5" /> Auto-fit column
                </button>
              </>
            )}
            <div className="my-1 border-t border-[var(--border-subtle)]" />
            <button
              type="button"
              onClick={() => { clearSelectionContents(); setContextMenu(null); }}
              className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] flex items-center gap-2 cursor-pointer"
            >
              <Eraser className="w-3.5 h-3.5" /> Clear contents
            </button>
            <button
              type="button"
              onClick={() => { applyFormatToSelection('clear'); setContextMenu(null); }}
              className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] flex items-center gap-2 cursor-pointer"
            >
              <Eraser className="w-3.5 h-3.5" /> Clear formatting
            </button>
          </div>,
          document.body
        )}

      {/* Share Selection / Sheet Modal (Portaled above all overlays) */}
      {shareOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[140] bg-black/45 flex items-center justify-center p-3 sm:p-4"
            onClick={() => setShareOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xl flex flex-col max-h-[85vh] overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Share2 className="w-4 h-4 text-[var(--accent)] shrink-0" />
                  <h3 className="font-semibold text-[14px] text-[var(--text-primary)] truncate">
                    Share Spreadsheet Data
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShareOpen(false)}
                  className="w-7 h-7 rounded-md hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 flex flex-col gap-3 overflow-y-auto">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-0.5 text-[11.5px]">
                    <button
                      type="button"
                      onClick={() => { setShareScope('selection'); setShareCopied(false); }}
                      className={`px-2.5 py-1 rounded-md cursor-pointer font-medium ${
                        shareScope === 'selection'
                          ? 'bg-[var(--accent)] text-white'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Selected ({getSelectedCoords().length})
                    </button>
                    <button
                      type="button"
                      onClick={() => { setShareScope('sheet'); setShareCopied(false); }}
                      className={`px-2.5 py-1 rounded-md cursor-pointer font-medium ${
                        shareScope === 'sheet'
                          ? 'bg-[var(--accent)] text-white'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Full Sheet
                    </button>
                  </div>

                  <div className="inline-flex rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-0.5 text-[11.5px]">
                    {(['tsv', 'csv', 'markdown'] as const).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => { setShareFormat(fmt); setShareCopied(false); }}
                        className={`px-2.5 py-1 rounded-md cursor-pointer font-medium ${
                          shareFormat === fmt
                            ? 'bg-[var(--bg-surface)] text-[var(--accent)] shadow-xs'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {fmt === 'tsv' ? 'Text' : fmt === 'csv' ? 'CSV' : 'Markdown'}
                      </button>
                    ))}
                  </div>
                </div>

                <textarea
                  readOnly
                  value={sharePayload}
                  rows={9}
                  className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5 font-mono text-[11.5px] text-[var(--text-primary)] outline-none resize-y"
                />
              </div>

              <div className="px-4 py-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-end gap-2 bg-[var(--bg-canvas)]/50">
                <button
                  type="button"
                  onClick={() => handleSendScopeToDoc(shareScope)}
                  className="h-8 px-3 rounded-lg border border-violet-500/40 bg-violet-500/10 hover:bg-violet-500/20 text-[12px] font-medium text-violet-700 dark:text-violet-300 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" /> Add to Doc
                </button>
                <button
                  type="button"
                  onClick={() => openTempReport(shareScope)}
                  className="h-8 px-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-[12px] font-medium text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" /> {onSendToReports ? 'Send to Reports' : 'Create Report (Temp)'}
                </button>
                {onSendToSharedChat && (
                  <button
                    type="button"
                    onClick={() => {
                      const label = `${library.name} — ${sheet.name} (${shareScope === 'selection' ? 'Selection' : 'Sheet'})`;
                      onSendToSharedChat(`${label}\n\n${sharePayload}`, label);
                      setShareOpen(false);
                    }}
                    className="h-8 px-3 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] hover:opacity-90 text-[12px] font-medium text-[var(--accent)] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" /> Shared Chat
                  </button>
                )}
                {onSendToAiAssistant && (
                  <button
                    type="button"
                    onClick={() => {
                      const label = `${library.name} — ${sheet.name}`;
                      onSendToAiAssistant(
                        `Analyze this spreadsheet data from ${label}:\n\n${sharePayload}`,
                        label
                      );
                      setShareOpen(false);
                    }}
                    className="h-8 px-3 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] hover:opacity-90 text-[12px] font-medium text-[var(--accent)] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" /> AI Assistant
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(sharePayload);
                      setShareCopied(true);
                      onNotify?.('Copied to clipboard');
                    } catch {
                      onNotify?.('Select text above to copy manually');
                    }
                  }}
                  className="h-8 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[12px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {shareCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {shareCopied ? 'Copied' : 'Copy'}
                </button>
                {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.share({
                          title: `${library.name} — ${sheet.name}`,
                          text: sharePayload,
                        });
                      } catch {
                        // user dismissed share sheet
                      }
                    }}
                    className="h-8 px-3.5 rounded-lg bg-[var(--accent)] hover:opacity-95 text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" /> Share
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Temporary Report Workspace Modal */}
      {tempReportOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[150] bg-black/50 flex items-center justify-center p-2 sm:p-4"
            onClick={() => setTempReportOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-5xl rounded-2xl border border-[var(--border-default)] bg-[var(--bg-canvas)] shadow-2xl flex flex-col max-h-[92vh] overflow-hidden"
            >
              {/* Header */}
              <div className="px-4 py-3 border-b border-[var(--border-default)] bg-[var(--bg-surface)] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-4 h-4 text-emerald-600 shrink-0" />
                  <div className="min-w-0">
                    <h3 className="font-bold text-[14px] text-[var(--text-primary)] truncate">
                      Temporary Report Workspace
                    </h3>
                    <p className="text-[11px] text-[var(--text-muted)] truncate">
                      Read-only snapshot from spreadsheet — changes here never modify your database
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setTempReportOpen(false)}
                  className="w-8 h-8 rounded-lg hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Controls Bar (scrollable single row on mobile) */}
              <div className="px-3 sm:px-4 py-2 border-b border-[var(--border-default)] bg-[var(--bg-surface)] flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
                <div className="inline-flex rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-0.5 text-[11px] shrink-0">
                  <button
                    type="button"
                    onClick={() => setTempReportScope('selection')}
                    className={`px-2 py-1 rounded-md cursor-pointer font-medium whitespace-nowrap ${
                      tempReportScope === 'selection'
                        ? 'bg-[var(--accent)] text-white'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    Selected ({getSelectedCoords().length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTempReportScope('sheet')}
                    className={`px-2 py-1 rounded-md cursor-pointer font-medium whitespace-nowrap ${
                      tempReportScope === 'sheet'
                        ? 'bg-[var(--accent)] text-white'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    Full Sheet
                  </button>
                </div>

                <select
                  value={tempReportPageSize}
                  onChange={(e) => setTempReportPageSize(e.target.value as 'A4' | 'A3' | 'A5' | 'Letter')}
                  className="h-7 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[11px] text-[var(--text-primary)] outline-none shrink-0 cursor-pointer"
                >
                  <option value="A4">Page: A4</option>
                  <option value="A3">Page: A3</option>
                  <option value="A5">Page: A5</option>
                  <option value="Letter">Page: Letter</option>
                </select>

                <select
                  value={tempReportOrientation}
                  onChange={(e) => setTempReportOrientation(e.target.value as 'portrait' | 'landscape')}
                  className="h-7 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[11px] text-[var(--text-primary)] outline-none shrink-0 cursor-pointer"
                >
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>

                <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] px-2 h-7 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] shrink-0 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={tempReportShowStats}
                    onChange={(e) => setTempReportShowStats(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  KPI Summary
                </label>
              </div>

              {/* Scrollable Report Editor + Live Paper Preview */}
              <div className="flex-1 overflow-y-auto p-3 sm:p-5 flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={tempReportTitle}
                    onChange={(e) => setTempReportTitle(e.target.value)}
                    placeholder="Report title"
                    className="h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[13px] font-semibold text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  />
                  <input
                    type="text"
                    value={tempReportSubtitle}
                    onChange={(e) => setTempReportSubtitle(e.target.value)}
                    placeholder="Subtitle (optional)"
                    className="h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  />
                  <textarea
                    value={tempReportNotes}
                    onChange={(e) => setTempReportNotes(e.target.value)}
                    placeholder="Add executive summary, notes, or takeaways..."
                    rows={2}
                    className="sm:col-span-2 px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] resize-y"
                  />
                </div>

                {/* Live Paper Preview */}
                <div className="rounded-xl border border-[var(--border-default)] bg-white text-slate-900 shadow-sm p-4 sm:p-6">
                  <div className="border-b-2 border-blue-600 pb-3 mb-4">
                    <h4 className="text-[18px] sm:text-[20px] font-extrabold text-slate-900">
                      {tempReportTitle || 'Untitled Report'}
                    </h4>
                    {tempReportSubtitle && (
                      <p className="text-[12px] text-slate-600 mt-0.5">{tempReportSubtitle}</p>
                    )}
                    <p className="text-[10.5px] text-slate-500 mt-1.5">
                      Generated {new Date().toLocaleString()} · {tempReportPageSize} {tempReportOrientation} · {tempReportData.rows.length} rows × {tempReportData.headers.length} columns
                    </p>
                  </div>

                  {tempReportNotes && (
                    <div className="mb-4 px-3 py-2 rounded-r-md border-l-4 border-blue-600 bg-slate-50 text-[12px] text-slate-700 whitespace-pre-wrap">
                      {tempReportNotes}
                    </div>
                  )}

                  {tempReportShowStats && tempReportData.stats.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Rows</div>
                        <div className="text-[16px] font-extrabold text-slate-900 mt-0.5">
                          {tempReportData.rows.length.toLocaleString()}
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Columns</div>
                        <div className="text-[16px] font-extrabold text-slate-900 mt-0.5">
                          {tempReportData.headers.length.toLocaleString()}
                        </div>
                      </div>
                      {tempReportData.stats.slice(0, 6).map((st) => (
                        <div key={st.label} className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 min-w-0">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 truncate">
                            {st.label} (Sum)
                          </div>
                          <div className="text-[16px] font-extrabold text-slate-900 mt-0.5 truncate">
                            {Number(st.sum.toFixed(2)).toLocaleString()}
                          </div>
                          <div className="text-[9.5px] text-slate-500">
                            Avg {Number(st.avg.toFixed(2)).toLocaleString()} · n={st.count}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full border-collapse text-[11px]">
                      <thead>
                        <tr className="bg-slate-100">
                          {tempReportData.headers.map((h, i) => (
                            <th
                              key={`${h}-${i}`}
                              className="px-2.5 py-2 text-left font-bold text-slate-800 border-b border-r last:border-r-0 border-slate-200 whitespace-nowrap"
                            >
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {tempReportData.rows.map((row, ri) => (
                          <tr key={ri} className={ri % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                            {row.map((cell, ci) => (
                              <td
                                key={ci}
                                className="px-2.5 py-1.5 text-slate-700 border-b border-r last:border-r-0 border-slate-200 align-top max-w-[260px] break-words"
                              >
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Footer Actions */}
              <div className="px-4 py-3 border-t border-[var(--border-default)] bg-[var(--bg-surface)] flex flex-wrap items-center justify-end gap-2 shrink-0">
                {onSendToSharedChat && (
                  <button
                    type="button"
                    onClick={() => {
                      onSendToSharedChat(tempReportData.markdown, tempReportTitle || 'Temp Report');
                      setTempReportOpen(false);
                    }}
                    className="h-8 px-3 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)] text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" /> Shared Chat
                  </button>
                )}
                {onSendToAiAssistant && (
                  <button
                    type="button"
                    onClick={() => {
                      onSendToAiAssistant(
                        `Review this report and highlight key insights:\n\n${tempReportData.markdown}`,
                        tempReportTitle || 'Temp Report'
                      );
                      setTempReportOpen(false);
                    }}
                    className="h-8 px-3 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)] text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" /> AI Insights
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(tempReportData.markdown);
                      onNotify?.('Report Markdown copied');
                    } catch {
                      onNotify?.('Could not copy report');
                    }
                  }}
                  className="h-8 px-3 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" /> Copy Markdown
                </button>
                <button
                  type="button"
                  onClick={handleDownloadTempReportCsv}
                  className="h-8 px-3 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </button>
                <button
                  type="button"
                  onClick={handlePrintTempReport}
                  className="h-8 px-3.5 rounded-lg bg-[var(--accent)] hover:opacity-95 text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Print / PDF
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Header AutoFilter Popover */}
      {filterMenu &&
        typeof document !== 'undefined' &&
        (() => {
          const col = cols.find((c) => c.id === filterMenu.colId);
          if (!col) return null;
          const counts = new Map<string, number>();
          const colors = new Set<string>();
          rows.forEach((r) => {
            const k = cellKey(r.id, col.id);
            const raw = evalCache.get(k) ?? r.cells[col.id] ?? '';
            const str = String(raw ?? '').trim();
            const label = str === '' ? '(Blanks)' : str;
            counts.set(label, (counts.get(label) || 0) + 1);
            if (formats[k]?.bgColor) colors.add(formats[k].bgColor!);
          });
          const uniqueVals = Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
          const q = filterSearch.trim().toLowerCase();
          const shown = q ? uniqueVals.filter(([v]) => v.toLowerCase().includes(q)) : uniqueVals;
          const curFilter = colFilters[col.id] || { hiddenValues: [] as string[] };
          const hiddenSet = new Set(curFilter.hiddenValues);
          const updateFilter = (next: { hiddenValues: string[]; fillColor?: string }) => {
            setColFilters((prev) => {
              if (next.hiddenValues.length === 0 && !next.fillColor) {
                const cp = { ...prev };
                delete cp[col.id];
                return cp;
              }
              return { ...prev, [col.id]: next };
            });
          };
          return createPortal(
            <>
              <div className="fixed inset-0 z-[129]" onClick={() => setFilterMenu(null)} />
              <div
                style={{ left: filterMenu.x, top: filterMenu.y }}
                onClick={(e) => e.stopPropagation()}
                className="fixed z-[130] w-64 rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] shadow-2xl p-2.5 space-y-2 text-[12px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--text-primary)] truncate">Filter: {col.header}</span>
                  <button type="button" onClick={() => setFilterMenu(null)} className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => { toggleSortCol(col.id, 'asc'); setFilterMenu(null); }}
                    className="h-7 px-2 rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <ArrowDownAZ className="w-3 h-3" /> Sort A→Z
                  </button>
                  <button
                    type="button"
                    onClick={() => { toggleSortCol(col.id, 'desc'); setFilterMenu(null); }}
                    className="h-7 px-2 rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <ArrowUpZA className="w-3 h-3" /> Sort Z→A
                  </button>
                </div>
                {colors.size > 0 && (
                  <div className="space-y-1">
                    <div className="text-[10.5px] font-medium text-[var(--text-muted)]">Filter by fill color</div>
                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        onClick={() => updateFilter({ ...curFilter, fillColor: undefined })}
                        className={`h-5 px-1.5 rounded text-[10px] border cursor-pointer ${!curFilter.fillColor ? 'border-[var(--accent)] text-[var(--accent)]' : 'border-[var(--border-default)]'}`}
                      >
                        Any
                      </button>
                      {Array.from(colors).map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => updateFilter({ ...curFilter, fillColor: curFilter.fillColor === hex ? undefined : hex })}
                          style={{ backgroundColor: hex }}
                          className={`w-5 h-5 rounded border cursor-pointer ${curFilter.fillColor === hex ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/40' : 'border-black/20'}`}
                          title={hex}
                        />
                      ))}
                    </div>
                  </div>
                )}
                <input
                  type="text"
                  value={filterSearch}
                  onChange={(e) => setFilterSearch(e.target.value)}
                  placeholder="Search values…"
                  className="w-full h-7 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] text-[11.5px] outline-none focus:border-[var(--accent)]"
                />
                <div className="flex items-center justify-between text-[10.5px] px-0.5">
                  <button
                    type="button"
                    onClick={() => updateFilter({ ...curFilter, hiddenValues: [] })}
                    className="text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    onClick={() => updateFilter({ ...curFilter, hiddenValues: uniqueVals.map(([v]) => v) })}
                    className="text-[var(--text-muted)] hover:underline cursor-pointer"
                  >
                    Deselect all
                  </button>
                </div>
                <div className="max-h-44 overflow-y-auto space-y-0.5 border-t border-[var(--border-subtle)] pt-1">
                  {shown.map(([val, cnt]) => {
                    const checked = !hiddenSet.has(val);
                    return (
                      <label key={val} className="flex items-center gap-2 px-1 py-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const next = new Set(hiddenSet);
                            if (checked) next.add(val);
                            else next.delete(val);
                            updateFilter({ ...curFilter, hiddenValues: Array.from(next) });
                          }}
                          className="accent-[var(--accent)]"
                        />
                        <span className="flex-1 min-w-0 truncate text-[11.5px]">{val}</span>
                        <span className="font-mono text-[10px] text-[var(--text-faint)]">{cnt}</span>
                      </label>
                    );
                  })}
                </div>
                <div className="flex justify-end gap-1.5 pt-1 border-t border-[var(--border-subtle)]">
                  <button
                    type="button"
                    onClick={() => {
                      updateFilter({ hiddenValues: [], fillColor: undefined });
                      setFilterMenu(null);
                    }}
                    className="h-7 px-2.5 rounded-md border border-[var(--border-default)] text-[11px] hover:bg-[var(--bg-hover)] cursor-pointer"
                  >
                    Clear filter
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterMenu(null)}
                    className="h-7 px-3 rounded-md bg-[var(--accent)] text-white text-[11px] font-semibold cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            </>,
            document.body
          );
        })()}

      {/* Cell Note Modal */}
      {noteModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[140] bg-black/45 flex items-center justify-center p-4" onClick={() => setNoteModal(null)}>
            <div
              className="w-full max-w-sm rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xl p-4 space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <span className="text-[13.5px] font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                  <StickyNote className="w-4 h-4 text-amber-500" />
                  Cell Note ({colIndexToLetter(noteModal.c)}{noteModal.r + 1})
                </span>
                <button type="button" onClick={() => setNoteModal(null)} className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <textarea
                autoFocus
                rows={4}
                value={noteModal.text}
                onChange={(e) => setNoteModal({ ...noteModal, text: e.target.value })}
                placeholder="Write a note or comment for this cell…"
                className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5 text-[12.5px] outline-none focus:border-[var(--accent)]"
              />
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const row = rows[noteModal.r];
                    const col = cols[noteModal.c];
                    if (row && col) {
                      const k = cellKey(row.id, col.id);
                      updateActiveSheet((s) => {
                        const next = { ...(s.notes || {}) };
                        delete next[k];
                        return { ...s, notes: next };
                      });
                    }
                    setNoteModal(null);
                  }}
                  className="h-8 px-3 rounded-lg text-[12px] text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
                >
                  Delete note
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setNoteModal(null)}
                    className="h-8 px-3 rounded-lg border border-[var(--border-default)] text-[12px] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const row = rows[noteModal.r];
                      const col = cols[noteModal.c];
                      if (row && col) {
                        const k = cellKey(row.id, col.id);
                        const trimmed = noteModal.text.trim();
                        updateActiveSheet((s) => {
                          const next = { ...(s.notes || {}) };
                          if (trimmed) next[k] = trimmed;
                          else delete next[k];
                          return { ...s, notes: next };
                        });
                      }
                      setNoteModal(null);
                    }}
                    className="h-8 px-3.5 rounded-lg bg-[var(--accent)] text-white text-[12px] font-semibold cursor-pointer"
                  >
                    Save note
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Data Validation Modal */}
      {validationModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[140] bg-black/45 flex items-center justify-center p-4" onClick={() => setValidationModal(null)}>
            <div
              className="w-full max-w-md rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xl p-4 space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <span className="text-[13.5px] font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[var(--accent)]" />
                  Data Validation ({colIndexToLetter(validationModal.range.c1)}{validationModal.range.r1 + 1}:{colIndexToLetter(validationModal.range.c2)}{validationModal.range.r2 + 1})
                </span>
                <button type="button" onClick={() => setValidationModal(null)} className="p-1 rounded hover:bg-[var(--bg-hover)] cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-2.5 text-[12.5px]">
                <label className="block space-y-1">
                  <span className="text-[11.5px] font-medium text-[var(--text-secondary)]">Validation type</span>
                  <select
                    value={validationModal.type}
                    onChange={(e) => setValidationModal({ ...validationModal, type: e.target.value as CellValidation['type'] })}
                    className="w-full h-9 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] outline-none focus:border-[var(--accent)]"
                  >
                    <option value="list">Dropdown list</option>
                    <option value="number">Number range</option>
                    <option value="date">Date range</option>
                    <option value="text_length">Text length</option>
                  </select>
                </label>
                {validationModal.type === 'list' ? (
                  <label className="block space-y-1">
                    <span className="text-[11.5px] font-medium text-[var(--text-secondary)]">Allowed options (comma-separated)</span>
                    <input
                      type="text"
                      value={validationModal.optionsText}
                      onChange={(e) => setValidationModal({ ...validationModal, optionsText: e.target.value })}
                      placeholder="Open, In Progress, Done"
                      className="w-full h-9 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] outline-none focus:border-[var(--accent)]"
                    />
                  </label>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block space-y-1">
                      <span className="text-[11.5px] font-medium text-[var(--text-secondary)]">Min (optional)</span>
                      <input
                        type={validationModal.type === 'date' ? 'date' : 'text'}
                        value={validationModal.min}
                        onChange={(e) => setValidationModal({ ...validationModal, min: e.target.value })}
                        className="w-full h-9 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] outline-none focus:border-[var(--accent)]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11.5px] font-medium text-[var(--text-secondary)]">Max (optional)</span>
                      <input
                        type={validationModal.type === 'date' ? 'date' : 'text'}
                        value={validationModal.max}
                        onChange={(e) => setValidationModal({ ...validationModal, max: e.target.value })}
                        className="w-full h-9 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] outline-none focus:border-[var(--accent)]"
                      />
                    </label>
                  </div>
                )}
                <label className="block space-y-1">
                  <span className="text-[11.5px] font-medium text-[var(--text-secondary)]">Custom warning message (optional)</span>
                  <input
                    type="text"
                    value={validationModal.message}
                    onChange={(e) => setValidationModal({ ...validationModal, message: e.target.value })}
                    placeholder="Please enter a valid value"
                    className="w-full h-9 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] outline-none focus:border-[var(--accent)]"
                  />
                </label>
              </div>
              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => {
                    updateActiveSheet((s) => {
                      const next = { ...(s.validations || {}) };
                      for (let r = validationModal.range.r1; r <= validationModal.range.r2; r += 1) {
                        for (let c = validationModal.range.c1; c <= validationModal.range.c2; c += 1) {
                          const row = s.rows[r];
                          const col = s.cols[c];
                          if (row && col) delete next[cellKey(row.id, col.id)];
                        }
                      }
                      return { ...s, validations: next };
                    });
                    setValidationModal(null);
                  }}
                  className="h-8 px-3 rounded-lg text-[12px] text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
                >
                  Clear rule
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setValidationModal(null)}
                    className="h-8 px-3 rounded-lg border border-[var(--border-default)] text-[12px] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const rule: CellValidation = {
                        type: validationModal.type,
                        options:
                          validationModal.type === 'list'
                            ? validationModal.optionsText
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean)
                            : undefined,
                        min: validationModal.min.trim() || undefined,
                        max: validationModal.max.trim() || undefined,
                        message: validationModal.message.trim() || undefined,
                      };
                      updateActiveSheet((s) => {
                        const next = { ...(s.validations || {}) };
                        for (let r = validationModal.range.r1; r <= validationModal.range.r2; r += 1) {
                          for (let c = validationModal.range.c1; c <= validationModal.range.c2; c += 1) {
                            const row = s.rows[r];
                            const col = s.cols[c];
                            if (row && col) next[cellKey(row.id, col.id)] = rule;
                          }
                        }
                        return { ...s, validations: next };
                      });
                      setValidationModal(null);
                      onNotify?.('Applied data validation rule.');
                    }}
                    className="h-8 px-3.5 rounded-lg bg-[var(--accent)] text-white text-[12px] font-semibold cursor-pointer"
                  >
                    Apply rule
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Share / Export Chart Modal */}
      {shareChartModal &&
        createPortal(
          <div
            className="fixed inset-0 z-[140] bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
            onClick={() => setShareChartModal(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xl p-4 sm:p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Share2 className="w-4 h-4 text-[var(--accent)] shrink-0" />
                  <h3 className="text-[14.5px] font-bold text-[var(--text-primary)] truncate">
                    Share Chart — {shareChartModal.chart.title || 'Chart'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShareChartModal(null)}
                  className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-muted)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div
                className="rounded-xl border border-[var(--border-subtle)] bg-white p-2 overflow-hidden flex items-center justify-center"
                dangerouslySetInnerHTML={{ __html: shareChartModal.svgMarkup }}
              />

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const blob = new Blob([shareChartModal.svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${(shareChartModal.chart.title || 'chart').toLowerCase().replace(/\s+/g, '_')}.svg`;
                    a.click();
                    URL.revokeObjectURL(url);
                    onNotify?.('Downloaded chart as SVG.');
                  }}
                  className="h-9 px-3 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> SVG
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const img = new Image();
                    const blob = new Blob([shareChartModal.svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    img.onload = () => {
                      const canvas = document.createElement('canvas');
                      canvas.width = 1120;
                      canvas.height = 680;
                      const ctx = canvas.getContext('2d');
                      if (ctx) {
                        ctx.fillStyle = '#ffffff';
                        ctx.fillRect(0, 0, canvas.width, canvas.height);
                        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                        const pngUrl = canvas.toDataURL('image/png');
                        const a = document.createElement('a');
                        a.href = pngUrl;
                        a.download = `${(shareChartModal.chart.title || 'chart').toLowerCase().replace(/\s+/g, '_')}.png`;
                        a.click();
                        onNotify?.('Downloaded chart as PNG.');
                      }
                      URL.revokeObjectURL(url);
                    };
                    img.src = url;
                  }}
                  className="h-9 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> PNG
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const md = [
                      `### ${shareChartModal.chart.title || 'Chart'} (${shareChartModal.chart.type.toUpperCase()})`,
                      `Source: ${shareChartModal.sourceBadge} · X: ${shareChartModal.xTitle} · Y: ${shareChartModal.yTitle}`,
                      '',
                      `| ${shareChartModal.xTitle} | ${shareChartModal.yTitle} |`,
                      '| --- | --- |',
                      ...shareChartModal.pts.map((p) => `| ${p.label} | ${p.value} |`),
                    ].join('\n');
                    try {
                      await navigator.clipboard.writeText(md);
                      setShareChartCopied(true);
                      onNotify?.('Copied chart summary as Markdown.');
                      setTimeout(() => setShareChartCopied(false), 1800);
                    } catch {
                      onNotify?.('Could not copy to clipboard.');
                    }
                  }}
                  className="h-9 px-3 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {shareChartCopied ? <Check className="w-3.5 h-3.5 text-[var(--success)]" /> : <Copy className="w-3.5 h-3.5" />}
                  {shareChartCopied ? 'Copied!' : 'Copy Markdown'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const iframe = document.createElement('iframe');
                    iframe.style.position = 'fixed';
                    iframe.style.right = '0';
                    iframe.style.bottom = '0';
                    iframe.style.width = '0';
                    iframe.style.height = '0';
                    iframe.style.border = '0';
                    document.body.appendChild(iframe);
                    const doc = iframe.contentWindow?.document;
                    if (doc) {
                      doc.open();
                      doc.write(
                        `<html><head><title>${shareChartModal.chart.title || 'Chart'}</title></head><body style="display:flex;justify-content:center;align-items:center;min-height:95vh;margin:0;background:#fff;">${shareChartModal.svgMarkup}</body></html>`
                      );
                      doc.close();
                      setTimeout(() => {
                        iframe.contentWindow?.focus();
                        iframe.contentWindow?.print();
                        setTimeout(() => document.body.removeChild(iframe), 500);
                      }, 150);
                    }
                  }}
                  className="h-9 px-3 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[12px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Print
                </button>
                {onSendToSharedChat && (
                  <button
                    type="button"
                    onClick={() => {
                      const md = [
                        `📊 **${shareChartModal.chart.title || 'Chart'}** (${shareChartModal.chart.type.toUpperCase()})`,
                        `X: ${shareChartModal.xTitle} · Y: ${shareChartModal.yTitle} · ${shareChartModal.pts.length} points`,
                        '',
                        ...shareChartModal.pts.slice(0, 12).map((p) => `- ${p.label}: **${p.value}**`),
                      ].join('\n');
                      onSendToSharedChat(md, shareChartModal.chart.title || 'Excel Chart');
                      setShareChartModal(null);
                      onNotify?.('Shared chart summary to Shared Library Chat.');
                    }}
                    className="h-9 px-3 rounded-lg border border-[var(--border-default)] hover:bg-[var(--accent-soft)] text-[var(--accent)] text-[12px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" /> Shared Chat
                  </button>
                )}
                {onSendToAiAssistant && (
                  <button
                    type="button"
                    onClick={() => {
                      const md = [
                        `Analyze this ${shareChartModal.chart.type} chart titled "${shareChartModal.chart.title || 'Chart'}" from sheet "${sheet.name}":`,
                        `X-axis: ${shareChartModal.xTitle}, Y-axis: ${shareChartModal.yTitle}`,
                        '',
                        `| ${shareChartModal.xTitle} | ${shareChartModal.yTitle} |`,
                        '| --- | --- |',
                        ...shareChartModal.pts.map((p) => `| ${p.label} | ${p.value} |`),
                      ].join('\n');
                      onSendToAiAssistant(md, shareChartModal.chart.title || 'Excel Chart');
                      setShareChartModal(null);
                      onNotify?.('Sent chart data to AI Assistant.');
                    }}
                    className="h-9 px-3 rounded-lg border border-[var(--border-default)] hover:bg-[var(--accent-soft)] text-[var(--accent)] text-[12px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" /> Ask AI
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {wbSaveOpen &&
        createPortal(
          <div className="fixed inset-0 z-[120] bg-black/50 flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                  Save to Excel Workbooks
                </h3>
                <button
                  type="button"
                  onClick={() => setWbSaveOpen(false)}
                  className="p-1 text-[var(--text-muted)] cursor-pointer"
                  aria-label="Close save modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-[12px] text-[var(--text-muted)]">
                Saved separately in the Excel Workbooks space (not in your database records). Synced with Google Drive.
              </p>
              <div className="space-y-3">
                <div>
                  <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                    Workbook Name
                  </label>
                  <input
                    type="text"
                    value={wbName}
                    onChange={(e) => setWbName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[13px] text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                    Description
                  </label>
                  <textarea
                    rows={2}
                    value={wbDesc}
                    onChange={(e) => setWbDesc(e.target.value)}
                    placeholder="Optional notes about this workbook"
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[13px] text-[var(--text-primary)]"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setWbSaveOpen(false)}
                  className="px-3 py-1.5 rounded-lg border border-[var(--border-default)] text-[12.5px] text-[var(--text-secondary)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveWorkbookToStudio}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#059669] hover:bg-[#047857] text-white text-[12.5px] font-medium cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" /> Save Workbook
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
