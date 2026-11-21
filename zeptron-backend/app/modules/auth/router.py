"""/auth/* — customer and staff authentication."""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Request, Response
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from pydantic import EmailStr, Field

from app.core.config import AppConfig
from app.core.database import UnitOfWork, get_uow
from app.core.errors import ApiError
from app.core.ratelimit import rate_limit
from app.core.security import CUSTOMER_COOKIE, STAFF_COOKIE, CustomerContext, StaffContext, get_customer, get_optional_customer, get_staff
from app.models_auth import AuthSession, Customer, StaffMember
from app.modules.auth.otp import challenge_view
from app.modules.auth.service import AuthResult, CustomerAuthService, RequestMeta, StaffAuthService, customer_view, staff_view
from app.modules.auth.sessions import SessionService, sha256
from app.schemas import CamelModel

router = APIRouter(prefix="/auth")
limit = rate_limit("auth", 30, 60)


class EmailIn(CamelModel):
    email: EmailStr


class RegisterCompleteIn(CamelModel):
    registration_token: str
    full_name: str = Field(min_length=1, max_length=100)
    password: str = Field(max_length=128)
    remember: bool = False


class OtpVerifyIn(CamelModel):
    challenge_id: str
    code: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")


class OtpResendIn(CamelModel):
    challenge_id: str


