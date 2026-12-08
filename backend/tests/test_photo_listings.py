"""Photo routes and provider evidence checks without sending photos or using paid API calls."""

import asyncio
import io
import json
import re
from datetime import UTC, date, datetime
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image

import gemini_listings
import listing_prices
from gemini_listings import CATEGORIES, MAX_FORM, ProviderUnavailable
from listing_prices import PriceInput, estimate, verified_samples
from main import app, linked_seller

TODAY = date(2026, 12, 6)
ITEM = PriceInput(
    title="Water bottle",
    category="Household",
    identity="Owala FreeSip, 24 oz",
    condition="good",
    wear="Scuffs on the base",
    brand="Owala",
)


@pytest.fixture
def client():
    app.dependency_overrides[linked_seller] = lambda: 7
    try:
        with TestClient(app) as client:
            yield client
    finally:
        del app.dependency_overrides[linked_seller]


def image_bytes(size=(64, 64)):
    image = io.BytesIO()
    Image.new("RGB", size, "blue").save(image, "JPEG")
    return image.getvalue()


def model_output(text, annotations=None):
    return {
        "type": "model_output",
        "content": [{"type": "text", "text": text, "annotations": annotations or []}],
    }


def grounded(rows):
    lines, citations, reads = [], [], []
    offset = 0
    for line, url, supported, retrieved in rows:
        lines.append(line)
        if supported:
            citations.append(
                {
                    "type": "url_citation",
                    "url": url,
                    "start_index": offset,
                    "end_index": offset + len(line),
                }
            )
        reads.append({"url": url, "status": "success" if retrieved else "error"})
        offset += len(line) + 1
    widget = (
        '<a href="https://www.google.com/search?q=water+bottle">water bottle prices</a>'
    )
    return {
        "steps": [
            {
                "type": "google_search_result",
                "result": [{"search_suggestions": widget}],
            },
            {"type": "url_context_result", "result": reads},
            model_output("\n".join(lines), citations),
        ]
    }


def offer(
    number,
    *,
    kind="new retail",
    condition="new",
    amount="15.00",
    day="2026-12-06",
    identity="Owala FreeSip 24 oz bottle",
    supported=True,
    retrieved=True,
    url=None,
):
    return (
        f"{kind} | {condition} | {day} | USD {amount} | {identity} | listing-{number}",
        url or f"https://shop.example/item/{number}",
        supported,
        retrieved,
    )


def test_taxonomy_matches_sell_page():
    types = Path(__file__).parents[2] / "frontend/src/types.ts"
    groups = (
        types.read_text(encoding="utf-8")
        .split("export const CATEGORY_GROUPS = {", 1)[1]
        .split("} as const", 1)[0]
    )
    arrays = " ".join(re.findall(r"\[([^]]+)\]", groups))
    categories = [
        match[2] or match[3]
        for match in re.finditer(r"""('([^']*)'|"([^"]*)")""", arrays)
    ]
    assert tuple(categories) == CATEGORIES


def test_draft_requires_signed_in_profile():
    response = TestClient(app).post(
        "/drafts", files={"photo": ("item.jpg", image_bytes(), "image/jpeg")}
    )
    assert response.status_code == 401


@pytest.mark.parametrize(
    ("content", "media", "status"),
    [
        (b"unreadable", "image/jpeg", 422),
        (image_bytes(), "image/png", 415),
        (image_bytes((16, 40)), "image/jpeg", 422),
        (b"x" * (MAX_FORM + 1), "image/jpeg", 413),
    ],
    ids=["unreadable", "type mismatch", "dimensions", "body size"],
)
def test_invalid_images_stop_before_gemini(client, monkeypatch, content, media, status):
    async def unexpected(*_args, **_kwargs):
        pytest.fail("Gemini must not see an invalid upload")

    monkeypatch.setattr(gemini_listings, "interact", unexpected)
    assert (
        client.post("/drafts", files={"photo": ("item", content, media)}).status_code
        == status
    )


