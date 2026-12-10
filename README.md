# BidBattle — Real-Time Online Auction System

BidBattle is a full-stack, security-first online auction marketplace built with **React, Vite, TypeScript, Tailwind CSS**, and **Supabase (PostgreSQL, Auth, Realtime, Storage, Row Level Security, and Edge Functions)**.

---

## Architecture & Database Relationships

### High-Level Architecture
- **Frontend (`src/`)**: React 19 + TypeScript + Vite SPA with React Router. Uses `@supabase/supabase-js` with ONLY the public `VITE_SUPABASE_ANON_KEY`. Never embeds or trusts service-role secrets.
- **Database & RLS (`supabase/migrations/`)**: PostgreSQL schema with Row Level Security enabled on every table (`profiles`, `categories`, `auctions`, `auction_images`, `bids`, `watchlist`, `notifications`, `reports`, `payments`), plus a column-restricted `public_profiles` view to prevent leaking user emails or phone numbers.
- **Atomic Bidding (`place_bid` RPC)**: Row-locked (`SELECT ... FOR UPDATE`) PostgreSQL transaction that validates authentication, suspension status, approval state, time window, seller self-bid exclusion, and minimum increment, applies **anti-sniping extensions** (+2 min in final 2 min), inserts an immutable bid, updates `current_bid`, and dispatches notifications (`bid_placed`, `outbid`, `auction_activity`).
- **Razorpay Checkout**: The winning buyer receives a server-created USD order. Razorpay payment signatures are verified by an Edge Function, authorized payments are captured server-side, and a signed webhook provides idempotent payment confirmation.
- **Supabase Realtime**: Live subscriptions on `auctions`, `bids`, `notifications`, and `payments` update bids and alerts across connected browsers and re-sync authoritative state upon reconnect.
- **Edge Functions (`supabase/functions/`)**:
  - `close-auctions`: Idempotent lifecycle automation calling `process_auction_lifecycle()` (`FOR UPDATE SKIP LOCKED`) or targeted `sync_auction_status(auctionId)`.
  - `razorpay-checkout`: Creates winner-only Razorpay orders and verifies/captures checkout payments.
  - `razorpay-webhook`: Verifies Razorpay webhook signatures and records captured payments.
  - `payment-status`: Retired legacy simulated-settlement endpoint; redeploy to disable it on existing projects.

### Entity Relationship Diagram
```
auth.users (1) ──< profiles (1)
                      │
          ┌───────────┼───────────────┬──────────────────┐
          ▼           ▼               ▼                  ▼
      auctions (N)   bids (N)    watchlist (N)    notifications (N)
        │    │        ▲               ▲                  ▲
        │    └────────┴───────────────┴──────────────────┘
        ├────< auction_images (N)
        ├────< reports (N)
        └────< payments (1, unique per auction)
categories (1) ──< auctions (N)
```

---

## Prerequisites
- **Node.js 20+** and **npm 10+**
- A free [Supabase](https://supabase.com) project (or Supabase local CLI)

---

## Quick Start Setup

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your Supabase Project URL and Anon Key:
```bash
cp .env.example .env
```
```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
```

### Enable Google Sign-In (Optional)
1. In Google Cloud Console, create an OAuth 2.0 Web application client.
2. In **Supabase Dashboard → Authentication → Providers → Google**, enable Google and add the client ID and client secret. Use the callback URL shown by Supabase as an authorized redirect URI in Google Cloud Console.
3. In **Supabase Dashboard → Authentication → URL Configuration**, add `http://localhost:5173/` and your dev tunnel URL (for example `https://<your-tunnel>.devtunnels.ms/`) to the allowed redirect URLs. The app sends Google OAuth back to the current site origin (`/`), where the session is parsed and routed to the correct dashboard.

### 3. Apply Database Migrations & Seed Data
In your **Supabase Dashboard → SQL Editor**, execute the migration files in strict order:
1. `supabase/migrations/001_initial_schema.sql`
2. `supabase/migrations/002_rls_policies.sql`
3. `supabase/migrations/003_functions_and_triggers.sql`
4. `supabase/migrations/004_storage_and_realtime.sql`
5. `supabase/migrations/005_cron_schedule.sql`
6. `supabase/migrations/fix_permissions_and_rls.sql` (table grants, active-admin policies, and Realtime repair)
7. `supabase/migrations/006_razorpay_checkout.sql` (payment columns, USD status, and server-only confirmation RPC)
8. `supabase/seed.sql` (populates the 8 marketplace categories; register users first and re-run `seed.sql` to attach demo auctions and bids)

### 4. Create an Administrator Account (Secure Role Assignment)
Ordinary users **cannot** promote themselves to `admin` via profile updates or client code. To designate an administrator, open `supabase/promote_admin.sql` in the Supabase SQL Editor, replace `admin@example.com` with the account's exact email, and run it as the project database owner. The script updates the trusted `auth.users.raw_app_meta_data` value and the profile role in one transaction; it uses the existing transaction-local internal-operation flag so the profile protection trigger can continue rejecting direct client changes. Then sign out and sign back in so your JWT refreshes `app_metadata.app_role = 'admin'`.

### 5. Configure Razorpay and Deploy Edge Functions
Create Razorpay API keys in **Test Mode** first. Auction prices are in USD, so your Razorpay account must support USD/international payments. Link the Supabase project, then add the keys as server secrets; never put the secret key in `.env` or browser code:
```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase secrets set RAZORPAY_KEY_ID=rzp_test_your_key_id RAZORPAY_KEY_SECRET=your_razorpay_key_secret RAZORPAY_WEBHOOK_SECRET=your_webhook_secret
supabase secrets set CRON_SECRET=your-strong-random-secret
```

In the Razorpay Dashboard, configure a webhook for `payment.authorized` and `payment.captured` pointing to:
`https://YOUR_PROJECT_REF.supabase.co/functions/v1/razorpay-webhook`
Use the same webhook secret as `RAZORPAY_WEBHOOK_SECRET`.

Deploy the Edge Functions:
Using the Supabase CLI:
```bash
supabase functions deploy close-auctions
supabase functions deploy razorpay-checkout
supabase functions deploy razorpay-webhook
supabase functions deploy payment-status
```
The webhook function has JWT verification disabled in `supabase/config.toml`; it verifies every request using the Razorpay signature. Configure a Supabase Cron schedule (or pg_cron in `005_cron_schedule.sql`) to invoke `close-auctions` every minute.

### 6. Run the Development Server
```bash
npm run dev
```

---

## Testing & Verification
Run TypeScript checks, unit/component/security tests, and production build:
```bash
npm run typecheck
npm test
npm run build
```

### Included Automated Test Coverage (`src/test/`)
- Validation rules (email format, password strength, image MIME/size limits, auction price/date integrity)
- Formatting & minimum bid increment / countdown calculations
- UI component tests (ConfirmDialog modal semantics, Login form validation, AuctionCard rendering, ProtectedRoute admin/auth blocking)
- SQL Migration & Security Audit tests verifying RLS enablement, immutable bids, `SELECT FOR UPDATE` locking in `place_bid`, absence of `service_role` keys in `src/`, and storage owner path enforcement.
