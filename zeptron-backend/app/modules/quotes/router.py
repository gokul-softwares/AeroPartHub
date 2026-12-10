"""Bulk quotes: public submit, customer view, staff queue + response (FR-034)."""
from __future__ import annotations

from datetime import date
from typing import Any, Literal

from fastapi import APIRouter, Depends
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from pydantic import EmailStr, Field

from app.core.database import UnitOfWork, get_uow
from app.core.errors import not_found
from app.core.pagination import clamp_limit, decode_cursor, page_info
from app.core.ratelimit import rate_limit
from app.core.security import AdminContext, CustomerContext, get_customer, get_optional_customer, require_permission
from app.models_auth import Customer
from app.modules.quotes.service import QuoteAdminService, QuoteService, quote_view
from app.schemas import StrictModel

router = APIRouter()


class QuoteIn(StrictModel):
    company: str = Field(min_length=2, max_length=120)
    contact_name: str = Field(min_length=2, max_length=100)
    phone: str = Field(max_length=20)
    email: EmailStr
    gstin: str | None = Field(default=None, max_length=15)
    product_id: str | None = None
    custom_build: bool = False
    quantity: int = Field(ge=1, le=100000)
    timeline: Literal["within_2_weeks", "within_1_month", "within_3_months", "flexible"] = "flexible"
    delivery_location: str | None = Field(default=None, max_length=200)
    notes: str = Field(default="", max_length=2000)


class QuoteRespondIn(StrictModel):
    unit_price_paise: int = Field(gt=0)
    quantity: int = Field(ge=1)
    valid_until: date
    terms: str = Field(default="", max_length=2000)


class QuoteCloseIn(StrictModel):
    reason: str = Field(min_length=2, max_length=300)


def _json(data: Any, status: int = 200) -> JSONResponse:
    resp = JSONResponse(jsonable_encoder(data, by_alias=True), status_code=status)
    resp.headers["Cache-Control"] = "no-store"
    return resp


@router.get("/quotes/info", tags=["Quotes"], summary="What the quote form asks for and when to expect a reply (FR-073)")
def quote_info():
    from app.core.config import AppConfig
    from app.modules.quotes.service import TIMELINES, sla_text

    hours = AppConfig.get().quote_sla_hours
    return _json({
        "slaHours": hours, "slaText": sla_text(hours), "message": f"We reply to bulk quote requests within {sla_text(hours)}.", "timelines": list(TIMELINES),
        "fields": [{"name": n, "required": r} for n, r in (("company", True), ("contactName", True), ("phone", True), ("email", True), ("gstin", False), ("productId", True), ("quantity", True), ("timeline", True), ("deliveryLocation", False), ("notes", False))],
        "customBuildNote": "For a custom drone build, tick custom build instead of choosing a product and describe it in the notes.",
    })


@router.post("/quotes", tags=["Quotes"], status_code=201, summary="Request a bulk quote (public; emails an acknowledgement with a reference)", dependencies=[Depends(rate_limit("quote", 5, 3600))])
def submit_quote(dto: QuoteIn, uow: UnitOfWork = Depends(get_uow), me: CustomerContext | None = Depends(get_optional_customer)):
    q = QuoteService(uow.session, uow).submit(dto.model_dump(), me.id if me else None)
    return _json({"reference": q.reference, "status": q.status}, 201)


@router.get("/me/quotes", tags=["Quotes"])
def my_quotes(uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    return _json({"data": QuoteService(uow.session).for_customer(uow.session.get(Customer, me.id))})


@router.get("/me/quotes/{reference}", tags=["Quotes"])
def my_quote(reference: str, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    svc = QuoteService(uow.session)
    for q in svc.for_customer(uow.session.get(Customer, me.id)):
        if q["reference"] == reference.upper():
            return _json(q)
    raise not_found("quote_not_found", "Quote request not found.")  # never reveal other customers' quotes


# ───────────── staff (Owner/Admin + Inventory Manager) ─────────────
@router.get("/admin/quotes", tags=["Admin Quotes"], summary="Bulk quote requests")
def admin_quotes(status: Literal["new", "quoted", "closed"] | None = None, q: str | None = None, overdue: bool = False, limit: int | None = None, cursor: str | None = None, ctx: AdminContext = Depends(require_permission("quotes.read"))):
    lim, off = clamp_limit(limit), decode_cursor(cursor)
    rows = QuoteService(ctx.uow.session).list_admin(status, q, lim, off, overdue)
    return _json({"data": rows[:lim], "page": page_info(lim, off, len(rows))})


@router.get("/admin/quotes/stats", tags=["Admin Quotes"], summary="Counts by status, overdue requests and average response time")
def admin_quote_stats(ctx: AdminContext = Depends(require_permission("quotes.read"))):
    from app.modules.b2b.overview import quote_stats

    return _json(quote_stats(ctx.uow.session))


@router.get("/admin/quotes/{reference}", tags=["Admin Quotes"])
def admin_quote(reference: str, ctx: AdminContext = Depends(require_permission("quotes.read"))):
    svc = QuoteService(ctx.uow.session)
    q = svc.by_reference(reference)
    return _json(quote_view(q, svc._resp(q)))


@router.post("/admin/quotes/{reference}/respond", tags=["Admin Quotes"], summary="Send a structured quote to the buyer")
def admin_respond(reference: str, dto: QuoteRespondIn, ctx: AdminContext = Depends(require_permission("quotes.respond"))):
    return _json(QuoteAdminService(ctx).respond(reference, dto.unit_price_paise, dto.quantity, dto.valid_until, dto.terms))


@router.post("/admin/quotes/{reference}/close", tags=["Admin Quotes"])
def admin_close(reference: str, dto: QuoteCloseIn, ctx: AdminContext = Depends(require_permission("quotes.respond"))):
    return _json(QuoteAdminService(ctx).close(reference, dto.reason))
