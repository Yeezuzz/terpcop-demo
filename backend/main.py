import json
import logging
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from decimal import Decimal
from functools import lru_cache
from typing import Annotated, NoReturn
from uuid import UUID

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, OperationalError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from catalog_commerce import (
    LISTING_SELECT,
    ListingCreate,
    catalog_listing,
    edit_listing,
    profile_for_auth_user,
    profile_id,
    publish,
)
from commerce import Commerce, authenticate, authenticate_user, fail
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


class ProfileCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    username: str = Field(min_length=2, max_length=40)


class ListingUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = None
    description: str | None = None
    category: str | None = None
    condition: str | None = None
    selling_type: str | None = None
    asking_price: float | None = Field(default=None, ge=0)
    status: str | None = None


class DirectOfferUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    offered_price: Decimal = Field(gt=0)


class DirectOfferCreate(DirectOfferUpdate):
    buyer_id: int | None = None


def catalog_caller(authorization: str | None = Header(default=None)) -> UUID:
    return authenticate(authorization)


def current_auth_user(authorization: str | None = Header(default=None)) -> dict:
    return authenticate_user(authorization)


async def delete_storage_objects(paths: list[str], authorization: str | None) -> None:
    if not paths:
        return
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Bearer token required")
    key = os.getenv("SUPABASE_PUBLISHABLE_KEY") or os.getenv("SUPABASE_ANON_KEY")
    if not key:
        raise HTTPException(status_code=503, detail="Supabase Storage is not configured")
    try:
        async with httpx.AsyncClient(timeout=8) as client:
            response = await client.delete(
                os.environ["SUPABASE_URL"].rstrip("/") + "/storage/v1/object/listing-photos",
                headers={"Authorization": authorization, "apikey": key},
                json={"prefixes": paths},
            )
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=503, detail="Supabase Storage is unavailable; retry deletion") from exc
    if response.status_code not in (200, 204, 404):
        raise HTTPException(status_code=503, detail="Supabase Storage could not delete the listing photos; retry deletion")


CatalogSession = Annotated[AsyncSession, Depends(get_session)]
CatalogCaller = Annotated[UUID, Depends(catalog_caller)]
AuthUser = Annotated[dict, Depends(current_auth_user)]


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


@app.get("/profiles/me")
@app.get("/me", include_in_schema=False)
async def get_current_profile(
    session: CatalogSession,
    caller: CatalogCaller,
):
    try:
        row = await profile_for_auth_user(session, caller)
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    if row is None:
        raise HTTPException(status_code=404, detail="Marketplace profile not found")
    return {"id": row["id"], "username": row["username"], "created_at": row["created_at"]}


@app.post("/profiles", status_code=201)
async def create_current_profile(
    body: ProfileCreate,
    response: Response,
    session: CatalogSession,
    auth_user: AuthUser,
):
    if not auth_user.get("email") or not auth_user.get("email_verified"):
        raise HTTPException(status_code=403, detail="Confirm your Supabase email before creating a marketplace profile")
    try:
        async with session.begin():
            await session.execute(
                text("SELECT set_config('request.jwt.claims', :claims, true)"),
                {"claims": json.dumps({"sub": str(auth_user["id"])})},
            )
            existing = (
                await session.execute(
                    text('SELECT id, username, created_at FROM public."Users" WHERE auth_user_id=:id FOR UPDATE'),
                    {"id": auth_user["id"]},
                )
            ).mappings().first()
            already_existed = existing is not None
            if existing is None:
                existing = (
                    await session.execute(
                        text("""INSERT INTO public.\"Users\" (auth_user_id, username, email)
                            VALUES (:id, :username, :email)
                            ON CONFLICT (auth_user_id) WHERE auth_user_id IS NOT NULL DO NOTHING
                            RETURNING id, username, created_at"""),
                        {"id": auth_user["id"], "username": body.username, "email": auth_user["email"]},
                    )
                ).mappings().first()
                if existing is None:
                    existing = (
                        await session.execute(
                            text('SELECT id, username, created_at FROM public."Users" WHERE auth_user_id=:id FOR UPDATE'),
                            {"id": auth_user["id"]},
                        )
                    ).mappings().first()
                    if existing is None:
                        raise HTTPException(
                            status_code=409,
                            detail="Profile could not be created; an existing legacy profile requires verified administrator linking",
                        )
                    already_existed = True
            if existing["username"] != body.username:
                raise HTTPException(status_code=409, detail="A marketplace profile already exists for this account")
            if already_existed:
                response.status_code = 200
            return {"id": existing["id"], "username": existing["username"], "created_at": existing["created_at"]}
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(
            status_code=409,
            detail="Username or email already exists; legacy profiles are never linked by email",
        ) from exc
    except SQLAlchemyError as exc:
        await session.rollback()
        raise_database_error(exc)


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
    rows = result.mappings().all()
    return [await catalog_listing(session, row["id"]) for row in rows]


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
    rows = result.mappings().all()
    return [await catalog_listing(session, row["id"]) for row in rows]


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
    if "status" in updates:
        raise HTTPException(status_code=409, detail="Listing status is managed by marketplace actions")
    try:
        async with session.begin():
            return await edit_listing(session, listing_id, updates, caller)
    except IntegrityError as exc:
        raise HTTPException(
            status_code=400, detail="Listing values are invalid"
        ) from exc
    except SQLAlchemyError as exc:
        raise_database_error(exc)


