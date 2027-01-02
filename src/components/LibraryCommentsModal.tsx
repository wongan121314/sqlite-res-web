/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Check,
  Cloud,
  Download,
  FileText,
  Loader2,
  MessageSquare,
  Mic,
  Paperclip,
  Pencil,
  Send,
  Square,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { LibraryDef } from '../types/database';
import { formatBytes } from './MediaPickers';
import {
  LibraryComment,
  MAX_COMMENT_FILE_BYTES,
  MAX_COMMENT_VOICE_BYTES,
  commentTimestampToDate,
  deleteLibraryComment,
  downloadLibraryCommentAttachment,
  postLibraryComment,
  signInWithGoogle,
  subscribeLibraryComments,
  updateLibraryCommentText,
} from '../services/firestoreSharing';
import { StudioMentionDropdown, renderTextWithStudioMentions } from './StudioMentionPicker';

interface LibraryCommentsModalProps {
  library: LibraryDef;
  sharedLibraryId?: string;
  user: User | null;
  isOwner: boolean;
  initialDraft?: string;
  onClose: () => void;
  onOpenShare?: () => void;
  onNotify?: (message: string) => void;
}

const SAFE_VOICE_AUTO_STOP_BYTES = MAX_COMMENT_VOICE_BYTES - 48 * 1024; // ~1.95 MB, guaranteed < 2 MB

