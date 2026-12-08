-- Accept the four conditions the Sell page offers (New, Like New, Good, Fair)
-- while keeping the original catalog values, so existing rows stay valid.
-- Hosted TerpCop DB previously allowed only Like New, Very Good, Good,
-- Acceptable and As Is, which rejected New and Fair publishes with a 400.
ALTER TABLE public."Listings" DROP CONSTRAINT IF EXISTS conditions;
ALTER TABLE public."Listings" ADD CONSTRAINT conditions CHECK (
    condition = ANY (ARRAY[
        'New', 'Like New', 'Very Good', 'Good', 'Fair', 'Acceptable', 'As Is'
    ])
);
