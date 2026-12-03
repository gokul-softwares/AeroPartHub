"""Replacement-only after-sales (FR-043, FR-048). There is no return, refund or money movement anywhere in this flow.

    requested <-> information_needed
    requested -> approved | stock_waiting | rejected        stock_waiting -> approved | rejected
    approved  -> fulfilled   (when the linked replacement order ships)
"""
from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.core.config import AppConfig
from app.core.database import UnitOfWork
from app.core.errors import ApiError, conflict, not_found, unprocessable
from app.core.ids import new_id
from app.models_commerce import Order, OrderLine
from app.models_orders import ReplacementEvidence, ReplacementRequest, Shipment
from app.modules.inventory.service import InventoryReservationService
from app.modules.orders.notify import replacement_email
from app.modules.orders.service import OrderWorkflowService, find_order
from app.modules.orders.workflow import Actor, add_event, lock_order, utcnow
from app.modules.shipping.carriers import Parcel

REASONS = ("damaged_on_arrival", "product_fault", "wrong_item", "other_eligible")
EVIDENCE_REQUIRED = {"damaged_on_arrival", "product_fault"}
OPEN = ("requested", "information_needed", "approved", "stock_waiting")
MAX_UNATTACHED_UPLOADS = 20


def sniff_image(data: bytes) -> str | None:
    """Trust the file's own signature, not the Content-Type the client claims."""
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def deadline_for(order: Order, line: OrderLine) -> datetime | None:
    if order.status != "delivered" or order.delivered_at is None or line.replacement_window_days <= 0:
        return None
    return order.delivered_at + timedelta(days=line.replacement_window_days)


def claimed_units(session: Session, line_id: str) -> int:
    stmt = select(func.coalesce(func.sum(ReplacementRequest.quantity), 0)).where(ReplacementRequest.order_line_id == line_id, ReplacementRequest.status != "rejected")
    return session.execute(stmt).scalar_one()


def line_eligibility(session: Session, order: Order, line: OrderLine) -> dict[str, Any]:
    deadline = deadline_for(order, line)
    has_open = session.execute(select(ReplacementRequest.id).where(ReplacementRequest.order_line_id == line.id, ReplacementRequest.status.in_(OPEN))).first() is not None
    remaining = max(line.quantity - claimed_units(session, line.id), 0)
    return {"canRequestReplacement": bool(deadline and deadline > utcnow() and not has_open and remaining), "replacementDeadline": deadline, "replaceableQuantity": remaining}


