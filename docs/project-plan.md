# TerpCop project brief and working plan

Updated December 6, 2026. Start here for planning and coding in `terpcop-demo`.
This is a condensed handoff, not a transcript or proof of hosted deployment.
Keep current decisions here so future work needs only the relevant source files.

## Current Supabase integration work · December 6

- Current branch is `aathy/mock-campus-marketplace`; its six-file diff from
  `main` is the existing mock campus theme and seed data. Keep that work intact.
- Live mode now has Supabase Auth password signup/sign-in, refresh, sign-out,
  a profile onboarding step, and bearer-authenticated FastAPI requests. Mock
  remains the default and keeps its local demo accounts and storage.
- `auth.users.id` is the authentication identity. `public."Users"` remains the
  marketplace profile and seller/buyer foreign-key target, with nullable,
  unique `auth_user_id` mapping. A matching email never links a legacy profile;
  existing unlinked users require a separately verified operator workflow.
- The migration in `supabase/migrations/20261206100000_profiles_photos_archive.sql`
  adds profile mapping, photo metadata and Storage policies, seller deletion,
  and archival status support. It has **not** been applied to hosted Supabase.
  First run `backend/sql/marketplace_live_preflight.sql` in the hosted SQL
  editor and compare actual table constraints, policies, role grants, and
  bucket state. Then review/apply the migration through the hosted dashboard.
  Do not point destructive tests at the hosted database.
- Photos upload to the public `listing-photos` bucket under
  `<auth-user-uuid>/<random-name>.jpg`; Storage write/delete policies enforce
  that folder ownership. FastAPI stores only paths and serves ordered metadata.
  Deleting a listing with offers, bids, or a purchase archives it to preserve
  marketplace history. Concurrency uses the existing auction/commerce/catalog
  row lock order.
- Configure `VITE_DEMO_MODE=live`, `VITE_SUPABASE_URL`, and
  `VITE_SUPABASE_PUBLISHABLE_KEY` in the frontend. The browser key is public;
  `DATABASE_URL` and backend Supabase configuration remain server-side. The
  checked-in frontend example intentionally defaults to mock mode.
- Hosted Auth/Storage/CORS settings, hosted schema application, and live
  account rehearsal remain deployment steps. The code and disposable tests do
  not prove hosted state has changed.

## Current handoff · December 5

