"""Defense-in-depth security controls for MarketFlow API.

Implements pure-ASGI security enforcement:
- Streaming request body size cap (64 KB) BEFORE full payload buffering (prevents chunked OOM DoS)
- Spoof-resistant client IP resolution (trusted Vercel headers in prod, socket peer locally)
- Memory-bounded thread-safe per-IP sliding-window rate limiting (API abuse + Admin brute-force shield)
- OWASP defense-in-depth response headers (CSP, HSTS in prod, X-Frame-Options, nosniff, Permissions-Policy)
"""

from __future__ import annotations

import json
import os
import threading
import time
from collections import deque
from typing import Any

from fastapi import Request
from starlette.types import ASGIApp, Message, Receive, Scope, Send


MAX_BODY_BYTES = 65_536  # 64 KB hard ceiling for JSON API payloads
MAX_TRACKED_KEYS = 10_000


def _header_value(scope: Scope, target: bytes) -> str:
    for name, value in scope.get("headers", ()):
        if name.lower() == target:
            return value.decode("latin-1").strip()
    return ""


def client_ip_from_scope(scope: Scope) -> str:
    """Resolve client IP without blindly trusting spoofable leftmost X-Forwarded-For."""
    if os.environ.get("VERCEL"):
        # Vercel edge overwrites x-vercel-forwarded-for and x-real-ip with verified client IP
        vercel_xff = _header_value(scope, b"x-vercel-forwarded-for")
        if vercel_xff:
            return vercel_xff.split(",")[-1].strip() or "unknown"
        real_ip = _header_value(scope, b"x-real-ip")
        if real_ip:
            return real_ip
        xff = _header_value(scope, b"x-forwarded-for")
        if xff:
            return xff.split(",")[-1].strip() or "unknown"

    # Outside Vercel, only trust socket peer unless TRUST_PROXY_HEADERS=1 is explicitly opted in
    if os.environ.get("TRUST_PROXY_HEADERS") == "1":
        real_ip = _header_value(scope, b"x-real-ip")
        if real_ip:
            return real_ip
    client = scope.get("client")
    if client and len(client) >= 1 and client[0]:
        return str(client[0])
    return "unknown"


def client_ip_from_request(request: Request) -> str:
    """Resolve client IP from a FastAPI Request using the same trusted rules as ASGI middleware."""
    return client_ip_from_scope(request.scope)


class SlidingWindowRateLimiter:
    """Memory-bounded, thread-safe per-key sliding-window rate limiter."""

    def __init__(
        self,
        max_requests: int,
        window_seconds: int,
        max_keys: int = MAX_TRACKED_KEYS,
    ) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self.max_keys = max_keys
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()
        self._ops = 0

    def _prune_expired_locked(self, now: float) -> None:
        cutoff = now - self.window_seconds
        expired = [k for k, q in self._hits.items() if not q or q[-1] <= cutoff]
        for k in expired:
            self._hits.pop(k, None)
        # Hard cap: evict oldest keys if under distributed IP spray
        while len(self._hits) > self.max_keys:
            oldest_key = next(iter(self._hits))
            self._hits.pop(oldest_key, None)

    def allow(self, key: str) -> tuple[bool, int]:
        """Record a hit and return (allowed, retry_after_seconds)."""
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            self._ops += 1
            if self._ops % 256 == 0 or len(self._hits) >= self.max_keys:
                self._prune_expired_locked(now)

            q = self._hits.get(key)
            if q is None:
                q = deque()
                self._hits[key] = q
            while q and q[0] <= cutoff:
                q.popleft()
            if len(q) >= self.max_requests:
                retry_after = max(1, int(self.window_seconds - (now - q[0])))
                return False, retry_after
            q.append(now)
            return True, 0

    def record_failure(self, key: str) -> tuple[bool, int]:
        """Record a failed authentication attempt."""
        return self.allow(key)

    def is_blocked(self, key: str) -> tuple[bool, int]:
        """Check whether key is currently blocked without inserting empty tracking entries."""
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            q = self._hits.get(key)
            if not q:
                return False, 0
            while q and q[0] <= cutoff:
                q.popleft()
            if not q:
                self._hits.pop(key, None)
                return False, 0
            if len(q) >= self.max_requests:
                retry_after = max(1, int(self.window_seconds - (now - q[0])))
                return True, retry_after
            return False, 0

    def clear(self, key: str) -> None:
        with self._lock:
            self._hits.pop(key, None)

    def reset_all(self) -> None:
        with self._lock:
            self._hits.clear()


