import asyncio
import logging
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress
from decimal import Decimal
from functools import lru_cache
from typing import Annotated, NoReturn
from uuid import UUID

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, OperationalError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from catalog_commerce import (
    ListingCreate,
    catalog_listing,
    catalog_row,
    edit_listing,
    listing_select,
    profile_id,
    publish,
)
from commerce import Commerce, authenticate, fail
from commerce import engine as commerce_engine
from database import dispose_engine, get_engine, get_session
from gemini_listings import (
    MAX_FACTS,
    ProviderUnavailable,
    bounded_body,
    draft_listing,
    read_photo,
)
from listing_photos import publish_gallery, read_gallery, sweep_pending
from listing_prices import PriceInput, price_listing
from retail_comparisons import has_retail_comparisons, issue_comparison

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
    cleanup = (
        asyncio.create_task(sweep_pending())
        if os.getenv("SUPABASE_SECRET_KEY")
        and not os.environ["SUPABASE_SECRET_KEY"].startswith("replace-")
        else None
    )
    try:
        yield
    finally:
        if cleanup:
            cleanup.cancel()
            with suppress(asyncio.CancelledError):
                await cleanup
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


class DirectOfferUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    offered_price: Decimal = Field(gt=0)


class DirectOfferCreate(DirectOfferUpdate):
    buyer_id: int | None = None


def catalog_caller(authorization: str | None = Header(default=None)) -> UUID:
    return authenticate(authorization)


CatalogSession = Annotated[AsyncSession, Depends(get_session)]
CatalogCaller = Annotated[UUID, Depends(catalog_caller)]


async def linked_seller(caller: CatalogCaller, session: CatalogSession) -> int:
    try:
        async with session.begin():
            return await profile_id(session, caller)
    except SQLAlchemyError as exc:
        raise_database_error(exc)


LinkedSeller = Annotated[int, Depends(linked_seller)]
gemini_slots = asyncio.Semaphore(4)


@app.post("/drafts")
async def create_photo_draft(
    request: Request, response: Response, _seller: LinkedSeller
):
    response.headers["Cache-Control"] = "no-store"
    if gemini_slots.locked():
        fail(429, "Photo drafting is busy. Try again shortly.")
    try:
        async with gemini_slots:
            photo, facts = await read_photo(request)
            return await draft_listing(photo, facts)
    except ProviderUnavailable:
        fail(
            503,
            "Live drafting is unavailable. Try again or enter the details yourself.",
        )


@app.post("/price-suggestions")
async def check_listing_prices(
    request: Request, response: Response, seller: LinkedSeller
):
    response.headers["Cache-Control"] = "no-store"
    if gemini_slots.locked():
        fail(429, "Price lookup is busy. Try again shortly.")
    try:
        async with gemini_slots:
            async with asyncio.timeout(8):
                data = bytearray()
                async for chunk in bounded_body(request, MAX_FACTS):
                    data.extend(chunk)
            item = PriceInput.model_validate_json(data)
            quote = await price_listing(item)
        comparison = issue_comparison(item, seller, quote["sources"])
        if comparison:
            try:
                async with AsyncSession(get_engine()) as session:
                    if await has_retail_comparisons(session):
                        quote["comparison"] = comparison
            except SQLAlchemyError:
                logger.warning("Could not check retail comparison availability")
        return quote
    except ValidationError:
        fail(422, "Check the item identity, category and condition.")
    except TimeoutError:
        fail(408, "Price request timed out. Try again.")
    except ProviderUnavailable:
        fail(
            503,
            "Retail lookup unavailable.",
        )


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


