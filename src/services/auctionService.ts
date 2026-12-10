import type {
  AuctionCondition,
  AuctionImage,
  AuctionWithDetails,
  Category,
  PlatformStats,
  PublicProfile,
  SuggestedPriceResult,
  WatchlistItem,
} from '../types/database';
import { assertSupabaseConfigured, getFriendlyErrorMessage, isSupabaseConfigured, supabase } from './supabase';

export interface BrowseAuctionsParams {
  search?: string;
  categoryId?: string;
  condition?: AuctionCondition | '';
  minPrice?: number;
  maxPrice?: number;
  statusFilter?: 'active' | 'scheduled' | 'ended' | 'all';
  sortBy?: 'newest' | 'highest_bid' | 'ending_soon';
  page?: number;
  pageSize?: number;
}

export interface BrowseAuctionsResult {
  items: AuctionWithDetails[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

async function attachSellersToAuctions(rows: AuctionWithDetails[]): Promise<AuctionWithDetails[]> {
  if (rows.length === 0) return [];
  const sellerIds = Array.from(new Set(rows.map((r) => r.seller_id).filter(Boolean)));
  if (sellerIds.length === 0) return rows;

  const { data: sellers, error } = await supabase
    .from('public_profiles')
    .select('id, full_name, avatar_url, created_at')
    .in('id', sellerIds);

  if (error) throw new Error(getFriendlyErrorMessage(error));

  const sellerMap = new Map<string, PublicProfile>();
  for (const s of (sellers ?? []) as PublicProfile[]) {
    sellerMap.set(s.id, s);
  }

  return rows.map((row) => ({
    ...row,
    images: [...(row.images ?? [])].sort((a, b) => a.display_order - b.display_order),
    seller: sellerMap.get(row.seller_id) ?? null,
  }));
}

export const auctionService = {
  async getCategories(): Promise<Category[]> {
    if (!isSupabaseConfigured) return [];
    const { data, error } = await supabase
      .from('categories')
      .select('*')
      .order('name', { ascending: true });

    if (error) throw new Error(getFriendlyErrorMessage(error));
    return (data ?? []) as Category[];
  },

  async getPlatformStats(): Promise<PlatformStats> {
    if (!isSupabaseConfigured) {
      return { active_auctions: 0, total_bids: 0, completed_auctions: 0, registered_users: 0 };
    }
    const { data, error } = await supabase.rpc('get_platform_stats');
    if (error) throw new Error(getFriendlyErrorMessage(error));
    return (data ?? {
      active_auctions: 0,
      total_bids: 0,
      completed_auctions: 0,
      registered_users: 0,
    }) as PlatformStats;
  },

  async getLandingSections(): Promise<{
    featured: AuctionWithDetails[];
    endingSoon: AuctionWithDetails[];
    recentlyAdded: AuctionWithDetails[];
  }> {
    if (!isSupabaseConfigured) {
      return { featured: [], endingSoon: [], recentlyAdded: [] };
    }

    const nowIso = new Date().toISOString();
    const baseSelect = '*, category:categories(*), images:auction_images(*)';

    const [featuredRes, endingRes, recentRes] = await Promise.all([
      supabase
        .from('auctions')
        .select(baseSelect)
        .eq('approval_status', 'approved')
        .in('status', ['active', 'scheduled'])
        .gt('end_time', nowIso)
        .order('is_featured', { ascending: false })
        .order('bid_count', { ascending: false })
        .limit(4),
      supabase
        .from('auctions')
        .select(baseSelect)
        .eq('approval_status', 'approved')
        .eq('status', 'active')
        .gt('end_time', nowIso)
        .order('end_time', { ascending: true })
        .limit(4),
      supabase
        .from('auctions')
        .select(baseSelect)
        .eq('approval_status', 'approved')
        .in('status', ['active', 'scheduled'])
        .gt('end_time', nowIso)
        .order('created_at', { ascending: false })
        .limit(6),
    ]);

    if (featuredRes.error) throw new Error(getFriendlyErrorMessage(featuredRes.error));
    if (endingRes.error) throw new Error(getFriendlyErrorMessage(endingRes.error));
    if (recentRes.error) throw new Error(getFriendlyErrorMessage(recentRes.error));

    const [featured, endingSoon, recentlyAdded] = await Promise.all([
      attachSellersToAuctions((featuredRes.data ?? []) as AuctionWithDetails[]),
      attachSellersToAuctions((endingRes.data ?? []) as AuctionWithDetails[]),
      attachSellersToAuctions((recentRes.data ?? []) as AuctionWithDetails[]),
    ]);

    return { featured, endingSoon, recentlyAdded };
  },

  async browseAuctions(params: BrowseAuctionsParams = {}): Promise<BrowseAuctionsResult> {
    if (!isSupabaseConfigured) {
      return { items: [], total: 0, page: 1, pageSize: 12, hasMore: false };
    }

    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.max(1, Math.min(48, params.pageSize ?? 12));
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    const nowIso = new Date().toISOString();

    let query = supabase
      .from('auctions')
      .select('*, category:categories(*), images:auction_images(*)', { count: 'exact' })
      .eq('approval_status', 'approved');

    if (params.statusFilter === 'active' || !params.statusFilter) {
      query = query.in('status', ['active', 'scheduled']).gt('end_time', nowIso);
    } else if (params.statusFilter === 'scheduled') {
      query = query.eq('status', 'scheduled').gt('start_time', nowIso);
    } else if (params.statusFilter === 'ended') {
      query = query.eq('status', 'ended');
    } else {
      query = query.neq('status', 'cancelled');
    }

    if (params.search?.trim()) {
      query = query.ilike('title', `%${params.search.trim()}%`);
    }

    if (params.categoryId) {
      query = query.eq('category_id', params.categoryId);
    }

    if (params.condition) {
      query = query.eq('condition', params.condition);
    }

    if (typeof params.minPrice === 'number' && !Number.isNaN(params.minPrice) && params.minPrice > 0) {
      query = query.or(
        `current_bid.gte.${params.minPrice},and(current_bid.eq.0,starting_price.gte.${params.minPrice})`
      );
    }

    if (typeof params.maxPrice === 'number' && !Number.isNaN(params.maxPrice) && params.maxPrice > 0) {
      query = query.or(
        `and(current_bid.gt.0,current_bid.lte.${params.maxPrice}),and(current_bid.eq.0,starting_price.lte.${params.maxPrice})`
      );
    }

    switch (params.sortBy) {
      case 'highest_bid':
        query = query.order('current_bid', { ascending: false }).order('starting_price', { ascending: false });
        break;
      case 'ending_soon':
        query = query.order('end_time', { ascending: true });
        break;
      case 'newest':
      default:
        query = query.order('created_at', { ascending: false });
        break;
    }

    query = query.range(from, to);

    const { data, count, error } = await query;
    if (error) throw new Error(getFriendlyErrorMessage(error));

    const items = await attachSellersToAuctions((data ?? []) as AuctionWithDetails[]);
    const total = count ?? items.length;

    return {
      items,
      total,
      page,
      pageSize,
      hasMore: from + items.length < total,
    };
  },

  async getAuctionById(id: string): Promise<AuctionWithDetails | null> {
    assertSupabaseConfigured();
    const { data, error } = await supabase
      .from('auctions')
      .select('*, category:categories(*), images:auction_images(*)')
      .eq('id', id)
      .maybeSingle();

    if (error) throw new Error(getFriendlyErrorMessage(error));
    if (!data) return null;

    const [hydrated] = await attachSellersToAuctions([data as AuctionWithDetails]);
    return hydrated ?? null;
  },

  async getRelatedAuctions(categoryId: string, excludeAuctionId: string): Promise<AuctionWithDetails[]> {
    if (!isSupabaseConfigured) return [];
    const { data, error } = await supabase
      .from('auctions')
      .select('*, category:categories(*), images:auction_images(*)')
      .eq('approval_status', 'approved')
      .in('status', ['active', 'scheduled'])
      .eq('category_id', categoryId)
      .neq('id', excludeAuctionId)
      .gt('end_time', new Date().toISOString())
      .order('bid_count', { ascending: false })
      .limit(4);

    if (error) throw new Error(getFriendlyErrorMessage(error));
    return attachSellersToAuctions((data ?? []) as AuctionWithDetails[]);
  },

  async uploadAuctionImages(userId: string, files: File[]): Promise<{ image_url: string; storage_path: string }[]> {
    assertSupabaseConfigured();
    const uploaded: { image_url: string; storage_path: string }[] = [];

    try {
      for (const file of files) {
        const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
        const storagePath = `${userId}/auctions/${Date.now()}-${Math.random().toString(36).slice(2, 9)}.${ext}`;

        const { error: uploadError } = await supabase.storage
          .from('product-images')
          .upload(storagePath, file, {
            cacheControl: '3600',
            upsert: false,
            contentType: file.type,
          });

        if (uploadError) {
          throw new Error(getFriendlyErrorMessage(uploadError, `Failed to upload ${file.name}.`));
        }

        const { data: urlData } = supabase.storage
          .from('product-images')
          .getPublicUrl(storagePath);

        uploaded.push({
          image_url: urlData.publicUrl,
          storage_path: storagePath,
        });
      }
      return uploaded;
    } catch (err) {
      if (uploaded.length > 0) {
        await supabase.storage
          .from('product-images')
          .remove(uploaded.map((u) => u.storage_path));
      }
      throw err;
    }
  },

  async createAuction(
    sellerId: string,
    payload: {
      title: string;
      description: string;
      category_id: string;
      condition: AuctionCondition;
      starting_price: number;
      minimum_increment: number;
      start_time: string;
      end_time: string;
    },
    files: File[]
  ): Promise<AuctionWithDetails> {
    assertSupabaseConfigured();
    const uploadedImages = files.length > 0 ? await this.uploadAuctionImages(sellerId, files) : [];

    const { data: auction, error } = await supabase
      .from('auctions')
      .insert({
        seller_id: sellerId,
        title: payload.title.trim(),
        description: payload.description.trim(),
        category_id: payload.category_id,
        condition: payload.condition,
        starting_price: payload.starting_price,
        minimum_increment: payload.minimum_increment,
        start_time: payload.start_time,
        end_time: payload.end_time,
        status: 'scheduled',
        approval_status: 'pending',
      })
      .select('*')
      .single();

    if (error || !auction) {
      if (uploadedImages.length > 0) {
        await supabase.storage.from('product-images').remove(uploadedImages.map((u) => u.storage_path));
      }
      throw new Error(getFriendlyErrorMessage(error, 'Could not create auction listing.'));
    }

    if (uploadedImages.length > 0) {
      const imageRows = uploadedImages.map((img, index) => ({
        auction_id: auction.id,
        image_url: img.image_url,
        storage_path: img.storage_path,
        display_order: index,
      }));
      const { error: imgError } = await supabase.from('auction_images').insert(imageRows);
      if (imgError) {
        throw new Error(getFriendlyErrorMessage(imgError, 'Auction saved, but image metadata failed to attach.'));
      }
    }

    const hydrated = await this.getAuctionById(auction.id);
    return hydrated ?? (auction as AuctionWithDetails);
  },

  async updateAuction(
    auctionId: string,
    sellerId: string,
    updates: {
      title: string;
      description: string;
      category_id: string;
      condition: AuctionCondition;
      starting_price?: number;
      minimum_increment?: number;
      start_time?: string;
      end_time?: string;
    },
    newFiles: File[] = [],
    removedImages: AuctionImage[] = []
  ): Promise<AuctionWithDetails> {
    assertSupabaseConfigured();

    const { error } = await supabase
      .from('auctions')
      .update({
        title: updates.title.trim(),
        description: updates.description.trim(),
        category_id: updates.category_id,
        condition: updates.condition,
        ...(updates.starting_price !== undefined ? { starting_price: updates.starting_price } : {}),
        ...(updates.minimum_increment !== undefined ? { minimum_increment: updates.minimum_increment } : {}),
        ...(updates.start_time !== undefined ? { start_time: updates.start_time } : {}),
        ...(updates.end_time !== undefined ? { end_time: updates.end_time } : {}),
      })
      .eq('id', auctionId)
      .eq('seller_id', sellerId);

    if (error) {
      throw new Error(getFriendlyErrorMessage(error, 'Failed to update listing.'));
    }

    if (removedImages.length > 0) {
      const ids = removedImages.map((i) => i.id);
      const { error: deleteError } = await supabase.from('auction_images').delete().in('id', ids);
      if (deleteError) throw new Error(getFriendlyErrorMessage(deleteError, 'Failed to remove listing photos.'));
      const storagePaths = removedImages
        .map((i) => i.storage_path)
        .filter((p) => p && !p.startsWith('seed/'));
      if (storagePaths.length > 0) {
        const { error: storageError } = await supabase.storage.from('product-images').remove(storagePaths);
        if (storageError) throw new Error(getFriendlyErrorMessage(storageError, 'Listing photos were removed from the listing but could not be deleted from storage.'));
      }
    }

    if (newFiles.length > 0) {
      const uploaded = await this.uploadAuctionImages(sellerId, newFiles);
      const { error: insertError } = await supabase.from('auction_images').insert(
        uploaded.map((img, idx) => ({
          auction_id: auctionId,
          image_url: img.image_url,
          storage_path: img.storage_path,
          display_order: 100 + idx,
        }))
      );
      if (insertError) {
        await supabase.storage.from('product-images').remove(uploaded.map((img) => img.storage_path));
        throw new Error(getFriendlyErrorMessage(insertError, 'Failed to attach new listing photos.'));
      }
    }

    const refreshed = await this.getAuctionById(auctionId);
    if (!refreshed) throw new Error('Updated auction could not be reloaded.');
    return refreshed;
  },

  async cancelAuction(auctionId: string, sellerId: string): Promise<void> {
    assertSupabaseConfigured();
    const { error } = await supabase
      .from('auctions')
      .update({ status: 'cancelled' })
      .eq('id', auctionId)
      .eq('seller_id', sellerId);

    if (error) {
      throw new Error(getFriendlyErrorMessage(error, 'Unable to cancel this auction.'));
    }
  },

  async getSellerAuctions(sellerId: string): Promise<AuctionWithDetails[]> {
    assertSupabaseConfigured();
    const { data, error } = await supabase
      .from('auctions')
      .select('*, category:categories(*), images:auction_images(*)')
      .eq('seller_id', sellerId)
      .order('created_at', { ascending: false });

    if (error) throw new Error(getFriendlyErrorMessage(error));
    return attachSellersToAuctions((data ?? []) as AuctionWithDetails[]);
  },

  async getSuggestedStartingPrice(categoryId: string, condition: AuctionCondition): Promise<SuggestedPriceResult> {
    assertSupabaseConfigured();
    const { data, error } = await supabase.rpc('get_suggested_starting_price', {
      p_category_id: categoryId,
      p_condition: condition,
    });
    if (error) throw new Error(getFriendlyErrorMessage(error));
    return data as SuggestedPriceResult;
  },

  async getWatchlist(userId: string): Promise<WatchlistItem[]> {
    assertSupabaseConfigured();
    const { data, error } = await supabase
      .from('watchlist')
      .select('*, auction:auctions(*, category:categories(*), images:auction_images(*))')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw new Error(getFriendlyErrorMessage(error));
    return (data ?? []) as WatchlistItem[];
  },

  async isWatchlisted(userId: string, auctionId: string): Promise<boolean> {
    if (!isSupabaseConfigured || !userId) return false;
    const { data, error } = await supabase
      .from('watchlist')
      .select('id')
      .eq('user_id', userId)
      .eq('auction_id', auctionId)
      .maybeSingle();
    if (error) throw new Error(getFriendlyErrorMessage(error));
    return Boolean(data);
  },

  async toggleWatchlist(userId: string, auctionId: string): Promise<boolean> {
    assertSupabaseConfigured();
    const exists = await this.isWatchlisted(userId, auctionId);
    if (exists) {
      const { error } = await supabase
        .from('watchlist')
        .delete()
        .eq('user_id', userId)
        .eq('auction_id', auctionId);
      if (error) throw new Error(getFriendlyErrorMessage(error));
      return false;
    }

    const { error } = await supabase.from('watchlist').insert({
      user_id: userId,
      auction_id: auctionId,
    });
    if (error) throw new Error(getFriendlyErrorMessage(error));
    return true;
  },

  async submitReport(params: {
    reporterId: string;
    auctionId: string;
    reason: string;
    description: string;
  }): Promise<void> {
    assertSupabaseConfigured();
    const { error } = await supabase.from('reports').insert({
      reporter_id: params.reporterId,
      auction_id: params.auctionId,
      reason: params.reason.trim(),
      description: params.description.trim(),
      status: 'pending',
    });
    if (error) throw new Error(getFriendlyErrorMessage(error));
  },

  async syncAuctionStatus(auctionId: string): Promise<void> {
    if (!isSupabaseConfigured) return;
    const { error } = await supabase.rpc('sync_auction_status', { p_auction_id: auctionId });
    if (error) throw new Error(getFriendlyErrorMessage(error));
  },
};
