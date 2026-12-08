# Run TerpCop with hosted Supabase

Use the Supabase project named **TerpCop DB**. Confirm its project ref in Dashboard before copying settings. Vite and FastAPI run on the presenting laptop; Auth, Postgres and Storage are hosted. This path does not need Docker, the Supabase CLI, or the disposable presenter setup script.

## Jason: confirm the project before the team connects

1. In the Dashboard for **TerpCop DB**, run [the read-only demo preflight](../backend/sql/terpcop_hosted_demo_preflight.sql). It checks the catalog, commerce tables, pickup columns, Auth mapping, role and status trigger. Resolve missing pieces through a reviewed schema change based on the actual hosted database. The disposable catalog baseline and local reset script must never be used here.
2. Confirm the versioned [backend handoff](../backend/HANDOFF.md) and verify grants, row-level security and the restricted `marketplace_api` login. Provide one approved demo seller and two buyers with linked `public."Users".auth_user_id` profiles. Confirm who may create the dedicated rehearsal listing in this shared project.
3. Share the project URL and publishable key, and provide the restricted Postgres session-pooler URL through the team’s private credential channel. Keep the password and any privileged keys out of Git and shared notes. If a connection password or privileged key appeared in the shared doc, rotate it.

## Published photos

Nihal owns listing photo uploads and verifies this setup.

1. Apply [the photo batch migration](../supabase/migrations/20261207010000_listing_photos.sql) once after the commerce bridge. Until the migration runs, catalog pages show the existing listings with placeholder images. Photo publishing requires the migration, bucket and backend key.
2. In Dashboard → Storage, create or verify a **public** bucket named `listing-photos`. Limit it to `image/jpeg` and **524288 bytes** per object. Anyone with a product URL can view the image. Leave Storage RLS enabled. Add **no** browser write or list policies. Check existing policies on `storage.objects` for broad grants that would let anon or authenticated users insert, update, delete or list this bucket. Restrict those policies to their intended buckets before use. See [Supabase Storage access control](https://supabase.com/docs/guides/storage/security/access-control).
3. Set a project secret API key in **backend/.env only**. FastAPI uses it exclusively for server-generated Storage paths. Keep the restricted database login and browser publishable key unchanged. Never send the secret to Vite. No paid image transformations or extra services are required. Monitor Storage and egress in Usage and stay within the [free allowance](https://supabase.com/pricing).
4. Verify anonymous and signed-in direct uploads are denied. In Sell, add two photos, move the second earlier, and publish a clearly labeled rehearsal item. In a separate session, check the marketplace and the detail gallery after refresh. A listing without photos should still have a placeholder. Existing PATCH does not attach photos retroactively.

The picker compresses up to ten JPEGs. FastAPI validates and re-encodes them before writing `<batch UUID>/0.jpg`, `1.jpg` and so on. Retry in the same editor after an error. The seller and draft ID identify one publication even if the success response is lost. Unpublished files are removed on failure. After an outage or interrupted process, FastAPI retries cleanup at startup and every five minutes for batches older than five minutes. Keep it running until Storage recovers. Never delete Storage rows directly in SQL.

## Hackathon demo inventory

See the [inventory runbook](../backend/scripts/demo_inventory/README.md) for sample listings, Storage preflight, and safe replay.

## Configure the laptop

Use the same Dashboard project URL and publishable key in both files. The Auth URL is the standard HTTPS project URL ending in `.supabase.co`. Use the session pooler URI for the restricted database login from Jason, with TLS enabled. The database URL stays in the backend.

`backend/.env` (start from `backend/.env.example`):

```dotenv
DATABASE_URL=<restricted marketplace_api session-pooler URL with TLS>
SUPABASE_URL=https://<terpcop-project-ref>.supabase.co
SUPABASE_PUBLISHABLE_KEY=<publishable key>
SUPABASE_SECRET_KEY=<server-only project secret key>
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

Open [the frontend](http://127.0.0.1:5173). Check `/api/db/ping` and `/api/listings` through Vite. A green ping confirms connectivity only. In separate browser profiles, sign in as the seller and both buyers and verify that `/api/me` resolves the correct profile. With Jason’s approval to write demo records, publish a clearly named $10 rehearsal auction, browse it, place two $10 bids, finalize after expiry, and verify pickup as seller and winner. Check that the other buyer is denied. Record the commit and results. The saved draft works without Gemini. Publishing makes the selected product images public.

## Five-minute laptop demo

Before presenting, open Welcome in a signed-out browser tab and pre-sign in as the approved seller and buyer in separate sessions. Keep the offline Owala product photo ready at `.tools/photo-to-listing-inputs/owala.png` in the demo checkout. The pinned `c58ade6` build is the earlier laptop fallback.

1. **0:00–0:35** Show Welcome at `/`, select **Shop as guest**, then show the animated strip and a keyword search in `/shop`.
2. **0:35–2:00** In the seller window, open Sell and select **Choose photos**. Pick the offline Owala photo. If using several photos, put the cover first. Select **Generate listing**.
3. **2:00–3:40** Review the draft and set the price manually. If Gemini is unavailable, select **Enter details myself** and keep the existing photo preview. For a publication rehearsal, use a title such as `REHEARSAL ONLY - Owala FreeSip`, the inventory demo notice, and a demo-only pickup note. Publish once and note the ID from **View listing**.
4. **3:40–5:00** Search for the rehearsal title in the buyer window. Open and refresh the listing to confirm the cover. Existing demo listing **#8** has two hosted photos and is available for a read-only gallery walkthrough.

If hosted preflight fails or a quick retry does not recover a live step, use the agreed fallback. Set `VITE_DEMO_MODE=mock`, restart Vite, and say **“This is the mock fallback.”** TerpCop DB is the only Supabase setup; there is no local Supabase fallback.
