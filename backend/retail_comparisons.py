"""Carry one provider-verified offer from a linked seller's draft to publication."""

import base64
import hashlib
import hmac
import json
import os
from datetime import UTC, date, datetime, timedelta
from urllib.parse import urlsplit

from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import text

from database import table_exists
from listing_prices import https_url, identity_match


class VerifiedOffer(BaseModel):
    amount_cents: int = Field(gt=0, le=99_999_999)
    source_label: str = Field(min_length=1, max_length=253)
    source_url: str = Field(max_length=2000)
    checked_on: date


class SignedOffer(BaseModel):
    binding: str
    expires: datetime
    offer: VerifiedOffer


def signing_key():
    storage_key = os.getenv("SUPABASE_SECRET_KEY", "").strip()
    if storage_key and not storage_key.startswith("replace-"):
        return hmac.digest(
            storage_key.encode(), b"terpcop/retail-comparison/v1", "sha256"
        )
    return None


def item_binding(seller, draft_id, cover_sha256, title, category, description):
    item = [
        seller,
        str(draft_id),
        cover_sha256,
        title.strip(),
        category.strip().casefold(),
        (description or "").strip(),
    ]
    return hashlib.sha256(json.dumps(item, ensure_ascii=False).encode()).hexdigest()


def issue_comparison(item, seller, sources):
    draft = item.draft
    key = signing_key()
    if not key or not draft or not sources or not item.identity:
        return None
    if not identity_match(
        [item.identity, item.brand, item.size, item.color],
        f"{item.title} {draft.description}",
    ):
        return None
    source = min(sources, key=lambda row: row["cents"])
    offer = VerifiedOffer(
        amount_cents=source["cents"],
        source_label=urlsplit(source["url"]).hostname,
        source_url=source["url"],
        checked_on=source["date"],
    )
    payload = SignedOffer(
        binding=item_binding(
            seller,
            draft.draft_id,
            draft.cover_sha256,
            item.title,
            item.category,
            draft.description,
        ),
        expires=datetime.now(UTC) + timedelta(days=1),
        offer=offer,
    )
    encoded = base64.urlsafe_b64encode(payload.model_dump_json().encode())
    signature = hmac.digest(key, encoded, "sha256").hex()
    return {"offer": offer, "token": encoded.decode() + "." + signature}


def redeem_comparison(listing, seller, draft_id, cover_sha256):
    key = signing_key()
    token = listing.retail_comparison_token
    if (
        listing.sale_mode not in {"fixed", "auction"}
        or not token
        or not key
        or not cover_sha256
    ):
        return None
    try:
        encoded, signature = token.encode().split(b".", 1)
        expected = hmac.digest(key, encoded, "sha256").hex().encode()
        if not hmac.compare_digest(signature, expected):
            return None
        payload = SignedOffer.model_validate_json(base64.urlsafe_b64decode(encoded))
    except (ValueError, ValidationError):
        return None
    if (
        payload.expires <= datetime.now(UTC)
        or payload.binding
        != item_binding(
            seller,
            draft_id,
            cover_sha256,
            listing.title,
            listing.category,
            listing.description,
        )
        or payload.offer.amount_cents <= listing.asking_price * 100
        or not https_url(payload.offer.source_url)
    ):
        return None
    return payload.offer


async def has_retail_comparisons(session):
    if "has_retail_comparisons" not in session.info:
        session.info["has_retail_comparisons"] = await table_exists(
            session, "commerce.retail_comparisons"
        )
    return session.info["has_retail_comparisons"]


async def save_comparison(session, catalog_id, offer, sale_mode):
    if sale_mode == "auction" and not await session.scalar(
        text("""SELECT EXISTS (SELECT 1 FROM pg_policies
            WHERE schemaname='commerce' AND tablename='retail_comparisons'
              AND policyname='retail_comparison_publish_auction')""")
    ):
        return  # Publishing still works midway through a rolling migration.
    await session.execute(
        text("""INSERT INTO commerce.retail_comparisons
            (listing_id, amount_cents, source_label, source_url, checked_on, published_item)
            SELECT commerce_listing_id, :amount_cents, :source_label, :source_url, :checked_on,
                   jsonb_build_array(title, category, description)
            FROM public."Listings" WHERE id=:catalog_id"""),
        {"catalog_id": catalog_id, **offer.model_dump()},
    )
