"""Catalog API tests against a marked, migrated disposable Supabase database."""

import json
import os
from datetime import UTC, datetime, timedelta
from hashlib import sha256
from io import BytesIO
from uuid import UUID, uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import create_engine, text
from sqlalchemy.exc import DatabaseError

import listing_photos
import listing_prices
import main
from commerce import Commerce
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


def test_verified_retail_offer_is_bound_to_publication(catalog, monkeypatch):
    client, admin, seller, other, _, _ = catalog
    day = datetime.now(UTC).date().isoformat()
    urls = [
        "https://bottles.example/products/freesip-navy-24oz",
        "https://retail.example/owala-navy-24oz",
    ]
    lines = [
        f"new retail | new | {day} | USD {amount} | Owala FreeSip 24 oz Navy | offer-{index}"
        for index, amount in enumerate(["29.99", "39.99"])
    ]
    offset = len(lines[0]) + 1
    evidence = {
        "steps": [
            {"type": "google_search_result", "result": []},
            {
                "type": "url_context_result",
                "result": [{"url": url, "status": "success"} for url in urls],
            },
            {
                "type": "model_output",
                "content": [
                    {
                        "type": "text",
                        "text": "\n".join(lines),
                        "annotations": [
                            {
                                "type": "url_citation",
                                "start_index": start,
                                "end_index": start + len(line),
                                "url": url,
                            }
                            for start, line, url in zip(
                                [0, offset], lines, urls, strict=True
                            )
                        ],
                    }
                ],
            },
        ],
    }

    async def grounded(_, payload, **_kwargs):
        assert "cover_sha256" not in payload["input"]
        assert "draft_id" not in payload["input"]
        return evidence

    monkeypatch.setattr(listing_prices, "interact", grounded)
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "test-only")
    monkeypatch.setattr(
        listing_photos,
        "storage",
        lambda: httpx.AsyncClient(
            base_url="https://storage.example/",
            transport=httpx.MockTransport(lambda _: httpx.Response(200)),
        ),
    )

    def jpeg(color):
        image = BytesIO()
        Image.new("RGB", (64, 64), color).save(image, "JPEG")
        return image.getvalue()

    cover = jpeg("blue")
    listing = {
        **draft(),
        "title": "Owala FreeSip 24 oz",
        "description": "Navy Owala bottle",
        "category": "Household",
        "sale_mode": "fixed",
    }
    del listing["auction_deadline"]
    query = {
        "title": listing["title"],
        "category": listing["category"],
        "identity": "Owala FreeSip, 24 oz",
        "condition": "good",
        "wear": "",
        "color": "Navy",
    }

    def quote(draft_id, changes=None):
        response = client.post(
            "/price-suggestions",
            headers=headers(seller),
            json={
                **query,
                **(changes or {}),
                "draft": {
                    "draft_id": draft_id,
                    "description": listing["description"],
                    "cover_sha256": sha256(cover).hexdigest(),
                },
            },
        )
        assert response.status_code == 200, response.text
        return response.json()

    def publish(draft_id, token=None, changes=None, author=seller, image=cover):
        response = client.post(
            "/listings/with-photos",
            headers=headers(author),
            data={
                "draft_id": draft_id,
                "listing": json.dumps(
                    {**listing, **(changes or {}), "retail_comparison_token": token}
                ),
            },
            files={"photos": ("cover.jpg", image, "image/jpeg")},
        )
        assert response.status_code == 201, response.text
        return response.json()

    expected = {
        "amount_cents": 2999,
        "source_label": "bottles.example",
        "source_url": urls[0],
        "checked_on": day,
    }
    draft_id = str(uuid4())
    result = quote(draft_id)
    assert result["retailUsd"] == 34.99
    assert result["comparison"]["offer"] == expected
    token = result["comparison"]["token"]
    row = publish(draft_id, token)
    assert row["retail_comparison"] == expected
    path = f"/listings/{row['id']}"
    assert client.get(path).json()["retail_comparison"] == expected
    assert (
        client.get("/listings", params={"q": listing["title"]}).json()[0][
            "retail_comparison"
        ]
        == expected
    )
    assert publish(draft_id, token)["id"] == row["id"]
    assert publish(draft_id, token, author=other)["retail_comparison"] is None
    assert publish(str(uuid4()), token)["retail_comparison"] is None

    for changes, image in (
        ({"description": "Navy Owala FreeSip 32 oz"}, cover),
        ({"asking_price": "29.99"}, cover),
        ({"asking_price": "40.00"}, cover),
        (
            {
                "sale_mode": "claim",
                "classification": "giveaway",
                "asking_price": "0.00",
            },
            cover,
        ),
        ({}, jpeg("red")),
    ):
        variant_draft = str(uuid4())
        proof = quote(variant_draft)["comparison"]["token"]
        assert (
            publish(variant_draft, proof, changes, image=image)["retail_comparison"]
            is None
        )

    invalid_draft = str(uuid4())
    assert "comparison" not in quote(invalid_draft, {"size": "32 oz"})
    assert publish(invalid_draft)["retail_comparison"] is None
    forged_draft = str(uuid4())
    payload = quote(forged_draft)["comparison"]["token"]
    assert publish(forged_draft, payload + "0")["retail_comparison"] is None

    auction_draft = str(uuid4())
    auction = publish(
        auction_draft,
        quote(auction_draft)["comparison"]["token"],
        {"sale_mode": "auction", "auction_duration_seconds": 600},
    )
    assert auction["retail_comparison"] == expected
    assert auction["auction_current_bid_cents"] is None
    commerce = Commerce(admin, auth=lambda user: user)
    commerce_id = UUID(auction["commerce_listing_id"])
    for amount in (2000, 2999):
        commerce.bid(commerce_id, amount, other)
        detail = client.get(f"/listings/{auction['id']}").json()
        assert detail["auction_current_bid_cents"] == amount
        assert detail["retail_comparison"] == expected
        results = client.get("/listings", params={"q": listing["title"]}).json()
        assert next(row for row in results if row["id"] == auction["id"]) == detail

    edited = client.patch(
        path, headers=headers(seller), json={"title": "Owala FreeSip 32 oz"}
    )
    assert edited.status_code == 200 and edited.json()["retail_comparison"] is None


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
    assert client.get("/me", headers=headers(unlinked)).status_code == 403
    assert client.get("/me", headers=headers(seller)).json() == {
        "id": seller_id,
        "username": str(seller),
    }
    assert client.get("/me", headers=headers(buyer)).json() == {
        "id": buyer_id,
        "username": str(buyer),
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
    assert listing["photos"] == []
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


def test_expiry_filters_public_catalog_without_changing_listing_status(catalog):
    client, admin, seller, _, _, (seller_id, _) = catalog
    body = draft()
    prefix = body["title"]
    body.pop("auction_deadline")
    listings = []
    for mode, classification, price in (
        ("auction", "paid", "10.00"),
        ("fixed", "paid", "10.00"),
        ("claim", "giveaway", "0.00"),
    ):
        response = client.post(
            "/listings",
            json={
                **body,
                "title": f"{prefix} {mode}",
                "sale_mode": mode,
                "classification": classification,
                "asking_price": price,
                **({"auction_duration_seconds": 60} if mode == "auction" else {}),
            },
            headers=headers(seller),
        )
        assert response.status_code == 201, response.text
        listings.append(response.json())
    auction, fixed, claim = listings

    def public_ids(**params):
        response = client.get("/listings", params=params)
        assert response.status_code == 200, response.text
        return {listing["id"] for listing in response.json()}

    assert public_ids(q=prefix) == {auction["id"], fixed["id"], claim["id"]}
    with admin.begin() as connection:
        require_disposable(connection)
        connection.execute(
            text(
                "UPDATE commerce.auctions SET deadline=clock_timestamp() WHERE listing_id=:id"
            ),
            {"id": UUID(auction["commerce_listing_id"])},
        )

    assert public_ids(q=prefix) == {fixed["id"], claim["id"]}
    assert {fixed["id"], claim["id"]} <= public_ids(
        category=body["category"], status="Available"
    )
    assert auction["id"] not in public_ids(
        category=body["category"], status="Available"
    )
    details = client.get(f"/listings/{auction['id']}").json()
    assert details["status"] == "Available"
    assert details in client.get(f"/users/{seller_id}/listings").json()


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


def test_ordered_gallery_and_retry(catalog, monkeypatch):
    import io

    import httpx
    from PIL import Image

    import listing_photos

    client, admin, seller, other, unlinked, _ = catalog
    body = draft()
    draft_id = str(uuid4())
    objects = {}
    uploads = []
    fail_second = True
    timeout = True

    def storage_request(request):
        path = request.url.path
        if request.method == "DELETE":
            for name in json.loads(request.content)["prefixes"]:
                objects.pop(path + "/" + name, None)
        else:
            uploads.append(path)
            if timeout:
                objects[path] = request.content
                raise httpx.ReadTimeout("Lost upload response")
            if fail_second and path.endswith("/1.jpg"):
                return httpx.Response(503)
            objects[path] = request.content
        return httpx.Response(200)

    monkeypatch.setenv("SUPABASE_URL", "https://storage.example")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "test-only")
    monkeypatch.setattr(
        listing_photos,
        "storage",
        lambda: httpx.AsyncClient(
            base_url="https://storage.example/storage/v1/object/",
            transport=httpx.MockTransport(storage_request),
        ),
    )

    def jpeg(color):
        data = io.BytesIO()
        Image.new("RGB", (64, 64), color).save(data, "JPEG")
        return data.getvalue()

    pair = (jpeg("red"), jpeg("blue"))

    def send(user=seller, images=pair):
        return client.post(
            "/listings/with-photos",
            data={"draft_id": draft_id, "listing": json.dumps(body)},
            files=[
                ("photos", ("untrusted.jpg", data, "image/jpeg")) for data in images
            ],
            headers=headers(user) if user else {},
        )

    assert send(None).status_code == 401
    assert send(unlinked).status_code == 403
    assert send(images=[jpeg("red"), b"bad"]).status_code == 422
    assert send(images=[b"x" * (256 * 1024 + 1)]).status_code == 413
    assert send(images=[jpeg("red")] * 11).status_code == 422
    assert not uploads
    assert send().status_code == 503
    timeout = False
    # Simulate recovery after a timeout with a potentially late Storage write.
    with admin.begin() as conn:
        conn.execute(
            text("""UPDATE commerce.photo_batches SET created_at=now()-interval '6 minutes'
          WHERE seller_id=:id AND draft_id IS NULL"""),
            {"id": seller},
        )

    async def recover():
        async with listing_photos.AsyncSession(get_engine()) as session:
            await listing_photos.remove_pending(session)

    client.portal.call(recover)
    assert not objects
    assert send().status_code == 503
    assert not objects
    fail_second = False
    deadline = body["auction_deadline"]
    body["auction_deadline"] = (datetime.now(UTC) - timedelta(minutes=2)).isoformat()
    assert send().status_code == 422
    assert not objects
    body["auction_deadline"] = deadline
    response = send()
    assert response.status_code == 201, response.text
    row = response.json()
    assert len(objects) == len(row["photos"]) == 2
    for index, url in enumerate(row["photos"]):
        assert url.endswith(f"/{index}.jpg")
        path = url.removeprefix("https://storage.example").replace("/public/", "/")
        pixel = Image.open(io.BytesIO(objects[path])).getpixel((0, 0))
        assert pixel[index * 2] > 240
    assert send().json() == row
    assert len(uploads) == 7
    assert client.get(f"/listings/{row['id']}").json() == row
    assert client.get("/listings", params={"q": body["title"]}).json() == [row]
    assert send(other).json()["id"] != row["id"]
    with admin.connect() as conn:
        assert (
            conn.scalar(
                text(
                    "SELECT count(*) FROM commerce.photo_batches WHERE draft_id=:id AND listing_id IS NULL"
                ),
                {"id": draft_id},
            )
            == 0
        )
