import base64
import hashlib
import hmac
import json
import os
import urllib.error
import urllib.request
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from threading import Lock
from typing import Any


_DEFAULT_SECRET = "marketflow-dev-stateless-session-secret"


def _session_secret() -> bytes:
    secret = os.environ.get("MARKETFLOW_SESSION_SECRET") or _DEFAULT_SECRET
    return secret.encode("utf-8")


@dataclass
class BuyerSessionState:
    session_id: str
    turns: list[str] = field(default_factory=list)
    product: str | None = None
    product_name: str | None = None
    specs: set[str] = field(default_factory=set)
    quantity: float | None = None
    unit: str | None = None
    city: str | None = None
    language: str = "en"
    updated_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


def encode_session_token(session: BuyerSessionState) -> str:
    """Serialize and HMAC-sign buyer session state for stateless serverless round-trips."""
    payload = {
        "session_id": session.session_id,
        "turns": session.turns[-20:],
        "product": session.product,
        "product_name": session.product_name,
        "specs": sorted(session.specs),
        "quantity": session.quantity,
        "unit": session.unit,
        "city": session.city,
        "language": session.language,
    }
    raw = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    b64 = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    sig = hmac.new(_session_secret(), b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{b64}.{sig}"


def decode_session_token(token: str | None, expected_session_id: str | None = None) -> BuyerSessionState | None:
    """Verify and hydrate a signed session token. Returns None gracefully on any error."""
    if not token or "." not in token:
        return None
    try:
        b64, sig = token.rsplit(".", 1)
        expected_sig = hmac.new(_session_secret(), b64.encode("ascii"), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected_sig):
            return None
        padded = b64 + "=" * (-len(b64) % 4)
        data = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
        if not isinstance(data, dict):
            return None
        sid = data.get("session_id")
        if not isinstance(sid, str) or not sid:
            return None
        if expected_session_id and sid != expected_session_id:
            return None
        qty = data.get("quantity")
        return BuyerSessionState(
            session_id=sid,
            turns=[str(t) for t in data.get("turns", []) if isinstance(t, str)],
            product=data.get("product") if isinstance(data.get("product"), str) else None,
            product_name=data.get("product_name") if isinstance(data.get("product_name"), str) else None,
            specs={str(s) for s in data.get("specs", []) if isinstance(s, str)},
            quantity=float(qty) if isinstance(qty, (int, float)) else None,
            unit=data.get("unit") if isinstance(data.get("unit"), str) else None,
            city=data.get("city") if isinstance(data.get("city"), str) else None,
            language=str(data.get("language") or "en"),
        )
    except (ValueError, TypeError, json.JSONDecodeError):
        return None


@dataclass
class MatchEventRecord:
    session_id: str
    status: str
    latency_ms: float
    cost_usd: float
    matched_ids: list[str]
    top_supplier_response_prob: float | None
    avg_price_competitiveness: float | None
    query_text: str = ""
    diagnostic: str | None = None
    visitor_id: str | None = None
    user_email: str | None = None
    created_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


@dataclass
class FeedbackRecord:
    session_id: str
    supplier_id: str
    action: str  # accepted | rejected | quoted
    notes: str | None = None
    visitor_id: str | None = None
    user_email: str | None = None
    created_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


def _telemetry_file() -> Path | None:
    if os.environ.get("VERCEL") or os.environ.get("PYTEST_CURRENT_TEST"):
        return None
    root = Path(__file__).resolve().parents[3]
    state_dir = root / ".marketflow_state"
    state_dir.mkdir(parents=True, exist_ok=True)
    return state_dir / "telemetry.jsonl"


def _persist_telemetry_line(kind: str, payload: dict[str, Any]) -> None:
    """Append event to local JSONL file and optionally forward to Supabase REST API."""
    entry = {
        "kind": kind,
        "recorded_at": datetime.now(timezone.utc).isoformat(),
        "payload": payload,
    }
    target = _telemetry_file()
    if target is not None:
        try:
            with target.open("a", encoding="utf-8") as handle:
                handle.write(json.dumps(entry, ensure_ascii=False) + "\n")
        except OSError:
            pass

    if supabase_config() is not None and not os.environ.get("PYTEST_CURRENT_TEST"):
        try:
            _sb_request("POST", "marketflow_telemetry", {"kind": kind, "payload": payload}, timeout=2.5)
        except Exception:  # noqa: BLE001 - telemetry must never break user requests
            pass


def supabase_config() -> tuple[str, str] | None:
    url = (os.environ.get("SUPABASE_URL") or os.environ.get("NEXT_PUBLIC_SUPABASE_URL") or "").strip()
    key = (
        os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
        or os.environ.get("SUPABASE_API_KEY")
        or os.environ.get("NEXT_PUBLIC_SUPABASE_ANON_KEY")
        or ""
    ).strip()
    if url and key:
        return url.rstrip("/"), key
    return None


def _sb_request(method: str, path_query: str, body: Any = None, timeout: float = 3.0, prefer_minimal: bool = True) -> Any:
    cfg = supabase_config()
    if cfg is None:
        raise RuntimeError("supabase_not_configured")
    url, key = cfg
    headers = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"}
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        if prefer_minimal:
            headers["Prefer"] = "return=minimal"
    req = urllib.request.Request(f"{url}/rest/v1/{path_query}", data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read()
    return json.loads(raw) if raw else None


def supabase_ping() -> dict[str, Any]:
    """Connectivity self-test used by /api/v1/telemetry/status (returns counts only, never secrets)."""
    if supabase_config() is None:
        return {"configured": False, "reachable": False, "detail": "SUPABASE_URL / SUPABASE_API_KEY not set"}
    try:
        data = _sb_request("POST", "rpc/telemetry_health", {}, timeout=3.5, prefer_minimal=False)
        if isinstance(data, dict) and data.get("ok"):
            return {
                "configured": True,
                "reachable": True,
                "detail": "ok",
                "telemetry_rows": int(data.get("telemetry_rows", 0)),
                "customers": int(data.get("customers", 0)),
            }
        return {"configured": True, "reachable": True, "detail": "ok"}
    except urllib.error.HTTPError as exc:
        try:
            snippet = exc.read().decode("utf-8")[:160]
        except Exception:  # noqa: BLE001
            snippet = ""
        return {"configured": True, "reachable": False, "detail": f"HTTP {exc.code} {snippet}".strip()}
    except Exception as exc:  # noqa: BLE001
        return {"configured": True, "reachable": False, "detail": f"{type(exc).__name__}"}


def fetch_central_export(admin_key: str | None = None, limit: int = 1000) -> tuple[list[dict[str, Any]], list[dict[str, Any]], str | None]:
    if supabase_config() is None:
        return [], [], None
    try:
        key_to_use = admin_key or os.environ.get("MARKETFLOW_ADMIN_KEY") or ""
        data = _sb_request(
            "POST",
            "rpc/admin_export_telemetry",
            {"p_admin_key": key_to_use, "p_limit": int(limit)},
            timeout=6.0,
            prefer_minimal=False,
        )
        if isinstance(data, dict):
            return (
                data.get("telemetry") if isinstance(data.get("telemetry"), list) else [],
                data.get("customers") if isinstance(data.get("customers"), list) else [],
                None,
            )
        return [], [], None
    except Exception as exc:  # noqa: BLE001
        return [], [], f"{type(exc).__name__}: {exc}"


class MarketFlowStore:
    """In-memory + optional JSONL/Supabase telemetry store for sessions, feedback, and runs."""

    def __init__(self) -> None:
        self._lock = Lock()
        self.sessions: dict[str, BuyerSessionState] = {}
        self.match_events: list[MatchEventRecord] = []
        self.feedback: list[FeedbackRecord] = []
        self.simulation_runs: list[dict[str, Any]] = []
        self.client_events: list[dict[str, Any]] = []

    def record_client_event(self, event: dict[str, Any]) -> None:
        with self._lock:
            self.client_events.append(event)
            if len(self.client_events) > 500:
                self.client_events = self.client_events[-500:]
        _persist_telemetry_line("client_event", event)

    def get_or_create_session(
        self,
        session_id: str,
        session_token: str | None = None,
    ) -> BuyerSessionState:
        with self._lock:
            existing = self.sessions.get(session_id)
            hydrated = decode_session_token(session_token, expected_session_id=session_id)
            if existing is None:
                self.sessions[session_id] = hydrated or BuyerSessionState(session_id=session_id)
            elif hydrated is not None and len(hydrated.turns) > len(existing.turns):
                self.sessions[session_id] = hydrated
            return self.sessions[session_id]

    def reset_session(self, session_id: str) -> None:
        with self._lock:
            self.sessions.pop(session_id, None)

    def record_match_event(self, event: MatchEventRecord) -> None:
        with self._lock:
            self.match_events.append(event)
            if len(self.match_events) > 500:
                self.match_events = self.match_events[-500:]
        _persist_telemetry_line("match_event", asdict(event))

    def record_feedback(self, record: FeedbackRecord) -> None:
        with self._lock:
            self.feedback.append(record)
            if len(self.feedback) > 500:
                self.feedback = self.feedback[-500:]
        _persist_telemetry_line("feedback", asdict(record))

    def record_simulation_run(self, run_summary: dict[str, Any]) -> None:
        with self._lock:
            self.simulation_runs.append(run_summary)
            if len(self.simulation_runs) > 100:
                self.simulation_runs = self.simulation_runs[-100:]
        _persist_telemetry_line("simulation_run", run_summary)

    def export_snapshot(self, admin_key: str | None = None) -> dict[str, Any]:
        central_events, customers, central_error = fetch_central_export(admin_key=admin_key)
        with self._lock:
            return {
                "central_customers": customers,
                "central_events": central_events,
                "central_error": central_error,
                "client_events": list(self.client_events),
                "exported_at": datetime.now(timezone.utc).isoformat(),
                "storage_mode": (
                    "supabase_central"
                    if supabase_config() is not None
                    else ("ephemeral_serverless_memory" if os.environ.get("VERCEL") else "local_memory_plus_jsonl")
                ),
                "counts": {
                    "active_sessions": len(self.sessions),
                    "match_events": len(self.match_events),
                    "feedback": len(self.feedback),
                    "simulation_runs": len(self.simulation_runs),
                    "client_events": len(self.client_events),
                },
                "sessions": [
                    {
                        "session_id": s.session_id,
                        "turns": s.turns,
                        "product": s.product,
                        "specs": sorted(s.specs),
                        "quantity": s.quantity,
                        "unit": s.unit,
                        "city": s.city,
                        "language": s.language,
                    }
                    for s in self.sessions.values()
                ],
                "match_events": [asdict(e) for e in self.match_events],
                "feedback": [asdict(f) for f in self.feedback],
                "simulation_runs": list(self.simulation_runs),
            }

    def clear(self) -> None:
        with self._lock:
            self.sessions.clear()
            self.match_events.clear()
            self.feedback.clear()
            self.simulation_runs.clear()
            self.client_events.clear()


STORE = MarketFlowStore()
