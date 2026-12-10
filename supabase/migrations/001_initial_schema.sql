-- ============================================================================
-- BidBattle Online Auction System
-- Migration 001: Core Tables, Constraints, Views, and Indexes
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- TABLE 1: profiles
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  email TEXT NOT NULL,
  phone TEXT,
  avatar_url TEXT,
  role TEXT NOT NULL DEFAULT 'buyer' CHECK (role IN ('buyer', 'seller', 'admin')),
  is_suspended BOOLEAN NOT NULL DEFAULT false,
  suspended_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);

-- Safe public projection view exposing ONLY non-sensitive display metadata
CREATE OR REPLACE VIEW public.public_profiles
WITH (security_invoker = false) AS
SELECT
  id,
  full_name,
  avatar_url,
  created_at
FROM public.profiles;

GRANT SELECT ON public.public_profiles TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- TABLE 2: categories
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- TABLE 3: auctions
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.auctions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 3 AND char_length(title) <= 160),
  description TEXT NOT NULL CHECK (char_length(trim(description)) >= 10),
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  condition TEXT NOT NULL CHECK (condition IN ('new', 'like_new', 'good', 'fair', 'vintage')),
  starting_price NUMERIC(12,2) NOT NULL CHECK (starting_price > 0),
  current_bid NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (current_bid >= 0),
  minimum_increment NUMERIC(12,2) NOT NULL CHECK (minimum_increment > 0),
  bid_count INTEGER NOT NULL DEFAULT 0 CHECK (bid_count >= 0),
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'active', 'ended', 'cancelled')),
  approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'rejected')),
  rejection_reason TEXT,
  winner_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  winning_bid NUMERIC(12,2) CHECK (winning_bid IS NULL OR winning_bid > 0),
  extension_count INTEGER NOT NULL DEFAULT 0 CHECK (extension_count >= 0),
  ending_soon_notified BOOLEAN NOT NULL DEFAULT false,
  is_featured BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT auctions_valid_time_window CHECK (end_time > start_time)
);

CREATE INDEX IF NOT EXISTS idx_auctions_browse ON public.auctions(approval_status, status, end_time);
CREATE INDEX IF NOT EXISTS idx_auctions_seller ON public.auctions(seller_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_auctions_category ON public.auctions(category_id);
CREATE INDEX IF NOT EXISTS idx_auctions_created_at ON public.auctions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_auctions_current_bid ON public.auctions(current_bid DESC);
CREATE INDEX IF NOT EXISTS idx_auctions_winner ON public.auctions(winner_id) WHERE winner_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- TABLE 4: auction_images
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.auction_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auction_id UUID NOT NULL REFERENCES public.auctions(id) ON DELETE CASCADE,
  image_url TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auction_images_auction ON public.auction_images(auction_id, display_order);

-- ----------------------------------------------------------------------------
-- TABLE 5: bids (immutable ledger)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.bids (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auction_id UUID NOT NULL REFERENCES public.auctions(id) ON DELETE CASCADE,
  bidder_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bids_auction_id ON public.bids(auction_id);
CREATE INDEX IF NOT EXISTS idx_bids_bidder_id ON public.bids(bidder_id);
CREATE INDEX IF NOT EXISTS idx_bids_created_at ON public.bids(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bids_auction_highest ON public.bids(auction_id, amount DESC, created_at ASC);

-- ----------------------------------------------------------------------------
-- TABLE 6: watchlist
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.watchlist (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  auction_id UUID NOT NULL REFERENCES public.auctions(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT watchlist_unique_user_auction UNIQUE (user_id, auction_id)
);

CREATE INDEX IF NOT EXISTS idx_watchlist_user ON public.watchlist(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_watchlist_auction ON public.watchlist(auction_id);

-- ----------------------------------------------------------------------------
-- TABLE 7: notifications
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN (
    'bid_placed',
    'outbid',
    'auction_won',
    'auction_lost',
    'ending_soon',
    'listing_approved',
    'listing_rejected',
    'auction_activity',
    'payment_update',
    'system'
  )),
  is_read BOOLEAN NOT NULL DEFAULT false,
  auction_id UUID REFERENCES public.auctions(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id, is_read, created_at DESC);

-- ----------------------------------------------------------------------------
-- TABLE 8: reports
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  auction_id UUID NOT NULL REFERENCES public.auctions(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (char_length(trim(reason)) >= 3),
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewing', 'resolved', 'dismissed')),
  admin_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reports_status ON public.reports(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_auction ON public.reports(auction_id);

-- ----------------------------------------------------------------------------
-- TABLE 9: payments (Simulated Hackathon Settlement Tracking)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auction_id UUID NOT NULL UNIQUE REFERENCES public.auctions(id) ON DELETE CASCADE,
  buyer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  seller_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'processing', 'simulated_paid', 'failed', 'refunded')),
  payment_reference TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_buyer ON public.payments(buyer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_seller ON public.payments(seller_id, created_at DESC);