async def lock_listing_for_mutation(session: AsyncSession, listing_id: int):
    initial = (
        await session.execute(
            text('SELECT id, seller_id, status, commerce_listing_id FROM public."Listings" WHERE id=:id'),
            {"id": listing_id},
        )
    ).mappings().first()
    if initial is None:
        fail(404, "Listing not found")
    commerce_id = initial["commerce_listing_id"]
    if commerce_id is not None:
        # Match bid/finalize lock order: auction, commerce listing, catalog row.
        await session.execute(
            text("SELECT listing_id FROM commerce.auctions WHERE listing_id=:id FOR UPDATE"),
            {"id": commerce_id},
        )
        commerce_row = (
            await session.execute(
                text("SELECT id, status FROM commerce.listings WHERE id=:id FOR UPDATE"),
                {"id": commerce_id},
            )
        ).mappings().first()
        if commerce_row is None:
            fail(404, "Commerce listing not found")
    row = (
        await session.execute(
            text('SELECT id, seller_id, status, commerce_listing_id FROM public."Listings" WHERE id=:id FOR UPDATE'),
            {"id": listing_id},
        )
    ).mappings().first()
    if row is None:
        fail(404, "Listing not found")
    return row, commerce_row if commerce_id is not None else None


async def listing_has_activity(session: AsyncSession, listing_id: int, commerce_id):
    offer = await session.scalar(
        text('SELECT EXISTS(SELECT 1 FROM public."DirectOffers" WHERE listing_id=:id)'),
        {"id": listing_id},
    )
    if offer:
        return True
    if commerce_id is None:
        return False
    return bool(await session.scalar(
        text("""SELECT EXISTS(SELECT 1 FROM commerce.bids WHERE listing_id=:id)
            OR EXISTS(SELECT 1 FROM commerce.purchases WHERE listing_id=:id)"""),
        {"id": commerce_id},
    ))


@app.delete("/listings/{listing_id}")
async def delete_listing(
    listing_id: int,
    session: CatalogSession,
    caller: CatalogCaller,
    authorization: str | None = Header(default=None),
):
    try:
        async with session.begin():
            profile = await profile_id(session, caller)
            row, _commerce_row = await lock_listing_for_mutation(session, listing_id)
            if row["seller_id"] != profile:
                fail(403, "Only the seller can delete this listing")
            commerce_id = row["commerce_listing_id"]
            active = await listing_has_activity(session, listing_id, commerce_id)
            if active:
                if commerce_id is not None:
                    await session.execute(
                        text("UPDATE commerce.listings SET status='archived' WHERE id=:id AND status<>'archived'"),
                        {"id": commerce_id},
                    )
                else:
                    await session.execute(
                        text('UPDATE public."Listings" SET status=\'Archived\' WHERE id=:id'),
                        {"id": listing_id},
                    )
                return {"listing_id": listing_id, "status": "archived"}

            paths = list((await session.execute(
                text("SELECT storage_path FROM public.listing_photos WHERE listing_id=:id ORDER BY position"),
                {"id": listing_id},
            )).scalars())
            await delete_storage_objects(paths, authorization)
            await session.execute(text('DELETE FROM public."Listings" WHERE id=:id'), {"id": listing_id})
            if commerce_id is not None:
                await session.execute(text("DELETE FROM commerce.auctions WHERE listing_id=:id"), {"id": commerce_id})
                await session.execute(text("DELETE FROM commerce.listings WHERE id=:id"), {"id": commerce_id})
            return {"listing_id": listing_id, "status": "deleted"}
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(status_code=409, detail="Listing has related marketplace activity and was not deleted") from exc
    except SQLAlchemyError as exc:
        await session.rollback()
        raise_database_error(exc)


@app.delete("/listings/{listing_id}/photos/{photo_id}", status_code=204)
async def delete_listing_photo(
    listing_id: int,
    photo_id: UUID,
    session: CatalogSession,
    caller: CatalogCaller,
    authorization: str | None = Header(default=None),
):
    try:
        async with session.begin():
            profile = await profile_id(session, caller)
            row, _ = await lock_listing_for_mutation(session, listing_id)
            if row["seller_id"] != profile:
                fail(403, "Only the seller can delete listing photos")
            if await listing_has_activity(session, listing_id, row["commerce_listing_id"]):
                fail(409, "Photos on listings with marketplace activity are retained")
            photo = (
                await session.execute(
                    text("SELECT id, storage_path, position FROM public.listing_photos WHERE id=:photo AND listing_id=:listing"),
                    {"photo": photo_id, "listing": listing_id},
                )
            ).mappings().first()
            if photo is None:
                return Response(status_code=204)
            await delete_storage_objects([photo["storage_path"]], authorization)
            await session.execute(text("DELETE FROM public.listing_photos WHERE id=:id"), {"id": photo_id})
            following = (
                await session.execute(
                    text("SELECT id, position FROM public.listing_photos WHERE listing_id=:listing AND position>:position ORDER BY position"),
                    {"listing": listing_id, "position": photo["position"]},
                )
            ).mappings().all()
            # Move each next row into the vacancy left by the previous one;
            # this preserves the immediate UNIQUE(listing_id, position) check.
            for item in following:
                await session.execute(
                    text("UPDATE public.listing_photos SET position=:position WHERE id=:id"),
                    {"position": item["position"] - 1, "id": item["id"]},
                )
    except SQLAlchemyError as exc:
        await session.rollback()
        raise_database_error(exc)
    return Response(status_code=204)


