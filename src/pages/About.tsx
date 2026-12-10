import { Link } from 'react-router-dom';
import { Clock, Database, Lock, ShieldCheck, Zap } from 'lucide-react';

export function About() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="max-w-3xl">
        <span className="text-xs font-bold uppercase tracking-wider text-[var(--brand-blue)]">
          About BidBattle
        </span>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">
          Built for Fair, Atomic, Real-Time Auctions
        </h1>
        <p className="mt-4 text-base leading-relaxed text-[var(--text-secondary)]">
          BidBattle was architected to solve the classic problems of online auctions: race conditions during simultaneous bids, last-second sniping, unmoderated spam listings, and untrusted client-side price checks.
        </p>
      </div>

      <div id="security" className="mt-12 grid gap-6 md:grid-cols-2">
        {[
          {
            icon: <Database className="h-6 w-6 text-blue-500" aria-hidden="true" />,
            title: 'PostgreSQL Row-Locked Bidding',
            desc: 'Every bid executes inside the place_bid RPC using SELECT ... FOR UPDATE on the target auction row, ensuring concurrent offers serialize cleanly.',
          },
          {
            icon: <Lock className="h-6 w-6 text-emerald-500" aria-hidden="true" />,
            title: 'Zero-Trust Row Level Security',
            desc: 'All 9 PostgreSQL tables enforce RLS policies. Bids are immutable, admin actions require server-controlled app_metadata claims, and private user fields stay isolated.',
          },
          {
            icon: <Clock className="h-6 w-6 text-amber-500" aria-hidden="true" />,
            title: 'Anti-Sniping Time Extensions',
            desc: 'Valid bids placed in the final 2 minutes automatically extend the auction deadline by 2 minutes (up to 10 extensions) so every bidder can respond.',
          },
          {
            icon: <Zap className="h-6 w-6 text-purple-500" aria-hidden="true" />,
            title: 'Automated Edge Function Closure',
            desc: 'Idempotent server-side lifecycle jobs activate scheduled listings, finalize expired auctions with SKIP LOCKED, crown winners, and send notifications.',
          },
        ].map((item) => (
          <div
            key={item.title}
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-sm"
          >
            <div className="mb-3 inline-flex rounded-xl bg-[var(--surface-elevated)] p-3">
              {item.icon}
            </div>
            <h2 className="text-lg font-bold">{item.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">{item.desc}</p>
          </div>
        ))}
      </div>

      <div className="mt-12 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[#111827] p-8 text-white">
        <div className="flex items-center gap-3">
          <ShieldCheck className="h-8 w-8 text-amber-400" aria-hidden="true" />
          <div>
            <h2 className="text-lg font-bold">Ready to join the next live battle?</h2>
            <p className="text-sm text-slate-300">Explore active listings or publish your first item for admin review.</p>
          </div>
        </div>
        <Link
          to="/auctions"
          className="rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-amber-400"
        >
          Browse Auctions
        </Link>
      </div>
    </div>
  );
}
