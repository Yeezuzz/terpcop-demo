import json
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from decimal import Decimal
from functools import lru_cache
from typing import Annotated, NoReturn
from uuid import UUID

from fastapi import Depends, FastAPI, HTTPException, Query, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, OperationalError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from auth import (
    AuthenticatedProfile,
    VerifiedAuthIdentity,
    get_current_profile,
    get_verified_auth_identity,
    get_verified_auth_user_id,
)
from catalog_commerce import (
    LISTING_SELECT,
    ListingCreate,
    catalog_listing,
    edit_listing,
    profile_id,
    publish,
)
from commerce import Commerce, fail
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
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    username: str = Field(min_length=2, max_length=40)


class UserUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    username: str = Field(min_length=2, max_length=40)


class ListingUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = None
    description: str | None = None
    category: str | None = None
    condition: str | None = None
    size: str | None = None
    drop_id: str | None = None
    selling_type: str | None = None
    asking_price: float | None = Field(default=None, ge=0)
    status: str | None = None


class DirectOfferUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    offered_price: Decimal = Field(gt=0)


class DirectOfferCreate(DirectOfferUpdate):
    buyer_id: int | None = None


async def catalog_caller(
    auth_user_id: UUID = Depends(get_verified_auth_user_id),
) -> UUID:
    return auth_user_id


CatalogSession = Annotated[AsyncSession, Depends(get_session)]
CatalogCaller = Annotated[UUID, Depends(catalog_caller)]


