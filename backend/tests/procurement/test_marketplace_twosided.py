from fastapi import HTTPException
from fastapi.testclient import TestClient
import pytest

from app.main import app
from app.modules.marketplace.anti_leakage import REDACTED_TAG, sanitize_deal_message
from app.modules.marketplace.seller_auth import SELLER_ACCOUNTS, verify_seller_token
from app.modules.marketplace.service import MARKETPLACE
from app.shared.security import API_RATE_LIMITER, SELLER_LOGIN_LIMITER, SELLER_REGISTER_LIMITER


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
    assert REDACTED_TAG in redacted
    assert len(triggered) >= 4

    # Zero-width chars, spaced digits, and "at/dot" email obfuscation MUST ALSO be caught!
    evasion = "Call 98765\u200b43210 or 98 7654 3210 or 9 8 7 6 5 4 3 2 1 0 or mail sales at factory dot com or what\u200bsapp"
    ev_clean, ev_reasons = sanitize_deal_message(evasion)
    assert "98765" not in ev_clean
    assert "7654" not in ev_clean
    assert "factory dot com" not in ev_clean.lower()
    assert "whatsapp" not in ev_clean.lower()
    assert len(ev_reasons) >= 3


def test_seller_auth_rbac_registration_login_and_bruteforce_lockout():
    SELLER_ACCOUNTS.clear()
    SELLER_LOGIN_LIMITER.reset_all()
    SELLER_REGISTER_LIMITER.reset_all()
    API_RATE_LIMITER.reset_all()

    # 1. Unauthenticated requests to Seller endpoints MUST return 401 (including /seller/listings!)
    assert client.get("/api/v1/marketplace/seller/session").status_code == 401
    assert client.get("/api/v1/marketplace/seller/listings").status_code == 401
    assert client.get("/api/v1/marketplace/deals?role=seller").status_code == 401
    # Non-ASCII Bearer token MUST raise HTTPException 401 cleanly (never 500 UnicodeEncodeError!)
    with pytest.raises(HTTPException) as exc_info:
        verify_seller_token("Bearer é.sig")
    assert exc_info.value.status_code == 401
    assert (
        client.post(
            "/api/v1/marketplace/seller/listings",
            json={
                "name": "Unauth Factory",
                "product": "pp-granules",
                "specs": ["food-grade"],
                "moq": 100,
                "capacity": 2000,
                "availability": "available",
                "unit_price": 110,
                "unit": "kg",
                "city": "Okhla",
                "lead_time_days": 2,
            },
        ).status_code
        == 401
    )

    # 2. Seller registration validates GSTIN & issues signed Bearer seller_token
    bad_gstin = client.post(
        "/api/v1/marketplace/seller/register",
        json={
            "email": "ops@okhlapolymers.in",
            "password": "StrongPassword123",
            "factory_name": "Okhla Precision Polymers",
            "gstin": "INVALIDGSTIN123",
            "hub_city": "Okhla",
        },
    )
    assert bad_gstin.status_code == 422

    reg = client.post(
        "/api/v1/marketplace/seller/register",
        json={
            "email": "ops@okhlapolymers.in",
            "password": "StrongPassword123",
            "factory_name": "Okhla Precision Polymers",
            "gstin": "07AABCO1234F1Z5",
            "hub_city": "Okhla",
        },
    )
    assert reg.status_code == 200
    reg_body = reg.json()
    assert reg_body["authenticated"] is True
    token = reg_body["seller_token"]
    assert reg_body["seller"]["gstin"] == "07AABCO1234F1Z5"

    # Session check succeeds with Bearer token
    sess = client.get("/api/v1/marketplace/seller/session", headers={"Authorization": f"Bearer {token}"})
    assert sess.status_code == 200
    assert sess.json()["seller"]["factory_name"] == "Okhla Precision Polymers"

    # 3. 4 failed attempts + demo:true MUST NOT reset real password brute-force counter!
    for _ in range(4):
        r = client.post(
            "/api/v1/marketplace/seller/login",
            json={"email": "ops@okhlapolymers.in", "password": "wrong-password"},
        )
        assert r.status_code == 401
    demo_probe = client.post("/api/v1/marketplace/seller/login", json={"demo": True})
    assert demo_probe.status_code == 200
    # 5th bad attempt MUST lock out even after demo login!
    fifth = client.post(
        "/api/v1/marketplace/seller/login",
        json={"email": "ops@okhlapolymers.in", "password": "wrong-password"},
    )
    assert fifth.status_code == 401
    locked = client.post(
        "/api/v1/marketplace/seller/login",
        json={"email": "ops@okhlapolymers.in", "password": "StrongPassword123"},
    )
    assert locked.status_code == 429
    assert "retry-after" in {k.lower() for k in locked.headers.keys()}
    SELLER_LOGIN_LIMITER.reset_all()

    # 4. Horizontal Privilege Escalation (IDOR) MUST be blocked with 403!
    custom_headers = {"Authorization": f"Bearer {token}"}
    # Custom seller CANNOT pause demo SKU S1 or hijack it via POST /seller/listings!
    assert (
        client.patch(
            "/api/v1/marketplace/seller/listings/S1/availability",
            headers=custom_headers,
            json={"availability": "unknown"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/marketplace/seller/listings",
            headers=custom_headers,
            json={
                "id": "S1",
                "name": "Hijack Attempt",
                "product": "pp-granules",
                "specs": ["food-grade"],
                "moq": 100,
                "capacity": 2000,
                "availability": "available",
                "unit_price": 50,
                "unit": "kg",
                "city": "Okhla",
                "lead_time_days": 1,
            },
        ).status_code
        == 403
    )
    # Custom seller CANNOT view unowned supplier S1 deals or unmasked competitor names
    assert client.get("/api/v1/marketplace/deals?role=seller&supplier_id=S1", headers=custom_headers).status_code == 403
    scoped_list = client.get("/api/v1/marketplace/seller/listings", headers=custom_headers).json()["listings"]
    s1_view = next(item for item in scoped_list if item["id"] == "S1")
    assert s1_view["owned"] is False
    assert s1_view["name"].startswith("VERIFIED-")

    # 5. Live corrugated box listing with plural "pieces" normalizes to "piece" and matches Module 1!
    box_sku = client.post(
        "/api/v1/marketplace/seller/listings",
        headers=custom_headers,
        json={
            "name": "Okhla Precision Polymers",
            "product": "corrugated-boxes",
            "specs": ["5-ply"],
            "moq": 500,
            "capacity": 10000,
            "availability": "available",
            "unit_price": 38.5,
            "unit": "pieces",
            "city": "Okhla",
            "serviceable": ["Okhla", "Delhi"],
            "lead_time_days": 2,
        },
    )
    assert box_sku.status_code == 200
    assert box_sku.json()["listing"]["unit"] == "piece"
    box_match = client.post("/api/v1/procurement/match", json={"text": "Need 1000 5-ply corrugated boxes in Okhla"})
    assert box_sku.json()["listing"]["id"] in [m["id"] for m in box_match.json()["matches"]]

    # Valid login works after lockout reset
    ok_login = client.post(
        "/api/v1/marketplace/seller/login",
        json={"email": "ops@okhlapolymers.in", "password": "StrongPassword123"},
    )
    assert ok_login.status_code == 200
    assert ok_login.json()["authenticated"] is True
    SELLER_ACCOUNTS.clear()
    SELLER_REGISTER_LIMITER.reset_all()


def test_full_two_sided_seller_listing_broadcast_escrow_refund_and_fulfilment():
    MARKETPLACE.clear()
    SELLER_ACCOUNTS.clear()
    API_RATE_LIMITER.reset_all()
    SELLER_LOGIN_LIMITER.reset_all()

    # Authenticate via Demo Seller Factory login
    login_res = client.post("/api/v1/marketplace/seller/login", json={"demo": True})
    assert login_res.status_code == 200
    seller_headers = {"Authorization": f"Bearer {login_res.json()['seller_token']}"}

    # 1. Authenticated Seller publishes a brand-new live Delhi NCR product listing
    create_sku = client.post(
        "/api/v1/marketplace/seller/listings",
        headers=seller_headers,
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

    # 2. Buyer searches via Module 1 -> newly published live seller MUST immediately match (masked!)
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
    assert live_match["name"] == live_match["masked_name"]
    assert "VERIFIED-" in live_match["masked_name"]

    # Buyer catalog & public listings must never leak real names or owner_email
    cat_items = client.get("/api/v1/procurement/catalog").json()["suppliers"]
    live_cat = next(c for c in cat_items if c["id"] == seller_id)
    assert "VERIFIED-" in live_cat["name"]
    all_listings = client.get("/api/v1/marketplace/seller/listings", headers=seller_headers).json()["listings"]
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

    # 3. Buyer broadcasts Reverse-Auction Masked RFQ to top 2 eligible suppliers simultaneously!
    broadcast_targets = [seller_id] + [m["id"] for m in matches if m["id"] != seller_id][:1]
    bcast = client.post(
        "/api/v1/marketplace/deals/broadcast",
        json={
            "supplier_ids": broadcast_targets,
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
    assert bcast.status_code == 200
    bcast_json = bcast.json()
    assert bcast_json["rfq_group_id"].startswith("RFQ-GRP-")
    assert bcast_json["count"] == len(broadcast_targets)
    assert bcast_json["leakage_shield_triggered"] is True

    deal = next(d for d in bcast_json["deals"] if d["supplier_id"] == seller_id)
    deal_id = deal["deal_id"]
    assert deal["supplier_real_name"] is None
    assert deal["identity_unlocked"] is False
    assert deal["gate_pass_code"] is None
    assert deal["leakage_blocked_count"] == 1
    assert "9811122334" not in deal["messages"][0]["text"]

    # 4. Authenticated Seller sees inquiry in Quote Inbox and submits Binding Quote (email leak blocked!)
    inbox = client.get(f"/api/v1/marketplace/deals?role=seller&supplier_id={seller_id}", headers=seller_headers)
    assert inbox.status_code == 200
    assert any(d["deal_id"] == deal_id for d in inbox.json()["deals"])

    quote_res = client.post(
        f"/api/v1/marketplace/deals/{deal_id}/quote",
        headers=seller_headers,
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
        headers=seller_headers,
        json={"quoted_unit_price": 106.0, "lead_time_days": 1, "stock_confirmed": True, "note": "Updated best rate."},
    )
    assert requote.status_code == 200
    sku_after_requote = next(
        item
        for item in client.get("/api/v1/marketplace/seller/listings", headers=seller_headers).json()["listings"]
        if item["id"] == seller_id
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

    # Secondary broadcasted deal can be cleanly cancelled pre-pickup
    if len(bcast_json["deals"]) > 1:
        other_id = next(d["deal_id"] for d in bcast_json["deals"] if d["deal_id"] != deal_id)
        cancel_res = client.post(f"/api/v1/marketplace/deals/{other_id}/cancel", json={"reason": "Selected lower bid"})
        assert cancel_res.status_code == 200
        assert cancel_res.json()["deal"]["status"] == "cancelled"

    # 6. Authenticated Seller dispatches pickup -> Buyer confirms delivery -> observed reliability updates!
    disp_res = client.post(
        f"/api/v1/marketplace/deals/{deal_id}/fulfil",
        headers=seller_headers,
        json={"action": "dispatch_pickup"},
    )
    assert disp_res.status_code == 200
    assert disp_res.json()["deal"]["status"] == "pickup_dispatched"

    # Cannot cancel once pickup is dispatched!
    assert client.post(f"/api/v1/marketplace/deals/{deal_id}/cancel").status_code == 422

    deliv_res = client.post(
        f"/api/v1/marketplace/deals/{deal_id}/fulfil",
        json={"action": "confirm_delivery"},
    )
    assert deliv_res.status_code == 200
    assert deliv_res.json()["deal"]["status"] == "delivered"

    listings = client.get("/api/v1/marketplace/seller/listings", headers=seller_headers).json()["listings"]
    updated_sku = next(item for item in listings if item["id"] == seller_id)
    assert updated_sku["observed_quotes"] == 1
    assert updated_sku["observed_fulfilments"] == 1

    # Messaging a delivered deal MUST return 422
    assert (
        client.post(
            f"/api/v1/marketplace/deals/{deal_id}/messages",
            json={"sender_role": "buyer", "text": "Late message"},
        ).status_code
        == 422
    )

    # 7. Authenticated Seller pauses stock -> excluded from next Buyer match!
    patch_res = client.patch(
        f"/api/v1/marketplace/seller/listings/{seller_id}/availability",
        headers=seller_headers,
        json={"availability": "unknown"},
    )
    assert patch_res.status_code == 200
    after_pause = client.post(
        "/api/v1/procurement/match",
        json={"text": "Need 500 kg food-grade virgin PP granules in Noida"},
    )
    assert seller_id not in [m["id"] for m in after_pause.json()["matches"]]

    MARKETPLACE.clear()
    SELLER_ACCOUNTS.clear()
