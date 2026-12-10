import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  Gavel,
  Package,
  PlusCircle,
  XCircle,
} from 'lucide-react';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { auctionService } from '../services/auctionService';
import type { AuctionWithDetails } from '../types/database';
import { formatCurrency, formatDateTime, getEffectiveAuctionStatus } from '../utils/formatters';

export function SellerDashboard() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [auctions, setAuctions] = useState<AuctionWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterTab, setFilterTab] = useState<'all' | 'active' | 'pending' | 'ended' | 'rejected'>('all');
  const [cancelTarget, setCancelTarget] = useState<AuctionWithDetails | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const loadSellerListings = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const items = await auctionService.getSellerAuctions(user.id);
      setAuctions(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load seller listings.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadSellerListings();
  }, [loadSellerListings]);

  const handleConfirmCancel = async () => {
    if (!user || !cancelTarget) return;
    setCancelling(true);
    try {
      await auctionService.cancelAuction(cancelTarget.id, user.id);
      showToast({
        title: 'Listing Cancelled',
        description: `"${cancelTarget.title}" has been cancelled.`,
        variant: 'info',
      });
      setCancelTarget(null);
      await loadSellerListings();
    } catch (err) {
      showToast({
        title: 'Cannot Cancel',
        description: err instanceof Error ? err.message : 'Only listings without bids can be cancelled.',
        variant: 'error',
      });
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12">
        <LoadingSpinner label="Loading seller inventory..." />
      </div>
    );
  }

  const activeCount = auctions.filter(
    (a) => a.approval_status === 'approved' && getEffectiveAuctionStatus(a) === 'active'
  ).length;
  const pendingCount = auctions.filter((a) => a.approval_status === 'pending').length;
  const completedCount = auctions.filter((a) => getEffectiveAuctionStatus(a) === 'ended').length;
  const totalBidsReceived = auctions.reduce((sum, a) => sum + (a.bid_count || 0), 0);

  const filtered = auctions.filter((a) => {
    if (filterTab === 'active') return a.approval_status === 'approved' && getEffectiveAuctionStatus(a) === 'active';
    if (filterTab === 'pending') return a.approval_status === 'pending';
    if (filterTab === 'ended') return getEffectiveAuctionStatus(a) === 'ended';
    if (filterTab === 'rejected') return a.approval_status === 'rejected';
    return true;
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold">Seller Dashboard</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Manage product listings, monitor approval status, inspect bids, and track auction results.
          </p>
        </div>
        <Link
          to="/sell"
          className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-amber-400"
        >
          <PlusCircle className="h-4 w-4" aria-hidden="true" />
          Add New Product
        </Link>
      </div>

      {error && (
        <div role="alert" className="mb-6 rounded-2xl border border-red-500/30 bg-[var(--status-danger-bg)] p-4 text-sm text-[var(--status-danger)]">
          {error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { label: 'Total Listed', value: auctions.length, icon: <Package className="h-5 w-5 text-blue-500" /> },
          { label: 'Active Auctions', value: activeCount, icon: <CheckCircle2 className="h-5 w-5 text-emerald-500" /> },
          { label: 'Pending Approval', value: pendingCount, icon: <Clock className="h-5 w-5 text-amber-500" /> },
          { label: 'Completed', value: completedCount, icon: <Award className="h-5 w-5 text-purple-500" /> },
          { label: 'Total Bids Received', value: totalBidsReceived, icon: <Gavel className="h-5 w-5 text-indigo-500" /> },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                {stat.label}
              </span>
              {stat.icon}
            </div>
            <p className="tabular-nums mt-2 text-3xl font-black">{stat.value}</p>
          </div>
        ))}
      </div>

      <div className="mt-8 flex flex-wrap gap-2 border-b border-[var(--border-subtle)] pb-3">
        {[
          { key: 'all', label: `All (${auctions.length})` },
          { key: 'active', label: `Active (${activeCount})` },
          { key: 'pending', label: `Pending Approval (${pendingCount})` },
          { key: 'ended', label: `Completed (${completedCount})` },
          { key: 'rejected', label: 'Rejected' },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilterTab(tab.key as typeof filterTab)}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
              filterTab === tab.key
                ? 'bg-[#111827] text-white'
                : 'bg-[var(--surface-card)] text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {filtered.length === 0 ? (
          <EmptyState
            title="No listings in this category"
            description="Create a new auction listing to submit your product for marketplace approval."
            action={
              <Link
                to="/sell"
                className="rounded-xl bg-[var(--brand-blue)] px-5 py-2.5 text-sm font-bold text-white"
              >
                Create Auction Listing
              </Link>
            }
          />
        ) : (
          <div
            className="bb-table-wrapper rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-sm"
            tabIndex={0}
            role="region"
            aria-label="Seller product listings"
          >
            <table className="bb-table bb-table--stackable text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Approval</th>
                  <th className="px-4 py-3">Auction State</th>
                  <th className="px-4 py-3">Highest / Start</th>
                  <th className="px-4 py-3">Bids</th>
                  <th className="px-4 py-3">Ends</th>
                  <th className="px-4 py-3 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filtered.map((item) => {
                  const effStatus = getEffectiveAuctionStatus(item);
                  const canEdit = effStatus !== 'ended' && effStatus !== 'cancelled';
                  const canCancel = item.bid_count === 0 && effStatus !== 'ended' && effStatus !== 'cancelled';

                  return (
                    <tr key={item.id}>
                      <td data-label="Product" className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          {item.images?.[0]?.image_url && (
                            <img
                              src={item.images[0].image_url}
                              alt=""
                              className="h-10 w-12 rounded-lg object-cover"
                            />
                          )}
                          <div>
                            <Link to={`/auctions/${item.id}`} className="font-bold hover:text-[var(--brand-blue)]">
                              {item.title}
                            </Link>
                            {item.rejection_reason && (
                              <p className="text-xs text-[var(--status-danger)]">
                                Reason: {item.rejection_reason}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td data-label="Approval" className="px-4 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold uppercase ${
                            item.approval_status === 'approved'
                              ? 'bg-[var(--status-success-bg)] text-[var(--status-success)]'
                              : item.approval_status === 'rejected'
                                ? 'bg-[var(--status-danger-bg)] text-[var(--status-danger)]'
                                : 'bg-[var(--status-warning-bg)] text-[var(--status-warning)]'
                          }`}
                        >
                          {item.approval_status}
                        </span>
                      </td>
                      <td data-label="Auction State" className="px-4 py-3.5 capitalize">
                        {effStatus}
                      </td>
                      <td data-label="Highest / Start" className="tabular-nums px-4 py-3.5 font-bold">
                        {formatCurrency(item.bid_count > 0 ? item.current_bid : item.starting_price)}
                      </td>
                      <td data-label="Bids" className="tabular-nums px-4 py-3.5">
                        {item.bid_count}
                      </td>
                      <td data-label="Ends" className="px-4 py-3.5 text-xs text-[var(--text-secondary)]">
                        {formatDateTime(item.end_time)}
                      </td>
                      <td data-label="Manage" className="px-4 py-3.5">
                        <div className="flex flex-wrap justify-end gap-2">
                          <Link
                            to={effStatus === 'ended' ? `/auctions/${item.id}/winner` : `/auctions/${item.id}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-elevated)]"
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            {effStatus === 'ended' ? 'Result' : 'View'}
                          </Link>
                          {canEdit && (
                            <Link
                              to={`/auctions/${item.id}/edit`}
                              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-elevated)]"
                            >
                              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                              Edit
                            </Link>
                          )}
                          {canCancel && (
                            <button
                              type="button"
                              onClick={() => setCancelTarget(item)}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-500/40 px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-500/10"
                            >
                              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              Cancel
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel Auction Listing?"
        description={
          cancelTarget
            ? `Are you sure you want to cancel "${cancelTarget.title}"? Cancelled listings cannot be reopened.`
            : ''
        }
        confirmLabel="Cancel Listing"
        variant="danger"
        loading={cancelling}
        onConfirm={() => void handleConfirmCancel()}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}
