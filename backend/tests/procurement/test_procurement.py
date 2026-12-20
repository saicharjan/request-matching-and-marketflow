from fastapi.testclient import TestClient

from app.main import app
from app.modules.procurement.metrics import evaluate_procurement
from app.modules.procurement.ranking import normalize_weights


client = TestClient(app)


def test_health_endpoint():
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["service"] == "marketflow-api"


def test_all_buyer_evaluation_profiles():
    report = evaluate_procurement()
    assert report["cases_evaluated"] == 25
    assert report["extraction_accuracy"] == 1.0
    assert report["recall_at_5"] == 1.0
    for case in report["case_results"]:
        assert case["actual_status"] == case["expected_status"], case
        if case["actual_status"] == "no_match":
            assert case["diagnostic"], f"Missing no_match diagnostic for {case['id']}"

    by_id = {c["id"]: c for c in report["case_results"]}
    assert "Unit mismatch" in by_id["E11"]["diagnostic"]
    assert "minimum MOQ" in by_id["E16"]["diagnostic"]
    assert "exceeds max available" in by_id["E20"]["diagnostic"]
    assert "Delhi NCR" in by_id["E18"]["diagnostic"]


def test_multiturn_clarification_and_mind_change():
    r1 = client.post("/api/v1/procurement/match", json={"text": "Need 500 kg pp granules", "session_id": "s-test"})
    assert r1.status_code == 200
    d1 = r1.json()
    assert d1["status"] == "clarify"
    assert "delhi ncr" in d1["question"].lower()

    # Buyer changes mind during clarification
    r2 = client.post(
        "/api/v1/procurement/match",
        json={"text": "Actually make it Faridabad and corrugated boxes 500 pieces", "session_id": "s-test"},
    )
    assert r2.status_code == 200
    d2 = r2.json()
    assert d2["status"] == "matches"
    assert d2["extracted"]["product"] == "corrugated-boxes"
    assert d2["extracted"]["city"] == "Faridabad"
    assert d2["matches"][0]["id"] == "S14"


def test_weights_shift_ranking_and_feedback():
    reliable_res = client.post(
        "/api/v1/procurement/match",
        json={
            "text": "Need 500 kg food-grade PP granules in Delhi",
            "weights": {"price": 0.05, "reliability": 0.45, "quality": 0.30, "availability": 0.20},
        },
    ).json()
    cheap_res = client.post(
        "/api/v1/procurement/match",
        json={
            "text": "Need 500 kg food-grade PP granules in Delhi",
            "weights": {"price": 0.80, "availability": 0.05, "reliability": 0.05, "quality": 0.05, "delivery": 0.03, "response": 0.01, "product": 0.01},
        },
    ).json()

    assert reliable_res["matches"][0]["id"] in {"S1", "S11"}
    assert cheap_res["matches"][0]["id"] == "S2"

    fb = client.post(
        "/api/v1/procurement/feedback",
        json={"session_id": reliable_res["session_id"], "supplier_id": reliable_res["matches"][0]["id"], "action": "quoted"},
    )
    assert fb.status_code == 200
    assert fb.json()["recorded"] is True

    analytics = client.get("/api/v1/procurement/analytics")
    assert analytics.status_code == 200
    assert analytics.json()["live"]["buyer_conversion_rate"] > 0.0


def test_normalize_weights_validation():
    try:
        normalize_weights({"unknown": 0.5})
        assert False, "Expected ValueError"
    except ValueError:
        pass
    try:
        normalize_weights({"price": -0.1})
        assert False, "Expected ValueError"
    except ValueError:
        pass


def test_stateless_signed_session_token_across_cold_container():
    from app.shared.store import STORE

    r1 = client.post(
        "/api/v1/procurement/match",
        json={"text": "Need 25 sheets 6061 2mm aluminum sheet"},
    )
    assert r1.status_code == 200
    d1 = r1.json()
    assert d1["status"] == "clarify"
    assert d1["session_token"]

    STORE.clear()

    r2 = client.post(
        "/api/v1/procurement/match",
        json={
            "text": "Deliver to Gurugram",
            "session_id": d1["session_id"],
            "session_token": d1["session_token"],
        },
    )
    assert r2.status_code == 200
    d2 = r2.json()
    assert d2["status"] == "matches"
    assert d2["extracted"]["product"] == "aluminum-sheet"
    assert d2["extracted"]["quantity"] == 25
    assert d2["extracted"]["city"] == "Gurugram"
    assert d2["matches"][0]["id"] == "S21"


def test_tampered_or_missing_session_token_graceful_fallback():
    from app.shared.store import STORE

    STORE.clear()
    r = client.post(
        "/api/v1/procurement/match",
        json={
            "text": "Deliver to Noida",
            "session_id": "cold-session-123",
            "session_token": "tampered.invalid.signature",
        },
    )
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "clarify"
    assert body["session_id"] == "cold-session-123"


