# TerpCop API contract (proposed)

This is the contract the frontend expects from FastAPI. Each route maps 1:1 to
a function in `frontend/src/api/client.ts`, which today calls the localStorage
mock in `frontend/src/api/mock.ts`. Types referenced below are defined in
`frontend/src/types.ts`.

## Conventions

- All routes live under `/api` (the Vite dev proxy strips `/api` before
  forwarding to FastAPI on port 8000, so FastAPI itself serves `/drops`, etc.).
- JSON uses camelCase keys. Dates are ISO 8601 strings. Money is whole dollars
  (integers).
- The acting user comes from auth (for the demo, an `X-Demo-User` header is
  enough). Routes marked "auth" need it.
- Errors return a non-2xx status with this body:

  ```json
  { "error": { "code": "BID_TOO_LOW", "message": "Bid at least $28.", "details": { "minimumBid": 28 } } }
  ```

| Code | HTTP | Meaning | `details` |
|------|------|---------|-----------|
| `NOT_FOUND` | 404 | Drop, listing, or pickup does not exist (or is not visible to the user) | — |
| `VALIDATION_ERROR` | 422 | Input failed validation | `fields`: `{ field: message }` |
| `INVALID_MODE` | 409 | Action does not match the listing's mode (e.g. bidding on a free listing) | — |
| `BID_TOO_LOW` | 409 | Bid is below the minimum | `minimumBid`: the new minimum |
| `SELLER_CANNOT_BID` | 403 | The seller tried to bid on their own auction | — |
| `SELLER_CANNOT_CLAIM` | 403 | The seller tried to claim or reserve their own listing | — |
| `AUCTION_ENDED` | 409 | The auction deadline has passed | — |
| `AUCTION_NOT_ENDED` | 409 | Close was requested before the deadline | — |
| `ALREADY_CLAIMED` | 409 | Listing was already claimed, reserved, or has a pickup | — |
| `DRAFT_FAILED` | 503 | Live AI drafting is unavailable | — |

## Core rules the backend must enforce

- A listing has exactly one mode: `free`, `fixed`, or `auction`.
- **Bids:** the first bid must be at least the starting price; each later bid
  must be at least the current high bid + $1. Reject seller bids
  (`SELLER_CANNOT_BID`) and bids at or after the deadline (`AUCTION_ENDED`).
- **Closing:** closing is idempotent. With bids, it creates exactly one pickup
  for the highest bidder; with no bids, none. Reading auction state after the
  deadline closes the auction automatically.
- **Claims and reservations:** the first request wins and creates one pickup;
  later requests get `ALREADY_CLAIMED`. `pickups.listing_id` is UNIQUE, so a
  listing can never have two pickups. Do the check and insert in one
  transaction.
- Pickups are visible only to their buyer and seller.

---

## listDrops

| | |
|---|---|
| Method and path | `GET /api/drops` |
| Request | none |
| Response | `Drop[]`, upcoming drops first, then past drops |
| Errors | none |

```json
[{ "id": "drop-gold-rush-2026", "name": "Gold Rush 2026", "date": "TBD", "sourceUrl": "https://app.umterps.com/studentcentral", "status": "upcoming", "heroImage": null, "details": "Gates open 7:00 p.m.", "isPlaceholder": false }]
```

## getDrop

| | |
|---|---|
| Method and path | `GET /api/drops/{dropId}` |
| Request | path `dropId` |
| Response | `Drop` |
| Errors | `NOT_FOUND` |

## listListings

| | |
|---|---|
| Method and path | `GET /api/listings?dropId=&q=&size=&includeInactive=&limit=` |
| Request | all query params optional. Live `q` matches each of the first 20 words across title, description, and category case-insensitively, in any order. Mock search matches every word and also checks the drop name. `size` is one of `XS S M L XL XXL`. `includeInactive=false` (default) returns only `active` listings. |
| Response | `ListingSummary[]` (`{ listing, auction }`), newest first. `auction` is null unless mode is `auction`. |
| Errors | `VALIDATION_ERROR` for an unknown size |

## getListing

