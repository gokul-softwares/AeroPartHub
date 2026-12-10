"""Abandoned carts and 'Make an offer' recovery (FR-037).

A signed-in customer's active cart is flagged after a value-based inactivity threshold (above ₹10,000: 1 day, ₹5,000-10,000: 3 days,
below ₹5,000: 5 days). Staff review the list and send a one-time offer; the emailed link is signed, expiring and tied to that
customer, and the discount is re-computed server-side at checkout.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import AppConfig
from app.core.database import UnitOfWork
from app.core.errors import conflict, not_found, unprocessable
from app.core.ids import new_id
from app.core.pagination import clamp_limit, page_info
from app.core.security import AdminContext
from app.models_auth import Customer
from app.models_commerce import AbandonedCart, Cart, CartItem, CartOffer
from app.modules.audit.service import AuditService
from app.modules.catalogue import queries as q
from app.modules.checkout.cart import CartService
from app.modules.checkout.pricing import amount_discount, percentage_discount
from app.modules.checkout.service import sign_preview
from app.modules.notifications.service import NotificationService

TEN_K = 10_000 * 100
FIVE_K = 5_000 * 100


def _now() -> datetime:
    return datetime.now(timezone.utc)


def threshold_hours(value_paise: int) -> int:
    cfg = AppConfig.get()
    if value_paise > TEN_K:
        return cfg.abandonment_hours_over_10k
    if value_paise >= FIVE_K:
        return cfg.abandonment_hours_5k_to_10k
    return cfg.abandonment_hours_under_5k


def cart_value(session: Session, cart_id: str) -> tuple[int, list[dict]]:
    items = list(session.execute(select(CartItem).where(CartItem.cart_id == cart_id)).scalars())
    rows = {r["id"]: r for r in q.rows_by_ids(session, [i.product_id for i in items])}
    lines, total = [], 0
    for it in items:
        r = rows.get(it.product_id)
        if not r:
            continue
        amount = int(r["price_paise"]) * it.quantity
        total += amount
        lines.append({"productId": it.product_id, "name": r["name"], "quantity": it.quantity, "unitPaise": int(r["price_paise"])})
    return total, lines


def detect_abandoned_carts() -> int:
    """Flag signed-in customers' idle carts. Idempotent; run from a scheduler (python -m app.cli detect-abandoned)."""
    flagged = 0
    with UnitOfWork() as uow:
        s = uow.session
        candidates = s.execute(
            select(Cart).where(Cart.status == "active", Cart.customer_id.is_not(None), Cart.last_activity_at < _now() - timedelta(hours=min(
                AppConfig.get().abandonment_hours_over_10k, AppConfig.get().abandonment_hours_5k_to_10k, AppConfig.get().abandonment_hours_under_5k)))
            .where(~Cart.id.in_(select(AbandonedCart.cart_id)))
        ).scalars().all()
        for cart in candidates:
            value, lines = cart_value(s, cart.id)
            if not lines:
                continue
            if cart.last_activity_at < _now() - timedelta(hours=threshold_hours(value)):
                s.add(AbandonedCart(id=new_id("abandoned"), cart_id=cart.id, customer_id=cart.customer_id, value_paise=value))
                flagged += 1
    return flagged


