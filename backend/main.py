import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from functools import lru_cache
from typing import Annotated, NoReturn
from uuid import UUID

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, OperationalError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from catalog_commerce import (
    LISTING_SELECT,
    ListingCreate,
    catalog_listing,
    edit_listing,
    publish,
)
from commerce import Commerce, authenticate
from commerce import engine as commerce_engine
from database import dispose_engine, get_session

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
    try:
        yield
    finally:
        await dispose_engine()
        if service.cache_info().currsize:
            service().engine.dispose()
            service.cache_clear()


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


class ListingUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = None
    description: str | None = None
    category: str | None = None
    condition: str | None = None
    selling_type: str | None = None
    asking_price: float | None = Field(default=None, ge=0)
    status: str | None = None


def catalog_caller(authorization: str | None = Header(default=None)) -> UUID:
    return authenticate(authorization)


CatalogSession = Annotated[AsyncSession, Depends(get_session)]
CatalogCaller = Annotated[UUID, Depends(catalog_caller)]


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
async def database_ping(session: CatalogSession):
    try:
        result = await session.execute(
            text("select :message as message"),
            {"message": "Connected to Supabase PostgreSQL"},
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    return {"message": result.scalar_one()}


@app.get("/users")
async def list_users(session: CatalogSession):
    try:
        result = await session.execute(text('SELECT * FROM public."Users" ORDER BY id'))
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    return [user_row(row) for row in result.mappings().all()]


@app.post("/users", status_code=201)
async def create_user(user: UserCreate, session: CatalogSession):
    try:
        result = await session.execute(
            text(
                'INSERT INTO public."Users" (username, email) '
                "VALUES (:username, :email) "
                "RETURNING id, username, email, created_at"
            ),
            user.model_dump(),
        )
        row = result.mappings().one()
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(
            status_code=409, detail="A user with those details already exists"
        ) from exc
    except SQLAlchemyError as exc:
        await session.rollback()
        raise_database_error(exc)
    return user_row(row)


@app.get("/users/{user_id}")
async def get_user(user_id: int, session: CatalogSession):
    try:
        result = await session.execute(
            text(
                'SELECT id, username, email, created_at FROM public."Users" '
                "WHERE id = :user_id"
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
    session: CatalogSession,
):
    updates = user.model_dump(exclude_unset=True)
    if not updates:
        raise HTTPException(
            status_code=400, detail="Provide at least one field to update"
        )
    if any(value is None for value in updates.values()):
        raise HTTPException(status_code=400, detail="User fields cannot be null")

    assignments = ", ".join(f"{field} = :{field}" for field in updates)
    try:
        result = await session.execute(
            text(
                f'UPDATE public."Users" SET {assignments} WHERE id = :user_id '
                "RETURNING id, username, email, created_at"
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
        raise HTTPException(
            status_code=409, detail="A user with those details already exists"
        ) from exc
    except SQLAlchemyError as exc:
        await session.rollback()
        raise_database_error(exc)
    return user_row(row)


@app.get("/listings")
async def list_listings(
    session: CatalogSession,
    q: str | None = None,
    category: str | None = None,
    condition: str | None = None,
    selling_type: str | None = None,
    status: str | None = None,
    seller_id: int | None = None,
):
    filters = []
    params = {}
    for field, value in (
        ("category", category),
        ("condition", condition),
        ("selling_type", selling_type),
        ("status", status),
        ("seller_id", seller_id),
    ):
        if value is not None:
            filters.append(f"l.{field} = :{field}")
            params[field] = value
    if q:
        filters.append("(l.title ILIKE :q OR l.description ILIKE :q)")
        params["q"] = f"%{q}%"
    where_clause = f"WHERE {' AND '.join(filters)}" if filters else ""
    try:
        result = await session.execute(
            text(
                LISTING_SELECT
                + f" {where_clause} ORDER BY l.created_at DESC, l.id DESC"
            ),
            params,
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    return [dict(row) for row in result.mappings().all()]


@app.get("/users/{user_id}/listings")
async def list_user_listings(user_id: int, session: CatalogSession):
    try:
        result = await session.execute(
            text(
                LISTING_SELECT
                + " WHERE l.seller_id=:user_id ORDER BY l.created_at DESC, l.id DESC"
            ),
            {"user_id": user_id},
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    return [dict(row) for row in result.mappings().all()]


@app.post("/listings", status_code=201)
async def create_listing(
    listing: ListingCreate,
    caller: CatalogCaller,
    session: CatalogSession,
):
    try:
        async with session.begin():
            return await publish(session, listing, caller)
    except IntegrityError as exc:
        raise HTTPException(
            status_code=400, detail="Listing references or values are invalid"
        ) from exc
    except SQLAlchemyError as exc:
        raise_database_error(exc)


@app.get("/listings/{listing_id}")
async def get_listing(listing_id: int, session: CatalogSession):
    try:
        return await catalog_listing(session, listing_id)
    except SQLAlchemyError as exc:
        raise_database_error(exc)


@app.patch("/listings/{listing_id}")
async def update_listing(
    listing_id: int,
    listing: ListingUpdate,
    caller: CatalogCaller,
    session: CatalogSession,
):
    updates = listing.model_dump(exclude_unset=True)
    if not updates:
        raise HTTPException(
            status_code=400, detail="Provide at least one field to update"
        )
    try:
        async with session.begin():
            return await edit_listing(session, listing_id, updates, caller)
    except IntegrityError as exc:
        raise HTTPException(
            status_code=400, detail="Listing values are invalid"
        ) from exc
    except SQLAlchemyError as exc:
        raise_database_error(exc)


@app.get("/directOffers")
async def list_direct_offers(session: CatalogSession):
    try:
        result = await session.execute(
            text('SELECT * FROM public."DirectOffers" ORDER BY id')
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    return [dict(row) for row in result.mappings().all()]


@lru_cache
def service():
    return Commerce(commerce_engine())


class Bid(BaseModel):
    model_config = ConfigDict(extra="forbid")
    amount_cents: int = Field(strict=True, ge=1, le=2147483647)


@app.get("/auctions/{listing_id}")
def auction(listing_id: UUID, authorization: str | None = Header(default=None)):
    return service().read(listing_id, authorization)


@app.post("/auctions/{listing_id}/bids")
def bid(listing_id: UUID, body: Bid, authorization: str | None = Header(default=None)):
    return service().bid(listing_id, body.amount_cents, authorization)


@app.post("/auctions/{listing_id}/finalize")
def finalize(listing_id: UUID, authorization: str | None = Header(default=None)):
    return service().finalize(listing_id, authorization)


@app.post("/listings/{listing_id}/buy")
def buy(listing_id: UUID, authorization: str | None = Header(default=None)):
    return service().acquire(listing_id, False, authorization)


@app.post("/listings/{listing_id}/claim")
def claim(listing_id: UUID, authorization: str | None = Header(default=None)):
    return service().acquire(listing_id, True, authorization)


@app.get("/purchases/{purchase_id}")
def purchase(purchase_id: UUID, authorization: str | None = Header(default=None)):
    return service().checkout(purchase_id, authorization)


@app.get("/listings/{listing_id}/pickup")
def pickup(listing_id: UUID, authorization: str | None = Header(default=None)):
    return service().pickup(listing_id, authorization)


@app.post("/purchases/{purchase_id}/checkout")
def checkout(purchase_id: UUID, authorization: str | None = Header(default=None)):
    return service().checkout(purchase_id, authorization, submit=True)
