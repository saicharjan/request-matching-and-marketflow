import difflib
import re
from dataclasses import dataclass

from app.shared.llm import try_llm_extract


# Longer aliases are tried first so specific multi-word phrases win over shorter fragments.
PRODUCTS: list[tuple[str, str, list[str]]] = [
    (
        "pp-granules",
        "PP granules",
        [
            "polypropylene granules",
            "polypropylene granule",
            "polypropylene resin",
            "pp granules",
            "pp granule",
            "pp resin",
            "पीपी ग्रैन्यूल",
            "पीपी दाना",
        ],
    ),
    (
        "hdpe-granules",
        "HDPE granules",
        [
            "high density polyethylene",
            "hdpe granules",
            "hdpe granule",
            "hdpe resin",
            "एचडीपीई ग्रैन्यूल",
        ],
    ),
    (
        "corrugated-boxes",
        "Corrugated boxes",
        [
            "corrugated boxes",
            "corrugated box",
            "cardboard cartons",
            "cardboard boxes",
            "carton boxes",
            "गत्ते के डिब्बे",
        ],
    ),
    (
        "ss304-sheet",
        "SS304 sheet",
        [
            "ss304 sheet",
            "ss 304 sheet",
            "ss304 sheets",
            "ss 304 sheets",
            "stainless steel sheet",
            "stainless steel sheets",
            "स्टेनलेस स्टील शीट",
        ],
    ),
    (
        "aluminum-sheet",
        "Aluminum sheet",
        [
            "aluminum sheet",
            "aluminium sheet",
            "aluminum sheets",
            "aluminium sheets",
            "एल्युमिनियम शीट",
        ],
    ),
    (
        "cotton-fabric",
        "Cotton fabric",
        [
            "cotton fabric",
            "cotton cloth",
            "कपड़ा",
            "सूती कपड़ा",
        ],
    ),
]

CITIES: list[tuple[str, list[str]]] = [
    ("Delhi", ["connaught place", "karol bagh", "new delhi", "delhi ncr", "delhi", "दिल्ली"]),
    ("Noida", ["greater noida", "noida", "नोएडा"]),
    ("Gurugram", ["gurugram", "gurgaon", "manesar", "udyog vihar", "गुरुग्राम", "गुड़गांव"]),
    ("Okhla", ["okhla phase", "okhla", "ओखला"]),
    ("Faridabad", ["faridabad", "फरीदाबाद"]),
    ("Ghaziabad", ["ghaziabad", "गाजियाबाद"]),
    ("Mayapuri", ["mayapuri", "naraina", "मायापुरी"]),
    ("Bawana", ["bawana", "rohini", "narela", "बवाना"]),
    # Out-of-region cities recognized for accurate regional no-match diagnostics
    ("Mumbai", ["mumbai", "bombay", "मुंबई"]),
    ("Pune", ["pune", "poona", "पुणे"]),
    ("Ahmedabad", ["ahmedabad", "अहमदाबाद"]),
    ("Bengaluru", ["bengaluru", "bangalore", "बेंगलुरु"]),
    ("Surat", ["surat", "सूरत"]),
    ("Jaipur", ["jaipur", "जयपुर"]),
]

SPECS: list[tuple[str, list[str]]] = [
    ("food-grade", ["food grade", "food-grade", "foodgrade", "फूड ग्रेड"]),
    ("virgin", ["virgin"]),
    ("injection-grade", ["injection grade", "injection-grade"]),
    ("blow-molding", ["blow molding", "blow-molding", "blow moulding"]),
    ("5-ply", ["5-ply", "5 ply"]),
    ("3-ply", ["3-ply", "3 ply"]),
    ("moisture-resistant", ["moisture resistant", "moisture-resistant", "waterproof"]),
    ("ss304", ["ss304", "ss 304", "304 grade"]),
    ("2mm", ["2 mm", "2mm"]),
    ("1.5mm", ["1.5 mm", "1.5mm"]),
    ("brushed", ["brushed"]),
    ("6061", ["6061"]),
    ("plain-weave", ["plain weave", "plain-weave"]),
    ("twill-weave", ["twill weave", "twill-weave"]),
    ("organic", ["organic"]),
]

