import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  Clock,
  Gavel,
  Layers,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { AuctionCard } from '../components/auctions/AuctionCard';
import { EmptyState } from '../components/common/EmptyState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { auctionService } from '../services/auctionService';
import { bidService } from '../services/bidService';
import type { AuctionWithDetails, Category, LeaderboardEntry, PlatformStats } from '../types/database';

export function Home() {
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [featured, setFeatured] = useState<AuctionWithDetails[]>([]);
  const [endingSoon, setEndingSoon] = useState<AuctionWithDetails[]>([]);
  const [recentlyAdded, setRecentlyAdded] = useState<AuctionWithDetails[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [stats, setStats] = useState<PlatformStats>({
    active_auctions: 0,
    total_bids: 0,
    completed_auctions: 0,
    registered_users: 0,
  });
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);

  useEffect(() => {
    let active = true;
    const loadHomeData = async () => {
      setLoading(true);
      setError(null);
      try {
        const [sections, cats, platformStats, topBidders] = await Promise.all([
          auctionService.getLandingSections(),
          auctionService.getCategories(),
          auctionService.getPlatformStats(),
          bidService.getTopBiddersLeaderboard(5),
        ]);

        if (!active) return;
        setFeatured(sections.featured);
        setEndingSoon(sections.endingSoon);
        setRecentlyAdded(sections.recentlyAdded);
        setCategories(cats);
        setStats(platformStats);
        setLeaderboard(topBidders);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load marketplace data.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadHomeData();
    return () => {
      active = false;
    };
  }, []);

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchTerm.trim();
    navigate(trimmed ? `/auctions?q=${encodeURIComponent(trimmed)}` : '/auctions');
  };

  return (
    <div>
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-[#05070b] text-white">
        <div className="pointer-events-none absolute inset-0 opacity-50">
          <div className="absolute -left-24 -top-24 h-96 w-96 rounded-full bg-sky-700/60 blur-3xl" />
          <div className="absolute -bottom-32 right-[12%] h-[30rem] w-[30rem] rounded-full bg-blue-500/30 blur-[100px]" />
          <div className="absolute right-0 top-0 h-80 w-80 rounded-full bg-cyan-400/15 blur-[90px]" />
        </div>

        <div className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-sky-300/20 bg-sky-300/[0.08] px-3.5 py-1.5 text-xs font-semibold text-sky-200 backdrop-blur-sm">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Atomic PostgreSQL Bidding · Real-Time Sync · Anti-Sniping Protection
              </div>

              <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl">
                Compete Live.{' '}
                <span className="bg-gradient-to-r from-sky-300 via-cyan-200 to-blue-400 bg-clip-text text-transparent">
                  Win Extraordinary
                </span>{' '}
                Finds.
              </h1>

              <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
                BidBattle brings verified sellers and competitive buyers together in a transparent, real-time marketplace. Every bid is transaction-locked on the server so no valid offer is ever lost.
              </p>

              <search className="mt-8">
                <form onSubmit={handleHeroSearch} className="flex flex-col gap-3 sm:flex-row">
                  <label htmlFor="hero-search" className="visually-hidden">
                    Search live auctions
                  </label>
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-4 top-3.5 h-5 w-5 text-slate-400" aria-hidden="true" />
                    <input
                      id="hero-search"
                      type="search"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Search Leica cameras, Omega watches, sneakers, art..."
                      className="w-full rounded-xl border border-white/15 bg-white/10 py-3 pl-12 pr-4 text-white placeholder-slate-400 backdrop-blur-md focus:border-blue-400 focus:bg-white/15"
                    />
                  </div>
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-bold text-white shadow-lg transition hover:bg-blue-500"
                  >
                    Search
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </form>
              </search>

              <div className="mt-6 flex flex-wrap items-center gap-4">
                <Link
                  to="/auctions"
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-6 py-3 text-sm font-bold text-slate-950 shadow-lg transition hover:bg-amber-400"
                >
                  <Gavel className="h-4 w-4" aria-hidden="true" />
                  Explore Auctions
                </Link>
                <Link
                  to="/sell"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-6 py-3 text-sm font-semibold text-white transition hover:bg-white/15"
                >
                  Start Selling
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="rounded-3xl border border-white/15 bg-white/5 p-6 backdrop-blur-md">
                <div className="flex items-center justify-between border-b border-white/10 pb-4">
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
                    Live Marketplace Pulse
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                    Realtime Connected
                  </span>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-4">
                  <div className="rounded-2xl bg-white/5 p-4">
                    <p className="text-xs text-slate-400">Active Auctions</p>
                    <p className="tabular-nums mt-1 text-2xl font-extrabold text-white">
                      {stats.active_auctions}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white/5 p-4">
                    <p className="text-xs text-slate-400">Verified Bids</p>
                    <p className="tabular-nums mt-1 text-2xl font-extrabold text-amber-400">
                      {stats.total_bids}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white/5 p-4">
                    <p className="text-xs text-slate-400">Auctions Closed</p>
                    <p className="tabular-nums mt-1 text-2xl font-extrabold text-blue-400">
                      {stats.completed_auctions}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white/5 p-4">
                    <p className="text-xs text-slate-400">Registered Traders</p>
                    <p className="tabular-nums mt-1 text-2xl font-extrabold text-emerald-400">
                      {stats.registered_users}
                    </p>
                  </div>
                </div>

                <div className="mt-5 rounded-2xl border border-white/10 bg-slate-900/60 p-4 text-xs text-slate-300">
                  <div className="flex items-center gap-2 font-semibold text-white">
                    <Zap className="h-4 w-4 text-amber-400" aria-hidden="true" />
                    Zero-Race Bidding Engine
                  </div>
                  <p className="mt-1 leading-relaxed text-slate-400">
                    Row-level locking prevents simultaneous bids from overwriting the winning offer, with instant anti-sniping extensions in the final 2 minutes.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {error && (
        <div className="mx-auto mt-8 max-w-7xl px-4 sm:px-6 lg:px-8">
          <div role="alert" className="rounded-2xl border border-red-500/30 bg-[var(--status-danger-bg)] p-4 text-sm text-[var(--status-danger)]">
            {error}
          </div>
        </div>
      )}

      {/* Featured Auctions */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--brand-blue)]">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Curated Highlights
            </span>
            <h2 className="mt-1 text-2xl font-extrabold sm:text-3xl">Featured Auctions</h2>
          </div>
          <Link
            to="/auctions"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--brand-blue)] hover:underline"
          >
            View all auctions <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        {loading ? (
          <LoadingSpinner label="Fetching live auctions from Supabase..." />
        ) : featured.length === 0 ? (
          <EmptyState
            title="No approved live auctions yet"
            description="Create a listing or run the database seed script in Supabase to see live featured auctions here."
            action={
              <Link
                to="/sell"
                className="rounded-xl bg-[var(--brand-blue)] px-5 py-2.5 text-sm font-bold text-white"
              >
                Create First Listing
              </Link>
            }
          />
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {featured.map((item) => (
              <AuctionCard key={item.id} auction={item} />
            ))}
          </div>
        )}
      </section>

      {/* Ending Soon */}
      <section className="border-y border-[var(--border-subtle)] bg-[var(--surface-card)] py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--brand-gold)]">
                <Clock className="h-4 w-4" aria-hidden="true" />
                Final Call
              </span>
              <h2 className="mt-1 text-2xl font-extrabold sm:text-3xl">Ending Soon</h2>
            </div>
            <Link
              to="/auctions?sort=ending_soon"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--brand-blue)] hover:underline"
            >
              See all closing soon <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          {!loading && endingSoon.length === 0 ? (
            <EmptyState
              title="No active auctions closing right now"
              description="Check back soon or browse scheduled auctions."
            />
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {endingSoon.map((item) => (
                <AuctionCard key={item.id} auction={item} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Popular Categories */}
      <section id="categories" className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="mb-8">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--brand-blue)]">
            <Layers className="h-4 w-4" aria-hidden="true" />
            Explore by Specialty
          </span>
          <h2 className="mt-1 text-2xl font-extrabold sm:text-3xl">Popular Categories</h2>
        </div>

        {categories.length === 0 ? (
          <EmptyState
            title="Categories awaiting seed"
            description="Run supabase/seed.sql in your Supabase SQL editor to populate marketplace categories."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {categories.map((cat) => (
              <Link
                key={cat.id}
                to={`/auctions?category=${cat.id}`}
                className="group relative overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-[var(--brand-blue)]/50 hover:shadow-md"
              >
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-base font-bold text-[var(--text-primary)] group-hover:text-[var(--brand-blue)]">
                    {cat.name}
                  </h3>
                  <ArrowRight className="h-4 w-4 text-[var(--text-muted)] transition group-hover:translate-x-0.5 group-hover:text-[var(--brand-blue)]" aria-hidden="true" />
                </div>
                <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {cat.description}
                </p>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Recently Added */}
      {recentlyAdded.length > 0 && (
        <section className="border-t border-[var(--border-subtle)] bg-[var(--surface-card)] py-14">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  <TrendingUp className="h-4 w-4" aria-hidden="true" />
                  Fresh Arrivals
                </span>
                <h2 className="mt-1 text-2xl font-extrabold sm:text-3xl">Recently Added</h2>
              </div>
              <Link
                to="/auctions?sort=newest"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--brand-blue)] hover:underline"
              >
                Browse newest <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {recentlyAdded.map((item) => (
                <AuctionCard key={item.id} auction={item} />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* How It Works */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="text-center">
          <span className="text-xs font-bold uppercase tracking-wider text-[var(--brand-blue)]">
            Simple & Verifiable
          </span>
          <h2 className="mt-1 text-2xl font-extrabold sm:text-3xl">How BidBattle Works</h2>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {[
            {
              step: '01',
              title: 'List & Verify',
              desc: 'Sellers upload product photos to secure storage with smart starting-price guidance. Administrators verify every listing before it goes live.',
              icon: <ShieldCheck className="h-6 w-6 text-blue-500" aria-hidden="true" />,
            },
            {
              step: '02',
              title: 'Compete in Real Time',
              desc: 'Buyers bid atomically via row-locked PostgreSQL transactions. Live WebSockets update highest bids, history, and outbid alerts instantly.',
              icon: <Gavel className="h-6 w-6 text-amber-500" aria-hidden="true" />,
            },
            {
              step: '03',
              title: 'Automated Winner & Settlement',
              desc: 'When the countdown ends, server-side automation crowns the highest valid bidder, notifies all parties, and opens simulated settlement tracking.',
              icon: <Award className="h-6 w-6 text-emerald-500" aria-hidden="true" />,
            },
          ].map((item) => (
            <div
              key={item.step}
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="rounded-xl bg-[var(--surface-elevated)] p-3">{item.icon}</span>
                <span className="text-3xl font-black text-[var(--border-strong)]">{item.step}</span>
              </div>
              <h3 className="mt-4 text-lg font-bold">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Statistics, Leaderboard & Testimonials */}
      <section className="border-t border-[var(--border-subtle)] bg-[#111827] py-16 text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <h2 className="text-2xl font-extrabold sm:text-3xl">Trusted by Collectors & Campus Traders</h2>
              <p className="mt-2 text-sm text-slate-400">
                Real-time transparency paired with server-enforced Row Level Security.
              </p>

              <div className="mt-8 grid gap-5 sm:grid-cols-2">
                {[
                  {
                    quote: 'The live bid feed updated the exact millisecond another bidder countered, and anti-sniping gave me a fair shot to win.',
                    author: 'Maya R., Vintage Camera Collector',
                  },
                  {
                    quote: 'Listing my studio gear took under two minutes, and the AI-assisted starting price suggestion hit the sweet spot.',
                    author: 'Daniel K., Verified Seller',
                  },
                ].map((t) => (
                  <blockquote
                    key={t.author}
                    className="rounded-2xl border border-white/10 bg-white/5 p-5 text-sm leading-relaxed text-slate-300"
                  >
                    “{t.quote}”
                    <footer className="mt-3 text-xs font-bold text-amber-400">{t.author}</footer>
                  </blockquote>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/5 p-6 lg:col-span-5">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-lg font-bold">
                  <Trophy className="h-5 w-5 text-amber-400" aria-hidden="true" />
                  Top Bidders
                </h3>
                <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                  <Users className="h-3.5 w-3.5" aria-hidden="true" /> Live Rank
                </span>
              </div>

              {leaderboard.length === 0 ? (
                <p className="mt-4 text-sm text-slate-400">
                  Place bids on active auctions to claim a spot on the leaderboard.
                </p>
              ) : (
                <ul className="mt-4 space-y-2.5">
                  {leaderboard.map((entry) => (
                    <li
                      key={`${entry.rank}-${entry.display_name}`}
                      className="flex items-center justify-between rounded-xl bg-white/5 px-3.5 py-2 text-sm"
                    >
                      <span className="font-semibold">
                        <span className="mr-2 text-amber-400">#{entry.rank}</span>
                        {entry.display_name}
                      </span>
                      <span className="text-xs text-slate-300">
                        {entry.auctions_won} won · {entry.total_bids} bids
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
