-- Account history: database access for GET /me/purchases.
--
-- What this grants: nothing new. marketplace_api already has SELECT on every
-- table the history route reads: commerce.purchases (migration
-- 20261205010000_catalog_commerce_bridge.sql), public."Listings" and
-- private.public_profiles (marketplace_cloud_setup.sql). The checks below
-- stop the script, without changing anything, if any of that is missing.
--
-- What this adds: one RESTRICTIVE row-level security policy on
-- commerce.purchases for marketplace_api. Once a request has installed its
-- verified Supabase user in request.jwt.claims (the pattern the catalog
-- routes already use, read by private.request_user_id()), that request can
-- see only purchases where it is the buyer or the seller. /me/purchases sets
-- the claims, so the database itself keeps buyer A's orders out of buyer B's
-- history, on top of the route's own buyer filter.
--
-- Why the policy does not apply when no claims are set: the existing buy,
-- claim, auction and checkout routes never set claims and must keep seeing
-- other buyers' purchases (for example to answer "Listing already acquired").
-- For those requests this policy changes nothing.
--
-- Not changed: no INSERT, UPDATE or DELETE grants, no new roles, RLS stays
-- enabled everywhere, and anon, authenticated and admin roles are untouched.
-- Sellers keep reading their own sales. Safe to run more than once.
-- Rollback: account_history_permissions_rollback.sql.

BEGIN;

DO $$
DECLARE
    missing text[] := ARRAY[]::text[];
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'marketplace_api') THEN
        RAISE EXCEPTION 'marketplace_api role is missing';
    END IF;
    IF EXISTS (
        SELECT 1 FROM pg_roles
        WHERE rolname = 'marketplace_api' AND (rolsuper OR rolbypassrls)
    ) THEN
        RAISE EXCEPTION 'marketplace_api must not be a superuser or bypass RLS';
    END IF;
    IF to_regprocedure('private.request_user_id()') IS NULL THEN
        RAISE EXCEPTION 'private.request_user_id() is missing; apply marketplace_cloud_setup.sql first';
    END IF;
    IF NOT has_function_privilege('marketplace_api', 'private.request_user_id()', 'EXECUTE') THEN
        missing := missing || 'EXECUTE private.request_user_id()'::text;
    END IF;
    IF NOT has_schema_privilege('marketplace_api', 'commerce', 'USAGE') THEN
        missing := missing || 'USAGE commerce'::text;
    END IF;
    IF NOT has_schema_privilege('marketplace_api', 'private', 'USAGE') THEN
        missing := missing || 'USAGE private'::text;
    END IF;
    IF NOT has_table_privilege('marketplace_api', 'commerce.purchases', 'SELECT') THEN
        missing := missing || 'SELECT commerce.purchases'::text;
    END IF;
    IF NOT has_table_privilege('marketplace_api', 'public."Listings"', 'SELECT') THEN
        missing := missing || 'SELECT public."Listings"'::text;
    END IF;
    IF NOT has_table_privilege('marketplace_api', 'private.public_profiles', 'SELECT') THEN
        missing := missing || 'SELECT private.public_profiles'::text;
    END IF;
    IF cardinality(missing) > 0 THEN
        RAISE EXCEPTION 'marketplace_api lacks existing access: %. Review before granting.',
            array_to_string(missing, ', ');
    END IF;
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'commerce.purchases'::regclass) THEN
        RAISE EXCEPTION 'RLS is off on commerce.purchases; this script will not turn it on or off';
    END IF;
END
$$;

DROP POLICY IF EXISTS account_history_purchase_participants ON commerce.purchases;
CREATE POLICY account_history_purchase_participants ON commerce.purchases
    AS RESTRICTIVE
    FOR SELECT
    TO marketplace_api
    USING (
        NULLIF(current_setting('request.jwt.claims', true), '') IS NULL
        OR buyer_id = private.request_user_id()
        OR seller_id = private.request_user_id()
    );

COMMIT;