- GitHub confirms `WesleyLim3` has pull and push permission on [Yeezuzz/terpcop-demo](https://github.com/Yeezuzz/terpcop-demo). At the initial access check, remote `main` pointed to `281580e`. Wes subsequently fast-forwarded `wes/seller-frontend` to `377f3b4` and successfully published it with an upstream at `origin/wes/seller-frontend`.
- [PR #3](https://github.com/Yeezuzz/terpcop-demo/pull/3) contributed the React UI foundation and [PR #2](https://github.com/Yeezuzz/terpcop-demo/pull/2) contributed the marketplace backend. Both are merged. On main, marketplace actions still use the browser mock. A database ping only checks connectivity.
- Nihal’s open [PR #4](https://github.com/Yeezuzz/terpcop-demo/pull/4), branch `codex/terpcop-live-demo` at `377f3b4`, connects the existing screens to FastAPI and disposable local Supabase Auth/Postgres. It includes the earlier `4e915fe` mentioned in chat. Use the PR head as the seller review reference while the team decides the merge.
- Jason reported missing hosted commerce and drop tables and unexpected behavior on his integration branch. In the group chat he asked teammates to avoid pulling `feature/authorizedDelete`. Jason owns hosted schema, profile and role verification. Nihal owns commerce and the combined rehearsal. Aathy owns buyer flows and shared UI. Wes owns the seller experience.

## Seller frontend

The product is a year-round UMD marketplace for furniture, textbooks, electronics and clothing, with public campus pickup. Drops are optional. Use the existing React/TypeScript components and warm neutral/Maryland red design tokens.

- The [seller working tab](https://docs.google.com/document/d/1jP1QpyiuxZ0HEEy0qMOZR9Wy0_-17DrxhFrcytAERHw/edit?tab=t.47h48f4rpxv4) describes photo preview, years owned, condition, damage, optional original price, editable draft fields, validation, publish confirmation and finding the saved item in browse. It also raises Google sign-in, photo replacement/additions, broader categories, price evidence and custom pickup locations. Treat these notes as planning inputs. The seller tab questions free listings and calls auctions stretch, while the product plan retains free claims and the rehearsed demo centers on an auction.
- Start with `frontend/src/pages/SellPage.tsx` and `frontend/src/components/sell/`. The local seller editor and gallery behavior are detailed below. Coordinate shared navigation, styling, sessions and API changes with their owners.
- At the PR head, [the client](https://github.com/Yeezuzz/terpcop-demo/blob/377f3b41aaaf7d210c07aca2aff7ddd37fcfb5ae/frontend/src/api/client.ts) returns a labeled saved draft in live mode, and the seller enters a price. There are zero live price samples. The photo stays in the browser and the published item has a generic image. Live Gemini, comparable pricing and persistent image uploads still need backend ownership and interfaces.
- [The live publish adapter](https://github.com/Yeezuzz/terpcop-demo/blob/377f3b41aaaf7d210c07aca2aff7ddd37fcfb5ae/frontend/src/api/live.ts) sends authenticated `POST /listings` with title, description, category, condition, a decimal asking price, sale mode, auction deadline when applicable, and pickup spot/window. Catalog links use the bigint listing ID. Bids, finalization and participant pickup use the commerce UUID. The proposed mock contract in `docs/api-contract.md` differs from this implementation.

## Seller editor handoff, December 5

The working tree on `wes/seller-frontend` at `377f3b4` contains the seller update. New listings offer fixed price or auction. Buyers can still browse and claim existing giveaways.

- **Editing and review.** The narrower desktop form sits beside a sticky gallery and listing preview. On phones, the preview sits between editing and the publish action. Manual entry, example drafts, replacement confirmation, editable terms, optional mock drop association, custom pickup and publish recovery continue to use the existing flow.
- **Photos.** Sellers add 1–10 images individually or in batches. The first is the cover. Dragging or moving the selected photo earlier or later changes the saved order. Thumbnails, individual removal and previous/next navigation share selection. Pending files reserve slots before decoding. The client limits JPEG dimensions and encoded size, releases temporary URLs and reports rejected files. A full browser mock store can still reject publication.
- **Facts and categories.** Known damage requires text, including “None” when applicable. The collapsed More details section holds optional Color and Brand. These fields travel in the saved description with years owned, original price and clothing size. Seven native option groups contain 26 subcategories. Both Clothing & Shoes entries require a size and accept letters or numeric shoe sizes. Sellers select the subcategory for legacy apparel examples. Older catalog and seed categories remain readable.
- **Interfaces.** Start with `frontend/src/pages/SellPage.tsx`, `components/sell/`, `components/ListingGallery.tsx`, `pages/ListingPage.tsx`, `types.ts` and `api/{client,mock,live}.ts` under the frontend source tree. Mock publishing stores the ordered JPEG array in `PublishListingInput.photos`. Browse cards use the cover and listing details navigate the gallery. Live publishing sends the selected subcategory via the existing category string. FastAPI receives item facts in the description. Live photos stay in the editor and the saved listing uses the generic image. The mock draft uses the cover filename and live generation loads a saved example.
- **Verification.** Frontend lint and production build passed. Chrome checks covered 1440px desktop and 375px mobile, batch and overlapping additions, the limit, removal and cover promotion, drag and keyboard reordering, navigation, empty/re-add, corrupt files and encoder failure. Mock fixed-price and auction publication passed, including buyer gallery readback, legacy seed display, grouped choices, damage validation and optional facts. Separate Chrome checks intercepted live API responses for both modes, a failed publish followed by retry, placeholder readback, category mapping and pickup timing. Both captured bodies passed the local Python `ListingCreate` model.
- **Integration.** No hosted auth or database write was exercised in this iteration. Jason should confirm the hosted catalog accepts the category strings. Durable ordered photo storage, live analysis and comparable pricing need backend interfaces. Aathy owns shared buyer-display review and Nihal owns the real seller/two-buyer rehearsal. The earlier local rehearsal covered auction bidding, expiry and the shared pickup card.

## Demo and evidence

The [shared Product plan](https://docs.google.com/document/d/1jP1QpyiuxZ0HEEy0qMOZR9Wy0_-17DrxhFrcytAERHw/edit?tab=t.ozj0qks0a6nl) schedules Wednesday, December 9 at 7 p.m. ET, with five minutes for pitch/demo and three for Q&A. The Rubric tab lists technical understanding, technical decisions/tradeoffs, UMD fit and presentation. Official submission details and presenter assignments remain open.

PR #4 reports a fresh local three-session rehearsal at `377f3b4`. A seller published a $10 electronics auction from the saved draft, both buyers found it, one equal bid succeeded, and the other buyer saw the new $11 minimum. After expiry the seller and winner saw one shared pickup. The losing buyer was denied access. The PR reports 22 backend checks plus frontend lint and build. The presenting-laptop timed runs are pending. Browser checkout is outside that rehearsal. The backend supports simulated checkout, fixed buys and free claims.

Use the [presenter checklist](https://github.com/Yeezuzz/terpcop-demo/blob/377f3b41aaaf7d210c07aca2aff7ddd37fcfb5ae/docs/presenter-demo.md) for the reviewed disposable setup. For work in this checkout, follow `AGENTS.md` for hosted database changes and keep credentials server-side. No hosted database check or independent browser rehearsal was performed during this context refresh.

## Coordination

Use the shared Product plan for scope and the owner tabs for handoffs. The latest [Nihal handoff](https://docs.google.com/document/d/1jP1QpyiuxZ0HEEy0qMOZR9Wy0_-17DrxhFrcytAERHw/edit?tab=t.bppko6didmb7) identifies the tested PR. Jason’s tab records the hosted integration diagnosis. Earlier timelines and `PLANS.md` describe proposals that may differ from the running code. The next seller discussion should decide which seller-tab requests belong in the demo, who owns AI/storage/pricing, and which base to use once PR #4 is reviewed.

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
