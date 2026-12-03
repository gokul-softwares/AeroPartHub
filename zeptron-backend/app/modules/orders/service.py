"""Order management domain operations (FR-039, FR-040, FR-042).

`OrderWorkflowService` is the only place that moves an order forward. M06 (payments) calls `confirm_payment`; M07 (DTDC)
calls `record_shipment_event` with `source="carrier"`; the admin routes call the rest.
"""
from __future__ import annotations

from datetime import datetime, timedelta

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.config import AppConfig
from app.core.database import UnitOfWork
from app.core.errors import conflict, not_found, unprocessable
from app.core.ids import new_id
from app.models_commerce import Order, OrderLine
from app.models_orders import ReplacementRequest, Shipment, ShipmentEvent
from app.models_payments import Payment
from app.modules.inventory.service import InventoryReservationService
from app.modules.orders.invoices import InvoiceService
from app.modules.orders.notify import order_email, replacement_email
from app.modules.orders.workflow import Actor, cancel_order_record, ensure_allowed, lock_order, set_status, utcnow

PROGRESS = {"shipped": 0, "in_transit": 1, "out_for_delivery": 2, "delivered": 3}
CLOCK_SKEW = timedelta(minutes=5)


def find_order(session: Session, order_number: str, customer_id: str | None = None) -> Order:
    """`customer_id` scopes the lookup: another customer's order is simply "not found"."""
    stmt = select(Order).where(Order.order_number == order_number)
    if customer_id:
        stmt = stmt.where(Order.customer_id == customer_id)
    order = session.execute(stmt).scalar_one_or_none()
    if order is None:
        raise not_found("order_not_found", "Order not found.")
    return order


def order_lines(session: Session, order_id: str) -> list[OrderLine]:
    return list(session.execute(select(OrderLine).where(OrderLine.order_id == order_id).order_by(OrderLine.id)).scalars())