API_RATE_LIMITER = SlidingWindowRateLimiter(max_requests=180, window_seconds=60)
ADMIN_LOGIN_LIMITER = SlidingWindowRateLimiter(max_requests=5, window_seconds=300)
SELLER_LOGIN_LIMITER = SlidingWindowRateLimiter(max_requests=5, window_seconds=300)
SELLER_REGISTER_LIMITER = SlidingWindowRateLimiter(max_requests=5, window_seconds=300)


class _PayloadTooLargeError(Exception):
    """Raised mid-stream the instant cumulative request body bytes exceed MAX_BODY_BYTES."""


def _build_security_headers(path: str) -> list[tuple[bytes, bytes]]:
    headers: list[tuple[bytes, bytes]] = [
        (b"content-security-policy", b"default-src 'none'; frame-ancestors 'none'"),
        (b"x-content-type-options", b"nosniff"),
        (b"x-frame-options", b"DENY"),
        (b"referrer-policy", b"strict-origin-when-cross-origin"),
        (b"permissions-policy", b"camera=(), microphone=(), geolocation=(), payment=()"),
        (b"x-xss-protection", b"0"),
    ]
    if os.environ.get("VERCEL"):
        headers.append(
            (b"strict-transport-security", b"max-age=63072000; includeSubDomains; preload")
        )
    if path.startswith("/api/v1/telemetry") or path.startswith("/api/v1/marketplace"):
        headers.append((b"cache-control", b"no-store, max-age=0"))
    return headers


async def _send_json_error(
    send: Send,
    status: int,
    detail: str,
    path: str,
    extra_headers: list[tuple[bytes, bytes]] | None = None,
) -> None:
    payload = json.dumps({"detail": detail}).encode("utf-8")
    headers: list[tuple[bytes, bytes]] = [
        (b"content-type", b"application/json"),
        (b"content-length", str(len(payload)).encode("ascii")),
        *_build_security_headers(path),
    ]
    if extra_headers:
        headers.extend(extra_headers)
    await send({"type": "http.response.start", "status": status, "headers": headers})
    await send({"type": "http.response.body", "body": payload})


class SecurityHardeningMiddleware:
    """Pure ASGI middleware enforcing streaming body cap, rate limiting, and OWASP headers."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        path: str = scope.get("path", "")
        method: str = scope.get("method", "GET").upper()

        # 1. Fast reject declared Content-Length > 64 KB
        cl = _header_value(scope, b"content-length")
        if cl.isdigit() and int(cl) > MAX_BODY_BYTES:
            await _send_json_error(
                send,
                413,
                "Request payload exceeds 64 KB safety limit.",
                path,
            )
            return

        # 2. General per-IP sliding-window rate limit on /api/*
        if path.startswith("/api/"):
            ip = client_ip_from_scope(scope)
            allowed, retry_after = API_RATE_LIMITER.allow(ip)
            if not allowed:
                await _send_json_error(
                    send,
                    429,
                    "Rate limit exceeded. Please retry shortly.",
                    path,
                    extra_headers=[(b"retry-after", str(retry_after).encode("ascii"))],
                )
                return

        # 3. Streaming incremental body-size guard for chunked / undeclared request bodies
        received_bytes = 0
        response_started = False

        async def guarded_receive() -> Message:
            nonlocal received_bytes
            message = await receive()
            if message.get("type") == "http.request":
                chunk = message.get("body", b"")
                received_bytes += len(chunk)
                if received_bytes > MAX_BODY_BYTES:
                    raise _PayloadTooLargeError()
            return message

        sec_headers = _build_security_headers(path)

        async def send_with_security_headers(message: Message) -> None:
            nonlocal response_started
            if message["type"] == "http.response.start":
                response_started = True
                existing = list(message.get("headers", []))
                existing_keys = {k.lower() for k, _ in existing}
                for k, v in sec_headers:
                    if k not in existing_keys:
                        existing.append((k, v))
                message = {**message, "headers": existing}
            await send(message)

        effective_receive = guarded_receive if method in ("POST", "PUT", "PATCH") else receive

        try:
            await self.app(scope, effective_receive, send_with_security_headers)
        except _PayloadTooLargeError:
            if not response_started:
                await _send_json_error(
                    send,
                    413,
                    "Request payload exceeds 64 KB safety limit.",
                    path,
                )
