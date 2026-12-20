"""REST API endpoints for Two-Sided Seller Hub & Anti-Disintermediation Deal Rooms."""

from __future__ import annotations

from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field, StringConstraints

from app.modules.marketplace.service import MARKETPLACE


router = APIRouter(prefix="/api/v1/marketplace", tags=["Two-Sided Marketplace"])

TrimmedText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class SellerListingUpsertRequest(BaseModel):
    id: str | None = Field(default=None, max_length=32)
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]
    owner_email: str | None = Field(default=None, max_length=160)
    product: Literal[
        "pp-granules",
        "hdpe-granules",
        "corrugated-boxes",
        "ss304-sheet",
        "aluminum-sheet",
        "cotton-fabric",
    ]
    specs: list[str] = Field(default_factory=list, max_length=12)
    moq: float = Field(gt=0, le=1_000_000)
    capacity: float = Field(gt=0, le=10_000_000)
    availability: Literal["available", "limited", "made_to_order", "unknown"] = "available"
    unit_price: float = Field(gt=0, le=1_000_000)
    unit: Literal["kg", "pieces", "sheets", "meters"] = "kg"
    city: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=60)]
    serviceable: list[str] = Field(default_factory=list, max_length=12)
    lead_time_days: int = Field(ge=1, le=60, default=2)


class AvailabilityPatchRequest(BaseModel):
    availability: Literal["available", "limited", "made_to_order", "unknown"]


class CreateDealRequest(BaseModel):
    supplier_id: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=32)]
    product: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]
    product_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    specs: list[str] = Field(default_factory=list, max_length=12)
    quantity: float = Field(gt=0, le=10_000_000)
    unit: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=24)]
    city: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]
    initial_note: str | None = Field(default=None, max_length=800)
    session_id: str | None = Field(default=None, max_length=100)
    buyer_visitor_id: str | None = Field(default=None, max_length=64)


class SellerQuoteRequest(BaseModel):
    quoted_unit_price: float = Field(gt=0, le=1_000_000)
    lead_time_days: int = Field(ge=1, le=60)
    stock_confirmed: bool = True
    note: str | None = Field(default=None, max_length=800)


class DealMessageRequest(BaseModel):
    sender_role: Literal["buyer", "seller"]
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=800)]


class FulfilmentActionRequest(BaseModel):
    action: Literal["dispatch_pickup", "confirm_delivery"]


@router.get("/summary")
def get_marketplace_summary():
    return MARKETPLACE.marketplace_summary()


@router.get("/seller/listings")
def list_seller_listings():
    listings = MARKETPLACE.get_merged_listings_raw()
    return {
        "count": len(listings),
        "summary": MARKETPLACE.marketplace_summary(listings=listings),
        "listings": listings,
    }


@router.post("/seller/listings")
def create_or_update_seller_listing(body: SellerListingUpsertRequest):
    try:
        listing = MARKETPLACE.upsert_seller_listing(body.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {"saved": True, "listing": listing}


@router.patch("/seller/listings/{supplier_id}/availability")
def patch_seller_availability(supplier_id: str, body: AvailabilityPatchRequest):
    try:
        listing = MARKETPLACE.update_listing_availability(supplier_id, body.availability)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {"updated": True, "listing": listing}


@router.get("/deals")
def list_deals(
    role: Literal["buyer", "seller"] = Query(default="buyer"),
    supplier_id: str | None = Query(default=None, max_length=32),
):
    deals, raw = MARKETPLACE.list_deals_with_raw(role=role, supplier_id=supplier_id)
    summary_deals = raw if supplier_id is None else None
    return {
        "role": role,
        "count": len(deals),
        "summary": MARKETPLACE.marketplace_summary(deals=summary_deals),
        "deals": deals,
    }


@router.post("/deals")
def create_deal(body: CreateDealRequest):
    try:
        deal, leakage_reasons = MARKETPLACE.create_deal_room(
            supplier_id=body.supplier_id,
            product=body.product,
            product_name=body.product_name,
            specs=body.specs,
            quantity=body.quantity,
            unit=body.unit,
            city=body.city,
            initial_note=body.initial_note,
            session_id=body.session_id,
            buyer_visitor_id=body.buyer_visitor_id,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {
        "created": True,
        "leakage_shield_triggered": bool(leakage_reasons),
        "leakage_reasons": leakage_reasons,
        "deal": deal,
    }


@router.post("/deals/{deal_id}/quote")
def submit_seller_quote(deal_id: str, body: SellerQuoteRequest):
    try:
        deal, leakage_reasons = MARKETPLACE.submit_seller_quote(
            deal_id,
            quoted_unit_price=body.quoted_unit_price,
            lead_time_days=body.lead_time_days,
            stock_confirmed=body.stock_confirmed,
            note=body.note,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {
        "quoted": True,
        "leakage_shield_triggered": bool(leakage_reasons),
        "leakage_reasons": leakage_reasons,
        "deal": deal,
    }


@router.post("/deals/{deal_id}/messages")
def send_deal_message(deal_id: str, body: DealMessageRequest):
    try:
        deal, leakage_reasons = MARKETPLACE.post_deal_message(
            deal_id,
            sender_role=body.sender_role,
            text=body.text,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {
        "sent": True,
        "leakage_shield_triggered": bool(leakage_reasons),
        "leakage_reasons": leakage_reasons,
        "deal": deal,
    }


@router.post("/deals/{deal_id}/escrow")
def lock_deal_escrow(deal_id: str):
    try:
        deal = MARKETPLACE.lock_deal_escrow(deal_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {"escrow_locked": True, "deal": deal}


@router.post("/deals/{deal_id}/fulfil")
def fulfil_deal(deal_id: str, body: FulfilmentActionRequest):
    try:
        deal = MARKETPLACE.advance_deal_fulfilment(deal_id, body.action)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {"updated": True, "deal": deal}
