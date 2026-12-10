import type { Auction, AuctionCondition, AuctionStatus } from '../types/database';

export const CONDITION_LABELS: Record<AuctionCondition, string> = {
  new: 'Brand New',
  like_new: 'Like New',
  good: 'Good',
  fair: 'Fair',
  vintage: 'Vintage / Collectible',
};

export function formatCurrency(value: number | string | null | undefined): string {
  const numeric = typeof value === 'string' ? Number(value) : value;
  if (numeric === null || numeric === undefined || Number.isNaN(numeric)) {
    return '$0.00';
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(numeric);
}

export function formatDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Invalid date';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function formatRelativeTime(isoString: string): string {
  const date = new Date(isoString);
  const diffMs = date.getTime() - Date.now();
  const absSeconds = Math.round(Math.abs(diffMs) / 1000);
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

  if (absSeconds < 60) return rtf.format(Math.round(diffMs / 1000), 'second');
  const absMinutes = Math.round(absSeconds / 60);
  if (absMinutes < 60) return rtf.format(Math.round(diffMs / 60000), 'minute');
  const absHours = Math.round(absMinutes / 60);
  if (absHours < 24) return rtf.format(Math.round(diffMs / 3600000), 'hour');
  return rtf.format(Math.round(diffMs / 86400000), 'day');
}

export function getMinimumNextBid(auction: Pick<Auction, 'starting_price' | 'current_bid' | 'minimum_increment' | 'bid_count'>): number {
  const current = Number(auction.current_bid) || 0;
  const starting = Number(auction.starting_price) || 0;
  const increment = Number(auction.minimum_increment) || 1;
  if (auction.bid_count === 0 || current <= 0) {
    return Number(starting.toFixed(2));
  }
  return Number((current + increment).toFixed(2));
}

export interface CountdownParts {
  totalMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isExpired: boolean;
  isUrgent: boolean;
}

export function getCountdownParts(targetIso: string, nowMs: number = Date.now()): CountdownParts {
  const targetMs = new Date(targetIso).getTime();
  const totalMs = Math.max(0, targetMs - nowMs);
  const isExpired = Number.isNaN(targetMs) || totalMs <= 0;
  const totalSeconds = Math.floor(totalMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return {
    totalMs,
    days,
    hours,
    minutes,
    seconds,
    isExpired,
    isUrgent: !isExpired && totalMs <= 60 * 60 * 1000,
  };
}

export function getEffectiveAuctionStatus(
  auction: Pick<Auction, 'status' | 'start_time' | 'end_time'>,
  nowMs: number = Date.now()
): AuctionStatus {
  if (auction.status === 'cancelled' || auction.status === 'ended') {
    return auction.status;
  }
  const startMs = new Date(auction.start_time).getTime();
  const endMs = new Date(auction.end_time).getTime();
  if (nowMs >= endMs) return 'ended';
  if (nowMs >= startMs) return 'active';
  return 'scheduled';
}

export function toLocalDateTimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