@app.get("/me")
async def current_profile(session: CatalogSession, caller: CatalogCaller):
    try:
        user_id = await profile_id(session, caller)
        username = await session.scalar(
            text('SELECT username FROM public."Users" WHERE id=:id'), {"id": user_id}
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    return {"id": user_id, "username": username}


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
    # Expiry changes discovery only. Details and history use separate queries.
    filters = ["(a.deadline IS NULL OR a.deadline > statement_timestamp())"]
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
    where_clause = f"WHERE {' AND '.join(filters)}"
    try:
        result = await session.execute(
            text(
                await listing_select(session)
                + f" {where_clause} ORDER BY l.created_at DESC, l.id DESC"
            ),
            params,
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    return [catalog_row(row) for row in result.mappings().all()]


@app.get("/users/{user_id}/listings")
async def list_user_listings(user_id: int, session: CatalogSession):
    try:
        result = await session.execute(
            text(
                await listing_select(session)
                + " WHERE l.seller_id=:user_id ORDER BY l.created_at DESC, l.id DESC"
            ),
            {"user_id": user_id},
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    return [catalog_row(row) for row in result.mappings().all()]


gallery_slots = asyncio.Semaphore(4)


@app.post("/listings/with-photos", status_code=201)
async def create_photo_listing(
    request: Request,
    caller: CatalogCaller,
    session: CatalogSession,
    _seller: LinkedSeller,
):
    if gallery_slots.locked():
        fail(429, "Photo publishing is busy. Retry shortly.")
    try:
        async with gallery_slots:
            listing, draft, images, cover_sha256 = await read_gallery(request)
            return await publish_gallery(
                session, caller, listing, draft, images, cover_sha256
            )
    except (httpx.HTTPError, TimeoutError):
        fail(503, "Photo storage failed. Your draft is still here. Retry publishing.")
    except IntegrityError as exc:
        raise HTTPException(400, "Listing references or values are invalid") from exc
    except SQLAlchemyError as exc:
        raise_database_error(exc)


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


def history_row(purchase, listing, seller_names):
    """One buyer-history entry. The pickup card is keyed by the catalog ID."""
    return {
        "purchase_id": purchase["id"],
        "listing_id": listing["id"] if listing else None,
        "pickup_id": listing["id"] if listing else None,
        "title": listing["title"] if listing else "Listing unavailable",
        "photos": listing["photos"] if listing else [],
        "listing_status": listing["status"] if listing else None,
        "seller_name": seller_names.get(listing["seller_id"]) if listing else None,
        **{
            key: purchase[key]
            for key in (
                "amount_cents",
                "source",
                "payment_label",
                "pickup_location",
                "pickup_start",
                "pickup_end",
                "created_at",
            )
        },
    }


@app.get("/me/purchases")
async def my_purchases(
    session: CatalogSession, authorization: str | None = Header(default=None)
):
    """Read-only buyer history: fixed buys, free claims and auctions won."""
    purchases = await run_in_threadpool(service().purchases, authorization)
    if not purchases:
        return []
    try:
        listings = await session.execute(
            text(
                await listing_select(session)
                + " WHERE l.commerce_listing_id = ANY(:ids)"
            ),
            {"ids": [purchase["listing_id"] for purchase in purchases]},
        )
        catalog = {
            row["commerce_listing_id"]: catalog_row(row)
            for row in listings.mappings().all()
        }
        sellers = await session.execute(
            text(
                "SELECT id, username FROM private.public_profiles WHERE id = ANY(:ids)"
            ),
            {"ids": list({listing["seller_id"] for listing in catalog.values()})},
        )
        seller_names = {row.id: row.username for row in sellers}
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    return [
        history_row(purchase, catalog.get(purchase["listing_id"]), seller_names)
        for purchase in purchases
    ]


@app.get("/purchases/{purchase_id}")
def purchase(purchase_id: UUID, authorization: str | None = Header(default=None)):
    return service().checkout(purchase_id, authorization)


@app.get("/listings/{listing_id}/pickup")
def pickup(listing_id: UUID, authorization: str | None = Header(default=None)):
    return service().pickup(listing_id, authorization, include_profiles=True)


@app.post("/purchases/{purchase_id}/checkout")
def checkout(purchase_id: UUID, authorization: str | None = Header(default=None)):
    return service().checkout(purchase_id, authorization, submit=True)
