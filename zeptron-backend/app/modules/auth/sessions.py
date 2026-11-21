"""Opaque server-side sessions (FR-025). Only the SHA-256 of the token is stored; idle timeout slides, absolute lifetime caps it."""
from __future__ import annotations

import hashlib
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import AppConfig
from app.core.ids import new_id
from app.models_auth import AuthSession

TOUCH_EVERY = timedelta(seconds=60)


def sha256(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def _now() -> datetime:
    return datetime.now(timezone.utc)


@dataclass
class IssuedSession:
    id: str
    token: str
    csrf_token: str
    expires_at: datetime
    remember: bool
    client: str
    max_age_seconds: int | None  # None => browser-session cookie


def policy(realm: str, client: str, remember: bool) -> tuple[timedelta, timedelta]:
    s = AppConfig.get()
    if realm == "staff":
        return timedelta(minutes=s.staff_idle_minutes), timedelta(hours=s.staff_absolute_hours)
    if client == "mobile":
        return timedelta(minutes=s.customer_mobile_idle_minutes), timedelta(days=s.customer_absolute_days)
    idle = s.customer_remember_idle_minutes if remember else s.customer_idle_minutes
    return timedelta(minutes=idle), timedelta(days=s.customer_absolute_days)


class SessionService:
    def __init__(self, session: Session) -> None:
        self.s = session

    def create(self, *, realm: str, subject_id: str, client: str = "web", remember: bool = False, ip: str | None = None, user_agent: str | None = None) -> IssuedSession:
        idle, absolute = policy(realm, client, remember)
        now = _now()
        token, csrf = secrets.token_urlsafe(32), secrets.token_urlsafe(24)
        row = AuthSession(
            id=new_id("session"), realm=realm, subject_id=subject_id, token_hash=sha256(token), csrf_hash=sha256(csrf), client=client, remember=remember,
            ip=ip, user_agent=(user_agent or "")[:300], last_seen_at=now, expires_at=now + idle, absolute_expires_at=now + absolute,
        )
        self.s.add(row)
        self.s.flush()
        persistent = realm == "customer" and (remember or client == "mobile")
        return IssuedSession(row.id, token, csrf, row.expires_at, remember, client, int(idle.total_seconds()) if persistent else None)

    def resolve(self, token: str, realm: str | None = None) -> AuthSession | None:
        row = self.s.execute(select(AuthSession).where(AuthSession.token_hash == sha256(token))).scalar_one_or_none()
        if not row or row.revoked_at is not None:
            return None
        now = _now()
        if now >= row.expires_at or now >= row.absolute_expires_at:
            return None
        if realm and row.realm != realm:
            return row  # caller decides how to treat a wrong-realm session (403 on admin routes)
        if now - row.last_seen_at > TOUCH_EVERY:
            idle, _ = policy(row.realm, row.client, row.remember)
            row.last_seen_at = now
            row.expires_at = min(now + idle, row.absolute_expires_at)
        return row

    def revoke(self, session_id: str, subject_id: str | None = None) -> bool:
        stmt = update(AuthSession).where(AuthSession.id == session_id, AuthSession.revoked_at.is_(None))
        if subject_id:
            stmt = stmt.where(AuthSession.subject_id == subject_id)
        return bool(self.s.execute(stmt.values(revoked_at=_now())).rowcount)

    def revoke_all(self, realm: str, subject_id: str, except_session_id: str | None = None) -> int:
        stmt = update(AuthSession).where(AuthSession.realm == realm, AuthSession.subject_id == subject_id, AuthSession.revoked_at.is_(None))
        if except_session_id:
            stmt = stmt.where(AuthSession.id != except_session_id)
        return self.s.execute(stmt.values(revoked_at=_now())).rowcount

    def list_active(self, realm: str, subject_id: str) -> list[AuthSession]:
        now = _now()
        return list(
            self.s.execute(
                select(AuthSession).where(AuthSession.realm == realm, AuthSession.subject_id == subject_id, AuthSession.revoked_at.is_(None), AuthSession.expires_at > now, AuthSession.absolute_expires_at > now)
                .order_by(AuthSession.last_seen_at.desc())
            ).scalars()
        )
