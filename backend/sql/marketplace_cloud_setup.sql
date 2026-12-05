-- Marketplace cloud schema/security setup.
-- Apply only after marketplace_preflight.sql has been reviewed and any
-- unexpected data findings have been resolved in the STAGING project.
-- This script intentionally contains no database password or API key.

BEGIN;

-- Keep existing Users rows intact. Legacy profiles remain unmapped until an
-- operator verifies their identities; never map accounts by email alone.
ALTER TABLE public."Users"
    ADD COLUMN IF NOT EXISTS auth_user_id UUID
        REFERENCES auth.users (id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS deactivated_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS users_auth_user_id_unique
    ON public."Users" (auth_user_id)
    WHERE auth_user_id IS NOT NULL;

-- Preserve existing offers while giving the legacy NULL status an explicit
-- terminal state before enforcing NOT NULL.
UPDATE public."DirectOffers"
SET status = 'Cancelled'
WHERE status IS NULL;

ALTER TABLE public."DirectOffers"
    ALTER COLUMN listing_id SET NOT NULL,
    ALTER COLUMN buyer_id SET NOT NULL,
    ALTER COLUMN offered_price SET NOT NULL,
    ALTER COLUMN status SET DEFAULT 'Pending',
    ALTER COLUMN status SET NOT NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public."DirectOffers"'::regclass
          AND conname = 'direct_offers_price_positive'
    ) THEN
        ALTER TABLE public."DirectOffers"
            ADD CONSTRAINT direct_offers_price_positive
            CHECK (offered_price > 0);
    END IF;
END
$$;

ALTER TABLE public."Listings"
    ALTER COLUMN condition SET NOT NULL;

UPDATE public."Listings"
SET status = 'Available'
WHERE status IS NULL;

ALTER TABLE public."Listings"
    ALTER COLUMN status SET DEFAULT 'Available',
    ALTER COLUMN status SET NOT NULL;

-- A database-owned non-login role owns the private helper and public view.
CREATE SCHEMA IF NOT EXISTS private;
ALTER SCHEMA private OWNER TO postgres;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'marketplace_api') THEN
        CREATE ROLE marketplace_api LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
            NOINHERIT NOBYPASSRLS;
    ELSE
        ALTER ROLE marketplace_api LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
            NOINHERIT NOBYPASSRLS;
    END IF;
END
$$;

-- The role must never inherit elevated Supabase roles or own protected tables.
REVOKE service_role FROM marketplace_api;
REVOKE anon, authenticated FROM marketplace_api;
GRANT USAGE ON SCHEMA public, private TO marketplace_api;

-- RLS policies read the UUID installed by FastAPI with transaction-local
-- set_config('request.jwt.claims', ..., true). Empty search_path prevents
-- object shadowing; malformed/missing claims return NULL.
CREATE OR REPLACE FUNCTION private.request_user_id()
RETURNS UUID
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT NULLIF(
        NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub',
        ''
    )::uuid
$$;

ALTER FUNCTION private.request_user_id() OWNER TO postgres;
REVOKE ALL ON FUNCTION private.request_user_id() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.request_user_id() TO marketplace_api;

-- Public profile reads cannot expose Users.email. The view is intentionally
-- outside exposed Data API schemas and is owned by the trusted postgres role.
CREATE OR REPLACE VIEW private.public_profiles AS
SELECT id, username, created_at
FROM public."Users"
WHERE deactivated_at IS NULL;
ALTER VIEW private.public_profiles OWNER TO postgres;
REVOKE ALL ON private.public_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON private.public_profiles TO marketplace_api;

-- The backend role receives only the table/sequence operations its routes use.
REVOKE ALL ON public."Users", public."Listings", public."DirectOffers"
    FROM marketplace_api;
DO $$
DECLARE
    sequence_name REGCLASS;
BEGIN
    FOR sequence_name IN
        SELECT sequence_class.oid::regclass
        FROM pg_class AS sequence_class
        JOIN pg_depend AS dependency
          ON dependency.classid = 'pg_class'::regclass
         AND dependency.objid = sequence_class.oid
         AND dependency.deptype IN ('a', 'i')
        WHERE sequence_class.relkind = 'S'
          AND dependency.refobjid IN (
              'public."Users"'::regclass,
              'public."Listings"'::regclass,
              'public."DirectOffers"'::regclass
          )
    LOOP
        EXECUTE format('REVOKE ALL ON SEQUENCE %s FROM marketplace_api', sequence_name);
        EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE %s TO marketplace_api', sequence_name);
    END LOOP;
