"""Bulk quote requests (FR-034): public form → Owner/Admin + Inventory Manager dashboards + email acknowledgement with a reference."""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any

from sqlalchemy import func, or_, select, text
from sqlalchemy.orm import Session

from app.core.config import AppConfig
from app.core.database import UnitOfWork
from app.core.errors import ApiError, conflict, not_found, unprocessable
from app.core.ids import new_id
from app.core.permissions import INVENTORY_MANAGER, OWNER_ADMIN
from app.core.security import AdminContext
from app.models import Product
from app.models_auth import Customer, StaffMember, StaffRole
from app.models_commerce import QuoteRequest, QuoteResponse
from app.modules.accounts.india import is_valid_gstin, normalise_phone
from app.modules.audit.service import AuditService
from app.modules.notifications.service import NotificationService

TIMELINES = ("within_2_weeks", "within_1_month", "within_3_months", "flexible")


def sla_text(hours: int) -> str:
    return f"{hours // 24} working day{'s' if hours // 24 != 1 else ''}" if hours % 24 == 0 and hours >= 24 else f"{hours} hours"


def quote_view(q: QuoteRequest, resp: QuoteResponse | None) -> dict[str, Any]:
    hours = AppConfig.get().quote_sla_hours
    respond_by = q.created_at + timedelta(hours=hours)
    return {
        "respondBy": respond_by, "overdue": q.status == "new" and datetime.now(timezone.utc) > respond_by,
        "id": q.id, "reference": q.reference, "status": q.status, "company": q.company, "contactName": q.contact_name, "phone": q.phone, "email": q.email, "gstin": q.gstin,
        "productId": q.product_id, "productName": q.product_name, "customBuild": q.custom_build, "quantity": q.quantity, "timeline": q.timeline, "deliveryLocation": q.delivery_location,
        "notes": q.notes, "createdAt": q.created_at,
        "response": {"unitPricePaise": resp.unit_price_paise, "quantity": resp.quantity, "validUntil": resp.valid_until, "terms": resp.terms, "respondedBy": resp.responded_by, "respondedAt": resp.responded_at} if resp else None,
    }


class QuoteService:
    def __init__(self, session: Session, uow: UnitOfWork | None = None) -> None:
        self.s = session
        self.notify = NotificationService(session, uow)

    def _recipients(self) -> list[str]:
        """Active Owner/Admin and Inventory Manager staff (everyone with quotes.read)."""
        rows = self.s.execute(
            select(StaffMember.email).join(StaffRole, StaffRole.staff_id == StaffMember.id).where(StaffMember.state == "active", StaffRole.role.in_([OWNER_ADMIN, INVENTORY_MANAGER])).distinct()
        ).scalars()
        return sorted(rows)

    def submit(self, dto: dict[str, Any], customer_id: str | None = None) -> QuoteRequest:
        errs = []
        phone = normalise_phone(dto["phone"])
        if not phone:
            errs.append({"field": "phone", "code": "invalid", "message": "Enter a valid phone number."})
        gstin = (dto.get("gstin") or "").strip().upper() or None
        if gstin and not is_valid_gstin(gstin):
            errs.append({"field": "gstin", "code": "invalid", "message": "Enter a valid 15-character GSTIN (or leave it empty)."})
        if dto["timeline"] not in TIMELINES:
            errs.append({"field": "timeline", "code": "invalid", "message": f"One of {', '.join(TIMELINES)}."})
        product = None
        if dto.get("product_id"):
            product = self.s.get(Product, dto["product_id"])
            if not product or product.publication != "on_sale":
                errs.append({"field": "productId", "code": "not_found", "message": "That product is not available."})
        elif not dto.get("custom_build"):
            errs.append({"field": "productId", "code": "required", "message": "Choose a product, or mark this as a custom build."})
        if errs:
            raise unprocessable("validation_failed", "Please correct the quote request.", errs)
        email = dto["email"].lower()
        if customer_id is None:
            c = self.s.execute(select(Customer).where(func.lower(Customer.email) == email)).scalar_one_or_none()
            customer_id = c.id if c else None
        dup = self.s.execute(
            select(QuoteRequest).where(
                func.lower(QuoteRequest.email) == email, QuoteRequest.company == dto["company"].strip(), QuoteRequest.quantity == dto["quantity"],
                (QuoteRequest.product_id == product.id) if product else QuoteRequest.product_id.is_(None), QuoteRequest.created_at > datetime.now(timezone.utc) - timedelta(minutes=10),
            )
        ).scalars().first()
        if dup:  # a double-click / retry: return the same reference, send nothing twice
            return dup
        seq = self.s.execute(text("SELECT nextval('quote_reference_seq')")).scalar_one()
        q = QuoteRequest(
            id=new_id("quote"), reference=f"BQ-{seq}", customer_id=customer_id, company=dto["company"].strip(), contact_name=" ".join(dto["contact_name"].split()), phone=phone, email=email, gstin=gstin,
            product_id=product.id if product else None, product_name=product.name if product else None, custom_build=bool(dto.get("custom_build")), quantity=dto["quantity"], timeline=dto["timeline"],
            delivery_location=(dto.get("delivery_location") or None), notes=(dto.get("notes") or "")[:2000],
        )
        self.s.add(q)
        self.s.flush()
        summary = f"{q.company} ({q.contact_name}) asks for {q.quantity} x {q.product_name or 'a custom build'}, needed {q.timeline.replace('_', ' ')}."
        self.notify.enqueue_email("quote_ack", q.email, {"name": q.contact_name.split(" ")[0], "reference": q.reference, "summary": summary, "sla": sla_text(AppConfig.get().quote_sla_hours)})
        for to in self._recipients():
            self.notify.enqueue_email("quote_new", to, {"reference": q.reference, "summary": summary, "phone": q.phone, "email": q.email})
        return q

    # ── reading ──
    def _resp(self, q: QuoteRequest) -> QuoteResponse | None:
        return self.s.get(QuoteResponse, q.id)

    def for_customer(self, customer: Customer) -> list[dict]:
        rows = self.s.execute(select(QuoteRequest).where(or_(QuoteRequest.customer_id == customer.id, func.lower(QuoteRequest.email) == customer.email.lower())).order_by(QuoteRequest.created_at.desc())).scalars()
        return [quote_view(q, self._resp(q)) for q in rows]

    def by_reference(self, reference: str) -> QuoteRequest:
        q = self.s.execute(select(QuoteRequest).where(QuoteRequest.reference == reference.upper())).scalar_one_or_none()
        if not q:
            raise not_found("quote_not_found", "Quote request not found.")
        return q

    def list_admin(self, status: str | None, qtext: str | None, limit: int, offset: int, overdue: bool = False) -> list[dict]:
        stmt = select(QuoteRequest).order_by(QuoteRequest.created_at.desc(), QuoteRequest.id)
        if status:
            stmt = stmt.where(QuoteRequest.status == status)
        if overdue:
            stmt = stmt.where(QuoteRequest.status == "new", QuoteRequest.created_at < datetime.now(timezone.utc) - timedelta(hours=AppConfig.get().quote_sla_hours))
        if qtext:
            like = f"%{qtext.lower().replace('%', '').replace('_', '')}%"
            stmt = stmt.where(or_(func.lower(QuoteRequest.company).like(like), func.lower(QuoteRequest.contact_name).like(like), func.lower(QuoteRequest.reference).like(like), func.lower(QuoteRequest.email).like(like)))
        rows = self.s.execute(stmt.limit(limit + 1).offset(offset)).scalars().all()
        return [quote_view(q, self._resp(q)) for q in rows]


