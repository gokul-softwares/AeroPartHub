"""Server-owned shopping cart (FR-030, FR-036, FR-033) for guests (opaque token) and customers.

Money is never taken from the client: every view re-reads current price, deal and stock. Quantities are capped to what can be
sold (stock, or the pre-order limit) and the cap is reported as a warning (“Only X left in stock”).
"""
from __future__ import annotations

import hashlib
import secrets
from dataclasses import dataclass, field
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import AppConfig
from app.core.errors import ApiError, conflict, not_found, unprocessable
from app.core.ids import new_id
from app.models import Product
from app.models_commerce import AbandonedCart, Cart, CartItem, CartOffer
from app.modules.b2b.tiers import is_business, price_line, tiers_by_product
from app.modules.catalogue import queries as q
from app.modules.catalogue.service import CatalogueService
from app.modules.checkout.coupons import CartLineFacts, CouponOutcome, CouponService, normalise_code
from app.modules.checkout.pricing import amount_discount, percentage_discount
from app.modules.shipping.carriers import ShippingSettingsService


def _now() -> datetime:
    return datetime.now(timezone.utc)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


@dataclass
class LineView:
    item: CartItem
    row: dict | None  # None => product is no longer sold
    quantity: int
    max_quantity: int
    unit_paise: int
    pre_order: bool
    expected_on: Any = None
    tier: dict | None = None  # bulk price tier applied to this line (FR-076)

    @property
    def amount_paise(self) -> int:
        return self.unit_paise * self.quantity if self.row else 0


@dataclass
class Computation:
    cart: Cart
    lines: list[LineView]
    warnings: list[dict] = field(default_factory=list)
    coupon: CouponOutcome | None = None
    offer: CartOffer | None = None
    discount_paise: int = 0
    eligible_keys: set[str] = field(default_factory=set)

    @property
    def active_lines(self) -> list[LineView]:
        return [l for l in self.lines if l.row]

    @property
    def subtotal_paise(self) -> int:
        return sum(l.amount_paise for l in self.active_lines)


def max_sellable(row: dict) -> tuple[int, bool]:
    """(max quantity for one line, is_pre_order)."""
    cfg = AppConfig.get()
    if row["availability_state"] == "pre_order":
        return min(cfg.preorder_max_quantity, cfg.max_quantity_per_line), True
    return min(max(row["available"], 0), cfg.max_quantity_per_line), False


