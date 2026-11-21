"""Coupon rules (FR-035): validation at cart/checkout and redemption accounting. Admin CRUD lives in marketing/coupons_admin.py."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import AppConfig
from app.core.errors import unprocessable
from app.models_commerce import Coupon, CouponEligibility, CouponRedemption
from app.modules.checkout.pricing import amount_discount, percentage_discount


@dataclass
class CartLineFacts:
    key: str
    product_id: str
    category_path: str
    amount_paise: int  # unit * quantity, deal price applied
    has_deal: bool


@dataclass
class CouponOutcome:
    coupon: Coupon
    discount_paise: int
    eligible_keys: set[str]


def normalise_code(code: str) -> str:
    return (code or "").strip().upper()


def _err(code: str, message: str, **extra) -> Exception:
    return unprocessable(code, message, [{"field": "code", "code": code, "message": message, **extra}] if extra else None)


def redemption_count(session: Session, coupon_id: str, customer_id: str | None = None) -> int:
    stmt = select(func.count()).select_from(CouponRedemption).where(CouponRedemption.coupon_id == coupon_id, CouponRedemption.released_at.is_(None))
    if customer_id:
        stmt = stmt.where(CouponRedemption.customer_id == customer_id)
    return session.execute(stmt).scalar_one()


class CouponService:
    def __init__(self, session: Session) -> None:
        self.s = session

    def get(self, code: str, lock: bool = False) -> Coupon | None:
        stmt = select(Coupon).where(Coupon.code == normalise_code(code))
        return self.s.execute(stmt.with_for_update() if lock else stmt).scalar_one_or_none()

    def _eligible(self, coupon: Coupon, lines: list[CartLineFacts]) -> set[str]:
        targets = list(self.s.execute(select(CouponEligibility).where(CouponEligibility.coupon_id == coupon.id)).scalars())
        cat_paths: list[str] = []
        if any(t.target_type == "category" for t in targets):
            from app.models import Category

            cat_paths = [c.path for c in self.s.execute(select(Category).where(Category.id.in_([t.target_id for t in targets if t.target_type == "category"]))).scalars()]
        prod_ids = {t.target_id for t in targets if t.target_type == "product"}
        stack = AppConfig.get().coupon_applies_to_deal_items
        keys = set()
        for l in lines:
            if l.has_deal and not stack:
                continue
            if not targets or l.product_id in prod_ids or any(l.category_path.startswith(p) for p in cat_paths):
                keys.add(l.key)
        return keys

    def evaluate(self, code: str, lines: list[CartLineFacts], customer_id: str | None, today: date | None = None, lock: bool = False) -> CouponOutcome:
        today = today or date.today()
        c = self.get(code, lock=lock)
        if c is None or not c.active:
            raise _err("coupon_invalid", "This coupon code is not valid.")
        if c.starts_on and today < c.starts_on:
            raise _err("coupon_not_started", f"This coupon is valid from {c.starts_on.isoformat()}.")
        if c.expires_on and today > c.expires_on:
            raise _err("coupon_expired", "This coupon has expired.")
        subtotal = sum(l.amount_paise for l in lines)
        if subtotal < c.min_order_paise:
            raise _err("coupon_min_order", f"Add items worth ₹{(c.min_order_paise - subtotal) / 100:,.0f} more to use this coupon.", minOrderPaise=c.min_order_paise)
        if c.usage_limit is not None and redemption_count(self.s, c.id) >= c.usage_limit:
            raise _err("coupon_limit_reached", "This coupon has been fully redeemed.")
        if customer_id and c.per_customer_limit is not None and redemption_count(self.s, c.id, customer_id) >= c.per_customer_limit:
            raise _err("coupon_limit_reached", "You have already used this coupon the maximum number of times.")
        keys = self._eligible(c, lines)
        eligible_total = sum(l.amount_paise for l in lines if l.key in keys)
        if eligible_total <= 0:
            raise _err("coupon_not_eligible", "This coupon does not apply to the items in your cart.")
        discount = percentage_discount(eligible_total, c.value, c.max_discount_paise) if c.discount_type == "percentage" else amount_discount(eligible_total, c.value)
        return CouponOutcome(c, discount, keys)
