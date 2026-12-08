-- Read-only audit for the selected TerpCop DB project. Returns object and role
-- metadata only. This is an inventory, not a substitute for a live rehearsal.
WITH required(name) AS (
    VALUES ('public."Users"'), ('public."Listings"'), ('public."DirectOffers"'),
           ('private.public_profiles'), ('commerce.listings'), ('commerce.auctions'),
           ('commerce.bids'), ('commerce.purchases'), ('commerce.photo_batches')
)
SELECT name AS relation, to_regclass(name) IS NOT NULL AS present
FROM required
ORDER BY name;

WITH required(relation, column_name) AS (
    VALUES ('public."Users"', 'auth_user_id'),
           ('public."Listings"', 'commerce_listing_id'),
           ('commerce.listings', 'pickup_location'),
           ('commerce.listings', 'pickup_start'),
           ('commerce.listings', 'pickup_end'),
           ('commerce.purchases', 'pickup_location'),
           ('commerce.purchases', 'pickup_start'),
           ('commerce.purchases', 'pickup_end')
)
SELECT relation, column_name, EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid = to_regclass(relation) AND attname = column_name
      AND attnum > 0 AND NOT attisdropped
) AS present
FROM required
ORDER BY relation, column_name;

SELECT to_regprocedure('private.request_user_id()') IS NOT NULL AS request_user_helper,
       to_regprocedure('commerce.sync_catalog_status()') IS NOT NULL AS status_trigger_function,
       COALESCE(
           (SELECT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls
            FROM pg_roles WHERE rolname = 'marketplace_api'),
           false
       ) AS restricted_marketplace_login;
