# Photo-to-listing in Sell

## Setup

Set these values in the ignored `backend/.env`. Keep the API key server-side.

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Gemini Developer API key. Google Search grounding uses paid API quota. |
| `GEMINI_MODEL` | Defaults to `gemini-3.8-flash`. Use a model available to the key that supports image inputs, structured output, Google Search and URL Context in the Interactions API. |

Run FastAPI and Vite as described in the [hosted demo guide](hosted-demo.md), or use the [disposable local setup](presenter-demo.md). Use `VITE_DEMO_MODE=live` to exercise the actual routes and sign in with a linked marketplace profile. The existing `/api` proxy forwards requests to FastAPI. No schema change is required.

## Water bottle demo

1. Sign in as the seller. In Sell, use **Take photo** or **Add photo**. Show the bottle and its label clearly in the cover photo. Include the capacity or model marking if it might distinguish variants.
2. Enter known wear, select the actual condition, and check the confirmation box. Choose **Generate listing**. A single cover photo is enough. Review the **Gemini draft**, item details, and the separate **Condition and wear** section. Add or correct any information the photo could not establish.
3. Check **Exact item for price matching** against the label, for example, Owala FreeSip, 24 oz. Open a cited product or listing page and confirm the model, capacity, condition, USD amount, and whether the price is sold, asking, or retail. If the estimate is blank, confirm missing item details and refresh, or set a price yourself.
4. For a fixed-price listing, **Use price** copies the recommended whole-dollar amount to the editable asking price. An auction keeps its seller-set starting bid. Change the condition or wear and show the quote becomes stale. **Refresh pricing** checks only the price and keeps draft edits.
5. Set a public campus pickup window, review and publish through the normal Sell flow. The published listing uses the existing generic image. Publish dedicated rehearsal data only on an authorized project.

If the image or provider fails, the seller can retry, enter details manually, or select **Use saved example**. The example is labeled and existing edits are kept until the seller confirms replacement. Common phone images the browser can decode are accepted through the existing picker. If a device cannot decode its camera format, choose a JPEG, PNG, or WebP copy.

## What the estimate means

FastAPI uses a structured image call first. A separate pricing call uses Google Search and URL Context. Price rows count only when a citation spans the matching item, price, price type and date and Google reports successfully retrieving the same product or offer page. The filter requires matching identity terms and condition, drops duplicate offers, and rejects stale or unsupported claims. A recent sale is within 90 days. Asking and retail pages must show an active offer on the checked UTC date.

The recommendation is the median of at least two matching used sold prices, rounded to the nearest whole dollar. If that sample is too small, use at least two matching current used asking prices instead. Sold and asking samples stay separate. The range is the minimum and maximum of the group used for the estimate. New retail appears as a separate reference. There is no guessed wear discount. The confirmed condition selects the comparable condition and the seller's wear details guide the search.

A citation records the provider's evidence for a claim. Prices and availability can change after it was checked. An unsupported or uncertain match leaves the estimate blank. Sellers set the amount that is published.

TerpCop holds draft photos temporarily in memory and sends only the cover to Gemini. The backend validates up to 4 MB, accepts JPEG/PNG/WebP still images, decodes and normalizes them with metadata removed, and sends an inline image without creating a Gemini file. The separate pricing call receives item facts and no photo, pickup data, or account information. Provider interactions use store=false. Google describes its own retention for Search grounding in the [Gemini API terms](https://aistudio.google.com/docs/terms#grounding-with-google-search). Quotes stay in the editor and are not stored with the listing.

## Verification

From `backend`, run `uv run --locked pytest -q tests/test_photo_listings.py tests/test_api.py`, `uv run --locked ruff check .`, and `uv run --locked ruff format --check .`. From `frontend`, run `bun run lint` and `bun run build`.

A live provider sign-off requires the intended water bottle and a second distinct item, a configured key, and opening at least one returned source page to verify the exact price and variant. Keep that evidence separate from tests using sample provider output.
