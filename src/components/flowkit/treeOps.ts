/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { FlowBlock, FlowBlockType, FlowBranch, createBlock, fkUid } from './types';

export const SPECIAL_BRANCH_BLOCK_TYPES = new Set<FlowBlockType>([
  'if_else',
  'choice_branch',
  'multi_condition',
  'repeat_loop',
  'while_loop',
  'for_each',
  'try_catch',
  'confirm_dialog',
]);

export function isSpecialBranchBlock(type: FlowBlockType): boolean {
  return SPECIAL_BRANCH_BLOCK_TYPES.has(type);
}

export function getNestedChildrenOfRegularBlock(block: FlowBlock): FlowBlock[] {
  if (!block.branches || block.branches.length === 0) return [];
  const all: FlowBlock[] = [];
  for (const br of block.branches) {
    if (br.children && br.children.length > 0) all.push(...br.children);
  }
  return all;
}

export interface InsertSlot {
  parentBranchId: string | null; // null = root list under Start
  index: number;
}

export interface FoundBlock {
  block: FlowBlock;
  list: FlowBlock[];
  index: number;
  parentBranchId: string | null;
}

export function cloneBlockWithNewIds(block: FlowBlock): FlowBlock {
  return {
    ...block,
    id: fkUid('blk'),
    config: { ...block.config },
    branches: block.branches?.map((br) => ({
      ...br,
      id: fkUid('br'),
      children: br.children.map(cloneBlockWithNewIds),
    })),
  };
}

export function countDescendants(block: FlowBlock): number {
  if (!block.branches) return 0;
  let total = 0;
  for (const br of block.branches) {
    total += br.children.length;
    for (const ch of br.children) {
      total += countDescendants(ch);
    }
  }
  return total;
}

export function countAllBlocks(blocks: FlowBlock[]): number {
  let total = 0;
  for (const b of blocks) {
    total += 1 + countDescendants(b);
  }
  return total;
}

export function findBlock(
  blocks: FlowBlock[],
  targetId: string,
  parentBranchId: string | null = null
): FoundBlock | null {
  for (let i = 0; i < blocks.length; i += 1) {
    const b = blocks[i];
    if (b.id === targetId) {
      return { block: b, list: blocks, index: i, parentBranchId };
    }
    if (b.branches) {
      for (const br of b.branches) {
        const hit = findBlock(br.children, targetId, br.id);
        if (hit) return hit;
      }
    }
  }
  return null;
}

export function mapBranchList(
  blocks: FlowBlock[],
  targetBranchId: string | null,
  fn: (list: FlowBlock[]) => FlowBlock[]
): FlowBlock[] {
  if (targetBranchId === null) {
    return fn(blocks);
  }
  return blocks.map((b) => {
    if (!b.branches) return b;
    let changed = false;
    const nextBranches = b.branches.map((br) => {
      if (br.id === targetBranchId) {
        changed = true;
        return { ...br, children: fn(br.children) };
      }
      const nextChildren = mapBranchList(br.children, targetBranchId, fn);
      if (nextChildren !== br.children) {
        changed = true;
        return { ...br, children: nextChildren };
      }
      return br;
    });
    return changed ? { ...b, branches: nextBranches } : b;
  });
}

export function insertBlockAt(
  blocks: FlowBlock[],
  slot: InsertSlot,
  newBlock: FlowBlock
): FlowBlock[] {
  return mapBranchList(blocks, slot.parentBranchId, (list) => {
    const next = [...list];
    const safeIdx = Math.max(0, Math.min(slot.index, next.length));
    next.splice(safeIdx, 0, newBlock);
    return next;
  });
}

export function updateBlockById(
  blocks: FlowBlock[],
  targetId: string,
  updater: (b: FlowBlock) => FlowBlock
): FlowBlock[] {
  return blocks.map((b) => {
    if (b.id === targetId) return updater(b);
    if (!b.branches) return b;
    let changed = false;
    const nextBranches = b.branches.map((br) => {
      const nextChildren = updateBlockById(br.children, targetId, updater);
      if (nextChildren !== br.children) {
        changed = true;
        return { ...br, children: nextChildren };
      }
      return br;
    });
    return changed ? { ...b, branches: nextBranches } : b;
  });
}

