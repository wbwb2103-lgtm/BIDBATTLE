import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  Bookmark,
  BookmarkCheck,
  Calendar,
  Clock,
  Flag,
  Gavel,
  Image as ImageIcon,
  ShieldCheck,
  User as UserIcon,
  Zap,
} from 'lucide-react';
import { AuctionCard } from '../components/auctions/AuctionCard';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { CountdownTimer } from '../components/common/CountdownTimer';
import { EmptyState } from '../components/common/EmptyState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { auctionService } from '../services/auctionService';
import { bidService } from '../services/bidService';
import { isSupabaseConfigured, supabase } from '../services/supabase';
import type { AuctionWithDetails, PublicBidHistoryEntry } from '../types/database';
import {
  CONDITION_LABELS,
  formatCurrency,
  formatDateTime,
  formatRelativeTime,
  getEffectiveAuctionStatus,
  getMinimumNextBid,
} from '../utils/formatters';

export function AuctionDetails() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [auction, setAuction] = useState<AuctionWithDetails | null>(null);
  const [bidHistory, setBidHistory] = useState<PublicBidHistoryEntry[]>([]);
  const [related, setRelated] = useState<AuctionWithDetails[]>([]);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [watchlisted, setWatchlisted] = useState(false);

  const [bidInput, setBidInput] = useState('');
  const [placingBid, setPlacingBid] = useState(false);
  const [confirmBidAmount, setConfirmBidAmount] = useState<number | null>(null);
  const [outbidBanner, setOutbidBanner] = useState<string | null>(null);
  const [pulsePrice, setPulsePrice] = useState(false);
  const [realtimeStatus, setRealtimeStatus] = useState<'connecting' | 'connected' | 'reconnecting'>('connecting');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Report listing modal state
  const reportDialogRef = useRef<HTMLDialogElement | null>(null);
  const [reportReason, setReportReason] = useState('Counterfeit or Misleading');
  const [reportDesc, setReportDesc] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);

  const previousUserLeadingRef = useRef(false);

  const loadAuctionState = useCallback(async () => {
    if (!id) return;
    try {
      const [auc, history] = await Promise.all([
        auctionService.getAuctionById(id),
        bidService.getAuctionBidHistory(id),
      ]);

      if (!auc) {
        setError('Auction not found or awaiting approval.');
        setAuction(null);
        return;
      }

      setAuction(auc);
      setBidHistory(history);

      const minNext = getMinimumNextBid(auc);
      setBidInput((prev) => {
        const num = Number(prev);
        return !prev || Number.isNaN(num) || num < minNext ? String(minNext) : prev;
      });

      const isCurrentlyLeading = Boolean(history[0]?.is_current_user);
      if (previousUserLeadingRef.current && !isCurrentlyLeading && history.length > 0) {
        setOutbidBanner(
          `You were outbid! The current highest bid is now ${formatCurrency(auc.current_bid)}.`
        );
      }
      previousUserLeadingRef.current = isCurrentlyLeading;

      if (auc.category_id) {
        void auctionService.getRelatedAuctions(auc.category_id, auc.id).then(setRelated).catch(() => setRelated([]));
      }

      if (user) {
        void auctionService.isWatchlisted(user.id, auc.id).then(setWatchlisted).catch(() => setWatchlisted(false));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load auction details.');
    } finally {
      setLoading(false);
    }
  }, [id, user]);

  useEffect(() => {
    setLoading(true);
    setActiveImageIdx(0);
    setOutbidBanner(null);
    previousUserLeadingRef.current = false;
    void loadAuctionState();
  }, [loadAuctionState]);

  useEffect(() => {
    if (auction?.status === 'ended' && user?.id && auction.winner_id === user.id) {
      navigate(`/auctions/${auction.id}/winner`, { replace: true });
    }
  }, [auction?.id, auction?.status, auction?.winner_id, user?.id, navigate]);

  // Supabase Realtime channel for live current_bid, end_time extensions, and bid history
  useEffect(() => {
    if (!id || !isSupabaseConfigured) return;

    let hasConnectedOnce = false;
    const channel = supabase
      .channel(`auction-room-${id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'auctions',
          filter: `id=eq.${id}`,
        },
        (payload) => {
          const updatedRow = payload.new as AuctionWithDetails;
          setPulsePrice(true);
          window.setTimeout(() => setPulsePrice(false), 1200);
          setAuction((prev) => (prev ? { ...prev, ...updatedRow } : prev));
          void loadAuctionState();
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'bids',
          filter: `auction_id=eq.${id}`,
        },
        () => {
          setPulsePrice(true);
          window.setTimeout(() => setPulsePrice(false), 1200);
          void loadAuctionState();
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeStatus('connected');
          // Fetch authoritative DB state on reconnect
          if (hasConnectedOnce) {
            void loadAuctionState();
          }
          hasConnectedOnce = true;
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setRealtimeStatus('reconnecting');
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [id, loadAuctionState]);

  const handleAuctionExpire = useCallback(async () => {
    if (!id) return;
    try {
      await auctionService.syncAuctionStatus(id);
      await loadAuctionState();
    } catch {
      // Cron job will finalize cleanly even if client call fails
    }
  }, [id, loadAuctionState]);

  const executeBid = async (amount: number) => {
    if (!id || !auction) return;
    setPlacingBid(true);
    setOutbidBanner(null);
    try {
      const result = await bidService.placeBid(id, amount);
      if (!result.success) {
        showToast({
          title: 'Bid Rejected',
          description: result.error || 'Your bid could not be accepted.',
          variant: 'error',
        });
        await loadAuctionState();
        return;
      }

      showToast({
        title: result.extended ? 'Bid Placed + Anti-Sniping Extended!' : 'Bid Placed!',
        description: result.message || `Your bid of ${formatCurrency(amount)} is now leading.`,
        variant: 'success',
      });
      previousUserLeadingRef.current = true;
      await loadAuctionState();
    } catch (err) {
      showToast({
        title: 'Bid Error',
        description: err instanceof Error ? err.message : 'Unable to submit bid.',
        variant: 'error',
      });
    } finally {
      setPlacingBid(false);
      setConfirmBidAmount(null);
    }
  };

  const handleBidSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!auction) return;
    const numeric = Number(bidInput);
    const minNext = getMinimumNextBid(auction);

    if (Number.isNaN(numeric) || numeric <= 0) {
      showToast({ title: 'Invalid Amount', description: 'Enter a valid positive bid amount.', variant: 'error' });
      return;
    }

    if (numeric < minNext) {
      showToast({
        title: 'Bid Too Low',
        description: `Minimum valid next bid is ${formatCurrency(minNext)}.`,
        variant: 'warning',
      });
      return;
    }

    // Confirmation dialog for large jump bids or high-value bids
    if (numeric >= minNext * 2 || numeric >= 1000) {
      setConfirmBidAmount(numeric);
    } else {
      void executeBid(numeric);
    }
  };

  const handleWatchlistToggle = async () => {
    if (!user || !id) {
      showToast({
        title: 'Sign in required',
        description: 'Log in to save items to your personal watchlist.',
        variant: 'info',
      });
      return;
    }
    try {
      const added = await auctionService.toggleWatchlist(user.id, id);
      setWatchlisted(added);
      showToast({
        title: added ? 'Added to Watchlist' : 'Removed from Watchlist',
        variant: 'info',
      });
    } catch (err) {
      showToast({
        title: 'Watchlist Error',
        description: err instanceof Error ? err.message : 'Could not update watchlist.',
        variant: 'error',
      });
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !id) return;
    setSubmittingReport(true);
    try {
      await auctionService.submitReport({
        reporterId: user.id,
        auctionId: id,
        reason: reportReason,
        description: reportDesc,
      });
      showToast({
        title: 'Report Submitted',
        description: 'Administrators have been notified and will review this listing.',
        variant: 'success',
      });
      setReportDesc('');
      reportDialogRef.current?.close();
    } catch (err) {
      showToast({
        title: 'Report Failed',
        description: err instanceof Error ? err.message : 'Unable to submit report.',
        variant: 'error',
      });
    } finally {
      setSubmittingReport(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16">
        <LoadingSpinner label="Loading live auction room..." />
      </div>
    );
  }

  if (error || !auction) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <EmptyState
          title="Auction Unavailable"
          description={error || 'This auction may have been removed or is pending approval.'}
          action={
            <Link to="/auctions" className="rounded-xl bg-[var(--brand-blue)] px-5 py-2.5 text-sm font-bold text-white">
              Browse Active Auctions
            </Link>
          }
        />
      </div>
    );
  }

  const images = auction.images ?? [];
  const mainImage = images[activeImageIdx]?.image_url;
  const effectiveStatus = getEffectiveAuctionStatus(auction);
  const minNextBid = getMinimumNextBid(auction);
  const isOwner = Boolean(user && auction.seller_id === user.id);
  const isUserLeading = Boolean(bidHistory[0]?.is_current_user);
  const canBid =
    Boolean(user) &&
    !isOwner &&
    auction.approval_status === 'approved' &&
    effectiveStatus === 'active';

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/auctions"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--brand-blue)] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Browse Auctions
        </Link>

        <div className="flex items-center gap-3">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
              realtimeStatus === 'connected'
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : 'bg-amber-500/15 text-amber-600'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                realtimeStatus === 'connected' ? 'animate-pulse bg-emerald-500' : 'bg-amber-500'
              }`}
            />
            {realtimeStatus === 'connected' ? 'Live Realtime Sync' : 'Syncing Realtime...'}
          </span>

          <button
            type="button"
            onClick={() => void handleWatchlistToggle()}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
              watchlisted
                ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-400'
                : 'border-[var(--border-strong)] bg-[var(--surface-card)] hover:bg-[var(--surface-elevated)]'
            }`}
          >
            {watchlisted ? (
              <BookmarkCheck className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Bookmark className="h-4 w-4" aria-hidden="true" />
            )}
            {watchlisted ? 'Watchlisted' : 'Add to Watchlist'}
          </button>

          {user && !isOwner && (
            <button
              type="button"
              onClick={() => reportDialogRef.current?.showModal()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--status-danger)]"
            >
              <Flag className="h-3.5 w-3.5" aria-hidden="true" />
              Report
            </button>
          )}
        </div>
      </div>

      {auction.approval_status !== 'approved' && (
        <div className="mb-6 rounded-2xl border border-amber-500/40 bg-[var(--status-warning-bg)] p-4 text-sm font-medium text-[var(--status-warning)]">
          Approval Status: <strong className="uppercase">{auction.approval_status}</strong>
          {auction.rejection_reason ? ` — ${auction.rejection_reason}` : ' — Visible only to seller and administrators.'}
        </div>
      )}

      {outbidBanner && (
        <div
          role="alert"
          className="mb-6 flex items-center gap-3 rounded-2xl border border-red-500/40 bg-[var(--status-danger-bg)] p-4 text-sm font-semibold text-[var(--status-danger)]"
        >
          <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{outbidBanner}</span>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Left Column: Image Gallery & Description */}
        <div className="space-y-6 lg:col-span-7">
          <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-sm">
            <div className="relative aspect-[4/3] bg-[var(--surface-elevated)]">
              {mainImage ? (
                <img src={mainImage} alt={auction.title} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-[var(--text-muted)]">
                  <ImageIcon className="h-12 w-12" aria-hidden="true" />
                </div>
              )}
            </div>

            {images.length > 1 && (
              <div className="flex gap-3 overflow-x-auto border-t border-[var(--border-subtle)] p-4">
                {images.map((img, idx) => (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => setActiveImageIdx(idx)}
                    aria-label={`Show image ${idx + 1}`}
                    className={`h-16 w-20 shrink-0 overflow-hidden rounded-xl border-2 transition ${
                      idx === activeImageIdx
                        ? 'border-[var(--brand-blue)] ring-2 ring-[var(--brand-blue)]/30'
                        : 'border-transparent opacity-70 hover:opacity-100'
                    }`}
                  >
                    <img src={img.image_url} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-sm">
            <h2 className="text-lg font-bold">Item Description & Provenance</h2>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-[var(--text-secondary)]">
              {auction.description}
            </p>

            <div className="mt-6 grid gap-4 border-t border-[var(--border-subtle)] pt-5 sm:grid-cols-2">
              <div className="flex items-center gap-3">
                <Calendar className="h-4 w-4 text-[var(--brand-blue)]" aria-hidden="true" />
                <div>
                  <p className="text-xs text-[var(--text-secondary)]">Auction Starts</p>
                  <p className="text-sm font-semibold">{formatDateTime(auction.start_time)}</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Clock className="h-4 w-4 text-[var(--brand-gold)]" aria-hidden="true" />
                <div>
                  <p className="text-xs text-[var(--text-secondary)]">Auction Ends</p>
                  <p className="text-sm font-semibold">{formatDateTime(auction.end_time)}</p>
                </div>
              </div>
            </div>
          </section>

          {/* Seller Information (Public safe projection) */}
          <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 shadow-sm">
            <div className="flex items-center gap-3.5">
              {auction.seller?.avatar_url ? (
                <img
                  src={auction.seller.avatar_url}
                  alt={auction.seller.full_name}
                  className="h-12 w-12 rounded-full object-cover"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-elevated)] text-[var(--text-secondary)]">
                  <UserIcon className="h-6 w-6" aria-hidden="true" />
                </div>
              )}
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Verified Seller
                </p>
                <p className="text-base font-bold text-[var(--text-primary)]">
                  {auction.seller?.full_name || 'BidBattle Seller'}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Identity Protected
            </span>
          </section>
        </div>

        {/* Right Column: Live Bidding Panel & Bid History */}
        <div className="space-y-6 lg:col-span-5">
          <div
            className={`rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-md ${
              pulsePrice ? 'animate-bid-pulse' : ''
            }`}
          >
            <div className="flex flex-wrap items-center gap-2">
              {auction.category?.name && (
                <span className="rounded-full bg-[var(--surface-elevated)] px-3 py-1 text-xs font-semibold">
                  {auction.category.name}
                </span>
              )}
              <span className="rounded-full bg-[var(--surface-elevated)] px-3 py-1 text-xs font-semibold">
                {CONDITION_LABELS[auction.condition]}
              </span>
              <CountdownTimer
                startTime={auction.start_time}
                endTime={auction.end_time}
                status={effectiveStatus}
                onExpire={() => void handleAuctionExpire()}
              />
            </div>

            <h1 className="mt-3 text-2xl font-extrabold leading-tight text-[var(--text-primary)]">
              {auction.title}
            </h1>

            <div className="mt-5 grid grid-cols-2 gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] p-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  {auction.bid_count > 0 ? 'Current Highest Bid' : 'Starting Price'}
                </p>
                <p className="tabular-nums mt-1 text-3xl font-black text-[var(--text-primary)]">
                  {formatCurrency(auction.bid_count > 0 ? auction.current_bid : auction.starting_price)}
                </p>
              </div>

              <div className="border-l border-[var(--border-subtle)] pl-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Bid Details
                </p>
                <p className="mt-1 text-sm font-bold">
                  {auction.bid_count} {auction.bid_count === 1 ? 'total bid' : 'total bids'}
                </p>
                <p className="tabular-nums text-xs text-[var(--text-secondary)]">
                  Min increment: {formatCurrency(auction.minimum_increment)}
                </p>
                <p className="tabular-nums text-xs text-[var(--text-secondary)]">
                  Start price: {formatCurrency(auction.starting_price)}
                </p>
              </div>
            </div>

            {bidHistory[0] && (
              <div className="mt-3 flex items-center justify-between rounded-xl bg-[var(--surface-elevated)] px-3.5 py-2.5 text-xs">
                <span className="text-[var(--text-secondary)]">Current Leader</span>
                <span className="font-bold text-[var(--text-primary)]">
                  {bidHistory[0].bidder_label}
                </span>
              </div>
            )}

            {auction.extension_count > 0 && (
              <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                Anti-sniping extended deadline {auction.extension_count}x (+2 min per late bid)
              </p>
            )}

            {/* Bidding Controls */}
            <div className="mt-6 border-t border-[var(--border-subtle)] pt-5">
              {effectiveStatus === 'ended' ? (
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-center">
                  <Award className="mx-auto h-7 w-7 text-emerald-500" aria-hidden="true" />
                  <p className="mt-2 text-sm font-bold">This auction has closed</p>
                  <Link
                    to={`/auctions/${auction.id}/winner`}
                    className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[#111827] px-5 py-2.5 text-xs font-bold text-white hover:bg-[var(--brand-blue)]"
                  >
                    View Auction Result & Winner
                  </Link>
                </div>
              ) : effectiveStatus === 'cancelled' ? (
                <div className="rounded-xl bg-[var(--status-danger-bg)] p-4 text-center text-sm font-semibold text-[var(--status-danger)]">
                  This auction has been cancelled.
                </div>
              ) : !user ? (
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] p-4 text-center">
                  <p className="text-sm font-semibold">Log in to participate in live bidding</p>
                  <div className="mt-3 flex justify-center gap-3">
                    <Link
                      to="/login"
                      state={{ from: `/auctions/${auction.id}` }}
                      className="rounded-xl bg-[var(--brand-blue)] px-5 py-2.5 text-xs font-bold text-white"
                    >
                      Sign In to Bid
                    </Link>
                    <Link
                      to="/register"
                      className="rounded-xl border border-[var(--border-strong)] px-5 py-2.5 text-xs font-bold"
                    >
                      Register
                    </Link>
                  </div>
                </div>
              ) : isOwner ? (
                <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 p-4 text-center text-sm font-semibold text-[var(--brand-blue)]">
                  You are the seller of this product. Sellers cannot bid on their own listings.
                </div>
              ) : effectiveStatus === 'scheduled' ? (
                <div className="rounded-xl bg-[var(--surface-elevated)] p-4 text-center text-sm font-medium text-[var(--text-secondary)]">
                  Bidding opens on {formatDateTime(auction.start_time)}.
                </div>
              ) : isUserLeading ? (
                <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-center">
                  <p className="text-sm font-bold text-emerald-700 dark:text-emerald-300">
                    You are currently the highest bidder!
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    You will receive an instant notification if another bidder outbids you.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleBidSubmit} className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="bid-amount" className="font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                      Place Your Bid (USD)
                    </label>
                    <span className="tabular-nums font-semibold text-[var(--brand-blue)]">
                      Minimum: {formatCurrency(minNextBid)}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {[0, auction.minimum_increment, auction.minimum_increment * 3].map((extra) => {
                      const val = Number((minNextBid + extra).toFixed(2));
                      return (
                        <button
                          key={extra}
                          type="button"
                          onClick={() => setBidInput(String(val))}
                          className="tabular-nums rounded-lg border border-[var(--border-strong)] bg-[var(--surface-inset)] px-3 py-1.5 text-xs font-bold transition hover:border-[var(--brand-blue)] hover:text-[var(--brand-blue)]"
                        >
                          {formatCurrency(val)}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex gap-2">
                    <input
                      id="bid-amount"
                      type="number"
                      step="0.01"
                      min={minNextBid}
                      required
                      disabled={!canBid || placingBid}
                      value={bidInput}
                      onChange={(e) => setBidInput(e.target.value)}
                      className="tabular-nums min-w-0 flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-4 py-3 text-base font-bold"
                    />
                    <button
                      type="submit"
                      disabled={!canBid || placingBid}
                      className="inline-flex items-center gap-2 rounded-xl bg-[var(--brand-blue)] px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[var(--brand-blue-hover)] disabled:opacity-60"
                    >
                      <Gavel className="h-4 w-4" aria-hidden="true" />
                      {placingBid ? 'Bidding...' : 'Place Bid'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>

          {/* Live Bid History */}
          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Bid History</h2>
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                Immutable Server Ledger
              </span>
            </div>

            {bidHistory.length === 0 ? (
              <p className="mt-4 text-sm text-[var(--text-secondary)]">
                No bids placed yet. Be the first to bid at {formatCurrency(auction.starting_price)}!
              </p>
            ) : (
              <ul className="mt-4 max-h-80 space-y-2.5 overflow-y-auto pr-1">
                {bidHistory.map((bid, idx) => (
                  <li
                    key={bid.id}
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm ${
                      idx === 0
                        ? 'border-emerald-500/40 bg-emerald-500/10'
                        : 'border-[var(--border-subtle)] bg-[var(--surface-inset)]'
                    }`}
                  >
                    <div>
                      <p className="font-bold text-[var(--text-primary)]">
                        {bid.bidder_label}
                        {idx === 0 && (
                          <span className="ml-2 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-white">
                            Highest
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {formatRelativeTime(bid.created_at)}
                      </p>
                    </div>
                    <span className="tabular-nums font-extrabold text-[var(--text-primary)]">
                      {formatCurrency(bid.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {/* Related Product Recommendations */}
      {related.length > 0 && (
        <section className="mt-14 border-t border-[var(--border-subtle)] pt-10">
          <h2 className="mb-6 text-2xl font-extrabold">Similar Active Auctions</h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((item) => (
              <AuctionCard key={item.id} auction={item} />
            ))}
          </div>
        </section>
      )}

      {/* High Bid Confirmation Modal */}
      <ConfirmDialog
        open={confirmBidAmount !== null}
        title="Confirm High Bid"
        description={
          confirmBidAmount !== null
            ? `You are about to submit a binding bid of ${formatCurrency(confirmBidAmount)} on "${auction.title}". Bids are immutable once confirmed.`
            : ''
        }
        confirmLabel={confirmBidAmount !== null ? `Confirm ${formatCurrency(confirmBidAmount)} Bid` : 'Confirm'}
        loading={placingBid}
        onConfirm={() => {
          if (confirmBidAmount !== null) {
            void executeBid(confirmBidAmount);
          }
        }}
        onCancel={() => setConfirmBidAmount(null)}
      />

      {/* Native Report Listing <dialog> */}
      <dialog ref={reportDialogRef} aria-labelledby="report-dialog-title">
        <form onSubmit={handleReportSubmit} className="p-6">
          <h1 id="report-dialog-title" className="text-lg font-bold">
            Report Auction Listing
          </h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Flag suspected fraud, counterfeit items, or policy violations for administrator review.
          </p>

          <div className="mt-4 space-y-3">
            <div>
              <label htmlFor="rep-reason" className="mb-1 block text-xs font-bold uppercase text-[var(--text-secondary)]">
                Reason
              </label>
              <select
                id="rep-reason"
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-3 py-2 text-sm"
              >
                <option>Counterfeit or Misleading</option>
                <option>Prohibited Item</option>
                <option>Suspected Shill Bidding</option>
                <option>Spam or Duplicate Listing</option>
              </select>
            </div>
            <div>
              <label htmlFor="rep-desc" className="mb-1 block text-xs font-bold uppercase text-[var(--text-secondary)]">
                Details
              </label>
              <textarea
                id="rep-desc"
                rows={3}
                required
                value={reportDesc}
                onChange={(e) => setReportDesc(e.target.value)}
                placeholder="Provide details for our moderation team..."
                className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => reportDialogRef.current?.close()}
              className="rounded-xl border border-[var(--border-strong)] px-4 py-2 text-xs font-bold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingReport}
              className="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60"
            >
              {submittingReport ? 'Submitting...' : 'Submit Report'}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
