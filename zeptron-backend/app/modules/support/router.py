"""Support tickets: a customer's own tickets, and the staff queue (FR-055, FR-084). No live chat and no staff replies: read, note, resolve."""
from __future__ import annotations

from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import select

from app.core.database import UnitOfWork, get_uow
from app.core.pagination import clamp_limit, decode_cursor, page_info
from app.core.ratelimit import rate_limit
from app.core.security import AdminContext, CustomerContext, get_customer, require_permission
from app.models_support import SupportTicket
from app.modules.audit.service import AuditService
from app.modules.orders.router import json_response
from app.modules.orders.service import find_order
from app.modules.support.tickets import TicketService
from app.schemas import StrictModel

router = APIRouter()
Category = Literal["order_help", "product_question", "payment", "shipping", "replacement", "account", "other"]


class OrderTicketIn(StrictModel):
    category: Category = "order_help"
    message: str = Field(min_length=5, max_length=2000)


class NoteIn(StrictModel):
    text: str = Field(min_length=1, max_length=2000)


class AssignIn(StrictModel):
    staff_id: str | None = Field(default=None, max_length=40)


class ResolveIn(StrictModel):
    resolution_note: str = Field(max_length=2000)


class ReopenIn(StrictModel):
    reason: str = Field(min_length=3, max_length=500)


# ───────────── customer ─────────────
@router.post("/me/orders/{order_number}/support-ticket", tags=["Support"], status_code=201, summary="Ask for help with an order", dependencies=[Depends(rate_limit("ticket_create", 10, 600))])
def order_ticket(order_number: str, dto: OrderTicketIn, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    order = find_order(uow.session, order_number, me.id)
    service = TicketService(uow)
    ticket = service.create(me.id, source="order", category=dto.category, subject=f"Order {order.order_number}: {dto.message}", message=dto.message, order=order)
    return json_response(service.customer_view(ticket), 201)


@router.get("/me/tickets", tags=["Support"], summary="My support tickets")
def my_tickets(limit: int | None = None, cursor: str | None = None, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    lim, off = clamp_limit(limit), decode_cursor(cursor)
    rows = uow.session.execute(select(SupportTicket).where(SupportTicket.customer_id == me.id).order_by(SupportTicket.created_at.desc(), SupportTicket.id.desc()).offset(off).limit(lim + 1)).scalars().all()
    service = TicketService(uow)
    return json_response({"data": [service.customer_view(t) for t in rows[:lim]], "page": page_info(lim, off, len(rows))})


@router.get("/me/tickets/{reference}", tags=["Support"])
def my_ticket(reference: str, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    service = TicketService(uow)
    return json_response(service.customer_view(service.find_for_customer(reference, me.id)))


# ───────────── staff ─────────────
def _audit(ctx: AdminContext, action: str, t: SupportTicket, **after) -> None:
    AuditService(ctx.uow.session).record(ctx, module="support", action=action, entity_type="ticket", entity_id=t.id, entity_ref=t.reference, after={"status": t.status, **after})


def _detail(ctx: AdminContext, t: SupportTicket, status: int = 200):
    ctx.uow.session.flush()
    return json_response(TicketService(ctx.uow).detail(t), status)


@router.get("/admin/tickets", tags=["Admin Support"], summary="Ticket queue (New first)")
def list_tickets(
    status: Literal["new", "resolved"] | None = None, category: Category | None = None, q: str | None = None, assigned_to: str | None = Query(default=None, alias="assignedTo"),
    start: date | None = None, end: date | None = None, limit: int | None = None, cursor: str | None = None, ctx: AdminContext = Depends(require_permission("tickets.read")),
):
    lim, off = clamp_limit(limit), decode_cursor(cursor)
    data, fetched = TicketService(ctx.uow).list(status=status, category=category, q=q, assigned_to=ctx.staff.id if assigned_to == "me" else assigned_to, start=start, end=end, limit=lim, offset=off)
    return json_response({"data": data, "page": page_info(lim, off, fetched)})


@router.get("/admin/tickets/{reference}", tags=["Admin Support"], summary="Ticket with the linked chat (read-only), minimal order context and internal notes")
def get_ticket(reference: str, ctx: AdminContext = Depends(require_permission("tickets.read"))):
    return _detail(ctx, TicketService(ctx.uow).find(reference))


@router.post("/admin/tickets/{reference}/notes", tags=["Admin Support"], status_code=201, summary="Internal note (never shown to the customer)")
def add_note(reference: str, dto: NoteIn, ctx: AdminContext = Depends(require_permission("tickets.resolve"))):
    t = TicketService(ctx.uow).add_note(reference, ctx.staff.id, ctx.staff.name, dto.text)
    _audit(ctx, "ticket.noted", t)
    return _detail(ctx, t, 201)


@router.post("/admin/tickets/{reference}/assign", tags=["Admin Support"], summary="Assign to a support staff member, or null to unassign")
def assign(reference: str, dto: AssignIn, ctx: AdminContext = Depends(require_permission("tickets.resolve"))):
    t = TicketService(ctx.uow).assign(reference, dto.staff_id)
    _audit(ctx, "ticket.assigned", t, assignedTo=t.assigned_to)
    return _detail(ctx, t)


@router.post("/admin/tickets/{reference}/resolve", tags=["Admin Support"], summary="Resolve with an internal note (required). Repeating it changes nothing")
def resolve(reference: str, dto: ResolveIn, ctx: AdminContext = Depends(require_permission("tickets.resolve"))):
    t, changed = TicketService(ctx.uow).resolve(reference, ctx.staff.id, ctx.staff.name, dto.resolution_note)
    if changed:
        _audit(ctx, "ticket.resolved", t, resolvedBy=ctx.staff.id)
    return _detail(ctx, t)


@router.post("/admin/tickets/{reference}/reopen", tags=["Admin Support"], summary="Owner/Admin only: back to New")
def reopen(reference: str, dto: ReopenIn, ctx: AdminContext = Depends(require_permission("tickets.reopen"))):
    t = TicketService(ctx.uow).reopen(reference, ctx.staff.id, ctx.staff.name, dto.reason)
    _audit(ctx, "ticket.reopened", t)
    return _detail(ctx, t)