export function deleteBlockById(blocks: FlowBlock[], targetId: string): FlowBlock[] {
  const next: FlowBlock[] = [];
  let changed = false;
  for (const b of blocks) {
    if (b.id === targetId) {
      changed = true;
      continue;
    }
    if (b.branches) {
      let brChanged = false;
      const nextBranches = b.branches.map((br) => {
        const nextChildren = deleteBlockById(br.children, targetId);
        if (nextChildren !== br.children) {
          brChanged = true;
          return { ...br, children: nextChildren };
        }
        return br;
      });
      if (brChanged) {
        changed = true;
        next.push({ ...b, branches: nextBranches });
        continue;
      }
    }
    next.push(b);
  }
  return changed ? next : blocks;
}

export function moveBlockSibling(
  blocks: FlowBlock[],
  targetId: string,
  dir: -1 | 1
): FlowBlock[] {
  const found = findBlock(blocks, targetId);
  if (!found) return blocks;
  const swapIdx = found.index + dir;
  if (swapIdx < 0 || swapIdx >= found.list.length) return blocks;
  return mapBranchList(blocks, found.parentBranchId, (list) => {
    const next = [...list];
    const [item] = next.splice(found.index, 1);
    next.splice(swapIdx, 0, item);
    return next;
  });
}

export function indentBlockIntoPrevBranch(blocks: FlowBlock[], targetId: string): FlowBlock[] {
  const found = findBlock(blocks, targetId);
  if (!found || found.index <= 0) return blocks;
  const prevSibling = found.list[found.index - 1];
  if (!prevSibling) return blocks;

  const without = deleteBlockById(blocks, targetId);
  if (prevSibling.branches && prevSibling.branches.length > 0) {
    const targetBranch = prevSibling.branches[0];
    return insertBlockAt(
      without,
      { parentBranchId: targetBranch.id, index: targetBranch.children.length },
      found.block
    );
  }

  // Regular / inline block: give it an "Inside" slot and engulf the indented block
  return updateBlockById(without, prevSibling.id, (b) => ({
    ...b,
    branches: [{ id: fkUid('br'), label: 'Inside', children: [found.block] }],
  }));
}

function findParentContainer(
  blocks: FlowBlock[],
  branchId: string,
  grandParentBranchId: string | null = null
): { ownerBlock: FlowBlock; ownerList: FlowBlock[]; ownerIndex: number; grandParentBranchId: string | null } | null {
  for (let i = 0; i < blocks.length; i += 1) {
    const b = blocks[i];
    if (b.branches) {
      for (const br of b.branches) {
        if (br.id === branchId) {
          return { ownerBlock: b, ownerList: blocks, ownerIndex: i, grandParentBranchId };
        }
        const hit = findParentContainer(br.children, branchId, br.id);
        if (hit) return hit;
      }
    }
  }
  return null;
}

function cleanupEmptyRegularBranch(blocks: FlowBlock[], ownerId: string): FlowBlock[] {
  return updateBlockById(blocks, ownerId, (b) => {
    if (isSpecialBranchBlock(b.type)) return b;
    const total = b.branches?.reduce((sum, br) => sum + br.children.length, 0) ?? 0;
    if (total === 0) {
      const { branches: _removed, ...rest } = b;
      return rest;
    }
    return b;
  });
}

export function outdentBlockFromBranch(blocks: FlowBlock[], targetId: string): FlowBlock[] {
  const found = findBlock(blocks, targetId);
  if (!found || found.parentBranchId === null) return blocks;
  const parent = findParentContainer(blocks, found.parentBranchId);
  if (!parent) return blocks;
  const without = deleteBlockById(blocks, targetId);
  const inserted = insertBlockAt(
    without,
    { parentBranchId: parent.grandParentBranchId, index: parent.ownerIndex + 1 },
    found.block
  );
  return cleanupEmptyRegularBranch(inserted, parent.ownerBlock.id);
}

