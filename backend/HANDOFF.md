# TerpCop catalog, auctions, and checkout

## Current Supabase Auth and profile integration · December 6, 2026

This section supersedes the December 5 live-mode and hosted-schema notes below.
FastAPI is the marketplace database boundary; database credentials stay in the
backend. Live mode talks to Supabase Auth for password signup/sign-in/refresh,
then calls `GET /profiles/me` and `POST /profiles` for its marketplace profile.
The browser attaches the Auth access token to FastAPI requests. Supabase Auth
is the user identity source; `public."Users"` remains the profile table and
foreign-key target. `auth_user_id` is the explicit link. Never link by email;
legacy profiles with matching email remain unclaimed until an operator
verifies and performs an explicit account-linking workflow.

`supabase/migrations/20261206100000_profiles_photos_archive.sql` is a proposed
hosted dashboard migration, not an applied hosted change. Before applying it,
run `backend/sql/marketplace_live_preflight.sql` in the hosted SQL editor and
review existing `Users`/`Listings` constraints, marketplace role grants and
policies, and Storage bucket policies. The migration expects the earlier
commerce bridge and `private.request_user_id()` setup. It adds profile Auth
mapping, ordered listing-photo metadata, an owner-scoped public Storage bucket,
seller delete/archive policies, and `archived` commerce/catalog states. Check
existing catalog status-check constraints against the new `Archived` value
before applying; hosted schema management is dashboard-only. Apply the SQL
there after review and record the resulting schema state in the PR.

Photos upload to `listing-photos/<auth-uuid>/<random-name>.jpg` under Storage
RLS. FastAPI persists paths only after verifying the caller profile, and the
listing API returns ordered public image URLs. Deletion archives listings with
any offer, bid, or purchase; otherwise it removes listing metadata and uploaded
objects. Listing mutations lock auction, commerce listing, then catalog row.

For live mode, set frontend `VITE_DEMO_MODE=live`, `VITE_SUPABASE_URL`, and
`VITE_SUPABASE_PUBLISHABLE_KEY`; keep backend `DATABASE_URL`, `SUPABASE_URL`,
and its public Auth/Storage key in the backend environment. The committed
frontend example remains `VITE_DEMO_MODE=mock`. Mock identity switching and
seeded functionality remain isolated from Supabase.

Hosted migration, Auth confirmation settings, redirect/CORS configuration,
Storage policy behavior, and multi-account live rehearsal remain to be verified
against the actual hosted project. The current code and disposable tests make
no claim that hosted records have already changed.

The notes below record the earlier December 5 commerce rehearsal and are useful
for API/background context, but do not describe the current hosted Auth rollout.

Demo Wednesday, December 9, 2026 at 7:00 p.m. ET. This pass integrates team base `18d508d209457c67cd3b68f41738adea1c06fa24` with the verified catalog integration at `d6baebf`. TerpCop is a UMD student marketplace for furniture, textbooks, electronics, clothing, and other campus items.

## Wes and Aathy

Use the existing Vite `/api` proxy and send `Authorization: Bearer <access_token>` for listing writes and all commerce calls. Published listings have two IDs. Use the bigint `id` for the catalog and the UUID `commerce_listing_id` for every auction, buy, claim, and pickup call. Public browse reads are `GET /listings`, `GET /listings/{id}`, and `GET /users/{seller_id}/listings`. An older listing with `commerce_listing_id: null` has no commerce controls.

**Wes** owns the seller publish form. `POST /listings` returns `201`. The seller must have a marketplace profile linked by `Users.auth_user_id`. Omit `seller_id` or send the caller's linked profile ID for compatibility. Send decimal strings for price and time zone offsets for timestamps. The following examples use the demo date. Use a future auction deadline in rehearsal.

```json
{
  "title": "USB-C monitor", "category": "Electronics", "condition": "Good",
  "asking_price": "10.00", "classification": "paid", "sale_mode": "auction",
  "auction_deadline": "2026-12-09T19:03:00-05:00",
  "pickup_location": "Stamp Student Union, main entrance",
  "pickup_start": "2026-12-09T19:10:00-05:00", "pickup_end": "2026-12-09T20:00:00-05:00"
}
```

