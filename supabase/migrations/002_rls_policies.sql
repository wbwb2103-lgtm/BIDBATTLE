-- ============================================================================
-- BidBattle Online Auction System
-- Migration 002: Security Helpers & Row Level Security (RLS) Policies
-- ============================================================================

-- Trusted admin check: reads ONLY server-controlled auth.users.raw_app_meta_data
-- and JWT app_metadata. Ordinary users can NEVER escalate to admin via profiles.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT COALESCE(
    (auth.jwt() -> 'app_metadata' ->> 'app_role') = 'admin',
    false
  )
  OR EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = auth.uid()
      AND (u.raw_app_meta_data ->> 'app_role') = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_not_suspended()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_suspended = false
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated;

REVOKE ALL ON FUNCTION public.is_not_suspended() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_not_suspended() TO authenticated;

-- ----------------------------------------------------------------------------
-- Enable RLS on ALL tables
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auctions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bids ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.watchlist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- PROFILES policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_own_or_admin"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS "profiles_update_own_non_privileged" ON public.profiles;
CREATE POLICY "profiles_update_own_non_privileged"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id OR public.is_admin())
  WITH CHECK (
    public.is_admin()
    OR (
      auth.uid() = id
      AND role IN ('buyer', 'seller')
      AND is_suspended = false
    )
  );

-- ----------------------------------------------------------------------------
-- CATEGORIES policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "categories_public_read" ON public.categories;
CREATE POLICY "categories_public_read"
  ON public.categories FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "categories_admin_manage" ON public.categories;
CREATE POLICY "categories_admin_manage"
  ON public.categories FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- AUCTIONS policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "auctions_select_approved_owner_or_admin" ON public.auctions;
CREATE POLICY "auctions_select_approved_owner_or_admin"
  ON public.auctions FOR SELECT
  TO anon, authenticated
  USING (
    approval_status = 'approved'
    OR seller_id = auth.uid()
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "auctions_insert_seller" ON public.auctions;
CREATE POLICY "auctions_insert_seller"
  ON public.auctions FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = seller_id
    AND public.is_not_suspended()
    AND approval_status = 'pending'
    AND status = 'scheduled'
    AND current_bid = 0
    AND bid_count = 0
    AND winner_id IS NULL
    AND winning_bid IS NULL
    AND extension_count = 0
    AND is_featured = false
  );

DROP POLICY IF EXISTS "auctions_update_owner_or_admin" ON public.auctions;
CREATE POLICY "auctions_update_owner_or_admin"
  ON public.auctions FOR UPDATE
  TO authenticated
  USING (
    (auth.uid() = seller_id AND public.is_not_suspended())
    OR public.is_admin()
  )
  WITH CHECK (
    public.is_admin()
    OR (
      auth.uid() = seller_id
      AND public.is_not_suspended()
    )
  );

DROP POLICY IF EXISTS "auctions_delete_pending_owner_or_admin" ON public.auctions;
CREATE POLICY "auctions_delete_pending_owner_or_admin"
  ON public.auctions FOR DELETE
  TO authenticated
  USING (
    public.is_admin()
    OR (
      auth.uid() = seller_id
      AND approval_status IN ('pending', 'rejected')
      AND bid_count = 0
    )
  );

-- ----------------------------------------------------------------------------
-- AUCTION IMAGES policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "auction_images_select_visible" ON public.auction_images;
CREATE POLICY "auction_images_select_visible"
  ON public.auction_images FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.auctions a
      WHERE a.id = auction_id
        AND (
          a.approval_status = 'approved'
          OR a.seller_id = auth.uid()
          OR public.is_admin()
        )
    )
  );

DROP POLICY IF EXISTS "auction_images_insert_seller" ON public.auction_images;
CREATE POLICY "auction_images_insert_seller"
  ON public.auction_images FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.auctions a
      WHERE a.id = auction_id
        AND a.seller_id = auth.uid()
        AND public.is_not_suspended()
        AND a.status NOT IN ('ended', 'cancelled')
    )
  );

DROP POLICY IF EXISTS "auction_images_delete_owner_or_admin" ON public.auction_images;
CREATE POLICY "auction_images_delete_owner_or_admin"
  ON public.auction_images FOR DELETE
  TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.auctions a
      WHERE a.id = auction_id
        AND a.seller_id = auth.uid()
        AND a.bid_count = 0
        AND a.status = 'scheduled'
    )
  );

-- ----------------------------------------------------------------------------
-- BIDS policies (immutable; inserts ONLY via place_bid RPC)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "bids_select_authenticated_visible" ON public.bids;
CREATE POLICY "bids_select_authenticated_visible"
  ON public.bids FOR SELECT
  TO authenticated
  USING (
    bidder_id = auth.uid()
    OR public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.auctions a
      WHERE a.id = auction_id
        AND (a.approval_status = 'approved' OR a.seller_id = auth.uid())
    )
  );

REVOKE INSERT, UPDATE, DELETE ON public.bids FROM anon, authenticated;

-- ----------------------------------------------------------------------------
-- WATCHLIST policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "watchlist_own_all" ON public.watchlist;
CREATE POLICY "watchlist_own_all"
  ON public.watchlist FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id AND public.is_not_suspended());

-- ----------------------------------------------------------------------------
-- NOTIFICATIONS policies (reads & read-flag updates only)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "notifications_select_own" ON public.notifications;
CREATE POLICY "notifications_select_own"
  ON public.notifications FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "notifications_update_own_read_flag" ON public.notifications;
CREATE POLICY "notifications_update_own_read_flag"
  ON public.notifications FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

REVOKE INSERT, DELETE ON public.notifications FROM anon, authenticated;

-- ----------------------------------------------------------------------------
-- REPORTS policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "reports_insert_authenticated" ON public.reports;
CREATE POLICY "reports_insert_authenticated"
  ON public.reports FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = reporter_id
    AND public.is_not_suspended()
    AND status = 'pending'
  );

DROP POLICY IF EXISTS "reports_select_own_or_admin" ON public.reports;
CREATE POLICY "reports_select_own_or_admin"
  ON public.reports FOR SELECT
  TO authenticated
  USING (auth.uid() = reporter_id OR public.is_admin());

DROP POLICY IF EXISTS "reports_admin_update" ON public.reports;
CREATE POLICY "reports_admin_update"
  ON public.reports FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "reports_admin_delete" ON public.reports;
CREATE POLICY "reports_admin_delete"
  ON public.reports FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- ----------------------------------------------------------------------------
-- PAYMENTS policies (reads for participant/admin; writes only via backend)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "payments_select_participant_or_admin" ON public.payments;
CREATE POLICY "payments_select_participant_or_admin"
  ON public.payments FOR SELECT
  TO authenticated
  USING (
    auth.uid() = buyer_id
    OR auth.uid() = seller_id
    OR public.is_admin()
  );

REVOKE INSERT, UPDATE, DELETE ON public.payments FROM anon, authenticated;
