/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  NestedSlotStep,
  SnippetLine,
  SnippetToken,
  TokenSlotRef,
  snUid,
} from './snippetTypes';

export function cloneToken(t: SnippetToken): SnippetToken {
  return {
    ...t,
    id: snUid('tok'),
    args: t.args ? t.args.map((slot) => slot.map(cloneToken)) : undefined,
  };
}

export function cloneLine(ln: SnippetLine): SnippetLine {
  return {
    ...ln,
    id: snUid('ln'),
    args: (ln.args || []).map((slot) => slot.map(cloneToken)),
    body: ln.body ? ln.body.map(cloneLine) : undefined,
  };
}

export function findLineById(lines: SnippetLine[], id: string): SnippetLine | null {
  for (const ln of lines) {
    if (ln.id === id) return ln;
    if (ln.body) {
      const found = findLineById(ln.body, id);
      if (found) return found;
    }
  }
  return null;
}

export function updateLineById(
  lines: SnippetLine[],
  id: string,
  updater: (ln: SnippetLine) => SnippetLine
): SnippetLine[] {
  return lines.map((ln) => {
    if (ln.id === id) return updater(ln);
    if (ln.body) {
      const nextBody = updateLineById(ln.body, id, updater);
      if (nextBody !== ln.body) return { ...ln, body: nextBody };
    }
    return ln;
  });
}

export function insertLineAt(
  lines: SnippetLine[],
  parentId: string | null,
  index: number,
  newLine: SnippetLine
): SnippetLine[] {
  if (!parentId) {
    const next = [...lines];
    const safeIdx = Math.max(0, Math.min(index, next.length));
    next.splice(safeIdx, 0, newLine);
    return next;
  }
  return lines.map((ln) => {
    if (ln.id === parentId) {
      const body = [...(ln.body || [])];
      const safeIdx = Math.max(0, Math.min(index, body.length));
      body.splice(safeIdx, 0, newLine);
      return { ...ln, collapsed: false, body };
    }
    if (ln.body) {
      const nextBody = insertLineAt(ln.body, parentId, index, newLine);
      if (nextBody !== ln.body) return { ...ln, body: nextBody };
    }
    return ln;
  });
}

export function deleteLineById(lines: SnippetLine[], id: string): SnippetLine[] {
  const out: SnippetLine[] = [];
  for (const ln of lines) {
    if (ln.id === id) continue;
    if (ln.body) {
      const nextBody = deleteLineById(ln.body, id);
      out.push(nextBody !== ln.body ? { ...ln, body: nextBody } : ln);
    } else {
      out.push(ln);
    }
  }
  return out;
}

export function locateLine(
  lines: SnippetLine[],
  id: string,
  parentId: string | null = null
): { parentId: string | null; index: number; list: SnippetLine[]; line: SnippetLine } | null {
  for (let i = 0; i < lines.length; i += 1) {
    const ln = lines[i];
    if (ln.id === id) return { parentId, index: i, list: lines, line: ln };
    if (ln.body) {
      const found = locateLine(ln.body, id, ln.id);
      if (found) return found;
    }
  }
  return null;
}

export function moveLineVertical(lines: SnippetLine[], id: string, dir: -1 | 1): SnippetLine[] {
  const loc = locateLine(lines, id);
  if (!loc) return lines;
  const targetIdx = loc.index + dir;
  if (targetIdx < 0 || targetIdx >= loc.list.length) return lines;

  const swapIn = (list: SnippetLine[]): SnippetLine[] => {
    if (list === loc.list) {
      const copy = [...list];
      const [item] = copy.splice(loc.index, 1);
      copy.splice(targetIdx, 0, item);
      return copy;
    }
    return list.map((ln) => (ln.body ? { ...ln, body: swapIn(ln.body) } : ln));
  };
  return swapIn(lines);
}

/** Indent line into the immediately preceding `{ }` control block. */
export function indentLine(lines: SnippetLine[], id: string): SnippetLine[] {
  const loc = locateLine(lines, id);
  if (!loc || loc.index === 0) return lines;
  const prevSibling = loc.list[loc.index - 1];
  if (prevSibling.kind !== 'control') return lines;

  const without = deleteLineById(lines, id);
  const targetParent = findLineById(without, prevSibling.id);
  const insertIdx = targetParent?.body?.length ?? 0;
  return insertLineAt(without, prevSibling.id, insertIdx, loc.line);
}

/** Promote line out of its enclosing `{ }` control block right after the parent block. */
export function outdentLine(lines: SnippetLine[], id: string): SnippetLine[] {
  const loc = locateLine(lines, id);
  if (!loc || !loc.parentId) return lines;
  const parentLoc = locateLine(lines, loc.parentId);
  if (!parentLoc) return lines;

  const without = deleteLineById(lines, id);
  return insertLineAt(without, parentLoc.parentId, parentLoc.index + 1, loc.line);
}

