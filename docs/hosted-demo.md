# Run TerpCop with hosted Supabase

Use the Supabase project named **TerpCop DB**. Confirm its project ref in Dashboard before copying settings. Vite and FastAPI run on the presenting laptop; only Auth and Postgres are hosted. This path does not need Docker, the Supabase CLI, or the disposable presenter setup script.

## Jason: confirm the project before the team connects

1. In the Dashboard for **TerpCop DB**, run [the read-only demo preflight](../backend/sql/terpcop_hosted_demo_preflight.sql). It checks the catalog, commerce tables, pickup columns, Auth mapping, role and status trigger. Resolve missing pieces through a reviewed schema change based on the actual hosted database. The disposable catalog baseline and local reset script must never be used here.
2. Confirm the versioned [backend handoff](../backend/HANDOFF.md) and verify grants, row-level security and the restricted `marketplace_api` login. Provide one approved demo seller and two buyers with linked `public."Users".auth_user_id` profiles. Confirm who may create the dedicated rehearsal listing in this shared project.
3. Share the project URL and publishable key, and provide the restricted Postgres session-pooler URL through the team’s private credential channel. Keep the password and any privileged keys out of Git and shared notes. If a connection password or privileged key appeared in the shared doc, rotate it.

## Configure the laptop

Use the same Dashboard project URL and publishable key in both files. The Auth URL is the standard HTTPS project URL ending in `.supabase.co`. Use the session pooler URI for the restricted database login from Jason, with TLS enabled. The database URL stays in the backend.

`backend/.env` (start from `backend/.env.example`):

```dotenv
DATABASE_URL=<restricted marketplace_api session-pooler URL with TLS>
SUPABASE_URL=https://<terpcop-project-ref>.supabase.co
SUPABASE_PUBLISHABLE_KEY=<publishable key>
DEMO_PAYMENT_ENABLED=true
```

`frontend/.env.local` (start from `frontend/.env.example`):

```dotenv
VITE_DEMO_MODE=live
VITE_SUPABASE_URL=https://<terpcop-project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<same publishable key>
```

Run these in two separate terminals, using the versions in the lockfiles:

| Directory | First install | Start |
| --- | --- | --- |
| `backend` | `uv sync --locked` | `uv run --locked uvicorn main:app --host 127.0.0.1 --port 8000` |
| `frontend` | `bun install --frozen-lockfile` | `bun run dev --host 127.0.0.1 --port 5173 --strictPort` |

Open [the frontend](http://127.0.0.1:5173). Check `/api/db/ping` and `/api/listings` through Vite. A green ping confirms connectivity only. In separate browser profiles, sign in as the seller and both buyers and verify that `/api/me` resolves the correct profile. With Jason’s approval to write demo records, publish a clearly named $10 rehearsal auction, browse it, place two $10 bids, finalize after expiry, and verify pickup as seller and winner. Check that the other buyer is denied. Record the commit and results. Use the existing saved draft and generic published image. This path does not add live AI or photo storage.

If hosted preflight fails or a quick retry does not recover a live step, use the agreed fallback. Set `VITE_DEMO_MODE=mock`, restart Vite, and say **“This is the mock fallback.”** Keep the [previously verified disposable setup](presenter-demo.md) as a separate option.
