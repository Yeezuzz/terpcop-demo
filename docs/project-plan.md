# TerpCop project brief and working plan

Updated December 9, 2026. Start here for planning and coding in `terpcop-demo`.
This is a condensed handoff, not a transcript or proof of hosted deployment.
Keep current decisions here so future work needs only the relevant source files.

## Sourced retail comparisons

Fixed-price and auction cards, details, and the Sell preview can show the lowest verified new offer when it exceeds the asking price or displayed bid. The source and checked date appear on details. The editor keeps the price suggestion separate from the published comparison. The [photo-to-listing guide](photo-to-listing.md#what-the-estimate-means) documents the receipt binding and the migrations required for publishing sourced comparisons.

TerpCop DB has both comparison migrations. The December 9 check found no saved verified offers. Marked hackathon listings can show a clearly labeled Sample retail amount on the live marketplace. The sample is based on the published asking price or opening bid and stays fixed during bidding. Saved verified offers take precedence. A real comparison needs an exact item and a matching new offer.

## Main status · December 9

Pulled main through `843edae`. Nihal's PR #20 adds laptop webcam capture and public auction expiry filtering. Aathy's PR #19 adds signed-in Buying and Selling History, the buyer-history API, and SQL preflight/policy scripts; application of the history policy to hosted Supabase was not verified in this check. Expired auctions remain available through details and history and still require finalization for winner/pickup confirmation.

Local verification: frontend lint, production build using `bun --bun run build`, all 26 frontend tests, and 26 backend API/photo tests passed. The ordinary build command encountered a local Node/native-module signature error. Backend tests disabled dotenv and Storage cleanup and used mocked dependencies. No physical-camera, hosted database, or complete seller/two-buyer rehearsal was performed. Remaining demo sign-off includes camera capture, hosted multi-photo readback, auction expiry/finalization, participant pickup, and Buying/Selling History on the presenting laptop.

## Seller pickup access fix · December 9

The live adapter checks the participant-only pickup endpoint for sold items. Missing/denied pickups are handled separately from retryable service errors. The initial listing-page button fix was superseded by the pickup-only flow below; no schema change is needed.

## Sold items use pickup cards · December 9

Sold fixed-price items, claimed giveaways, and finalized auctions now open their pickup card directly from Selling and Buying History. Pickup cards link back to the appropriate History tab instead of the listing. Old sold-listing URLs redirect participants to the pickup card; everyone else sees a sold notice without the item details. Successful reservations/claims and auction finalization leave the listing page. Expired auctions awaiting finalization and auctions without a winner are not treated as sales.

Lint, the Bun production build, and all 44 frontend tests passed. An isolated mock browser check covered reservation → pickup, buyer and seller History links, removal of View listing, old-URL redirection, and denial of both listing details and pickup access to the unrelated buyer. The pickup navigation change required no hosted data or schema changes.

## Account names · December 9

At Wes's request, hosted demo profiles 5–7 were renamed from `seller`, `buyer_a`, and `buyer_b` to **Seller**, **Buyer A**, and **Buyer B**; database readback confirmed all three. Mock accounts use those names too. Listing details, seller previews, History, and pickup cards use account names without parenthetical role/self annotations. The catalog now includes the seller's public username; the protected pickup response includes both participants' public profile IDs and names after authorization. Emails and Auth UUIDs are not included. No schema or permission change was needed. Existing sessions refresh their account name on app load and window focus.

Hosted read-only checks returned Seller on catalog rows and the same Seller / Buyer A names for both sides of an existing pickup (authentication was injected for that database check). The running backend was restarted, and a signed-out browser displayed Seller on the Owala listing. Lint, production build, frontend regression tests, and 27 backend API/photo tests passed. Teammates should restart FastAPI after pulling to load the added name fields.

## Public auction expiry and laptop camera

The public catalog uses PostgreSQL time to hide expired auctions. Open browse, search, category, and featured views also drop them at the deadline. Direct listing links remain available for finalization; after a sale, participants use pickup cards as described above. Sell offers video-only webcam capture beside **Add photos**. An accepted JPEG follows the normal gallery, draft, and publish flow. See the [hosted demo guide](hosted-demo.md#rehearse-auction-expiry-and-webcam-capture) for both demo checks and the offline photo.

## Marketplace frontend · December 7

The photo-first frontend branch builds on the published-photo branch. Search, category and sort use URL parameters. Ending soon includes up to four open auctions in their last hour. Live cards show the starting amount from the catalog and signed-in details poll for the current bid. Visual review used original fixtures on disposable local Supabase only. The hosted prerequisites below still apply.

## Published listing photos · December 7

The photo branch connects Sell, Home and detail through ordered public Supabase Storage JPEGs. [Hosted setup](hosted-demo.md) requires the photo migration, bucket and server-only secret before rollout. Verified on disposable Supabase. Hosted configuration and legacy photo backfill remain separate. Earlier generic-image notes below describe previous builds.

Nihal currently owns listing photo uploads. On December 8, a read-only check of TerpCop DB confirmed the photo batch table, the public JPEG-only listing-photos bucket with a 512 KiB limit, and one published single-photo batch. Its photo returned JPEG bytes anonymously from the buyer-facing URL. Hosted multi-photo readback is still unverified.

## Hosted demo decision · December 6

Use **TerpCop DB** for hosted Auth and Postgres, with FastAPI and Vite on the presenting laptop. Follow the [hosted demo guide](hosted-demo.md). Jason confirms the project, schema, restricted role, and linked local-to-the-project demo accounts. Wes checks the seller UI, Aathy checks the buyer UI, and Nihal integrates and records a complete three-session run. The earlier disposable browser rehearsal remains evidence for local mode. Hosted readiness still requires its own verification.

## Current handoff · December 6

- **Hosted seller check.** Nihal's [hosted candidate](https://github.com/Yeezuzz/terpcop-demo/blob/0a2e29763fedd6a9b7ce6493b1859e210a13e63a/docs/hosted-demo.md) is `0a2e29763fedd6a9b7ce6493b1859e210a13e63a`. On December 6, the seller flow passed an isolated Chrome mock check for photo preview with a fixture, the labeled saved draft, required fields and publish recovery after a storage error. Wes confirmed the actual offline electronics photo is still needed. Nihal reported hosted Auth settings and the database ping returned 200 while listings returned 500. Jason owns schema, linked accounts and write clearance. Nihal confirms listings and the seller profile before cueing the live auction. Hosted IDs and seller/winner pickup comparison are pending.

- Wes and Aathyanth jointly own the frontend redesign. Agree on a visual direction for the UMD marketplace across browse and sell, including shared listing cards, typography and form controls.
- Nihal owns AI listing generation. Coordinate the photo input, editable draft fields and failure response with the frontend team. Jason owns Supabase user authentication and will coordinate sign-in, session expiry and profile lookup with them. Nihal now owns listing photo uploads.
- [PR #4](https://github.com/Yeezuzz/terpcop-demo/pull/4) merged the live demo and [PR #5](https://github.com/Yeezuzz/terpcop-demo/pull/5) merged the seller editor and gallery. Main was at `05b8ec3` at the December 6 check. The agreed presentation pin is `1a70ee4`, with the same files as tested head `377f3b4`. Rehearse the full three-session flow before choosing a newer demo build.
- The [shared Product plan](https://docs.google.com/document/d/1jP1QpyiuxZ0HEEy0qMOZR9Wy0_-17DrxhFrcytAERHw/edit?tab=t.ozj0qks0a6nl) and the four owner tabs carry the December 6 assignments.

## Seller frontend

After upload, the seller preview shows the ordered gallery beside the buyer-facing details and stacks them on narrow cards. The viewed photo follows its editor ID through drafts and reordering. Publishing saves the full gallery in order. Gemini receives the first photo. The preview shares the buyer listing’s description and pickup display, including the seller's account name and private pickup message in live mode.

Generate listing opens Check the details with an editable condition, known damage, color and brand. Gemini adds clear cover-photo wear to the seller’s report. Fixed price and auction share a suggestion based on new retail, condition and disclosed damage. Gemini checks current retail automatically when it identifies the item. The price field explains the estimate. A verified retail baseline supersedes the photo estimate. Editing Size keeps the current suggestion for either sale mode. A typed amount survives late quotes and assessment edits. See the [pricing rules](photo-to-listing.md#what-the-estimate-means).

Auction sellers type or select days (0–30), hours (0–23) and minutes (0–59). New auctions default to one hour. The live service starts the duration when it inserts the auction after photo upload. Pickup suggestions use the shared campus list and sellers can also enter a custom location.

December 8 verification used two synthetic blue Owala bottle photos and live Gemini drafts. At the same $38 estimated retail, the clean bottle stayed New / None ($34) and the visibly dented bottle became Fair ($11). Chrome checks replayed those drafts with controlled retail quotes and intercepted publication. They covered the starting bid, leak disclosure, capacity, review edits, manual price and cover replacement.

The product is a year-round UMD marketplace for furniture, textbooks, electronics and clothing, with public campus pickup. Drops are optional. Use the existing React/TypeScript components and warm neutral/Maryland red design tokens.

- The [seller working tab](https://docs.google.com/document/d/1jP1QpyiuxZ0HEEy0qMOZR9Wy0_-17DrxhFrcytAERHw/edit?tab=t.47h48f4rpxv4) describes photo preview, years owned, condition, damage, optional original price, editable draft fields, validation, publish confirmation and finding the saved item in browse. It also raises Google sign-in, photo replacement/additions, broader categories, price evidence and custom pickup locations. Treat these notes as planning inputs. The seller tab questions free listings and calls auctions stretch, while the product plan retains free claims and the rehearsed demo centers on an auction.
- Start with `frontend/src/pages/SellPage.tsx` and `frontend/src/components/sell/`. The local seller editor and gallery behavior are detailed below. Coordinate shared navigation, styling, sessions and API changes with their owners.
- At the PR head, [the client](https://github.com/Yeezuzz/terpcop-demo/blob/377f3b41aaaf7d210c07aca2aff7ddd37fcfb5ae/frontend/src/api/client.ts) returns a labeled saved draft in live mode, and the seller enters a price. There are zero live price samples. The photo stays in the browser and the published item has a generic image. Nihal owns the live generation integration. Comparable pricing and persistent image uploads still need owners and interfaces.
- [The live publish adapter](https://github.com/Yeezuzz/terpcop-demo/blob/377f3b41aaaf7d210c07aca2aff7ddd37fcfb5ae/frontend/src/api/live.ts) sends authenticated `POST /listings` with title, description, category, condition, a decimal asking price, sale mode, auction deadline when applicable, and pickup spot/window. Catalog links use the bigint listing ID. Bids, finalization and participant pickup use the commerce UUID. The proposed mock contract in `docs/api-contract.md` differs from this implementation.

## Seller editor handoff, December 5

The seller update was developed on `377f3b4` and merged in PR #5. New listings offer fixed price or auction. Buyers can still browse and claim existing giveaways.

- **Editing and review.** The narrower desktop form sits beside a sticky gallery and listing preview. On phones, the preview sits between editing and the publish action. Manual entry, example drafts, replacement confirmation, editable terms, optional mock drop association, custom pickup and publish recovery continue to use the existing flow.
- **Photos.** Sellers add 1–10 images individually or in batches. The first is the cover. Dragging or moving the selected photo earlier or later changes the saved order. Thumbnails, individual removal and previous/next navigation share selection. Pending files reserve slots before decoding. The client limits JPEG dimensions and encoded size, releases temporary URLs and reports rejected files. A full browser mock store can still reject publication.
- **Facts and categories.** Known damage requires text, including “None” when applicable. The collapsed More details section holds optional Color and Brand. These fields travel in the saved description with years owned, original price and clothing size. Seven native option groups contain 26 subcategories. Both Clothing & Shoes entries require a size and accept letters or numeric shoe sizes. Sellers select the subcategory for legacy apparel examples. Older catalog and seed categories remain readable.
- **Interfaces.** Start with `frontend/src/pages/SellPage.tsx`, `components/sell/`, `components/ListingGallery.tsx`, `pages/ListingPage.tsx`, `types.ts` and `api/{client,mock,live}.ts` under the frontend source tree. Mock publishing stores the ordered JPEG array in `PublishListingInput.photos`. Browse cards use the cover and listing details navigate the gallery. Live publishing sends the selected subcategory via the existing category string. FastAPI receives item facts in the description. Live photos stay in the editor and the saved listing uses the generic image. The mock draft uses the cover filename and live generation loads a saved example.
- **Verification.** Frontend lint and production build passed. Chrome checks covered 1440px desktop and 375px mobile, batch and overlapping additions, the limit, removal and cover promotion, drag and keyboard reordering, navigation, empty/re-add, corrupt files and encoder failure. Mock fixed-price and auction publication passed, including buyer gallery readback, legacy seed display, grouped choices, damage validation and optional facts. Separate Chrome checks intercepted live API responses for both modes, a failed publish followed by retry, placeholder readback, category mapping and pickup timing. Both captured bodies passed the local Python `ListingCreate` model.
- **Integration.** No hosted auth or database write was exercised in this iteration. Jason should confirm the hosted catalog accepts the category strings. Durable ordered photo storage, live analysis and comparable pricing need backend interfaces. Aathy owns shared buyer-display review and Nihal owns the real seller/two-buyer rehearsal. The earlier local rehearsal covered auction bidding, expiry and the shared pickup card.

## Demo and evidence

The [shared Product plan](https://docs.google.com/document/d/1jP1QpyiuxZ0HEEy0qMOZR9Wy0_-17DrxhFrcytAERHw/edit?tab=t.ozj0qks0a6nl) schedules Wednesday, December 9 at 7 p.m. ET, with five minutes for pitch/demo and three for Q&A. The Rubric tab lists technical understanding, technical decisions/tradeoffs, UMD fit and presentation. Official submission details and presenter assignments remain open.

PR #4 reports a fresh local three-session rehearsal at `377f3b4`. A seller published a $10 electronics auction from the saved draft, both buyers found it, one equal bid succeeded, and the other buyer saw the new $11 minimum. After expiry the seller and winner saw one shared pickup. The losing buyer was denied access. The PR reports 22 backend checks plus frontend lint and build. The team reports two timed cue-throughs. A spoken run on the designated presentation laptop is pending. Browser checkout is outside that rehearsal. The backend supports simulated checkout, fixed buys and free claims.

December 7: the local Docker Supabase setup and presenter checklist were removed. Everyone now runs against the shared TerpCop DB through the [hosted demo guide](hosted-demo.md); mock mode is the only offline fallback. For work in this checkout, follow `AGENTS.md` for hosted database changes and keep credentials server-side. No hosted database check or independent browser rehearsal was performed during this context refresh.

## Coordination

Use the shared Product plan for scope and the owner tabs for handoffs. The latest [Nihal handoff](https://docs.google.com/document/d/1jP1QpyiuxZ0HEEy0qMOZR9Wy0_-17DrxhFrcytAERHw/edit?tab=t.bppko6didmb7) identifies the tested PR. Jason’s tab records the hosted integration diagnosis. Earlier timelines and `PLANS.md` describe proposals that may differ from the running code. Use the December 6 assignments above when older owner notes and plans differ.

## Source coverage and retention

- Read every turn returned for **Coordinate Hackathon Work**
  (`6b145003-aa3c-83ea-a130-1923acaee1aa`, five turns) and
  **Plan TerpCop Scope** (`6b1335b2-df3c-83e9-aae1-1873a767508a`, five turns).
  Both history responses reported no further pages. Prior assistant suggestions
  are not automatically team decisions or current product documentation.
- Read the attached **App Dev Hackathon.pdf**, a 21-page Messages export created
  December 5, and visually checked the pages, including Aathy's build screenshot.
  Its extracted text repeats across pages; the summary counts the conversation
  once. Historical social messages and personal contact details are omitted.
- Read the earlier generated `hackathon_group_chat_prompt.md` recovered from
  `/tmp`. Its proposed questions and handoff process are incorporated above;
  it is not evidence that the group answered those questions.
- Cross-checked the repository instructions, root `PLANS.md`, API contract,
  backend handoff/routes, frontend client/routes, proxy, and design tokens.
  Sources describing tests or hosted changes were not independently rerun.
- December 5 refresh checked remote branches and account permissions, PR #4 and its seller code, the live shared Google Doc and the updated 30-page Messages export. The live Messages connector denied read access, so chat coverage ends with the supplied export. Hosted state and official submission details still need independent confirmation.
