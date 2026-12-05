import logging
from contextlib import asynccontextmanager
from typing import AsyncIterator, NoReturn

from pydantic import BaseModel, ConfigDict
from fastapi import Depends, FastAPI, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, OperationalError, SQLAlchemyError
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


class UserCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: str
    email: str


class UserUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: str | None = None
    email: str | None = None


def user_row(row) -> dict:
    """Return profile fields without exposing the internal Auth UUID."""
    return {
        "id": row["id"],
        "username": row["username"],
        "email": row["email"],
        "created_at": row["created_at"],
    }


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
                'SELECT * '
                'FROM public."Users" ORDER BY id'
            )
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    return [user_row(row) for row in result.mappings().all()]

@app.post("/users", status_code=201)
async def create_user(user: UserCreate, session: AsyncSession = Depends(get_session)):
    try:
        result = await session.execute(
            text(
                'INSERT INTO public."Users" (username, email) '
                'VALUES (:username, :email) '
                'RETURNING id, username, email, created_at'
            ),
            user.model_dump(),
        )
        row = result.mappings().one()
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(status_code=409, detail="A user with those details already exists") from exc
    except SQLAlchemyError as exc:
        await session.rollback()
        raise_database_error(exc)
    return user_row(row)


@app.get("/users/{user_id}")
async def get_user(user_id: int, session: AsyncSession = Depends(get_session)):
    try:
        result = await session.execute(
            text(
                'SELECT id, username, email, created_at FROM public."Users" '
                'WHERE id = :user_id'
            ),
            {"user_id": user_id},
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    row = result.mappings().first()
    if row is None:
        raise HTTPException(status_code=404, detail="User not found")
    return user_row(row)


@app.patch("/users/{user_id}")
async def update_user(
    user_id: int,
    user: UserUpdate,
    session: AsyncSession = Depends(get_session),
):
    updates = user.model_dump(exclude_unset=True)
    if not updates:
        raise HTTPException(status_code=400, detail="Provide at least one field to update")
    if any(value is None for value in updates.values()):
        raise HTTPException(status_code=400, detail="User fields cannot be null")

    assignments = ", ".join(f"{field} = :{field}" for field in updates)
    try:
        result = await session.execute(
            text(
                f'UPDATE public."Users" SET {assignments} WHERE id = :user_id '
                'RETURNING id, username, email, created_at'
            ),
            {**updates, "user_id": user_id},
        )
        row = result.mappings().first()
        if row is None:
            await session.rollback()
            raise HTTPException(status_code=404, detail="User not found")
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(status_code=409, detail="A user with those details already exists") from exc
    except SQLAlchemyError as exc:
        await session.rollback()
        raise_database_error(exc)
    return user_row(row)

@app.get("/listings")
async def list_users(session: AsyncSession = Depends(get_session)):
    try:
        result = await session.execute(
            text(
                'SELECT * '
                'FROM public."Listings" ORDER BY id'
            )
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    return [dict(row) for row in result.mappings().all()]

@app.get("/directOffers")
async def list_users(session: AsyncSession = Depends(get_session)):
    try:
        result = await session.execute(
            text(
                'SELECT * '
                'FROM public."DirectOffers" ORDER BY id'
            )
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    return [dict(row) for row in result.mappings().all()]
