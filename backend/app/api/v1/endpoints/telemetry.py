import base64
import hashlib
import hmac
import json
import os
import time
from datetime import datetime, timezone
from typing import Any, Literal

from fastapi import APIRouter, Header, HTTPException, Request
from pydantic import BaseModel, Field, field_validator

from app.modules.marketplace.seller_auth import SELLER_ACCOUNTS
from app.modules.marketplace.service import MARKETPLACE
from app.shared.security import ADMIN_LOGIN_LIMITER, client_ip_from_request
from app.shared.store import STORE, supabase_ping


router = APIRouter(prefix="/api/v1/telemetry", tags=["Telemetry"])

_LOCAL_FALLBACK_ADMIN_KEY = "marketflow-local-admin"


class ClientEvent(BaseModel):
    visitor_id: str = Field(min_length=8, max_length=64)
    user_email: str | None = Field(default=None, max_length=160)
    event: Literal["page_view", "ui_action"] = "page_view"
    path: str = Field(default="/", max_length=200)
    meta: dict[str, Any] = Field(default_factory=dict)

    @field_validator("meta")
    @classmethod
    def _meta_small(cls, value: dict[str, Any]) -> dict[str, Any]:
        if len(json.dumps(value, default=str)) > 2000:
            raise ValueError("meta too large")
        return value


class AdminLoginRequest(BaseModel):
    admin_key: str = Field(min_length=4, max_length=200)


def _expected_admin_key() -> str:
    configured = (os.environ.get("MARKETFLOW_ADMIN_KEY") or "").strip()
    if configured:
        return configured
    if os.environ.get("VERCEL"):
        raise HTTPException(
            status_code=503,
            detail="Set MARKETFLOW_ADMIN_KEY in Vercel environment variables to enable Admin Console.",
        )
    return _LOCAL_FALLBACK_ADMIN_KEY


def _admin_signing_secret() -> bytes:
    session_sec = os.environ.get("MARKETFLOW_SESSION_SECRET") or "marketflow-dev-stateless-session-secret"
    admin_key = _expected_admin_key()
    return f"{session_sec}:{admin_key}".encode("utf-8")


def _issue_admin_token(ttl_seconds: int = 43200) -> tuple[str, int]:
    exp = int(time.time()) + ttl_seconds
    payload = json.dumps({"role": "admin", "exp": exp}, separators=(",", ":")).encode("utf-8")
    b64 = base64.urlsafe_b64encode(payload).decode("ascii").rstrip("=")
    sig = hmac.new(_admin_signing_secret(), b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{b64}.{sig}", exp


def _verify_admin_credentials(
    request: Request,
    authorization: str | None,
    x_admin_key: str | None,
) -> str:
    """Validate Bearer admin_token or brute-force-protected x-admin-key header."""
    expected_key = _expected_admin_key()

    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
        if "." in token:
            b64, sig = token.rsplit(".", 1)
            try:
                expected_sig = hmac.new(_admin_signing_secret(), b64.encode("ascii"), hashlib.sha256).hexdigest()
                if hmac.compare_digest(sig, expected_sig):
                    padded = b64 + "=" * (-len(b64) % 4)
                    data = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
                    if data.get("role") == "admin" and int(data.get("exp", 0)) > int(time.time()):
                        return expected_key
            except (ValueError, TypeError, UnicodeEncodeError, json.JSONDecodeError):
                pass

    if x_admin_key is not None:
        ip = client_ip_from_request(request)
        blocked, retry_after = ADMIN_LOGIN_LIMITER.is_blocked(ip)
        if blocked:
            raise HTTPException(
                status_code=429,
                detail=f"Too many failed admin authentication attempts. Retry in {retry_after}s.",
                headers={"Retry-After": str(retry_after)},
            )
        if hmac.compare_digest(x_admin_key.strip(), expected_key):
            ADMIN_LOGIN_LIMITER.clear(ip)
            return expected_key
        ADMIN_LOGIN_LIMITER.record_failure(ip)

    raise HTTPException(status_code=401, detail="Admin authentication required.")


@router.post("/event")
def record_client_event(body: ClientEvent):
    STORE.record_client_event(
        {
            "visitor_id": body.visitor_id,
            "user_email": body.user_email,
            "event": body.event,
            "path": body.path,
            "meta": body.meta,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
    )
    return {"recorded": True}


@router.get("/status")
def telemetry_status():
    """Public, PII-free health summary (never exposes customer counts or telemetry logs)."""
    return {
        "healthy": True,
        "region": "Delhi NCR",
        "admin_protected": True,
    }


@router.post("/admin/login")
def admin_login(body: AdminLoginRequest, request: Request):
    ip = client_ip_from_request(request)
    blocked, retry_after = ADMIN_LOGIN_LIMITER.is_blocked(ip)
    if blocked:
        raise HTTPException(
            status_code=429,
            detail=f"Too many failed admin login attempts. Retry in {retry_after}s.",
            headers={"Retry-After": str(retry_after)},
        )

    expected_key = _expected_admin_key()
    if not hmac.compare_digest(body.admin_key.strip(), expected_key):
        ADMIN_LOGIN_LIMITER.record_failure(ip)
        raise HTTPException(status_code=401, detail="Invalid admin credentials.")

    ADMIN_LOGIN_LIMITER.clear(ip)
    token, exp = _issue_admin_token()
    return {
        "authenticated": True,
        "admin_token": token,
        "expires_at": exp,
    }


@router.get("/admin/session")
def admin_session(
    request: Request,
    authorization: str | None = Header(default=None),
    x_admin_key: str | None = Header(default=None),
):
    _verify_admin_credentials(request, authorization, x_admin_key)
    supabase = supabase_ping()
    if supabase["configured"]:
        mode = "supabase_central" if supabase["reachable"] else "supabase_configured_but_unreachable"
    else:
        mode = "ephemeral_serverless_memory" if os.environ.get("VERCEL") else "local_memory_plus_jsonl"
    return {
        "authenticated": True,
        "storage_mode": mode,
        "supabase": supabase,
        "instance_counts": {
            "active_sessions": len(STORE.sessions),
            "match_events": len(STORE.match_events),
            "feedback": len(STORE.feedback),
            "simulation_runs": len(STORE.simulation_runs),
            "client_events": len(STORE.client_events),
        },
    }


@router.get("/export")
def export_telemetry(
    request: Request,
    authorization: str | None = Header(default=None),
    x_admin_key: str | None = Header(default=None),
):
    verified_key = _verify_admin_credentials(request, authorization, x_admin_key)
    snap = STORE.export_snapshot(admin_key=verified_key)
    snap["supabase"] = supabase_ping()
    deals = MARKETPLACE.list_deals(role="seller")
    summary = MARKETPLACE.marketplace_summary(deals=deals)
    summary["registered_seller_accounts"] = SELLER_ACCOUNTS.account_count()
    snap["marketplace_summary"] = summary
    snap["marketplace_deals"] = deals[:30]
    return snap
