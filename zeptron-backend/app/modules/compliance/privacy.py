"""Customer data rights behind the privacy policy (FR-078): a download of their own data, and a request to erase it that the Owner/Admin completes.

Erasure removes what identifies the customer and keeps what the law makes us keep: orders, invoices and payment records (CGST rules) stay with their
original name and address snapshot; the account itself, saved addresses, wishlist, sessions, devices, preferences, chat text and quote contact details go."""
from __future__ import annotations

from datetime import date, timedelta
from typing import Any

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.errors import conflict, not_found, unprocessable
from app.core.ids import new_id
from app.core.permissions import OWNER_ADMIN
from app.core.security import AdminContext
from app.models_auth import Customer, StaffMember, StaffRole
from app.models_compliance import PrivacyRequest
from app.modules.audit.service import AuditService
from app.modules.notifications.service import NotificationService

DUE_DAYS = 30
OPEN_ORDER = "('placed','processing','packed','shipped')"


def _rows(s: Session, sql: str, **p: Any) -> list[dict[str, Any]]:
    return [dict(r._mapping) for r in s.execute(text(sql), p)]


def export_data(s: Session, customer_id: str) -> dict[str, Any]:
    c = s.get(Customer, customer_id)
    p = {"c": customer_id, "e": c.email}
    prefs = s.execute(text("SELECT marketing_email, marketing_push, marketing_whatsapp FROM notification_preferences WHERE customer_id = :c"), p).first()
    return {
        "generatedAt": s.execute(text("SELECT now()")).scalar_one(),
        "profile": {"id": c.id, "fullName": c.full_name, "email": c.email, "phone": c.phone, "alternatePhone": c.alternate_phone, "gstin": c.gstin, "accountType": c.account_type,
                    "notificationChannel": c.notification_channel, "createdAt": c.created_at, "lastLoginAt": c.last_login_at},
        "addresses": _rows(s, "SELECT recipient, phone, line1, line2, city, state, postal_code AS \"postalCode\", type, is_default AS \"isDefault\" FROM addresses WHERE customer_id = :c AND deleted_at IS NULL ORDER BY created_at", **p),
        "orders": _rows(s, "SELECT order_number AS \"orderNumber\", status, payment_status AS \"paymentStatus\", total_paise AS \"totalPaise\", gstin, placed_at AS \"createdAt\", shipping_address AS \"shippingAddress\" FROM orders WHERE customer_id = :c ORDER BY placed_at", **p),
        "quotes": _rows(s, "SELECT reference, company, contact_name AS \"contactName\", phone, email, gstin, product_name AS \"productName\", quantity, status, notes, created_at AS \"createdAt\" FROM quote_requests WHERE customer_id = :c OR lower(email) = :e ORDER BY created_at", **p),
        "supportTickets": _rows(s, "SELECT reference, subject, status, created_at AS \"createdAt\" FROM support_tickets WHERE customer_id = :c ORDER BY created_at", **p),
        "chatMessages": _rows(s, "SELECT m.role, m.text, m.created_at AS \"createdAt\" FROM chat_messages m JOIN chat_conversations v ON v.id = m.conversation_id WHERE v.customer_id = :c ORDER BY m.created_at, m.seq", **p),
        "wishlistProductIds": [r["product_id"] for r in _rows(s, "SELECT product_id FROM wishlist_items WHERE customer_id = :c", **p)],
        "reviews": _rows(s, "SELECT product_id AS \"productId\", rating, title, body, status, created_at AS \"createdAt\" FROM reviews WHERE customer_id = :c ORDER BY created_at", **p),
        "notificationPreferences": {"marketingEmail": prefs.marketing_email, "marketingPush": prefs.marketing_push, "marketingWhatsapp": prefs.marketing_whatsapp} if prefs else None,
        "consentHistory": _rows(s, "SELECT channel, granted, source, at FROM consent_events WHERE customer_id = :c ORDER BY at", **p),
        "pushDevices": _rows(s, "SELECT platform, active, created_at AS \"createdAt\" FROM push_devices WHERE owner_type = 'customer' AND owner_id = :c", **p),
        "note": "Order, invoice and payment records are kept for as long as the law requires, even after an erasure request.",
    }


def _view(r: PrivacyRequest) -> dict[str, Any]:
    return {"id": r.id, "kind": r.kind, "status": r.status, "customerId": r.customer_id, "customerEmail": r.customer_email, "reason": r.reason, "requestedAt": r.requested_at, "dueOn": r.due_on,
            "overdue": r.status == "requested" and r.due_on < date.today(), "handledBy": r.handled_by, "handledAt": r.handled_at, "outcomeNote": r.outcome_note}


class CustomerPrivacyService:
    def __init__(self, session: Session, uow=None) -> None:
        self.s = session
        self.notify = NotificationService(session, uow)

    def request_erasure(self, customer_id: str, reason: str) -> dict[str, Any]:
        c = self.s.get(Customer, customer_id)
        open_ = self.s.execute(select(PrivacyRequest).where(PrivacyRequest.customer_id == customer_id, PrivacyRequest.status == "requested")).scalar_one_or_none()
        if open_:
            raise conflict("request_open", "You already have an erasure request in progress.")
        r = PrivacyRequest(id=new_id("privacy_request"), customer_id=c.id, customer_email=c.email, reason=reason.strip()[:1000], due_on=date.today() + timedelta(days=DUE_DAYS))
        self.s.add(r)
        self.s.flush()
        self.notify.enqueue_email("privacy_request_received", c.email, {"name": c.full_name.split(" ")[0], "dueOn": r.due_on.isoformat()})
        owners = self.s.execute(select(StaffMember.email).join(StaffRole, StaffRole.staff_id == StaffMember.id).where(StaffMember.state == "active", StaffRole.role == OWNER_ADMIN).distinct()).scalars()
        for to in sorted(owners):
            self.notify.enqueue_email("privacy_request_staff", to, {"dueOn": r.due_on.isoformat(), "email": c.email})
        return _view(r)

    def mine(self, customer_id: str) -> list[dict[str, Any]]:
        return [_view(r) for r in self.s.execute(select(PrivacyRequest).where(PrivacyRequest.customer_id == customer_id).order_by(PrivacyRequest.requested_at.desc())).scalars()]


