"""Publish ordered public product JPEGs with a durable retry and cleanup record."""

import asyncio
import hashlib
import logging
import os
from uuid import UUID

import httpx
from fastapi import HTTPException, Request
from pydantic import ValidationError
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.datastructures import UploadFile
from starlette.formparsers import MultiPartException, MultiPartParser

from catalog_commerce import (
    PHOTO_BUCKET,
    ListingCreate,
    catalog_listing,
    has_photo_batches,
    photo_paths,
    publish,
)
from commerce import fail
from database import get_engine
from gemini_listings import bounded_body, normalize_photo
from retail_comparisons import (
    has_retail_comparisons,
    redeem_comparison,
    save_comparison,
)

logger = logging.getLogger(__name__)
MAX_FILE = 256 * 1024
MAX_BODY = 10 * MAX_FILE + 65536


async def read_gallery(request: Request):
    if (
        not request.headers.get("content-type", "")
        .lower()
        .startswith("multipart/form-data")
    ):
        fail(415, "Send the listing and photos as multipart form data.")
    try:
        async with asyncio.timeout(20):
            form = await MultiPartParser(
                request.headers,
                bounded_body(request, MAX_BODY),
                max_files=10,
                max_fields=2,
                max_part_size=32768,
            ).parse()
            try:
                listing = ListingCreate.model_validate_json(form["listing"])
                draft = UUID(str(form["draft_id"]))
                files = form.getlist("photos")
                if (
                    not files
                    or len(files) > 10
                    or len(form.multi_items()) != len(files) + 2
                ):
                    fail(422, "Choose 1 to 10 photos.")
                images = []
                cover_sha256 = None
                for file in files:
                    if (
                        not isinstance(file, UploadFile)
                        or file.content_type != "image/jpeg"
                    ):
                        fail(415, "Publish prepared JPEG photos only.")
                    data = await file.read(MAX_FILE + 1)
                    if len(data) > MAX_FILE:
                        fail(413, "Each prepared photo must be at most 256 KiB.")
                    if not images:
                        cover_sha256 = hashlib.sha256(data).hexdigest()
                    image = await asyncio.to_thread(
                        normalize_photo, data, file.content_type
                    )
                    if len(image) > 524288:
                        fail(413, "Choose a smaller photo.")
                    images.append(image)
                return listing, draft, images, cover_sha256
            finally:
                await form.close()
    except ValidationError as exc:
        raise HTTPException(
            422,
            exc.errors(include_input=False, include_context=False, include_url=False),
        ) from exc
    except (MultiPartException, KeyError, ValueError, TypeError):
        fail(422, "Check the listing and choose up to 10 readable photos.")
    except TimeoutError:
        fail(408, "Photo upload timed out. Try again.")


def storage_key():
    key = os.getenv("SUPABASE_SECRET_KEY", "").strip()
    url = os.getenv("SUPABASE_URL", "").rstrip("/")
    if not key or key.startswith("replace-") or not url:
        fail(503, "Photo storage is not configured. Your draft is still here.")
    return key, url


def storage():
    key, url = storage_key()
    headers = {"apikey": key}
    if key.startswith("eyJ"):  # Local Supabase CLI service-role JWT.
        headers["Authorization"] = f"Bearer {key}"
    return httpx.AsyncClient(
        base_url=f"{url}/storage/v1/object/",
        headers=headers,
        timeout=8,
    )


async def remove_pending(session, batch=None):
    # Recheck under a lock even on an ambiguous COMMIT error. Never remove a
    # published batch. A failed Storage DELETE leaves the row for the next sweep.
    async with session.begin():
        if not await has_photo_batches(session):
            return
        rows = await session.execute(
            text("""SELECT id, photo_count FROM commerce.photo_batches
                WHERE listing_id IS NULL AND
                (CASE WHEN CAST(:id AS uuid) IS NULL THEN created_at < now() - interval '5 minutes'
                 ELSE id = :id END)
                ORDER BY created_at LIMIT 10 FOR UPDATE SKIP LOCKED"""),
            {"id": batch},
        )
        for key, count in rows:
            async with storage() as client:
                result = await client.request(
                    "DELETE", PHOTO_BUCKET, json={"prefixes": photo_paths(key, count)}
                )
                result.raise_for_status()
            await session.execute(
                text("DELETE FROM commerce.photo_batches WHERE id=:id"), {"id": key}
            )


async def sweep_pending():
    while True:
        try:
            async with AsyncSession(get_engine()) as session:
                await remove_pending(session)
        except (httpx.HTTPError, SQLAlchemyError, OSError, TimeoutError):
            logger.warning("Photo cleanup deferred")
        await asyncio.sleep(300)


async def publish_gallery(session, caller, listing, draft, images, cover_sha256=None):
    storage_key()
    params = {"seller": caller, "draft": draft, "count": len(images)}
    async with session.begin():
        if not await has_photo_batches(session):
            fail(503, "Photo storage setup is incomplete. Your draft is still here.")
        batch = await session.scalar(
            text("""INSERT INTO commerce.photo_batches
            (seller_id, draft_id, photo_count) VALUES (:seller, :draft, :count)
            ON CONFLICT (seller_id, draft_id) DO NOTHING RETURNING id"""),
            params,
        )
        if batch is None:
            existing = await session.scalar(
                text("""SELECT listing_id FROM commerce.photo_batches
                WHERE seller_id=:seller AND draft_id=:draft"""),
                params,
            )
            if existing is None:
                fail(409, "Publication is still processing. Retry in a moment.")
            return await catalog_listing(session, existing)

    try:
        async with asyncio.timeout(60), storage() as client:
            for path, image in zip(
                photo_paths(batch, len(images)), images, strict=True
            ):
                result = await client.post(
                    f"{PHOTO_BUCKET}/{path}",
                    content=image,
                    headers={
                        "Content-Type": "image/jpeg",
                        "Cache-Control": "max-age=31536000",
                    },
                )
                result.raise_for_status()
        async with session.begin():
            row = await publish(session, listing, caller)
            offer = redeem_comparison(listing, row["seller_id"], draft, cover_sha256)
            if offer and await has_retail_comparisons(session):
                await save_comparison(session, row["id"], offer, listing.sale_mode)
            attached = await session.scalar(
                text("""UPDATE commerce.photo_batches
                SET listing_id=:listing WHERE id=:batch AND listing_id IS NULL RETURNING id"""),
                {"listing": row["id"], "batch": batch},
            )
            if not attached:
                fail(409, "Upload expired. Publish again.")
            return await catalog_listing(session, row["id"])
    except Exception as exc:
        # A timed-out upload can finish after a DELETE. Release this draft for
        # immediate retry, but retain its old object paths for the next sweep.
        try:
            async with session.begin():
                await session.execute(
                    text("""UPDATE commerce.photo_batches SET draft_id=NULL
                    WHERE id=:id AND listing_id IS NULL"""),
                    {"id": batch},
                )
            if not isinstance(exc, (TimeoutError, httpx.TransportError)):
                await remove_pending(session, batch)
        except (httpx.HTTPError, SQLAlchemyError, OSError, TimeoutError):
            logger.warning("Photo cleanup deferred")
        raise
