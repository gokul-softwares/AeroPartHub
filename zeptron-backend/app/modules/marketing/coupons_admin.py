"""Coupons (FR-035): owner creates / edits / deactivates; rules are enforced by checkout.coupons.CouponService."""
from __future__ import annotations

import re
from datetime import date
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import conflict, not_found, unprocessable
from app.core.ids import new_id
from app.core.security import AdminContext
from app.models import Category, Product
from app.models_auth import Customer
from app.models_commerce import Coupon, CouponEligibility, CouponRedemption
from app.modules.audit.service import AuditService
from app.modules.catalogue.admin_service import check_version
from app.modules.checkout.coupons import normalise_code, redemption_count

CODE_RE = re.compile(r"^[A-Z0-9_-]{4,20}$")


def coupon_state(c: Coupon, today: date | None = None) -> str:
    today = today or date.today()
    if not c.active:
        return "inactive"
    if c.expires_on and today > c.expires_on:
        return "expired"
    if c.starts_on and today < c.starts_on:
        return "scheduled"
    if c.usage_limit is not None and c.used_count >= c.usage_limit:
        return "exhausted"
    return "active"


class CouponAdminService:
    def __init__(self, ctx: AdminContext) -> None:
        self.ctx = ctx
        self.s: Session = ctx.uow.session
        self.audit = AuditService(self.s)

    def _view(self, c: Coupon) -> dict[str, Any]:
        elig = list(self.s.execute(select(CouponEligibility).where(CouponEligibility.coupon_id == c.id)).scalars())
        return {
            "id": c.id, "code": c.code, "discountType": c.discount_type, "value": float(c.value), "maxDiscountPaise": c.max_discount_paise, "minOrderPaise": c.min_order_paise,
            "usageLimit": c.usage_limit, "perCustomerLimit": c.per_customer_limit, "usedCount": redemption_count(self.s, c.id), "startsOn": c.starts_on, "expiresOn": c.expires_on,
            "eligibility": {"categoryIds": [e.target_id for e in elig if e.target_type == "category"], "productIds": [e.target_id for e in elig if e.target_type == "product"]},
            "active": c.active, "state": coupon_state(c), "version": c.version,
        }

    def _get(self, coupon_id: str) -> Coupon:
        c = self.s.get(Coupon, coupon_id)
        if not c:
            raise not_found("coupon_not_found", "Coupon not found.")
        return c

    def _validate(self, d: dict[str, Any]) -> None:
        errs = []
        if not CODE_RE.match(d["code"]):
            errs.append({"field": "code", "code": "invalid", "message": "4-20 characters: A-Z, 0-9, _ or -."})
        if d["discount_type"] == "percentage" and not (0 < d["value"] <= 100):
            errs.append({"field": "value", "code": "invalid", "message": "A percentage must be above 0 and at most 100."})
        if d["discount_type"] == "amount" and d["value"] <= 0:
            errs.append({"field": "value", "code": "invalid", "message": "A flat discount (in paise) must be above 0."})
        if d["discount_type"] == "amount" and d.get("max_discount_paise") is not None:
            errs.append({"field": "maxDiscountPaise", "code": "invalid", "message": "A cap only applies to percentage coupons."})
        if d.get("starts_on") and d.get("expires_on") and d["expires_on"] < d["starts_on"]:
            errs.append({"field": "expiresOn", "code": "before_start", "message": "Expiry must not be before the start date."})
        elig = d.get("eligibility") or {}
        for cid in elig.get("category_ids", []):
            if not self.s.get(Category, cid):
                errs.append({"field": "eligibility.categoryIds", "code": "not_found", "message": cid})
        for pid in elig.get("product_ids", []):
            if not self.s.get(Product, pid):
                errs.append({"field": "eligibility.productIds", "code": "not_found", "message": pid})
        if errs:
            raise unprocessable("validation_failed", "Please correct the coupon.", errs)

    def _set_eligibility(self, coupon_id: str, elig: dict[str, list[str]] | None) -> None:
        if elig is None:
            return
        for e in self.s.execute(select(CouponEligibility).where(CouponEligibility.coupon_id == coupon_id)).scalars():
            self.s.delete(e)
        self.s.flush()
        for cid in dict.fromkeys(elig.get("category_ids", [])):
            self.s.add(CouponEligibility(coupon_id=coupon_id, target_type="category", target_id=cid))
        for pid in dict.fromkeys(elig.get("product_ids", [])):
            self.s.add(CouponEligibility(coupon_id=coupon_id, target_type="product", target_id=pid))

    def list(self, state: str | None) -> list[dict]:
        rows = [self._view(c) for c in self.s.execute(select(Coupon).order_by(Coupon.created_at.desc(), Coupon.id)).scalars()]
        return [r for r in rows if not state or r["state"] == state]

    def create(self, d: dict[str, Any]) -> dict:
        d = {**d, "code": normalise_code(d["code"])}
        self._validate(d)
        c = Coupon(
            id=new_id("coupon"), code=d["code"], discount_type=d["discount_type"], value=Decimal(str(d["value"])), max_discount_paise=d.get("max_discount_paise"),
            min_order_paise=d.get("min_order_paise") or 0, usage_limit=d.get("usage_limit"), per_customer_limit=d.get("per_customer_limit"), starts_on=d.get("starts_on"),
            expires_on=d.get("expires_on"), active=True, created_by=self.ctx.staff.id,
        )
        self.s.add(c)
        try:
            self.s.flush()
        except IntegrityError:
            raise conflict("coupon_exists", "A coupon with this code already exists.", [{"field": "code", "code": "taken", "message": d["code"]}])
        self._set_eligibility(c.id, d.get("eligibility"))
        self.s.flush()
        self.audit.record(self.ctx, module="marketing", action="coupon.created", entity_type="coupon", entity_id=c.id, entity_ref=c.code, after=self._view(c))
        return self._view(c)

    def update(self, coupon_id: str, d: dict[str, Any], if_match: str | None) -> dict:
        c = self._get(coupon_id)
        check_version(if_match, c.version)
        before = self._view(c)
        if "code" in d and normalise_code(d["code"]) != c.code:
            if redemption_count(self.s, c.id) or c.used_count:
                raise conflict("code_locked", "A coupon that has been used keeps its code. Create a new coupon instead.")
            d["code"] = normalise_code(d["code"])
        merged = {
            "code": d.get("code", c.code), "discount_type": d.get("discount_type", c.discount_type), "value": d.get("value", float(c.value)),
            "max_discount_paise": d.get("max_discount_paise", c.max_discount_paise), "starts_on": d.get("starts_on", c.starts_on), "expires_on": d.get("expires_on", c.expires_on),
            "eligibility": d.get("eligibility"),
        }
        self._validate(merged)
        for k in ("code", "discount_type", "max_discount_paise", "min_order_paise", "usage_limit", "per_customer_limit", "starts_on", "expires_on"):
            if k in d:
                setattr(c, k, d[k])
        if "value" in d:
            c.value = Decimal(str(d["value"]))
        if "eligibility" in d:
            self._set_eligibility(c.id, d["eligibility"])
        c.version += 1
        try:
            self.s.flush()
        except IntegrityError:
            raise conflict("coupon_exists", "A coupon with this code already exists.")
        self.audit.record(self.ctx, module="marketing", action="coupon.updated", entity_type="coupon", entity_id=c.id, entity_ref=c.code, before=before, after=self._view(c))
        return self._view(c)

    def set_active(self, coupon_id: str, active: bool) -> dict:
        c = self._get(coupon_id)
        before = c.active
        c.active, c.version = active, c.version + 1
        self.s.flush()
        self.audit.record(self.ctx, module="marketing", action="coupon.activated" if active else "coupon.deactivated", entity_type="coupon", entity_id=c.id, entity_ref=c.code, before={"active": before}, after={"active": active})
        return self._view(c)

    def redemptions(self, coupon_id: str) -> list[dict]:
        self._get(coupon_id)
        rows = self.s.execute(
            select(CouponRedemption, Customer.email).join(Customer, Customer.id == CouponRedemption.customer_id).where(CouponRedemption.coupon_id == coupon_id).order_by(CouponRedemption.redeemed_at.desc())
        ).all()
        return [{"id": r.id, "orderId": r.order_id, "customerEmail": email, "discountPaise": r.discount_paise, "redeemedAt": r.redeemed_at, "released": r.released_at is not None} for r, email in rows]
