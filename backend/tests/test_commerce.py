"""Real Postgres integration tests. TEST_DATABASE_URL must be a disposable database.

Tests create and remove their own commerce schema. Auth is replaced at the service boundary;
Supabase transport and API validation are tested separately.
"""

import os
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from pathlib import Path
from threading import Barrier, Event
from uuid import UUID, uuid4

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.exc import DatabaseError, IntegrityError

import main
from commerce import Commerce

SELLER, A, B = uuid4(), uuid4(), uuid4()
PICKUP_LOCATION = "Stamp Student Union, main entrance"
BACKEND = Path(__file__).resolve().parents[1]
MIGRATIONS = BACKEND.parent / "supabase/migrations"
PICKUP_MIGRATION = MIGRATIONS / "20261204235500_commerce_pickup.sql"
TEST_MARKER = "terpcop:disposable"


def require_disposable(c):
    marker = c.scalar(
        text("""SELECT pg_catalog.shobj_description(oid, 'pg_database')
        FROM pg_catalog.pg_database WHERE datname = current_database()""")
    )
    if marker != TEST_MARKER:
        raise RuntimeError("Test database must be marked terpcop:disposable")


def commerce_schema_oid(c):
    return c.scalar(
        text("SELECT oid FROM pg_catalog.pg_namespace WHERE nspname='commerce'")
    )


@contextmanager
def owned_commerce_schema(db, *, before_pickup=None):
    with db.begin() as c:
        require_disposable(c)
        if commerce_schema_oid(c) is not None:
            raise RuntimeError("Test database already has a commerce schema")
        c.execute(
            text(
                (MIGRATIONS / "20261204210000_commerce.sql").read_text(encoding="utf-8")
            )
        )
        oid = commerce_schema_oid(c)
        if before_pickup:
            before_pickup(c)
        c.execute(text(PICKUP_MIGRATION.read_text(encoding="utf-8")))
    try:
        yield
    finally:
        with db.begin() as c:
            require_disposable(c)
            if commerce_schema_oid(c) != oid:
                raise RuntimeError("Test fixture no longer owns the commerce schema")
            c.execute(text("DROP SCHEMA commerce CASCADE"))


@pytest.fixture
def db():
    url = os.getenv("TEST_DATABASE_URL")
    if not url:
        pytest.skip("TEST_DATABASE_URL required: real disposable Postgres")
    db = create_engine(url, pool_size=8)
    try:
        yield db
    finally:
        db.dispose()


@pytest.fixture
def svc(db):
    with owned_commerce_schema(db):
        yield Commerce(db, UUID)


def seed(svc, mode="auction", classification="paid", amount=1000, expired=False):
    listing = uuid4()
    with svc.engine.begin() as c:
        c.execute(
            text("""INSERT INTO commerce.listings
              (id,seller_id,classification,sale_mode,price_cents,status,
               pickup_location,pickup_start,pickup_end)
            VALUES (:id,:seller,:kind,:mode,:amount,'published',:location,
                    now()+interval '10 minutes',now()+interval '1 hour')"""),
            {
                "id": listing,
                "seller": SELLER,
                "kind": classification,
                "mode": mode,
                "amount": amount,
                "location": PICKUP_LOCATION,
            },
        )
        if mode == "auction":
            c.execute(
                text("""INSERT INTO commerce.auctions(listing_id,deadline,starting_price_cents)
                VALUES (:id,clock_timestamp()+make_interval(secs => :seconds),:amount)"""),
                {"id": listing, "seconds": -1 if expired else 300, "amount": amount},
            )
    return listing


def error(code, fn):
    with pytest.raises(HTTPException) as exc:
        fn()
    assert exc.value.status_code == code
    return exc.value.detail


def race(fn):
    barrier = Barrier(2)

    def run(user):
        barrier.wait(timeout=5)
        try:
            return fn(user)
        except HTTPException as exc:
            return exc

    with ThreadPoolExecutor(2) as pool:
        return list(pool.map(run, [A, B]))


def expire(svc, listing):
    with svc.engine.begin() as c:
        c.execute(
            text(
                "UPDATE commerce.auctions SET deadline=clock_timestamp()-interval '1 second' WHERE listing_id=:id"
            ),
            {"id": listing},
        )


