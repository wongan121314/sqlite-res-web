/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Database,
  Table2,
  Eye,
  LayoutGrid,
  List,
  Layers,
  Filter,
  ArrowUpDown,
  Download,
  FileCode2,
  ShieldCheck,
  Terminal,
  ChevronDown,
  ChevronRight,
  Menu,
  X,
  FolderArchive,
  CheckCircle2,
  AlertCircle,
  ArrowUp,
  ArrowDown,
  Plus,
  Pencil,
  Trash2,
  RotateCcw,
  Lock,
  Unlock,
  Mail,
  Phone,
  ExternalLink,
  MapPin,
  Columns3,
  Paperclip,
  Settings,
  Upload,
  BarChart3,
} from 'lucide-react';
import snapshot from './data/sampleSnapshot.json';
import {
  CellValue,
  ColumnMeta,
  DeleteConfirmModal,
  FieldOptions,
  FormFieldDraft,
  RecordFormModal,
  TableObj,
  isMediaAsset,
} from './components/RecordModals';
import { MediaAsset, MediaPreviewInline, formatBytes } from './components/MediaPickers';
import { TableManagerModal } from './components/TableManagerModal';
import { FieldOptionsPanel } from './components/FieldOptionsPanel';
import { RelationshipsPanel, RelationConfig } from './components/RelationshipsPanel';
import { ImportModal } from './components/ImportModal';
import { SettingsView, TableStyleConfig, BackupEntry, ActivityEntry } from './components/SettingsView';
import {
  AutomationPanel,
  AutomationRule,
  AutomationLog,
  AutomationEvent,
  runAutomationRule,
} from './components/AutomationPanel';
import { FormTemplateEditor, CustomFormTemplate } from './components/FormTemplateEditor';
import { ChartsView, SavedChartConfig, ChartPreset } from './components/ChartsView';
import { evaluateSafeFormula, formatDuration } from './utils/safeFormula';

interface MetadataDdl {
  role: string;
  table_name: string;
  sql: string;
}

interface RowWithIndex {
  row: Record<string, CellValue>;
  originalIndex: number;
}

const STORAGE_KEY = 'fieldbase_preview_rows_v1';
const TABLES_STORAGE_KEY = 'fieldbase_preview_tables_v1';
const FORMS_STORAGE_KEY = 'fieldbase_preview_forms_v1';
const COLS_STORAGE_KEY = 'fieldbase_preview_cols_v1';
const TABLE_STYLES_STORAGE_KEY = 'fieldbase_preview_table_styles_v1';
const AUTOMATION_STORAGE_KEY = 'fieldbase_preview_automation_v1';
const AUTOMATION_LOGS_STORAGE_KEY = 'fieldbase_preview_automation_logs_v1';
const FORM_TPL_STORAGE_KEY = 'fieldbase_preview_form_tpl_v1';
const BACKUPS_STORAGE_KEY = 'fieldbase_preview_backups_v1';
const ACTIVITY_STORAGE_KEY = 'fieldbase_preview_activity_v1';
const CHARTS_STORAGE_KEY = 'fieldbase_preview_charts_v1';
const BASE_TABLES = snapshot.tables as TableObj[];
const DEFAULT_TABLE_NAMES = new Set(
  BASE_TABLES.filter((t) => t.kind === 'table').map((t) => t.name)
);
const LEGACY_TEST_TABLES = new Set([
  'audit_notes',
  'kv_settings',
  'Project "Alpha" Metrics',
]);
const TEST_CLEANUP_KEY = 'fieldbase_removed_test_tables_v1';
const METADATA_DDL = snapshot.metadata_ddl as MetadataDdl[];

