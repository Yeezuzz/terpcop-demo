ALTER TABLE commerce.listings
 ADD COLUMN pickup_location text,
 ADD COLUMN pickup_start timestamptz,
 ADD COLUMN pickup_end timestamptz,
 ADD CONSTRAINT listing_pickup_window CHECK (
   (pickup_location IS NULL AND pickup_start IS NULL AND pickup_end IS NULL)
   OR (pickup_location IS NOT NULL AND btrim(pickup_location) <> ''
       AND pickup_start IS NOT NULL AND pickup_end IS NOT NULL AND pickup_start < pickup_end)
 );

ALTER TABLE commerce.purchases
 ADD COLUMN seller_id uuid,
 ADD COLUMN pickup_location text,
 ADD COLUMN pickup_start timestamptz,
 ADD COLUMN pickup_end timestamptz,
 ADD CONSTRAINT purchase_pickup_window CHECK (
   (pickup_location IS NULL AND pickup_start IS NULL AND pickup_end IS NULL)
   OR (pickup_location IS NOT NULL AND btrim(pickup_location) <> ''
       AND pickup_start IS NOT NULL AND pickup_end IS NOT NULL AND pickup_start < pickup_end)
 );

-- Legacy sales had no agreed pickup details. Preserve those rows and their checkout state.
UPDATE commerce.purchases AS p SET seller_id = l.seller_id
 FROM commerce.listings AS l WHERE l.id = p.listing_id;
ALTER TABLE commerce.purchases ALTER COLUMN seller_id SET NOT NULL;
