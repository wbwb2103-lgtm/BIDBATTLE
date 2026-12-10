-- ============================================================================
-- BidBattle Online Auction System
-- Migration 003: Triggers, Atomic Bidding RPC, Lifecycle & Admin Functions
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Timestamp maintenance
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_auctions_updated_at ON public.auctions;
CREATE TRIGGER trg_auctions_updated_at
  BEFORE UPDATE ON public.auctions
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_reports_updated_at ON public.reports;
CREATE TRIGGER trg_reports_updated_at
  BEFORE UPDATE ON public.reports
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_payments_updated_at ON public.payments;
CREATE TRIGGER trg_payments_updated_at
  BEFORE UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Auto-provision profile on auth.users signup (works with email verify ON)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_full_name TEXT;
  v_role TEXT;
BEGIN
  v_full_name := NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')), '');
  IF v_full_name IS NULL THEN
    v_full_name := split_part(COALESCE(NEW.email, 'User'), '@', 1);
  END IF;

  -- Admin role ONLY comes from server-controlled raw_app_meta_data
  IF (NEW.raw_app_meta_data ->> 'app_role') = 'admin' THEN
    v_role := 'admin';
  ELSE
    v_role := 'buyer';
  END IF;

  INSERT INTO public.profiles (id, full_name, email, phone, avatar_url, role)
  VALUES (
    NEW.id,
    v_full_name,
    COALESCE(NEW.email, ''),
    NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'phone', '')), ''),
    NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'avatar_url', '')), ''),
    v_role
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        full_name = COALESCE(NULLIF(trim(public.profiles.full_name), ''), EXCLUDED.full_name);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 3. Protect profile privilege escalation & suspension fields
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.protect_profile_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_setting('app.internal_rpc', true) = 'true' OR auth.role() = 'service_role' OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.role = 'admin' AND OLD.role <> 'admin' THEN
    RAISE EXCEPTION 'Unauthorized: cannot assign admin role.';
  END IF;

  IF NEW.is_suspended IS DISTINCT FROM OLD.is_suspended
     OR NEW.suspended_reason IS DISTINCT FROM OLD.suspended_reason THEN
    RAISE EXCEPTION 'Unauthorized: cannot modify account suspension status.';
  END IF;

  IF NEW.email IS DISTINCT FROM OLD.email THEN
    NEW.email := OLD.email;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_fields ON public.profiles;
CREATE TRIGGER trg_protect_profile_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_fields();

-- Promote buyer -> seller automatically when creating first listing
CREATE OR REPLACE FUNCTION public.promote_seller_on_auction_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.profiles
  SET role = 'seller'
  WHERE id = NEW.seller_id
    AND role = 'buyer';
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_promote_seller_on_auction_insert ON public.auctions;
CREATE TRIGGER trg_promote_seller_on_auction_insert
  AFTER INSERT ON public.auctions
  FOR EACH ROW EXECUTE FUNCTION public.promote_seller_on_auction_insert();

-- ----------------------------------------------------------------------------
-- 4. Protect auction manipulation & bid/notification immutability
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.protect_auction_mutations()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_setting('app.internal_rpc', true) = 'true'
     OR auth.role() = 'service_role'
     OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF OLD.status IN ('ended', 'cancelled') THEN
    RAISE EXCEPTION 'Completed or cancelled auctions cannot be edited.';
  END IF;

  IF NEW.seller_id IS DISTINCT FROM OLD.seller_id
     OR NEW.current_bid IS DISTINCT FROM OLD.current_bid
     OR NEW.bid_count IS DISTINCT FROM OLD.bid_count
     OR NEW.winner_id IS DISTINCT FROM OLD.winner_id
     OR NEW.winning_bid IS DISTINCT FROM OLD.winning_bid
     OR NEW.approval_status IS DISTINCT FROM OLD.approval_status
     OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason
     OR NEW.extension_count IS DISTINCT FROM OLD.extension_count
     OR NEW.is_featured IS DISTINCT FROM OLD.is_featured THEN
    RAISE EXCEPTION 'Unauthorized: cannot modify protected auction state fields.';
  END IF;

  -- Sellers may cancel only when there are zero bids
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'cancelled' AND OLD.bid_count = 0 THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Unauthorized: cannot change auction status directly.';
  END IF;

  -- Sellers cannot alter price or schedule once active or once bids exist
  IF OLD.status = 'active' OR OLD.bid_count > 0 THEN
    IF NEW.starting_price IS DISTINCT FROM OLD.starting_price
       OR NEW.minimum_increment IS DISTINCT FROM OLD.minimum_increment
       OR NEW.start_time IS DISTINCT FROM OLD.start_time
       OR NEW.end_time IS DISTINCT FROM OLD.end_time THEN
      RAISE EXCEPTION 'Cannot change price or auction schedule after bidding starts or auction is active.';
    END IF;
  END IF;

  -- Editing an already-approved scheduled listing resets approval to pending for review
  IF OLD.approval_status = 'approved' THEN
    NEW.approval_status := 'pending';
  END IF;

  -- Re-submitting a rejected listing sets it back to pending
  IF OLD.approval_status = 'rejected' THEN
    NEW.approval_status := 'pending';
    NEW.rejection_reason := NULL;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_auction_mutations ON public.auctions;