function computeSimpleChecksum(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}${input.length.toString(16).padStart(8, '0')}`;
}

function loadJsonFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) {
      return JSON.parse(raw) as T;
    }
  } catch {
    // Ignore storage read errors
  }
  return fallback;
}

function saveJsonToStorage(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Non-fatal if storage quota is full
  }
}

const PROJECT_MODULES = [
  { path: 'main.py', role: 'CLI entry point, path validation, --read-only, --open-browser, localhost binding' },
  { path: 'requirements.txt', role: 'Pinned dependencies compatible with Python 3.8.8 (Flask 2.2.5, Werkzeug 2.2.3, etc.)' },
  { path: 'sample_config.json', role: 'Example JSON config for host, port, upload limits, CSV safety, and metadata table names' },
  { path: 'fieldbase/config.py', role: 'Dataclass configuration, JSON config validator, and argparse CLI parser' },
  { path: 'fieldbase/security.py', role: 'Identifier quoting, CSRF verify, path confinement, magic-byte MIME sniffing, CSV escape' },
  { path: 'fieldbase/db.py', role: 'SQLite URI read-only connections, transactions, schema discovery, friendly error mapping' },
  { path: 'fieldbase/queries.py', role: 'Parameterized filters, AND/OR groups, LIKE escaping, multi-sort, pagination, grouping' },
  { path: 'fieldbase/records.py', role: 'Validated CRUD with partial-update preservation, custom field coercions, and rowid/PK locators' },
  { path: 'fieldbase/formulas.py', role: 'Sandboxed AST-based formula evaluator (zero eval/exec/SQL; pure whitelisted functions)' },
  { path: 'fieldbase/schema_ops.py', role: 'Validated DDL helpers for creating, renaming, altering, and dropping tables/columns safely' },
  { path: 'fieldbase/relationships.py', role: '1:N foreign-key column creation, N:M junction tables, ON DELETE rules, FK integrity checks' },
  { path: 'fieldbase/backup.py', role: 'SQLite online backup, SHA-256 + integrity_check verify, atomic restore with safety backup' },
  { path: 'fieldbase/sql_workspace.py', role: 'Classified SQL workspace (read/mutation/blocked), row limits, SQL dump export, activity log' },
  { path: 'fieldbase/automation.py', role: 'Event triggers (before/after CUD), no-code actions, sandboxed script DSL, version history' },
  { path: 'fieldbase/form_templates.py', role: 'Strict HTML allowlist sanitizer, scoped CSS prefixer, escaped {{record.col}} bindings' },
  { path: 'fieldbase/charts.py', role: 'Visual chart builder, parameterized aggregations, dashboard pinning, read-only SQL & safe DSL' },
  { path: 'fieldbase/metadata.py', role: 'Opt-in __app_meta/__app_views/__app_forms/__app_attachments init & collision detection' },
  { path: 'fieldbase/views_service.py', role: 'Saved view JSON schema validation and CRUD' },
  { path: 'fieldbase/forms_service.py', role: 'Custom field definitions & separate JSON options (range, rating, media limits, formulas, etc.)' },
  { path: 'fieldbase/attachments.py', role: 'Managed <db>_attachments/ storage with SHA-256 checksums and safe inline previews' },
  { path: 'fieldbase/io_service.py', role: 'CSV & JSON preview/mapping/transactional import, formula-safe CSV export, JSON export' },
  { path: 'fieldbase/__init__.py', role: 'Lazy Flask app factory with CSRF, CSP headers, and safe error handlers' },
  { path: 'fieldbase/routes.py', role: 'Server-rendered Flask Blueprint routes for browsing, schema, relationships, charts, settings, and I/O' },
  { path: 'templates/*.html', role: 'Accessible Jinja2 templates including charts, settings, relationships, import/export, and pickers' },
  { path: 'static/css/app.css', role: 'Clean responsive desktop/tablet stylesheet with @media print rules' },
  { path: 'static/js/app.js', role: 'Minimal vanilla JS using safe DOM APIs (no innerHTML with untrusted data)' },
  { path: 'tests/test_*.py', role: 'Unit/integration tests covering Python 3.8 AST, relationships, backup, SQL, automation, templates, charts' },
];

const FEATURE_CHECKLIST = [
  { status: 'Implemented', label: 'CLI startup, path check (including empty DB creation), --help, --read-only, localhost default' },
  { status: 'Implemented', label: 'Schema discovery & management: create, edit/rename tables & columns, confirmed delete table' },
  { status: 'Implemented', label: 'Table relationships: 1:N foreign-key columns, N:M junction tables, ON DELETE rules, FK integrity checks' },
  { status: 'Implemented', label: 'Table, List, Grid/Card, and collapsible Grouped views with column chooser and counts' },
  { status: 'Implemented', label: 'Charts & Dashboard: bar, line, pie, area, scatter builder, filters, palettes, read-only SQL & safe transform DSL, Visualize from table' },
  { status: 'Implemented', label: 'Create, edit, and confirmed delete records across Table, List, Grid, and Grouped views' },
  { status: 'Implemented', label: 'Custom field types: text, number (+ calculator), range slider, duration, rating, checkbox (optional NULL)' },
  { status: 'Implemented', label: 'Structured & picker types: choice, multiselect/tags, date/time/datetime, email, phone, URL, address, contact, location, color, JSON' },
  { status: 'Implemented', label: 'Media & drawing: file attachment, image/camera, audio/video recorder + upload fallback, signature canvas' },
  { status: 'Implemented', label: 'Safe clickable data actions: mailto, tel (ignoring ISO dates), http/https, geo, and media lightbox' },
  { status: 'Implemented', label: 'CSV & JSON import with column mapping, dry-run validation, and transactional rollback' },
  { status: 'Implemented', label: 'Verified database backup & restore with checksum/integrity checks and pre-restore safety backup' },
  { status: 'Implemented', label: 'Table customization: accent colors, background tints, and grouped sidebar folders' },
  { status: 'Implemented', label: 'Settings → SQL & Export workspace: authorized gate, mutation confirmation, row limits, SQL/JSON/CSV export, activity log' },
  { status: 'Implemented', label: 'Table automation (no-code actions + sandboxed script DSL, test mode, version rollback, logs) & sanitized HTML/CSS form templates' },
  { status: 'Implemented', label: 'Explicit opt-in metadata init with collision protection (never overwrites user tables)' },
  { status: 'Partial', label: 'Form field reordering uses keyboard-friendly Up/Down buttons (no pointer drag-and-drop)' },
];

function isBlob(val: CellValue): val is { __blob__: true; bytes: number } {
  return typeof val === 'object' && val !== null && '__blob__' in val;
}

function escapeCsvCell(value: string): string {
  if (!value) return value;
  const first = value[0];
  if (first === '=' || first === '+' || first === '-' || first === '@' || first === '\t' || first === '\r') {
    return "'" + value;
  }
  return value;
}

function formatCell(val: CellValue): string {
  if (val === null || val === undefined) return 'NULL';
  if (isBlob(val)) return `[BLOB: ${val.bytes} bytes]`;
  if (isMediaAsset(val)) {
    const label =
      val.kind === 'camera'
        ? 'PHOTO'
        : val.kind === 'audio'
          ? 'AUDIO'
          : val.kind === 'video'
            ? 'VIDEO'
            : 'FILE';
    return `[${label}: ${val.name}]`;
  }
  return String(val);
}

function storageClass(val: CellValue): string {
  if (val === null || val === undefined) return 'NULL';
  if (isBlob(val)) return 'BLOB';
  if (isMediaAsset(val)) return 'MEDIA';
  if (typeof val === 'number') return Number.isInteger(val) ? 'INTEGER' : 'REAL';
  return 'TEXT';
}

function isSafeHttpUrl(val: string): boolean {
  return /^https?:\/\/[^\s<>"']+$/i.test(val.trim());
}

function isSafeEmail(val: string): boolean {
  return /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24}$/.test(val.trim());
}

function getSafePhoneHref(val: string, colName: string, declaredType: string): string | null {
  const text = val.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  if (!/^\+?[\d\s().-]{7,25}$/.test(text)) return null;
  const digits = text.replace(/\D/g, '');
  const hasHint = /(phone|tel|mobile|cell|fax|whatsapp|call)/i.test(`${colName} ${declaredType}`);
  const isDateCol = /(date|time)/i.test(`${colName} ${declaredType}`);
  if (isDateCol && !hasHint) return null;
  const hasFormat =
    text.startsWith('+') ||
    text.includes('(') ||
    text.includes(')') ||
    (text.match(/-/g) || []).length >= 2 ||
    (text.match(/\s/g) || []).length >= 2;
  if ((hasHint && digits.length >= 7 && digits.length <= 20) || (hasFormat && digits.length >= 7 && digits.length <= 15)) {
    return `tel:${text.startsWith('+') ? '+' : ''}${digits}`;
  }
  return null;
}

function isHexColor(val: string): boolean {
  return /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(val.trim());
}

function renderRichCell(
  val: CellValue,
  col?: ColumnMeta,
  row?: Record<string, CellValue>,
  fieldCfg?: FormFieldDraft,
  onOpenMedia?: (asset: MediaAsset) => void
): React.ReactNode {
  const editor = fieldCfg?.editor || '';
  const opts = fieldCfg?.options || {};

  if (editor === 'formula' && row && opts.expression) {
    const res = evaluateSafeFormula(opts.expression, row);
    if (res.error) return <span className="text-[#9e2f2f] text-[11px]">{res.error}</span>;
    if (res.value === null) return <span className="italic font-mono text-[#8f96a3]">NULL</span>;
    return <span className="font-mono text-[#1d6b66] font-medium">{String(res.value)}</span>;
  }

  const sc = storageClass(val);
  if (sc === 'NULL') {
    return <span className="italic font-mono text-[#8f96a3]">NULL</span>;
  }
  if (sc === 'BLOB') {
    return <span className="font-mono text-[#2c4c86]">{formatCell(val)}</span>;
  }
  if (isMediaAsset(val)) {
    const hasInline = Boolean(val.dataUrl);
    return (
      <button
        type="button"
        onClick={() => onOpenMedia?.(val)}
        className="text-left space-y-1 group cursor-pointer"
        title={`Open ${val.name}`}
      >
        {hasInline && (
          <div className="rounded overflow-hidden ring-1 ring-transparent group-hover:ring-[#2c4c86]">
            <MediaPreviewInline asset={val} />
          </div>
        )}
        <div className="font-mono text-[11px] text-[#2c4c86] group-hover:underline truncate max-w-[220px] inline-flex items-center gap-1">
          <Paperclip className="w-3 h-3 shrink-0" />
          <span className="truncate">{formatCell(val)}</span>
        </div>
      </button>
    );
  }
  const text = String(val);
  const colType = (col?.declared_type || '').toUpperCase();
  const colName = (col?.name || '').toLowerCase();

  if (editor === 'duration' || colType.includes('DURATION')) {
    return <span className="font-mono">{formatDuration(text)}</span>;
  }
  if (editor === 'rating' || colType.includes('RATING')) {
    const rMax = opts.max ?? 5;
    return (
      <span className="font-mono text-[#945d06]">
        {'★'} {text} / {rMax}
      </span>
    );
  }
  if (editor === 'checkbox' && opts.allow_null) {
    return <span className="font-mono">{text === '1' ? 'Yes (1)' : text === '0' ? 'No (0)' : text}</span>;
  }
  if ((editor === 'integer' || editor === 'real') && typeof val === 'number') {
    if (opts.display_format === 'currency') {
      return (
        <span className="font-mono">
          {opts.currency_symbol || '$'}
          {val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </span>
      );
    }
    if (opts.display_format === 'percent') {
      return <span className="font-mono">{val}%</span>;
    }
  }
  if (editor === 'multiselect' || colType.includes('MULTISELECT')) {
    try {
      const arr = JSON.parse(text);
      if (Array.isArray(arr)) {
        return (
          <div className="flex flex-wrap gap-1">
            {arr.map((item, idx) => (
              <span
                key={`${String(item)}-${idx}`}
                className="px-1.5 py-0.5 rounded bg-[#eaf0fa] text-[#2c4c86] text-[11px] font-medium"
              >
                {String(item)}
              </span>
            ))}
          </div>
        );
      }
    } catch {
      // Fall through to raw text
    }
  }
  if (editor === 'location' || colType.includes('LOCATION')) {
    try {
      const loc = JSON.parse(text);
      if (loc && typeof loc === 'object' && 'latitude' in loc && 'longitude' in loc) {
        const lat = Number(loc.latitude);
        const lng = Number(loc.longitude);
        if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
          return (
            <a
              href={`geo:${lat.toFixed(6)},${lng.toFixed(6)}`}
              className="inline-flex items-center gap-1 font-mono text-[11px] text-[#2c4c86] hover:underline"
              title="Open coordinates"
            >
              <MapPin className="w-3 h-3 shrink-0" />
              <span>
                {lat.toFixed(5)}, {lng.toFixed(5)}
                {loc.accuracy ? ` (±${loc.accuracy}m)` : ''}
              </span>
            </a>
          );
        }
      }
    } catch {
      // Fall through to raw text
    }
  }
  if (editor === 'contact' || colType.includes('CONTACT')) {
    try {
      const c = JSON.parse(text);
      if (c && typeof c === 'object') {
        const parts: React.ReactNode[] = [];
        if (c.name) parts.push(<span key="n" className="font-medium">{String(c.name)}</span>);
        if (c.email && isSafeEmail(String(c.email))) {
          parts.push(
            <a key="e" href={`mailto:${encodeURIComponent(String(c.email).trim())}`} className="inline-flex items-center gap-0.5 text-[#2c4c86] hover:underline">
              <Mail className="w-3 h-3 shrink-0" />
              {String(c.email)}
            </a>
          );
        }
        if (c.phone) {
          const telHref = getSafePhoneHref(String(c.phone), 'phone', 'PHONE');
          if (telHref) {
            parts.push(
              <a key="p" href={telHref} className="inline-flex items-center gap-0.5 text-[#2c4c86] hover:underline">
                <Phone className="w-3 h-3 shrink-0" />
                {String(c.phone)}
              </a>
            );
          } else {
            parts.push(<span key="p">{String(c.phone)}</span>);
          }
        }
        if (parts.length) return <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">{parts}</div>;
      }
    } catch {
      // Fall through
    }
  }
  if (editor === 'address' || colType.includes('ADDRESS')) {
    if (text.trim().startsWith('{')) {
      try {
        const a = JSON.parse(text);
        if (a && typeof a === 'object') {
          const parts = [a.street, a.city, a.state, a.postal_code, a.country].filter(Boolean);
          if (parts.length) return <span>{parts.join(', ')}</span>;
        }
      } catch {
        // Fall through
      }
    }
  }
  if ((editor === 'color' || colType.includes('COLOR') || colName.includes('color') || colName.includes('colour')) && isHexColor(text)) {
    return (
      <span className="inline-flex items-center gap-1.5 font-mono">
        <span
          className="inline-block w-3.5 h-3.5 rounded-sm border border-[#cbc6bc] shrink-0"
          style={{ backgroundColor: text }}
          aria-hidden="true"
        />
        {text}
      </span>
    );
  }
  if (isSafeHttpUrl(text)) {
    return (
      <a
        href={text.trim()}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-[#2c4c86] hover:underline max-w-[230px]"
        title="Open link in new tab"
      >
        <span className="truncate">{text}</span>
        <ExternalLink className="w-3 h-3 shrink-0" />
      </a>
    );
  }
  if (isSafeEmail(text)) {
    return (
      <a
        href={`mailto:${encodeURIComponent(text.trim())}`}
        className="inline-flex items-center gap-1 text-[#2c4c86] hover:underline max-w-[230px]"
        title="Send email"
      >
        <Mail className="w-3 h-3 shrink-0" />
        <span className="truncate">{text}</span>
      </a>
    );
  }
  const telHref = getSafePhoneHref(text, col?.name || '', col?.declared_type || '');
  if (telHref) {
    return (
      <a
        href={telHref}
        className="inline-flex items-center gap-1 text-[#2c4c86] hover:underline font-mono whitespace-nowrap"
        title="Call number"
      >
        <Phone className="w-3 h-3 shrink-0" />
        <span>{text}</span>
      </a>
    );
  }
  return <span className={sc === 'INTEGER' || sc === 'REAL' ? 'font-mono' : ''}>{text}</span>;
}

function inferEditor(col: ColumnMeta, fkCols: Set<string>): string {
  if (fkCols.has(col.name)) return 'foreign_key';
  const t = col.declared_type.toUpperCase();
  const n = col.name.toLowerCase();
  if (t.includes('BLOB')) return 'blob';
  if (t.includes('DURATION') || n.includes('duration')) return 'duration';
  if (t.includes('RATING') || n.includes('rating') || n.includes('stars')) return 'rating';
  if (t.includes('RANGE') || n.includes('slider')) return 'range';
  if (t.includes('SIGNATURE') || n.includes('signature')) return 'signature';
  if (t.includes('COLOR') || n.includes('color') || n.includes('colour')) return 'color';
  if (t.includes('LOCATION') || t.includes('GPS') || n.includes('location') || n.includes('coordinates')) return 'location';
  if (t.includes('CONTACT') || n === 'contact') return 'contact';
  if (t.includes('ADDRESS') || n.includes('address')) return 'address';
  if (t.includes('MULTISELECT') || n === 'tags' || n === 'labels') return 'multiselect';
  if (
    t.includes('SINGLE_CHOICE') ||
    t.includes('SELECT') ||
    t.includes('CHOICE') ||
    t.includes('ENUM')
  ) {
    return 'select';
  }
  if (t.includes('JSON') || n.endsWith('_json')) return 'json';
  if (t.includes('FORMULA')) return 'formula';
  if (t.includes('AUDIO') || n.includes('audio') || n.includes('voice')) return 'audio';
  if (t.includes('VIDEO') || n.includes('video')) return 'video';
  if (t.includes('IMAGE') || t.includes('PHOTO') || n.includes('photo') || n.includes('camera') || n.includes('image')) return 'camera';
  if (t.includes('FILE') || n.includes('attachment') || n.includes('file')) return 'file';
  if (t.includes('BOOL') || n.startsWith('is_') || n.startsWith('has_')) return 'checkbox';
  if (t.includes('INT')) return 'integer';
  if (t.includes('REAL') || t.includes('CURR') || t.includes('FLOA') || t.includes('NUM')) return 'real';
  if (t.includes('DATETIME') || t.includes('TIMESTAMP') || n.includes('datetime') || n.endsWith('_at')) return 'datetime';
  if (t.includes('MONTH') || n.includes('month')) return 'month';
  if (t.includes('WEEK') || n.includes('week')) return 'week';
  if (t.includes('TIME') || n.endsWith('_time')) return 'time';
  if (t.includes('DATE') || n.includes('date') || n.endsWith('_on')) return 'date';
  if (t.includes('EMAIL') || n.includes('email')) return 'email';
  if (t.includes('URL') || n.includes('url') || n.includes('website') || n.includes('link')) return 'url';
  if (t.includes('PHONE') || t.includes('TEL') || n.includes('phone') || n.includes('tel')) return 'tel';
  if (n.includes('notes') || n.includes('details') || n.includes('message') || n.includes('description')) return 'textarea';
  return 'text';
}

function summarizeRecord(table: TableObj, row: Record<string, CellValue>): string {
  const pref = table.columns.find((c) => !c.is_auto_pk && c.affinity === 'TEXT') || table.columns[0];
  if (!pref) return 'this record';
  const val = row[pref.name];
  if (val === null || val === undefined) return 'this record';
  return `"${formatCell(val).slice(0, 60)}"`;
}

function loadInitialTableDefs(): TableObj[] {
  try {
    const raw = window.localStorage.getItem(TABLES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as TableObj[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        if (!window.localStorage.getItem(TEST_CLEANUP_KEY)) {
          const cleaned = parsed.filter((t) => !LEGACY_TEST_TABLES.has(t.name));
          window.localStorage.setItem(TEST_CLEANUP_KEY, '1');
          if (cleaned.length > 0) {
            window.localStorage.setItem(TABLES_STORAGE_KEY, JSON.stringify(cleaned));
            return cleaned;
          }
          window.localStorage.removeItem(TABLES_STORAGE_KEY);
          return BASE_TABLES;
        }
        return parsed;
      }
    }
  } catch {
    // Ignore storage read errors and fall back to snapshot
  }
  return BASE_TABLES;
}

function loadInitialRowsByTable(defs: TableObj[]): Record<string, Record<string, CellValue>[]> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, Record<string, CellValue>[]>;
      if (parsed && typeof parsed === 'object') {
        const merged: Record<string, Record<string, CellValue>[]> = {};
        defs.forEach((t) => {
          merged[t.name] = Array.isArray(parsed[t.name]) ? parsed[t.name] : t.rows || [];
        });
        return merged;
      }
    }
  } catch {
    // Ignore storage read errors and fall back to snapshot
  }
  const initial: Record<string, Record<string, CellValue>[]> = {};
  defs.forEach((t) => {
    initial[t.name] = t.rows || [];
  });
  return initial;
}

export default function App() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [page, setPage] = useState<'overview' | 'table' | 'metadata' | 'project' | 'settings' | 'charts'>('overview');
  const [selectedTableName, setSelectedTableName] = useState<string>('tasks');
  const [activeTab, setActiveTab] = useState<'data' | 'schema' | 'form' | 'automation'>('data');
  const [viewMode, setViewMode] = useState<'table' | 'list' | 'grid' | 'grouped'>('table');
  const [readOnly, setReadOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [filterCol, setFilterCol] = useState<string>('');
  const [filterOp, setFilterOp] = useState<string>('contains');
  const [filterVal, setFilterVal] = useState('');
  const [sortCol, setSortCol] = useState<string>('');
  const [sortDir, setSortDir] = useState<'ASC' | 'DESC'>('ASC');
  const [groupBy, setGroupBy] = useState<string>('');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [csvTestInput, setCsvTestInput] = useState('=SUM(A1:A10)');
  const [tableDefs, setTableDefs] = useState<TableObj[]>(loadInitialTableDefs);
  const [rowsByTable, setRowsByTable] = useState<Record<string, Record<string, CellValue>[]>>(() =>
    loadInitialRowsByTable(loadInitialTableDefs())
  );
  const [hasLocalEdits, setHasLocalEdits] = useState<boolean>(() => {
    try {
      return (
        window.localStorage.getItem(STORAGE_KEY) !== null ||
        window.localStorage.getItem(TABLES_STORAGE_KEY) !== null ||
        window.localStorage.getItem(FORMS_STORAGE_KEY) !== null
      );
    } catch {
      return false;
    }
  });
  const [notice, setNotice] = useState<string | null>(null);
  const [formDrafts, setFormDrafts] = useState<Record<string, FormFieldDraft[]>>(() => {
    try {
      const raw = window.localStorage.getItem(FORMS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      // Ignore storage read errors
    }
    return {};
  });

  // Per-table column visibility preferences
  const [visibleColsByTable, setVisibleColsByTable] = useState<Record<string, string[]>>(() => {
    try {
      const raw = window.localStorage.getItem(COLS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      // Ignore storage read errors
    }
    return {};
  });
  const [colPickerOpen, setColPickerOpen] = useState(false);
  const [mediaPreviewAsset, setMediaPreviewAsset] = useState<MediaAsset | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [systemMenuOpen, setSystemMenuOpen] = useState(false);

  // Advanced features state persisted in localStorage
  const [tableStyles, setTableStyles] = useState<Record<string, TableStyleConfig>>(() =>
    loadJsonFromStorage<Record<string, TableStyleConfig>>(TABLE_STYLES_STORAGE_KEY, {})
  );
  const [automationRules, setAutomationRules] = useState<AutomationRule[]>(() =>
    loadJsonFromStorage<AutomationRule[]>(AUTOMATION_STORAGE_KEY, [])
  );
  const [automationLogs, setAutomationLogs] = useState<AutomationLog[]>(() =>
    loadJsonFromStorage<AutomationLog[]>(AUTOMATION_LOGS_STORAGE_KEY, [])
  );
  const [formTemplates, setFormTemplates] = useState<Record<string, CustomFormTemplate>>(() =>
    loadJsonFromStorage<Record<string, CustomFormTemplate>>(FORM_TPL_STORAGE_KEY, {})
  );
  const [backups, setBackups] = useState<BackupEntry[]>(() =>
    loadJsonFromStorage<BackupEntry[]>(BACKUPS_STORAGE_KEY, [])
  );
  const [activityLog, setActivityLog] = useState<ActivityEntry[]>(() =>
    loadJsonFromStorage<ActivityEntry[]>(ACTIVITY_STORAGE_KEY, [])
  );
  const [savedCharts, setSavedCharts] = useState<SavedChartConfig[]>(() =>
    loadJsonFromStorage<SavedChartConfig[]>(CHARTS_STORAGE_KEY, [])
  );
  const [chartPreset, setChartPreset] = useState<ChartPreset | null>(null);

  // Create / Edit / Delete modal states
  const [modalState, setModalState] = useState<{
    kind: 'create' | 'edit' | 'delete' | 'reset' | 'createTable' | 'editTable' | 'deleteTable';
    rowIndex?: number;
  } | null>(null);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(t);
  }, [notice]);

  const tables = useMemo<TableObj[]>(() => {
    const orgs = rowsByTable['organizations'] || [];
    const contacts = rowsByTable['contacts'] || [];
    const orgMap = new Map<string, Record<string, CellValue>>();
    orgs.forEach((o) => orgMap.set(String(o.id), o));

    return tableDefs.map((base) => {
      if (base.name === 'v_contact_directory') {
        const computed = contacts.map((c) => {
          const org = c.organization_id !== null ? orgMap.get(String(c.organization_id)) : undefined;
          return {
            contact_id: c.id,
            full_name: c.full_name,
            email: c.email,
            role: c.role,
            organization_name: org ? org.name : null,
            sector: org ? org.sector : null,
          };
        });
        return { ...base, rows: computed };
      }
      return {
        ...base,
        rows: rowsByTable[base.name] || base.rows || [],
      };
    });
  }, [tableDefs, rowsByTable]);

  const activeTable = useMemo(
    () => tables.find((t) => t.name === selectedTableName) || tables[0],
    [tables, selectedTableName]
  );

  const canModifyActive = !readOnly && activeTable.kind === 'table';

  const currentFormFields = useMemo<FormFieldDraft[]>(() => {
    if (formDrafts[activeTable.name]) return formDrafts[activeTable.name];
    const fkCols = new Set(activeTable.foreign_keys.map((fk) => fk.from_column));
    return activeTable.columns.map((c) => ({
      column: c.name,
      label: c.name.replace(/[_-]/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase()),
      section: c.pk_position > 0 ? 'Identity' : 'General',
      editor: inferEditor(c, fkCols),
      required: c.notnull && c.default_value === null && !c.is_auto_pk,
      readonly: c.is_auto_pk || c.affinity === 'BLOB',
    }));
  }, [activeTable, formDrafts]);

  const isNonUserTable = (name: string) => {
    const lower = name.toLowerCase();
    return lower.startsWith('sqlite_') || lower.startsWith('__app_');
  };

  const userTables = useMemo(
    () => tables.filter((t) => t.kind === 'table' && !isNonUserTable(t.name)),
    [tables]
  );
  const userViews = useMemo(
    () => tables.filter((t) => t.kind === 'view' && !isNonUserTable(t.name)),
    [tables]
  );
  const visibleObjects = useMemo(
    () => [...userTables, ...userViews],
    [userTables, userViews]
  );

  const customUserTables = useMemo(
    () => userTables.filter((t) => !DEFAULT_TABLE_NAMES.has(t.name)),
    [userTables]
  );
  const defaultUserTables = useMemo(
    () => userTables.filter((t) => DEFAULT_TABLE_NAMES.has(t.name)),
    [userTables]
  );

  const groupedCustomTables = useMemo(() => {
    const groups = new Map<string, TableObj[]>();
    customUserTables.forEach((t) => {
      const grp = (tableStyles[t.name]?.group || '').trim();
      const list = groups.get(grp) || [];
      list.push(t);
      groups.set(grp, list);
    });
    const entries = Array.from(groups.entries());
    entries.sort((a, b) => {
      if (!a[0] && b[0]) return 1;
      if (a[0] && !b[0]) return -1;
      return a[0].localeCompare(b[0]);
    });
    return entries;
  }, [customUserTables, tableStyles]);

  const persistAll = (
    nextDefs: TableObj[],
    nextRows: Record<string, Record<string, CellValue>[]>
  ) => {
    setTableDefs(nextDefs);
    setRowsByTable(nextRows);
    setHasLocalEdits(true);
    try {
      window.localStorage.setItem(TABLES_STORAGE_KEY, JSON.stringify(nextDefs));
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextRows));
    } catch {
      // Non-fatal if storage quota is full
    }
  };

  const persistTableRows = (nextMap: Record<string, Record<string, CellValue>[]>) => {
    setRowsByTable(nextMap);
    setHasLocalEdits(true);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextMap));
    } catch {
      // Non-fatal if storage quota is full
    }
  };

  const handleSaveTable = (payload: {
    oldName?: string;
    table: TableObj;
    renames: Array<{ from: string; to: string }>;
    fieldOptionsByCol?: Record<string, FieldOptions>;
  }) => {
    if (readOnly) return;
    const { oldName, table: savedTable, renames, fieldOptionsByCol } = payload;

    const buildDraftFields = (prevFields?: FormFieldDraft[]): FormFieldDraft[] => {
      const fkCols = new Set(savedTable.foreign_keys.map((fk) => fk.from_column));
      const renameMap = new Map(renames.map((r) => [r.from, r.to]));
      const prevByNewName = new Map<string, FormFieldDraft>();
      (prevFields || []).forEach((pf) => {
        prevByNewName.set(renameMap.get(pf.column) || pf.column, pf);
      });
      return savedTable.columns.map((c) => {
        const existing = prevByNewName.get(c.name);
        const inlineOpts = fieldOptionsByCol ? fieldOptionsByCol[c.name] : undefined;
        return {
          column: c.name,
          label: existing?.label || c.name.replace(/[_-]/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase()),
          section: existing?.section || (c.pk_position > 0 ? 'Identity' : 'General'),
          editor: inferEditor(c, fkCols),
          required: c.notnull && c.default_value === null && !c.is_auto_pk,
          readonly: c.is_auto_pk || c.affinity === 'BLOB',
          options: inlineOpts ?? existing?.options,
        };
      });
    };

    if (!oldName) {
      const nextDefs = [...tableDefs, { ...savedTable, rows: [] }];
      const nextRows = { ...rowsByTable, [savedTable.name]: [] };
      if (fieldOptionsByCol && Object.keys(fieldOptionsByCol).length > 0) {
        setFormDrafts((prev) => {
          const next = { ...prev, [savedTable.name]: buildDraftFields() };
          saveJsonToStorage(FORMS_STORAGE_KEY, next);
          return next;
        });
      }
      persistAll(nextDefs, nextRows);
      setSelectedTableName(savedTable.name);
      setPage('table');
      setActiveTab('data');
      setNotice(`Created table "${savedTable.name}" with ${savedTable.columns.length} columns.`);
    } else {
      const nextDefs = tableDefs.map((t) =>
        t.name === oldName ? { ...savedTable, rows: [] } : t
      );
      const oldRows = rowsByTable[oldName] || [];
      const renameMap = new Map(renames.map((r) => [r.from, r.to]));
      const allowedColSet = new Set(savedTable.columns.map((c) => c.name));
      const migratedRows = oldRows.map((row) => {
        const nextRow: Record<string, CellValue> = {};
        Object.entries(row).forEach(([k, v]) => {
          const mappedKey = renameMap.get(k) || k;
          if (allowedColSet.has(mappedKey)) {
            nextRow[mappedKey] = v;
          }
        });
        savedTable.columns.forEach((c) => {
          if (!(c.name in nextRow)) {
            nextRow[c.name] = null;
          }
        });
        return nextRow;
      });
      const nextRows: Record<string, Record<string, CellValue>[]> = {};
      Object.entries(rowsByTable).forEach(([k, v]) => {
        if (k !== oldName) nextRows[k] = v;
      });
      nextRows[savedTable.name] = migratedRows;

      setFormDrafts((prev) => {
        const next = { ...prev };
        const prevFields = next[oldName] || next[savedTable.name];
        delete next[oldName];
        delete next[savedTable.name];
        if (prevFields || (fieldOptionsByCol && Object.keys(fieldOptionsByCol).length > 0)) {
          next[savedTable.name] = buildDraftFields(prevFields);
        }
        saveJsonToStorage(FORMS_STORAGE_KEY, next);
        return next;
      });
      persistAll(nextDefs, nextRows);
      setSelectedTableName(savedTable.name);
      setNotice(`Saved structure changes for table "${savedTable.name}".`);
    }
    setModalState(null);
  };

  const handleConfirmDeleteTable = () => {
    if (!canModifyActive) return;
    const victim = activeTable.name;
    const nextDefs = tableDefs.filter((t) => t.name !== victim);
    const nextRows: Record<string, Record<string, CellValue>[]> = {};
    Object.entries(rowsByTable).forEach(([k, v]) => {
      if (k !== victim) nextRows[k] = v;
    });
    setFormDrafts((prev) => {
      const next = { ...prev };
      delete next[victim];
      return next;
    });
    persistAll(nextDefs, nextRows);
    setModalState(null);
    if (nextDefs.length > 0) {
      setSelectedTableName(nextDefs[0].name);
    }
    setPage('overview');
    setNotice(`Deleted table "${victim}".`);
  };

  const appendAutomationLogs = (entries: AutomationLog[]) => {
    if (entries.length === 0) return;
    setAutomationLogs((prev) => {
      const next = [...entries, ...prev].slice(0, 100);
      saveJsonToStorage(AUTOMATION_LOGS_STORAGE_KEY, next);
      return next;
    });
  };

  const runEventAutomations = (
    tableName: string,
    event: AutomationEvent,
    record: Record<string, CellValue>
  ): { ok: boolean; record: Record<string, CellValue>; error: string | null; notifications: string[] } => {
    const rules = automationRules.filter(
      (r) => r.enabled && r.targetTable === tableName && r.event === event
    );
    let working = { ...record };
    const notifications: string[] = [];
    const logsToAdd: AutomationLog[] = [];
    const ts = new Date().toISOString().replace('T', ' ').slice(0, 19);

    for (const rule of rules) {
      const res = runAutomationRule(rule, working);
      working = res.record;
      notifications.push(...res.notifications);
      logsToAdd.push({
        timestamp: ts,
        ruleName: rule.name,
        event,
        ok: res.ok,
        message: res.ok
          ? res.notifications.length > 0
            ? res.notifications.join(' | ')
            : 'Completed'
          : res.error || 'Rejected',
      });
      if (!res.ok) {
        appendAutomationLogs(logsToAdd);
        return { ok: false, record: working, error: res.error || 'Blocked by automation rule.', notifications };
      }
    }
    appendAutomationLogs(logsToAdd);
    return { ok: true, record: working, error: null, notifications };
  };

  const handleLogActivity = (entry: Omit<ActivityEntry, 'timestamp'>) => {
    const full: ActivityEntry = {
      ...entry,
      timestamp: new Date().toISOString().replace('T', ' ').slice(0, 19),
    };
    setActivityLog((prev) => {
      const next = [full, ...prev].slice(0, 100);
      saveJsonToStorage(ACTIVITY_STORAGE_KEY, next);
      return next;
    });
  };

  const handleSaveRecord = (record: Record<string, CellValue>) => {
    if (!modalState || !canModifyActive) return;
    const current = rowsByTable[activeTable.name] || [];
    if (modalState.kind === 'create') {
      const before = runEventAutomations(activeTable.name, 'before_create', record);
      if (!before.ok) {
        setNotice(`Automation blocked create: ${before.error}`);
        return;
      }
      const updated = [...current, before.record];
      persistTableRows({ ...rowsByTable, [activeTable.name]: updated });
      const after = runEventAutomations(activeTable.name, 'after_create', before.record);
      const extraNote = [...before.notifications, ...after.notifications].join(' · ');
      setNotice(`Created new record in "${activeTable.name}".${extraNote ? ` (${extraNote})` : ''}`);
    } else if (modalState.kind === 'edit' && modalState.rowIndex !== undefined) {
      const before = runEventAutomations(activeTable.name, 'before_update', record);
      if (!before.ok) {
        setNotice(`Automation blocked update: ${before.error}`);
        return;
      }
      const idx = modalState.rowIndex;
      const updated = current.map((r, i) => (i === idx ? before.record : r));
      persistTableRows({ ...rowsByTable, [activeTable.name]: updated });
      const after = runEventAutomations(activeTable.name, 'after_update', before.record);
      const extraNote = [...before.notifications, ...after.notifications].join(' · ');
      setNotice(`Updated record in "${activeTable.name}".${extraNote ? ` (${extraNote})` : ''}`);
    }
    setModalState(null);
  };

  const handleConfirmDelete = () => {
    if (!modalState || modalState.kind !== 'delete' || modalState.rowIndex === undefined || !canModifyActive) return;
    const idx = modalState.rowIndex;
    const current = rowsByTable[activeTable.name] || [];
    const targetRow = current[idx];
    if (targetRow) {
      const before = runEventAutomations(activeTable.name, 'before_delete', targetRow);
      if (!before.ok) {
        setModalState(null);
        setNotice(`Automation blocked delete: ${before.error}`);
        return;
      }
    }
    const updated = current.filter((_, i) => i !== idx);
    persistTableRows({ ...rowsByTable, [activeTable.name]: updated });
    if (targetRow) {
      runEventAutomations(activeTable.name, 'after_delete', targetRow);
    }
    setModalState(null);
    setNotice(
      `Deleted ${targetRow ? summarizeRecord(activeTable, targetRow) : 'record'} from "${activeTable.name}".`
    );
  };

  const handleAddOneToMany = (rel: RelationConfig): string | null => {
    if (!canModifyActive) return 'Read-only mode is enabled.';
    const colName = rel.sourceColumn.trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(colName)) {
      return 'Column name must start with a letter or underscore and use only letters, digits, or underscores.';
    }
    const srcTable = tableDefs.find((t) => t.name === rel.sourceTable);
    const tgtTable = tableDefs.find((t) => t.name === rel.targetTable);
    if (!srcTable || !tgtTable) return 'Source or target table not found.';
    if (srcTable.columns.some((c) => c.name.toLowerCase() === colName.toLowerCase())) {
      return `Column "${colName}" already exists on "${srcTable.name}".`;
    }
    if (rel.required && rel.onDelete === 'SET NULL') {
      return 'A required (NOT NULL) foreign key cannot use ON DELETE SET NULL.';
    }
    const tgtCol = tgtTable.columns.find((c) => c.name === rel.targetColumn);
    if (!tgtCol) return `Target column "${rel.targetColumn}" not found on "${tgtTable.name}".`;
    if (tgtCol.pk_position === 0) {
      return `Target column "${tgtTable.name}.${tgtCol.name}" should be a PRIMARY KEY for SQLite foreign-key enforcement.`;
    }

    const newCol: ColumnMeta = {
      cid: srcTable.columns.length,
      name: colName,
      declared_type: tgtCol.declared_type || 'INTEGER',
      affinity: tgtCol.affinity || 'INTEGER',
      notnull: rel.required,
      default_value: null,
      pk_position: 0,
      is_auto_pk: false,
    };
    const nextFk = {
      from_column: colName,
      target_table: tgtTable.name,
      to_column: tgtCol.name,
      on_delete: rel.onDelete,
    };
    const nextDefs = tableDefs.map((t) =>
      t.name === srcTable.name
        ? {
            ...t,
            columns: [...t.columns, newCol],
            foreign_keys: [...t.foreign_keys, nextFk],
            sql: `${t.sql.replace(/\)\s*;?\s*$/, '')},\n  "${colName}" ${newCol.declared_type}${rel.required ? ' NOT NULL' : ''} REFERENCES "${tgtTable.name}"("${tgtCol.name}") ON DELETE ${rel.onDelete}\n);`,
          }
        : t
    );
    const nextRows = {
      ...rowsByTable,
      [srcTable.name]: (rowsByTable[srcTable.name] || []).map((r) => ({ ...r, [colName]: null })),
    };
    persistAll(nextDefs, nextRows);
    handleLogActivity({
      action: 'fk_add',
      status: 'ok',
      detail: `${srcTable.name}.${colName} -> ${tgtTable.name}.${tgtCol.name} (ON DELETE ${rel.onDelete})`,
      rowCount: 1,
    });
    setNotice(`Added foreign key "${colName}" referencing "${tgtTable.name}.${tgtCol.name}".`);
    return null;
  };

  const handleCreateManyToMany = (payload: {
    tableA: string;
    colA: string;
    tableB: string;
    colB: string;
    junctionName: string;
    onDeleteA: 'CASCADE' | 'RESTRICT';
    onDeleteB: 'CASCADE' | 'RESTRICT';
  }): string | null => {
    if (!canModifyActive) return 'Read-only mode is enabled.';
    const rawName = payload.junctionName || `${payload.tableA}_${payload.tableB}_links`;
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(rawName)) {
      return 'Junction table name must use only letters, digits, and underscores.';
    }
    if (tableDefs.some((t) => t.name.toLowerCase() === rawName.toLowerCase())) {
      return `Table "${rawName}" already exists.`;
    }
    const tblA = tableDefs.find((t) => t.name === payload.tableA);
    const tblB = tableDefs.find((t) => t.name === payload.tableB);
    if (!tblA || !tblB) return 'Selected tables not found.';
    const metaA = tblA.columns.find((c) => c.name === payload.colA);
    const metaB = tblB.columns.find((c) => c.name === payload.colB);
    if (!metaA || !metaB) return 'Selected key columns not found.';

    const leftColName = `${payload.tableA}_${payload.colA}`;
    const rightColName = payload.tableA === payload.tableB ? `${payload.tableB}_target_${payload.colB}` : `${payload.tableB}_${payload.colB}`;
    const newTable: TableObj = {
      name: rawName,
      kind: 'table',
      without_rowid: false,
      has_rowid: true,
      pk_names: [leftColName, rightColName],
      warning: null,
      sql: `CREATE TABLE "${rawName}" (\n  "${leftColName}" ${metaA.declared_type || 'INTEGER'} NOT NULL REFERENCES "${payload.tableA}"("${payload.colA}") ON DELETE ${payload.onDeleteA},\n  "${rightColName}" ${metaB.declared_type || 'INTEGER'} NOT NULL REFERENCES "${payload.tableB}"("${payload.colB}") ON DELETE ${payload.onDeleteB},\n  PRIMARY KEY ("${leftColName}", "${rightColName}")\n);`,
      columns: [
        {
          cid: 0,
          name: leftColName,
          declared_type: metaA.declared_type || 'INTEGER',
          affinity: metaA.affinity || 'INTEGER',
          notnull: true,
          default_value: null,
          pk_position: 1,
          is_auto_pk: false,
        },
        {
          cid: 1,
          name: rightColName,
          declared_type: metaB.declared_type || 'INTEGER',
          affinity: metaB.affinity || 'INTEGER',
          notnull: true,
          default_value: null,
          pk_position: 2,
          is_auto_pk: false,
        },
      ],
      foreign_keys: [
        { from_column: leftColName, target_table: payload.tableA, to_column: payload.colA, on_delete: payload.onDeleteA },
        { from_column: rightColName, target_table: payload.tableB, to_column: payload.colB, on_delete: payload.onDeleteB },
      ],
      rows: [],
    };
    persistAll([...tableDefs, newTable], { ...rowsByTable, [rawName]: [] });
    handleLogActivity({
      action: 'junction_create',
      status: 'ok',
      detail: `${rawName} linking ${payload.tableA} <-> ${payload.tableB}`,
      rowCount: 0,
    });
    setNotice(`Created many-to-many junction table "${rawName}".`);
    return null;
  };

  const handleRemoveFk = (sourceColumn: string) => {
    if (!canModifyActive) return;
    const nextDefs = tableDefs.map((t) =>
      t.name === activeTable.name
        ? { ...t, foreign_keys: t.foreign_keys.filter((fk) => fk.from_column !== sourceColumn) }
        : t
    );
    persistAll(nextDefs, rowsByTable);
    setNotice(`Removed foreign-key link metadata on "${activeTable.name}.${sourceColumn}".`);
  };

  const handleImportRows = (importedRows: Record<string, CellValue>[], sourceFormat: 'csv' | 'json') => {
    if (!canModifyActive) return;
    const current = rowsByTable[activeTable.name] || [];
    const autoPkCols = activeTable.columns.filter((c) => c.is_auto_pk);
    let nextIdMap: Record<string, number> = {};
    autoPkCols.forEach((c) => {
      nextIdMap[c.name] = current.reduce((max, r) => {
        const v = r[c.name];
        return typeof v === 'number' && v > max ? v : max;
      }, 0);
    });
    const prepared = importedRows.map((row) => {
      const copy = { ...row };
      autoPkCols.forEach((c) => {
        if (copy[c.name] === null || copy[c.name] === undefined) {
          nextIdMap[c.name] += 1;
          copy[c.name] = nextIdMap[c.name];
        }
      });
      return copy;
    });
    persistTableRows({ ...rowsByTable, [activeTable.name]: [...current, ...prepared] });
    handleLogActivity({
      action: `import_${sourceFormat}`,
      status: 'ok',
      detail: `Imported ${prepared.length} row(s) into ${activeTable.name}`,
      rowCount: prepared.length,
    });
    setImportModalOpen(false);
    setNotice(`Imported ${prepared.length} validated ${sourceFormat.toUpperCase()} row(s) into "${activeTable.name}".`);
  };

  const handleUpdateTableStyle = (tableName: string, patch: Partial<TableStyleConfig>) => {
    setTableStyles((prev) => {
      const existing = prev[tableName] || { color: '#2c4c86', bgColor: '#ffffff', group: '' };
      const next = { ...prev, [tableName]: { ...existing, ...patch } };
      saveJsonToStorage(TABLE_STYLES_STORAGE_KEY, next);
      return next;
    });
    setHasLocalEdits(true);
  };

  const createBackupSnapshot = (label: string): BackupEntry => {
    const cleanLabel = (label || 'manual').trim().replace(/[^A-Za-z0-9_-]+/g, '_') || 'manual';
    const rowCount = Object.values(rowsByTable).reduce((acc, list) => acc + list.length, 0);
    const payloadJson = JSON.stringify({
      format: 'fieldbase_backup',
      version: 1,
      tableDefs,
      rowsByTable,
      tableStyles,
      formDrafts,
      formTemplates,
      automationRules,
      savedCharts,
    });
    return {
      id: `${Date.now().toString(36)}`,
      label: cleanLabel,
      createdAt: new Date().toISOString().replace('T', ' ').slice(0, 19),
      checksum: computeSimpleChecksum(payloadJson),
      tableCount: tableDefs.filter((t) => t.kind === 'table').length,
      rowCount,
      payloadJson,
    };
  };

  const handleCreateBackup = (label: string) => {
    if (readOnly) return;
    const entry = createBackupSnapshot(label);
    setBackups((prev) => {
      const next = [entry, ...prev].slice(0, 20);
      saveJsonToStorage(BACKUPS_STORAGE_KEY, next);
      return next;
    });
    setHasLocalEdits(true);
    handleLogActivity({
      action: 'backup_create',
      status: 'ok',
      detail: `Backup "${entry.label}" (${entry.tableCount} tables, ${entry.rowCount} rows)`,
      rowCount: entry.rowCount,
    });
    setNotice(`Created verified backup "${entry.label}".`);
  };

  const handleVerifyBackup = (id: string): { valid: boolean; message: string } => {
    const target = backups.find((b) => b.id === id);
    if (!target) return { valid: false, message: 'Backup record not found.' };
    const actual = computeSimpleChecksum(target.payloadJson);
    if (actual !== target.checksum) {
      return { valid: false, message: 'Checksum mismatch! Backup payload may be corrupted or modified.' };
    }
    try {
      const parsed = JSON.parse(target.payloadJson);
      if (!Array.isArray(parsed.tableDefs) || !parsed.rowsByTable) {
        return { valid: false, message: 'Backup structure is incomplete.' };
      }
      return {
        valid: true,
        message: `Integrity verified (checksum ${actual.slice(0, 12)}..., ${parsed.tableDefs.length} objects).`,
      };
    } catch {
      return { valid: false, message: 'Backup JSON failed to parse.' };
    }
  };

  const handleRestoreBackup = (id: string) => {
    if (readOnly) return;
    const check = handleVerifyBackup(id);
    if (!check.valid) {
      setNotice(`Restore aborted: ${check.message}`);
      return;
    }
    const target = backups.find((b) => b.id === id);
    if (!target) return;
    const safety = createBackupSnapshot('pre_restore_safety');
    const parsed = JSON.parse(target.payloadJson);
    setTableDefs(parsed.tableDefs);
    setRowsByTable(parsed.rowsByTable);
    setTableStyles(parsed.tableStyles || {});
    setFormDrafts(parsed.formDrafts || {});
    setFormTemplates(parsed.formTemplates || {});
    setAutomationRules(parsed.automationRules || []);
    setSavedCharts(parsed.savedCharts || []);
    saveJsonToStorage(TABLES_STORAGE_KEY, parsed.tableDefs);
    saveJsonToStorage(STORAGE_KEY, parsed.rowsByTable);
    saveJsonToStorage(TABLE_STYLES_STORAGE_KEY, parsed.tableStyles || {});
    saveJsonToStorage(FORMS_STORAGE_KEY, parsed.formDrafts || {});
    saveJsonToStorage(FORM_TPL_STORAGE_KEY, parsed.formTemplates || {});
    saveJsonToStorage(AUTOMATION_STORAGE_KEY, parsed.automationRules || []);
    saveJsonToStorage(CHARTS_STORAGE_KEY, parsed.savedCharts || []);
    setBackups((prev) => {
      const next = [safety, ...prev].slice(0, 20);
      saveJsonToStorage(BACKUPS_STORAGE_KEY, next);
      return next;
    });
    handleLogActivity({
      action: 'backup_restore',
      status: 'ok',
      detail: `Restored "${target.label}" (saved safety backup "${safety.label}")`,
      rowCount: target.rowCount,
    });
    setNotice(`Restored backup "${target.label}". Pre-restore safety backup created automatically.`);
  };

  const handleSaveAutomationRule = (
    draft: Omit<AutomationRule, 'id' | 'version' | 'savedAt' | 'history'>,
    existingId?: string
  ) => {
    const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
    setAutomationRules((prev) => {
      let next: AutomationRule[];
      if (existingId) {
        next = prev.map((r) => {
          if (r.id !== existingId) return r;
          const prevSnap = {
            version: r.version,
            savedAt: r.savedAt,
            name: r.name,
            event: r.event,
            mode: r.mode,
            action: r.action,
            field: r.field,
            value: r.value,
            minValue: r.minValue,
            maxValue: r.maxValue,
            message: r.message,
            script: r.script,
            enabled: r.enabled,
          };
          return {
            ...r,
            ...draft,
            version: r.version + 1,
            savedAt: now,
            history: [prevSnap, ...r.history].slice(0, 10),
          };
        });
      } else {
        next = [
          {
            ...draft,
            id: `rule_${Date.now().toString(36)}`,
            version: 1,
            savedAt: now,
            history: [],
          },
          ...prev,
        ];
      }
      saveJsonToStorage(AUTOMATION_STORAGE_KEY, next);
      return next;
    });
    setHasLocalEdits(true);
    setNotice(`Saved automation rule "${draft.name}".`);
  };

  const handleToggleAutomationRule = (id: string) => {
    setAutomationRules((prev) => {
      const next = prev.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r));
      saveJsonToStorage(AUTOMATION_STORAGE_KEY, next);
      return next;
    });
  };

  const handleRollbackAutomationRule = (id: string, version: number) => {
    setAutomationRules((prev) => {
      const next = prev.map((r) => {
        if (r.id !== id) return r;
        const target = r.history.find((h) => h.version === version);
        if (!target) return r;
        return {
          ...r,
          ...target,
          history: r.history.filter((h) => h.version !== version),
        };
      });
      saveJsonToStorage(AUTOMATION_STORAGE_KEY, next);
      return next;
    });
    setNotice(`Rolled back automation rule to v${version}.`);
  };

  const handleDeleteAutomationRule = (id: string) => {
    setAutomationRules((prev) => {
      const next = prev.filter((r) => r.id !== id);
      saveJsonToStorage(AUTOMATION_STORAGE_KEY, next);
      return next;
    });
    setNotice('Deleted automation rule.');
  };

  const handleChangeFormTemplate = (next: CustomFormTemplate) => {
    setFormTemplates((prev) => {
      const updated = { ...prev, [activeTable.name]: next };
      saveJsonToStorage(FORM_TPL_STORAGE_KEY, updated);
      return updated;
    });
    setHasLocalEdits(true);
  };

  const handleSaveChart = (
    draft: Omit<SavedChartConfig, 'id' | 'updatedAt'>,
    existingId?: string
  ) => {
    if (readOnly) return;
    const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
    const id = existingId || `chart_${Date.now().toString(36)}`;
    const nextItem: SavedChartConfig = { ...draft, id, updatedAt: now };
    setSavedCharts((prev) => {
      const idx = prev.findIndex((c) => c.id === id);
      const next = idx >= 0 ? prev.map((c) => (c.id === id ? nextItem : c)) : [nextItem, ...prev];
      saveJsonToStorage(CHARTS_STORAGE_KEY, next);
      return next;
    });
    setHasLocalEdits(true);
    handleLogActivity({
      action: 'chart_save',
      status: 'ok',
      detail: `${existingId ? 'Updated' : 'Saved'} chart "${draft.title}" (${draft.chartType})`,
      rowCount: 1,
    });
    setNotice(
      draft.onDashboard
        ? `Saved chart "${draft.title}" and pinned to Dashboard.`
        : `Saved chart "${draft.title}".`
    );
  };

  const handleToggleDashboardChart = (id: string) => {
    if (readOnly) return;
    setSavedCharts((prev) => {
      const next = prev.map((c) =>
        c.id === id ? { ...c, onDashboard: !c.onDashboard } : c
      );
      saveJsonToStorage(CHARTS_STORAGE_KEY, next);
      return next;
    });
    setHasLocalEdits(true);
  };

  const handleDeleteChart = (id: string) => {
    if (readOnly) return;
    setSavedCharts((prev) => {
      const next = prev.filter((c) => c.id !== id);
      saveJsonToStorage(CHARTS_STORAGE_KEY, next);
      return next;
    });
    setHasLocalEdits(true);
    setNotice('Deleted saved chart.');
  };

  const handleVisualizeActiveTable = () => {
    const candidateCols = visibleColumns.length > 0 ? visibleColumns : activeTable.columns;
    const nonPkCols = candidateCols.filter((c) => !c.is_auto_pk);
    const xCol =
      nonPkCols.find((c) => c.affinity === 'TEXT') ||
      nonPkCols[0] ||
      candidateCols[0];
    const yCol =
      nonPkCols.find(
        (c) => (c.affinity === 'INTEGER' || c.affinity === 'REAL') && c.name !== xCol?.name
      ) ||
      activeTable.columns.find(
        (c) =>
          !c.is_auto_pk &&
          (c.affinity === 'INTEGER' || c.affinity === 'REAL') &&
          c.name !== xCol?.name
      );
    setChartPreset({
      tableName: activeTable.name,
      xField: xCol?.name || '',
      yField: yCol?.name || '',
      chartType: 'bar',
      aggregation: yCol ? 'sum' : 'count',
      nonce: Date.now(),
    });
    setPage('charts');
    setSidebarOpen(false);
  };

  const handleResetData = () => {
    const initial: Record<string, Record<string, CellValue>[]> = {};
    BASE_TABLES.forEach((t) => {
      initial[t.name] = t.rows;
    });
    setTableDefs(BASE_TABLES);
    setRowsByTable(initial);
    setFormDrafts({});
    setVisibleColsByTable({});
    setTableStyles({});
    setAutomationRules([]);
    setAutomationLogs([]);
    setFormTemplates({});
    setBackups([]);
    setActivityLog([]);
    setSavedCharts([]);
    setChartPreset(null);
    setHasLocalEdits(false);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.removeItem(TABLES_STORAGE_KEY);
      window.localStorage.removeItem(FORMS_STORAGE_KEY);
      window.localStorage.removeItem(COLS_STORAGE_KEY);
      window.localStorage.removeItem(TABLE_STYLES_STORAGE_KEY);
      window.localStorage.removeItem(AUTOMATION_STORAGE_KEY);
      window.localStorage.removeItem(AUTOMATION_LOGS_STORAGE_KEY);
      window.localStorage.removeItem(FORM_TPL_STORAGE_KEY);
      window.localStorage.removeItem(BACKUPS_STORAGE_KEY);
      window.localStorage.removeItem(ACTIVITY_STORAGE_KEY);
      window.localStorage.removeItem(CHARTS_STORAGE_KEY);
    } catch {
      // Ignore
    }
    setModalState(null);
    setPage('overview');
    setNotice('Restored original sample.sqlite snapshot.');
  };

  const openTable = (name: string, tab: 'data' | 'schema' | 'form' | 'automation' = 'data') => {
    const tbl = tables.find((t) => t.name === name);
    setSelectedTableName(name);
    setPage('table');
    setActiveTab(tab);
    setSearch('');
    setFilterCol('');
    setFilterVal('');
    setSortCol('');
    setCollapsedGroups({});
    setColPickerOpen(false);
    if (tbl) {
      const preferredGroup = tbl.columns.find((c) =>
        ['status', 'sector', 'role', 'namespace', 'author'].includes(c.name.toLowerCase())
      );
      setGroupBy(preferredGroup ? preferredGroup.name : tbl.columns[0]?.name || '');
    }
    setSidebarOpen(false);
  };

  const filteredRows = useMemo<RowWithIndex[]>(() => {
    const q = search.trim().toLowerCase();
    let entries: RowWithIndex[] = activeTable.rows.map((row, originalIndex) => ({
      row,
      originalIndex,
    }));

    entries = entries.filter(({ row }) => {
      if (q) {
        const hit = activeTable.columns.some((col) => {
          const val = row[col.name];
          if (val === null || isBlob(val)) return false;
          const text = isMediaAsset(val) ? val.name : String(val);
          return text.toLowerCase().includes(q);
        });
        if (!hit) return false;
      }
      if (filterCol) {
        const val = row[filterCol];
        const text = val === null || isBlob(val) ? '' : isMediaAsset(val) ? val.name : String(val);
        if (filterOp === 'is_empty') return val === null || text === '';
        if (filterOp === 'is_not_empty') return val !== null && text !== '';
        if (!filterVal) return true;
        if (filterOp === 'eq') return text === filterVal;
        if (filterOp === 'neq') return text !== filterVal;
        if (filterOp === 'contains') return text.toLowerCase().includes(filterVal.toLowerCase());
        if (filterOp === 'starts_with') return text.toLowerCase().startsWith(filterVal.toLowerCase());
        if (filterOp === 'ends_with') return text.toLowerCase().endsWith(filterVal.toLowerCase());
        if (filterOp === 'gt') return Number(text) > Number(filterVal);
        if (filterOp === 'lt') return Number(text) < Number(filterVal);
      }
      return true;
    });

    if (sortCol) {
      entries = [...entries].sort((a, b) => {
        const av = a.row[sortCol];
        const bv = b.row[sortCol];
        if (av === null && bv === null) return 0;
        if (av === null) return 1;
        if (bv === null) return -1;
        const as = isBlob(av) ? av.bytes : isMediaAsset(av) ? av.name : av;
        const bs = isBlob(bv) ? bv.bytes : isMediaAsset(bv) ? bv.name : bv;
        let cmp = 0;
        if (typeof as === 'number' && typeof bs === 'number') {
          cmp = as - bs;
        } else {
          cmp = String(as).localeCompare(String(bs));
        }
        return sortDir === 'DESC' ? -cmp : cmp;
      });
    }
    return entries;
  }, [activeTable, search, filterCol, filterOp, filterVal, sortCol, sortDir]);

  const groupedBuckets = useMemo(() => {
    const col = groupBy || activeTable.columns[0]?.name;
    const map = new Map<string, RowWithIndex[]>();
    filteredRows.forEach((entry) => {
      const val = entry.row[col];
      const key = val === null || val === undefined ? '(NULL / Empty)' : formatCell(val);
      const list = map.get(key) || [];
      list.push(entry);
      map.set(key, list);
    });
    return Array.from(map.entries()).sort((a, b) => b[1].length - a[1].length);
  }, [filteredRows, groupBy, activeTable]);

  const visibleColumns = useMemo<ColumnMeta[]>(() => {
    const saved = visibleColsByTable[activeTable.name];
    if (!saved || saved.length === 0) return activeTable.columns;
    const savedSet = new Set(saved);
    const filtered = activeTable.columns.filter((c) => savedSet.has(c.name));
    return filtered.length > 0 ? filtered : activeTable.columns;
  }, [activeTable, visibleColsByTable]);

  const toggleColumnVisibility = (colName: string) => {
    const currentNames = visibleColumns.map((c) => c.name);
    let nextNames: string[];
    if (currentNames.includes(colName)) {
      if (currentNames.length <= 1) return; // Always keep at least 1 visible column
      nextNames = currentNames.filter((n) => n !== colName);
    } else {
      const nextSet = new Set([...currentNames, colName]);
      nextNames = activeTable.columns.filter((c) => nextSet.has(c.name)).map((c) => c.name);
    }
    const nextMap = { ...visibleColsByTable, [activeTable.name]: nextNames };
    setVisibleColsByTable(nextMap);
    try {
      window.localStorage.setItem(COLS_STORAGE_KEY, JSON.stringify(nextMap));
    } catch {
      // Non-fatal
    }
  };

  const showAllColumns = () => {
    const nextMap = { ...visibleColsByTable };
    delete nextMap[activeTable.name];
    setVisibleColsByTable(nextMap);
    try {
      window.localStorage.setItem(COLS_STORAGE_KEY, JSON.stringify(nextMap));
    } catch {
      // Non-fatal
    }
  };

  const downloadSafeCsv = () => {
    const cols = visibleColumns.map((c) => c.name);
    const quoteCsv = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const lines = [cols.map((c) => quoteCsv(escapeCsvCell(c))).join(',')];
    filteredRows.forEach(({ row }) => {
      lines.push(
        cols
          .map((c) => {
            const v = row[c];
            if (v === null || v === undefined) return '""';
            return quoteCsv(escapeCsvCell(formatCell(v)));
          })
          .join(',')
      );
    });
    const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeTable.name.replace(/[^a-z0-9_-]+/gi, '_').toLowerCase()}_preview.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const persistFormDrafts = (next: Record<string, FormFieldDraft[]>) => {
    setFormDrafts(next);
    setHasLocalEdits(true);
    try {
      window.localStorage.setItem(FORMS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Non-fatal
    }
  };

  const fieldConfigMap = useMemo(() => {
    const m = new Map<string, FormFieldDraft>();
    currentFormFields.forEach((f) => m.set(f.column, f));
    return m;
  }, [currentFormFields]);

  const moveField = (idx: number, delta: number) => {
    const next = [...currentFormFields];
    const target = idx + delta;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    persistFormDrafts({ ...formDrafts, [activeTable.name]: next });
  };

  const updateField = (idx: number, patch: Partial<FormFieldDraft>) => {
    const next = currentFormFields.map((f, i) => (i === idx ? { ...f, ...patch } : f));
    persistFormDrafts({ ...formDrafts, [activeTable.name]: next });
  };

  return (
    <div className="min-h-screen flex bg-[#f6f5f1] text-[#181c23]">
      {/* Sidebar */}
      <aside
        className={`${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        } lg:translate-x-0 fixed lg:static inset-y-0 left-0 z-40 w-[264px] shrink-0 bg-[#1c222d] text-[#d7dce4] flex flex-col px-3 py-4 border-r border-[#131820] transition-transform`}
      >
        <div className="flex items-center justify-between px-2 pb-3.5 mb-3 border-b border-white/10">
          <button
            onClick={() => {
              setPage('overview');
              setSidebarOpen(false);
            }}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <div className="w-7 h-7 rounded bg-[#3d63a8] text-white grid place-items-center text-xs font-bold tracking-wider">
              FB
            </div>
            <div>
              <div className="text-sm font-semibold text-white leading-tight">Fieldbase</div>
              <div className="text-[11px] font-mono text-[#8b95a6]">{snapshot.db_name}</div>
            </div>
          </button>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-[#8b95a6] hover:text-white"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="space-y-4 overflow-y-auto flex-1 pr-1" aria-label="Database navigation">
          <div className="space-y-0.5">
            <div className="px-2 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#8b95a6]">
              Workspace
            </div>
            <SidebarBtn
              active={page === 'overview'}
              onClick={() => {
                setPage('overview');
                setSidebarOpen(false);
              }}
              icon={<Database className="w-3.5 h-3.5" />}
              label="Overview"
            />
            <SidebarBtn
              active={page === 'charts'}
              onClick={() => {
                setPage('charts');
                setSidebarOpen(false);
              }}
              icon={<BarChart3 className="w-3.5 h-3.5" />}
              label="Charts"
              tag={
                savedCharts.filter((c) => c.onDashboard).length > 0
                  ? String(savedCharts.filter((c) => c.onDashboard).length)
                  : 'viz'
              }
            />
            <SidebarBtn
              active={page === 'settings'}
              onClick={() => {
                setPage('settings');
                setSidebarOpen(false);
              }}
              icon={<Settings className="w-3.5 h-3.5" />}
              label="Settings"
              tag="SQL/ops"
            />
          </div>

          <div className="pt-2 border-t border-white/10">
            <div className="px-2 pb-1.5 flex items-center justify-between">
              <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#9ec0ff]">
                My Tables ({customUserTables.length})
              </span>
              {!readOnly && (
                <button
                  onClick={() => {
                    setModalState({ kind: 'createTable' });
                    setSidebarOpen(false);
                  }}
                  className="text-[11px] font-medium text-[#9ec0ff] hover:text-white inline-flex items-center gap-0.5 cursor-pointer"
                  title="Create new table"
                >
                  <Plus className="w-3 h-3" />
                  New
                </button>
              )}
            </div>
            {customUserTables.length === 0 ? (
              <div className="px-2 py-1.5 text-[11px] text-[#8b95a6]">
                No custom tables yet. Click <span className="text-[#c6d6f5] font-medium">+ New</span> to create one.
              </div>
            ) : (
              <div className="space-y-1">
                {groupedCustomTables.map(([groupName, items]) => {
                  const showFolderHeader = Boolean(groupName) || groupedCustomTables.length > 1;
                  const folderKey = groupName || '__ungrouped__';
                  const isCollapsed = Boolean(collapsedFolders[folderKey]);
                  return (
                    <div key={folderKey} className="space-y-0.5">
                      {showFolderHeader && (
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedFolders((prev) => ({ ...prev, [folderKey]: !prev[folderKey] }))
                          }
                          className="w-full px-2 py-1 flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#9aa6ba] hover:text-white cursor-pointer"
                        >
                          {isCollapsed ? (
                            <ChevronRight className="w-3 h-3 shrink-0" />
                          ) : (
                            <ChevronDown className="w-3 h-3 shrink-0" />
                          )}
                          <span className="truncate">{groupName || 'Other'}</span>
                        </button>
                      )}
                      {!isCollapsed &&
                        items.map((t) => {
                          const st = tableStyles[t.name];
                          return (
                            <SidebarBtn
                              key={t.name}
                              active={page === 'table' && selectedTableName === t.name}
                              onClick={() => openTable(t.name)}
                              icon={<Table2 className="w-3.5 h-3.5" />}
                              label={t.name}
                              accentColor={st?.color}
                              tag={t.without_rowid ? 'no-rowid' : t.pk_names.length === 0 ? 'no-pk' : String(t.rows.length)}
                            />
                          );
                        })}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {defaultUserTables.length > 0 && (
            <div className="pt-2 border-t border-white/10">
              <div className="px-2 pb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#8b95a6]">
                Default Tables ({defaultUserTables.length})
              </div>
              <div className="space-y-0.5">
                {defaultUserTables.map((t) => {
                  const st = tableStyles[t.name];
                  return (
                    <SidebarBtn
                      key={t.name}
                      active={page === 'table' && selectedTableName === t.name}
                      onClick={() => openTable(t.name)}
                      icon={<Table2 className="w-3.5 h-3.5" />}
                      label={t.name}
                      accentColor={st?.color}
                      tag="default"
                    />
                  );
                })}
              </div>
            </div>
          )}

          {userViews.length > 0 && (
            <div className="pt-2 border-t border-white/10">
              <div className="px-2 pb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#8b95a6]">
                Views ({userViews.length})
              </div>
              <div className="space-y-0.5">
                {userViews.map((v) => (
                  <SidebarBtn
                    key={v.name}
                    active={page === 'table' && selectedTableName === v.name}
                    onClick={() => openTable(v.name)}
                    icon={<Eye className="w-3.5 h-3.5" />}
                    label={v.name}
                    tag="view"
                  />
                ))}
              </div>
            </div>
          )}

          <div className="pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={() => setSystemMenuOpen((open) => !open)}
              className="w-full px-2 py-1 flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-wider text-[#8b95a6] hover:text-white cursor-pointer"
              aria-expanded={systemMenuOpen}
            >
              <span className="inline-flex items-center gap-1">
                {systemMenuOpen ? (
                  <ChevronDown className="w-3 h-3 shrink-0" />
                ) : (
                  <ChevronRight className="w-3 h-3 shrink-0" />
                )}
                System
              </span>
              <span className="text-[10px] font-mono text-[#6f798c]">admin</span>
            </button>
            {systemMenuOpen && (
              <div className="mt-1 space-y-0.5">
                <SidebarBtn
                  active={page === 'metadata'}
                  onClick={() => {
                    setPage('metadata');
                    setSidebarOpen(false);
                  }}
                  icon={<ShieldCheck className="w-3.5 h-3.5" />}
                  label="App metadata"
                  tag="opt-in"
                />
                <SidebarBtn
                  active={page === 'project'}
                  onClick={() => {
                    setPage('project');
                    setSidebarOpen(false);
                  }}
                  icon={<FileCode2 className="w-3.5 h-3.5" />}
                  label="Python 3.8 Project"
                  tag="tests"
                />
                <div className="px-2 pt-1.5 text-[10px] text-[#6f798c] leading-relaxed">
                  Internal tables (<span className="font-mono">sqlite_*</span>,{' '}
                  <span className="font-mono">__app_*</span>) are isolated from your tables.
                </div>
              </div>
            )}
          </div>
        </nav>

        <div className="pt-3 mt-3 border-t border-white/10 px-2 text-[11px] text-[#8b95a6] space-y-1">
          <div className="font-mono text-[#d7dce4]">Python 3.8.8 · Flask 2.2.5</div>
          <div>Launch: <span className="font-mono text-[#d7dce4]">python main.py sample.sqlite</span></div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-[#e1ded7] px-4 lg:px-6 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 rounded border border-[#e1ded7] hover:bg-[#f0eee8]"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <span className="font-mono text-xs text-[#5b6270] truncate">{snapshot.db_name}</span>
          </div>
          <div className="flex items-center gap-2 text-xs">
            {hasLocalEdits && (
              <button
                onClick={() => setModalState({ kind: 'reset' })}
                className="px-2.5 py-1 rounded border border-[#cbc6bc] hover:bg-[#f0eee8] inline-flex items-center gap-1 cursor-pointer"
                title="Reset browser preview edits back to sample.sqlite"
              >
                <RotateCcw className="w-3 h-3" />
                Reset sample
              </button>
            )}
            <button
              onClick={() => setReadOnly((r) => !r)}
              className={`px-2.5 py-1 rounded border inline-flex items-center gap-1 font-medium cursor-pointer ${
                readOnly
                  ? 'bg-[#e6f4f2] border-[#b7dbd6] text-[#1d6b66]'
                  : 'bg-white border-[#cbc6bc] text-[#181c23] hover:bg-[#f0eee8]'
              }`}
              aria-pressed={readOnly}
            >
              {readOnly ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
              {readOnly ? 'Read-only' : 'Read / Write'}
            </button>
          </div>
        </header>

        <main className="p-4 lg:p-6 max-w-[1400px] w-full">
          {notice && (
            <div
              role="status"
              className="mb-4 px-3.5 py-2.5 rounded-md bg-[#e6f4f2] border border-[#b7dbd6] text-[#1d6b66] text-xs font-medium flex items-center justify-between gap-2"
            >
              <span>{notice}</span>
              <button onClick={() => setNotice(null)} aria-label="Dismiss message" className="cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {readOnly && (
            <div className="mb-4 px-3.5 py-2.5 rounded-md bg-[#e6f4f2] border border-[#b7dbd6] text-[#1d6b66] text-xs">
              <strong>Read-only mode enabled.</strong> Browsing, filtering, sorting, and CSV export remain available. Creating, editing, and deleting records are paused.
            </div>
          )}

          {!readOnly && (
            <div className="mb-4 px-3.5 py-2.5 rounded-md bg-[#faf9f5] border border-[#e1ded7] text-[#5b6270] text-xs flex flex-wrap items-center justify-between gap-2">
              <span>
                Edits in this browser workbench save locally to your browser and mirror the <span className="font-mono text-[#181c23]">fieldbase/records.py</span> validation rules.
                Run <span className="font-mono font-semibold text-[#181c23]">python main.py sample.sqlite</span> to write directly to SQLite.
              </span>
            </div>
          )}

          {page === 'overview' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h1 className="text-xl font-semibold tracking-tight">{snapshot.db_name}</h1>
                  <p className="text-xs text-[#5b6270] mt-0.5">
                    Non-destructive startup · schema untouched until explicit metadata initialization
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {!readOnly && (
                    <button
                      onClick={() => setModalState({ kind: 'createTable' })}
                      className="px-3 py-1.5 rounded-md bg-[#1d6b66] hover:bg-[#165450] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      New Table
                    </button>
                  )}
                  <button
                    onClick={() => setPage('project')}
                    className="px-3 py-1.5 rounded-md bg-[#2c4c86] hover:bg-[#223c6c] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Terminal className="w-3.5 h-3.5" />
                    Setup &amp; Module Map
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <StatCard value={String(userTables.length)} label="User Tables" />
                <StatCard value={String(userViews.length)} label="SQLite Views" />
                <StatCard value="22 Pickers" label="Browser & Media Types" />
                <StatCard value="3.8.8" label="AST Target Verified" />
              </div>

              <section className="bg-white border border-[#e1ded7] rounded-md p-4">
                <h2 className="text-sm font-semibold mb-3">Discovered Tables &amp; Views</h2>
                <div className="overflow-x-auto border border-[#e1ded7] rounded-md">
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr className="bg-[#f0eee8] text-left text-xs text-[#5b6270]">
                        <th className="px-3 py-2 font-semibold border-b border-[#e1ded7]">Object</th>
                        <th className="px-3 py-2 font-semibold border-b border-[#e1ded7]">Kind</th>
                        <th className="px-3 py-2 font-semibold border-b border-[#e1ded7]">Columns</th>
                        <th className="px-3 py-2 font-semibold border-b border-[#e1ded7]">Rows</th>
                        <th className="px-3 py-2 font-semibold border-b border-[#e1ded7]">Row Identity</th>
                        <th className="px-3 py-2 font-semibold border-b border-[#e1ded7]">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleObjects.map((t) => {
                        const isCustom = t.kind === 'table' && !DEFAULT_TABLE_NAMES.has(t.name);
                        return (
                          <tr key={t.name} className="border-b border-[#e1ded7] last:border-b-0 hover:bg-[#faf9f5]">
                            <td className="px-3 py-2 font-mono font-semibold text-xs">
                              <button
                                onClick={() => openTable(t.name)}
                                className="text-[#2c4c86] hover:underline cursor-pointer"
                              >
                                {t.name}
                              </button>
                            </td>
                            <td className="px-3 py-2 text-xs">
                              {t.kind === 'view' ? (
                                <span className="font-mono text-[#5b6270]">view</span>
                              ) : isCustom ? (
                                <span className="px-1.5 py-0.5 rounded bg-[#eef3fb] text-[#2c4c86] font-medium text-[11px]">
                                  My table
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded bg-[#f0eee8] text-[#5b6270] font-medium text-[11px]">
                                  Default
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-xs">{t.columns.length}</td>
                            <td className="px-3 py-2 text-xs font-mono">{t.rows.length}</td>
                          <td className="px-3 py-2 text-xs">
                            {t.pk_names.length > 0 ? (
                              <span className="font-mono">
                                PK: {t.pk_names.join(', ')}
                                {t.without_rowid ? <span className="text-[#5b6270]"> (WITHOUT ROWID)</span> : null}
                              </span>
                            ) : t.kind === 'view' ? (
                              <span className="text-[#5b6270]">Read-only view</span>
                            ) : (
                              <span className="text-[#945d06] font-medium">No PK (implicit rowid)</span>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex gap-1.5">
                              <button
                                onClick={() => openTable(t.name, 'data')}
                                className="px-2 py-1 text-xs rounded border border-[#cbc6bc] hover:bg-[#f0eee8] cursor-pointer"
                              >
                                Browse
                              </button>
                              <button
                                onClick={() => openTable(t.name, 'schema')}
                                className="px-2 py-1 text-xs rounded border border-[#cbc6bc] hover:bg-[#f0eee8] cursor-pointer"
                              >
                                Schema
                              </button>
                            </div>
                          </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              <div className="grid md:grid-cols-2 gap-4">
                <section className="bg-white border border-[#e1ded7] rounded-md p-4">
                  <h2 className="text-sm font-semibold mb-2 inline-flex items-center gap-1.5">
                    <FolderArchive className="w-4 h-4 text-[#2c4c86]" />
                    Attachments &amp; Backup Guidance
                  </h2>
                  <p className="text-xs text-[#5b6270] leading-relaxed">
                    SQLite has no native image, audio, or file column type. Fieldbase stores uploaded files in the sibling directory{' '}
                    <span className="font-mono text-[#181c23]">sample_attachments/</span> and metadata in{' '}
                    <span className="font-mono text-[#181c23]">__app_attachments</span> only after explicit opt-in initialization.
                    Always back up both the database file and its attachments folder together.
                  </p>
                </section>

                <section className="bg-white border border-[#e1ded7] rounded-md p-4">
                  <h2 className="text-sm font-semibold mb-2">CSV Formula-Injection Tester</h2>
                  <input
                    type="text"
                    value={csvTestInput}
                    onChange={(e) => setCsvTestInput(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-[#cbc6bc] rounded mb-2"
                    aria-label="Test CSV cell value"
                  />
                  <div className="text-xs text-[#5b6270]">
                    Exported cell:{' '}
                    <span className="font-mono font-semibold text-[#1d6b66] bg-[#e6f4f2] px-1.5 py-0.5 rounded">
                      {escapeCsvCell(csvTestInput) || '(empty)'}
                    </span>
                  </div>
                </section>
              </div>
            </div>
          )}

          {page === 'table' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h1 className="text-xl font-semibold font-mono inline-flex items-center gap-2">
                    <span
                      className="px-2 py-0.5 rounded"
                      style={
                        tableStyles[activeTable.name]
                          ? {
                              color: tableStyles[activeTable.name].color,
                              backgroundColor: tableStyles[activeTable.name].bgColor,
                            }
                          : undefined
                      }
                    >
                      {activeTable.name}
                    </span>
                    {tableStyles[activeTable.name]?.group && (
                      <span className="text-[11px] font-sans font-medium text-[#5b6270] px-1.5 py-0.5 rounded bg-[#f0eee8]">
                        {tableStyles[activeTable.name].group}
                      </span>
                    )}
                  </h1>
                  <p className="text-xs text-[#5b6270] mt-0.5">
                    {activeTable.kind.toUpperCase()} · {filteredRows.length} matching of {activeTable.rows.length} rows
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {canModifyActive && (
                    <button
                      onClick={() => setModalState({ kind: 'create' })}
                      className="px-3 py-1.5 rounded-md bg-[#2c4c86] hover:bg-[#223c6c] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Record
                    </button>
                  )}
                  {canModifyActive && (
                    <button
                      onClick={() => setImportModalOpen(true)}
                      className="px-3 py-1.5 rounded-md border border-[#cbc6bc] bg-white hover:bg-[#f0eee8] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Import CSV/JSON
                    </button>
                  )}
                  {canModifyActive && (
                    <button
                      onClick={() => setModalState({ kind: 'editTable' })}
                      className="px-3 py-1.5 rounded-md border border-[#cbc6bc] bg-white hover:bg-[#f0eee8] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Edit Table
                    </button>
                  )}
                  <button
                    onClick={handleVisualizeActiveTable}
                    className="px-3 py-1.5 rounded-md border border-[#cbc6bc] bg-white hover:bg-[#f0eee8] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                    Visualize
                  </button>
                  <button
                    onClick={downloadSafeCsv}
                    className="px-3 py-1.5 rounded-md border border-[#cbc6bc] bg-white hover:bg-[#f0eee8] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export Safe CSV
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap border-b border-[#e1ded7] gap-1">
                {(['data', 'schema', 'form', 'automation'] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setActiveTab(tab)}
                    className={`px-3.5 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                      activeTab === tab
                        ? 'border-[#2c4c86] text-[#2c4c86]'
                        : 'border-transparent text-[#5b6270] hover:text-[#181c23]'
                    }`}
                  >
                    {tab === 'data'
                      ? 'Data'
                      : tab === 'schema'
                        ? 'Schema & Relationships'
                        : tab === 'form'
                          ? 'Form Builder'
                          : 'Automation'}
                  </button>
                ))}
              </div>

              {activeTable.warning && (
                <div className="px-3.5 py-2.5 rounded-md bg-[#fdf4e2] border border-[#ecd095] text-[#945d06] text-xs">
                  {activeTable.warning}
                </div>
              )}

              {activeTab === 'data' && (
                <>
                  <div className="bg-white border border-[#e1ded7] rounded-md p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1" role="group" aria-label="View mode">
                        {(
                          [
                            ['table', 'Table', Table2],
                            ['list', 'List', List],
                            ['grid', 'Grid', LayoutGrid],
                            ['grouped', 'Grouped', Layers],
                          ] as const
                        ).map(([mode, label, Icon]) => (
                          <button
                            key={mode}
                            onClick={() => setViewMode(mode)}
                            className={`px-2.5 py-1 rounded text-xs font-medium inline-flex items-center gap-1 border cursor-pointer ${
                              viewMode === mode
                                ? 'bg-[#eaf0fa] border-[#2c4c86] text-[#2c4c86]'
                                : 'bg-white border-[#cbc6bc] hover:bg-[#f0eee8]'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            {label}
                          </button>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="relative">
                          <button
                            type="button"
                            onClick={() => setColPickerOpen((o) => !o)}
                            className={`px-2.5 py-1 rounded text-xs font-medium inline-flex items-center gap-1 border cursor-pointer ${
                              visibleColumns.length < activeTable.columns.length
                                ? 'bg-[#eaf0fa] border-[#2c4c86] text-[#2c4c86]'
                                : 'bg-white border-[#cbc6bc] hover:bg-[#f0eee8]'
                            }`}
                            aria-expanded={colPickerOpen}
                          >
                            <Columns3 className="w-3.5 h-3.5" />
                            Columns ({visibleColumns.length}/{activeTable.columns.length})
                          </button>
                          {colPickerOpen && (
                            <div className="absolute right-0 mt-1.5 z-30 w-60 bg-white border border-[#cbc6bc] rounded-md shadow-lg p-3 space-y-2 text-xs">
                              <div className="flex items-center justify-between border-b border-[#e1ded7] pb-1.5">
                                <span className="font-semibold text-[#181c23]">Visible columns</span>
                                <button
                                  type="button"
                                  onClick={showAllColumns}
                                  className="text-[#2c4c86] hover:underline cursor-pointer"
                                >
                                  Show all
                                </button>
                              </div>
                              <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                                {activeTable.columns.map((c) => {
                                  const checked = visibleColumns.some((vc) => vc.name === c.name);
                                  const isLast = checked && visibleColumns.length <= 1;
                                  return (
                                    <label
                                      key={c.name}
                                      className={`flex items-center gap-2 ${isLast ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        disabled={isLast}
                                        onChange={() => toggleColumnVisibility(c.name)}
                                      />
                                      <span className="font-mono truncate">{c.name}</span>
                                    </label>
                                  );
                                })}
                              </div>
                              <div className="pt-1.5 border-t border-[#e1ded7] flex justify-end">
                                <button
                                  type="button"
                                  onClick={() => setColPickerOpen(false)}
                                  className="px-2.5 py-1 rounded border border-[#cbc6bc] hover:bg-[#f0eee8] cursor-pointer"
                                >
                                  Done
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                        <input
                          type="search"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          placeholder="Search rows..."
                          className="px-2.5 py-1 text-xs border border-[#cbc6bc] rounded w-48"
                          aria-label="Search rows"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#e1ded7] text-xs">
                      <Filter className="w-3.5 h-3.5 text-[#5b6270]" />
                      <select
                        value={filterCol}
                        onChange={(e) => setFilterCol(e.target.value)}
                        className="px-2 py-1 border border-[#cbc6bc] rounded bg-white"
                        aria-label="Filter column"
                      >
                        <option value="">All columns</option>
                        {activeTable.columns.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={filterOp}
                        onChange={(e) => setFilterOp(e.target.value)}
                        className="px-2 py-1 border border-[#cbc6bc] rounded bg-white"
                        aria-label="Filter operator"
                      >
                        <option value="contains">contains</option>
                        <option value="eq">equals</option>
                        <option value="neq">not equal</option>
                        <option value="starts_with">starts with</option>
                        <option value="ends_with">ends with</option>
                        <option value="gt">greater than</option>
                        <option value="lt">less than</option>
                        <option value="is_empty">is empty / NULL</option>
                        <option value="is_not_empty">is not empty</option>
                      </select>
                      {filterOp !== 'is_empty' && filterOp !== 'is_not_empty' && (
                        <input
                          type="text"
                          value={filterVal}
                          onChange={(e) => setFilterVal(e.target.value)}
                          placeholder="Filter value..."
                          className="px-2 py-1 border border-[#cbc6bc] rounded w-36"
                        />
                      )}

                      <span className="ml-2 inline-flex items-center gap-1 text-[#5b6270]">
                        <ArrowUpDown className="w-3.5 h-3.5" />
                      </span>
                      <select
                        value={sortCol}
                        onChange={(e) => setSortCol(e.target.value)}
                        className="px-2 py-1 border border-[#cbc6bc] rounded bg-white"
                        aria-label="Sort column"
                      >
                        <option value="">Default order</option>
                        {activeTable.columns.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      {sortCol && (
                        <button
                          onClick={() => setSortDir((d) => (d === 'ASC' ? 'DESC' : 'ASC'))}
                          className="px-2 py-1 border border-[#cbc6bc] rounded bg-white hover:bg-[#f0eee8] font-mono cursor-pointer"
                        >
                          {sortDir}
                        </button>
                      )}

                      {viewMode === 'grouped' && (
                        <select
                          value={groupBy}
                          onChange={(e) => setGroupBy(e.target.value)}
                          className="px-2 py-1 border border-[#cbc6bc] rounded bg-white ml-auto"
                          aria-label="Group by column"
                        >
                          {activeTable.columns.map((c) => (
                            <option key={c.name} value={c.name}>
                              Group: {c.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>

                  {filteredRows.length === 0 ? (
                    <div className="bg-white border border-dashed border-[#cbc6bc] rounded-md py-10 px-4 text-center text-xs text-[#5b6270] space-y-2">
                      <p className="font-medium text-[#181c23]">No matching records.</p>
                      {canModifyActive && (
                        <button
                          onClick={() => setModalState({ kind: 'create' })}
                          className="px-3 py-1.5 rounded bg-[#2c4c86] hover:bg-[#223c6c] text-white font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add Record
                        </button>
                      )}
                    </div>
                  ) : viewMode === 'table' ? (
                    <div className="bg-white border border-[#e1ded7] rounded-md overflow-x-auto">
                      <table className="w-full text-xs border-collapse">
                        <thead>
                          <tr className="bg-[#f0eee8] text-left text-[#5b6270]">
                            {visibleColumns.map((c) => (
                              <th key={c.name} className="px-3 py-2 font-semibold border-b border-[#e1ded7] whitespace-nowrap">
                                <span className="font-mono">{c.name}</span>
                              </th>
                            ))}
                            {canModifyActive && (
                              <th className="px-3 py-2 font-semibold border-b border-[#e1ded7] whitespace-nowrap">
                                Actions
                              </th>
                            )}
                          </tr>
                        </thead>
                        <tbody>
                          {filteredRows.map(({ row, originalIndex }) => (
                            <tr key={originalIndex} className="border-b border-[#e1ded7] last:border-b-0 hover:bg-[#faf9f5]">
                              {visibleColumns.map((c) => {
                                const val = row[c.name];
                                return (
                                  <td key={c.name} className="px-3 py-2 align-top max-w-[260px]">
                                    {renderRichCell(val, c, row, fieldConfigMap.get(c.name), setMediaPreviewAsset)}
                                  </td>
                                );
                              })}
                              {canModifyActive && (
                                <td className="px-3 py-2 whitespace-nowrap">
                                  <div className="flex gap-1.5">
                                    <button
                                      onClick={() => setModalState({ kind: 'edit', rowIndex: originalIndex })}
                                      className="px-2 py-1 rounded border border-[#cbc6bc] bg-white hover:bg-[#f0eee8] inline-flex items-center gap-1 cursor-pointer"
                                      aria-label="Edit record"
                                    >
                                      <Pencil className="w-3 h-3" />
                                      Edit
                                    </button>
                                    <button
                                      onClick={() => setModalState({ kind: 'delete', rowIndex: originalIndex })}
                                      className="px-2 py-1 rounded border border-[#d6a4a4] bg-white hover:bg-[#fbeaea] text-[#9e2f2f] inline-flex items-center gap-1 cursor-pointer"
                                      aria-label="Delete record"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      Delete
                                    </button>
                                  </div>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : viewMode === 'list' ? (
                    <div className="space-y-2">
                      {filteredRows.map(({ row, originalIndex }) => {
                        const titleCol = visibleColumns[0]?.name || activeTable.columns[0].name;
                        return (
                          <div
                            key={originalIndex}
                            className="bg-white border border-[#e1ded7] rounded-md px-4 py-3 flex flex-wrap items-start justify-between gap-3"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold text-sm">{formatCell(row[titleCol])}</div>
                              <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1 text-xs text-[#5b6270]">
                                {visibleColumns.map((c) =>
                                  c.name === titleCol ? null : (
                                    <span key={c.name} className="inline-flex items-center gap-1">
                                      <strong className="font-mono text-[#181c23]">{c.name}:</strong>{' '}
                                      {renderRichCell(row[c.name], c, row, fieldConfigMap.get(c.name), setMediaPreviewAsset)}
                                    </span>
                                  )
                                )}
                              </div>
                            </div>
                            {canModifyActive && (
                              <div className="flex gap-1.5 text-xs">
                                <button
                                  onClick={() => setModalState({ kind: 'edit', rowIndex: originalIndex })}
                                  className="px-2 py-1 rounded border border-[#cbc6bc] bg-white hover:bg-[#f0eee8] inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                  Edit
                                </button>
                                <button
                                  onClick={() => setModalState({ kind: 'delete', rowIndex: originalIndex })}
                                  className="px-2 py-1 rounded border border-[#d6a4a4] bg-white hover:bg-[#fbeaea] text-[#9e2f2f] inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  Delete
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : viewMode === 'grid' ? (
                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {filteredRows.map(({ row, originalIndex }) => {
                        const titleCol = visibleColumns[0]?.name || activeTable.columns[0].name;
                        return (
                          <article key={originalIndex} className="bg-white border border-[#e1ded7] rounded-md p-3.5 flex flex-col gap-2">
                            <h3 className="font-semibold text-sm">{formatCell(row[titleCol])}</h3>
                            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                              {visibleColumns.map((c) =>
                                c.name === titleCol ? null : (
                                  <React.Fragment key={c.name}>
                                    <dt className="font-mono text-[#5b6270]">{c.name}</dt>
                                    <dd className="min-w-0 break-words">
                                      {renderRichCell(row[c.name], c, row, fieldConfigMap.get(c.name), setMediaPreviewAsset)}
                                    </dd>
                                  </React.Fragment>
                                )
                              )}
                            </dl>
                            {canModifyActive && (
                              <div className="flex gap-1.5 text-xs mt-auto pt-2 border-t border-[#e1ded7]">
                                <button
                                  onClick={() => setModalState({ kind: 'edit', rowIndex: originalIndex })}
                                  className="px-2 py-1 rounded border border-[#cbc6bc] bg-white hover:bg-[#f0eee8] inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                  Edit
                                </button>
                                <button
                                  onClick={() => setModalState({ kind: 'delete', rowIndex: originalIndex })}
                                  className="px-2 py-1 rounded border border-[#d6a4a4] bg-white hover:bg-[#fbeaea] text-[#9e2f2f] inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  Delete
                                </button>
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {groupedBuckets.map(([label, items]) => {
                        const isCollapsed = !!collapsedGroups[label];
                        return (
                          <div key={label} className="bg-white border border-[#e1ded7] rounded-md overflow-hidden">
                            <button
                              onClick={() =>
                                setCollapsedGroups((prev) => ({ ...prev, [label]: !prev[label] }))
                              }
                              className="w-full px-4 py-2.5 bg-[#f0eee8] flex items-center justify-between text-xs font-semibold cursor-pointer"
                            >
                              <span className="inline-flex items-center gap-2 font-mono">
                                {isCollapsed ? (
                                  <ChevronRight className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                                {label}
                              </span>
                              <span className="font-mono text-[#5b6270]">
                                {items.length} record{items.length === 1 ? '' : 's'}
                              </span>
                            </button>
                            {!isCollapsed && (
                              <div className="overflow-x-auto">
                                <table className="w-full text-xs border-collapse">
                                  <tbody>
                                    {items.map(({ row, originalIndex }) => (
                                      <tr key={originalIndex} className="border-t border-[#e1ded7]">
                                        {visibleColumns.map((c) => (
                                          <td key={c.name} className="px-3 py-2 align-top max-w-[240px]">
                                            {renderRichCell(row[c.name], c, row, fieldConfigMap.get(c.name), setMediaPreviewAsset)}
                                          </td>
                                        ))}
                                        {canModifyActive && (
                                          <td className="px-3 py-2 whitespace-nowrap text-right">
                                            <div className="inline-flex gap-1.5">
                                              <button
                                                onClick={() => setModalState({ kind: 'edit', rowIndex: originalIndex })}
                                                className="px-2 py-1 rounded border border-[#cbc6bc] bg-white hover:bg-[#f0eee8] cursor-pointer"
                                              >
                                                Edit
                                              </button>
                                              <button
                                                onClick={() => setModalState({ kind: 'delete', rowIndex: originalIndex })}
                                                className="px-2 py-1 rounded border border-[#d6a4a4] bg-white hover:bg-[#fbeaea] text-[#9e2f2f] cursor-pointer"
                                              >
                                                Delete
                                              </button>
                                            </div>
                                          </td>
                                        )}
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}

              {activeTab === 'schema' && (
                <div className="space-y-4">
                  <div className="bg-white border border-[#e1ded7] rounded-md p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <h2 className="text-sm font-semibold">Columns</h2>
                      {canModifyActive && (
                        <div className="flex flex-wrap gap-2">
                          <button
                            onClick={() => setModalState({ kind: 'editTable' })}
                            className="px-2.5 py-1 rounded border border-[#cbc6bc] bg-white hover:bg-[#f0eee8] text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Edit Table &amp; Columns
                          </button>
                          <button
                            onClick={() => setModalState({ kind: 'deleteTable' })}
                            className="px-2.5 py-1 rounded border border-[#d6a4a4] bg-white hover:bg-[#fbeaea] text-[#9e2f2f] text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete Table
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="overflow-x-auto border border-[#e1ded7] rounded-md">
                      <table className="w-full text-xs border-collapse">
                        <thead>
                          <tr className="bg-[#f0eee8] text-left text-[#5b6270]">
                            <th className="px-3 py-2 border-b border-[#e1ded7]">Name</th>
                            <th className="px-3 py-2 border-b border-[#e1ded7]">Declared Type</th>
                            <th className="px-3 py-2 border-b border-[#e1ded7]">Affinity Hint</th>
                            <th className="px-3 py-2 border-b border-[#e1ded7]">Nullable</th>
                            <th className="px-3 py-2 border-b border-[#e1ded7]">Default</th>
                            <th className="px-3 py-2 border-b border-[#e1ded7]">PK</th>
                          </tr>
                        </thead>
                        <tbody>
                          {activeTable.columns.map((c) => (
                            <tr key={c.cid} className="border-b border-[#e1ded7] last:border-b-0">
                              <td className="px-3 py-2 font-mono font-semibold">{c.name}</td>
                              <td className="px-3 py-2 font-mono">{c.declared_type}</td>
                              <td className="px-3 py-2 font-mono text-[#5b6270]">{c.affinity}</td>
                              <td className="px-3 py-2">{c.notnull ? 'NO' : 'YES'}</td>
                              <td className="px-3 py-2 font-mono">{c.default_value ?? '—'}</td>
                              <td className="px-3 py-2 font-mono">{c.pk_position > 0 ? `#${c.pk_position}` : '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                  <RelationshipsPanel
                    activeTable={activeTable}
                    allTables={tables}
                    canModify={canModifyActive}
                    onAddOneToMany={handleAddOneToMany}
                    onCreateManyToMany={handleCreateManyToMany}
                    onRemoveFk={handleRemoveFk}
                  />
                  <div className="bg-white border border-[#e1ded7] rounded-md p-4">
                    <h2 className="text-sm font-semibold mb-2">Definition SQL</h2>
                    <pre className="bg-[#f4f2ec] border border-[#e1ded7] rounded p-3 text-xs font-mono overflow-x-auto whitespace-pre-wrap">
                      {activeTable.sql}
                    </pre>
                  </div>
                </div>
              )}

              {activeTab === 'form' && (
                <div className="space-y-4">
                <div className="grid lg:grid-cols-[1.35fr_1fr] gap-4">
                  <div className="bg-white border border-[#e1ded7] rounded-md p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-sm font-semibold">Interactive Form Layout</h2>
                      {canModifyActive && (
                        <button
                          onClick={() => setModalState({ kind: 'create' })}
                          className="px-2.5 py-1 rounded bg-[#2c4c86] hover:bg-[#223c6c] text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Test in Add Form
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-[#5b6270]">
                      Reorder fields, edit labels/sections, and choose SQLite-aware editors. Changes apply immediately to the Add/Edit Record modal.
                    </p>
                    <div className="space-y-2">
                      {currentFormFields.map((f, idx) => (
                        <div
                          key={f.column}
                          className="border border-[#e1ded7] rounded p-2.5 bg-[#fcfbf9] text-xs"
                        >
                          <div className="grid sm:grid-cols-[1fr_1fr_150px_auto] gap-2 items-center">
                            <div>
                              <div className="font-mono font-semibold">{f.column}</div>
                              <input
                                type="text"
                                value={f.label}
                                onChange={(e) => updateField(idx, { label: e.target.value })}
                                className="mt-1 w-full px-2 py-1 border border-[#cbc6bc] rounded bg-white"
                              />
                            </div>
                            <div>
                              <input
                                type="text"
                                value={f.section}
                                onChange={(e) => updateField(idx, { section: e.target.value })}
                                placeholder="Section"
                                className="w-full px-2 py-1 border border-[#cbc6bc] rounded bg-white"
                              />
                              <div className="flex gap-3 mt-1 text-[11px]">
                                <label className="inline-flex items-center gap-1">
                                  <input
                                    type="checkbox"
                                    checked={f.required}
                                    onChange={(e) => updateField(idx, { required: e.target.checked })}
                                  />
                                  Req
                                </label>
                                <label className="inline-flex items-center gap-1">
                                  <input
                                    type="checkbox"
                                    checked={f.readonly}
                                    onChange={(e) => updateField(idx, { readonly: e.target.checked })}
                                  />
                                  Read-only
                                </label>
                              </div>
                            </div>
                            <select
                              value={f.editor}
                              onChange={(e) => updateField(idx, { editor: e.target.value })}
                              className="px-2 py-1 border border-[#cbc6bc] rounded bg-white"
                            >
                              <option value="text">text</option>
                              <option value="textarea">textarea (multiline)</option>
                              <option value="integer">number (integer)</option>
                              <option value="real">number (decimal)</option>
                              <option value="range">range slider (min/max/step)</option>
                              <option value="duration">duration (H:M:S)</option>
                              <option value="rating">rating (stars)</option>
                              <option value="checkbox">checkbox / yes–no</option>
                              <option value="select">single choice selector (dropdown / radio)</option>
                              <option value="multiselect">multi choice / tags</option>
                              <option value="date">date (ISO)</option>
                              <option value="time">time (ISO)</option>
                              <option value="datetime">date &amp; time</option>
                              <option value="month">month</option>
                              <option value="week">week</option>
                              <option value="color">color (#hex)</option>
                              <option value="email">email</option>
                              <option value="url">url (http/https)</option>
                              <option value="tel">phone (tel)</option>
                              <option value="address">address</option>
                              <option value="contact">contact</option>
                              <option value="location">location (lat/lng)</option>
                              <option value="json">json data</option>
                              <option value="file">file attachment</option>
                              <option value="camera">image / camera</option>
                              <option value="audio">audio recorder</option>
                              <option value="video">video recorder</option>
                              <option value="signature">signature canvas</option>
                              <option value="foreign_key">related record (FK)</option>
                              <option value="formula">formula (calculated)</option>
                              <option value="blob">blob (read-only)</option>
                              <option value="readonly">readonly</option>
                            </select>
                            <div className="flex gap-1">
                              <button
                                onClick={() => moveField(idx, -1)}
                                className="p-1 rounded border border-[#cbc6bc] bg-white hover:bg-[#f0eee8] cursor-pointer"
                                aria-label="Move up"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => moveField(idx, 1)}
                                className="p-1 rounded border border-[#cbc6bc] bg-white hover:bg-[#f0eee8] cursor-pointer"
                                aria-label="Move down"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <FieldOptionsPanel
                            field={f}
                            onChange={(nextOptions) => updateField(idx, { options: nextOptions })}
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-white border border-[#e1ded7] rounded-md p-4">
                    <h2 className="text-sm font-semibold mb-2">Versioned JSON Config Output</h2>
                    <pre className="bg-[#f4f2ec] border border-[#e1ded7] rounded p-3 text-[11px] font-mono overflow-x-auto max-h-[520px]">
                      {JSON.stringify(
                        {
                          version: 1,
                          target_table: activeTable.name,
                          fields: currentFormFields.map((f, i) => ({ ...f, order: i + 1 })),
                        },
                        null,
                        2
                      )}
                    </pre>
                  </div>
                </div>
                <FormTemplateEditor
                  table={activeTable}
                  template={formTemplates[activeTable.name] || { html: '', css: '', published: false }}
                  onChange={handleChangeFormTemplate}
                />
                </div>
              )}

              {activeTab === 'automation' && (
                <AutomationPanel
                  table={activeTable}
                  rules={automationRules.filter((r) => r.targetTable === activeTable.name)}
                  logs={automationLogs}
                  canModify={canModifyActive}
                  onSaveRule={handleSaveAutomationRule}
                  onToggleRule={handleToggleAutomationRule}
                  onRollbackRule={handleRollbackAutomationRule}
                  onDeleteRule={handleDeleteAutomationRule}
                />
              )}
            </div>
          )}

          {page === 'charts' && (
            <ChartsView
              tables={visibleObjects}
              savedCharts={savedCharts}
              initialPreset={chartPreset}
              readOnly={readOnly}
              onSaveChart={handleSaveChart}
              onToggleDashboard={handleToggleDashboardChart}
              onDeleteChart={handleDeleteChart}
              onLogActivity={handleLogActivity}
            />
          )}

          {page === 'settings' && (
            <SettingsView
              tables={visibleObjects}
              tableStyles={tableStyles}
              onUpdateTableStyle={handleUpdateTableStyle}
              backups={backups}
              onCreateBackup={handleCreateBackup}
              onVerifyBackup={handleVerifyBackup}
              onRestoreBackup={handleRestoreBackup}
              activityLog={activityLog}
              onLogActivity={handleLogActivity}
              readOnly={readOnly}
            />
          )}

          {page === 'metadata' && (
            <div className="space-y-4">
              <div>
                <h1 className="text-xl font-semibold">Explicit Metadata Initialization</h1>
                <p className="text-xs text-[#5b6270] mt-0.5">
                  Exact DDL executed inside a single transaction only after user confirmation. Collisions are detected and never overwritten.
                </p>
              </div>
              {METADATA_DDL.map((item) => (
                <section key={item.table_name} className="bg-white border border-[#e1ded7] rounded-md p-4">
                  <div className="font-mono font-semibold text-sm mb-2">{item.table_name}</div>
                  <pre className="bg-[#f4f2ec] border border-[#e1ded7] rounded p-3 text-xs font-mono overflow-x-auto">
                    {item.sql}
                  </pre>
                </section>
              ))}
            </div>
          )}

          {page === 'project' && (
            <div className="space-y-4">
              <div>
                <h1 className="text-xl font-semibold">Python 3.8.8 Project &amp; Feature Checklist</h1>
                <p className="text-xs text-[#5b6270] mt-0.5">
                  All files are created at the workspace root and verified with Python 3.8 AST parsing and unittest.
                </p>
              </div>

              <section className="bg-white border border-[#e1ded7] rounded-md p-4">
                <h2 className="text-sm font-semibold mb-2">Launch Instructions</h2>
                <pre className="bg-[#f4f2ec] border border-[#e1ded7] rounded p-3 text-xs font-mono overflow-x-auto">{`python3.8 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python main.py sample.sqlite --read-only   # safe read-only start
python main.py sample.sqlite               # full local workbench on http://127.0.0.1:5000
python3 -m unittest discover -s tests -v   # run automated tests`}</pre>
              </section>

              <section className="bg-white border border-[#e1ded7] rounded-md p-4">
                <h2 className="text-sm font-semibold mb-3">Feature Checklist</h2>
                <div className="space-y-2">
                  {FEATURE_CHECKLIST.map((item) => (
                    <div key={item.label} className="flex items-start gap-2.5 text-xs">
                      {item.status === 'Implemented' ? (
                        <CheckCircle2 className="w-4 h-4 text-[#1d6b66] shrink-0 mt-0.5" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-[#945d06] shrink-0 mt-0.5" />
                      )}
                      <div>
                        <span className="font-semibold">{item.status}:</span>{' '}
                        <span className="text-[#5b6270]">{item.label}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="bg-white border border-[#e1ded7] rounded-md p-4">
                <h2 className="text-sm font-semibold mb-3">Module Organization</h2>
                <div className="overflow-x-auto border border-[#e1ded7] rounded-md">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-[#f0eee8] text-left text-[#5b6270]">
                        <th className="px-3 py-2 border-b border-[#e1ded7]">File / Module</th>
                        <th className="px-3 py-2 border-b border-[#e1ded7]">Responsibility</th>
                      </tr>
                    </thead>
                    <tbody>
                      {PROJECT_MODULES.map((m) => (
                        <tr key={m.path} className="border-b border-[#e1ded7] last:border-b-0">
                          <td className="px-3 py-2 font-mono font-semibold whitespace-nowrap">{m.path}</td>
                          <td className="px-3 py-2 text-[#5b6270]">{m.role}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}
        </main>
      </div>

      {/* Modals */}
      {modalState && (modalState.kind === 'create' || modalState.kind === 'edit') && (
        <RecordFormModal
          mode={modalState.kind}
          table={activeTable}
          allTables={tables}
          fields={currentFormFields}
          initialRecord={
            modalState.kind === 'edit' && modalState.rowIndex !== undefined
              ? (rowsByTable[activeTable.name] || [])[modalState.rowIndex]
              : undefined
          }
          existingRows={rowsByTable[activeTable.name] || []}
          editingIndex={modalState.rowIndex}
          onSave={handleSaveRecord}
          onClose={() => setModalState(null)}
        />
      )}

      {modalState && modalState.kind === 'delete' && modalState.rowIndex !== undefined && (
        <DeleteConfirmModal
          tableName={activeTable.name}
          summary={summarizeRecord(
            activeTable,
            (rowsByTable[activeTable.name] || [])[modalState.rowIndex] || {}
          )}
          onConfirm={handleConfirmDelete}
          onCancel={() => setModalState(null)}
        />
      )}

      {modalState && modalState.kind === 'createTable' && (
        <TableManagerModal
          mode="create"
          existingNames={tables.map((t) => t.name)}
          onSave={handleSaveTable}
          onClose={() => setModalState(null)}
        />
      )}

      {modalState && modalState.kind === 'editTable' && (
        <TableManagerModal
          mode="edit"
          initialTable={activeTable}
          initialFormFields={currentFormFields}
          existingNames={tables.map((t) => t.name)}
          onSave={handleSaveTable}
          onClose={() => setModalState(null)}
        />
      )}

      {modalState && modalState.kind === 'deleteTable' && (
        <DeleteConfirmModal
          tableName={activeTable.name}
          summary={activeTable.name}
          title={`Delete table "${activeTable.name}"?`}
          description={`This removes the table definition and all ${activeTable.rows.length} row(s) from the browser dataset. This action cannot be undone unless you reset sample data.`}
          confirmLabel="Delete Table"
          onConfirm={handleConfirmDeleteTable}
          onCancel={() => setModalState(null)}
        />
      )}

      {modalState && modalState.kind === 'reset' && (
        <DeleteConfirmModal
          tableName="sample.sqlite (local edits)"
          summary="all local browser edits and restore the original sample.sqlite snapshot"
          title="Reset local browser edits?"
          description="This clears custom tables, schema edits, and row changes saved in your browser and restores the original sample.sqlite snapshot."
          confirmLabel="Reset Sample Data"
          onConfirm={handleResetData}
          onCancel={() => setModalState(null)}
        />
      )}

      {importModalOpen && (
        <ImportModal
          table={activeTable}
          onImport={handleImportRows}
          onClose={() => setImportModalOpen(false)}
        />
      )}

      {mediaPreviewAsset && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${mediaPreviewAsset.name}`}
          onClick={() => setMediaPreviewAsset(null)}
        >
          <div
            className="bg-white rounded-md border border-[#cbc6bc] shadow-xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[#e1ded7] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold truncate">{mediaPreviewAsset.name}</h3>
                <p className="text-[11px] font-mono text-[#5b6270]">
                  {mediaPreviewAsset.mime} · {formatBytes(mediaPreviewAsset.size)}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {mediaPreviewAsset.dataUrl && (
                  <a
                    href={mediaPreviewAsset.dataUrl}
                    download={mediaPreviewAsset.name}
                    className="px-2.5 py-1 rounded border border-[#cbc6bc] hover:bg-[#f0eee8] text-xs font-medium inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setMediaPreviewAsset(null)}
                  className="p-1 rounded hover:bg-[#f0eee8] cursor-pointer"
                  aria-label="Close preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 overflow-auto flex items-center justify-center bg-[#faf9f5] min-h-[160px]">
              {mediaPreviewAsset.dataUrl ? (
                /^image\/(png|jpeg|gif|webp)$/i.test(mediaPreviewAsset.mime.split(';')[0].trim()) ? (
                  <img
                    src={mediaPreviewAsset.dataUrl}
                    alt={mediaPreviewAsset.name}
                    className="max-w-full max-h-[68vh] rounded border border-[#e1ded7] object-contain"
                  />
                ) : /^audio\//i.test(mediaPreviewAsset.mime) ? (
                  <audio controls src={mediaPreviewAsset.dataUrl} className="w-full max-w-md" />
                ) : /^video\//i.test(mediaPreviewAsset.mime) ? (
                  <video controls src={mediaPreviewAsset.dataUrl} className="max-w-full max-h-[68vh] rounded border border-[#e1ded7]" />
                ) : (
                  <div className="text-center text-xs text-[#5b6270] space-y-2">
                    <p>Preview isn&apos;t available for this file type ({mediaPreviewAsset.mime}).</p>
                    <a
                      href={mediaPreviewAsset.dataUrl}
                      download={mediaPreviewAsset.name}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#2c4c86] text-white font-medium"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download File
                    </a>
                  </div>
                )
              ) : (
                <p className="text-xs text-[#5b6270] text-center">
                  Only metadata was stored locally because this file exceeded the browser inline preview limit.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SidebarBtn({
  active,
  onClick,
  icon,
  label,
  tag,
  accentColor,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  tag?: string;
  accentColor?: string;
}) {
  return (
    <button
      onClick={onClick}
      title={label}
      className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded text-xs transition-colors cursor-pointer ${
        active ? 'bg-[#2c3547] text-white font-medium' : 'text-[#d7dce4] hover:bg-white/5'
      }`}
    >
      <span className="flex items-center gap-2 min-w-0">
        {accentColor ? (
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/25"
            style={{ backgroundColor: accentColor }}
            aria-hidden="true"
          />
        ) : (
          <span className="shrink-0 opacity-80">{icon}</span>
        )}
        <span className="truncate">{label}</span>
      </span>
      {tag && <span className="font-mono text-[10px] text-[#8b95a6] shrink-0">{tag}</span>}
    </button>
  );
}

function StatCard({ value, label }: { value: string; label: string }) {
  return (
    <div className="bg-white border border-[#e1ded7] rounded-md px-3.5 py-3">
      <div className="text-xl font-semibold tabular-nums">{value}</div>
      <div className="text-xs text-[#5b6270]">{label}</div>
    </div>
  );
}
