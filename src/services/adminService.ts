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
import { assertSupabaseConfigured, getFriendlyErrorMessage, supabase } from './supabase';

export const adminService = {
  async getDashboardStats(): Promise<AdminDashboardStats> {
    assertSupabaseConfigured();
    const { data, error } = await supabase.rpc('admin_get_dashboard_stats');
    if (error) throw new Error(getFriendlyErrorMessage(error));
    return data as AdminDashboardStats;
  },

  async getAllUsers(): Promise<Profile[]> {
    assertSupabaseConfigured();
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw new Error(getFriendlyErrorMessage(error));
    return (data ?? []) as Profile[];
  },

  async setUserSuspension(userId: string, suspended: boolean, reason?: string): Promise<void> {
    assertSupabaseConfigured();
    const { error } = await supabase.rpc('admin_set_user_suspension', {
      p_user_id: userId,
      p_suspended: suspended,
      p_reason: reason ?? null,
    });
    if (error) throw new Error(getFriendlyErrorMessage(error));
  },

  async getAllAuctions(): Promise<AuctionWithDetails[]> {
    assertSupabaseConfigured();
    const { data, error } = await supabase
      .from('auctions')
      .select('*, category:categories(*), images:auction_images(*)')
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) throw new Error(getFriendlyErrorMessage(error));

    const auctions = (data ?? []) as AuctionWithDetails[];
    const sellerIds = Array.from(new Set(auctions.map((a) => a.seller_id)));
    if (sellerIds.length === 0) return auctions;

    const { data: sellers, error: sellersError } = await supabase
      .from('public_profiles')
      .select('id, full_name, avatar_url, created_at')
      .in('id', sellerIds);
    if (sellersError) throw new Error(getFriendlyErrorMessage(sellersError));

    const sellerMap = new Map<string, PublicProfile>();
    for (const s of (sellers ?? []) as PublicProfile[]) sellerMap.set(s.id, s);

    return auctions.map((a) => ({ ...a, seller: sellerMap.get(a.seller_id) ?? null }));
  },

  async reviewAuction(auctionId: string, decision: 'approved' | 'rejected', reason?: string): Promise<void> {
    assertSupabaseConfigured();
    const { error } = await supabase.rpc('admin_review_auction', {
      p_auction_id: auctionId,
      p_decision: decision,
      p_reason: reason ?? null,
    });
    if (error) throw new Error(getFriendlyErrorMessage(error));
  },

  async removeAuction(auctionId: string, reason?: string): Promise<void> {
    assertSupabaseConfigured();
    const { error } = await supabase.rpc('admin_remove_auction', {
      p_auction_id: auctionId,
      p_reason: reason ?? null,
    });
    if (error) throw new Error(getFriendlyErrorMessage(error));
  },

  async getRecentBiddingActivity(): Promise<(Bid & { auction?: { id: string; title: string }; bidder?: PublicProfile })[]> {
    assertSupabaseConfigured();
    const { data, error } = await supabase
      .from('bids')
      .select('*, auction:auctions(id, title)')
      .order('created_at', { ascending: false })
      .limit(40);

    if (error) throw new Error(getFriendlyErrorMessage(error));

    const bids = (data ?? []) as (Bid & { auction?: { id: string; title: string } })[];
    const bidderIds = Array.from(new Set(bids.map((b) => b.bidder_id)));
    const { data: profiles, error: profilesError } = bidderIds.length
      ? await supabase.from('public_profiles').select('id, full_name, avatar_url, created_at').in('id', bidderIds)
      : { data: [] };
    if (profilesError) throw new Error(getFriendlyErrorMessage(profilesError));

    const map = new Map<string, PublicProfile>();
    for (const p of (profiles ?? []) as PublicProfile[]) map.set(p.id, p);

    return bids.map((b) => ({ ...b, bidder: map.get(b.bidder_id) }));
  },

  async getAllReports(): Promise<Report[]> {
    assertSupabaseConfigured();
    const { data, error } = await supabase
      .from('reports')
      .select('*, auction:auctions(id, title)')
      .order('created_at', { ascending: false });

    if (error) throw new Error(getFriendlyErrorMessage(error));
    const reports = (data ?? []) as Report[];
    const reporterIds = Array.from(new Set(reports.map((r) => r.reporter_id)));
    const { data: reporters, error: reportersError } = reporterIds.length
      ? await supabase.from('public_profiles').select('id, full_name, avatar_url, created_at').in('id', reporterIds)
      : { data: [] };
    if (reportersError) throw new Error(getFriendlyErrorMessage(reportersError));

    const map = new Map<string, PublicProfile>();
    for (const p of (reporters ?? []) as PublicProfile[]) map.set(p.id, p);

    return reports.map((r) => ({ ...r, reporter: map.get(r.reporter_id) ?? null }));
  },

  async updateReportStatus(reportId: string, status: ReportStatus, adminNotes?: string): Promise<void> {
    assertSupabaseConfigured();
    const { error } = await supabase
      .from('reports')
      .update({
        status,
        admin_notes: adminNotes?.trim() || null,
      })
      .eq('id', reportId);

    if (error) throw new Error(getFriendlyErrorMessage(error));
  },

  async getSuspiciousBiddingAlerts(): Promise<SuspiciousBiddingAlert[]> {
    assertSupabaseConfigured();
    const { data, error } = await supabase.rpc('admin_get_suspicious_bidding_alerts');
    if (error) throw new Error(getFriendlyErrorMessage(error));
    return (data ?? []) as SuspiciousBiddingAlert[];
  },

  async triggerAuctionLifecycleSweep(): Promise<{ closed?: number; activated?: number }> {
    assertSupabaseConfigured();
    const { data, error } = await supabase.functions.invoke('close-auctions', {
      body: {},
    });
    if (error) throw new Error(getFriendlyErrorMessage(error, 'Failed to run auction closure sweep.'));
    return (data?.result ?? {}) as { closed?: number; activated?: number };
  },
};