END
$$;
GRANT SELECT ON public."Users" TO marketplace_api;
GRANT INSERT (username, email, auth_user_id) ON public."Users" TO marketplace_api;
GRANT UPDATE (username, email, deactivated_at) ON public."Users" TO marketplace_api;
GRANT SELECT ON public."Listings" TO marketplace_api;
GRANT DELETE ON public."Listings" TO marketplace_api;
GRANT INSERT (seller_id, title, description, category, condition, status,
              selling_type, asking_price) ON public."Listings" TO marketplace_api;
GRANT UPDATE (title, description, category, condition, status, asking_price)
    ON public."Listings" TO marketplace_api;
GRANT SELECT ON public."DirectOffers" TO marketplace_api;
GRANT DELETE ON public."DirectOffers" TO marketplace_api;
GRANT INSERT (listing_id, buyer_id, offered_price, status)
    ON public."DirectOffers" TO marketplace_api;
GRANT UPDATE (offered_price, status, updated_at)
    ON public."DirectOffers" TO marketplace_api;

-- Restrict direct access to email-bearing profiles to the mapped owner.
ALTER TABLE public."Users" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Users" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS marketplace_users_select_self ON public."Users";
CREATE POLICY marketplace_users_select_self ON public."Users"
    FOR SELECT TO marketplace_api
    USING (auth_user_id = private.request_user_id());
DROP POLICY IF EXISTS marketplace_users_insert_self ON public."Users";
CREATE POLICY marketplace_users_insert_self ON public."Users"
    FOR INSERT TO marketplace_api
    WITH CHECK (auth_user_id = private.request_user_id());
DROP POLICY IF EXISTS marketplace_users_update_self ON public."Users";
CREATE POLICY marketplace_users_update_self ON public."Users"
    FOR UPDATE TO marketplace_api
    USING (auth_user_id = private.request_user_id())
    WITH CHECK (auth_user_id = private.request_user_id());

-- Listings are public to read. Inserts and edits must remain seller-owned;
-- only Available listings can be edited through the application role.
ALTER TABLE public."Listings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Listings" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS marketplace_listings_public_read ON public."Listings";
CREATE POLICY marketplace_listings_public_read ON public."Listings"
    FOR SELECT TO marketplace_api USING (true);
DROP POLICY IF EXISTS marketplace_listings_seller_insert ON public."Listings";
CREATE POLICY marketplace_listings_seller_insert ON public."Listings"
    FOR INSERT TO marketplace_api
    WITH CHECK (
        status = 'Available'
        AND seller_id IN (
            SELECT id FROM public."Users"
            WHERE auth_user_id = private.request_user_id()
              AND deactivated_at IS NULL
        )
    );
DROP POLICY IF EXISTS marketplace_listings_seller_update ON public."Listings";
CREATE POLICY marketplace_listings_seller_update ON public."Listings"
    FOR UPDATE TO marketplace_api
    USING (
        status IN ('Available', 'Pending')
        AND seller_id IN (
            SELECT id FROM public."Users"
            WHERE auth_user_id = private.request_user_id()
              AND deactivated_at IS NULL
        )
    )
    WITH CHECK (
        seller_id IN (
            SELECT id FROM public."Users"
            WHERE auth_user_id = private.request_user_id()
              AND deactivated_at IS NULL
        )
        AND (
            status IN ('Available', 'Out of stock')
            OR (
                status IN ('Pending', 'Sold')
                AND EXISTS (
                    SELECT 1 FROM public."DirectOffers" AS accepted
                    WHERE accepted.listing_id = "Listings".id
                      AND accepted.status = 'Accepted'
                )
            )
        )
    );
DROP POLICY IF EXISTS marketplace_listings_seller_delete ON public."Listings";
CREATE POLICY marketplace_listings_seller_delete ON public."Listings"
    FOR DELETE TO marketplace_api
    USING (
        seller_id IN (
            SELECT id FROM public."Users"
            WHERE auth_user_id = private.request_user_id()
              AND deactivated_at IS NULL
        )
    );

