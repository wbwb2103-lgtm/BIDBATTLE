import { Link } from 'react-router-dom';
import { Gavel, Lock, ShieldCheck, Zap } from 'lucide-react';

export function Footer() {
  return (
    <footer className="border-t border-white/[0.07] bg-[#05070b] text-slate-300">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="md:col-span-1">
            <Link to="/" className="flex items-center gap-2.5 text-lg font-extrabold text-white">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-amber-400">
                <Gavel className="h-5 w-5" aria-hidden="true" />
              </span>
              <span>
                Bid<span className="text-blue-400">Battle</span>
              </span>
            </Link>
            <p className="mt-3 text-sm leading-relaxed text-slate-400">
              Real-time, security-first online auction marketplace powered by atomic PostgreSQL bidding and instant Realtime updates.
            </p>
            <div className="mt-4 flex items-center gap-3 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1">
                <Lock className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" /> RLS Secured
              </span>
              <span className="inline-flex items-center gap-1">
                <Zap className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" /> Realtime Sync
              </span>
            </div>
          </div>

          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-white">Marketplace</h3>
            <ul className="mt-3 space-y-2 text-sm">
              <li>
                <Link to="/auctions" className="transition hover:text-white">
                  Browse Live Auctions
                </Link>
              </li>
              <li>
                <Link to="/auctions?sort=ending_soon" className="transition hover:text-white">
                  Ending Soon
                </Link>
              </li>
              <li>
                <Link to="/sell" className="transition hover:text-white">
                  List a Product
                </Link>
              </li>
              <li>
                <Link to="/about" className="transition hover:text-white">
                  How BidBattle Works
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-white">Accounts</h3>
            <ul className="mt-3 space-y-2 text-sm">
              <li>
                <Link to="/dashboard/buyer" className="transition hover:text-white">
                  Buyer Dashboard
                </Link>
              </li>
              <li>
                <Link to="/dashboard/seller" className="transition hover:text-white">
                  Seller Dashboard
                </Link>
              </li>
              <li>
                <Link to="/notifications" className="transition hover:text-white">
                  Notifications Center
                </Link>
              </li>
              <li>
                <Link to="/profile" className="transition hover:text-white">
                  Profile & Theme Settings
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-white">Trust & Support</h3>
            <ul className="mt-3 space-y-2 text-sm">
              <li>
                <Link to="/contact" className="transition hover:text-white">
                  Contact Support
                </Link>
              </li>
              <li>
                <Link to="/about#security" className="transition hover:text-white">
                  Anti-Sniping & Fair Bidding
                </Link>
              </li>
              <li className="flex items-center gap-1.5 pt-2 text-xs text-slate-400">
                <ShieldCheck className="h-4 w-4 text-amber-400" aria-hidden="true" />
                Atomic server-side bid verification
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-slate-800 pt-6 text-xs text-slate-400 sm:flex-row">
          <p>&copy; {new Date().getFullYear()} BidBattle Online Auction System. Built for Hackathon Demo.</p>
          <p>Razorpay checkout with server-verified payment status. Auction prices are in USD.</p>
        </div>
      </div>
    </footer>
  );
}
