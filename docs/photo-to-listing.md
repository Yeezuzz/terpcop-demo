# Photo-to-listing in Sell

## Setup

Set these values in the ignored `backend/.env`. Keep the API key server-side.

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Gemini Developer API key. The TerpCop Free tier supports live drafting. |
| `GEMINI_MODEL` | Defaults to `gemini-3.8-flash`. Use a model available to the key that supports image inputs, structured output, Google Search and URL Context in the Interactions API. |

For the no-cost demo, set `GEMINI_MODEL=gemini-3.5-flash-lite`. Use live photo drafting and enter the asking price yourself. Google rejected the grounded price lookup on the TerpCop Free tier.

Run FastAPI and Vite as described in the [hosted demo guide](hosted-demo.md), or use the [disposable local setup](presenter-demo.md). Use `VITE_DEMO_MODE=live` to exercise the actual routes and sign in with a linked marketplace profile. The existing `/api` proxy forwards requests to FastAPI. No schema change is required.

## Water bottle demo

1. Sign in as the seller. In Sell, choose **Add photos**. Show the bottle and its label clearly in the cover photo. Include the capacity or model marking if it might distinguish variants.
2. Select the condition and enter any known damage, or “None” if there is none. Choose **Generate listing**. A single cover photo is enough. Review the **Gemini draft**, item details, and the separate **Condition and wear** section. Add or correct any information the photo could not establish.
3. Confirm the model and capacity if you can read them from the item. For the no-cost demo, enter a manual asking price. When using a project that supports grounded pricing, open a cited product or listing page to confirm the matching variant, condition, and price.
4. When a grounded estimate is available, **Use price** copies it to the editable fixed asking price. An auction keeps its seller-set starting bid. **Refresh pricing** checks only the price and keeps draft edits.
5. Set a public campus pickup window, review and publish through the normal Sell flow. Publishing saves the ordered gallery to [Supabase Storage](hosted-demo.md#published-photos--required-before-starting-this-version). The first image is the cover. Publish dedicated rehearsal data only on an authorized project.

If the image or provider fails, the seller can retry, enter details manually, or select **Use saved example**. The example is labeled and existing edits are kept until the seller confirms replacement. Common phone images the browser can decode are accepted through the existing picker. If a device cannot decode its camera format, choose a JPEG, PNG, or WebP copy.

## What the estimate means

FastAPI uses a structured image call first. A separate pricing call uses Google Search and URL Context. Price rows count only when a citation spans the matching item, price, price type and date and Google reports successfully retrieving the same product or offer page. The filter requires the exact model and variant, drops duplicate offers, and accepts in-stock new retail prices checked on the current UTC date.

One verified retail offer is enough. With multiple offers, the route uses their median. The editable asking-price suggestion uses 90% of retail for new, 75% for like new, 60% for good, and 40% for fair, rounded to a whole dollar with a $1 minimum. These are TerpCop defaults. Sellers can adjust for specific damage. If the lookup cannot verify a match, they can enter a price manually.

A citation records the provider's evidence for a claim. Prices and availability can change after it was checked. An unsupported or uncertain match leaves the estimate blank. Sellers set the amount that is published.

TerpCop holds draft photos temporarily in memory and sends only the cover to Gemini. The backend validates up to 4 MB, accepts JPEG/PNG/WebP still images, decodes and normalizes them with metadata removed, and sends an inline image without creating a Gemini file. The separate pricing call receives item facts and no photo, pickup data, or account information. Provider interactions use store=false. Google describes its own retention for Search grounding in the [Gemini API terms](https://aistudio.google.com/docs/terms#grounding-with-google-search). Quotes stay in the editor and are not stored with the listing.

## Verification

From `backend`, run `uv run --locked pytest -q tests/test_photo_listings.py tests/test_api.py`, `uv run --locked ruff check .`, and `uv run --locked ruff format --check .`. From `frontend`, run `bun run lint` and `bun run build`.

For live draft sign-off, use the intended water bottle and a second item in two distinct drafts. Verify the edited draft in the published listing and browse. For live pricing sign-off, verify at least one exact offer and price against the cited page. Keep these results separate from tests using sample provider output.
