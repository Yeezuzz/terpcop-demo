-- Read-only schema and role audit for the live TerpCop API.
-- Run in the hosted Supabase SQL editor before applying setup SQL.

BEGIN TRANSACTION READ ONLY;

-- Required tables/views. A missing relation appears as present=false.
WITH expected(schema_name, relation_name) AS (
    VALUES
        ('public', 'Users'),
        ('public', 'Listings'),
        ('public', 'DirectOffers'),
        ('public', 'drops'),
        ('public', 'listing_photos'),
        ('commerce', 'listings'),
        ('commerce', 'auctions'),
        ('commerce', 'bids'),
        ('commerce', 'purchases'),
        ('private', 'public_profiles'),
        ('private', 'marketplace_profiles'),
        ('storage', 'buckets'),
        ('storage', 'objects')
)
SELECT
    expected.schema_name,
    expected.relation_name,
    to_regclass(
        format('%I.%I', expected.schema_name, expected.relation_name)
    ) IS NOT NULL AS present
FROM expected
ORDER BY expected.schema_name, expected.relation_name;

-- Required columns. Each absent column appears with present=false.
WITH expected(schema_name, relation_name, column_name) AS (
    VALUES
        ('public', 'Users', 'id'),
        ('public', 'Users', 'username'),
        ('public', 'Users', 'email'),
        ('public', 'Users', 'auth_user_id'),
        ('public', 'Users', 'deactivated_at'),
        ('public', 'Users', 'created_at'),
        ('public', 'Listings', 'id'),
        ('public', 'Listings', 'seller_id'),
        ('public', 'Listings', 'title'),
        ('public', 'Listings', 'description'),
        ('public', 'Listings', 'category'),
        ('public', 'Listings', 'size'),
        ('public', 'Listings', 'condition'),
        ('public', 'Listings', 'drop_id'),
        ('public', 'Listings', 'selling_type'),
        ('public', 'Listings', 'asking_price'),
        ('public', 'Listings', 'status'),
        ('public', 'Listings', 'created_at'),
        ('public', 'Listings', 'commerce_listing_id'),
        ('public', 'DirectOffers', 'id'),
        ('public', 'DirectOffers', 'listing_id'),
        ('public', 'DirectOffers', 'buyer_id'),
        ('public', 'DirectOffers', 'offered_price'),
        ('public', 'DirectOffers', 'status'),
        ('public', 'drops', 'id'),
        ('public', 'drops', 'name'),
        ('public', 'drops', 'event_date'),
        ('public', 'drops', 'source_url'),
        ('public', 'drops', 'status'),
        ('public', 'drops', 'hero_image'),
        ('public', 'drops', 'details'),
        ('public', 'drops', 'is_placeholder'),
        ('public', 'listing_photos', 'listing_id'),
        ('public', 'listing_photos', 'storage_path'),
        ('public', 'listing_photos', 'position'),
        ('commerce', 'listings', 'id'),
        ('commerce', 'listings', 'seller_id'),
        ('commerce', 'listings', 'classification'),
        ('commerce', 'listings', 'sale_mode'),
        ('commerce', 'listings', 'price_cents'),
        ('commerce', 'listings', 'status'),
        ('commerce', 'listings', 'pickup_location'),
        ('commerce', 'listings', 'pickup_start'),
        ('commerce', 'listings', 'pickup_end'),
        ('commerce', 'auctions', 'listing_id'),
        ('commerce', 'auctions', 'deadline'),
        ('commerce', 'auctions', 'starting_price_cents'),
        ('commerce', 'auctions', 'current_bid_cents'),
        ('commerce', 'auctions', 'leader_id'),
        ('commerce', 'auctions', 'closed'),
        ('commerce', 'bids', 'id'),
        ('commerce', 'bids', 'listing_id'),
        ('commerce', 'bids', 'bidder_id'),
        ('commerce', 'bids', 'amount_cents'),
        ('commerce', 'bids', 'created_at'),
        ('commerce', 'purchases', 'id'),
        ('commerce', 'purchases', 'listing_id'),
        ('commerce', 'purchases', 'buyer_id'),
        ('commerce', 'purchases', 'seller_id'),
        ('commerce', 'purchases', 'amount_cents'),
        ('commerce', 'purchases', 'source'),
        ('commerce', 'purchases', 'payment_status'),
        ('commerce', 'purchases', 'payment_label'),
        ('commerce', 'purchases', 'pickup_location'),
        ('commerce', 'purchases', 'pickup_start'),
        ('commerce', 'purchases', 'pickup_end'),
        ('private', 'public_profiles', 'id'),
        ('private', 'public_profiles', 'username'),
        ('private', 'public_profiles', 'created_at'),
        ('private', 'marketplace_profiles', 'id'),
        ('private', 'marketplace_profiles', 'auth_user_id'),
        ('private', 'marketplace_profiles', 'username'),
        ('private', 'marketplace_profiles', 'created_at')
)
SELECT
    expected.schema_name,
    expected.relation_name,
    expected.column_name,
    column_info.column_name IS NOT NULL AS present
