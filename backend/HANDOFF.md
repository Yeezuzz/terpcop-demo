# Auction and checkout handoff — Nihal / Aathy / Wes / Jason

Local demo: Wednesday, December 9, 2026, 7:00 p.m. ET. No payment provider or card input.

## Run

From `backend`, `uv sync`, copy `.env.example` to `.env`, fill in the local Supabase values, then run `uv run uvicorn main:app --env-file .env --reload` (port 8000).

Apply Supabase migrations to the **local** database (`supabase migration up` from the repo root). The backend `DATABASE_URL` must use `postgresql+psycopg://` and a trusted backend role that can access `commerce` and bypass RLS (local `postgres` works). Never give this credential to React. Tables in the private `commerce` schema have RLS enabled and no browser policies. The existing remote-schema migration remains unchanged.

All endpoints require `Authorization: Bearer <Supabase access_token>`. The adapter calls Supabase `/auth/v1/user`; it does not implement sign-in or accept a user ID from the request. No scheduler exists; any authenticated user may safely finalize an expired auction. No unauthenticated cron endpoint exists.

## Frontend contract

Amounts are integer cents; IDs are UUIDs; timestamps are ISO 8601 with timezone. All successful calls return 200, including retries.

| Method | Path | JSON body | Result |
| --- | --- | --- | --- |
| GET | `/auctions/{listing_id}` | none | Auction polling snapshot |
| POST | `/auctions/{listing_id}/bids` | `{"amount_cents":1000}` | Updated snapshot |
| POST | `/auctions/{listing_id}/finalize` | none | Closed snapshot; buyer gets purchase ID |
| POST | `/listings/{listing_id}/buy` | none | Durable purchase at stored fixed price |
| POST | `/listings/{listing_id}/claim` | none | Durable $0 pickup; no checkout needed |
| GET | `/listings/{listing_id}/pickup` | none | Saved campus location and time window for the seller or buyer |
| GET | `/purchases/{purchase_id}` | none | Buyer's purchase and checkout result |
| POST | `/purchases/{purchase_id}/checkout` | none | Idempotent local payment result |

Snapshot example:

```json
{"listing_id":"00000000-0000-0000-0000-000000000001","deadline":"2026-12-10T00:03:00Z","server_time":"2026-12-10T00:00:00Z","current_bid_cents":1000,"minimum_bid_cents":1100,"status":"open","caller_status":"leading","purchase_id":null}
```

`status`: `open`, `expired`, `closed`. `caller_status`: `not_bid`, `leading`, `outbid`, `won`. An expired unfinalized leader stays `leading` until the durable win is created. Before any bids `current_bid_cents` is null and the minimum is the starting price. Purchase IDs are returned only to their buyer.

Purchase/checkout example (IDs abbreviated here; real IDs are UUIDs):

```json
{"id":"purchase-uuid","listing_id":"listing-uuid","buyer_id":"buyer-uuid","seller_id":"seller-uuid","amount_cents":2000,"source":"fixed","payment_status":"demo_paid","payment_label":"Demo payment · no money moved","created_at":"2026-12-10T00:00:00Z","pickup_location":"Stamp Student Union, main entrance","pickup_start":"2026-12-10T00:10:00Z","pickup_end":"2026-12-10T01:00:00Z"}
```

The pickup endpoint returns `listing_id`, `pickup_location`, `pickup_start`, and `pickup_end` from that saved purchase. Both parties can open it by listing ID. It returns `404` before acquisition and `403` for unrelated callers. The three pickup fields are null together on purchases created before the migration. Show “Pickup details unavailable” for those records. Both `/purchases` operations remain buyer-only. Sellers use the pickup endpoint.

`source`: `fixed`, `claim`, `auction`. Paid purchases start `pending` with label `Pay at pickup`. Submitting checkout stores `demo_paid` and the required demo label when `DEMO_PAYMENT_ENABLED=true`; otherwise it stores `pay_at_pickup` / `Pay at pickup`. The first result persists even if configuration changes. Free claims start `not_required` / `No payment required`; skip checkout. Same buyer + same listing retries return the original purchase; another buyer gets 409. There is no client price field and no card-data field.

Errors use FastAPI's `detail` envelope. Business error example: `409 {"detail":{"message":"Bid too low","minimum_bid_cents":1100}}`. Show the refreshed minimum and poll again. Other 409s cover ended/open-at-finalize auctions, unavailable/acquired listings, and wrong acquisition method. 401 = missing/invalid Supabase session; 403 = seller attempt or nonbuyer checkout; 404 = missing resource; 422 = invalid UUID, noninteger/out-of-range bid or extra bid fields; 503 = unavailable/misconfigured Auth transport. FastAPI validation errors have its standard array `detail` shape.

Poll authenticated GET every 1–2 seconds while the auction is on screen. The response is unchanged and comes from one consistent, read-only snapshot. Use `server_time` and `deadline` for the countdown. On `expired`, POST finalize and refresh. Bidding stops at the database deadline even if nobody finalizes. On `won`, use the returned purchase ID for checkout and the listing ID for pickup. Sellers can refresh pickup after closing. Finalization and checkout can both be retried after a lost response. Route React through Vite's `/api` proxy to port 8000 and strip `/api`.

## Jason: shared-schema review

