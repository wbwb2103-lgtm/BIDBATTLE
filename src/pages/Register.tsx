import React, { useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Gavel,
  Mail,
  Phone,
  Upload,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { evaluatePasswordStrength, validateEmail, validateImageFile } from '../utils/validation';

export function Register() {
  const { signUp } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);

  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [verificationSentTo, setVerificationSentTo] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const nameRef = useRef<HTMLInputElement | null>(null);
  const emailRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);
  const confirmRef = useRef<HTMLInputElement | null>(null);

  const passwordRulesId = useId();
  const strength = evaluatePasswordStrength(password);

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const err = validateImageFile(file);
    if (err) {
      setFieldErrors((p) => ({ ...p, avatar: err }));
      return;
    }
    setFieldErrors((p) => {
      const next = { ...p };
      delete next.avatar;
      return next;
    });
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const errors: Record<string, string> = {};
    if (fullName.trim().length < 2) {
      errors.fullName = 'Full name must be at least 2 characters.';
    }
    const emailErr = validateEmail(email);
    if (emailErr) errors.email = emailErr;

    if (!strength.isValid) {
      errors.password = 'Password does not meet all strength requirements listed above.';
    }
    if (confirmPassword !== password) {
      errors.confirmPassword = 'Passwords do not match.';
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      if (errors.fullName) nameRef.current?.focus();
      else if (errors.email) emailRef.current?.focus();
      else if (errors.password) passwordRef.current?.focus();
      else if (errors.confirmPassword) confirmRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const { needsEmailVerification } = await signUp({
        fullName,
        email,
        password,
        phone,
        avatarFile,
      });

      if (needsEmailVerification) {
        setVerificationSentTo(email.trim());
        showToast({
          title: 'Account Created — Verify Email',
          description: 'Please check your inbox and click the verification link before signing in.',
          variant: 'success',
        });
      } else {
        showToast({
          title: 'Welcome to BidBattle!',
          description: 'Your account has been created and signed in.',
          variant: 'success',
        });
        navigate('/dashboard/buyer', { replace: true });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to register account.');
    } finally {
      setSubmitting(false);
    }
  };

  if (verificationSentTo) {
    return (
      <div className="mx-auto flex min-h-[calc(100dvh-10rem)] max-w-lg items-center px-4 py-12">
        <div className="w-full rounded-2xl border border-emerald-500/30 bg-[var(--surface-card)] p-8 text-center shadow-xl">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" aria-hidden="true" />
          <h1 className="mt-4 text-2xl font-extrabold text-[var(--text-primary)]">Verify your email</h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
            We sent a verification link to <strong className="text-[var(--text-primary)]">{verificationSentTo}</strong>.
            Confirm your email address to activate bidding and listing permissions.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link
              to="/login"
              className="rounded-xl bg-[var(--brand-blue)] px-6 py-2.5 text-sm font-bold text-white hover:bg-[var(--brand-blue-hover)]"
            >
              Continue to Login
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-10rem)] max-w-lg items-center px-4 py-12">
      <div className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-xl sm:p-8">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#111827] text-amber-400">
            <Gavel className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-extrabold text-[var(--text-primary)]">Create your BidBattle account</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Bid on verified items and list your own auctions securely.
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

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label htmlFor="reg-name" className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]">
              Full Name <span aria-hidden="true">*</span>
            </label>
            <div className="relative">
              <UserIcon className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
              <input
                ref={nameRef}
                id="reg-name"
                name="full_name"
                type="text"
                autoComplete="name"
                required
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  if (fieldErrors.fullName) setFieldErrors((p) => ({ ...p, fullName: '' }));
                }}
                aria-invalid={Boolean(fieldErrors.fullName)}
                placeholder="Alex Morgan"
                className="bb-input w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] py-2.5 pl-10 pr-4"
              />
            </div>
            {fieldErrors.fullName && (
              <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">{fieldErrors.fullName}</p>
            )}
          </div>

          <div>
            <label htmlFor="reg-email" className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]">
              Email Address <span aria-hidden="true">*</span>
            </label>
            <span className="mb-1 block text-xs text-[var(--text-secondary)]">Format: you@example.com</span>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
              <input
                ref={emailRef}
                id="reg-email"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: '' }));
                }}
                onBlur={() => {
                  if (email) {
                    const msg = validateEmail(email);
                    if (msg) setFieldErrors((p) => ({ ...p, email: msg }));
                  }
                }}
                aria-invalid={Boolean(fieldErrors.email)}
                placeholder="alex@university.edu"
                className="bb-input w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] py-2.5 pl-10 pr-4"
              />
            </div>
            {fieldErrors.email && (
              <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">{fieldErrors.email}</p>
            )}
          </div>

          <div>
            <label htmlFor="reg-phone" className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]">
              Phone Number <span className="text-xs font-normal text-[var(--text-muted)]">(optional)</span>
            </label>
            <div className="relative">
              <Phone className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
              <input
                id="reg-phone"
                name="phone"
                type="tel"
                autoComplete="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 (555) 234-5678"
                className="bb-input w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] py-2.5 pl-10 pr-4"
              />
            </div>
          </div>

          <div>
            <label htmlFor="reg-password" className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]">
              Password <span aria-hidden="true">*</span>
            </label>

            <ul id={passwordRulesId} className="mb-2 grid grid-cols-2 gap-1 text-xs text-[var(--text-secondary)]">
              {[
                { ok: strength.checks.minLength, label: '8+ characters' },
                { ok: strength.checks.hasUpper, label: 'Uppercase letter' },
                { ok: strength.checks.hasLower, label: 'Lowercase letter' },
                { ok: strength.checks.hasDigit, label: 'Number' },
                { ok: strength.checks.hasSpecial, label: 'Special symbol' },
              ].map((rule) => (
                <li
                  key={rule.label}
                  className={`flex items-center gap-1.5 ${rule.ok ? 'text-emerald-600 dark:text-emerald-400' : ''}`}
                >
                  {rule.ok ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <X className="h-3.5 w-3.5 opacity-50" aria-hidden="true" />}
                  {rule.label}
                </li>
              ))}
            </ul>

            <div className="relative">
              <input
                ref={passwordRef}
                id="reg-password"
                name="new-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                aria-describedby={passwordRulesId}
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: '' }));
                }}
                aria-invalid={Boolean(fieldErrors.password)}
                className="bb-input w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] py-2.5 pl-4 pr-12"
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

            {password && (
              <div className="mt-2 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--surface-elevated)]">
                  <div
                    className={`h-full transition-all ${
                      strength.score >= 5
                        ? 'bg-emerald-500'
                        : strength.score >= 3
                          ? 'bg-amber-500'
                          : 'bg-red-500'
                    }`}
                    style={{ width: `${(strength.score / 5) * 100}%` }}
                  />
                </div>
                <span className="text-xs font-semibold text-[var(--text-secondary)]">{strength.label}</span>
              </div>
            )}

            {fieldErrors.password && (
              <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">{fieldErrors.password}</p>
            )}
          </div>

          <div>
            <label htmlFor="reg-confirm" className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]">
              Confirm Password <span aria-hidden="true">*</span>
            </label>
            <input
              ref={confirmRef}
              id="reg-confirm"
              name="confirm-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                if (fieldErrors.confirmPassword) setFieldErrors((p) => ({ ...p, confirmPassword: '' }));
              }}
              aria-invalid={Boolean(fieldErrors.confirmPassword)}
              className="bb-input w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-4 py-2.5"
            />
            {fieldErrors.confirmPassword && (
              <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">{fieldErrors.confirmPassword}</p>
            )}
          </div>

          <div>
            <label htmlFor="reg-avatar" className="mb-1.5 block text-sm font-semibold text-[var(--text-primary)]">
              Profile Image <span className="text-xs font-normal text-[var(--text-muted)]">(optional, max 5 MB)</span>
            </label>
            <div className="flex items-center gap-4">
              {avatarPreview ? (
                <img src={avatarPreview} alt="Avatar preview" className="h-12 w-12 rounded-full object-cover ring-2 ring-[var(--brand-blue)]" />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-elevated)] text-[var(--text-muted)]">
                  <UserIcon className="h-5 w-5" aria-hidden="true" />
                </div>
              )}
              <label
                htmlFor="reg-avatar"
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-strong)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--surface-elevated)]"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                {avatarFile ? avatarFile.name : 'Choose Photo'}
              </label>
              <input
                id="reg-avatar"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleAvatarChange}
                className="visually-hidden"
              />
            </div>
            {fieldErrors.avatar && (
              <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">{fieldErrors.avatar}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-[var(--brand-blue)] py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[var(--brand-blue-hover)] disabled:opacity-60"
          >
            {submitting ? 'Creating Account...' : 'Create Account'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-[var(--text-secondary)]">
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-[var(--brand-blue)] hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