Example response fields, also returned by the browse routes:

```json
{
  "id": 42, "seller_id": 7, "title": "USB-C monitor", "status": "Available",
  "commerce_listing_id": "8a43c77e-6a63-4bc4-9d17-bb8b090e77c4",
  "selling_type": "AUCTION", "classification": "paid", "sale_mode": "auction",
  "asking_price": 10.0, "price_cents": 1000, "auction_deadline": "2026-12-10T00:03:00Z"
}
```

For fixed price, send `paid` / `fixed` and a positive price. For a giveaway, send `giveaway` / `claim` and `"0.00"`. Both omit `auction_deadline` and map to catalog `selling_type: "DIRECT"`. If a client still sends `selling_type`, it must match the mode. The seller may patch descriptive fields on an available linked listing. The seller, price, sale mode, deadline, pickup terms, and commerce-managed status are fixed after publishing.

**Aathy** owns browse, bid polling, finalization, and pickup. Keep the bigint `id` for the browse route and use the `commerce_listing_id` UUID in the requests below. Save the purchase UUID from the winning poll response for checkout.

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

```json
{
  "listing_id": "8a43c77e-6a63-4bc4-9d17-bb8b090e77c4",
  "pickup_location": "Stamp Student Union, main entrance",
  "pickup_start": "2026-12-10T00:10:00Z", "pickup_end": "2026-12-10T01:00:00Z"
}
```

### Legacy direct offers

Offer routes take bigint catalog/offer/profile IDs and a linked Supabase session. On an available legacy `DIRECT` listing, `POST /listings/42/offers` with `{"offered_price":"15.25"}` returns `201` with a `Pending` offer. An optional `buyer_id` must match the caller's profile. `GET /listings/42/offers`, `GET /directOffers`, and `GET /directOffers/{offer_id}` return offers visible to the buyer or seller. `GET /users/{buyer_id}/offers` is self-only. The buyer can change a pending legacy offer with `PATCH /directOffers/{offer_id}` and `{"offered_price":"16.00"}`. The patch changes the amount and update timestamp. A commerce-linked listing returns `409` from offer creation, including `DIRECT` fixed buys and claims. Even a historical offer on a linked listing is read-only. Commerce bidding, acquisition, and catalog status do not go through the offer routes.

## Database and rehearsal

The app retains main's async catalog session and shutdown lifecycle. The existing synchronous commerce transactions use the same configured database via psycopg. Configure `DATABASE_URL` with the restricted `marketplace_api` login and `SUPABASE_URL` plus `SUPABASE_PUBLISHABLE_KEY` locally. Start from `backend` with `uv sync --locked` and `uv run uvicorn main:app --reload`.

### Live browser mode

Start with the [presenter checklist](../docs/presenter-demo.md) for a clean laptop setup and timed run.

From the frontend worktree, copy `frontend/.env.example` to `frontend/.env.local`, select `VITE_DEMO_MODE=live`, and set the loopback Supabase URL and its public publishable or anon key. Run `bun run dev` with FastAPI on port 8000. FastAPI credentials stay in the backend environment. Browser password sign-in uses local Supabase Auth, then `GET /api/me` resolves the linked marketplace profile. Each browser session keeps its own access token in session storage. Sign in again if it expires.

Open the existing Sell page, attach a preview photo, and review the labeled saved draft. Choose Electronics, Auction, a $10 starting price, the one-minute rehearsal duration, and a public campus pickup window. The published listing uses a placeholder image. Buyers open the listing from the home feed, submit their bids, then the seller clicks **Finalize auction** after expiry. Open **View pickup card** from the seller and winner listing pages. The live pickup feed and browser checkout controls are outside this slice. Simulated checkout remains available on the buyer-only purchase API. To repeat, publish a fresh item with a new title and deadline.