| | |
|---|---|
| Method and path | `GET /api/listings/{listingId}` (auth optional) |
| Request | path `listingId` |
| Response | `ListingDetails`: `{ listing, auction, drop, seller, pickupId }`. `pickupId` is set only when a pickup exists and the caller is its buyer or seller. |
| Errors | `NOT_FOUND` |

## draftFromPhoto

| | |
|---|---|
| Method and path | `POST /api/drafts` (auth, `multipart/form-data` with `photo`) |
| Request | Bearer token for a linked profile, one `photo` (4 MB max, JPEG/PNG/WebP), and optional `facts` JSON form field. Facts include the selected `condition`, `wear`, `brand`, `color`, `size`, and `yearsOwned`. |
| Response | `ListingDraft`: `{ title, description, category, size, condition, suggestedDropId, source: "live", brand, color, visibleWear, pricingIdentity, questions }`. Unknown size is null. The category uses the seller taxonomy. |
| Errors | FastAPI `detail` envelope. `401`/`403` for Auth/profile, `413` for size, `415` for file type, `422` for invalid or unreadable images, `429` for a busy server, `503` for provider failure. The seller can explicitly select the labeled saved example. |

Live mode uses the signed-in `POST /api/price-suggestions`. Send `{ title, category, identity, condition, wear, brand, size }` as JSON. The response includes nullable `amount`, `lowCents`, `highCents`, `basis`, and `limitation`, plus `sampleCount`, `checkedOn`, `wearExplanation`, `sources`, and `searchSuggestions`. The recommended `amount` is in whole USD and uses the verified new retail price adjusted for condition. A successful lookup has `basis` set to `new retail`. Source amounts and range endpoints are integer cents. See the [photo-to-listing guide](photo-to-listing.md) for evidence and fallback rules. The mock suggestion contract below is unchanged.

## getPriceSuggestion

| | |
|---|---|
| Method and path | `GET /api/price-suggestions?category=&dropId=&size=` |
| Request | `category` required; `dropId` and `size` optional |
| Response | `PriceSuggestion`: `{ amount, sampleCount, sampleListingIds }` |
| Errors | `VALIDATION_ERROR` for a missing category |

Rule: comparables are `active` or `ended` listings in the same category with a
price (fixed price, or high bid / starting price for auctions; free listings
are excluded). Use the narrowest set with at least 3 samples: same drop, then
same size, then category only. `amount` is the rounded average; with fewer than
3 samples `amount` is null. `sampleListingIds` always lists the samples used.

```json
{ "amount": 18, "sampleCount": 4, "sampleListingIds": ["listing-gr-tee-m", "listing-gr-tee-l", "listing-gr-tee-s", "listing-gr-tee-xl"] }
```

## publishListing

**Live Sell** sends authenticated multipart `POST /api/listings/with-photos` with the existing snake_case `ListingCreate` JSON in `listing`, a per-editor UUID in `draft_id`, and 1–10 repeated `photos` parts in cover-first order (prepared JPEG, 256 KiB each). A 201 returns the catalog row. Browse and detail return the same public `photos` URL array, empty for legacy listings. Repeat the same draft ID to recover the original listing. A pending upload returns 409, invalid images return 413/415/422, and Storage failure returns 503. The JSON `POST /api/listings` remains available for clients without photos.

**Mock client**

| | |
|---|---|
| Method and path | `POST /api/listings` (auth) |
| Request | `PublishListingInput` (below) |
| Response | `201` with the created `Listing` (`status: "active"`). For auctions the server also creates the auction with `deadline = now + durationMinutes`. |
| Errors | `VALIDATION_ERROR` with `fields` (title, price, durationMinutes, pickupLocation, pickupWindowStart, pickupWindowEnd) |

```json
{
  "title": "Gold Rush 2025-26 gold student tee",
  "description": "Worn once.",
  "category": "t-shirt",
  "size": "M",
  "condition": "good",
  "dropId": "drop-gold-rush-2025-26",
  "mode": "auction",
  "price": 15,
  "durationMinutes": 2,
  "photos": ["<uploaded photo URL>"],
  "pickupLocation": "Stamp Student Union",
  "pickupWindowStart": "2026-12-10T17:00:00.000Z",
  "pickupWindowEnd": "2026-12-10T19:00:00.000Z"
}
```

