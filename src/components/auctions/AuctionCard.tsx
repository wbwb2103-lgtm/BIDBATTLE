import { Link } from 'react-router-dom';
import { ArrowUpRight, Gavel, Image as ImageIcon, ShieldCheck } from 'lucide-react';
import type { AuctionWithDetails } from '../../types/database';
import { CONDITION_LABELS, formatCurrency, getEffectiveAuctionStatus } from '../../utils/formatters';
import { CountdownTimer } from '../common/CountdownTimer';

interface AuctionCardProps {
  auction: AuctionWithDetails;
}

export function AuctionCard({ auction }: AuctionCardProps) {
  const coverImage = auction.images?.[0]?.image_url;
  const effectiveStatus = getEffectiveAuctionStatus(auction);
  const hasBids = auction.bid_count > 0 && Number(auction.current_bid) > 0;

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-[var(--brand-blue)]/40 hover:shadow-lg">
      <Link to={`/auctions/${auction.id}`} className="relative block aspect-[4/3] overflow-hidden bg-[var(--surface-elevated)]">
        {coverImage ? (
          <img
            src={coverImage}
            alt={auction.title}
            loading="lazy"
            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[var(--text-muted)]">
            <ImageIcon className="h-10 w-10" aria-hidden="true" />
          </div>
        )}

        <div className="absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
          {auction.category?.name && (
            <span className="rounded-full bg-[#111827]/85 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
              {auction.category.name}
            </span>
          )}
          <span className="rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-slate-800 backdrop-blur-sm">
            {CONDITION_LABELS[auction.condition]}
          </span>
        </div>

        {auction.is_featured && (
          <div className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 shadow-sm">
            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
            Featured
          </div>
        )}
      </Link>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <CountdownTimer
            startTime={auction.start_time}
            endTime={auction.end_time}
            status={effectiveStatus}
            compact
          />
          <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)]">
            <Gavel className="h-3.5 w-3.5 text-[var(--brand-blue)]" aria-hidden="true" />
            {auction.bid_count} {auction.bid_count === 1 ? 'bid' : 'bids'}
          </span>
        </div>

        <Link
          to={`/auctions/${auction.id}`}
          className="mt-3 line-clamp-2 text-base font-bold leading-snug text-[var(--text-primary)] transition group-hover:text-[var(--brand-blue)]"
        >
          {auction.title}
        </Link>

        <div className="mt-auto pt-4">
          <div className="flex items-end justify-between gap-3 border-t border-[var(--border-subtle)] pt-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                {hasBids ? 'Current Highest Bid' : 'Starting Price'}
              </p>
              <p className="tabular-nums mt-0.5 text-lg font-extrabold text-[var(--text-primary)]">
                {formatCurrency(hasBids ? auction.current_bid : auction.starting_price)}
              </p>
              {hasBids && (
                <p className="tabular-nums text-[11px] text-[var(--text-muted)]">
                  Start: {formatCurrency(auction.starting_price)}
                </p>
              )}
            </div>

            <Link
              to={`/auctions/${auction.id}`}
              className="inline-flex items-center gap-1 rounded-xl bg-[#111827] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[var(--brand-blue)]"
            >
              View Auction
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}
