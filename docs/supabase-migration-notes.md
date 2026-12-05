# Backend/frontend migration: decisions and Supabase setup

This document records the migration rationale, observed failures, data flow,
and setup requirements for TerpCop. It summarizes the evidence and decisions
needed to continue the work; it is not a transcript of private internal
reasoning.

## Current diagnosis

The Supabase database logs show PostgreSQL error `42P01` for
`commerce.listings` and `public.drops`. This means SQL reached PostgreSQL, but
those relations were missing from the connected database at the time of the
logs. The successful `/auth/v1/health` response is an Auth service health check;
it does not show that the backend can query PostgreSQL.

The catalog table the UI needs is `public."Listings"` (uppercase and quoted).
It is distinct from the commerce table `commerce.listings` (lowercase). The
former may contain listings while the latter is absent. The current shared
`LISTING_SELECT` joins `commerce.listings`, `commerce.auctions`,
`public.drops`, `private.public_profiles`, and `public.listing_photos`. A
missing relation in any static join causes the entire catalog query to fail,
even when `public."Listings"` exists and has rows.

On the frontend, Home loads its Recent listings section using
`GET /listings?limit=8`. That request is independent of the Home page's drop
request, but it cannot display rows while the backend query fails. Listing
detail currently uses the same shared joined query. `/db/ping` only executes a
constant `SELECT`; it cannot detect absent catalog, drop, or commerce tables.

## Migration decisions

- **Supabase Auth owns accounts.** Passwords and sessions belong to
  `auth.users`; FastAPI never receives passwords.
- **Marketplace profiles are separate.** `public."Users".auth_user_id` links
  a profile to the verified Auth UUID. A newly signed-in user creates a
  username through `POST /users`. The backend derives UUID and email from
  verified claims. It does not link legacy rows by matching email.
- **FastAPI is the database boundary.** Browser reads use public FastAPI
  routes. Authenticated requests send `Authorization: Bearer <access-token>`.
  FastAPI verifies claims, sets the verified subject as transaction-local
  PostgreSQL claims, and connects as the restricted `marketplace_api` role.
- **Catalog and commerce identifiers differ.** Catalog links use the bigint
  `public."Listings".id`; bids, buys, claims, and auction calls use the
  `commerce.listings.id` UUID exposed as `commerce_listing_id`.
- **Purchases are pickup records.** Existing `commerce.purchases` stores the
  transaction and pickup details, so a second pickup table is not needed.
- **The browser mock was removed.** Listings, drops, offers, auctions, and
  pickups are not seeded into localStorage. The UI now calls FastAPI. The
  seller form takes manual details; it does not claim to analyze a photo with
  AI. The storefront schema seeds curated drops, but not demo listings.

## UI-to-backend data path

| Frontend behavior | FastAPI route | Supabase data |
|---|---|---|
| Home recent listings | `GET /listings?limit=8` | `public."Listings"`, with commerce/drop/photo joins in the current query. |
| Search and size filtering | `GET /listings?q=&size=&drop_id=` | Catalog columns plus optional drop metadata. |
| Drop page | `GET /drops/{id}` and `GET /listings?drop_id=...` | `public.drops` and catalog rows. |
| Listing detail | `GET /listings/{catalog_id}` | Catalog row, safe seller view, drop/photo metadata, and optional auction summary. |
| Sign-in and sign-up | Supabase Auth REST endpoints | `auth.users`; publishable key only. |
| Profile onboarding | `GET /users/me`, `POST /users` | `public."Users"` mapped to verified `auth.users.id`. |
| Publish listing | `POST /listings` | Catalog row, commerce terms, and photo metadata in one backend transaction. |
| Claim, reserve, auction | `/listings/{commerce_id}/claim`, `/buy`, `/auctions/{commerce_id}...` | `commerce.listings`, `commerce.auctions`, `commerce.bids`, `commerce.purchases`. |
| Pickup cards | `GET /me/pickups`, `GET /pickups/{purchase_id}` | `commerce.purchases` joined to catalog and safe profile data. |

The API adapter converts snake_case responses to frontend types, resolves
public Storage URLs, and translates prices between display dollars, catalog
decimals, and auction cents. It uses the commerce UUID only when a listing has
one. Legacy catalog rows remain browseable in the UI but do not get commerce
controls without that UUID.

## Required Supabase objects

