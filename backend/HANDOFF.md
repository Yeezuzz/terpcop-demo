# TerpCop catalog, auctions, and checkout

Demo Wednesday, December 9, 2026 at 7:00 p.m. ET. Integrated team base `52d1d2c908f639422397a2fa5e2fb1c9d1a8fb87` with commerce commit `77772bb`.

## Aathy and Wes

Use the existing Vite `/api` proxy and send `Authorization: Bearer <access_token>` for listing writes and all commerce calls. Published listings have two IDs. Use the bigint `id` for the catalog and the UUID `commerce_listing_id` for every auction, buy, claim, and pickup call. Public browse reads are `GET /listings`, `GET /listings/{id}`, and `GET /users/{seller_id}/listings`. An older listing with `commerce_listing_id: null` has no commerce controls.

`POST /listings` returns `201`. The seller must have a marketplace profile linked by `Users.auth_user_id`. Omit `seller_id` or send the caller's linked profile ID for compatibility. Send decimal strings for price and time zone offsets for timestamps. The following examples use the demo date. Use a future auction deadline in rehearsal.

```json
{
  "title": "Maryland hoodie", "category": "Merch", "condition": "Good",
  "asking_price": "10.00", "classification": "paid", "sale_mode": "auction",
  "auction_deadline": "2026-12-09T19:03:00-05:00",
  "pickup_location": "Stamp Student Union, main entrance",
  "pickup_start": "2026-12-09T19:10:00-05:00", "pickup_end": "2026-12-09T20:00:00-05:00"
}
```

Example response fields, also returned by the browse routes:

```json
{
  "id": 42, "seller_id": 7, "title": "Maryland hoodie", "status": "Available",
  "commerce_listing_id": "8a43c77e-6a63-4bc4-9d17-bb8b090e77c4",
  "selling_type": "AUCTION", "classification": "paid", "sale_mode": "auction",
  "asking_price": 10.0, "price_cents": 1000, "auction_deadline": "2026-12-10T00:03:00Z"
}
```

For fixed price, send `paid` / `fixed` and a positive price. For a giveaway, send `giveaway` / `claim` and `"0.00"`. Both omit `auction_deadline` and map to catalog `selling_type: "DIRECT"`. If a client still sends `selling_type`, it must match the mode. The seller may patch descriptive fields on an available linked listing. The seller, price, sale mode, deadline, pickup terms, and commerce-managed status are fixed after publishing.

| Method and path | Body or result |
| --- | --- |
| `GET /auctions/{commerce_listing_id}` | Poll for `status`, `caller_status`, `deadline`, `server_time`, `current_bid_cents`, `minimum_bid_cents`, and `purchase_id` |
| `POST /auctions/{commerce_listing_id}/bids` | `{"amount_cents":1000}` returns the updated poll snapshot |
| `POST /auctions/{commerce_listing_id}/finalize` | Empty body returns the closed poll snapshot |
| `POST /listings/{commerce_listing_id}/buy` | Empty body returns the fixed-price purchase |
| `POST /listings/{commerce_listing_id}/claim` | Empty body returns a $0 purchase with `payment_status: "not_required"` |
| `GET /listings/{commerce_listing_id}/pickup` | Buyer and seller see the saved pickup card |
| `GET /purchases/{purchase_id}` | Buyer reads the purchase, amount, pickup, and payment result |
| `POST /purchases/{purchase_id}/checkout` | Buyer submits an empty body and receives the saved result |

Poll every 1–2 seconds and use `server_time` with `deadline` for the countdown. `open` accepts bids, `expired` means bidding has stopped, and `closed` means finalization is complete. Any signed-in caller can finalize after the deadline. Only the `won` caller gets `purchase_id`. A sale marks the catalog `Sold` in the same transaction. An empty close marks it `Out of stock`. Refresh the catalog after finalization. The catalog stays `Available` while an expired auction awaits finalization.

In the $10 race, one request returns `200` and one returns `409` with `{"detail":{"message":"Bid too low","minimum_bid_cents":1100}}`. Show the new minimum and repoll. The locked auction row makes the second bidder read the first bidder’s committed amount before checking the minimum. Other responses include `401` for invalid or missing Auth, `403` for unmapped sellers, owner mismatches, or unrelated pickup access, `404` for missing records or pre-acquisition pickup, `409` for unavailable listings and immutable terms, and `422` for invalid publication or bids.

The pickup card returns `listing_id` (the commerce UUID), `pickup_location`, `pickup_start`, and `pickup_end`. Use it for the buyer and seller after acquisition. Legacy purchases without a saved window return null pickup fields. Buyers may submit paid checkout repeatedly. With `DEMO_PAYMENT_ENABLED=true`, the result persists as `demo_paid` / **Demo payment · no money moved**. With simulation off, the result is `pay_at_pickup` / **Pay at pickup**. Free claims go straight to pickup.

## Database and rehearsal

The app retains main's async catalog session and shutdown lifecycle. The existing synchronous commerce transactions use the same configured database via psycopg. Configure `DATABASE_URL` with the restricted `marketplace_api` login and `SUPABASE_URL` plus `SUPABASE_PUBLISHABLE_KEY` locally. Start from `backend` with `uv sync --locked` and `uv run uvicorn main:app --reload`.