def test_equal_bid_race(svc):
    listing = seed(svc)
    results = race(lambda user: svc.bid(listing, 1000, str(user)))
    accepted = [x for x in results if isinstance(x, dict)]
    rejected = [x for x in results if isinstance(x, HTTPException)]
    assert len(accepted) == len(rejected) == 1
    assert rejected[0].status_code == 409
    assert rejected[0].detail["minimum_bid_cents"] == 1100
    with svc.engine.connect() as c:
        assert c.scalar(text("SELECT count(*) FROM commerce.bids")) == 1
    assert svc.read(listing, str(A))["current_bid_cents"] == 1000


def test_buy_race_and_retry(svc):
    listing = seed(svc, "fixed")
    results = race(lambda user: svc.acquire(listing, False, str(user)))
    purchases = [x for x in results if isinstance(x, dict)]
    assert len(purchases) == 1
    assert (
        sum(isinstance(x, HTTPException) and x.status_code == 409 for x in results) == 1
    )
    p = purchases[0]
    assert svc.acquire(listing, False, str(p["buyer_id"])) == p
    with svc.engine.connect() as c:
        assert c.scalar(text("SELECT count(*) FROM commerce.purchases")) == 1


def test_bid_rules_close_checkout(svc, monkeypatch):
    listing = seed(svc)
    error(403, lambda: svc.bid(listing, 1000, str(SELLER)))
    assert (
        error(409, lambda: svc.bid(listing, 999, str(A)))["minimum_bid_cents"] == 1000
    )
    error(409, lambda: svc.finalize(listing, str(A)))
    svc.bid(listing, 1000, str(A))
    svc.bid(listing, 1100, str(B))
    assert svc.read(listing, str(A))["caller_status"] == "outbid"
    expire(svc, listing)
    error(409, lambda: svc.bid(listing, 1200, str(A)))
    result = svc.finalize(listing, str(B))
    assert result["caller_status"] == "won"
    assert svc.finalize(listing, str(B))["purchase_id"] == result["purchase_id"]
    pid = result["purchase_id"]
    error(403, lambda: svc.checkout(pid, str(A), True))
    monkeypatch.setenv("DEMO_PAYMENT_ENABLED", "true")
    p = svc.checkout(pid, str(B), True)
    assert p["payment_label"] == "Demo payment · no money moved"
    assert p["amount_cents"] == 1100
    monkeypatch.setenv("DEMO_PAYMENT_ENABLED", "false")
    assert svc.checkout(pid, str(B), True) == p


def test_no_sale_and_pickup(svc, monkeypatch):
    listing = seed(svc, expired=True)
    assert svc.finalize(listing, str(A))["purchase_id"] is None
    assert svc.finalize(listing, str(A))["status"] == "closed"
    fixed = seed(svc, "fixed")
    error(403, lambda: svc.acquire(fixed, False, str(SELLER)))
    p = svc.acquire(fixed, False, str(A))
    monkeypatch.setenv("DEMO_PAYMENT_ENABLED", "false")
    p = svc.checkout(p["id"], str(A), True)
    assert p["payment_label"] == "Pay at pickup"
    assert svc.checkout(p["id"], str(A), True) == p


def test_free_validation(svc):
    for mode, kind, amount in [
        ("fixed", "giveaway", 0),
        ("claim", "giveaway", 1),
        ("auction", "giveaway", 0),
        ("claim", "paid", 100),
    ]:
        with pytest.raises(IntegrityError):
            seed(svc, mode, kind, amount)
    listing = seed(svc, "claim", "giveaway", 0)
    error(409, lambda: svc.acquire(listing, False, str(A)))
    p = svc.acquire(listing, True, str(A))
    assert p["amount_cents"] == 0
    assert svc.checkout(p["id"], str(A), True)["payment_status"] == "not_required"
    assert svc.acquire(listing, True, str(A)) == p
    error(409, lambda: svc.acquire(listing, True, str(B)))
    with pytest.raises(IntegrityError), svc.engine.begin() as c:
        c.execute(
            text("UPDATE commerce.listings SET price_cents=1 WHERE id=:id"),
            {"id": listing},
        )