class CartService:
    def __init__(self, session: Session) -> None:
        self.s = session
        self.catalogue = CatalogueService(session)
        self.coupons = CouponService(session)

    # ── ownership ────────────────────────────────────────────────────────────
    def find(self, *, customer_id: str | None = None, guest_token: str | None = None) -> Cart | None:
        if customer_id:
            return self.s.execute(select(Cart).where(Cart.customer_id == customer_id, Cart.status == "active")).scalar_one_or_none()
        if guest_token:
            return self.s.execute(select(Cart).where(Cart.guest_token_hash == token_hash(guest_token), Cart.status == "active")).scalar_one_or_none()
        return None

    def get_or_create(self, *, customer_id: str | None = None, guest_token: str | None = None) -> tuple[Cart, str | None]:
        """Returns (cart, newly_issued_guest_token)."""
        cart = self.find(customer_id=customer_id, guest_token=guest_token)
        if cart:
            return cart, None
        if customer_id:
            cart = Cart(id=new_id("cart"), customer_id=customer_id)
            self.s.add(cart)
            self.s.flush()
            return cart, None
        token = secrets.token_urlsafe(32)
        cart = Cart(id=new_id("cart"), guest_token_hash=token_hash(token))
        self.s.add(cart)
        self.s.flush()
        return cart, token

    # ── computation ──────────────────────────────────────────────────────────
    def compute(self, cart: Cart, customer_id: str | None, *, adjust: bool = True, business: bool = False) -> Computation:
        items = list(self.s.execute(select(CartItem).where(CartItem.cart_id == cart.id).order_by(CartItem.added_at, CartItem.id)).scalars())
        rows = {r["id"]: r for r in q.rows_by_ids(self.s, [i.product_id for i in items])}
        comp = Computation(cart=cart, lines=[])
        tiers = tiers_by_product(self.s, [i.product_id for i in items]) if is_business(self.s, customer_id, gstin_given=business) else {}
        for it in items:
            row = rows.get(it.product_id)
            if row is None:
                comp.warnings.append({"lineId": it.id, "code": "unavailable", "message": "This item is no longer available and was left out of your total."})
                comp.lines.append(LineView(it, None, it.quantity, 0, 0, False))
                continue
            cap, pre = max_sellable(row)
            qty = it.quantity
            if cap == 0:
                comp.warnings.append({"lineId": it.id, "code": "out_of_stock", "message": "Out of stock", "available": 0})
                comp.lines.append(LineView(it, None, it.quantity, 0, int(row["price_paise"]), False))
                continue
            if qty > cap:
                comp.warnings.append({"lineId": it.id, "code": "stock_capped", "message": f"Only {cap} left in stock" if not pre else f"Pre-orders are limited to {cap} per order", "available": cap})
                qty = cap
                if adjust:
                    it.quantity = cap
            unit, tier = price_line(int(row["selling_paise"]), int(row["price_paise"]), tiers.get(it.product_id, []), qty)
            comp.lines.append(LineView(it, row, qty, cap, unit, pre, row["pre_order_expected_on"] if pre else None, tier))
        self._apply_discount(comp, customer_id, adjust)
        return comp

    def _apply_discount(self, comp: Computation, customer_id: str | None, adjust: bool) -> None:
        cart = comp.cart
        active = comp.active_lines
        if not active:
            return
        facts = [CartLineFacts(l.item.id, l.item.product_id, l.row["category_path"], l.amount_paise, bool(l.row.get("deal_id"))) for l in active]
        if cart.offer_id:
            offer = self.s.get(CartOffer, cart.offer_id)
            if offer and offer.state == "sent" and offer.expires_at > _now():
                total = sum(f.amount_paise for f in facts)
                off = percentage_discount(total, offer.value) if offer.discount_type == "percentage" else amount_discount(total, offer.value)
                comp.offer, comp.discount_paise, comp.eligible_keys = offer, min(off, total), {f.key for f in facts}
                if cart.coupon_code and adjust:
                    cart.coupon_code = None  # an offer replaces a coupon
                return
            comp.warnings.append({"code": "offer_expired", "message": "Your special offer is no longer valid."})
            if adjust:
                cart.offer_id = None
        if cart.coupon_code:
            try:
                out = self.coupons.evaluate(cart.coupon_code, facts, customer_id)
                comp.coupon, comp.discount_paise, comp.eligible_keys = out, out.discount_paise, out.eligible_keys
            except ApiError as exc:
                comp.warnings.append({"code": "coupon_removed", "message": f"Coupon {cart.coupon_code} was removed: {exc.message}", "reason": exc.code})
                if adjust:
                    cart.coupon_code = None

    # ── view ─────────────────────────────────────────────────────────────────
    def view(self, cart: Cart, customer_id: str | None) -> dict[str, Any]:
        comp = self.compute(cart, customer_id)
        self.s.flush()
        summaries = {s.id: s for s in self.catalogue.summaries([l.row for l in comp.lines if l.row])}
        settings = ShippingSettingsService(self.s).get()
        threshold = settings["freeShippingThresholdPaise"]
        net = comp.subtotal_paise - comp.discount_paise
        items = []
        for l in comp.lines:
            base = {"id": l.item.id, "quantity": l.quantity, "unitPaise": l.unit_paise, "linePaise": l.amount_paise, "maxQuantity": l.max_quantity, "unavailable": l.row is None}
            if l.row:
                base.update(product=summaries[l.row["id"]], preOrder=l.pre_order, expectedAvailableOn=l.expected_on, bulkTier=l.tier)
            else:
                base["productId"] = l.item.product_id
            items.append(base)
        return {
            "id": cart.id,
            "items": items,
            "coupon": {"code": cart.coupon_code, "applied": comp.coupon is not None, "discountPaise": comp.discount_paise} if cart.coupon_code else None,
            "offer": {"id": comp.offer.id, "discountType": comp.offer.discount_type, "value": float(comp.offer.value), "expiresAt": comp.offer.expires_at, "discountPaise": comp.discount_paise} if comp.offer else None,
            "totals": {
                "itemCount": sum(l.quantity for l in comp.active_lines), "subtotalPaise": comp.subtotal_paise, "discountPaise": comp.discount_paise, "totalPaise": net,
                "freeShippingRemainingPaise": max(threshold - net, 0) if threshold > 0 else None, "taxInclusive": AppConfig.get().tax_inclusive_prices,
            },
            "hasPreOrder": any(l.pre_order for l in comp.active_lines),
            "warnings": comp.warnings,
            "updatedAt": cart.last_activity_at,
        }

    # ── mutations ────────────────────────────────────────────────────────────
    def _touch(self, cart: Cart) -> None:
        cart.last_activity_at = _now()
        cart.version += 1
        # new activity: a previously abandoned cart is live again
        ab = self.s.execute(select(AbandonedCart).where(AbandonedCart.cart_id == cart.id, AbandonedCart.state == "abandoned")).scalar_one_or_none()
        if ab:
            self.s.delete(ab)

    def _row(self, product_id: str) -> dict:
        row = q.fetch_row(self.s, product_id, public=True)
        if row is None:
            raise not_found("product_not_found", "This product is not available.")
        return row

    def add_item(self, cart: Cart, product_id: str, quantity: int, customer_id: str | None) -> dict:
        row = self._row(product_id)
        cap, pre = max_sellable(row)
        if cap == 0:
            raise conflict("out_of_stock", "This item is out of stock.", [{"field": "productId", "code": "out_of_stock", "message": "Out of stock"}])
        item = self.s.execute(select(CartItem).where(CartItem.cart_id == cart.id, CartItem.product_id == row["id"]).with_for_update()).scalar_one_or_none()
        want = (item.quantity if item else 0) + quantity
        if item:
            item.quantity = min(want, cap)
        else:
            item = CartItem(id=new_id("cart_item"), cart_id=cart.id, product_id=row["id"], quantity=min(want, cap))
            self.s.add(item)
        self._touch(cart)
        self.s.flush()
        return self._with_cap_warning(self.view(cart, customer_id), item.id, want, cap, pre)

    def update_item(self, cart: Cart, line_id: str, quantity: int, customer_id: str | None) -> dict:
        item = self.s.get(CartItem, line_id)
        if not item or item.cart_id != cart.id:
            raise not_found("cart_line_not_found", "Cart line not found.")
        if quantity <= 0:
            self.s.delete(item)
            self._touch(cart)
            self.s.flush()
            return self.view(cart, customer_id)
        row = q.fetch_row(self.s, item.product_id, public=True)
        cap, pre = max_sellable(row) if row else (0, False)
        item.quantity = min(quantity, cap) if cap else item.quantity
        self._touch(cart)
        self.s.flush()
        return self._with_cap_warning(self.view(cart, customer_id), item.id, quantity, cap, pre)

    @staticmethod
    def _with_cap_warning(view: dict, line_id: str, wanted: int, cap: int, pre: bool) -> dict:
        if wanted > cap and not any(w.get("lineId") == line_id and w["code"] == "stock_capped" for w in view["warnings"]):
            view["warnings"].append({"lineId": line_id, "code": "stock_capped", "message": f"Only {cap} left in stock" if not pre else f"Pre-orders are limited to {cap} per order", "available": cap})
        return view

    def remove_item(self, cart: Cart, line_id: str, customer_id: str | None) -> dict:
        return self.update_item(cart, line_id, 0, customer_id)

    def clear(self, cart: Cart, customer_id: str | None) -> dict:
        for it in self.s.execute(select(CartItem).where(CartItem.cart_id == cart.id)).scalars():
            self.s.delete(it)
        cart.coupon_code = cart.offer_id = None
        self._touch(cart)
        self.s.flush()
        return self.view(cart, customer_id)

    def apply_coupon(self, cart: Cart, code: str, customer_id: str | None) -> dict:
        code = normalise_code(code)
        if cart.offer_id and self.s.get(CartOffer, cart.offer_id) and self.s.get(CartOffer, cart.offer_id).state == "sent":
            raise conflict("offer_applied", "A special offer is already applied to this cart. Remove it to use a coupon.")
        comp = self.compute(cart, customer_id, adjust=False)
        if not comp.active_lines:
            raise unprocessable("cart_empty", "Add items before applying a coupon.")
        facts = [CartLineFacts(l.item.id, l.item.product_id, l.row["category_path"], l.amount_paise, bool(l.row.get("deal_id"))) for l in comp.active_lines]
        self.coupons.evaluate(code, facts, customer_id)  # raises 422 coupon_* when it cannot be used
        cart.coupon_code = code
        self._touch(cart)
        self.s.flush()
        return self.view(cart, customer_id)

    def remove_coupon(self, cart: Cart, customer_id: str | None) -> dict:
        cart.coupon_code = None
        self._touch(cart)
        self.s.flush()
        return self.view(cart, customer_id)

    # ── sign-in merge ────────────────────────────────────────────────────────
    def merge(self, customer_id: str, guest_token: str) -> dict:
        """Sum quantities of the guest cart into the customer's cart (capped by stock); never double counts a line."""
        guest = self.find(guest_token=guest_token)
        mine, _ = self.get_or_create(customer_id=customer_id)
        if guest and guest.id != mine.id:
            existing = {i.product_id: i for i in self.s.execute(select(CartItem).where(CartItem.cart_id == mine.id)).scalars()}
            for gi in list(self.s.execute(select(CartItem).where(CartItem.cart_id == guest.id)).scalars()):
                row = q.fetch_row(self.s, gi.product_id, public=True)
                cap, _pre = max_sellable(row) if row else (0, False)
                if not cap:
                    continue
                if gi.product_id in existing:
                    existing[gi.product_id].quantity = min(existing[gi.product_id].quantity + gi.quantity, cap)
                else:
                    self.s.add(CartItem(id=new_id("cart_item"), cart_id=mine.id, product_id=gi.product_id, quantity=min(gi.quantity, cap)))
            if guest.coupon_code and not mine.coupon_code:
                mine.coupon_code = guest.coupon_code
            guest.status = "merged"  # keeps its token hash (the cart must always have an owner) but is no longer addressable
            self._touch(mine)
            self.s.flush()
        return self.view(mine, customer_id)
