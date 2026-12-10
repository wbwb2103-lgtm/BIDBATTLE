-- Promote an existing account to administrator.
-- Run only in the Supabase SQL Editor as the project database owner.
-- Replace admin@example.com with the account's exact email before running.
-- The transaction-local flag is used only for this trusted database operation;
-- it expires automatically when the transaction completes.

BEGIN;

DO $$
DECLARE
  v_user_id UUID;
BEGIN
  SELECT id
  INTO v_user_id
  FROM auth.users
  WHERE lower(email) = lower('admin@example.com');

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No auth.users account found for admin@example.com.';
  END IF;

  UPDATE auth.users
  SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb)
    || jsonb_build_object('app_role', 'admin')
  WHERE id = v_user_id;

  -- protect_profile_fields blocks direct role changes. This transaction-local
  -- flag is the existing bypass reserved for trusted server-side operations.
  PERFORM set_config('app.internal_rpc', 'true', true);

  UPDATE public.profiles
  SET role = 'admin', updated_at = NOW()
  WHERE id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found for the selected auth.users account.';
  END IF;
END;
$$;

COMMIT;

-- Sign out and sign back in so the new app_metadata role is present in the JWT.
