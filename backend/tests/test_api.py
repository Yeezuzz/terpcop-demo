from uuid import uuid4

import httpx
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

import commerce
import main


def test_supabase_auth(monkeypatch):
    user = uuid4()
    monkeypatch.setenv("SUPABASE_URL", "http://localhost:54321")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "public-key")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "public-key")

    def get(url, headers, timeout):
        assert url == "http://localhost:54321/auth/v1/user"
        assert headers == {"Authorization": "Bearer session", "apikey": "public-key"}
        assert timeout == 5
        return httpx.Response(
            200,
            json={"id": str(user), "email": "user@example.com", "email_confirmed_at": "2026-12-06T12:00:00Z"},
        )

    monkeypatch.setattr(commerce.httpx, "get", get)
    assert commerce.authenticate("Bearer session") == user
    assert commerce.authenticate_user("Bearer session") == {
        "id": user,
        "email": "user@example.com",
        "email_verified": True,
    }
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
