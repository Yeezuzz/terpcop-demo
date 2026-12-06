"""Catalog API tests against a marked, migrated disposable Supabase database."""

import json
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from threading import Barrier
from uuid import UUID, uuid4

import pytest
from fastapi import HTTPException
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
        def fake_auth_user(token):
            if not token or not token.startswith("Bearer "):
                raise HTTPException(status_code=401, detail="Bearer token required")
            try:
                user_id = UUID(token.removeprefix("Bearer "))
            except ValueError as exc:
                raise HTTPException(status_code=401, detail="Invalid session") from exc
            return {"id": user_id, "email": f"{user_id}@example.com", "email_verified": True}

        monkeypatch.setattr(main, "authenticate_user", fake_auth_user)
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


def test_current_profile_uses_the_verified_session(catalog):
    client, _, seller, buyer, unlinked, (seller_id, buyer_id) = catalog
    assert client.get("/me").status_code == 401
    assert client.get("/profiles/me", headers=headers("not-a-uuid")).status_code == 401
    assert client.get("/me", headers=headers(unlinked)).status_code == 403
    assert client.get("/me", headers=headers(seller)).json() == {
        "id": seller_id,
        "username": str(seller),
    }
    assert client.get("/me", headers=headers(buyer)).json() == {
        "id": buyer_id,
        "username": str(buyer),
    }


def test_profile_onboarding_is_idempotent_and_never_claims_legacy_email(catalog):
    client, admin, _, _, _, _ = catalog
    legacy_auth = uuid4()
    new_auth = uuid4()
    legacy_email = f"{legacy_auth}@example.com"
    new_email = f"{new_auth}@example.com"
    with admin.begin() as connection:
        connection.execute(
            text("INSERT INTO auth.users(id,email) VALUES (:id,:email),(:new_id,:new_email)"),
            {"id": legacy_auth, "email": legacy_email, "new_id": new_auth, "new_email": new_email},
        )
        connection.execute(
            text('INSERT INTO public."Users" (username,email) VALUES (:name,:email)'),
            {"name": "legacy-profile", "email": legacy_email},
        )

    legacy_headers = headers(legacy_auth)
    new_headers = headers(new_auth)
    assert client.get("/profiles/me", headers=new_headers).status_code == 404
    assert client.post("/profiles", json={"username": "new-account"}).status_code == 401
    assert client.post("/profiles", headers=legacy_headers, json={"username": "claim-legacy"}).status_code == 409
    with admin.connect() as connection:
        assert connection.scalar(
            text('SELECT auth_user_id FROM public."Users" WHERE email=:email'),
            {"email": legacy_email},
        ) is None

    first = client.post("/profiles", headers=new_headers, json={"username": "New Campus User"})
    assert first.status_code == 201, first.text
    second = client.post("/profiles", headers=new_headers, json={"username": "New Campus User"})
    assert second.status_code == 200, second.text
    assert second.json() == first.json()
    assert client.get("/profiles/me", headers=new_headers).json() == first.json()
    assert client.post("/profiles", headers=new_headers, json={"username": "Different Name"}).status_code == 409
    with admin.connect() as connection:
        assert connection.scalar(
            text('SELECT count(*) FROM public."Users" WHERE auth_user_id=:id'),
            {"id": new_auth},
        ) == 1


def test_unverified_matching_auth_email_cannot_create_or_claim_profile(catalog, monkeypatch):
    client, admin, _, _, _, _ = catalog
    auth_id = uuid4()
    email = f"{auth_id}@example.com"
    with admin.begin() as connection:
        connection.execute(text("INSERT INTO auth.users(id,email) VALUES (:id,:email)"), {"id": auth_id, "email": email})
        connection.execute(
            text('INSERT INTO public."Users" (username,email) VALUES (:name,:email)'),
            {"name": f"legacy-{auth_id}", "email": email},
        )
    monkeypatch.setattr(
        main,
        "authenticate_user",
        lambda _token: {"id": auth_id, "email": email, "email_verified": False},
    )
    response = client.post("/profiles", headers=headers(auth_id), json={"username": "No Claim"})
    assert response.status_code == 403
    with admin.connect() as connection:
        assert connection.scalar(
            text('SELECT auth_user_id FROM public."Users" WHERE email=:email'), {"email": email}
        ) is None


