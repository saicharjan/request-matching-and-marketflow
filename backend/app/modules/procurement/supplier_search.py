import csv
import math
import re
from collections import Counter
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from app.modules.procurement.extractor import ExtractedRequirement


AVAILABILITY = ("available", "limited", "made_to_order", "unknown")


@dataclass(frozen=True)
class Supplier:
    id: str
    name: str
    product: str
    product_name: str
    specs: frozenset[str]
    moq: float
    capacity: float
    availability: str
    unit_price: float
    unit: str
    city: str
    serviceable: frozenset[str]
    lead_time_days: int
    response_probability: float
    quality: float
    reliability: float


def catalog_path() -> Path:
    return Path(__file__).resolve().parents[4] / "data" / "procurement" / "suppliers.csv"


@lru_cache(maxsize=4)
def _load_cached(resolved_path: str, mtime_ns: int) -> tuple[Supplier, ...]:
    rows: list[Supplier] = []
    with Path(resolved_path).open(encoding="utf-8", newline="") as handle:
        for raw in csv.DictReader(handle):
            availability = raw["availability"]
            if availability not in AVAILABILITY:
                raise ValueError(f"{raw['id']} has availability {availability!r}")
            specs = frozenset(part for part in raw["specs"].split(";") if part)
            cities = frozenset(part for part in raw["serviceable"].split(";") if part)
            rows.append(
                Supplier(
                    id=raw["id"],
                    name=raw["name"],
                    product=raw["product"],
                    product_name=raw["product_name"],
                    specs=specs,
                    moq=float(raw["moq"]),
                    capacity=float(raw["capacity"]),
                    availability=availability,
                    unit_price=float(raw["unit_price"]),
                    unit=raw["unit"],
                    city=raw["city"],
                    serviceable=cities,
                    lead_time_days=int(raw["lead_time_days"]),
                    response_probability=float(raw["response_probability"]),
                    quality=float(raw["quality"]),
                    reliability=float(raw["reliability"]),
                )
            )
    return tuple(rows)


def load_suppliers(path: Path | None = None) -> list[Supplier]:
    target = (path or catalog_path()).resolve()
    stat = target.stat()
    return list(_load_cached(str(target), stat.st_mtime_ns))


def _ngrams(text: str) -> Counter[str]:
    clean = re.sub(r"[^a-z0-9\s-]", " ", text.casefold())
    tokens = clean.split()
    counts: Counter[str] = Counter(tokens)
    for tok in tokens:
        if len(tok) >= 3:
            for i in range(len(tok) - 2):
                counts[tok[i : i + 3]] += 1
    return counts


def semantic_relevance(requirement: ExtractedRequirement, supplier: Supplier) -> float:
    """Compute lightweight token + trigram cosine relevance between requirement and supplier profile."""
    req_desc = " ".join(
        filter(
            None,
            [
                requirement.raw_text,
                requirement.product_name,
                " ".join(sorted(requirement.specs)),
            ],
        )
    )
    sup_desc = f"{supplier.product_name} {supplier.product} {' '.join(sorted(supplier.specs))} {supplier.city}"
    a = _ngrams(req_desc)
    b = _ngrams(sup_desc)
    if not a or not b:
        return 1.0 if supplier.product == requirement.product else 0.0
    dot = sum(a[k] * b[k] for k in a.keys() & b.keys())
    norm_a = math.sqrt(sum(v * v for v in a.values()))
    norm_b = math.sqrt(sum(v * v for v in b.values()))
    cosine = dot / (norm_a * norm_b) if norm_a and norm_b else 0.0
    # Eligible suppliers match the canonical product, so floor base relevance at 0.75 + 0.25 * cosine
    base = 0.75 if supplier.product == requirement.product else 0.0
    return round(min(1.0, base + 0.25 * cosine), 4)


def eligible(supplier: Supplier, requirement: ExtractedRequirement) -> bool:
    if requirement.product is None or requirement.city is None:
        return False
    if requirement.quantity is None or requirement.unit is None:
        return False
    if supplier.product != requirement.product:
        return False
    if supplier.availability == "unknown":
        return False
    if not requirement.specs <= supplier.specs:
        return False
    if supplier.unit != requirement.unit:
        return False
    if requirement.quantity < supplier.moq or requirement.quantity > supplier.capacity:
        return False
    return requirement.city in supplier.serviceable


def diagnose_no_match(suppliers: list[Supplier], requirement: ExtractedRequirement) -> str:
    """Explain why zero suppliers passed Process A eligibility filtering."""
    product_matches = [s for s in suppliers if s.product == requirement.product and s.availability != "unknown"]
    if not product_matches:
        return f"No active suppliers found for {requirement.product_name or requirement.product}."
    spec_matches = [s for s in product_matches if requirement.specs <= s.specs]
    if not spec_matches:
        return f"No {requirement.product_name} supplier carries all requested specs ({', '.join(sorted(requirement.specs))})."
    city_matches = [s for s in spec_matches if requirement.city in s.serviceable]
    if not city_matches:
        ncr_hubs = {"Delhi", "Noida", "Gurugram", "Okhla", "Faridabad", "Ghaziabad", "Mayapuri", "Bawana"}
        if requirement.city and requirement.city not in ncr_hubs:
            return (
                f"Outside active region: MarketFlow currently serves Delhi NCR industrial hubs "
                f"(Noida, Okhla, Gurugram, Faridabad, Mayapuri, Bawana, Ghaziabad); no active supplier services {requirement.city}."
            )
        return f"No {requirement.product_name} supplier with matching specs services {requirement.city}."
    unit_matches = [s for s in city_matches if s.unit == requirement.unit]
    if not unit_matches:
        units = ", ".join(sorted({s.unit for s in city_matches}))
        return f"Unit mismatch: suppliers quote in {units}, whereas {requirement.unit} was requested."
    min_moq = min(s.moq for s in unit_matches)
    max_cap = max(s.capacity for s in unit_matches)
    if requirement.quantity is not None and requirement.quantity < min_moq:
        return f"Requested quantity ({requirement.quantity:g} {requirement.unit}) is below minimum MOQ ({min_moq:g} {requirement.unit})."
    if requirement.quantity is not None and requirement.quantity > max_cap:
        return f"Requested quantity ({requirement.quantity:g} {requirement.unit}) exceeds max available supplier capacity ({max_cap:g} {requirement.unit})."
    return "No supplier passed all eligibility constraints."