UNITS = {
    "metric tonnes": ("kg", 1000.0),
    "metric tonne": ("kg", 1000.0),
    "metric tons": ("kg", 1000.0),
    "metric ton": ("kg", 1000.0),
    "kg": ("kg", 1.0),
    "kgs": ("kg", 1.0),
    "kilogram": ("kg", 1.0),
    "kilograms": ("kg", 1.0),
    "kilo": ("kg", 1.0),
    "kilos": ("kg", 1.0),
    "किलो": ("kg", 1.0),
    "ton": ("kg", 1000.0),
    "tons": ("kg", 1000.0),
    "tonne": ("kg", 1000.0),
    "tonnes": ("kg", 1000.0),
    "mt": ("kg", 1000.0),
    "टन": ("kg", 1000.0),
    "piece": ("piece", 1.0),
    "pieces": ("piece", 1.0),
    "pc": ("piece", 1.0),
    "pcs": ("piece", 1.0),
    "box": ("piece", 1.0),
    "boxes": ("piece", 1.0),
    "पीस": ("piece", 1.0),
    "sheet": ("sheet", 1.0),
    "sheets": ("sheet", 1.0),
    "शीट": ("sheet", 1.0),
    "meter": ("meter", 1.0),
    "meters": ("meter", 1.0),
    "metre": ("meter", 1.0),
    "metres": ("meter", 1.0),
}

_HINGLISH_MARKERS = {"chahiye", "chaahiye", "bhai", "mein", "me", "kitna", "kitni", "bhejo", "chahie", "nahi"}