The base marketplace data is separate from newer storefront and commerce
objects:

- **Existing catalog:** `public."Users"`, `public."Listings"`, and
  `public."DirectOffers"`. The user confirmed that listings exist in
  Supabase. Keep this table; do not replace it with `commerce.listings`.
- **Auth/profile security:** `auth.users`, `public."Users".auth_user_id`,
  `public."Users".deactivated_at`, `private.request_user_id()`, and
  `private.public_profiles`.
- **Commerce:** `commerce.listings`, `commerce.auctions`, `commerce.bids`, and
  `commerce.purchases`, with pickup columns and the catalog bridge column
  `public."Listings".commerce_listing_id`.
- **Storefront:** `public.drops`, `public."Listings".drop_id`,
  `public."Listings".size`, `public.listing_photos`, and the internal
  `private.marketplace_profiles` view.
- **Photos:** public Storage bucket `listing-photos`; RLS allows an Auth user
  to upload only under a folder named for that user's Auth UUID. The API stores
  only Storage paths in `public.listing_photos`.

The checked-in read-only audit is `backend/sql/marketplace_store_preflight.sql`.
Run it in the hosted SQL editor to list missing relations/columns, role
attributes, relevant grants, and RLS policies. Some commerce migrations use
non-idempotent `CREATE` statements; inspect partial schema state before
applying them.

## Connection requirements

There are two distinct backend connections/configurations:

1. **PostgreSQL:** `DATABASE_URL` (the code also accepts legacy `DB_URL`).
   Use the restricted `marketplace_api` login, not `postgres`, an API key, or
   the browser's publishable key. For local IPv4 networks, use Supabase
   **Session Pooler**. Use the exact host, port, database, and
   `marketplace_api.<project-ref>` username from the Dashboard Connect panel.
   TLS is required for Supabase hosts. URL-encode reserved characters in the
   database role password.
2. **Auth verification:** backend `SUPABASE_URL` and
   `SUPABASE_PUBLISHABLE_KEY`. The code does not read a variable named
   `SUPABASE_KEY` for Auth verification.

The frontend gets only `VITE_SUPABASE_URL` and
`VITE_SUPABASE_PUBLISHABLE_KEY`, plus `VITE_API_BASE_URL=/api`. Never put
`DATABASE_URL` or a privileged Auth key in frontend configuration. The
placeholders are in `backend/.env.example` and `frontend/.env.example`.

The local environment was inspected by variable names only: `backend/.env`
contains legacy `DB_URL` and `SUPABASE_KEY` names, and its database URL uses a
`postgres` pooler login. Replace those local settings through the normal
credential channel with a `DATABASE_URL` for `marketplace_api`, plus
`SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. Do not copy the secret values
into this document or source control. The hosted backend was reported to
already use the expected variable names and restricted login.

## Hosted setup order and verification

Apply only the scripts whose objects are absent, using the hosted Supabase SQL
editor. Do not run the disposable catalog baseline on the hosted project.
Dependencies are:

1. `backend/sql/marketplace_cloud_setup.sql` if its role, Auth mapping, and
   private helper are not already installed.
2. `backend/sql/marketplace_delete_setup.sql` if the current delete/profile
   behavior is needed and its policies are not installed.
3. Commerce and pickup migrations:
   `supabase/migrations/20261204210000_commerce.sql`, then
   `20261204235500_commerce_pickup.sql`.
4. Catalog bridge and legacy offer policies:
   `supabase/migrations/20261205010000_catalog_commerce_bridge.sql`, then
   `20261205020000_keep_direct_offers_legacy.sql`.
5. Storefront schema:
   `backend/sql/20261205030000_marketplace_store_setup.sql`.

After schema setup, configure the local backend environment, start FastAPI
from `backend/` and the Vite app from `frontend/`. Verify in order:

1. `GET /db/ping` confirms PostgreSQL connectivity only.
2. `GET /drops` confirms the storefront drop table and grants.
3. `GET /listings` confirms catalog plus the expected join dependencies.
4. Sign in, create a profile, then confirm an authenticated route works.
5. Publish and exercise a listing only after commerce tables and the catalog
   bridge are installed.

Frontend `bun run lint` and `bun run build` passed during the migration work.
Backend API checks reported 2 passed. The hosted project has not been migrated
or verified from this session because no Supabase dashboard/SQL-editor
connection is available here.
