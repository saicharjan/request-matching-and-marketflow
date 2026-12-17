import base64
import hashlib
import hmac
import json
import os
import time
from datetime import datetime, timezone
from typing import Any, Literal

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field, field_validator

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
    authorization: str | None,
    x_admin_key: str | None,
) -> str:
    """Validate either Bearer admin_token or x-admin-key header; returns raw expected admin key for DB RPC."""
    expected_key = _expected_admin_key()

    if x_admin_key and hmac.compare_digest(x_admin_key.strip(), expected_key):
        return expected_key

    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
        if "." in token:
            b64, sig = token.rsplit(".", 1)
            expected_sig = hmac.new(_admin_signing_secret(), b64.encode("ascii"), hashlib.sha256).hexdigest()
            if hmac.compare_digest(sig, expected_sig):
                try:
                    padded = b64 + "=" * (-len(b64) % 4)
                    data = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
                    if data.get("role") == "admin" and int(data.get("exp", 0)) > int(time.time()):
                        return expected_key
                except (ValueError, TypeError, json.JSONDecodeError):
                    pass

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
def admin_login(body: AdminLoginRequest):
    expected_key = _expected_admin_key()
    if not hmac.compare_digest(body.admin_key.strip(), expected_key):
        raise HTTPException(status_code=401, detail="Invalid admin credentials.")
    token, exp = _issue_admin_token()
    return {
        "authenticated": True,
        "admin_token": token,
        "expires_at": exp,
    }


@router.get("/admin/session")
def admin_session(
    authorization: str | None = Header(default=None),
    x_admin_key: str | None = Header(default=None),
):
    _verify_admin_credentials(authorization, x_admin_key)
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
    authorization: str | None = Header(default=None),
    x_admin_key: str | None = Header(default=None),
):
    verified_key = _verify_admin_credentials(authorization, x_admin_key)
    snap = STORE.export_snapshot(admin_key=verified_key)
    snap["supabase"] = supabase_ping()
    return snap
