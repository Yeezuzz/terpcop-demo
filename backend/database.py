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

# Supabase CLI emits a generic postgresql:// URL; async SQLAlchemy needs the asyncpg driver.
database_url = make_url(database_url).set(drivername="postgresql+asyncpg")

engine = create_async_engine(database_url, pool_pre_ping=True)
session_factory = async_sessionmaker(engine, expire_on_commit=False)


async def get_session() -> AsyncIterator[AsyncSession]:
    async with session_factory() as session:
        yield session
