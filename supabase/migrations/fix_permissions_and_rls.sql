-- Permission, active-admin, and realtime repair migration.
-- Run after the existing schema, RLS, function, and realtime migrations.

GRANT USAGE ON SCHEMA public TO anon, authenticated;

GRANT SELECT ON TABLE
  public.auctions,
  public.auction_images,
  public.categories,
  public.bids,
  public.public_profiles
TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.profiles,
  public.auctions,
  public.auction_images,
  public.bids,
  public.watchlist,
  public.notifications,
  public.payments,
  public.reports
TO authenticated;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;

-- Admin access requires both trusted admin metadata and an active admin profile.
-- The profile trigger prevents ordinary users from assigning this role.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM auth.users AS u
    JOIN public.profiles AS p ON p.id = u.id
    WHERE u.id = auth.uid()
      AND p.role = 'admin'
      AND p.is_suspended = false
      AND (
        (auth.jwt() -> 'app_metadata' ->> 'app_role') = 'admin'
        OR (u.raw_app_meta_data ->> 'app_role') = 'admin'
      )
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auctions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bids ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.watchlist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

-- Public browsing remains limited to approved listings and their images.
DROP POLICY IF EXISTS "categories_public_read" ON public.categories;
CREATE POLICY "categories_public_read"
  ON public.categories FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "categories_admin_manage" ON public.categories;
CREATE POLICY "categories_admin_manage"
  ON public.categories FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "auctions_select_approved_owner_or_admin" ON public.auctions;
CREATE POLICY "auctions_select_approved_owner_or_admin"
  ON public.auctions FOR SELECT TO anon, authenticated
  USING (approval_status = 'approved' OR seller_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "auction_images_select_visible" ON public.auction_images;
CREATE POLICY "auction_images_select_visible"
  ON public.auction_images FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.auctions AS a
      WHERE a.id = auction_id
        AND (a.approval_status = 'approved' OR a.seller_id = auth.uid() OR public.is_admin())
    )
  );

-- Private rows stay owner-scoped. Admin checks in these policies reject suspended admins.
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_own_or_admin"
  ON public.profiles FOR SELECT TO authenticated
  USING (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS "profiles_update_own_non_privileged" ON public.profiles;
CREATE POLICY "profiles_update_own_non_privileged"
  ON public.profiles FOR UPDATE TO authenticated
  USING (auth.uid() = id OR public.is_admin())
  WITH CHECK (
    public.is_admin()
    OR (auth.uid() = id AND role IN ('buyer', 'seller') AND is_suspended = false)
  );

DROP POLICY IF EXISTS "watchlist_own_all" ON public.watchlist;
CREATE POLICY "watchlist_own_all"
  ON public.watchlist FOR ALL TO authenticated
  USING (auth.uid() = user_id OR public.is_admin())
  WITH CHECK ((auth.uid() = user_id AND public.is_not_suspended()) OR public.is_admin());

DROP POLICY IF EXISTS "notifications_select_own" ON public.notifications;
CREATE POLICY "notifications_select_own"
  ON public.notifications FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "notifications_update_own_read_flag" ON public.notifications;
CREATE POLICY "notifications_update_own_read_flag"
  ON public.notifications FOR UPDATE TO authenticated
  USING (auth.uid() = user_id OR public.is_admin())
  WITH CHECK (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "reports_insert_authenticated" ON public.reports;
CREATE POLICY "reports_insert_authenticated"
  ON public.reports FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = reporter_id AND public.is_not_suspended() AND status = 'pending');

DROP POLICY IF EXISTS "reports_select_own_or_admin" ON public.reports;
CREATE POLICY "reports_select_own_or_admin"
  ON public.reports FOR SELECT TO authenticated
  USING (auth.uid() = reporter_id OR public.is_admin());

DROP POLICY IF EXISTS "reports_admin_update" ON public.reports;
CREATE POLICY "reports_admin_update"
  ON public.reports FOR UPDATE TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "reports_admin_delete" ON public.reports;
CREATE POLICY "reports_admin_delete"
  ON public.reports FOR DELETE TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "payments_select_participant_or_admin" ON public.payments;
CREATE POLICY "payments_select_participant_or_admin"
  ON public.payments FOR SELECT TO authenticated
  USING (auth.uid() = buyer_id OR auth.uid() = seller_id OR public.is_admin());

-- Bid writes and payment writes remain restricted to the atomic RPC / Edge Function.
-- Table grants above do not bypass RLS; no client write policies are created for these ledgers.

-- Notify active admins when a seller submits a listing for approval.
CREATE OR REPLACE FUNCTION public.notify_admins_of_pending_auction()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  IF NEW.approval_status = 'pending' THEN
    INSERT INTO public.notifications (user_id, title, message, type, auction_id)
    SELECT
      p.id,
      'Listing waiting for review',
      format('"%s" was submitted and is waiting for approval.', NEW.title),
      'system',
      NEW.id
    FROM public.profiles AS p
    JOIN auth.users AS u ON u.id = p.id
    WHERE p.role = 'admin'
      AND p.is_suspended = false
      AND u.raw_app_meta_data ->> 'app_role' = 'admin';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_admins_of_pending_auction ON public.auctions;
CREATE TRIGGER trg_notify_admins_of_pending_auction
  AFTER INSERT ON public.auctions
  FOR EACH ROW EXECUTE FUNCTION public.notify_admins_of_pending_auction();

-- Add only missing tables so this remains safe when 004 already enabled Realtime.
DO $$
DECLARE
  v_table TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_table IN ARRAY ARRAY['auctions', 'bids', 'notifications'] LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = v_table
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
      END IF;
    END LOOP;
  END IF;
END;
$$;