def test_purchase_history_is_buyer_only_and_read_only(svc):
    fixed = seed(svc, "fixed")
    free = seed(svc, "claim", "giveaway", 0)
    won = seed(svc)
    bought = svc.acquire(fixed, False, str(A))
    claimed = svc.acquire(free, True, str(B))
    svc.bid(won, 1000, str(A))
    expire(svc, won)
    svc.finalize(won, str(A))

    mine = svc.purchases(str(A))
    assert [row["listing_id"] for row in mine] == [won, fixed]
    assert {row["source"] for row in mine} == {"fixed", "auction"}
    assert mine[1]["id"] == bought["id"]
    assert all("buyer_id" not in row for row in mine)
    theirs = svc.purchases(str(B))
    assert [row["id"] for row in theirs] == [claimed["id"]]
    assert theirs[0]["amount_cents"] == 0
    assert svc.purchases(str(SELLER)) == []
    with svc.engine.connect() as c:
        assert c.scalar(text("SELECT count(*) FROM commerce.purchases")) == 3


def test_clock_after_wait_and_rollback(svc):
    listing = seed(svc)
    entered = Event()
    original = svc.auction

    def auction(s, lid):
        entered.set()
        return original(s, lid)

    svc.auction = auction
    with ThreadPoolExecutor(1) as pool:
        with svc.engine.begin() as c:
            c.execute(
                text("SELECT * FROM commerce.auctions WHERE listing_id=:id FOR UPDATE"),
                {"id": listing},
            )
            future = pool.submit(svc.bid, listing, 1000, str(A))
            assert entered.wait(5)
            c.execute(
                text(
                    "UPDATE commerce.auctions SET deadline=clock_timestamp()-interval '1 second' WHERE listing_id=:id"
                ),
                {"id": listing},
            )
        error(409, future.result)
    with svc.engine.connect() as c:
        assert c.scalar(text("SELECT count(*) FROM commerce.bids")) == 0


def test_concurrent_finalize(svc):
    listing = seed(svc)
    svc.bid(listing, 1000, str(A))
    expire(svc, listing)
    results = race(lambda user: svc.finalize(listing, str(user)))
    assert all(isinstance(x, dict) and x["status"] == "closed" for x in results)
    with svc.engine.connect() as c:
        assert c.scalar(text("SELECT count(*) FROM commerce.purchases")) == 1


def test_ineligible_listing_and_database_uniqueness(svc):
    listing = seed(svc)
    with svc.engine.begin() as c:
        c.execute(
            text("UPDATE commerce.listings SET status='draft' WHERE id=:id"),
            {"id": listing},
        )
    error(409, lambda: svc.bid(listing, 1000, str(A)))
    error(409, lambda: svc.acquire(listing, False, str(A)))
    fixed = seed(svc, "fixed")
    error(409, lambda: svc.acquire(fixed, True, str(A)))
    p = svc.acquire(fixed, False, str(A))
    with pytest.raises(IntegrityError), svc.engine.begin() as c:
        c.execute(
            text("""INSERT INTO commerce.purchases
            (listing_id,seller_id,buyer_id,amount_cents,source,payment_status,payment_label)
            VALUES (:id,:seller,:buyer,1000,'fixed','pending','Pay at pickup')"""),
            {"id": fixed, "seller": SELLER, "buyer": B},
        )
    assert svc.checkout(p["id"], str(A))["amount_cents"] == 1000


def test_bid_insert_rolls_back_if_leader_update_fails(svc):
    listing = seed(svc)
    with svc.engine.begin() as c:
        c.execute(
            text("""CREATE FUNCTION commerce.reject_update() RETURNS trigger
            LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected failure'; END $$;
            CREATE TRIGGER reject_update BEFORE UPDATE ON commerce.auctions
            FOR EACH ROW EXECUTE FUNCTION commerce.reject_update();""")
        )
    with pytest.raises(DatabaseError):
        svc.bid(listing, 1000, str(A))
    with svc.engine.connect() as c:
        assert c.scalar(text("SELECT count(*) FROM commerce.bids")) == 0
        assert c.scalar(text("SELECT current_bid_cents FROM commerce.auctions")) is None


