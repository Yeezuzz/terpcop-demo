import asyncio
import base64
import json
import time
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import ClassVar
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import httpx
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

import catalog_commerce
import commerce
import listing_photos
import main


def test_pickup_names_are_shared_only_with_participants(monkeypatch):
    seller, buyer, outsider, listing = uuid4(), uuid4(), uuid4(), uuid4()
    profiles = {
        str(seller): {"id": 7, "username": "Seller"},
        str(buyer): {"id": 8, "username": "Buyer A"},
    }
    selected = []
    session = MagicMock()
    session.__enter__.return_value = session
    active_user = None

    def execute(query, params):
        nonlocal active_user
        if "set_config" in str(query):
            active_user = json.loads(params["claims"])["sub"]
            return None
        assert (
            str(query)
            == 'SELECT id, username FROM public."Users" WHERE auth_user_id=:id'
        )
        assert str(params["id"]) == active_user
        selected.append(active_user)
        result = MagicMock()
        result.mappings.return_value.first.return_value = profiles[active_user]
        return result

    session.execute.side_effect = execute
    monkeypatch.setattr(commerce, "Session", lambda engine: session)
    identities = {
        "Bearer seller": seller,
        "Bearer buyer": buyer,
        "Bearer outsider": outsider,
    }
    svc = commerce.Commerce(None, auth=lambda token: identities[token])
    monkeypatch.setattr(
        svc,
        "purchase",
        lambda session, listing_id: {
            "listing_id": listing,
            "seller_id": seller,
            "buyer_id": buyer,
            "pickup_location": "Stamp",
            "pickup_start": None,
            "pickup_end": None,
        },
    )
    monkeypatch.setattr(main, "service", lambda: svc)
    client = TestClient(main.app)
    results = []
    for who in ("seller", "buyer"):
        response = client.get(
            f"/listings/{listing}/pickup", headers={"Authorization": f"Bearer {who}"}
        )
        assert response.status_code == 200
        results.append(response.json())
    assert results[0] == results[1]
    assert results[0]["seller"] == {"id": "7", "name": "Seller"}
    assert results[0]["buyer"] == {"id": "8", "name": "Buyer A"}
    assert str(seller) not in json.dumps(results)
    assert str(buyer) not in json.dumps(results)
    assert len(selected) == 4
    denied = client.get(
        f"/listings/{listing}/pickup", headers={"Authorization": "Bearer outsider"}
    )
    assert denied.status_code == 403
    assert len(selected) == 4


class FakeAuthClient:
    def __init__(self, respond):
        self.respond = respond
        self.calls = 0

    def get(self, url, headers, timeout):
        self.calls += 1
        return self.respond(url, headers, timeout)


def signed_token(exp):
    def part(data):
        raw = json.dumps(data).encode()
        return base64.urlsafe_b64encode(raw).decode().rstrip("=")

    return "Bearer " + ".".join([part({"alg": "none"}), part({"exp": exp}), "sig"])


@pytest.fixture
def auth_env(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "http://localhost:54321")
    monkeypatch.delenv("SUPABASE_PUBLISHABLE_KEY", raising=False)
    monkeypatch.setenv("SUPABASE_ANON_KEY", "public-key")
    commerce._auth_cache.clear()
    yield monkeypatch
    commerce._auth_cache.clear()


def test_supabase_auth(auth_env):
    user = uuid4()

    def respond(url, headers, timeout):
        assert url == "http://localhost:54321/auth/v1/user"
        assert headers == {"Authorization": "Bearer session", "apikey": "public-key"}
        assert timeout == 5
        return httpx.Response(200, json={"id": str(user)})

    auth_env.setattr(commerce, "auth_client", lambda: FakeAuthClient(respond))
    assert commerce.authenticate("Bearer session") == user
    with pytest.raises(HTTPException) as exc:
        commerce.authenticate(None)
    assert exc.value.status_code == 401
    bad = FakeAuthClient(lambda *a: httpx.Response(401))
    auth_env.setattr(commerce, "auth_client", lambda: bad)
    with pytest.raises(HTTPException) as exc:
        commerce.authenticate("Bearer bad")
    assert exc.value.status_code == 401


def test_confirmed_session_is_reused_briefly(auth_env):
    user = uuid4()
    client = FakeAuthClient(lambda *a: httpx.Response(200, json={"id": str(user)}))
    auth_env.setattr(commerce, "auth_client", lambda: client)
    token = signed_token(time.time() + 3600)
    assert commerce.authenticate(token) == user
    assert commerce.authenticate(token) == user
    assert client.calls == 1
    clock = time.monotonic() + commerce.AUTH_CACHE_SECONDS + 1
    auth_env.setattr(commerce.time, "monotonic", lambda: clock)
    assert commerce.authenticate(token) == user
    assert client.calls == 2


def test_session_is_not_reused_past_token_expiry(auth_env):
    user = uuid4()
    client = FakeAuthClient(lambda *a: httpx.Response(200, json={"id": str(user)}))
    auth_env.setattr(commerce, "auth_client", lambda: client)
    for token in (signed_token(time.time() - 5), "Bearer opaque-token"):
        commerce.authenticate(token)
        commerce.authenticate(token)
    assert client.calls == 4


def test_rejected_session_is_never_cached(auth_env):
    client = FakeAuthClient(lambda *a: httpx.Response(401))
    auth_env.setattr(commerce, "auth_client", lambda: client)
    token = signed_token(time.time() + 3600)
    for _ in range(2):
        with pytest.raises(HTTPException):
            commerce.authenticate(token)
    assert client.calls == 2


