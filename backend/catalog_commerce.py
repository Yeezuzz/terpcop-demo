"""Join Jason's catalog IDs and seller profiles to the commerce transaction model."""

import json
import os
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import text

from commerce import fail
from database import table_exists
from retail_comparisons import has_retail_comparisons

PHOTO_BUCKET = "listing-photos"


async def has_photo_batches(session):
    if "has_photo_batches" not in session.info:
        session.info["has_photo_batches"] = await table_exists(
            session, "commerce.photo_batches"
        )
    return session.info["has_photo_batches"]


async def listing_select(session):
    photo_columns = "NULL AS photo_batch, NULL AS photo_count"
    photo_join = ""
    if await has_photo_batches(session):
        photo_columns = "p.id AS photo_batch, p.photo_count"
        photo_join = "LEFT JOIN commerce.photo_batches AS p ON p.listing_id = l.id"
    retail_column = "NULL"
    retail_join = ""
    if await has_retail_comparisons(session):
        retail_column = """CASE WHEN r.listing_id IS NOT NULL THEN jsonb_build_object(
            'amount_cents', r.amount_cents, 'source_label', r.source_label,
            'source_url', r.source_url, 'checked_on', r.checked_on) END"""
        retail_join = """LEFT JOIN commerce.retail_comparisons AS r ON r.listing_id = c.id
            AND r.published_item = jsonb_build_array(l.title, l.category, l.description)"""
    return f"""
        SELECT l.*, {photo_columns}, {retail_column} AS retail_comparison, c.classification, c.sale_mode,
               c.price_cents, a.deadline AS auction_deadline,
               a.current_bid_cents AS auction_current_bid_cents,
               seller.username AS seller_name
        FROM public."Listings" AS l
        LEFT JOIN private.public_profiles AS seller ON seller.id = l.seller_id
        {photo_join}
        LEFT JOIN commerce.listings AS c ON c.id = l.commerce_listing_id
        LEFT JOIN commerce.auctions AS a ON a.listing_id = c.id
        {retail_join}
    """


def photo_paths(batch, count):
    return [f"{batch}/{index}.jpg" for index in range(count)]


def catalog_row(row):
    result = dict(row)
    batch = result.pop("photo_batch")
    count = result.pop("photo_count")
    base = os.getenv("SUPABASE_URL", "").rstrip("/")
    result["photos"] = [
        f"{base}/storage/v1/object/public/{PHOTO_BUCKET}/{path}"
        for path in photo_paths(batch, count or 0)
    ]
    return result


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
    retail_comparison_token: str | None = Field(default=None, max_length=4096)
    auction_duration_seconds: int | None = Field(
        default=None, strict=True, ge=1, le=(31 * 24 * 60 - 1) * 60
    )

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
        timing_fields = sum(
            value is not None
            for value in (self.auction_deadline, self.auction_duration_seconds)
        )
        if timing_fields != (1 if self.sale_mode == "auction" else 0):
            raise ValueError(
                "Supply exactly one deadline or duration for an auction only"
            )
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


async def publish(session, listing: ListingCreate, auth_user_id: UUID):
    seller_id = await profile_id(session, auth_user_id)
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
    if listing.sale_mode == "auction":
        deadline = await session.scalar(
            text("""INSERT INTO commerce.auctions (listing_id,deadline,starting_price_cents)
                VALUES (:commerce_listing_id,
                    COALESCE(CAST(:auction_deadline AS timestamptz),
                             clock_timestamp() + make_interval(secs => CAST(:auction_duration_seconds AS double precision))),
                    :price_cents)
                RETURNING deadline"""),
            values,
        )
        if (
            listing.auction_duration_seconds is not None
            and deadline > listing.pickup_start
        ):
            fail(422, "Start the pickup window after the auction ends.")
    return await catalog_listing(session, catalog_id)


async def catalog_listing(session, listing_id):
    row = (
        (
            await session.execute(
                text(await listing_select(session) + " WHERE l.id=:id"),
                {"id": listing_id},
            )
        )
        .mappings()
        .first()
    )
    if row is None:
        fail(404, "Listing not found")
    return catalog_row(row)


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