Team `main` at `2668d90` has a shared async database helper and a bigint `public."Users"` table. It has no catalog, pickup fields, Auth dependency, or scheduler. Commerce uses Supabase Auth UUIDs. Jason should confirm how those UUIDs map to profiles and which session dependency to use at integration. This branch keeps its synchronous SQLAlchemy service and scoped listing contract until those decisions land.

Map the canonical catalog to UUID listing/seller IDs, `paid|giveaway`, `fixed|auction|claim`, integer `price_cents`, and `draft|published|acquired|closed`. For pickup, publish a nonblank public campus meeting point and a complete `timestamptz` window with `pickup_start < pickup_end`. Add details to previously published listings before accepting bids or acquisitions. Auction wins, fixed buys, and free claims copy all three fields and the seller into the purchase in the acquisition transaction. Legacy purchases keep their payment result, gain the listing's seller ID, and have null pickup fields because no details had been agreed in this schema.

Giveaway constraints apply to every insert/update (including drafts): claim-only, zero cents. Paid items require positive cents and fixed/auction mode. Auction starting price is stored separately in `commerce.auctions`. Jason's publisher must create listing + auction atomically, using the same starting price initially. No auction creation or listing CRUD endpoint was added.

Catalog edits must lock an existing auction row **before** its listing row, matching bid/finalize lock order. Freeze seller, classification, sale mode, starting price, deadline, and agreed pickup terms after publish, while allowing a one-time backfill for listings without pickup details. Review the catalog's cancellation and editing policies before wiring in its update routes. The purchase's unique listing key protects against duplicate acquisition.

## Demo reset and bid race

1. Start a dedicated local Supabase project and apply the migrations. Confirm the active database with `SELECT current_database();`.
2. As its database owner, deliberately mark that database with `COMMENT ON DATABASE "postgres" IS 'terpcop:local-demo';` (replace `"postgres"` with its actual name). The reset also accepts `terpcop:disposable`. This database comment lives outside `commerce`; migrations and the reset never create it for you. Use `COMMENT ON DATABASE "postgres" IS NULL;` to revoke reset authorization.
3. Replace the placeholder seller UUID in a local copy of `demo_reset.sql` with the local seller's Supabase Auth UUID. Execute the whole SQL file in psql (`-v ON_ERROR_STOP=1`) or Studio. The script checks the marker before truncation, then creates a 3-minute auction, a fixed item, a giveaway, and an expired no-bid auction. Pickup is at Stamp Student Union, main entrance, from 10 minutes to 1 hour after reset. The script preserves Supabase users.
4. Sign in as two separate buyers. Rerun reset to start a new auction clock when rehearsing.

Nihal: two equal bids contend for the same auction row. One transaction gets the lock, inserts its bid and updates the leader together. The second then sees the committed amount and gets 409 with a $1-higher minimum. The clock is read after locking, so waiting cannot preserve an old pre-deadline time. To show it, send concurrent POSTs for 1000 cents with the two buyer tokens; expect one 200 and one 409/minimum 1100, then poll both callers. Buy the fixed item concurrently to show one purchase, claim the giveaway, and finalize the expired empty auction. After the active auction expires, finalize as the winning buyer and click demo checkout twice: the purchase ID/result stay the same.

## Checks

Create a fresh disposable database and run `COMMENT ON DATABASE terpcop_test IS 'terpcop:disposable';` as its owner (using its actual name). Set `TEST_DATABASE_URL` and run `uv run pytest -q` from `backend`. The fixture refuses unmarked targets and any existing `commerce` schema. It applies both commerce migrations and drops only the schema it created, after rechecking the marker and schema identity. Integration tests skip if the URL is unset. Run `uv run ruff check .`, `uv run ruff format --check .`, and `git diff --check`.

The review run passed 18 tests on a fresh PostgreSQL 17.2 database. The suite covers a bid completing during blocked polling Auth, a consistent read-only poll during a concurrent close, the equal-bid, fixed-buy, and close races, legacy purchase migration, pickup and checkout permissions, and reset refusal and success. Ruff lint and format passed from `backend`. The test run emitted the existing FastAPI/OpenTelemetry deprecation warning.

Supabase CLI 3.5.0 started an isolated local project and applied the original schema migration plus both commerce migrations. Real password sign-in for one seller and two buyers supplied access tokens to FastAPI's test client. The smoke test passed the two-buyer $10 race, empty and winning finalization, pickup visibility, checkout retries, fixed buy, and free claim using seeded listings. Catalog publishing remains unverified until Jason's endpoint lands.

## Draft PR

**Title**  Add transactional auctions, checkout, and campus pickup

**Body**

Add database-backed bidding, fixed purchases, free claims, and demo checkout. Resolve Supabase Auth before opening commerce transactions and serve auction polls from a consistent, read-only snapshot. Save the agreed campus pickup window on each acquisition and let both parties read it. Require an explicit database marker before resets or test cleanup.

The pickup migration keeps existing purchases and payment results. Jason should review how the catalog maps its listing, seller, and pickup fields to commerce. Verified with 18 PostgreSQL tests and a disposable Supabase smoke test using real seller and buyer tokens. Ruff lint, format, and Git whitespace checks passed.

**Demo checklist**

- [ ] Reset the marked demo database and sign in as seller and two buyers.
- [ ] Submit simultaneous $10 bids and show one success and one 409 with an $11 minimum.
- [ ] Close the expired auction, open the same pickup card as winner and seller, then submit winner checkout twice.
- [ ] Buy the fixed listing and claim the giveaway. Verify the giveaway skips payment.
