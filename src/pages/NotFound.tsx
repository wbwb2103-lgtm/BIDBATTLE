import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';

export function NotFound() {
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-14rem)] max-w-xl flex-col items-center justify-center px-4 py-16 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--surface-elevated)] text-[var(--brand-blue)]">
        <Compass className="h-8 w-8" aria-hidden="true" />
      </div>
      <h1 className="mt-5 text-3xl font-extrabold">Page Not Found</h1>
      <p className="mt-2 text-sm text-[var(--text-secondary)]">
        The auction or page you requested could not be found.
      </p>
      <div className="mt-6 flex gap-3">
        <Link
          to="/"
          className="rounded-xl border border-[var(--border-strong)] px-5 py-2.5 text-sm font-semibold"
        >
          Back Home
        </Link>
        <Link
          to="/auctions"
          className="rounded-xl bg-[var(--brand-blue)] px-5 py-2.5 text-sm font-bold text-white"
        >
          Browse Auctions
        </Link>
      </div>
    </div>
  );
}
