import logging
from contextlib import asynccontextmanager
from typing import AsyncIterator, NoReturn

from pydantic import BaseModel, ConfigDict, Field
from fastapi import Depends, FastAPI, HTTPException, Response
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, OperationalError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from database import engine, get_session
from auth import AuthenticatedProfile, get_current_profile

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


class ListingCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    seller_id: int
    title: str
    description: str | None = None
    category: str
    condition: str
    selling_type: str
    asking_price: float = Field(ge=0)


class ListingUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = None
    description: str | None = None
    category: str | None = None
    condition: str | None = None
    selling_type: str | None = None
    asking_price: float | None = Field(default=None, ge=0)
    status: str | None = None


class DirectOfferCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    buyer_id: int
    offered_price: float = Field(gt=0)


class DirectOfferUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    offered_price: float = Field(gt=0)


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
    q: str | None = None,
    category: str | None = None,
    condition: str | None = None,
    selling_type: str | None = None,
    status: str | None = None,
    seller_id: int | None = None,
    session: AsyncSession = Depends(get_session),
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
            filters.append(f"{field} = :{field}")
            params[field] = value
    if q:
        filters.append("(title ILIKE :q OR description ILIKE :q)")
        params["q"] = f"%{q}%"
    where_clause = f"WHERE {' AND '.join(filters)}" if filters else ""
    try:
        result = await session.execute(
            text(
                'SELECT * FROM public."Listings" '
                f'{where_clause} ORDER BY created_at DESC, id DESC'
            ),
            params,
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    return [dict(row) for row in result.mappings().all()]


@app.get("/users/{user_id}/listings")
async def list_user_listings(user_id: int, session: AsyncSession = Depends(get_session)):
    try:
        result = await session.execute(
            text(
                'SELECT * FROM public."Listings" WHERE seller_id = :user_id '
                'ORDER BY created_at DESC, id DESC'
            ),
            {"user_id": user_id},
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    return [dict(row) for row in result.mappings().all()]


@app.post("/listings", status_code=201)
async def create_listing(
    listing: ListingCreate,
    session: AsyncSession = Depends(get_session),
):
    values = listing.model_dump()
    values["status"] = "Available"
    columns = ", ".join(values)
    parameters = ", ".join(f":{column}" for column in values)
    try:
        result = await session.execute(
            text(
                f'INSERT INTO public."Listings" ({columns}) '
                f'VALUES ({parameters}) RETURNING *'
            ),
            values,
        )
        row = result.mappings().one()
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(status_code=400, detail="Listing references or values are invalid") from exc
    except SQLAlchemyError as exc:
        await session.rollback()
        raise_database_error(exc)
    return dict(row)


@app.get("/listings/{listing_id}")
async def get_listing(listing_id: int, session: AsyncSession = Depends(get_session)):
    try:
        result = await session.execute(
            text('SELECT * FROM public."Listings" WHERE id = :listing_id'),
            {"listing_id": listing_id},
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    row = result.mappings().first()
    if row is None:
        raise HTTPException(status_code=404, detail="Listing not found")
    return dict(row)


@app.patch("/listings/{listing_id}")
async def update_listing(
    listing_id: int,
    listing: ListingUpdate,
    session: AsyncSession = Depends(get_session),
):
    updates = listing.model_dump(exclude_unset=True)
    if not updates:
        raise HTTPException(status_code=400, detail="Provide at least one field to update")
    assignments = ", ".join(f"{field} = :{field}" for field in updates)
    try:
        result = await session.execute(
            text(
                f'UPDATE public."Listings" SET {assignments} WHERE id = :listing_id '
                'RETURNING *'
            ),
            {**updates, "listing_id": listing_id},
        )
        row = result.mappings().first()
        if row is None:
            await session.rollback()
            raise HTTPException(status_code=404, detail="Listing not found")
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(status_code=400, detail="Listing values are invalid") from exc
    except SQLAlchemyError as exc:
        await session.rollback()
        raise_database_error(exc)
    return dict(row)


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
async def list_direct_offers(session: AsyncSession = Depends(get_session)):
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


@app.post("/listings/{listing_id}/offers", status_code=201)
async def create_direct_offer(
    listing_id: int,
    offer: DirectOfferCreate,
    session: AsyncSession = Depends(get_session),
):
    values = {
        "listing_id": listing_id,
        "buyer_id": offer.buyer_id,
        "offered_price": offer.offered_price,
        "status": "Pending",
    }
    try:
        result = await session.execute(
            text(
                'INSERT INTO public."DirectOffers" '
                '(listing_id, buyer_id, offered_price, status) '
                'VALUES (:listing_id, :buyer_id, :offered_price, :status) '
                'RETURNING *'
            ),
            values,
        )
        row = result.mappings().one()
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(status_code=400, detail="Offer references or values are invalid") from exc
    except SQLAlchemyError as exc:
        await session.rollback()
        raise_database_error(exc)
    return dict(row)


@app.get("/listings/{listing_id}/offers")
async def list_listing_offers(
    listing_id: int,
    session: AsyncSession = Depends(get_session),
):
    try:
        result = await session.execute(
            text(
                'SELECT * FROM public."DirectOffers" WHERE listing_id = :listing_id '
                'ORDER BY created_at DESC, id DESC'
            ),
            {"listing_id": listing_id},
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    return [dict(row) for row in result.mappings().all()]


@app.get("/users/{user_id}/offers")
async def list_user_offers(user_id: int, session: AsyncSession = Depends(get_session)):
    try:
        result = await session.execute(
            text(
                'SELECT * FROM public."DirectOffers" WHERE buyer_id = :user_id '
                'ORDER BY created_at DESC, id DESC'
            ),
            {"user_id": user_id},
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    return [dict(row) for row in result.mappings().all()]


@app.get("/directOffers/{offer_id}")
async def get_direct_offer(offer_id: int, session: AsyncSession = Depends(get_session)):
    try:
        result = await session.execute(
            text('SELECT * FROM public."DirectOffers" WHERE id = :offer_id'),
            {"offer_id": offer_id},
        )
    except SQLAlchemyError as exc:
        raise_database_error(exc)
    row = result.mappings().first()
    if row is None:
        raise HTTPException(status_code=404, detail="Offer not found")
    return dict(row)


@app.patch("/directOffers/{offer_id}")
async def update_direct_offer(
    offer_id: int,
    offer: DirectOfferUpdate,
    session: AsyncSession = Depends(get_session),
):
    try:
        result = await session.execute(
            text(
                'UPDATE public."DirectOffers" SET offered_price = :offered_price '
                'WHERE id = :offer_id RETURNING *'
            ),
            {"offer_id": offer_id, "offered_price": offer.offered_price},
        )
        row = result.mappings().first()
        if row is None:
            await session.rollback()
            raise HTTPException(status_code=404, detail="Offer not found")
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(status_code=400, detail="Offer value is invalid") from exc
    except SQLAlchemyError as exc:
        await session.rollback()
        raise_database_error(exc)
    return dict(row)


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
