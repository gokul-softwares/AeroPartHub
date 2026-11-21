"""One-time passwords (FR-019): 6 digits, 5-minute expiry, resend after 30 s, 3 wrong attempts → 60 s cooldown.

Failure counters are committed *before* the error is raised (the request transaction would otherwise roll them back).
Only an HMAC of the code is stored.
"""
from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import AppConfig
from app.core.errors import ApiError
from app.core.ids import new_id
from app.models_auth import OtpChallenge
from app.modules.notifications.service import NotificationService

OTP_TTL = timedelta(minutes=5)
RESEND_AFTER = timedelta(seconds=30)
COOLDOWN = timedelta(seconds=60)
MAX_ATTEMPTS = 3
MAX_TOTAL_FAILURES = 9
MAX_RESENDS = 5
MAX_CHALLENGES_PER_HOUR = 6


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _hash(challenge_id: str, code: str) -> str:
    return hmac.new(AppConfig.get().otp_pepper.encode(), f"{challenge_id}:{code}".encode(), hashlib.sha256).hexdigest()


def _code() -> str:
    return f"{secrets.randbelow(10**6):06d}"


def challenge_view(ch: OtpChallenge) -> dict[str, Any]:
    local, _, domain = ch.email.partition("@")
    return {
        "challengeId": ch.id,
        "channel": "email",
        "maskedRecipient": f"{local[:1]}{'*' * max(len(local) - 1, 2)}@{domain}",
        "expiresAt": ch.expires_at,
        "resendAvailableAt": ch.resend_available_at,
    }


def _fail(session: Session, status: int, code: str, message: str, details: list | None = None, headers: dict | None = None) -> ApiError:
    session.commit()  # persist counters even though the request is about to fail
    return ApiError(status, code, message, details, headers)


class OtpService:
    def __init__(self, session: Session, notifications: NotificationService) -> None:
        self.s = session
        self.notify = notifications

    def issue(self, *, purpose: str, realm: str, email: str, subject_id: str | None = None, payload: dict | None = None, send: bool = True) -> OtpChallenge:
        email = email.lower()
        recent = self.s.execute(
            select(func.count()).select_from(OtpChallenge).where(OtpChallenge.email == email, OtpChallenge.created_at > _now() - timedelta(hours=1))
        ).scalar_one()
        if recent >= MAX_CHALLENGES_PER_HOUR:
            raise _fail(self.s, 429, "otp_rate_limited", "Too many codes requested. Please try again later.", headers={"Retry-After": "3600"})
        cid = new_id("otp")
        code = _code()
        ch = OtpChallenge(
            id=cid, purpose=purpose, realm=realm, subject_id=subject_id, email=email, code_hash=_hash(cid, code), payload=payload,
            expires_at=_now() + OTP_TTL, resend_available_at=_now() + RESEND_AFTER, decoy=not send,
        )
        self.s.add(ch)
        self.s.flush()
        if send:
            self.notify.enqueue_email("otp", email, {"code": code, "purpose": purpose, "expiresInMinutes": 5})
        return ch

    def resend(self, challenge_id: str, *, purposes: set[str] | None = None) -> OtpChallenge:
        ch = self.s.get(OtpChallenge, challenge_id, with_for_update=True)
        if not ch or ch.consumed_at or (purposes and ch.purpose not in purposes):
            raise ApiError(400, "otp_invalid", "This code request is no longer valid. Start again.")
        now = _now()
        if now < ch.resend_available_at:
            wait = max(1, int((ch.resend_available_at - now).total_seconds()))
            raise _fail(self.s, 429, "otp_resend_too_soon", f"You can request a new code in {wait} seconds.", headers={"Retry-After": str(wait)})
        if ch.resend_count >= MAX_RESENDS:
            raise _fail(self.s, 429, "otp_rate_limited", "Too many codes requested. Please start again later.", headers={"Retry-After": "3600"})
        code = _code()
        ch.code_hash, ch.expires_at, ch.resend_available_at = _hash(ch.id, code), now + OTP_TTL, now + RESEND_AFTER
        ch.resend_count += 1
        ch.attempts = 0
        ch.cooldown_until = None
        if not ch.decoy:
            self.notify.enqueue_email("otp", ch.email, {"code": code, "purpose": ch.purpose, "expiresInMinutes": 5})
        self.s.flush()
        return ch

    def verify(self, challenge_id: str, code: str, *, purposes: set[str] | None = None) -> OtpChallenge:
        invalid = ApiError(400, "otp_invalid", "That code is not correct.")
        ch = self.s.get(OtpChallenge, challenge_id, with_for_update=True)
        if not ch or ch.consumed_at or (purposes and ch.purpose not in purposes):
            raise invalid
        now = _now()
        if ch.cooldown_until and now < ch.cooldown_until:
            wait = max(1, int((ch.cooldown_until - now).total_seconds()))
            raise ApiError(429, "otp_cooldown", f"Too many incorrect attempts. Try again in {wait} seconds.", [{"field": "code", "code": "cooldown", "message": str(wait)}], {"Retry-After": str(wait)})
        if now > ch.expires_at:
            raise ApiError(410, "otp_expired", "This code has expired. Request a new one.")
        if ch.total_failures >= MAX_TOTAL_FAILURES:
            raise ApiError(410, "otp_locked", "Too many incorrect attempts. Request a new code.")
        if ch.decoy or not hmac.compare_digest(ch.code_hash, _hash(ch.id, code.strip())):
            ch.attempts += 1
            ch.total_failures += 1
            remaining = MAX_ATTEMPTS - ch.attempts
            if ch.attempts >= MAX_ATTEMPTS:
                ch.cooldown_until, ch.attempts, remaining = now + COOLDOWN, 0, 0
            raise _fail(
                self.s, 400, "otp_invalid", "That code is not correct.",
                [{"field": "code", "code": "attemptsRemaining", "message": str(remaining)}] + ([{"field": "code", "code": "cooldownSeconds", "message": "60"}] if remaining == 0 else []),
            )
        ch.consumed_at = now
        self.s.flush()
        return ch
