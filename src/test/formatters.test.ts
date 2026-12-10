import { describe, expect, it } from 'vitest';
import {
  formatCurrency,
  getCountdownParts,
  getEffectiveAuctionStatus,
  getMinimumNextBid,
} from '../utils/formatters';

describe('Auction formatting & math helpers', () => {
  it('formats USD currency consistently', () => {
    expect(formatCurrency(1250)).toBe('$1,250.00');
    expect(formatCurrency('49.5')).toBe('$49.50');
    expect(formatCurrency(null)).toBe('$0.00');
  });

  it('computes minimum valid next bid for unbid and active auctions', () => {
    expect(
      getMinimumNextBid({
        starting_price: 100,
        current_bid: 0,
        minimum_increment: 15,
        bid_count: 0,
      })
    ).toBe(100);

    expect(
      getMinimumNextBid({
        starting_price: 100,
        current_bid: 160,
        minimum_increment: 15,
        bid_count: 3,
      })
    ).toBe(175);
  });

  it('computes countdown urgency and expiration', () => {
    const now = 1_700_000_000_000;
    const thirtyMinLater = new Date(now + 30 * 60 * 1000).toISOString();
    const parts = getCountdownParts(thirtyMinLater, now);
    expect(parts.isExpired).toBe(false);
    expect(parts.isUrgent).toBe(true);
    expect(parts.minutes).toBe(30);

    const past = new Date(now - 5000).toISOString();
    expect(getCountdownParts(past, now).isExpired).toBe(true);
  });

  it('determines effective auction status from timestamps and DB status', () => {
    const now = 1_700_000_000_000;
    const past = new Date(now - 60_000).toISOString();
    const future = new Date(now + 60_000).toISOString();
    const farFuture = new Date(now + 120_000).toISOString();

    expect(
      getEffectiveAuctionStatus({ status: 'scheduled', start_time: future, end_time: farFuture }, now)
    ).toBe('scheduled');
    expect(
      getEffectiveAuctionStatus({ status: 'scheduled', start_time: past, end_time: future }, now)
    ).toBe('active');
    expect(
      getEffectiveAuctionStatus({ status: 'active', start_time: past, end_time: past }, now)
    ).toBe('ended');
    expect(
      getEffectiveAuctionStatus({ status: 'cancelled', start_time: past, end_time: future }, now)
    ).toBe('cancelled');
  });
});
