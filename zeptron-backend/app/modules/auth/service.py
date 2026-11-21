"""Customer and staff authentication flows (FR-018 … FR-026, FR-081)."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import AppConfig
from app.core.database import UnitOfWork
from app.core.errors import ApiError, conflict, unprocessable
from app.core.ids import new_id
from app.core.navigation import sections_for
from app.core.permissions import permissions_for
from app.models_auth import Customer, OAuthIdentity, OtpChallenge, StaffMember, StaffRole
from app.modules.audit.service import AuditService
from app.modules.auth.otp import OtpService
from app.modules.auth.passwords import assert_strong, burn_verify, get_hasher
from app.modules.auth.sessions import IssuedSession, SessionService
from app.modules.auth.social import SocialProviderFactory
from app.modules.auth.tokens import AuthTokenService, LoginThrottle
from app.modules.notifications.service import NotificationService


def _now() -> datetime:
    return datetime.now(timezone.utc)


def norm_email(email: str) -> str:
    return email.strip().lower()


@dataclass
class RequestMeta:
    client: str = "web"  # web | mobile
    ip: str | None = None
    user_agent: str | None = None
    request_id: str | None = None


@dataclass
class AuthResult:
    realm: str
    session: IssuedSession
    user: dict[str, Any]


INVALID_CREDENTIALS = ("invalid_credentials", "Invalid email or password.")


def customer_view(c: Customer) -> dict[str, Any]:
    return {
        "id": c.id, "fullName": c.full_name, "email": c.email, "emailVerified": c.email_verified_at is not None,
        "phone": c.phone, "alternatePhone": c.alternate_phone, "accountType": c.account_type, "gstin": c.gstin,
        "memberSince": c.created_at, "hasPassword": c.password_hash is not None,
        "preferences": {"notificationChannel": c.notification_channel},
    }


def staff_roles(session: Session, staff_id: str) -> list[str]:
    return sorted(session.execute(select(StaffRole.role).where(StaffRole.staff_id == staff_id)).scalars())


def staff_view(session: Session, st: StaffMember) -> dict[str, Any]:
    roles = staff_roles(session, st.id)
    perms = permissions_for(roles)
    return {"id": st.id, "fullName": st.full_name, "email": st.email, "roles": roles, "permissions": sorted(perms), "navigation": sections_for(perms)}


class CustomerAuthService:
    def __init__(self, uow: UnitOfWork) -> None:
        self.uow = uow
        self.s: Session = uow.session
        self.cfg = AppConfig.get()
        self.notify = NotificationService(self.s, uow)
        self.otp = OtpService(self.s, self.notify)
        self.sessions = SessionService(self.s)
        self.tokens = AuthTokenService(self.s)
        self.throttle = LoginThrottle(self.s)

    # ── helpers ──────────────────────────────────────────────────────────
    def by_email(self, email: str) -> Customer | None:
        return self.s.execute(select(Customer).where(func.lower(Customer.email) == norm_email(email))).scalar_one_or_none()

    def _login(self, c: Customer, meta: RequestMeta, remember: bool) -> AuthResult:
        c.last_login_at = _now()
        issued = self.sessions.create(realm="customer", subject_id=c.id, client=meta.client, remember=remember, ip=meta.ip, user_agent=meta.user_agent)
        return AuthResult("customer", issued, customer_view(c))

    # ── registration: email → OTP → profile (FR-018/019/020) ────────────────
    def start_registration(self, email: str) -> OtpChallenge:
        if self.by_email(email):
            raise conflict("email_taken", "An account with this email already exists. Try signing in instead.", [{"field": "email", "code": "taken", "message": "Email already registered."}])
        return self.otp.issue(purpose="register", realm="customer", email=email)

    def registration_token(self, ch: OtpChallenge) -> dict[str, Any]:
        return {"registrationToken": self.tokens.issue(kind="registration", realm="customer", email=ch.email), "email": ch.email}

    def complete_registration(self, raw_token: str, full_name: str, password: str, meta: RequestMeta, remember: bool = False) -> AuthResult:
        name = " ".join(full_name.split())
        if len(name) < 2:
            raise unprocessable("validation_failed", "Full name is required.", [{"field": "fullName", "code": "required", "message": "Enter your full name."}])
        assert_strong(password)
        tok = self.tokens.consume(raw=raw_token, kind="registration", realm="customer")
        if self.by_email(tok.email):
            raise conflict("email_taken", "An account with this email already exists.")
        c = Customer(id=new_id("customer"), full_name=name[:100], email=tok.email, email_verified_at=_now(), password_hash=get_hasher().hash(password))
        self.s.add(c)
        try:
            self.s.flush()
        except IntegrityError:
            raise conflict("email_taken", "An account with this email already exists.")
        return self._login(c, meta, remember)  # auto-login on completion

    # ── login: email + password (FR-021) ─────────────────────────────────────
    def login_password(self, email: str, password: str, meta: RequestMeta, remember: bool = False) -> AuthResult:
        email = norm_email(email)
        self.throttle.check("customer", email)
        c = self.by_email(email)
        ok = False
        if c and c.password_hash and c.status == "active":
            ok = get_hasher().verify(password, c.password_hash)
        else:
            burn_verify(password)  # equalise timing for unknown / passwordless accounts
        if not ok:
            self.throttle.failure("customer", email)
            raise ApiError(401, *INVALID_CREDENTIALS)
        self.throttle.success("customer", email)
        return self._login(c, meta, remember)

    # ── login: email + OTP (FR-022) ──────────────────────────────────────────
    def request_login_otp(self, email: str, remember: bool = False) -> OtpChallenge:
        self.throttle.check("customer", email)
        c = self.by_email(email)
        real = bool(c and c.status == "active")
        return self.otp.issue(purpose="login", realm="customer", email=email, subject_id=c.id if real else None, payload={"remember": remember}, send=real)

    def login_with_otp(self, ch: OtpChallenge, meta: RequestMeta) -> AuthResult:
        c = self.s.get(Customer, ch.subject_id)
        if not c or c.status != "active":
            raise ApiError(400, "otp_invalid", "That code is not correct.")
        if not c.email_verified_at:
            c.email_verified_at = _now()
        return self._login(c, meta, bool((ch.payload or {}).get("remember")))

    # ── password reset (FR-023) ──────────────────────────────────────────────
    def forgot_password(self, email: str) -> None:
        c = self.by_email(email)
        if not c or c.status != "active":
            return  # identical response either way
        raw = self.tokens.issue(kind="password_reset", realm="customer", email=c.email, subject_id=c.id)
        self.notify.enqueue_email("password_reset", c.email, {"name": c.full_name.split(" ")[0], "url": f"{self.cfg.store_base_url.rstrip('/')}/reset-password?token={raw}"})

    def reset_password(self, raw_token: str, new_password: str) -> None:
        assert_strong(new_password, "newPassword")
        tok = self.tokens.consume(raw=raw_token, kind="password_reset", realm="customer")
        c = self.s.get(Customer, tok.subject_id)
        if not c:
            raise ApiError(400, "token_invalid", "This link is invalid or has already been used.")
        c.password_hash = get_hasher().hash(new_password)
        c.version += 1
        self.sessions.revoke_all("customer", c.id)
        self.throttle.success("customer", c.email)
        self.notify.enqueue_email("security_notice", c.email, {"subject": "Your Zeptron password was changed", "message": "Your password was just reset. If this wasn't you, contact support immediately."})

    def change_password(self, customer_id: str, current: str | None, new: str, keep_session_id: str) -> None:
        c = self.s.get(Customer, customer_id)
        assert_strong(new, "newPassword")
        if c.password_hash and not (current and get_hasher().verify(current, c.password_hash)):
            raise ApiError(400, "invalid_current_password", "Your current password is not correct.", [{"field": "currentPassword", "code": "invalid", "message": "Incorrect password."}])
        c.password_hash = get_hasher().hash(new)
        c.version += 1
        self.sessions.revoke_all("customer", c.id, except_session_id=keep_session_id)

    # ── Google (FR-024) ──────────────────────────────────────────────────────
    def social_login(self, credential: str, meta: RequestMeta, remember: bool = False) -> tuple[AuthResult | None, OtpChallenge | None]:
        """Returns (session, None) when signed in, or (None, challenge) when an existing account must confirm linking by OTP."""
        p = SocialProviderFactory.create().verify(credential)
        if not p.email_verified or not p.email:
            raise ApiError(401, "social_email_unverified", "Your Google email address is not verified.")
        ident = self.s.get(OAuthIdentity, (p.provider, p.subject))
        if ident:
            c = self.s.get(Customer, ident.customer_id)
            return self._login(c, meta, remember), None
        existing = self.by_email(p.email)
        if existing:
            ch = self.otp.issue(purpose="google_link", realm="customer", email=existing.email, subject_id=existing.id, payload={"provider": p.provider, "subject": p.subject, "remember": remember})
            return None, ch
        c = Customer(id=new_id("customer"), full_name=p.name[:100], email=p.email, email_verified_at=_now(), password_hash=None)
        self.s.add(c)
        self.s.flush()
        self.s.add(OAuthIdentity(provider=p.provider, subject=p.subject, customer_id=c.id, email=p.email))
        return self._login(c, meta, remember), None

    def confirm_google_link(self, ch: OtpChallenge, meta: RequestMeta) -> AuthResult:
        c = self.s.get(Customer, ch.subject_id)
        pl = ch.payload or {}
        if not self.s.get(OAuthIdentity, (pl["provider"], pl["subject"])):
            self.s.add(OAuthIdentity(provider=pl["provider"], subject=pl["subject"], customer_id=c.id, email=c.email))
        return self._login(c, meta, bool(pl.get("remember")))

    # ── email change (FR-027) ────────────────────────────────────────────────
    def start_email_change(self, customer_id: str, new_email: str, password: str | None) -> OtpChallenge:
        c = self.s.get(Customer, customer_id)
        if c.password_hash and not (password and get_hasher().verify(password, c.password_hash)):
            raise ApiError(400, "invalid_current_password", "Your password is not correct.", [{"field": "password", "code": "invalid", "message": "Incorrect password."}])
        if norm_email(new_email) == c.email:
            raise unprocessable("same_email", "That is already your email address.")
        if self.by_email(new_email):
            raise conflict("email_taken", "That email address is already in use.", [{"field": "newEmail", "code": "taken", "message": "Email already registered."}])
        return self.otp.issue(purpose="email_change", realm="customer", email=new_email, subject_id=customer_id)

    def apply_email_change(self, ch: OtpChallenge) -> Customer:
        c = self.s.get(Customer, ch.subject_id)
        if self.by_email(ch.email):
            raise conflict("email_taken", "That email address is already in use.")
        old = c.email
        c.email, c.email_verified_at, c.version = ch.email, _now(), c.version + 1
        self.notify.enqueue_email("security_notice", old, {"subject": "Your Zeptron email address was changed", "message": f"Your account email was changed to {ch.email}. If this wasn't you, contact support immediately."})
        return c


class StaffAuthService:
    def __init__(self, uow: UnitOfWork) -> None:
        self.uow = uow
        self.s: Session = uow.session
        self.cfg = AppConfig.get()
        self.notify = NotificationService(self.s, uow)
        self.sessions = SessionService(self.s)
        self.tokens = AuthTokenService(self.s)
        self.throttle = LoginThrottle(self.s)
        self.audit = AuditService(self.s)

    def by_email(self, email: str) -> StaffMember | None:
        return self.s.execute(select(StaffMember).where(func.lower(StaffMember.email) == norm_email(email))).scalar_one_or_none()

    def _login(self, st: StaffMember, meta: RequestMeta) -> AuthResult:
        st.last_login_at = st.last_active_at = _now()
        issued = self.sessions.create(realm="staff", subject_id=st.id, client=meta.client, remember=False, ip=meta.ip, user_agent=meta.user_agent)
        return AuthResult("staff", issued, staff_view(self.s, st))

    def login(self, email: str, password: str, meta: RequestMeta) -> AuthResult:
        """FR-026: staff sign in with company email + password only; roles come from the database."""
        email = norm_email(email)
        self.throttle.check("staff", email)
        st = self.by_email(email)
        ok = bool(st and st.password_hash and get_hasher().verify(password, st.password_hash))
        if not st or not st.password_hash:
            burn_verify(password)
        sec = dict(ip=meta.ip, device=meta.user_agent, request_id=meta.request_id)
        if not ok:
            locked = self.throttle.failure("staff", email)
            if st:
                self.audit.record_security(actor_id=st.id, actor_name=st.full_name, roles=staff_roles(self.s, st.id), action="staff.locked" if locked else "staff.login_failed", entity_id=st.id, entity_ref=st.email, outcome="failed", **sec)
                self.s.commit()
            raise ApiError(401, *INVALID_CREDENTIALS)
        if st.state != "active":
            raise ApiError(403, "account_deactivated", "This account has been deactivated. Contact an administrator.")
        self.throttle.success("staff", email)
        self.audit.record_security(actor_id=st.id, actor_name=st.full_name, roles=staff_roles(self.s, st.id), action="staff.login_succeeded", entity_id=st.id, entity_ref=st.email, **sec)
        return self._login(st, meta)

    def setup_password(self, raw_token: str, password: str, meta: RequestMeta) -> AuthResult:
        assert_strong(password)
        tok = self.tokens.consume(raw=raw_token, kind="staff_setup", realm="staff")
        st = self.s.get(StaffMember, tok.subject_id)
        if not st or st.state == "deactivated":
            raise ApiError(403, "account_deactivated", "This account has been deactivated. Contact an administrator.")
        st.password_hash, st.password_set_at, st.state, st.version = get_hasher().hash(password), _now(), "active", st.version + 1
        self.throttle.success("staff", st.email)
        self.audit.record_security(actor_id=st.id, actor_name=st.full_name, roles=staff_roles(self.s, st.id), action="staff.activated", entity_id=st.id, entity_ref=st.email, ip=meta.ip, device=meta.user_agent, request_id=meta.request_id)
        return self._login(st, meta)

    def forgot_password(self, email: str) -> None:
        st = self.by_email(email)
        if not st or st.state != "active":
            return
        self.send_reset_link(st)

    def send_reset_link(self, st: StaffMember, template: str = "password_reset") -> None:
        raw = self.tokens.issue(kind="password_reset", realm="staff", email=st.email, subject_id=st.id)
        self.notify.enqueue_email(template, st.email, {"name": st.full_name.split(" ")[0], "url": f"{self.cfg.admin_base_url.rstrip('/')}/reset-password?token={raw}"})

    def reset_password(self, raw_token: str, new_password: str) -> None:
        assert_strong(new_password, "newPassword")
        tok = self.tokens.consume(raw=raw_token, kind="password_reset", realm="staff")
        st = self.s.get(StaffMember, tok.subject_id)
        if not st or st.state != "active":
            raise ApiError(400, "token_invalid", "This link is invalid or has already been used.")
        st.password_hash, st.password_set_at, st.version = get_hasher().hash(new_password), _now(), st.version + 1
        self.sessions.revoke_all("staff", st.id)
        self.throttle.success("staff", st.email)

    def change_password(self, staff_id: str, current: str, new: str, keep_session_id: str) -> None:
        st = self.s.get(StaffMember, staff_id)
        assert_strong(new, "newPassword")
        if not (st.password_hash and get_hasher().verify(current, st.password_hash)):
            raise ApiError(400, "invalid_current_password", "Your current password is not correct.", [{"field": "currentPassword", "code": "invalid", "message": "Incorrect password."}])
        st.password_hash, st.password_set_at, st.version = get_hasher().hash(new), _now(), st.version + 1
        self.sessions.revoke_all("staff", st.id, except_session_id=keep_session_id)
