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

The backend loads `backend/.env` and accepts `DATABASE_URL` (preferred) or legacy `DB_URL`. The URL must use the restricted `marketplace_api` PostgreSQL role, not `postgres`, a Supabase API key, or the browser's publishable key. For local networks that need IPv4, choose **Session Pooler** in the Supabase Dashboard and use its exact host, project-scoped username (`marketplace_api.<project-ref>`), port, and database name. The application enables TLS for Supabase hosts. URL-encode special characters in the role password. Keep the URL only in the ignored `backend/.env` or the backend deployment's secret settings.

The current local `.env` must use `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. `SUPABASE_KEY` is not read by the FastAPI Auth verifier. These settings are distinct from `DATABASE_URL`: the URL connects to PostgreSQL, while the Supabase URL and publishable key let FastAPI verify Auth access tokens. Never put `DATABASE_URL` in frontend variables.

The frontend uses Supabase Auth for sign-up and sign-in, then sends its bearer token to FastAPI. Authenticated routes require `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`; FastAPI verifies token claims, resolves an active marketplace profile, and sets the verified subject as transaction-local PostgreSQL claims for RLS. The browser may use the publishable key for Auth and listing-photo uploads. Keep the database connection string and any privileged keys in the backend environment.

The `/db/ping` route verifies only PostgreSQL connectivity. Use `sql/marketplace_store_preflight.sql` in the hosted SQL editor to inspect required relations, columns, role permissions, and RLS before applying DDL. Apply only missing scripts, in dependency order: `marketplace_cloud_setup.sql`, applicable marketplace delete setup, the timestamped commerce/purchase and catalog bridge migrations, then `sql/20261205030000_marketplace_store_setup.sql`. The commerce migrations are not safe to rerun blindly; check for partial objects first. The frontend-to-backend route mapping and table purposes are in [the API contract](../docs/api-contract.md).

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
