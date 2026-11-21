"""Small in-process sliding-window rate limiter for unauthenticated auth endpoints.

Per-process (adequate for one API instance); swap the store for Redis when the API is scaled out horizontally.
Per-account protection (OTP attempts, login lockout) lives in the database and is shared across instances.
"""
from __future__ import annotations

import threading
import time
from collections import defaultdict, deque

from fastapi import Request

from app.core.config import AppConfig
from app.core.errors import ApiError

_lock = threading.Lock()
_hits: dict[str, deque[float]] = defaultdict(deque)


def reset_rate_limits() -> None:
    with _lock:
        _hits.clear()


def rate_limit(name: str, limit: int, window_seconds: int):
    def dependency(request: Request) -> None:
        if not AppConfig.get().rate_limit_enabled:
            return
        ip = request.client.host if request.client else "unknown"
        key, now = f"{name}:{ip}", time.monotonic()
        with _lock:
            q = _hits[key]
            while q and now - q[0] > window_seconds:
                q.popleft()
            if len(q) >= limit:
                retry = max(1, int(window_seconds - (now - q[0])))
                raise ApiError(429, "rate_limited", "Too many requests. Please slow down.", headers={"Retry-After": str(retry)})
            q.append(now)

    return dependency
