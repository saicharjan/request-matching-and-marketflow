"""REST API endpoints for Two-Sided Seller Auth, Live Catalog, Reverse-Auction Broadcast & Escrow Deal Rooms."""

from __future__ import annotations

from typing import Annotated, Literal

from fastapi import APIRouter, Header, HTTPException, Query, Request
from pydantic import BaseModel, Field, StringConstraints

from app.modules.marketplace.seller_auth import (
    DEMO_SELLER_EMAIL,
    SELLER_ACCOUNTS,
    issue_seller_token,
    verify_seller_token,
)
from app.modules.marketplace.service import MARKETPLACE
from app.shared.security import (
    SELLER_LOGIN_LIMITER,
    SELLER_REGISTER_LIMITER,
    client_ip_from_request,
)


router = APIRouter(prefix="/api/v1/marketplace", tags=["Two-Sided Marketplace"])


class SellerRegisterRequest(BaseModel):
    email: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=160)]
    password: str = Field(min_length=8, max_length=128)
    factory_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]
    gstin: Annotated[str, StringConstraints(strip_whitespace=True, min_length=15, max_length=15)]
    hub_city: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=60)]


class SellerLoginRequest(BaseModel):
    email: str | None = Field(default=None, max_length=160)
    password: str | None = Field(default=None, max_length=128)
    demo: bool = False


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
    unit: Literal["kg", "piece", "pieces", "sheet", "sheets", "meter", "meters"] = "kg"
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


class BroadcastDealsRequest(BaseModel):
    supplier_ids: list[str] = Field(min_length=1, max_length=5)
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


class CancelDealRequest(BaseModel):
    reason: str | None = Field(default=None, max_length=300)


# ================= SELLER FACTORY AUTHENTICATION (PBKDF2 + HMAC-SHA256) =================


