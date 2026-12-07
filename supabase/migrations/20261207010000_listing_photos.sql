-- A batch is reserved before Storage I/O and attached in the publish transaction.
CREATE TABLE commerce.photo_batches (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    seller_id uuid NOT NULL,
    draft_id uuid, -- released on ambiguous upload failures while cleanup is pending
    photo_count smallint NOT NULL CHECK (photo_count BETWEEN 1 AND 10),
    created_at timestamptz NOT NULL DEFAULT now(),
    listing_id bigint UNIQUE REFERENCES public."Listings"(id),
    UNIQUE (seller_id, draft_id)
);
CREATE INDEX pending_photo_batches ON commerce.photo_batches(created_at)
    WHERE listing_id IS NULL;
REVOKE ALL ON commerce.photo_batches FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE (listing_id, draft_id), DELETE ON commerce.photo_batches TO marketplace_api;
