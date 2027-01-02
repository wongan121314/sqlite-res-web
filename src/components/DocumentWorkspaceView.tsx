/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  CheckSquare,
  ChevronDown,
  Code,
  Download,
  FilePlus2,
  FileText,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  Image as ImageIcon,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Palette,
  Printer,
  Quote,
  Redo2,
  Save,
  Search,
  Strikethrough,
  Table2,
  Underline,
  Undo2,
  X,
} from 'lucide-react';
import {
  SavedDocument,
  StudioMentionSuggestion,
  dispatchOpenStudioItem,
  escapeHtmlBasic,
  extractActiveMentionQuery,
  getStudioMentionSuggestions,
  htmlToPlainText,
  loadSavedDocs,
  studioUid,
  upsertSavedDoc,
} from '../utils/studioStorage';

export interface DocumentWorkspaceViewProps {
  initialDoc?: SavedDocument | null;
  charts?: Array<{ id: string; title?: string; name?: string; libraryId?: string }>;
  onSaved?: (doc: SavedDocument) => void;
  onNotify?: (message: string) => void;
  onClose?: () => void;
}

type DocMenuKey = 'file' | 'edit' | 'view' | 'insert' | 'format' | 'tools';
type PageWidthMode = 'standard' | 'wide' | 'full';

interface MenuItemDef {
  label: string;
  shortcut?: string;
  action: () => void;
  dividerBefore?: boolean;
  checked?: boolean;
  danger?: boolean;
}

const DEFAULT_HTML =
  '<h1>Untitled Document</h1><p>Start writing here, or type <strong>@excel</strong>, <strong>@doc</strong>, or <strong>@chart</strong> to reference workspace items.</p>';

const TEXT_COLORS = [
  '#0f172a', '#475469', '#64748b', '#dc2626', '#ea580c',
  '#ca8a04', '#16a34a', '#0284c7', '#1d5ce0', '#7c3aed',
  '#db2777', '#ffffff',
];

const HIGHLIGHT_COLORS = [
  { label: 'None', value: 'transparent' },
  { label: 'Yellow', value: '#fef08a' },
  { label: 'Green', value: '#bbf7d0' },
  { label: 'Blue', value: '#bfdbfe' },
  { label: 'Purple', value: '#e9d5ff' },
  { label: 'Pink', value: '#fbcfe8' },
  { label: 'Orange', value: '#fed7aa' },
  { label: 'Gray', value: '#e2e8f0' },
];

const PAGE_COLORS = [
  { id: 'white', label: 'White', light: '#ffffff', dark: '#131926' },
  { id: 'paper', label: 'Warm Paper', light: '#fdf8ee', dark: '#1d1a14' },
  { id: 'blue', label: 'Soft Blue', light: '#f0f7ff', dark: '#111b2a' },
  { id: 'mint', label: 'Soft Mint', light: '#f0fdf7', dark: '#10211b' },
  { id: 'rose', label: 'Soft Rose', light: '#fff1f5', dark: '#23141a' },
];