def user_row(row) -> dict:
    """Return a safe public profile without email or the internal Auth UUID."""
    return {
        "id": row["id"],
        "username": row["username"],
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


def drop_row(row) -> dict:
    return {
        "id": row["id"],
        "name": row["name"],
        "date": row["event_date"].isoformat() if row["event_date"] else "TBD",
        "source_url": row["source_url"],
        "status": row["status"],
        "hero_image": row["hero_image"],
        "details": row["details"],
        "is_placeholder": row["is_placeholder"],
    }


@app.get("/drops")
async def list_drops(session: CatalogSession):
    try:
        result = await session.execute(
            text("SELECT * FROM public.drops ORDER BY (status='upcoming') DESC, event_date DESC NULLS LAST, name")
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    return [drop_row(row) for row in result.mappings().all()]


@app.get("/drops/{drop_id}")
async def get_drop(drop_id: str, session: CatalogSession):
    try:
        result = await session.execute(
            text("SELECT * FROM public.drops WHERE id=:id"), {"id": drop_id}
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    row = result.mappings().first()
    if row is None:
        raise HTTPException(status_code=404, detail="Drop not found")
    return drop_row(row)


@app.get("/users")
async def list_users(session: CatalogSession):
    try:
        result = await session.execute(
            text("SELECT id, username, created_at FROM private.public_profiles ORDER BY id")
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    return [user_row(row) for row in result.mappings().all()]


@app.post("/users", status_code=201)
async def create_user(
    user: UserCreate,
    session: CatalogSession,
    identity: VerifiedAuthIdentity = Depends(get_verified_auth_identity),
):
    try:
        await session.execute(
            text("SELECT set_config('request.jwt.claims', :claims, true)"),
            {"claims": json.dumps({"sub": str(identity.auth_user_id)})},
        )
        existing = await session.scalar(
            text('SELECT id FROM public."Users" WHERE auth_user_id=:auth_user_id'),
            {"auth_user_id": identity.auth_user_id},
        )
        if existing is not None:
            raise HTTPException(status_code=409, detail="Marketplace profile already exists")
        result = await session.execute(
            text(
                'INSERT INTO public."Users" (username, email, auth_user_id) '
                "VALUES (:username, :email, :auth_user_id) "
                "RETURNING id, username, created_at"
            ),
            {
                "username": user.username,
                "email": identity.email,
                "auth_user_id": identity.auth_user_id,
            },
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


@app.get("/users/me")
async def get_my_profile(
    session: CatalogSession,
    profile: AuthenticatedProfile = Depends(get_current_profile),
):
    try:
        result = await session.execute(
            text("SELECT id, username, created_at FROM private.public_profiles WHERE id=:id"),
            {"id": profile.profile_id},
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    row = result.mappings().first()
    if row is None:
        raise HTTPException(status_code=404, detail="Profile not found")
    return user_row(row)


@app.get("/users/{user_id}")
async def get_user(user_id: int, session: CatalogSession):
    try:
        result = await session.execute(
            text(
                "SELECT id, username, created_at FROM private.public_profiles "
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
    profile: AuthenticatedProfile = Depends(get_current_profile),
):
    if user_id != profile.profile_id:
        raise HTTPException(status_code=403, detail="Only your own profile can be updated")
    try:
        result = await session.execute(
            text(
                'UPDATE public."Users" SET username=:username '
                'WHERE id=:user_id AND auth_user_id=:auth_user_id '
                "RETURNING id, username, created_at"
            ),
            {
                "username": user.username,
                "user_id": user_id,
                "auth_user_id": profile.auth_user_id,
            },
        )
        row = result.mappings().first()
        if row is None:
            await session.rollback()
            raise HTTPException(status_code=404, detail="User not found")
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(status_code=409, detail="Username is already in use") from exc
    except SQLAlchemyError as exc:
        await session.rollback()
        raise_database_error(exc)
    return user_row(row)


@app.delete("/users/me", status_code=204, response_class=Response)
async def deactivate_current_user(
    profile: AuthenticatedProfile = Depends(get_current_profile),
    session: AsyncSession = Depends(get_session),
):
    try:
        result = await session.execute(
            text(
                'UPDATE public."Users" SET deactivated_at = now() '
                'WHERE id = :profile_id AND auth_user_id = :auth_user_id '
                'AND deactivated_at IS NULL RETURNING id'
            ),
            {
                "profile_id": profile.profile_id,
                "auth_user_id": str(profile.auth_user_id),
            },
        )
        if result.scalar_one_or_none() is None:
            await session.rollback()
            raise HTTPException(status_code=404, detail="Active profile not found")
        await session.commit()
    except SQLAlchemyError as exc:
        await session.rollback()
        raise_database_error(exc)
    return Response(status_code=204)

@app.get("/listings")
async def list_listings(
    session: CatalogSession,
    q: str | None = None,
    category: str | None = None,
    condition: str | None = None,
    selling_type: str | None = None,
    status: str | None = None,
    seller_id: int | None = None,
    drop_id: str | None = None,
    size: str | None = None,
    include_inactive: bool = False,
    limit: int = Query(default=50, ge=1, le=100),
):
    filters = []
    params = {}
    for field, value in (
        ("category", category),
        ("condition", condition),
        ("selling_type", selling_type),
        ("status", status),
        ("seller_id", seller_id),
        ("drop_id", drop_id),
        ("size", size),
    ):
        if value is not None:
            filters.append(f"l.{field} = :{field}")
            params[field] = value
    if not include_inactive:
        filters.append("l.status = 'Available'")
    if q and q.strip():
        for index, term in enumerate(q.lower().split()):
            key = f"q_{index}"
            filters.append(
                f"(l.title ILIKE :{key} OR l.description ILIKE :{key} "
                f"OR l.category ILIKE :{key} OR d.name ILIKE :{key})"
            )
            params[key] = f"%{term}%"
    where_clause = f"WHERE {' AND '.join(filters)}" if filters else ""
    try:
        result = await session.execute(
            text(
                LISTING_SELECT
                + f" {where_clause} ORDER BY l.created_at DESC, l.id DESC LIMIT :limit"
            ),
            {**params, "limit": limit},
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    return [dict(row) for row in result.mappings().all()]


@app.get("/price-suggestions")
async def price_suggestion(
    category: str,
    session: CatalogSession,
    drop_id: str | None = None,
    size: str | None = None,
):
    try:
        result = await session.execute(
            text("""SELECT l.id, l.drop_id, l.size,
                    CASE WHEN c.sale_mode='auction'
                         THEN COALESCE(a.current_bid_cents / 100.0, l.asking_price)
                         ELSE l.asking_price END AS comparable_price
                FROM public."Listings" AS l
                LEFT JOIN commerce.listings AS c ON c.id=l.commerce_listing_id
                LEFT JOIN commerce.auctions AS a ON a.listing_id=c.id
                WHERE l.category=:category
                  AND l.status IN ('Available','Sold','Out of stock')
                  AND l.asking_price > 0"""),
            {"category": category},
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    pool = [row for row in result.mappings().all() if row["comparable_price"] is not None]
    tiers = [
        [row for row in pool if row["drop_id"] == drop_id] if drop_id else [],
        [row for row in pool if row["size"] == size] if size else [],
        pool,
    ]
    samples = next((tier for tier in tiers if len(tier) >= 3), pool)
    amount = None
    if len(samples) >= 3:
        amount = round(sum(float(row["comparable_price"]) for row in samples) / len(samples))
    return {
        "amount": amount,
        "sample_count": len(samples),
        "sample_listing_ids": [row["id"] for row in samples],
    }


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



@app.delete("/listings/{listing_id}", status_code=204, response_class=Response)
async def delete_listing(
    listing_id: int,
    profile: AuthenticatedProfile = Depends(get_current_profile),
    session: AsyncSession = Depends(get_session),
):
    try:
        owned = await session.execute(
            text(
                'SELECT id FROM public."Listings" '
                'WHERE id = :listing_id AND seller_id = :seller_id'
            ),
            {"listing_id": listing_id, "seller_id": profile.profile_id},
        )
        if owned.mappings().first() is None:
            raise HTTPException(status_code=404, detail="Listing not found")

        offers = await session.execute(
            text(
                'SELECT 1 FROM public."DirectOffers" '
                'WHERE listing_id = :listing_id LIMIT 1'
            ),
            {"listing_id": listing_id},
        )
        if offers.first() is not None:
            raise HTTPException(
                status_code=409,
                detail="Listing cannot be deleted while offers reference it",
            )

        deleted = await session.execute(
            text(
                'DELETE FROM public."Listings" '
                'WHERE id = :listing_id AND seller_id = :seller_id RETURNING id'
            ),
            {"listing_id": listing_id, "seller_id": profile.profile_id},
        )
        if deleted.scalar_one_or_none() is None:
            await session.rollback()
            raise HTTPException(status_code=404, detail="Listing not found")
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(
            status_code=409,
            detail="Listing cannot be deleted while offers reference it",
        ) from exc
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
@app.delete("/directOffers/{offer_id}", status_code=204, response_class=Response)
async def delete_direct_offer(
    offer_id: int,
    profile: AuthenticatedProfile = Depends(get_current_profile),
    session: AsyncSession = Depends(get_session),
):
    try:
        existing = await session.execute(
            text(
                'SELECT id, status FROM public."DirectOffers" '
                'WHERE id = :offer_id AND buyer_id = :buyer_id'
            ),
            {"offer_id": offer_id, "buyer_id": profile.profile_id},
        )
        offer = existing.mappings().first()
        if offer is None:
            raise HTTPException(status_code=404, detail="Offer not found")
        if offer["status"] != "Pending":
            raise HTTPException(status_code=409, detail="Only pending offers can be deleted")

        deleted = await session.execute(
            text(
                'DELETE FROM public."DirectOffers" '
                'WHERE id = :offer_id AND buyer_id = :buyer_id '
                "AND status = 'Pending' RETURNING id"
            ),
            {"offer_id": offer_id, "buyer_id": profile.profile_id},
        )
        if deleted.scalar_one_or_none() is None:
            await session.rollback()
            raise HTTPException(status_code=409, detail="Only pending offers can be deleted")
        await session.commit()
    except SQLAlchemyError as exc:
        await session.rollback()
        raise_database_error(exc)
    return Response(status_code=204)


@lru_cache
def service():
    return Commerce(commerce_engine(), auth=UUID)


class Bid(BaseModel):
    model_config = ConfigDict(extra="forbid")
    amount_cents: int = Field(strict=True, ge=1, le=2147483647)


@app.get("/auctions/{listing_id}")
def auction(
    listing_id: UUID,
    profile: AuthenticatedProfile = Depends(get_current_profile),
):
    return service().read(listing_id, str(profile.auth_user_id))


@app.post("/auctions/{listing_id}/bids")
def bid(
    listing_id: UUID,
    body: Bid,
    profile: AuthenticatedProfile = Depends(get_current_profile),
):
    return service().bid(listing_id, body.amount_cents, str(profile.auth_user_id))


@app.post("/auctions/{listing_id}/finalize")
def finalize(
    listing_id: UUID,
    profile: AuthenticatedProfile = Depends(get_current_profile),
):
    return service().finalize(listing_id, str(profile.auth_user_id))


@app.post("/listings/{listing_id}/buy")
def buy(
    listing_id: UUID,
    profile: AuthenticatedProfile = Depends(get_current_profile),
):
    purchase = service().acquire(listing_id, False, str(profile.auth_user_id))
    return service().get_pickup(purchase["id"], str(profile.auth_user_id))


@app.post("/listings/{listing_id}/claim")
def claim(
    listing_id: UUID,
    profile: AuthenticatedProfile = Depends(get_current_profile),
):
    purchase = service().acquire(listing_id, True, str(profile.auth_user_id))
    return service().get_pickup(purchase["id"], str(profile.auth_user_id))


@app.get("/purchases/{purchase_id}")
def purchase(
    purchase_id: UUID,
    profile: AuthenticatedProfile = Depends(get_current_profile),
):
    return service().checkout(purchase_id, str(profile.auth_user_id))


@app.get("/listings/{listing_id}/pickup")
def pickup(
    listing_id: UUID,
    profile: AuthenticatedProfile = Depends(get_current_profile),
):
    return service().pickup(listing_id, str(profile.auth_user_id))


@app.post("/purchases/{purchase_id}/checkout")
def checkout(
    purchase_id: UUID,
    profile: AuthenticatedProfile = Depends(get_current_profile),
):
    return service().checkout(purchase_id, str(profile.auth_user_id), submit=True)


@app.get("/me/pickups")
def list_my_pickups(profile: AuthenticatedProfile = Depends(get_current_profile)):
    return service().list_pickups(str(profile.auth_user_id))


@app.get("/pickups/{pickup_id}")
def get_pickup(
    pickup_id: UUID,
    profile: AuthenticatedProfile = Depends(get_current_profile),
):
    return service().get_pickup(pickup_id, str(profile.auth_user_id))
