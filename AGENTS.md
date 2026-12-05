# Repository Guidelines

## Project Structure

- `frontend/src/` contains the React and TypeScript UI; `frontend/public/` contains static assets. Vite and ESLint configuration are in `frontend/`.
- `backend/main.py` is the FastAPI service. Python dependencies are declared in `backend/pyproject.toml` and locked in `backend/uv.lock`.
- The hosted Supabase project is managed through its dashboard. FastAPI connects to its PostgreSQL database using a server-side connection string.

FastAPI is the server-side integration point for Supabase PostgreSQL. Supabase Auth owns account credentials and sessions; the React app may use the publishable key, but database credentials and any privileged Auth keys must remain in the backend. Make schema changes in the hosted Supabase project through versioned SQL in `backend/sql/` and describe them in the relevant pull request.

## Authentication and Profiles

- The browser signs users in through Supabase Auth and sends its access token as `Authorization: Bearer <token>` to protected FastAPI routes. Passwords never pass through FastAPI.
- The backend verifies tokens with Supabase Auth `get_claims`, derives the Auth UUID from the verified `sub`, and maps it to `Users.auth_user_id`. Never trust an acting user ID or email supplied by a request body, and never link legacy profiles by email alone.
- New users create their marketplace profile with a username after signing in. FastAPI derives the Auth UUID and email from the verified Auth account. An unlinked account may only create/check its profile; a deactivated profile cannot use marketplace operations.
- Public listing reads may remain anonymous. Profile details must use the safe public profile view; offer data and all writes require authentication and ownership checks in FastAPI and RLS.
- Set verified JWT claims transaction-locally before authenticated SQL queries. Keep the `marketplace_api` role restricted and do not use `service_role` for user requests.
- Frontend Supabase settings use `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Backend Auth validation uses `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. Keep `.env.example` files limited to placeholders.

## Development Commands

Run frontend commands from `frontend/`: `bun install` installs dependencies, `bun run dev` starts Vite, `bun run build` type-checks and builds, `bun run lint` runs ESLint, and `bun run preview` serves a production build.

Run backend commands from `backend/`: `uv sync` installs Python dependencies and `uv run fastapi dev` starts FastAPI at `http://localhost:8000`. The backend connects to the hosted Supabase database; there is no local Supabase stack or CLI workflow.

## Style and Changes

Follow existing frontend conventions: two-space indentation, semicolons, single quotes, PascalCase React component names, and camelCase functions and values. Use four spaces and snake_case in Python. Make database schema changes in the hosted Supabase project and document them with backend changes. Run frontend lint and build commands after UI changes. Backend pytest checks use a guarded staging project; do not let write tests fall back to production. The frontend has no configured automated test runner, so manually verify affected UI behavior.

## Configuration and Secrets

Backend environment files such as `backend/.env` are ignored by Git. Configure `DATABASE_URL` with the hosted Supabase PostgreSQL connection string expected by the backend. Never copy passwords or other credential values into source, documentation, logs, or frontend configuration. Keep `.env.example` limited to placeholders and required variable names. Database credentials must stay on the backend and must never be exposed to browser code.

## Commits and Pull Requests

History has only initial setup commits, so use a short imperative commit subject (for example, `Add Supabase query endpoint`). Pull requests should explain intent, list checks performed, link relevant issues, include screenshots for visible UI changes, and highlight database schema or environment variable changes. Never include secret values in PR descriptions.
