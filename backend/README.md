# backend

Auction, purchase, and demo checkout setup, API examples, integration decisions,
reset steps, and test instructions: [HANDOFF.md](HANDOFF.md).

A project created with FastAPI CLI.

## Quick Start

### Start the development server

```bash
uv sync
uv run fastapi dev
```

Visit http://localhost:8000

### Connect to Supabase Postgres

The backend loads `backend/.env` and accepts `DATABASE_URL` (preferred) or `DB_URL`. Copy the PostgreSQL connection string from the hosted project's Supabase Dashboard **Connect** dialog into `DATABASE_URL`. Use **Session Pooler** for IPv4-only local networks, and copy its host, username, port, and database name exactly. The connection string contains the database password; it is not the project API URL or an API key. The backend enables TLS for Supabase endpoints and adapts an optional `sslmode` URL parameter for `asyncpg`.

Authenticated delete endpoints also require `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. The backend validates bearer tokens with Supabase Auth, resolves the token subject to an active marketplace profile, and sets the verified subject as transaction-local PostgreSQL claims for RLS. Keep the publishable key and database connection string in the backend environment; never put database credentials in browser configuration.

The `/db/ping` route demonstrates an async SQLAlchemy Core query. `GET /users` reads profile rows from the case-sensitive `public."Users"` table. `DELETE /directOffers/{offer_id}` removes the authenticated buyer's pending offer; `DELETE /listings/{listing_id}` removes the authenticated seller's listing only when no offers reference it; and `DELETE /users/me` deactivates the authenticated marketplace profile while retaining its listings and offers. Successful delete operations return `204`; inaccessible rows return `404`, and offers or listing references that prevent deletion return `409`. Open http://localhost:8000/docs to try the endpoints. Manage schema changes in the hosted Supabase dashboard by applying the versioned SQL in `sql/marketplace_cloud_setup.sql`.

### Deploy to FastAPI Cloud

Sign up and log in at https://fastapicloud.com, then deploy with:

```bash
uv run fastapi deploy
```

## Project Structure

- `main.py` - Your FastAPI application
- `database.py` - Async SQLAlchemy engine and request-scoped session dependency
- `pyproject.toml` - Project dependencies

## Learn More

- [FastAPI Documentation](https://fastapi.tiangolo.com)
- [FastAPI Cloud](https://fastapicloud.com)