class QuoteAdminService(QuoteService):
    def __init__(self, ctx: AdminContext) -> None:
        super().__init__(ctx.uow.session, ctx.uow)
        self.ctx = ctx
        self.audit = AuditService(self.s)

    def respond(self, reference: str, unit_price_paise: int, quantity: int, valid_until: date, terms: str) -> dict:
        q = self.by_reference(reference)
        if q.status == "closed":
            raise conflict("quote_closed", "This request is closed.")
        if valid_until < date.today():
            raise unprocessable("invalid_validity", "The quote must be valid until a future date.", [{"field": "validUntil", "code": "past", "message": "Choose a future date."}])
        existing = self._resp(q)
        if existing:
            existing.unit_price_paise, existing.quantity, existing.valid_until, existing.terms = unit_price_paise, quantity, valid_until, terms
            existing.responded_by, existing.responded_at = self.ctx.staff.id, datetime.now(timezone.utc)
        else:
            self.s.add(QuoteResponse(quote_id=q.id, unit_price_paise=unit_price_paise, quantity=quantity, valid_until=valid_until, terms=terms, responded_by=self.ctx.staff.id))
        q.status = "quoted"
        self.s.flush()
        total = unit_price_paise * quantity
        self.notify.enqueue_email("quote_response", q.email, {"name": q.contact_name.split(" ")[0], "reference": q.reference, "unit": f"₹{unit_price_paise / 100:,.2f}", "quantity": quantity, "total": f"₹{total / 100:,.2f}", "validUntil": valid_until.isoformat(), "terms": terms})
        self.audit.record(self.ctx, module="quotes", action="quote.responded", entity_type="quote", entity_id=q.id, entity_ref=q.reference, after={"unitPricePaise": unit_price_paise, "quantity": quantity, "validUntil": valid_until.isoformat()})
        return quote_view(q, self._resp(q))

    def close(self, reference: str, reason: str) -> dict:
        q = self.by_reference(reference)
        if q.status == "closed":
            raise conflict("quote_closed", "This request is already closed.")
        before = q.status
        q.status = "closed"
        self.audit.record(self.ctx, module="quotes", action="quote.closed", entity_type="quote", entity_id=q.id, entity_ref=q.reference, before={"status": before}, after={"status": "closed", "reason": reason})
        return quote_view(q, self._resp(q))
