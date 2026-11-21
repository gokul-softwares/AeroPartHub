"""Authentication dependencies.

Sessions are opaque tokens looked up server-side. Web clients carry them in HttpOnly cookies (+ `X-CSRF-Token` on unsafe
methods); native clients send `Authorization: Bearer <token>` (no CSRF needed). Routes depend only on `get_customer` /
`require_permission(...)`.
"""
from __future__ import annotations

import hmac
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone

from fastapi import Depends, Request

from app.core.database import UnitOfWork, get_uow
from app.core.errors import ApiError
from app.core.permissions import permissions_for

CUSTOMER_COOKIE = "zp_session"
STAFF_COOKIE = "zp_staff_session"
UNSAFE = {"POST", "PUT", "PATCH", "DELETE"}


@dataclass(frozen=True)
class StaffContext:
    id: str
    name: str
    email: str
    roles: list[str]
    permissions: frozenset[str] = field(default_factory=frozenset)
    session_id: str = ""


@dataclass(frozen=True)
class CustomerContext:
    id: str
    email: str
    full_name: str
    session_id: str


@dataclass
class AdminContext:
    """Everything an admin operation needs: who, request metadata (for audit) and the unit of work."""

    staff: StaffContext
    uow: UnitOfWork
    request_id: str
    ip: str | None
    device: str | None


def _extract(request: Request, cookie_name: str) -> tuple[str | None, bool]:
    """Returns (token, via_cookie)."""
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        return auth[7:].strip() or None, False
    token = request.cookies.get(cookie_name)
    return (token or None), True


def _check_csrf(request: Request, session_row) -> None:
    from app.modules.auth.sessions import sha256

    given = request.headers.get("x-csrf-token", "")
    if not given or not hmac.compare_digest(sha256(given), session_row.csrf_hash):
        raise ApiError(403, "csrf_failed", "Missing or invalid CSRF token.")


def _resolve(request: Request, uow: UnitOfWork, cookie_name: str):
    from app.modules.auth.sessions import SessionService

    token, via_cookie = _extract(request, cookie_name)
    if not token:
        return None
    row = SessionService(uow.session).resolve(token)
    if row is None:
        return None
    if via_cookie and request.method in UNSAFE:
        _check_csrf(request, row)
    return row


def _unauthorized() -> ApiError:
    return ApiError(401, "unauthorized", "Authentication required.", headers={"WWW-Authenticate": "Bearer"})


def get_optional_customer(request: Request, uow: UnitOfWork = Depends(get_uow)) -> CustomerContext | None:
    from app.models_auth import Customer

    row = _resolve(request, uow, CUSTOMER_COOKIE)
    if row is None or row.realm != "customer":
        return None
    c = uow.session.get(Customer, row.subject_id)
    if c is None or c.status != "active":
        return None
    return CustomerContext(c.id, c.email, c.full_name, row.id)


def get_customer(ctx: CustomerContext | None = Depends(get_optional_customer)) -> CustomerContext:
    if ctx is None:
        raise _unauthorized()
    return ctx


def get_staff(request: Request, uow: UnitOfWork = Depends(get_uow)) -> StaffContext:
    from sqlalchemy import select

    from app.models_auth import StaffMember, StaffRole

    row = _resolve(request, uow, STAFF_COOKIE)
    if row is None:
        raise _unauthorized()
    if row.realm != "staff":
        raise ApiError(403, "forbidden", "Customers cannot access the admin console.")  # FR-026
    staff = uow.session.get(StaffMember, row.subject_id)
    if staff is None or staff.state != "active":
        raise _unauthorized()
    roles = sorted(uow.session.execute(select(StaffRole.role).where(StaffRole.staff_id == staff.id)).scalars())
    now = datetime.now(timezone.utc)
    if staff.last_active_at is None or now - staff.last_active_at > timedelta(seconds=60):
        staff.last_active_at = now
    # permissions are resolved on every request, so a role change applies on the very next call (FR-026)
    return StaffContext(staff.id, staff.full_name, staff.email, roles, permissions_for(roles), row.id)


def require_permission(*permissions: str):
    """Dependency factory: default deny; all listed permissions must be held."""

    def dependency(request: Request, staff: StaffContext = Depends(get_staff), uow: UnitOfWork = Depends(get_uow)) -> AdminContext:
        missing = [p for p in permissions if p not in staff.permissions]
        if missing:
            raise ApiError(403, "forbidden", "You do not have permission to do this.", [{"field": "permission", "code": "required", "message": m} for m in missing])
        return AdminContext(
            staff=staff,
            uow=uow,
            request_id=getattr(request.state, "request_id", "unknown"),
            ip=request.client.host if request.client else None,
            device=request.headers.get("user-agent"),
        )

    return dependency
