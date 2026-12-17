from dataclasses import dataclass

from app.modules.procurement.extractor import ExtractedRequirement
from app.modules.procurement.supplier_search import Supplier, eligible, semantic_relevance


DEFAULT_WEIGHTS = {
    "product": 0.15,
    "availability": 0.25,
    "price": 0.15,
    "delivery": 0.15,
    "response": 0.08,
    "quality": 0.10,
    "reliability": 0.12,
}

AVAILABILITY_SCORE = {
    "available": 1.0,
    "limited": 0.4,
    "made_to_order": 0.65,
}


@dataclass(frozen=True)
class RankedSupplier:
    supplier: Supplier
    score: float
    price_competitiveness: float
    reasons: tuple[str, ...]
    score_breakdown: dict[str, float]


def normalize_weights(overrides: dict[str, float] | None) -> dict[str, float]:
    weights = dict(DEFAULT_WEIGHTS)
    for key, value in (overrides or {}).items():
        if key not in DEFAULT_WEIGHTS:
            raise ValueError(f"Unknown weight {key}")
        if value < 0:
            raise ValueError(f"Weight {key} cannot be negative")
        weights[key] = value
    total = sum(weights.values())
    if total <= 0:
        raise ValueError("At least one weight must be positive")
    return {key: value / total for key, value in weights.items()}


def _delivery_score(supplier: Supplier, city: str) -> float:
    base = 1.0 if supplier.city == city else 0.55
    lead = max(0.4, 1 - supplier.lead_time_days / 30)
    return base * lead


def _reasons(supplier: Supplier, city: str, price_comp: float) -> tuple[str, ...]:
    notes: list[str] = []
    if supplier.availability == "available":
        notes.append("Confirmed availability")
    elif supplier.availability == "limited":
        notes.append("Limited stock")
    else:
        notes.append("Made to order")
    if supplier.city == city:
        notes.append(f"Based in {city}")
    else:
        notes.append(f"Serves {city} from {supplier.city}")
    if price_comp >= 0.75:
        notes.append("Competitive unit pricing")
    if supplier.reliability >= 0.8:
        notes.append("Strong fulfilment history")
    elif supplier.reliability < 0.5:
        notes.append("Weak fulfilment history")
    if supplier.response_probability >= 0.8:
        notes.append("High estimated enquiry response")
    elif supplier.response_probability < 0.6:
        notes.append("Slower estimated enquiry response")
    return tuple(notes)


def rank_suppliers(
    suppliers: list[Supplier],
    requirement: ExtractedRequirement,
    weights: dict[str, float] | None = None,
    limit: int = 5,
) -> list[RankedSupplier]:
    chosen = normalize_weights(weights)
    shortlist = [supplier for supplier in suppliers if eligible(supplier, requirement)]
    if not shortlist or requirement.city is None:
        return []
    prices = [supplier.unit_price for supplier in shortlist]
    low, high = min(prices), max(prices)

    def price_score(price: float) -> float:
        if high == low:
            return 1.0
        return (high - price) / (high - low)

    ranked: list[RankedSupplier] = []
    for supplier in shortlist:
        p_comp = price_score(supplier.unit_price)
        parts = {
            "product": semantic_relevance(requirement, supplier),
            "availability": AVAILABILITY_SCORE[supplier.availability],
            "price": p_comp,
            "delivery": _delivery_score(supplier, requirement.city),
            "response": supplier.response_probability,
            "quality": supplier.quality,
            "reliability": supplier.reliability,
        }
        score = sum(chosen[key] * parts[key] for key in chosen)
        breakdown = {key: round(chosen[key] * parts[key], 4) for key in chosen}
        ranked.append(
            RankedSupplier(
                supplier=supplier,
                score=round(score, 4),
                price_competitiveness=round(p_comp, 4),
                reasons=_reasons(supplier, requirement.city, p_comp),
                score_breakdown=breakdown,
            )
        )
    ranked.sort(key=lambda item: (-item.score, item.supplier.unit_price, item.supplier.id))
    return ranked[:limit]
