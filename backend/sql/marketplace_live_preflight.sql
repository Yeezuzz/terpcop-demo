-- Read-only hosted inventory. Review every result before applying migrations.
SELECT table_schema, table_name
FROM information_schema.tables
WHERE (table_schema='public' AND table_name IN ('Users','Listings','DirectOffers','listing_photos','drops'))
   OR (table_schema='commerce' AND table_name IN ('listings','auctions','bids','purchases'))
ORDER BY table_schema, table_name;

SELECT table_schema, table_name, column_name, data_type, is_nullable
FROM information_schema.columns
WHERE (table_schema='public' AND table_name IN ('Users','Listings','DirectOffers','listing_photos'))
   OR (table_schema='commerce' AND table_name IN ('listings','auctions','bids','purchases'))
ORDER BY table_schema, table_name, ordinal_position;

SELECT n.nspname AS schema_name, c.relname AS table_name, con.conname,
       pg_get_constraintdef(con.oid) AS definition
FROM pg_constraint con
JOIN pg_class c ON c.oid=con.conrelid
JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE (n.nspname='public' AND c.relname IN ('Users','Listings','DirectOffers'))
   OR (n.nspname='commerce' AND c.relname IN ('listings','auctions','bids','purchases'))
ORDER BY n.nspname,c.relname,con.conname;

SELECT n.nspname AS schema_name, c.relname AS relation_name, c.relrowsecurity,
       c.relforcerowsecurity, pg_get_userbyid(c.relowner) AS owner
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE (n.nspname='public' AND c.relname IN ('Users','Listings','DirectOffers','listing_photos'))
   OR (n.nspname='commerce' AND c.relname IN ('listings','auctions','bids','purchases'))
ORDER BY n.nspname,c.relname;

SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE (schemaname='public' AND tablename IN ('Users','Listings','DirectOffers','listing_photos'))
   OR (schemaname='commerce' AND tablename IN ('listings','auctions','bids','purchases'))
   OR (schemaname='storage' AND tablename='objects')
ORDER BY schemaname,tablename,policyname;

SELECT rolname, rolcanlogin, rolsuper, rolcreatedb, rolcreaterole,
       rolbypassrls, rolinherit
FROM pg_roles WHERE rolname='marketplace_api';

SELECT id,name,public FROM storage.buckets WHERE id='listing-photos';

-- After confirming these relations/columns exist, review legacy identities:
-- SELECT id,username,email FROM public."Users" WHERE auth_user_id IS NULL ORDER BY id;
-- Never associate those rows automatically by email.
-- Review listing activity before deletion/archive changes:
-- SELECT l.id,l.status,
--   EXISTS(SELECT 1 FROM public."DirectOffers" o WHERE o.listing_id=l.id) AS has_offers,
--   EXISTS(SELECT 1 FROM commerce.bids b WHERE b.listing_id=l.commerce_listing_id) AS has_bids,
--   EXISTS(SELECT 1 FROM commerce.purchases p WHERE p.listing_id=l.commerce_listing_id) AS has_purchase
-- FROM public."Listings" l ORDER BY l.id;
