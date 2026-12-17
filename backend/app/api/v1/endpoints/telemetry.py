import hmac
import json
import os
from datetime import datetime, timezone
from typing import Any, Literal

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field, field_validator

from app.shared.store import STORE, supabase_ping


router = APIRouter(prefix="/api/v1/telemetry", tags=["Telemetry"])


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


def _require_admin(x_admin_key: str | None) -> None:
    expected = os.environ.get("MARKETFLOW_ADMIN_KEY")
    if not expected:
        if os.environ.get("VERCEL"):
            # Fail closed in production: never expose user queries without an admin key.
            raise HTTPException(status_code=503, detail="Set MARKETFLOW_ADMIN_KEY in Vercel to enable data export.")
        return
    if not x_admin_key or not hmac.compare_digest(x_admin_key, expected):
        raise HTTPException(status_code=401, detail="Invalid admin key.")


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
    """Public, content-free health view: storage mode, counts and Supabase connectivity self-test."""
    snap_counts = {
        "active_sessions": len(STORE.sessions),
        "match_events": len(STORE.match_events),
        "feedback": len(STORE.feedback),
        "simulation_runs": len(STORE.simulation_runs),
        "client_events": len(STORE.client_events),
    }
    supabase = supabase_ping()
    if supabase["configured"]:
        mode = "supabase_central" if supabase["reachable"] else "supabase_configured_but_unreachable"
    else:
        mode = "ephemeral_serverless_memory" if os.environ.get("VERCEL") else "local_memory_plus_jsonl"
    return {
        "storage_mode": mode,
        "counts": snap_counts,
        "supabase": supabase,
        "admin_key_required": bool(os.environ.get("MARKETFLOW_ADMIN_KEY")) or bool(os.environ.get("VERCEL")),
    }


@router.get("/export")
def export_telemetry(x_admin_key: str | None = Header(default=None)):
    _require_admin(x_admin_key)
    return STORE.export_snapshot(admin_key=x_admin_key)
