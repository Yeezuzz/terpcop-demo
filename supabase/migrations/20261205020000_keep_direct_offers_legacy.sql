-- Keep even pre-existing offers on linked listings out of the legacy write path.
CREATE POLICY marketplace_legacy_direct_offer_update_only ON public."DirectOffers"
    AS RESTRICTIVE FOR UPDATE TO marketplace_api
    USING (EXISTS (
        SELECT 1 FROM public."Listings" AS l
        WHERE l.id = listing_id AND l.commerce_listing_id IS NULL
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public."Listings" AS l
        WHERE l.id = listing_id AND l.commerce_listing_id IS NULL
    ));
