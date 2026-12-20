import time
import uuid

from fastapi import APIRouter, HTTPException

from app.modules.marketplace.anti_leakage import masked_supplier_handle
from app.modules.marketplace.service import MARKETPLACE
from app.modules.procurement.clarifier import clarification_question, merge_session_turn
from app.modules.procurement.metrics import evaluate_procurement, live_procurement_analytics
from app.modules.procurement.ranking import DEFAULT_WEIGHTS, rank_suppliers
from app.modules.procurement.schemas import (
    EvaluateWeightsRequest,
    ExtractedFields,
    FeedbackRequest,
    FeedbackResponse,
    MatchRequest,
    MatchResponse,
    SupplierMatch,
)
from app.modules.procurement.supplier_search import diagnose_no_match
from app.shared.store import STORE, FeedbackRecord, MatchEventRecord, encode_session_token


router = APIRouter(prefix="/api/v1/procurement", tags=["Procurement"])

NOTICE = (
    "These suppliers are synthetic demonstration records. "
    "Response, quality, and reliability figures are labelled estimates, not verified performance."
)


def _extracted(requirement) -> ExtractedFields:
    return ExtractedFields(
        product=requirement.product,
        product_name=requirement.product_name,
        specs=sorted(requirement.specs),
        quantity=requirement.quantity,
        unit=requirement.unit,
        city=requirement.city,
        language=requirement.language,
        extraction_source=requirement.extraction_source,
    )


@router.post("/match", response_model=MatchResponse)
def match_buyers(body: MatchRequest) -> MatchResponse:
    t0 = time.perf_counter()
    session_id = body.session_id or f"buyer-{uuid.uuid4().hex[:8]}"
    if body.reset_session:
        STORE.reset_session(session_id)

    session = STORE.get_or_create_session(session_id, body.session_token)
    requirement = merge_session_turn(session, body.text)
    session_token = encode_session_token(session)
    extracted = _extracted(requirement)
    question = clarification_question(requirement)

    if question:
        latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        STORE.record_match_event(
            MatchEventRecord(
                session_id=session_id,
                status="clarify",
                latency_ms=latency_ms,
                cost_usd=requirement.cost_usd,
                matched_ids=[],
                top_supplier_response_prob=None,
                avg_price_competitiveness=None,
                query_text=body.text, visitor_id=body.visitor_id, user_email=body.user_email,
            )
        )
        return MatchResponse(
            session_id=session_id,
            session_token=session_token,
            status="clarify",
            question=question,
            extracted=extracted,
            matches=[],
            latency_ms=latency_ms,
            notice=NOTICE,
        )

    merged_raw = MARKETPLACE.get_merged_listings_raw()
    raw_listings = {row["id"]: row for row in merged_raw}
    suppliers = MARKETPLACE.get_all_active_suppliers(raw_listings=merged_raw)
    try:
        ranked = rank_suppliers(suppliers, requirement, body.weights)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    matches = [
        SupplierMatch(
            id=item.supplier.id,
            # Anti-disintermediation: expose masked handle only pre-Escrow!
            name=masked_supplier_handle(item.supplier.id, item.supplier.city),
            masked_name=masked_supplier_handle(item.supplier.id, item.supplier.city),
            is_live_seller=bool(raw_listings.get(item.supplier.id, {}).get("is_live_seller", False)),
            city=item.supplier.city,
            product_name=item.supplier.product_name,
            specs=sorted(item.supplier.specs),
            moq=item.supplier.moq,
            capacity=item.supplier.capacity,
            unit_price=item.supplier.unit_price,
            unit=item.supplier.unit,
            availability=item.supplier.availability,
            lead_time_days=item.supplier.lead_time_days,
            response_probability=item.supplier.response_probability,
            quality=item.supplier.quality,
            reliability=item.supplier.reliability,
            score=item.score,
            price_competitiveness=item.price_competitiveness,
            reasons=list(item.reasons),
            score_breakdown=item.score_breakdown,
        )
        for item in ranked
    ]

    latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    status = "matches" if matches else "no_match"
    diagnostic = None if matches else diagnose_no_match(suppliers, requirement)
    STORE.record_match_event(
        MatchEventRecord(
            session_id=session_id,
            status=status,
            latency_ms=latency_ms,
            cost_usd=requirement.cost_usd,
            matched_ids=[m.id for m in matches],
            top_supplier_response_prob=matches[0].response_probability if matches else None,
            avg_price_competitiveness=(
                round(sum(m.price_competitiveness for m in matches) / len(matches), 4)
                if matches
                else None
            ),
            query_text=body.text, visitor_id=body.visitor_id, user_email=body.user_email,
            diagnostic=diagnostic,
        )
    )
    return MatchResponse(
        session_id=session_id,
        session_token=session_token,
        status=status,
        diagnostic=diagnostic,
        extracted=extracted,
        matches=matches,
        latency_ms=latency_ms,
        notice=NOTICE,
    )


@router.post("/feedback", response_model=FeedbackResponse)
def submit_feedback(body: FeedbackRequest) -> FeedbackResponse:
    STORE.record_feedback(
        FeedbackRecord(
            session_id=body.session_id,
            supplier_id=body.supplier_id,
            action=body.action,
            notes=body.notes,
            visitor_id=body.visitor_id,
            user_email=body.user_email,
        )
    )
    return FeedbackResponse(recorded=True, total_feedback=len(STORE.feedback))


@router.get("/catalog")
def get_catalog():
    suppliers = MARKETPLACE.get_merged_listings_raw()
    return {
        "notice": NOTICE,
        "default_weights": DEFAULT_WEIGHTS,
        "count": len(suppliers),
        "suppliers": [
            {
                "id": s["id"],
                # Anti-disintermediation: buyer catalog endpoint masks real factory name until Escrow Lock
                "name": s["masked_code"],
                "masked_name": s["masked_code"],
                "is_live_seller": bool(s.get("is_live_seller", False)),
                "product": s["product"],
                "product_name": s["product_name"],
                "specs": s["specs"],
                "moq": s["moq"],
                "capacity": s["capacity"],
                "availability": s["availability"],
                "unit_price": s["unit_price"],
                "unit": s["unit"],
                "city": s["city"],
                "serviceable": s["serviceable"],
                "lead_time_days": s["lead_time_days"],
                "response_probability": s["response_probability"],
                "quality": s["quality"],
                "reliability": s["reliability"],
                "observed_quotes": s.get("observed_quotes", 0),
                "observed_fulfilments": s.get("observed_fulfilments", 0),
                "avg_response_seconds": s.get("avg_response_seconds"),
            }
            for s in suppliers
        ],
    }


@router.post("/evaluate")
def run_procurement_evaluation(body: EvaluateWeightsRequest):
    try:
        return evaluate_procurement(body.weights)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/analytics")
def get_procurement_analytics():
    return live_procurement_analytics()



@router.delete("/sessions/{session_id}")
def clear_session(session_id: str):
    STORE.reset_session(session_id)
    return {"cleared": True, "session_id": session_id}
