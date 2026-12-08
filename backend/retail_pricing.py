"""Resale adjustments for estimated and verified new retail baselines."""

import json
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

RULES = json.loads(
    (Path(__file__).resolve().parents[1] / "shared/resale-pricing.json").read_text()
)
RETAIL_PERCENT_BY_CONDITION = RULES["conditionPercent"]


def has_damage(wear: str) -> bool:
    return wear.strip().casefold().rstrip(".! ") not in RULES["noDamageDescriptions"]


def resale_percent(condition: str, wear: str) -> int:
    deduction = RULES["damageDeductionPoints"] if has_damage(wear) else 0
    return RETAIL_PERCENT_BY_CONDITION[condition] - deduction


def asking_price(retail_dollars: Decimal, condition: str, wear: str) -> int:
    discounted = retail_dollars * resale_percent(condition, wear) / 100
    return max(1, int(discounted.quantize(Decimal(1), rounding=ROUND_HALF_UP)))