def test_photo_deletion_checks_owner_reorders_and_removes_objects(catalog, monkeypatch):
    client, admin, seller, other, _, _ = catalog
    removed_paths = []

    async def remove_objects(paths, _authorization):
        removed_paths.extend(paths)

    monkeypatch.setattr(main, "delete_storage_objects", remove_objects)
    body = {**draft(), "photos": [f"{seller}/one.jpg", f"{seller}/two.jpg"]}
    published = client.post("/listings", headers=headers(seller), json=body)
    assert published.status_code == 201, published.text
    listing = published.json()
    with admin.connect() as connection:
        photos = connection.execute(
            text("SELECT id, storage_path, position FROM public.listing_photos WHERE listing_id=:id ORDER BY position"),
            {"id": listing["id"]},
        ).mappings().all()

    path = f"/listings/{listing['id']}/photos/{photos[0]['id']}"
    assert client.delete(path, headers=headers(other)).status_code == 403
    assert client.delete(path, headers=headers(seller)).status_code == 204
    with admin.connect() as connection:
        remaining = connection.execute(
            text("SELECT storage_path, position FROM public.listing_photos WHERE listing_id=:id ORDER BY position"),
            {"id": listing["id"]},
        ).mappings().all()
    assert [(row["storage_path"], row["position"]) for row in remaining] == [(f"{seller}/two.jpg", 0)]
    assert removed_paths == [f"{seller}/one.jpg"]

    deleted = client.delete(f"/listings/{listing['id']}", headers=headers(seller))
    assert deleted.status_code == 200 and deleted.json()["status"] == "deleted"
    assert removed_paths == [f"{seller}/one.jpg", f"{seller}/two.jpg"]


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
    assert client.post(
        "/listings", json={**body, "photos": [f"{other}/foreign.jpg"]}, headers=headers(seller)
    ).status_code == 403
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


