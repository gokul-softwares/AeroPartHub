"""Single-use link tokens (password reset 1 h, staff setup 72 h, registration continuation 30 min) and login throttling."""
from __future__ import annotations

import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import AppConfig
from app.core.errors import ApiError
from app.core.ids import new_id
from app.models_auth import AuthToken, LoginAttempt
from app.modules.auth.sessions import sha256

TTL = {"password_reset": timedelta(hours=1), "staff_setup": timedelta(hours=72), "registration": timedelta(minutes=30)}


def _now() -> datetime:
    return datetime.now(timezone.utc)


class AuthTokenService:
    def __init__(self, session: Session) -> None:
        self.s = session

    def issue(self, *, kind: str, realm: str, email: str, subject_id: str | None = None) -> str:
        """Invalidates earlier unused tokens of the same kind for the same subject/email, then returns the raw token (shown once)."""
        email = email.lower()
        self.s.execute(
            update(AuthToken).where(AuthToken.kind == kind, AuthToken.realm == realm, AuthToken.email == email, AuthToken.used_at.is_(None)).values(used_at=_now())
        )
        raw = secrets.token_urlsafe(32)
        self.s.add(AuthToken(id=new_id("token"), kind=kind, realm=realm, subject_id=subject_id, email=email, token_hash=sha256(raw), expires_at=_now() + TTL[kind]))
        self.s.flush()
        return raw

    def consume(self, *, raw: str, kind: str, realm: str) -> AuthToken:
        row = self.s.execute(select(AuthToken).where(AuthToken.token_hash == sha256(raw)).with_for_update()).scalar_one_or_none()
        if not row or row.kind != kind or row.realm != realm or row.used_at is not None:
            raise ApiError(400, "token_invalid", "This link is invalid or has already been used.")
        if _now() > row.expires_at:
            raise ApiError(410, "token_expired", "This link has expired. Request a new one.")
        row.used_at = _now()
        self.s.flush()
        return row

    def peek(self, *, raw: str, kind: str, realm: str) -> AuthToken | None:
        row = self.s.execute(select(AuthToken).where(AuthToken.token_hash == sha256(raw))).scalar_one_or_none()
        if not row or row.kind != kind or row.realm != realm or row.used_at is not None or _now() > row.expires_at:
            return None
        return row


class LoginThrottle:
    """FR-021: 5 consecutive failures lock the identifier for 15 minutes. Keyed by hash(realm:email), so unknown emails
    lock too and the behaviour reveals nothing about which accounts exist."""

    def __init__(self, session: Session) -> None:
        self.s = session
        self.cfg = AppConfig.get()

    @staticmethod
    def key(realm: str, email: str) -> str:
        return hashlib.sha256(f"{realm}:{email.strip().lower()}".encode()).hexdigest()

    def check(self, realm: str, email: str) -> None:
        row = self.s.get(LoginAttempt, self.key(realm, email))
        if row and row.locked_until and _now() < row.locked_until:
            wait = max(1, int((row.locked_until - _now()).total_seconds()))
            raise ApiError(429, "too_many_attempts", "Too many failed attempts. Please try again later.", headers={"Retry-After": str(wait)})

    def failure(self, realm: str, email: str) -> bool:
        """Records a failure (committed immediately). Returns True when this failure triggered the lock."""
        key = self.key(realm, email)
        row = self.s.get(LoginAttempt, key, with_for_update=True)
        now = _now()
        if not row:
            row = LoginAttempt(key=key, failures=0)
            self.s.add(row)
        if row.locked_until and now >= row.locked_until:
            row.failures, row.locked_until = 0, None  # lock served; start counting again
        row.failures += 1
        row.last_failure_at = now
        locked = False
        if row.failures >= self.cfg.login_max_failures:
            row.locked_until = now + timedelta(minutes=self.cfg.login_lock_minutes)
            locked = True
        self.s.commit()
        return locked

    def success(self, realm: str, email: str) -> None:
        row = self.s.get(LoginAttempt, self.key(realm, email))
        if row:
            self.s.delete(row)
