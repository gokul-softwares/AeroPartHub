"""Customer management (FR-062): searchable directory with spend, a profile with lifetime value and order history, and an audited export.
Customers are read-only for staff. Opening one customer's profile is itself audited, because it shows personal data."""
from __future__ import annotations

from datetime import date, datetime, time, timedelta
from typing import Any, Literal

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy import select, text

from app.core.errors import not_found, unprocessable
from app.core.pagination import clamp_limit, decode_cursor, page_info
from app.core.security import AdminContext, require_permission
from app.models_commerce import Order
from app.modules.analytics.exports import to_csv
from app.modules.audit.service import AuditService
from app.modules.orders.router import json_response
from app.modules.orders.invoices import IST
from app.modules.orders.views import OrderViews

router = APIRouter(prefix="/admin")
SPEND = ("SELECT customer_id, count(*) AS orders, sum(total_paise) AS spend, min(paid_at) AS first_at, max(paid_at) AS last_at FROM orders "
         "WHERE kind = 'sale' AND payment_status = 'paid' AND status <> 'cancelled' GROUP BY customer_id")
SORTS = {"recent": "c.created_at DESC, c.id", "spend": "COALESCE(s.spend, 0) DESC, c.created_at DESC, c.id", "orders": "COALESCE(s.orders, 0) DESC, c.created_at DESC, c.id"}
EXPORT_LIMIT = 20000


def _view(r) -> dict[str, Any]:
    last_active = max([d for d in (r.last_login_at, r.last_at) if d], default=None)
    return {
        "id": r.id, "fullName": r.full_name, "email": r.email, "phone": r.phone, "accountType": r.account_type, "gstin": r.gstin, "status": r.status, "joinedAt": r.created_at, "lastLoginAt": r.last_login_at,
        "orderCount": int(r.orders or 0), "lifetimeSpendPaise": int(r.spend or 0), "firstOrderAt": r.first_at, "lastOrderAt": r.last_at, "lastActiveAt": last_active,
    }


def _query(ctx: AdminContext, *, q: str | None, type_: str | None, joined_from: date | None, joined_to: date | None, min_spend: int | None, sort: str, limit: int, offset: int):
    where, params = ["1=1"], {"l": limit, "o": offset}
    if q:
        where.append("(lower(c.full_name) LIKE :q ESCAPE '\\' OR lower(c.email) LIKE :q ESCAPE '\\' OR c.phone LIKE :q ESCAPE '\\')")
        params["q"] = "%" + q.strip().lower().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
    if type_:
        where.append("c.account_type = :t")
        params["t"] = type_
    if joined_from:
        where.append("c.created_at >= :jf")
        params["jf"] = datetime.combine(joined_from, time.min, IST)
    if joined_to:
        where.append("c.created_at < :jt")
        params["jt"] = datetime.combine(joined_to + timedelta(days=1), time.min, IST)  # the whole of that Indian day
    if min_spend is not None:
        where.append("COALESCE(s.spend, 0) >= :ms")
        params["ms"] = min_spend
    sql = f"SELECT c.*, s.orders, s.spend, s.first_at, s.last_at FROM customers c LEFT JOIN ({SPEND}) s ON s.customer_id = c.id WHERE {' AND '.join(where)} ORDER BY {SORTS[sort]} LIMIT :l OFFSET :o"
    return ctx.uow.session.execute(text(sql), params).all()


@router.get("/customers", tags=["Admin Customers"], summary="Customer directory with order count and lifetime spend; search, filter and sort")
def list_customers(
    q: str | None = None, type: Literal["b2c", "b2b"] | None = None, joined_from: date | None = Query(default=None, alias="joinedFrom"), joined_to: date | None = Query(default=None, alias="joinedTo"),
    min_spend_paise: int | None = Query(default=None, alias="minSpendPaise", ge=0), sort: Literal["recent", "spend", "orders"] = "recent", limit: int | None = None, cursor: str | None = None,
    ctx: AdminContext = Depends(require_permission("customers.read")),
):
    lim, off = clamp_limit(limit), decode_cursor(cursor)
    rows = _query(ctx, q=q, type_=type, joined_from=joined_from, joined_to=joined_to, min_spend=min_spend_paise, sort=sort, limit=lim + 1, offset=off)
    return json_response({"data": [_view(r) for r in rows[:lim]], "page": page_info(lim, off, len(rows))})


@router.get("/customers/export", tags=["Admin Customers"], summary="CSV of the directory with the same filters (personal data: audited)")
def export_customers(
    q: str | None = None, type: Literal["b2c", "b2b"] | None = None, joined_from: date | None = Query(default=None, alias="joinedFrom"), joined_to: date | None = Query(default=None, alias="joinedTo"),
    min_spend_paise: int | None = Query(default=None, alias="minSpendPaise", ge=0), sort: Literal["recent", "spend", "orders"] = "recent", ctx: AdminContext = Depends(require_permission("customers.read")),
):
    rows = _query(ctx, q=q, type_=type, joined_from=joined_from, joined_to=joined_to, min_spend=min_spend_paise, sort=sort, limit=EXPORT_LIMIT + 1, offset=0)
    if len(rows) > EXPORT_LIMIT:
        raise unprocessable("range_too_large", "Too many customers. Narrow the filters.")
    data = [_view(r) for r in rows]
    AuditService(ctx.uow.session).record(ctx, module="customers", action="customers.exported", entity_type="customers", entity_id=None, after={"rows": len(data), "q": q, "type": type, "minSpendPaise": min_spend_paise})
    columns = [("id", "Customer ID"), ("fullName", "Name"), ("email", "Email"), ("phone", "Phone"), ("accountType", "Type"), ("gstin", "GSTIN"), ("joinedAt", "Joined"), ("orderCount", "Orders"),
               ("lifetimeSpendPaise", "Lifetime spend (paise)"), ("lastOrderAt", "Last order"), ("lastActiveAt", "Last active")]
    return Response(to_csv(columns, data), media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="customers.csv"', "Cache-Control": "no-store"})


def _customer(ctx: AdminContext, customer_id: str):
    rows = ctx.uow.session.execute(text(f"SELECT c.*, s.orders, s.spend, s.first_at, s.last_at FROM customers c LEFT JOIN ({SPEND}) s ON s.customer_id = c.id WHERE c.id = :id"), {"id": customer_id}).all()
    if not rows:
        raise not_found("customer_not_found", "Customer not found.")
    return rows[0]


@router.get("/customers/{customer_id}", tags=["Admin Customers"], summary="Profile: contact, lifetime value, order count, last active (audited)")
def get_customer_admin(customer_id: str, ctx: AdminContext = Depends(require_permission("customers.read"))):
    row = _customer(ctx, customer_id)
    AuditService(ctx.uow.session).record(ctx, module="customers", action="customer.viewed", entity_type="customer", entity_id=customer_id, entity_ref=row.email)
    return json_response(_view(row))


@router.get("/customers/{customer_id}/orders", tags=["Admin Customers"], summary="All of one customer's orders, newest first")
def customer_orders(customer_id: str, limit: int | None = None, cursor: str | None = None, ctx: AdminContext = Depends(require_permission("customers.read"))):
    _customer(ctx, customer_id)
    lim, off = clamp_limit(limit), decode_cursor(cursor)
    rows = ctx.uow.session.execute(select(Order).where(Order.customer_id == customer_id).order_by(Order.placed_at.desc(), Order.id.desc()).offset(off).limit(lim + 1)).scalars().all()
    return json_response({"data": OrderViews(ctx.uow.session).summaries(rows[:lim]), "page": page_info(lim, off, len(rows))})

