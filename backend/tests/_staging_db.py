"""Staging-only async PostgreSQL connection helpers for integration checks."""

from pathlib import Path
from urllib.parse import urlparse

import asyncpg
import pytest
from dotenv import dotenv_values
from sqlalchemy.engine import make_url

BACKEND_DIR = Path(__file__).resolve().parents[1]


def staging_database_url(admin=False):
    """Load only .env.test and fail closed unless it identifies staging."""
    test_env = dotenv_values(BACKEND_DIR / ".env.test")
    default_env = dotenv_values(BACKEND_DIR / ".env")
    raw_database_url = (
        test_env.get("STAGING_ADMIN_DB_URL")
        if admin
        else test_env.get("DB_URL") or test_env.get("DATABASE_URL")
    )
    supabase_url = test_env.get("SUPABASE_URL")
    default_database_url = default_env.get("DB_URL") or default_env.get("DATABASE_URL")

    if not raw_database_url or not supabase_url or not default_database_url:
        pytest.fail(
            "Tests require .env.test staging URLs and a default .env URL for comparison."
        )

    database_url = make_url(raw_database_url)
    default_url = make_url(default_database_url)
    staging_host = urlparse(supabase_url).hostname
    staging_project = staging_host.split(".", 1)[0] if staging_host else ""
    login_parts = (database_url.username or "").split(".")
    default_login_parts = (default_url.username or "").split(".")

    if len(login_parts) < 2:
        pytest.fail("Staging database URL must use a project-scoped pooler login.")
    if not admin and login_parts[0] != "marketplace_api":
        pytest.fail("RLS tests must connect through the marketplace_api database role.")
    if login_parts[-1] != staging_project:
        pytest.fail(
            "Staging Supabase URL and database role project identifiers do not match."
        )
    if len(default_login_parts) < 2 or default_login_parts[-1] == staging_project:
        pytest.fail(
            "Refusing to run staging tests against the default Supabase project."
        )

    return database_url


async def connect_staging():
    return await _connect(staging_database_url())


async def connect_staging_admin():
    return await _connect(staging_database_url(admin=True))


async def _connect(url):
    sslmode = url.query.get("sslmode", "require")
    url = url.difference_update_query(["sslmode"])
    return await asyncpg.connect(
        user=url.username,
        password=url.password,
        host=url.host,
        port=url.port or 5432,
        database=url.database or "postgres",
        ssl=sslmode,
        timeout=30,
    )
