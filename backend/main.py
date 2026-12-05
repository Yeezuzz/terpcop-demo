from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import Depends, FastAPI
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from database import engine, get_session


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
    result = await session.execute(
        text("select :message as message"),
        {"message": "Connected to Supabase PostgreSQL"},
    )
    return {"message": result.scalar_one()}


@app.get("/users")
async def list_users(session: AsyncSession = Depends(get_session)):
    result = await session.execute(
        text(
            'SELECT id, username, email, created_at '
            'FROM public."Users" ORDER BY id'
        )
    )
    return [dict(row) for row in result.mappings().all()]
