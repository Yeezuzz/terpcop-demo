# Repository Guidelines

## Project Structure

- `frontend/src/` contains the React and TypeScript UI; `frontend/public/` contains static assets. Vite and ESLint configuration are in `frontend/`.
- `backend/main.py` is the FastAPI service. Python dependencies are declared in `backend/pyproject.toml` and locked in `backend/uv.lock`.
- `supabase/config.jsonc` configures the local Supabase project. Database schema changes belong in ordered, timestamp-prefixed SQL files under `supabase/migrations/`.

FastAPI is the intended server-side integration point for Supabase. Keep privileged database access and service credentials in the backend; the frontend must not receive server secrets. Update migrations when backend changes depend on schema changes.

## Development Commands

Run frontend commands from `frontend/`: `bun install` installs dependencies, `bun run dev` starts Vite, `bun run build` type-checks and builds, `bun run lint` runs ESLint, and `bun run preview` serves a production build.

Run backend commands from `backend/`: `uv sync` installs Python dependencies and `uv run fastapi dev` starts FastAPI at `http://localhost:8000`. From the repository root, `supabase start` starts the local Supabase stack; use it when developing against local database state.

## Style and Changes

Follow existing frontend conventions: two-space indentation, semicolons, single quotes, PascalCase React component names, and camelCase functions and values. Use four spaces and snake_case in Python. Keep migrations timestamp-prefixed with a concise description, and make each migration capture a discrete schema change. Run frontend lint and build commands after UI changes. No automated test framework or coverage target is configured yet; manually verify affected API, database, and UI behavior.

## Configuration and Secrets

Backend environment files such as `backend/.env` are ignored by Git. Configure required Supabase URL and keys locally using the variable names expected by the backend; never copy actual values into source, documentation, logs, or frontend configuration. Keep `.env.example` limited to placeholder values and required variable names. Use a least-privilege key for server access, and never expose a service-role key to browser code. Do not commit local Supabase state from `supabase/.temp/`.

## Commits and Pull Requests

History has only initial setup commits, so use a short imperative commit subject (for example, `Add Supabase query endpoint`). Pull requests should explain intent, list checks performed, link relevant issues, include screenshots for visible UI changes, and highlight database migration or environment variable changes. Never include secret values in PR descriptions.
