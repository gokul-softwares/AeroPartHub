"""Admin: staff & roles, staff activity (audit), customer directory. Owner/Admin only (see permissions matrix)."""
from __future__ import annotations

from datetime import datetime, time, timezone
from typing import Any, Literal

from fastapi import APIRouter, Depends, Header, Request, Response
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from pydantic import EmailStr, Field
from sqlalchemy import func, or_, select

from app.core.errors import ApiError, not_found
from app.core.pagination import clamp_limit, decode_cursor, page_info
from app.core.security import AdminContext, require_permission
from app.models import AuditEvent
from app.models_auth import Customer
from app.modules.staff.service import StaffAdminService
from app.schemas import StrictModel

router = APIRouter(prefix="/admin")
Role = Literal["owner_admin", "inventory_manager", "order_manager", "support"]


class StaffInvite(StrictModel):
    full_name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    roles: list[str] = Field(min_length=1)


class StaffPatch(StrictModel):
    full_name: str | None = Field(default=None, max_length=100)
    roles: list[str] | None = None


def _json(data: Any, status: int = 200, etag: int | None = None) -> JSONResponse:
    resp = JSONResponse(jsonable_encoder(data, by_alias=True), status_code=status)
    resp.headers["Cache-Control"] = "no-store"
    if etag is not None:
        resp.headers["ETag"] = f'"{etag}"'
    return resp


# ───────────── staff ─────────────
@router.get("/staff", tags=["Admin Staff"])
def list_staff(state: Literal["invited", "active", "deactivated"] | None = None, role: Role | None = None, q: str | None = None, ctx: AdminContext = Depends(require_permission("staff.manage"))):
    return _json({"data": StaffAdminService(ctx).list(state, role, q)})


@router.get("/staff/{staff_id}", tags=["Admin Staff"])
def get_staff_member(staff_id: str, ctx: AdminContext = Depends(require_permission("staff.manage"))):
    v = StaffAdminService(ctx).get(staff_id)
    return _json(v, etag=v["version"])


@router.post("/staff/invitations", tags=["Admin Staff"], status_code=201, summary="Invite a staff member (welcome email with a 72-hour set-password link)")
def invite(dto: StaffInvite, ctx: AdminContext = Depends(require_permission("staff.manage"))):
    v = StaffAdminService(ctx).invite(dto.full_name, dto.email, dto.roles)
    return _json(v, 201, v["version"])


@router.post("/staff/{staff_id}/resend-invitation", tags=["Admin Staff"], status_code=204)
def resend(staff_id: str, ctx: AdminContext = Depends(require_permission("staff.manage"))):
    StaffAdminService(ctx).resend_invitation(staff_id)
    return Response(status_code=204)


@router.patch("/staff/{staff_id}", tags=["Admin Staff"], summary="Rename / change roles (each role added or removed independently)")
def patch_staff(staff_id: str, dto: StaffPatch, if_match: str | None = Header(default=None), ctx: AdminContext = Depends(require_permission("staff.manage"))):
    v = StaffAdminService(ctx).update(staff_id, dto.full_name, dto.roles, if_match)
    return _json(v, etag=v["version"])


@router.post("/staff/{staff_id}/deactivate", tags=["Admin Staff"], summary="Deactivate (signs the person out everywhere)")
def deactivate(staff_id: str, ctx: AdminContext = Depends(require_permission("staff.manage"))):
    v = StaffAdminService(ctx).deactivate(staff_id)
    return _json(v, etag=v["version"])


@router.post("/staff/{staff_id}/activate", tags=["Admin Staff"])
def activate(staff_id: str, ctx: AdminContext = Depends(require_permission("staff.manage"))):
    v = StaffAdminService(ctx).activate(staff_id)
    return _json(v, etag=v["version"])


@router.post("/staff/{staff_id}/reset-password", tags=["Admin Staff"], status_code=204, summary="Email the staff member a password-reset link")
def reset_password(staff_id: str, ctx: AdminContext = Depends(require_permission("staff.manage"))):
    StaffAdminService(ctx).reset_password(staff_id)
    return Response(status_code=204)


