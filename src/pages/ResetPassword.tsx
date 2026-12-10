import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { evaluatePasswordStrength } from '../utils/validation';

export function ResetPassword() {
  const { updatePassword } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const strength = evaluatePasswordStrength(password);
    if (!strength.isValid) {
      setError('Use at least 8 characters with uppercase, lowercase, number, and symbol.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await updatePassword(password);
      showToast({
        title: 'Password Updated',
        description: 'You can now continue with your new password.',
        variant: 'success',
      });
      navigate('/dashboard/buyer', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-10rem)] max-w-md items-center px-4 py-12">
      <div className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-8 shadow-xl">
        <div className="mb-6 text-center">
          <KeyRound className="mx-auto h-10 w-10 text-[var(--brand-blue)]" aria-hidden="true" />
          <h1 className="mt-3 text-2xl font-extrabold">Set a New Password</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Choose a strong password to protect your BidBattle account.
          </p>
        </div>

        {error && (
          <div role="alert" className="mb-4 rounded-xl bg-[var(--status-danger-bg)] p-3 text-sm text-[var(--status-danger)]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="reset-pw" className="mb-1.5 block text-sm font-semibold">
              New Password
            </label>
            <input
              id="reset-pw"
              type="password"
              autoComplete="new-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-4 py-2.5"
            />
          </div>
          <div>
            <label htmlFor="reset-pw-confirm" className="mb-1.5 block text-sm font-semibold">
              Confirm New Password
            </label>
            <input
              id="reset-pw-confirm"
              type="password"
              autoComplete="new-password"
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-4 py-2.5"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-[var(--brand-blue)] py-3 text-sm font-bold text-white hover:bg-[var(--brand-blue-hover)] disabled:opacity-60"
          >
            {submitting ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      </div>
    </div>
  );
}
