"""Admin routes for M04: coupons, abandoned carts + offers, shipping settings."""
from __future__ import annotations

from datetime import date
from typing import Any, Literal

from fastapi import APIRouter, Depends, Header, Query
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from pydantic import Field

from app.core.errors import ApiError
from app.core.pagination import clamp_limit, decode_cursor, page_info
from app.core.security import AdminContext, require_permission
from app.models import SiteSetting
from app.modules.audit.service import AuditService
from app.modules.analytics.periods import bounds, parse_range
from app.modules.marketing.abandoned import AbandonedCartService, abandoned_stats
from app.modules.marketing.coupons_admin import CouponAdminService
from app.modules.shipping.carriers import ShippingSettingsService
from app.schemas import StrictModel

router = APIRouter(prefix="/admin")


class Eligibility(StrictModel):
    category_ids: list[str] = Field(default_factory=list, max_length=50)
    product_ids: list[str] = Field(default_factory=list, max_length=200)


class CouponIn(StrictModel):
    code: str = Field(min_length=3, max_length=30)
    discount_type: Literal["percentage", "amount"]
    value: float = Field(gt=0)
    max_discount_paise: int | None = Field(default=None, gt=0)
    min_order_paise: int = Field(default=0, ge=0)
    usage_limit: int | None = Field(default=None, ge=1)
    per_customer_limit: int | None = Field(default=None, ge=1)
    starts_on: date | None = None
    expires_on: date | None = None
    eligibility: Eligibility | None = None


class CouponPatch(StrictModel):
    code: str | None = Field(default=None, min_length=3, max_length=30)
    discount_type: Literal["percentage", "amount"] | None = None
    value: float | None = Field(default=None, gt=0)
    max_discount_paise: int | None = Field(default=None, gt=0)
    min_order_paise: int | None = Field(default=None, ge=0)
    usage_limit: int | None = Field(default=None, ge=1)
    per_customer_limit: int | None = Field(default=None, ge=1)
    starts_on: date | None = None
    expires_on: date | None = None
    eligibility: Eligibility | None = None


class OfferIn(StrictModel):
    discount_type: Literal["percentage", "amount"]
    value: float = Field(gt=0)


def _json(data: Any, status: int = 200, etag: int | None = None) -> JSONResponse:
    resp = JSONResponse(jsonable_encoder(data, by_alias=True), status_code=status)
    resp.headers["Cache-Control"] = "no-store"
    if etag is not None:
        resp.headers["ETag"] = f'"{etag}"'
    return resp


def _elig(d: dict) -> dict:
    if d.get("eligibility") is not None:
        d["eligibility"] = {"category_ids": d["eligibility"]["category_ids"], "product_ids": d["eligibility"]["product_ids"]}
    return d


# ───────────── coupons ─────────────
@router.get("/coupons", tags=["Admin Marketing"])
def list_coupons(state: Literal["active", "inactive", "expired", "scheduled", "exhausted"] | None = None, ctx: AdminContext = Depends(require_permission("marketing.write"))):
    return _json({"data": CouponAdminService(ctx).list(state)})


@router.post("/coupons", tags=["Admin Marketing"], status_code=201)
def create_coupon(dto: CouponIn, ctx: AdminContext = Depends(require_permission("marketing.write"))):
    v = CouponAdminService(ctx).create(_elig(dto.model_dump()))
    return _json(v, 201, v["version"])


@router.patch("/coupons/{coupon_id}", tags=["Admin Marketing"], summary="Edit (the code is locked once the coupon has been used)")
def patch_coupon(coupon_id: str, dto: CouponPatch, if_match: str | None = Header(default=None), ctx: AdminContext = Depends(require_permission("marketing.write"))):
    v = CouponAdminService(ctx).update(coupon_id, _elig(dto.model_dump(exclude_unset=True)), if_match)
    return _json(v, etag=v["version"])


@router.post("/coupons/{coupon_id}/activate", tags=["Admin Marketing"])
def activate_coupon(coupon_id: str, ctx: AdminContext = Depends(require_permission("marketing.write"))):
    v = CouponAdminService(ctx).set_active(coupon_id, True)
    return _json(v, etag=v["version"])


@router.post("/coupons/{coupon_id}/deactivate", tags=["Admin Marketing"])
def deactivate_coupon(coupon_id: str, ctx: AdminContext = Depends(require_permission("marketing.write"))):
    v = CouponAdminService(ctx).set_active(coupon_id, False)
    return _json(v, etag=v["version"])