@router.post("/seller/register")
def register_seller(body: SellerRegisterRequest, request: Request):
    ip = client_ip_from_request(request)
    allowed, retry_after = SELLER_REGISTER_LIMITER.allow(ip)
    if not allowed:
        raise HTTPException(
            status_code=429,
            detail=f"Too many registration attempts. Retry in {retry_after}s.",
            headers={"Retry-After": str(retry_after)},
        )
    try:
        profile = SELLER_ACCOUNTS.register_seller(
            email=body.email,
            password=body.password,
            factory_name=body.factory_name,
            gstin=body.gstin,
            hub_city=body.hub_city,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    token, exp = issue_seller_token(profile)
    return {
        "authenticated": True,
        "seller_token": token,
        "expires_at": exp,
        "seller": profile,
    }


@router.post("/seller/login")
def login_seller(body: SellerLoginRequest, request: Request):
    ip = client_ip_from_request(request)
    blocked, retry_after = SELLER_LOGIN_LIMITER.is_blocked(ip)
    if blocked:
        raise HTTPException(
            status_code=429,
            detail=f"Too many failed seller login attempts. Retry in {retry_after}s.",
            headers={"Retry-After": str(retry_after)},
        )

    try:
        profile = SELLER_ACCOUNTS.authenticate_seller(
            email=body.email,
            password=body.password,
            demo=body.demo,
        )
    except HTTPException:
        SELLER_LOGIN_LIMITER.record_failure(ip)
        raise

    # Never allow passwordless demo login to clear brute-force failure counts for real accounts!
    if not body.demo:
        SELLER_LOGIN_LIMITER.clear(ip)
    token, exp = issue_seller_token(profile)
    return {
        "authenticated": True,
        "seller_token": token,
        "expires_at": exp,
        "seller": profile,
        "demo_email": DEMO_SELLER_EMAIL if body.demo else None,
    }


@router.get("/seller/session")
def get_seller_session(authorization: str | None = Header(default=None)):
    claims = verify_seller_token(authorization)
    profile = SELLER_ACCOUNTS.get_profile_by_email(str(claims["email"])) or {
        "seller_id": claims["seller_id"],
        "email": claims["email"],
        "factory_name": claims["factory_name"],
        "gstin": claims["gstin"],
        "hub_city": claims["hub_city"],
        "owned_supplier_ids": [],
        "is_demo_account": bool(claims.get("is_demo", False)),
    }
    return {
        "authenticated": True,
        "seller": profile,
        "expires_at": claims["exp"],
    }


# ================= MARKETPLACE SUMMARY & LIVE SELLER CATALOG =================


@router.get("/summary")
def get_marketplace_summary():
    summary = MARKETPLACE.marketplace_summary()
    summary["registered_seller_accounts"] = SELLER_ACCOUNTS.account_count()
    return summary


@router.get("/seller/listings")
def list_seller_listings(authorization: str | None = Header(default=None)):
    # Require Seller Bearer auth so unauthenticated buyers cannot dump unmasked factory names!
    claims = verify_seller_token(authorization)
    listings = MARKETPLACE.get_merged_listings_raw()
    owned_ids = SELLER_ACCOUNTS.get_owned_supplier_ids(claims, live_owner_map=MARKETPLACE.get_live_owner_map())

    scoped_listings = []
    for item in listings:
        is_owned = str(item["id"]) in owned_ids
        scoped_listings.append(
            {
                **item,
                # Mask competitors' real legal factory names from custom sellers!
                "name": item["name"] if is_owned else item["masked_code"],
                "owned": is_owned,
            }
        )

    summary = MARKETPLACE.marketplace_summary(listings=listings)
    summary["registered_seller_accounts"] = SELLER_ACCOUNTS.account_count()
    return {
        "count": len(scoped_listings),
        "summary": summary,
        "listings": scoped_listings,
    }


@router.post("/seller/listings")
def create_or_update_seller_listing(
    body: SellerListingUpsertRequest,
    authorization: str | None = Header(default=None),
):
    claims = verify_seller_token(authorization)
    # Prevent IDOR hijacking of another factory's existing SKU ID!
    if body.id and body.id.strip():
        existing_ids = {item["id"] for item in MARKETPLACE.get_merged_listings_raw()}
        if body.id.strip() in existing_ids:
            SELLER_ACCOUNTS.assert_seller_owns(
                claims, body.id.strip(), live_owner_map=MARKETPLACE.get_live_owner_map()
            )
    payload = body.model_dump()
    payload["owner_email"] = claims["email"]
    try:
        listing = MARKETPLACE.upsert_seller_listing(payload)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    SELLER_ACCOUNTS.record_owned_sku(str(claims["email"]), str(claims["seller_id"]), str(listing["id"]))
    return {"saved": True, "listing": {**listing, "owned": True}}


@router.patch("/seller/listings/{supplier_id}/availability")
def patch_seller_availability(
    supplier_id: str,
    body: AvailabilityPatchRequest,
    authorization: str | None = Header(default=None),
):
    claims = verify_seller_token(authorization)
    SELLER_ACCOUNTS.assert_seller_owns(claims, supplier_id, live_owner_map=MARKETPLACE.get_live_owner_map())
    try:
        listing = MARKETPLACE.update_listing_availability(supplier_id, body.availability)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {"updated": True, "listing": {**listing, "owned": True}}


# ================= ON-PLATFORM MASKED DEAL ROOMS, BROADCAST & ESCROW =================


@router.get("/deals")
def list_deals(
    role: Literal["buyer", "seller"] = Query(default="buyer"),
    supplier_id: str | None = Query(default=None, max_length=32),
    authorization: str | None = Header(default=None),
):
    effective_role = "buyer"
    owned_ids: set[str] | None = None
    if role == "seller":
        claims = verify_seller_token(authorization)
        effective_role = "seller"
        owned_ids = SELLER_ACCOUNTS.get_owned_supplier_ids(claims, live_owner_map=MARKETPLACE.get_live_owner_map())
        if supplier_id and supplier_id not in owned_ids:
            raise HTTPException(status_code=403, detail=f"Forbidden: you do not own supplier {supplier_id}.")

    deals, raw = MARKETPLACE.list_deals_with_raw(role=effective_role, supplier_id=supplier_id)
    if owned_ids is not None:
        deals = [d for d in deals if str(d["supplier_id"]) in owned_ids]
        raw = [d for d in raw if str(d["supplier_id"]) in owned_ids]

    summary_deals = raw if supplier_id is None and owned_ids is None else None
    summary = MARKETPLACE.marketplace_summary(deals=summary_deals)
    summary["registered_seller_accounts"] = SELLER_ACCOUNTS.account_count()
    return {
        "role": effective_role,
        "count": len(deals),
        "summary": summary,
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


@router.post("/deals/broadcast")
def broadcast_deals(body: BroadcastDealsRequest):
    try:
        group_id, deals, leakage_reasons = MARKETPLACE.broadcast_deal_rooms(
            supplier_ids=body.supplier_ids,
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
        "broadcast": True,
        "rfq_group_id": group_id,
        "count": len(deals),
        "leakage_shield_triggered": bool(leakage_reasons),
        "leakage_reasons": leakage_reasons,
        "deals": deals,
    }


@router.post("/deals/{deal_id}/quote")
def submit_seller_quote(
    deal_id: str,
    body: SellerQuoteRequest,
    authorization: str | None = Header(default=None),
):
    claims = verify_seller_token(authorization)
    try:
        target_supplier_id = MARKETPLACE.get_deal_supplier_id(deal_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    SELLER_ACCOUNTS.assert_seller_owns(claims, target_supplier_id, live_owner_map=MARKETPLACE.get_live_owner_map())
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
def send_deal_message(
    deal_id: str,
    body: DealMessageRequest,
    authorization: str | None = Header(default=None),
):
    if body.sender_role == "seller":
        claims = verify_seller_token(authorization)
        try:
            target_supplier_id = MARKETPLACE.get_deal_supplier_id(deal_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        SELLER_ACCOUNTS.assert_seller_owns(claims, target_supplier_id, live_owner_map=MARKETPLACE.get_live_owner_map())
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
def fulfil_deal(
    deal_id: str,
    body: FulfilmentActionRequest,
    authorization: str | None = Header(default=None),
):
    if body.action == "dispatch_pickup":
        claims = verify_seller_token(authorization)
        try:
            target_supplier_id = MARKETPLACE.get_deal_supplier_id(deal_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        SELLER_ACCOUNTS.assert_seller_owns(claims, target_supplier_id, live_owner_map=MARKETPLACE.get_live_owner_map())
    try:
        deal = MARKETPLACE.advance_deal_fulfilment(deal_id, body.action)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {"updated": True, "deal": deal}


@router.post("/deals/{deal_id}/cancel")
def cancel_deal(deal_id: str, body: CancelDealRequest | None = None):
    try:
        deal = MARKETPLACE.cancel_deal_and_refund(deal_id, reason=body.reason if body else None)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {"cancelled": True, "deal": deal}
