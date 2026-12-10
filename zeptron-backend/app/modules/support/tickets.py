"""Support tickets (FR-055, FR-056, FR-084). Customers raise them (from an order or from the assistant); support staff read the
context, add internal notes and resolve. Staff do not reply to customers here and there is no live chat: it is a ticket workflow.
The chat transcript is read only through its ticket."""
from __future__ import annotations

from datetime import date
from typing import Any

from sqlalchemy import or_, select, text
from sqlalchemy.orm import Session

from app.core.config import AppConfig
from app.core.database import UnitOfWork
from app.core.errors import conflict, not_found, unprocessable
from app.core.ids import new_id
from app.core.permissions import permissions_for
from app.models_auth import Customer, StaffMember, StaffRole
from app.models_commerce import Order, OrderLine
from app.models_orders import Shipment
from app.models_support import ChatConversation, ChatMessage, SupportTicket, TicketNote
from app.modules.notifications.service import NotificationService
from app.modules.orders.views import date_range, like
from app.modules.orders.workflow import utcnow

CATEGORIES = ("order_help", "product_question", "payment", "shipping", "replacement", "account", "other")


class TicketService:
    def __init__(self, uow: UnitOfWork) -> None:
        self.uow = uow
        self.s: Session = uow.session
        self.cfg = AppConfig.get()

    # ── creation ─────────────────────────────────────────────────────────────
    def create(self, customer_id: str, *, source: str, category: str, subject: str, message: str, conversation: ChatConversation | None = None, order: Order | None = None) -> SupportTicket:
        seq = self.s.execute(text("SELECT nextval('ticket_reference_seq')")).scalar_one()
        customer = self.s.get(Customer, customer_id)
        ticket = SupportTicket(
            id=new_id("ticket"), reference=f"TKT-{seq}", customer_id=customer_id, conversation_id=conversation.id if conversation else None, order_id=order.id if order else None,
            source=source, category=category if category in CATEGORIES else "other", subject=subject.strip()[:160] or "Support request", message=message.strip()[:2000],
        )
        self.s.add(ticket)
        self.s.flush()
        notifications = NotificationService(self.s, self.uow)
        notifications.enqueue_email("ticket_ack", customer.email, {"name": customer.full_name, "reference": ticket.reference, "phone": self.cfg.support_phone})
        notifications.enqueue_email("ticket_new", self.cfg.support_email, {"reference": ticket.reference, "subject": ticket.subject, "category": ticket.category, "customer": customer.full_name})
        return ticket

    # ── customer side ────────────────────────────────────────────────────────
    def customer_view(self, t: SupportTicket) -> dict[str, Any]:
        order = self.s.get(Order, t.order_id) if t.order_id else None
        return {
            "reference": t.reference, "status": t.status, "category": t.category, "subject": t.subject, "message": t.message, "source": t.source,
            "orderNumber": order.order_number if order else None, "createdAt": t.created_at, "resolvedAt": t.resolved_at, "contactPhone": self.cfg.support_phone,
        }

    def find_for_customer(self, reference: str, customer_id: str) -> SupportTicket:
        t = self.s.execute(select(SupportTicket).where(SupportTicket.reference == reference, SupportTicket.customer_id == customer_id)).scalar_one_or_none()
        if t is None:
            raise not_found("ticket_not_found", "Ticket not found.")
        return t

    # ── staff side ───────────────────────────────────────────────────────────
    def find(self, reference: str, lock: bool = False) -> SupportTicket:
        stmt = select(SupportTicket).where(SupportTicket.reference == reference)
        t = self.s.execute(stmt.with_for_update() if lock else stmt).scalar_one_or_none()
        if t is None:
            raise not_found("ticket_not_found", "Ticket not found.")
        return t

    def list(self, *, status: str | None, category: str | None, q: str | None, assigned_to: str | None, start: date | None, end: date | None, limit: int, offset: int) -> tuple[list[dict], int]:
        stmt = select(SupportTicket, Customer).join(Customer, Customer.id == SupportTicket.customer_id).where(*date_range(SupportTicket.created_at, start, end))
        if status:
            stmt = stmt.where(SupportTicket.status == status)
        if category:
            stmt = stmt.where(SupportTicket.category == category)
        if assigned_to:
            stmt = stmt.where(SupportTicket.assigned_to == assigned_to)
        if q:
            pattern = like(q)
            stmt = stmt.where(or_(SupportTicket.reference.ilike(pattern), SupportTicket.subject.ilike(pattern), Customer.email.ilike(pattern), Customer.full_name.ilike(pattern)))
        rows = self.s.execute(stmt.order_by(SupportTicket.status.desc(), SupportTicket.created_at.desc(), SupportTicket.id.desc()).offset(offset).limit(limit + 1)).all()
        data = [{
            "reference": t.reference, "status": t.status, "category": t.category, "subject": t.subject, "source": t.source, "createdAt": t.created_at, "resolvedAt": t.resolved_at,
            "assignedTo": {"id": t.assigned_to, "name": t.assigned_name} if t.assigned_to else None, "hasTranscript": t.conversation_id is not None,
            "customer": {"id": c.id, "fullName": c.full_name, "email": c.email},
        } for t, c in rows[:limit]]
        return data, len(rows)

    def _order_context(self, order: Order) -> dict[str, Any]:
        """Read-only and minimised: no address, no payment ids or method."""
        lines = self.s.execute(select(OrderLine.name, OrderLine.quantity).where(OrderLine.order_id == order.id).order_by(OrderLine.id)).all()
        shipment = self.s.execute(select(Shipment).where(Shipment.order_id == order.id, Shipment.kind == "forward")).scalar_one_or_none()
        return {
            "orderNumber": order.order_number, "kind": order.kind, "status": order.status, "paymentStatus": order.payment_status, "placedAt": order.placed_at, "totalPaise": order.total_paise,
            "items": [{"name": n, "quantity": q} for n, q in lines],
            "shipment": {"carrier": shipment.carrier, "awb": shipment.awb, "status": shipment.status, "trackingUrl": shipment.tracking_url} if shipment else None,
        }

    def transcript(self, conversation_id: str | None) -> list[dict[str, Any]]:
        if not conversation_id:
            return []
        rows = self.s.execute(select(ChatMessage).where(ChatMessage.conversation_id == conversation_id).order_by(ChatMessage.seq)).scalars()
        return [{"seq": m.seq, "role": m.role, "kind": m.kind, "text": m.text, "at": m.created_at} for m in rows]

    def detail(self, t: SupportTicket) -> dict[str, Any]:
        c = self.s.get(Customer, t.customer_id)
        order = self.s.get(Order, t.order_id) if t.order_id else None
        recent = self.s.execute(select(Order).where(Order.customer_id == c.id, Order.id != (t.order_id or "")).order_by(Order.placed_at.desc()).limit(3)).scalars().all()
        notes = self.s.execute(select(TicketNote).where(TicketNote.ticket_id == t.id).order_by(TicketNote.created_at, TicketNote.id)).scalars()
        return {
            "reference": t.reference, "status": t.status, "category": t.category, "subject": t.subject, "message": t.message, "source": t.source, "createdAt": t.created_at, "version": t.version,
            "assignedTo": {"id": t.assigned_to, "name": t.assigned_name} if t.assigned_to else None,
            "resolution": {"note": t.resolution_note, "resolvedBy": {"id": t.resolved_by, "name": t.resolved_by_name}, "resolvedAt": t.resolved_at} if t.status == "resolved" else None,
            "customer": {"id": c.id, "fullName": c.full_name, "email": c.email, "phone": c.phone, "accountType": c.account_type},
            "order": self._order_context(order) if order else None, "recentOrders": [self._order_context(o) for o in recent],
            "transcript": self.transcript(t.conversation_id),  # read-only; reachable only through the ticket
            "notes": [{"id": n.id, "kind": n.kind, "author": n.staff_name, "body": n.body, "at": n.created_at} for n in notes],
        }

    def _note(self, t: SupportTicket, staff_id: str, staff_name: str, kind: str, body: str) -> None:
        self.s.add(TicketNote(id=new_id("ticket_note"), ticket_id=t.id, staff_id=staff_id, staff_name=staff_name, kind=kind, body=body.strip()))

    def add_note(self, reference: str, staff_id: str, staff_name: str, body: str) -> SupportTicket:
        t = self.find(reference)
        self._note(t, staff_id, staff_name, "note", body)
        return t

    def assign(self, reference: str, staff_id: str | None) -> SupportTicket:
        t = self.find(reference, lock=True)
        if staff_id is None:
            t.assigned_to = t.assigned_name = None
        else:
            staff = self.s.get(StaffMember, staff_id)
            roles = list(self.s.execute(select(StaffRole.role).where(StaffRole.staff_id == staff_id)).scalars()) if staff else []
            if staff is None or staff.state != "active" or "tickets.resolve" not in permissions_for(roles):
                raise unprocessable("invalid_assignee", "Choose an active staff member who works on support tickets.", [{"field": "staffId", "code": "invalid", "message": "Not a support staff member"}])
            t.assigned_to, t.assigned_name = staff.id, staff.full_name
        t.version += 1
        return t

    def resolve(self, reference: str, staff_id: str, staff_name: str, note: str) -> tuple[SupportTicket, bool]:
        t = self.find(reference, lock=True)
        if t.status == "resolved":
            return t, False
        if len(note.strip()) < 3:
            raise unprocessable("note_required", "Add an internal note describing how this was resolved.", [{"field": "resolutionNote", "code": "required", "message": "Required"}])
        t.status, t.resolution_note, t.resolved_by, t.resolved_by_name, t.resolved_at, t.version = "resolved", note.strip(), staff_id, staff_name, utcnow(), t.version + 1
        self._note(t, staff_id, staff_name, "resolution", note)
        customer = self.s.get(Customer, t.customer_id)
        NotificationService(self.s, self.uow).enqueue_email("ticket_resolved", customer.email, {"name": customer.full_name, "reference": t.reference, "phone": self.cfg.support_phone})
        return t, True

    def reopen(self, reference: str, staff_id: str, staff_name: str, reason: str) -> SupportTicket:
        t = self.find(reference, lock=True)
        if t.status != "resolved":
            raise conflict("ticket_not_resolved", "Only a resolved ticket can be reopened.")
        t.status, t.resolution_note, t.resolved_by, t.resolved_by_name, t.resolved_at, t.version = "new", None, None, None, None, t.version + 1
        self._note(t, staff_id, staff_name, "reopened", reason)
        return t
