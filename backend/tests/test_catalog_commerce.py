"""Catalog API tests against a marked, migrated disposable Supabase database."""

import os
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.exc import DatabaseError

import main
from database import get_engine


def require_disposable(connection):
    marker = connection.scalar(
        text("""SELECT pg_catalog.shobj_description(oid, 'pg_database')
        FROM pg_catalog.pg_database WHERE datname=current_database()""")
    )
    if marker != "terpcop:disposable":
        pytest.fail(
            "Catalog integration tests require a database marked terpcop:disposable"
        )


@pytest.fixture
def catalog(monkeypatch):
    admin_url = os.getenv("CATALOG_TEST_ADMIN_URL")
    app_url = os.getenv("CATALOG_TEST_DATABASE_URL")
    if not admin_url or not app_url:
        pytest.skip(
            "Set catalog integration URLs for a disposable local Supabase instance"
        )
    admin = create_engine(admin_url)
    app_db = create_engine(app_url)
    seller, other, unlinked = uuid4(), uuid4(), uuid4()
    try:
        with app_db.connect() as c:
            require_disposable(c)
            assert c.scalar(text("SELECT current_user")) == "marketplace_api"
        with admin.begin() as c:
            require_disposable(c)
            ids = []
            for user in (seller, other):
                email = f"{user}@example.com"
                c.execute(
                    text("INSERT INTO auth.users(id,email) VALUES (:id,:email)"),
                    {"id": user, "email": email},
                )
                ids.append(
                    c.scalar(
                        text(
                            'INSERT INTO public."Users" (auth_user_id,username,email) VALUES (:id,:name,:email) RETURNING id'
                        ),
                        {"id": user, "name": str(user), "email": email},
                    )
                )
        monkeypatch.setenv("DATABASE_URL", app_url)
        real_auth = main.authenticate
        monkeypatch.setattr(
            main,
            "authenticate",
            lambda token: (
                UUID(token.removeprefix("Bearer ")) if token else real_auth(token)
            ),
        )
        assert not get_engine.cache_info().currsize
        with TestClient(main.app) as client:
            yield client, admin, seller, other, unlinked, ids
    finally:
        app_db.dispose()
        admin.dispose()


def headers(user):
    return {"Authorization": f"Bearer {user}"}


def draft():
    now = datetime.now(UTC)
    return {
        "title": str(uuid4()),
        "category": "Merch",
        "condition": "Good",
        "asking_price": "10.00",
        "classification": "paid",
        "sale_mode": "auction",
        "pickup_location": "Stamp Student Union, main entrance",
        "pickup_start": (now + timedelta(hours=1)).isoformat(),
        "pickup_end": (now + timedelta(hours=2)).isoformat(),
        "auction_deadline": (now + timedelta(minutes=3)).isoformat(),
    }


def test_publish_identity_lookup_and_frozen_terms(catalog):
    client, admin, seller, other, unlinked, (seller_id, other_id) = catalog
    body = draft()
    assert client.post("/listings", json=body).status_code == 401
    assert (
        client.post("/listings", json=body, headers=headers(unlinked)).status_code
        == 403
    )
    assert (
        client.post(
            "/listings", json={**body, "seller_id": other_id}, headers=headers(seller)
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/listings",
            json={**body, "asking_price": "10.001"},
            headers=headers(seller),
        ).status_code
        == 422
    )
    invalid = {**body, "classification": "giveaway", "asking_price": "0"}
    assert (
        client.post("/listings", json=invalid, headers=headers(seller)).status_code
        == 422
    )
    result = client.post("/listings", json=body, headers=headers(seller))
    assert result.status_code == 201, result.text
    listing = result.json()
    assert listing["seller_id"] == seller_id
    assert listing["price_cents"] == 1000
    assert listing["status"] == "Available"
    assert UUID(listing["commerce_listing_id"])
    path = f"/listings/{listing['id']}"
    read = client.get(path).json()
    assert read == listing
    assert "pickup_location" not in read
    assert client.get("/listings", params={"q": body["title"]}).json() == [listing]
    assert listing in client.get(f"/users/{seller_id}/listings").json()
    assert (
        client.patch(
            path, json={"title": "Unauthorized edit"}, headers=headers(other)
        ).status_code
        == 403
    )
    assert (
        client.patch(
            path, json={"asking_price": 50}, headers=headers(seller)
        ).status_code
        == 409
    )
    assert (
        client.patch(path, json={"status": "Sold"}, headers=headers(seller)).status_code
        == 409
    )
    r = client.patch(path, json={"title": "Updated title"}, headers=headers(seller))
    assert r.status_code == 200
    assert r.json()["title"] == "Updated title"
    with (
        pytest.raises(DatabaseError, match="status must follow commerce"),
        admin.begin() as c,
    ):
        c.execute(
            text("""UPDATE public."Listings" SET status='Sold' WHERE id=:id"""),
            {"id": listing["id"]},
        )


def test_publish_rolls_back_if_auction_insert_fails(catalog):
    client, admin, seller, _, _, (seller_id, _) = catalog
    body = draft()
    body["title"] = "Injected auction insert failure"
    with admin.begin() as c:
        c.execute(
            text("""CREATE OR REPLACE FUNCTION commerce.test_reject_auction() RETURNS trigger
            LANGUAGE plpgsql AS $$ BEGIN
                IF EXISTS (SELECT 1 FROM public."Listings" WHERE commerce_listing_id=NEW.listing_id
                           AND title='Injected auction insert failure') THEN
                    RAISE EXCEPTION 'Test auction insert failure' USING ERRCODE='23514';
                END IF;
                RETURN NEW;
            END $$;
            CREATE OR REPLACE TRIGGER test_reject_auction BEFORE INSERT ON commerce.auctions
            FOR EACH ROW EXECUTE FUNCTION commerce.test_reject_auction();""")
        )
    try:
        response = client.post("/listings", json=body, headers=headers(seller))
        assert response.status_code == 400
        with admin.connect() as c:
            assert (
                c.scalar(
                    text('SELECT count(*) FROM public."Listings" WHERE seller_id=:id'),
                    {"id": seller_id},
                )
                == 0
            )
            assert (
                c.scalar(
                    text("SELECT count(*) FROM commerce.listings WHERE seller_id=:id"),
                    {"id": seller},
                )
                == 0
            )
    finally:
        with admin.begin() as c:
            require_disposable(c)
            c.execute(
                text(
                    "DROP TRIGGER test_reject_auction ON commerce.auctions; DROP FUNCTION commerce.test_reject_auction()"
                )
            )
