import asyncio
from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock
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


def test_supabase_auth(monkeypatch):
    user = uuid4()
    monkeypatch.setenv("SUPABASE_URL", "http://localhost:54321")
    monkeypatch.delenv("SUPABASE_PUBLISHABLE_KEY", raising=False)
    monkeypatch.setenv("SUPABASE_ANON_KEY", "public-key")

    def get(url, headers, timeout):
        assert url == "http://localhost:54321/auth/v1/user"
        assert headers == {"Authorization": "Bearer session", "apikey": "public-key"}
        assert timeout == 5
        return httpx.Response(200, json={"id": str(user)})

    monkeypatch.setattr(commerce.httpx, "get", get)
    assert commerce.authenticate("Bearer session") == user
    with pytest.raises(HTTPException) as exc:
        commerce.authenticate(None)
    assert exc.value.status_code == 401
    monkeypatch.setattr(commerce.httpx, "get", lambda *a, **kw: httpx.Response(401))
    with pytest.raises(HTTPException) as exc:
        commerce.authenticate("Bearer bad")
    assert exc.value.status_code == 401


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
