import React, { useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Gavel, KeyRound, Lock, Mail } from 'lucide-react';
import { GOOGLE_OAUTH_REDIRECT_KEY, useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { validateEmail } from '../utils/validation';

export function Login() {
  const { signIn, signInWithGoogle, sendPasswordReset } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const fromPath = (location.state as { from?: string } | null)?.from;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});

  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [sendingReset, setSendingReset] = useState(false);

  const emailRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);
  const emailErrorId = useId();
  const passwordErrorId = useId();

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setGoogleSubmitting(true);

    try {
      window.sessionStorage.setItem(GOOGLE_OAUTH_REDIRECT_KEY, fromPath || '');
      await signInWithGoogle(rememberMe);
    } catch (err) {
      window.sessionStorage.removeItem(GOOGLE_OAUTH_REDIRECT_KEY);
      setErrorMsg(err instanceof Error ? err.message : 'Unable to sign in with Google.');
      setGoogleSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const nextErrors: { email?: string; password?: string } = {};
    const emailErr = validateEmail(email);
    if (emailErr) nextErrors.email = emailErr;
    if (!password) nextErrors.password = 'Please enter your password.';

    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      if (nextErrors.email) emailRef.current?.focus();
      else if (nextErrors.password) passwordRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const { profile, isAdmin } = await signIn(email, password, rememberMe);
      showToast({
        title: 'Welcome back!',
        description: `Signed in as ${profile?.full_name || email}.`,
        variant: 'success',
      });

      if (fromPath) {
        navigate(fromPath, { replace: true });
      } else if (isAdmin) {
        navigate('/admin', { replace: true });
      } else if (profile?.role === 'seller') {
        navigate('/dashboard/seller', { replace: true });
      } else {
        navigate('/dashboard/buyer', { replace: true });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to log in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateEmail(resetEmail);
    if (err) {
      showToast({ title: 'Invalid Email', description: err, variant: 'error' });
      return;
    }
    setSendingReset(true);
    try {
      await sendPasswordReset(resetEmail);
      showToast({
        title: 'Reset Link Sent',
        description: 'Check your email inbox for instructions to reset your password.',
        variant: 'success',
      });
      setForgotOpen(false);
    } catch (error) {
      showToast({
        title: 'Reset Failed',
        description: error instanceof Error ? error.message : 'Unable to send password reset email.',
        variant: 'error',
      });
    } finally {
      setSendingReset(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-10rem)] max-w-md items-center px-4 py-12">
      <div className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-xl sm:p-8">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#111827] text-amber-400">
            <Gavel className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-extrabold text-[var(--text-primary)]">Sign in to BidBattle</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Access live auctions, watchlists, and seller tools.
          </p>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-red-500/30 bg-[var(--status-danger-bg)] px-4 py-3 text-sm font-medium text-[var(--status-danger)]"
          >
            {errorMsg}
          </div>
        )}

        <button
          type="button"
          onClick={() => void handleGoogleSignIn()}
          disabled={submitting || googleSubmitting}
          className="flex w-full items-center justify-center gap-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-card)] py-3 text-sm font-bold text-[var(--text-primary)] transition hover:bg-[var(--surface-elevated)] disabled:opacity-60"
        >
          <svg className="h-5 w-5" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" transform="translate(0 4)" />
            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.25 5.48-4.74 7.18l7.72 5.99c4.51-4.17 7.06-10.31 7.06-17.64Z" />
            <path fill="#FBBC05" d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.19a23.9 23.9 0 0 0 0 21.56l7.98-6.19Z" transform="translate(0 4)" />
            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.81l-7.72-5.99c-2.14 1.45-4.89 2.3-8.19 2.3-6.26 0-11.57-4.22-13.46-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z" transform="translate(0 -4)" />
          </svg>
          {googleSubmitting ? 'Connecting to Google...' : 'Continue with Google'}
        </button>

        <div className="my-5 flex items-center gap-3 text-xs font-medium text-[var(--text-muted)]">
          <span className="h-px flex-1 bg-[var(--border-subtle)]" />
          OR CONTINUE WITH EMAIL
          <span className="h-px flex-1 bg-[var(--border-subtle)]" />
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label htmlFor="login-email" className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]">
              Email Address <span aria-hidden="true">*</span>
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
              <input
                ref={emailRef}
                id="login-email"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
                }}
                onBlur={() => {
                  if (email) {
                    const msg = validateEmail(email);
                    if (msg) setFieldErrors((p) => ({ ...p, email: msg }));
                  }
                }}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? emailErrorId : undefined}
                placeholder="you@example.com"
                className="bb-input w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] py-2.5 pl-10 pr-4 text-[var(--text-primary)]"
              />
            </div>
            {fieldErrors.email && (
              <p id={emailErrorId} className="mt-1 text-xs font-medium text-[var(--status-danger)]">
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="login-password" className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]">
              Password <span aria-hidden="true">*</span>
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
              <input
                ref={passwordRef}
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
                }}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? passwordErrorId : undefined}
                className="bb-input w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] py-2.5 pl-10 pr-12 text-[var(--text-primary)]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-pressed={showPassword}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-2 rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
            {fieldErrors.password && (
              <p id={passwordErrorId} className="mt-1 text-xs font-medium text-[var(--status-danger)]">
                {fieldErrors.password}
              </p>
            )}
          </div>

          <div className="flex items-center justify-between gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 rounded border-[var(--border-strong)]"
              />
              Remember me
            </label>

            <button
              type="button"
              onClick={() => {
                setResetEmail(email);
                setForgotOpen((prev) => !prev);
              }}
              className="text-sm font-semibold text-[var(--brand-blue)] hover:underline"
            >
              Forgot password?
            </button>
          </div>

          <button
            type="submit"
            disabled={submitting || googleSubmitting}
            className="w-full rounded-xl bg-[var(--brand-blue)] py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[var(--brand-blue-hover)] disabled:opacity-60"
          >
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        {forgotOpen && (
          <form
            onSubmit={handleForgotPassword}
            className="mt-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-4"
          >
            <h2 className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
              <KeyRound className="h-4 w-4 text-[var(--brand-blue)]" aria-hidden="true" />
              Reset your password
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Enter your registered email to receive a secure password recovery link.
            </p>
            <div className="mt-3 flex gap-2">
              <input
                type="email"
                required
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                placeholder="you@example.com"
                aria-label="Recovery email address"
                className="min-w-0 flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-card)] px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={sendingReset}
                className="rounded-xl bg-[#111827] px-4 py-2 text-xs font-bold text-white hover:bg-[var(--brand-blue)] disabled:opacity-60"
              >
                {sendingReset ? 'Sending...' : 'Send Link'}
              </button>
            </div>
          </form>
        )}

        <p className="mt-6 text-center text-sm text-[var(--text-secondary)]">
          New to BidBattle?{' '}
          <Link to="/register" className="font-semibold text-[var(--brand-blue)] hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
