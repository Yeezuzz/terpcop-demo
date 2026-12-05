-- Read-only checks to run against the hosted STAGING database before
-- marketplace_cloud_setup.sql. Each result set should be reviewed before DDL.

-- Required DirectOffers values, including the existing legacy NULL status.
SELECT id, listing_id, buyer_id, offered_price, status
FROM public."DirectOffers"
WHERE listing_id IS NULL
   OR buyer_id IS NULL
   OR offered_price IS NULL
   OR offered_price <= 0
   OR status IS NULL
ORDER BY id;

-- Values made mandatory for marketplace listing creation.
SELECT id, seller_id, title, category, condition, status
FROM public."Listings"
WHERE condition IS NULL
ORDER BY id;

-- Existing active-offer duplicates that would prevent the partial unique index.
SELECT buyer_id, listing_id, COUNT(*) AS active_offer_count,
       array_agg(id ORDER BY id) AS offer_ids
FROM public."DirectOffers"
WHERE status IN ('Pending', 'Accepted')
GROUP BY buyer_id, listing_id
HAVING COUNT(*) > 1
ORDER BY listing_id, buyer_id;

-- More than one accepted offer for the same listing.
SELECT listing_id, COUNT(*) AS accepted_offer_count,
       array_agg(id ORDER BY id) AS offer_ids
FROM public."DirectOffers"
WHERE status = 'Accepted'
GROUP BY listing_id
HAVING COUNT(*) > 1
ORDER BY listing_id;

-- Existing NULL listing statuses are explicitly backfilled to Available by
-- the setup script after the operator reviews this result.
SELECT id, seller_id, title, status
FROM public."Listings"
WHERE status IS NULL
ORDER BY id;

-- Report constraints and indexes relevant to the setup for audit/review.
SELECT table_name, constraint_name, constraint_type
FROM information_schema.table_constraints
WHERE table_schema = 'public'
  AND table_name IN ('Users', 'Listings', 'DirectOffers')
ORDER BY table_name, constraint_type, constraint_name;