def test_legacy_offers_cannot_write_to_linked_listings(catalog):
    client, admin, seller, buyer, _, (seller_id, buyer_id) = catalog
    with admin.begin() as c:
        legacy_id = c.scalar(
            text("""INSERT INTO public."Listings"
            (seller_id,title,category,condition,selling_type,asking_price)
            VALUES (:seller,'Used desk','Furniture','Good','DIRECT',20) RETURNING id"""),
            {"seller": seller_id},
        )
    path = f"/listings/{legacy_id}/offers"
    assert client.post(path, json={"offered_price": "15.25"}).status_code == 401
    assert (
        client.post(
            path,
            headers=headers(buyer),
            json={"offered_price": "15.25", "buyer_id": seller_id},
        ).status_code
        == 403
    )
    response = client.post(
        path, headers=headers(buyer), json={"offered_price": "15.25"}
    )
    assert response.status_code == 201, response.text
    offer = response.json()
    assert offer["buyer_id"] == buyer_id and offer["status"] == "Pending"
    assert (
        client.post(
            path, headers=headers(buyer), json={"offered_price": 16}
        ).status_code
        == 409
    )
    assert client.get(path, headers=headers(seller)).json() == [offer]
    assert client.get(f"/users/{buyer_id}/offers", headers=headers(buyer)).json() == [
        offer
    ]
    assert (
        client.get(f"/users/{buyer_id}/offers", headers=headers(seller)).status_code
        == 403
    )
    offer_path = f"/directOffers/{offer['id']}"
    assert client.get(offer_path, headers=headers(seller)).json() == offer
    assert (
        client.patch(
            offer_path, headers=headers(seller), json={"offered_price": 16}
        ).status_code
        == 404
    )
    updated = client.patch(
        offer_path, headers=headers(buyer), json={"offered_price": 16}
    )
    assert updated.status_code == 200 and updated.json()["offered_price"] == 16
    assert updated.json()["status"] == "Pending"
    assert (
        client.patch(
            offer_path,
            headers=headers(buyer),
            json={"offered_price": 16, "status": "Accepted"},
        ).status_code
        == 422
    )

    for mode, kind, price in (
        ("fixed", "paid", "20"),
        ("auction", "paid", "10"),
        ("claim", "giveaway", "0"),
    ):
        listing = draft()
        listing.update(sale_mode=mode, classification=kind, asking_price=price)
        if mode != "auction":
            listing.pop("auction_deadline")
        published = client.post("/listings", headers=headers(seller), json=listing)
        assert published.status_code == 201, published.text
        linked_id = published.json()["id"]
        assert (
            client.post(
                f"/listings/{linked_id}/offers",
                headers=headers(buyer),
                json={"offered_price": 10},
            ).status_code
            == 409
        )
        assert client.get(f"/listings/{linked_id}").json()["status"] == "Available"
        if mode == "fixed":
            fixed_id = linked_id

    claims = {"claims": json.dumps({"sub": str(buyer)})}
    role = create_engine(os.environ["CATALOG_TEST_DATABASE_URL"])
    try:
        with (
            pytest.raises(DatabaseError, match="row-level security"),
            role.begin() as c,
        ):
            c.execute(
                text("SELECT set_config('request.jwt.claims',:claims,true)"), claims
            )
            c.execute(
                text("""INSERT INTO public."DirectOffers" (listing_id,buyer_id,offered_price,status)
                VALUES (:listing,:buyer,12,'Pending')"""),
                {"listing": fixed_id, "buyer": buyer_id},
            )
        with admin.begin() as c:
            historical = c.scalar(
                text("""INSERT INTO public."DirectOffers" (listing_id,buyer_id,offered_price,status)
                VALUES (:listing,:buyer,10,'Pending') RETURNING id"""),
                {"listing": fixed_id, "buyer": buyer_id},
            )
        assert (
            client.patch(
                f"/directOffers/{historical}",
                headers=headers(buyer),
                json={"offered_price": 16},
            ).status_code
            == 404
        )
        with role.begin() as c:
            c.execute(
                text("SELECT set_config('request.jwt.claims',:claims,true)"), claims
            )
            assert (
                c.execute(
                    text(
                        'UPDATE public."DirectOffers" SET offered_price=16 WHERE id=:id'
                    ),
                    {"id": historical},
                ).rowcount
                == 0
            )
    finally:
        role.dispose()


def test_completed_pickup_and_pending_offer_are_archived(catalog):
    client, admin, seller, buyer, _, (seller_id, buyer_profile_id) = catalog
    auction = draft()
    published = client.post("/listings", headers=headers(seller), json=auction)
    assert published.status_code == 201, published.text
    listing = published.json()
    commerce_id = listing["commerce_listing_id"]
    assert client.delete(f"/listings/{listing['id']}", headers=headers(buyer)).status_code == 403
    assert client.delete(f"/listings/{listing['id']}").status_code == 401
    assert client.post(
        f"/auctions/{commerce_id}/bids", headers=headers(buyer), json={"amount_cents": 1000}
    ).status_code == 200
    with admin.begin() as connection:
        connection.execute(
            text("UPDATE commerce.auctions SET deadline=clock_timestamp()-interval '1 second' WHERE listing_id=:id"),
            {"id": commerce_id},
        )
    assert client.post(f"/auctions/{commerce_id}/finalize", headers=headers(seller)).status_code == 200
    removed = client.delete(f"/listings/{listing['id']}", headers=headers(seller))
    assert removed.status_code == 200 and removed.json()["status"] == "archived"
    with admin.connect() as connection:
        assert connection.scalar(text('SELECT status FROM public."Listings" WHERE id=:id'), {"id": listing["id"]}) == "Archived"
        assert connection.scalar(text("SELECT status FROM commerce.listings WHERE id=:id"), {"id": commerce_id}) == "archived"
        assert connection.scalar(text("SELECT count(*) FROM commerce.purchases WHERE listing_id=:id"), {"id": commerce_id}) == 1

    with admin.begin() as connection:
        legacy_id = connection.scalar(
            text('''INSERT INTO public."Listings"
                (seller_id,title,description,category,condition,selling_type,asking_price,status)
                VALUES (:seller,'Pending offer item','', 'Furniture','Good','DIRECT',20,'Available')
                RETURNING id'''),
            {"seller": seller_id},
        )
        connection.execute(
            text('''INSERT INTO public."DirectOffers" (listing_id,buyer_id,offered_price,status)
                VALUES (:listing,:buyer,15,'Pending')'''),
            {"listing": legacy_id, "buyer": buyer_profile_id},
        )
    # A pending offer is activity; only the listing is archived, preserving the offer.
    archived = client.delete(f"/listings/{legacy_id}", headers=headers(seller))
    assert archived.status_code == 200 and archived.json()["status"] == "archived"
    with admin.connect() as connection:
        assert connection.scalar(text('SELECT status FROM public."Listings" WHERE id=:id'), {"id": legacy_id}) == "Archived"
        assert connection.scalar(text('SELECT count(*) FROM public."DirectOffers" WHERE listing_id=:id'), {"id": legacy_id}) == 1


