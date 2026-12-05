-- Catalog fields and public content required by the live TerpCop storefront.
-- Apply through the hosted Supabase SQL editor after marketplace_cloud_setup.sql,
-- the commerce/purchase setup, and 20261205010000_catalog_commerce_bridge.sql.

BEGIN;

CREATE TABLE IF NOT EXISTS public.drops (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    event_date DATE,
    source_url TEXT,
    status TEXT NOT NULL CHECK (status IN ('upcoming', 'past')),
    hero_image TEXT,
    details TEXT,
    is_placeholder BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.drops
    (id, name, event_date, source_url, status, hero_image, details, is_placeholder)
VALUES
    ('drop-gold-rush-2026', 'Gold Rush 2026', NULL,
     'https://app.umterps.com/studentcentral', 'upcoming', NULL,
     'Gates open 7:00 p.m.', false),
    ('drop-gold-rush-2025-26', 'Gold Rush 2025-26 (men''s basketball)', NULL,
     'https://umterps.com/sports/2025/10/22/2025-26-mens-basketball-promotions-schedule',
     'past', NULL, 'Gold Rush promotion from the 2025-26 men''s basketball season.', false),
    ('drop-placeholder', 'Placeholder drop (source needed)', NULL, NULL,
     'past', NULL, 'Placeholder for demo purposes. Replace with a sourced event.', true)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public."Listings"
    ADD COLUMN IF NOT EXISTS drop_id TEXT REFERENCES public.drops(id),
    ADD COLUMN IF NOT EXISTS size TEXT;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public."Listings"'::regclass
          AND conname = 'listings_size_allowed'
    ) THEN
        ALTER TABLE public."Listings"
            ADD CONSTRAINT listings_size_allowed
            CHECK (size IS NULL OR size IN ('XS','S','M','L','XL','XXL'));
    END IF;
END
$$;

CREATE INDEX IF NOT EXISTS listings_drop_size_status_idx
    ON public."Listings" (drop_id, size, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.listing_photos (
    listing_id BIGINT NOT NULL REFERENCES public."Listings"(id) ON DELETE CASCADE,
    storage_path TEXT NOT NULL UNIQUE,
    position SMALLINT NOT NULL CHECK (position >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (listing_id, position)
);

ALTER TABLE public.drops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.drops FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS marketplace_drops_public_read ON public.drops;
CREATE POLICY marketplace_drops_public_read ON public.drops
    FOR SELECT TO marketplace_api USING (true);

ALTER TABLE public.listing_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listing_photos FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS marketplace_listing_photos_public_read ON public.listing_photos;
CREATE POLICY marketplace_listing_photos_public_read ON public.listing_photos
    FOR SELECT TO marketplace_api USING (true);
DROP POLICY IF EXISTS marketplace_listing_photos_seller_insert ON public.listing_photos;
CREATE POLICY marketplace_listing_photos_seller_insert ON public.listing_photos
    FOR INSERT TO marketplace_api
    WITH CHECK (EXISTS (
        SELECT 1 FROM public."Listings" AS l
        WHERE l.id = listing_id
          AND l.seller_id IN (
              SELECT u.id FROM public."Users" AS u
              WHERE u.auth_user_id = private.request_user_id()
                AND u.deactivated_at IS NULL
          )
    ));
DROP POLICY IF EXISTS marketplace_listing_photos_seller_delete ON public.listing_photos;
CREATE POLICY marketplace_listing_photos_seller_delete ON public.listing_photos
    FOR DELETE TO marketplace_api
    USING (EXISTS (
        SELECT 1 FROM public."Listings" AS l
        WHERE l.id = listing_id
          AND l.seller_id IN (
              SELECT u.id FROM public."Users" AS u
              WHERE u.auth_user_id = private.request_user_id()
                AND u.deactivated_at IS NULL
          )
    ));

GRANT USAGE ON SCHEMA public, private TO marketplace_api;
GRANT SELECT ON public.drops TO marketplace_api;
GRANT SELECT, INSERT, DELETE ON public.listing_photos TO marketplace_api;
GRANT INSERT (drop_id, size) ON public."Listings" TO marketplace_api;
GRANT UPDATE (drop_id, size) ON public."Listings" TO marketplace_api;

-- Internal-only profile mapping for backend joins; public responses must use
-- private.public_profiles and never return auth_user_id or email.
CREATE OR REPLACE VIEW private.marketplace_profiles AS
SELECT id, auth_user_id, username, created_at
FROM public."Users"
WHERE deactivated_at IS NULL AND auth_user_id IS NOT NULL;
ALTER VIEW private.marketplace_profiles OWNER TO postgres;
REVOKE ALL ON private.marketplace_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON private.marketplace_profiles TO marketplace_api;

-- Listing photos are public reads; uploads are restricted to a user's own UUID folder.
INSERT INTO storage.buckets (id, name, public)
VALUES ('listing-photos', 'listing-photos', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS terp_listing_photos_upload ON storage.objects;
CREATE POLICY terp_listing_photos_upload ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id = 'listing-photos'
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    );
DROP POLICY IF EXISTS terp_listing_photos_delete ON storage.objects;
CREATE POLICY terp_listing_photos_delete ON storage.objects
    FOR DELETE TO authenticated
    USING (
        bucket_id = 'listing-photos'
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    );

COMMIT;
