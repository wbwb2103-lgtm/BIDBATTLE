import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, x-razorpay-signature, x-razorpay-event-id',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const CURRENCY = 'USD';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function fromHex(value: string): Uint8Array | null {
  if (!/^(?:[0-9a-f]{2})+$/i.test(value)) return null;
  const pairs = value.match(/.{2}/g);
  return pairs ? new Uint8Array(pairs.map((byte) => Number.parseInt(byte, 16))) : null;
}

function constantTimeEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left[index] ^ right[index];
  }
  return difference === 0;
}

async function signWebhook(secret: string, rawBody: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody));
  return new Uint8Array(signature);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed.' }, 405);

  const webhookSecret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET');
  const razorpayKeyId = Deno.env.get('RAZORPAY_KEY_ID');
  const razorpayKeySecret = Deno.env.get('RAZORPAY_KEY_SECRET');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!webhookSecret || !razorpayKeyId || !razorpayKeySecret || !supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'Payment webhook server configuration is incomplete.' }, 500);
  }

  const rawBody = await req.text();
  const signatureHeader = req.headers.get('x-razorpay-signature');
  const receivedSignature = signatureHeader ? fromHex(signatureHeader) : null;
  const expectedSignature = await signWebhook(webhookSecret, rawBody);
  if (!receivedSignature || !constantTimeEqual(expectedSignature, receivedSignature)) {
    return jsonResponse({ error: 'Invalid Razorpay webhook signature.' }, 401);
  }

  let event: {
    event?: string;
    payload?: {
      payment?: {
        entity?: {
          id?: string;
          order_id?: string;
          amount?: number;
          currency?: string;
          status?: string;
        };
      };
    };
  };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return jsonResponse({ error: 'Invalid webhook payload.' }, 400);
  }

  if (!['payment.authorized', 'payment.captured'].includes(event.event ?? '')) {
    return jsonResponse({ received: true, ignored: true });
  }

  const gatewayPayment = event.payload?.payment?.entity;
  if (!gatewayPayment?.id || !gatewayPayment.order_id ||
      typeof gatewayPayment.amount !== 'number' || gatewayPayment.currency !== CURRENCY) {
    return jsonResponse({ error: 'Webhook payment data is incomplete or uses an unsupported currency.' }, 400);
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: payment, error: paymentError } = await supabaseAdmin
    .from('payments')
    .select('auction_id, amount, currency, razorpay_order_id')
    .eq('razorpay_order_id', gatewayPayment.order_id)
    .maybeSingle();

  if (paymentError) return jsonResponse({ error: 'Unable to find the auction for this payment.' }, 500);
  if (!payment) return jsonResponse({ received: true, ignored: true });

  const expectedAmount = Math.round(Number(payment.amount) * 100);
  if (payment.currency !== CURRENCY ||
      gatewayPayment.amount !== expectedAmount ||
      payment.razorpay_order_id !== gatewayPayment.order_id) {
    return jsonResponse({ error: 'Webhook amount or order does not match the auction payment.' }, 400);
  }

  const authorization = `Basic ${btoa(`${razorpayKeyId}:${razorpayKeySecret}`)}`;
  const paymentUrl = `https://api.razorpay.com/v1/payments/${encodeURIComponent(gatewayPayment.id)}`;
  const gatewayResponse = await fetch(paymentUrl, { headers: { Authorization: authorization } });
  let verifiedPayment = await gatewayResponse.json().catch(() => null);
  if (!gatewayResponse.ok ||
      verifiedPayment?.order_id !== gatewayPayment.order_id ||
      verifiedPayment?.amount !== expectedAmount ||
      verifiedPayment?.currency !== CURRENCY) {
    return jsonResponse({ error: 'Unable to verify this Razorpay payment.' }, 502);
  }

  if (verifiedPayment.status === 'authorized') {
    const captureResponse = await fetch(`${paymentUrl}/capture`, {
      method: 'POST',
      headers: {
        Authorization: authorization,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ amount: expectedAmount, currency: CURRENCY }),
    });
    verifiedPayment = await captureResponse.json().catch(() => null);
    if (!captureResponse.ok && verifiedPayment?.status !== 'captured') {
      const retryResponse = await fetch(paymentUrl, { headers: { Authorization: authorization } });
      verifiedPayment = await retryResponse.json().catch(() => null);
      if (!retryResponse.ok) {
        return jsonResponse({ error: 'Unable to verify or capture the Razorpay payment.' }, 502);
      }
    }
  }

  if (verifiedPayment?.status !== 'captured') {
    return jsonResponse({ received: true, ignored: true });
  }

  const { error: confirmError } = await supabaseAdmin.rpc('confirm_razorpay_payment', {
    p_auction_id: payment.auction_id,
    p_order_id: gatewayPayment.order_id,
    p_payment_id: gatewayPayment.id,
    p_amount_minor: expectedAmount,
    p_currency: CURRENCY,
  });

  if (confirmError) return jsonResponse({ error: 'Unable to record the captured payment.' }, 500);
  return jsonResponse({ received: true, confirmed: true });
});