`price` is required (at least $1, whole dollars) for `fixed` and `auction`
and ignored for `free`. `durationMinutes` is required for `auction`.
`pickupLocation` must be one of the public campus spots.

## claimListing

| | |
|---|---|
| Method and path | `POST /api/listings/{listingId}/claim` (auth) |
| Request | none |
| Response | `201` with the created `Pickup` (`amount: null`) |
| Errors | `NOT_FOUND`, `INVALID_MODE` (not a free listing), `SELLER_CANNOT_CLAIM`, `ALREADY_CLAIMED` |

## reserveListing

| | |
|---|---|
| Method and path | `POST /api/listings/{listingId}/reserve` (auth) |
| Request | none |
| Response | `201` with the created `Pickup` (`amount` = fixed price) |
| Errors | `NOT_FOUND`, `INVALID_MODE` (not a fixed-price listing), `SELLER_CANNOT_CLAIM`, `ALREADY_CLAIMED` |

## placeBid

| | |
|---|---|
| Method and path | `POST /api/auctions/{listingId}/bids` (auth) |
| Request | `{ "amount": 28 }` |
| Response | `201` with `AuctionState` after the bid |
| Errors | `NOT_FOUND`, `INVALID_MODE`, `SELLER_CANNOT_BID`, `AUCTION_ENDED`, `BID_TOO_LOW` (`details.minimumBid`), `VALIDATION_ERROR` (not whole dollars) |

```json
{ "error": { "code": "BID_TOO_LOW", "message": "Bid at least $28.", "details": { "minimumBid": 28 } } }
```

## getAuctionState

| | |
|---|---|
| Method and path | `GET /api/auctions/{listingId}` (auth optional) |
| Request | none. The client polls this every 2 seconds. |
| Response | `AuctionState` (below). Closes the auction first if the deadline has passed. |
| Errors | `NOT_FOUND`, `INVALID_MODE` |

```json
{
  "listingId": "listing-vintage-crewneck",
  "sellerId": "user-sam",
  "auction": { "listingId": "listing-vintage-crewneck", "startingPrice": 30, "deadline": "2026-12-10T02:00:00.000Z", "currentHighBid": 32, "leaderId": "user-blake", "closed": false },
  "bids": [{ "id": "bid-1", "auctionId": "listing-vintage-crewneck", "bidderId": "user-blake", "amount": 32, "createdAt": "2026-12-09T20:00:00.000Z" }],
  "minimumBid": 33,
  "ended": false,
  "pickupId": null,
  "serverTime": "2026-12-09T20:01:00.000Z"
}
```

`pickupId` is set only after close, and only for the winner or the seller.
The client derives Leading / Outbid / Won / Ended from `leaderId`, `ended`,
and whether the caller has bid.

## closeAuction

| | |
|---|---|
| Method and path | `POST /api/auctions/{listingId}/close` (auth) |
| Request | none |
| Response | `AuctionState`. Safe to call repeatedly. |
| Errors | `NOT_FOUND`, `INVALID_MODE`, `AUCTION_NOT_ENDED` |

## listMyPickups

| | |
|---|---|
| Method and path | `GET /api/me/pickups` (auth) |
| Request | none |
| Response | `PickupDetails[]` (`{ pickup, listing, seller, buyer }`) where the caller is buyer or seller, newest first |
| Errors | none |

## getPickup

| | |
|---|---|
| Method and path | `GET /api/pickups/{pickupId}` (auth) |
| Request | path `pickupId` |
| Response | `PickupDetails` |
| Errors | `NOT_FOUND` (also returned when the caller is not a participant) |

## Schema notes for the database

- `drops(id, name, date nullable, source_url nullable, status, hero_image, details)`
- `listings(id, drop_id nullable, seller_id, title, description, category, size nullable, condition, mode, price nullable, status, is_demo, pickup_location, pickup_window_start, pickup_window_end, created_at)`
- `listing_photos(listing_id, url, position)`
- `auctions(listing_id PK/FK, starting_price, deadline, current_high_bid, leader_id, closed)`
- `bids(id, auction_id, bidder_id, amount, created_at)`
- `pickups(id, listing_id UNIQUE, seller_id, buyer_id, location, window_start, window_end, amount, mode, created_at)`