FROM expected
LEFT JOIN information_schema.columns AS column_info
    ON column_info.table_schema = expected.schema_name
   AND column_info.table_name = expected.relation_name
   AND column_info.column_name = expected.column_name
ORDER BY expected.schema_name, expected.relation_name, expected.column_name;

-- The backend must connect as marketplace_api; it must not inherit service_role.
SELECT
    rolname,
    rolcanlogin,
    rolsuper,
    rolbypassrls,
    rolinherit
FROM pg_roles
WHERE rolname IN ('marketplace_api', 'service_role');

SELECT
    to_regprocedure('private.request_user_id()') IS NOT NULL
        AS request_user_id_function_present,
    CASE
        WHEN role_info.oid IS NULL OR function_info.oid IS NULL THEN NULL
        ELSE has_function_privilege(role_info.oid, function_info.oid, 'EXECUTE')
    END AS marketplace_api_can_read_request_user_id
FROM (SELECT oid FROM pg_roles WHERE rolname = 'marketplace_api') AS role_info
FULL JOIN (SELECT to_regprocedure('private.request_user_id()')::oid AS oid)
    AS function_info ON true;

SELECT EXISTS (
    SELECT 1
    FROM pg_auth_members AS membership
    JOIN pg_roles AS member_role ON member_role.oid = membership.member
    JOIN pg_roles AS granted_role ON granted_role.oid = membership.roleid
    WHERE member_role.rolname = 'marketplace_api'
      AND granted_role.rolname = 'service_role'
) AS marketplace_api_is_member_of_service_role;

WITH expected(schema_name) AS (
    VALUES ('public'), ('private'), ('commerce')
), role_candidates AS (
    SELECT oid FROM pg_roles WHERE rolname = 'marketplace_api'
    UNION ALL
    SELECT NULL::oid WHERE NOT EXISTS (
        SELECT 1 FROM pg_roles WHERE rolname = 'marketplace_api'
    )
)
SELECT
    expected.schema_name,
    CASE
        WHEN role_info.oid IS NULL OR namespace.oid IS NULL THEN NULL
        ELSE has_schema_privilege(role_info.oid, namespace.oid, 'USAGE')
    END AS usage_granted
FROM expected
CROSS JOIN role_candidates AS role_info
LEFT JOIN pg_namespace AS namespace
    ON namespace.nspname = expected.schema_name
ORDER BY expected.schema_name;

-- Check table-level permissions used by the catalog and commerce queries.
WITH expected(schema_name, relation_name, privilege_type) AS (
    VALUES
        ('public', 'Users', 'SELECT'),
        ('public', 'Listings', 'SELECT'),
        ('public', 'Listings', 'DELETE'),
        ('public', 'DirectOffers', 'SELECT'),
        ('public', 'DirectOffers', 'DELETE'),
        ('public', 'drops', 'SELECT'),
        ('public', 'listing_photos', 'SELECT'),
        ('public', 'listing_photos', 'INSERT'),
        ('public', 'listing_photos', 'DELETE'),
        ('private', 'public_profiles', 'SELECT'),
        ('private', 'marketplace_profiles', 'SELECT'),
        ('commerce', 'listings', 'SELECT'),
        ('commerce', 'listings', 'INSERT'),
        ('commerce', 'auctions', 'SELECT'),
        ('commerce', 'bids', 'SELECT'),
        ('commerce', 'purchases', 'SELECT')
), role_candidates AS (
    SELECT oid FROM pg_roles WHERE rolname = 'marketplace_api'
    UNION ALL
    SELECT NULL::oid WHERE NOT EXISTS (
        SELECT 1 FROM pg_roles WHERE rolname = 'marketplace_api'
    )
)
SELECT
    expected.schema_name,
    expected.relation_name,
    expected.privilege_type,
    CASE
        WHEN role_info.oid IS NULL OR relation_info.oid IS NULL THEN NULL
        ELSE has_table_privilege(
            role_info.oid, relation_info.oid, expected.privilege_type
        )
    END AS granted
FROM expected
CROSS JOIN role_candidates AS role_info
LEFT JOIN pg_class AS relation_info
    ON relation_info.oid = to_regclass(
        format('%I.%I', expected.schema_name, expected.relation_name)
    )
ORDER BY expected.schema_name, expected.relation_name, expected.privilege_type;

