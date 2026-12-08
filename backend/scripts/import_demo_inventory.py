"""Preflight and publish the TerpCop hackathon catalog through FastAPI."""

import argparse
import io
import json
import sys
import time
from collections import Counter
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import NAMESPACE_URL, UUID, uuid5

import httpx
import psycopg
from dotenv import dotenv_values
from PIL import Image
from sqlalchemy.engine import make_url

BACKEND = Path(__file__).resolve().parents[1]
DATA = Path(__file__).with_name("demo_inventory")
NOTICE = (
    "TerpCop hackathon demo listing. You can try the transaction flow, but no real "
    "sale, payment, or meetup will take place."
)


@dataclass(frozen=True)
class Sample:
    slug: str
    title: str
    category: str
    condition: str
    price: int
    mode: str
    description: str
    photos: list[str]

    @property
    def draft_id(self) -> UUID:
        return uuid5(
            NAMESPACE_URL, f"https://terpcop.example/hackathon-inventory/v1/{self.slug}"
        )

    def fields(self, now: datetime) -> dict:
        listing = {
            "title": self.title,
            "description": f"{NOTICE}\n\n{self.description}",
            "category": self.category,
            "condition": self.condition,
            "asking_price": f"{self.price}.00",
            "sale_mode": self.mode,
            "classification": "giveaway" if self.mode == "claim" else "paid",
            "pickup_location": "Demo only. No campus meetup will take place.",
            "pickup_start": (now + timedelta(days=4)).isoformat(),
            "pickup_end": (now + timedelta(days=4, hours=1)).isoformat(),
        }
        if self.mode == "auction":
            listing["auction_deadline"] = (now + timedelta(days=3)).isoformat()
        return listing


def need(ok: bool, message: str) -> None:
    if not ok:
        raise SystemExit(message)


def dataset() -> list[Sample]:
    # Read the vocabulary from the actual seller taxonomy used by the backend.
    sys.path.insert(0, str(BACKEND))
    from catalog_commerce import ListingCreate
    from gemini_listings import CATEGORIES

    items = [
        Sample(*row)
        for row in json.loads((DATA / "catalog.json").read_text(encoding="utf-8"))
    ]
    need(len({x.slug for x in items}) == len(items), "Repeated sample slug.")
    need(len({x.title for x in items}) == len(items), "Repeated sample title.")
    for item in items:
        need(item.category in CATEGORIES, f"{item.slug}: invalid seller category.")
        ListingCreate.model_validate(item.fields(datetime.now(UTC)))
        need(1 <= len(item.photos) <= 2, f"{item.slug}: expected one or two JPEGs.")
        for name in item.photos:
            need(Path(name).name == name, f"{item.slug}: unrecognized photo path.")
            file = DATA / "photos" / name
            need(
                file.stat().st_size <= 256 * 1024,
                f"{item.slug}: upload exceeds photo limit.",
            )
            with Image.open(file) as photo:
                need(
                    photo.format == "JPEG" and min(photo.size) >= 32,
                    f"{item.slug}: invalid JPEG.",
                )
                photo.verify()
    return items


def env_value(env, name):
    value = (env.get(name) or "").strip()
    need(
        bool(value) and not value.startswith("replace-"), f"Set {name} in backend/.env."
    )
    return value


def checked(response: httpx.Response, step: str) -> httpx.Response:
    need(response.is_success, f"{step} failed with HTTP {response.status_code}.")
    return response