For a fresh disposable Supabase project, initialize the CLI in a scratch workdir. Put a timestamped copy of `backend/sql/catalog_disposable_baseline.sql` in its `supabase/migrations` directory, followed by `backend/sql/marketplace_cloud_setup.sql`, then the three branch migrations in timestamp order. The baseline and setup must sort before `20261204210000`. Use a unique local project ID. Start the disposable stack, mark its database `COMMENT ON DATABASE "postgres" IS 'terpcop:disposable';` as the owner, and provision the local restricted role password through a local credential channel.

Sign up and sign in as one seller and two buyers through the local Auth server. Provision the seller's `public."Users"` row with their verified Auth user UUID in `auth_user_id`, plus a username and email. Do this as the local operator. The existing legacy user routes do not link Auth accounts. Never infer the linkage from a matching email. Run `POST /listings` as the seller and use the resulting IDs for the rehearsal. Use a short deadline and wait for expiry.

Seeded fallback if catalog setup or profile linkage is unavailable: use the marked local database and replace the seller UUID in a local copy of `demo_reset.sql`. Run the entire SQL file with `psql -v ON_ERROR_STOP=1` or Studio. It requires the database comment `terpcop:local-demo` or `terpcop:disposable`. In a catalog-enabled database it replaces only the four standalone rehearsal IDs and preserves linked listings and sales. Use UUID suffixes `001` (3-minute auction), `002` (fixed buy), `003` (free claim), and `004` (expired empty auction) directly in commerce calls. The pickup window starts ten minutes after reset at Stamp Student Union. Revoke the reset marker with `COMMENT ON DATABASE "postgres" IS NULL;`.

## Jason's integration review

`public."Listings"` remains the browse catalog. Its unique nullable `commerce_listing_id` points to the published terms and auction state. The publisher resolves `Users.auth_user_id` before inserting and uses transaction-local Auth claims for the existing catalog RLS. The private status trigger updates the linked catalog row in the acquisition transaction. Writers lock the auction, commerce listing, then catalog row. Linked `DIRECT` listings use fixed buy or claim and are excluded from the legacy DirectOffers insert policy.

Main contains the hosted setup and preflight SQL but omits the original `Listings` and `DirectOffers` DDL. The disposable baseline reconstructs only the checked-in route and RLS contract. Before applying the forward migration to a hosted project, confirm the actual field types and allowed values, especially `AUCTION` / `DIRECT` and `Available` / `Sold` / `Out of stock`, and confirm the owner of the status trigger can perform its narrowly scoped RLS transition. Those hosted details and the long-term seller profile provisioning flow remain for Jason. The local baseline is for disposable testing.

## Checks

- PostgreSQL 17.2, marked fresh database: 18 existing commerce and Auth tests. Includes bid, purchase, and finalization races, lock waits, reset refusal, pickup access, and checkout retries.
- Fresh disposable Supabase: applied both setup files and all three branch migrations. Four PostgreSQL checks passed through the restricted role or disposable admin as appropriate. These cover seller mapping, catalog and UUID lookup, frozen terms, rollback on auction insert failure, and main's RLS and preflight assertions using equivalent local legacy fixtures.
- Real local Supabase tokens against a running Uvicorn HTTP server using `marketplace_api`: signed in as seller and two buyers, published through `POST /listings`, found the UUID via browse, raced two $10 bids, finalized both a winning and an empty auction, verified exactly one winning purchase and pickup, checked seller/winner visibility and loser denial, retried demo checkout, and exercised `2005`-cent fixed purchase and zero-cent claim. The seeded reset ran twice and preserved the linked sale.
- `uv lock --check`, Ruff lint and format, and Git whitespace checks passed. Frontend on main only displays database status. The three-session browser walkthrough remains for when Aathy and Wes wire up the marketplace UI. Frontend lint and build were attempted on main's unchanged files. The local Bun install omitted `debug/src/index.js` and the `tsc` executable, including on an isolated copy, so both frontend checks stopped before checking source.

To rerun the original suite, set `TEST_DATABASE_URL` to a marked disposable PostgreSQL database without a `commerce` schema and run `uv run pytest -q tests/test_api.py tests/test_commerce.py`. For the new tests, set `CATALOG_TEST_ADMIN_URL` and `CATALOG_TEST_DATABASE_URL` to the same fresh migrated local Supabase database with the marker. Run `uv run pytest -q tests/test_catalog_commerce.py`. Main's staging-specific test connector still requires its separate staging configuration for a hosted run.

## Draft PR

**Title**  Connect authenticated catalog publishing to auctions and checkout

**Body**

Publish the catalog listing and its commerce terms in one transaction using the seller's verified Supabase profile. Keep bigint IDs for browse and expose the commerce UUID for bidding, fixed buys, claims, and pickup. Finalization and acquisition update catalog status in the same transaction as the purchase, and checkout retains its idempotent simulated result.

Verified on fresh disposable PostgreSQL and Supabase, including the restricted-role real-token HTTP flow. Confirm the hosted catalog enums and profile provisioning before rollout.

- [ ] Sign in as seller and two buyers, publish a $10 auction, and look it up by catalog ID.
- [ ] Send both $10 bids. Show one acceptance and one rejection with an $11 minimum.
- [ ] Finalize, open the pickup card as buyer and seller, and submit winner checkout twice.
- [ ] Publish and exercise one fixed listing and one free claim.
