import os
from collections.abc import AsyncIterator
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

load_dotenv(Path(__file__).with_name(".env"))

database_url = os.getenv("DATABASE_URL") or os.getenv("DB_URL")
if not database_url:
    raise RuntimeError("Set DATABASE_URL (or DB_URL) in the backend environment.")

database_url = make_url(database_url)
connect_args = {}

# Supabase Postgres endpoints require TLS. asyncpg uses ``ssl`` rather than
# libpq's ``sslmode`` URL parameter, so translate it before creating the engine.
if database_url.host and (
    database_url.host.endswith(".supabase.co")
    or database_url.host.endswith(".pooler.supabase.com")
):
    sslmode = database_url.query.get("sslmode", "require")
    database_url = database_url.difference_update_query(["sslmode"])
    connect_args["ssl"] = sslmode

database_url = database_url.set(drivername="postgresql+asyncpg")

engine = create_async_engine(
    database_url,
    pool_pre_ping=True,
    connect_args=connect_args,
    hide_parameters=True,
)
session_factory = async_sessionmaker(engine, expire_on_commit=False)


async def get_session() -> AsyncIterator[AsyncSession]:
    async with session_factory() as session:
        yield session
