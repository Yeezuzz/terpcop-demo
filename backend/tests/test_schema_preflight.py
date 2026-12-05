"""Read-only assertions for the schema prepared by Milestone 1."""

import asyncio

from _staging_db import connect_staging_admin


def test_preflight_data_is_clean_and_legacy_rows_are_preserved():
    async def check():
        conn = await connect_staging_admin()
        try:
            findings = await conn.fetchrow(
                '''
                SELECT
                    (SELECT count(*) FROM public."DirectOffers"
                     WHERE listing_id IS NULL OR buyer_id IS NULL
                        OR offered_price IS NULL OR offered_price <= 0
                        OR status IS NULL) AS invalid_offers,
                    (SELECT count(*) FROM public."Listings"
                     WHERE condition IS NULL OR status IS NULL) AS invalid_listings,
                    (SELECT count(*) FROM (
                        SELECT buyer_id, listing_id
                        FROM public."DirectOffers"
                        WHERE status IN ('Pending', 'Accepted')
                        GROUP BY buyer_id, listing_id HAVING count(*) > 1
                    ) AS duplicates) AS duplicate_active_offers,
                    (SELECT count(*) FROM (
                        SELECT listing_id FROM public."DirectOffers"
                        WHERE status = 'Accepted'
                        GROUP BY listing_id HAVING count(*) > 1
                    ) AS duplicates) AS multiple_accepted_offers,
                    (SELECT count(*) FROM public."Users"
                     WHERE auth_user_id IS NULL) AS unmapped_legacy_users,
                    (SELECT count(*) FROM public."DirectOffers"
                     WHERE status = 'Cancelled') AS cancelled_legacy_offers
                '''
            )
            assert findings["invalid_offers"] == 0
            assert findings["invalid_listings"] == 0
            assert findings["duplicate_active_offers"] == 0
            assert findings["multiple_accepted_offers"] == 0
            assert findings["unmapped_legacy_users"] == 2
            assert findings["cancelled_legacy_offers"] == 1

            auth_column = await conn.fetchrow(
                """
                SELECT data_type, is_nullable FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'Users'
                  AND column_name = 'auth_user_id'
                """
            )
            assert auth_column["data_type"] == "uuid"
            assert auth_column["is_nullable"] == "YES"

            auth_foreign_key = await conn.fetchval(
                """
                SELECT count(*) FROM pg_constraint
                WHERE conrelid = 'public."Users"'::regclass
                  AND confrelid = 'auth.users'::regclass
                  AND contype = 'f'
                """
            )
            assert auth_foreign_key == 1

            indexes = await conn.fetchval(
                """
                SELECT count(*) FROM pg_indexes
                WHERE schemaname = 'public' AND indexname = ANY($1::text[])
                """,
                [
                    "users_auth_user_id_unique",
                    "one_active_offer_per_buyer_listing",
                    "one_accepted_offer_per_listing",
                    "listings_public_page_idx",
                    "listings_seller_page_idx",
                    "listings_search_filters_idx",
                    "offers_listing_page_idx",
                    "offers_buyer_page_idx",
                ],
            )
            assert indexes == 8
        finally:
            await conn.close()

    asyncio.run(check())