The frontend data client uses the catalog ID for browsing and resolves the commerce UUID before auction and pickup requests. Live request errors remain visible. Select `VITE_DEMO_MODE=mock` and restart Vite for the labeled local mock experience. The standalone seeded fallback is outside catalog browsing and only exercises commerce by UUID.

The December 5 browser rehearsal ran twice from team main `281580e` plus the live adapter in `codex/terpcop-live-demo`. Three independent Chrome contexts signed in through local Supabase. The seller used the labeled saved draft, published a new $10 electronics auction each time, and both buyers found it in browse. The two browser bid submissions returned one 200 and one 409 per run, with the losing browser showing an $11 minimum. Both auctions expired naturally and finalized to `Sold` with one purchase. Winner and seller opened the same pickup location and window, and the losing buyer's direct pickup request returned 403. Both browser rounds used real published rows.

The frozen-lockfile install, frontend lint and build, and Ruff and Git whitespace checks passed. Six Auth and catalog tests passed on disposable Supabase, including the linked-profile lookup, and 16 commerce tests passed on separate marked PostgreSQL. A separate Chrome context verified the labeled mock storefront and reset control. For the presenting laptop, open the three signed-in browser sessions before the pitch, publish a fresh title with a one-minute deadline, and repeat with a fresh listing. The hosted schema, photo storage, AI, and broader pickup experience remain separate work.

For a fresh disposable Supabase project, initialize the CLI in a scratch workdir. Put a timestamped copy of `backend/sql/catalog_disposable_baseline.sql` in its `supabase/migrations` directory, followed by `backend/sql/marketplace_cloud_setup.sql`, then the four branch migrations in timestamp order. The baseline and setup must sort before `20261204210000`. Use a unique local project ID. Start the disposable stack, mark its database `COMMENT ON DATABASE "postgres" IS 'terpcop:disposable';` as the owner, and provision the local restricted role password through a local credential channel.

Sign up and sign in as one seller and two buyers through the local Auth server. Provision the seller's `public."Users"` row with their verified Auth user UUID in `auth_user_id`, plus a username and email. Do this as the local operator. The existing legacy user routes do not link Auth accounts. Never infer the linkage from a matching email. Run `POST /listings` as the seller and use the resulting IDs for the rehearsal. Use a short deadline and wait for expiry.

Seeded fallback if catalog setup or profile linkage is unavailable: use the marked local database and replace the seller UUID in a local copy of `demo_reset.sql`. Run the entire SQL file with `psql -v ON_ERROR_STOP=1` or Studio. It requires the database comment `terpcop:local-demo` or `terpcop:disposable`. In a catalog-enabled database it replaces only the four standalone rehearsal IDs and preserves linked listings and sales. Use UUID suffixes `001` (3-minute auction), `002` (fixed buy), `003` (free claim), and `004` (expired empty auction) directly in commerce calls. The pickup window starts ten minutes after reset at Stamp Student Union. Revoke the reset marker with `COMMENT ON DATABASE "postgres" IS NULL;`.

## Jason's integration review

`public."Listings"` remains the browse catalog. Its unique nullable `commerce_listing_id` points to the published terms and auction state. The publisher resolves `Users.auth_user_id` before inserting and uses transaction-local Auth claims for the existing catalog RLS. The private status trigger updates the linked catalog row in the acquisition transaction. Writers lock the auction, commerce listing, then catalog row. Linked `DIRECT` listings use fixed buy or claim and are excluded from the legacy DirectOffers insert policy.

Jason should confirm these details from the hosted schema-only definitions. Main contains setup and preflight SQL, but no original table definitions. The local baseline reconstructs the checked-in route and RLS contract for disposable testing.

