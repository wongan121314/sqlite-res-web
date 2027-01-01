/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { FlowBlock } from './types';

export interface BlockValidationIssue {
  severity: 'error' | 'warning';
  message: string;
}

const VAR_RE = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;

function extractReferencedVars(block: FlowBlock): string[] {
  const refs = new Set<string>();
  const c = block.config || {};
  for (const [k, v] of Object.entries(c)) {
    // Skip target variable name fields (these declare vars, not read them)
    if (k === 'saveAs' || k === 'varName' || k === 'indexVar' || k === 'itemVar' || k === 'errorVar' || k === 'resultName' || k === 'firstIdVar') {
      continue;
    }
    if (typeof v !== 'string') continue;
    let m: RegExpExecArray | null;
    VAR_RE.lastIndex = 0;
    while ((m = VAR_RE.exec(v)) !== null) {
      if (m[1]) refs.add(m[1]);
    }
  }
  return Array.from(refs);
}

function registerDeclaredVars(block: FlowBlock, defined: Set<string>): void {
  const c = block.config || {};
  if (block.type === 'user_input' && c.varName) defined.add(c.varName.trim());
  if (block.type === 'set_variable' && c.varName) defined.add(c.varName.trim());
  if (block.type === 'list_append' && c.listVar) defined.add(c.listVar.trim());
  if (block.type === 'repeat_loop' && c.indexVar) defined.add(c.indexVar.trim());
  if (block.type === 'for_each') {
    if (c.itemVar) defined.add(c.itemVar.trim());
    if (c.indexVar) defined.add(c.indexVar.trim());
  }
  if (block.type === 'try_catch' && c.errorVar) defined.add(c.errorVar.trim());
  if (block.type === 'return_value' && c.resultName) defined.add(c.resultName.trim());
  if (block.type === 'db_find_records' && c.firstIdVar) defined.add(c.firstIdVar.trim());
  if (c.saveAs) defined.add(c.saveAs.trim());
}

export function validateWorkflowBlocks(
  blocks: FlowBlock[],
  seedVars: string[] = [],
  otherWorkflowIds: string[] = [],
  vaultSecretNames: string[] = []
): Record<string, BlockValidationIssue[]> {
  const issues: Record<string, BlockValidationIssue[]> = {};
  const knownVault = new Set(vaultSecretNames.map((n) => n.trim()).filter(Boolean));
  const wfIdSet = new Set(otherWorkflowIds);

  const push = (blockId: string, issue: BlockValidationIssue) => {
    if (!issues[blockId]) issues[blockId] = [];
    issues[blockId].push(issue);
  };

  const walk = (list: FlowBlock[], incomingDefined: Set<string>) => {
    const defined = new Set(incomingDefined);
    let terminated = false;

    for (const block of list) {
      if (terminated && !block.muted) {
        push(block.id, {
          severity: 'warning',
          message: 'Unreachable block — sits after Stop, Return, or Break.',
        });
      }

      const c = block.config || {};

      // Required field checks
      if (!block.muted) {
        if (block.type === 'http_request' && !(c.url || '').trim()) {
          push(block.id, { severity: 'error', message: 'Missing request URL.' });
        }
        if (block.type === 'http_request' && c.authSecret && !knownVault.has(c.authSecret.trim())) {
          push(block.id, {
            severity: 'error',
            message: `Auth Vault token "${c.authSecret}" not found.`,
          });
        }
        if (
          (block.type === 'db_create_record' ||
            block.type === 'db_update_record' ||
            block.type === 'db_delete_record' ||
            block.type === 'db_find_records') &&
          !(c.libraryId || c.libraryName || '').trim()
        ) {
          push(block.id, { severity: 'error', message: 'Select a target library.' });
        }
        if (block.type === 'db_update_record' && !(c.fieldKey || '').trim()) {
          push(block.id, { severity: 'error', message: 'Select a field to update.' });
        }
        if (block.type === 'call_workflow') {
          if (!(c.targetWorkflowId || '').trim()) {
            push(block.id, { severity: 'error', message: 'Choose a workflow to call.' });
          } else if (otherWorkflowIds.length > 0 && !wfIdSet.has(c.targetWorkflowId.trim())) {
            push(block.id, { severity: 'warning', message: 'Target workflow no longer exists.' });
          }
        }
        if (block.type === 'set_variable' && !(c.varName || '').trim()) {
          push(block.id, { severity: 'error', message: 'Variable name is required.' });
        }
        if (block.type === 'user_input' && !(c.varName || '').trim()) {
          push(block.id, { severity: 'error', message: 'Input variable name is required.' });
        }
        if (block.type === 'notification' && !(c.message || c.title || '').trim()) {
          push(block.id, { severity: 'warning', message: 'Notification message is empty.' });
        }

        // Referenced {{variables}} check
        const refs = extractReferencedVars(block);
        for (const ref of refs) {
          if (ref.startsWith('vault.')) {
            const secretKey = ref.slice(6);
            if (!knownVault.has(secretKey)) {
              push(block.id, {
                severity: 'error',
                message: `Unknown Vault token "{{${ref}}}". Add it in Auth Vault.`,
              });
            }
            continue;
          }
          // Skip dynamic runtime namespaces
          if (ref.startsWith('event.') || ref.startsWith('record.')) continue;
          if (!defined.has(ref)) {
            push(block.id, {
              severity: 'warning',
              message: `Variable "{{${ref}}}" may not be set yet.`,
            });
          }
        }
      }

      // Register variables declared by this block (loop/try vars apply inside branches)
      registerDeclaredVars(block, defined);

      if (block.branches) {
        for (const br of block.branches) {
          walk(br.children, new Set(defined));
        }
      }

      if (
        !block.muted &&
        (block.type === 'stop_flow' || block.type === 'return_value' || block.type === 'break_continue')
      ) {
        terminated = true;
      }
    }
  };

  walk(blocks, new Set(seedVars.filter(Boolean)));
  return issues;
}