class AdminPrivacyService:
    def __init__(self, ctx: AdminContext) -> None:
        self.ctx = ctx
        self.s = ctx.uow.session
        self.audit = AuditService(self.s)
        self.notify = NotificationService(self.s, ctx.uow)

    def list(self, status: str | None) -> list[dict[str, Any]]:
        stmt = select(PrivacyRequest).order_by(PrivacyRequest.requested_at.desc())
        if status:
            stmt = stmt.where(PrivacyRequest.status == status)
        return [_view(r) for r in self.s.execute(stmt).scalars()]

    def _open(self, request_id: str) -> PrivacyRequest:
        r = self.s.get(PrivacyRequest, request_id)
        if r is None:
            raise not_found("request_not_found", "Privacy request not found.")
        if r.status != "requested":
            raise conflict("request_closed", "This request is already closed.")
        return r

    def blockers(self, customer_id: str) -> list[dict[str, Any]]:
        p = {"c": customer_id}
        out = [{"kind": "order", "reference": r.order_number, "status": r.status} for r in self.s.execute(text(f"SELECT order_number, status FROM orders WHERE customer_id = :c AND status IN {OPEN_ORDER} ORDER BY placed_at"), p)]
        out += [{"kind": "replacement", "reference": r.reference, "status": r.status} for r in self.s.execute(text("SELECT reference, status FROM replacement_requests WHERE customer_id = :c AND status IN ('requested','information_needed','approved','stock_waiting')"), p)]
        out += [{"kind": "ticket", "reference": r.reference, "status": r.status} for r in self.s.execute(text("SELECT reference, status FROM support_tickets WHERE customer_id = :c AND status <> 'resolved'"), p)]
        return out

    def reject(self, request_id: str, note: str) -> dict[str, Any]:
        r = self._open(request_id)
        r.status, r.handled_by, r.outcome_note = "rejected", self.ctx.staff.id, note
        r.handled_at = self.s.execute(text("SELECT now()")).scalar_one()
        self.audit.record(self.ctx, module="compliance", action="privacy.rejected", entity_type="privacy_request", entity_id=r.id, entity_ref=r.id, after={"note": note})
        return _view(r)

    def fulfil(self, request_id: str) -> dict[str, Any]:
        r = self._open(request_id)
        c = self.s.get(Customer, r.customer_id) if r.customer_id else None
        if c is None:
            raise not_found("customer_not_found", "The account no longer exists.")
        blockers = self.blockers(c.id)
        if blockers:
            raise conflict("open_obligations", "Finish the open orders, replacements and tickets first, then erase the account.", [{"field": b["kind"], "code": b["status"], "message": b["reference"]} for b in blockers])
        email, p = c.email, {"c": c.id, "e": c.email.lower()}
        gone = f"deleted-{c.id}@deleted.invalid"
        s = self.s
        for sql in (
            "DELETE FROM sessions WHERE realm = 'customer' AND subject_id = :c",
            "DELETE FROM auth_tokens WHERE subject_id = :c", "DELETE FROM otp_challenges WHERE subject_id = :c", "DELETE FROM oauth_identities WHERE customer_id = :c",
            "DELETE FROM wishlist_items WHERE customer_id = :c", "DELETE FROM carts WHERE customer_id = :c",
            "DELETE FROM push_devices WHERE owner_type = 'customer' AND owner_id = :c", "DELETE FROM notification_preferences WHERE customer_id = :c", "DELETE FROM consent_events WHERE customer_id = :c",
            "DELETE FROM notifications WHERE customer_id = :c OR lower(recipient) = :e", "DELETE FROM back_in_stock_subscriptions WHERE lower(email) = :e",
            "UPDATE chat_messages SET text = '[removed at the customer''s request]', product_ids = '[]'::jsonb WHERE conversation_id IN (SELECT id FROM chat_conversations WHERE customer_id = :c)",
            "UPDATE chat_conversations SET customer_id = NULL WHERE customer_id = :c",
            "UPDATE quote_requests SET contact_name = 'Removed', phone = '', email = :gone, gstin = NULL, notes = '', delivery_location = NULL, customer_id = NULL WHERE customer_id = :c OR lower(email) = :e",
            "UPDATE reviews SET author_name = 'Deleted customer', customer_id = NULL WHERE customer_id = :c",
            "UPDATE addresses SET recipient = 'Removed', phone = '', line1 = 'Removed', line2 = '', deleted_at = COALESCE(deleted_at, now()), is_default = false WHERE customer_id = :c",
        ):
            s.execute(text(sql), {**p, "gone": gone})
        c.full_name, c.email, c.phone, c.alternate_phone, c.gstin, c.password_hash, c.email_verified_at, c.status = "Deleted customer", gone, None, None, None, None, None, "erased"
        c.account_type = "b2c"
        r.status, r.handled_by, r.customer_email, r.outcome_note = "completed", self.ctx.staff.id, "(erased)", "Personal data erased. Order, invoice and payment records kept as the law requires."
        r.handled_at = s.execute(text("SELECT now()")).scalar_one()
        s.flush()
        self.audit.record(self.ctx, module="compliance", action="privacy.erased", entity_type="customer", entity_id=c.id, entity_ref=r.id, after={"requestId": r.id})
        return _view(r)