# ───────────── staff activity (audit log) ─────────────
def _audit_view(e: AuditEvent) -> dict[str, Any]:
    return {
        "id": e.id, "at": e.at, "actor": {"id": e.actor_id, "name": e.actor_name}, "roleAtTime": [r for r in (e.actor_roles or "").split(",") if r],
        "module": e.module, "action": e.action, "entity": {"type": e.entity_type, "id": e.entity_id, "reference": e.entity_ref}, "outcome": e.outcome,
        "before": e.before, "after": e.after, "requestId": e.request_id, "ip": e.ip, "device": e.device,
    }


@router.get("/audit", tags=["Admin Audit"], summary="Staff activity: every staff/role change and security event")
def search_audit(
    request: Request, actor: str | None = None, module: str | None = None, action: str | None = None, entityType: str | None = None, entityId: str | None = None,
    outcome: Literal["success", "failed"] | None = None, q: str | None = None, limit: int | None = None, cursor: str | None = None,
    ctx: AdminContext = Depends(require_permission("staff_activity.read")),
):
    qp = request.query_params
    stmt = select(AuditEvent).order_by(AuditEvent.at.desc(), AuditEvent.id.desc())
    for col, val in ((AuditEvent.actor_id, actor), (AuditEvent.module, module), (AuditEvent.action, action), (AuditEvent.entity_type, entityType), (AuditEvent.entity_id, entityId), (AuditEvent.outcome, outcome)):
        if val:
            stmt = stmt.where(col == val)
    for key, op in (("from", lambda d: AuditEvent.at >= d), ("to", lambda d: AuditEvent.at < d)):
        if qp.get(key):
            try:
                d = datetime.fromisoformat(qp[key]).date()
            except ValueError:
                raise ApiError(400, "invalid_date", f"'{key}' must be a date (YYYY-MM-DD).")
            from datetime import timedelta
            stmt = stmt.where(op(datetime.combine(d if key == "from" else d + timedelta(days=1), time.min, tzinfo=timezone.utc)))
    if q:
        like = f"%{q.lower().replace('%', '').replace('_', '')}%"
        stmt = stmt.where(or_(func.lower(AuditEvent.entity_ref).like(like), func.lower(AuditEvent.actor_name).like(like), func.lower(AuditEvent.action).like(like)))
    lim, off = clamp_limit(limit), decode_cursor(cursor)
    rows = ctx.uow.session.execute(stmt.limit(lim + 1).offset(off)).scalars().all()
    return _json({"data": [_audit_view(r) for r in rows[:lim]], "page": page_info(lim, off, len(rows))})


@router.get("/audit/{event_id}", tags=["Admin Audit"])
def get_audit(event_id: str, ctx: AdminContext = Depends(require_permission("staff_activity.read"))):
    e = ctx.uow.session.get(AuditEvent, event_id)
    if not e:
        raise not_found("audit_event_not_found", "Event not found.")
    return _json(_audit_view(e))


# ───────────── customers (read-only directory; shows the Business Buyer tag) ─────────────
def _customer_view(c: Customer) -> dict[str, Any]:
    return {"id": c.id, "fullName": c.full_name, "email": c.email, "phone": c.phone, "accountType": c.account_type, "gstin": c.gstin, "joinedAt": c.created_at, "lastLoginAt": c.last_login_at, "status": c.status}


@router.get("/customers", tags=["Admin Customers"], summary="Customer directory; filter B2B vs B2C (FR-028)")
def list_customers(
    type: Literal["b2c", "b2b"] | None = None, q: str | None = None, limit: int | None = None, cursor: str | None = None,
    ctx: AdminContext = Depends(require_permission("customers.read")),
):
    stmt = select(Customer).order_by(Customer.created_at.desc(), Customer.id)
    if type:
        stmt = stmt.where(Customer.account_type == type)
    if q:
        like = f"%{q.lower().replace('%', '').replace('_', '')}%"
        stmt = stmt.where(or_(func.lower(Customer.full_name).like(like), func.lower(Customer.email).like(like)))
    lim, off = clamp_limit(limit), decode_cursor(cursor)
    rows = ctx.uow.session.execute(stmt.limit(lim + 1).offset(off)).scalars().all()
    return _json({"data": [_customer_view(r) for r in rows[:lim]], "page": page_info(lim, off, len(rows))})


@router.get("/customers/{customer_id}", tags=["Admin Customers"])
def get_customer_admin(customer_id: str, ctx: AdminContext = Depends(require_permission("customers.read"))):
    c = ctx.uow.session.get(Customer, customer_id)
    if not c:
        raise not_found("customer_not_found", "Customer not found.")
    return _json(_customer_view(c))
