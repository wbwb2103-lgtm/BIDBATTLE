import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../contexts/ToastContext';
import { AuctionDetails } from '../pages/AuctionDetails';
import type { AuctionWithDetails } from '../types/database';

const mockUseAuth = vi.fn();
const mockGetAuctionById = vi.fn();
const mockGetRelatedAuctions = vi.fn();
const mockIsWatchlisted = vi.fn();
const mockGetAuctionBidHistory = vi.fn();
const mockPlaceBid = vi.fn();

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('../services/auctionService', () => ({
  auctionService: {
    getAuctionById: (...args: unknown[]) => mockGetAuctionById(...args),
    getRelatedAuctions: (...args: unknown[]) => mockGetRelatedAuctions(...args),
    isWatchlisted: (...args: unknown[]) => mockIsWatchlisted(...args),
    toggleWatchlist: vi.fn(),
    submitReport: vi.fn(),
    syncAuctionStatus: vi.fn(),
  },
}));

vi.mock('../services/bidService', () => ({
  bidService: {
    getAuctionBidHistory: (...args: unknown[]) => mockGetAuctionBidHistory(...args),
    placeBid: (...args: unknown[]) => mockPlaceBid(...args),
  },
}));

const baseAuction: AuctionWithDetails = {
  id: 'auc-999',
  seller_id: 'seller-1',
  title: 'Vintage Chronograph Watch',
  description: 'Collector timepiece in great working condition.',
  category_id: 'cat-fashion',
  condition: 'vintage',
  starting_price: 500,
  current_bid: 650,
  minimum_increment: 25,
  bid_count: 3,
  start_time: new Date(Date.now() - 3_600_000).toISOString(),
  end_time: new Date(Date.now() + 7_200_000).toISOString(),
  status: 'active',
  approval_status: 'approved',
  rejection_reason: null,
  winner_id: null,
  winning_bid: null,
  extension_count: 0,
  ending_soon_notified: false,
  is_featured: true,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  category: {
    id: 'cat-fashion',
    name: 'Fashion',
    description: '',
    image_url: null,
    created_at: new Date().toISOString(),
  },
  images: [],
  seller: {
    id: 'seller-1',
    full_name: 'Jordan Brooks',
    avatar_url: null,
    created_at: new Date().toISOString(),
  },
};

describe('AuctionDetails bidding behavior', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAuctionById.mockResolvedValue(baseAuction);
    mockGetRelatedAuctions.mockResolvedValue([]);
    mockIsWatchlisted.mockResolvedValue(false);
    mockGetAuctionBidHistory.mockResolvedValue([
      {
        id: 'bid-3',
        auction_id: 'auc-999',
        bidder_id: null,
        bidder_label: 'Alex M.',
        is_current_user: false,
        amount: 650,
        created_at: new Date().toISOString(),
      },
    ]);
  });

  it('prevents seller from bidding on their own listing', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 'seller-1' } });

    render(
      <MemoryRouter initialEntries={['/auctions/auc-999']}>
        <ToastProvider>
          <Routes>
            <Route path="/auctions/:id" element={<AuctionDetails />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>
    );

    expect(
      await screen.findByText(/Sellers cannot bid on their own listings/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Place Bid/i })).not.toBeInTheDocument();
  });

  it('allows an eligible buyer to place a valid bid via placeBid RPC', async () => {
    const user = userEvent.setup();
    mockUseAuth.mockReturnValue({ user: { id: 'buyer-2' } });
    mockPlaceBid.mockResolvedValue({
      success: true,
      amount: 675,
      message: 'Bid placed! You are currently the highest bidder.',
    });

    render(
      <MemoryRouter initialEntries={['/auctions/auc-999']}>
        <ToastProvider>
          <Routes>
            <Route path="/auctions/:id" element={<AuctionDetails />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>
    );

    const bidInput = await screen.findByLabelText(/Place Your Bid/i);
    expect(bidInput).toHaveValue(675);

    await user.click(screen.getByRole('button', { name: /Place Bid/i }));
    await waitFor(() => {
      expect(mockPlaceBid).toHaveBeenCalledWith('auc-999', 675);
    });
  });

  it('sends the winning bidder to the winner checkout when the auction ends', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 'buyer-2' } });
    mockGetAuctionById.mockResolvedValue({
      ...baseAuction,
      status: 'ended',
      winner_id: 'buyer-2',
      winning_bid: 675,
    });

    render(
      <MemoryRouter initialEntries={['/auctions/auc-999']}>
        <ToastProvider>
          <Routes>
            <Route path="/auctions/:id" element={<AuctionDetails />} />
            <Route path="/auctions/:id/winner" element={<p>Winner checkout</p>} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText('Winner checkout')).toBeInTheDocument();
  });
});
