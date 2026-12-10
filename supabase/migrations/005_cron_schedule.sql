-- ============================================================================
-- BidBattle Online Auction System
-- Migration 005: Automated Lifecycle Scheduling (pg_cron when enabled)
-- ============================================================================

-- Registers a 1-minute cron job if pg_cron is enabled on your Supabase project.
-- Alternatively, schedule the `close-auctions` Edge Function every minute.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('bidbattle_process_auction_lifecycle')
    WHERE EXISTS (
      SELECT 1 FROM cron.job WHERE jobname = 'bidbattle_process_auction_lifecycle'
    );

    PERFORM cron.schedule(
      'bidbattle_process_auction_lifecycle',
      '* * * * *',
      'SELECT public.process_auction_lifecycle();'
    );
  END IF;
EXCEPTION
  WHEN insufficient_privilege OR undefined_table OR invalid_schema_name THEN
    RAISE NOTICE 'pg_cron not enabled or lacks privileges; use Supabase Edge Function schedule for close-auctions.';
END $$;
