import { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  Gavel,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PlusCircle,
  Shield,
  Store,
  Sun,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';
import { notificationService } from '../../services/notificationService';
import { isSupabaseConfigured, supabase } from '../../services/supabase';

export function Navbar() {
  const { user, profile, isAdmin, signOut } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!user || !isSupabaseConfigured) {
      setUnreadCount(0);
      return;
    }

    let active = true;
    const fetchUnread = async () => {
      const count = await notificationService.getUnreadCount(user.id);
      if (active) setUnreadCount(count);
    };

    void fetchUnread();

    const channel = supabase
      .channel(`navbar-notifications-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          void fetchUnread();
        }
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [user]);

  const handleLogout = async () => {
    await signOut();
    setMobileOpen(false);
    showToast({ title: 'Signed out', description: 'You have been securely logged out.', variant: 'info' });
    navigate('/');
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `rounded-full px-3 py-2 text-sm font-medium transition ${
      isActive
        ? 'bg-[var(--brand-blue)]/10 text-[var(--brand-blue)] font-semibold'
        : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#05070b]/80 backdrop-blur-xl">
      {!isSupabaseConfigured && (
        <div className="bg-amber-500/15 px-4 py-2 text-center text-xs font-medium text-amber-800 dark:text-amber-200">
          <AlertTriangle className="mr-1.5 inline h-3.5 w-3.5" aria-hidden="true" />
          Supabase environment variables are not configured yet. Set{' '}
          <code className="rounded bg-black/10 px-1 py-0.5">VITE_SUPABASE_URL</code> and{' '}
          <code className="rounded bg-black/10 px-1 py-0.5">VITE_SUPABASE_ANON_KEY</code> in{' '}
          <code className="rounded bg-black/10 px-1 py-0.5">.env</code> to connect live database & auth.
        </div>
      )}

      <div className="mx-auto flex h-[4.5rem] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <Link to="/" className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight text-[var(--text-primary)]">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#111827] text-amber-400 shadow-sm">
              <Gavel className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>
              Bid<span className="text-[var(--brand-blue)]">Battle</span>
            </span>
          </Link>

          <nav className="primary-nav hidden items-center gap-1 rounded-full border border-white/10 bg-white/[0.045] p-1 lg:flex" aria-label="Primary">
            <NavLink to="/" end className={navLinkClass}>
              Home
            </NavLink>
            <NavLink to="/auctions" className={navLinkClass}>
              Browse Auctions
            </NavLink>
            <NavLink to="/#categories" className="rounded-lg px-3 py-2 text-sm font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]">
              Categories
            </NavLink>
            <NavLink to="/about" className={navLinkClass}>
              About
            </NavLink>
            <NavLink to="/contact" className={navLinkClass}>
              Contact
            </NavLink>
          </nav>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="rounded-xl border border-[var(--border-subtle)] p-2 text-[var(--text-secondary)] transition hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
          >
            {resolvedTheme === 'dark' ? (
              <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          {user ? (
            <>
              <Link
                to="/sell"
                className="hidden items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-sm transition hover:bg-amber-400 sm:inline-flex"
              >
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                Sell Product
              </Link>

              <Link
                to="/notifications"
                aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
                className="relative rounded-xl border border-[var(--border-subtle)] p-2 text-[var(--text-secondary)] transition hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </Link>

              <div className="hidden items-center gap-1 md:flex">
                <NavLink to="/dashboard/buyer" className={navLinkClass}>
                  <span className="inline-flex items-center gap-1.5">
                    <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
                    Buyer
                  </span>
                </NavLink>
                <NavLink to="/dashboard/seller" className={navLinkClass}>
                  <span className="inline-flex items-center gap-1.5">
                    <Store className="h-3.5 w-3.5" aria-hidden="true" />
                    Seller
                  </span>
                </NavLink>
                {isAdmin && (
                  <NavLink to="/admin" className={navLinkClass}>
                    <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                      <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                      Admin
                    </span>
                  </NavLink>
                )}
              </div>

              <Link
                to="/profile"
                className="hidden items-center gap-2 rounded-xl border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--surface-elevated)] sm:inline-flex"
              >
                {profile?.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt=""
                    className="h-6 w-6 rounded-full object-cover"
                  />
                ) : (
                  <UserIcon className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                )}
                <span className="max-w-24 truncate">{profile?.full_name || 'Account'}</span>
              </Link>

              <button
                type="button"
                onClick={handleLogout}
                aria-label="Log out"
                className="hidden rounded-xl border border-[var(--border-subtle)] p-2 text-[var(--text-secondary)] transition hover:bg-red-500/10 hover:text-red-600 sm:inline-flex"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            </>
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <Link
                to="/login"
                className="rounded-xl border border-[var(--border-strong)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)] transition hover:bg-[var(--surface-elevated)]"
              >
                Login
              </Link>
              <Link
                to="/register"
                className="rounded-xl bg-[var(--brand-blue)] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[var(--brand-blue-hover)]"
              >
                Register
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-menu"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="rounded-xl border border-[var(--border-subtle)] p-2 text-[var(--text-primary)] lg:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div
          id="mobile-nav-menu"
          className="border-t border-[var(--border-subtle)] bg-[var(--surface-card)] px-4 py-4 lg:hidden"
        >
          <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
            <NavLink to="/" end className={navLinkClass} onClick={() => setMobileOpen(false)}>
              Home
            </NavLink>
            <NavLink to="/auctions" className={navLinkClass} onClick={() => setMobileOpen(false)}>
              Browse Auctions
            </NavLink>
            <NavLink to="/about" className={navLinkClass} onClick={() => setMobileOpen(false)}>
              About
            </NavLink>
            <NavLink to="/contact" className={navLinkClass} onClick={() => setMobileOpen(false)}>
              Contact
            </NavLink>

            {user ? (
              <>
                <div className="my-2 border-t border-[var(--border-subtle)]" />
                <NavLink to="/sell" className={navLinkClass} onClick={() => setMobileOpen(false)}>
                  Sell Product
                </NavLink>
                <NavLink to="/dashboard/buyer" className={navLinkClass} onClick={() => setMobileOpen(false)}>
                  Buyer Dashboard
                </NavLink>
                <NavLink to="/dashboard/seller" className={navLinkClass} onClick={() => setMobileOpen(false)}>
                  Seller Dashboard
                </NavLink>
                {isAdmin && (
                  <NavLink to="/admin" className={navLinkClass} onClick={() => setMobileOpen(false)}>
                    Admin Dashboard
                  </NavLink>
                )}
                <NavLink to="/notifications" className={navLinkClass} onClick={() => setMobileOpen(false)}>
                  Notifications {unreadCount > 0 ? `(${unreadCount})` : ''}
                </NavLink>
                <NavLink to="/profile" className={navLinkClass} onClick={() => setMobileOpen(false)}>
                  Profile & Settings
                </NavLink>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="mt-2 flex items-center gap-2 rounded-xl bg-red-600/10 px-3 py-2.5 text-left text-sm font-semibold text-red-600"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Log out
                </button>
              </>
            ) : (
              <div className="mt-3 flex gap-2 border-t border-[var(--border-subtle)] pt-3">
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 rounded-xl border border-[var(--border-strong)] py-2.5 text-center text-sm font-semibold text-[var(--text-primary)]"
                >
                  Login
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 rounded-xl bg-[var(--brand-blue)] py-2.5 text-center text-sm font-semibold text-white"
                >
                  Register
                </Link>
              </div>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