_QUANTITY = re.compile(
    r"(\d+(?:\.\d+)?)\s*(" + "|".join(sorted(UNITS, key=len, reverse=True)) + r")(?=$|\s|[.,;!?])",
    re.IGNORECASE,
)
_STANDALONE_NUM = re.compile(r"\b(\d+(?:\.\d+)?)\b(?!\s*mm\b)", re.IGNORECASE)
_UNIT_WORD = re.compile(
    r"(?<![a-z0-9])(" + "|".join(sorted(UNITS, key=len, reverse=True)) + r")(?=$|\s|[.,;!?])",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class ExtractedRequirement:
    product: str | None
    product_name: str | None
    specs: frozenset[str]
    quantity: float | None
    unit: str | None
    city: str | None
    language: str
    raw_text: str = ""
    extraction_source: str = "rules"
    cost_usd: float = 0.0

    @property
    def missing(self) -> list[str]:
        gaps: list[str] = []
        if self.product is None:
            gaps.append("product")
        if self.quantity is None or self.unit is None:
            gaps.append("quantity")
        if self.city is None:
            gaps.append("city")
        return gaps


def _is_negated_span(folded: str, start: int, end: int) -> bool:
    before = folded[max(0, start - 16) : start].rstrip()
    after = folded[end : min(len(folded), end + 12)].lstrip()
    if before.endswith(("not", "instead of", "rather than")):
        return True
    if re.match(r"^(?:nahi|naa|nope)\b", after):
        return True
    return False


def _fuzzy_find(folded: str, table: list[tuple[str, list[str]]], cutoff: float = 0.84) -> str | None:
    """Fallback fuzzy matcher over 1- and 2-word windows to tolerate minor buyer typos."""
    words = re.findall(r"[a-z0-9-]+", folded)
    if not words:
        return None

    candidates: list[tuple[str, int, int]] = []
    idx = 0
    for w in words:
        pos = folded.find(w, idx)
        candidates.append((w, pos, pos + len(w)))
        idx = pos + len(w)

    windows: list[tuple[str, int, int]] = list(candidates)
    for i in range(len(candidates) - 1):
        phrase = f"{candidates[i][0]} {candidates[i + 1][0]}"
        windows.append((phrase, candidates[i][1], candidates[i + 1][2]))

    best: tuple[float, int, str] | None = None
    for phrase, start, end in windows:
        if len(phrase) < 4 or _is_negated_span(folded, start, end):
            continue
        for canonical, aliases in table:
            for alias in aliases:
                if not alias.isascii() or len(alias) < 4:
                    continue
                ratio = difflib.SequenceMatcher(None, phrase, alias.casefold()).ratio()
                if ratio >= cutoff:
                    score = (ratio, len(alias))
                    if best is None or (score[0], score[1]) > (best[0], best[1]):
                        best = (ratio, len(alias), canonical)
    return None if best is None else best[2]


def _find(text: str, table: list[tuple[str, list[str]]], allow_fuzzy: bool = True) -> str | None:
    folded = text.casefold()
    matches: list[tuple[int, int, str]] = []
    for canonical, aliases in table:
        for alias in aliases:
            a_folded = alias.casefold()
            start = 0
            while True:
                pos = folded.find(a_folded, start)
                if pos == -1:
                    break
                end = pos + len(a_folded)
                if not _is_negated_span(folded, pos, end):
                    matches.append((len(alias), pos, canonical))
                start = pos + 1

    if matches:
        # Prefer longest alias; on ties or explicit revision keywords prefer latest mention
        has_revision = any(tok in folded for tok in ("nahi", "instead", "change", "make it", "actually", " to "))
        if has_revision:
            matches.sort(key=lambda m: (m[1], m[0]), reverse=True)
        else:
            matches.sort(key=lambda m: (m[0], m[1]), reverse=True)
        return matches[0][2]

    if allow_fuzzy:
        return _fuzzy_find(folded, table)
    return None


def detect_language(text: str) -> str:
    if any("\u0900" <= char <= "\u097f" for char in text):
        return "hi"
    tokens = set(re.findall(r"[a-z]+", text.casefold()))
    if tokens & _HINGLISH_MARKERS:
        return "hinglish"
    return "en"


def product_display_name(product_slug: str | None) -> str | None:
    if product_slug is None:
        return None
    return next((name for slug, name, _aliases in PRODUCTS if slug == product_slug), None)


def extract_requirement(text: str, use_llm: bool = True) -> ExtractedRequirement:
    folded = text.casefold()
    language = detect_language(text)
    product_hit = _find(text, [(slug, aliases) for slug, _name, aliases in PRODUCTS])

    specs_set: set[str] = set()
    for canonical, aliases in SPECS:
        for alias in aliases:
            af = alias.casefold()
            pos = folded.find(af)
            if pos != -1 and not _is_negated_span(folded, pos, pos + len(af)):
                specs_set.add(canonical)
                break
    # Fuzzy spec fallback (e.g. foodgrade -> food-grade)
    if not specs_set:
        fuzzy_spec = _fuzzy_find(folded, SPECS, cutoff=0.88)
        if fuzzy_spec:
            specs_set.add(fuzzy_spec)
    specs = frozenset(specs_set)

    # Infer product when specs appear between product words (e.g. "ss304 2mm sheet")
    if product_hit is None:
        if "ss304" in specs and ("sheet" in folded or "sheets" in folded):
            product_hit = "ss304-sheet"
        elif ("6061" in specs or "aluminum" in folded or "aluminium" in folded) and (
            "sheet" in folded or "sheets" in folded
        ):
            product_hit = "aluminum-sheet"

    quantity: float | None = None
    unit: str | None = None
    qty_matches = [
        m for m in _QUANTITY.finditer(folded) if not _is_negated_span(folded, m.start(), m.end())
    ]
    if qty_matches:
        chosen = qty_matches[-1]
        raw_qty = float(chosen.group(1))
        canonical_unit, multiplier = UNITS[chosen.group(2).casefold()]
        quantity = round(raw_qty * multiplier, 4)
        unit = canonical_unit
    else:
        num_hit = _STANDALONE_NUM.search(folded)
        unit_hit = _UNIT_WORD.search(folded)
        if num_hit and unit_hit:
            raw_qty = float(num_hit.group(1))
            canonical_unit, multiplier = UNITS[unit_hit.group(1).casefold()]
            quantity = round(raw_qty * multiplier, 4)
            unit = canonical_unit

    city = _find(text, CITIES)
    source = "rules"
    cost_usd = 0.0

    # Optional LM Studio / cloud LLM augmentation when configured via env
    if use_llm and (product_hit is None or city is None or quantity is None):
        llm_data, cost_usd = try_llm_extract(text)
        if isinstance(llm_data, dict):
            source = "llm+rules"
            if product_hit is None and isinstance(llm_data.get("product"), str):
                candidate = llm_data["product"]
                if product_display_name(candidate) is not None:
                    product_hit = candidate
            if city is None and isinstance(llm_data.get("city"), str):
                known_cities = {c for c, _ in CITIES}
                if llm_data["city"] in known_cities:
                    city = llm_data["city"]
            if quantity is None and isinstance(llm_data.get("quantity"), (int, float)):
                raw_unit = str(llm_data.get("unit") or "").casefold()
                if raw_unit in UNITS:
                    canon_u, mult = UNITS[raw_unit]
                    quantity = round(float(llm_data["quantity"]) * mult, 4)
                    unit = canon_u
            if isinstance(llm_data.get("specs"), list):
                known_specs = {s for s, _ in SPECS}
                extra = {s for s in llm_data["specs"] if isinstance(s, str) and s in known_specs}
                specs = specs | frozenset(extra)

    return ExtractedRequirement(
        product=product_hit,
        product_name=product_display_name(product_hit),
        specs=specs,
        quantity=quantity,
        unit=unit,
        city=city,
        language=language,
        raw_text=text,
        extraction_source=source,
        cost_usd=cost_usd,
    )
