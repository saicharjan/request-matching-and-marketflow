from fastapi.testclient import TestClient

from app.main import app
from app.modules.marketplace.anti_leakage import REDACTED_TAG, sanitize_deal_message
from app.modules.marketplace.service import MARKETPLACE
from app.shared.security import API_RATE_LIMITER


client = TestClient(app)


def test_anti_leakage_redacts_phones_emails_upi_whatsapp_but_preserves_specs():
    # Normal industrial specs must NOT be falsely redacted
    clean, reasons = sanitize_deal_message("Need 1500 kg SS304 2mm sheets delivered in Okhla by 2026")
    assert reasons == []
    assert "1500 kg" in clean
    assert "SS304" in clean

    # Phone, email, UPI, WhatsApp, spelled-out numbers, and URLs MUST be blocked
    dirty = (
        "WhatsApp me at +91 98765-43210 or email sales@factory.in, "
        "pay via vendor@okhdfcbank or visit https://wa.me/919876543210 or call nine eight seven six five four"
    )
    redacted, triggered = sanitize_deal_message(dirty)
    assert "98765" not in redacted
    assert "sales@factory.in" not in redacted
    assert "vendor@okhdfcbank" not in redacted
    assert "wa.me" not in redacted
    assert "whatsapp" not in redacted.lower()
    # Zero-width chars, spaced digits, and "at/dot" email obfuscation MUST ALSO be caught!
    evasion = "Call 98765\u200b43210 or 98 7654 3210 or 9 8 7 6 5 4 3 2 1 0 or mail sales at factory dot com or what\u200bsapp"
    ev_clean, ev_reasons = sanitize_deal_message(evasion)
    assert "98765" not in ev_clean
    assert "7654" not in ev_clean
    assert "factory dot com" not in ev_clean.lower()
    assert "whatsapp" not in ev_clean.lower()
    assert len(ev_reasons) >= 3