def test_http_database_flow(svc, monkeypatch):
    # This fixture owns commerce only; catalog profile/RLS behavior is tested
    # separately. Supply public profile names at that boundary.
    monkeypatch.setattr(
        svc,
        "pickup_profile",
        lambda session, user: {
            "id": "7" if user == SELLER else "8",
            "name": "Seller" if user == SELLER else "Buyer A",
        },
    )
    monkeypatch.setattr(main, "service", lambda: svc)
    monkeypatch.setenv("DEMO_PAYMENT_ENABLED", "true")
    client = TestClient(main.app)
    headers = {"Authorization": str(A)}
    listing = seed(svc)
    path = f"/auctions/{listing}"
    assert (
        client.post(
            path + "/bids", json={"amount_cents": 1000}, headers=headers
        ).status_code
        == 200
    )
    stale = client.post(
        path + "/bids", json={"amount_cents": 1000}, headers={"Authorization": str(B)}
    )
    assert stale.status_code == 409
    assert stale.json()["detail"]["minimum_bid_cents"] == 1100
    assert client.get(path, headers=headers).json()["caller_status"] == "leading"
    expire(svc, listing)
    result = client.post(path + "/finalize", headers=headers)
    assert result.status_code == 200
    pid = result.json()["purchase_id"]
    assert result.json()["caller_status"] == "won"
    pickup = client.get(f"/listings/{listing}/pickup", headers=headers).json()
    assert pickup["pickup_location"] == PICKUP_LOCATION
    seller_headers = {"Authorization": str(SELLER)}
    assert (
        client.get(f"/listings/{listing}/pickup", headers=seller_headers).json()
        == pickup
    )
    assert (
        client.get(
            f"/listings/{listing}/pickup", headers={"Authorization": str(B)}
        ).status_code
        == 403
    )
    assert (
        client.post(f"/purchases/{pid}/checkout", headers=seller_headers).status_code
        == 403
    )
    assert client.get(f"/purchases/{pid}", headers=seller_headers).status_code == 403
    response = client.post(f"/purchases/{pid}/checkout", headers=headers)
    assert response.status_code == 200
    assert response.json()["payment_label"] == "Demo payment · no money moved"
    assert (
        client.post(f"/purchases/{pid}/checkout", headers=headers).json()
        == response.json()
    )


def test_slow_poll_auth_does_not_hold_a_connection(svc, monkeypatch):
    listing = seed(svc)
    checked_in = Event()
    release = Event()

    def authenticate(token):
        if token == str(A):
            assert svc.engine.pool.checkedout() == 0
            checked_in.set()
            assert release.wait(10)
        return UUID(token)

    svc.auth = authenticate
    monkeypatch.setattr(main, "service", lambda: svc)
    client = TestClient(main.app)
    path = f"/auctions/{listing}"
    with ThreadPoolExecutor(2) as workers:
        poll = workers.submit(client.get, path, headers={"Authorization": str(A)})
        try:
            assert checked_in.wait(5)
            bid = workers.submit(
                client.post,
                path + "/bids",
                json={"amount_cents": 1000},
                headers={"Authorization": str(B)},
            )
            assert bid.result(timeout=5).status_code == 200
            assert not poll.done()
        finally:
            release.set()
        assert poll.result(timeout=5).json()["current_bid_cents"] == 1000


def test_poll_snapshot_is_read_only_and_coherent(svc, monkeypatch):
    listing = seed(svc)
    svc.bid(listing, 1000, str(A))
    expire(svc, listing)
    snapshot = svc.snapshot

    def finalize_mid_snapshot(session, auction, user, now):
        assert session.scalar(text("SHOW transaction_read_only")) == "on"
        assert session.scalar(text("SHOW transaction_isolation")) == "repeatable read"
        # Separate connection finalizes while the poll still holds its snapshot.
        with svc.engine.begin() as c:
            c.execute(text("SET LOCAL lock_timeout = '2s'"))
            c.execute(
                text("UPDATE commerce.auctions SET closed=true WHERE listing_id=:id"),
                {"id": listing},
            )
            c.execute(
                text("""INSERT INTO commerce.purchases
                (listing_id,seller_id,buyer_id,amount_cents,source,payment_status,payment_label)
                VALUES (:id,:seller,:buyer,1000,'auction','pending','Pay at pickup')"""),
                {"id": listing, "seller": SELLER, "buyer": A},
            )
        return snapshot(session, auction, user, now)

    with monkeypatch.context() as patch:
        patch.setattr(svc, "snapshot", finalize_mid_snapshot)
        old = svc.read(listing, str(A))
    assert old["status"] == "expired"
    assert old["purchase_id"] is None
    new = svc.read(listing, str(A))
    assert new["caller_status"] == "won"
    assert new["purchase_id"] is not None


