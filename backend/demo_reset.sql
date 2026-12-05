-- LOCAL DEMO ONLY: replaces commerce records. Use a dedicated demo DB.
BEGIN;
DO $$
BEGIN
 IF NOT EXISTS (
   SELECT 1 FROM pg_catalog.pg_database
   WHERE datname = current_database()
     AND pg_catalog.shobj_description(oid, 'pg_database') IN ('terpcop:disposable', 'terpcop:local-demo')
 ) THEN
   RAISE EXCEPTION 'TerpCop reset refused: database is not marked disposable or local-demo';
 END IF;
END $$;
TRUNCATE commerce.bids, commerce.purchases, commerce.auctions, commerce.listings;
-- Replace seller UUID with a real local Supabase user's ID before running.
INSERT INTO commerce.listings(id,seller_id,classification,sale_mode,price_cents,status) VALUES
 ('00000000-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','paid','auction',1000,'published'),
 ('00000000-0000-0000-0000-000000000002','11111111-1111-1111-1111-111111111111','paid','fixed',2000,'published'),
 ('00000000-0000-0000-0000-000000000003','11111111-1111-1111-1111-111111111111','giveaway','claim',0,'published'),
 ('00000000-0000-0000-0000-000000000004','11111111-1111-1111-1111-111111111111','paid','auction',500,'published');
UPDATE commerce.listings SET
 pickup_location = 'Stamp Student Union, main entrance',
 pickup_start = transaction_timestamp() + interval '10 minutes',
 pickup_end = transaction_timestamp() + interval '1 hour';
INSERT INTO commerce.auctions(listing_id,deadline,starting_price_cents) VALUES
 ('00000000-0000-0000-0000-000000000001',clock_timestamp()+interval '3 minutes',1000),
 ('00000000-0000-0000-0000-000000000004',clock_timestamp()-interval '1 minute',500);
COMMIT;
