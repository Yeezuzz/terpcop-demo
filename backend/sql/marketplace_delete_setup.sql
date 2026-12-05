-- Add authenticated delete and profile-deactivation support.
-- Apply only to the intended hosted project using an owner connection.
-- This migration does not change marketplace_api role attributes.

BEGIN;

ALTER TABLE public."Users"
    ADD COLUMN IF NOT EXISTS deactivated_at TIMESTAMPTZ;

CREATE OR REPLACE VIEW private.public_profiles AS
SELECT id, username, created_at
FROM public."Users"
WHERE deactivated_at IS NULL;
ALTER VIEW private.public_profiles OWNER TO postgres;
REVOKE ALL ON private.public_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON private.public_profiles TO marketplace_api;

GRANT UPDATE (deactivated_at) ON public."Users" TO marketplace_api;
GRANT DELETE ON public."Listings", public."DirectOffers" TO marketplace_api;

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

COMMIT;