class AbandonedCartService:
    def __init__(self, ctx: AdminContext) -> None:
        self.ctx = ctx
        self.s: Session = ctx.uow.session
        self.audit = AuditService(self.s)
        self.notify = NotificationService(self.s, ctx.uow)

    def _offer_view(self, o: CartOffer | None) -> dict | None:
        if o is None:
            return None
        state = "expired" if o.state in ("queued", "sent") and o.expires_at < _now() else o.state
        return {"id": o.id, "state": state, "discountType": o.discount_type, "value": float(o.value), "discountPaise": o.discount_paise, "discountedTotalPaise": o.discounted_total_paise, "expiresAt": o.expires_at, "createdAt": o.created_at}

    def _latest_offer(self, ab_id: str) -> CartOffer | None:
        return self.s.execute(select(CartOffer).where(CartOffer.abandoned_cart_id == ab_id).order_by(CartOffer.created_at.desc())).scalars().first()

    def _view(self, ab: AbandonedCart) -> dict[str, Any]:
        cust = self.s.get(Customer, ab.customer_id)
        cart = self.s.get(Cart, ab.cart_id)
        value, lines = cart_value(self.s, ab.cart_id)
        return {
            "id": ab.id, "cartId": ab.cart_id, "state": ab.state, "customer": {"id": cust.id, "name": cust.full_name, "email": cust.email}, "items": lines, "valuePaise": value,
            "firstAbandonedAt": ab.first_abandoned_at, "lastActivityAt": cart.last_activity_at, "recoveredOrderId": ab.recovered_order_id, "offer": self._offer_view(self._latest_offer(ab.id)),
        }

    def _get(self, ab_id: str) -> AbandonedCart:
        ab = self.s.get(AbandonedCart, ab_id)
        if not ab:
            raise not_found("abandoned_cart_not_found", "Abandoned cart not found.")
        return ab

    def list(self, state: str | None, limit: int, offset: int) -> tuple[list[dict], int]:
        stmt = select(AbandonedCart).order_by(AbandonedCart.first_abandoned_at.desc(), AbandonedCart.id)
        if state:
            stmt = stmt.where(AbandonedCart.state == state)
        rows = self.s.execute(stmt.limit(limit + 1).offset(offset)).scalars().all()
        return [self._view(r) for r in rows[:limit]], len(rows)

    def get(self, ab_id: str) -> dict:
        return self._view(self._get(ab_id))

    def detect(self) -> int:
        self.s.flush()
        return detect_abandoned_carts()

    # ── offers ──
    def _discount(self, ab: AbandonedCart, discount_type: str, value: float) -> tuple[int, int]:
        value_now, lines = cart_value(self.s, ab.cart_id)
        if not lines:
            raise conflict("cart_empty", "This cart no longer has any available items.")
        if discount_type == "percentage" and not (0 < value < 100):
            raise unprocessable("invalid_discount", "A percentage offer must be above 0 and below 100.", [{"field": "value", "code": "invalid", "message": "0 < value < 100"}])
        if discount_type == "amount" and not (0 < value < value_now):
            raise unprocessable("invalid_discount", "A flat offer must be above 0 and below the cart value.", [{"field": "value", "code": "invalid", "message": f"0 < value < {value_now} paise"}])
        d = percentage_discount(value_now, value) if discount_type == "percentage" else amount_discount(value_now, value)
        return d, value_now - d

    def preview(self, ab_id: str, discount_type: str, value: float) -> dict:
        ab = self._get(ab_id)
        self._assert_offerable(ab)
        d, total = self._discount(ab, discount_type, value)
        return {"cartValuePaise": ab.value_paise, "discountPaise": d, "discountedTotalPaise": total, "validForHours": AppConfig.get().offer_valid_hours}

    def _assert_offerable(self, ab: AbandonedCart) -> None:
        if ab.state in ("recovered", "expired"):
            raise conflict("not_offerable", f"This cart is {ab.state}; an offer cannot be sent.")

    def send(self, ab_id: str, discount_type: str, value: float) -> dict:
        ab = self._get(ab_id)
        self._assert_offerable(ab)
        live = self._latest_offer(ab.id)
        if live and live.state in ("queued", "sent") and live.expires_at > _now():
            raise conflict("offer_exists", "An active offer was already sent for this cart.")
        d, total = self._discount(ab, discount_type, value)
        offer = CartOffer(
            id=new_id("offer"), abandoned_cart_id=ab.id, discount_type=discount_type, value=Decimal(str(value)), discount_paise=d, discounted_total_paise=total,
            state="queued", created_by=self.ctx.staff.id, expires_at=_now() + timedelta(hours=AppConfig.get().offer_valid_hours),
        )
        self.s.add(offer)
        self.s.flush()
        self._queue_email(ab, offer)
        ab.state = "offered"
        self.audit.record(self.ctx, module="marketing", action="cart_offer.sent", entity_type="abandoned_cart", entity_id=ab.id, entity_ref=ab.id, after={"discountType": discount_type, "value": value, "discountPaise": d, "expiresAt": offer.expires_at.isoformat()})
        return self._offer_view(offer)

    def _queue_email(self, ab: AbandonedCart, offer: CartOffer) -> None:
        cust = self.s.get(Customer, ab.customer_id)
        if not self.notify.consent.allowed(cust.id, "email") or self.notify.consent.is_suppressed(cust.email):
            raise unprocessable("customer_opted_out", "This customer has opted out of promotional email, so no offer can be sent.")
        token = sign_preview({"k": "offer", "o": offer.id, "u": cust.id, "exp": offer.expires_at.timestamp()})
        label = f"{float(offer.value):g}%" if offer.discount_type == "percentage" else f"₹{float(offer.value) / 100:,.0f}"
        from app.models import Product
        from app.models_commerce import CartItem

        items = [{"name": n, "quantity": qty} for n, qty in self.s.execute(select(Product.name, CartItem.quantity).join(CartItem, CartItem.product_id == Product.id).where(CartItem.cart_id == ab.cart_id).order_by(CartItem.added_at, CartItem.id)).all()]
        store = AppConfig.get().store_base_url.rstrip("/")
        offer.notification_id = self.notify.enqueue_email(
            "cart_offer", cust.email, {"name": cust.full_name.split(" ")[0], "discount": label, "expiresOn": offer.expires_at.date().isoformat(), "offerId": offer.id,
                                       "url": f"{store}/cart?offer={token}", "cartUrl": f"{store}/cart", "items": items}, customer_id=cust.id,
        )
        if self.notify.has_device("customer", cust.id):  # FR-089: the reminder also reaches the phone, if they agreed to promotional push
            from app.modules.mobile.deeplinks import deep_link

            self.notify.enqueue_push("customer", cust.id, f"{label} off your cart", "Your items are still waiting for you.", f"{store}/cart?offer={token}", category="marketing", deep_link=deep_link(f"cart?offer={token}"))

    def retry(self, ab_id: str) -> dict:
        ab = self._get(ab_id)
        offer = self._latest_offer(ab.id)
        if not offer or offer.state != "failed":
            raise conflict("nothing_to_retry", "There is no failed offer to retry.")
        if offer.expires_at < _now():
            raise conflict("offer_expired", "The offer has expired; send a new one.")
        offer.state = "queued"
        self.s.flush()
        self._queue_email(ab, offer)
        self.audit.record(self.ctx, module="marketing", action="cart_offer.retried", entity_type="abandoned_cart", entity_id=ab.id, entity_ref=ab.id)
        return self._offer_view(offer)