- `public."Listings"`: bigint `id` and `seller_id` FK to `Users.id`, `asking_price` type and precision, `category` and `condition` allowed values (including `Electronics` and `Good` for the demo), `selling_type` values `AUCTION` and `DIRECT`, and `status` values `Available`, `Pending`, `Sold`, and `Out of stock`. Confirm the UUID FK for `commerce_listing_id` and current hosted listing policies.
- `public."DirectOffers"`: bigint `id`, `listing_id` and `buyer_id` FKs, `offered_price` type and precision, `created_at` and `updated_at` types/defaults, and constraints for `Pending`, `Accepted`, `Rejected`, `Withdrawn`, and `Cancelled`. Confirm the active-offer unique indexes and existing policies, including exclusion of linked listings from inserts and updates.
- `public."Users"`: bigint `id` and unique nullable UUID `auth_user_id` FK to `auth.users.id`. Confirm the verified profile provisioning and relinking workflow. Confirm that `marketplace_api` receives transaction-local claims and that the trusted owner of `commerce.sync_catalog_status()` (local `postgres`) can perform the narrow `Available` to `Sold` or `Out of stock` transition across forced RLS.

## Checks

- PostgreSQL 17.2, marked fresh database: 18 existing commerce and Auth tests. Includes bid, purchase, and finalization races, lock waits, reset refusal, pickup access, and checkout retries.
- Fresh disposable Supabase: applied both setup files and all four branch migrations. Five PostgreSQL checks passed through the restricted role or disposable admin as appropriate. These cover seller mapping, catalog and UUID lookup, frozen terms, rollback on auction insert failure, and main's RLS and preflight assertions using equivalent local legacy fixtures. The new offer regression exercised legacy create, participant reads, buyer edit, and rejection of app and database writes on commerce-linked listings.
- Real local Supabase tokens against a running Uvicorn HTTP server using `marketplace_api`: signed in as seller and two buyers, published a USB-C monitor in `Electronics` through `POST /listings`, found the UUID via browse, and got one acceptance and one `409` with an $11 minimum on the two $10 bids. The winning close produced exactly one purchase and pickup, and seller and winner saw the same card. The losing buyer was denied pickup, and both seller and losing buyer were denied checkout. Repeated winner checkout kept `Demo payment · no money moved`. Legacy offer creation, seller visibility, unrelated buyer denial, buyer editing, and linked-offer rejection also passed over HTTP. Empty close, a `2005`-cent fixed purchase, a zero-cent claim, and two seeded resets passed. The reset preserved the linked sale.
- `uv lock --check`, Ruff lint and format, and Git whitespace checks passed. The backend-only pass used HTTP and seeded rehearsals with the earlier status-only frontend. See **Live browser mode** for the newer three-session browser results.

To rerun the original suite, set `TEST_DATABASE_URL` to a marked disposable PostgreSQL database without a `commerce` schema and run `uv run pytest -q tests/test_api.py tests/test_commerce.py`. For the new tests, set `CATALOG_TEST_ADMIN_URL` and `CATALOG_TEST_DATABASE_URL` to the same fresh migrated local Supabase database with the marker. Run `uv run pytest -q tests/test_catalog_commerce.py`. Main's staging-specific test connector still requires its separate staging configuration for a hosted run.

## Draft PR

**Title**  Integrate campus marketplace auctions, pickup, and legacy offers

**Body**

Publish the catalog listing and its commerce terms in one transaction using the seller's verified Supabase profile. Keep bigint IDs for browse and expose the commerce UUID for bidding, fixed buys, claims, and pickup. Finalization and acquisition update catalog status in the same transaction as the purchase, and checkout retains its idempotent simulated result.

Preserve direct-offer create, read, and update on legacy listings, with verified profile identity and participant access. The API and database reject legacy offer writes for commerce-linked listings.

Verified with 18 commerce and Auth tests, 5 disposable Supabase catalog, offer, RLS, and schema checks, and a real-token electronics auction through Uvicorn. All branch migrations, uv lock, Ruff lint and format, and Git whitespace checks passed. Jason owns hosted schema confirmation. Wes and Aathy own the marketplace UI and three-session browser rehearsal.

- [ ] Sign in as seller and two buyers, publish a $10 auction, and look it up by catalog ID.
- [ ] Send both $10 bids. Show one acceptance and one rejection with an $11 minimum.
- [ ] Finalize, open the pickup card as buyer and seller, and submit winner checkout twice.
- [ ] Publish and exercise one fixed listing and one free claim.