const FONT_FAMILIES = [
  { label: 'Default', value: 'inherit' },
  { label: 'Sans (Inter)', value: 'system-ui, -apple-system, BlinkMacSystemFont, sans-serif' },
  { label: 'Serif', value: 'Georgia, Cambria, "Times New Roman", serif' },
  { label: 'Mono', value: '"JetBrains Mono", ui-monospace, Menlo, monospace' },
  { label: 'Arial', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Verdana', value: 'Verdana, Geneva, sans-serif' },
  { label: 'Trebuchet', value: '"Trebuchet MS", sans-serif' },
];

const FONT_SIZES = ['12px', '14px', '15px', '16px', '18px', '22px', '28px', '36px'];
const LINE_SPACINGS = ['1.2', '1.5', '1.75', '2.0'];
const ZOOM_LEVELS = [90, 100, 115, 125, 150];

function sanitizeDocumentHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[\s\S]*?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/href\s*=\s*(["'])\s*javascript:[\s\S]*?\1/gi, 'href="#"');
}

function htmlToMarkdown(html: string): string {
  const div = document.createElement('div');
  div.innerHTML = sanitizeDocumentHtml(html);

  const walk = (node: Node, listDepth = 0): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent || '';
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const children = (d = listDepth) =>
      Array.from(el.childNodes)
        .map((c) => walk(c, d))
        .join('');

    if (tag === 'h1') return `# ${children().trim()}\n\n`;
    if (tag === 'h2') return `## ${children().trim()}\n\n`;
    if (tag === 'h3') return `### ${children().trim()}\n\n`;
    if (tag === 'p' || tag === 'div') {
      const inner = children().trim();
      return inner ? `${inner}\n\n` : '\n';
    }
    if (tag === 'br') return '\n';
    if (tag === 'strong' || tag === 'b') return `**${children()}**`;
    if (tag === 'em' || tag === 'i') return `*${children()}*`;
    if (tag === 's' || tag === 'strike' || tag === 'del') return `~~${children()}~~`;
    if (tag === 'code') return el.parentElement?.tagName.toLowerCase() === 'pre' ? children() : `\`${children()}\``;
    if (tag === 'pre') return `\`\`\`\n${children().trim()}\n\`\`\`\n\n`;
    if (tag === 'blockquote') {
      return (
        children()
          .trim()
          .split('\n')
          .map((l) => `> ${l}`)
          .join('\n') + '\n\n'
      );
    }
    if (tag === 'hr') return `---\n\n`;
    if (tag === 'a') return `[${children()}](${el.getAttribute('href') || '#'})`;
    if (tag === 'ul') {
      return (
        Array.from(el.children)
          .filter((c) => c.tagName.toLowerCase() === 'li')
          .map((li) => `${'  '.repeat(listDepth)}- ${walk(li, listDepth + 1).trim()}`)
          .join('\n') + (listDepth === 0 ? '\n\n' : '')
      );
    }
    if (tag === 'ol') {
      return (
        Array.from(el.children)
          .filter((c) => c.tagName.toLowerCase() === 'li')
          .map((li, i) => `${'  '.repeat(listDepth)}${i + 1}. ${walk(li, listDepth + 1).trim()}`)
          .join('\n') + (listDepth === 0 ? '\n\n' : '')
      );
    }
    return children();
  };

  return walk(div).replace(/\n{3,}/g, '\n\n').trim();
}

function getClosestListItem(node: Node | null, boundary: HTMLElement | null): HTMLLIElement | null {
  let cur: Node | null = node;
  while (cur && cur !== boundary) {
    if (cur.nodeType === Node.ELEMENT_NODE && (cur as HTMLElement).tagName.toLowerCase() === 'li') {
      return cur as HTMLLIElement;
    }
    cur = cur.parentNode;
  }
  return null;
}

/** Keeps nested ordered/unordered list markers hierarchically styled (1. -> a. -> i. / disc -> circle -> square). */
function normalizeNestedListStyles(root: HTMLElement | null) {
  if (!root) return;
  const ols = root.querySelectorAll('ol');
  const olStyles = ['decimal', 'lower-alpha', 'lower-roman'];
  ols.forEach((ol) => {
    let depth = 0;
    let p: HTMLElement | null = ol.parentElement;
    while (p && p !== root) {
      if (p.tagName.toLowerCase() === 'ol' || p.tagName.toLowerCase() === 'ul') depth += 1;
      p = p.parentElement;
    }
    ol.style.listStyleType = olStyles[depth % olStyles.length];
    ol.style.paddingLeft = '1.5rem';
    ol.style.marginTop = depth > 0 ? '0.2rem' : '0.4rem';
    ol.style.marginBottom = depth > 0 ? '0.2rem' : '0.4rem';
  });

  const uls = root.querySelectorAll('ul');
  const ulStyles = ['disc', 'circle', 'square'];
  uls.forEach((ul) => {
    let depth = 0;
    let p: HTMLElement | null = ul.parentElement;
    while (p && p !== root) {
      if (p.tagName.toLowerCase() === 'ol' || p.tagName.toLowerCase() === 'ul') depth += 1;
      p = p.parentElement;
    }
    ul.style.listStyleType = ulStyles[depth % ulStyles.length];
    ul.style.paddingLeft = '1.5rem';
    ul.style.marginTop = depth > 0 ? '0.2rem' : '0.4rem';
    ul.style.marginBottom = depth > 0 ? '0.2rem' : '0.4rem';
  });
}

export function DocumentWorkspaceView({
  initialDoc,
  charts = [],
  onSaved,
  onNotify,
  onClose,
}: DocumentWorkspaceViewProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);

  const [docId, setDocId] = useState<string>(() => initialDoc?.id || studioUid('doc'));
  const [docName, setDocName] = useState<string>(() => initialDoc?.name || 'Untitled Document');
  const [docDesc, setDocDesc] = useState<string>(() => initialDoc?.description || '');
  const [createdAt, setCreatedAt] = useState<string>(() => initialDoc?.createdAt || new Date().toISOString());
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(() => initialDoc?.updatedAt || null);
  const [dirty, setDirty] = useState(false);

  const [wordCount, setWordCount] = useState(0);
  const [charCount, setCharCount] = useState(0);
  const [paragraphCount, setParagraphCount] = useState(0);
  const [sentenceCount, setSentenceCount] = useState(0);

  // View & styling preferences
  const [fontFamily, setFontFamily] = useState<string>('inherit');
  const [baseFontSize, setBaseFontSize] = useState<string>('15px');
  const [lineSpacing, setLineSpacing] = useState<string>('1.75');
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [pageWidth, setPageWidth] = useState<PageWidthMode>('standard');
  const [pageColorId, setPageColorId] = useState<string>('white');
  const [showToolbar, setShowToolbar] = useState(true);
  const [showFooter, setShowFooter] = useState(true);
  const [focusMode, setFocusMode] = useState(false);

  // Dropdown states
  const [openMenu, setOpenMenu] = useState<{ key: DocMenuKey; x: number; y: number } | null>(null);
  const [colorPopover, setColorPopover] = useState<'text' | 'highlight' | null>(null);
  const [customTextColor, setCustomTextColor] = useState('#1d5ce0');
  const [customBgColor, setCustomBgColor] = useState('#fef08a');

  // Dialog states (no window.prompt/alert)
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saveNameDraft, setSaveNameDraft] = useState('');
  const [saveDescDraft, setSaveDescDraft] = useState('');
  const [statsOpen, setStatsOpen] = useState(false);

  const [findOpen, setFindOpen] = useState(false);
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');

  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('https://');
  const [linkLabel, setLinkLabel] = useState('');

  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [imageAlt, setImageAlt] = useState('');

  const [tableOpen, setTableOpen] = useState(false);
  const [tableRows, setTableRows] = useState(3);
  const [tableCols, setTableCols] = useState(3);

  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [openPickerOpen, setOpenPickerOpen] = useState(false);
  const [savedDocsList, setSavedDocsList] = useState<SavedDocument[]>(() => loadSavedDocs());

  const [isDarkApp, setIsDarkApp] = useState<boolean>(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const obs = new MutationObserver(() => {
      setIsDarkApp(document.documentElement.classList.contains('dark'));
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  const updateCounts = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const raw = el.innerText || '';
    const text = raw.trim();
    setCharCount(text.length);
    setWordCount(text ? text.split(/\s+/).filter(Boolean).length : 0);
    setParagraphCount(
      text ? text.split(/\n+/).filter((line) => line.trim().length > 0).length : 0
    );
    setSentenceCount(
      text ? text.split(/[.!?]+/).filter((s) => s.trim().length > 0).length : 0
    );
  }, []);

  // Load initial document content into contentEditable
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const targetId = initialDoc?.id || studioUid('doc');
    setDocId(targetId);
    setDocName(initialDoc?.name || 'Untitled Document');
    setDocDesc(initialDoc?.description || '');
    setCreatedAt(initialDoc?.createdAt || new Date().toISOString());
    setLastSavedAt(initialDoc?.updatedAt || null);
    setDirty(false);
    el.innerHTML = sanitizeDocumentHtml(initialDoc?.htmlContent || DEFAULT_HTML);
    normalizeNestedListStyles(el);
    updateCounts();
  }, [initialDoc, updateCounts]);

  // Close menus on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setColorPopover(null);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleQuickSave();
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setFindOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const mentionSuggestions = useMemo(() => {
    if (!mentionQuery) return [];
    return getStudioMentionSuggestions(mentionQuery, charts).slice(0, 8);
  }, [mentionQuery, charts]);

  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
  };

  const restoreSelection = () => {
    const range = savedRangeRef.current;
    if (!range) return;
    const sel = window.getSelection();
    if (!sel) return;
    sel.removeAllRanges();
    sel.addRange(range);
  };

  const exec = (command: string, value?: string) => {
    editorRef.current?.focus();
    try {
      document.execCommand(command, false, value);
    } catch {
      // ignore unsupported execCommand
    }
    if (command === 'indent' || command === 'outdent' || command === 'insertOrderedList' || command === 'insertUnorderedList') {
      normalizeNestedListStyles(editorRef.current);
    }
    setDirty(true);
    updateCounts();
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Tab') {
      const sel = window.getSelection();
      const li = getClosestListItem(sel?.anchorNode || null, editorRef.current);
      e.preventDefault();
      if (li) {
        exec(e.shiftKey ? 'outdent' : 'indent');
      } else if (e.shiftKey) {
        exec('outdent');
      } else {
        exec('insertHTML', '&nbsp;&nbsp;&nbsp;&nbsp;');
      }
    }
  };

  const handleInput = () => {
    setDirty(true);
    updateCounts();
    const sel = window.getSelection();
    if (sel && sel.anchorNode && sel.anchorNode.nodeType === Node.TEXT_NODE) {
      const before = (sel.anchorNode.textContent || '').slice(0, sel.anchorOffset);
      setMentionQuery(extractActiveMentionQuery(before));
    } else {
      setMentionQuery(null);
    }
  };

  const applyFontSizeToSelection = (sizePx: string) => {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      const span = document.createElement('span');
      span.style.fontSize = sizePx;
      try {
        span.appendChild(range.extractContents());
        range.insertNode(span);
        sel.removeAllRanges();
        const nextRange = document.createRange();
        nextRange.selectNodeContents(span);
        sel.addRange(nextRange);
        setDirty(true);
      } catch {
        setBaseFontSize(sizePx);
      }
    } else {
      setBaseFontSize(sizePx);
    }
  };

  const applyTextColor = (hex: string) => {
    restoreSelection();
    exec('foreColor', hex);
    setColorPopover(null);
  };

  const applyHighlightColor = (hex: string) => {
    restoreSelection();
    editorRef.current?.focus();
    const val = hex === 'transparent' ? 'transparent' : hex;
    try {
      if (!document.execCommand('hiliteColor', false, val)) {
        document.execCommand('backColor', false, val);
      }
    } catch {
      try {
        document.execCommand('backColor', false, val);
      } catch {
        // ignore
      }
    }
    setDirty(true);
    setColorPopover(null);
  };

  const transformSelectionCase = (mode: 'upper' | 'lower' | 'title') => {
    editorRef.current?.focus();
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) {
      onNotify?.('Select some text first to change its case.');
      return;
    }
    const text = sel.toString();
    const next =
      mode === 'upper'
        ? text.toUpperCase()
        : mode === 'lower'
        ? text.toLowerCase()
        : text.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
    exec('insertText', next);
  };

  const sortSelectedLines = () => {
    editorRef.current?.focus();
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) {
      onNotify?.('Select multiple lines first to sort A→Z.');
      return;
    }
    const lines = sel.toString().split(/\r?\n/).filter((l) => l.length > 0);
    lines.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
    exec('insertText', lines.join('\n'));
  };

  const removeEmptyLines = () => {
    const el = editorRef.current;
    if (!el) return;
    const empties = el.querySelectorAll('p, div');
    let removed = 0;
    empties.forEach((node) => {
      if (node.querySelector('img, table, input, hr')) return;
      if ((node.textContent || '').trim() === '') {
        node.remove();
        removed += 1;
      }
    });
    setDirty(true);
    updateCounts();
    onNotify?.(removed > 0 ? `Removed ${removed} empty line(s).` : 'No empty lines found.');
  };

  const insertTableOfContents = () => {
    const el = editorRef.current;
    if (!el) return;
    const headings = Array.from(el.querySelectorAll('h1, h2, h3'));
    if (headings.length === 0) {
      onNotify?.('Add at least one Heading (H1–H3) first to build a Table of Contents.');
      return;
    }
    const items = headings
      .map((h, i) => {
        const id = h.id || `sec_${i + 1}`;
        h.id = id;
        const level = h.tagName.toLowerCase() === 'h1' ? 0 : h.tagName.toLowerCase() === 'h2' ? 16 : 32;
        return `<li style="margin-left:${level}px;margin-bottom:3px;"><a href="#${id}" style="color:#1d5ce0;text-decoration:none;">${escapeHtmlBasic((h.textContent || '').trim() || `Section ${i + 1}`)}</a></li>`;
      })
      .join('');
    const html = `<div style="border:1px solid #cbd5e1;border-radius:10px;padding:12px 16px;margin:12px 0;background:#f8fafc;color:#0f172a;"><div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:6px;color:#475569;">Table of Contents</div><ul style="list-style:none;padding-left:0;margin:0;">${items}</ul></div><p><br></p>`;
    exec('insertHTML', html);
  };

  const insertMentionChip = (item: StudioMentionSuggestion) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (sel && sel.anchorNode && sel.anchorNode.nodeType === Node.TEXT_NODE) {
      const node = sel.anchorNode;
      const before = (node.textContent || '').slice(0, sel.anchorOffset);
      const match = before.match(/(@(?:excel|chart|doc)(?::[^\s]*)?)$/i);
      if (match) {
        const startOffset = sel.anchorOffset - match[1].length;
        const range = document.createRange();
        range.setStart(node, startOffset);
        range.setEnd(node, sel.anchorOffset);
        range.deleteContents();
        const chip = document.createElement('a');
        chip.href = `#studio:${item.kind}:${item.id}`;
        chip.dataset.studioKind = item.kind;
        chip.dataset.studioId = item.id;
        chip.contentEditable = 'false';
        chip.textContent = item.token;
        chip.style.cssText =
          item.kind === 'excel'
            ? 'display:inline-block;padding:1px 6px;border-radius:6px;background:#ecfdf5;color:#047857;border:1px solid #a7f3d0;font-weight:600;text-decoration:none;margin:0 2px;cursor:pointer;'
            : item.kind === 'chart'
            ? 'display:inline-block;padding:1px 6px;border-radius:6px;background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;font-weight:600;text-decoration:none;margin:0 2px;cursor:pointer;'
            : 'display:inline-block;padding:1px 6px;border-radius:6px;background:#f5f3ff;color:#6d28d9;border:1px solid #ddd6fe;font-weight:600;text-decoration:none;margin:0 2px;cursor:pointer;';
        range.insertNode(chip);
        const space = document.createTextNode('\u00A0');
        chip.after(space);
        range.setStartAfter(space);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }
    setMentionQuery(null);
    setDirty(true);
    updateCounts();
  };

  const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = (e.target as HTMLElement).closest('a[data-studio-kind]') as HTMLElement | null;
    if (target) {
      e.preventDefault();
      const kind = target.dataset.studioKind as 'excel' | 'chart' | 'doc';
      const id = target.dataset.studioId || '';
      if (kind && id) {
        dispatchOpenStudioItem({ kind, id, name: target.textContent || '' });
      }
    }
  };

  const insertChecklistItem = () => {
    const html = `<div data-checklist="true" style="display:flex;align-items:center;gap:8px;margin:4px 0;"><input type="checkbox" style="width:15px;height:15px;accent-color:#1d5ce0;" /><span>Task item</span></div><p><br></p>`;
    exec('insertHTML', html);
  };

  const insertCodeBlock = () => {
    const html = `<pre style="background:#0f172a;color:#e2e8f0;padding:12px 14px;border-radius:8px;font-family:monospace;font-size:13px;overflow-x:auto;margin:10px 0;"><code>// code block</code></pre><p><br></p>`;
    exec('insertHTML', html);
  };

  const insertBlockquote = () => {
    const html = `<blockquote style="border-left:3px solid #1d5ce0;padding:6px 12px;margin:10px 0;color:#475569;font-style:italic;background:#f8fafc;">Quote</blockquote><p><br></p>`;
    exec('insertHTML', html);
  };

  const insertCallout = (kind: 'info' | 'tip' | 'warning') => {
    const styles =
      kind === 'tip'
        ? { bg: '#ecfdf5', border: '#10b981', ink: '#065f46', title: 'Tip' }
        : kind === 'warning'
        ? { bg: '#fffbeb', border: '#f59e0b', ink: '#92400e', title: 'Warning' }
        : { bg: '#eff6ff', border: '#3b82f6', ink: '#1e3a8a', title: 'Note' };
    const html = `<div style="border-left:4px solid ${styles.border};background:${styles.bg};color:${styles.ink};padding:10px 14px;border-radius:8px;margin:10px 0;"><strong>${styles.title}:</strong> Write details here…</div><p><br></p>`;
    exec('insertHTML', html);
  };

  const insertTwoColumns = () => {
    const html = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin:12px 0;"><div style="border:1px solid #cbd5e1;border-radius:8px;padding:10px;">Column 1 content</div><div style="border:1px solid #cbd5e1;border-radius:8px;padding:10px;">Column 2 content</div></div><p><br></p>`;
    exec('insertHTML', html);
  };

  const insertPageBreak = () => {
    const html = `<hr style="border:none;border-top:2px dashed #cbd5e1;margin:20px 0;" data-page-break="true" /><p><br></p>`;
    exec('insertHTML', html);
  };

  const handleInsertTable = () => {
    const r = Math.max(1, Math.min(20, tableRows));
    const c = Math.max(1, Math.min(12, tableCols));
    const thead = `<tr>${Array.from({ length: c }, (_, idx) => `<th style="border:1px solid #cbd5e1;padding:6px 10px;background:#f1f5f9;color:#0f172a;text-align:left;font-weight:600;">Column ${idx + 1}</th>`).join('')}</tr>`;
    const tbody = Array.from({ length: r - 1 }, () => `<tr>${Array.from({ length: c }, () => `<td style="border:1px solid #cbd5e1;padding:6px 10px;">&nbsp;</td>`).join('')}</tr>`).join('');
    restoreSelection();
    exec('insertHTML', `<table style="border-collapse:collapse;width:100%;font-size:13px;margin:12px 0;"><thead>${thead}</thead><tbody>${tbody}</tbody></table><p><br></p>`);
    setTableOpen(false);
  };

  const handleInsertLink = () => {
    const cleanUrl = linkUrl.trim();
    if (!cleanUrl || !/^(https?:|mailto:|#)/i.test(cleanUrl)) {
      onNotify?.('Please enter a valid http(s), mailto, or # URL.');
      return;
    }
    restoreSelection();
    const label = escapeHtmlBasic(linkLabel.trim() || cleanUrl);
    exec('insertHTML', `<a href="${escapeHtmlBasic(cleanUrl)}" style="color:#1d5ce0;text-decoration:underline;" target="_blank" rel="noopener noreferrer">${label}</a>`);
    setLinkOpen(false);
    setLinkLabel('');
    setLinkUrl('https://');
  };

  const handleInsertImageUrl = () => {
    const clean = imageUrl.trim();
    if (!clean || !/^(https?:|data:image\/)/i.test(clean)) {
      onNotify?.('Please enter a valid image URL (https://...) or pick a local image.');
      return;
    }
    restoreSelection();
    exec('insertHTML', `<img src="${escapeHtmlBasic(clean)}" alt="${escapeHtmlBasic(imageAlt.trim() || 'Image')}" style="max-width:100%;height:auto;border-radius:8px;margin:10px 0;" /><p><br></p>`);
    setImageModalOpen(false);
    setImageUrl('');
    setImageAlt('');
  };

  const handlePickLocalImage = (file: File | null) => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        restoreSelection();
        exec('insertHTML', `<img src="${reader.result}" alt="${escapeHtmlBasic(file.name)}" style="max-width:100%;height:auto;border-radius:8px;margin:10px 0;" /><p><br></p>`);
        setImageModalOpen(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleFindReplaceAll = () => {
    if (!findText || !editorRef.current) return;
    const raw = editorRef.current.innerHTML;
    const escapedFind = findText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?![^<]*>)${escapedFind}`, 'gi');
    const count = (raw.match(regex) || []).length;
    if (count === 0) {
      onNotify?.(`No matches found for "${findText}".`);
      return;
    }
    editorRef.current.innerHTML = sanitizeDocumentHtml(raw.replace(regex, escapeHtmlBasic(replaceText)));
    setDirty(true);
    updateCounts();
    onNotify?.(`Replaced ${count} occurrence(s).`);
  };

  const openSaveDialog = () => {
    setSaveNameDraft(docName || 'Untitled Document');
    setSaveDescDraft(docDesc || '');
    setSaveModalOpen(true);
  };

  const commitSave = (asNew = false) => {
    const el = editorRef.current;
    if (!el) return;
    const cleanHtml = sanitizeDocumentHtml(el.innerHTML);
    const plain = htmlToPlainText(cleanHtml);
    const now = new Date().toISOString();
    const name = saveNameDraft.trim() || 'Untitled Document';
    const desc = saveDescDraft.trim();
    const id = asNew ? studioUid('doc') : docId;
    const saved: SavedDocument = {
      id,
      name,
      description: desc,
      htmlContent: cleanHtml,
      plainPreview: plain.slice(0, 180),
      wordCount: plain ? plain.split(/\s+/).filter(Boolean).length : 0,
      createdAt: asNew ? now : createdAt,
      updatedAt: now,
    };
    upsertSavedDoc(saved);
    setDocId(id);
    setDocName(name);
    setDocDesc(desc);
    setCreatedAt(saved.createdAt);
    setLastSavedAt(now);
    setDirty(false);
    setSaveModalOpen(false);
    setSavedDocsList(loadSavedDocs());
    onSaved?.(saved);
    onNotify?.(`Saved "${name}" to Documents.`);
  };

  const handleQuickSave = () => {
    if (lastSavedAt && docName.trim()) {
      const el = editorRef.current;
      if (!el) return;
      const cleanHtml = sanitizeDocumentHtml(el.innerHTML);
      const plain = htmlToPlainText(cleanHtml);
      const now = new Date().toISOString();
      const saved: SavedDocument = {
        id: docId,
        name: docName.trim(),
        description: docDesc.trim(),
        htmlContent: cleanHtml,
        plainPreview: plain.slice(0, 180),
        wordCount: plain ? plain.split(/\s+/).filter(Boolean).length : 0,
        createdAt,
        updatedAt: now,
      };
      upsertSavedDoc(saved);
      setLastSavedAt(now);
      setDirty(false);
      setSavedDocsList(loadSavedDocs());
      onSaved?.(saved);
      onNotify?.(`Saved "${saved.name}" to Documents.`);
    } else {
      openSaveDialog();
    }
  };

  const handleNewDoc = () => {
    setDocId(studioUid('doc'));
    setDocName('Untitled Document');
    setDocDesc('');
    setCreatedAt(new Date().toISOString());
    setLastSavedAt(null);
    setDirty(false);
    if (editorRef.current) {
      editorRef.current.innerHTML = DEFAULT_HTML;
    }
    updateCounts();
  };

  const handleLoadDoc = (d: SavedDocument) => {
    setDocId(d.id);
    setDocName(d.name);
    setDocDesc(d.description || '');
    setCreatedAt(d.createdAt);
    setLastSavedAt(d.updatedAt);
    setDirty(false);
    if (editorRef.current) {
      editorRef.current.innerHTML = sanitizeDocumentHtml(d.htmlContent || '<p><br></p>');
      normalizeNestedListStyles(editorRef.current);
    }
    updateCounts();
    setOpenPickerOpen(false);
  };

  const downloadBlob = (content: string, mime: string, ext: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${docName.replace(/[^a-z0-9-_]+/gi, '_').toLowerCase() || 'document'}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportHtml = () => {
    const cleanHtml = sanitizeDocumentHtml(editorRef.current?.innerHTML || '');
    const full = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtmlBasic(docName)}</title><style>body{font-family:system-ui,-apple-system,sans-serif;max-width:820px;margin:32px auto;padding:0 20px;color:#0f172a;line-height:1.6}table{border-collapse:collapse;width:100%}th,td{border:1px solid #cbd5e1;padding:6px 10px}blockquote{border-left:3px solid #1d5ce0;padding:6px 12px;background:#f8fafc}</style></head><body>${cleanHtml}</body></html>`;
    downloadBlob(full, 'text/html;charset=utf-8', 'html');
    onNotify?.('Exported document as HTML.');
  };

  const handleExportMarkdown = () => {
    const md = htmlToMarkdown(editorRef.current?.innerHTML || '');
    downloadBlob(md, 'text/markdown;charset=utf-8', 'md');
    onNotify?.('Exported document as Markdown.');
  };

  const handleExportText = () => {
    const plain = htmlToPlainText(editorRef.current?.innerHTML || '');
    downloadBlob(plain, 'text/plain;charset=utf-8', 'txt');
    onNotify?.('Exported document as plain text.');
  };

  const handlePrintPdf = () => {
    const cleanHtml = sanitizeDocumentHtml(editorRef.current?.innerHTML || '');
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const idoc = iframe.contentDocument || iframe.contentWindow?.document;
    if (idoc) {
      idoc.open();
      idoc.write(`<!DOCTYPE html><html><head><title>${escapeHtmlBasic(docName)}</title><style>body{font-family:system-ui,sans-serif;padding:24px;color:#0f172a;line-height:1.6}table{border-collapse:collapse;width:100%}th,td{border:1px solid #cbd5e1;padding:6px 10px}blockquote{border-left:3px solid #1d5ce0;padding:6px 12px}</style></head><body>${cleanHtml}</body></html>`);
      idoc.close();
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    }
    window.setTimeout(() => iframe.remove(), 2000);
  };

  const openMenuDropdown = (e: React.MouseEvent<HTMLButtonElement>, key: DocMenuKey) => {
    e.stopPropagation();
    if (openMenu?.key === key) {
      setOpenMenu(null);
      return;
    }
    saveSelection();
    setColorPopover(null);
    const rect = e.currentTarget.getBoundingClientRect();
    const menuW = 228;
    const x = Math.max(8, Math.min(rect.left, window.innerWidth - menuW - 8));
    const y = Math.max(8, Math.min(rect.bottom + 2, window.innerHeight - 360));
    setOpenMenu({ key, x, y });
  };

  const menus: Record<DocMenuKey, MenuItemDef[]> = {
    file: [
      { label: 'New Document', action: handleNewDoc },
      {
        label: 'Open Saved…',
        action: () => {
          setSavedDocsList(loadSavedDocs());
          setOpenPickerOpen(true);
        },
      },
      { label: 'Save', shortcut: 'Ctrl+S', action: handleQuickSave, dividerBefore: true },
      { label: 'Save As / Details…', action: openSaveDialog },
      { label: 'Export HTML (.html)', action: handleExportHtml, dividerBefore: true },
      { label: 'Export Markdown (.md)', action: handleExportMarkdown },
      { label: 'Export Plain Text (.txt)', action: handleExportText },
      { label: 'Print / Save as PDF', shortcut: 'Ctrl+P', action: handlePrintPdf, dividerBefore: true },
      { label: 'Document Info & Stats', action: () => setStatsOpen(true) },
    ],
    edit: [
      { label: 'Undo', shortcut: 'Ctrl+Z', action: () => exec('undo') },
      { label: 'Redo', shortcut: 'Ctrl+Y', action: () => exec('redo') },
      { label: 'Cut', shortcut: 'Ctrl+X', action: () => exec('cut'), dividerBefore: true },
      { label: 'Copy', shortcut: 'Ctrl+C', action: () => exec('copy') },
      {
        label: 'Paste',
        shortcut: 'Ctrl+V',
        action: () => {
          void navigator.clipboard
            ?.readText()
            .then((txt) => {
              if (txt) exec('insertText', txt);
            })
            .catch(() => onNotify?.('Press Ctrl+V (or Cmd+V) to paste.'));
        },
      },
      { label: 'Select All', shortcut: 'Ctrl+A', action: () => exec('selectAll'), dividerBefore: true },
      { label: 'Find & Replace…', shortcut: 'Ctrl+F', action: () => setFindOpen(true) },
      { label: 'Clear Formatting', action: () => exec('removeFormat'), dividerBefore: true },
    ],
    view: [
      { label: 'Formatting Toolbar', checked: showToolbar, action: () => setShowToolbar((v) => !v) },
      { label: 'Word Count Footer', checked: showFooter, action: () => setShowFooter((v) => !v) },
      { label: 'Focus Mode', checked: focusMode, action: () => setFocusMode((v) => !v) },
      { label: 'Width: Standard', checked: pageWidth === 'standard', dividerBefore: true, action: () => setPageWidth('standard') },
      { label: 'Width: Wide', checked: pageWidth === 'wide', action: () => setPageWidth('wide') },
      { label: 'Width: Full', checked: pageWidth === 'full', action: () => setPageWidth('full') },
      ...ZOOM_LEVELS.map((z, idx) => ({
        label: `Zoom ${z}%`,
        checked: zoomPct === z,
        dividerBefore: idx === 0,
        action: () => setZoomPct(z),
      })),
      ...PAGE_COLORS.map((c, idx) => ({
        label: `Page: ${c.label}`,
        checked: pageColorId === c.id,
        dividerBefore: idx === 0,
        action: () => setPageColorId(c.id),
      })),
    ],
    insert: [
      { label: 'Table…', action: () => setTableOpen(true) },
      { label: 'Link…', action: () => setLinkOpen(true) },
      { label: 'Image (URL / File)…', action: () => setImageModalOpen(true) },
      { label: 'Checklist Item', dividerBefore: true, action: insertChecklistItem },
      { label: 'Callout: Info Note', action: () => insertCallout('info') },
      { label: 'Callout: Tip', action: () => insertCallout('tip') },
      { label: 'Callout: Warning', action: () => insertCallout('warning') },
      { label: 'Quote Block', action: insertBlockquote },
      { label: 'Code Block', action: insertCodeBlock },
      { label: '2-Column Layout', action: insertTwoColumns },
      { label: 'Divider / Page Break', dividerBefore: true, action: insertPageBreak },
      { label: 'Current Date', action: () => exec('insertText', new Date().toLocaleDateString()) },
      { label: 'Date & Time', action: () => exec('insertText', new Date().toLocaleString()) },
      { label: 'Table of Contents (auto)', dividerBefore: true, action: insertTableOfContents },
    ],
    format: [
      { label: 'Bold', shortcut: 'Ctrl+B', action: () => exec('bold') },
      { label: 'Italic', shortcut: 'Ctrl+I', action: () => exec('italic') },
      { label: 'Underline', shortcut: 'Ctrl+U', action: () => exec('underline') },
      { label: 'Strikethrough', action: () => exec('strikeThrough') },
      { label: 'Superscript', action: () => exec('superscript') },
      { label: 'Subscript', action: () => exec('subscript') },
      { label: 'Normal Paragraph', dividerBefore: true, action: () => exec('formatBlock', 'P') },
      { label: 'Heading 1', action: () => exec('formatBlock', 'H1') },
      { label: 'Heading 2', action: () => exec('formatBlock', 'H2') },
      { label: 'Heading 3', action: () => exec('formatBlock', 'H3') },
      { label: 'Align Left', dividerBefore: true, action: () => exec('justifyLeft') },
      { label: 'Align Center', action: () => exec('justifyCenter') },
      { label: 'Align Right', action: () => exec('justifyRight') },
      { label: 'Justify', action: () => exec('justifyFull') },
      { label: 'Bullet List', dividerBefore: true, action: () => exec('insertUnorderedList') },
      { label: 'Numbered List', action: () => exec('insertOrderedList') },
      { label: 'Indent List Item', shortcut: 'Tab', action: () => exec('indent') },
      { label: 'Outdent List Item', shortcut: 'Shift+Tab', action: () => exec('outdent') },
      { label: 'Text Color…', dividerBefore: true, action: () => setColorPopover('text') },
      { label: 'Highlight Color…', action: () => setColorPopover('highlight') },
      { label: 'Clear Formatting', dividerBefore: true, action: () => exec('removeFormat') },
    ],
    tools: [
      { label: 'Word Count & Stats', action: () => setStatsOpen(true) },
      { label: 'Find & Replace…', shortcut: 'Ctrl+F', action: () => setFindOpen(true) },
      { label: 'Generate Table of Contents', dividerBefore: true, action: insertTableOfContents },
      { label: 'UPPERCASE Selection', dividerBefore: true, action: () => transformSelectionCase('upper') },
      { label: 'lowercase Selection', action: () => transformSelectionCase('lower') },
      { label: 'Title Case Selection', action: () => transformSelectionCase('title') },
      { label: 'Sort Selected Lines A→Z', dividerBefore: true, action: sortSelectedLines },
      { label: 'Remove Empty Lines', action: removeEmptyLines },
      {
        label: 'Insert Signature Block',
        dividerBefore: true,
        action: () =>
          exec(
            'insertHTML',
            `<div style="margin-top:24px;padding-top:12px;border-top:1px solid #cbd5e1;max-width:260px;"><div style="font-weight:600;">Signature</div><div style="font-size:12px;color:#64748b;">Date: ${new Date().toLocaleDateString()}</div></div><p><br></p>`
          ),
      },
    ],
  };

  const pageColorObj = PAGE_COLORS.find((c) => c.id === pageColorId) || PAGE_COLORS[0];
  const editorBg = isDarkApp ? pageColorObj.dark : pageColorObj.light;
  const maxWidthCls =
    pageWidth === 'full' ? 'max-w-none' : pageWidth === 'wide' ? 'max-w-[1120px]' : 'max-w-[820px]';

  const readingMinutes = Math.max(1, Math.ceil(wordCount / 220));

  const toolBtn =
    'p-1.5 sm:px-2 sm:py-1.5 rounded-md text-[#344054] dark:text-[#cbd5e1] hover:bg-[#eef2f6] dark:hover:bg-[#1f293d] active:bg-[#e2e8f0] dark:active:bg-[#2a3650] transition-colors shrink-0 cursor-pointer';

  const menuBtnLabel: Array<{ key: DocMenuKey; label: string }> = [
    { key: 'file', label: 'File' },
    { key: 'edit', label: 'Edit' },
    { key: 'view', label: 'View' },
    { key: 'insert', label: 'Insert' },
    { key: 'format', label: 'Format' },
    { key: 'tools', label: 'Tools' },
  ];

  return (
    <div className="flex flex-col h-full min-h-[70vh] bg-[#f7f8fa] dark:bg-[#0b0f17] rounded-xl border border-[#e4e7ec] dark:border-[#232c3f] overflow-hidden">
      {/* Top header */}
      {!focusMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#ffffff] dark:bg-[#131926] border-b border-[#e4e7ec] dark:border-[#232c3f]">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span className="w-8 h-8 rounded-lg bg-[#7c3aed] text-white flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </span>
            <div className="min-w-0 flex-1">
              <input
                type="text"
                value={docName}
                onChange={(e) => {
                  setDocName(e.target.value);
                  setDirty(true);
                }}
                aria-label="Document title"
                className="w-full max-w-xs bg-transparent text-[14px] font-semibold text-[#101828] dark:text-[#f1f5f9] focus:outline-none focus:border-b focus:border-[#1d5ce0] truncate"
              />
              <div className="text-[11px] text-[#667085] dark:text-[#94a3b8] truncate">
                {lastSavedAt
                  ? `Saved ${new Date(lastSavedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}${dirty ? ' · Unsaved changes' : ''}`
                  : 'Not saved yet · Saved to Documents Hub (not DB)'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-0.5 sm:pb-0">
            <button
              type="button"
              onClick={() => {
                setSavedDocsList(loadSavedDocs());
                setOpenPickerOpen(true);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#d0d5dd] dark:border-[#323e56] text-[12px] font-medium text-[#344054] dark:text-[#cbd5e1] hover:bg-[#f2f4f7] dark:hover:bg-[#1f293d] shrink-0 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Open</span>
            </button>
            <button
              type="button"
              onClick={handleNewDoc}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#d0d5dd] dark:border-[#323e56] text-[12px] font-medium text-[#344054] dark:text-[#cbd5e1] hover:bg-[#f2f4f7] dark:hover:bg-[#1f293d] shrink-0 cursor-pointer"
              title="New document"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">New</span>
            </button>
            <button
              type="button"
              onClick={handleQuickSave}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1d5ce0] hover:bg-[#1649b5] dark:bg-[#4f8bff] text-white text-[12px] font-medium shrink-0 cursor-pointer"
              title="Save to Documents Hub"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save</span>
            </button>
            <button
              type="button"
              onClick={handleExportHtml}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-[#d0d5dd] dark:border-[#323e56] text-[12px] text-[#344054] dark:text-[#cbd5e1] hover:bg-[#f2f4f7] dark:hover:bg-[#1f293d] shrink-0 cursor-pointer"
              title="Export HTML"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handlePrintPdf}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-[#d0d5dd] dark:border-[#323e56] text-[12px] text-[#344054] dark:text-[#cbd5e1] hover:bg-[#f2f4f7] dark:hover:bg-[#1f293d] shrink-0 cursor-pointer"
              title="Print / Save as PDF"
            >
              <Printer className="w-3.5 h-3.5" />
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-[#667085] hover:bg-[#f2f4f7] dark:hover:bg-[#1f293d] shrink-0 cursor-pointer"
                title="Close document editor"
                aria-label="Close document editor"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Menu bar: File · Edit · View · Insert · Format · Tools */}
      <div className="flex items-center gap-0.5 px-2 py-1 bg-[#ffffff] dark:bg-[#131926] border-b border-[#e4e7ec] dark:border-[#232c3f] overflow-x-auto no-scrollbar">
        {menuBtnLabel.map((m) => (
          <button
            key={m.key}
            type="button"
            onClick={(e) => openMenuDropdown(e, m.key)}
            className={`px-2.5 py-1 rounded-md text-[12.5px] font-medium shrink-0 cursor-pointer transition-colors ${
              openMenu?.key === m.key
                ? 'bg-[#eef4ff] dark:bg-[#1d2d4a] text-[#1d5ce0] dark:text-[#93c5fd]'
                : 'text-[#344054] dark:text-[#cbd5e1] hover:bg-[#f2f4f7] dark:hover:bg-[#1f293d]'
            }`}
          >
            {m.label}
          </button>
        ))}
        {focusMode && (
          <button
            type="button"
            onClick={() => setFocusMode(false)}
            className="ml-auto px-2.5 py-1 rounded-md text-[11.5px] font-semibold bg-[#eef4ff] text-[#1d5ce0] shrink-0 cursor-pointer"
          >
            Exit Focus
          </button>
        )}
      </div>

      {/* Scrollable formatting toolbar (mobile friendly) */}
      {showToolbar && (
        <div className="flex items-center gap-0.5 px-2 py-1.5 bg-[#f9fafb] dark:bg-[#101622] border-b border-[#e4e7ec] dark:border-[#232c3f] overflow-x-auto no-scrollbar">
          <button type="button" onClick={() => exec('undo')} className={toolBtn} title="Undo"><Undo2 className="w-4 h-4" /></button>
          <button type="button" onClick={() => exec('redo')} className={toolBtn} title="Redo"><Redo2 className="w-4 h-4" /></button>
          <span className="w-px h-5 bg-[#e4e7ec] dark:bg-[#232c3f] mx-1 shrink-0" />

          {/* Font family */}
          <select
            value={fontFamily}
            onChange={(e) => {
              setFontFamily(e.target.value);
              if (e.target.value !== 'inherit') exec('fontName', e.target.value);
            }}
            aria-label="Font family"
            className="px-1.5 py-1 rounded-md border border-[#d0d5dd] dark:border-[#323e56] bg-white dark:bg-[#0b0f17] text-[11.5px] text-[#101828] dark:text-[#f1f5f9] shrink-0 max-w-[100px]"
          >
            {FONT_FAMILIES.map((f) => (
              <option key={f.label} value={f.value}>{f.label}</option>
            ))}
          </select>

          {/* Font size */}
          <select
            value={baseFontSize}
            onChange={(e) => applyFontSizeToSelection(e.target.value)}
            aria-label="Font size"
            className="px-1.5 py-1 rounded-md border border-[#d0d5dd] dark:border-[#323e56] bg-white dark:bg-[#0b0f17] text-[11.5px] text-[#101828] dark:text-[#f1f5f9] shrink-0"
          >
            {FONT_SIZES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>

          {/* Line spacing */}
          <select
            value={lineSpacing}
            onChange={(e) => setLineSpacing(e.target.value)}
            aria-label="Line spacing"
            title="Line spacing"
            className="px-1.5 py-1 rounded-md border border-[#d0d5dd] dark:border-[#323e56] bg-white dark:bg-[#0b0f17] text-[11.5px] text-[#101828] dark:text-[#f1f5f9] shrink-0"
          >
            {LINE_SPACINGS.map((ls) => (
              <option key={ls} value={ls}>{ls}×</option>
            ))}
          </select>

          <span className="w-px h-5 bg-[#e4e7ec] dark:bg-[#232c3f] mx-1 shrink-0" />
          <button type="button" onClick={() => exec('formatBlock', 'H1')} className={toolBtn} title="Heading 1"><Heading1 className="w-4 h-4" /></button>
          <button type="button" onClick={() => exec('formatBlock', 'H2')} className={toolBtn} title="Heading 2"><Heading2 className="w-4 h-4" /></button>
          <button type="button" onClick={() => exec('formatBlock', 'H3')} className={toolBtn} title="Heading 3"><Heading3 className="w-4 h-4" /></button>
          <span className="w-px h-5 bg-[#e4e7ec] dark:bg-[#232c3f] mx-1 shrink-0" />
          <button type="button" onClick={() => exec('bold')} className={toolBtn} title="Bold"><Bold className="w-4 h-4" /></button>
          <button type="button" onClick={() => exec('italic')} className={toolBtn} title="Italic"><Italic className="w-4 h-4" /></button>
          <button type="button" onClick={() => exec('underline')} className={toolBtn} title="Underline"><Underline className="w-4 h-4" /></button>
          <button type="button" onClick={() => exec('strikeThrough')} className={toolBtn} title="Strikethrough"><Strikethrough className="w-4 h-4" /></button>
          <button
            type="button"
            onClick={() => {
              saveSelection();
              setColorPopover((p) => (p === 'text' ? null : 'text'));
            }}
            className={`${toolBtn} inline-flex items-center gap-0.5`}
            title="Text color"
          >
            <Palette className="w-4 h-4" />
            <ChevronDown className="w-2.5 h-2.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              saveSelection();
              setColorPopover((p) => (p === 'highlight' ? null : 'highlight'));
            }}
            className={`${toolBtn} inline-flex items-center gap-0.5`}
            title="Highlight color"
          >
            <Highlighter className="w-4 h-4" />
            <ChevronDown className="w-2.5 h-2.5" />
          </button>
          <span className="w-px h-5 bg-[#e4e7ec] dark:bg-[#232c3f] mx-1 shrink-0" />
          <button type="button" onClick={() => exec('justifyLeft')} className={toolBtn} title="Align left"><AlignLeft className="w-4 h-4" /></button>
          <button type="button" onClick={() => exec('justifyCenter')} className={toolBtn} title="Align center"><AlignCenter className="w-4 h-4" /></button>
          <button type="button" onClick={() => exec('justifyRight')} className={toolBtn} title="Align right"><AlignRight className="w-4 h-4" /></button>
          <button type="button" onClick={() => exec('justifyFull')} className={toolBtn} title="Justify"><AlignJustify className="w-4 h-4" /></button>
          <span className="w-px h-5 bg-[#e4e7ec] dark:bg-[#232c3f] mx-1 shrink-0" />
          <button type="button" onClick={() => exec('insertUnorderedList')} className={toolBtn} title="Bullet list"><List className="w-4 h-4" /></button>
          <button type="button" onClick={() => exec('insertOrderedList')} className={toolBtn} title="Numbered list"><ListOrdered className="w-4 h-4" /></button>
          <button type="button" onClick={() => exec('indent')} className={toolBtn} title="Indent list / line (Tab)"><IndentIncrease className="w-4 h-4" /></button>
          <button type="button" onClick={() => exec('outdent')} className={toolBtn} title="Outdent list / line (Shift+Tab)"><IndentDecrease className="w-4 h-4" /></button>
          <button type="button" onClick={insertChecklistItem} className={toolBtn} title="Checklist item"><CheckSquare className="w-4 h-4" /></button>
          <span className="w-px h-5 bg-[#e4e7ec] dark:bg-[#232c3f] mx-1 shrink-0" />
          <button type="button" onClick={insertBlockquote} className={toolBtn} title="Quote"><Quote className="w-4 h-4" /></button>
          <button type="button" onClick={insertCodeBlock} className={toolBtn} title="Code block"><Code className="w-4 h-4" /></button>
          <button
            type="button"
            onClick={() => {
              saveSelection();
              setTableOpen(true);
            }}
            className={toolBtn}
            title="Insert table"
          >
            <Table2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              saveSelection();
              setImageModalOpen(true);
            }}
            className={toolBtn}
            title="Insert image"
          >
            <ImageIcon className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              saveSelection();
              setLinkOpen(true);
            }}
            className={toolBtn}
            title="Insert link"
          >
            <Link2 className="w-4 h-4" />
          </button>
          <button type="button" onClick={insertPageBreak} className={toolBtn} title="Divider / page break"><Minus className="w-4 h-4" /></button>
          <button type="button" onClick={() => setFindOpen((o) => !o)} className={toolBtn} title="Find & Replace"><Search className="w-4 h-4" /></button>
        </div>
      )}

      {/* Color swatch popover strip */}
      {colorPopover && (
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 bg-[#ffffff] dark:bg-[#151c2c] border-b border-[#e4e7ec] dark:border-[#232c3f]">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-[#667085] dark:text-[#94a3b8]">
            {colorPopover === 'text' ? 'Text Color' : 'Highlight'}
          </span>
          {colorPopover === 'text' ? (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                {TEXT_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Set text color ${hex}`}
                    onClick={() => applyTextColor(hex)}
                    className="w-6 h-6 rounded-full border border-[#cbd5e1] cursor-pointer"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <label className="inline-flex items-center gap-1 text-[11px] text-[#475467] dark:text-[#cbd5e1] ml-1">
                Custom
                <input
                  type="color"
                  value={customTextColor}
                  onChange={(e) => {
                    setCustomTextColor(e.target.value);
                    applyTextColor(e.target.value);
                  }}
                  className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
                />
              </label>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                {HIGHLIGHT_COLORS.map((c) => (
                  <button
                    key={c.label}
                    type="button"
                    title={c.label}
                    aria-label={`Highlight ${c.label}`}
                    onClick={() => applyHighlightColor(c.value)}
                    className="px-2 h-6 rounded-md border border-[#cbd5e1] text-[10.5px] font-medium text-[#0f172a] cursor-pointer"
                    style={{ backgroundColor: c.value === 'transparent' ? '#ffffff' : c.value }}
                  >
                    {c.label === 'None' ? 'Clear' : ''}
                  </button>
                ))}
              </div>
              <label className="inline-flex items-center gap-1 text-[11px] text-[#475467] dark:text-[#cbd5e1] ml-1">
                Custom
                <input
                  type="color"
                  value={customBgColor}
                  onChange={(e) => {
                    setCustomBgColor(e.target.value);
                    applyHighlightColor(e.target.value);
                  }}
                  className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
                />
              </label>
            </>
          )}
          <button
            type="button"
            onClick={() => setColorPopover(null)}
            className="ml-auto p-1 text-[#667085] cursor-pointer"
            aria-label="Close color picker"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Find & Replace bar */}
      {findOpen && (
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 bg-[#eef4ff] dark:bg-[#172642] border-b border-[#bfdbfe] dark:border-[#2a3f66]">
          <input
            type="text"
            value={findText}
            onChange={(e) => setFindText(e.target.value)}
            placeholder="Find…"
            className="px-2.5 py-1 rounded-md border border-[#d0d5dd] dark:border-[#323e56] bg-white dark:bg-[#0b0f17] text-[12px] text-[#101828] dark:text-[#f1f5f9]"
          />
          <input
            type="text"
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            placeholder="Replace with…"
            className="px-2.5 py-1 rounded-md border border-[#d0d5dd] dark:border-[#323e56] bg-white dark:bg-[#0b0f17] text-[12px] text-[#101828] dark:text-[#f1f5f9]"
          />
          <button
            type="button"
            onClick={handleFindReplaceAll}
            className="px-2.5 py-1 rounded-md bg-[#1d5ce0] text-white text-[12px] font-medium cursor-pointer"
          >
            Replace All
          </button>
          <button
            type="button"
            onClick={() => setFindOpen(false)}
            className="p-1 text-[#475467] dark:text-[#94a3b8] cursor-pointer"
            aria-label="Close find bar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Editor surface */}
      <div
        className="relative flex-1 overflow-y-auto p-3 sm:p-6"
        onClick={() => setOpenMenu(null)}
      >
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          onInput={handleInput}
          onKeyDown={handleEditorKeyDown}
          onClick={handleEditorClick}
          style={{
            backgroundColor: editorBg,
            fontFamily: fontFamily === 'inherit' ? undefined : fontFamily,
            fontSize: `${Math.round(parseFloat(baseFontSize) * (zoomPct / 100))}px`,
            lineHeight: lineSpacing,
          }}
          className={`mx-auto ${maxWidthCls} min-h-[55vh] border border-[#e4e7ec] dark:border-[#232c3f] rounded-xl shadow-sm p-5 sm:p-10 text-[#101828] dark:text-[#e2e8f0] focus:outline-none [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:mb-3 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:mt-5 [&_h2]:mb-2 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:mt-4 [&_h3]:mb-1.5 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:my-1 [&_ul_ul]:list-[circle] [&_ul_ul_ul]:list-[square] [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:my-1 [&_ol_ol]:list-[lower-alpha] [&_ol_ol_ol]:list-[lower-roman] [&_li]:my-0.5 [&_table]:overflow-x-auto [&_table]:block sm:[&_table]:table`}
        />

        {/* Inline @excel / @chart / @doc autocomplete popover */}
        {mentionQuery && mentionSuggestions.length > 0 && (
          <div className="sticky bottom-3 mx-auto max-w-[420px] mt-3 rounded-xl border border-[#d0d5dd] dark:border-[#323e56] bg-white dark:bg-[#131926] shadow-xl overflow-hidden z-20">
            <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#667085] dark:text-[#94a3b8] bg-[#f9fafb] dark:bg-[#0f172a] border-b border-[#e4e7ec] dark:border-[#232c3f]">
              Link workspace item ({mentionQuery})
            </div>
            <div className="max-h-56 overflow-y-auto divide-y divide-[#f2f4f7] dark:divide-[#1f293d]">
              {mentionSuggestions.map((s) => (
                <button
                  key={`${s.kind}:${s.id}`}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    insertMentionChip(s);
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-[#f5f8ff] dark:hover:bg-[#1a2438] cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-[#101828] dark:text-[#f1f5f9] truncate">{s.name}</div>
                    {s.description && (
                      <div className="text-[11px] text-[#667085] dark:text-[#94a3b8] truncate">{s.description}</div>
                    )}
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase shrink-0 ${
                      s.kind === 'excel'
                        ? 'bg-[#ecfdf5] text-[#047857]'
                        : s.kind === 'chart'
                        ? 'bg-[#eff6ff] text-[#1d4ed8]'
                        : 'bg-[#f5f3ff] text-[#6d28d9]'
                    }`}
                  >
                    {s.kind}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Footer status bar */}
      {showFooter && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-[#ffffff] dark:bg-[#131926] border-t border-[#e4e7ec] dark:border-[#232c3f] text-[11px] text-[#667085] dark:text-[#94a3b8]">
          <span>
            {wordCount} words · {charCount} chars · ~{readingMinutes} min read
          </span>
          <span>Tab indents lists · Shift+Tab outdents · Type @excel, @doc, or @chart</span>
        </div>
      )}

      {/* Floating Menu Dropdown (never clipped by overflow-x-auto) */}
      {openMenu && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpenMenu(null)} />
          <div
            role="menu"
            style={{ left: openMenu.x, top: openMenu.y, width: 228 }}
            className="fixed z-50 max-h-[68vh] overflow-y-auto rounded-xl border border-[#d0d5dd] dark:border-[#323e56] bg-white dark:bg-[#131926] shadow-2xl py-1"
          >
            {menus[openMenu.key].map((item, idx) => (
              <React.Fragment key={`${openMenu.key}_${idx}`}>
                {item.dividerBefore && <div className="my-1 border-t border-[#eaecf0] dark:border-[#232c3f]" />}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenMenu(null);
                    restoreSelection();
                    item.action();
                  }}
                  className={`w-full px-3 py-1.5 text-left text-[12.5px] flex items-center justify-between gap-2 cursor-pointer ${
                    item.danger
                      ? 'text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950'
                      : 'text-[#101828] dark:text-[#e2e8f0] hover:bg-[#eef4ff] dark:hover:bg-[#1d2d4a]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <span className="w-3.5 inline-flex justify-center shrink-0">
                      {item.checked ? <Check className="w-3.5 h-3.5 text-[#1d5ce0]" /> : null}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.shortcut && (
                    <span className="text-[10.5px] font-mono text-[#667085] dark:text-[#94a3b8] shrink-0">
                      {item.shortcut}
                    </span>
                  )}
                </button>
              </React.Fragment>
            ))}
          </div>
        </>
      )}

      {/* Word Count & Document Stats Modal */}
      {statsOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-xl bg-white dark:bg-[#131926] border border-[#e4e7ec] dark:border-[#232c3f] shadow-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-semibold text-[#101828] dark:text-[#f1f5f9]">Document Stats</h3>
              <button type="button" onClick={() => setStatsOpen(false)} className="p-1 text-[#667085] cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="divide-y divide-[#eaecf0] dark:divide-[#232c3f] text-[13px]">
              <div className="flex justify-between py-2"><span className="text-[#667085]">Words</span><span className="font-semibold font-mono">{wordCount}</span></div>
              <div className="flex justify-between py-2"><span className="text-[#667085]">Characters</span><span className="font-semibold font-mono">{charCount}</span></div>
              <div className="flex justify-between py-2"><span className="text-[#667085]">Paragraphs</span><span className="font-semibold font-mono">{paragraphCount}</span></div>
              <div className="flex justify-between py-2"><span className="text-[#667085]">Sentences</span><span className="font-semibold font-mono">{sentenceCount}</span></div>
              <div className="flex justify-between py-2"><span className="text-[#667085]">Reading Time</span><span className="font-semibold font-mono">~{readingMinutes} min</span></div>
            </div>
            <button
              type="button"
              onClick={() => setStatsOpen(false)}
              className="w-full py-1.5 rounded-lg bg-[#1d5ce0] text-white text-[12.5px] font-medium cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Save As Modal */}
      {saveModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-[#131926] border border-[#e4e7ec] dark:border-[#232c3f] shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-semibold text-[#101828] dark:text-[#f1f5f9]">Save Document</h3>
              <button type="button" onClick={() => setSaveModalOpen(false)} className="p-1 text-[#667085] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-[12px] font-medium text-[#344054] dark:text-[#cbd5e1] mb-1">Name</label>
                <input
                  type="text"
                  value={saveNameDraft}
                  onChange={(e) => setSaveNameDraft(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#d0d5dd] dark:border-[#323e56] bg-white dark:bg-[#0b0f17] text-[13px] text-[#101828] dark:text-[#f1f5f9]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#344054] dark:text-[#cbd5e1] mb-1">Description</label>
                <textarea
                  rows={2}
                  value={saveDescDraft}
                  onChange={(e) => setSaveDescDraft(e.target.value)}
                  placeholder="Optional summary of this document"
                  className="w-full px-3 py-2 rounded-lg border border-[#d0d5dd] dark:border-[#323e56] bg-white dark:bg-[#0b0f17] text-[13px] text-[#101828] dark:text-[#f1f5f9]"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              {lastSavedAt && (
                <button
                  type="button"
                  onClick={() => commitSave(true)}
                  className="px-3 py-1.5 rounded-lg border border-[#d0d5dd] dark:border-[#323e56] text-[12.5px] font-medium text-[#344054] dark:text-[#cbd5e1] cursor-pointer"
                >
                  Save as Copy
                </button>
              )}
              <button
                type="button"
                onClick={() => commitSave(false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1d5ce0] text-white text-[12.5px] font-medium cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Save Document
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Insert Table Modal */}
      {tableOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-xl bg-white dark:bg-[#131926] border border-[#e4e7ec] dark:border-[#232c3f] shadow-2xl p-4 space-y-3">
            <h3 className="text-[14px] font-semibold text-[#101828] dark:text-[#f1f5f9]">Insert Table</h3>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-[12px] text-[#475467] dark:text-[#94a3b8]">
                Rows
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={tableRows}
                  onChange={(e) => setTableRows(Number(e.target.value) || 1)}
                  className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-[#d0d5dd] dark:border-[#323e56] bg-white dark:bg-[#0b0f17] text-[#101828] dark:text-[#f1f5f9]"
                />
              </label>
              <label className="text-[12px] text-[#475467] dark:text-[#94a3b8]">
                Columns
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={tableCols}
                  onChange={(e) => setTableCols(Number(e.target.value) || 1)}
                  className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-[#d0d5dd] dark:border-[#323e56] bg-white dark:bg-[#0b0f17] text-[#101828] dark:text-[#f1f5f9]"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setTableOpen(false)} className="px-3 py-1.5 rounded-lg text-[12px] text-[#475467] cursor-pointer">Cancel</button>
              <button type="button" onClick={handleInsertTable} className="px-3 py-1.5 rounded-lg bg-[#1d5ce0] text-white text-[12px] font-medium cursor-pointer">Insert</button>
            </div>
          </div>
        </div>
      )}

      {/* Insert Image Modal */}
      {imageModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-xl bg-white dark:bg-[#131926] border border-[#e4e7ec] dark:border-[#232c3f] shadow-2xl p-4 space-y-3">
            <h3 className="text-[14px] font-semibold text-[#101828] dark:text-[#f1f5f9]">Insert Image</h3>
            <input
              type="url"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="https://example.com/image.png"
              className="w-full px-2.5 py-1.5 rounded-lg border border-[#d0d5dd] dark:border-[#323e56] bg-white dark:bg-[#0b0f17] text-[13px] text-[#101828] dark:text-[#f1f5f9]"
            />
            <input
              type="text"
              value={imageAlt}
              onChange={(e) => setImageAlt(e.target.value)}
              placeholder="Alt description (optional)"
              className="w-full px-2.5 py-1.5 rounded-lg border border-[#d0d5dd] dark:border-[#323e56] bg-white dark:bg-[#0b0f17] text-[13px] text-[#101828] dark:text-[#f1f5f9]"
            />
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handlePickLocalImage(e.target.files?.[0] || null)}
            />
            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                className="px-3 py-1.5 rounded-lg border border-[#d0d5dd] dark:border-[#323e56] text-[12px] font-medium text-[#344054] dark:text-[#cbd5e1] cursor-pointer"
              >
                Upload File…
              </button>
              <div className="flex gap-2">
                <button type="button" onClick={() => setImageModalOpen(false)} className="px-3 py-1.5 rounded-lg text-[12px] text-[#475467] cursor-pointer">Cancel</button>
                <button type="button" onClick={handleInsertImageUrl} className="px-3 py-1.5 rounded-lg bg-[#1d5ce0] text-white text-[12px] font-medium cursor-pointer">Insert</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Insert Link Modal */}
      {linkOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-xl bg-white dark:bg-[#131926] border border-[#e4e7ec] dark:border-[#232c3f] shadow-2xl p-4 space-y-3">
            <h3 className="text-[14px] font-semibold text-[#101828] dark:text-[#f1f5f9]">Insert Link</h3>
            <input
              type="text"
              value={linkLabel}
              onChange={(e) => setLinkLabel(e.target.value)}
              placeholder="Display text (optional)"
              className="w-full px-2.5 py-1.5 rounded-lg border border-[#d0d5dd] dark:border-[#323e56] bg-white dark:bg-[#0b0f17] text-[13px] text-[#101828] dark:text-[#f1f5f9]"
            />
            <input
              type="url"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://example.com"
              className="w-full px-2.5 py-1.5 rounded-lg border border-[#d0d5dd] dark:border-[#323e56] bg-white dark:bg-[#0b0f17] text-[13px] text-[#101828] dark:text-[#f1f5f9]"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setLinkOpen(false)} className="px-3 py-1.5 rounded-lg text-[12px] text-[#475467] cursor-pointer">Cancel</button>
              <button type="button" onClick={handleInsertLink} className="px-3 py-1.5 rounded-lg bg-[#1d5ce0] text-white text-[12px] font-medium cursor-pointer">Insert</button>
            </div>
          </div>
        </div>
      )}

      {/* Open Saved Doc Picker */}
      {openPickerOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-[#131926] border border-[#e4e7ec] dark:border-[#232c3f] shadow-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[14px] font-semibold text-[#101828] dark:text-[#f1f5f9]">Open Saved Document</h3>
              <button type="button" onClick={() => setOpenPickerOpen(false)} className="p-1 text-[#667085] cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-[#f2f4f7] dark:divide-[#1f293d]">
              {savedDocsList.length === 0 ? (
                <div className="py-6 text-center text-[12.5px] text-[#667085]">No saved documents yet.</div>
              ) : (
                savedDocsList.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => handleLoadDoc(d)}
                    className="w-full py-2.5 px-2 text-left hover:bg-[#f5f8ff] dark:hover:bg-[#1a2438] rounded-lg cursor-pointer"
                  >
                    <div className="text-[13px] font-semibold text-[#101828] dark:text-[#f1f5f9] truncate">{d.name}</div>
                    <div className="text-[11px] text-[#667085] dark:text-[#94a3b8] truncate">
                      {d.description || `${d.wordCount || 0} words`} · {new Date(d.updatedAt).toLocaleDateString()}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
