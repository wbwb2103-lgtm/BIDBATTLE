import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Award,
  Bell,
  Bookmark,
  CheckCircle2,
  Gavel,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { EmptyState } from '../components/common/EmptyState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { auctionService } from '../services/auctionService';
import { bidService, type BuyerBidSummaryRow } from '../services/bidService';
import { notificationService } from '../services/notificationService';
import { isSupabaseConfigured, supabase } from '../services/supabase';
import type { AuctionWithDetails, Bid, NotificationItem, WatchlistItem } from '../types/database';
import { formatCurrency, formatRelativeTime } from '../utils/formatters';

export function BuyerDashboard() {
  const { user, profile } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState({
    totalBidsPlaced: 0,
    activeParticipated: 0,
    currentlyWinning: 0,
    outbidCount: 0,
    wonCount: 0,
  });
  const [participated, setParticipated] = useState<BuyerBidSummaryRow[]>([]);
  const [recentBids, setRecentBids] = useState<(Bid & { auction?: AuctionWithDetails })[]>([]);
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [activeTab, setActiveTab] = useState<'overview' | 'winning' | 'outbid' | 'won' | 'watchlist'>('overview');

  const loadBuyerData = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const [bidData, watchData, notifData] = await Promise.all([
        bidService.getBuyerDashboardBids(user.id),
        auctionService.getWatchlist(user.id),
        notificationService.getNotifications(user.id, 6),
      ]);

      setStats(bidData.stats);
      setParticipated(bidData.participatedAuctions);
      setRecentBids(bidData.recentBids);
      setWatchlist(watchData);
      setNotifications(notifData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load buyer dashboard.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadBuyerData();
  }, [loadBuyerData]);

  useEffect(() => {
    if (!user || !isSupabaseConfigured) return;
    const channel = supabase
      .channel(`buyer-dashboard-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` },
        () => void loadBuyerData()
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'auctions' },
        () => void loadBuyerData()
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user, loadBuyerData]);

  const handleRemoveWatchlist = async (auctionId: string) => {
    if (!user) return;
    try {
      await auctionService.toggleWatchlist(user.id, auctionId);
      setWatchlist((prev) => prev.filter((w) => w.auction_id !== auctionId));
      showToast({ title: 'Removed from Watchlist', variant: 'info' });
    } catch (err) {
      showToast({
        title: 'Error',
        description: err instanceof Error ? err.message : 'Could not update watchlist.',
        variant: 'error',
      });
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12">
        <LoadingSpinner label="Loading buyer activity..." />
      </div>
    );
  }

  const winningList = participated.filter((p) => p.state === 'winning');
  const outbidList = participated.filter((p) => p.state === 'outbid');
  const wonList = participated.filter((p) => p.state === 'won');

  const displayedAuctions =
    activeTab === 'winning'
      ? winningList
      : activeTab === 'outbid'
        ? outbidList
        : activeTab === 'won'
          ? wonList
          : participated;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold">Buyer Dashboard</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Welcome back, {profile?.full_name || 'Bidder'}. Track your active bids, wins, and watchlisted items.
          </p>
        </div>
        <Link
          to="/auctions"
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--brand-blue)] px-5 py-2.5 text-sm font-bold text-white hover:bg-[var(--brand-blue-hover)]"
        >
          <Gavel className="h-4 w-4" aria-hidden="true" />
          Browse Live Auctions
        </Link>
      </div>

      {error && (
        <div role="alert" className="mb-6 rounded-2xl border border-red-500/30 bg-[var(--status-danger-bg)] p-4 text-sm text-[var(--status-danger)]">
          {error}
        </div>
      )}

      {/* Stat Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { label: 'Total Bids Placed', value: stats.totalBidsPlaced, icon: <Gavel className="h-5 w-5 text-blue-500" /> },
          { label: 'Active Participated', value: stats.activeParticipated, icon: <TrendingUp className="h-5 w-5 text-indigo-500" /> },
          { label: 'Currently Winning', value: stats.currentlyWinning, icon: <CheckCircle2 className="h-5 w-5 text-emerald-500" /> },
          { label: 'Outbid Alerts', value: stats.outbidCount, icon: <AlertTriangle className="h-5 w-5 text-amber-500" /> },
          { label: 'Auctions Won', value: stats.wonCount, icon: <Award className="h-5 w-5 text-purple-500" /> },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                {card.label}
              </span>
              {card.icon}
            </div>
            <p className="tabular-nums mt-2 text-3xl font-black text-[var(--text-primary)]">{card.value}</p>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="mt-8 flex flex-wrap gap-2 border-b border-[var(--border-subtle)] pb-3">
        {[
          { key: 'overview', label: `All Participated (${participated.length})` },
          { key: 'winning', label: `Winning (${winningList.length})` },
          { key: 'outbid', label: `Outbid (${outbidList.length})` },
          { key: 'won', label: `Won Auctions (${wonList.length})` },
          { key: 'watchlist', label: `Watchlist (${watchlist.length})` },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key as typeof activeTab)}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
              activeTab === tab.key
                ? 'bg-[#111827] text-white'
                : 'bg-[var(--surface-card)] text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="mt-6 grid gap-8 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {activeTab === 'watchlist' ? (
            watchlist.length === 0 ? (
              <EmptyState
                title="Your watchlist is empty"
                description="Save interesting auctions while browsing so you never miss closing time."
                icon={<Bookmark className="h-6 w-6" aria-hidden="true" />}
              />
            ) : (
              <div className="space-y-3">
                {watchlist.map((w) => (
                  <div
                    key={w.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4 shadow-sm"
                  >
                    <div className="flex items-center gap-4">
                      {w.auction?.images?.[0]?.image_url && (
                        <img
                          src={w.auction.images[0].image_url}
                          alt={w.auction.title}
                          className="h-14 w-16 rounded-xl object-cover"
                        />
                      )}
                      <div>
                        <Link
                          to={`/auctions/${w.auction_id}`}
                          className="font-bold text-[var(--text-primary)] hover:text-[var(--brand-blue)]"
                        >
                          {w.auction?.title || 'Auction'}
                        </Link>
                        <p className="tabular-nums text-xs text-[var(--text-secondary)]">
                          Current Bid: {formatCurrency(w.auction?.current_bid || w.auction?.starting_price)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Link
                        to={`/auctions/${w.auction_id}`}
                        className="rounded-xl bg-[var(--brand-blue)] px-3.5 py-2 text-xs font-bold text-white"
                      >
                        View
                      </Link>
                      <button
                        type="button"
                        onClick={() => void handleRemoveWatchlist(w.auction_id)}
                        aria-label="Remove from watchlist"
                        className="rounded-xl border border-[var(--border-strong)] p-2 text-[var(--text-secondary)] hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : displayedAuctions.length === 0 ? (
            <EmptyState
              title="No auctions in this view yet"
              description="Place a bid on an active listing to track your real-time bidding position here."
              action={
                <Link to="/auctions" className="rounded-xl bg-[var(--brand-blue)] px-5 py-2.5 text-sm font-bold text-white">
                  Explore Auctions
                </Link>
              }
            />
          ) : (
            <div className="bb-table-wrapper rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-sm" tabIndex={0} role="region" aria-label="Participated Auctions">
              <table className="bb-table bb-table--stackable text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                    <th className="px-4 py-3">Auction</th>
                    <th className="px-4 py-3">Your Max Bid</th>
                    <th className="px-4 py-3">Highest Bid</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {displayedAuctions.map((row) => (
                    <tr key={row.auction.id}>
                      <td data-label="Auction" className="px-4 py-3.5 font-semibold">
                        <Link to={`/auctions/${row.auction.id}`} className="hover:text-[var(--brand-blue)]">
                          {row.auction.title}
                        </Link>
                      </td>
                      <td data-label="Your Max Bid" className="tabular-nums px-4 py-3.5 font-bold">
                        {formatCurrency(row.userMaxBid)}
                      </td>
                      <td data-label="Highest Bid" className="tabular-nums px-4 py-3.5">
                        {formatCurrency(row.auction.current_bid)}
                      </td>
                      <td data-label="Status" className="px-4 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${
                            row.state === 'winning' || row.state === 'won'
                              ? 'bg-[var(--status-success-bg)] text-[var(--status-success)]'
                              : row.state === 'outbid'
                                ? 'bg-[var(--status-warning-bg)] text-[var(--status-warning)]'
                                : 'bg-[var(--surface-elevated)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {row.state === 'winning'
                            ? 'Leading'
                            : row.state === 'outbid'
                              ? 'Outbid'
                              : row.state === 'won'
                                ? 'Won'
                                : row.state === 'lost'
                                  ? 'Ended'
                                  : 'Cancelled'}
                        </span>
                      </td>
                      <td data-label="Action" className="px-4 py-3.5 text-right">
                        <Link
                          to={row.state === 'won' ? `/auctions/${row.auction.id}/winner` : `/auctions/${row.auction.id}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#111827] px-3 py-1.5 text-xs font-bold text-white hover:bg-[var(--brand-blue)]"
                        >
                          {row.state === 'won' ? 'Claim & Settle' : 'Open'}
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Recent Bidding Activity */}
          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-sm">
            <h2 className="text-lg font-bold">Recent Bidding Activity</h2>
            {recentBids.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--text-secondary)]">No bids placed yet.</p>
            ) : (
              <ul className="mt-4 space-y-2.5">
                {recentBids.slice(0, 8).map((b) => (
                  <li
                    key={b.id}
                    className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-4 py-2.5 text-sm"
                  >
                    <div>
                      <Link
                        to={`/auctions/${b.auction_id}`}
                        className="font-semibold text-[var(--text-primary)] hover:text-[var(--brand-blue)]"
                      >
                        {b.auction?.title || 'Auction'}
                      </Link>
                      <p className="text-xs text-[var(--text-secondary)]">{formatRelativeTime(b.created_at)}</p>
                    </div>
                    <span className="tabular-nums font-bold text-[var(--brand-blue)]">
                      {formatCurrency(b.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Notifications Sidebar */}
        <aside className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-sm lg:col-span-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <Bell className="h-5 w-5 text-[var(--brand-blue)]" aria-hidden="true" />
              Notifications
            </h2>
            <Link to="/notifications" className="text-xs font-semibold text-[var(--brand-blue)] hover:underline">
              View All
            </Link>
          </div>

          {notifications.length === 0 ? (
            <p className="mt-4 text-sm text-[var(--text-secondary)]">No notifications yet.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {notifications.map((n) => (
                <li
                  key={n.id}
                  className={`rounded-xl border p-3.5 text-xs ${
                    n.is_read
                      ? 'border-[var(--border-subtle)] bg-[var(--surface-inset)]'
                      : 'border-blue-500/40 bg-blue-500/5'
                  }`}
                >
                  <p className="font-bold text-[var(--text-primary)]">{n.title}</p>
                  <p className="mt-1 leading-relaxed text-[var(--text-secondary)]">{n.message}</p>
                  <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                    {formatRelativeTime(n.created_at)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}