export function collectFoldableLineIds(lines: SnippetLine[]): string[] {
  const ids: string[] = [];
  for (const ln of lines) {
    if (ln.kind === 'control') {
      ids.push(ln.id);
      if (ln.body) ids.push(...collectFoldableLineIds(ln.body));
    }
  }
  return ids;
}

export function setAllCollapsed(lines: SnippetLine[], collapsed: boolean): SnippetLine[] {
  return lines.map((ln) => {
    if (ln.kind === 'control') {
      return {
        ...ln,
        collapsed,
        body: ln.body ? setAllCollapsed(ln.body, collapsed) : [],
      };
    }
    return ln;
  });
}

/* -------------------------------------------------------------------------- */
/* Nested Token Slot Path Helpers                                             */
/* -------------------------------------------------------------------------- */

function getTokensInArgs(args: SnippetToken[][] | undefined, argIndex: number): SnippetToken[] | null {
  if (!args || argIndex < 0 || argIndex >= args.length) return null;
  return args[argIndex] || [];
}

function getTokenListFromArgs(
  args: SnippetToken[][],
  argIndex: number,
  nested: NestedSlotStep[]
): SnippetToken[] | null {
  const list = getTokensInArgs(args, argIndex);
  if (!list) return null;
  if (nested.length === 0) return list;
  const [head, ...rest] = nested;
  const tok = list.find((t) => t.id === head.tokenId);
  if (!tok || !tok.args) return null;
  return getTokenListFromArgs(tok.args, head.argIndex, rest);
}

function updateTokenListInArgs(
  args: SnippetToken[][],
  argIndex: number,
  nested: NestedSlotStep[],
  updater: (tokens: SnippetToken[]) => SnippetToken[]
): SnippetToken[][] {
  if (argIndex < 0 || argIndex >= args.length) return args;
  return args.map((slot, idx) => {
    if (idx !== argIndex) return slot;
    if (nested.length === 0) return updater(slot);
    const [head, ...rest] = nested;
    return slot.map((tok) => {
      if (tok.id !== head.tokenId || !tok.args) return tok;
      return {
        ...tok,
        args: updateTokenListInArgs(tok.args, head.argIndex, rest, updater),
      };
    });
  });
}

export function getTokenListAtRef(lines: SnippetLine[], ref: TokenSlotRef): SnippetToken[] | null {
  const ln = findLineById(lines, ref.lineId);
  if (!ln) return null;
  return getTokenListFromArgs(ln.args, ref.argIndex, ref.nested);
}

export function setTokenListAtRef(
  lines: SnippetLine[],
  ref: TokenSlotRef,
  updater: (tokens: SnippetToken[]) => SnippetToken[]
): SnippetLine[] {
  return updateLineById(lines, ref.lineId, (ln) => ({
    ...ln,
    args: updateTokenListInArgs(ln.args, ref.argIndex, ref.nested, updater),
  }));
}

export function findTokenAtRef(lines: SnippetLine[], ref: TokenSlotRef): SnippetToken | null {
  if (!ref.selectedTokenId) return null;
  const list = getTokenListAtRef(lines, ref);
  if (!list) return null;
  return list.find((t) => t.id === ref.selectedTokenId) || null;
}

export function insertTokenAtRef(
  lines: SnippetLine[],
  ref: TokenSlotRef,
  token: SnippetToken
): SnippetLine[] {
  return setTokenListAtRef(lines, ref, (tokens) => {
    const next = [...tokens];
    const idx =
      typeof ref.insertIndex === 'number'
        ? Math.max(0, Math.min(ref.insertIndex, next.length))
        : next.length;
    next.splice(idx, 0, token);
    return next;
  });
}

export function updateTokenAtRef(
  lines: SnippetLine[],
  ref: TokenSlotRef,
  updater: (tok: SnippetToken) => SnippetToken
): SnippetLine[] {
  if (!ref.selectedTokenId) return lines;
  return setTokenListAtRef(lines, ref, (tokens) =>
    tokens.map((t) => (t.id === ref.selectedTokenId ? updater(t) : t))
  );
}

export function deleteTokenAtRef(lines: SnippetLine[], ref: TokenSlotRef): SnippetLine[] {
  if (!ref.selectedTokenId) return lines;
  return setTokenListAtRef(lines, ref, (tokens) =>
    tokens.filter((t) => t.id !== ref.selectedTokenId)
  );
}

export function moveTokenAtRef(lines: SnippetLine[], ref: TokenSlotRef, dir: -1 | 1): SnippetLine[] {
  if (!ref.selectedTokenId) return lines;
  return setTokenListAtRef(lines, ref, (tokens) => {
    const idx = tokens.findIndex((t) => t.id === ref.selectedTokenId);
    if (idx === -1) return tokens;
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= tokens.length) return tokens;
    const copy = [...tokens];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    return copy;
  });
}

export function isSemicolonLine(ln: SnippetLine): boolean {
  if (ln.kind === 'control' || ln.kind === 'comment') return false;
  if (ln.kind === 'sdk' && ln.memberKind === 'event') return true;
  return true;
}