-- The public catalog tables intentionally use column-level write grants.
WITH expected(schema_name, relation_name, column_name, privilege_type) AS (
    VALUES
        ('public', 'Users', 'username', 'INSERT'),
        ('public', 'Users', 'email', 'INSERT'),
        ('public', 'Users', 'auth_user_id', 'INSERT'),
        ('public', 'Users', 'username', 'UPDATE'),
        ('public', 'Users', 'deactivated_at', 'UPDATE'),
        ('public', 'Listings', 'seller_id', 'INSERT'),
        ('public', 'Listings', 'title', 'INSERT'),
        ('public', 'Listings', 'description', 'INSERT'),
        ('public', 'Listings', 'category', 'INSERT'),
        ('public', 'Listings', 'condition', 'INSERT'),
        ('public', 'Listings', 'size', 'INSERT'),
        ('public', 'Listings', 'drop_id', 'INSERT'),
        ('public', 'Listings', 'selling_type', 'INSERT'),
        ('public', 'Listings', 'asking_price', 'INSERT'),
        ('public', 'Listings', 'status', 'INSERT'),
        ('public', 'Listings', 'commerce_listing_id', 'INSERT'),
        ('public', 'Listings', 'title', 'UPDATE'),
        ('public', 'Listings', 'description', 'UPDATE'),
        ('public', 'Listings', 'category', 'UPDATE'),
        ('public', 'Listings', 'condition', 'UPDATE'),
        ('public', 'Listings', 'size', 'UPDATE'),
        ('public', 'Listings', 'drop_id', 'UPDATE'),
        ('public', 'Listings', 'status', 'UPDATE'),
        ('public', 'Listings', 'asking_price', 'UPDATE'),
        ('public', 'DirectOffers', 'listing_id', 'INSERT'),
        ('public', 'DirectOffers', 'buyer_id', 'INSERT'),
        ('public', 'DirectOffers', 'offered_price', 'INSERT'),
        ('public', 'DirectOffers', 'status', 'INSERT'),
        ('public', 'DirectOffers', 'offered_price', 'UPDATE'),
        ('public', 'DirectOffers', 'status', 'UPDATE'),
        ('public', 'DirectOffers', 'updated_at', 'UPDATE'),
        ('commerce', 'listings', 'status', 'UPDATE'),
        ('commerce', 'auctions', 'current_bid_cents', 'UPDATE'),
        ('commerce', 'auctions', 'leader_id', 'UPDATE'),
        ('commerce', 'auctions', 'closed', 'UPDATE'),
        ('commerce', 'purchases', 'payment_status', 'UPDATE'),
        ('commerce', 'purchases', 'payment_label', 'UPDATE')
), role_candidates AS (
    SELECT oid FROM pg_roles WHERE rolname = 'marketplace_api'
    UNION ALL
    SELECT NULL::oid WHERE NOT EXISTS (
        SELECT 1 FROM pg_roles WHERE rolname = 'marketplace_api'
    )
)
SELECT
    expected.schema_name,
    expected.relation_name,
    expected.column_name,
    expected.privilege_type,
    CASE
        WHEN role_info.oid IS NULL OR relation_info.oid IS NULL
          OR column_info.attnum IS NULL THEN NULL
        ELSE has_column_privilege(
            role_info.oid, relation_info.oid, expected.column_name,
            expected.privilege_type
        )
    END AS granted
FROM expected
CROSS JOIN role_candidates AS role_info
LEFT JOIN pg_class AS relation_info
    ON relation_info.oid = to_regclass(
        format('%I.%I', expected.schema_name, expected.relation_name)
    )
LEFT JOIN pg_attribute AS column_info
    ON column_info.attrelid = relation_info.oid
   AND column_info.attname = expected.column_name
   AND NOT column_info.attisdropped
ORDER BY expected.schema_name, expected.relation_name,
         expected.column_name, expected.privilege_type;

-- RLS and policies are reported for review; setup SQL defines the exact policy bodies.
SELECT
    namespace.nspname AS schema_name,
    relation.relname AS relation_name,
    relation.relrowsecurity AS rls_enabled,
    relation.relforcerowsecurity AS rls_forced,
    policy.policyname,
    policy.cmd,
    policy.roles
FROM pg_class AS relation
JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
LEFT JOIN pg_policies AS policy
    ON policy.schemaname = namespace.nspname
   AND policy.tablename = relation.relname
WHERE (namespace.nspname, relation.relname) IN (
    ('public', 'Users'),
    ('public', 'Listings'),
    ('public', 'DirectOffers'),
    ('public', 'drops'),
    ('public', 'listing_photos'),
    ('commerce', 'listings'),
    ('commerce', 'auctions'),
    ('commerce', 'bids'),
    ('commerce', 'purchases')
)
ORDER BY namespace.nspname, relation.relname, policy.policyname;

-- The browser uploads to a public bucket; object writes must remain owner-scoped.
SELECT id, name, public
FROM storage.buckets
WHERE id = 'listing-photos';

SELECT schemaname, tablename, policyname, cmd, roles
FROM pg_policies
WHERE schemaname = 'storage'
  AND tablename = 'objects'
  AND policyname IN ('terp_listing_photos_upload', 'terp_listing_photos_delete')
ORDER BY policyname;

COMMIT;