def abandoned_stats(session: Session, start: datetime, end: datetime, limit: int = 10) -> dict[str, Any]:
    """Abandoned-cart rate, recovery offers sent and converted, and what was left behind (FR-061).

    The abandonment rate is abandoned carts / (abandoned carts + sale orders placed) in the period. Emails opened are not tracked."""
    from sqlalchemy import text

    p = {"a": start, "b": end}
    ab = session.execute(text("SELECT count(*) AS n, COALESCE(sum(value_paise), 0) AS v FROM abandoned_carts WHERE first_abandoned_at >= :a AND first_abandoned_at < :b"), p).one()
    placed = session.execute(text("SELECT count(*) FROM orders WHERE kind = 'sale' AND placed_at >= :a AND placed_at < :b"), p).scalar_one()
    offers = session.execute(text("SELECT count(*) FILTER (WHERE state IN ('sent','redeemed','expired')) AS sent, count(*) FILTER (WHERE state = 'redeemed') AS redeemed FROM cart_offers WHERE created_at >= :a AND created_at < :b"), p).one()
    rec = session.execute(text("SELECT count(*) AS n, COALESCE(sum(o.total_paise), 0) AS v FROM abandoned_carts a JOIN orders o ON o.id = a.recovered_order_id WHERE a.state = 'recovered' AND a.first_abandoned_at >= :a AND a.first_abandoned_at < :b"), p).one()
    left = session.execute(text(
        "SELECT pr.id, pr.name, pr.sku, count(DISTINCT a.id) AS carts, sum(i.quantity) AS units FROM abandoned_carts a JOIN cart_items i ON i.cart_id = a.cart_id JOIN products pr ON pr.id = i.product_id "
        "WHERE a.state IN ('abandoned','offered') AND a.first_abandoned_at >= :a AND a.first_abandoned_at < :b GROUP BY pr.id, pr.name, pr.sku ORDER BY carts DESC, units DESC, pr.name LIMIT :n"), {**p, "n": limit}).all()
    total = ab.n + placed
    return {
        "abandonedCarts": ab.n, "abandonedValuePaise": int(ab.v), "ordersPlaced": placed, "abandonmentRatePercent": round(ab.n * 100 / total, 1) if total else None,
        "offersSent": offers.sent, "offersRedeemed": offers.redeemed, "offerConversionRatePercent": round(offers.redeemed * 100 / offers.sent, 1) if offers.sent else None,
        "emailsOpened": None, "emailsOpenedNote": "Email opens are not tracked yet.",
        "recoveredCarts": rec.n, "recoveredValuePaise": int(rec.v),
        "productsLeftBehind": [{"productId": r.id, "sku": r.sku, "name": r.name, "carts": r.carts, "units": int(r.units)} for r in left],
    }
