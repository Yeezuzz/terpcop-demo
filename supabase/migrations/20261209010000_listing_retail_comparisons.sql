BEGIN;

CREATE TABLE commerce.retail_comparisons (
    listing_id uuid PRIMARY KEY REFERENCES commerce.listings(id) ON DELETE CASCADE,
    amount_cents integer NOT NULL CHECK (amount_cents > 0),
    source_label text NOT NULL CHECK (char_length(source_label) BETWEEN 1 AND 253),
    source_url text NOT NULL CHECK (char_length(source_url) <= 2000 AND source_url LIKE 'https://%'),
    checked_on date NOT NULL,
    published_item jsonb NOT NULL CHECK (jsonb_typeof(published_item) = 'array')
);

ALTER TABLE commerce.retail_comparisons ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON commerce.retail_comparisons FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON commerce.retail_comparisons TO marketplace_api;
CREATE POLICY retail_comparison_read ON commerce.retail_comparisons
    FOR SELECT TO marketplace_api USING (true);
CREATE POLICY retail_comparison_publish ON commerce.retail_comparisons
    FOR INSERT TO marketplace_api WITH CHECK (EXISTS (
        SELECT 1 FROM commerce.listings AS listing
        WHERE listing.id = listing_id AND listing.sale_mode = 'fixed'
          AND listing.seller_id = private.request_user_id()
          AND listing.price_cents < amount_cents
    ));

COMMIT;
