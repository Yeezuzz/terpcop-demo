# TerpCop live storefront contract

The React app calls FastAPI through the Vite `/api` proxy. Supabase Auth owns
credentials and sessions; the browser sends its access token to protected API
routes. FastAPI verifies the token, derives the Auth UUID, maps it to the
marketplace profile, and is the only application connection to PostgreSQL.
The browser uses the Supabase publishable key only for Auth and authenticated
uploads to the public listing photo bucket.

## Account flow

1. Sign up or sign in through Supabase Auth. Passwords never reach FastAPI.
2. After sign-in, `GET /users/me` resolves the linked marketplace profile.
3. If no profile exists, the user chooses a username. `POST /users` accepts
   only that username; FastAPI gets the Auth UUID and email from verified JWT
   claims and creates the profile. Existing unlinked legacy profiles are not
   matched by email.
4. Marketplace writes and pickup/offer data require an active linked profile.
   Public listing and drop reads remain anonymous. Profile responses use the
   safe public profile view and do not expose email or Auth UUIDs.

## Routes used by the frontend

| UI action | FastAPI route | Identity/ID notes |
|---|---|---|
| Browse drops | `GET /drops`, `GET /drops/{drop_id}` | Public; curated records in `public.drops`. |
| Browse/search/filter listings | `GET /listings` | Public; accepts `drop_id`, `size`, `q`, `include_inactive`, and `limit`. Each search word must match title, description, category, or drop name. Returns catalog bigint `id` and commerce UUID `commerce_listing_id`. |
| Listing detail | `GET /listings/{catalog_id}` | Public; includes seller's public username, drop, photos, and auction summary. |
| Price suggestion | `GET /price-suggestions?category=&drop_id=&size=` | Public, computed from saved paid listings. |
| Create profile | `POST /users` | Authenticated; body is `{ "username": "..." }`. |
| Current profile | `GET /users/me` | Authenticated. |
| Publish listing | `POST /listings` | Authenticated; body includes title/details, `drop_id`, `size`, price/mode, pickup window, and `photo_paths`. Server derives seller. |
| Claim or reserve | `POST /listings/{commerce_id}/claim` or `/buy` | Authenticated; returns pickup details. |
| Auction state/bid/finalize | `GET /auctions/{commerce_id}`, `POST /auctions/{commerce_id}/bids`, `POST /auctions/{commerce_id}/finalize` | Authenticated; bids use integer `amount_cents`. |
| Pickups | `GET /me/pickups`, `GET /pickups/{purchase_id}` | Authenticated; only buyer and seller can read the pickup card. |

The UI keeps catalog bigint IDs for links and browse records. Commerce actions
must use the `commerce_listing_id` UUID. A legacy listing without that UUID can
still be browsed but cannot be claimed, reserved, or bid on through commerce.
Prices are displayed in whole dollars; the adapter converts them to decimal
prices for catalog creation and integer cents for auction bids.

## Tables and storage

- `auth.users`: Supabase-owned credentials and sessions. Never duplicate
  passwords in marketplace tables.
- `public."Users"`: marketplace profile (`id`, `username`, `email`,
  `auth_user_id`, `deactivated_at`). `auth_user_id` maps to `auth.users.id`.
- `public.drops`: curated drop names, dates, status, source, and presentation
  metadata. The SQL seeds only the curated storefront drop records.
- `public."Listings"`: catalog content, seller profile ID, drop, size,
  asking price/status, and `commerce_listing_id`.
- `public.listing_photos`: listing-to-Storage-path metadata and display order.
- `commerce.listings`, `commerce.auctions`, `commerce.bids`,
  `commerce.purchases`: existing transactional commerce records. Purchases
  are the pickup records, so a second pickup table is unnecessary.
- Supabase Storage bucket `listing-photos`: public image reads; authenticated
  uploads/deletes are restricted to a folder named for the caller's Auth UUID.

The checked-in logs report PostgreSQL `42P01` for `commerce.listings` and
`public.drops`. This is a schema-readiness failure: PostgreSQL is receiving the
queries, but those relations are absent. A successful `/auth/v1/health` request
does not test the database connection or schema.

Before DDL, run `backend/sql/marketplace_store_preflight.sql` in the hosted
Supabase SQL editor. It is read-only and reports missing relations/columns,
marketplace role attributes, relevant grants, and RLS policies. Inspect partial
objects before applying migrations: some commerce files contain non-idempotent
`CREATE` statements. Apply only missing scripts in dependency order: first
`marketplace_cloud_setup.sql` (if needed), applicable marketplace delete
setup, then `20261204210000_commerce.sql`,
`20261204235500_commerce_pickup.sql`,
`20261205010000_catalog_commerce_bridge.sql`,
`20261205020000_keep_direct_offers_legacy.sql`, and finally
`backend/sql/20261205030000_marketplace_store_setup.sql`. Do not apply the
disposable baseline to the hosted project. The final setup adds drop and size
columns, photo metadata, internal profile mapping, RLS/grants, and Storage.

The backend reads `DATABASE_URL` (or the legacy `DB_URL`) from `backend/.env`.
Use the restricted `marketplace_api` PostgreSQL role and TLS; for local IPv4
networks use Supabase Session Pooler with the exact project-scoped username,
host, port, and database from the Dashboard Connect panel. The role password
must be provisioned securely and URL-encoded if it contains reserved URL
characters. FastAPI separately requires `SUPABASE_URL` and
`SUPABASE_PUBLISHABLE_KEY` to verify Auth tokens. A legacy `SUPABASE_KEY`
variable is not read by the Auth verifier. Never expose the database URL in
frontend configuration; it uses only `VITE_SUPABASE_URL` and
`VITE_SUPABASE_PUBLISHABLE_KEY`.

After schema repair, confirm the backend connects as `marketplace_api`, then
check `/db/ping`, `GET /drops`, and `GET /listings` in that order. `/db/ping`
proves connectivity only; the latter routes verify the newly required schema.

The old browser marketplace mock and demo user switcher have been removed.
Listing, auction, and pickup state now comes from FastAPI/PostgreSQL. Photo
selection initializes a manual listing form; image-based AI drafting is not
implemented. Price suggestions use saved listing data and return no amount
until there are enough comparables.
