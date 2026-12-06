# Repository Guidelines

## Planning Context

- Start TerpCop planning and implementation with `docs/project-plan.md`. It consolidates the earlier planning chats, current handoffs, and unresolved decisions; consult the original chats only when needed to resolve a specific gap.
- Keep that brief concise and current after meaningful decisions or handoffs. Verify implementation against the owning code; historical plans and reported checks may be stale.

## Project Structure

- `frontend/src/` contains the React and TypeScript UI; `frontend/public/` contains static assets. Vite and ESLint configuration are in `frontend/`.
- `backend/main.py` is the FastAPI service. Python dependencies are declared in `backend/pyproject.toml` and locked in `backend/uv.lock`.
- The hosted Supabase project is managed through its dashboard. FastAPI connects to its PostgreSQL database using a server-side connection string.

FastAPI is the server-side integration point for Supabase. Keep database credentials in the backend; the frontend must not receive them. Make schema changes in the hosted Supabase project and describe them in the relevant pull request.

## Development Commands

Run frontend commands from `frontend/`: `bun install` installs dependencies, `bun run dev` starts Vite, `bun run build` type-checks and builds, `bun run lint` runs ESLint, and `bun run preview` serves a production build.

Run backend commands from `backend/`: `uv sync` installs Python dependencies and `uv run fastapi dev` starts FastAPI at `http://localhost:8000`. The default hosted workflow uses TerpCop DB with local FastAPI and Vite. See [the hosted demo guide](docs/hosted-demo.md). The [disposable Docker rehearsal](docs/presenter-demo.md) remains an isolated fallback. Never run its setup, reset, or destructive tests on the shared project.

## Style and Changes

Follow existing frontend conventions: two-space indentation, semicolons, single quotes, PascalCase React component names, and camelCase functions and values. Use four spaces and snake_case in Python. Make database schema changes in the hosted Supabase project and document them with backend changes. Run frontend lint and build commands after UI changes. No automated test framework or coverage target is configured yet; manually verify affected API, database, and UI behavior.

## Configuration and Secrets

Backend environment files such as `backend/.env` are ignored by Git. Configure `DATABASE_URL` with the hosted Supabase PostgreSQL connection string expected by the backend. Never copy passwords or other credential values into source, documentation, logs, or frontend configuration. Keep `.env.example` limited to placeholders and required variable names. Database credentials must stay on the backend and must never be exposed to browser code.

## Commits and Pull Requests

History has only initial setup commits, so use a short imperative commit subject (for example, `Add Supabase query endpoint`). Pull requests should explain intent, list checks performed, link relevant issues, include screenshots for visible UI changes, and highlight database schema or environment variable changes. Never include secret values in PR descriptions.
