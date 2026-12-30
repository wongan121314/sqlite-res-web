/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Check,
  Cloud,
  Copy,
  LogOut,
  Mail,
  RefreshCw,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { LibraryDef, RecordRow } from '../types/database';
import {
  MemberPermissions,
  SharedLibraryIndexEntry,
  SharedLibraryMember,
  formatPermissionSummary,
  formatSharedByLabel,
  formatSharedDate,
  inviteOrUpdateMember,
  leaveSharedLibrary,
  publishLibraryToCloud,
  removeMember,
  signInWithGoogle,
  signOutFirebase,
  subscribeLibraryMembers,
  unshareLibrary,
} from '../services/firestoreSharing';

interface ShareLibraryModalProps {
  library: LibraryDef;
  records: RecordRow[];
  user: User | null;
  isPublished: boolean;
  sharedEntry?: SharedLibraryIndexEntry | null; // non-null if user is an invited member, not owner
  onClose: () => void;
  onPublished?: (libraryId: string) => void;
  onUnshared?: (libraryId: string) => void;
  onLeftShared?: (libraryId: string) => void;
  onCopyStructure?: (library: LibraryDef) => void;
  onNotify?: (message: string) => void;
}

export function ShareLibraryModal({
  library,
  records,
  user,
  isPublished,
  sharedEntry,
  onClose,
  onPublished,
  onUnshared,
  onLeftShared,
  onCopyStructure,
  onNotify,
}: ShareLibraryModalProps) {
  const [members, setMembers] = useState<SharedLibraryMember[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [invitePerms, setInvitePerms] = useState<MemberPermissions>({
    canView: true,
    canAdd: false,
    canEdit: false,
    canDelete: false,
  });
  const [sendEmailNotice, setSendEmailNotice] = useState(true);
  const [lastInvitedMailto, setLastInvitedMailto] = useState<{ email: string; href: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmUnshare, setConfirmUnshare] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const isOwner = !sharedEntry;

  const buildInviteMailto = (email: string, perms: MemberPermissions): string => {
    const cleanEmail = email.trim().toLowerCase();
    const subject = `Fieldbase: "${library.name}" shared with you`;
    const appOrigin = typeof window !== 'undefined' ? window.location.origin : '';
    const body = [
      `Hi,`,
      ``,
      `${user?.email || 'A Fieldbase user'} shared the "${library.name}" library with you on Fieldbase.`,
      `Your access: ${formatPermissionSummary(perms)}`,
      appOrigin ? `Open Fieldbase: ${appOrigin}` : '',
      ``,
      `Sign in with ${cleanEmail} in the Shared section of the sidebar to open it.`,
    ]
      .filter(Boolean)
      .join('\n');
    return `mailto:${cleanEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  const triggerMailto = (href: string) => {
    const a = document.createElement('a');
    a.href = href;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  useEffect(() => {
    if (!user || !isPublished || !isOwner) {
      setMembers([]);
      return;
    }
    setLoadingMembers(true);
    const unsub = subscribeLibraryMembers(
      library.id,
      (list) => {
        setMembers(list);
        setLoadingMembers(false);
      },
      (err) => {
        setLoadingMembers(false);
        setError(err.message || 'Could not load invited members.');
      }
    );
    return () => {
      unsub();
    };
  }, [user, isPublished, isOwner, library.id]);

  const handleSignIn = async () => {
    setError(null);
    setBusy(true);
    try {
      await signInWithGoogle();
      onNotify?.('Signed in with Google.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const [syncingData, setSyncingData] = useState(false);

  const handlePublishFast = async () => {
    if (!user) return;
    setError(null);
    setBusy(true);
    try {
      const id = await publishLibraryToCloud(user, library, records, isPublished, {
        skipRecordsAndFiles: true,
      });
      onPublished?.(id);
      onNotify?.(
        `Sharing enabled for "${library.name}". Members can now be invited — click "Sync local changes" when ready to upload records & files.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not enable sharing.');
    } finally {
      setBusy(false);
    }
  };

  const handleFullSync = async () => {
    if (!user) return;
    setError(null);
    setSyncingData(true);
    try {
      const id = await publishLibraryToCloud(user, library, records, isPublished, {
        skipRecordsAndFiles: false,
      });
      onPublished?.(id);
      onNotify?.(`"${library.name}" records and files are now synced to Firestore.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sync library records & files.');
    } finally {
      setSyncingData(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    setBusy(true);
    try {
      const targetEmail = inviteEmail.trim().toLowerCase();
      await inviteOrUpdateMember(user, library, targetEmail, invitePerms);
      if (sendEmailNotice) {
        const href = buildInviteMailto(targetEmail, invitePerms);
        setLastInvitedMailto({ email: targetEmail, href });
        triggerMailto(href);
        onNotify?.(
          `Invited ${targetEmail} (${formatPermissionSummary(invitePerms)}) and opened email notification.`
        );
      } else {
        setLastInvitedMailto(null);
        onNotify?.(`Invited ${targetEmail} (${formatPermissionSummary(invitePerms)}).`);
      }
      setInviteEmail('');
      setInvitePerms({ canView: true, canAdd: false, canEdit: false, canDelete: false });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send invite.');
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePerm = async (
    member: SharedLibraryMember,
    key: 'canAdd' | 'canEdit' | 'canDelete'
  ) => {
    if (!user) return;
    setError(null);
    try {
      await inviteOrUpdateMember(user, library, member.email, {
        canView: true,
        canAdd: key === 'canAdd' ? !member.canAdd : member.canAdd,
        canEdit: key === 'canEdit' ? !member.canEdit : member.canEdit,
        canDelete: key === 'canDelete' ? !member.canDelete : member.canDelete,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update permissions.');
    }
  };

  const handleRemoveMember = async (member: SharedLibraryMember) => {
    setError(null);
    try {
      await removeMember(library.id, member.memberKey);
      onNotify?.(`Removed ${member.email} from "${library.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove member.');
    }
  };

  const handleUnshare = async () => {
    setError(null);
    setBusy(true);
    try {
      await unshareLibrary(library.id);
      onUnshared?.(library.id);
      onNotify?.(`Stopped sharing "${library.name}". Local copy remains safe on this device.`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not stop sharing.');
    } finally {
      setBusy(false);
    }
  };

  const handleLeave = async () => {
    if (!user || !sharedEntry) return;
    setError(null);
    setBusy(true);
    try {
      await leaveSharedLibrary(user, sharedEntry.libraryId);
      onLeftShared?.(sharedEntry.libraryId);
      onNotify?.(`Left shared library "${sharedEntry.libraryName}".`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not leave library.');
    } finally {
      setBusy(false);
    }
  };

  const permCheckbox = (
    checked: boolean,
    label: string,
    onChange: () => void,
    disabled?: boolean
  ) => (
    <label
      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11.5px] font-medium select-none ${
        checked
          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
          : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
      } ${disabled ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer hover:border-[var(--accent)]/60'}`}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        className="accent-[var(--accent)] w-3 h-3"
      />
      {label}
    </label>
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Share ${library.name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0"
              style={{ backgroundColor: library.color || '#1d5ce0' }}
            >
              <Users className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[15px] font-bold text-[var(--text-primary)] truncate">
                Share &quot;{library.name}&quot;
              </h2>
              <p className="text-[11.5px] text-[var(--text-muted)]">
                Cloud permissions &amp; shared files powered by Firestore
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
            aria-label="Close share dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-[13px]">
          {error && (
            <div className="p-3 rounded-lg bg-[var(--danger-soft)] border border-[var(--danger)]/30 text-[var(--danger)] text-[12px]">
              {error}
            </div>
          )}

          {!user ? (
            <div className="text-center py-6 space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] mx-auto flex items-center justify-center">
                <Shield className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-[15px] font-bold text-[var(--text-primary)]">
                  Sign in with Google to share
                </h3>
                <p className="text-[12.5px] text-[var(--text-muted)] max-w-sm mx-auto">
                  Fieldbase keeps your local libraries private on this device. Sign in to invite
                  other accounts by email with View, Add, Edit, or Delete access.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleSignIn}
                className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Cloud className="w-4 h-4" />
                {busy ? 'Signing in…' : 'Sign in with Google'}
              </button>
            </div>
          ) : sharedEntry ? (
            /* Invited Member View */
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)] space-y-2">
                <div className="flex items-start justify-between gap-2 text-[12px]">
                  <span className="text-[var(--text-muted)] shrink-0">Shared by</span>
                  <span className="text-right font-medium text-[var(--text-primary)] break-all">
                    {formatSharedByLabel(sharedEntry)}
                  </span>
                </div>
                {formatSharedDate(sharedEntry.createdAt, 'full') && (
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="text-[var(--text-muted)] shrink-0">Shared on</span>
                    <span className="text-[var(--text-secondary)] text-right">
                      {formatSharedDate(sharedEntry.createdAt, 'full')}
                    </span>
                  </div>
                )}
                {formatSharedDate(sharedEntry.updatedAt, 'full') &&
                  formatSharedDate(sharedEntry.updatedAt, 'full') !==
                    formatSharedDate(sharedEntry.createdAt, 'full') && (
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="text-[var(--text-muted)] shrink-0">Last updated</span>
                      <span className="text-[var(--text-secondary)] text-right">
                        {formatSharedDate(sharedEntry.updatedAt, 'full')}
                      </span>
                    </div>
                  )}
                <div className="flex items-center justify-between text-[12px]">
                  <span className="text-[var(--text-muted)]">Your access</span>
                  <span className="font-semibold text-[var(--accent)]">
                    {formatPermissionSummary(sharedEntry)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[12px]">
                  <span className="text-[var(--text-muted)]">Signed in as</span>
                  <span className="font-mono text-[var(--text-secondary)]">{user.email}</span>
                </div>
              </div>

              <p className="text-[12px] text-[var(--text-muted)]">
                Changes made by you or other collaborators sync live via Firestore. Only the owner
                can change field structure or invite additional members.
              </p>

              {onCopyStructure && (
                <div className="p-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div>
                    <div className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                      Reuse this structure
                    </div>
                    <p className="text-[11.5px] text-[var(--text-muted)]">
                      Copy the fields and settings into a new private library in your workspace.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onCopyStructure(library);
                      onClose();
                    }}
                    className="h-8 px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy structure
                  </button>
                </div>
              )}

              <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between">
                {!confirmLeave ? (
                  <button
                    type="button"
                    onClick={() => setConfirmLeave(true)}
                    className="h-8 px-3 rounded-lg border border-[var(--border-default)] hover:bg-[var(--danger-soft)] text-[var(--danger)] text-[12px] font-medium cursor-pointer"
                  >
                    Leave shared library
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="text-[12px] text-[var(--danger)] font-medium">Leave now?</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleLeave}
                      className="h-7 px-2.5 rounded-md bg-[var(--danger)] text-white text-[11.5px] font-semibold cursor-pointer"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmLeave(false)}
                      className="h-7 px-2.5 rounded-md border border-[var(--border-default)] text-[11.5px] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="h-8 px-3.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[12.5px] font-medium cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            /* Owner View */
            <>
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[12px]">
                <span className="truncate text-[var(--text-secondary)]">
                  Signed in as <strong className="font-mono text-[var(--text-primary)]">{user.email}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => void signOutFirebase()}
                  className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3 h-3" /> Sign out
                </button>
              </div>

              {!isPublished ? (
                <div className="p-4 rounded-xl border border-dashed border-[var(--accent)]/40 bg-[var(--accent-soft)]/40 space-y-3 text-center">
                  <p className="text-[12.5px] text-[var(--text-primary)]">
                    This library is currently <strong>local only</strong> ({records.length} record
                    {records.length === 1 ? '' : 's'}). Enable sharing now to add members right away
                    &mdash; records and files are <strong>not</strong> synced until you click{' '}
                    <strong>Sync local changes</strong>.
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handlePublishFast}
                    className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <Cloud className="w-4 h-4" />
                    {busy ? 'Enabling sharing…' : 'Enable Cloud Sharing'}
                  </button>
                </div>
              ) : (
                <>
                  {/* Fast Invite / Manual Sync Notice */}
                  <div className="p-3 rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)]/60 text-[12px] text-[var(--text-primary)] flex items-start gap-2">
                    <Cloud className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
                    <div className="leading-snug">
                      <span className="font-semibold">Fast member setup:</span> Inviting or loading
                      members does <strong>not</strong> sync local records or files yet. Click{' '}
                      <strong>Sync local changes</strong> below whenever you are ready to push your
                      data and attachments.
                    </div>
                  </div>

                  {/* Invite Form */}
                  <form onSubmit={handleInvite} className="space-y-2.5 p-3.5 rounded-xl bg-[var(--bg-subtle)]/70 border border-[var(--border-default)]">
                    <div className="text-[11.5px] font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                      <UserPlus className="w-3.5 h-3.5 text-[var(--accent)]" /> Invite by email
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="email"
                        required
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                        placeholder="colleague@example.com"
                        className="flex-1 h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                      />
                      <button
                        type="submit"
                        disabled={busy || !inviteEmail.trim()}
                        className="h-8 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {busy ? 'Adding…' : 'Invite'}
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {permCheckbox(true, 'View', () => {}, true)}
                      {permCheckbox(invitePerms.canAdd, 'Add', () =>
                        setInvitePerms((p) => ({ ...p, canAdd: !p.canAdd }))
                      )}
                      {permCheckbox(invitePerms.canEdit, 'Edit', () =>
                        setInvitePerms((p) => ({ ...p, canEdit: !p.canEdit }))
                      )}
                      {permCheckbox(invitePerms.canDelete, 'Delete', () =>
                        setInvitePerms((p) => ({ ...p, canDelete: !p.canDelete }))
                      )}
                    </div>
                    <label className="flex items-center gap-2 pt-0.5 text-[12px] text-[var(--text-secondary)] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={sendEmailNotice}
                        onChange={(e) => setSendEmailNotice(e.target.checked)}
                        className="accent-[var(--accent)] w-3.5 h-3.5"
                      />
                      <Mail className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                      <span>Send email notification to recipient</span>
                    </label>
                    {lastInvitedMailto && (
                      <div className="text-[11.5px] text-[var(--text-muted)] flex flex-wrap items-center gap-2 pt-0.5">
                        <span>Email app didn&apos;t open for {lastInvitedMailto.email}?</span>
                        <a
                          href={lastInvitedMailto.href}
                          className="text-[var(--accent)] font-medium hover:underline inline-flex items-center gap-1"
                        >
                          <Mail className="w-3 h-3" /> Open notification email
                        </a>
                      </div>
                    )}
                  </form>

                  {/* Members List */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                      <span>Invited Accounts ({members.length})</span>
                      <button
                        type="button"
                        disabled={syncingData || busy}
                        onClick={handleFullSync}
                        className="normal-case tracking-normal text-[var(--accent)] hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        title="Manually push latest local schema, records & attachments to Firestore"
                      >
                        <RefreshCw className={`w-3 h-3 ${syncingData ? 'animate-spin' : ''}`} />
                        {syncingData ? 'Syncing records & files…' : 'Sync local changes'}
                      </button>
                    </div>

                    {loadingMembers && members.length === 0 ? (
                      <div className="py-4 text-center text-[12px] text-[var(--text-muted)]">
                        Loading members…
                      </div>
                    ) : members.length === 0 ? (
                      <div className="py-4 text-center text-[12px] text-[var(--text-faint)] border border-dashed border-[var(--border-default)] rounded-xl">
                        No one invited yet. Enter an email above to share this library.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {members.map((m) => (
                          <div
                            key={m.memberKey}
                            className="p-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[12px] font-medium text-[var(--text-primary)] truncate">
                                {m.email}
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                <a
                                  href={buildInviteMailto(m.email, m)}
                                  className="p-1 rounded text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent)]"
                                  title={`Email notification to ${m.email}`}
                                  aria-label={`Email notification to ${m.email}`}
                                >
                                  <Mail className="w-3.5 h-3.5" />
                                </a>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveMember(m)}
                                  className="p-1 rounded text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] cursor-pointer"
                                  title={`Remove ${m.email}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {permCheckbox(true, 'View', () => {}, true)}
                              {permCheckbox(m.canAdd, 'Add', () => void handleTogglePerm(m, 'canAdd'))}
                              {permCheckbox(m.canEdit, 'Edit', () => void handleTogglePerm(m, 'canEdit'))}
                              {permCheckbox(m.canDelete, 'Delete', () => void handleTogglePerm(m, 'canDelete'))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Footer Actions */}
                  <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
                    {!confirmUnshare ? (
                      <button
                        type="button"
                        onClick={() => setConfirmUnshare(true)}
                        className="h-8 px-3 rounded-lg border border-[var(--border-default)] hover:bg-[var(--danger-soft)] text-[var(--danger)] text-[12px] font-medium cursor-pointer"
                      >
                        Stop sharing
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="text-[11.5px] text-[var(--danger)] font-medium">
                          Remove cloud copy &amp; all invites?
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleUnshare}
                          className="h-7 px-2.5 rounded-md bg-[var(--danger)] text-white text-[11.5px] font-semibold cursor-pointer"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmUnshare(false)}
                          className="h-7 px-2.5 rounded-md border border-[var(--border-default)] text-[11.5px] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={onClose}
                      className="h-8 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" /> Done
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
