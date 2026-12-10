import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const CURRENCY = 'USD';

type CheckoutAction = 'create_order' | 'verify_payment';

interface RazorpayCredentials {
  keyId: string;
  keySecret: string;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function errorMessage(body: unknown, fallback: string): string {
  if (typeof body === 'object' && body !== null && 'error' in body) {
    const error = (body as { error?: { description?: string } }).error;
    if (error?.description) return error.description;
  }
  return fallback;
}

function isUuid(value: unknown): value is string {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function getCredentials(): RazorpayCredentials | null {
  const keyId = Deno.env.get('RAZORPAY_KEY_ID');
  const keySecret = Deno.env.get('RAZORPAY_KEY_SECRET');
  return keyId && keySecret ? { keyId, keySecret } : null;
}

function basicAuth(credentials: RazorpayCredentials): string {
  return `Basic ${btoa(`${credentials.keyId}:${credentials.keySecret}`)}`;
}

async function getWinningPayment(
  supabaseAdmin: ReturnType<typeof createClient>,
  auctionId: string,
  userId: string
) {
  const { data: payment, error: paymentError } = await supabaseAdmin
    .from('payments')
    .select('id, auction_id, buyer_id, seller_id, amount, payment_status, currency, razorpay_order_id, razorpay_payment_id')
    .eq('auction_id', auctionId)
    .maybeSingle();

  if (paymentError) throw new Error('Unable to load payment record.');
  if (!payment || payment.buyer_id !== userId) {
    return { error: 'Only the winning buyer can pay for this auction.', status: 403 as const };
  }

  const { data: auction, error: auctionError } = await supabaseAdmin
    .from('auctions')
    .select('id, title, status, winner_id')
    .eq('id', auctionId)
    .maybeSingle();

  if (auctionError) throw new Error('Unable to verify the auction result.');
  if (!auction || auction.status !== 'ended' || auction.winner_id !== userId) {
    return { error: 'Payment is available only to the verified winner of an ended auction.', status: 403 as const };
  }

  if (payment.currency !== CURRENCY) {
    throw new Error(`This auction payment is not configured for ${CURRENCY}.`);
  }

  const amount = Number(payment.amount);
  const amountMinor = Math.round(amount * 100);
  if (!Number.isFinite(amount) || !Number.isSafeInteger(amountMinor) || amountMinor <= 0 ||
      Math.abs(amount - amountMinor / 100) > 0.000001) {
    throw new Error('The winning bid has an invalid payment amount.');
  }

  return { payment, auction, amountMinor };
}

async function createOrder(
  supabaseAdmin: ReturnType<typeof createClient>,
  credentials: RazorpayCredentials,
  auctionId: string,
  userId: string
): Promise<Response> {
  const result = await getWinningPayment(supabaseAdmin, auctionId, userId);
  if ('error' in result) return jsonResponse({ error: result.error }, result.status);

  const { payment, auction, amountMinor } = result;
  if (['paid', 'simulated_paid', 'refunded'].includes(payment.payment_status)) {
    return jsonResponse({ error: 'This auction payment is already settled or cannot be paid.' }, 409);
  }

  if (payment.razorpay_order_id) {
    return jsonResponse({
      key_id: credentials.keyId,
      order_id: payment.razorpay_order_id,
      amount: amountMinor,
      currency: CURRENCY,
      title: auction.title,
    });
  }

  const orderResponse = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: basicAuth(credentials),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: amountMinor,
      currency: CURRENCY,
      receipt: `bb_${auctionId.replaceAll('-', '')}`,
      notes: { auction_id: auctionId },
    }),
  });
  const order = await orderResponse.json().catch(() => null);
  if (!orderResponse.ok || typeof order?.id !== 'string') {
    return jsonResponse(
      { error: errorMessage(order, 'Razorpay could not create a checkout order.') },
      502
    );
  }

  const { data: savedPayment, error: saveError } = await supabaseAdmin
    .from('payments')
    .update({ razorpay_order_id: order.id, currency: CURRENCY, updated_at: new Date().toISOString() })
    .eq('id', payment.id)
    .is('razorpay_order_id', null)
    .select('razorpay_order_id')
    .maybeSingle();

  if (saveError) throw new Error('Unable to save the Razorpay order for this auction.');

  let orderId = savedPayment?.razorpay_order_id;
  if (!orderId) {
    const { data: currentPayment, error: readError } = await supabaseAdmin
      .from('payments')
      .select('razorpay_order_id')
      .eq('id', payment.id)
      .maybeSingle();
    if (readError || !currentPayment?.razorpay_order_id) {
      throw new Error('Unable to retrieve the checkout order for this auction.');
    }
    orderId = currentPayment.razorpay_order_id;
  }

  return jsonResponse({
    key_id: credentials.keyId,
    order_id: orderId,
    amount: amountMinor,
    currency: CURRENCY,
    title: auction.title,
  });
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function decodeHex(value: string): Uint8Array | null {
  if (!/^(?:[0-9a-f]{2})+$/i.test(value)) return null;
  return new Uint8Array(value.match(/.{2}/g)!.map((byte) => Number.parseInt(byte, 16)));
}

function constantTimeEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left[index] ^ right[index];
  }
  return difference === 0;
}

async function hmacSha256(secret: string, message: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return new Uint8Array(signature);
}

async function verifyPayment(
  supabaseAdmin: ReturnType<typeof createClient>,
  credentials: RazorpayCredentials,
  auctionId: string,
  userId: string,
  paymentId: unknown,
  orderId: unknown,
  signature: unknown
): Promise<Response> {
  if (typeof paymentId !== 'string' || typeof orderId !== 'string' || typeof signature !== 'string') {
    return jsonResponse({ error: 'Razorpay payment details are incomplete.' }, 400);
  }

  const result = await getWinningPayment(supabaseAdmin, auctionId, userId);
  if ('error' in result) return jsonResponse({ error: result.error }, result.status);

  const { payment, amountMinor } = result;
  if (payment.razorpay_order_id !== orderId) {
    return jsonResponse({ error: 'Razorpay order does not match this auction payment.' }, 400);
  }

  const receivedSignature = decodeHex(signature);
  const expectedSignature = await hmacSha256(credentials.keySecret, `${orderId}|${paymentId}`);
  if (!receivedSignature || !constantTimeEqual(expectedSignature, receivedSignature)) {
    return jsonResponse({ error: 'Razorpay payment signature could not be verified.' }, 400);
  }

  if (payment.payment_status === 'paid' && payment.razorpay_payment_id === paymentId) {
    return jsonResponse({ verified: true, payment_status: 'paid', payment_reference: paymentId });
  }
  if (['simulated_paid', 'refunded'].includes(payment.payment_status)) {
    return jsonResponse({ error: 'This auction payment cannot be completed.' }, 409);
  }

  const authorization = basicAuth(credentials);
  const paymentUrl = `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`;
  const fetchGatewayPayment = async () => {
    const response = await fetch(paymentUrl, { headers: { Authorization: authorization } });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(errorMessage(data, 'Unable to verify the Razorpay payment status.'));
    }
    return data;
  };

  let gatewayPayment = await fetchGatewayPayment();
  if (gatewayPayment.order_id !== orderId ||
      gatewayPayment.amount !== amountMinor ||
      gatewayPayment.currency !== CURRENCY) {
    return jsonResponse({ error: 'Razorpay payment amount or order does not match the winning bid.' }, 400);
  }

  if (gatewayPayment.status === 'authorized') {
    const captureResponse = await fetch(`${paymentUrl}/capture`, {
      method: 'POST',
      headers: {
        Authorization: authorization,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ amount: amountMinor, currency: CURRENCY }),
    });
    gatewayPayment = await captureResponse.json().catch(() => null);
    if (!captureResponse.ok && gatewayPayment?.status !== 'captured') {
      gatewayPayment = await fetchGatewayPayment();
    }
  }

  if (gatewayPayment.status !== 'captured') {
    return jsonResponse({
      error: errorMessage(gatewayPayment, 'Razorpay has not captured this payment yet.'),
    }, 409);
  }

  const { error: confirmError } = await supabaseAdmin.rpc('confirm_razorpay_payment', {
    p_auction_id: auctionId,
    p_order_id: orderId,
    p_payment_id: paymentId,
    p_amount_minor: amountMinor,
    p_currency: CURRENCY,
  });

  if (confirmError) throw new Error('Razorpay captured the payment, but the marketplace could not record confirmation. The webhook will retry confirmation.');

  return jsonResponse({ verified: true, payment_status: 'paid', payment_reference: paymentId });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed.' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const credentials = getCredentials();
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'Missing Supabase server environment configuration.' }, 500);
  }
  if (!credentials) {
    return jsonResponse({ error: 'Razorpay credentials are not configured on the server.' }, 500);
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Sign in as the winning buyer before paying.' }, 401);
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    const { data: userData, error: authError } = await supabaseAdmin.auth.getUser(token);
    if (authError || !userData.user) {
      return jsonResponse({ error: 'Your session is invalid or expired. Sign in again.' }, 401);
    }

    let body: {
      action?: CheckoutAction;
      auctionId?: unknown;
      razorpay_payment_id?: unknown;
      razorpay_order_id?: unknown;
      razorpay_signature?: unknown;
    };
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: 'Invalid request body.' }, 400);
    }

    if (!isUuid(body.auctionId)) {
      return jsonResponse({ error: 'A valid auction ID is required.' }, 400);
    }

    if (body.action === 'create_order') {
      return await createOrder(supabaseAdmin, credentials, body.auctionId, userData.user.id);
    }

    if (body.action === 'verify_payment') {
      return await verifyPayment(
        supabaseAdmin,
        credentials,
        body.auctionId,
        userData.user.id,
        body.razorpay_payment_id,
        body.razorpay_order_id,
        body.razorpay_signature
      );
    }

    return jsonResponse({ error: 'Unsupported checkout action.' }, 400);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected payment server error.';
    return jsonResponse({ error: message }, 500);
  }
});