export function engulfNextBlock(blocks: FlowBlock[], targetId: string): FlowBlock[] {
  const found = findBlock(blocks, targetId);
  if (!found || found.index >= found.list.length - 1) return blocks;
  const nextSibling = found.list[found.index + 1];
  const withoutNext = deleteBlockById(blocks, nextSibling.id);
  return updateBlockById(withoutNext, targetId, (b) => {
    if (b.branches && b.branches.length > 0) {
      return {
        ...b,
        branches: b.branches.map((br, idx) =>
          idx === 0 ? { ...br, children: [...br.children, nextSibling] } : br
        ),
      };
    }
    return {
      ...b,
      branches: [{ id: fkUid('br'), label: 'Inside', children: [nextSibling] }],
    };
  });
}

export function engulfAllBelow(blocks: FlowBlock[], targetId: string): FlowBlock[] {
  const found = findBlock(blocks, targetId);
  if (!found || found.index >= found.list.length - 1) return blocks;
  const below = found.list.slice(found.index + 1);
  const belowIds = new Set(below.map((x) => x.id));
  const pruned = mapBranchList(blocks, found.parentBranchId, (list) =>
    list.filter((item) => !belowIds.has(item.id))
  );
  return updateBlockById(pruned, targetId, (b) => {
    if (b.branches && b.branches.length > 0) {
      return {
        ...b,
        branches: b.branches.map((br, idx) =>
          idx === 0 ? { ...br, children: [...br.children, ...below] } : br
        ),
      };
    }
    return {
      ...b,
      branches: [{ id: fkUid('br'), label: 'Inside', children: below }],
    };
  });
}

export function ensureInsideBranch(blocks: FlowBlock[], targetId: string): { next: FlowBlock[]; branchId: string | null } {
  const found = findBlock(blocks, targetId);
  if (!found) return { next: blocks, branchId: null };
  if (found.block.branches && found.block.branches.length > 0) {
    return { next: blocks, branchId: found.block.branches[0].id };
  }
  const newBranchId = fkUid('br');
  const next = updateBlockById(blocks, targetId, (b) => ({
    ...b,
    branches: [{ id: newBranchId, label: 'Inside', children: [] }],
  }));
  return { next, branchId: newBranchId };
}

export function canUnwrapChildren(blocks: FlowBlock[], targetId: string | null): boolean {
  if (!targetId) return false;
  const found = findBlock(blocks, targetId);
  if (!found?.block.branches) return false;
  return found.block.branches.some((br) => br.children.length > 0);
}

export function unwrapBlockChildren(blocks: FlowBlock[], targetId: string): FlowBlock[] {
  const found = findBlock(blocks, targetId);
  if (!found || !found.block.branches) return blocks;
  const released: FlowBlock[] = [];
  for (const br of found.block.branches) {
    if (br.children.length > 0) released.push(...br.children);
  }
  if (released.length === 0) return blocks;

  const cleared = updateBlockById(blocks, targetId, (b) => {
    if (isSpecialBranchBlock(b.type)) {
      return {
        ...b,
        branches: b.branches?.map((br) => ({ ...br, children: [] })),
      };
    }
    const { branches: _removed, ...rest } = b;
    return rest;
  });

  return mapBranchList(cleared, found.parentBranchId, (list) => {
    const idx = list.findIndex((item) => item.id === targetId);
    if (idx === -1) return list;
    const next = [...list];
    next.splice(idx + 1, 0, ...released);
    return next;
  });
}

export function collectFoldableIds(blocks: FlowBlock[]): string[] {
  const ids: string[] = [];
  for (const b of blocks) {
    if (b.branches && b.branches.length > 0) {
      ids.push(b.id);
      for (const br of b.branches) {
        ids.push(br.id);
        ids.push(...collectFoldableIds(br.children));
      }
    }
  }
  return ids;
}

