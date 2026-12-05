import logging
from contextlib import asynccontextmanager
from typing import AsyncIterator, NoReturn

from fastapi import Depends, FastAPI, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import OperationalError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from database import engine, get_session

logger = logging.getLogger(__name__)


def raise_database_error(exc: SQLAlchemyError) -> NoReturn:
    logger.exception("Database operation failed")
    if isinstance(exc, OperationalError):
        raise HTTPException(
            status_code=503,
            detail="Database unavailable. Check backend logs for connection details.",
        ) from exc
    raise HTTPException(
        status_code=500,
        detail="Database query failed. Check backend logs for details.",
    ) from exc


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    yield
    await engine.dispose()


app = FastAPI(
    telemetry={"logs": False},
    lifespan=lifespan,
)


@app.get("/")
def main():
    return {"message": "Hello World"}


@app.get("/db/ping")
async def database_ping(session: AsyncSession = Depends(get_session)):
    try:
        result = await session.execute(
            text("select :message as message"),
            {"message": "Connected to Supabase PostgreSQL"},
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    return {"message": result.scalar_one()}


@app.get("/users")
async def list_users(session: AsyncSession = Depends(get_session)):
    try:
        result = await session.execute(
            text(
                'SELECT id, username, email, created_at '
                'FROM public."Users" ORDER BY id'
            )
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    return [dict(row) for row in result.mappings().all()]
