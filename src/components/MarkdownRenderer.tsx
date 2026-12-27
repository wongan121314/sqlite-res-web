/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Check, Copy, Eye, FileCode, X } from 'lucide-react';
import { isSafeHttpUrl } from '../types/database';

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const pattern =
    /(\*\*[^*]+\*\*|\*[^*]+\*|~~[^~]+~~|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const k = `${keyPrefix}-${idx++}`;
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={k} className="font-semibold text-[var(--text-primary)]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={k} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      nodes.push(
        <del key={k} className="line-through opacity-75">
          {token.slice(2, -2)}
        </del>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={k}
          className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] font-mono text-[0.9em] text-[var(--accent)]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('[')) {
      const m = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (m) {
        const [, label, href] = m;
        if (isSafeHttpUrl(href.trim())) {
          nodes.push(
            <a
              key={k}
              href={href.trim()}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--accent)] underline underline-offset-2 hover:opacity-80"
            >
              {label}
            </a>
          );
        } else {
          nodes.push(label);
        }
      } else {
        nodes.push(token);
      }
    }
    lastIndex = pattern.lastIndex;
  }
  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

/**
 * Safe React Markdown renderer — converts Markdown directly to React nodes
 * without dangerouslySetInnerHTML.
 */
export function MarkdownRenderer({ content }: { content: string }) {
  if (!content.trim()) {
    return <p className="text-[13px] italic text-[var(--text-faint)]">No notes yet.</p>;
  }

  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (line.trim().startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      blocks.push(
        <pre
          key={`code-${i}`}
          className="rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] p-3 overflow-x-auto font-mono text-[12px] leading-relaxed text-[var(--text-primary)]"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    // Horizontal rule
    if (/^\s*([-*_]){3,}\s*$/.test(line)) {
      blocks.push(<hr key={`hr-${i}`} className="border-[var(--border-default)] my-2" />);
      i++;
      continue;
    }

    // Headings (h1 - h6)
    const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const cls =
        level === 1
          ? 'text-[18px] font-bold mt-2 mb-1 text-[var(--text-primary)]'
          : level === 2
          ? 'text-[15.5px] font-bold mt-2 mb-1 text-[var(--text-primary)]'
          : 'text-[13.5px] font-semibold mt-1.5 mb-0.5 text-[var(--text-primary)]';
      blocks.push(
        <div key={`h-${i}`} className={cls}>
          {renderInline(text, `h-${i}`)}
        </div>
      );
      i++;
      continue;
    }

    // GFM Pipe Table
    if (
      line.trim().startsWith('|') &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])
    ) {
      const splitRow = (raw: string) =>
        raw
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headers = splitRow(line);
      i += 2; // skip header & separator row
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        bodyRows.push(splitRow(lines[i]));
        i++;
      }
      blocks.push(
        <div
          key={`tbl-${i}`}
          className="overflow-x-auto rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] my-1.5"
        >
          <table className="w-full text-[12.5px] border-collapse">
            <thead className="bg-[var(--bg-subtle)]">
              <tr>
                {headers.map((h, hi) => (
                  <th
                    key={hi}
                    className="px-3 py-1.5 text-left font-semibold text-[var(--text-secondary)] border-b border-[var(--border-default)] whitespace-nowrap"
                  >
                    {renderInline(h, `th-${i}-${hi}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {bodyRows.map((rowCells, ri) => (
                <tr key={ri} className="hover:bg-[var(--bg-hover)]/40">
                  {headers.map((_, ci) => (
                    <td key={ci} className="px-3 py-1.5 text-[var(--text-primary)] align-top">
                      {renderInline(rowCells[ci] ?? '', `td-${i}-${ri}-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Blockquote
    if (line.trim().startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote
          key={`q-${i}`}
          className="pl-3.5 border-l-2 border-[var(--accent)] text-[var(--text-secondary)] italic text-[13.5px] space-y-1"
        >
          {quoteLines.map((ql, qi) => (
            <p key={qi}>{renderInline(ql, `q-${i}-${qi}`)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Bullet / task list
    if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*+]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="space-y-1 pl-4 list-disc text-[13.5px] text-[var(--text-primary)]">
          {items.map((item, idx) => {
            const task = item.match(/^\[([ xX])\]\s+(.*)$/);
            if (task) {
              const checked = task[1].toLowerCase() === 'x';
              return (
                <li key={idx} className="list-none -ml-4 flex items-start gap-2">
                  <span
                    className={`mt-1 w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                      checked
                        ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                        : 'border-[var(--border-strong)]'
                    }`}
                  >
                    {checked && <Check className="w-2.5 h-2.5" />}
                  </span>
                  <span className={checked ? 'line-through text-[var(--text-muted)]' : ''}>
                    {renderInline(task[2], `tl-${i}-${idx}`)}
                  </span>
                </li>
              );
            }
            return <li key={idx}>{renderInline(item, `li-${i}-${idx}`)}</li>;
          })}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i++;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="space-y-1 pl-5 list-decimal text-[13.5px] text-[var(--text-primary)]">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, `oli-${i}-${idx}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    if (!line.trim()) {
      i++;
      continue;
    }

    // Paragraph
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('>') &&
      !(
        lines[i].trim().startsWith('|') &&
        i + 1 < lines.length &&
        /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])
      ) &&
      !/^(#{1,6})\s+/.test(lines[i]) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      para.push(lines[i]);
      i++;
    }
    blocks.push(
      <p key={`p-${i}`} className="text-[13.5px] leading-relaxed text-[var(--text-primary)]">
        {para.map((pl, pi) => (
          <React.Fragment key={pi}>
            {pi > 0 && <br />}
            {renderInline(pl, `p-${i}-${pi}`)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return <div className="space-y-2.5">{blocks}</div>;
}

export function MarkdownPreviewModal({
  title,
  content,
  onClose,
  onEditRecord,
}: {
  title: string;
  content: string;
  onClose: () => void;
  onEditRecord?: () => void;
}) {
  const [rawMode, setRawMode] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/50 sm:backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[85vh] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-[var(--border-default)] flex items-center gap-2 shrink-0">
          <h3 className="text-[15px] font-bold text-[var(--text-primary)] truncate flex-1">
            {title}
          </h3>
          <button
            type="button"
            onClick={() => setRawMode((r) => !r)}
            className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1.5"
          >
            {rawMode ? <Eye className="w-3.5 h-3.5" /> : <FileCode className="w-3.5 h-3.5" />}
            {rawMode ? 'Preview' : 'Source'}
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1.5"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[var(--success)]" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-[var(--bg-hover)] flex items-center justify-center text-[var(--text-secondary)]"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {rawMode ? (
            <pre className="whitespace-pre-wrap font-mono text-[12.5px] leading-relaxed text-[var(--text-primary)]">
              {content}
            </pre>
          ) : (
            <MarkdownRenderer content={content} />
          )}
        </div>

        {onEditRecord && (
          <div className="px-5 py-3 border-t border-[var(--border-subtle)] flex justify-end">
            <button
              type="button"
              onClick={() => {
                onClose();
                onEditRecord();
              }}
              className="h-8 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12.5px] font-semibold"
            >
              Edit Record
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
