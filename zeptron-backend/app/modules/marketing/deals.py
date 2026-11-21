"""Deals (FR-005 / FR-006): Today's Deal (countdown) and This Week's Deals, managed by the owner."""
from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.errors import conflict, not_found, unprocessable
from app.core.ids import new_id
from app.core.security import AdminContext
from app.models import Deal, Product
from app.modules.audit.service import AuditService
from app.modules.catalogue.admin_service import check_version
from app.schemas import DealIn, DealOut, DealUpdate

AUDIT_FIELDS = ["name", "placement", "product_id", "discount_type", "value", "starts_at", "ends_at", "active", "version"]


def deal_state(d: Deal, now: datetime | None = None) -> str:
    now = now or datetime.now(timezone.utc)
    if not d.active:
        return "inactive"
    if now < d.starts_at:
        return "scheduled"
    if now > d.ends_at:
        return "expired"
    return "active"


def discount_paise(selling_paise: int, discount_type: str, value: Decimal | float) -> int:
    if discount_type == "percentage":
        return int(selling_paise * Decimal(str(value)) // 100)
    return min(int(Decimal(str(value))), selling_paise)


def _snap(d: Deal) -> dict:
    return {f: (getattr(d, f).isoformat() if isinstance(getattr(d, f), datetime) else float(getattr(d, f)) if isinstance(getattr(d, f), Decimal) else getattr(d, f)) for f in AUDIT_FIELDS}


class DealService:
    def __init__(self, ctx: AdminContext) -> None:
        self.ctx = ctx
        self.s: Session = ctx.uow.session
        self.audit = AuditService(self.s)

    def _out(self, d: Deal) -> DealOut:
        p = self.s.get(Product, d.product_id)
        return DealOut(
            id=d.id, name=d.name, placement=d.placement, product_id=d.product_id, sku=p.sku if p else None, product_name=p.name if p else None,
            discount_type=d.discount_type, value=float(d.value), starts_at=d.starts_at, ends_at=d.ends_at, state=deal_state(d), active=d.active, version=d.version,
        )

    def _validate(self, product_id: str, discount_type: str, value: float, starts: datetime, ends: datetime, force: bool) -> Product:
        product = self.s.get(Product, product_id)
        if not product:
            raise unprocessable("product_not_found", "Product does not exist.", [{"field": "productId", "code": "not_found", "message": product_id}])
        if product.publication != "on_sale":
            raise unprocessable("product_not_on_sale", "Deals can only be set on products that are on sale.", [{"field": "productId", "code": "not_on_sale", "message": product.publication}])
        if ends <= starts:
            raise unprocessable("invalid_window", "The end time must be after the start time.", [{"field": "endsAt", "code": "before_start", "message": "endsAt > startsAt"}])
        if discount_type == "percentage" and value >= 100:
            raise unprocessable("invalid_discount", "A percentage discount must be below 100.", [{"field": "value", "code": "max", "message": "< 100"}])
        off = discount_paise(product.selling_paise, discount_type, value)
        if discount_type == "amount" and value >= product.selling_paise:
            raise unprocessable("invalid_discount", "The discount cannot be the full price or more.", [{"field": "value", "code": "max", "message": "amount (paise) < selling price"}])
        if product.cost_paise is not None and product.selling_paise - off < product.cost_paise and not force:
            raise unprocessable("below_cost", "This discount sells the product below cost. Confirm with force=true to proceed.", [{"field": "value", "code": "below_cost", "message": "price after discount is below cost"}])
        return product

    def _check_placement(self, placement: str, starts: datetime, ends: datetime, exclude_id: str | None) -> None:
        if placement != "todays_deal":
            return
        clash = self.s.execute(
            select(Deal.id).where(Deal.placement == "todays_deal", Deal.active.is_(True), Deal.starts_at < ends, Deal.ends_at > starts, Deal.id != (exclude_id or ""))
        ).first()
        if clash:
            raise conflict("placement_taken", "Another active Today's Deal overlaps this time window.", [{"field": "placement", "code": "taken", "message": clash[0]}])

    def list(self, state: str | None) -> list[DealOut]:
        deals = self.s.execute(select(Deal).order_by(Deal.starts_at.desc(), Deal.id)).scalars().all()
        out = [self._out(d) for d in deals]
        return [d for d in out if not state or d.state == state]

    def get(self, deal_id: str) -> Deal:
        d = self.s.get(Deal, deal_id)
        if not d:
            raise not_found("deal_not_found", "Deal not found.")
        return d

    def create(self, dto: DealIn) -> DealOut:
        self._validate(dto.product_id, dto.discount_type, dto.value, dto.starts_at, dto.ends_at, dto.force)
        self._check_placement(dto.placement, dto.starts_at, dto.ends_at, None)
        now = datetime.now(timezone.utc)
        d = Deal(
            id=new_id("deal"), name=dto.name.strip(), placement=dto.placement, product_id=dto.product_id, discount_type=dto.discount_type,
            value=Decimal(str(dto.value)), starts_at=dto.starts_at, ends_at=dto.ends_at, active=True, ever_active=dto.starts_at <= now, created_by=self.ctx.staff.id, version=1,
        )
        self.s.add(d)
        self.s.flush()
        self.audit.record(self.ctx, module="marketing", action="deal.created", entity_type="deal", entity_id=d.id, entity_ref=d.name, after=_snap(d))
        return self._out(d)

    def update(self, deal_id: str, dto: DealUpdate, if_match: str | None) -> DealOut:
        d = self.get(deal_id)
        check_version(if_match, d.version)
        before = _snap(d)
        data = dto.model_dump(exclude_unset=True, exclude={"force"})
        merged = {
            "product_id": data.get("product_id", d.product_id), "discount_type": data.get("discount_type", d.discount_type),
            "value": data.get("value", float(d.value)), "starts_at": data.get("starts_at", d.starts_at), "ends_at": data.get("ends_at", d.ends_at),
            "placement": data.get("placement", d.placement),
        }
        self._validate(merged["product_id"], merged["discount_type"], merged["value"], merged["starts_at"], merged["ends_at"], dto.force)
        if d.active:
            self._check_placement(merged["placement"], merged["starts_at"], merged["ends_at"], d.id)
        for k in ("name", "placement", "product_id", "discount_type", "starts_at", "ends_at"):
            if k in data:
                setattr(d, k, data[k].strip() if k == "name" else data[k])
        if "value" in data:
            d.value = Decimal(str(data["value"]))
        d.version += 1
        self.s.flush()
        self.audit.record(self.ctx, module="marketing", action="deal.updated", entity_type="deal", entity_id=d.id, entity_ref=d.name, before=before, after=_snap(d))
        return self._out(d)

    def set_active(self, deal_id: str, active: bool) -> DealOut:
        d = self.get(deal_id)
        if active and not d.active:
            self._check_placement(d.placement, d.starts_at, d.ends_at, d.id)
        before = _snap(d)
        if d.active and not active and d.starts_at <= datetime.now(timezone.utc):
            d.ever_active = True
        d.active = active
        d.version += 1
        self.s.flush()
        self.audit.record(self.ctx, module="marketing", action="deal.activated" if active else "deal.deactivated", entity_type="deal", entity_id=d.id, entity_ref=d.name, before=before, after=_snap(d))
        return self._out(d)

    def delete(self, deal_id: str) -> None:
        d = self.get(deal_id)
        if d.ever_active or d.starts_at <= datetime.now(timezone.utc):
            raise conflict("deal_in_use", "A deal that has started cannot be deleted. Deactivate it instead.")
        self.audit.record(self.ctx, module="marketing", action="deal.deleted", entity_type="deal", entity_id=d.id, entity_ref=d.name, before=_snap(d))
        self.s.delete(d)
        self.s.flush()