def test_cold_start_procurement_analytics():
    res = client.get("/api/v1/procurement/analytics")
    assert res.status_code == 200
    data = res.json()
    assert data["live"]["mode"] == "cold_start_baseline"
    assert data["benchmark"]["cases_evaluated"] == 25
    assert data["live"]["match_acceptance_rate"] > 0.0


def test_admin_login_and_rbac_protected_telemetry_export(monkeypatch):
    monkeypatch.setenv("MARKETFLOW_ADMIN_KEY", "s3cret-admin")

    m = client.post(
        "/api/v1/procurement/match",
        json={"text": "Need 500 kg food-grade PP granules in Noida"},
    ).json()
    client.post(
        "/api/v1/procurement/feedback",
        json={"session_id": m["session_id"], "supplier_id": "S1", "action": "quoted"},
    )
    client.post(
        "/api/v1/telemetry/event",
        json={"visitor_id": "visitor-abc123", "event": "page_view", "path": "/procurement"},
    )

    # Public status must not leak counts or customer info
    pub = client.get("/api/v1/telemetry/status").json()
    assert pub["healthy"] is True
    assert pub["region"] == "Delhi NCR"
    assert "counts" not in pub

    # Unauthenticated export & session check must fail with 401
    assert client.get("/api/v1/telemetry/export").status_code == 401
    assert client.get("/api/v1/telemetry/admin/session").status_code == 401
    assert client.post("/api/v1/telemetry/admin/login", json={"admin_key": "wrong-key"}).status_code == 401

    # Valid admin login issues Bearer token that unlocks session & export
    login = client.post("/api/v1/telemetry/admin/login", json={"admin_key": "s3cret-admin"})
    assert login.status_code == 200
    token = login.json()["admin_token"]

    sess = client.get("/api/v1/telemetry/admin/session", headers={"Authorization": f"Bearer {token}"})
    assert sess.status_code == 200
    assert sess.json()["instance_counts"]["client_events"] == 1

    exp = client.get("/api/v1/telemetry/export", headers={"Authorization": f"Bearer {token}"})
    assert exp.status_code == 200
    body = exp.json()
    assert body["counts"]["match_events"] >= 1
    assert body["counts"]["feedback"] >= 1
    assert body["match_events"][-1]["query_text"] == "Need 500 kg food-grade PP granules in Noida"

    # On Vercel without MARKETFLOW_ADMIN_KEY configured, fails closed (503)
    monkeypatch.delenv("MARKETFLOW_ADMIN_KEY")
    monkeypatch.setenv("VERCEL", "1")
    assert client.get("/api/v1/telemetry/export").status_code == 503


def test_security_headers_payload_guard_and_admin_bruteforce_lockout(monkeypatch):
    from app.shared.security import ADMIN_LOGIN_LIMITER, API_RATE_LIMITER

    ADMIN_LOGIN_LIMITER.reset_all()
    API_RATE_LIMITER.reset_all()
    monkeypatch.setenv("MARKETFLOW_ADMIN_KEY", "hardened-secret-key")

    # 1. OWASP security headers present on API responses + no-store on telemetry
    st = client.get("/api/v1/telemetry/status")
    assert st.status_code == 200
    assert st.headers.get("x-content-type-options") == "nosniff"
    assert st.headers.get("x-frame-options") == "DENY"
    assert "no-store" in (st.headers.get("cache-control") or "")

    # 2. Oversized payload (> 64 KB) rejected with 413
    oversized = {"text": "A" * 70_000}
    big_res = client.post("/api/v1/procurement/match", json=oversized)
    assert big_res.status_code == 413

    # 3. Brute-force admin login triggers 429 lockout after 5 bad tries
    for _ in range(5):
        r = client.post("/api/v1/telemetry/admin/login", json={"admin_key": "bad-attempt"})
        assert r.status_code == 401
    locked = client.post("/api/v1/telemetry/admin/login", json={"admin_key": "hardened-secret-key"})
    assert locked.status_code == 429
    assert "retry-after" in {k.lower() for k in locked.headers.keys()}

    # 3b. Rotating forged X-Forwarded-For MUST NOT bypass local lockout
    forged = client.post(
        "/api/v1/telemetry/admin/login",
        json={"admin_key": "hardened-secret-key"},
        headers={"X-Forwarded-For": "203.0.113.99"},
    )
    assert forged.status_code == 429

    # 3c. Raw x-admin-key on /admin/session MUST also enforce lockout (prevents brute-force bypass)
    ADMIN_LOGIN_LIMITER.reset_all()
    for i in range(5):
        r = client.get("/api/v1/telemetry/admin/session", headers={"x-admin-key": f"guess-{i}"})
        assert r.status_code == 401
    blocked_header = client.get(
        "/api/v1/telemetry/admin/session", headers={"x-admin-key": "hardened-secret-key"}
    )
    assert blocked_header.status_code == 429

    # 3d. FastAPI emits strict API CSP header directly
    h = client.get("/health")
    assert h.status_code == 200
    assert h.json()["version"] == "0.3.0"
    assert "default-src 'none'" in h.headers.get("content-security-policy", "")

    ADMIN_LOGIN_LIMITER.reset_all()
