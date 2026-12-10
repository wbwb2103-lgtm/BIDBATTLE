import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  CheckCircle2,
  CreditCard,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { EmptyState } from '../components/common/EmptyState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { useToast } from '../contexts/ToastContext';
import { paymentService } from '../services/paymentService';
import { loadRazorpayCheckout, openRazorpayCheckout } from '../services/razorpay';
import type { WinnerDetailsResponse } from '../types/database';
import { formatCurrency, formatDateTime } from '../utils/formatters';

export function AuctionWinner() {
  const { id } = useParams<{ id: string }>();
  const { showToast } = useToast();

  const [details, setDetails] = useState<WinnerDetailsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openingCheckout, setOpeningCheckout] = useState(false);
  const [verifyingPayment, setVerifyingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const checkoutInProgress = useRef(false);
  const autoOpenedAuction = useRef<string | null>(null);

  const loadWinner = useCallback(async () => {
    if (!id) return;
    setError(null);
    try {
      const res = await paymentService.getWinnerDetails(id);
      if (!res.found) {
        setError(res.error || 'Auction result not found.');
        setDetails(null);
      } else {
        setDetails(res);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to retrieve auction outcome.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadWinner();
  }, [loadWinner]);

  const startRazorpayCheckout = useCallback(async () => {
    if (!id || !details?.is_winner || !details.payment ||
        !['pending', 'processing', 'failed'].includes(details.payment.payment_status) ||
        checkoutInProgress.current) {
      return;
    }

    checkoutInProgress.current = true;
    setPaymentError(null);
    setOpeningCheckout(true);
    try {
      const order = await paymentService.createRazorpayOrder(id);
      await loadRazorpayCheckout();
      openRazorpayCheckout({
        key: order.key_id,
        amount: order.amount,
        currency: order.currency,
        name: 'BidBattle',
        description: `Winning bid: ${order.title}`,
        order_id: order.order_id,
        prefill: {
          name: details.winner_contact?.full_name,
          email: details.winner_contact?.email,
          contact: details.winner_contact?.phone ?? undefined,
        },
        theme: { color: '#2563eb' },
        handler: async (result) => {
          setOpeningCheckout(false);
          setVerifyingPayment(true);
          try {
            await paymentService.verifyRazorpayPayment(id, result);
            showToast({
              title: 'Payment confirmed',
              description: `Your payment of ${formatCurrency(details.winning_bid)} was verified.`,
              variant: 'success',
            });
            await loadWinner();
          } catch (err) {
            setPaymentError(
              err instanceof Error
                ? err.message
                : 'Payment was submitted but could not be verified yet.'
            );
          } finally {
            setVerifyingPayment(false);
            checkoutInProgress.current = false;
          }
        },
        modal: {
          ondismiss: () => {
            setOpeningCheckout(false);
            checkoutInProgress.current = false;
          },
        },
      }, (failure) => {
        setPaymentError(failure.error?.description || 'Razorpay could not complete the payment.');
        setOpeningCheckout(false);
        checkoutInProgress.current = false;
      });
    } catch (err) {
      setPaymentError(err instanceof Error ? err.message : 'Unable to open Razorpay checkout.');
      checkoutInProgress.current = false;
    } finally {
      setOpeningCheckout(false);
    }
  }, [id, details, loadWinner, showToast]);

  useEffect(() => {
    if (
      loading ||
      !id ||
      !details?.is_winner ||
      details.status !== 'ended' ||
      !details.payment ||
      !['pending', 'processing', 'failed'].includes(details.payment.payment_status) ||
      autoOpenedAuction.current === id
    ) {
      return;
    }

    autoOpenedAuction.current = id;
    void startRazorpayCheckout();
  }, [loading, id, details, startRazorpayCheckout]);

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16">
        <LoadingSpinner label="Verifying official database auction outcome..." />
      </div>
    );
  }

  if (error || !details) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <EmptyState
          title="Auction Result Unavailable"
          description={error || 'Could not retrieve official auction results.'}
          action={
            <Link to="/auctions" className="rounded-xl bg-[var(--brand-blue)] px-5 py-2.5 text-sm font-bold text-white">
              Browse Auctions
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <Link
        to={`/auctions/${details.auction_id}`}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--brand-blue)] hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to Auction Listing
      </Link>

      <div className="mt-4 overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-lg">
        <div className="bg-[#111827] px-6 py-8 text-white sm:px-8">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-amber-300">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            Verified Server-Side Outcome
          </div>
          <h1 className="mt-3 text-2xl font-extrabold sm:text-3xl">{details.title}</h1>
          <p className="mt-1 text-sm text-slate-300">
            Status: <strong className="uppercase">{details.status}</strong> · Closed{' '}
            {details.end_time ? formatDateTime(details.end_time) : ''}
          </p>
        </div>

        <div className="p-6 sm:p-8">
          {details.status !== 'ended' ? (
            <EmptyState
              title="Auction Still In Progress"
              description="Winner determination runs automatically on the server when the scheduled end time arrives."
              action={
                <Link
                  to={`/auctions/${details.auction_id}`}
                  className="rounded-xl bg-[var(--brand-blue)] px-5 py-2.5 text-sm font-bold text-white"
                >
                  Return to Live Auction
                </Link>
              }
            />
          ) : !details.has_winner ? (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] p-8 text-center">
              <AlertCircle className="mx-auto h-10 w-10 text-[var(--text-muted)]" aria-hidden="true" />
              <h2 className="mt-3 text-xl font-bold">Ended With No Bids</h2>
              <p className="mt-2 text-sm text-[var(--text-secondary)]">
                No valid bids were placed before the closing deadline, so no winner was recorded.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-6">
                <div className="flex items-center gap-4">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500 text-white">
                    <Award className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                      Official Winning Bid
                    </p>
                    <p className="tabular-nums text-3xl font-black text-[var(--text-primary)]">
                      {formatCurrency(details.winning_bid)}
                    </p>
                  </div>
                </div>

                <div className="text-right">
                  <p className="text-xs text-[var(--text-secondary)]">Winning Bidder</p>
                  <p className="text-lg font-extrabold text-[var(--text-primary)]">
                    {details.winner_public_name}
                  </p>
                  <p className="text-xs text-[var(--text-secondary)]">{details.bid_count} total bids</p>
                </div>
              </div>

              {!details.is_authorized_participant ? (
                <div className="flex items-start gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] p-5 text-sm text-[var(--text-secondary)]">
                  <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[var(--brand-blue)]" aria-hidden="true" />
                  <div>
                    <p className="font-bold text-[var(--text-primary)]">Participant Privacy Protected</p>
                    <p className="mt-1 text-xs">
                      Private contact and payment details are visible only to the verified winning buyer, the seller, and authorized administrators.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="grid gap-6 md:grid-cols-2">
                  {/* Authorized Contact Card */}
                  <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] p-5">
                    <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                      {details.is_winner ? 'Seller Contact' : 'Winner Contact'}
                    </h2>
                    <div className="mt-4 space-y-2.5 text-sm">
                      <p className="flex items-center gap-2 font-bold">
                        <UserIcon className="h-4 w-4 text-[var(--brand-blue)]" aria-hidden="true" />
                        {details.is_winner ? details.seller_info?.full_name : details.winner_contact?.full_name}
                      </p>
                      <p className="flex items-center gap-2 text-[var(--text-secondary)]">
                        <Mail className="h-4 w-4" aria-hidden="true" />
                        {(details.is_winner ? details.seller_info?.email : details.winner_contact?.email) || 'Not provided'}
                      </p>
                      <p className="flex items-center gap-2 text-[var(--text-secondary)]">
                        <Phone className="h-4 w-4" aria-hidden="true" />
                        {(details.is_winner ? details.seller_info?.phone : details.winner_contact?.phone) || 'Not provided'}
                      </p>
                    </div>
                  </div>

                  {/* Razorpay Checkout */}
                  <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-inset)] p-5">
                    <div className="flex items-center justify-between">
                      <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                        <CreditCard className="h-4 w-4 text-[var(--brand-blue)]" aria-hidden="true" />
                        Payment
                      </h2>
                      <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">
                        Razorpay secure checkout
                      </span>
                    </div>

                    <p className="mt-3 text-sm">
                      Status:{' '}
                      <strong className="uppercase text-[var(--brand-blue)]">
                        {details.payment?.payment_status ?? 'pending'}
                      </strong>
                    </p>
                    {details.payment?.payment_reference && (
                      <p className="mt-1 font-mono text-xs text-[var(--text-secondary)]">
                        Ref: {details.payment.payment_reference}
                      </p>
                    )}

                    <p className="mt-2 text-xs text-[var(--text-muted)]">
                      Payment is verified by the server before the auction is marked paid.
                    </p>

                    {paymentError && (
                      <p role="alert" className="mt-3 rounded-lg bg-red-500/10 p-3 text-xs text-red-600 dark:text-red-400">
                        {paymentError}
                      </p>
                    )}

                    {details.is_winner &&
                      !['paid', 'simulated_paid', 'refunded'].includes(details.payment?.payment_status ?? '') && (
                      <button
                        type="button"
                        onClick={() => void startRazorpayCheckout()}
                        disabled={openingCheckout || verifyingPayment}
                        className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        {openingCheckout
                          ? 'Preparing secure checkout...'
                          : verifyingPayment
                            ? 'Verifying payment...'
                            : `${details.payment?.payment_status === 'failed' ? 'Retry' : 'Pay'} with Razorpay (${formatCurrency(details.winning_bid)})`}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
