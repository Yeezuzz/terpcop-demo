"""Read-only RLS checks using the actual marketplace_api login role."""

import asyncio

from _staging_db import connect_staging


def test_marketplace_role_is_restricted_and_public_profiles_omit_email():
    async def check():
        conn = await connect_staging()
        try:
            assert await conn.fetchval("SELECT current_user") == "marketplace_api"
            role = await conn.fetchrow(
                """
                SELECT rolcanlogin, rolsuper, rolbypassrls, rolinherit
                FROM pg_roles WHERE rolname = current_user
                """
            )
            assert role["rolcanlogin"] is True
            assert role["rolsuper"] is False
            assert role["rolbypassrls"] is False
            assert role["rolinherit"] is False

            memberships = await conn.fetchval(
                """
                SELECT count(*) FROM pg_auth_members
                WHERE member = (SELECT oid FROM pg_roles WHERE rolname = current_user)
                  AND roleid = (SELECT oid FROM pg_roles WHERE rolname = 'service_role')
                """
            )
            assert memberships == 0
            owned_tables = await conn.fetchval(
                """
                SELECT count(*) FROM pg_class
                WHERE relowner = (SELECT oid FROM pg_roles WHERE rolname = current_user)
                  AND oid = ANY(ARRAY[
                    'public."Users"'::regclass,
                    'public."Listings"'::regclass,
                    'public."DirectOffers"'::regclass
                  ])
                """
            )
            assert owned_tables == 0

            rls_tables = await conn.fetchval(
                """
                SELECT count(*) FROM pg_class
                WHERE oid = ANY(ARRAY[
                    'public."Users"'::regclass,
                    'public."Listings"'::regclass,
                    'public."DirectOffers"'::regclass
                ]) AND relrowsecurity AND relforcerowsecurity
                """
            )
            assert rls_tables == 3

            delete_privileges = await conn.fetchval(
                """
                SELECT has_table_privilege(current_user, 'public.\"Listings\"', 'DELETE')
                   AND has_table_privilege(current_user, 'public.\"DirectOffers\"', 'DELETE')
                   AND has_column_privilege(
                       current_user, 'public.\"Users\"', 'deactivated_at', 'UPDATE'
                   )
                """
            )
            assert delete_privileges is True

            delete_policies = await conn.fetch(
                """
                SELECT tablename, policyname FROM pg_policies
                WHERE schemaname = 'public'
                  AND policyname IN (
                    'marketplace_listings_seller_delete',
                    'marketplace_offers_buyer_delete'
                  )
                ORDER BY policyname
                """
            )
            assert [(row["tablename"], row["policyname"]) for row in delete_policies] == [
                ("Listings", "marketplace_listings_seller_delete"),
                ("DirectOffers", "marketplace_offers_buyer_delete"),
            ]

            deactivation_column = await conn.fetchrow(
                """
                SELECT data_type, is_nullable FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'Users'
                  AND column_name = 'deactivated_at'
                """
            )
            assert deactivation_column["data_type"] == "timestamp with time zone"
            assert deactivation_column["is_nullable"] == "YES"

            helper = await conn.fetchrow(
                """
                SELECT prosecdef, proconfig::text AS config
                FROM pg_proc WHERE oid = 'private.request_user_id()'::regprocedure
                """
            )
            assert helper["prosecdef"] is True
            assert 'search_path=\\"\\"' in helper["config"]

            view_columns = await conn.fetch(
                """
                SELECT column_name FROM information_schema.columns
                WHERE table_schema = 'private' AND table_name = 'public_profiles'
                ORDER BY ordinal_position
                """
            )
            assert [row["column_name"] for row in view_columns] == [
                "id",
                "username",
                "created_at",
            ]

            assert await conn.fetchval("SELECT private.request_user_id()") is None
            assert await conn.fetchval('SELECT count(*) FROM public."Users"') == 0
            assert (
                await conn.fetchval("SELECT count(*) FROM private.public_profiles") == 2
            )
            assert await conn.fetchval('SELECT count(*) FROM public."Listings"') == 1
            assert (
                await conn.fetchval('SELECT count(*) FROM public."DirectOffers"') == 0
            )
        finally:
            await conn.close()

    asyncio.run(check())
