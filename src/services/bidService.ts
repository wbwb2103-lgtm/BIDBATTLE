import type {
  AuctionWithDetails,
  Bid,
  LeaderboardEntry,
  PlaceBidResult,
  PublicBidHistoryEntry,
} from '../types/database';
import { assertSupabaseConfigured, getFriendlyErrorMessage, isSupabaseConfigured, supabase } from './supabase';

export interface BuyerBidSummaryRow {
  bid: Bid;
  auction: AuctionWithDetails;
  userMaxBid: number;
  state: 'winning' | 'outbid' | 'won' | 'lost' | 'cancelled';
}

export const bidService = {
  async placeBid(auctionId: string, amount: number): Promise<PlaceBidResult> {
    assertSupabaseConfigured();
    const { data, error } = await supabase.rpc('place_bid', {
      p_auction_id: auctionId,
      p_amount: Number(amount.toFixed(2)),
    });

    if (error) {
      throw new Error(getFriendlyErrorMessage(error, 'Failed to place bid.'));
    }

    return data as PlaceBidResult;
  },

  async getAuctionBidHistory(auctionId: string): Promise<PublicBidHistoryEntry[]> {
    if (!isSupabaseConfigured) return [];
    const { data, error } = await supabase.rpc('get_auction_bid_history', {
      p_auction_id: auctionId,
    });
    if (error) throw new Error(getFriendlyErrorMessage(error));
    return (data ?? []) as PublicBidHistoryEntry[];
  },

  async getBuyerDashboardBids(userId: string): Promise<{
    recentBids: (Bid & { auction?: AuctionWithDetails })[];
    participatedAuctions: BuyerBidSummaryRow[];
    stats: {
      totalBidsPlaced: number;
      activeParticipated: number;
      currentlyWinning: number;
      outbidCount: number;
      wonCount: number;
    };
  }> {
    assertSupabaseConfigured();
    const { data, error } = await supabase
      .from('bids')
      .select('*, auction:auctions(*, category:categories(*), images:auction_images(*))')
      .eq('bidder_id', userId)
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) throw new Error(getFriendlyErrorMessage(error));

    const rows = (data ?? []) as (Bid & { auction: AuctionWithDetails | null })[];
    const byAuction = new Map<string, BuyerBidSummaryRow>();

    for (const row of rows) {
      if (!row.auction) continue;
      const existing = byAuction.get(row.auction_id);
      const numericAmount = Number(row.amount);

      if (!existing) {
        const auc = row.auction;
        const currentHighest = Number(auc.current_bid);
        let state: BuyerBidSummaryRow['state'] = 'outbid';

        if (auc.status === 'cancelled') {
          state = 'cancelled';
        } else if (auc.status === 'ended' || new Date(auc.end_time).getTime() <= Date.now()) {
          state = auc.winner_id === userId ? 'won' : 'lost';
        } else if (numericAmount >= currentHighest && currentHighest > 0) {
          state = 'winning';
        } else {
          state = 'outbid';
        }

        byAuction.set(row.auction_id, {
          bid: row,
          auction: auc,
          userMaxBid: numericAmount,
          state,
        });
      } else if (numericAmount > existing.userMaxBid) {
        existing.userMaxBid = numericAmount;
        if (existing.state === 'outbid' && numericAmount >= Number(existing.auction.current_bid)) {
          existing.state = 'winning';
        }
      }
    }

    const participatedAuctions = Array.from(byAuction.values());

    return {
      recentBids: rows.slice(0, 20).map((r) => ({ ...r, auction: r.auction ?? undefined })),
      participatedAuctions,
      stats: {
        totalBidsPlaced: rows.length,
        activeParticipated: participatedAuctions.filter(
          (p) => p.state === 'winning' || p.state === 'outbid'
        ).length,
        currentlyWinning: participatedAuctions.filter((p) => p.state === 'winning').length,
        outbidCount: participatedAuctions.filter((p) => p.state === 'outbid').length,
        wonCount: participatedAuctions.filter((p) => p.state === 'won').length,
      },
    };
  },

  async getTopBiddersLeaderboard(limit = 8): Promise<LeaderboardEntry[]> {
    if (!isSupabaseConfigured) return [];
    const { data, error } = await supabase.rpc('get_top_bidders_leaderboard', {
      p_limit: limit,
    });
    if (error) return [];
    return (data ?? []) as LeaderboardEntry[];
  },
};
