# Self-Service Accounts and Marketplace API Plan

## Summary

Complete a simple Supabase Auth flow for the hackathon demo and connect each signed-in Auth account to one `Users` marketplace profile. FastAPI remains the only database integration point. Public listing reads remain open; profile and offer data plus all writes require a verified account and ownership checks.

## Current State

- The hosted schema has nullable unique `Users.auth_user_id`, the restricted `marketplace_api` role, transaction-local JWT claim helper, RLS, and a safe public profile view.
- Auth token validation and profile resolution exist in `backend/auth.py`. Currently only the offer, listing, and profile delete endpoints use them.
- `DELETE /users/me` deactivates a profile; listing and offer deletion enforce ownership and preserve referenced/history records.
- The frontend is still a Vite scaffold. `POST /users` currently accepts caller-supplied email and does not link `auth_user_id`; most existing writes and private reads do not yet require authentication.
- The focused deactivation/delete migration is versioned in `backend/sql/marketplace_delete_setup.sql` and has been applied to staging.

## Milestones

### 1. Frontend Supabase Auth

- Add `@supabase/supabase-js` and a singleton client configured with `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
- Add email/password sign-up, sign-in, and sign-out UI plus a React auth context that restores and tracks the Supabase session.
- For the demo project, disable email confirmation so sign-up returns an access token immediately. If confirmation is enabled later, wait for a signed-in session before profile provisioning.
- Add a shared backend request helper that attaches the current access token. Keep the existing Vite `/api` proxy for local development.

### 2. Self-Service Profile Provisioning

- Change `POST /users` to require a valid bearer token and accept only `username`. Derive `auth_user_id` from verified JWT `sub` and email from the Auth user returned by Supabase; never accept either identity field from the request body.
- Add `GET /users/me` so a signed-in user can check whether their profile exists. Return `404` when no profile is linked and `403` when it is deactivated.
- The frontend checks `/users/me` after sign-up/sign-in. On `404`, show a username completion form and call `POST /users`; on success, enter the signed-in marketplace state.
- Return `409` for an existing profile or an email reserved by an unmapped legacy profile. Never auto-link legacy profiles by matching email; preserve operator verification for those rows.
- Add `PATCH /users/me` for self-service profile edits. Keep public `GET /users/{user_id}` limited to `private.public_profiles`; remove the full-email `GET /users` list and ID-targeted profile updates.

### 3. Apply Authentication Across the API

- Reuse the verified Auth dependency and resolve the active marketplace profile for private routes. Set `request.jwt.claims` transaction-locally before authenticated SQL so RLS uses the same identity.
- Keep listing search, listing detail, public profiles, and `/db/ping` available without a session. Require a session for profile and offer reads and for every write.
- Derive listing `seller_id` and offer `buyer_id` from the current profile, ignoring/removing client-supplied actor IDs. Require seller ownership for listing edits and buyer ownership for offer edits; retain the existing ownership rules for deletes.
- Make offer list/detail routes return only the buyer's offers or offers on the caller's listings. Keep user offer lists self-only.
- Return `401` for missing/invalid tokens, `403` for a valid Auth account with no active linked profile, `404` for inaccessible resources, `409` for profile conflicts, and `503` when Auth or PostgreSQL is unavailable.

### 4. Configuration and Acceptance

- Add frontend placeholders for `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`; retain backend `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` plus the server-only `DATABASE_URL`.
- Configure Supabase Auth email/password sign-up and local/production redirect URLs. Keep the publishable key in client configuration only; never add database credentials or a service-role key to the frontend.
- Add backend tests for token validation, profile creation/mapping, duplicate and legacy-email conflicts, inactive profiles, ownership, and pooled-connection identity isolation. Add frontend lint/build checks and manually verify sign-up, sign-in, profile completion, session restoration, and sign-out.
- Run database write and RLS checks only against the guarded staging project using `marketplace_api`; do not write test data to production.

## Acceptance Flow

1. A new user signs up with email, password, and username through the frontend and receives a Supabase session.
2. The frontend sends the bearer token to `POST /users`; FastAPI verifies the token, obtains the Auth UUID and email, and creates the linked profile.
3. On later visits, the frontend restores the session, requests `/users/me`, and attaches the access token to private reads and writes.
4. Signing out clears the local Supabase session. Deactivating a marketplace profile retains its profile row and marketplace history while blocking future authenticated marketplace access.
