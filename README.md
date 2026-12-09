<div align="center">

<img src="frontend/public/favicon.svg" width="72" alt="TerpCop logo">

# TerpCop

**The campus marketplace for UMD students.**
Snap a photo, get a listing, sell it to a classmate, meet on campus.

![React](https://img.shields.io/badge/React_19-20232a?logo=react&logoColor=61dafb)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646cff?logo=vite&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3ecf8e?logo=supabase&logoColor=white)
![Gemini](https://img.shields.io/badge/Gemini-8e75b2?logo=googlegemini&logoColor=white)

<img src="docs/readme/home.jpg" width="820" alt="TerpCop home page with the search bar and an illustrated campus shelf">

</div>

---

## Why TerpCop?

Every semester, thousands of Terps throw out perfectly good mini fridges, textbooks and desk lamps, while other Terps buy the same things new. TerpCop makes passing them on easy:

- 📸 **Photo to listing in seconds.** Take a picture and AI writes the title, description and category, and suggests a price.
- 🔨 **Real auctions.** Live countdowns, fair bidding rules, and no double winners.
- 🤝 **Meet on campus, pay in person.** No card details, no shipping. Just a pickup spot and a time.
- 🧾 **Your history in one place.** See everything you've sold, bought, claimed or won.

## A quick tour

<table>
<tr>
<td width="50%"><img src="docs/readme/browse.jpg" alt="Grid of listings with photos, prices and conditions"></td>
<td width="50%"><img src="docs/readme/auction.jpg" alt="An auction page showing the current bid and time left"></td>
</tr>
<tr>
<td align="center"><b>Browse and search</b><br>Categories, filters and keyword search</td>
<td align="center"><b>Live auctions</b><br>Current bid, countdown, bid status</td>
</tr>
</table>

<p align="center">
<img src="docs/readme/history-phone.jpg" width="260" alt="History page on a phone, showing the Selling tab">
<br><b>History</b>: everything you posted and bought, on any screen size
</p>

## Features

| | Feature | What it does |
|---|---|---|
| 🔎 | **Search and browse** | Keyword search over titles and descriptions, plus category, condition and selling-type filters. Ended auctions drop out of browse automatically. |
| 📸 | **Photo-to-listing** | Upload photos or use your laptop webcam. Gemini drafts the listing and suggests a price, and you can edit everything before publishing. |
| 💲 | **Three ways to sell** | **Fixed price** (reserve it), **auction** (bid on it) or **free** (claim it). |
| 🔨 | **Auctions** | Each bid must beat the current one by at least $1. The server's clock decides the deadline, and bids are processed one at a time, so there's never a tie. |
| 🏷️ | **Retail comparison** | Shows a verified "new costs $X" price from a real store next to the listing, when one exists. |
| 📍 | **Pickup cards** | Only the buyer and seller see the meetup spot and time. |
| 🧾 | **History** | Selling and Buying tabs. Read-only, private to you, and protected twice: by the backend and by the database itself. |
| 🧪 | **Mock mode** | A clearly labeled offline mode with demo data, for when there's no internet. |

## How it works

```mermaid
flowchart LR
    U([Student's browser]) -->|React app| V[Vite dev server]
    V -->|/api proxy| F[FastAPI backend]
    U -->|sign in| A[Supabase Auth]
    F -->|checks the session| A
    F -->|transaction pooler, port 6543| P[(Supabase Postgres)]
    F -->|listing photos| S[(Supabase Storage)]
    F -->|draft and price a listing| G[Gemini API]
```

- **The browser never sees database credentials.** It signs in with Supabase Auth and talks only to FastAPI.
- **FastAPI is the gatekeeper.** It checks every signed-in request with Supabase Auth and enforces the marketplace rules: who can bid, buy, claim or see a pickup.
- **The database is a second line of defense.** It uses a restricted login (`marketplace_api`) plus row-level security, so even a bug in the backend can't leak someone else's orders.
- **Built to stay fast.** FastAPI connects through Supabase's transaction pooler with small, capped connection pools, and skips database round trips it doesn't need.

## Tech stack

| Layer | Tools |
|---|---|
| Frontend | React 19, TypeScript, Vite, React Router, Motion |
| Backend | FastAPI, SQLAlchemy 2 (asyncpg and psycopg), httpx, Pydantic |
| Data | Supabase: Postgres, Auth, Storage |
| AI | Google Gemini for photo drafts and price suggestions |
| Tooling | Bun, uv, Ruff, ESLint, pytest |

## Run it locally

Everyone develops against the one shared hosted Supabase project, **TerpCop DB**, with FastAPI and Vite running on your laptop. There's no local database.

### 1. What you need

- [Bun](https://bun.sh) (or Node.js) for the frontend
- [uv](https://docs.astral.sh/uv/) and Python 3.11 or newer for the backend
- Access to TerpCop DB. Ask the team for the connection details through a private channel, never in chat or Git.

### 2. Configure

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
```

Fill in the placeholders using the [hosted demo guide](docs/hosted-demo.md). The essentials:

- `DATABASE_URL`: the restricted `marketplace_api` **transaction pooler** URL (port **6543**), with TLS.
- `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`, in both files.
- `GEMINI_API_KEY`: optional; without it, photo drafting is turned off.
- `VITE_DEMO_MODE=live` for TerpCop DB, or `mock` for the offline demo.

> [!CAUTION]
> `.env` files hold real credentials. They're ignored by Git. Never commit them, paste them in chat, or put database credentials in frontend config.

### 3. Start it

```bash
# Terminal 1: the API, at http://localhost:8000 (docs at /docs)
cd backend
uv sync
uv run fastapi dev

# Terminal 2: the website, at http://localhost:5173
cd frontend
bun install
bun run dev
```

> [!TIP]
> FastAPI doesn't reload `.env` on its own. **Restart it after you pull new code or change `backend/.env`.**

## Checks

```bash
# Frontend
cd frontend
bun run lint
bun run build        # type-checks, then builds
bun test             # unit tests in frontend/tests

# Backend
cd backend
uv run --locked python -m pytest
uv run --locked ruff check .
```

Database integration tests need their **own throwaway database**, marked `terpcop:disposable`. Never point `TEST_DATABASE_URL` or `CATALOG_TEST_DATABASE_URL` at TerpCop DB.

## Project layout

```text
terpcop-demo/
├── frontend/              React + TypeScript app (Vite)
│   ├── src/pages/         Home, listing, Sell, History, pickups, sign-in
│   ├── src/components/    Header, cards, bid panel, sell form, ...
│   ├── src/api/           live.ts (FastAPI), mock.ts (offline), client.ts (switches between them)
│   └── tests/             Bun unit tests
├── backend/               FastAPI service
│   ├── main.py            Routes
│   ├── commerce.py        Bids, buying, claiming, pickups, purchases
│   ├── catalog_commerce.py  Joins catalog listings to the commerce rules
│   ├── gemini_listings.py Photo-to-listing drafts
│   ├── database.py        Connection pools for the transaction pooler
│   ├── sql/               Preflight, permission and rollback scripts
│   └── tests/             pytest suite
├── supabase/migrations/   Schema changes for the hosted project
└── docs/                  Guides and the project plan
```

## Docs

| Guide | For |
|---|---|
| [Project plan](docs/project-plan.md) | Current status, decisions and handoffs. **Start here.** |
| [Hosted demo guide](docs/hosted-demo.md) | Connecting your laptop to TerpCop DB, photos, demo rehearsal |
| [Photo-to-listing](docs/photo-to-listing.md) | Gemini setup, the demo flow, what the price estimate means |
| [API contract](docs/api-contract.md) | Endpoints and the rules the backend enforces |
| [Backend handoff](backend/HANDOFF.md) | Auctions, purchases, checkout, reset steps |
| [Contributor guide](AGENTS.md) | Code style, commands and pull request rules |

## Team

Built by **Aathy**, **Wes**, **Nihal** and **Jason**.

| | Focus |
|---|---|
| Aathy | Frontend redesign, buyer experience, History, backend, database authentication |
| Wes | Frontend redesign, seller experience |
| Nihal | AI listing generation, photo uploads, integration |
| Jason | Supabase: schema, authentication, accounts |

<div align="center">
<br>
<b>Fear the Turtle. 🐢 Then buy its old desk lamp.</b>
</div>
