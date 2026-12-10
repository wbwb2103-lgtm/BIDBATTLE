import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ToastProvider } from '../contexts/ToastContext';
import { AuctionWinner } from '../pages/AuctionWinner';

const {
  mockGetWinnerDetails,
  mockCreateRazorpayOrder,
  mockVerifyRazorpayPayment,
  mockLoadRazorpayCheckout,
  mockOpenRazorpayCheckout,
} = vi.hoisted(() => ({
  mockGetWinnerDetails: vi.fn(),
  mockCreateRazorpayOrder: vi.fn(),
  mockVerifyRazorpayPayment: vi.fn(),
  mockLoadRazorpayCheckout: vi.fn(),
  mockOpenRazorpayCheckout: vi.fn(),
}));

vi.mock('../services/paymentService', () => ({
  paymentService: {
    getWinnerDetails: mockGetWinnerDetails,
    createRazorpayOrder: mockCreateRazorpayOrder,
    verifyRazorpayPayment: mockVerifyRazorpayPayment,
  },
}));

vi.mock('../services/razorpay', () => ({
  loadRazorpayCheckout: mockLoadRazorpayCheckout,
  openRazorpayCheckout: mockOpenRazorpayCheckout,
}));

describe('Auction winner checkout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetWinnerDetails.mockResolvedValue({
      found: true,
      auction_id: 'a0b1c2d3-e4f5-4678-9012-abcdefabcdef',
      title: 'Vintage Camera',
      status: 'ended',
      end_time: '2026-01-01T12:00:00Z',
      bid_count: 4,
      winning_bid: 125,
      has_winner: true,
      is_authorized_participant: true,
      is_winner: true,
      winner_contact: {
        id: 'buyer-1',
        full_name: 'Buyer One',
        email: 'buyer@example.com',
        phone: null,
        avatar_url: null,
      },
      seller_info: {
        id: 'seller-1',
        full_name: 'Seller One',
        email: 'seller@example.com',
        phone: null,
        avatar_url: null,
      },
      payment: {
        id: 'payment-1',
        auction_id: 'a0b1c2d3-e4f5-4678-9012-abcdefabcdef',
        buyer_id: 'buyer-1',
        seller_id: 'seller-1',
        amount: 125,
        payment_status: 'pending',
        payment_reference: null,
        created_at: '2026-01-01T12:00:00Z',
        updated_at: '2026-01-01T12:00:00Z',
      },
    });
    mockCreateRazorpayOrder.mockResolvedValue({
      key_id: 'rzp_test_public',
      order_id: 'order_test_123',
      amount: 12500,
      currency: 'USD',
      title: 'Vintage Camera',
    });
    mockLoadRazorpayCheckout.mockResolvedValue(undefined);
  });

  it('opens Razorpay automatically for the winning buyer when payment is pending', async () => {
    render(
      <MemoryRouter initialEntries={['/auctions/a0b1c2d3-e4f5-4678-9012-abcdefabcdef/winner']}>
        <ToastProvider>
          <Routes>
            <Route path="/auctions/:id/winner" element={<AuctionWinner />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(mockCreateRazorpayOrder).toHaveBeenCalledWith('a0b1c2d3-e4f5-4678-9012-abcdefabcdef');
      expect(mockOpenRazorpayCheckout).toHaveBeenCalledTimes(1);
    });

    expect(mockLoadRazorpayCheckout).toHaveBeenCalledOnce();
    expect(mockOpenRazorpayCheckout.mock.calls[0][0]).toMatchObject({
      key: 'rzp_test_public',
      order_id: 'order_test_123',
      amount: 12500,
      currency: 'USD',
    });
  });

  it('sends the Razorpay success callback to server-side verification', async () => {
    mockVerifyRazorpayPayment.mockResolvedValue(undefined);
    render(
      <MemoryRouter initialEntries={['/auctions/a0b1c2d3-e4f5-4678-9012-abcdefabcdef/winner']}>
        <ToastProvider>
          <Routes>
            <Route path="/auctions/:id/winner" element={<AuctionWinner />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(mockOpenRazorpayCheckout).toHaveBeenCalledTimes(1));
    const checkoutOptions = mockOpenRazorpayCheckout.mock.calls[0][0];
    const razorpayResult = {
      razorpay_payment_id: 'pay_test_123',
      razorpay_order_id: 'order_test_123',
      razorpay_signature: 'signature',
    };

    await act(async () => {
      await checkoutOptions.handler(razorpayResult);
    });

    expect(mockVerifyRazorpayPayment).toHaveBeenCalledWith(
      'a0b1c2d3-e4f5-4678-9012-abcdefabcdef',
      razorpayResult
    );
  });
});