@pytest.mark.parametrize("retail", [40, None])
@pytest.mark.parametrize(
    ("wear", "observed", "assessed", "damage", "expected"),
    [
        ("None", "", "new", "None", 36),
        ("None", "Dent near the base.", "good", "Dent near the base.", 20),
        (
            "Lid leaks.",
            "Dent near the base.",
            "fair",
            "Lid leaks. Dent near the base.",
            12,
        ),
    ],
)
def test_structured_cover_draft_keeps_seller_facts(
    client, monkeypatch, retail, wear, observed, assessed, damage, expected
):
    async def interact(kind, payload, *, timeout):
        assert kind == "draft" and timeout == 24 and "tools" not in payload
        assert payload["response_format"]["schema"]["properties"]["category"][
            "enum"
        ] == list(CATEGORIES)
        facts = json.loads(payload["input"][0]["text"])
        assert facts["wear"] == wear and facts["condition"] == "new"
        assert "originalPrice" not in facts
        assert payload["input"][1]["mime_type"] == "image/jpeg"
        return {
            "steps": [
                model_output(
                    json.dumps(
                        {
                            "readable": True,
                            "title": "Owala FreeSip water bottle",
                            "description": "Insulated 24 oz bottle with lid.",
                            "category": "Household",
                            "size": "",
                            "brand": "Owala",
                            "color": "Blue",
                            "additionalDamage": observed,
                            "condition": assessed,
                            "estimatedRetailUsd": retail,
                            "pricingIdentity": "Owala FreeSip, 24 oz",
                        }
                    )
                )
            ]
        }

    monkeypatch.setattr(gemini_listings, "interact", interact)
    result = client.post(
        "/drafts",
        files={"photo": ("cover.jpg", image_bytes(), "image/jpeg")},
        data={
            "facts": json.dumps(
                {
                    "condition": "new",
                    "wear": wear,
                    "originalPrice": "999",
                }
            )
        },
    )
    assert result.status_code == 200
    assert result.headers["cache-control"] == "no-store"
    assert result.json()["source"] == "live"
    draft = result.json()
    assert draft["damage"] == damage and draft["condition"] == assessed
    assert "questions" not in draft and "visibleWear" not in draft
    if retail is None:
        assert draft["priceEstimate"] is None
    else:
        assert draft["priceEstimate"]["retailUsd"] == retail
        assert draft["priceEstimate"]["askingByCondition"][assessed] == expected
        item = ITEM.model_copy(update={"condition": assessed, "wear": damage})
        quote = estimate([{"cents": retail * 100}], item, TODAY, [])
        assert quote["retailUsd"] == retail and quote["amount"] == expected


def test_provider_failure_keeps_endpoints_explicit(client, monkeypatch):
    async def unavailable(*_args, **_kwargs):
        raise ProviderUnavailable

    monkeypatch.setattr(gemini_listings, "interact", unavailable)
    monkeypatch.setattr(listing_prices, "interact", unavailable)
    draft = client.post(
        "/drafts", files={"photo": ("cover.jpg", image_bytes(), "image/jpeg")}
    )
    price = client.post("/price-suggestions", json=ITEM.model_dump())
    assert draft.status_code == price.status_code == 503
    assert "enter the details yourself" in draft.json()["detail"]["message"]
    assert "Retail lookup unavailable" in price.json()["detail"]["message"]


