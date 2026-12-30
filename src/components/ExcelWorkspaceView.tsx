/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bold,
  ClipboardCopy,
  ClipboardPaste,
  Columns3,
  Download,
  FileSpreadsheet,
  Filter,
  Italic,
  Palette,
  Plus,
  RotateCcw,
  Rows3,
  Search,
  Sparkles,
  Trash2,
  Underline,
  X,
} from 'lucide-react';
import {
  CellValue,
  FieldDef,
  LibraryDef,
  RecordRow,
  isLayoutFieldType,
  uid,
} from '../types/database';

interface ExcelWorkspaceViewProps {
  library: LibraryDef;
  records: RecordRow[];
  onNotify?: (message: string) => void;
}

type CellFormat = {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  align?: 'left' | 'center' | 'right';
  textColor?: string;
  bgColor?: string;
  numFormat?: 'auto' | 'number' | 'integer' | 'currency' | 'percent';
};

type CondOp = 'gt' | 'lt' | 'eq' | 'neq' | 'contains' | 'not_contains' | 'empty';

interface CondRule {
  id: string;
  colId: string; // '__all__' or column id
  op: CondOp;
  value: string;
  bgColor: string;
  textColor: string;
}

interface SheetCol {
  id: string;
  header: string;
  fromDbKey?: string;
  width: number;
}

interface SheetRow {
  id: string;
  fromRecordId?: string;
  cells: Record<string, string>; // key = col.id
}

/* -------------------------------------------------------------------------- */
/* Helpers: column letters, cell formatting, safe formula evaluator           */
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
  const cleaned = val.trim().replace(/[$,%\s]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function buildInitialSheet(library: LibraryDef, records: RecordRow[]): {
  cols: SheetCol[];
  rows: SheetRow[];
} {
  const dataFields = library.fields.filter(
    (f) => !isLayoutFieldType(f.type) && f.type !== 'password'
  );
  const cols: SheetCol[] = dataFields.map((f) => ({
    id: uid('xcol'),
    header: f.label,
    fromDbKey: f.key,
    width: f.type === 'textarea' ? 200 : 140,
  }));
  // Add 3 blank scratch columns for helper notes/formulas
  for (let i = 1; i <= 3; i += 1) {
    cols.push({
      id: uid('xcol'),
      header: `Scratch ${i}`,
      width: 130,
    });
  }

  const rows: SheetRow[] = records.map((rec) => {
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
      cells,
    };
  });

  // Add 5 blank scratch rows for totals, notes, calculations
  for (let r = 0; r < 5; r += 1) {
    const cells: Record<string, string> = {};
    cols.forEach((c) => {
      cells[c.id] = '';
    });
    rows.push({
      id: uid('xrow'),
      cells,
    });
  }

  return { cols, rows };
}

