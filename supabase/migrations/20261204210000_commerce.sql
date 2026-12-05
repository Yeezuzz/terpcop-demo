-- Scoped integration contract until Jason's shared catalog lands. Not exposed by PostgREST.
CREATE SCHEMA commerce;
REVOKE ALL ON SCHEMA commerce FROM PUBLIC;
CREATE TABLE commerce.listings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 seller_id uuid NOT NULL,
 classification text NOT NULL CHECK (classification IN ('paid','giveaway')),
 sale_mode text NOT NULL CHECK (sale_mode IN ('fixed','auction','claim')),
 price_cents bigint NOT NULL CHECK (price_cents BETWEEN 0 AND 2147483647),
 status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','acquired','closed')),
 CHECK ((classification='giveaway' AND sale_mode='claim' AND price_cents=0)
     OR (classification='paid' AND sale_mode IN ('fixed','auction') AND price_cents>0))
);
CREATE TABLE commerce.auctions (
 listing_id uuid PRIMARY KEY REFERENCES commerce.listings(id),
 deadline timestamptz NOT NULL,
 starting_price_cents bigint NOT NULL CHECK (starting_price_cents BETWEEN 1 AND 2147483647),
 current_bid_cents bigint CHECK (current_bid_cents BETWEEN starting_price_cents AND 2147483647),
 leader_id uuid,
 closed boolean NOT NULL DEFAULT false,
 CHECK ((current_bid_cents IS NULL) = (leader_id IS NULL))
);
CREATE TABLE commerce.bids (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 listing_id uuid NOT NULL REFERENCES commerce.auctions(listing_id),
 bidder_id uuid NOT NULL,
 amount_cents bigint NOT NULL CHECK (amount_cents BETWEEN 1 AND 2147483647),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX bids_caller ON commerce.bids(listing_id,bidder_id);
CREATE TABLE commerce.purchases (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 listing_id uuid NOT NULL UNIQUE REFERENCES commerce.listings(id),
 buyer_id uuid NOT NULL,
 amount_cents bigint NOT NULL CHECK (amount_cents BETWEEN 0 AND 2147483647),
 source text NOT NULL CHECK (source IN ('fixed','claim','auction')),
 payment_status text NOT NULL CHECK (payment_status IN ('pending','demo_paid','pay_at_pickup','not_required')),
 payment_label text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK ((source='claim' AND amount_cents=0 AND payment_status='not_required')
     OR (source IN ('fixed','auction') AND amount_cents>0 AND payment_status<>'not_required'))
);
-- Backend trusted DB role only; no browser direct access or client-side price writes.
ALTER TABLE commerce.listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE commerce.auctions ENABLE ROW LEVEL SECURITY;
ALTER TABLE commerce.bids ENABLE ROW LEVEL SECURITY;
ALTER TABLE commerce.purchases ENABLE ROW LEVEL SECURITY;
