-- Requires the existing marketplace tables and backend/sql/marketplace_cloud_setup.sql.
ALTER TABLE public."Listings"
    ADD COLUMN commerce_listing_id uuid UNIQUE,
    ADD CONSTRAINT catalog_commerce_listing_fk
        FOREIGN KEY (commerce_listing_id) REFERENCES commerce.listings(id);

-- The restricted FastAPI role uses the private schema. Browser roles get no access.
GRANT USAGE ON SCHEMA commerce TO marketplace_api;
GRANT SELECT, INSERT ON ALL TABLES IN SCHEMA commerce TO marketplace_api;
GRANT UPDATE (status) ON commerce.listings TO marketplace_api;
GRANT UPDATE (current_bid_cents, leader_id, closed) ON commerce.auctions TO marketplace_api;
GRANT UPDATE (payment_status, payment_label) ON commerce.purchases TO marketplace_api;
CREATE POLICY commerce_api_listings ON commerce.listings TO marketplace_api USING (true);
CREATE POLICY commerce_api_auctions ON commerce.auctions TO marketplace_api USING (true);
CREATE POLICY commerce_api_bids ON commerce.bids TO marketplace_api USING (true);
CREATE POLICY commerce_api_purchases ON commerce.purchases TO marketplace_api USING (true);
GRANT INSERT (commerce_listing_id) ON public."Listings" TO marketplace_api;

-- The ordinary seller policy still applies. A linked listing's terminal status is
-- written by the commerce transition below, never by the public catalog PATCH.
CREATE POLICY marketplace_linked_listing_edit ON public."Listings"
    AS RESTRICTIVE FOR UPDATE TO marketplace_api
    USING (commerce_listing_id IS NULL OR status = 'Available')
    WITH CHECK (commerce_listing_id IS NULL OR status = 'Available');

CREATE POLICY marketplace_legacy_direct_offer_only ON public."DirectOffers"
    AS RESTRICTIVE FOR INSERT TO marketplace_api
    WITH CHECK (EXISTS (
        SELECT 1 FROM public."Listings" AS l
        WHERE l.id = listing_id AND l.commerce_listing_id IS NULL
    ));

CREATE FUNCTION commerce.freeze_catalog_terms() RETURNS trigger
    LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF OLD.commerce_listing_id IS NOT NULL AND (
        OLD.commerce_listing_id IS DISTINCT FROM NEW.commerce_listing_id
        OR OLD.seller_id IS DISTINCT FROM NEW.seller_id
        OR OLD.asking_price IS DISTINCT FROM NEW.asking_price
        OR OLD.selling_type IS DISTINCT FROM NEW.selling_type
    ) THEN
        RAISE EXCEPTION 'Published catalog sale terms are immutable';
    END IF;
    IF OLD.commerce_listing_id IS NOT NULL
       AND OLD.status IS DISTINCT FROM NEW.status
       AND NOT EXISTS (
           SELECT 1 FROM commerce.listings AS c
           WHERE c.id = OLD.commerce_listing_id
             AND ((c.status = 'acquired' AND NEW.status = 'Sold')
               OR (c.status = 'closed' AND NEW.status = 'Out of stock'))
       ) THEN
        RAISE EXCEPTION 'Linked catalog status must follow commerce';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER freeze_catalog_commerce_terms
    BEFORE UPDATE ON public."Listings"
    FOR EACH ROW EXECUTE FUNCTION commerce.freeze_catalog_terms();

-- Runs after commerce has locked its listing. Owning this narrow trigger as
-- postgres lets a buyer transition a seller's catalog row without bypassing RLS
-- for any ordinary app query. Both updates and the purchase share a transaction.
CREATE FUNCTION commerce.sync_catalog_status() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF NEW.status = 'acquired' THEN
        UPDATE public."Listings" SET status = 'Sold'
        WHERE commerce_listing_id = NEW.id AND status = 'Available';
    ELSIF NEW.status = 'closed' THEN
        UPDATE public."Listings" SET status = 'Out of stock'
        WHERE commerce_listing_id = NEW.id AND status = 'Available';
    ELSE
        RETURN NEW;
    END IF;
    IF NOT FOUND AND EXISTS (
        SELECT 1 FROM public."Listings" WHERE commerce_listing_id = NEW.id
    ) THEN
        RAISE EXCEPTION 'Linked catalog listing is not available';
    END IF;
    RETURN NEW;
END;
$$;
ALTER FUNCTION commerce.sync_catalog_status() OWNER TO postgres;
REVOKE ALL ON FUNCTION commerce.sync_catalog_status() FROM PUBLIC;
CREATE TRIGGER sync_catalog_status_after_commerce
    AFTER UPDATE OF status ON commerce.listings
    FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
    EXECUTE FUNCTION commerce.sync_catalog_status();
