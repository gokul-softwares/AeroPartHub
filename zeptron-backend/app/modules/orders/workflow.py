"""Order state machine, timeline and the shared "cancel this order" step.

    placed -> processing -> packed -> shipped -> delivered
    placed | processing | packed -> cancelled

There is no On-hold state. Payment state is separate; an order cannot start processing until it is paid
(replacement orders need no payment).
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.errors import ApiError
from app.core.ids import new_id
from app.models_commerce import CartOffer, Coupon, CouponRedemption, Order
from app.models_orders import OrderEvent
from app.models_payments import Payment
from app.modules.inventory.service import InventoryReservationService

TRANSITIONS: dict[str, tuple[str, ...]] = {
    "placed": ("processing", "cancelled"),
    "processing": ("packed", "cancelled"),
    "packed": ("shipped", "cancelled"),
    "shipped": ("delivered",),
    "delivered": (),
    "cancelled": (),
}
SETTLED_PAYMENT = ("paid", "not_required")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


@dataclass(frozen=True)
class Actor:
    type: str  # system | staff | customer
    id: str | None = None
    name: str | None = None

    @classmethod
    def system(cls) -> "Actor":
        return cls("system")


def allowed_transitions(order: Order) -> list[str]:
    allowed = list(TRANSITIONS.get(order.status, ()))
    if order.payment_status not in SETTLED_PAYMENT and "processing" in allowed:
        allowed.remove("processing")
    return allowed


def ensure_allowed(order: Order, to: str) -> None:
    allowed = allowed_transitions(order)
    if to in allowed:
        return
    if order.status == "placed" and to == "processing":
        raise ApiError(409, "payment_required", "This order has not been paid, so it cannot start processing.")
    raise ApiError(409, "invalid_transition", f"An order that is {order.status} cannot become {to}.", [{"field": "to", "code": "allowed", "message": ",".join(allowed)}])


def add_event(session: Session, order: Order, from_status: str | None, to_status: str, actor: Actor, note: str = "") -> None:
    session.add(OrderEvent(id=new_id("order_event"), order_id=order.id, from_status=from_status, to_status=to_status, actor_type=actor.type, actor_id=actor.id, actor_name=actor.name, note=note))


def set_status(session: Session, order: Order, to: str, actor: Actor, note: str = "") -> None:
    ensure_allowed(order, to)
    before, order.status, order.version = order.status, to, order.version + 1
    add_event(session, order, before, to, actor, note)


def lock_order(session: Session, order_id: str) -> Order:
    return session.execute(select(Order).where(Order.id == order_id).with_for_update().execution_options(populate_existing=True)).scalar_one()


def cancel_order_record(session: Session, order: Order, actor: Actor, *, reason: str, payment_status: str | None = None) -> None:
    """Cancel an already-locked order: release stock, give back the coupon use and free the offer. Runs at most once,
    because a cancelled order has no further transitions."""
    set_status(session, order, "cancelled", actor, reason)
    order.cancel_reason, order.cancelled_at = reason, utcnow()
    InventoryReservationService(session).release_order(order.id)
    released = session.execute(
        update(CouponRedemption).where(CouponRedemption.order_id == order.id, CouponRedemption.released_at.is_(None)).values(released_at=utcnow()).returning(CouponRedemption.coupon_id)
    ).scalars().all()
    for coupon_id in released:
        coupon = session.execute(select(Coupon).where(Coupon.id == coupon_id).with_for_update()).scalar_one()
        coupon.used_count = max(coupon.used_count - 1, 0)
    if order.offer_id:
        offer = session.get(CartOffer, order.offer_id)
        if offer and offer.state == "redeemed":
            offer.state = "sent" if offer.expires_at > utcnow() else "expired"
    session.execute(update(Payment).where(Payment.order_id == order.id, Payment.status.in_(('created', 'pending'))).values(status="expired"))
    if payment_status:
        order.payment_status = payment_status
    session.flush()