-- Buyers see their offers; listing sellers can see offers made on their rows.
ALTER TABLE public."DirectOffers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."DirectOffers" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS marketplace_offers_participant_read ON public."DirectOffers";
CREATE POLICY marketplace_offers_participant_read ON public."DirectOffers"
    FOR SELECT TO marketplace_api
    USING (
        buyer_id IN (
            SELECT id FROM public."Users"
            WHERE auth_user_id = private.request_user_id()
              AND deactivated_at IS NULL
        )
        OR listing_id IN (
            SELECT l.id FROM public."Listings" AS l
            JOIN public."Users" AS u ON u.id = l.seller_id
            WHERE u.auth_user_id = private.request_user_id()
              AND u.deactivated_at IS NULL
        )
    );
DROP POLICY IF EXISTS marketplace_offers_buyer_insert ON public."DirectOffers";
CREATE POLICY marketplace_offers_buyer_insert ON public."DirectOffers"
    FOR INSERT TO marketplace_api
    WITH CHECK (
        status = 'Pending'
        AND buyer_id IN (
            SELECT id FROM public."Users"
            WHERE auth_user_id = private.request_user_id()
              AND deactivated_at IS NULL
        )
        AND listing_id IN (
            SELECT id FROM public."Listings"
            WHERE status = 'Available' AND selling_type = 'DIRECT'
        )
    );
DROP POLICY IF EXISTS marketplace_offers_participant_update ON public."DirectOffers";
DROP POLICY IF EXISTS marketplace_offers_buyer_update ON public."DirectOffers";
CREATE POLICY marketplace_offers_buyer_update ON public."DirectOffers"
    FOR UPDATE TO marketplace_api
    USING (
        status = 'Pending'
        AND buyer_id IN (
            SELECT id FROM public."Users"
            WHERE auth_user_id = private.request_user_id()
              AND deactivated_at IS NULL
        )
    )
    WITH CHECK (
        status IN ('Pending', 'Withdrawn')
        AND buyer_id IN (
            SELECT id FROM public."Users"
            WHERE auth_user_id = private.request_user_id()
              AND deactivated_at IS NULL
        )
    );
DROP POLICY IF EXISTS marketplace_offers_seller_update ON public."DirectOffers";
CREATE POLICY marketplace_offers_seller_update ON public."DirectOffers"
    FOR UPDATE TO marketplace_api
    USING (
        status IN ('Pending', 'Accepted')
        AND listing_id IN (
            SELECT l.id FROM public."Listings" AS l
            JOIN public."Users" AS u ON u.id = l.seller_id
            WHERE u.auth_user_id = private.request_user_id()
              AND u.deactivated_at IS NULL
        )
    )
    WITH CHECK (
        status IN ('Accepted', 'Rejected', 'Cancelled')
        AND listing_id IN (
            SELECT l.id FROM public."Listings" AS l
            JOIN public."Users" AS u ON u.id = l.seller_id
            WHERE u.auth_user_id = private.request_user_id()
              AND u.deactivated_at IS NULL
        )
    );
DROP POLICY IF EXISTS marketplace_offers_buyer_delete ON public."DirectOffers";
CREATE POLICY marketplace_offers_buyer_delete ON public."DirectOffers"
    FOR DELETE TO marketplace_api
    USING (
        status = 'Pending'
        AND buyer_id IN (
            SELECT id FROM public."Users"
            WHERE auth_user_id = private.request_user_id()
              AND deactivated_at IS NULL
        )
    );
-- Serialize active offer state in the database. Rejected, Withdrawn,
-- Cancelled offers do not block a later offer from the same buyer.
CREATE UNIQUE INDEX IF NOT EXISTS one_active_offer_per_buyer_listing
    ON public."DirectOffers" (buyer_id, listing_id)
    WHERE status IN ('Pending', 'Accepted');
CREATE UNIQUE INDEX IF NOT EXISTS one_accepted_offer_per_listing
    ON public."DirectOffers" (listing_id)
    WHERE status = 'Accepted';

CREATE INDEX IF NOT EXISTS listings_public_page_idx
    ON public."Listings" (created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS listings_seller_page_idx
    ON public."Listings" (seller_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS listings_search_filters_idx
    ON public."Listings" (status, category, condition, selling_type, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS offers_listing_page_idx
    ON public."DirectOffers" (listing_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS offers_buyer_page_idx
    ON public."DirectOffers" (buyer_id, created_at DESC, id DESC);

COMMIT;

-- Set a strong unique password for marketplace_api through a secure credential
-- channel before putting its URL in DATABASE_URL. Do not place it in this file
-- or commit it. The SQL Editor role must remain the owner of protected objects.
