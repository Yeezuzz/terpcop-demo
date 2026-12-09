import os
import time
import weakref
from collections.abc import AsyncIterator
from functools import lru_cache
from pathlib import Path
from uuid import uuid4

from dotenv import load_dotenv
from sqlalchemy import event, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import DisconnectionError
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
        # Replace connections before Supavisor or Postgres closes them.
        "pool_recycle": 300,
        # A ping on every checkout costs a round trip per request. Instead,
        # ping_after_idle only checks connections that sat unused for a while.
        "pool_pre_ping": False,
    }


def ping_after_idle(engine):
    """Check a pooled connection before use only if it sat idle.

    A busy demo reuses warm connections with no extra round trip. A connection
    idle for DB_IDLE_PING_SECONDS (default 30) is pinged first and, if the
    pooler dropped it, replaced instead of failing the request.
    """
    idle_limit = env_int("DB_IDLE_PING_SECONDS", 30, 0)

    @event.listens_for(engine, "checkin")
    def mark_idle(dbapi_connection, record):
        record.info["idle_since"] = time.monotonic()

    @event.listens_for(engine, "checkout")
    def ping_if_idle(dbapi_connection, record, proxy):
        idle_since = record.info.pop("idle_since", None)
        if idle_since is None or time.monotonic() - idle_since < idle_limit:
            return
        try:
            alive = engine.dialect.do_ping(dbapi_connection)
        except Exception as exc:
            raise DisconnectionError("Pooled connection was closed") from exc
        if alive is False:
            raise DisconnectionError("Pooled connection was closed")

    return engine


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
    engine = create_async_engine(
        url.set(drivername="postgresql+asyncpg").update_query_dict(
            {"prepared_statement_cache_size": "0"}
        ),
        connect_args=connect_args,
        hide_parameters=True,
        **pool_options(),
    )
    ping_after_idle(engine.sync_engine)
    return engine


_found_tables = weakref.WeakKeyDictionary()


async def table_exists(session, name):
    """Return whether a table exists, remembering a yes for this engine.

    Optional tables (photo batches, retail comparisons) are checked on many
    requests. A table that exists stays, so only a missing one is asked again.
    """
    engine = (
        session.bind.sync_engine
        if hasattr(session.bind, "sync_engine")
        else session.bind
    )
    found = _found_tables.setdefault(engine, set())
    if name in found:
        return True
    exists = bool(
        await session.scalar(
            text("SELECT to_regclass(:name) IS NOT NULL"), {"name": name}
        )
    )
    if exists:
        found.add(name)
    return exists


async def dispose_engine():
    if get_engine.cache_info().currsize:
        await get_engine().dispose()
        get_engine.cache_clear()


async def get_session() -> AsyncIterator[AsyncSession]:
    session_factory = async_sessionmaker(get_engine(), expire_on_commit=False)
    async with session_factory() as session:
        yield session