def preflight(client, env, project, api, items):
    url = env_value(env, "SUPABASE_URL").rstrip("/")
    need(
        url == f"https://{project}.supabase.co",
        "Supabase URL does not match --project-ref.",
    )
    db = make_url(env_value(env, "DATABASE_URL")).set(drivername="postgresql")
    need(
        db.username == f"marketplace_api.{project}",
        "Use the restricted pooler login for this project.",
    )
    key = env_value(env, "SUPABASE_SECRET_KEY")
    storage_headers = {"apikey": key}
    if key.startswith("eyJ"):
        storage_headers["Authorization"] = f"Bearer {key}"
    bucket = checked(
        client.get(f"{url}/storage/v1/bucket/listing-photos", headers=storage_headers),
        "Storage bucket lookup",
    ).json()
    need(
        bucket.get("public") is True
        and bucket.get("file_size_limit") == 524288
        and bucket.get("allowed_mime_types") == ["image/jpeg"],
        "listing-photos settings do not match the hosted guide.",
    )

    login = checked(
        client.post(
            f"{url}/auth/v1/token",
            params={"grant_type": "password"},
            headers={"apikey": env_value(env, "SUPABASE_PUBLISHABLE_KEY")},
            json={
                "email": env_value(env, "TERPCOP_DEMO_SELLER_EMAIL"),
                "password": env_value(env, "TERPCOP_DEMO_SELLER_PASSWORD"),
            },
        ),
        "Approved demo seller sign-in",
    ).json()
    seller = UUID(login["user"]["id"])
    headers = {"Authorization": f"Bearer {login['access_token']}"}
    me = checked(
        client.get(f"{api}/me", headers=headers), "Linked seller profile"
    ).json()
    checked(client.get(f"{api}/db/ping"), "Catalog DB ping")
    routes = checked(client.get(f"{api}/openapi.json"), "FastAPI route check").json()[
        "paths"
    ]
    need(
        "/listings/with-photos" in routes,
        "The local backend does not expose photo publishing.",
    )
    with psycopg.connect(
        db.render_as_string(hide_password=False), connect_timeout=8
    ) as conn:
        conn.execute("SET TRANSACTION READ ONLY")
        conn.execute(
            "SELECT set_config('request.jwt.claims', %s, true)",
            (json.dumps({"sub": str(seller)}),),
        )
        profile = conn.execute(
            'SELECT id FROM public."Users" WHERE auth_user_id=%s', (seller,)
        ).fetchone()
        need(
            profile is not None and str(profile[0]) == str(me["id"]),
            "The local API does not match the hosted seller profile.",
        )
        need(
            conn.execute(
                "SELECT to_regclass('commerce.photo_batches') is not null"
            ).fetchone()[0],
            "Photo migration is missing.",
        )
        known = conn.execute(
            'SELECT id, title FROM public."Listings" ORDER BY id LIMIT 1'
        ).fetchone()
        need(known is not None, "Expected the existing hosted catalog.")
        control = checked(
            client.get(f"{api}/listings/{known[0]}"), "Hosted catalog identity check"
        ).json()
        need(
            control["title"] == known[1],
            "The local API does not match the hosted catalog.",
        )
        found = conn.execute(
            "SELECT draft_id, seller_id, listing_id FROM commerce.photo_batches WHERE draft_id = ANY(%s)",
            ([x.draft_id for x in items],),
        ).fetchall()
    for _, owner, _ in found:
        need(
            owner == seller,
            "This inventory was already started under a different seller.",
        )
    return (
        url,
        seller,
        me["id"],
        headers,
        {draft: listing for draft, _, listing in found},
    )


def verify_listing(client, api, supabase, profile, sample, listing_id, photo_urls=None):
    listing = checked(
        client.get(f"{api}/listings/{listing_id}"), f"{sample.slug} detail"
    ).json()
    photos = listing.get("photos", [])
    need(
        str(listing["seller_id"]) == str(profile)
        and listing["title"] == sample.title
        and (listing.get("description") or "").startswith(NOTICE)
        and listing["category"] == sample.category
        and listing["condition"] == sample.condition
        and listing["sale_mode"] == sample.mode
        and len(photos) == len(sample.photos)
        and (photo_urls is None or photo_urls == photos),
        f"{sample.slug}: detail does not match the published sample.",
    )
    for index, url in enumerate(photos):
        need(
            url.startswith(f"{supabase}/storage/v1/object/public/listing-photos/")
            and url.endswith(f"/{index}.jpg"),
            f"{sample.slug}: unexpected photo URL or order.",
        )
        image = checked(client.get(url), f"{sample.slug} photo {index + 1}")
        with Image.open(io.BytesIO(image.content)) as photo:
            need(photo.format == "JPEG", f"{sample.slug}: expected a saved JPEG.")
            photo.load()
    return listing


def save_manifest(path: Path, contents: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(contents, indent=2) + "\n", encoding="utf-8")
    tmp.replace(path)


