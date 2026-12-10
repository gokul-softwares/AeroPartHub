"""Bulk price tiers (FR-076): admin sets "N+ units → P% off"; the cart applies the best tier automatically for business buyers."""
from __future__ import annotations

from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import AppConfig
from app.core.errors import not_found, unprocessable
from app.core.ids import new_id
from app.core.security import AdminContext
from app.models import Product
from app.models_auth import Customer
from app.models_b2b import PriceTier
from app.modules.audit.service import AuditService
from app.modules.checkout.pricing import round_half_up

MAX_TIERS = 10


def tier_unit_paise(selling_paise: int, percent: Decimal | float) -> int:
    return round_half_up(Decimal(selling_paise) * (Decimal(100) - Decimal(str(percent))) / Decimal(100))


def is_business(session: Session, customer_id: str | None, *, gstin_given: bool = False) -> bool:
    """Tiers apply to a tagged Business Buyer, or to a checkout with a valid GSTIN, or to everyone when the owner chose that."""
    if AppConfig.get().bulk_pricing_audience == "everyone":
        return True
    if gstin_given:
        return True
    if customer_id:
        c = session.get(Customer, customer_id)
        return bool(c and c.account_type == "b2b")
    return False


def tiers_by_product(session: Session, product_ids: list[str]) -> dict[str, list[tuple[int, Decimal]]]:
    out: dict[str, list[tuple[int, Decimal]]] = {}
    if not product_ids:
        return out
    for t in session.execute(select(PriceTier).where(PriceTier.product_id.in_(product_ids)).order_by(PriceTier.product_id, PriceTier.min_quantity)).scalars():
        out.setdefault(t.product_id, []).append((t.min_quantity, t.discount_percent))
    return out


def best_tier(tiers: list[tuple[int, Decimal]], quantity: int) -> tuple[int, Decimal] | None:
    hit = None
    for min_qty, pct in tiers:
        if quantity >= min_qty:
            hit = (min_qty, pct)
    return hit


def price_line(selling_paise: int, current_paise: int, tiers: list[tuple[int, Decimal]], quantity: int) -> tuple[int, dict[str, Any] | None]:
    """(unit price, applied tier). A running deal wins when it is cheaper than the tier: prices never stack."""
    t = best_tier(tiers, quantity)
    if t is None:
        return current_paise, None
    unit = tier_unit_paise(selling_paise, t[1])
    if unit >= current_paise:
        return current_paise, None
    return unit, {"minQuantity": t[0], "discountPercent": float(t[1]), "unitPaise": unit, "savedPerUnitPaise": current_paise - unit}


def _view(rows: list[PriceTier], selling: int) -> list[dict[str, Any]]:
    return [{"minQuantity": t.min_quantity, "discountPercent": float(t.discount_percent), "unitPaise": tier_unit_paise(selling, t.discount_percent)} for t in rows]


def _rows(session: Session, product_id: str) -> list[PriceTier]:
    return list(session.execute(select(PriceTier).where(PriceTier.product_id == product_id).order_by(PriceTier.min_quantity)).scalars())


class PublicTierService:
    def __init__(self, session: Session) -> None:
        self.s = session

    def for_product(self, id_or_slug: str, customer_id: str | None) -> dict[str, Any]:
        p = self.s.get(Product, id_or_slug) or self.s.execute(select(Product).where(Product.slug == id_or_slug)).scalar_one_or_none()
        if p is None or p.publication != "on_sale":
            raise not_found("product_not_found", "This product is not available.")
        eligible = is_business(self.s, customer_id)
        audience = AppConfig.get().bulk_pricing_audience
        tiers = _view(_rows(self.s, p.id), p.selling_paise) if eligible else []
        return {"productId": p.id, "audience": audience, "eligible": eligible, "tiers": tiers, "requestQuote": True,
                "note": None if eligible else "Volume pricing is for Business Buyers. Add your GSTIN at checkout, or request a bulk quote."}


class AdminTierService:
    def __init__(self, ctx: AdminContext) -> None:
        self.ctx = ctx
        self.s = ctx.uow.session
        self.audit = AuditService(self.s)

    def _product(self, product_id: str) -> Product:
        p = self.s.get(Product, product_id)
        if p is None:
            raise not_found("product_not_found", "Product not found.")
        return p

    def get(self, product_id: str) -> dict[str, Any]:
        p = self._product(product_id)
        return {"productId": p.id, "sellingPaise": p.selling_paise, "tiers": _view(_rows(self.s, p.id), p.selling_paise)}

    def replace(self, product_id: str, tiers: list[dict[str, Any]]) -> dict[str, Any]:
        p = self._product(product_id)
        errs = []
        if len(tiers) > MAX_TIERS:
            errs.append({"field": "tiers", "code": "too_many", "message": f"At most {MAX_TIERS} tiers."})
        qtys = [t["min_quantity"] for t in tiers]
        if len(set(qtys)) != len(qtys):
            errs.append({"field": "tiers", "code": "duplicate", "message": "Each minimum quantity can appear once."})
        ordered = sorted(tiers, key=lambda t: t["min_quantity"])
        for a, b in zip(ordered, ordered[1:]):
            if Decimal(str(b["discount_percent"])) <= Decimal(str(a["discount_percent"])):
                errs.append({"field": "tiers", "code": "not_increasing", "message": f"{b['min_quantity']}+ units must get a bigger discount than {a['min_quantity']}+ units."})
                break
        if errs:
            raise unprocessable("invalid_tiers", "Please correct the price tiers.", errs)
        before = [{"minQuantity": t.min_quantity, "discountPercent": float(t.discount_percent)} for t in _rows(self.s, p.id)]
        for t in _rows(self.s, p.id):
            self.s.delete(t)
        self.s.flush()
        for t in ordered:
            self.s.add(PriceTier(id=new_id("price_tier"), product_id=p.id, min_quantity=t["min_quantity"], discount_percent=Decimal(str(t["discount_percent"]))))
        self.s.flush()
        after = [{"minQuantity": t["min_quantity"], "discountPercent": float(t["discount_percent"])} for t in ordered]
        self.audit.record(self.ctx, module="catalogue", action="price_tiers.replaced", entity_type="product", entity_id=p.id, entity_ref=p.sku, before={"tiers": before}, after={"tiers": after})
        return self.get(p.id)