/* -------------------------------------------------------------------------- */
/* Recursive-descent formula evaluator (no eval / new Function)               */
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
      else if (ch === ',' && depth === 0) {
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

function evalFormula(
  formulaBody: string,
  resolveCell: (rIdx: number, cIdx: number) => EvalVal,
  expandRange: (r1: number, c1: number, r2: number, c2: number) => EvalVal[]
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

  const collectArgValues = (argExpr: string): EvalVal[] => {
    const trimmed = argExpr.trim();
    const rangeMatch = /^\$?([A-Za-z]+)\$?(\d+)\s*:\s*\$?([A-Za-z]+)\$?(\d+)$/.exec(trimmed);
    if (rangeMatch) {
      const c1 = letterToColIndex(rangeMatch[1]);
      const r1 = parseInt(rangeMatch[2], 10) - 1;
      const c2 = letterToColIndex(rangeMatch[3]);
      const r2 = parseInt(rangeMatch[4], 10) - 1;
      return expandRange(r1, c1, r2, c2);
    }
    return [evalFormula(trimmed, resolveCell, expandRange)];
  };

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
    if (fn === 'COUNT') return flatNums().length;
    if (fn === 'COUNTA') return flatAll().filter((v) => String(v).trim() !== '').length;
    if (fn === 'MEDIAN') {
      const nums = flatNums().sort((a, b) => a - b);
      if (!nums.length) return 0;
      const mid = Math.floor(nums.length / 2);
      return nums.length % 2 === 0 ? (nums[mid - 1] + nums[mid]) / 2 : nums[mid];
    }
    if (fn === 'IF') {
      const cond = args[0] ? evalFormula(args[0], resolveCell, expandRange) : false;
      const truthy =
        typeof cond === 'boolean'
          ? cond
          : typeof cond === 'number'
          ? cond !== 0
          : cond.toUpperCase() === 'TRUE' || (cond !== '' && cond !== '0');
      if (truthy) return args[1] ? evalFormula(args[1], resolveCell, expandRange) : true;
      return args[2] ? evalFormula(args[2], resolveCell, expandRange) : false;
    }
    if (fn === 'ROUND') {
      const n = args[0] ? parseNumeric(evalFormula(args[0], resolveCell, expandRange)) ?? 0 : 0;
      const d = args[1] ? parseNumeric(evalFormula(args[1], resolveCell, expandRange)) ?? 0 : 0;
      const factor = Math.pow(10, Math.max(0, Math.floor(d)));
      return Math.round(n * factor) / factor;
    }
    if (fn === 'ABS') {
      const n = args[0] ? parseNumeric(evalFormula(args[0], resolveCell, expandRange)) ?? 0 : 0;
      return Math.abs(n);
    }
    if (fn === 'CONCAT' || fn === 'CONCATENATE') {
      return flatAll().map((v) => String(v ?? '')).join('');
    }
    if (fn === 'LEN') {
      const v = args[0] ? evalFormula(args[0], resolveCell, expandRange) : '';
      return String(v ?? '').length;
    }
    if (fn === 'UPPER') {
      const v = args[0] ? evalFormula(args[0], resolveCell, expandRange) : '';
      return String(v ?? '').toUpperCase();
    }
    if (fn === 'LOWER') {
      const v = args[0] ? evalFormula(args[0], resolveCell, expandRange) : '';
      return String(v ?? '').toLowerCase();
    }
    throw new Error('#NAME?');
  };

  const parsePrimary = (): EvalVal => {
    skipWs();
    if (pos >= s.length) return '';

    // Parenthesized expr
    if (s[pos] === '(') {
      pos += 1;
      const val = parseComparison();
      skipWs();
      if (s[pos] === ')') pos += 1;
      return val;
    }

    // String literal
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

    // Number literal
    const numMatch = /^\d+(\.\d+)?/.exec(s.slice(pos));
    if (numMatch) {
      pos += numMatch[0].length;
      if (s[pos] === '%') {
        pos += 1;
        return Number(numMatch[0]) / 100;
      }
      return Number(numMatch[0]);
    }

    // Identifier: function call OR cell reference OR boolean
    const idMatch = /^\$?[A-Za-z_][A-Za-z0-9_$]*/.exec(s.slice(pos));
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
  if (fmt === 'integer') return Math.round(val).toLocaleString();
  if (fmt === 'currency') return `$${val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (fmt === 'percent') return `${(val * 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}%`;
  if (fmt === 'number') return val.toLocaleString(undefined, { maximumFractionDigits: 4 });
  // auto
  return Number.isInteger(val) ? String(val) : String(Number(val.toFixed(6)));
}

/* -------------------------------------------------------------------------- */
/* Main Component                                                             */
/* -------------------------------------------------------------------------- */

export function ExcelWorkspaceView({ library, records, onNotify }: ExcelWorkspaceViewProps) {
  const initialRef = useRef<{ cols: SheetCol[]; rows: SheetRow[] } | null>(null);
  if (!initialRef.current) {
    initialRef.current = buildInitialSheet(library, records);
  }

  const [cols, setCols] = useState<SheetCol[]>(initialRef.current.cols);
  const [rows, setRows] = useState<SheetRow[]>(initialRef.current.rows);
  const [formats, setFormats] = useState<Record<string, CellFormat>>({});
  const [condRules, setCondRules] = useState<CondRule[]>([]);
  const [dirty, setDirty] = useState(false);

  const [sel, setSel] = useState<{ r: number; c: number }>({ r: 0, c: 0 });
  const [editing, setEditing] = useState<{ r: number; c: number; draft: string } | null>(null);
  const [filterText, setFilterText] = useState('');
  const [sortState, setSortState] = useState<{ colId: string; dir: 'asc' | 'desc' } | null>(null);
  const [condOpen, setCondOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [copiedText, setCopiedText] = useState<string>('');
  const editInputRef = useRef<HTMLInputElement | null>(null);

  // Reset if user switches to a completely different library
  const prevLibIdRef = useRef(library.id);
  useEffect(() => {
    if (prevLibIdRef.current !== library.id) {
      prevLibIdRef.current = library.id;
      const fresh = buildInitialSheet(library, records);
      setCols(fresh.cols);
      setRows(fresh.rows);
      setFormats({});
      setCondRules([]);
      setSel({ r: 0, c: 0 });
      setEditing(null);
      setFilterText('');
      setSortState(null);
      setDirty(false);
    }
  }, [library, records]);

  useEffect(() => {
    if (editing && editInputRef.current) {
      editInputRef.current.focus();
    }
  }, [editing?.r, editing?.c]);

  const cellKey = (rowId: string, colId: string) => `${rowId}__${colId}`;

  // Memoized formula evaluator across the current logical sheet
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
            const rMin = Math.max(0, Math.min(r1, r2));
            const rMax = Math.min(rows.length - 1, Math.max(r1, r2));
            const cMin = Math.max(0, Math.min(c1, c2));
            const cMax = Math.min(cols.length - 1, Math.max(c1, c2));
            for (let rr = rMin; rr <= rMax; rr += 1) {
              for (let cc = cMin; cc <= cMax; cc += 1) {
                vals.push(evaluateAt(rr, cc));
              }
            }
            return vals;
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

  // Visible rows (after optional non-destructive filter & sort)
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
    if (sortState) {
      const { colId, dir } = sortState;
      indices = [...indices].sort((aIdx, bIdx) => {
        const va = evalCache.get(cellKey(rows[aIdx].id, colId)) ?? '';
        const vb = evalCache.get(cellKey(rows[bIdx].id, colId)) ?? '';
        const na = parseNumeric(va);
        const nb = parseNumeric(vb);
        let cmp = 0;
        if (na !== null && nb !== null) cmp = na - nb;
        else cmp = String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: 'base' });
        return dir === 'asc' ? cmp : -cmp;
      });
    }
    return indices;
  }, [rows, cols, evalCache, filterText, sortState]);

  const activeRow = rows[sel.r];
  const activeCol = cols[sel.c];
  const activeKey = activeRow && activeCol ? cellKey(activeRow.id, activeCol.id) : '';
  const activeFmt = activeKey ? formats[activeKey] || {} : {};
  const activeRawValue = activeRow && activeCol ? activeRow.cells[activeCol.id] ?? '' : '';
  const activeRefLabel = `${colIndexToLetter(sel.c)}${sel.r + 1}`;

  const setCellRaw = useCallback((rIdx: number, cIdx: number, value: string) => {
    setRows((prev) => {
      if (!prev[rIdx]) return prev;
      const col = cols[cIdx];
      if (!col) return prev;
      const next = [...prev];
      next[rIdx] = {
        ...next[rIdx],
        cells: { ...next[rIdx].cells, [col.id]: value },
      };
      return next;
    });
    setDirty(true);
  }, [cols]);

  const commitEdit = () => {
    if (!editing) return;
    setCellRaw(editing.r, editing.c, editing.draft);
    setEditing(null);
  };

  const updateActiveFormat = (patch: Partial<CellFormat>) => {
    if (!activeKey) return;
    setFormats((prev) => ({
      ...prev,
      [activeKey]: { ...(prev[activeKey] || {}), ...patch },
    }));
    setDirty(true);
  };

  const matchesCondRule = (rule: CondRule, val: EvalVal, colId: string): boolean => {
    if (rule.colId !== '__all__' && rule.colId !== colId) return false;
    const str = String(val ?? '');
    if (rule.op === 'empty') return str.trim() === '';
    if (rule.op === 'contains') return str.toLowerCase().includes(rule.value.toLowerCase());
    if (rule.op === 'not_contains') return !str.toLowerCase().includes(rule.value.toLowerCase());
    const nVal = parseNumeric(val);
    const nRule = parseNumeric(rule.value);
    if (rule.op === 'gt') return nVal !== null && nRule !== null && nVal > nRule;
    if (rule.op === 'lt') return nVal !== null && nRule !== null && nVal < nRule;
    if (rule.op === 'eq') {
      return nVal !== null && nRule !== null
        ? nVal === nRule
        : str.toLowerCase() === rule.value.toLowerCase();
    }
    if (rule.op === 'neq') {
      return nVal !== null && nRule !== null
        ? nVal !== nRule
        : str.toLowerCase() !== rule.value.toLowerCase();
    }
    return false;
  };

  /* Row & Column Mutations (workspace-only!) */
  const addRow = () => {
    const cells: Record<string, string> = {};
    cols.forEach((c) => {
      cells[c.id] = '';
    });
    setRows((prev) => [...prev, { id: uid('xrow'), cells }]);
    setDirty(true);
  };

  const deleteSelectedRow = () => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, i) => i !== sel.r));
    setSel((s) => ({ ...s, r: Math.max(0, Math.min(s.r, rows.length - 2)) }));
    setDirty(true);
  };

  const moveSelectedRow = (dir: -1 | 1) => {
    const target = sel.r + dir;
    if (target < 0 || target >= rows.length) return;
    setRows((prev) => {
      const next = [...prev];
      const [item] = next.splice(sel.r, 1);
      next.splice(target, 0, item);
      return next;
    });
    setSel((s) => ({ ...s, r: target }));
    setDirty(true);
  };

  const addCol = () => {
    const newCol: SheetCol = {
      id: uid('xcol'),
      header: `Column ${cols.length + 1}`,
      width: 130,
    };
    setCols((prev) => [...prev, newCol]);
    setRows((prev) => prev.map((r) => ({ ...r, cells: { ...r.cells, [newCol.id]: '' } })));
    setDirty(true);
  };

  const deleteSelectedCol = () => {
    if (cols.length <= 1) return;
    const removeId = cols[sel.c]?.id;
    setCols((prev) => prev.filter((_, i) => i !== sel.c));
    if (removeId) {
      setRows((prev) =>
        prev.map((r) => {
          const nextCells = { ...r.cells };
          delete nextCells[removeId];
          return { ...r, cells: nextCells };
        })
      );
    }
    setSel((s) => ({ ...s, c: Math.max(0, Math.min(s.c, cols.length - 2)) }));
    setDirty(true);
  };

  const moveSelectedCol = (dir: -1 | 1) => {
    const target = sel.c + dir;
    if (target < 0 || target >= cols.length) return;
    setCols((prev) => {
      const next = [...prev];
      const [item] = next.splice(sel.c, 1);
      next.splice(target, 0, item);
      return next;
    });
    setSel((s) => ({ ...s, c: target }));
    setDirty(true);
  };

  const handleCopy = async () => {
    if (!activeRow || !activeCol) return;
    const val = evalCache.get(activeKey) ?? activeRawValue;
    const txt = String(activeRawValue.startsWith('=') ? activeRawValue : val);
    setCopiedText(txt);
    try {
      await navigator.clipboard.writeText(txt);
    } catch {
      // ignore if clipboard blocked
    }
    onNotify?.(`Copied ${activeRefLabel}`);
  };

  const handlePaste = async () => {
    let text = copiedText;
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) text = clip;
    } catch {
      // fallback to internal copiedText
    }
    if (!text) return;
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    const matrix = lines.map((line) => line.split('\t'));
    if (matrix.length === 1 && matrix[0].length === 1) {
      setCellRaw(sel.r, sel.c, matrix[0][0]);
      onNotify?.(`Pasted into ${activeRefLabel}`);
      return;
    }
    // Multi-cell TSV paste
    setRows((prevRows) => {
      const nextRows = [...prevRows];
      matrix.forEach((rVals, dr) => {
        const rr = sel.r + dr;
        if (rr >= nextRows.length) {
          const blankCells: Record<string, string> = {};
          cols.forEach((col) => {
            blankCells[col.id] = '';
          });
          nextRows.push({ id: uid('xrow'), cells: blankCells });
        }
        const updatedCells = { ...nextRows[rr].cells };
        rVals.forEach((v, dc) => {
          const cc = sel.c + dc;
          if (cc < cols.length) {
            updatedCells[cols[cc].id] = v;
          }
        });
        nextRows[rr] = { ...nextRows[rr], cells: updatedCells };
      });
      return nextRows;
    });
    setDirty(true);
    onNotify?.(`Pasted ${matrix.length} row(s) starting at ${activeRefLabel}`);
  };

  const handleResetWorkspace = () => {
    const fresh = buildInitialSheet(library, records);
    setCols(fresh.cols);
    setRows(fresh.rows);
    setFormats({});
    setCondRules([]);
    setSel({ r: 0, c: 0 });
    setEditing(null);
    setFilterText('');
    setSortState(null);
    setDirty(false);
    setConfirmReset(false);
    onNotify?.('Workspace reset to original library data.');
  };

  const handleExportCsv = () => {
    const esc = (s: string) =>
      /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    const header = cols.map((c) => esc(c.header)).join(',');
    const body = visibleRowIndices.map((rIdx) => {
      const row = rows[rIdx];
      return cols
        .map((c) => {
          const k = cellKey(row.id, c.id);
          const v = evalCache.get(k) ?? row.cells[c.id] ?? '';
          return esc(formatComputed(v, formats[k]?.numFormat));
        })
        .join(',');
    });
    const blob = new Blob([[header, ...body].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${library.name.toLowerCase().replace(/\s+/g, '_')}_workspace.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.('Exported workspace snapshot as CSV.');
  };

  const toggleSortCol = (colId: string) => {
    setSortState((prev) => {
      if (!prev || prev.colId !== colId) return { colId, dir: 'asc' };
      if (prev.dir === 'asc') return { colId, dir: 'desc' };
      return null;
    });
  };

  const insertQuickFormula = (fn: string) => {
    if (!activeCol) return;
    const letter = colIndexToLetter(sel.c);
    const endRow = Math.max(1, sel.r);
    const formula = `=${fn}(${letter}1:${letter}${endRow})`;
    setCellRaw(sel.r, sel.c, formula);
    onNotify?.(`Inserted ${formula} into ${activeRefLabel}`);
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-[var(--bg-canvas)] min-w-0">
      {/* Temporary Workspace Banner */}
      <div className="px-3 sm:px-5 py-2 bg-amber-500/10 border-b border-amber-500/30 flex flex-nowrap overflow-x-auto items-center justify-between gap-2 text-[12px] shrink-0 min-w-0">
        <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-medium shrink-0 whitespace-nowrap">
          <FileSpreadsheet className="w-4 h-4 shrink-0" />
          <span>
            Temporary Excel Workspace — edits &amp; formulas stay here (never saved to database)
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="h-7 px-2.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[11.5px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            title="Export this workspace sheet as CSV"
          >
            <Download className="w-3 h-3" /> CSV
          </button>
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => (dirty ? setConfirmReset(true) : handleResetWorkspace())}
              className="h-7 px-2.5 rounded-md border border-amber-500/40 bg-[var(--bg-surface)] hover:bg-amber-500/15 text-[11.5px] font-semibold text-amber-800 dark:text-amber-300 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" /> Reset workspace
            </button>
          ) : (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={handleResetWorkspace}
                className="h-7 px-2.5 rounded-md bg-[var(--danger)] text-white text-[11.5px] font-semibold cursor-pointer whitespace-nowrap"
              >
                Discard changes
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="h-7 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] text-[11.5px] cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Ribbon Toolbar (single horizontal scrollable row on mobile) */}
      <div className="px-3 sm:px-5 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-nowrap overflow-x-auto items-center gap-1.5 shrink-0 min-w-0">
        {/* Format toggles */}
        <div className="inline-flex items-center rounded-md border border-[var(--border-default)] overflow-hidden shrink-0">
          <button
            type="button"
            onClick={() => updateActiveFormat({ bold: !activeFmt.bold })}
            className={`h-7 w-7 flex items-center justify-center cursor-pointer ${activeFmt.bold ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]'}`}
            title="Bold"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => updateActiveFormat({ italic: !activeFmt.italic })}
            className={`h-7 w-7 flex items-center justify-center border-l border-[var(--border-subtle)] cursor-pointer ${activeFmt.italic ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]'}`}
            title="Italic"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => updateActiveFormat({ underline: !activeFmt.underline })}
            className={`h-7 w-7 flex items-center justify-center border-l border-[var(--border-subtle)] cursor-pointer ${activeFmt.underline ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]'}`}
            title="Underline"
          >
            <Underline className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Align */}
        <div className="inline-flex items-center rounded-md border border-[var(--border-default)] overflow-hidden shrink-0">
          {(['left', 'center', 'right'] as const).map((al, i) => (
            <button
              key={al}
              type="button"
              onClick={() => updateActiveFormat({ align: al })}
              className={`h-7 w-7 flex items-center justify-center ${i > 0 ? 'border-l border-[var(--border-subtle)]' : ''} cursor-pointer ${
                (activeFmt.align || 'left') === al
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]'
              }`}
              title={`Align ${al}`}
            >
              {al === 'left' ? <AlignLeft className="w-3.5 h-3.5" /> : al === 'center' ? <AlignCenter className="w-3.5 h-3.5" /> : <AlignRight className="w-3.5 h-3.5" />}
            </button>
          ))}
        </div>

        {/* Colors */}
        <label className="h-7 px-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] shrink-0 cursor-pointer" title="Text color">
          <span>A</span>
          <input
            type="color"
            value={activeFmt.textColor || '#101828'}
            onChange={(e) => updateActiveFormat({ textColor: e.target.value })}
            className="w-4 h-4 border-0 p-0 bg-transparent cursor-pointer"
          />
        </label>
        <label className="h-7 px-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] shrink-0 cursor-pointer" title="Cell fill color">
          <Palette className="w-3 h-3" />
          <input
            type="color"
            value={activeFmt.bgColor || '#ffffff'}
            onChange={(e) => updateActiveFormat({ bgColor: e.target.value })}
            className="w-4 h-4 border-0 p-0 bg-transparent cursor-pointer"
          />
        </label>

        {/* Number format */}
        <select
          value={activeFmt.numFormat || 'auto'}
          onChange={(e) =>
            updateActiveFormat({
              numFormat: e.target.value as CellFormat['numFormat'],
            })
          }
          className="h-7 px-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[11.5px] text-[var(--text-primary)] shrink-0"
          title="Number format"
        >
          <option value="auto">Auto</option>
          <option value="number">Number</option>
          <option value="integer">Integer</option>
          <option value="currency">$ Currency</option>
          <option value="percent">% Percent</option>
        </select>

        {/* Quick functions */}
        <div className="inline-flex items-center gap-1 shrink-0 pl-1 border-l border-[var(--border-subtle)]">
          {(['SUM', 'AVERAGE', 'MIN', 'MAX'] as const).map((fn) => (
            <button
              key={fn}
              type="button"
              onClick={() => insertQuickFormula(fn)}
              className="h-7 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] text-[11px] font-mono font-semibold text-[var(--text-secondary)] cursor-pointer whitespace-nowrap"
              title={`Insert =${fn}(...) for cells above ${activeRefLabel}`}
            >
              {fn}
            </button>
          ))}
        </div>

        {/* Copy / Paste */}
        <div className="inline-flex items-center gap-1 shrink-0 pl-1 border-l border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="h-7 px-2 rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[11.5px] text-[var(--text-secondary)] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            title="Copy selected cell"
          >
            <ClipboardCopy className="w-3 h-3" /> Copy
          </button>
          <button
            type="button"
            onClick={() => void handlePaste()}
            className="h-7 px-2 rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[11.5px] text-[var(--text-secondary)] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            title="Paste cell or TSV block"
          >
            <ClipboardPaste className="w-3 h-3" /> Paste
          </button>
        </div>

        {/* Row actions */}
        <div className="inline-flex items-center gap-1 shrink-0 pl-1 border-l border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={addRow}
            className="h-7 px-2 rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[11.5px] text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            title="Add blank row"
          >
            <Rows3 className="w-3 h-3" /> +Row
          </button>
          <button
            type="button"
            onClick={() => moveSelectedRow(-1)}
            disabled={sel.r <= 0}
            className="h-7 w-7 rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-hover)] disabled:opacity-40 flex items-center justify-center cursor-pointer"
            title="Move row up"
          >
            <ArrowUp className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => moveSelectedRow(1)}
            disabled={sel.r >= rows.length - 1}
            className="h-7 w-7 rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-hover)] disabled:opacity-40 flex items-center justify-center cursor-pointer"
            title="Move row down"
          >
            <ArrowDown className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={deleteSelectedRow}
            disabled={rows.length <= 1}
            className="h-7 w-7 rounded-md border border-[var(--border-default)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] disabled:opacity-40 flex items-center justify-center cursor-pointer"
            title="Delete selected row"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>

        {/* Column actions */}
        <div className="inline-flex items-center gap-1 shrink-0 pl-1 border-l border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={addCol}
            className="h-7 px-2 rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[11.5px] text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            title="Add blank column"
          >
            <Columns3 className="w-3 h-3" /> +Col
          </button>
          <button
            type="button"
            onClick={() => moveSelectedCol(-1)}
            disabled={sel.c <= 0}
            className="h-7 w-7 rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-hover)] disabled:opacity-40 flex items-center justify-center cursor-pointer"
            title="Move column left"
          >
            <ArrowLeft className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => moveSelectedCol(1)}
            disabled={sel.c >= cols.length - 1}
            className="h-7 w-7 rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-hover)] disabled:opacity-40 flex items-center justify-center cursor-pointer"
            title="Move column right"
          >
            <ArrowRight className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={deleteSelectedCol}
            disabled={cols.length <= 1}
            className="h-7 w-7 rounded-md border border-[var(--border-default)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] disabled:opacity-40 flex items-center justify-center cursor-pointer"
            title="Delete selected column"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>

        {/* Conditional formatting button */}
        <button
          type="button"
          onClick={() => setCondOpen((o) => !o)}
          className={`h-7 px-2.5 rounded-md border text-[11.5px] font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap ${
            condOpen || condRules.length > 0
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]'
          }`}
        >
          <Sparkles className="w-3 h-3" /> Rules ({condRules.length})
        </button>

        {/* Filter input */}
        <div className="relative shrink-0 w-[140px] sm:w-[170px] ml-auto">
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

      {/* Formula Bar */}
      <div className="px-3 sm:px-5 py-1.5 border-b border-[var(--border-default)] bg-[var(--bg-surface)] flex items-center gap-2 shrink-0 min-w-0">
        <span className="h-7 px-2 rounded bg-[var(--bg-subtle)] border border-[var(--border-default)] font-mono text-[11.5px] font-semibold text-[var(--text-primary)] inline-flex items-center justify-center min-w-[44px] shrink-0">
          {activeRefLabel}
        </span>
        <span className="font-mono italic text-[12px] font-bold text-[var(--text-muted)] shrink-0">
          fx
        </span>
        <input
          type="text"
          value={editing && editing.r === sel.r && editing.c === sel.c ? editing.draft : activeRawValue}
          onChange={(e) => {
            const val = e.target.value;
            if (editing && editing.r === sel.r && editing.c === sel.c) {
              setEditing({ ...editing, draft: val });
            } else {
              setCellRaw(sel.r, sel.c, val);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitEdit();
              setSel((s) => ({ ...s, r: Math.min(rows.length - 1, s.r + 1) }));
            }
          }}
          placeholder="Type value or formula (e.g. =SUM(A1:A5), =AVERAGE(B1:B4), =IF(C1>10,&quot;High&quot;,&quot;Low&quot;))"
          className="flex-1 min-w-0 h-7 px-2.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] font-mono text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
        />
      </div>

      {/* Conditional Formatting Drawer */}
      {condOpen && (
        <div className="px-3 sm:px-5 py-2.5 border-b border-[var(--border-default)] bg-[var(--bg-subtle)]/70 space-y-2 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-[var(--accent)]" />
              Conditional formatting rules
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setCondRules((prev) => [
                    ...prev,
                    {
                      id: uid('cf'),
                      colId: activeCol?.id || '__all__',
                      op: 'gt',
                      value: '0',
                      bgColor: '#dcfce7',
                      textColor: '#166534',
                    },
                  ])
                }
                className="h-7 px-2.5 rounded-md bg-[var(--accent)] text-white text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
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
            <p className="text-[11.5px] text-[var(--text-muted)]">
              Add a rule to highlight cells automatically based on their computed values.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-36 overflow-y-auto">
              {condRules.map((rule) => (
                <div key={rule.id} className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
                  <select
                    value={rule.colId}
                    onChange={(e) =>
                      setCondRules((prev) =>
                        prev.map((r) => (r.id === rule.id ? { ...r, colId: e.target.value } : r))
                      )
                    }
                    className="h-7 px-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]"
                  >
                    <option value="__all__">All columns</option>
                    {cols.map((c, ci) => (
                      <option key={c.id} value={c.id}>
                        {colIndexToLetter(ci)} · {c.header}
                      </option>
                    ))}
                  </select>
                  <select
                    value={rule.op}
                    onChange={(e) =>
                      setCondRules((prev) =>
                        prev.map((r) => (r.id === rule.id ? { ...r, op: e.target.value as CondOp } : r))
                      )
                    }
                    className="h-7 px-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]"
                  >
                    <option value="gt">&gt; greater than</option>
                    <option value="lt">&lt; less than</option>
                    <option value="eq">= equals</option>
                    <option value="neq">≠ not equal</option>
                    <option value="contains">contains</option>
                    <option value="not_contains">does not contain</option>
                    <option value="empty">is empty</option>
                  </select>
                  {rule.op !== 'empty' && (
                    <input
                      type="text"
                      value={rule.value}
                      onChange={(e) =>
                        setCondRules((prev) =>
                          prev.map((r) => (r.id === rule.id ? { ...r, value: e.target.value } : r))
                        )
                      }
                      className="h-7 px-2 w-28 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]"
                      placeholder="Value"
                    />
                  )}
                  <label className="inline-flex items-center gap-1" title="Fill">
                    <span className="text-[var(--text-muted)]">Bg</span>
                    <input
                      type="color"
                      value={rule.bgColor}
                      onChange={(e) =>
                        setCondRules((prev) =>
                          prev.map((r) => (r.id === rule.id ? { ...r, bgColor: e.target.value } : r))
                        )
                      }
                      className="w-6 h-6 border border-[var(--border-default)] rounded p-0 cursor-pointer"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1" title="Text">
                    <span className="text-[var(--text-muted)]">Txt</span>
                    <input
                      type="color"
                      value={rule.textColor}
                      onChange={(e) =>
                        setCondRules((prev) =>
                          prev.map((r) => (r.id === rule.id ? { ...r, textColor: e.target.value } : r))
                        )
                      }
                      className="w-6 h-6 border border-[var(--border-default)] rounded p-0 cursor-pointer"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setCondRules((prev) => prev.filter((r) => r.id !== rule.id))}
                    className="p-1 text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Spreadsheet Grid */}
      <div
        className="flex-1 min-h-0 overflow-auto bg-[var(--bg-surface)]"
        onKeyDown={(e) => {
          if (editing) return;
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
            e.preventDefault();
            void handleCopy();
            return;
          }
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
            e.preventDefault();
            void handlePaste();
            return;
          }
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setSel((s) => ({ ...s, r: Math.min(rows.length - 1, s.r + 1) }));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setSel((s) => ({ ...s, r: Math.max(0, s.r - 1) }));
          } else if (e.key === 'ArrowRight' || e.key === 'Tab') {
            e.preventDefault();
            setSel((s) => ({ ...s, c: Math.min(cols.length - 1, s.c + 1) }));
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            setSel((s) => ({ ...s, c: Math.max(0, s.c - 1) }));
          } else if (e.key === 'Enter' || e.key === 'F2') {
            e.preventDefault();
            setEditing({ r: sel.r, c: sel.c, draft: activeRawValue });
          } else if (e.key === 'Backspace' || e.key === 'Delete') {
            e.preventDefault();
            setCellRaw(sel.r, sel.c, '');
          } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
            setEditing({ r: sel.r, c: sel.c, draft: e.key });
          }
        }}
        tabIndex={0}
      >
        <table className="border-collapse table-fixed text-[12px] min-w-full">
          <thead className="sticky top-0 z-20 bg-[var(--bg-subtle)]">
            <tr>
              <th className="sticky left-0 z-30 w-10 min-w-[40px] h-9 border-b border-r border-[var(--border-default)] bg-[var(--bg-subtle)] text-[10.5px] font-mono text-[var(--text-faint)] text-center">
                #
              </th>
              {cols.map((col, cIdx) => {
                const isActiveCol = sel.c === cIdx;
                const sorted = sortState?.colId === col.id ? sortState.dir : null;
                return (
                  <th
                    key={col.id}
                    style={{ width: col.width, minWidth: 110 }}
                    className={`border-b border-r border-[var(--border-default)] px-1.5 py-1 text-left font-medium ${
                      isActiveCol ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[10px] opacity-65 shrink-0">
                        {colIndexToLetter(cIdx)}
                      </span>
                      <input
                        type="text"
                        value={col.header}
                        onChange={(e) => {
                          const v = e.target.value;
                          setCols((prev) =>
                            prev.map((x) => (x.id === col.id ? { ...x, header: v } : x))
                          );
                          setDirty(true);
                        }}
                        className="flex-1 min-w-0 bg-transparent outline-none text-[11.5px] font-semibold truncate"
                        aria-label={`Column ${colIndexToLetter(cIdx)} header`}
                      />
                      <button
                        type="button"
                        onClick={() => toggleSortCol(col.id)}
                        className={`p-0.5 rounded hover:bg-[var(--bg-hover)] shrink-0 cursor-pointer ${
                          sorted ? 'text-[var(--accent)]' : 'text-[var(--text-faint)]'
                        }`}
                        title="Sort column"
                      >
                        {sorted === 'desc' ? (
                          <ArrowDown className="w-3 h-3" />
                        ) : (
                          <ArrowUp className="w-3 h-3" />
                        )}
                      </button>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visibleRowIndices.map((rIdx) => {
              const row = rows[rIdx];
              const isSelectedRow = sel.r === rIdx;
              return (
                <tr key={row.id} className="group">
                  <td
                    onClick={() => setSel({ r: rIdx, c: sel.c })}
                    className={`sticky left-0 z-10 h-8 border-b border-r border-[var(--border-default)] text-center font-mono text-[11px] cursor-pointer ${
                      isSelectedRow
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-faint)]'
                    }`}
                  >
                    {rIdx + 1}
                  </td>
                  {cols.map((col, cIdx) => {
                    const k = cellKey(row.id, col.id);
                    const isSelected = sel.r === rIdx && sel.c === cIdx;
                    const isEditingHere = editing?.r === rIdx && editing?.c === cIdx;
                    const rawVal = row.cells[col.id] ?? '';
                    const computedVal = evalCache.get(k) ?? rawVal;
                    const fmt = formats[k] || {};

                    let bg = fmt.bgColor;
                    let txtColor = fmt.textColor;
                    for (const rule of condRules) {
                      if (matchesCondRule(rule, computedVal, col.id)) {
                        bg = rule.bgColor;
                        txtColor = rule.textColor;
                      }
                    }

                    const display = rawVal.startsWith('=')
                      ? formatComputed(computedVal, fmt.numFormat)
                      : fmt.numFormat && fmt.numFormat !== 'auto'
                      ? (() => {
                          const n = parseNumeric(rawVal);
                          return n !== null ? formatComputed(n, fmt.numFormat) : rawVal;
                        })()
                      : rawVal;

                    return (
                      <td
                        key={col.id}
                        onClick={() => {
                          if (editing && (editing.r !== rIdx || editing.c !== cIdx)) {
                            commitEdit();
                          }
                          setSel({ r: rIdx, c: cIdx });
                        }}
                        onDoubleClick={() => {
                          setSel({ r: rIdx, c: cIdx });
                          setEditing({ r: rIdx, c: cIdx, draft: rawVal });
                        }}
                        style={{
                          backgroundColor: bg || (row.fromRecordId ? undefined : 'rgba(241, 245, 249, 0.35)'),
                          color: txtColor || undefined,
                          textAlign: fmt.align || (typeof computedVal === 'number' ? 'right' : 'left'),
                        }}
                        className={`h-8 border-b border-r border-[var(--border-subtle)] px-2 align-middle truncate cursor-cell select-none ${
                          fmt.bold ? 'font-bold' : ''
                        } ${fmt.italic ? 'italic' : ''} ${fmt.underline ? 'underline' : ''} ${
                          isSelected ? 'ring-2 ring-inset ring-[var(--accent)] z-[5] relative' : ''
                        } ${
                          typeof computedVal === 'string' && computedVal.startsWith('#') && rawVal.startsWith('=')
                            ? 'text-[var(--danger)] font-mono'
                            : ''
                        }`}
                      >
                        {isEditingHere ? (
                          <input
                            ref={editInputRef}
                            type="text"
                            value={editing.draft}
                            onChange={(e) => setEditing({ ...editing, draft: e.target.value })}
                            onBlur={commitEdit}
                            onKeyDown={(e) => {
                              e.stopPropagation();
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitEdit();
                                setSel({ r: Math.min(rows.length - 1, rIdx + 1), c: cIdx });
                              } else if (e.key === 'Tab') {
                                e.preventDefault();
                                commitEdit();
                                setSel({ r: rIdx, c: Math.min(cols.length - 1, cIdx + 1) });
                              } else if (e.key === 'Escape') {
                                setEditing(null);
                              }
                            }}
                            className="w-full h-full bg-[var(--bg-surface)] text-[var(--text-primary)] outline-none text-[12px] font-mono px-0.5"
                          />
                        ) : (
                          <span className="block truncate">{display}</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