/* -------------------------------------------------------------------------- */
/* Plain-text JS-like Code Serializer                                         */
/* -------------------------------------------------------------------------- */

export function serializeTokenList(tokens: SnippetToken[]): string {
  if (!tokens || tokens.length === 0) return '';
  return tokens
    .map((t) => serializeToken(t))
    .join(' ')
    .replace(/\s+,/g, ',');
}

export function serializeToken(t: SnippetToken): string {
  if (t.kind === 'group') {
    const inner = serializeTokenList(t.args?.[0] || []);
    return `(${inner})`;
  }
  if (t.kind === 'binary') {
    const left = serializeTokenList(t.args?.[0] || []) || '__';
    const right = serializeTokenList(t.args?.[1] || []) || '__';
    return `${left} ${t.text} ${right}`;
  }
  if (t.kind === 'unary') {
    const opnd = serializeTokenList(t.args?.[0] || []) || '__';
    return t.unary === 'postfix' ? `${opnd}${t.text}` : `${t.text}${opnd}`;
  }
  if (t.kind === 'ternary') {
    const cond = serializeTokenList(t.args?.[0] || []) || '__';
    const yes = serializeTokenList(t.args?.[1] || []) || '__';
    const no = serializeTokenList(t.args?.[2] || []) || '__';
    return `${cond} ? ${yes} : ${no}`;
  }
  if (t.kind === 'call') {
    const argsStr = (t.args || []).map((a) => serializeTokenList(a)).join(', ');
    return `${t.text}(${argsStr})`;
  }
  if (t.kind === 'sdk') {
    const prefix = t.sdkObj ? `${t.sdkObj}.${t.text}` : t.text;
    if (t.memberKind === 'prop') return prefix;
    const argsStr = (t.args || []).map((a) => serializeTokenList(a)).join(', ');
    return `${prefix}(${argsStr})`;
  }
  return t.text;
}

export function serializeSnippetToCode(lines: SnippetLine[], indent = 0): string {
  const pad = '  '.repeat(indent);
  const out: string[] = [];
  for (const ln of lines) {
    const prefix = ln.muted ? `${pad}// [muted] ` : pad;
    if (ln.kind === 'comment') {
      out.push(`${pad}// ${ln.text || ''}`);
    } else if (ln.kind === 'literal' || ln.kind === 'raw') {
      out.push(`${prefix}${ln.text || ''}`);
    } else if (ln.kind === 'break') {
      out.push(`${prefix}break;`);
    } else if (ln.kind === 'continue') {
      out.push(`${prefix}continue;`);
    } else if (ln.kind === 'declare') {
      const kw = ln.varType || 'var';
      const tgt = ln.target || 'x';
      if (ln.hasInit) {
        const rhs = serializeTokenList(ln.args?.[0] || []);
        out.push(`${prefix}${kw} ${tgt} = ${rhs || '__'};`);
      } else {
        out.push(`${prefix}${kw} ${tgt};`);
      }
    } else if (ln.kind === 'assign') {
      const rhs = serializeTokenList(ln.args?.[0] || []);
      out.push(`${prefix}${ln.target || 'x'} = ${rhs || '__'};`);
    } else if (ln.kind === 'input') {
      const argsStr = (ln.args || []).map((a) => serializeTokenList(a)).join(', ');
      out.push(`${prefix}${ln.target || 'answer'} = input(${argsStr});`);
    } else if (ln.kind === 'return') {
      const argsStr = (ln.args || []).map((a) => serializeTokenList(a)).join(', ');
      out.push(`${prefix}return(${argsStr});`);
    } else if (ln.kind === 'call') {
      const argsStr = (ln.args || []).map((a) => serializeTokenList(a)).join(', ');
      out.push(`${prefix}${ln.callName || 'fn'}(${argsStr});`);
    } else if (ln.kind === 'sdk') {
      const full = ln.sdkObj ? `${ln.sdkObj}.${ln.sdkMember || 'prop'}` : ln.sdkMember || 'prop';
      if (ln.memberKind === 'prop') {
        out.push(`${prefix}${full};`);
      } else {
        const argsStr = (ln.args || []).map((a) => serializeTokenList(a)).join(', ');
        out.push(`${prefix}${full}(${argsStr});`);
      }
    } else if (ln.kind === 'control') {
      const kw = ln.keyword || 'if';
      const cond = (ln.args || []).map((a) => serializeTokenList(a)).join(', ');
      const header =
        kw === 'else'
          ? `${prefix}else {`
          : kw === 'function'
            ? `${prefix}function ${ln.target || 'myFunc'}(${cond}) {`
            : `${prefix}${kw} (${cond}) {`;
      out.push(header);
      if (ln.body && ln.body.length > 0) {
        out.push(serializeSnippetToCode(ln.body, indent + 1));
      }
      out.push(`${prefix}}`);
    }
  }
  return out.join('\n');
}