CREATE TRIGGER trg_protect_auction_mutations
  BEFORE UPDATE ON public.auctions
  FOR EACH ROW EXECUTE FUNCTION public.protect_auction_mutations();

CREATE OR REPLACE FUNCTION public.prevent_bid_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Bids are immutable and cannot be updated or deleted.';
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_bid_mutation ON public.bids;
CREATE TRIGGER trg_prevent_bid_mutation
  BEFORE UPDATE OR DELETE ON public.bids
  FOR EACH ROW EXECUTE FUNCTION public.prevent_bid_mutation();

CREATE OR REPLACE FUNCTION public.protect_notification_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_setting('app.internal_rpc', true) = 'true'
     OR auth.role() = 'service_role'
     OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.title IS DISTINCT FROM OLD.title
     OR NEW.message IS DISTINCT FROM OLD.message
     OR NEW.type IS DISTINCT FROM OLD.type
     OR NEW.auction_id IS DISTINCT FROM OLD.auction_id THEN
    RAISE EXCEPTION 'Unauthorized: users can only mark notifications as read.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_notification_update ON public.notifications;
CREATE TRIGGER trg_protect_notification_update
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.protect_notification_update();

-- ----------------------------------------------------------------------------
-- 5. CRITICAL BIDDING RPC: place_bid(p_auction_id, p_amount)
--    Atomic row-locked transaction with validation, anti-sniping & alerts
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.place_bid(
  p_auction_id UUID,
  p_amount NUMERIC
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_is_suspended BOOLEAN;
  v_auction public.auctions%ROWTYPE;
  v_highest_bid RECORD;
  v_recent_bid TIMESTAMPTZ;
  v_min_required NUMERIC(12,2);
  v_new_bid_id UUID;
  v_now TIMESTAMPTZ := NOW();
  v_new_end_time TIMESTAMPTZ;
  v_extended BOOLEAN := false;
BEGIN
  PERFORM set_config('app.internal_rpc', 'true', true);

  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'UNAUTHENTICATED',
      'error', 'You must be logged in to place a bid.'
    );
  END IF;

  SELECT is_suspended INTO v_is_suspended
  FROM public.profiles
  WHERE id = v_user_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'PROFILE_NOT_FOUND',
      'error', 'User profile not found.'
    );
  END IF;

  IF v_is_suspended THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'ACCOUNT_SUSPENDED',
      'error', 'Your account is currently suspended and cannot place bids.'
    );
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 OR round(p_amount, 2) <> p_amount THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'INVALID_AMOUNT',
      'error', 'Please enter a valid positive bid amount with up to 2 decimal places.'
    );
  END IF;

  -- Lock auction row to serialize concurrent bids
  SELECT * INTO v_auction
  FROM public.auctions
  WHERE id = p_auction_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'AUCTION_NOT_FOUND',
      'error', 'Auction not found.'
    );
  END IF;

  IF v_auction.approval_status <> 'approved' THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'NOT_APPROVED',
      'error', 'This auction is not approved for bidding.'
    );
  END IF;

  IF v_auction.status = 'cancelled' THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'AUCTION_CANCELLED',
      'error', 'This auction has been cancelled.'
    );
  END IF;

  IF v_auction.status = 'ended' OR v_now >= v_auction.end_time THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'AUCTION_ENDED',
      'error', 'This auction has already ended.'
    );
  END IF;

  IF v_now < v_auction.start_time THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'AUCTION_NOT_STARTED',
      'error', 'Bidding has not started yet for this auction.'
    );
  END IF;

  IF v_auction.seller_id = v_user_id THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'SELF_BID_FORBIDDEN',
      'error', 'Sellers cannot bid on their own auction listings.'
    );
  END IF;

  -- Prevent accidental double-click / duplicate rapid submissions
  SELECT MAX(created_at) INTO v_recent_bid
  FROM public.bids
  WHERE auction_id = p_auction_id
    AND bidder_id = v_user_id;

  IF v_recent_bid IS NOT NULL AND (v_now - v_recent_bid) < INTERVAL '2 seconds' THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'DUPLICATE_RAPID_BID',
      'error', 'Duplicate bid blocked. Please wait a moment before bidding again.'
    );
  END IF;

  -- Authoritative highest bid from bids table
  SELECT id, bidder_id, amount INTO v_highest_bid
  FROM public.bids
  WHERE auction_id = p_auction_id
  ORDER BY amount DESC, created_at ASC
  LIMIT 1;

  IF v_highest_bid.id IS NULL THEN
    v_min_required := v_auction.starting_price;
  ELSE
    IF v_highest_bid.bidder_id = v_user_id THEN
      RETURN jsonb_build_object(
        'success', false,
        'code', 'ALREADY_HIGHEST_BIDDER',
        'error', 'You are already the current highest bidder on this item.'
      );
    END IF;
    v_min_required := v_highest_bid.amount + v_auction.minimum_increment;
  END IF;

  IF p_amount < v_min_required THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'BID_TOO_LOW',
      'error', format('Your bid must be at least $%s.', to_char(v_min_required, 'FM999999990.00')),
      'minimum_required', v_min_required
    );
  END IF;

  -- Anti-sniping: extend closing time by 2 minutes if bid arrives in final 2 minutes (max 10 extensions)
  v_new_end_time := v_auction.end_time;
  IF (v_auction.end_time - v_now) <= INTERVAL '2 minutes' AND v_auction.extension_count < 10 THEN
    v_new_end_time := v_auction.end_time + INTERVAL '2 minutes';
    v_extended := true;
  END IF;

  INSERT INTO public.bids (auction_id, bidder_id, amount)
  VALUES (p_auction_id, v_user_id, p_amount)
  RETURNING id INTO v_new_bid_id;

  UPDATE public.auctions
  SET
    current_bid = p_amount,
    bid_count = bid_count + 1,
    status = 'active',
    end_time = v_new_end_time,
    extension_count = CASE WHEN v_extended THEN extension_count + 1 ELSE extension_count END,
    updated_at = v_now
  WHERE id = p_auction_id;

  -- Notify the bidder
  INSERT INTO public.notifications (user_id, title, message, type, auction_id)
  VALUES (
    v_user_id,
    'Bid Placed Successfully',
    format('Your bid of $%s on "%s" is now the highest bid.', to_char(p_amount, 'FM999,999,990.00'), v_auction.title),
    'bid_placed',
    p_auction_id
  );

  -- Notify previous highest bidder if outbid
  IF v_highest_bid.bidder_id IS NOT NULL AND v_highest_bid.bidder_id <> v_user_id THEN
    INSERT INTO public.notifications (user_id, title, message, type, auction_id)
    VALUES (
      v_highest_bid.bidder_id,
      'You Have Been Outbid',
      format('Someone placed a higher bid of $%s on "%s". Place a new bid to reclaim the lead!', to_char(p_amount, 'FM999,999,990.00'), v_auction.title),
      'outbid',
      p_auction_id
    );
  END IF;

  -- Notify the seller
  INSERT INTO public.notifications (user_id, title, message, type, auction_id)
  VALUES (
    v_auction.seller_id,
    'New Bid Received',
    format('Your listing "%s" received a new bid of $%s.', v_auction.title, to_char(p_amount, 'FM999,999,990.00')),
    'auction_activity',
    p_auction_id
  );

  RETURN jsonb_build_object(
    'success', true,
    'bid_id', v_new_bid_id,
    'auction_id', p_auction_id,
    'amount', p_amount,
    'current_bid', p_amount,
    'bid_count', v_auction.bid_count + 1,
    'end_time', v_new_end_time,
    'extended', v_extended,
    'message', CASE
      WHEN v_extended THEN 'Bid placed! Anti-sniping protection extended the auction by 2 minutes.'
      ELSE 'Bid placed! You are currently the highest bidder.'
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.place_bid(UUID, NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.place_bid(UUID, NUMERIC) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. AUCTION CLOSURE & LIFECYCLE AUTOMATION (idempotent, concurrency-safe)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.close_single_auction_internal(p_auction public.auctions)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_top_bid RECORD;
  v_loser RECORD;
BEGIN
  SELECT id, bidder_id, amount INTO v_top_bid
  FROM public.bids
  WHERE auction_id = p_auction.id
  ORDER BY amount DESC, created_at ASC
  LIMIT 1;

  IF v_top_bid.id IS NOT NULL THEN
    UPDATE public.auctions
    SET
      status = 'ended',
      winner_id = v_top_bid.bidder_id,
      winning_bid = v_top_bid.amount,
      current_bid = v_top_bid.amount,
      updated_at = NOW()
    WHERE id = p_auction.id;

    -- Create simulated payment tracking record (idempotent)
    INSERT INTO public.payments (auction_id, buyer_id, seller_id, amount, payment_status)
    VALUES (p_auction.id, v_top_bid.bidder_id, p_auction.seller_id, v_top_bid.amount, 'pending')
    ON CONFLICT (auction_id) DO NOTHING;

    -- Notify winner
    INSERT INTO public.notifications (user_id, title, message, type, auction_id)
    VALUES (
      v_top_bid.bidder_id,
      'Congratulations! You Won the Auction',
      format('You won "%s" with a winning bid of $%s. Open the winner page to complete simulated settlement.', p_auction.title, to_char(v_top_bid.amount, 'FM999,999,990.00')),
      'auction_won',
      p_auction.id
    );

    -- Notify seller
    INSERT INTO public.notifications (user_id, title, message, type, auction_id)
    VALUES (
      p_auction.seller_id,
      'Auction Ended — Item Sold!',
      format('Your auction "%s" closed at $%s with a winning bidder.', p_auction.title, to_char(v_top_bid.amount, 'FM999,999,990.00')),
      'auction_activity',
      p_auction.id
    );

    -- Notify non-winning bidders
    FOR v_loser IN
      SELECT DISTINCT bidder_id
      FROM public.bids
      WHERE auction_id = p_auction.id
        AND bidder_id <> v_top_bid.bidder_id
    LOOP
      INSERT INTO public.notifications (user_id, title, message, type, auction_id)
      VALUES (
        v_loser.bidder_id,
        'Auction Ended',
        format('The auction for "%s" ended with a winning bid of $%s.', p_auction.title, to_char(v_top_bid.amount, 'FM999,999,990.00')),
        'auction_lost',
        p_auction.id
      );
    END LOOP;

    RETURN jsonb_build_object('auction_id', p_auction.id, 'outcome', 'sold', 'winner_id', v_top_bid.bidder_id, 'winning_bid', v_top_bid.amount);
  ELSE
    UPDATE public.auctions
    SET
      status = 'ended',
      winner_id = NULL,
      winning_bid = NULL,
      updated_at = NOW()
    WHERE id = p_auction.id;

    INSERT INTO public.notifications (user_id, title, message, type, auction_id)
    VALUES (
      p_auction.seller_id,
      'Auction Ended With No Bids',
      format('Your auction "%s" has ended with no bids placed.', p_auction.title),
      'auction_activity',
      p_auction.id
    );

    RETURN jsonb_build_object('auction_id', p_auction.id, 'outcome', 'unsold', 'winner_id', NULL, 'winning_bid', NULL);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.close_single_auction_internal(public.auctions) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.process_auction_lifecycle()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_activated_count INTEGER := 0;
  v_closed_count INTEGER := 0;
  v_ending_soon_count INTEGER := 0;
  v_auction public.auctions%ROWTYPE;
  v_watcher RECORD;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  PERFORM set_config('app.internal_rpc', 'true', true);

  -- 1. Activate scheduled approved auctions whose start_time has arrived
  UPDATE public.auctions
  SET status = 'active', updated_at = v_now
  WHERE approval_status = 'approved'
    AND status = 'scheduled'
    AND start_time <= v_now
    AND end_time > v_now;

  GET DIAGNOSTICS v_activated_count = ROW_COUNT;

  -- 2. Send one-time "ending soon" notifications (< 60 minutes left)
  FOR v_auction IN
    SELECT *
    FROM public.auctions
    WHERE approval_status = 'approved'
      AND status = 'active'
      AND ending_soon_notified = false
      AND end_time > v_now
      AND end_time <= v_now + INTERVAL '1 hour'
    FOR UPDATE SKIP LOCKED
  LOOP
    FOR v_watcher IN
      SELECT DISTINCT user_id FROM (
        SELECT user_id FROM public.watchlist WHERE auction_id = v_auction.id
        UNION
        SELECT bidder_id AS user_id FROM public.bids WHERE auction_id = v_auction.id
      ) interested
    LOOP
      INSERT INTO public.notifications (user_id, title, message, type, auction_id)
      VALUES (
        v_watcher.user_id,
        'Auction Ending Soon',
        format('"%s" closes in under 1 hour. Check the current highest bid!', v_auction.title),
        'ending_soon',
        v_auction.id
      );
    END LOOP;

    UPDATE public.auctions
    SET ending_soon_notified = true
    WHERE id = v_auction.id;

    v_ending_soon_count := v_ending_soon_count + 1;
  END LOOP;

  -- 3. Close due auctions atomically using SKIP LOCKED
  FOR v_auction IN
    SELECT *
    FROM public.auctions
    WHERE approval_status = 'approved'
      AND status IN ('scheduled', 'active')
      AND end_time <= v_now
    FOR UPDATE SKIP LOCKED
  LOOP
    PERFORM public.close_single_auction_internal(v_auction);
    v_closed_count := v_closed_count + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'activated', v_activated_count,
    'ending_soon_notified', v_ending_soon_count,
    'closed', v_closed_count,
    'processed_at', v_now
  );
END;
$$;

REVOKE ALL ON FUNCTION public.process_auction_lifecycle() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_auction_lifecycle() TO service_role;

-- Safe single-auction status sync when client timer hits 00:00:00
-- Still derives EVERYTHING from authoritative DB timestamps & bids.
CREATE OR REPLACE FUNCTION public.sync_auction_status(p_auction_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_auction public.auctions%ROWTYPE;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  PERFORM set_config('app.internal_rpc', 'true', true);

  SELECT * INTO v_auction
  FROM public.auctions
  WHERE id = p_auction_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_auction.approval_status = 'approved'
     AND v_auction.status = 'scheduled'
     AND v_auction.start_time <= v_now
     AND v_auction.end_time > v_now THEN
    UPDATE public.auctions
    SET status = 'active', updated_at = v_now
    WHERE id = p_auction_id;
    RETURN jsonb_build_object('status', 'active', 'changed', true);
  END IF;

  IF v_auction.approval_status = 'approved'
     AND v_auction.status IN ('scheduled', 'active')
     AND v_auction.end_time <= v_now THEN
    RETURN public.close_single_auction_internal(v_auction);
  END IF;

  RETURN jsonb_build_object(
    'status', v_auction.status,
    'winner_id', v_auction.winner_id,
    'winning_bid', v_auction.winning_bid,
    'changed', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.sync_auction_status(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_auction_status(UUID) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 7. PUBLIC & AUTHORIZED QUERY RPCs (Privacy-preserving)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mask_display_name(p_name TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_name IS NULL OR char_length(trim(p_name)) = 0 THEN 'Anonymous Bidder'
    WHEN position(' ' IN trim(p_name)) > 0 THEN
      split_part(trim(p_name), ' ', 1) || ' ' || left(split_part(trim(p_name), ' ', 2), 1) || '.'
    WHEN char_length(trim(p_name)) <= 2 THEN left(trim(p_name), 1) || '*'
    ELSE left(trim(p_name), 2) || '***'
  END;
$$;

CREATE OR REPLACE FUNCTION public.get_auction_bid_history(p_auction_id UUID)
RETURNS TABLE (
  id UUID,
  auction_id UUID,
  bidder_id UUID,
  bidder_label TEXT,
  is_current_user BOOLEAN,
  amount NUMERIC(12,2),
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_auction public.auctions%ROWTYPE;
  v_is_admin BOOLEAN := public.is_admin();
BEGIN
  SELECT * INTO v_auction FROM public.auctions a WHERE a.id = p_auction_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_auction.approval_status <> 'approved'
     AND v_auction.seller_id IS DISTINCT FROM v_uid
     AND NOT v_is_admin THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    b.id,
    b.auction_id,
    CASE
      WHEN b.bidder_id = v_uid OR v_is_admin OR v_auction.seller_id = v_uid THEN b.bidder_id
      ELSE NULL
    END AS bidder_id,
    CASE
      WHEN b.bidder_id = v_uid THEN p.full_name || ' (You)'
      WHEN v_is_admin THEN p.full_name
      ELSE public.mask_display_name(p.full_name)
    END AS bidder_label,
    (b.bidder_id = v_uid) AS is_current_user,
    b.amount,
    b.created_at
  FROM public.bids b
  JOIN public.profiles p ON p.id = b.bidder_id
  WHERE b.auction_id = p_auction_id
  ORDER BY b.amount DESC, b.created_at ASC
  LIMIT 50;
END;
$$;

REVOKE ALL ON FUNCTION public.get_auction_bid_history(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_auction_bid_history(UUID) TO anon, authenticated;

-- Winner details RPC: exposes private winner contact ONLY to winner, seller, or admin
CREATE OR REPLACE FUNCTION public.get_auction_winner_details(p_auction_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_is_admin BOOLEAN := public.is_admin();
  v_auction public.auctions%ROWTYPE;
  v_winner public.profiles%ROWTYPE;
  v_seller public.profiles%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_authorized BOOLEAN := false;
BEGIN
  PERFORM set_config('app.internal_rpc', 'true', true);

  SELECT * INTO v_auction FROM public.auctions WHERE id = p_auction_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false, 'error', 'Auction not found.');
  END IF;

  IF v_auction.approval_status <> 'approved'
     AND v_auction.seller_id IS DISTINCT FROM v_uid
     AND NOT v_is_admin THEN
    RETURN jsonb_build_object('found', false, 'error', 'Unauthorized to view this auction.');
  END IF;

  -- Close lazily if past end_time
  IF v_auction.approval_status = 'approved'
     AND v_auction.status IN ('scheduled', 'active')
     AND v_auction.end_time <= NOW() THEN
    PERFORM public.close_single_auction_internal(v_auction);
    SELECT * INTO v_auction FROM public.auctions WHERE id = p_auction_id;
  END IF;

  v_authorized := v_is_admin
    OR (v_uid IS NOT NULL AND (v_uid = v_auction.winner_id OR v_uid = v_auction.seller_id));

  IF v_auction.winner_id IS NOT NULL THEN
    SELECT * INTO v_winner FROM public.profiles WHERE id = v_auction.winner_id;
  END IF;
  SELECT * INTO v_seller FROM public.profiles WHERE id = v_auction.seller_id;
  SELECT * INTO v_payment FROM public.payments WHERE auction_id = v_auction.id;

  RETURN jsonb_build_object(
    'found', true,
    'auction_id', v_auction.id,
    'title', v_auction.title,
    'status', v_auction.status,
    'end_time', v_auction.end_time,
    'bid_count', v_auction.bid_count,
    'winning_bid', v_auction.winning_bid,
    'has_winner', v_auction.winner_id IS NOT NULL,
    'is_authorized_participant', v_authorized,
    'is_winner', v_uid IS NOT NULL AND v_uid = v_auction.winner_id,
    'is_seller', v_uid IS NOT NULL AND v_uid = v_auction.seller_id,
    'winner_public_name', CASE
      WHEN v_auction.winner_id IS NULL THEN NULL
      WHEN v_authorized THEN v_winner.full_name
      ELSE public.mask_display_name(v_winner.full_name)
    END,
    'winner_contact', CASE
      WHEN v_authorized AND v_auction.winner_id IS NOT NULL THEN
        jsonb_build_object(
          'id', v_winner.id,
          'full_name', v_winner.full_name,
          'email', v_winner.email,
          'phone', v_winner.phone,
          'avatar_url', v_winner.avatar_url
        )
      ELSE NULL
    END,
    'seller_info', jsonb_build_object(
      'id', v_seller.id,
      'full_name', v_seller.full_name,
      'avatar_url', v_seller.avatar_url,
      'email', CASE WHEN v_authorized THEN v_seller.email ELSE NULL END,
      'phone', CASE WHEN v_authorized THEN v_seller.phone ELSE NULL END
    ),
    'payment', CASE
      WHEN v_authorized AND v_payment.id IS NOT NULL THEN
        jsonb_build_object(
          'id', v_payment.id,
          'amount', v_payment.amount,
          'payment_status', v_payment.payment_status,
          'payment_reference', v_payment.payment_reference,
          'created_at', v_payment.created_at,
          'updated_at', v_payment.updated_at
        )
      ELSE NULL
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_auction_winner_details(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_auction_winner_details(UUID) TO anon, authenticated;

-- Platform public stats for Landing page
CREATE OR REPLACE FUNCTION public.get_platform_stats()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'active_auctions', (SELECT COUNT(*) FROM public.auctions WHERE approval_status = 'approved' AND status = 'active' AND end_time > NOW()),
    'total_bids', (SELECT COUNT(*) FROM public.bids),
    'completed_auctions', (SELECT COUNT(*) FROM public.auctions WHERE approval_status = 'approved' AND status = 'ended'),
    'registered_users', (SELECT COUNT(*) FROM public.profiles WHERE is_suspended = false)
  );
$$;

REVOKE ALL ON FUNCTION public.get_platform_stats() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_platform_stats() TO anon, authenticated;

-- Top bidders leaderboard (Hackathon extra)
CREATE OR REPLACE FUNCTION public.get_top_bidders_leaderboard(p_limit INTEGER DEFAULT 8)
RETURNS TABLE (
  rank INTEGER,
  display_name TEXT,
  total_bids BIGINT,
  auctions_won BIGINT,
  total_bid_volume NUMERIC(12,2)
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH bidder_stats AS (
    SELECT
      p.id,
      public.mask_display_name(p.full_name) AS display_name,
      COUNT(b.id) AS total_bids,
      (SELECT COUNT(*) FROM public.auctions a WHERE a.winner_id = p.id AND a.status = 'ended') AS auctions_won,
      COALESCE(SUM(b.amount), 0)::NUMERIC(12,2) AS total_bid_volume
    FROM public.profiles p
    JOIN public.bids b ON b.bidder_id = p.id
    WHERE p.is_suspended = false
    GROUP BY p.id, p.full_name
  )
  SELECT
    ROW_NUMBER() OVER (ORDER BY auctions_won DESC, total_bids DESC, total_bid_volume DESC)::INTEGER AS rank,
    display_name,
    total_bids,
    auctions_won,
    total_bid_volume
  FROM bidder_stats
  ORDER BY rank ASC
  LIMIT GREATEST(1, LEAST(p_limit, 25));
$$;

REVOKE ALL ON FUNCTION public.get_top_bidders_leaderboard(INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_top_bidders_leaderboard(INTEGER) TO anon, authenticated;

-- AI-assisted starting price estimator based on historical DB data
CREATE OR REPLACE FUNCTION public.get_suggested_starting_price(
  p_category_id UUID,
  p_condition TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_sample_count INTEGER;
  v_avg_price NUMERIC(12,2);
  v_median_price NUMERIC(12,2);
  v_condition_factor NUMERIC := 1.0;
  v_suggested NUMERIC(12,2);
  v_increment NUMERIC(12,2);
BEGIN
  v_condition_factor := CASE p_condition
    WHEN 'new' THEN 1.15
    WHEN 'like_new' THEN 1.0
    WHEN 'good' THEN 0.85
    WHEN 'fair' THEN 0.70
    WHEN 'vintage' THEN 1.25
    ELSE 1.0
  END;

  SELECT
    COUNT(*),
    AVG(COALESCE(NULLIF(winning_bid, 0), NULLIF(current_bid, 0), starting_price)),
    PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY COALESCE(NULLIF(winning_bid, 0), NULLIF(current_bid, 0), starting_price))
  INTO v_sample_count, v_avg_price, v_median_price
  FROM public.auctions
  WHERE category_id = p_category_id
    AND approval_status = 'approved';

  IF v_sample_count = 0 OR v_median_price IS NULL THEN
    -- Category-level fallback heuristic
    v_suggested := ROUND(120 * v_condition_factor, 2);
  ELSE
    -- Encourage competitive opening bid at ~65% of comparable median adjusted by condition
    v_suggested := GREATEST(5.00, ROUND((v_median_price * 0.65) * v_condition_factor, 2));
  END IF;

  v_increment := CASE
    WHEN v_suggested >= 1000 THEN 50.00
    WHEN v_suggested >= 250 THEN 15.00
    WHEN v_suggested >= 75 THEN 5.00
    ELSE 2.00
  END;

  RETURN jsonb_build_object(
    'sample_count', v_sample_count,
    'comparable_median', v_median_price,
    'comparable_average', ROUND(COALESCE(v_avg_price, v_suggested), 2),
    'suggested_starting_price', v_suggested,
    'suggested_increment', v_increment,
    'confidence', CASE
      WHEN v_sample_count >= 5 THEN 'high'
      WHEN v_sample_count >= 2 THEN 'medium'
      ELSE 'baseline'
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_suggested_starting_price(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_suggested_starting_price(UUID, TEXT) TO authenticated;

-- ----------------------------------------------------------------------------
-- 8. ADMIN RPCs (Strictly gated by public.is_admin())
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_review_auction(
  p_auction_id UUID,
  p_decision TEXT,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_auction public.auctions%ROWTYPE;
  v_new_status TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: administrator privileges required.';
  END IF;

  IF p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Decision must be approved or rejected.';
  END IF;

  PERFORM set_config('app.internal_rpc', 'true', true);

  SELECT * INTO v_auction FROM public.auctions WHERE id = p_auction_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Auction not found.';
  END IF;

  IF p_decision = 'approved' THEN
    IF v_auction.end_time <= NOW() THEN
      v_new_status := 'ended';
    ELSIF v_auction.start_time <= NOW() THEN
      v_new_status := 'active';
    ELSE
      v_new_status := 'scheduled';
    END IF;

    UPDATE public.auctions
    SET
      approval_status = 'approved',
      rejection_reason = NULL,
      status = v_new_status,
      updated_at = NOW()
    WHERE id = p_auction_id;

    INSERT INTO public.notifications (user_id, title, message, type, auction_id)
    VALUES (
      v_auction.seller_id,
      'Listing Approved',
      format('Your auction "%s" has been approved by an administrator and is now %s.', v_auction.title, v_new_status),
      'listing_approved',
      p_auction_id
    );
  ELSE
    UPDATE public.auctions
    SET
      approval_status = 'rejected',
      rejection_reason = COALESCE(NULLIF(trim(p_reason), ''), 'Does not meet marketplace guidelines.'),
      updated_at = NOW()
    WHERE id = p_auction_id;

    INSERT INTO public.notifications (user_id, title, message, type, auction_id)
    VALUES (
      v_auction.seller_id,
      'Listing Rejected',
      format('Your auction "%s" was not approved. Reason: %s', v_auction.title, COALESCE(NULLIF(trim(p_reason), ''), 'Does not meet marketplace guidelines.')),
      'listing_rejected',
      p_auction_id
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'auction_id', p_auction_id, 'approval_status', p_decision);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_review_auction(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_review_auction(UUID, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_user_suspension(
  p_user_id UUID,
  p_suspended BOOLEAN,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_target public.profiles%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: administrator privileges required.';
  END IF;

  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Administrators cannot suspend their own account.';
  END IF;

  PERFORM set_config('app.internal_rpc', 'true', true);

  SELECT * INTO v_target FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'User profile not found.';
  END IF;

  IF v_target.role = 'admin' THEN
    RAISE EXCEPTION 'Cannot suspend another administrator account.';
  END IF;

  UPDATE public.profiles
  SET
    is_suspended = p_suspended,
    suspended_reason = CASE WHEN p_suspended THEN COALESCE(NULLIF(trim(p_reason), ''), 'Suspended by administrator.') ELSE NULL END,
    updated_at = NOW()
  WHERE id = p_user_id;

  INSERT INTO public.notifications (user_id, title, message, type)
  VALUES (
    p_user_id,
    CASE WHEN p_suspended THEN 'Account Suspended' ELSE 'Account Reactivated' END,
    CASE
      WHEN p_suspended THEN format('Your account has been suspended. Reason: %s', COALESCE(NULLIF(trim(p_reason), ''), 'Policy violation.'))
      ELSE 'Your account access has been restored by an administrator.'
    END,
    'system'
  );

  RETURN jsonb_build_object('success', true, 'user_id', p_user_id, 'is_suspended', p_suspended);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_user_suspension(UUID, BOOLEAN, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_user_suspension(UUID, BOOLEAN, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_remove_auction(
  p_auction_id UUID,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_auction public.auctions%ROWTYPE;
  v_bidder RECORD;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: administrator privileges required.';
  END IF;

  PERFORM set_config('app.internal_rpc', 'true', true);

  SELECT * INTO v_auction FROM public.auctions WHERE id = p_auction_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Auction not found.';
  END IF;

  UPDATE public.auctions
  SET
    status = 'cancelled',
    approval_status = 'rejected',
    rejection_reason = COALESCE(NULLIF(trim(p_reason), ''), 'Removed by marketplace moderation.'),
    updated_at = NOW()
  WHERE id = p_auction_id;

  INSERT INTO public.notifications (user_id, title, message, type, auction_id)
  VALUES (
    v_auction.seller_id,
    'Listing Removed by Moderator',
    format('Your listing "%s" was removed. Reason: %s', v_auction.title, COALESCE(NULLIF(trim(p_reason), ''), 'Policy violation.')),
    'listing_rejected',
    p_auction_id
  );

  FOR v_bidder IN
    SELECT DISTINCT bidder_id FROM public.bids WHERE auction_id = p_auction_id
  LOOP
    INSERT INTO public.notifications (user_id, title, message, type, auction_id)
    VALUES (
      v_bidder.bidder_id,
      'Auction Cancelled',
      format('The auction "%s" was cancelled by marketplace moderation.', v_auction.title),
      'system',
      p_auction_id
    );
  END LOOP;

  RETURN jsonb_build_object('success', true, 'auction_id', p_auction_id);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_remove_auction(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_remove_auction(UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_get_dashboard_stats()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: administrator privileges required.';
  END IF;

  RETURN jsonb_build_object(
    'total_users', (SELECT COUNT(*) FROM public.profiles),
    'total_sellers', (SELECT COUNT(*) FROM public.profiles WHERE role = 'seller'),
    'total_buyers', (SELECT COUNT(*) FROM public.profiles WHERE role = 'buyer'),
    'suspended_users', (SELECT COUNT(*) FROM public.profiles WHERE is_suspended = true),
    'total_auctions', (SELECT COUNT(*) FROM public.auctions),
    'active_auctions', (SELECT COUNT(*) FROM public.auctions WHERE approval_status = 'approved' AND status = 'active'),
    'completed_auctions', (SELECT COUNT(*) FROM public.auctions WHERE status = 'ended'),
    'pending_approvals', (SELECT COUNT(*) FROM public.auctions WHERE approval_status = 'pending'),
    'total_bids', (SELECT COUNT(*) FROM public.bids),
    'pending_reports', (SELECT COUNT(*) FROM public.reports WHERE status IN ('pending', 'reviewing')),
    'total_gmv', (SELECT COALESCE(SUM(winning_bid), 0) FROM public.auctions WHERE status = 'ended' AND winning_bid IS NOT NULL)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_dashboard_stats() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_dashboard_stats() TO authenticated;

-- Suspicious bidding pattern detector (Hackathon extra, Admin only)
CREATE OR REPLACE FUNCTION public.admin_get_suspicious_bidding_alerts()
RETURNS TABLE (
  bid_id UUID,
  auction_id UUID,
  auction_title TEXT,
  bidder_id UUID,
  bidder_name TEXT,
  bid_amount NUMERIC(12,2),
  alert_reason TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: administrator privileges required.';
  END IF;

  RETURN QUERY
  WITH bid_deltas AS (
    SELECT
      b.id,
      b.auction_id,
      a.title AS auction_title,
      b.bidder_id,
      p.full_name AS bidder_name,
      b.amount,
      b.created_at,
      LAG(b.amount) OVER (PARTITION BY b.auction_id ORDER BY b.created_at) AS prev_amount,
      LAG(b.created_at) OVER (PARTITION BY b.bidder_id, b.auction_id ORDER BY b.created_at) AS prev_user_bid_at,
      a.starting_price
    FROM public.bids b
    JOIN public.auctions a ON a.id = b.auction_id
    JOIN public.profiles p ON p.id = b.bidder_id
  )
  SELECT
    bd.id AS bid_id,
    bd.auction_id,
    bd.auction_title,
    bd.bidder_id,
    bd.bidder_name,
    bd.amount AS bid_amount,
    CASE
      WHEN bd.prev_amount IS NOT NULL AND bd.amount > bd.prev_amount * 3 THEN 'Extreme bid spike (>3x previous bid)'
      WHEN bd.prev_amount IS NULL AND bd.amount > bd.starting_price * 5 THEN 'Unusually high opening bid (>5x starting price)'
      WHEN bd.prev_user_bid_at IS NOT NULL AND (bd.created_at - bd.prev_user_bid_at) < INTERVAL '10 seconds' THEN 'Rapid consecutive bidding (<10s)'
      ELSE 'Anomalous pattern'
    END AS alert_reason,
    bd.created_at
  FROM bid_deltas bd
  WHERE (bd.prev_amount IS NOT NULL AND bd.amount > bd.prev_amount * 3)
     OR (bd.prev_amount IS NULL AND bd.amount > bd.starting_price * 5)
     OR (bd.prev_user_bid_at IS NOT NULL AND (bd.created_at - bd.prev_user_bid_at) < INTERVAL '10 seconds')
  ORDER BY bd.created_at DESC
  LIMIT 25;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_suspicious_bidding_alerts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_suspicious_bidding_alerts() TO authenticated;
