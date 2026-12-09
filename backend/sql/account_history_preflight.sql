-- Read-only preflight for buyer and seller history (GET /me/purchases).
-- Run in the Supabase SQL editor before account_history_permissions.sql.
-- Every query reads catalog metadata only: names, flags and privileges.
-- It returns no rows of marketplace data and changes nothing.

-- 1. The restricted backend role exists and cannot bypass RLS.
SELECT rolname, rolcanlogin, rolsuper, rolbypassrls, rolinherit
FROM pg_roles
WHERE rolname = 'marketplace_api';

-- 2. Objects the history route reads, and whether RLS is on for each.
SELECT n.nspname AS schema_name, c.relname AS object_name, c.relkind,
       c.relrowsecurity AS rls_enabled, c.relforcerowsecurity AS rls_forced,
       pg_get_userbyid(c.relowner) AS owner
FROM pg_class AS c
JOIN pg_namespace AS n ON n.oid = c.relnamespace
WHERE (n.nspname, c.relname) IN (
    ('commerce', 'purchases'), ('commerce', 'listings'), ('commerce', 'auctions'),
    ('commerce', 'photo_batches'), ('public', 'Listings'), ('public', 'Users'),
    ('private', 'public_profiles')
)
ORDER BY 1, 2;

-- 3. What marketplace_api may already do on those objects (table level).
SELECT o.schema_name, o.object_name, p.privilege,
       has_table_privilege('marketplace_api',
           format('%I.%I', o.schema_name, o.object_name), p.privilege) AS granted
FROM (VALUES
    ('commerce', 'purchases'), ('commerce', 'listings'), ('commerce', 'auctions'),
    ('commerce', 'photo_batches'), ('public', 'Listings'), ('private', 'public_profiles')
) AS o(schema_name, object_name)
CROSS JOIN (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) AS p(privilege)
WHERE to_regclass(format('%I.%I', o.schema_name, o.object_name)) IS NOT NULL
ORDER BY 1, 2, 3;

-- 4. Column-level grants to marketplace_api on commerce.purchases.
SELECT column_name, privilege_type
FROM information_schema.column_privileges
WHERE grantee = 'marketplace_api'
  AND table_schema = 'commerce' AND table_name = 'purchases'
ORDER BY column_name, privilege_type;

-- 5. Columns of commerce.purchases (the route reads buyer_id, seller_id,
--    listing_id, amount_cents, source, payment_label, pickup_* and created_at).
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'commerce' AND table_name = 'purchases'
ORDER BY ordinal_position;

-- 6. Schema usage and the claims helper.
SELECT s.schema_name,
       has_schema_privilege('marketplace_api', s.schema_name, 'USAGE') AS usage_granted
FROM (VALUES ('commerce'), ('private'), ('public')) AS s(schema_name)
WHERE to_regnamespace(s.schema_name) IS NOT NULL;

SELECT p.oid::regprocedure AS helper, p.prosecdef AS security_definer,
       p.proconfig::text AS settings,
       has_function_privilege('marketplace_api', p.oid, 'EXECUTE') AS execute_granted
FROM pg_proc AS p
JOIN pg_namespace AS n ON n.oid = p.pronamespace
WHERE n.nspname = 'private' AND p.proname = 'request_user_id';

-- 7. Existing RLS policies on the tables involved (names, commands, roles, rules).
SELECT schemaname, tablename, policyname, permissive, cmd, roles::text,
       qual, with_check
FROM pg_policies
WHERE (schemaname, tablename) IN (
    ('commerce', 'purchases'), ('commerce', 'listings'), ('commerce', 'photo_batches'),
    ('public', 'Listings'), ('public', 'Users')
)
ORDER BY schemaname, tablename, policyname;

-- 8. Whether this feature's policy is already present (expect no row before applying).
SELECT policyname
FROM pg_policies
WHERE schemaname = 'commerce' AND tablename = 'purchases'
  AND policyname = 'account_history_purchase_participants';