@router.get("/coupons/{coupon_id}/redemptions", tags=["Admin Marketing"])
def coupon_redemptions(coupon_id: str, ctx: AdminContext = Depends(require_permission("marketing.write"))):
    return _json({"data": CouponAdminService(ctx).redemptions(coupon_id)})


# ───────────── abandoned carts & offers ─────────────
@router.get("/carts/abandoned", tags=["Admin Marketing"], summary="Abandoned and offered carts (FR-037)")
def list_abandoned(state: Literal["abandoned", "offered", "recovered", "expired"] | None = None, limit: int | None = None, cursor: str | None = None, ctx: AdminContext = Depends(require_permission("marketing.write"))):
    lim, off = clamp_limit(limit), decode_cursor(cursor)
    data, fetched = AbandonedCartService(ctx).list(state, lim, off)
    return _json({"data": data, "page": page_info(lim, off, fetched)})


@router.get("/carts/abandoned/stats", tags=["Admin Marketing"], summary="Abandonment rate, offers sent and redeemed, recovered carts, products left behind (FR-061)")
def abandoned_cart_stats(
    period: str | None = None, start: date | None = Query(default=None, alias="from"), end: date | None = Query(default=None, alias="to"), limit: int = Query(default=10, ge=1, le=50),
    ctx: AdminContext = Depends(require_permission("marketing.write")),
):
    a, b = parse_range(period, start, end)
    return _json(abandoned_stats(ctx.uow.session, *bounds(a, b), limit) | {"period": {"from": a, "to": b}})


@router.post("/carts/abandoned/detect", tags=["Admin Marketing"], summary="Flag idle carts now (normally a scheduled job)")
def detect_abandoned(ctx: AdminContext = Depends(require_permission("marketing.write"))):
    return _json({"flagged": AbandonedCartService(ctx).detect()})


@router.get("/carts/abandoned/{ab_id}", tags=["Admin Marketing"])
def get_abandoned(ab_id: str, ctx: AdminContext = Depends(require_permission("marketing.write"))):
    return _json(AbandonedCartService(ctx).get(ab_id))


@router.post("/carts/abandoned/{ab_id}/offer/preview", tags=["Admin Marketing"], summary="Show the discount and resulting cart value before sending")
def preview_offer(ab_id: str, dto: OfferIn, ctx: AdminContext = Depends(require_permission("cart_recovery.offer"))):
    return _json(AbandonedCartService(ctx).preview(ab_id, dto.discount_type, dto.value))


@router.post("/carts/abandoned/{ab_id}/offer", tags=["Admin Marketing"], status_code=201, summary="Make an offer: emails a signed, expiring link to the customer")
def send_offer(ab_id: str, dto: OfferIn, idempotency_key: str | None = Header(default=None), ctx: AdminContext = Depends(require_permission("cart_recovery.offer"))):
    if not idempotency_key:
        raise ApiError(400, "idempotency_key_required", "Send an Idempotency-Key header.")
    return _json(AbandonedCartService(ctx).send(ab_id, dto.discount_type, dto.value), 201)


@router.post("/carts/abandoned/{ab_id}/offer/retry", tags=["Admin Marketing"], summary="Retry an offer whose email failed")
def retry_offer(ab_id: str, ctx: AdminContext = Depends(require_permission("cart_recovery.offer"))):
    return _json(AbandonedCartService(ctx).retry(ab_id))


# ───────────── shipping settings (owner-approved rates) ─────────────
@router.get("/settings/shipping", tags=["Admin Settings"], summary="Free-shipping threshold, weight slabs, ETA and blocked PIN prefixes")
def get_shipping_settings(ctx: AdminContext = Depends(require_permission("settings.write"))):
    return _json(ShippingSettingsService(ctx.uow.session).get())


@router.put("/settings/shipping", tags=["Admin Settings"])
def put_shipping_settings(body: dict, ctx: AdminContext = Depends(require_permission("settings.write"))):
    svc = ShippingSettingsService(ctx.uow.session)
    before = svc.get()
    after = svc.save(body)
    AuditService(ctx.uow.session).record(ctx, module="settings", action="shipping.updated", entity_type="settings", entity_id="shipping", before=before, after=after)
    return _json(after)