class LoginIn(CamelModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    remember: bool = False


class LoginOtpIn(CamelModel):
    email: EmailStr
    remember: bool = False


class GoogleIn(CamelModel):
    credential: str = Field(min_length=1, max_length=4096)
    remember: bool = False


class ResetIn(CamelModel):
    token: str
    new_password: str = Field(max_length=128)


class ChangePasswordIn(CamelModel):
    current_password: str | None = Field(default=None, max_length=128)
    new_password: str = Field(max_length=128)


class StaffSetupIn(CamelModel):
    token: str
    password: str = Field(max_length=128)


# ───────────── helpers ─────────────
def meta_from(request: Request) -> RequestMeta:
    return RequestMeta(
        client="mobile" if request.headers.get("x-client", "").lower() == "mobile" else "web",
        ip=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
        request_id=getattr(request.state, "request_id", None),
    )


def _json(data: Any, status: int = 200) -> JSONResponse:
    resp = JSONResponse(jsonable_encoder(data, by_alias=True), status_code=status)
    resp.headers["Cache-Control"] = "no-store"
    return resp


def session_response(result: AuthResult, meta: RequestMeta, status: int = 200, extra: dict | None = None) -> JSONResponse:
    s = result.session
    body: dict[str, Any] = {"realm": result.realm, "expiresAt": s.expires_at, "csrfToken": s.csrf_token, "user": result.user, **(extra or {})}
    if meta.client == "mobile":
        body["token"] = s.token  # native clients keep it in secure storage; shown once
    resp = _json(body, status)
    if meta.client != "mobile":
        cfg = AppConfig.get()
        resp.set_cookie(
            STAFF_COOKIE if result.realm == "staff" else CUSTOMER_COOKIE, s.token, httponly=True, secure=cfg.cookie_secure, samesite="lax",
            max_age=s.max_age_seconds, path="/", domain=cfg.cookie_domain,
        )
    return resp


def _clear_cookies(resp: Response) -> None:
    cfg = AppConfig.get()
    for name in (CUSTOMER_COOKIE, STAFF_COOKIE):
        resp.delete_cookie(name, path="/", domain=cfg.cookie_domain)


def _any_session(request: Request, uow: UnitOfWork) -> AuthSession | None:
    token = None
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        token = auth[7:].strip()
    token = token or request.cookies.get(STAFF_COOKIE) or request.cookies.get(CUSTOMER_COOKIE)
    return SessionService(uow.session).resolve(token) if token else None


# ───────────── customer: registration ─────────────
@router.post("/register", tags=["Auth"], status_code=201, summary="Start sign-up: email only; sends a 6-digit OTP", dependencies=[Depends(limit)])
def register(dto: EmailIn, uow: UnitOfWork = Depends(get_uow)):
    ch = CustomerAuthService(uow).start_registration(dto.email)
    return _json({"challenge": challenge_view(ch)}, 201)


@router.post("/otp/verify", tags=["Auth"], summary="Verify an OTP; result depends on its purpose", dependencies=[Depends(limit)])
def otp_verify(dto: OtpVerifyIn, request: Request, uow: UnitOfWork = Depends(get_uow), me: CustomerContext | None = Depends(get_optional_customer)):
    svc = CustomerAuthService(uow)
    meta = meta_from(request)
    ch = svc.otp.verify(dto.challenge_id, dto.code, purposes={"register", "login", "google_link", "email_change"})
    if ch.purpose == "register":
        return _json(svc.registration_token(ch))
    if ch.purpose == "login":
        return session_response(svc.login_with_otp(ch, meta), meta)
    if ch.purpose == "google_link":
        return session_response(svc.confirm_google_link(ch, meta), meta)
    if me is None or me.id != ch.subject_id:  # email_change must be confirmed from the signed-in account
        raise ApiError(401, "unauthorized", "Sign in to confirm this change.")
    return _json({"user": customer_view(svc.apply_email_change(ch))})


@router.post("/otp/resend", tags=["Auth"], summary="Resend an OTP (available 30 s after the previous one)", dependencies=[Depends(limit)])
def otp_resend(dto: OtpResendIn, uow: UnitOfWork = Depends(get_uow)):
    ch = CustomerAuthService(uow).otp.resend(dto.challenge_id, purposes={"register", "login", "google_link", "email_change"})
    return _json({"challenge": challenge_view(ch)})


@router.post("/register/complete", tags=["Auth"], status_code=201, summary="Finish sign-up with name + password; signs the user in", dependencies=[Depends(limit)])
def register_complete(dto: RegisterCompleteIn, request: Request, uow: UnitOfWork = Depends(get_uow)):
    meta = meta_from(request)
    return session_response(CustomerAuthService(uow).complete_registration(dto.registration_token, dto.full_name, dto.password, meta, dto.remember), meta, 201)


# ───────────── customer: login / password ─────────────
@router.post("/login", tags=["Auth"], summary="Email + password", dependencies=[Depends(limit)])
def login(dto: LoginIn, request: Request, uow: UnitOfWork = Depends(get_uow)):
    meta = meta_from(request)
    return session_response(CustomerAuthService(uow).login_password(dto.email, dto.password, meta, dto.remember), meta)


@router.post("/login/otp", tags=["Auth"], status_code=202, summary="Passwordless: email me a one-time code", dependencies=[Depends(limit)])
def login_otp(dto: LoginOtpIn, uow: UnitOfWork = Depends(get_uow)):
    ch = CustomerAuthService(uow).request_login_otp(dto.email, dto.remember)
    return _json({"challenge": challenge_view(ch)}, 202)


@router.post("/google", tags=["Auth"], summary="Continue with Google (ID token)", dependencies=[Depends(limit)])
def google(dto: GoogleIn, request: Request, uow: UnitOfWork = Depends(get_uow)):
    meta = meta_from(request)
    result, challenge = CustomerAuthService(uow).social_login(dto.credential, meta, dto.remember)
    if result is not None:
        return session_response(result, meta)
    return _json({"requiresLinkConfirmation": True, "challenge": challenge_view(challenge)}, 202)


@router.post("/password/forgot", tags=["Auth"], status_code=202, summary="Email a reset link (always 202)", dependencies=[Depends(limit)])
def forgot(dto: EmailIn, uow: UnitOfWork = Depends(get_uow)):
    CustomerAuthService(uow).forgot_password(dto.email)
    return Response(status_code=202)


@router.post("/password/reset", tags=["Auth"], status_code=204, summary="Set a new password with the emailed token", dependencies=[Depends(limit)])
def reset(dto: ResetIn, uow: UnitOfWork = Depends(get_uow)):
    CustomerAuthService(uow).reset_password(dto.token, dto.new_password)
    return Response(status_code=204)


@router.post("/password/change", tags=["Auth"], status_code=204, summary="Change password (other sessions are signed out)")
def change_password(dto: ChangePasswordIn, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    CustomerAuthService(uow).change_password(me.id, dto.current_password, dto.new_password, me.session_id)
    return Response(status_code=204)


# ───────────── sessions (both realms) ─────────────
@router.get("/session", tags=["Auth"], summary="Current session and user (rotates the CSRF token)")
def current_session(request: Request, uow: UnitOfWork = Depends(get_uow)):
    import secrets

    row = _any_session(request, uow)
    if row is None:
        raise ApiError(401, "unauthorized", "Authentication required.")
    s = uow.session
    if row.realm == "staff":
        st = s.get(StaffMember, row.subject_id)
        if st is None or st.state != "active":
            raise ApiError(401, "unauthorized", "Authentication required.")
        user = staff_view(s, st)
    else:
        c = s.get(Customer, row.subject_id)
        if c is None or c.status != "active":
            raise ApiError(401, "unauthorized", "Authentication required.")
        user = customer_view(c)
    csrf = secrets.token_urlsafe(24)
    row.csrf_hash = sha256(csrf)
    return _json({"realm": row.realm, "expiresAt": row.expires_at, "csrfToken": csrf, "user": user})


@router.post("/logout", tags=["Auth"], status_code=204, summary="Invalidate this session server-side")
def logout(request: Request, uow: UnitOfWork = Depends(get_uow)):
    row = _any_session(request, uow)
    if row:
        SessionService(uow.session).revoke(row.id)
    resp = Response(status_code=204)
    _clear_cookies(resp)
    return resp


@router.post("/logout-all", tags=["Auth"], status_code=204, summary="Sign out of every device")
def logout_all(request: Request, uow: UnitOfWork = Depends(get_uow)):
    row = _any_session(request, uow)
    if row is None:
        raise ApiError(401, "unauthorized", "Authentication required.")
    SessionService(uow.session).revoke_all(row.realm, row.subject_id)
    resp = Response(status_code=204)
    _clear_cookies(resp)
    return resp


@router.get("/sessions", tags=["Auth"], summary="Active sessions of the signed-in user (FR-025)")
def list_sessions(request: Request, uow: UnitOfWork = Depends(get_uow)):
    row = _any_session(request, uow)
    if row is None:
        raise ApiError(401, "unauthorized", "Authentication required.")
    rows = SessionService(uow.session).list_active(row.realm, row.subject_id)
    return _json({"data": [
        {"id": r.id, "current": r.id == row.id, "client": r.client, "ip": r.ip, "userAgent": r.user_agent, "createdAt": r.created_at, "lastSeenAt": r.last_seen_at, "expiresAt": r.expires_at, "remember": r.remember}
        for r in rows
    ]})


@router.delete("/sessions/{session_id}", tags=["Auth"], status_code=204, summary="Sign out one device")
def revoke_session(session_id: str, request: Request, uow: UnitOfWork = Depends(get_uow)):
    row = _any_session(request, uow)
    if row is None:
        raise ApiError(401, "unauthorized", "Authentication required.")
    if not SessionService(uow.session).revoke(session_id, subject_id=row.subject_id):
        raise ApiError(404, "session_not_found", "Session not found.")
    return Response(status_code=204)


# ───────────── staff ─────────────
@router.post("/staff/login", tags=["Auth"], summary="Staff: company email + password (roles come from the database)", dependencies=[Depends(limit)])
def staff_login(dto: LoginIn, request: Request, uow: UnitOfWork = Depends(get_uow)):
    meta = meta_from(request)
    return session_response(StaffAuthService(uow).login(dto.email, dto.password, meta), meta)


@router.post("/staff/setup", tags=["Auth"], summary="Accept an invitation: set the password (link valid 72 h)", dependencies=[Depends(limit)])
def staff_setup(dto: StaffSetupIn, request: Request, uow: UnitOfWork = Depends(get_uow)):
    meta = meta_from(request)
    return session_response(StaffAuthService(uow).setup_password(dto.token, dto.password, meta), meta)


@router.post("/staff/forgot", tags=["Auth"], status_code=202, dependencies=[Depends(limit)])
def staff_forgot(dto: EmailIn, uow: UnitOfWork = Depends(get_uow)):
    StaffAuthService(uow).forgot_password(dto.email)
    return Response(status_code=202)


@router.post("/staff/reset", tags=["Auth"], status_code=204, dependencies=[Depends(limit)])
def staff_reset(dto: ResetIn, uow: UnitOfWork = Depends(get_uow)):
    StaffAuthService(uow).reset_password(dto.token, dto.new_password)
    return Response(status_code=204)


@router.post("/staff/password/change", tags=["Auth"], status_code=204)
def staff_change_password(dto: ChangePasswordIn, uow: UnitOfWork = Depends(get_uow), staff: StaffContext = Depends(get_staff)):
    if not dto.current_password:
        raise ApiError(422, "validation_failed", "Current password is required.", [{"field": "currentPassword", "code": "required", "message": "Required."}])
    StaffAuthService(uow).change_password(staff.id, dto.current_password, dto.new_password, staff.session_id)
    return Response(status_code=204)