@pytest.mark.parametrize(
    "mode,kind,price", [("claim", "giveaway", 0), ("fixed", "paid", 1000)]
)
def test_acquisition_snapshots_pickup(svc, mode, kind, price):
    listing = seed(svc, mode, kind, price)
    error(404, lambda: svc.pickup(listing, str(SELLER)))
    p = svc.acquire(listing, mode == "claim", str(A))
    with svc.engine.begin() as c:
        c.execute(
            text(
                "UPDATE commerce.listings SET pickup_location='Different location' WHERE id=:id"
            ),
            {"id": listing},
        )
    pickup = svc.pickup(listing, str(A))
    assert pickup == svc.pickup(listing, str(SELLER))
    assert pickup["pickup_location"] == p["pickup_location"] == PICKUP_LOCATION
    assert (
        pickup["pickup_start"]
        == p["pickup_start"]
        < p["pickup_end"]
        == pickup["pickup_end"]
    )
    error(403, lambda: svc.pickup(listing, str(B)))


def test_pickup_migration_preserves_legacy_checkout(db):
    purchase, listing = uuid4(), uuid4()

    def insert_legacy(c):
        c.execute(
            text("""INSERT INTO commerce.listings
            (id,seller_id,classification,sale_mode,price_cents,status)
            VALUES (:listing,:seller,'paid','fixed',1000,'acquired')"""),
            {"listing": listing, "seller": SELLER},
        )
        c.execute(
            text("""INSERT INTO commerce.purchases
            (id,listing_id,buyer_id,amount_cents,source,payment_status,payment_label)
            VALUES (:purchase,:listing,:buyer,1000,'fixed','demo_paid','Demo payment · no money moved')"""),
            {"purchase": purchase, "listing": listing, "buyer": A},
        )

    with owned_commerce_schema(db, before_pickup=insert_legacy):
        service = Commerce(db, UUID)
        assert (
            service.checkout(purchase, str(A), submit=True)["payment_label"]
            == "Demo payment · no money moved"
        )
        assert service.pickup(listing, str(SELLER))["pickup_location"] is None


def test_reset_and_fixture_guards(svc):
    listing = seed(svc, "fixed")
    sql = (BACKEND / "demo_reset.sql").read_text(encoding="utf-8")
    db = svc.engine
    with db.begin() as c:
        name = db.dialect.identifier_preparer.quote(
            c.scalar(text("SELECT current_database()"))
        )
        c.exec_driver_sql(f"COMMENT ON DATABASE {name} IS NULL")
    try:
        with (
            pytest.raises(RuntimeError, match="must be marked"),
            owned_commerce_schema(db),
        ):
            pytest.fail("Fixture accepted unmarked database")
        with pytest.raises(DatabaseError, match="reset refused"), db.connect() as c:
            c.exec_driver_sql(sql)
        with db.connect() as c:
            assert c.scalar(text("SELECT id FROM commerce.listings")) == listing
    finally:
        with db.begin() as c:
            c.exec_driver_sql(f"COMMENT ON DATABASE {name} IS 'terpcop:disposable'")
    with (
        pytest.raises(RuntimeError, match="already has a commerce schema"),
        owned_commerce_schema(db),
    ):
        pytest.fail("Fixture accepted existing commerce schema")
    with db.connect() as c:
        assert c.scalar(text("SELECT id FROM commerce.listings")) == listing
        c.exec_driver_sql(sql)
    with db.connect() as c:
        assert (
            c.scalar(
                text(
                    "SELECT count(*) FROM commerce.listings WHERE pickup_location IS NOT NULL AND pickup_start < pickup_end"
                )
            )
            == 4
        )
        assert (
            c.scalar(
                text("SELECT count(*) FROM commerce.listings WHERE id=:id"),
                {"id": listing},
            )
            == 0
        )
