"""Two-Sided Marketplace Service: Live Seller Catalog + Anti-Leakage On-Platform Deal Rooms.

Hardened for thread safety (RLock atomic read-validate-commit), strict PII stripping (owner_email),
timestamp-guarded remote sync, canonical SKU binding on deals, and zero redundant Supabase RPCs.
"""

from __future__ import annotations

import os
import uuid
from datetime import datetime, timezone
from threading import RLock
from typing import Any

from app.modules.marketplace.anti_leakage import (
    map_city_to_zone_id,
    masked_buyer_handle,
    masked_supplier_handle,
    sanitize_deal_message,
    sanitize_metadata_list,
)
from app.modules.procurement.extractor import PRODUCTS
from app.modules.procurement.supplier_search import AVAILABILITY, Supplier, load_suppliers
from app.shared.store import _persist_telemetry_line, _sb_request, supabase_config


ESCROW_FEE_RATE = 0.015  # 1.5% transparent escrow + verified NCR dispatch guarantee fee

PRODUCT_NAME_MAP = {slug: display for slug, display, _ in PRODUCTS}

_CANONICAL_UNIT_MAP = {
    "kg": "kg",
    "kgs": "kg",
    "kilogram": "kg",
    "kilograms": "kg",
    "piece": "piece",
    "pieces": "piece",
    "pcs": "piece",
    "sheet": "sheet",
    "sheets": "sheet",
    "meter": "meter",
    "meters": "meter",
    "metre": "meter",
    "metres": "meter",
}


def normalize_listing_unit(raw_unit: str) -> str:
    clean = (raw_unit or "").strip().lower()
    if clean not in _CANONICAL_UNIT_MAP:
        raise ValueError(f"Unsupported unit: {raw_unit!r}")
    return _CANONICAL_UNIT_MAP[clean]


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _parse_iso(ts: str | None) -> datetime | None:
    if not ts:
        return None
    try:
        return datetime.fromisoformat(ts.replace("Z", "+00:00"))
    except ValueError:
        return None


def _is_remote_newer_or_equal(remote: dict[str, Any], local: dict[str, Any] | None) -> bool:
    if local is None:
        return True
    r_dt = _parse_iso(str(remote.get("updated_at") or ""))
    l_dt = _parse_iso(str(local.get("updated_at") or ""))
    if r_dt is None or l_dt is None:
        return False
    return r_dt >= l_dt


def _strip_private_listing_fields(row: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in row.items() if k != "owner_email"}


def _supabase_enabled() -> bool:
    return supabase_config() is not None and not os.environ.get("PYTEST_CURRENT_TEST")


def _build_seed_demo_deals() -> list[dict[str, Any]]:
    """Deterministic illustrative on-platform deals shown on cold start if DB is completely empty."""
    now = _now_iso()
    return [
        {
            "deal_id": "MF-DEAL-DEMO01",
            "session_id": "demo-seed-01",
            "buyer_alias": "BUYER-NCR-7F2A",
            "buyer_visitor_id": None,
            "supplier_id": "S01",
            "supplier_masked_name": masked_supplier_handle("S01", "Noida"),
            "supplier_real_name": "Noida Polymer Industries",
            "product": "pp-granules",
            "product_name": "PP granules",
            "specs": ["food-grade", "virgin"],
            "quantity": 600.0,
            "unit": "kg",
            "city": "Noida",
            "zone_id": "Z3",
            "status": "quoted",
            "list_unit_price": 118.0,
            "quoted_unit_price": 116.0,
            "quoted_total_inr": 69600.0,
            "platform_escrow_fee_inr": 1044.0,
            "quoted_lead_time_days": 2,
            "stock_confirmed": True,
            "escrow_ref": None,
            "gate_pass_code": None,
            "leakage_blocked_count": 1,
            "messages": [
                {
                    "id": "msg-demo-1",
                    "sender_role": "buyer",
                    "sender_label": "BUYER-NCR-7F2A",
                    "text": "Need 600 kg food-grade virgin PP granules delivered to Noida Sec-62. Can you confirm batch certificate?",
                    "redacted": False,
                    "reasons": [],
                    "created_at": now,
                },
                {
                    "id": "msg-demo-2",
                    "sender_role": "seller",
                    "sender_label": masked_supplier_handle("S01", "Noida"),
                    "text": "Stock verified ready in Noida yard. Quote locked at ₹116/kg with COA test sheet attached upon Escrow. Reach me on [REDACTED · ON-PLATFORM GUARD] if urgent.",
                    "redacted": True,
                    "reasons": ["phone_number_redacted"],
                    "created_at": now,
                },
            ],
            "created_at": now,
            "quoted_at": now,
            "escrow_locked_at": None,
            "dispatched_at": None,
            "delivered_at": None,
            "updated_at": now,
            "is_demo_seed": True,
        },
        {
            "deal_id": "MF-DEAL-DEMO02",
            "session_id": "demo-seed-02",
            "buyer_alias": "BUYER-NCR-3C9E",
            "buyer_visitor_id": None,
            "supplier_id": "S07",
            "supplier_masked_name": masked_supplier_handle("S07", "Okhla"),
            "supplier_real_name": "Okhla Packaging Works",
            "product": "corrugated-boxes",
            "product_name": "Corrugated boxes",
            "specs": ["5-ply", "moisture-resistant"],
            "quantity": 1500.0,
            "unit": "pieces",
            "city": "Okhla",
            "zone_id": "Z6",
            "status": "escrow_locked",
            "list_unit_price": 42.0,
            "quoted_unit_price": 41.0,
            "quoted_total_inr": 61500.0,
            "platform_escrow_fee_inr": 922.5,
            "quoted_lead_time_days": 2,
            "stock_confirmed": True,
            "escrow_ref": "MF-ESC-DEMO92",
            "gate_pass_code": "NCR-GP-Z641",
            "leakage_blocked_count": 0,
            "messages": [
                {
                    "id": "msg-demo-3",
                    "sender_role": "buyer",
                    "sender_label": "BUYER-NCR-3C9E",
                    "text": "Locking 1,500 moisture-resistant 5-ply cartons under MarketFlow Escrow for Okhla Phase II pickup.",
                    "redacted": False,
                    "reasons": [],
                    "created_at": now,
                }
            ],
            "created_at": now,
            "quoted_at": now,
            "escrow_locked_at": now,
            "dispatched_at": None,
            "delivered_at": None,
            "updated_at": now,
            "is_demo_seed": True,
        },
    ]


