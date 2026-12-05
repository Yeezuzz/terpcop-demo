"""Postgres-only commerce rules. Jason's catalog writes the listing contract."""

import os
from uuid import UUID

import httpx
from fastapi import HTTPException
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from database import get_database_url


def engine():
    url = get_database_url().set(drivername="postgresql+psycopg")
    if (
        url.host
        and url.host.endswith((".supabase.co", ".pooler.supabase.com"))
        and "sslmode" not in url.query
    ):
        url = url.update_query_dict({"sslmode": "require"})
    return create_engine(url, pool_pre_ping=True, hide_parameters=True)


def fail(code, message, **extra):
    raise HTTPException(code, {"message": message, **extra})


def authenticate(token):
    """Use Supabase's existing Auth authority; never trust a client user ID."""
    if not token or not token.startswith("Bearer "):
        fail(401, "Bearer token required")
    try:
        key = os.getenv("SUPABASE_PUBLISHABLE_KEY") or os.environ["SUPABASE_ANON_KEY"]
        response = httpx.get(
            os.environ["SUPABASE_URL"].rstrip("/") + "/auth/v1/user",
            headers={"Authorization": token, "apikey": key},
            timeout=5,
        )
        if response.status_code in (400, 401, 403):
            fail(401, "Invalid or expired session")
        if response.status_code != 200:
            fail(503, "Supabase Auth unavailable or not configured")
        return UUID(response.json()["id"])
    except (httpx.HTTPError, KeyError, ValueError):
        fail(503, "Supabase Auth unavailable or not configured")


