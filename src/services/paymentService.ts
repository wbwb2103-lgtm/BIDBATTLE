import type { WinnerDetailsResponse } from '../types/database';
import type { RazorpayPaymentResult } from './razorpay';
import { assertSupabaseConfigured, getFriendlyErrorMessage, supabase } from './supabase';

interface RazorpayOrder {
  key_id: string;
  order_id: string;
  amount: number;
  currency: 'USD';
  title: string;
}

async function invokeRazorpayCheckout(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  assertSupabaseConfigured();
  const { data, error } = await supabase.functions.invoke('razorpay-checkout', { body });

  if (error) {
    if (error.context instanceof Response) {
      const responseBody = await error.context.clone().json().catch(() => null) as { error?: unknown } | null;
      if (typeof responseBody?.error === 'string') {
        throw new Error(responseBody.error);
      }
    }
    throw new Error(getFriendlyErrorMessage(error, 'Razorpay checkout request failed.'));
  }

  if (typeof data?.error === 'string') {
    throw new Error(data.error);
  }
  if (!data || typeof data !== 'object') {
    throw new Error('Razorpay returned an invalid checkout response.');
  }

  return data as Record<string, unknown>;
}

export const paymentService = {
  async getWinnerDetails(auctionId: string): Promise<WinnerDetailsResponse> {
    assertSupabaseConfigured();
    const { data, error } = await supabase.rpc('get_auction_winner_details', {
      p_auction_id: auctionId,
    });
    if (error) throw new Error(getFriendlyErrorMessage(error));
    return data as WinnerDetailsResponse;
  },

  async createRazorpayOrder(auctionId: string): Promise<RazorpayOrder> {
    const data = await invokeRazorpayCheckout({ action: 'create_order', auctionId });
    if (typeof data.key_id !== 'string' ||
        typeof data.order_id !== 'string' ||
        typeof data.amount !== 'number' ||
        data.currency !== 'USD' ||
        typeof data.title !== 'string') {
      throw new Error('Razorpay returned incomplete checkout details.');
    }
    return {
      key_id: data.key_id,
      order_id: data.order_id,
      amount: data.amount,
      currency: 'USD',
      title: data.title,
    };
  },

  async verifyRazorpayPayment(auctionId: string, result: RazorpayPaymentResult): Promise<void> {
    const data = await invokeRazorpayCheckout({
      action: 'verify_payment',
      auctionId,
      razorpay_payment_id: result.razorpay_payment_id,
      razorpay_order_id: result.razorpay_order_id,
      razorpay_signature: result.razorpay_signature,
    });
    if (data.verified !== true || data.payment_status !== 'paid') {
      throw new Error('Razorpay payment could not be confirmed.');
    }
  },
};
