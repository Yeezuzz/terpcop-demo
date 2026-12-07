# TerpCop presenter checklist

Wednesday, December 9, 2026 at 7:00 p.m. ET. Use the reviewed photo-enabled checkout and record `git rev-parse --short HEAD` on the presenting laptop. Keep the electronics photo and architecture slide on that laptop.

For the current **TerpCop DB** hosted setup, use the [hosted demo guide](hosted-demo.md). The steps below are for the previously verified disposable local rehearsal.

## First setup

Use a clean checkout and Docker, Supabase CLI 3.5, uv, Bun, and Chrome. Run these from its root in PowerShell. The setup command starts a disposable local Supabase project and asks for a demo-only password. It applies the committed baseline, marketplace role setup, and commerce migrations, then links one seller and two buyers and prints their local sign-in emails.

```powershell
uv sync --locked --project backend
uv run --locked --project backend python backend/scripts/setup_presenter_demo.py
Set-Location frontend
$env:BUN_INSTALL_CACHE_DIR = Join-Path (Get-Location) "../.tools/presenter-bun-cache"
bun install --frozen-lockfile
bun run lint
bun run build
```

The helper uses the committed `.env.example` placeholders and writes two ignored files. The helper creates the public listing-photos bucket. The restricted database login and local Storage service key are only in `backend/.env`. The frontend has `VITE_DEMO_MODE=live`, the loopback Auth URL, and the public Auth key in `frontend/.env.local`. Keep the password you chose and the three generated emails available locally. For a later session, reuse the same config and accounts and restart the stack with `supabase start --workdir .tools/presenter-supabase` from the root. The setup helper is for an empty checkout.

If the CLI is installed outside PATH, append `--supabase-cli <path-to-executable>` to the Python setup command. Ports 54321, 54322, 8000, and 5173 must be free before first setup.

With Supabase running, start FastAPI and Vite in separate clean terminals, in this order. Use terminals without inherited backend or Vite environment overrides.

| From | Start |
| --- | --- |
| `backend` | `uv run --locked uvicorn main:app --host 127.0.0.1 --port 8000` |
| `frontend` | `bun run dev --host 127.0.0.1 --port 5173` |

## Five minutes

1. Before the pitch, sign in at `http://127.0.0.1:5173` from three independent Chrome profiles: seller, buyer A, buyer B. Use the generated emails and local password.
2. **0:00–1:30** Open Sell, choose the local photo, and start from the labeled saved draft. Edit it to a $10 electronics auction with a one-minute deadline and campus pickup window. Publish. Check the cover photo on Home.
3. **1:30–2:45** Both buyers open the item in browse. Set both bids to $10 and submit together. Show the accepted bid and the $11 minimum on the other view. After expiry, click **Finalize auction** and refresh the catalog detail to **Sold**.
4. **2:45–5:00** Open **View pickup card** as seller and winner. Compare location and time. The losing buyer should have no pickup access. Use the local architecture slide and leave a little time for the fallback.

Repeat with a new listing title and deadline using the same three profiles. If live setup fails, set `VITE_DEMO_MODE=mock` in `frontend/.env.local`, restart Vite, and say **“This is the mock fallback.”** Use **Reset demo data** before repeating the mock. The demo uses the saved draft, the selected photos, and pickup cards. Live AI and browser checkout are outside this run. See [backend/HANDOFF.md](../backend/HANDOFF.md) for the API and verification details.