class Commerce:
    def __init__(self, db_engine, auth=authenticate):
        self.engine = db_engine
        self.auth = auth

    def listing(self, s, listing_id):
        row = (
            s.execute(
                text("SELECT * FROM commerce.listings WHERE id=:id FOR UPDATE"),
                {"id": listing_id},
            )
            .mappings()
            .first()
        )
        if not row:
            fail(404, "Listing not found")
        return row

    def auction(self, s, listing_id, *, lock=True):
        query = "SELECT * FROM commerce.auctions WHERE listing_id=:id"
        if lock:
            query += " FOR UPDATE"
        row = s.execute(text(query), {"id": listing_id}).mappings().first()
        if not row:
            fail(404, "Auction not found")
        return row

    def now(self, s):
        # clock_timestamp, unlike CURRENT_TIMESTAMP, advances while a lock waits.
        return s.scalar(text("SELECT clock_timestamp()"))

    def purchase(self, s, listing_id):
        return (
            s.execute(
                text("SELECT * FROM commerce.purchases WHERE listing_id=:id"),
                {"id": listing_id},
            )
            .mappings()
            .first()
        )

    def create_purchase(self, s, listing, buyer, amount, source):
        if listing["pickup_location"] is None:
            fail(409, "Listing needs a pickup location and window")
        return dict(
            s.execute(
                text("""INSERT INTO commerce.purchases
            (listing_id,seller_id,buyer_id,amount_cents,source,payment_status,payment_label,
             pickup_location,pickup_start,pickup_end)
            VALUES (:id,:seller,:buyer,:amount,:source,:status,:label,
                    :location,:pickup_start,:pickup_end) RETURNING *"""),
                {
                    "id": listing["id"],
                    "seller": listing["seller_id"],
                    "buyer": buyer,
                    "amount": amount,
                    "source": source,
                    "status": "not_required" if amount == 0 else "pending",
                    "label": "No payment required" if amount == 0 else "Pay at pickup",
                    "location": listing["pickup_location"],
                    "pickup_start": listing["pickup_start"],
                    "pickup_end": listing["pickup_end"],
                },
            )
            .mappings()
            .one()
        )

    def snapshot(self, s, a, user, now):
        p = self.purchase(s, a["listing_id"])
        bid_count = s.scalar(
            text("SELECT count(*) FROM commerce.bids WHERE listing_id=:id"),
            {"id": a["listing_id"]},
        )
        participated = s.scalar(
            text(
                "SELECT EXISTS(SELECT 1 FROM commerce.bids WHERE listing_id=:id AND bidder_id=:user)"
            ),
            {"id": a["listing_id"], "user": user},
        )
        status = "not_bid"
        if participated:
            status = "leading" if user == a["leader_id"] else "outbid"
        if a["closed"] and user == a["leader_id"]:
            status = "won"
        return {
            "listing_id": a["listing_id"],
            "deadline": a["deadline"],
            "server_time": now,
            "starting_price_cents": a["starting_price_cents"],
            "current_bid_cents": a["current_bid_cents"],
            "bid_count": bid_count,
            "minimum_bid_cents": a["starting_price_cents"]
            if a["current_bid_cents"] is None
            else a["current_bid_cents"] + 100,
            "status": "closed"
            if a["closed"]
            else "expired"
            if now >= a["deadline"]
            else "open",
            "caller_status": status,
            "purchase_id": p["id"]
            if p and user in (p["buyer_id"], p["seller_id"])
            else None,
        }

    def read(self, listing_id, token):
        user = self.auth(token)
        with Session(self.engine) as s, s.begin():
            s.execute(
                text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
            )
            a = self.auction(s, listing_id, lock=False)
            now = self.now(s)
            return self.snapshot(s, a, user, now)

    def bid(self, listing_id, amount, token):
        user = self.auth(token)
        with Session(self.engine) as s, s.begin():
            a = self.auction(s, listing_id)
            listing = self.listing(s, listing_id)
            now = self.now(s)
            if user == listing["seller_id"]:
                fail(403, "Sellers cannot bid")
            if a["closed"] or now >= a["deadline"]:
                fail(409, "Auction ended")
            if (
                listing["status"] != "published"
                or listing["classification"] != "paid"
                or listing["sale_mode"] != "auction"
            ):
                fail(409, "Listing is not eligible for bidding")
            if listing["pickup_location"] is None:
                fail(409, "Listing needs a pickup location and window")
            minimum = (
                a["starting_price_cents"]
                if a["current_bid_cents"] is None
                else a["current_bid_cents"] + 100
            )
            if amount < minimum:
                fail(409, "Bid too low", minimum_bid_cents=minimum)
            s.execute(
                text(
                    "INSERT INTO commerce.bids(listing_id,bidder_id,amount_cents) VALUES (:id,:user,:amount)"
                ),
                {"id": listing_id, "user": user, "amount": amount},
            )
            a = (
                s.execute(
                    text(
                        "UPDATE commerce.auctions SET current_bid_cents=:amount,leader_id=:user WHERE listing_id=:id RETURNING *"
                    ),
                    {"id": listing_id, "user": user, "amount": amount},
                )
                .mappings()
                .one()
            )
            return self.snapshot(s, a, user, now)

    def finalize(self, listing_id, token):
        user = self.auth(token)
        with Session(self.engine) as s, s.begin():
            a = self.auction(s, listing_id)
            listing = self.listing(s, listing_id) if not a["closed"] else None
            now = self.now(s)
            if listing is not None:
                if now < a["deadline"]:
                    fail(409, "Auction is still open")
                if a["leader_id"]:
                    if (
                        listing["status"] != "published"
                        or listing["classification"] != "paid"
                        or listing["sale_mode"] != "auction"
                    ):
                        fail(409, "Listing is not eligible for sale")
                    self.create_purchase(
                        s, listing, a["leader_id"], a["current_bid_cents"], "auction"
                    )
                s.execute(
                    text("UPDATE commerce.listings SET status=:status WHERE id=:id"),
                    {
                        "id": listing_id,
                        "status": "acquired" if a["leader_id"] else "closed",
                    },
                )
                a = (
                    s.execute(
                        text(
                            "UPDATE commerce.auctions SET closed=true WHERE listing_id=:id RETURNING *"
                        ),
                        {"id": listing_id},
                    )
                    .mappings()
                    .one()
                )
            return self.snapshot(s, a, user, now)

    def acquire(self, listing_id, claim, token):
        user = self.auth(token)
        with Session(self.engine) as s, s.begin():
            listing = self.listing(s, listing_id)
            if user == listing["seller_id"]:
                fail(403, "Sellers cannot acquire their listing")
            if (
                claim
                and (
                    listing["classification"] != "giveaway"
                    or listing["price_cents"] != 0
                    or listing["sale_mode"] != "claim"
                )
            ) or (
                not claim
                and (
                    listing["classification"] != "paid"
                    or listing["sale_mode"] != "fixed"
                    or listing["price_cents"] <= 0
                )
            ):
                fail(409, "Use the listing's eligible acquisition method")
            existing = self.purchase(s, listing_id)
            if existing:
                if existing["buyer_id"] == user:
                    return dict(existing)
                fail(409, "Listing already acquired")
            if listing["status"] != "published":
                fail(409, "Listing unavailable")
            p = self.create_purchase(
                s,
                listing,
                user,
                listing["price_cents"],
                "claim" if claim else "fixed",
            )
            s.execute(
                text("UPDATE commerce.listings SET status='acquired' WHERE id=:id"),
                {"id": listing_id},
            )
            return p

    def pickup(self, listing_id, token):
        user = self.auth(token)
        with Session(self.engine) as s, s.begin():
            p = self.purchase(s, listing_id)
            if not p:
                fail(404, "Pickup not found")
            if user not in (p["buyer_id"], p["seller_id"]):
                fail(403, "Only the buyer and seller can access pickup")
            return {
                key: p[key]
                for key in (
                    "id",
                    "listing_id",
                    "pickup_location",
                    "pickup_start",
                    "pickup_end",
                )
            }

    def checkout(self, purchase_id, token, submit=False):
        user = self.auth(token)
        query = "SELECT * FROM commerce.purchases WHERE id=:id"
        if submit:
            query += " FOR UPDATE"
        with Session(self.engine) as s, s.begin():
            p = s.execute(text(query), {"id": purchase_id}).mappings().first()
            if not p:
                fail(404, "Purchase not found")
            if p["buyer_id"] != user:
                fail(403, "Only the buyer can access checkout")
            if submit and p["payment_status"] == "pending":
                simulate = os.getenv("DEMO_PAYMENT_ENABLED", "false").lower() == "true"
                p = (
                    s.execute(
                        text(
                            "UPDATE commerce.purchases SET payment_status=:status,payment_label=:label WHERE id=:id RETURNING *"
                        ),
                        {
                            "id": purchase_id,
                            "status": "demo_paid" if simulate else "pay_at_pickup",
                            "label": "Demo payment · no money moved"
                            if simulate
                            else "Pay at pickup",
                        },
                    )
                    .mappings()
                    .one()
                )
            return dict(p)

    def _pickup_details(self, s, purchase_id, user):
        row = s.execute(
            text("""SELECT p.*, c.sale_mode, l.id AS catalog_listing_id,
                    l.title, l.description, l.category, l.size, l.condition,
                    l.asking_price, l.status AS catalog_status, l.created_at AS listing_created_at,
                    l.drop_id, d.name AS drop_name, d.event_date AS drop_event_date,
                    d.source_url AS drop_source_url, d.status AS drop_status,
                    d.hero_image AS drop_hero_image, d.details AS drop_details,
                    d.is_placeholder AS drop_is_placeholder,
                    seller.id AS seller_profile_id, seller.username AS seller_username,
                    buyer.id AS buyer_profile_id, buyer.username AS buyer_username,
                    COALESCE(photo_set.photos, '[]'::json) AS photos
                FROM commerce.purchases AS p
                JOIN commerce.listings AS c ON c.id = p.listing_id
                LEFT JOIN public."Listings" AS l ON l.commerce_listing_id = c.id
                LEFT JOIN public.drops AS d ON d.id = l.drop_id
                JOIN private.marketplace_profiles AS seller ON seller.auth_user_id = p.seller_id
                JOIN private.marketplace_profiles AS buyer ON buyer.auth_user_id = p.buyer_id
                LEFT JOIN LATERAL (
                    SELECT json_agg(photo.storage_path ORDER BY photo.position) AS photos
                    FROM public.listing_photos AS photo WHERE photo.listing_id = l.id
                ) AS photo_set ON true
                WHERE p.id=:purchase_id
                  AND (:user = p.buyer_id OR :user = p.seller_id)"""),
            {"purchase_id": purchase_id, "user": user},
        ).mappings().first()
        return dict(row) if row else None

    def list_pickups(self, token):
        user = self.auth(token)
        with Session(self.engine) as s, s.begin():
            ids = s.execute(
                text("""SELECT id FROM commerce.purchases
                    WHERE buyer_id=:user OR seller_id=:user ORDER BY created_at DESC"""),
                {"user": user},
            ).scalars().all()
            return [
                details
                for purchase_id in ids
                if (details := self._pickup_details(s, purchase_id, user)) is not None
            ]

    def get_pickup(self, pickup_id, token):
        user = self.auth(token)
        with Session(self.engine) as s, s.begin():
            details = self._pickup_details(s, pickup_id, user)
            if details is None:
                fail(404, "Pickup not found")
            return details
