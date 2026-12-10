-- ============================================================================
-- BidBattle Online Auction System
-- Seed Data SQL (Categories + Optional Sample Marketplace Data)
-- ============================================================================

INSERT INTO public.categories (name, description, image_url)
VALUES
  ('Electronics', 'Laptops, cameras, audio gear, gaming consoles, and flagship devices.', 'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=900&q=80'),
  ('Fashion', 'Designer watches, sneakers, handbags, and curated vintage apparel.', 'https://images.unsplash.com/photo-1445205170230-053b83016050?auto=format&fit=crop&w=900&q=80'),
  ('Collectibles', 'Rare trading cards, comics, memorabilia, coins, and limited editions.', 'https://images.unsplash.com/photo-1513542789411-b6a5d4f31634?auto=format&fit=crop&w=900&q=80'),
  ('Art', 'Original paintings, sculptures, fine prints, and contemporary gallery works.', 'https://images.unsplash.com/photo-1579783902614-a3fb3927b6a5?auto=format&fit=crop&w=900&q=80'),
  ('Furniture', 'Mid-century modern pieces, handcrafted woodwork, and studio decor.', 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=900&q=80'),
  ('Vehicles', 'Classic motorcycles, collector cars, e-bikes, and automotive parts.', 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=900&q=80'),
  ('Sports', 'Signed memorabilia, pro cycling gear, golf sets, and outdoor equipment.', 'https://images.unsplash.com/photo-1461896836934-ffe607ba8211?auto=format&fit=crop&w=900&q=80'),
  ('Other', 'Unique instruments, rare books, studio equipment, and specialty finds.', 'https://images.unsplash.com/photo-1511379938547-c1f69419868d?auto=format&fit=crop&w=900&q=80')
ON CONFLICT (name) DO UPDATE
SET
  description = EXCLUDED.description,
  image_url = EXCLUDED.image_url;

-- ============================================================================
-- Optional Demo Marketplace Auctions & Profiles
-- NOTE: In Supabase Auth, create demo users first via Dashboard or Auth API,
-- then run the DO block below to populate realistic demo auctions & bids.
-- ============================================================================
DO $$
DECLARE
  v_seller_id UUID;
  v_buyer_id UUID;
  v_cat_electronics UUID;
  v_cat_fashion UUID;
  v_cat_collectibles UUID;
  v_cat_art UUID;
  v_cat_furniture UUID;
  v_cat_vehicles UUID;
  v_auction_1 UUID := gen_random_uuid();
  v_auction_2 UUID := gen_random_uuid();
  v_auction_3 UUID := gen_random_uuid();
  v_auction_4 UUID := gen_random_uuid();
  v_auction_5 UUID := gen_random_uuid();
  v_auction_6 UUID := gen_random_uuid();
BEGIN
  SELECT id INTO v_seller_id FROM public.profiles ORDER BY created_at ASC LIMIT 1;
  SELECT id INTO v_buyer_id FROM public.profiles WHERE id <> v_seller_id ORDER BY created_at ASC LIMIT 1;

  IF v_seller_id IS NULL THEN
    RAISE NOTICE 'Categories seeded. Register at least one user in Auth before seeding sample auctions.';
    RETURN;
  END IF;

  -- Do not insert duplicate sample auctions if auctions already exist
  IF EXISTS (SELECT 1 FROM public.auctions LIMIT 1) THEN
    RAISE NOTICE 'Auctions already present; skipping demo auction insertion.';
    RETURN;
  END IF;

  SELECT id INTO v_cat_electronics FROM public.categories WHERE name = 'Electronics';
  SELECT id INTO v_cat_fashion FROM public.categories WHERE name = 'Fashion';
  SELECT id INTO v_cat_collectibles FROM public.categories WHERE name = 'Collectibles';
  SELECT id INTO v_cat_art FROM public.categories WHERE name = 'Art';
  SELECT id INTO v_cat_furniture FROM public.categories WHERE name = 'Furniture';
  SELECT id INTO v_cat_vehicles FROM public.categories WHERE name = 'Vehicles';

  PERFORM set_config('app.internal_rpc', 'true', true);

  INSERT INTO public.auctions (
    id, seller_id, title, description, category_id, condition,
    starting_price, current_bid, minimum_increment, bid_count,
    start_time, end_time, status, approval_status, is_featured
  ) VALUES
  (
    v_auction_1, v_seller_id,
    'Leica M6 Classic 35mm Rangefinder Camera + 50mm Summicron',
    'Collector-grade Leica M6 mechanical 35mm film camera paired with a 50mm f/2 Summicron lens. Clean viewfinder, accurate shutter speeds, light seals replaced in 2025, original leather strap and presentation box included.',
    v_cat_electronics, 'vintage',
    1850.00, 2450.00, 50.00, 4,
    NOW() - INTERVAL '2 days', NOW() + INTERVAL '5 hours',
    'active', 'approved', true
  ),
  (
    v_auction_2, v_seller_id,
    'Omega Speedmaster Automatic Chronograph — Box & Papers',
    'Iconic stainless steel automatic chronograph in immaculate condition. Kept in a watch winder, complete with original warranty card, red leather box, and extra brushed steel links.',
    v_cat_fashion, 'like_new',
    2600.00, 3150.00, 100.00, 3,
    NOW() - INTERVAL '1 day', NOW() + INTERVAL '2 days',
    'active', 'approved', true
  ),
  (
    v_auction_3, v_seller_id,
    'First Edition Holo Charizard — PSA 8 Graded Collectible Card',
    'Authentic 1999 Base Set Holo Charizard professionally graded PSA 8 NM-MT. Encapsulated tamper-evident slab with crystal clear edges and vibrant holofoil.',
    v_cat_collectibles, 'vintage',
    950.00, 1275.00, 25.00, 5,
    NOW() - INTERVAL '3 days', NOW() + INTERVAL '90 minutes',
    'active', 'approved', true
  ),
  (
    v_auction_4, v_seller_id,
    'Original Abstract Canvas — "Cobalt Horizon" (36x48 in)',
    'Signed original acrylic and mixed-media painting on gallery-wrapped Belgian linen canvas. Includes signed certificate of authenticity and custom floating oak frame.',
    v_cat_art, 'new',
    450.00, 620.00, 20.00, 3,
    NOW() - INTERVAL '12 hours', NOW() + INTERVAL '3 days',
    'active', 'approved', false
  ),
  (
    v_auction_5, v_seller_id,
    'Herman Miller Eames Lounge Chair & Ottoman — Walnut/Black',
    'Authentic molded walnut plywood lounge chair and matching ottoman upholstered in supple black aniline leather. Minimal patina, spotless base hardware.',
    v_cat_furniture, 'good',
    3200.00, 0.00, 100.00, 0,
    NOW() - INTERVAL '4 hours', NOW() + INTERVAL '4 days',
    'active', 'approved', false
  ),
  (
    v_auction_6, v_seller_id,
    '1974 Cafe Racer Custom Scrambler Motorcycle — Restored',
    'Ground-up bespoke restoration with rebuilt twin engine, Motogadget digital cluster, brushed aluminum tank, and stainless exhaust. Clear title ready for transfer.',
    v_cat_vehicles, 'vintage',
    4800.00, 5400.00, 150.00, 2,
    NOW() - INTERVAL '2 days', NOW() + INTERVAL '6 days',
    'active', 'approved', true
  );

  INSERT INTO public.auction_images (auction_id, image_url, storage_path, display_order) VALUES
    (v_auction_1, 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=1000&q=80', 'seed/leica-1.jpg', 0),
    (v_auction_1, 'https://images.unsplash.com/photo-1502920917128-1aa500764cbd?auto=format&fit=crop&w=1000&q=80', 'seed/leica-2.jpg', 1),
    (v_auction_2, 'https://images.unsplash.com/photo-1523170335258-f5ed11844a49?auto=format&fit=crop&w=1000&q=80', 'seed/watch-1.jpg', 0),
    (v_auction_2, 'https://images.unsplash.com/photo-1547996160-81dfa63595aa?auto=format&fit=crop&w=1000&q=80', 'seed/watch-2.jpg', 1),
    (v_auction_3, 'https://images.unsplash.com/photo-1613771404784-3a5686aa2be3?auto=format&fit=crop&w=1000&q=80', 'seed/card-1.jpg', 0),
    (v_auction_4, 'https://images.unsplash.com/photo-1541961017774-22349e4a1262?auto=format&fit=crop&w=1000&q=80', 'seed/art-1.jpg', 0),
    (v_auction_5, 'https://images.unsplash.com/photo-1586023492125-27b2c045efd7?auto=format&fit=crop&w=1000&q=80', 'seed/chair-1.jpg', 0),
    (v_auction_6, 'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=1000&q=80', 'seed/moto-1.jpg', 0);

  IF v_buyer_id IS NOT NULL THEN
    INSERT INTO public.bids (auction_id, bidder_id, amount, created_at) VALUES
      (v_auction_1, v_buyer_id, 1850.00, NOW() - INTERVAL '40 hours'),
      (v_auction_1, v_buyer_id, 2100.00, NOW() - INTERVAL '25 hours'),
      (v_auction_1, v_buyer_id, 2300.00, NOW() - INTERVAL '12 hours'),
      (v_auction_1, v_buyer_id, 2450.00, NOW() - INTERVAL '3 hours'),
      (v_auction_2, v_buyer_id, 2600.00, NOW() - INTERVAL '20 hours'),
      (v_auction_2, v_buyer_id, 2900.00, NOW() - INTERVAL '10 hours'),
      (v_auction_2, v_buyer_id, 3150.00, NOW() - INTERVAL '2 hours'),
      (v_auction_3, v_buyer_id, 950.00, NOW() - INTERVAL '50 hours'),
      (v_auction_3, v_buyer_id, 1050.00, NOW() - INTERVAL '36 hours'),
      (v_auction_3, v_buyer_id, 1150.00, NOW() - INTERVAL '18 hours'),
      (v_auction_3, v_buyer_id, 1225.00, NOW() - INTERVAL '6 hours'),
      (v_auction_3, v_buyer_id, 1275.00, NOW() - INTERVAL '1 hour'),
      (v_auction_4, v_buyer_id, 450.00, NOW() - INTERVAL '9 hours'),
      (v_auction_4, v_buyer_id, 540.00, NOW() - INTERVAL '5 hours'),
      (v_auction_4, v_buyer_id, 620.00, NOW() - INTERVAL '1 hour'),
      (v_auction_6, v_buyer_id, 4800.00, NOW() - INTERVAL '30 hours'),
      (v_auction_6, v_buyer_id, 5400.00, NOW() - INTERVAL '4 hours');
  END IF;
END $$;