@app.get("/directOffers")
async def list_direct_offers(session: CatalogSession, caller: CatalogCaller):
    try:
        await profile_id(session, caller)
        result = await session.execute(
            text('SELECT * FROM public."DirectOffers" ORDER BY id')
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    return [dict(row) for row in result.mappings().all()]


@app.post("/listings/{listing_id}/offers", status_code=201)
async def create_direct_offer(
    listing_id: int,
    offer: DirectOfferCreate,
    session: CatalogSession,
    caller: CatalogCaller,
):
    try:
        async with session.begin():
            buyer_id = await profile_id(session, caller)
            if offer.buyer_id is not None and offer.buyer_id != buyer_id:
                fail(403, "buyer_id does not match your marketplace profile")
            await session.execute(
                text('SELECT id FROM public."Listings" WHERE id=:id FOR UPDATE'),
                {"id": listing_id},
            )
            listing = await catalog_listing(session, listing_id)
            if listing["seller_id"] == buyer_id:
                fail(403, "Sellers cannot make offers on their own listings")
            if (
                listing["commerce_listing_id"] is not None
                or listing["selling_type"] != "DIRECT"
                or listing["status"] != "Available"
            ):
                fail(409, "Direct offers require an available legacy DIRECT listing")
            result = await session.execute(
                text("""INSERT INTO public."DirectOffers" (listing_id,buyer_id,offered_price,status)
                    VALUES (:listing_id,:buyer_id,CAST(:price AS numeric),'Pending') RETURNING *"""),
                {
                    "listing_id": listing_id,
                    "buyer_id": buyer_id,
                    "price": offer.offered_price,
                },
            )
            return dict(result.mappings().one())
    except IntegrityError as exc:
        if getattr(exc.orig, "sqlstate", None) == "23505":
            raise HTTPException(
                409, "Buyer already has an active offer for this listing"
            ) from exc
        raise HTTPException(400, "Offer references or values are invalid") from exc
    except SQLAlchemyError as exc:
        raise_database_error(exc)


@app.get("/listings/{listing_id}/offers")
async def list_listing_offers(
    listing_id: int, session: CatalogSession, caller: CatalogCaller
):
    try:
        await profile_id(session, caller)
        result = await session.execute(
            text(
                'SELECT * FROM public."DirectOffers" WHERE listing_id=:id ORDER BY created_at DESC,id DESC'
            ),
            {"id": listing_id},
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    return [dict(row) for row in result.mappings()]


@app.get("/users/{user_id}/offers")
async def list_user_offers(
    user_id: int, session: CatalogSession, caller: CatalogCaller
):
    try:
        if await profile_id(session, caller) != user_id:
            fail(403, "Only the buyer can list offers by buyer profile")
        result = await session.execute(
            text(
                'SELECT * FROM public."DirectOffers" WHERE buyer_id=:id ORDER BY created_at DESC,id DESC'
            ),
            {"id": user_id},
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    return [dict(row) for row in result.mappings()]


@app.get("/directOffers/{offer_id}")
async def get_direct_offer(
    offer_id: int, session: CatalogSession, caller: CatalogCaller
):
    try:
        await profile_id(session, caller)
        result = await session.execute(
            text('SELECT * FROM public."DirectOffers" WHERE id=:id'), {"id": offer_id}
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    row = result.mappings().first()
    if row is None:
        fail(404, "Offer not found")
    return dict(row)


@app.patch("/directOffers/{offer_id}")
async def update_direct_offer(
    offer_id: int,
    offer: DirectOfferUpdate,
    session: CatalogSession,
    caller: CatalogCaller,
):
    try:
        async with session.begin():
            buyer_id = await profile_id(session, caller)
            result = await session.execute(
                text("""UPDATE public."DirectOffers" AS o SET offered_price=CAST(:price AS numeric),updated_at=now()
                    FROM public."Listings" AS l
                    WHERE o.id=:id AND o.buyer_id=:buyer AND o.status='Pending' AND l.id=o.listing_id
                      AND l.commerce_listing_id IS NULL AND l.status='Available' AND l.selling_type='DIRECT'
                    RETURNING o.*"""),
                {"id": offer_id, "buyer": buyer_id, "price": offer.offered_price},
            )
            row = result.mappings().first()
            if row is None:
                fail(404, "Editable offer not found")
            return dict(row)
    except IntegrityError as exc:
        raise HTTPException(400, "Offer value is invalid") from exc
    except SQLAlchemyError as exc:
        raise_database_error(exc)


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
