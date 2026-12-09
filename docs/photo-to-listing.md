# Photo-to-listing in Sell

## Setup

Set these values in the ignored `backend/.env`. Keep the API key server-side.

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Gemini Developer API key. The TerpCop Free tier supports live drafting. |
| `GEMINI_MODEL` | Defaults to `gemini-3.8-flash`. Use a model available to the key that supports image inputs, structured output, Google Search and URL Context in the Interactions API. |

For the no-cost demo, set `GEMINI_MODEL=gemini-3.5-flash-lite`. Live photo drafting includes a rough retail estimate when Gemini can identify a meaningful comparable item. Google rejected the grounded price lookup on the TerpCop Free tier.

Run FastAPI and Vite against TerpCop DB as described in the [hosted demo guide](hosted-demo.md). Use `VITE_DEMO_MODE=live` to exercise the actual routes and sign in with a linked marketplace profile. The existing `/api` proxy forwards requests to FastAPI. For saved retail comparisons, apply the [retail comparison migration](../supabase/migrations/20261209010000_listing_retail_comparisons.sql) and then the [auction policy migration](../supabase/migrations/20261209020000_auction_retail_comparisons.sql) after the catalog, role, and photo migrations. Existing listings and publishing still work before these migrations. The backend uses the existing server-only `SUPABASE_SECRET_KEY` to sign the offer receipt.

## Water bottle demo

1. Sign in as the seller. In Sell, choose **Add photos**. Show the bottle and its label clearly in the cover photo. Include the capacity or model marking if it might distinguish variants.
2. Select the condition and enter any known damage, including defects such as a leaking lid. Choose **Generate listing**. **Check the details** opens with the assessed **Condition** and **Known damage** together. Correct either field there.
3. Review the description, color and brand. A legible capacity belongs in the description. Omit unreadable capacity and unconfirmed accessories.
4. Review the suggested amount under **Choose how to sell**. Switching between fixed price and auction carries the same amount into **Asking price** or **Starting bid**. A verified retail offer updates the suggestion. A typed price stays in the field until the seller edits it or chooses **Use suggested**.
5. Set a public campus pickup window, review and publish through the normal Sell flow. Publishing saves the ordered gallery to [Supabase Storage](hosted-demo.md#published-photos--required-before-starting-this-version). The first image is the cover. Publish dedicated rehearsal data only on an authorized project.

If the image or provider fails, the seller can retry or enter details manually. Existing edits are kept until the seller confirms replacement. Common phone images the browser can decode are accepted through the existing picker. If a device cannot decode its camera format, choose a JPEG, PNG, or WebP copy.

## What the estimate means

The initial photo draft asks Gemini to estimate a typical US new retail price from the pictured item or a comparable item. The editor uses that baseline with the reviewed condition and known damage for either sale mode. A separate pricing call uses Google Search and URL Context. Price rows count only when a citation spans the matching item, price, price type and date and Google reports successfully retrieving the same product or offer page. The filter requires the exact model and variant, drops duplicate offers, and accepts in-stock new retail prices checked on the current UTC date.

One verified retail offer is enough. With multiple offers, the route uses their median. The condition rates are 90% of retail for new, 75% for like new, 60% for good, and 40% for fair. Disclosed damage reduces the rate by another 10 percentage points. Both paths round to whole dollars with a $1 minimum. Editing the assessment recalculates the suggestion against the available retail evidence immediately. If the lookup fails, the photo-based suggestion remains available. When neither source yields a price, the seller can enter one manually.

A citation records the provider's evidence for a claim. Prices and availability can change after it was checked. Sellers set the amount that is published. When the lowest verified offer exceeds the asking price or displayed auction bid, the card, details, and seller preview show the orange amount beside the struck-through price and **New retail**. Auctions keep their **Starting bid** or **Current bid** label. Signed-in auction details remove the comparison when bidding reaches retail or the auction ends. The median still drives the editor's suggestion. Details link to the exact offer and display its checked date. Listings without a verified comparison show the normal price or bid.

TerpCop holds draft photos temporarily in memory and sends only the cover to Gemini. The backend validates up to 4 MB, accepts JPEG/PNG/WebP still images, decodes and normalizes them with metadata removed, and sends an inline image without creating a Gemini file. The separate pricing call receives item facts and no photo, pickup data, or account information. Provider interactions use store=false. Google describes its own retention for Search grounding in the [Gemini API terms](https://aistudio.google.com/docs/terms#grounding-with-google-search).

The backend signs a one-day receipt tied to the authenticated seller, draft ID, prepared cover JPEG, and the exact title, category and published description used for the lookup. The receipt and photo hash stay between the editor and FastAPI. Edits to those item details remove the comparison. Publishing still works without a usable receipt. The catalog read returns the saved amount in integer cents, source label, source URL and checked date as optional `retail_comparison` data.

## Verification

From `backend`, run `uv run --locked pytest -q tests/test_photo_listings.py tests/test_api.py`, `uv run --locked ruff check .`, and `uv run --locked ruff format --check .`. From `frontend`, run `bun run lint` and `bun run build`.

For live draft sign-off, use the intended water bottle and a second item in two distinct drafts. Verify the edited draft in the published listing and browse. For live pricing sign-off, verify at least one exact offer and price against the cited page. Keep these results separate from tests using sample provider output.
