"""Stateless Seller Factory Authentication & Ownership RBAC.

Implements:
- PBKDF2-HMAC-SHA256 password hashing (120,000 iterations + per-user random salt)
- HMAC-SHA256 signed stateless Bearer seller_token (12-hour TTL, fail-closed on Vercel)
- Ownership enforcement (`get_owned_supplier_ids`, `assert_seller_owns`) eliminating Seller IDOR
- Built-in verified Demo Seller Factory sandbox + Supabase `marketflow_seller_accounts` persistence.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time
import urllib.error
import uuid
from threading import RLock
from typing import Any

from fastapi import HTTPException

from app.shared.store import _persist_telemetry_line, _sb_request, supabase_config


DEMO_SELLER_EMAIL = "seller@ncr-demo.marketflow.in"
DEMO_SELLER_PASSWORD = os.environ.get("MARKETFLOW_DEMO_SELLER_PASSWORD") or "Seller@NCR2026"
DEMO_OWNED_IDS = frozenset([f"S{i}" for i in range(1, 23)] + [f"S{i:02d}" for i in range(1, 23)])
_GSTIN_RE = re.compile(r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$")
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _supabase_enabled() -> bool:
    return supabase_config() is not None and not os.environ.get("PYTEST_CURRENT_TEST")


def _seller_signing_secret() -> bytes:
    base = (os.environ.get("MARKETFLOW_SESSION_SECRET") or "").strip()
    admin_salt = (os.environ.get("MARKETFLOW_ADMIN_KEY") or "").strip()
    if os.environ.get("VERCEL") and not (base or admin_salt):
        raise HTTPException(
            status_code=503,
            detail="Set MARKETFLOW_SESSION_SECRET or MARKETFLOW_ADMIN_KEY in Vercel to enable Seller Auth.",
        )
    effective_base = base or "marketflow-dev-stateless-session-secret"
    effective_admin = admin_salt or "marketflow-local-admin"
    return f"seller-auth-v1:{effective_base}:{effective_admin}".encode("utf-8")


def hash_password(password: str, salt_hex: str | None = None) -> str:
    salt = bytes.fromhex(salt_hex) if salt_hex else secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 120_000)
    return f"pbkdf2_sha256$120000${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, iter_s, salt_hex, expected_hex = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iters = int(iter_s)
        dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), iters)
        return hmac.compare_digest(dk.hex(), expected_hex)
    except (ValueError, TypeError):
        return False


def validate_gstin(raw: str) -> str:
    cleaned = raw.strip().upper()
    if not _GSTIN_RE.match(cleaned):
        raise ValueError("Invalid 15-character Indian GSTIN format (example: 07AABCM1234F1Z5).")
    return cleaned


def issue_seller_token(account: dict[str, Any], ttl_seconds: int = 43200) -> tuple[str, int]:
    exp = int(time.time()) + ttl_seconds
    payload = {
        "role": "seller",
        "seller_id": str(account["seller_id"]),
        "email": str(account["email"]),
        "factory_name": str(account["factory_name"]),
        "gstin": str(account["gstin"]),
        "hub_city": str(account["hub_city"]),
        "is_demo": bool(account.get("is_demo_account", False)),
        "exp": exp,
    }
    raw = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    b64 = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    sig = hmac.new(_seller_signing_secret(), b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{b64}.{sig}", exp


def verify_seller_token(authorization: str | None) -> dict[str, Any]:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Seller authentication required. Sign in at /seller or /auth.")
    token = authorization[7:].strip()
    if "." not in token:
        raise HTTPException(status_code=401, detail="Invalid seller session token.")
    b64, sig = token.rsplit(".", 1)
    try:
        expected_sig = hmac.new(_seller_signing_secret(), b64.encode("ascii"), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected_sig):
            raise HTTPException(status_code=401, detail="Invalid or tampered seller session token.")
        padded = b64 + "=" * (-len(b64) % 4)
        data = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
        if data.get("role") != "seller" or int(data.get("exp", 0)) <= int(time.time()):
            raise HTTPException(status_code=401, detail="Seller session expired. Please sign in again.")
        return data
    except HTTPException:
        raise
    except (ValueError, TypeError, UnicodeEncodeError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=401, detail="Malformed seller session token.") from exc


class SellerAccountStore:
    """Thread-safe Seller Account registry with built-in Demo Factory + atomic Supabase persistence."""

    def __init__(self) -> None:
        self._lock = RLock()
        self._accounts_by_email: dict[str, dict[str, Any]] = {}
        self._seed_demo_account()

    def _seed_demo_account(self) -> None:
        demo = {
            "seller_id": "SLR-DEMO-NCR01",
            "email": DEMO_SELLER_EMAIL,
            "password_hash": hash_password(DEMO_SELLER_PASSWORD, salt_hex="07070707070707070707070707070707"),
            "factory_name": "Delhi NCR Verified Demo Consortium (Okhla & Noida)",
            "gstin": "07AABCM2026F1Z5",
            "hub_city": "Okhla",
            "owned_supplier_ids": sorted(DEMO_OWNED_IDS),
            "is_demo_account": True,
        }
        self._accounts_by_email[DEMO_SELLER_EMAIL] = demo

    def clear(self) -> None:
        with self._lock:
            self._accounts_by_email.clear()
            self._seed_demo_account()

    def _lookup_remote(self, email: str) -> dict[str, Any] | None:
        if not _supabase_enabled():
            return None
        try:
            data = _sb_request("POST", "rpc/mf_lookup_seller_by_email", {"p_email": email}, timeout=3.5, prefer_minimal=False)
            return data if isinstance(data, dict) and data.get("seller_id") else None
        except Exception:  # noqa: BLE001
            return None

    def register_seller(
        self,
        *,
        email: str,
        password: str,
        factory_name: str,
        gstin: str,
        hub_city: str,
    ) -> dict[str, Any]:
        clean_email = email.strip().lower()
        if not _EMAIL_RE.match(clean_email):
            raise ValueError("Please provide a valid work email address.")
        if len(password) < 8:
            raise ValueError("Password must be at least 8 characters.")
        clean_factory = factory_name.strip()
        if len(clean_factory) < 2:
            raise ValueError("Factory or business name must be at least 2 characters.")
        clean_gstin = validate_gstin(gstin)
        clean_city = hub_city.strip()
        if len(clean_city) < 2:
            raise ValueError("Hub city is required.")

        account = {
            "seller_id": f"SLR-{uuid.uuid4().hex[:8].upper()}",
            "email": clean_email,
            "password_hash": hash_password(password),
            "factory_name": clean_factory,
            "gstin": clean_gstin,
            "hub_city": clean_city,
            "owned_supplier_ids": [],
            "is_demo_account": False,
        }

        # Atomic check: persist to Supabase BEFORE caching in RAM so conflicts never poison local cache!
        if _supabase_enabled():
            try:
                res = _sb_request("POST", "rpc/mf_register_seller_account", {"p_row": account}, timeout=4.0, prefer_minimal=False)
                if isinstance(res, dict) and res.get("error") == "email_exists":
                    raise ValueError("A seller account with this email already exists. Sign in instead.")
            except ValueError:
                raise
            except urllib.error.HTTPError as exc:
                if exc.code == 409:
                    raise ValueError("A seller account with this email already exists. Sign in instead.") from exc
                raise HTTPException(status_code=503, detail="Unable to persist seller registration right now.") from exc
            except Exception as exc:  # noqa: BLE001
                raise HTTPException(status_code=503, detail="Unable to persist seller registration right now.") from exc

        with self._lock:
            if clean_email in self._accounts_by_email:
                raise ValueError("A seller account with this email already exists. Sign in instead.")
            self._accounts_by_email[clean_email] = account

        _persist_telemetry_line(
            "seller_registered",
            {"seller_id": account["seller_id"], "factory_name": clean_factory, "hub_city": clean_city},
        )
        return self._public_profile(account)

    def authenticate_seller(self, *, email: str | None = None, password: str | None = None, demo: bool = False) -> dict[str, Any]:
        if demo:
            with self._lock:
                return self._public_profile(self._accounts_by_email[DEMO_SELLER_EMAIL])

        clean_email = (email or "").strip().lower()
        raw_pw = password or ""
        if not clean_email or not raw_pw:
            raise HTTPException(status_code=401, detail="Invalid seller email or password.")

        account = self._lookup_remote(clean_email)
        with self._lock:
            if account is not None:
                self._accounts_by_email[clean_email] = account
            else:
                account = self._accounts_by_email.get(clean_email)

        if not account or not verify_password(raw_pw, str(account.get("password_hash") or "")):
            raise HTTPException(status_code=401, detail="Invalid seller email or password.")
        return self._public_profile(account)

    def get_profile_by_email(self, email: str) -> dict[str, Any] | None:
        clean_email = email.strip().lower()
        remote = self._lookup_remote(clean_email)
        with self._lock:
            if remote is not None:
                self._accounts_by_email[clean_email] = remote
            acc = self._accounts_by_email.get(clean_email)
            return self._public_profile(acc) if acc else None

    def get_owned_supplier_ids(self, claims: dict[str, Any], live_owner_map: dict[str, str] | None = None) -> set[str]:
        """Compute exact set of supplier IDs owned by the authenticated seller (eliminates IDOR)."""
        email = str(claims.get("email") or "").strip().lower()
        owned: set[str] = set()
        if bool(claims.get("is_demo")):
            owned.update(DEMO_OWNED_IDS)
        profile = self.get_profile_by_email(email)
        if profile:
            owned.update(str(sid) for sid in profile.get("owned_supplier_ids") or [])
        if live_owner_map:
            for sid, owner in live_owner_map.items():
                if owner and owner.strip().lower() == email:
                    owned.add(sid)
        return owned

    def assert_seller_owns(
        self,
        claims: dict[str, Any],
        supplier_id: str,
        live_owner_map: dict[str, str] | None = None,
    ) -> None:
        owned = self.get_owned_supplier_ids(claims, live_owner_map=live_owner_map)
        if supplier_id not in owned:
            raise HTTPException(
                status_code=403,
                detail=f"Forbidden: your factory account does not own supplier SKU {supplier_id}.",
            )

    def record_owned_sku(self, email: str, seller_id: str, supplier_id: str) -> None:
        clean_email = email.strip().lower()
        with self._lock:
            acc = self._accounts_by_email.get(clean_email)
            if acc is not None:
                owned = list(acc.get("owned_supplier_ids") or [])
                if supplier_id not in owned:
                    owned.append(supplier_id)
                    acc["owned_supplier_ids"] = owned
        if _supabase_enabled():
            try:
                _sb_request(
                    "POST",
                    "rpc/mf_add_seller_owned_sku",
                    {"p_seller_id": seller_id, "p_supplier_id": supplier_id},
                    timeout=3.0,
                    prefer_minimal=False,
                )
            except Exception:  # noqa: BLE001
                pass

    def account_count(self) -> int:
        with self._lock:
            return len(self._accounts_by_email)

    @staticmethod
    def _public_profile(account: dict[str, Any]) -> dict[str, Any]:
        return {
            "seller_id": str(account["seller_id"]),
            "email": str(account["email"]),
            "factory_name": str(account["factory_name"]),
            "gstin": str(account["gstin"]),
            "hub_city": str(account["hub_city"]),
            "owned_supplier_ids": list(account.get("owned_supplier_ids") or []),
            "is_demo_account": bool(account.get("is_demo_account", False)),
        }


SELLER_ACCOUNTS = SellerAccountStore()
