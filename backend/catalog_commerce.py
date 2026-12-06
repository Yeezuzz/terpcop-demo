"""Join Jason's catalog IDs and seller profiles to the commerce transaction model."""

import json
import os
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import text

from commerce import fail

LISTING_SELECT = """
    SELECT l.*, c.classification, c.sale_mode, c.price_cents, a.deadline AS auction_deadline
    FROM public."Listings" AS l
    LEFT JOIN commerce.listings AS c ON c.id = l.commerce_listing_id
    LEFT JOIN commerce.auctions AS a ON a.listing_id = c.id
"""


class ListingCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    seller_id: int | None = None
    title: str
    description: str | None = None
    category: str
    condition: str
    selling_type: str | None = None
    asking_price: Decimal = Field(ge=0, le=Decimal("21474836.47"), decimal_places=2)
    classification: Literal["paid", "giveaway"]
    sale_mode: Literal["auction", "fixed", "claim"]
    pickup_location: str = Field(min_length=1)
    pickup_start: AwareDatetime
    pickup_end: AwareDatetime
    auction_deadline: AwareDatetime | None = None
    photos: list[str] = Field(default_factory=list, max_length=10)

    @property
    def catalog_selling_type(self):
        return "AUCTION" if self.sale_mode == "auction" else "DIRECT"

    @model_validator(mode="after")
    def check_terms(self):
        if self.classification == "giveaway":
            if self.sale_mode != "claim" or self.asking_price != 0:
                raise ValueError("Giveaways must be free claims")
        elif self.sale_mode == "claim" or self.asking_price == 0:
            raise ValueError("Paid listings need a positive auction or fixed price")
        if (self.sale_mode == "auction") != (self.auction_deadline is not None):
            raise ValueError("An auction deadline is required only for auctions")
        if self.pickup_start >= self.pickup_end:
            raise ValueError("Pickup must end after it starts")
        if (
            self.selling_type is not None
            and self.selling_type != self.catalog_selling_type
        ):
            raise ValueError("selling_type must match sale_mode")
        return self


async def profile_id(session, auth_user_id: UUID):
    # All queries on the restricted catalog role see only this request's claims.
    await session.execute(
        text("SELECT set_config('request.jwt.claims', :claims, true)"),
        {"claims": json.dumps({"sub": str(auth_user_id)})},
    )
    seller = await session.scalar(
        text('SELECT id FROM public."Users" WHERE auth_user_id=:id'),
        {"id": auth_user_id},
    )
    if seller is None:
        fail(403, "Supabase account has no linked marketplace profile")
    return seller


async def profile_for_auth_user(session, auth_user_id: UUID):
    await session.execute(
        text("SELECT set_config('request.jwt.claims', :claims, true)"),
        {"claims": json.dumps({"sub": str(auth_user_id)})},
    )
    return (
        await session.execute(
            text('SELECT id, username, email, created_at FROM public."Users" WHERE auth_user_id=:id'),
            {"id": auth_user_id},
        )
    ).mappings().first()


def photo_url(path: str) -> str:
    base = os.environ["SUPABASE_URL"].rstrip("/")
    from urllib.parse import quote

    return f"{base}/storage/v1/object/public/listing-photos/{quote(path, safe='/')}"


async def publish(session, listing: ListingCreate, auth_user_id: UUID):
    seller_id = await profile_id(session, auth_user_id)
    if len(listing.photos) > 10 or any(
        not path.startswith(f"{auth_user_id}/") or ".." in path.split("/")
        for path in listing.photos
    ):
        fail(403, "Photos must belong to the authenticated user")
    if listing.seller_id is not None and listing.seller_id != seller_id:
        fail(403, "seller_id does not match your marketplace profile")
    if listing.auction_deadline is not None:
        now = await session.scalar(text("SELECT clock_timestamp()"))
        if listing.auction_deadline <= now:
            fail(422, "Auction deadline must be in the future")
    values = listing.model_dump()
    values.update(
        seller_id=seller_id,
        auth_user_id=auth_user_id,
        price_cents=int(listing.asking_price * 100),
        selling_type=listing.catalog_selling_type,
    )
    commerce_id = await session.scalar(
        text("""INSERT INTO commerce.listings
            (seller_id,classification,sale_mode,price_cents,status,pickup_location,pickup_start,pickup_end)
            VALUES (:auth_user_id,:classification,:sale_mode,:price_cents,'published',:pickup_location,:pickup_start,:pickup_end)
            RETURNING id"""),
        values,
    )
    values["commerce_listing_id"] = commerce_id
    catalog_id = await session.scalar(
        text("""INSERT INTO public."Listings"
            (seller_id,title,description,category,condition,selling_type,asking_price,status,commerce_listing_id)
            VALUES (:seller_id,:title,:description,:category,:condition,:selling_type,CAST(:asking_price AS numeric),'Available',:commerce_listing_id)
            RETURNING id"""),
        values,
    )
    for position, path in enumerate(listing.photos):
        await session.execute(
            text("""INSERT INTO public.listing_photos (listing_id, storage_path, position)
                VALUES (:listing_id, :path, :position)"""),
            {"listing_id": catalog_id, "path": path, "position": position},
        )
    if listing.sale_mode == "auction":
        await session.execute(
            text("""INSERT INTO commerce.auctions (listing_id,deadline,starting_price_cents)
                VALUES (:commerce_listing_id,:auction_deadline,:price_cents)"""),
            values,
        )
    return await catalog_listing(session, catalog_id)


async def catalog_listing(session, listing_id):
    row = (
        (
            await session.execute(
                text(LISTING_SELECT + " WHERE l.id=:id"), {"id": listing_id}
            )
        )
        .mappings()
        .first()
    )
    if row is None:
        fail(404, "Listing not found")
    result = dict(row)
    photos = (
        await session.execute(
            text("SELECT id, storage_path, position FROM public.listing_photos WHERE listing_id=:id ORDER BY position"),
            {"id": listing_id},
        )
    ).mappings().all()
    result["photos"] = [
        {"id": str(photo["id"]), "url": photo_url(photo["storage_path"]), "position": photo["position"]}
        for photo in photos
    ]
    return result


async def edit_listing(session, listing_id, updates, auth_user_id):
    seller_id = await profile_id(session, auth_user_id)
    listing = await catalog_listing(session, listing_id)
    if listing["seller_id"] != seller_id:
        fail(403, "Only the seller can edit this listing")

    commerce_id = listing["commerce_listing_id"]
    if commerce_id is not None:
        if updates.keys() & {"selling_type", "asking_price", "status"}:
            fail(409, "Published sale terms and status cannot be edited")
        params = {"id": commerce_id}
        # Same lock order as finalize: auction, commerce listing, catalog listing.
        if listing["sale_mode"] == "auction":
            await session.execute(
                text(
                    "SELECT listing_id FROM commerce.auctions WHERE listing_id=:id FOR UPDATE"
                ),
                params,
            )
        status = await session.scalar(
            text("SELECT status FROM commerce.listings WHERE id=:id FOR UPDATE"), params
        )
        if status != "published":
            fail(409, "Listing is no longer available")

    assignments = ", ".join(f"{field} = :{field}" for field in updates)
    updated = await session.scalar(
        text(
            f'UPDATE public."Listings" SET {assignments} WHERE id=:id AND seller_id=:seller RETURNING id'
        ),
        {**updates, "id": listing_id, "seller": seller_id},
    )
    if updated is None:
        fail(409, "Listing is no longer editable")
    return await catalog_listing(session, updated)