def test_full_two_sided_seller_listing_to_masked_deal_escrow_and_fulfilment():
    MARKETPLACE.clear()
    API_RATE_LIMITER.reset_all()

    # 1. Seller publishes a brand-new live Delhi NCR product listing
    create_sku = client.post(
        "/api/v1/marketplace/seller/listings",
        json={
            "name": "Bawana Precision Polymers Pvt Ltd",
            "product": "pp-granules",
            "specs": ["food-grade", "virgin"],
            "moq": 250,
            "capacity": 8000,
            "availability": "available",
            "unit_price": 109.0,
            "unit": "kg",
            "city": "Bawana",
            "serviceable": ["Bawana", "Delhi", "Noida"],
            "lead_time_days": 1,
        },
    )
    assert create_sku.status_code == 200
    sku = create_sku.json()["listing"]
    assert sku["is_live_seller"] is True
    seller_id = sku["id"]

    # 2. Buyer searches via Module 1 -> newly published live seller MUST immediately match!
    match_res = client.post(
        "/api/v1/procurement/match",
        json={"text": "Need 500 kg food-grade virgin PP granules in Noida"},
    )
    assert match_res.status_code == 200
    matches = match_res.json()["matches"]
    matched_ids = [m["id"] for m in matches]
    assert seller_id in matched_ids
    live_match = next(m for m in matches if m["id"] == seller_id)
    assert live_match["is_live_seller"] is True
    assert "VERIFIED-" in live_match["masked_name"]
    # Real legal name MUST be masked on public buyer match & catalog endpoints pre-Escrow
    assert live_match["name"] == live_match["masked_name"]
    cat_items = client.get("/api/v1/procurement/catalog").json()["suppliers"]
    live_cat = next(c for c in cat_items if c["id"] == seller_id)
    assert "VERIFIED-" in live_cat["name"]
    assert "owner_email" not in live_cat

    # Public seller listing endpoint MUST NEVER leak owner_email
    all_listings = client.get("/api/v1/marketplace/seller/listings").json()["listings"]
    assert all("owner_email" not in item for item in all_listings)

    # Below-MOQ deal creation MUST fail with 422
    bad_qty = client.post(
        "/api/v1/marketplace/deals",
        json={
            "supplier_id": seller_id,
            "product": "pp-granules",
            "product_name": "PP granules",
            "specs": ["food-grade"],
            "quantity": 10,
            "unit": "kg",
            "city": "Noida",
        },
    )
    assert bad_qty.status_code == 422

    # 3. Buyer opens Masked On-Platform Deal Room (attempts phone leakage -> blocked!)
    deal_res = client.post(
        "/api/v1/marketplace/deals",
        json={
            "supplier_id": seller_id,
            "product": "pp-granules",
            "product_name": "PP granules",
            "specs": ["food-grade", "virgin"],
            "quantity": 500,
            "unit": "kg",
            "city": "Noida",
            "initial_note": "Urgent 500 kg needed, call me on 9811122334",
            "buyer_visitor_id": "test-buyer-001",
        },
    )
    assert deal_res.status_code == 200
    deal_payload = deal_res.json()
    assert deal_payload["leakage_shield_triggered"] is True
    deal = deal_payload["deal"]
    deal_id = deal["deal_id"]
    # Real supplier name & gate pass MUST stay strictly hidden before Escrow Lock!
    assert deal["supplier_real_name"] is None
    assert deal["identity_unlocked"] is False
    assert deal["gate_pass_code"] is None
    assert deal["leakage_blocked_count"] == 1
    assert "9811122334" not in deal["messages"][0]["text"]

    # 4. Seller sees inquiry in Quote Inbox and submits Binding On-Platform Quote (tries email leak -> blocked!)
    inbox = client.get(f"/api/v1/marketplace/deals?role=seller&supplier_id={seller_id}")
    assert inbox.status_code == 200
    assert any(d["deal_id"] == deal_id for d in inbox.json()["deals"])

    quote_res = client.post(
        f"/api/v1/marketplace/deals/{deal_id}/quote",
        json={
            "quoted_unit_price": 107.5,
            "lead_time_days": 1,
            "stock_confirmed": True,
            "note": "Ready in Bawana bay. Direct mail: boss@bawana.in for cash discount.",
        },
    )
    assert quote_res.status_code == 200
    assert quote_res.json()["leakage_shield_triggered"] is True
    quoted = quote_res.json()["deal"]
    assert quoted["status"] == "quoted"
    assert quoted["quoted_total_inr"] == 53750.0
    assert quoted["platform_escrow_fee_inr"] == 806.25
    assert quoted["leakage_blocked_count"] == 2
    assert "boss@bawana.in" not in quoted["messages"][-1]["text"]

    # Re-quoting the same deal MUST NOT inflate observed_quotes count
    requote = client.post(
        f"/api/v1/marketplace/deals/{deal_id}/quote",
        json={
            "quoted_unit_price": 106.0,
            "lead_time_days": 1,
            "stock_confirmed": True,
            "note": "Updated best rate.",
        },
    )
    assert requote.status_code == 200
    sku_after_requote = next(
        item for item in client.get("/api/v1/marketplace/seller/listings").json()["listings"] if item["id"] == seller_id
    )
    assert sku_after_requote["observed_quotes"] == 1

    # 5. Buyer locks On-Platform Escrow -> ONLY NOW real supplier name & NCR Gate Pass unlock!
    escrow_res = client.post(f"/api/v1/marketplace/deals/{deal_id}/escrow")
    assert escrow_res.status_code == 200
    locked = escrow_res.json()["deal"]
    assert locked["status"] == "escrow_locked"
    assert locked["identity_unlocked"] is True
    assert locked["supplier_real_name"] == "Bawana Precision Polymers Pvt Ltd"
    assert locked["escrow_ref"].startswith("MF-ESC-")
    assert locked["gate_pass_code"].startswith("NCR-GP-")

    # 6. Seller dispatches pickup -> Buyer confirms delivery -> observed reliability updates!
    disp_res = client.post(
        f"/api/v1/marketplace/deals/{deal_id}/fulfil",
        json={"action": "dispatch_pickup"},
    )
    assert disp_res.status_code == 200
    assert disp_res.json()["deal"]["status"] == "pickup_dispatched"

    deliv_res = client.post(
        f"/api/v1/marketplace/deals/{deal_id}/fulfil",
        json={"action": "confirm_delivery"},
    )
    assert deliv_res.status_code == 200
    assert deliv_res.json()["deal"]["status"] == "delivered"

    # Verify observed quotes & fulfilments updated on seller listing
    listings = client.get("/api/v1/marketplace/seller/listings").json()["listings"]
    updated_sku = next(item for item in listings if item["id"] == seller_id)
    assert updated_sku["observed_quotes"] >= 1
    assert updated_sku["observed_fulfilments"] >= 1

    # 7. Seller pauses stock via PATCH availability -> excluded from next Buyer match!
    patch_res = client.patch(
        f"/api/v1/marketplace/seller/listings/{seller_id}/availability",
        json={"availability": "unknown"},
    )
    assert patch_res.status_code == 200
    after_pause = client.post(
        "/api/v1/procurement/match",
        json={"text": "Need 500 kg food-grade virgin PP granules in Noida"},
    )
    assert seller_id not in [m["id"] for m in after_pause.json()["matches"]]

    MARKETPLACE.clear()