def test_estimate_uses_only_current_verified_retail_offers():
    result = grounded(
        [
            offer(1, amount="17.00"),
            offer(2, amount="22.99"),
            offer(3, amount="89.00", identity="Owala FreeSip 124 oz bottle"),
            offer(4, amount="30.00", supported=False),
            offer(5, amount="32.99", retrieved=False),
            offer(
                6,
                amount="99.00",
                url="https://shop.example/item/1?utm_source=duplicate",
            ),
            offer(7, amount="2.00", day="2026-08-01"),
            offer(8, amount="24.00", condition="like new"),
            offer(9, amount="26.00", identity="Owala FreeSip 24 oz bottle bundle"),
            offer(10, amount="20.00", url="https://shop.example/search?q=owala"),
            offer(11, kind="used asking", condition="good"),
            offer(12, kind="used sold", condition="good"),
        ]
    )
    samples = verified_samples(result, ITEM, TODAY)
    assert [row["cents"] for row in samples] == [1700, 2299]
    quote = estimate(samples, ITEM, TODAY, listing_prices.search_suggestions(result))
    assert (quote["amount"], quote["sampleCount"], quote["basis"]) == (
        10,
        2,
        "new retail",
    )
    assert (quote["lowCents"], quote["highCents"]) == (1700, 2299)
    assert len(quote["searchSuggestions"]) == 1


@pytest.mark.parametrize(
    ("condition", "expected"),
    [("new", 36), ("like new", 30), ("good", 24), ("fair", 16)],
)
def test_price_route_uses_a_single_retail_source(
    client, monkeypatch, condition, expected
):
    async def interact(kind, payload, *, timeout):
        assert kind == "pricing"
        assert payload["tools"] == [{"type": "google_search"}, {"type": "url_context"}]
        return grounded(
            [offer(1, amount="40.00", day=datetime.now(UTC).date().isoformat())]
        )

    monkeypatch.setattr(listing_prices, "interact", interact)
    response = client.post(
        "/price-suggestions",
        json={**ITEM.model_dump(), "condition": condition, "wear": ""},
    )
    assert response.status_code == 200
    quote = response.json()
    assert quote["amount"] == expected and quote["basis"] == "new retail"
    assert quote["sampleCount"] == 1 and quote["sources"][0]["cents"] == 4000
    assert (
        "$40.00" in quote["wearExplanation"] and condition in quote["wearExplanation"]
    )


def test_missing_retail_and_incomplete_identity_leave_price_blank(monkeypatch):
    result = grounded(
        [offer(1, kind="used sold", condition="good"), offer(2, supported=False)]
    )
    quote = estimate(verified_samples(result, ITEM, TODAY), ITEM, TODAY, [])
    assert quote["amount"] is None and quote["sampleCount"] == 0
    assert "retail" in quote["limitation"]

    async def unexpected(*_args, **_kwargs):
        pytest.fail("Unidentified items must not trigger a paid search")

    monkeypatch.setattr(listing_prices, "interact", unexpected)
    no_identity = asyncio.run(
        listing_prices.price_listing(ITEM.model_copy(update={"identity": ""}))
    )
    assert no_identity["amount"] is None and "exact model" in no_identity["limitation"]


def test_link_without_full_price_claim_does_not_count():
    result = grounded([offer(1)])
    annotation = result["steps"][-1]["content"][0]["annotations"][0]
    annotation["end_index"] = 10
    assert verified_samples(result, ITEM, TODAY) == []


def test_stateless_interactions_use_server_key_header(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-provider-key")
    monkeypatch.setenv("GEMINI_MODEL", "gemini-3.8-flash")

    async def send(request):
        assert request.url.path == "/v1beta/interactions"
        assert not request.url.query
        assert request.headers["x-goog-api-key"] == "test-provider-key"
        assert request.headers["api-revision"] == "2026-05-20"
        assert json.loads(request.content) == {
            "model": "gemini-3.8-flash",
            "store": False,
            "input": "fixture",
        }
        return httpx.Response(200, json={"status": "completed", "steps": []})

    real_client = httpx.AsyncClient
    transport = httpx.MockTransport(send)
    monkeypatch.setattr(
        httpx, "AsyncClient", lambda **kw: real_client(transport=transport, **kw)
    )
    assert asyncio.run(
        gemini_listings.interact("draft", {"input": "fixture"}, timeout=1)
    ) == {
        "status": "completed",
        "steps": [],
    }