export function collectUpstreamVariables(
  blocks: FlowBlock[],
  targetId: string,
  seedVars: string[] = []
): string[] {
  const vars = new Set<string>(seedVars.filter(Boolean));
  const scanBlock = (b: FlowBlock) => {
    const c = b.config || {};
    if (b.type === 'user_input' && c.varName) vars.add(c.varName.trim());
    if (b.type === 'set_variable' && c.varName) vars.add(c.varName.trim());
    if (b.type === 'list_append' && c.listVar) vars.add(c.listVar.trim());
    if (b.type === 'repeat_loop' && c.indexVar) vars.add(c.indexVar.trim());
    if (b.type === 'for_each') {
      if (c.itemVar) vars.add(c.itemVar.trim());
      if (c.indexVar) vars.add(c.indexVar.trim());
    }
    if (b.type === 'try_catch' && c.errorVar) vars.add(c.errorVar.trim());
    if (b.type === 'return_value' && c.resultName) vars.add(c.resultName.trim());
    if (b.type === 'db_find_records' && c.firstIdVar) vars.add(c.firstIdVar.trim());
    if (c.saveAs) vars.add(c.saveAs.trim());
  };

  let stopped = false;
  const walk = (list: FlowBlock[]) => {
    for (const b of list) {
      if (stopped) return;
      if (b.id === targetId) {
        stopped = true;
        return;
      }
      scanBlock(b);
      if (b.branches) {
        for (const br of b.branches) {
          walk(br.children);
          if (stopped) return;
        }
      }
    }
  };
  walk(blocks);
  return Array.from(vars).filter(Boolean);
}

export function canIndentBlock(blocks: FlowBlock[], targetId: string | null): boolean {
  if (!targetId) return false;
  const found = findBlock(blocks, targetId);
  return Boolean(found && found.index > 0);
}

export function canEngulfNextBlock(blocks: FlowBlock[], targetId: string | null): boolean {
  if (!targetId) return false;
  const found = findBlock(blocks, targetId);
  return Boolean(found && found.index < found.list.length - 1);
}

export function canOutdentBlock(blocks: FlowBlock[], targetId: string | null): boolean {
  if (!targetId) return false;
  const found = findBlock(blocks, targetId);
  return Boolean(found && found.parentBranchId !== null);
}

export function hasAnyBranches(blocks: FlowBlock[]): boolean {
  return blocks.some((b) => Boolean(b.branches && b.branches.length > 0));
}

export function findBranchById(blocks: FlowBlock[], branchId: string): FlowBranch | null {
  for (const b of blocks) {
    if (b.branches) {
      for (const br of b.branches) {
        if (br.id === branchId) return br;
        const hit = findBranchById(br.children, branchId);
        if (hit) return hit;
      }
    }
  }
  return null;
}

export function wrapBlocksInContainer(
  blocks: FlowBlock[],
  targetIds: string[],
  containerType: Extract<FlowBlockType, 'if_else' | 'try_catch' | 'repeat_loop' | 'for_each'>
): { next: FlowBlock[]; wrappedId: string | null } {
  const unique = Array.from(new Set(targetIds)).filter(Boolean);
  if (unique.length === 0) return { next: blocks, wrappedId: null };
  const firstFound = findBlock(blocks, unique[0]);
  if (!firstFound) return { next: blocks, wrappedId: null };

  // Keep only selected blocks in the same sibling list, ordered by appearance
  const siblingIds = new Set(unique);
  const picked: FlowBlock[] = [];
  let insertIdx = -1;
  for (let i = 0; i < firstFound.list.length; i += 1) {
    const item = firstFound.list[i];
    if (siblingIds.has(item.id)) {
      if (insertIdx === -1) insertIdx = i;
      picked.push(item);
    }
  }
  if (picked.length === 0) return { next: blocks, wrappedId: null };

  const wrapper = createBlock(containerType);
  if (wrapper.branches && wrapper.branches.length > 0) {
    wrapper.branches = wrapper.branches.map((br, idx) =>
      idx === 0 ? { ...br, children: picked } : br
    );
  }

  const next = mapBranchList(blocks, firstFound.parentBranchId, (list) => {
    const out: FlowBlock[] = [];
    let inserted = false;
    for (const item of list) {
      if (siblingIds.has(item.id)) {
        if (!inserted) {
          out.push(wrapper);
          inserted = true;
        }
        continue;
      }
      out.push(item);
    }
    return out;
  });

  return { next, wrappedId: wrapper.id };
}

export function searchBlockIds(blocks: FlowBlock[], query: string): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const hits: string[] = [];
  const walk = (list: FlowBlock[]) => {
    for (const b of list) {
      const hay = [
        b.label,
        b.type,
        b.note || '',
        ...Object.values(b.config || {}),
      ]
        .join(' ')
        .toLowerCase();
      if (hay.includes(q)) hits.push(b.id);
      if (b.branches) {
        for (const br of b.branches) walk(br.children);
      }
    }
  };
  walk(blocks);
  return hits;
}

