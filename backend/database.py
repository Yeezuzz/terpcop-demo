import os
from collections.abc import AsyncIterator
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

load_dotenv(Path(__file__).with_name(".env"))


def get_database_url():
    url = os.getenv("DATABASE_URL") or os.getenv("DB_URL")
    if not url:
        raise RuntimeError("Set DATABASE_URL (or DB_URL) in the backend environment.")
    return make_url(url)


@lru_cache
def get_engine():
    url = get_database_url()
    connect_args = {}
    sslmode = url.query.get("sslmode")
    if sslmode or (
        url.host and url.host.endswith((".supabase.co", ".pooler.supabase.com"))
    ):
        url = url.difference_update_query(["sslmode"])
        connect_args["ssl"] = sslmode or "require"
    return create_async_engine(
        url.set(drivername="postgresql+asyncpg"),
        pool_pre_ping=True,
        connect_args=connect_args,
        hide_parameters=True,
    )


async def dispose_engine():
    if get_engine.cache_info().currsize:
        await get_engine().dispose()
        get_engine.cache_clear()


async def get_session() -> AsyncIterator[AsyncSession]:
    session_factory = async_sessionmaker(get_engine(), expire_on_commit=False)
    async with session_factory() as session:
        yield session
