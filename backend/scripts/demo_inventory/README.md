# TerpCop hackathon inventory

This catalog contains 50 fictional items and 54 original AI-generated JPEG illustrations. Each photograph was created for TerpCop and matched to its sample title. The four two-photo examples are the sage mushroom lamp, mini fridge, navy hoodie, and compact camera. The complete source gallery is about 1.5 MB.

The exact description prefix labels each public sample as rehearsal data. The Demo badge derives from that prefix. The samples use the regular purchase, bid, and claim APIs. They represent no real sale, payment, pickup, or physical inventory.

## Import

Run from the repository root with FastAPI and Vite connected to the authorized TerpCop DB instance. Store the approved seller sign-in in the ignored `backend/.env` as `TERPCOP_DEMO_SELLER_EMAIL` and `TERPCOP_DEMO_SELLER_PASSWORD`. The existing hosted configuration supplies `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, and the restricted `DATABASE_URL`. Keep all credentials out of the manifest and version control.

```powershell
backend/.venv/Scripts/python.exe backend/scripts/import_demo_inventory.py
backend/.venv/Scripts/python.exe backend/scripts/import_demo_inventory.py --project-ref <TERPCOP_PROJECT_REF>
backend/.venv/Scripts/python.exe backend/scripts/import_demo_inventory.py --project-ref <TERPCOP_PROJECT_REF> --publish --limit 1
backend/.venv/Scripts/python.exe backend/scripts/import_demo_inventory.py --project-ref <TERPCOP_PROJECT_REF> --publish
```

The first command checks the inventory and JPEG files without network access. The second checks project and seller identity, catalog and Storage configuration, and prior imports through read-only queries. The third writes and verifies one canary via authenticated photo publishing. Review the returned listing in browse and detail before running the fourth command.

The importer sends one publish at a time and pauses after every five listings. On interruption, run the same command and the same seller again. It uses the same UUID for each draft and records the catalog ID in the ignored `.tools/hackathon-inventory.json` as it verifies each listing. It checks prior draft IDs in the database before creating anything. Add `--verify-replay --limit 1` to replay the canary at the endpoint and verify it returns the original listing ID. Keep the original slugs and UUID namespace stable. Recovering or renewing an auction that has already expired is separate from an inventory import.

For the transaction rehearsal, use the designated rolling cart (fixed), graphing calculator (auction), and white planter (free claim). An authenticated buyer changes their availability by completing a transaction. A guest can verify only that the listing and correct sign-in gate render.
