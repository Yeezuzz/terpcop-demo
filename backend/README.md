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

For the team demo, follow [TerpCop DB hosted setup](../docs/hosted-demo.md). Keep the database connection server-side and use that project’s URL and publishable key for Auth.

The backend loads `backend/.env` and accepts `DATABASE_URL` (preferred) or `DB_URL`. Copy the PostgreSQL connection string from the hosted project's Supabase Dashboard **Connect** dialog into `DATABASE_URL`. Use **Session Pooler** for IPv4-only local networks, and copy its host, username, port, and database name exactly. The connection string contains the database password; it is not the project API URL or an API key. The backend enables TLS for Supabase endpoints and adapts an optional `sslmode` URL parameter for `asyncpg`.

The `/db/ping` route demonstrates an async SQLAlchemy Core query. `GET /users` reads `id`, `username`, `email`, and `created_at` from the case-sensitive `public."Users"` table and returns JSON. Open http://localhost:8000/docs to try the endpoints. Keep the database URL server-side; it is not a frontend setting. Manage schema changes in the hosted Supabase dashboard.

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
