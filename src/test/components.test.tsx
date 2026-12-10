import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AuctionCard } from '../components/auctions/AuctionCard';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { ProtectedRoute } from '../components/common/ProtectedRoute';
import type { AuctionWithDetails } from '../types/database';

const mockAuthState = {
  user: null as { id: string } | null,
  profile: null as { is_suspended?: boolean } | null,
  isAdmin: false,
  loading: false,
};

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

describe('Core UI components and Route Guards', () => {
  it('renders AuctionCard with current bid, bid count, and View Auction link', () => {
    const sampleAuction: AuctionWithDetails = {
      id: 'auc-123',
      seller_id: 'seller-1',
      title: 'Sony WH-1000XM5 Headphones',
      description: 'Mint condition noise cancelling headphones.',
      category_id: 'cat-1',
      condition: 'like_new',
      starting_price: 150,
      current_bid: 220,
      minimum_increment: 10,
      bid_count: 5,
      start_time: new Date(Date.now() - 60_000).toISOString(),
      end_time: new Date(Date.now() + 3_600_000).toISOString(),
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
        id: 'cat-1',
        name: 'Electronics',
        description: '',
        image_url: null,
        created_at: new Date().toISOString(),
      },
      images: [],
    };

    render(
      <MemoryRouter>
        <AuctionCard auction={sampleAuction} />
      </MemoryRouter>
    );

    expect(screen.getByText('Sony WH-1000XM5 Headphones')).toBeInTheDocument();
    expect(screen.getByText('$220.00')).toBeInTheDocument();
    expect(screen.getByText('5 bids')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /view auction/i })).toHaveAttribute('href', '/auctions/auc-123');
  });

  it('ConfirmDialog triggers confirm and cancel callbacks cleanly', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    render(
      <ConfirmDialog
        open={true}
        title="Confirm High Bid"
        description="Submit $500 bid?"
        confirmLabel="Confirm Bid"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );

    await user.click(screen.getByRole('button', { name: 'Confirm Bid' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('ProtectedRoute blocks unauthenticated users and non-admin users from admin routes', () => {
    mockAuthState.user = null;
    mockAuthState.isAdmin = false;

    const { unmount } = render(
      <MemoryRouter initialEntries={['/dashboard/admin']}>
        <Routes>
          <Route path="/login" element={<div>Login Page</div>} />
          <Route
            path="/dashboard/admin"
            element={
              <ProtectedRoute requireAdmin>
                <div>Admin Secret</div>
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText('Login Page')).toBeInTheDocument();
    unmount();

    mockAuthState.user = { id: 'buyer-1' };
    mockAuthState.isAdmin = false;

    const { unmount: unmountNonAdmin } = render(
      <MemoryRouter initialEntries={['/dashboard/admin']}>
        <Routes>
          <Route
            path="/dashboard/admin"
            element={
              <ProtectedRoute requireAdmin>
                <div>Admin Secret</div>
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.queryByText('Admin Secret')).not.toBeInTheDocument();
    expect(screen.getByText(/Administrator Access Required/i)).toBeInTheDocument();
    unmountNonAdmin();

    mockAuthState.isAdmin = true;

    render(
      <MemoryRouter initialEntries={['/dashboard/admin']}>
        <Routes>
          <Route
            path="/dashboard/admin"
            element={
              <ProtectedRoute requireAdmin>
                <div>Admin Secret</div>
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText('Admin Secret')).toBeInTheDocument();
  });
});
