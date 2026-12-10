import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Filter, RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import { AuctionCard } from '../components/auctions/AuctionCard';
import { EmptyState } from '../components/common/EmptyState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { auctionService } from '../services/auctionService';
import type { AuctionCondition, AuctionWithDetails, Category } from '../types/database';
import { CONDITION_LABELS } from '../utils/formatters';

export function BrowseAuctions() {
  const [searchParams, setSearchParams] = useSearchParams();

  const [search, setSearch] = useState(searchParams.get('q') ?? '');
  const [categoryId, setCategoryId] = useState(searchParams.get('category') ?? '');
  const [condition, setCondition] = useState<AuctionCondition | ''>(
    (searchParams.get('condition') as AuctionCondition) ?? ''
  );
  const [minPrice, setMinPrice] = useState(searchParams.get('min') ?? '');
  const [maxPrice, setMaxPrice] = useState(searchParams.get('max') ?? '');
  const [statusFilter, setStatusFilter] = useState<'active' | 'scheduled' | 'ended' | 'all'>(
    (searchParams.get('status') as 'active' | 'scheduled' | 'ended' | 'all') ?? 'active'
  );
  const [sortBy, setSortBy] = useState<'newest' | 'highest_bid' | 'ending_soon'>(
    (searchParams.get('sort') as 'newest' | 'highest_bid' | 'ending_soon') ?? 'newest'
  );
  const [page, setPage] = useState(1);

  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<AuctionWithDetails[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void auctionService.getCategories().then(setCategories).catch(() => undefined);
  }, []);

  const fetchResults = useCallback(
    async (targetPage: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);

      try {
        const res = await auctionService.browseAuctions({
          search,
          categoryId: categoryId || undefined,
          condition: condition || undefined,
          minPrice: minPrice ? Number(minPrice) : undefined,
          maxPrice: maxPrice ? Number(maxPrice) : undefined,
          statusFilter,
          sortBy,
          page: targetPage,
          pageSize: 12,
        });

        setItems((prev) => (append ? [...prev, ...res.items] : res.items));
        setTotal(res.total);
        setHasMore(res.hasMore);
        setPage(targetPage);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load auctions.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [search, categoryId, condition, minPrice, maxPrice, statusFilter, sortBy]
  );

  useEffect(() => {
    void fetchResults(1, false);
  }, [fetchResults]);

  const applyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    const next = new URLSearchParams();
    if (search.trim()) next.set('q', search.trim());
    if (categoryId) next.set('category', categoryId);
    if (condition) next.set('condition', condition);
    if (minPrice) next.set('min', minPrice);
    if (maxPrice) next.set('max', maxPrice);
    if (statusFilter !== 'active') next.set('status', statusFilter);
    if (sortBy !== 'newest') next.set('sort', sortBy);
    setSearchParams(next);
  };

  const resetFilters = () => {
    setSearch('');
    setCategoryId('');
    setCondition('');
    setMinPrice('');
    setMaxPrice('');
    setStatusFilter('active');
    setSortBy('newest');
    setSearchParams(new URLSearchParams());
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Browse Auctions</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Showing verified, approved listings synced live with Supabase PostgreSQL.
          </p>
        </div>
        <p className="text-sm font-semibold text-[var(--text-secondary)]">
          {total} {total === 1 ? 'listing' : 'listings'} found
        </p>
      </div>

      {/* Filter Bar */}
      <search>
        <form
          onSubmit={applyFilters}
          className="mb-8 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 shadow-sm"
        >
          <div className="grid gap-4 md:grid-cols-12">
            <div className="md:col-span-4">
              <label htmlFor="browse-q" className="mb-1 block text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                Search Title
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
                <input
                  id="browse-q"
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search products..."
                  className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] py-2 pl-9 pr-3 text-sm"
                />
              </div>
            </div>

            <div className="md:col-span-3">
              <label htmlFor="browse-category" className="mb-1 block text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                Category
              </label>
              <select
                id="browse-category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-3 py-2 text-sm"
              >
                <option value="">All Categories</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label htmlFor="browse-condition" className="mb-1 block text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                Condition
              </label>
              <select
                id="browse-condition"
                value={condition}
                onChange={(e) => setCondition(e.target.value as AuctionCondition | '')}
                className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-3 py-2 text-sm"
              >
                <option value="">Any Condition</option>
                {Object.entries(CONDITION_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <label htmlFor="browse-sort" className="mb-1 block text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                Sort By
              </label>
              <div className="relative">
                <SlidersHorizontal className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
                <select
                  id="browse-sort"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'newest' | 'highest_bid' | 'ending_soon')}
                  className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] py-2 pl-9 pr-3 text-sm"
                >
                  <option value="newest">Newest Listed</option>
                  <option value="ending_soon">Ending Soon</option>
                  <option value="highest_bid">Highest Current Bid</option>
                </select>
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-end justify-between gap-4 border-t border-[var(--border-subtle)] pt-4">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label htmlFor="min-price" className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]">
                  Min Price ($)
                </label>
                <input
                  id="min-price"
                  type="number"
                  min="0"
                  step="1"
                  value={minPrice}
                  onChange={(e) => setMinPrice(e.target.value)}
                  placeholder="0"
                  className="w-28 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="max-price" className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]">
                  Max Price ($)
                </label>
                <input
                  id="max-price"
                  type="number"
                  min="0"
                  step="1"
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                  placeholder="Any"
                  className="w-28 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="status-filter" className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]">
                  Availability
                </label>
                <select
                  id="status-filter"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'active' | 'scheduled' | 'ended' | 'all')}
                  className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-3 py-2 text-sm"
                >
                  <option value="active">Live & Upcoming</option>
                  <option value="scheduled">Scheduled Only</option>
                  <option value="ended">Completed</option>
                  <option value="all">All Approved</option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--surface-elevated)]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-blue)] px-5 py-2 text-xs font-bold text-white transition hover:bg-[var(--brand-blue-hover)]"
              >
                <Filter className="h-3.5 w-3.5" aria-hidden="true" />
                Apply Filters
              </button>
            </div>
          </div>
        </form>
      </search>

      {error && (
        <div role="alert" className="mb-6 rounded-2xl border border-red-500/30 bg-[var(--status-danger-bg)] p-4 text-sm text-[var(--status-danger)]">
          {error}
        </div>
      )}

      {loading ? (
        <LoadingSpinner label="Searching auctions..." />
      ) : items.length === 0 ? (
        <EmptyState
          title="No matching auctions found"
          description="Try broadening your search terms, price ceiling, or category filter."
          action={
            <button
              type="button"
              onClick={resetFilters}
              className="rounded-xl bg-[var(--brand-blue)] px-5 py-2.5 text-sm font-bold text-white"
            >
              Clear All Filters
            </button>
          }
        />
      ) : (
        <>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {items.map((auction) => (
              <AuctionCard key={auction.id} auction={auction} />
            ))}
          </div>

          {hasMore && (
            <div className="mt-10 text-center">
              <button
                type="button"
                onClick={() => void fetchResults(page + 1, true)}
                disabled={loadingMore}
                className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-card)] px-6 py-3 text-sm font-bold text-[var(--text-primary)] shadow-sm transition hover:bg-[var(--surface-elevated)] disabled:opacity-60"
              >
                {loadingMore ? 'Loading More...' : 'Load More Auctions'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
