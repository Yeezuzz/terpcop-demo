# Marketplace API Implementation Plan

## Summary

Implement the Users, Listings, and DirectOffers APIs over the hosted Supabase database. Keep SQLAlchemy for PostgreSQL access; use Supabase Auth only for token validation and email changes. Enforce ownership in FastAPI and PostgreSQL RLS. Keep the repository CLI-free while versioning SQL applied to the hosted project.

Run all write and concurrency tests against a separate hosted staging project. Tests must refuse to fall back to production credentials.

## Milestones

### 1. Preflight and cloud schema

- [x] Add `backend/sql/marketplace_preflight.sql` to check required NULLs, nonpositive offers, duplicate active offers, and multiple accepted offers.
- [x] Add `backend/sql/marketplace_cloud_setup.sql` with role, helper function, view, RLS, constraints, indexes, and grants. Store no passwords or other secrets in the SQL.
- [x] Run the preflight against staging, review findings, then apply the setup script to the hosted staging database. (Applied through the staging database connection.)
- [x] Preserve the two unmapped `Users` rows until an operator verifies their identities. Backfill the existing NULL-status DirectOffer to `Cancelled`.
- [x] Add nullable unique `Users.auth_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL`. Make it NOT NULL only after every active legacy profile is verified or archived.
- [x] Create `marketplace_api` as a LOGIN, NOSUPERUSER, NOBYPASSRLS, NOINHERIT role that owns no protected objects and is not a member of `service_role`. Grant only required schema, view, table, and sequence privileges.
- [x] Add `private.request_user_id()` with an empty pinned `search_path`, reading the verified UUID from transaction-local JWT claims. Grant execution only to `marketplace_api`; target RLS policies explicitly to that role. Avoid `auth.uid()` for this custom role. [Supabase custom-role guidance](https://supabase.com/kb/troubleshooting/permission-errors-when-granting-custom-roles-access-to-the-auth-schema-9e32e7)
- [x] Add owner-only policies for Users, public read and seller-owned writes for Listings, and participant-only access for DirectOffers. Ensure RLS denies updates to terminal listings.
- [x] Add a trusted-owner `private.public_profiles` view exposing only `id`, `username`, and `created_at`; grant the app role SELECT only. Keep it outside the Data API exposed schemas and unmodifiable by the app role. [Supabase view security](https://supabase.com/docs/guides/database/views)
- [x] Add partial unique indexes for one Pending/Accepted offer per buyer/listing and one Accepted offer per listing. Add lookup and stable-pagination indexes for listings and offers. Defer trigram indexes until search performance warrants them.

**Target files:** `backend/sql/marketplace_preflight.sql`, `backend/sql/marketplace_cloud_setup.sql`, `backend/tests/_staging_db.py`, `backend/tests/test_schema_preflight.py`, `backend/tests/test_rls.py`, `backend/pyproject.toml`, `backend/uv.lock`

**Verification commands:** Run the preflight against the staging project before applying the setup SQL. Then run:

```powershell
Set-Location backend
uv run pytest -q tests/test_schema_preflight.py tests/test_rls.py
```

Completed against the staging project: preflight returned no duplicate offers, multiple accepted offers, or required-field issues; the one NULL-status offer was backfilled to `Cancelled`. The setup script was applied through the staging database connection, and the pytest command passed. `backend/.env.test` uses the `marketplace_api` login and preserves the staging admin URL separately.

### 2. Auth and transaction context

- [ ] Add a FastAPI Auth dependency using Supabase `get_claims` for verified JWT claims and `get_user` when current account details or email-confirmation status are needed. Use the Supabase SDK for Auth only; retain SQLAlchemy for database access. [Python `get_claims`](https://supabase.com/docs/reference/python/auth-getclaims)
- [ ] Require `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` for Auth operations; use the restricted role’s password in `DATABASE_URL`. Never use a service-role key for these requests.
- [ ] Resolve the Auth UUID to `Users.id` in a separate profile dependency. Never accept `seller_id`, `buyer_id`, or acting profile IDs from request bodies.
- [ ] Start a SQLAlchemy transaction per request and set `request.jwt.claims` using transaction-local `set_config(..., true)` before any table query. Set no `sub` for public requests so pooled connections cannot leak identity.
- [ ] Return 401 for missing/invalid tokens, 403 for unlinked profiles or denied actions, 404 for inaccessible resources, 409 for state/uniqueness conflicts, and 503 if Auth or Postgres is unavailable.

**Target files:** `backend/auth.py`, `backend/database.py`, `backend/main.py`, `backend/pyproject.toml`, `backend/uv.lock`

**Verification commands:**

```powershell
Set-Location backend
uv run pytest -q tests/test_auth.py tests/test_database_context.py
```

Tests must cover valid, expired, invalid, and unconfirmed-email cases; both Auth signing modes supported by the project; and identity isolation when a pooled connection is reused.

### 3. Users API and email synchronization

- [ ] Implement `POST /api/users` to create the authenticated caller’s profile from `username` plus the confirmed email and UUID returned by Auth. Return 409 for an existing profile or an email already reserved by an unmapped legacy profile.
- [ ] Implement `GET /api/users/{user_id}` using the safe profile view for public fields; return email only when the caller owns that profile.
- [ ] Implement owner-only `PATCH /api/users/{user_id}` and `/api/users/me`. Add `/api/users/me` as the self-service route so clients need not supply their own profile ID.
- [ ] For email changes, call Supabase Auth with the caller’s session and keep the profile email unchanged until confirmation. Add `POST /api/users/me/sync` with no email body; it revalidates the caller and copies the confirmed Auth email into `Users.email`. Return 202 while confirmation is pending. [Supabase email update flow](https://supabase.com/docs/reference/python/auth-updateuser)
- [ ] Keep account deletion out of scope. If Auth deletion sets `auth_user_id` to NULL, preserve the marketplace profile and unique email; require explicit operator verification to relink it.

**Target files:** `backend/main.py`, `backend/auth.py`, `backend/schemas.py`, `backend/tests/test_users_api.py`

**Verification command:**

```powershell
Set-Location backend
uv run pytest -q tests/test_users_api.py
```

### 4. Listings API

- [ ] Implement create, search/list, detail, seller-list, patch, and resolve at the requested `/api/listings...` paths.
- [ ] Create requires title, category, condition, selling_type, and nonnegative asking_price; description is optional. Set seller from the Auth profile and status to `Available`.
- [ ] Search title/description with `q`; support category, condition, selling_type, and status filters. Default to Available, page 1, page_size 20 (maximum 100), ordered by `created_at DESC, id DESC`. Use the same default and filters for a user’s listings.
- [ ] Restrict PATCH to the owner while Available; allow title, description, category, condition, and asking_price. Keep selling_type immutable and status changes in `/resolve`.
- [ ] Resolve supports `Available -> Out of stock` and `Pending -> Sold | Available | Out of stock`. Allow Sold only from Pending with an Accepted offer. Terminal Sold and Out of stock listings cannot be modified through the app role.

**Target files:** `backend/main.py`, `backend/schemas.py`, `backend/tests/test_listings_api.py`

**Verification command:**

```powershell
Set-Location backend
uv run pytest -q tests/test_listings_api.py tests/test_listing_rls.py
```

### 5. DirectOffers API and lifecycle

- [ ] Implement create/list-by-listing/detail/list-by-user/patch/accept/reject/withdraw at the requested `/api/...` paths.
- [ ] Allow offers only on Available `DIRECT` listings. Create accepts a positive offered_price, derives buyer from Auth, and sets status to Pending. Do not add a message field.
- [ ] Permit one active Pending or Accepted offer per buyer/listing. PATCH changes offered_price only while the offer is Pending and its listing is Available.
- [ ] Show all listing offers to its seller and only each buyer’s own offers. Offer detail is visible only to its buyer or listing seller; user offer lists are self-only.
- [ ] Accept locks the listing first, then the offer; set offer Accepted and listing Pending without rejecting competing Pending offers. Reject is seller-only; withdraw is buyer-only.
- [ ] Resolve Sold keeps the accepted offer and rejects competing pending offers. Reopening cancels the accepted offer and retains competing pending offers. Out of stock cancels an accepted offer and rejects all pending offers.
- [ ] Use the same lock order for create, accept, reject, withdraw, and resolve: listing first, then offers in ID order. Set `updated_at` on every offer update.

**Target files:** `backend/main.py`, `backend/schemas.py`, `backend/tests/test_offers_api.py`, `backend/tests/test_offer_concurrency.py`

**Verification commands:**

```powershell
Set-Location backend
uv run pytest -q tests/test_offers_api.py tests/test_offer_concurrency.py tests/test_offer_rls.py
```

### 6. Documentation and staging acceptance

- [ ] Update `AGENTS.md` and `backend/README.md` to describe the cloud-only workflow and the standalone SQL scripts; do not restore `supabase/` or a CLI workflow.
- [ ] Add placeholders for `DATABASE_URL`, `SUPABASE_URL`, and `SUPABASE_PUBLISHABLE_KEY` to `backend/.env.example`. Load staging credentials only from ignored `backend/.env.test`; tests must fail if staging settings are missing.
- [ ] Configure CORS for local Vite origins and an explicit production-origin setting.
- [ ] Test all endpoints and lifecycle cases against the staging Supabase project using the real `marketplace_api` role. Never write test records to production.

**Target files:** `AGENTS.md`, `backend/README.md`, `backend/.env.example`, `backend/tests/conftest.py`

**Final verification commands:**

```powershell
git diff --check
Set-Location backend
uv sync --locked
uv run pytest -q tests
uv run fastapi dev
```

With FastAPI running, manually verify public listing access and authenticated profile access using a staging token:

```powershell
Invoke-RestMethod -Uri http://localhost:8000/api/listings
$headers = @{ Authorization = "Bearer $env:STAGING_ACCESS_TOKEN" }
Invoke-RestMethod -Uri http://localhost:8000/api/users/me -Headers $headers
```

The frontend remains a scaffold; it must send Supabase Auth bearer tokens and call `/api/users/me/sync` after confirming an email.