class TwoSidedMarketplaceService:
    """Thread-safe coordinator for Seller Listings, Masked Deal Rooms, Escrow & Observed Telemetry."""

    def __init__(self) -> None:
        self._lock = RLock()
        self._live_listings: dict[str, dict[str, Any]] = {}
        self._deals: dict[str, dict[str, Any]] = {}

    def clear(self) -> None:
        with self._lock:
            self._live_listings.clear()
            self._deals.clear()

    def _fetch_remote_listings(self) -> list[dict[str, Any]]:
        if not _supabase_enabled():
            return []
        try:
            data = _sb_request("POST", "rpc/mf_list_seller_listings", {}, timeout=3.5, prefer_minimal=False)
            return data if isinstance(data, list) else []
        except Exception:  # noqa: BLE001
            return []

    def _save_remote_listing(self, row: dict[str, Any]) -> None:
        if not _supabase_enabled():
            return
        try:
            _sb_request("POST", "rpc/mf_upsert_seller_listing", {"p_row": row}, timeout=3.5, prefer_minimal=False)
        except Exception:  # noqa: BLE001
            pass

    def _fetch_remote_deals(self, supplier_id: str | None = None, limit: int = 50) -> list[dict[str, Any]]:
        if not _supabase_enabled():
            return []
        try:
            data = _sb_request(
                "POST",
                "rpc/mf_list_deals",
                {"p_supplier_id": supplier_id, "p_limit": limit},
                timeout=3.5,
                prefer_minimal=False,
            )
            return data if isinstance(data, list) else []
        except Exception:  # noqa: BLE001
            return []

    def _save_remote_deal(self, deal: dict[str, Any]) -> None:
        if not _supabase_enabled():
            return
        try:
            _sb_request("POST", "rpc/mf_upsert_deal", {"p_row": deal}, timeout=3.5, prefer_minimal=False)
        except Exception:  # noqa: BLE001
            pass

    def _sync_remote_listings(self) -> None:
        remote = self._fetch_remote_listings()
        if not remote:
            return
        with self._lock:
            for r in remote:
                if isinstance(r, dict) and r.get("id"):
                    lid = str(r["id"])
                    prev = self._live_listings.get(lid)
                    if _is_remote_newer_or_equal(r, prev):
                        # Preserve internal owner_email if remote public RPC omitted it
                        preserved_owner = r.get("owner_email") or (prev.get("owner_email") if prev else None)
                        merged = dict(r)
                        if preserved_owner:
                            merged["owner_email"] = preserved_owner
                        self._live_listings[lid] = merged

    def get_live_owner_map(self) -> dict[str, str]:
        with self._lock:
            return {
                lid: str(row.get("owner_email") or "")
                for lid, row in self._live_listings.items()
                if row.get("owner_email")
            }

    def _get_or_seed_deal_locked(self, deal_id: str) -> dict[str, Any]:
        existing = self._deals.get(deal_id)
        if existing is not None:
            return existing
        # Cold serverless fallback: hydrate demo seeds if DB had no live deals yet
        if not self._deals and not os.environ.get("PYTEST_CURRENT_TEST"):
            for seed in _build_seed_demo_deals():
                self._deals[seed["deal_id"]] = seed
            existing = self._deals.get(deal_id)
            if existing is not None:
                return existing
        raise KeyError(f"Deal {deal_id} not found")

    def get_deal_supplier_id(self, deal_id: str) -> str:
        self._sync_remote_deals()
        with self._lock:
            deal = self._get_or_seed_deal_locked(deal_id)
            return str(deal["supplier_id"])

    def _merged_listings_locked(self) -> list[dict[str, Any]]:
        """Must be called while holding self._lock (or after _sync_remote_listings)."""
        base = load_suppliers()
        by_id: dict[str, dict[str, Any]] = {}
        for s in base:
            by_id[s.id] = {
                "id": s.id,
                "masked_code": masked_supplier_handle(s.id, s.city),
                "name": s.name,
                "product": s.product,
                "product_name": s.product_name,
                "specs": sorted(s.specs),
                "moq": s.moq,
                "capacity": s.capacity,
                "availability": s.availability,
                "unit_price": s.unit_price,
                "unit": s.unit,
                "city": s.city,
                "serviceable": sorted(s.serviceable),
                "lead_time_days": s.lead_time_days,
                "response_probability": s.response_probability,
                "quality": s.quality,
                "reliability": s.reliability,
                "observed_quotes": 0,
                "observed_fulfilments": 0,
                "avg_response_seconds": None,
                "is_live_seller": False,
            }

        for lid, row in self._live_listings.items():
            clean_row = _strip_private_listing_fields(row)
            by_id[lid] = {
                **clean_row,
                "masked_code": clean_row.get("masked_code") or masked_supplier_handle(lid, str(clean_row.get("city", "Delhi"))),
                "is_live_seller": True,
            }

        listings = list(by_id.values())
        listings.sort(key=lambda item: (not bool(item.get("is_live_seller")), str(item.get("id", ""))))
        return listings

    def get_merged_listings_raw(self, *, sync_remote: bool = True) -> list[dict[str, Any]]:
        """Return PII-free merged base + live seller listings."""
        if sync_remote:
            self._sync_remote_listings()
        with self._lock:
            return self._merged_listings_locked()

    def get_all_active_suppliers(self, raw_listings: list[dict[str, Any]] | None = None) -> list[Supplier]:
        """Convert merged base + live seller listings into Supplier objects for Module 1 matching."""
        source = raw_listings if raw_listings is not None else self.get_merged_listings_raw()
        out: list[Supplier] = []
        for row in source:
            avail = str(row.get("availability", "unknown"))
            if avail not in AVAILABILITY:
                avail = "unknown"
            specs = frozenset(str(x).strip().lower() for x in (row.get("specs") or []) if str(x).strip())
            serviceable = frozenset(str(x).strip() for x in (row.get("serviceable") or []) if str(x).strip())
            out.append(
                Supplier(
                    id=str(row["id"]),
                    name=str(row["name"]),
                    product=str(row["product"]),
                    product_name=str(row["product_name"]),
                    specs=specs,
                    moq=float(row["moq"]),
                    capacity=float(row["capacity"]),
                    availability=avail,
                    unit_price=float(row["unit_price"]),
                    unit=str(row["unit"]),
                    city=str(row["city"]),
                    serviceable=serviceable,
                    lead_time_days=int(row["lead_time_days"]),
                    response_probability=float(row.get("response_probability", 0.86)),
                    quality=float(row.get("quality", 0.88)),
                    reliability=float(row.get("reliability", 0.88)),
                )
            )
        return out

    def upsert_seller_listing(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Publish a brand-new Delhi NCR seller listing or update an existing catalog SKU."""
        product_slug = str(payload["product"]).strip().lower()
        if product_slug not in PRODUCT_NAME_MAP:
            raise ValueError(f"Unsupported product category: {product_slug}")

        moq = float(payload["moq"])
        capacity = float(payload["capacity"])
        if capacity < moq:
            raise ValueError("Available capacity must be greater than or equal to MOQ.")

        clean_name, name_reasons = sanitize_deal_message(str(payload["name"]))
        if not clean_name or name_reasons:
            raise ValueError("Supplier name must be a valid business name without phone/email/external links.")

        clean_city, city_reasons = sanitize_deal_message(str(payload["city"]))
        if not clean_city or city_reasons:
            raise ValueError("City must be a valid Delhi NCR hub name.")

        listing_id = (payload.get("id") or "").strip() or f"LIVE-{uuid.uuid4().hex[:6].upper()}"
        serviceable_raw = sanitize_metadata_list([str(c) for c in (payload.get("serviceable") or [clean_city])])
        serviceable = sorted(set(serviceable_raw) | {clean_city})
        specs = sorted({s.lower() for s in sanitize_metadata_list([str(x) for x in (payload.get("specs") or [])])})

        self._sync_remote_listings()
        with self._lock:
            existing_map = {item["id"]: item for item in self._merged_listings_locked()}
            prev = existing_map.get(listing_id, {})
            prev_internal = self._live_listings.get(listing_id, {})
            canonical_unit = normalize_listing_unit(str(payload["unit"]))

            db_row = {
                "id": listing_id,
                "masked_code": prev.get("masked_code") or masked_supplier_handle(listing_id, clean_city),
                "name": clean_name,
                "owner_email": payload.get("owner_email") or prev_internal.get("owner_email"),
                "product": product_slug,
                "product_name": PRODUCT_NAME_MAP[product_slug],
                "specs": specs,
                "moq": moq,
                "capacity": capacity,
                "availability": str(payload["availability"]),
                "unit_price": float(payload["unit_price"]),
                "unit": canonical_unit,
                "city": clean_city,
                "serviceable": serviceable,
                "lead_time_days": int(payload["lead_time_days"]),
                "response_probability": float(prev.get("response_probability", 0.88)),
                "quality": float(prev.get("quality", 0.89)),
                "reliability": float(prev.get("reliability", 0.88)),
                "observed_quotes": int(prev.get("observed_quotes", 0)),
                "observed_fulfilments": int(prev.get("observed_fulfilments", 0)),
                "avg_response_seconds": prev.get("avg_response_seconds"),
                "is_live_seller": True,
                "updated_at": _now_iso(),
            }
            # Keep owner_email internally; always strip on public return & telemetry
            self._live_listings[listing_id] = dict(db_row)
            public_row = _strip_private_listing_fields(db_row)

        self._save_remote_listing(db_row)
        _persist_telemetry_line("seller_listing_upserted", public_row)
        return dict(public_row)

    def update_listing_availability(self, supplier_id: str, availability: str) -> dict[str, Any]:
        if availability not in AVAILABILITY:
            raise ValueError(f"Invalid availability: {availability}")
        self._sync_remote_listings()
        with self._lock:
            existing_map = {item["id"]: item for item in self._merged_listings_locked()}
            target = existing_map.get(supplier_id)
            if not target:
                raise KeyError(f"Supplier {supplier_id} not found")
            prev_internal = self._live_listings.get(supplier_id, {})
            db_updated = {
                **target,
                "owner_email": prev_internal.get("owner_email"),
                "availability": availability,
                "is_live_seller": True,
                "updated_at": _now_iso(),
            }
            self._live_listings[supplier_id] = db_updated
            public_updated = _strip_private_listing_fields(db_updated)
        self._save_remote_listing(db_updated)
        return dict(public_updated)

    def _bump_seller_telemetry_locked(
        self,
        supplier_id: str,
        *,
        response_seconds: float | None = None,
        fulfilment_completed: bool = False,
    ) -> dict[str, Any] | None:
        """Atomic update under self._lock for observed response speed vs fulfilment reliability."""
        existing_map = {item["id"]: item for item in self._merged_listings_locked()}
        target = existing_map.get(supplier_id)
        if not target:
            return None
        prev_internal = self._live_listings.get(supplier_id, {})
        updated = dict(target)
        if prev_internal.get("owner_email"):
            updated["owner_email"] = prev_internal["owner_email"]
        if response_seconds is not None:
            prev_n = int(updated.get("observed_quotes") or 0)
            prev_avg = updated.get("avg_response_seconds")
            new_n = prev_n + 1
            if isinstance(prev_avg, (int, float)) and prev_n > 0:
                new_avg = round((float(prev_avg) * prev_n + response_seconds) / new_n, 1)
            else:
                new_avg = round(response_seconds, 1)
            updated["observed_quotes"] = new_n
            updated["avg_response_seconds"] = new_avg
            bonus = 0.02 if response_seconds <= 600 else 0.01
            updated["response_probability"] = round(min(0.99, float(updated.get("response_probability", 0.85)) + bonus), 3)

        if fulfilment_completed:
            updated["observed_fulfilments"] = int(updated.get("observed_fulfilments") or 0) + 1
            updated["reliability"] = round(min(0.99, float(updated.get("reliability", 0.86)) + 0.02), 3)

        updated["is_live_seller"] = True
        updated["updated_at"] = _now_iso()
        self._live_listings[supplier_id] = updated
        return dict(updated)

    def _sync_remote_deals(self, supplier_id: str | None = None) -> None:
        remote = self._fetch_remote_deals(supplier_id=supplier_id)
        if not remote:
            return
        with self._lock:
            for d in remote:
                if isinstance(d, dict) and d.get("deal_id"):
                    did = str(d["deal_id"])
                    if _is_remote_newer_or_equal(d, self._deals.get(did)):
                        self._deals[did] = d

    def _load_all_deals(self, supplier_id: str | None = None, *, sync_remote: bool = True) -> list[dict[str, Any]]:
        if sync_remote:
            self._sync_remote_deals(supplier_id=supplier_id)
        with self._lock:
            all_deals = list(self._deals.values())
            # Only inject demo seeds on unfiltered cold start when zero live deals exist anywhere
            if not all_deals and supplier_id is None and not os.environ.get("PYTEST_CURRENT_TEST"):
                seeds = _build_seed_demo_deals()
                for d in seeds:
                    self._deals[d["deal_id"]] = d
                all_deals = seeds

            if supplier_id:
                all_deals = [d for d in all_deals if d.get("supplier_id") == supplier_id]
            all_deals.sort(key=lambda d: str(d.get("updated_at") or d.get("created_at") or ""), reverse=True)
            return [dict(d) for d in all_deals]

    def project_deal_for_role(self, deal: dict[str, Any], role: str) -> dict[str, Any]:
        """Enforce strict identity masking until Escrow Lock."""
        unlocked = deal.get("status") in ("escrow_locked", "pickup_dispatched", "delivered")
        return {
            "deal_id": deal["deal_id"],
            "rfq_group_id": deal.get("rfq_group_id"),
            "session_id": deal.get("session_id"),
            "buyer_alias": deal["buyer_alias"],
            "supplier_id": deal["supplier_id"],
            "supplier_masked_name": deal["supplier_masked_name"],
            "supplier_real_name": deal["supplier_real_name"] if (unlocked or role == "seller") else None,
            "identity_unlocked": unlocked,
            "product": deal["product"],
            "product_name": deal["product_name"],
            "specs": list(deal.get("specs") or []),
            "quantity": float(deal["quantity"]),
            "unit": deal["unit"],
            "city": deal["city"],
            "zone_id": deal["zone_id"],
            "status": deal["status"],
            "list_unit_price": float(deal["list_unit_price"]),
            "quoted_unit_price": deal.get("quoted_unit_price"),
            "quoted_total_inr": deal.get("quoted_total_inr"),
            "platform_escrow_fee_inr": deal.get("platform_escrow_fee_inr"),
            "quoted_lead_time_days": deal.get("quoted_lead_time_days"),
            "stock_confirmed": bool(deal.get("stock_confirmed")),
            "escrow_ref": deal.get("escrow_ref"),
            "gate_pass_code": deal.get("gate_pass_code") if unlocked else None,
            "leakage_blocked_count": int(deal.get("leakage_blocked_count") or 0),
            "messages": list(deal.get("messages") or []),
            "created_at": deal.get("created_at"),
            "quoted_at": deal.get("quoted_at"),
            "escrow_locked_at": deal.get("escrow_locked_at"),
            "dispatched_at": deal.get("dispatched_at"),
            "delivered_at": deal.get("delivered_at"),
            "updated_at": deal.get("updated_at"),
            "is_demo_seed": bool(deal.get("is_demo_seed", False)),
        }

    def list_deals_with_raw(
        self, role: str = "buyer", supplier_id: str | None = None
    ) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        raw = self._load_all_deals(supplier_id=supplier_id)
        return [self.project_deal_for_role(d, role) for d in raw], raw

    def list_deals(self, role: str = "buyer", supplier_id: str | None = None) -> list[dict[str, Any]]:
        projected, _ = self.list_deals_with_raw(role=role, supplier_id=supplier_id)
        return projected

    def create_deal_room(
        self,
        *,
        supplier_id: str,
        product: str,
        product_name: str,
        specs: list[str],
        quantity: float,
        unit: str,
        city: str,
        initial_note: str | None = None,
        session_id: str | None = None,
        buyer_visitor_id: str | None = None,
        rfq_group_id: str | None = None,
    ) -> tuple[dict[str, Any], list[str]]:
        self._sync_remote_listings()
        with self._lock:
            listings_map = {item["id"]: item for item in self._merged_listings_locked()}
            supplier = listings_map.get(supplier_id)
            if not supplier:
                raise KeyError(f"Supplier {supplier_id} not found")
            if supplier.get("availability") == "unknown":
                raise ValueError("This supplier SKU is currently paused / stock unavailable.")

            qty = float(quantity)
            moq = float(supplier["moq"])
            cap = float(supplier["capacity"])
            if qty < moq or qty > cap:
                raise ValueError(f"Requested quantity ({qty:g}) must be within MOQ ({moq:g}) and capacity ({cap:g}).")

            clean_city, city_reasons = sanitize_deal_message(city or str(supplier["city"]))
            if not clean_city or city_reasons:
                clean_city = str(supplier["city"])

            # Always bind canonical product/unit from supplier record and sanitize specs against contact leakage
            canonical_specs = sorted(
                set(sanitize_metadata_list([str(s) for s in specs])) | set(supplier.get("specs") or [])
            )[:10]

            deal_id = f"MF-DEAL-{uuid.uuid4().hex[:6].upper()}"
            buyer_alias = masked_buyer_handle(buyer_visitor_id or session_id or deal_id)
            masked_sup = supplier.get("masked_code") or masked_supplier_handle(supplier_id, str(supplier["city"]))
            now = _now_iso()

            messages: list[dict[str, Any]] = []
            triggered: list[str] = []
            leakage_count = 0

            if initial_note and initial_note.strip():
                clean_note, triggered = sanitize_deal_message(initial_note)
                if triggered:
                    leakage_count += 1
                if clean_note:
                    messages.append(
                        {
                            "id": f"msg-{uuid.uuid4().hex[:8]}",
                            "sender_role": "buyer",
                            "sender_label": buyer_alias,
                            "text": clean_note,
                            "redacted": bool(triggered),
                            "reasons": triggered,
                            "created_at": now,
                        }
                    )

            deal = {
                "deal_id": deal_id,
                "rfq_group_id": rfq_group_id,
                "session_id": session_id,
                "buyer_alias": buyer_alias,
                "buyer_visitor_id": buyer_visitor_id,
                "supplier_id": supplier_id,
                "supplier_masked_name": masked_sup,
                "supplier_real_name": str(supplier["name"]),
                "product": str(supplier["product"]),
                "product_name": str(supplier["product_name"]),
                "specs": canonical_specs,
                "quantity": qty,
                "unit": str(supplier["unit"]),
                "city": clean_city,
                "zone_id": map_city_to_zone_id(clean_city),
                "status": "rfq_sent",
                "list_unit_price": float(supplier["unit_price"]),
                "quoted_unit_price": None,
                "quoted_total_inr": None,
                "platform_escrow_fee_inr": None,
                "quoted_lead_time_days": None,
                "stock_confirmed": False,
                "escrow_ref": None,
                "gate_pass_code": None,
                "leakage_blocked_count": leakage_count,
                "messages": messages,
                "created_at": now,
                "quoted_at": None,
                "escrow_locked_at": None,
                "dispatched_at": None,
                "delivered_at": None,
                "updated_at": now,
                "is_demo_seed": False,
            }
            self._deals[deal_id] = deal

        self._save_remote_deal(deal)
        _persist_telemetry_line("deal_created", {"deal_id": deal_id, "rfq_group_id": rfq_group_id, "supplier_id": supplier_id, "city": deal["city"], "quantity": qty})
        return self.project_deal_for_role(deal, "buyer"), triggered

    def broadcast_deal_rooms(
        self,
        *,
        supplier_ids: list[str],
        product: str,
        product_name: str,
        specs: list[str],
        quantity: float,
        unit: str,
        city: str,
        initial_note: str | None = None,
        session_id: str | None = None,
        buyer_visitor_id: str | None = None,
    ) -> tuple[str, list[dict[str, Any]], list[str]]:
        """Atomically validate ALL target suppliers upfront, then broadcast under one shared rfq_group_id."""
        unique_ids: list[str] = []
        for sid in supplier_ids:
            clean = sid.strip()
            if clean and clean not in unique_ids:
                unique_ids.append(clean)
        if not unique_ids:
            raise ValueError("Select at least one eligible supplier to broadcast.")
        if len(unique_ids) > 5:
            unique_ids = unique_ids[:5]

        self._sync_remote_listings()
        qty = float(quantity)
        group_id = f"RFQ-GRP-{uuid.uuid4().hex[:6].upper()}"
        created_raw: list[dict[str, Any]] = []
        all_reasons: list[str] = []

        with self._lock:
            listings_map = {item["id"]: item for item in self._merged_listings_locked()}
            # Upfront all-or-nothing validation (prevents partial orphan deals!)
            resolved_suppliers: list[dict[str, Any]] = []
            for sid in unique_ids:
                sup = listings_map.get(sid)
                if not sup:
                    raise KeyError(f"Supplier {sid} not found")
                if sup.get("availability") == "unknown":
                    raise ValueError(f"Supplier {sid} is currently paused / stock unavailable.")
                moq = float(sup["moq"])
                cap = float(sup["capacity"])
                if qty < moq or qty > cap:
                    raise ValueError(
                        f"Quantity ({qty:g}) is outside supplier {sid} bounds (MOQ {moq:g} – capacity {cap:g})."
                    )
                resolved_suppliers.append(sup)

            clean_note = ""
            if initial_note and initial_note.strip():
                clean_note, all_reasons = sanitize_deal_message(initial_note)

            now = _now_iso()
            for sup in resolved_suppliers:
                sid = str(sup["id"])
                clean_city, city_reasons = sanitize_deal_message(city or str(sup["city"]))
                if not clean_city or city_reasons:
                    clean_city = str(sup["city"])
                canonical_specs = sorted(
                    set(sanitize_metadata_list([str(s) for s in specs])) | set(sup.get("specs") or [])
                )[:10]
                deal_id = f"MF-DEAL-{uuid.uuid4().hex[:6].upper()}"
                buyer_alias = masked_buyer_handle(buyer_visitor_id or session_id or deal_id)
                masked_sup = sup.get("masked_code") or masked_supplier_handle(sid, str(sup["city"]))
                messages: list[dict[str, Any]] = []
                if clean_note:
                    messages.append(
                        {
                            "id": f"msg-{uuid.uuid4().hex[:8]}",
                            "sender_role": "buyer",
                            "sender_label": buyer_alias,
                            "text": clean_note,
                            "redacted": bool(all_reasons),
                            "reasons": list(all_reasons),
                            "created_at": now,
                        }
                    )
                deal = {
                    "deal_id": deal_id,
                    "rfq_group_id": group_id,
                    "session_id": session_id,
                    "buyer_alias": buyer_alias,
                    "buyer_visitor_id": buyer_visitor_id,
                    "supplier_id": sid,
                    "supplier_masked_name": masked_sup,
                    "supplier_real_name": str(sup["name"]),
                    "product": str(sup["product"]),
                    "product_name": str(sup["product_name"]),
                    "specs": canonical_specs,
                    "quantity": qty,
                    "unit": str(sup["unit"]),
                    "city": clean_city,
                    "zone_id": map_city_to_zone_id(clean_city),
                    "status": "rfq_sent",
                    "list_unit_price": float(sup["unit_price"]),
                    "quoted_unit_price": None,
                    "quoted_total_inr": None,
                    "platform_escrow_fee_inr": None,
                    "quoted_lead_time_days": None,
                    "stock_confirmed": False,
                    "escrow_ref": None,
                    "gate_pass_code": None,
                    "leakage_blocked_count": 1 if all_reasons else 0,
                    "messages": messages,
                    "created_at": now,
                    "quoted_at": None,
                    "escrow_locked_at": None,
                    "dispatched_at": None,
                    "delivered_at": None,
                    "updated_at": now,
                    "is_demo_seed": False,
                }
                self._deals[deal_id] = deal
                created_raw.append(deal)

        for deal in created_raw:
            self._save_remote_deal(deal)
            _persist_telemetry_line(
                "deal_created",
                {"deal_id": deal["deal_id"], "rfq_group_id": group_id, "supplier_id": deal["supplier_id"], "city": deal["city"], "quantity": qty},
            )
        return group_id, [self.project_deal_for_role(d, "buyer") for d in created_raw], all_reasons

    def cancel_deal_and_refund(self, deal_id: str, reason: str | None = None) -> dict[str, Any]:
        """Cancel a pre-pickup deal and issue instant simulated Escrow refund if already locked."""
        self._sync_remote_deals()
        with self._lock:
            existing = self._get_or_seed_deal_locked(deal_id)
            if existing["status"] in ("pickup_dispatched", "delivered", "cancelled"):
                raise ValueError(f"Deal cannot be cancelled once status is {existing['status']!r}.")
            deal = dict(existing)
            was_escrow = deal["status"] == "escrow_locked"
            now = _now_iso()
            messages = list(deal.get("messages") or [])
            clean_reason, _ = sanitize_deal_message(reason or "Buyer cancelled order before fleet pickup.")
            messages.append(
                {
                    "id": f"msg-{uuid.uuid4().hex[:8]}",
                    "sender_role": "system",
                    "sender_label": "MARKETFLOW ESCROW GUARD",
                    "text": (
                        f"Order cancelled pre-pickup. Simulated Escrow ({deal['escrow_ref']}) refunded in full to buyer. Reason: {clean_reason}"
                        if was_escrow
                        else f"RFQ Deal Room closed by buyer prior to Escrow Lock. Reason: {clean_reason}"
                    ),
                    "redacted": False,
                    "reasons": [],
                    "created_at": now,
                }
            )
            deal.update(
                {
                    "status": "cancelled",
                    "updated_at": now,
                    "messages": messages[-40:],
                }
            )
            self._deals[deal_id] = deal

        self._save_remote_deal(deal)
        _persist_telemetry_line("deal_cancelled", {"deal_id": deal_id, "escrow_refunded": was_escrow})
        return self.project_deal_for_role(deal, "buyer")

    def submit_seller_quote(
        self,
        deal_id: str,
        *,
        quoted_unit_price: float,
        lead_time_days: int,
        stock_confirmed: bool,
        note: str | None = None,
    ) -> tuple[dict[str, Any], list[str]]:
        self._sync_remote_deals()
        updated_listing: dict[str, Any] | None = None
        with self._lock:
            existing = self._get_or_seed_deal_locked(deal_id)
            if existing["status"] not in ("rfq_sent", "quoted"):
                raise ValueError(f"Cannot submit quote when deal status is {existing['status']!r}")

            deal = dict(existing)
            is_first_quote = deal.get("quoted_at") is None
            now = _now_iso()
            total_inr = round(float(quoted_unit_price) * float(deal["quantity"]), 2)
            escrow_fee = round(total_inr * ESCROW_FEE_RATE, 2)

            messages = list(deal.get("messages") or [])
            triggered: list[str] = []
            leakage_count = int(deal.get("leakage_blocked_count") or 0)

            default_msg = (
                f"Binding quote submitted: ₹{quoted_unit_price:g}/{deal['unit']} "
                f"(Total ₹{total_inr:,.0f}, {lead_time_days}d lead time, "
                f"{'stock verified ready' if stock_confirmed else 'made-to-order schedule'})."
            )
            raw_msg = note.strip() if note and note.strip() else default_msg
            clean_msg, triggered = sanitize_deal_message(raw_msg)
            if triggered:
                leakage_count += 1

            messages.append(
                {
                    "id": f"msg-{uuid.uuid4().hex[:8]}",
                    "sender_role": "seller",
                    "sender_label": deal["supplier_masked_name"],
                    "text": clean_msg,
                    "redacted": bool(triggered),
                    "reasons": triggered,
                    "created_at": now,
                }
            )

            created_dt = _parse_iso(deal.get("created_at"))
            response_seconds = (
                max(1.0, (datetime.now(timezone.utc) - created_dt).total_seconds())
                if created_dt
                else 45.0
            )

            deal.update(
                {
                    "status": "quoted",
                    "quoted_unit_price": float(quoted_unit_price),
                    "quoted_total_inr": total_inr,
                    "platform_escrow_fee_inr": escrow_fee,
                    "quoted_lead_time_days": int(lead_time_days),
                    "stock_confirmed": bool(stock_confirmed),
                    "leakage_blocked_count": leakage_count,
                    "messages": messages[-40:],
                    "quoted_at": deal.get("quoted_at") or now,
                    "updated_at": now,
                }
            )
            self._deals[deal_id] = deal
            # Prevent re-quote inflation: only record response telemetry on the FIRST quote!
            if is_first_quote:
                updated_listing = self._bump_seller_telemetry_locked(deal["supplier_id"], response_seconds=response_seconds)

        self._save_remote_deal(deal)
        if updated_listing:
            self._save_remote_listing(updated_listing)
        _persist_telemetry_line("seller_quoted", {"deal_id": deal_id, "supplier_id": deal["supplier_id"], "quoted_total_inr": total_inr, "leakage_blocked": bool(triggered)})
        return self.project_deal_for_role(deal, "seller"), triggered

    def post_deal_message(
        self,
        deal_id: str,
        *,
        sender_role: str,
        text: str,
    ) -> tuple[dict[str, Any], list[str]]:
        clean_text, triggered = sanitize_deal_message(text)
        if not clean_text:
            raise ValueError("Message cannot be empty.")

        self._sync_remote_deals()
        with self._lock:
            existing = self._get_or_seed_deal_locked(deal_id)
            if existing["status"] in ("cancelled", "delivered"):
                raise ValueError(f"Messaging is closed once deal status is {existing['status']!r}.")
            deal = dict(existing)
            now = _now_iso()
            messages = list(deal.get("messages") or [])
            leakage_count = int(deal.get("leakage_blocked_count") or 0) + (1 if triggered else 0)
            label = deal["buyer_alias"] if sender_role == "buyer" else deal["supplier_masked_name"]
            messages.append(
                {
                    "id": f"msg-{uuid.uuid4().hex[:8]}",
                    "sender_role": sender_role,
                    "sender_label": label,
                    "text": clean_text,
                    "redacted": bool(triggered),
                    "reasons": triggered,
                    "created_at": now,
                }
            )
            deal.update(
                {
                    "messages": messages[-40:],
                    "leakage_blocked_count": leakage_count,
                    "updated_at": now,
                }
            )
            self._deals[deal_id] = deal

        self._save_remote_deal(deal)
        return self.project_deal_for_role(deal, sender_role), triggered

    def lock_deal_escrow(self, deal_id: str) -> dict[str, Any]:
        """Atomically lock On-Platform Escrow & unlock NCR Gate Pass."""
        self._sync_remote_deals()
        with self._lock:
            existing = self._get_or_seed_deal_locked(deal_id)
            if existing["status"] != "quoted":
                raise ValueError("Escrow can only be locked after the seller submits a binding on-platform quote.")
            deal = dict(existing)
            now = _now_iso()
            escrow_ref = f"MF-ESC-{uuid.uuid4().hex[:6].upper()}"
            gate_pass = f"NCR-GP-{deal['zone_id']}{uuid.uuid4().hex[:3].upper()}"
            messages = list(deal.get("messages") or [])
            messages.append(
                {
                    "id": f"msg-{uuid.uuid4().hex[:8]}",
                    "sender_role": "system",
                    "sender_label": "MARKETFLOW ESCROW GUARD",
                    "text": (
                        f"Simulated On-Platform Escrow locked ({escrow_ref}) for ₹{deal['quoted_total_inr']:,.0f}. "
                        f"Verified factory identity & NCR Gate Pass ({gate_pass}) unlocked for Module 2 Dispatch."
                    ),
                    "redacted": False,
                    "reasons": [],
                    "created_at": now,
                }
            )
            deal.update(
                {
                    "status": "escrow_locked",
                    "escrow_ref": escrow_ref,
                    "gate_pass_code": gate_pass,
                    "escrow_locked_at": now,
                    "updated_at": now,
                    "messages": messages[-40:],
                }
            )
            self._deals[deal_id] = deal

        self._save_remote_deal(deal)
        _persist_telemetry_line("escrow_locked", {"deal_id": deal_id, "escrow_ref": escrow_ref, "total_inr": deal["quoted_total_inr"]})
        return self.project_deal_for_role(deal, "buyer")

    def advance_deal_fulfilment(self, deal_id: str, action: str) -> dict[str, Any]:
        self._sync_remote_deals()
        updated_listing: dict[str, Any] | None = None
        with self._lock:
            existing = self._get_or_seed_deal_locked(deal_id)
            deal = dict(existing)
            now = _now_iso()
            messages = list(deal.get("messages") or [])

            if action == "dispatch_pickup":
                if deal["status"] != "escrow_locked":
                    raise ValueError("Pickup dispatch requires Escrow Lock first.")
                deal["status"] = "pickup_dispatched"
                deal["dispatched_at"] = now
                messages.append(
                    {
                        "id": f"msg-{uuid.uuid4().hex[:8]}",
                        "sender_role": "system",
                        "sender_label": "NCR FLEET DISPATCH",
                        "text": f"Seller confirmed dock readiness. Assigned to MarketFlow Delhi NCR fleet corridor ({deal['zone_id']} · Gate Pass {deal['gate_pass_code']}).",
                        "redacted": False,
                        "reasons": [],
                        "created_at": now,
                    }
                )
            elif action == "confirm_delivery":
                if deal["status"] not in ("escrow_locked", "pickup_dispatched"):
                    raise ValueError("Delivery confirmation requires locked Escrow or active pickup.")
                deal["status"] = "delivered"
                deal["delivered_at"] = now
                messages.append(
                    {
                        "id": f"msg-{uuid.uuid4().hex[:8]}",
                        "sender_role": "system",
                        "sender_label": "MARKETFLOW ESCROW GUARD",
                        "text": f"Buyer verified goods delivery. Escrow ({deal['escrow_ref']}) released to seller & verified fulfilment score updated.",
                        "redacted": False,
                        "reasons": [],
                        "created_at": now,
                    }
                )
                updated_listing = self._bump_seller_telemetry_locked(deal["supplier_id"], fulfilment_completed=True)
            else:
                raise ValueError(f"Unsupported fulfilment action: {action}")

            deal["updated_at"] = now
            deal["messages"] = messages[-40:]
            self._deals[deal_id] = deal

        self._save_remote_deal(deal)
        if updated_listing:
            self._save_remote_listing(updated_listing)
        return self.project_deal_for_role(deal, "buyer")

    def marketplace_summary(
        self,
        *,
        listings: list[dict[str, Any]] | None = None,
        deals: list[dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        active_listings = listings if listings is not None else self.get_merged_listings_raw()
        active_deals = deals if deals is not None else self._load_all_deals()
        escrow_gmv = sum(
            float(d.get("quoted_total_inr") or 0.0)
            for d in active_deals
            if d.get("status") in ("escrow_locked", "pickup_dispatched", "delivered")
        )
        leakage_blocked = sum(int(d.get("leakage_blocked_count") or 0) for d in active_deals)
        return {
            "total_listings": len(active_listings),
            "live_seller_listings": sum(1 for item in active_listings if item.get("is_live_seller")),
            "total_deals": len(active_deals),
            "awaiting_seller_quote": sum(1 for d in active_deals if d.get("status") == "rfq_sent"),
            "quoted_awaiting_escrow": sum(1 for d in active_deals if d.get("status") == "quoted"),
            "escrow_protected_orders": sum(
                1 for d in active_deals if d.get("status") in ("escrow_locked", "pickup_dispatched", "delivered")
            ),
            "escrow_gmv_inr": round(escrow_gmv, 2),
            "leakage_attempts_blocked": leakage_blocked,
            "escrow_fee_rate": ESCROW_FEE_RATE,
        }


MARKETPLACE = TwoSidedMarketplaceService()
