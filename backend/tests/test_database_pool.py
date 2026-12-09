import asyncio

import pytest
from sqlalchemy import event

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
        assert pool._pre_ping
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
