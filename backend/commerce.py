"""Postgres-only commerce rules. Jason's catalog writes the listing contract."""

import base64
import hashlib
import json
import os
import time
from functools import lru_cache
from threading import Lock
from uuid import UUID

import httpx
from fastapi import HTTPException
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from database import get_database_url, ping_after_idle, pool_options


def engine():
    url = get_database_url().set(drivername="postgresql+psycopg")
    if (
        url.host
        and url.host.endswith((".supabase.co", ".pooler.supabase.com"))
        and "sslmode" not in url.query
    ):
        url = url.update_query_dict({"sslmode": "require"})
    # prepare_threshold=None turns off server-side prepared statements, which
    # Supabase's transaction pooler cannot carry between transactions.
    return ping_after_idle(
        create_engine(
            url,
            connect_args={"prepare_threshold": None},
            hide_parameters=True,
            **pool_options(),
        )
    )


def fail(code, message, **extra):
    raise HTTPException(code, {"message": message, **extra})


AUTH_CACHE_SECONDS = 30
AUTH_CACHE_LIMIT = 1024
_auth_cache = {}
_auth_lock = Lock()


@lru_cache
def auth_client():
    """One keep-alive client, so each check skips a fresh TLS handshake."""
    return httpx.Client(timeout=5)


def token_expiry(token):
    """Read the JWT's exp claim. Only used to stop caching sooner, never to trust it."""
    try:
        payload = token.removeprefix("Bearer ").split(".")[1]
        claims = json.loads(
            base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4))
        )
        return float(claims["exp"])
    except (IndexError, KeyError, TypeError, ValueError):
        return 0.0


def cached_user(key, now):
    with _auth_lock:
        entry = _auth_cache.get(key)
        if entry and entry[1] > now:
            return entry[0]
        _auth_cache.pop(key, None)
    return None


def remember_user(key, user, token, now):
    # A confirmed session is reused for at most AUTH_CACHE_SECONDS and never
    # past the token's own expiry, so a sign-out takes effect within 30 seconds.
    until = min(now + AUTH_CACHE_SECONDS, token_expiry(token) - (time.time() - now))
    if until <= now:
        return
    with _auth_lock:
        if len(_auth_cache) >= AUTH_CACHE_LIMIT:
            for stale in [k for k, (_, end) in _auth_cache.items() if end <= now]:
                del _auth_cache[stale]
            if len(_auth_cache) >= AUTH_CACHE_LIMIT:
                _auth_cache.clear()
        _auth_cache[key] = (user, until)


def authenticate(token):
    """Use Supabase's existing Auth authority; never trust a client user ID."""
    if not token or not token.startswith("Bearer "):
        fail(401, "Bearer token required")
    key = hashlib.sha256(token.encode()).hexdigest()
    now = time.monotonic()
    user = cached_user(key, now)
    if user:
        return user
    try:
        key_header = (
            os.getenv("SUPABASE_PUBLISHABLE_KEY") or os.environ["SUPABASE_ANON_KEY"]
        )
        response = auth_client().get(
            os.environ["SUPABASE_URL"].rstrip("/") + "/auth/v1/user",
            headers={"Authorization": token, "apikey": key_header},
            timeout=5,
        )
        if response.status_code in (400, 401, 403):
            fail(401, "Invalid or expired session")
        if response.status_code != 200:
            fail(503, "Supabase Auth unavailable or not configured")
        user = UUID(response.json()["id"])
    except (httpx.HTTPError, KeyError, ValueError):
        fail(503, "Supabase Auth unavailable or not configured")
    remember_user(key, user, token, now)
    return user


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
            "current_bid_cents": a["current_bid_cents"],
            "minimum_bid_cents": a["starting_price_cents"]
            if a["current_bid_cents"] is None
            else a["current_bid_cents"] + 100,
            "status": "closed"
            if a["closed"]
            else "expired"
            if now >= a["deadline"]
            else "open",
            "caller_status": status,
            "purchase_id": p["id"] if p and p["buyer_id"] == user else None,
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

    def pickup_profile(self, session, auth_user_id):
        # Called only after pickup participant authorization, using IDs from the
        # purchase. Scope the RLS claims to this transaction and return only the
        # public account ID/name, never email or the internal Auth UUID.
        session.execute(
            text("SELECT set_config('request.jwt.claims', :claims, true)"),
            {"claims": json.dumps({"sub": str(auth_user_id)})},
        )
        row = (
            session.execute(
                text('SELECT id, username FROM public."Users" WHERE auth_user_id=:id'),
                {"id": auth_user_id},
            )
            .mappings()
            .first()
        )
        return (
            {"id": str(row["id"]), "name": row["username"]}
            if row
            else {"id": "unknown", "name": "Unknown user"}
        )

    def pickup(self, listing_id, token, *, include_profiles=False):
        user = self.auth(token)
        with Session(self.engine) as s, s.begin():
            p = self.purchase(s, listing_id)
            if not p:
                fail(404, "Pickup not found")
            if user not in (p["buyer_id"], p["seller_id"]):
                fail(403, "Only the buyer and seller can access pickup")
            result = {
                key: p[key]
                for key in (
                    "listing_id",
                    "pickup_location",
                    "pickup_start",
                    "pickup_end",
                )
            }
            if include_profiles:
                result["seller"] = self.pickup_profile(s, p["seller_id"])
                result["buyer"] = self.pickup_profile(s, p["buyer_id"])
            return result

    def purchases(self, token):
        """The verified caller's purchases as buyer, newest first. Read-only."""
        user = self.auth(token)
        with Session(self.engine) as s, s.begin():
            s.execute(text("SET TRANSACTION READ ONLY"))
            # Lets the account-history RLS policy check this caller too.
            s.execute(
                text("SELECT set_config('request.jwt.claims', :claims, true)"),
                {"claims": json.dumps({"sub": str(user)})},
            )
            rows = s.execute(
                text("""SELECT id, listing_id, seller_id, amount_cents, source,
                    payment_label, pickup_location, pickup_start, pickup_end, created_at
                FROM commerce.purchases WHERE buyer_id=:user
                ORDER BY created_at DESC, id DESC"""),
                {"user": user},
            )
            return [dict(row) for row in rows.mappings()]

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