class ReplacementService:
    def __init__(self, uow: UnitOfWork, actor: Actor, request_id: str | None = None) -> None:
        self.uow = uow
        self.s: Session = uow.session
        self.actor = actor
        self.request_id = request_id

    # ── evidence ─────────────────────────────────────────────────────────────
    def upload_evidence(self, customer_id: str, data: bytes) -> ReplacementEvidence:
        cfg = AppConfig.get()
        if len(data) > cfg.evidence_max_bytes:
            raise ApiError(413, "file_too_large", f"Photos can be up to {cfg.evidence_max_bytes // (1024 * 1024)} MB.")
        content_type = sniff_image(data)
        if content_type is None:
            raise unprocessable("unsupported_file", "Upload a JPEG, PNG or WebP photo.")
        waiting = self.s.execute(select(func.count()).select_from(ReplacementEvidence).where(ReplacementEvidence.customer_id == customer_id, ReplacementEvidence.replacement_id.is_(None))).scalar_one()
        if waiting >= MAX_UNATTACHED_UPLOADS:
            raise conflict("too_many_uploads", "You have too many photos waiting to be attached to a request.")
        row = ReplacementEvidence(id=new_id("evidence"), customer_id=customer_id, content_type=content_type, size_bytes=len(data), data=data)
        self.s.add(row)
        self.s.flush()
        return row

    def _attach(self, request: ReplacementRequest, ids: list[str]) -> None:
        if not ids:
            return
        ids = list(dict.fromkeys(ids))
        rows = list(self.s.execute(select(ReplacementEvidence).where(ReplacementEvidence.id.in_(ids), ReplacementEvidence.customer_id == request.customer_id, ReplacementEvidence.replacement_id.is_(None)).with_for_update()).scalars())
        if len(rows) != len(ids):
            raise unprocessable("evidence_not_found", "One of the photos could not be found. Upload it again.")
        already = self.s.execute(select(func.count()).select_from(ReplacementEvidence).where(ReplacementEvidence.replacement_id == request.id)).scalar_one()
        if already + len(rows) > AppConfig.get().evidence_max_files:
            raise unprocessable("too_many_files", f"Attach up to {AppConfig.get().evidence_max_files} photos.")
        for row in rows:
            row.replacement_id = request.id

    # ── customer ─────────────────────────────────────────────────────────────
    def create(self, customer_id: str, *, order_number: str, order_line_id: str, quantity: int, reason: str, description: str, evidence_ids: list[str]) -> ReplacementRequest:
        order = lock_order(self.s, find_order(self.s, order_number, customer_id).id)  # serialises concurrent requests
        line = self.s.get(OrderLine, order_line_id)
        if line is None or line.order_id != order.id:
            raise not_found("order_line_not_found", "That item is not part of this order.")
        if order.status != "delivered" or order.delivered_at is None:
            raise unprocessable("not_delivered", "A replacement can be requested only after the order is delivered.")
        deadline = deadline_for(order, line)
        if deadline is None or deadline <= utcnow():
            raise unprocessable("outside_replacement_window", "The replacement window for this item has closed.")
        if self.s.execute(select(ReplacementRequest.id).where(ReplacementRequest.order_line_id == line.id, ReplacementRequest.status.in_(OPEN))).first():
            raise conflict("replacement_exists", "There is already an open replacement request for this item.")
        remaining = line.quantity - claimed_units(self.s, line.id)
        if quantity > remaining:
            raise unprocessable("quantity_exceeded", f"Only {max(remaining, 0)} unit(s) of this item can still be replaced.")
        if reason in EVIDENCE_REQUIRED and not evidence_ids:
            raise unprocessable("evidence_required", "Add at least one photo showing the problem.", [{"field": "evidenceIds", "code": "required", "message": "Photo required"}])
        seq = self.s.execute(text("SELECT nextval('replacement_reference_seq')")).scalar_one()
        request = ReplacementRequest(
            id=new_id("replacement"), reference=f"RPL-{seq}", order_id=order.id, order_line_id=line.id, customer_id=customer_id, quantity=quantity, reason=reason,
            description=description.strip(), status="requested", history=[{"status": "requested", "at": utcnow().isoformat(), "actor": "customer", "message": ""}],
        )
        self.s.add(request)
        self.s.flush()
        self._attach(request, evidence_ids)
        self.s.flush()
        replacement_email(self.uow, request, "We received your replacement request and will review it.")
        return request

    def find(self, reference: str, customer_id: str | None = None, lock: bool = False) -> ReplacementRequest:
        stmt = select(ReplacementRequest).where(ReplacementRequest.reference == reference)
        if customer_id:
            stmt = stmt.where(ReplacementRequest.customer_id == customer_id)
        row = self.s.execute(stmt.with_for_update() if lock else stmt).scalar_one_or_none()
        if row is None:
            raise not_found("replacement_not_found", "Replacement request not found.")
        return row

    def _lock_for_review(self, reference: str) -> ReplacementRequest:
        """Order row first, then the request: the same lock order as shipping and cancelling."""
        order_id = self.find(reference).order_id
        lock_order(self.s, order_id)
        return self.s.execute(select(ReplacementRequest).where(ReplacementRequest.reference == reference).with_for_update().execution_options(populate_existing=True)).scalar_one()

    def _move(self, request: ReplacementRequest, to: str, allowed: tuple[str, ...], message: str) -> None:
        if request.status not in allowed:
            raise conflict("invalid_transition", f"This request is {request.status.replace('_', ' ')} and cannot become {to.replace('_', ' ')}.")
        request.status = to
        request.history = [*request.history, {"status": to, "at": utcnow().isoformat(), "actor": self.actor.type, "message": message}]

    def provide_information(self, reference: str, customer_id: str, message: str, evidence_ids: list[str]) -> ReplacementRequest:
        self.find(reference, customer_id)
        request = self._lock_for_review(reference)
        self._move(request, "requested", ("information_needed",), message)
        self._attach(request, evidence_ids)
        self.s.flush()
        return request

    # ── staff review ─────────────────────────────────────────────────────────
    def _reviewed(self, request: ReplacementRequest, internal_note: str) -> None:
        request.reviewed_by = self.actor.id
        if internal_note:
            request.internal_note = internal_note

    def request_information(self, reference: str, message: str, internal_note: str = "") -> ReplacementRequest:
        request = self._lock_for_review(reference)
        self._move(request, "information_needed", ("requested",), message)
        self._reviewed(request, internal_note)
        request.customer_message = message
        replacement_email(self.uow, request, message)
        return request

    def reject(self, reference: str, message: str, internal_note: str = "") -> ReplacementRequest:
        request = self._lock_for_review(reference)
        self._move(request, "rejected", ("requested", "information_needed", "stock_waiting"), message)
        self._reviewed(request, internal_note)
        request.customer_message, request.decided_at = message, utcnow()
        replacement_email(self.uow, request, message)
        return request

    def approve(self, reference: str, message: str = "", internal_note: str = "") -> tuple[ReplacementRequest, bool]:
        """Creates exactly one linked replacement order. Without stock the request waits in `stock_waiting` and can be
        approved again once stock arrives. Repeating an approval returns the existing result."""
        request = self._lock_for_review(reference)
        if request.status in ("approved", "fulfilled"):
            return request, False
        if request.status not in ("requested", "stock_waiting"):
            raise conflict("invalid_transition", f"This request is {request.status.replace('_', ' ')} and cannot be approved.")
        original = self.s.get(Order, request.order_id)
        line = self.s.get(OrderLine, request.order_line_id)
        self._reviewed(request, internal_note)
        try:
            with self.s.begin_nested():
                replacement = self._create_order(original, line, request)
        except ApiError as exc:
            if exc.code != "stock_unavailable":
                raise
            if request.status == "stock_waiting":
                return request, False
            waiting = "Your replacement is approved. We will send it as soon as the item is back in stock."
            self._move(request, "stock_waiting", ("requested",), message or waiting)
            request.customer_message, request.decided_at = message or waiting, utcnow()
            replacement_email(self.uow, request, request.customer_message)
            return request, True
        approved = f"Your replacement is approved. Replacement order {replacement.order_number} is being prepared."
        self._move(request, "approved", ("requested", "stock_waiting"), message or approved)
        request.replacement_order_id, request.customer_message, request.decided_at = replacement.id, message or approved, utcnow()
        self.s.flush()
        replacement_email(self.uow, request, request.customer_message)
        return request, True

    def _create_order(self, original: Order, line: OrderLine, request: ReplacementRequest) -> Order:
        order_id = new_id("order")
        sequence = self.s.execute(text("SELECT nextval('order_number_seq')")).scalar_one()
        number = f"ZP-{sequence}"
        key = f"repl:{request.id}:{order_id}"
        order = Order(
            id=order_id, order_number=number, customer_id=original.customer_id, kind="replacement", replaces_order_id=original.id, status="processing", payment_status="not_required",
            supply_type=original.supply_type, shipping_address=original.shipping_address, billing_address=original.billing_address, gstin=original.gstin, is_b2b=original.is_b2b,
            subtotal_paise=0, taxable_paise=0, tax_paise=0, total_paise=0, channel="admin", idempotency_key=key, request_hash=key, payment_deadline=utcnow(),
        )
        self.s.add(order)
        self.s.flush()
        self.s.add(OrderLine(
            id=new_id("order_line"), order_id=order_id, product_id=line.product_id, sku=line.sku, name=line.name, image_url=line.image_url, spec_snapshot=line.spec_snapshot, hsn=line.hsn,
            gst_rate_percent=line.gst_rate_percent, quantity=request.quantity, unit_paise=0, taxable_paise=0, line_paise=0, weight_grams=line.weight_grams,
            replacement_window_days=line.replacement_window_days,
        ))
        add_event(self.s, order, None, "processing", self.actor, f"Replacement {request.reference} for order {original.order_number}")
        inventory = InventoryReservationService(self.s)
        inventory.reserve(order_id, {line.product_id: request.quantity}, 0)
        inventory.commit_order(order_id)
        return order

    def schedule_reverse_pickup(self, reference: str, *, carrier: str | None, awb: str | None, tracking_url: str | None) -> Shipment:
        """Books the pickup through the courier integration when one is configured; otherwise records a pickup booked by hand."""
        request = self._lock_for_review(reference)
        if request.status not in ("approved", "stock_waiting", "fulfilled"):
            raise conflict("invalid_transition", "A pickup can be arranged only for an approved request.")
        if self.s.execute(select(Shipment.id).where(Shipment.replacement_id == request.id, Shipment.kind == "reverse_pickup", Shipment.status != "rto")).first():
            raise conflict("pickup_exists", "A pickup is already recorded for this request.")
        order = self.s.get(Order, request.order_id)
        line = self.s.get(OrderLine, request.order_line_id)
        parcels = [Parcel((line.weight_grams or AppConfig.get().default_weight_grams) * request.quantity)]
        shipment = OrderWorkflowService(self.uow, self.actor, self.request_id).add_reverse_pickup(order, request.id, carrier=carrier, awb=awb, tracking_url=tracking_url, parcels=parcels)
        replacement_email(self.uow, request, f"A pickup has been booked with {shipment.carrier.upper()} (tracking number {shipment.awb}).")
        return shipment
