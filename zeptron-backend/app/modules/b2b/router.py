"""B2B: volume price tiers (FR-076), GSTIN details (FR-074) and the Owner/Admin B2B overview (FR-075)."""
from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends, Query
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from pydantic import Field

from app.core.database import UnitOfWork, get_uow
from app.core.ratelimit import rate_limit
from app.core.security import AdminContext, CustomerContext, get_optional_customer, require_permission
from app.modules.analytics.periods import parse_range
from app.modules.b2b import overview as b2b_overview
from app.modules.b2b.gstin import describe
from app.modules.b2b.tiers import AdminTierService, PublicTierService
from app.schemas import StrictModel

router = APIRouter()


def _json(data: Any, status: int = 200) -> JSONResponse:
    resp = JSONResponse(jsonable_encoder(data, by_alias=True), status_code=status)
    resp.headers["Cache-Control"] = "no-store"
    return resp


class TierIn(StrictModel):
    min_quantity: int = Field(ge=2, le=100000)
    discount_percent: Decimal = Field(gt=0, le=90, decimal_places=2)


class TiersIn(StrictModel):
    tiers: list[TierIn] = Field(max_length=10)


@router.get("/products/{id_or_slug}/price-tiers", tags=["B2B"], summary="Volume pricing for this product: shown to Business Buyers (tagged, or everyone if the owner chose that)")
def product_tiers(id_or_slug: str, uow: UnitOfWork = Depends(get_uow), me: CustomerContext | None = Depends(get_optional_customer)):
    return _json(PublicTierService(uow.session).for_product(id_or_slug, me.id if me else None))


@router.get("/gstin/{gstin}", tags=["B2B"], summary="Check a GSTIN and read its state and PAN; legal name and address only if a GST-portal provider is configured", dependencies=[Depends(rate_limit("gstin", 60, 600))])
def gstin_details(gstin: str):
    return _json(describe(gstin))


@router.get("/admin/products/{product_id}/price-tiers", tags=["Admin B2B"], summary="Bulk price tiers of a product")
def admin_get_tiers(product_id: str, ctx: AdminContext = Depends(require_permission("catalog.read"))):
    return _json(AdminTierService(ctx).get(product_id))


@router.put("/admin/products/{product_id}/price-tiers", tags=["Admin B2B"], summary="Replace the tiers (e.g. 10+ units 5% off, 50+ units 10% off); an empty list removes them")
def admin_put_tiers(product_id: str, dto: TiersIn, ctx: AdminContext = Depends(require_permission("catalog.write"))):
    return _json(AdminTierService(ctx).replace(product_id, [t.model_dump() for t in dto.tiers]))


@router.get("/admin/b2b/overview", tags=["Admin B2B"], summary="Business buyers, B2B orders and revenue, bulk quote pipeline, top buyers")
def admin_overview(period: str | None = None, start: date | None = Query(default=None, alias="from"), end: date | None = Query(default=None, alias="to"), ctx: AdminContext = Depends(require_permission("customers.read"))):
    a, b = parse_range(period, start, end)
    return _json(b2b_overview.overview(ctx.uow.session, a, b))