def test_bid_racing_listing_delete_has_no_lost_bid_or_partial_state(catalog):
    client, admin, seller, buyer, _, _ = catalog
    response = client.post("/listings", headers=headers(seller), json=draft())
    assert response.status_code == 201, response.text
    listing = response.json()
    commerce_id = listing["commerce_listing_id"]
    barrier = Barrier(2)

    def bid():
        barrier.wait(timeout=5)
        return client.post(f"/auctions/{commerce_id}/bids", headers=headers(buyer), json={"amount_cents": 1000})

    def remove():
        barrier.wait(timeout=5)
        return client.delete(f"/listings/{listing['id']}", headers=headers(seller))

    with ThreadPoolExecutor(2) as pool:
        bid_result, delete_result = list(pool.map(lambda fn: fn(), (bid, remove)))
    assert delete_result.status_code == 200, delete_result.text
    with admin.connect() as connection:
        bids = connection.scalar(text("SELECT count(*) FROM commerce.bids WHERE listing_id=:id"), {"id": commerce_id})
        catalog_status = connection.scalar(text('SELECT status FROM public."Listings" WHERE id=:id'), {"id": listing["id"]})
        commerce_status = connection.scalar(text("SELECT status FROM commerce.listings WHERE id=:id"), {"id": commerce_id})
    if delete_result.json()["status"] == "archived":
        assert bid_result.status_code == 200
        assert bids == 1 and catalog_status == "Archived" and commerce_status == "archived"
    else:
        assert bid_result.status_code == 404
        assert bids == 0 and catalog_status is None and commerce_status is None


def test_purchase_racing_listing_delete_has_no_invalid_transaction(catalog):
    client, admin, seller, buyer, _, _ = catalog
    listing_input = draft()
    listing_input.update(sale_mode="fixed", asking_price="10.00")
    listing_input.pop("auction_deadline")
    response = client.post("/listings", headers=headers(seller), json=listing_input)
    assert response.status_code == 201, response.text
    listing = response.json()
    commerce_id = listing["commerce_listing_id"]
    barrier = Barrier(2)

    def purchase():
        barrier.wait(timeout=5)
        return client.post(f"/listings/{commerce_id}/buy", headers=headers(buyer))

    def remove():
        barrier.wait(timeout=5)
        return client.delete(f"/listings/{listing['id']}", headers=headers(seller))

    with ThreadPoolExecutor(2) as pool:
        purchase_result, delete_result = list(pool.map(lambda fn: fn(), (purchase, remove)))
    assert delete_result.status_code == 200, delete_result.text
    with admin.connect() as connection:
        purchases = connection.scalar(text("SELECT count(*) FROM commerce.purchases WHERE listing_id=:id"), {"id": commerce_id})
        catalog_status = connection.scalar(text('SELECT status FROM public."Listings" WHERE id=:id'), {"id": listing["id"]})
        commerce_status = connection.scalar(text("SELECT status FROM commerce.listings WHERE id=:id"), {"id": commerce_id})
    if delete_result.json()["status"] == "archived":
        assert purchase_result.status_code == 200
        assert purchases == 1 and catalog_status == "Archived" and commerce_status == "archived"
    else:
        assert purchase_result.status_code == 404
        assert purchases == 0 and catalog_status is None and commerce_status is None
