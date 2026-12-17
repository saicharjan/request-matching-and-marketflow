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
    created_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


@dataclass
class FeedbackRecord:
    session_id: str
    supplier_id: str
    action: str  # accepted | rejected | quoted
    notes: str | None = None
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

    sb_url = os.environ.get("SUPABASE_URL")
    sb_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if sb_url and sb_key and not os.environ.get("PYTEST_CURRENT_TEST"):
        try:
            endpoint = f"{sb_url.rstrip('/')}/rest/v1/marketflow_telemetry"
            req = urllib.request.Request(
                endpoint,
                data=json.dumps({"kind": kind, "payload": payload}).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "apikey": sb_key,
                    "Authorization": f"Bearer {sb_key}",
                    "Prefer": "return=minimal",
                },
                method="POST",
            )
            urllib.request.urlopen(req, timeout=2.0).close()
        except (urllib.error.URLError, TimeoutError, ValueError):
            pass


class MarketFlowStore:
    """In-memory + optional JSONL/Supabase telemetry store for sessions, feedback, and runs."""

    def __init__(self) -> None:
        self._lock = Lock()
        self.sessions: dict[str, BuyerSessionState] = {}
        self.match_events: list[MatchEventRecord] = []
        self.feedback: list[FeedbackRecord] = []
        self.simulation_runs: list[dict[str, Any]] = []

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

    def export_snapshot(self) -> dict[str, Any]:
        with self._lock:
            return {
                "exported_at": datetime.now(timezone.utc).isoformat(),
                "storage_mode": (
                    "supabase_rest"
                    if os.environ.get("SUPABASE_URL") and os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
                    else ("ephemeral_serverless_memory" if os.environ.get("VERCEL") else "local_memory_plus_jsonl")
                ),
                "counts": {
                    "active_sessions": len(self.sessions),
                    "match_events": len(self.match_events),
                    "feedback": len(self.feedback),
                    "simulation_runs": len(self.simulation_runs),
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


STORE = MarketFlowStore()
