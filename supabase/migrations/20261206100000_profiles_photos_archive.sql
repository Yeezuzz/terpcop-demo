-- Marketplace profiles, persistent listing photos, and safe archival.
-- Review hosted objects and constraints before applying this dashboard migration.

ALTER TABLE public."Users"
    ADD COLUMN IF NOT EXISTS auth_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS users_auth_user_id_unique
    ON public."Users" (auth_user_id) WHERE auth_user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.listing_photos (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    listing_id bigint NOT NULL REFERENCES public."Listings"(id) ON DELETE CASCADE,
    storage_path text NOT NULL UNIQUE,
    position integer NOT NULL CHECK (position BETWEEN 0 AND 9),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (listing_id, position)
);

ALTER TABLE public.listing_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listing_photos FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS listing_photos_public_read ON public.listing_photos;
CREATE POLICY listing_photos_public_read ON public.listing_photos
    FOR SELECT TO marketplace_api USING (true);
DROP POLICY IF EXISTS listing_photos_owner_insert ON public.listing_photos;
CREATE POLICY listing_photos_owner_insert ON public.listing_photos
    FOR INSERT TO marketplace_api WITH CHECK (
        storage_path LIKE private.request_user_id()::text || '/%'
        AND EXISTS (SELECT 1 FROM public."Listings" l
                    JOIN public."Users" u ON u.id=l.seller_id
                    WHERE l.id=listing_id AND u.auth_user_id=private.request_user_id())
    );
DROP POLICY IF EXISTS listing_photos_owner_delete ON public.listing_photos;
CREATE POLICY listing_photos_owner_delete ON public.listing_photos
    FOR DELETE TO marketplace_api USING (
        EXISTS (SELECT 1 FROM public."Listings" l
                JOIN public."Users" u ON u.id=l.seller_id
                WHERE l.id=listing_id AND u.auth_user_id=private.request_user_id())
    );
GRANT SELECT, INSERT, DELETE ON public.listing_photos TO marketplace_api;

-- A new public bucket permits unauthenticated image reads. If the bucket
-- already exists, preserve its visibility and review it in the hosted preflight.
-- Writes and deletes are restricted to the caller's Auth UUID folder.
INSERT INTO storage.buckets (id, name, public)
VALUES ('listing-photos', 'listing-photos', true)
ON CONFLICT (id) DO NOTHING;
DROP POLICY IF EXISTS listing_photos_auth_upload ON storage.objects;
CREATE POLICY listing_photos_auth_upload ON storage.objects
    FOR INSERT TO authenticated WITH CHECK (
        bucket_id='listing-photos' AND (storage.foldername(name))[1]=auth.uid()::text
    );
DROP POLICY IF EXISTS listing_photos_auth_delete ON storage.objects;
CREATE POLICY listing_photos_auth_delete ON storage.objects
    FOR DELETE TO authenticated USING (
        bucket_id='listing-photos' AND (storage.foldername(name))[1]=auth.uid()::text
    );

-- Archive is an owner operation. Existing records and offers remain untouched.
DROP POLICY IF EXISTS marketplace_listings_seller_update ON public."Listings";
CREATE POLICY marketplace_listings_seller_update ON public."Listings"
    FOR UPDATE TO marketplace_api
    USING (
        status IN ('Available','Pending','Sold','Out of stock','Archived')
        AND seller_id IN (SELECT id FROM public."Users"
                          WHERE auth_user_id=private.request_user_id())
    )
    WITH CHECK (
        seller_id IN (SELECT id FROM public."Users"
                      WHERE auth_user_id=private.request_user_id())
        AND status IN ('Available','Pending','Sold','Out of stock','Archived')
    );
-- The earlier restrictive policy also needs to permit its seller-owned
-- archival transition. USING still requires an available row; the permissive
-- seller policy above checks ownership on both sides of the update.
DROP POLICY IF EXISTS marketplace_linked_listing_edit ON public."Listings";
CREATE POLICY marketplace_linked_listing_edit ON public."Listings"
    AS RESTRICTIVE FOR UPDATE TO marketplace_api
    USING (commerce_listing_id IS NULL OR status = 'Available')
    WITH CHECK (commerce_listing_id IS NULL OR status IN ('Available','Archived'));

DROP POLICY IF EXISTS marketplace_listings_seller_delete ON public."Listings";
CREATE POLICY marketplace_listings_seller_delete ON public."Listings"
    FOR DELETE TO marketplace_api
    USING (seller_id IN (SELECT id FROM public."Users"
                         WHERE auth_user_id=private.request_user_id()));
GRANT DELETE ON public."Listings", public.listing_photos TO marketplace_api;
GRANT DELETE ON commerce.listings, commerce.auctions TO marketplace_api;

ALTER TABLE commerce.listings DROP CONSTRAINT IF EXISTS listings_status_check;
ALTER TABLE commerce.listings ADD CONSTRAINT listings_status_check
    CHECK (status IN ('draft','published','acquired','closed','archived'));

-- Existing catalog installations use the documented legacy status set.
ALTER TABLE public."Listings" DROP CONSTRAINT IF EXISTS marketplace_listings_status_check;
ALTER TABLE public."Listings" ADD CONSTRAINT marketplace_listings_status_check
    CHECK (status IN ('Available','Pending','Sold','Out of stock','Archived'));

CREATE OR REPLACE FUNCTION commerce.freeze_catalog_terms() RETURNS trigger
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
           SELECT 1 FROM commerce.listings c
           WHERE c.id=OLD.commerce_listing_id
             AND ((c.status='acquired' AND NEW.status='Sold')
               OR (c.status='closed' AND NEW.status='Out of stock')
               OR (c.status='archived' AND NEW.status='Archived'))
       ) THEN
        RAISE EXCEPTION 'Linked catalog status must follow commerce';
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION commerce.sync_catalog_status() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF NEW.status='acquired' THEN
        UPDATE public."Listings" SET status='Sold'
        WHERE commerce_listing_id=NEW.id AND status='Available';
    ELSIF NEW.status='closed' THEN
        UPDATE public."Listings" SET status='Out of stock'
        WHERE commerce_listing_id=NEW.id AND status='Available';
    ELSIF NEW.status='archived' THEN
        UPDATE public."Listings" SET status='Archived'
        WHERE commerce_listing_id=NEW.id AND status<>'Archived';
    ELSE
        RETURN NEW;
    END IF;
    RETURN NEW;
END;
$$;
ALTER FUNCTION commerce.sync_catalog_status() OWNER TO postgres;
REVOKE ALL ON FUNCTION commerce.sync_catalog_status() FROM PUBLIC;
