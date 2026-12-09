import asyncio

import pytest
from sqlalchemy import create_engine, event, text
from sqlalchemy.pool import QueuePool

import commerce
import database

POOLER_URL = (
    "postgresql://app.ref:placeholder@aws-0-test.pooler.supabase.com:6543/postgres"
)


@pytest.fixture
def pooler_env(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", POOLER_URL)
    for name in ("DB_POOL_SIZE", "DB_MAX_OVERFLOW", "DB_POOL_TIMEOUT"):
        monkeypatch.delenv(name, raising=False)
    database.get_engine.cache_clear()
    yield monkeypatch
    database.get_engine.cache_clear()


def test_catalog_engine_is_small_and_pooler_safe(pooler_env):
    engine = database.get_engine()
    try:
        pool = engine.sync_engine.pool
        assert pool.size() == 5
        assert pool._max_overflow == 5
        assert pool._timeout == 30
        assert pool._recycle == 300
        assert not pool._pre_ping
        _, params = engine.sync_engine.dialect.create_connect_args(
            engine.sync_engine.url
        )
        assert params["port"] == 6543
        assert params["prepared_statement_cache_size"] == 0
    finally:
        asyncio.run(engine.dispose())


def capture_connect(engine):
    """Record the driver's connect arguments and stop before any network call."""
    seen = {}

    @event.listens_for(engine, "do_connect")
    def stop(dialect, conn_rec, cargs, cparams):
        seen.update(cparams)
        raise ConnectionRefusedError("stop before the network")

    return seen


def test_catalog_engine_turns_off_asyncpg_statement_cache(pooler_env):
    engine = database.get_engine()
    seen = capture_connect(engine.sync_engine)

    async def try_connect():
        try:
            with pytest.raises(ConnectionRefusedError):
                async with engine.connect():
                    pass
        finally:
            await engine.dispose()

    asyncio.run(try_connect())
    assert seen["statement_cache_size"] == 0
    assert seen["prepared_statement_cache_size"] == 0
    assert seen["ssl"] == "require"
    first = seen["prepared_statement_name_func"]()
    assert first.startswith("__asyncpg_")
    assert first != seen["prepared_statement_name_func"]()


def test_commerce_engine_is_small_and_pooler_safe(pooler_env):
    engine = commerce.engine()
    try:
        assert engine.pool.size() == 5
        assert engine.pool._max_overflow == 5
        assert engine.pool._recycle == 300
        assert engine.url.query["sslmode"] == "require"
    finally:
        engine.dispose()


def test_commerce_engine_turns_off_psycopg_prepares(pooler_env):
    engine = commerce.engine()
    seen = capture_connect(engine)
    try:
        with pytest.raises(ConnectionRefusedError):
            engine.connect()
    finally:
        engine.dispose()
    assert "prepare_threshold" in seen
    assert seen["prepare_threshold"] is None


def test_pool_size_can_be_tuned(pooler_env):
    pooler_env.setenv("DB_POOL_SIZE", "3")
    pooler_env.setenv("DB_MAX_OVERFLOW", "0")
    engine = commerce.engine()
    try:
        assert engine.pool.size() == 3
        assert engine.pool._max_overflow == 0
    finally:
        engine.dispose()


@pytest.mark.parametrize("value", ["0", "lots"])
def test_bad_pool_size_fails_fast(pooler_env, value):
    pooler_env.setenv("DB_POOL_SIZE", value)
    with pytest.raises(RuntimeError, match="DB_POOL_SIZE"):
        database.pool_options()


def sqlite_engine(monkeypatch, idle_seconds):
    monkeypatch.setenv("DB_IDLE_PING_SECONDS", str(idle_seconds))
    engine = create_engine("sqlite://", poolclass=QueuePool, pool_size=1)
    pings = []
    real_ping = engine.dialect.do_ping

    def counting_ping(dbapi_connection):
        pings.append(1)
        return real_ping(dbapi_connection)

    monkeypatch.setattr(engine.dialect, "do_ping", counting_ping)
    return database.ping_after_idle(engine), pings


def test_warm_connections_skip_the_ping(monkeypatch):
    engine, pings = sqlite_engine(monkeypatch, 30)
    for _ in range(3):
        with engine.connect() as conn:
            conn.execute(text("select 1"))
    assert pings == []


def test_idle_connections_are_pinged(monkeypatch):
    engine, pings = sqlite_engine(monkeypatch, 0)
    for _ in range(3):
        with engine.connect() as conn:
            conn.execute(text("select 1"))
    assert len(pings) == 2


def test_dead_idle_connection_is_replaced(monkeypatch):
    engine, _ = sqlite_engine(monkeypatch, 0)
    with engine.connect() as conn:
        first = conn.connection.dbapi_connection

    def closed(dbapi_connection):
        raise OSError("closed by the pooler")

    monkeypatch.setattr(engine.dialect, "do_ping", closed)
    with engine.connect() as conn:
        assert conn.connection.dbapi_connection is not first
        assert conn.execute(text("select 1")).scalar() == 1


def test_found_tables_are_remembered():
    engine = create_engine("sqlite://")
    calls = []

    class Session:
        bind = engine

        def __init__(self, answer):
            self.answer = answer

        async def scalar(self, statement, params):
            calls.append(params["name"])
            return self.answer

    async def run():
        assert await database.table_exists(Session(True), "commerce.photo_batches")
        assert await database.table_exists(Session(False), "commerce.photo_batches")
        assert not await database.table_exists(Session(False), "commerce.other")
        assert not await database.table_exists(Session(False), "commerce.other")

    asyncio.run(run())
    assert calls == ["commerce.photo_batches", "commerce.other", "commerce.other"]