def publish(client, api, headers, sample):
    files = [
        ("photos", (name, (DATA / "photos" / name).read_bytes(), "image/jpeg"))
        for name in sample.photos
    ]
    return checked(
        client.post(
            f"{api}/listings/with-photos",
            headers=headers,
            files=files,
            data={
                "draft_id": str(sample.draft_id),
                "listing": json.dumps(sample.fields(datetime.now(UTC))),
            },
        ),
        f"{sample.slug} photo publication",
    ).json()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--project-ref", help="Explicitly confirm the hosted target project."
    )
    parser.add_argument(
        "--api",
        default="http://127.0.0.1:5173/api",
        choices=[
            "http://127.0.0.1:5173/api",
            "http://127.0.0.1:5174/api",
            "http://127.0.0.1:8000",
            "http://127.0.0.1:8001",
        ],
    )
    parser.add_argument(
        "--manifest",
        type=Path,
        default=BACKEND.parent / ".tools" / "hackathon-inventory.json",
    )
    parser.add_argument(
        "--publish",
        action="store_true",
        help="Allow writes through the approved seller endpoint.",
    )
    parser.add_argument(
        "--limit",
        type=int,
        help="Only process the first N samples. Use 1 for the canary.",
    )
    parser.add_argument(
        "--verify-replay",
        action="store_true",
        help="Replay recorded drafts to check the endpoint returns their original IDs.",
    )
    args = parser.parse_args()
    items = dataset()
    counts = Counter(item.mode for item in items)
    print(
        f"Prepared {len(items)} listings across {len({item.category for item in items})} categories: {dict(counts)}.",
        flush=True,
    )
    if not args.project_ref:
        need(
            not args.publish and not args.verify_replay,
            "Publishing requires --project-ref.",
        )
        return
    need(not args.verify_replay or args.publish, "Replay requires --publish.")
    need(args.limit is None or 1 <= args.limit <= len(items), "Invalid --limit.")
    with httpx.Client(timeout=90) as client:
        supabase, seller, profile, headers, existing = preflight(
            client, dotenv_values(BACKEND / ".env"), args.project_ref, args.api, items
        )
        print(
            f"Hosted preflight passed. Sample batches found: {len(existing)}.",
            flush=True,
        )
        if not args.publish:
            return
        expected = {"project": args.project_ref, "seller": str(seller), "version": 1}
        manifest = (
            json.loads(args.manifest.read_text(encoding="utf-8"))
            if args.manifest.exists()
            else {**expected, "listings": {}}
        )
        need(
            all(manifest.get(k) == v for k, v in expected.items()),
            "Manifest target does not match this project and seller.",
        )
        new = 0
        replayed = 0
        for index, sample in enumerate(items[: args.limit], 1):
            listing_id = existing.get(sample.draft_id)
            recorded = manifest["listings"].get(sample.slug)
            need(
                not recorded or recorded["listing_id"] == listing_id,
                f"{sample.slug}: recorded listing no longer matches the DB.",
            )
            need(
                sample.draft_id not in existing or listing_id is not None,
                f"{sample.slug}: prior upload is still pending.",
            )
            photo_urls = None
            if listing_id is None or args.verify_replay:
                result = publish(client, args.api, headers, sample)
                photo_urls = result["photos"]
                if listing_id is None:
                    listing_id = result["id"]
                    new += 1
                else:
                    need(
                        str(result["id"]) == str(listing_id),
                        f"{sample.slug}: retry returned another listing.",
                    )
                    replayed += 1
            listed = verify_listing(
                client, args.api, supabase, profile, sample, listing_id, photo_urls
            )
            manifest["listings"][sample.slug] = {
                "listing_id": listing_id,
                "commerce_listing_id": listed["commerce_listing_id"],
                "draft_id": str(sample.draft_id),
            }
            save_manifest(args.manifest, manifest)
            print(
                f"{index:02} {sample.slug} -> #{listing_id} ({len(listed['photos'])} photos)",
                flush=True,
            )
            if index % 5 == 0:
                time.sleep(1)
        print(
            f"New listings: {new}. Stable endpoint replays: {replayed}. Manifest rows: {len(manifest['listings'])}."
        )


if __name__ == "__main__":
    try:
        main()
    except (httpx.HTTPError, psycopg.Error, OSError, ValueError) as exc:
        raise SystemExit(
            f"Inventory stopped safely ({type(exc).__name__}). Inspect the local setup before retrying."
        ) from None
