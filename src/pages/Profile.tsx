import React, { useEffect, useState } from 'react';
import { Monitor, Moon, ShieldCheck, Sun, Trophy, Upload, User as UserIcon } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme, type ColorSchemePreference } from '../contexts/ThemeContext';
import { useToast } from '../contexts/ToastContext';
import { bidService } from '../services/bidService';
import type { LeaderboardEntry } from '../types/database';
import { formatCurrency, formatDateTime } from '../utils/formatters';
import { validateImageFile } from '../utils/validation';

export function Profile() {
  const { profile, user, isAdmin, updateProfile, uploadAvatar } = useAuth();
  const { preference, setPreference } = useTheme();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);

  useEffect(() => {
    setFullName(profile?.full_name ?? '');
    setPhone(profile?.phone ?? '');
  }, [profile]);

  useEffect(() => {
    void bidService.getTopBiddersLeaderboard(8).then(setLeaderboard);
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      showToast({ title: 'Invalid Name', description: 'Name must be at least 2 characters.', variant: 'error' });
      return;
    }

    setSaving(true);
    try {
      await updateProfile({ full_name: fullName.trim(), phone: phone.trim() || null });
      showToast({ title: 'Profile Updated', description: 'Your account details have been saved.', variant: 'success' });
    } catch (err) {
      showToast({
        title: 'Update Failed',
        description: err instanceof Error ? err.message : 'Unable to save profile.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const validationErr = validateImageFile(file);
    if (validationErr) {
      showToast({ title: 'Invalid Image', description: validationErr, variant: 'error' });
      return;
    }

    setUploading(true);
    try {
      const url = await uploadAvatar(file);
      await updateProfile({ avatar_url: url });
      showToast({ title: 'Avatar Updated', description: 'Your new profile image is live.', variant: 'success' });
    } catch (err) {
      showToast({
        title: 'Upload Failed',
        description: err instanceof Error ? err.message : 'Could not upload profile photo.',
        variant: 'error',
      });
    } finally {
      setUploading(false);
    }
  };

  const themeOptions: { value: ColorSchemePreference; label: string; icon: React.ReactNode }[] = [
    { value: 'system', label: 'System Default', icon: <Monitor className="h-4 w-4" aria-hidden="true" /> },
    { value: 'light', label: 'Light Mode', icon: <Sun className="h-4 w-4" aria-hidden="true" /> },
    { value: 'dark', label: 'Dark Mode', icon: <Moon className="h-4 w-4" aria-hidden="true" /> },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold sm:text-3xl">Profile & Settings</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Manage your marketplace identity, appearance preferences, and community standing.
          </p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-card)] px-4 py-1.5 text-xs font-bold uppercase tracking-wider">
          <ShieldCheck className="h-4 w-4 text-[var(--brand-blue)]" aria-hidden="true" />
          Role: {isAdmin ? 'Administrator' : profile?.role || 'Buyer'}
        </span>
      </div>

      <div className="grid gap-8 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-sm">
            <h2 className="text-lg font-bold">Account Information</h2>

            <div className="mt-5 flex flex-wrap items-center gap-5 border-b border-[var(--border-subtle)] pb-6">
              {profile?.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt={profile.full_name}
                  className="h-20 w-20 rounded-2xl object-cover ring-2 ring-[var(--brand-blue)]/30"
                />
              ) : (
                <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-[var(--surface-elevated)] text-[var(--text-muted)]">
                  <UserIcon className="h-8 w-8" aria-hidden="true" />
                </div>
              )}

              <div>
                <p className="font-bold text-[var(--text-primary)]">{profile?.full_name || user?.email}</p>
                <p className="text-xs text-[var(--text-secondary)]">
                  Member since {profile?.created_at ? formatDateTime(profile.created_at) : 'Recently'}
                </p>
                <label
                  htmlFor="profile-avatar-upload"
                  className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-strong)] px-3.5 py-2 text-xs font-semibold transition hover:bg-[var(--surface-elevated)]"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  {uploading ? 'Uploading...' : 'Upload New Photo'}
                </label>
                <input
                  id="profile-avatar-upload"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={handleAvatarUpload}
                  disabled={uploading}
                  className="visually-hidden"
                />
              </div>
            </div>

            <form onSubmit={handleSave} className="mt-6 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="prof-name" className="mb-1.5 block text-sm font-semibold">
                    Full Name
                  </label>
                  <input
                    id="prof-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-4 py-2.5"
                  />
                </div>
                <div>
                  <label htmlFor="prof-phone" className="mb-1.5 block text-sm font-semibold">
                    Phone Number
                  </label>
                  <input
                    id="prof-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-4 py-2.5"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="prof-email" className="mb-1.5 block text-sm font-semibold">
                  Verified Email
                </label>
                <input
                  id="prof-email"
                  type="email"
                  readOnly
                  value={profile?.email ?? user?.email ?? ''}
                  className="w-full cursor-not-allowed rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-4 py-2.5 text-[var(--text-secondary)]"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[var(--brand-blue)] px-6 py-2.5 text-sm font-bold text-white transition hover:bg-[var(--brand-blue-hover)] disabled:opacity-60"
              >
                {saving ? 'Saving Changes...' : 'Save Changes'}
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-sm">
            <h2 className="text-lg font-bold">Appearance</h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Choose whether BidBattle follows your device color scheme or stays pinned to Light or Dark mode.
            </p>
            <fieldset className="mt-4">
              <legend className="visually-hidden">Color scheme preference</legend>
              <div className="grid gap-3 sm:grid-cols-3">
                {themeOptions.map((opt) => (
                  <label
                    key={opt.value}
                    className={`flex cursor-pointer items-center gap-2.5 rounded-xl border p-3.5 text-sm font-semibold transition ${
                      preference === opt.value
                        ? 'border-[var(--brand-blue)] bg-[var(--brand-blue)]/10 text-[var(--brand-blue)]'
                        : 'border-[var(--border-subtle)] hover:bg-[var(--surface-elevated)]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="color-scheme-pref"
                      value={opt.value}
                      checked={preference === opt.value}
                      onChange={() => setPreference(opt.value)}
                      className="h-4 w-4"
                    />
                    {opt.icon}
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </section>
        </div>

        <aside className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-sm">
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-amber-500" aria-hidden="true" />
            <h2 className="text-lg font-bold">Top Bidders Leaderboard</h2>
          </div>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Privacy-masked rankings by verified wins & bid activity.
          </p>

          {leaderboard.length === 0 ? (
            <p className="mt-6 text-sm text-[var(--text-secondary)]">
              Leaderboard stats will appear once bids are placed.
            </p>
          ) : (
            <ul className="mt-5 space-y-3">
              {leaderboard.map((entry) => (
                <li
                  key={`${entry.rank}-${entry.display_name}`}
                  className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-extrabold ${
                        entry.rank === 1
                          ? 'bg-amber-400 text-slate-950'
                          : entry.rank === 2
                            ? 'bg-slate-300 text-slate-900'
                            : entry.rank === 3
                              ? 'bg-amber-700 text-white'
                              : 'bg-[var(--surface-elevated)] text-[var(--text-secondary)]'
                      }`}
                    >
                      #{entry.rank}
                    </span>
                    <div>
                      <p className="text-sm font-bold text-[var(--text-primary)]">{entry.display_name}</p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {entry.auctions_won} won · {entry.total_bids} bids
                      </p>
                    </div>
                  </div>
                  <span className="tabular-nums text-xs font-bold text-[var(--brand-blue)]">
                    {formatCurrency(entry.total_bid_volume)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}