function formatCommentTime(comment: LibraryComment): string {
  const d = commentTimestampToDate(comment.createdAt);
  if (!d) return 'Sending…';
  try {
    const now = new Date();
    const sameDay =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    if (sameDay) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) +
      ' · ' +
      d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function LibraryCommentsModal({
  library,
  sharedLibraryId,
  user,
  isOwner,
  initialDraft,
  onClose,
  onOpenShare,
  onNotify,
}: LibraryCommentsModalProps) {
  const [comments, setComments] = useState<LibraryComment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [text, setText] = useState(initialDraft || '');

  useEffect(() => {
    if (initialDraft) {
      setText(initialDraft);
    }
  }, [initialDraft]);
  const [pendingAttachment, setPendingAttachment] = useState<{
    kind: 'voice' | 'file';
    blob: Blob;
    name: string;
    mime: string;
    previewUrl?: string;
  } | null>(null);
  const [sending, setSending] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [savingEditId, setSavingEditId] = useState<string | null>(null);

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [recBytes, setRecBytes] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const autoStoppedRef = useRef(false);

  // Cached attachment object URLs by commentId
  const [resolvedUrls, setResolvedUrls] = useState<Record<string, string>>({});
  const [loadingAttIds, setLoadingAttIds] = useState<Set<string>>(new Set());
  const resolvedUrlsRef = useRef<Record<string, string>>({});
  resolvedUrlsRef.current = resolvedUrls;

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const cleanupRecorder = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
    setRecording(false);
    setRecBytes(0);
  };

  useEffect(() => {
    return () => {
      cleanupRecorder();
      Object.values(resolvedUrlsRef.current).forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  useEffect(() => {
    return () => {
      if (pendingAttachment?.previewUrl) {
        URL.revokeObjectURL(pendingAttachment.previewUrl);
      }
    };
  }, [pendingAttachment]);

  useEffect(() => {
    if (!sharedLibraryId || !user) {
      setComments([]);
      return;
    }
    setLoading(true);
    setError(null);
    const unsub = subscribeLibraryComments(
      sharedLibraryId,
      (list) => {
        setComments(list);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        setError(err.message || 'Could not load conversation.');
      }
    );
    return () => unsub();
  }, [sharedLibraryId, user]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [comments.length]);

  // Auto-decode small inline attachments so voice notes & thumbnails play immediately
  useEffect(() => {
    if (!sharedLibraryId) return;
    let cancelled = false;
    const decodeInline = async () => {
      for (const c of comments) {
        if (c.attachmentKind === 'none') continue;
        if (resolvedUrlsRef.current[c.commentId]) continue;
        if (c.chunkCount === 0 && c.inlineData) {
          const res = await downloadLibraryCommentAttachment(sharedLibraryId, c).catch(() => null);
          if (res && !cancelled && !resolvedUrlsRef.current[c.commentId]) {
            const url = URL.createObjectURL(res.blob);
            setResolvedUrls((prev) => ({ ...prev, [c.commentId]: url }));
          }
        }
      }
    };
    void decodeInline();
    return () => {
      cancelled = true;
    };
  }, [comments, sharedLibraryId]);

  const handleResolveAttachment = async (comment: LibraryComment): Promise<string | null> => {
    if (!sharedLibraryId) return null;
    if (resolvedUrls[comment.commentId]) return resolvedUrls[comment.commentId];
    setLoadingAttIds((prev) => {
      const next = new Set(prev);
      next.add(comment.commentId);
      return next;
    });
    try {
      const res = await downloadLibraryCommentAttachment(sharedLibraryId, comment);
      if (!res) {
        setError('Attachment could not be loaded.');
        return null;
      }
      const url = URL.createObjectURL(res.blob);
      setResolvedUrls((prev) => ({ ...prev, [comment.commentId]: url }));
      return url;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load attachment.');
      return null;
    } finally {
      setLoadingAttIds((prev) => {
        const next = new Set(prev);
        next.delete(comment.commentId);
        return next;
      });
    }
  };

  const handleDownloadAttachment = async (comment: LibraryComment) => {
    const url = await handleResolveAttachment(comment);
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = comment.attachmentName || 'attachment';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const startVoiceRecording = async () => {
    setError(null);
    autoStoppedRef.current = false;
    if (!navigator.mediaDevices || typeof MediaRecorder === 'undefined') {
      setError('Voice recording is unavailable in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      let totalBytes = 0;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;

      setRecording(true);
      setRecSeconds(0);
      setRecBytes(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
          totalBytes += ev.data.size;
          setRecBytes(totalBytes);
          if (
            totalBytes >= SAFE_VOICE_AUTO_STOP_BYTES &&
            !autoStoppedRef.current &&
            recorder.state !== 'inactive'
          ) {
            autoStoppedRef.current = true;
            try {
              recorder.stop();
            } catch {
              // ignore
            }
          }
        }
      };

      recorder.onstop = () => {
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        cleanupRecorder();
        if (blob.size <= 0) {
          setError('Recorded voice note was empty.');
          return;
        }
        if (blob.size >= MAX_COMMENT_VOICE_BYTES) {
          setError('Voice note must be less than 2 MB.');
          return;
        }
        const ext = finalMime.includes('mp4') ? 'm4a' : 'webm';
        const previewUrl = URL.createObjectURL(blob);
        setPendingAttachment({
          kind: 'voice',
          blob,
          name: `voice_${Date.now()}.${ext}`,
          mime: finalMime,
          previewUrl,
        });
        if (autoStoppedRef.current) {
          onNotify?.('Voice recording stopped just under the 2 MB limit.');
        }
      };

      recorder.start(400);
      timerRef.current = window.setInterval(() => setRecSeconds((s) => s + 1), 1000);
    } catch {
      setError('Microphone permission denied or unavailable.');
      cleanupRecorder();
    }
  };

  const stopVoiceRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const handlePickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size >= MAX_COMMENT_FILE_BYTES) {
      setError(`"${file.name}" (${formatBytes(file.size)}) must be less than 5 MB.`);
      return;
    }
    if (file.size <= 0) {
      setError('Selected file is empty.');
      return;
    }
    const mime = file.type || 'application/octet-stream';
    const previewUrl = mime.startsWith('image/') || mime.startsWith('audio/')
      ? URL.createObjectURL(file)
      : undefined;
    setPendingAttachment({
      kind: 'file',
      blob: file,
      name: file.name,
      mime,
      previewUrl,
    });
  };

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!user || !sharedLibraryId || sending) return;
    if (!text.trim() && !pendingAttachment) return;
    if (recording) {
      stopVoiceRecording();
      return;
    }
    setError(null);
    setSending(true);
    try {
      await postLibraryComment(user, sharedLibraryId, {
        text,
        attachment: pendingAttachment
          ? {
              kind: pendingAttachment.kind,
              blob: pendingAttachment.blob,
              name: pendingAttachment.name,
              mime: pendingAttachment.mime,
            }
          : null,
      });
      setText('');
      setPendingAttachment(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (comment: LibraryComment) => {
    if (!sharedLibraryId || deletingId) return;
    setError(null);
    setDeletingId(comment.commentId);
    try {
      await deleteLibraryComment(sharedLibraryId, comment);
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete message.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleStartEdit = (comment: LibraryComment) => {
    setError(null);
    setConfirmDeleteId(null);
    setEditingId(comment.commentId);
    setEditingText(comment.text || '');
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditingText('');
  };

  const handleSaveEdit = async (comment: LibraryComment) => {
    if (!sharedLibraryId || savingEditId) return;
    setError(null);
    setSavingEditId(comment.commentId);
    try {
      await updateLibraryCommentText(sharedLibraryId, comment, editingText);
      setEditingId(null);
      setEditingText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update message.');
    } finally {
      setSavingEditId(null);
    }
  };

  const recPercent = Math.min(100, Math.round((recBytes / MAX_COMMENT_VOICE_BYTES) * 100));
  const formatSecs = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Chat for ${library.name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-2xl overflow-hidden flex flex-col max-h-[88vh] h-[640px]">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0"
              style={{ backgroundColor: library.color || '#1d5ce0' }}
            >
              <MessageSquare className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[14.5px] font-bold text-[var(--text-primary)] truncate">
                {library.name} · Team Chat
              </h2>
              <p className="text-[11.5px] text-[var(--text-muted)] truncate">
                Owner &amp; collaborators · Voice &lt; 2 MB · Files &lt; 5 MB
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
            aria-label="Close team chat"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {!user ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
              <Cloud className="w-6 h-6" />
            </div>
            <h3 className="text-[15px] font-bold text-[var(--text-primary)]">
              Sign in to join team chat
            </h3>
            <p className="text-[12.5px] text-[var(--text-muted)] max-w-sm">
              Sign in with your Google account to read and send messages, voice notes, and files in
              this shared library.
            </p>
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Cloud className="w-4 h-4" /> Sign in with Google
            </button>
          </div>
        ) : !sharedLibraryId ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
              <Users className="w-6 h-6" />
            </div>
            <h3 className="text-[15px] font-bold text-[var(--text-primary)]">
              Share library to start chatting
            </h3>
            <p className="text-[12.5px] text-[var(--text-muted)] max-w-sm">
              Enable sharing on &ldquo;{library.name}&rdquo; so owners and invited members can chat
              together with text, voice notes (&lt; 2 MB), and files (&lt; 5 MB).
            </p>
            {onOpenShare && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenShare();
                }}
                className="h-9 px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Users className="w-4 h-4" /> Open Share Settings
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Message list */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[var(--bg-canvas)]">
              {error && (
                <div className="p-2.5 rounded-lg bg-[var(--danger-soft)] border border-[var(--danger)]/30 text-[var(--danger)] text-[12px]">
                  {error}
                </div>
              )}

              {loading ? (
                <div className="py-12 flex items-center justify-center gap-2 text-[12.5px] text-[var(--text-muted)]">
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                  Loading messages…
                </div>
              ) : comments.length === 0 ? (
                <div className="py-14 text-center space-y-1.5">
                  <MessageSquare className="w-8 h-8 text-[var(--text-faint)] mx-auto" />
                  <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                    No messages yet
                  </p>
                  <p className="text-[12px] text-[var(--text-muted)] max-w-xs mx-auto">
                    Start a conversation with everyone who has access to this library.
                  </p>
                </div>
              ) : (
                comments.map((c) => {
                  const isMine = c.authorUid === user.uid;
                  const canDelete = isOwner || isMine;
                  const url = resolvedUrls[c.commentId];
                  const isLoadingAtt = loadingAttIds.has(c.commentId);
                  const isImage =
                    c.attachmentKind === 'file' && (c.attachmentMime || '').startsWith('image/');
                  const isAudio =
                    c.attachmentKind === 'voice' ||
                    (c.attachmentKind === 'file' && (c.attachmentMime || '').startsWith('audio/'));

                  return (
                    <div
                      key={c.commentId}
                      className={`flex flex-col gap-1 ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      <div className="flex items-center gap-1.5 px-1 text-[11px] text-[var(--text-muted)]">
                        <span className="font-semibold text-[var(--text-secondary)]">
                          {isMine ? 'You' : c.authorName}
                        </span>
                        <span className="opacity-70 hidden sm:inline">({c.authorEmail})</span>
                        <span>·</span>
                        <span>{formatCommentTime(c)}</span>
                        {c.editedAt && <span className="italic opacity-75">(edited)</span>}
                      </div>

                      <div
                        className={`group relative max-w-[85%] rounded-2xl px-3.5 py-2.5 border text-[13px] space-y-2 ${
                          isMine
                            ? 'bg-[var(--accent-soft)] border-[var(--accent)]/30 text-[var(--text-primary)] rounded-tr-sm'
                            : 'bg-[var(--bg-surface)] border-[var(--border-default)] text-[var(--text-primary)] rounded-tl-sm'
                        }`}
                      >
                        {editingId === c.commentId ? (
                          <div className="space-y-2 min-w-[210px] sm:min-w-[260px]">
                            <textarea
                              rows={2}
                              autoFocus
                              value={editingText}
                              onChange={(e) => setEditingText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey) {
                                  e.preventDefault();
                                  void handleSaveEdit(c);
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  handleCancelEdit();
                                }
                              }}
                              placeholder={
                                c.attachmentKind === 'none'
                                  ? 'Message text…'
                                  : 'Optional caption…'
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--accent)] bg-[var(--bg-surface)] text-[13px] text-[var(--text-primary)] outline-none resize-y"
                            />
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={savingEditId === c.commentId}
                                onClick={handleCancelEdit}
                                className="h-7 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[11.5px] font-medium text-[var(--text-secondary)] cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={
                                  savingEditId === c.commentId ||
                                  (c.attachmentKind === 'none' && !editingText.trim())
                                }
                                onClick={() => void handleSaveEdit(c)}
                                className="h-7 px-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                {savingEditId === c.commentId ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Check className="w-3 h-3" />
                                )}
                                Save
                              </button>
                            </div>
                          </div>
                        ) : (
                          c.text && (
                            <p className="whitespace-pre-wrap break-words leading-relaxed">{renderTextWithStudioMentions(c.text)}</p>
                          )
                        )}

                        {c.attachmentKind !== 'none' && (
                          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-2.5 space-y-2">
                            <div className="flex items-center justify-between gap-2 text-[12px]">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {c.attachmentKind === 'voice' ? (
                                  <Mic className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                                ) : (
                                  <FileText className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                                )}
                                <span className="font-medium truncate">
                                  {c.attachmentName || 'Attachment'}
                                </span>
                                {typeof c.attachmentSize === 'number' && (
                                  <span className="text-[11px] font-mono text-[var(--text-muted)] shrink-0">
                                    ({formatBytes(c.attachmentSize)})
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                disabled={isLoadingAtt}
                                onClick={() => void handleDownloadAttachment(c)}
                                className="inline-flex items-center gap-1 text-[11.5px] text-[var(--accent)] hover:underline shrink-0 cursor-pointer disabled:opacity-50"
                                title="Download attachment"
                              >
                                {isLoadingAtt ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Download className="w-3 h-3" />
                                )}
                                Save
                              </button>
                            </div>

                            {isAudio && (
                              url ? (
                                <audio controls src={url} className="w-full max-w-[280px] h-8" />
                              ) : (
                                <button
                                  type="button"
                                  disabled={isLoadingAtt}
                                  onClick={() => void handleResolveAttachment(c)}
                                  className="h-7 px-2.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[11.5px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                >
                                  {isLoadingAtt ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Mic className="w-3 h-3 text-[var(--accent)]" />
                                  )}
                                  Load &amp; Play Voice
                                </button>
                              )
                            )}

                            {isImage && (
                              url ? (
                                <img
                                  src={url}
                                  alt={c.attachmentName || 'Image'}
                                  className="max-h-48 rounded-lg border border-[var(--border-subtle)] object-contain"
                                />
                              ) : (
                                <button
                                  type="button"
                                  disabled={isLoadingAtt}
                                  onClick={() => void handleResolveAttachment(c)}
                                  className="h-7 px-2.5 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[11.5px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                >
                                  {isLoadingAtt ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
                                  Load Image Preview
                                </button>
                              )
                            )}
                          </div>
                        )}

                        {(isMine || canDelete) && editingId !== c.commentId && (
                          <div className="flex items-center justify-end gap-2.5 pt-0.5">
                            {isMine && (
                              <button
                                type="button"
                                disabled={deletingId === c.commentId || savingEditId === c.commentId}
                                onClick={() => handleStartEdit(c)}
                                className="text-[11px] text-[var(--text-muted)] hover:text-[var(--accent)] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                title="Edit message"
                              >
                                <Pencil className="w-3 h-3" />
                                Edit
                              </button>
                            )}
                            {canDelete && (
                              confirmDeleteId === c.commentId ? (
                                <span className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={deletingId === c.commentId}
                                    onClick={() => void handleDelete(c)}
                                    className="text-[11px] font-semibold text-[var(--danger)] hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                  >
                                    {deletingId === c.commentId && (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    )}
                                    Confirm delete
                                  </button>
                                  <button
                                    type="button"
                                    disabled={deletingId === c.commentId}
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={deletingId === c.commentId}
                                  onClick={() => setConfirmDeleteId(c.commentId)}
                                  className="text-[11px] text-[var(--text-muted)] hover:text-[var(--danger)] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                  title="Delete message"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  Delete
                                </button>
                              )
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={listEndRef} />
            </div>

            {/* Composer */}
            <form
              onSubmit={handleSend}
              className="p-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-2 shrink-0"
            >
              {recording && (
                <div className="p-2.5 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)]/50 space-y-1.5">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--danger)]">
                      <span className="w-2 h-2 rounded-full bg-[var(--danger)] animate-pulse" />
                      Recording voice… {formatSecs(recSeconds)}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                      {formatBytes(recBytes)} / 2.00 MB ({recPercent}%)
                    </span>
                  </div>
                  <progress
                    value={recBytes}
                    max={MAX_COMMENT_VOICE_BYTES}
                    className="w-full h-1.5 rounded overflow-hidden accent-[var(--accent)]"
                  />
                </div>
              )}

              {pendingAttachment && !recording && (
                <div className="p-2.5 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/40 flex items-center justify-between gap-2 text-[12px]">
                  <div className="flex items-center gap-2 min-w-0">
                    {pendingAttachment.kind === 'voice' ? (
                      <Mic className="w-4 h-4 text-[var(--accent)] shrink-0" />
                    ) : (
                      <FileText className="w-4 h-4 text-[var(--accent)] shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="font-medium text-[var(--text-primary)] truncate">
                        {pendingAttachment.name}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] font-mono">
                        {formatBytes(pendingAttachment.blob.size)} · Ready to send
                      </div>
                    </div>
                  </div>
                  {pendingAttachment.kind === 'voice' && pendingAttachment.previewUrl && (
                    <audio controls src={pendingAttachment.previewUrl} className="h-7 max-w-[160px]" />
                  )}
                  <button
                    type="button"
                    onClick={() => setPendingAttachment(null)}
                    className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer shrink-0"
                    title="Remove attachment"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <StudioMentionDropdown value={text} onSelect={setText} />

              <div className="flex items-end gap-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  onChange={handlePickFile}
                  className="sr-only"
                />
                <button
                  type="button"
                  disabled={sending || recording}
                  onClick={() => fileInputRef.current?.click()}
                  title="Attach file (less than 5 MB)"
                  aria-label="Attach file"
                  className="h-9 w-9 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45"
                >
                  <Paperclip className="w-4 h-4" />
                </button>

                {!recording ? (
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => void startVoiceRecording()}
                    title="Record voice note (less than 2 MB)"
                    aria-label="Record voice note"
                    className="h-9 w-9 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--accent)] inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45"
                  >
                    <Mic className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopVoiceRecording}
                    title="Stop voice recording"
                    aria-label="Stop voice recording"
                    className="h-9 px-2.5 rounded-lg bg-[var(--danger)] text-white text-[12px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5" />
                    Stop
                  </button>
                )}

                <textarea
                  rows={1}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  placeholder="Write a message to team… (Enter to send)"
                  className="flex-1 min-w-0 min-h-[36px] max-h-24 px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] resize-none"
                />

                <button
                  type="submit"
                  disabled={sending || recording || (!text.trim() && !pendingAttachment)}
                  className="h-9 px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-45"
                >
                  {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span className="hidden sm:inline">Send</span>
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
