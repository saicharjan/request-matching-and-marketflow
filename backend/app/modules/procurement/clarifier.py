from app.modules.procurement.extractor import ExtractedRequirement, extract_requirement, product_display_name
from app.shared.store import BuyerSessionState


QUESTIONS = {
    "en": {
        "product": "Which product do you need (e.g., PP granules, corrugated boxes, SS304 sheet, cotton fabric)?",
        "quantity": "What quantity do you need, and in which unit (e.g., 500 kg, 1000 pieces, 20 sheets)?",
        "city": "Which Delhi NCR hub needs delivery (e.g., Noida, Okhla, Gurugram, Faridabad, Mayapuri, Bawana, Delhi)?",
    },
    "hi": {
        "product": "कौन सा product चाहिए (जैसे PP granules, corrugated boxes, SS304 sheet)?",
        "quantity": "कितनी quantity चाहिए, और unit क्या है (जैसे 500 किलो, 200 पीस)?",
        "city": "दिल्ली NCR के किस इलाके में सप्लाई चाहिए (जैसे नोएडा, ओखला, गुरुग्राम, फरीदाबाद, मायापुरी, बवाना)?",
    },
    "hinglish": {
        "product": "Kaunsa product chahiye (e.g., PP granules, corrugated boxes, SS304 sheet)?",
        "quantity": "Kitni quantity aur kaunsi unit chahiye (e.g., 500 kg, 1000 pieces)?",
        "city": "Delhi NCR ke kis hub mein delivery chahiye (Noida, Okhla, Gurugram, Faridabad, Mayapuri, Bawana)?",
    },
}

_REVISION_MARKERS = ("actually", "instead", "change", "make it", "nahi", "badal")

_EXCLUSIVE_SPEC_GROUPS: tuple[frozenset[str], ...] = (
    frozenset({"5-ply", "3-ply"}),
    frozenset({"2mm", "1.5mm"}),
    frozenset({"plain-weave", "twill-weave"}),
    frozenset({"food-grade", "injection-grade", "blow-molding"}),
)


def clarification_question(requirement: ExtractedRequirement) -> str | None:
    if not requirement.missing:
        return None
    lang_questions = QUESTIONS.get(requirement.language, QUESTIONS["en"])
    return lang_questions[requirement.missing[0]]


def merge_session_turn(session: BuyerSessionState, text: str, use_llm: bool = True) -> ExtractedRequirement:
    """Merge a new buyer turn into persistent session state, supporting revisions and mind-changes."""
    turn = extract_requirement(text, use_llm=use_llm)
    session.turns.append(text)
    session.language = turn.language

    folded = text.casefold()
    is_revision = any(marker in folded for marker in _REVISION_MARKERS)

    # If the buyer switched products, replace product & reset incompatible specs/quantity unless supplied.
    if turn.product is not None and (session.product is None or turn.product != session.product):
        if session.product is not None and turn.product != session.product:
            session.specs = set(turn.specs)
            session.quantity = turn.quantity
            session.unit = turn.unit
        else:
            session.specs.update(turn.specs)
        session.product = turn.product
        session.product_name = turn.product_name
    elif turn.specs:
        # Remove only specs that conflict within the same mutually-exclusive group; preserve additive specs
        for spec in turn.specs:
            for group in _EXCLUSIVE_SPEC_GROUPS:
                if spec in group:
                    session.specs -= group
            session.specs.add(spec)
    elif is_revision and turn.product is not None:
        session.specs = set(turn.specs)

    if turn.quantity is not None and turn.unit is not None:
        session.quantity = turn.quantity
        session.unit = turn.unit

    if turn.city is not None:
        session.city = turn.city

    combined_raw = " | ".join(session.turns)
    return ExtractedRequirement(
        product=session.product,
        product_name=product_display_name(session.product),
        specs=frozenset(session.specs),
        quantity=session.quantity,
        unit=session.unit,
        city=session.city,
        language=session.language,
        raw_text=combined_raw,
        extraction_source=turn.extraction_source,
        cost_usd=turn.cost_usd,
    )
