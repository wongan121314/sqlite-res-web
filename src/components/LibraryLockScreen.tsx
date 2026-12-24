/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock } from 'lucide-react';
import { LibraryDef } from '../types/database';
import { verifyLibraryPassword } from '../utils/security';

export function LibraryLockScreen({
  library,
  onUnlock,
  onBackHome,
}: {
  library: LibraryDef;
  onUnlock: () => void;
  onBackHome: () => void;
}) {
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError('Enter the library password.');
      return;
    }
    setChecking(true);
    setError(null);
    const ok = await verifyLibraryPassword(password, library.passwordHash || '');
    setChecking(false);
    if (ok) {
      setPassword('');
      onUnlock();
    } else {
      setError('Incorrect password. Please try again.');
    }
  };

  return (
    <div className="flex-1 flex items-center justify-center p-6 bg-[var(--bg-canvas)]">
      <div className="w-full max-w-sm rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-6 shadow-sm space-y-5">
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-[18px] font-bold text-[var(--text-primary)]">{library.name}</h1>
          <p className="text-[13px] text-[var(--text-muted)]">
            This library is password protected. Enter the password to view or edit records.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="relative">
            <KeyRound className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-faint)] pointer-events-none" />
            <input
              type={show ? 'text' : 'password'}
              autoFocus
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError(null);
              }}
              placeholder="Library password"
              className="w-full h-10 pl-9 pr-10 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[14px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft)]"
            />
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              aria-label={show ? 'Hide password' : 'Show password'}
            >
              {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {error && (
            <p className="text-[12.5px] text-[var(--danger)]">{error}</p>
          )}

          <button
            type="submit"
            disabled={checking}
            className="w-full h-10 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white text-[13.5px] font-semibold"
          >
            {checking ? 'Checking...' : 'Unlock Library'}
          </button>
        </form>

        <button
          type="button"
          onClick={onBackHome}
          className="w-full text-[12.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        >
          Back to All Libraries
        </button>
      </div>
    </div>
  );
}
