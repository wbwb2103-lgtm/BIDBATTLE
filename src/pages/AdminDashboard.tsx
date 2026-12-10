import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Ban,
  Check,
  ChevronRight,
  CircleDollarSign,
  Flag,
  Gavel,
  LayoutDashboard,
  PackageCheck,
  RefreshCw,
  Shield,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { useToast } from '../contexts/ToastContext';
import { useAuth } from '../contexts/AuthContext';
import { isSupabaseConfigured, supabase } from '../services/supabase';
import { adminService } from '../services/adminService';
import type {
  AdminDashboardStats,
  AuctionWithDetails,
  Bid,
  Profile,
  PublicProfile,
  Report,
  ReportStatus,
  SuspiciousBiddingAlert,
} from '../types/database';
import { formatCurrency, formatDateTime, formatRelativeTime } from '../utils/formatters';

export function AdminDashboard() {
  const { showToast } = useToast();
  const { profile, user, isAdmin } = useAuth();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [users, setUsers] = useState<Profile[]>([]);
  const [auctions, setAuctions] = useState<AuctionWithDetails[]>([]);
  const [recentBids, setRecentBids] = useState<(Bid & { auction?: { id: string; title: string }; bidder?: PublicProfile })[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [alerts, setAlerts] = useState<SuspiciousBiddingAlert[]>([]);

  const [tab, setTab] = useState<'approvals' | 'auctions' | 'users' | 'bids' | 'reports' | 'security'>('approvals');
  const [runningSweep, setRunningSweep] = useState(false);

  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    variant: 'primary' | 'danger';
    action: () => Promise<void>;
  } | null>(null);
  const [processingAction, setProcessingAction] = useState(false);

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [statsRes, usersRes, auctionsRes, bidsRes, reportsRes, alertsRes] = await Promise.all([
        adminService.getDashboardStats(),
        adminService.getAllUsers(),
        adminService.getAllAuctions(),
        adminService.getRecentBiddingActivity(),
        adminService.getAllReports(),
        adminService.getSuspiciousBiddingAlerts(),
      ]);

      setStats(statsRes);
      setUsers(usersRes);
      setAuctions(auctionsRes);
      setRecentBids(bidsRes);
      setReports(reportsRes);
      setAlerts(alertsRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load administrator data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!isAdmin || !user || !isSupabaseConfigured) return;

    const channel = supabase
      .channel(`admin-approval-queue-${user.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'auctions' }, (payload) => {
        const newAuction = payload.new as AuctionWithDetails;
        if (newAuction.approval_status !== 'pending') return;
        showToast({
          title: 'New listing needs review',
          description: newAuction.title,
          variant: 'info',
        });
        void loadAll();
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [isAdmin, user, loadAll, showToast]);

  const handleReview = async (auctionId: string, decision: 'approved' | 'rejected') => {
    const reason =
      decision === 'rejected'
        ? window.prompt('Enter rejection reason for seller (optional):', 'Incomplete item details or policy violation.') ?? undefined
        : undefined;
    try {
      await adminService.reviewAuction(auctionId, decision, reason);
      showToast({
        title: decision === 'approved' ? 'Listing Approved' : 'Listing Rejected',
        description: `Auction status updated and seller notified.`,
        variant: decision === 'approved' ? 'success' : 'info',
      });
      await loadAll();
    } catch (err) {
      showToast({
        title: 'Review Error',
        description: err instanceof Error ? err.message : 'Action failed.',
        variant: 'error',
      });
    }
  };

  const handleSweep = async () => {
    setRunningSweep(true);
    try {
      const res = await adminService.triggerAuctionLifecycleSweep();
      showToast({
        title: 'Auction Lifecycle Sweep Complete',
        description: `Activated ${res.activated ?? 0}, finalized ${res.closed ?? 0} due auctions.`,
        variant: 'success',
      });
      await loadAll();
    } catch (err) {
      showToast({
        title: 'Sweep Notice',
        description: err instanceof Error ? err.message : 'Deploy close-auctions Edge Function to run remote sweep.',
        variant: 'warning',
      });
    } finally {
      setRunningSweep(false);
    }
  };

  const handleUpdateReport = async (reportId: string, nextStatus: ReportStatus) => {
    try {
      await adminService.updateReportStatus(reportId, nextStatus);
      showToast({ title: 'Report Updated', description: `Marked as ${nextStatus}.`, variant: 'success' });
      await loadAll();
    } catch (err) {
      showToast({
        title: 'Report Update Failed',
        description: err instanceof Error ? err.message : 'Unable to update report.',
        variant: 'error',
      });
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <LoadingSpinner label="Loading administrator console..." />
      </div>
    );
  }

  const pendingAuctions = auctions.filter((a) => a.approval_status === 'pending');

  return (
    <div className="admin-console mx-auto max-w-7xl px-4 py-7 sm:px-6 sm:py-10 lg:px-8">
      <div className="mb-7 flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
        <span className="inline-flex items-center gap-1.5"><LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" /> Workspace</span>
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="font-semibold text-[var(--text-primary)]">Administration</span>
      </div>

      <section className="admin-welcome mb-7 overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-amber-500/20 bg-amber-500/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-amber-700 dark:text-amber-300">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Admin workspace
            </span>
            <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl">Good to see you, {profile?.full_name?.split(' ')[0] || 'Admin'}.</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-[var(--text-secondary)] sm:text-base">Keep the marketplace running smoothly. Review new listings, monitor activity, and take action when it matters.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-3.5 py-2.5 text-xs font-semibold text-[var(--text-secondary)]"><span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" /> Marketplace operational</span>
            <button type="button" onClick={() => void handleSweep()} disabled={runningSweep} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--brand-primary)] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-[var(--brand-blue)] disabled:translate-y-0 disabled:opacity-60">
              <RefreshCw className={`h-4 w-4 ${runningSweep ? 'animate-spin' : ''}`} aria-hidden="true" />
              {runningSweep ? 'Running sweep...' : 'Run closure sweep'}
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div role="alert" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-500/30 bg-[var(--status-danger-bg)] p-4 text-sm text-[var(--status-danger)]">
          <span>{error}</span>
          <button type="button" onClick={() => void loadAll()} className="rounded-lg border border-current/20 px-3 py-1.5 font-bold transition hover:bg-black/5">Try again</button>
        </div>
      )}

      <div className="mb-3 flex items-end justify-between gap-4">
        <div><h2 className="text-lg font-bold tracking-tight">Marketplace overview</h2><p className="mt-1 text-xs text-[var(--text-secondary)]">A live snapshot of your platform.</p></div>
        <span className="hidden text-xs font-medium text-[var(--text-muted)] sm:block">Updated just now</span>
      </div>

      {stats && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {[
            { label: 'Total members', value: stats.total_users, detail: `${stats.total_sellers} sellers · ${stats.total_buyers} buyers`, icon: UsersRound, tone: 'blue' },
            { label: 'All listings', value: stats.total_auctions, detail: `${stats.active_auctions} live right now`, icon: Gavel, tone: 'violet' },
            { label: 'Completed', value: stats.completed_auctions, detail: 'Auctions successfully closed', icon: PackageCheck, tone: 'green' },
            { label: 'Needs review', value: stats.pending_approvals, detail: 'Listings awaiting approval', icon: Shield, tone: 'amber' },
            { label: 'Total bids', value: stats.total_bids, detail: 'Across all auctions', icon: Activity, tone: 'blue' },
            { label: 'Marketplace GMV', value: formatCurrency(stats.total_gmv), detail: 'From completed auctions', icon: CircleDollarSign, tone: 'green' },
          ].map((s) => (
            <div
              key={s.label}
              className="admin-stat-card rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md"
            >
              <div className="flex items-start justify-between gap-2"><p className="text-[11px] font-bold uppercase tracking-[0.1em] text-[var(--text-secondary)]">{s.label}</p><span className={`admin-stat-icon admin-stat-icon--${s.tone}`}><s.icon className="h-4 w-4" aria-hidden="true" /></span></div>
              <p className="tabular-nums mt-3 truncate text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">{s.value}</p>
              <p className="mt-1 truncate text-[11px] text-[var(--text-muted)]">{s.detail}</p>
            </div>
          ))}
        </div>
      )}

      <section className="admin-queue-strip mt-5 grid gap-3 sm:grid-cols-3" aria-label="Items requiring attention">
        <button type="button" onClick={() => setTab('approvals')} className="admin-queue-card group flex items-center justify-between rounded-2xl border border-amber-500/20 bg-amber-500/[0.06] p-4 text-left transition hover:-translate-y-0.5 hover:bg-amber-500/10">
          <span className="flex items-center gap-3"><span className="admin-queue-icon bg-amber-500/15 text-amber-700 dark:text-amber-300"><Shield className="h-4 w-4" aria-hidden="true" /></span><span><span className="block text-sm font-bold">Approval queue</span><span className="mt-0.5 block text-xs text-[var(--text-secondary)]">Listings to review</span></span></span>
          <span className="flex items-center gap-2"><strong className="text-xl tabular-nums">{pendingAuctions.length}</strong><ChevronRight className="h-4 w-4 text-[var(--text-muted)] transition group-hover:translate-x-0.5" aria-hidden="true" /></span>
        </button>
        <button type="button" onClick={() => setTab('reports')} className="admin-queue-card group flex items-center justify-between rounded-2xl border border-rose-500/20 bg-rose-500/[0.05] p-4 text-left transition hover:-translate-y-0.5 hover:bg-rose-500/10">
          <span className="flex items-center gap-3"><span className="admin-queue-icon bg-rose-500/15 text-rose-700 dark:text-rose-300"><Flag className="h-4 w-4" aria-hidden="true" /></span><span><span className="block text-sm font-bold">Open reports</span><span className="mt-0.5 block text-xs text-[var(--text-secondary)]">Items needing attention</span></span></span>
          <span className="flex items-center gap-2"><strong className="text-xl tabular-nums">{stats?.pending_reports ?? reports.filter((r) => r.status === 'pending' || r.status === 'reviewing').length}</strong><ChevronRight className="h-4 w-4 text-[var(--text-muted)] transition group-hover:translate-x-0.5" aria-hidden="true" /></span>
        </button>
        <button type="button" onClick={() => setTab('security')} className="admin-queue-card group flex items-center justify-between rounded-2xl border border-violet-500/20 bg-violet-500/[0.05] p-4 text-left transition hover:-translate-y-0.5 hover:bg-violet-500/10">
          <span className="flex items-center gap-3"><span className="admin-queue-icon bg-violet-500/15 text-violet-700 dark:text-violet-300"><Activity className="h-4 w-4" aria-hidden="true" /></span><span><span className="block text-sm font-bold">Risk signals</span><span className="mt-0.5 block text-xs text-[var(--text-secondary)]">Flagged bidding patterns</span></span></span>
          <span className="flex items-center gap-2"><strong className="text-xl tabular-nums">{alerts.length}</strong><ChevronRight className="h-4 w-4 text-[var(--text-muted)] transition group-hover:translate-x-0.5" aria-hidden="true" /></span>
        </button>
      </section>

      <div className="mt-8 mb-4 flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-lg font-bold tracking-tight">Operations</h2><p className="mt-1 text-xs text-[var(--text-secondary)]">Review activity and manage marketplace safety.</p></div>
        <span className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3 py-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">{auctions.length + users.length + reports.length} records in view</span>
      </div>

      <div className="admin-tabs-wrap rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-1.5 shadow-sm">
      <div className="admin-tabs flex gap-1.5 overflow-x-auto" role="tablist" aria-label="Admin sections">
        {[
          { key: 'approvals', label: 'Approvals', count: pendingAuctions.length },
          { key: 'auctions', label: 'Auctions', count: auctions.length },
          { key: 'users', label: 'Members', count: users.length },
          { key: 'bids', label: 'Bids', count: recentBids.length },
          { key: 'reports', label: 'Reports', count: reports.length },
          { key: 'security', label: 'Risk signals', count: alerts.length },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key as typeof tab)}
            role="tab"
            aria-selected={tab === t.key}
            className={`admin-tab shrink-0 rounded-xl px-3.5 py-2.5 text-xs font-bold transition ${
              tab === t.key
                ? 'bg-[var(--brand-primary)] text-white shadow-sm'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]'
            }`}
          >
            {t.label}<span className={`ml-2 rounded-md px-1.5 py-0.5 text-[10px] tabular-nums ${tab === t.key ? 'bg-white/15 text-white' : 'bg-[var(--surface-elevated)] text-[var(--text-secondary)]'}`}>{t.count}</span>
          </button>
        ))}
      </div>
      </div>

      <div className="mt-6">
        {tab === 'approvals' && (
          pendingAuctions.length === 0 ? (
            <EmptyState title="Approval queue is clear" description="All submitted listings have been reviewed." />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {pendingAuctions.map((auc) => (
                <div
                  key={auc.id}
                  className="flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 shadow-sm"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="rounded-full bg-[var(--status-warning-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--status-warning)]">
                          Pending Review
                        </span>
                        <h2 className="mt-2 text-lg font-bold">{auc.title}</h2>
                        <p className="text-xs text-[var(--text-secondary)]">
                          Seller: {auc.seller?.full_name || 'Seller'} · Start: {formatCurrency(auc.starting_price)}
                        </p>
                      </div>
                      {auc.images?.[0]?.image_url && (
                        <img src={auc.images[0].image_url} alt="" className="h-16 w-20 rounded-xl object-cover" />
                      )}
                    </div>
                    <p className="mt-3 line-clamp-3 text-sm text-[var(--text-secondary)]">{auc.description}</p>
                    <p className="mt-2 text-xs text-[var(--text-muted)]">
                      Window: {formatDateTime(auc.start_time)} → {formatDateTime(auc.end_time)}
                    </p>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
                    <Link
                      to={`/auctions/${auc.id}`}
                      className="rounded-xl border border-[var(--border-strong)] px-3.5 py-2 text-xs font-semibold"
                    >
                      Inspect
                    </Link>
                    <button
                      type="button"
                      onClick={() => void handleReview(auc.id, 'rejected')}
                      className="inline-flex items-center gap-1 rounded-xl bg-red-600/10 px-3.5 py-2 text-xs font-bold text-red-600 hover:bg-red-600/20"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleReview(auc.id, 'approved')}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Approve Listing
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {tab === 'auctions' && (
          <div className="bb-table-wrapper rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-sm" tabIndex={0} role="region" aria-label="All auctions table">
            <table className="bb-table bb-table--stackable text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-xs font-bold uppercase text-[var(--text-secondary)]">
                  <th className="px-4 py-3">Title</th>
                  <th className="px-4 py-3">Seller</th>
                  <th className="px-4 py-3">Approval</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Current / Winning</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {auctions.map((a) => (
                  <tr key={a.id}>
                    <td data-label="Title" className="px-4 py-3 font-semibold">
                      <Link to={a.status === 'ended' ? `/auctions/${a.id}/winner` : `/auctions/${a.id}`} className="hover:text-[var(--brand-blue)]">
                        {a.title}
                      </Link>
                    </td>
                    <td data-label="Seller" className="px-4 py-3 text-xs">{a.seller?.full_name || 'Seller'}</td>
                    <td data-label="Approval" className="px-4 py-3 uppercase text-xs font-bold">{a.approval_status}</td>
                    <td data-label="Status" className="px-4 py-3 capitalize text-xs">{a.status}</td>
                    <td data-label="Current / Winning" className="tabular-nums px-4 py-3 font-bold">
                      {formatCurrency(a.winning_bid ?? (a.bid_count > 0 ? a.current_bid : a.starting_price))}
                    </td>
                    <td data-label="Actions" className="px-4 py-3 text-right">
                      {a.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              title: 'Remove Inappropriate Listing?',
                              description: `This will cancel "${a.title}" and notify the seller and all bidders.`,
                              confirmLabel: 'Remove Listing',
                              variant: 'danger',
                              action: async () => {
                                await adminService.removeAuction(a.id, 'Removed by marketplace administrator.');
                                showToast({ title: 'Listing Removed', variant: 'info' });
                                await loadAll();
                              },
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-red-600/10 px-2.5 py-1.5 text-xs font-bold text-red-600 hover:bg-red-600/20"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Remove
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'users' && (
          <div className="bb-table-wrapper rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-sm" tabIndex={0} role="region" aria-label="Registered users">
            <table className="bb-table bb-table--stackable text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-xs font-bold uppercase text-[var(--text-secondary)]">
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Moderation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td data-label="User" className="px-4 py-3 font-bold">
                      <span className="inline-flex items-center gap-2">
                        <Users className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
                        {u.full_name}
                      </span>
                    </td>
                    <td data-label="Email" className="px-4 py-3 text-xs text-[var(--text-secondary)]">{u.email}</td>
                    <td data-label="Role" className="px-4 py-3 text-xs font-bold uppercase">{u.role}</td>
                    <td data-label="Status" className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                          u.is_suspended
                            ? 'bg-[var(--status-danger-bg)] text-[var(--status-danger)]'
                            : 'bg-[var(--status-success-bg)] text-[var(--status-success)]'
                        }`}
                      >
                        {u.is_suspended ? 'Suspended' : 'Active'}
                      </span>
                    </td>
                    <td data-label="Moderation" className="px-4 py-3 text-right">
                      {u.role !== 'admin' && (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              title: u.is_suspended ? 'Reactivate User?' : 'Suspend User Account?',
                              description: u.is_suspended
                                ? `Restore marketplace access for ${u.full_name}?`
                                : `Suspending ${u.full_name} immediately blocks bidding and listing creation.`,
                              confirmLabel: u.is_suspended ? 'Reactivate' : 'Suspend Account',
                              variant: u.is_suspended ? 'primary' : 'danger',
                              action: async () => {
                                await adminService.setUserSuspension(
                                  u.id,
                                  !u.is_suspended,
                                  !u.is_suspended ? 'Flagged for suspicious activity.' : undefined
                                );
                                showToast({
                                  title: u.is_suspended ? 'User Reactivated' : 'User Suspended',
                                  variant: 'info',
                                });
                                await loadAll();
                              },
                            })
                          }
                          className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold ${
                            u.is_suspended
                              ? 'bg-emerald-600/15 text-emerald-600'
                              : 'bg-red-600/10 text-red-600'
                          }`}
                        >
                          {u.is_suspended ? (
                            <>
                              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" /> Reactivate
                            </>
                          ) : (
                            <>
                              <Ban className="h-3.5 w-3.5" aria-hidden="true" /> Suspend
                            </>
                          )}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'bids' && (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-sm">
            <h2 className="mb-4 flex items-center gap-2 text-lg font-bold">
              <Gavel className="h-5 w-5 text-[var(--brand-blue)]" aria-hidden="true" />
              Latest Platform Bids
            </h2>
            {recentBids.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">No bids placed yet.</p>
            ) : (
              <ul className="space-y-2.5">
                {recentBids.map((b) => (
                  <li
                    key={b.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-4 py-3 text-sm"
                  >
                    <div>
                      <span className="font-bold">{b.bidder?.full_name || 'Bidder'}</span> bid on{' '}
                      <Link to={`/auctions/${b.auction_id}`} className="font-semibold text-[var(--brand-blue)] hover:underline">
                        {b.auction?.title || b.auction_id}
                      </Link>
                      <p className="text-xs text-[var(--text-secondary)]">{formatRelativeTime(b.created_at)}</p>
                    </div>
                    <span className="tabular-nums font-black">{formatCurrency(b.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {tab === 'reports' && (
          reports.length === 0 ? (
            <EmptyState
              title="No reports filed"
              description="User-submitted listing complaints will appear here for investigation."
              icon={<Flag className="h-6 w-6" aria-hidden="true" />}
            />
          ) : (
            <div className="space-y-4">
              {reports.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 shadow-sm"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-[var(--surface-elevated)] px-2.5 py-0.5 text-xs font-bold uppercase">
                        {r.status}
                      </span>
                      <span className="text-xs text-[var(--text-secondary)]">
                        Reported by {r.reporter?.full_name || 'User'} · {formatRelativeTime(r.created_at)}
                      </span>
                    </div>
                    <h3 className="mt-2 font-bold">
                      {r.reason} —{' '}
                      <Link to={`/auctions/${r.auction_id}`} className="text-[var(--brand-blue)] hover:underline">
                        {r.auction?.title || 'View Auction'}
                      </Link>
                    </h3>
                    <p className="mt-1 text-sm text-[var(--text-secondary)]">{r.description}</p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {(['reviewing', 'resolved', 'dismissed'] as ReportStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => void handleUpdateReport(r.id, st)}
                        disabled={r.status === st}
                        className="rounded-xl border border-[var(--border-strong)] px-3 py-1.5 text-xs font-bold capitalize transition hover:bg-[var(--surface-elevated)] disabled:opacity-40"
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {tab === 'security' && (
          alerts.length === 0 ? (
            <EmptyState
              title="No suspicious bidding anomalies detected"
              description="Our server-side anomaly detector scans for rapid burst bidding and sudden >3x bid spikes."
              icon={<Activity className="h-6 w-6" aria-hidden="true" />}
            />
          ) : (
            <div className="space-y-3">
              {alerts.map((al) => (
                <div
                  key={al.bid_id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-500/40 bg-[var(--status-warning-bg)] p-4 text-sm"
                >
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="mt-0.5 h-5 w-5 text-amber-600" aria-hidden="true" />
                    <div>
                      <p className="font-bold text-[var(--text-primary)]">{al.alert_reason}</p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Bidder: <strong>{al.bidder_name}</strong> · Auction:{' '}
                        <Link to={`/auctions/${al.auction_id}`} className="underline">
                          {al.auction_title}
                        </Link>
                      </p>
                    </div>
                  </div>
                  <span className="tabular-nums font-extrabold">{formatCurrency(al.bid_amount)}</span>
                </div>
              ))}
            </div>
          )
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        confirmLabel={confirmState?.confirmLabel ?? 'Confirm'}
        variant={confirmState?.variant ?? 'primary'}
        loading={processingAction}
        onConfirm={() => {
          if (!confirmState) return;
          setProcessingAction(true);
          void confirmState.action().finally(() => {
            setProcessingAction(false);
            setConfirmState(null);
          });
        }}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}
