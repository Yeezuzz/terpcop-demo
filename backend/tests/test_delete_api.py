"""Unit checks for delete authorization and state behavior."""

import asyncio
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from fastapi import HTTPException
from supabase_auth.errors import AuthInvalidJwtError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import auth
from auth import AuthenticatedProfile
from main import deactivate_current_user, delete_direct_offer, delete_listing


class FakeResult:
    def __init__(self, row=None, scalar=None):
        self.row = row
        self.scalar = scalar

    def mappings(self):
        return self

    def first(self):
        return self.row

    def scalar_one_or_none(self):
        return self.scalar


class FakeSession:
    def __init__(self, *results):
        self.execute = AsyncMock(side_effect=results)
        self.commit = AsyncMock()
        self.rollback = AsyncMock()


def run(coro):
    return asyncio.run(coro)


def test_missing_bearer_token_is_rejected():
    with pytest.raises(HTTPException) as error:
        run(auth.get_verified_auth_user_id(credentials=None))

    assert error.value.status_code == 401


def test_invalid_bearer_token_is_rejected(monkeypatch):
    class FakeAuth:
        def get_claims(self, _token):
            raise AuthInvalidJwtError("Invalid token")

    monkeypatch.setattr(auth, "get_supabase_client", lambda: SimpleNamespace(auth=FakeAuth()))
    credentials = SimpleNamespace(scheme="Bearer", credentials="invalid-token")

    with pytest.raises(HTTPException) as error:
        run(auth.get_verified_auth_user_id(credentials=credentials))

    assert error.value.status_code == 401


def test_verified_token_resolves_uuid_claim(monkeypatch):
    auth_user_id = uuid4()

    class FakeAuth:
        def get_claims(self, _token):
            return SimpleNamespace(claims={"sub": str(auth_user_id)})

    monkeypatch.setattr(auth, "get_supabase_client", lambda: SimpleNamespace(auth=FakeAuth()))
    credentials = SimpleNamespace(scheme="Bearer", credentials="valid-token")

    assert run(auth.get_verified_auth_user_id(credentials=credentials)) == auth_user_id


def test_buyer_can_delete_their_pending_offer():
    session = FakeSession(
        FakeResult(row={"id": 7, "status": "Pending"}),
        FakeResult(scalar=7),
    )
    profile = AuthenticatedProfile(auth_user_id=uuid4(), profile_id=12)

    response = run(delete_direct_offer(7, profile, session))

    assert response.status_code == 204
    assert session.execute.await_count == 2
    session.commit.assert_awaited_once()


def test_buyer_cannot_delete_a_terminal_offer():
    session = FakeSession(FakeResult(row={"id": 7, "status": "Accepted"}))
    profile = AuthenticatedProfile(auth_user_id=uuid4(), profile_id=12)

    with pytest.raises(HTTPException) as error:
        run(delete_direct_offer(7, profile, session))

    assert error.value.status_code == 409
    assert session.execute.await_count == 1


def test_listing_with_offers_is_not_deleted():
    session = FakeSession(
        FakeResult(row={"id": 9}),
        FakeResult(row=(1,)),
    )
    profile = AuthenticatedProfile(auth_user_id=uuid4(), profile_id=12)

    with pytest.raises(HTTPException) as error:
        run(delete_listing(9, profile, session))

    assert error.value.status_code == 409
    assert session.execute.await_count == 2
    session.commit.assert_not_awaited()


def test_seller_can_delete_listing_without_offers():
    session = FakeSession(
        FakeResult(row={"id": 9}),
        FakeResult(row=None),
        FakeResult(scalar=9),
    )
    profile = AuthenticatedProfile(auth_user_id=uuid4(), profile_id=12)

    response = run(delete_listing(9, profile, session))

    assert response.status_code == 204
    assert session.execute.await_count == 3
    session.commit.assert_awaited_once()


def test_user_delete_deactivates_the_profile():
    session = FakeSession(FakeResult(scalar=12))
    profile = AuthenticatedProfile(auth_user_id=uuid4(), profile_id=12)

    response = run(deactivate_current_user(profile, session))

    assert response.status_code == 204
    assert "deactivated_at = now()" in session.execute.await_args.args[0].text
    session.commit.assert_awaited_once()