def test_api_input_and_auth_header(monkeypatch):
    class Service:
        def bid(self, listing, amount, token):
            assert amount == 1000
            assert token == "Bearer session"
            return {"minimum_bid_cents": 1100}

    monkeypatch.setattr(main, "service", lambda: Service())
    client = TestClient(main.app)
    path = f"/auctions/{uuid4()}/bids"
    for body in [
        {"amount_cents": 1.1},
        {"amount_cents": "1000"},
        {"amount_cents": True},
        {"amount_cents": -1},
        {"amount_cents": 1000, "buyer_id": str(uuid4())},
    ]:
        assert client.post(path, json=body).status_code == 422
    response = client.post(
        path, json={"amount_cents": 1000}, headers={"Authorization": "Bearer session"}
    )
    assert response.status_code == 200
    assert response.json() == {"minimum_bid_cents": 1100}


def test_my_purchases_route(monkeypatch):
    purchase, listing = uuid4(), uuid4()
    when = datetime(2026, 12, 8, 18, tzinfo=UTC)

    class Service:
        calls: ClassVar[list] = []

        def purchases(self, token):
            self.calls.append(token)
            if token != "Bearer buyer":
                raise HTTPException(401, {"message": "Bearer token required"})
            return [
                {
                    "id": purchase,
                    "listing_id": listing,
                    "seller_id": uuid4(),
                    "amount_cents": 1200,
                    "source": "fixed",
                    "payment_label": "Pay at pickup",
                    "pickup_location": "McKeldin Library",
                    "pickup_start": when,
                    "pickup_end": when + timedelta(hours=1),
                    "created_at": when,
                }
            ]

    class Result:
        def __init__(self, rows):
            self.rows = rows

        def mappings(self):
            return self

        def all(self):
            return self.rows

        def __iter__(self):
            return iter(self.rows)

    class Session:
        queries: ClassVar[list] = []

        async def execute(self, query, params):
            self.queries.append((str(query), params))
            if "public_profiles" in str(query):
                assert params == {"ids": [7]}
                return Result([SimpleNamespace(id=7, username="sam")])
            assert params == {"ids": [listing]}
            return Result(
                [
                    {
                        "id": 42,
                        "seller_id": 7,
                        "title": "Desk lamp",
                        "status": "Sold",
                        "commerce_listing_id": listing,
                        "photo_batch": "batch",
                        "photo_count": 1,
                    }
                ]
            )

    async def session():
        yield Session()

    async def select(_session):
        return "SELECT"

    monkeypatch.setenv("SUPABASE_URL", "http://localhost:54321")
    monkeypatch.setattr(main, "service", lambda: Service())
    monkeypatch.setattr(main, "listing_select", select)
    main.app.dependency_overrides[main.get_session] = session
    try:
        client = TestClient(main.app)
        assert client.get("/me/purchases").status_code == 401
        response = client.get(
            "/me/purchases", headers={"Authorization": "Bearer buyer"}
        )
    finally:
        main.app.dependency_overrides.clear()
    assert response.status_code == 200
    assert response.json() == [
        {
            "purchase_id": str(purchase),
            "listing_id": 42,
            "pickup_id": 42,
            "title": "Desk lamp",
            "photos": [
                "http://localhost:54321/storage/v1/object/public/listing-photos/batch/0.jpg"
            ],
            "listing_status": "Sold",
            "seller_name": "sam",
            "amount_cents": 1200,
            "source": "fixed",
            "payment_label": "Pay at pickup",
            "pickup_location": "McKeldin Library",
            "pickup_start": "2026-12-08T18:00:00+00:00",
            "pickup_end": "2026-12-08T19:00:00+00:00",
            "created_at": "2026-12-08T18:00:00+00:00",
        }
    ]
    assert Service.calls == [None, "Bearer buyer"]
    assert all(
        not query.lstrip().upper().startswith(("INSERT", "UPDATE", "DELETE"))
        for query, _ in Session.queries
    )


def test_gallery_publish_before_photo_migration(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "http://localhost:54321")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "test-only")
    session = AsyncMock(spec=AsyncSession)
    session.info = {}
    session.scalar.return_value = False
    with pytest.raises(HTTPException) as error:
        asyncio.run(listing_photos.publish_gallery(session, uuid4(), None, uuid4(), []))
    assert error.value.status_code == 503
    assert "draft" in error.value.detail["message"]
    session.scalar.assert_awaited_once()
    assert "to_regclass" in str(session.scalar.await_args.args[0])
    session.execute.assert_not_awaited()


def test_auction_duration_and_absolute_deadline_contract():
    now = datetime.now(UTC)
    terms = {
        "title": "Bottle",
        "category": "Household",
        "condition": "Good",
        "asking_price": 10,
        "classification": "paid",
        "sale_mode": "auction",
        "pickup_location": "Stamp Student Union",
        "pickup_start": now + timedelta(days=32),
        "pickup_end": now + timedelta(days=33),
    }
    for seconds in (1, 60, 3600, 2678340):
        assert (
            catalog_commerce.ListingCreate(
                **terms, auction_duration_seconds=seconds
            ).auction_duration_seconds
            == seconds
        )
    deadline = now + timedelta(seconds=59)
    assert (
        catalog_commerce.ListingCreate(
            **terms, auction_deadline=deadline
        ).auction_deadline
        == deadline
    )
    for changes in (
        {},
        {"auction_duration_seconds": 0},
        {"auction_duration_seconds": 1.5},
        {"auction_duration_seconds": 2678341},
        {"sale_mode": "fixed", "auction_duration_seconds": 1},
        {"auction_duration_seconds": 1, "auction_deadline": deadline},
    ):
        with pytest.raises(ValidationError):
            catalog_commerce.ListingCreate.model_validate(terms | changes)
