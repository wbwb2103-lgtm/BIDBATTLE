import React from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { LoadingSpinner } from './LoadingSpinner';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requireAdmin?: boolean;
}

export function ProtectedRoute({ children, requireAdmin = false }: ProtectedRouteProps) {
  const { user, profile, isAdmin, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-16">
        <LoadingSpinner label="Verifying account access..." />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  }

  if (profile?.is_suspended) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="rounded-2xl border border-red-500/30 bg-[var(--surface-card)] p-8 shadow-sm">
          <ShieldAlert className="mx-auto h-10 w-10 text-red-500" aria-hidden="true" />
          <h1 className="mt-4 text-xl font-bold text-[var(--text-primary)]">Account Suspended</h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            {profile.suspended_reason ||
              'Your account has been temporarily deactivated by an administrator.'}
          </p>
        </div>
      </div>
    );
  }

  if (requireAdmin && !isAdmin) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-8 shadow-sm">
          <ShieldAlert className="mx-auto h-10 w-10 text-amber-500" aria-hidden="true" />
          <h1 className="mt-4 text-xl font-bold text-[var(--text-primary)]">Administrator Access Required</h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            Your account does not have administrator privileges. Server-side policies restrict this dashboard to authorized administrators.
          </p>
          <Link
            to="/dashboard/buyer"
            className="mt-6 inline-flex items-center justify-center rounded-xl bg-[var(--brand-blue)] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--brand-blue-hover)]"
          >
            Go to Buyer Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