class OrderWorkflowService:
    def __init__(self, uow: UnitOfWork, actor: Actor | None = None, request_id: str | None = None) -> None:
        self.uow = uow
        self.s: Session = uow.session
        self.actor = actor or Actor.system()
        self.request_id = request_id
        self.inventory = InventoryReservationService(self.s)
        self.invoices = InvoiceService(self.s)

    def _locked(self, order_number: str, customer_id: str | None = None) -> Order:
        return lock_order(self.s, find_order(self.s, order_number, customer_id).id)

    # ── payment hook (M06) ───────────────────────────────────────────────────
    def confirm_payment(self, order_number: str, note: str = "") -> Order:
        """Call ONLY after server-side verification of the payment. Safe to repeat."""
        order = self._locked(order_number)
        if order.payment_status == "paid":
            return order
        if order.status != "placed" or order.payment_status != "pending":
            raise conflict("order_not_payable", f"This order is {order.status} and its payment is {order.payment_status}.")
        order.payment_status, order.paid_at, order.version = "paid", utcnow(), order.version + 1
        self.inventory.commit_order(order.id)
        self.s.flush()
        order_email(self.uow, "order_confirmed", order, note=note)
        return order

    # ── staff transitions ────────────────────────────────────────────────────
    def advance(self, order_number: str, to: str, note: str = "") -> tuple[Order, bool]:
        """processing | packed | delivered. Returns (order, changed); asking for the current status is a harmless replay."""
        order = self._locked(order_number)
        if order.status == to:
            return order, False
        if to == "delivered":
            ensure_allowed(order, to)
            if not note.strip():
                raise unprocessable("note_required", "Add a note explaining why you are marking this delivered by hand.", [{"field": "note", "code": "required", "message": "Required"}])
            self.record_shipment_event(self._forward_shipment(order.id).id, "delivered", note=note)
            return order, True
        if to not in ("processing", "packed"):
            ensure_allowed(order, to)
            raise conflict("use_dedicated_action", "Create a shipment to ship an order, or use the cancel action to cancel it.")
        ensure_allowed(order, to)
        if to == "packed":
            self._reserve_outstanding(order)
        set_status(self.s, order, to, self.actor, note)
        if order.kind == "sale" and to == AppConfig.get().invoice_issue_at:
            self.invoices.issue(order)
        self.s.flush()
        return order, True

    def _reserve_outstanding(self, order: Order) -> None:
        """Pre-order lines were not reserved at checkout; the stock has to exist before the order can be packed."""
        have = self.inventory.reserved_products(order.id)
        wants: dict[str, int] = {}
        for line in order_lines(self.s, order.id):
            if line.product_id not in have:
                wants[line.product_id] = wants.get(line.product_id, 0) + line.quantity
        if wants:
            self.inventory.reserve(order.id, wants, 0)
            self.inventory.commit_order(order.id)

    # ── cancellation ─────────────────────────────────────────────────────────
    def cancel_by_customer(self, order_number: str, customer_id: str, reason: str) -> Order:
        order = self._locked(order_number, customer_id)
        if order.status == "cancelled":
            return order
        if order.status != "placed" or order.payment_status != "pending":
            # no refund exists in the current scope, so paid orders are cancelled only by staff, who arrange any reversal
            raise conflict("order_not_cancellable", "This order can no longer be cancelled online. Please contact support.")
        if self.s.execute(select(Payment.id).where(Payment.order_id == order.id, Payment.status == "pending")).first():
            raise conflict("payment_in_progress", "A payment for this order is being processed. Please wait a moment.")
        cancel_order_record(self.s, order, self.actor, reason=reason, payment_status="expired")
        order_email(self.uow, "order_cancelled", order, reason=reason)
        return order

    def cancel_by_staff(self, order_number: str, reason: str) -> tuple[Order, bool]:
        order = self._locked(order_number)
        if order.status == "cancelled":
            return order, False
        unpaid = order.payment_status == "pending"
        cancel_order_record(self.s, order, self.actor, reason=reason, payment_status="expired" if unpaid else None)
        if order.kind == "replacement":
            self._reopen_replacement(order)
        order_email(self.uow, "order_cancelled", order, reason=reason)
        return order, True

    def _reopen_replacement(self, order: Order) -> None:
        """The customer is still owed a replacement: put the request back in the review queue."""
        request = self.s.execute(select(ReplacementRequest).where(ReplacementRequest.replacement_order_id == order.id).with_for_update()).scalar_one_or_none()
        if request and request.status == "approved":
            request.status, request.replacement_order_id = "requested", None
            request.history = [*request.history, {"status": "requested", "at": utcnow().isoformat(), "actor": self.actor.type, "message": f"Replacement order {order.order_number} was cancelled."}]

    # ── shipments & tracking ─────────────────────────────────────────────────
    def _new_shipment(self, order: Order, *, carrier: str, awb: str, tracking_url: str | None, kind: str, replacement_id: str | None = None) -> Shipment:
        carrier, awb = carrier.strip().lower(), awb.strip()
        if self.s.execute(select(Shipment.id).where(Shipment.carrier == carrier, Shipment.awb == awb)).first():
            raise conflict("awb_in_use", "This tracking number is already attached to a shipment.")
        shipment = Shipment(id=new_id("shipment"), order_id=order.id, kind=kind, replacement_id=replacement_id, carrier=carrier, awb=awb, tracking_url=tracking_url, status="shipped", created_by=self.actor.id)
        self.s.add(shipment)
        self.s.flush()
        self.s.add(ShipmentEvent(id=new_id("shipment_event"), shipment_id=shipment.id, status="shipped", source="manual", occurred_at=utcnow(), location="", note=""))
        return shipment

    def ship(self, order_number: str, *, carrier: str, awb: str, tracking_url: str | None = None, note: str = "") -> tuple[Order, Shipment]:
        """packed -> shipped: record the courier details, deduct stock and tell the customer."""
        order = self._locked(order_number)
        ensure_allowed(order, "shipped")
        shipment = self._new_shipment(order, carrier=carrier, awb=awb, tracking_url=tracking_url, kind="forward")
        self.inventory.dispatch(order.id, ledger_type="replacement_dispatch" if order.kind == "replacement" else "dispatch", actor_id=self.actor.id, note=order.order_number, request_id=self.request_id)
        set_status(self.s, order, "shipped", self.actor, note)
        order_email(self.uow, "order_shipped", order, shipment)
        if order.kind == "replacement":
            request = self.s.execute(select(ReplacementRequest).where(ReplacementRequest.replacement_order_id == order.id).with_for_update()).scalar_one()
            request.status = "fulfilled"
            request.history = [*request.history, {"status": "fulfilled", "at": utcnow().isoformat(), "actor": self.actor.type, "message": f"Shipped as {order.order_number}."}]
            replacement_email(self.uow, request, f"Your replacement has been shipped as order {order.order_number}.")
        self.s.flush()
        return order, shipment

    def add_reverse_pickup(self, order: Order, replacement_id: str, *, carrier: str, awb: str, tracking_url: str | None) -> Shipment:
        return self._new_shipment(order, carrier=carrier, awb=awb, tracking_url=tracking_url, kind="reverse_pickup", replacement_id=replacement_id)

    def _forward_shipment(self, order_id: str) -> Shipment:
        shipment = self.s.execute(select(Shipment).where(Shipment.order_id == order_id, Shipment.kind == "forward")).scalar_one_or_none()
        if shipment is None:
            raise conflict("no_shipment", "This order has no shipment yet.")
        return shipment

    def record_shipment_event(
        self, shipment_id: str, status: str, *, occurred_at: datetime | None = None, location: str = "", note: str = "", source: str = "manual", source_event_id: str | None = None,
    ) -> bool:
        """Append a tracking scan. Duplicates are ignored (returns False) and late or out-of-order scans are kept in the
        history without ever moving the shipment or order backwards."""
        order_id = self.s.execute(select(Shipment.order_id).where(Shipment.id == shipment_id)).scalar_one_or_none()
        if order_id is None:
            raise not_found("shipment_not_found", "Shipment not found.")
        order = lock_order(self.s, order_id)  # same lock order as every other order change
        shipment = self.s.execute(select(Shipment).where(Shipment.id == shipment_id).with_for_update()).scalar_one()
        now = utcnow()
        occurred = occurred_at or now
        if occurred.tzinfo is None or occurred > now + CLOCK_SKEW:
            raise unprocessable("invalid_event_time", "The event time needs a time zone and cannot be in the future.")
        if occurred < order.placed_at - CLOCK_SKEW:
            raise unprocessable("invalid_event_time", "The event time cannot be earlier than the order.")
        if source_event_id and self.s.execute(select(ShipmentEvent.id).where(ShipmentEvent.shipment_id == shipment.id, ShipmentEvent.source_event_id == source_event_id)).first():
            return False
        self.s.add(ShipmentEvent(id=new_id("shipment_event"), shipment_id=shipment.id, status=status, location=location, note=note, source=source, source_event_id=source_event_id, occurred_at=occurred))

        if shipment.status in ("delivered", "rto"):
            moved = False
        else:
            moved = status == "rto" or PROGRESS[status] > PROGRESS[shipment.status]
        if moved:
            shipment.status = status
            if shipment.kind == "forward":
                if status == "out_for_delivery":
                    order_email(self.uow, "order_out_for_delivery", order, shipment)
                elif status == "delivered" and order.status == "shipped":
                    order.delivered_at = occurred  # the replacement window is counted from here
                    set_status(self.s, order, "delivered", self.actor, note)
                    order_email(self.uow, "order_delivered", order, shipment)
        self.s.flush()
        return True


def refresh_sales_stats(session: Session, days: int = 30) -> int:
    """Popular products (FR-003) rank by units sold: paid, not cancelled sale orders in the last `days` days."""
    session.execute(text("UPDATE product_sales_stats SET units_30d = 0, updated_at = now()"))
    result = session.execute(
        text(
            "INSERT INTO product_sales_stats (product_id, units_30d, updated_at) "
            "SELECT l.product_id, sum(l.quantity), now() FROM order_lines l JOIN orders o ON o.id = l.order_id "
            "WHERE o.kind = 'sale' AND o.payment_status = 'paid' AND o.status <> 'cancelled' AND o.paid_at >= now() - make_interval(days => :days) "
            "GROUP BY l.product_id "
            "ON CONFLICT (product_id) DO UPDATE SET units_30d = EXCLUDED.units_30d, updated_at = now()"
        ),
        {"days": days},
    )
    return result.rowcount

