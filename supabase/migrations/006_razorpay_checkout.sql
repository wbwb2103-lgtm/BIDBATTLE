-- Razorpay checkout support for USD auction payments.

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS razorpay_order_id TEXT,
  ADD COLUMN IF NOT EXISTS razorpay_payment_id TEXT,
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'USD';

ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS payments_payment_status_check;

ALTER TABLE public.payments
  ADD CONSTRAINT payments_payment_status_check
  CHECK (payment_status IN ('pending', 'processing', 'paid', 'simulated_paid', 'failed', 'refunded'));

ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS payments_currency_check;

ALTER TABLE public.payments
  ADD CONSTRAINT payments_currency_check CHECK (currency = 'USD');

CREATE UNIQUE INDEX IF NOT EXISTS payments_razorpay_order_id_unique
  ON public.payments (razorpay_order_id)
  WHERE razorpay_order_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS payments_razorpay_payment_id_unique
  ON public.payments (razorpay_payment_id)
  WHERE razorpay_payment_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.confirm_razorpay_payment(
  p_auction_id UUID,
  p_order_id TEXT,
  p_payment_id TEXT,
  p_amount_minor BIGINT,
  p_currency TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_payment public.payments%ROWTYPE;
  v_auction public.auctions%ROWTYPE;
  v_expected_amount BIGINT;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Only the payment verification service may confirm Razorpay payments.';
  END IF;

  IF NULLIF(BTRIM(p_order_id), '') IS NULL OR NULLIF(BTRIM(p_payment_id), '') IS NULL THEN
    RAISE EXCEPTION 'Razorpay order and payment identifiers are required.';
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE auction_id = p_auction_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment record not found.';
  END IF;

  IF v_payment.razorpay_order_id IS DISTINCT FROM p_order_id THEN
    RAISE EXCEPTION 'Razorpay order does not match this auction payment.';
  END IF;

  IF p_currency IS DISTINCT FROM 'USD' OR v_payment.currency <> p_currency THEN
    RAISE EXCEPTION 'Payment currency does not match the auction currency.';
  END IF;

  v_expected_amount := ROUND(v_payment.amount * 100)::BIGINT;
  IF p_amount_minor IS DISTINCT FROM v_expected_amount THEN
    RAISE EXCEPTION 'Payment amount does not match the winning bid.';
  END IF;

  IF v_payment.payment_status = 'paid' THEN
    IF v_payment.razorpay_payment_id = p_payment_id THEN
      RETURN jsonb_build_object('success', true, 'already_paid', true);
    END IF;
    RAISE EXCEPTION 'A different payment has already been recorded for this auction.';
  END IF;

  IF v_payment.payment_status IN ('simulated_paid', 'refunded') THEN
    RAISE EXCEPTION 'This auction payment cannot be marked as paid.';
  END IF;

  SELECT * INTO v_auction
  FROM public.auctions
  WHERE id = p_auction_id
  FOR UPDATE;

  IF NOT FOUND OR v_auction.status <> 'ended' OR v_auction.winner_id IS DISTINCT FROM v_payment.buyer_id THEN
    RAISE EXCEPTION 'Only the verified winner of an ended auction can complete payment.';
  END IF;

  UPDATE public.payments
  SET payment_status = 'paid',
      razorpay_payment_id = p_payment_id,
      payment_reference = p_payment_id,
      updated_at = NOW()
  WHERE id = v_payment.id;

  INSERT INTO public.notifications (user_id, title, message, type, auction_id)
  VALUES
    (
      v_payment.buyer_id,
      'Payment confirmed',
      format('Your Razorpay payment for "%s" was confirmed.', v_auction.title),
      'payment_update',
      p_auction_id
    ),
    (
      v_payment.seller_id,
      'Winner payment confirmed',
      format('The winning buyer has paid for "%s".', v_auction.title),
      'payment_update',
      p_auction_id
    );

  RETURN jsonb_build_object('success', true, 'already_paid', false);
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_razorpay_payment(UUID, TEXT, TEXT, BIGINT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_razorpay_payment(UUID, TEXT, TEXT, BIGINT, TEXT) TO service_role;
