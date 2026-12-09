import os
from collections.abc import AsyncIterator
from functools import lru_cache
from pathlib import Path
from uuid import uuid4

from dotenv import load_dotenv
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

load_dotenv(Path(__file__).with_name(".env"))


def get_database_url():
    url = os.getenv("DATABASE_URL") or os.getenv("DB_URL")
    if not url:
        raise RuntimeError("Set DATABASE_URL (or DB_URL) in the backend environment.")
    return make_url(url)


def env_int(name, default, minimum):
    value = os.getenv(name, "").strip()
    if not value:
        return default
    try:
        number = int(value)
    except ValueError as exc:
        raise RuntimeError(f"{name} must be a whole number.") from exc
    if number < minimum:
        raise RuntimeError(f"{name} must be at least {minimum}.")
    return number


def pool_options():
    """Keep each engine bounded. Supabase's transaction pooler does the real
    pooling: its pool size, not ours, sets how many Postgres connections exist.

    The backend has two engines (catalog and commerce), so the most pooler
    connections one FastAPI process can hold is 2 * (size + overflow).
    """
    return {
        "pool_size": env_int("DB_POOL_SIZE", 5, 1),
        "max_overflow": env_int("DB_MAX_OVERFLOW", 5, 0),
        "pool_timeout": env_int("DB_POOL_TIMEOUT", 30, 1),
        # Drop idle connections before Supavisor or Postgres closes them.
        "pool_recycle": 300,
        "pool_pre_ping": True,
    }


@lru_cache
def get_engine():
    url = get_database_url()
    # The transaction pooler can hand each transaction a different server
    # connection, so server-side prepared statements must be off.
    connect_args = {
        "statement_cache_size": 0,
        "prepared_statement_name_func": lambda: f"__asyncpg_{uuid4()}__",
    }
    sslmode = url.query.get("sslmode")
    if sslmode or (
        url.host and url.host.endswith((".supabase.co", ".pooler.supabase.com"))
    ):
        url = url.difference_update_query(["sslmode"])
        connect_args["ssl"] = sslmode or "require"
    return create_async_engine(
        url.set(drivername="postgresql+asyncpg").update_query_dict(
            {"prepared_statement_cache_size": "0"}
        ),
        connect_args=connect_args,
        hide_parameters=True,
        **pool_options(),
    )


async def dispose_engine():
    if get_engine.cache_info().currsize:
        await get_engine().dispose()
        get_engine.cache_clear()


async def get_session() -> AsyncIterator[AsyncSession]:
    session_factory = async_sessionmaker(get_engine(), expire_on_commit=False)
    async with session_factory() as session:
        yield session
