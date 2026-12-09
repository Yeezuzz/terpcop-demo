CREATE POLICY retail_comparison_publish_auction ON commerce.retail_comparisons
    FOR INSERT TO marketplace_api WITH CHECK (EXISTS (
        SELECT 1 FROM commerce.listings AS listing
        WHERE listing.id = retail_comparisons.listing_id AND listing.sale_mode = 'auction'
          AND listing.seller_id = private.request_user_id()
          AND listing.price_cents < retail_comparisons.amount_cents
    ));
