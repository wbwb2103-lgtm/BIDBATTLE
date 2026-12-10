export type UserRole = 'buyer' | 'seller' | 'admin';

export type AuctionCondition = 'new' | 'like_new' | 'good' | 'fair' | 'vintage';

export type AuctionStatus = 'scheduled' | 'active' | 'ended' | 'cancelled';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export type NotificationType =
  | 'bid_placed'
  | 'outbid'
  | 'auction_won'
  | 'auction_lost'
  | 'ending_soon'
  | 'listing_approved'
  | 'listing_rejected'
  | 'auction_activity'
  | 'payment_update'
  | 'system';

export type ReportStatus = 'pending' | 'reviewing' | 'resolved' | 'dismissed';

export type PaymentStatus = 'pending' | 'processing' | 'paid' | 'simulated_paid' | 'failed' | 'refunded';

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  role: UserRole;
  is_suspended: boolean;
  suspended_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface PublicProfile {
  id: string;
  full_name: string;
  avatar_url: string | null;
  created_at: string;
}

export interface Category {
  id: string;
  name: string;
  description: string;
  image_url: string | null;
  created_at: string;
}

export interface AuctionImage {
  id: string;
  auction_id: string;
  image_url: string;
  storage_path: string;
  display_order: number;
  created_at: string;
}

export interface Auction {
  id: string;
  seller_id: string;
  title: string;
  description: string;
  category_id: string;
  condition: AuctionCondition;
  starting_price: number;
  current_bid: number;
  minimum_increment: number;
  bid_count: number;
  start_time: string;
  end_time: string;
  status: AuctionStatus;
  approval_status: ApprovalStatus;
  rejection_reason: string | null;
  winner_id: string | null;
  winning_bid: number | null;
  extension_count: number;
  ending_soon_notified: boolean;
  is_featured: boolean;
  created_at: string;
  updated_at: string;
}

export interface AuctionWithDetails extends Auction {
  category?: Category | null;
  images?: AuctionImage[];
  seller?: PublicProfile | null;
}

export interface Bid {
  id: string;
  auction_id: string;
  bidder_id: string;
  amount: number;
  created_at: string;
}

export interface PublicBidHistoryEntry {
  id: string;
  auction_id: string;
  bidder_id: string | null;
  bidder_label: string;
  is_current_user: boolean;
  amount: number;
  created_at: string;
}

export interface WatchlistItem {
  id: string;
  user_id: string;
  auction_id: string;
  created_at: string;
  auction?: AuctionWithDetails;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: NotificationType;
  is_read: boolean;
  auction_id: string | null;
  created_at: string;
}

export interface Report {
  id: string;
  reporter_id: string;
  auction_id: string;
  reason: string;
  description: string;
  status: ReportStatus;
  admin_notes: string | null;
  created_at: string;
  updated_at: string;
  auction?: { id: string; title: string } | null;
  reporter?: PublicProfile | null;
}

export interface PaymentRecord {
  id: string;
  auction_id: string;
  buyer_id: string;
  seller_id: string;
  amount: number;
  payment_status: PaymentStatus;
  payment_reference: string | null;
  created_at: string;
  updated_at: string;
}

export interface PlaceBidResult {
  success: boolean;
  code?: string;
  error?: string;
  message?: string;
  bid_id?: string;
  auction_id?: string;
  amount?: number;
  current_bid?: number;
  bid_count?: number;
  end_time?: string;
  extended?: boolean;
  minimum_required?: number;
}

export interface WinnerDetailsResponse {
  found: boolean;
  error?: string;
  auction_id?: string;
  title?: string;
  status?: AuctionStatus;
  end_time?: string;
  bid_count?: number;
  winning_bid?: number | null;
  has_winner?: boolean;
  is_authorized_participant?: boolean;
  is_winner?: boolean;
  is_seller?: boolean;
  winner_public_name?: string | null;
  winner_contact?: {
    id: string;
    full_name: string;
    email: string;
    phone: string | null;
    avatar_url: string | null;
  } | null;
  seller_info?: {
    id: string;
    full_name: string;
    avatar_url: string | null;
    email: string | null;
    phone: string | null;
  };
  payment?: PaymentRecord | null;
}

export interface PlatformStats {
  active_auctions: number;
  total_bids: number;
  completed_auctions: number;
  registered_users: number;
}

export interface LeaderboardEntry {
  rank: number;
  display_name: string;
  total_bids: number;
  auctions_won: number;
  total_bid_volume: number;
}

export interface SuggestedPriceResult {
  sample_count: number;
  comparable_median: number | null;
  comparable_average: number;
  suggested_starting_price: number;
  suggested_increment: number;
  confidence: 'high' | 'medium' | 'baseline';
}

export interface AdminDashboardStats {
  total_users: number;
  total_sellers: number;
  total_buyers: number;
  suspended_users: number;
  total_auctions: number;
  active_auctions: number;
  completed_auctions: number;
  pending_approvals: number;
  total_bids: number;
  pending_reports: number;
  total_gmv: number;
}

export interface SuspiciousBiddingAlert {
  bid_id: string;
  auction_id: string;
  auction_title: string;
  bidder_id: string;
  bidder_name: string;
  bid_amount: number;
  alert_reason: string;
  created_at: string;
}
