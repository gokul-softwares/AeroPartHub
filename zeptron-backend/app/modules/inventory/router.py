"""/admin/inventory/* for Owner/Admin and Inventory Managers, and the public "notify me when available" opt-in (FR-060)."""
from __future__ import annotations

from datetime import date, datetime, time, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, Query
from pydantic import EmailStr, Field

from app.core.database import UnitOfWork, get_uow
from app.core.pagination import clamp_limit, decode_cursor, page_info
from app.core.ratelimit import rate_limit
from app.core.security import AdminContext, require_permission
from app.modules.orders.invoices import IST
from app.modules.inventory.admin_service import InventoryAdminService, subscribe_back_in_stock
from app.modules.orders.router import json_response
from app.schemas import StrictModel

router = APIRouter()
Reason = Literal["stock_count_correction", "damaged", "lost", "found", "returned_to_supplier", "other"]
State = Literal["in_stock", "low_stock", "out_of_stock", "pre_order"]


class AdjustIn(StrictModel):
    delta: int
    reason: Reason
    note: str | None = Field(default=None, max_length=500)


class ThresholdIn(StrictModel):
    threshold: int = Field(ge=0, le=100000)


class IncomingIn(StrictModel):
    product_id: str = Field(max_length=40)
    quantity: int = Field(ge=1, le=100000)
    expected_on: date
    reference: str | None = Field(default=None, max_length=80)
    supplier: str | None = Field(default=None, max_length=120)


class IncomingPatch(StrictModel):
    quantity: int | None = Field(default=None, ge=1, le=100000)
    expected_on: date | None = None
    reference: str | None = Field(default=None, max_length=80)
    supplier: str | None = Field(default=None, max_length=120)


class ReceiveIn(StrictModel):
    quantity_received: int | None = Field(default=None, ge=1, le=100000)


class NotifyIn(StrictModel):
    email: EmailStr


@router.post("/products/{id_or_slug}/back-in-stock", tags=["Catalogue"], status_code=201, summary="Notify me when it is back (email only, no account). Repeating it changes nothing",
             dependencies=[Depends(rate_limit("back_in_stock", 20, 600))])
def notify_me(id_or_slug: str, dto: NotifyIn, uow: UnitOfWork = Depends(get_uow)):
    return json_response(subscribe_back_in_stock(uow.session, id_or_slug, str(dto.email).strip().lower()), 201)


def _svc(ctx: AdminContext) -> InventoryAdminService:
    return InventoryAdminService(ctx)


@router.get("/admin/inventory", tags=["Admin Inventory"], summary="Stock levels: on hand, reserved, available, threshold and state")
def list_stock(
    q: str | None = None, state: State | None = None, category_id: str | None = Query(default=None, alias="categoryId"), brand_id: str | None = Query(default=None, alias="brandId"),
    publication: Literal["draft", "on_sale", "stopped"] | None = None, limit: int | None = None, cursor: str | None = None, ctx: AdminContext = Depends(require_permission("inventory.read")),
):
    lim, off = clamp_limit(limit), decode_cursor(cursor)
    data, fetched, total = _svc(ctx).list(q=q, state=state, category_id=category_id, brand_id=brand_id, publication=publication, limit=lim, offset=off)
    return json_response({"data": data, "page": page_info(lim, off, fetched, total)})


@router.get("/admin/inventory/summary", tags=["Admin Inventory"], summary="Totals and the open-alert badge")
def stock_summary(ctx: AdminContext = Depends(require_permission("inventory.read"))):
    return json_response(_svc(ctx).summary())


@router.get("/admin/inventory/demand", tags=["Admin Inventory"], summary="Sales velocity, wishlist and notify-me demand, suggested reorder")
def stock_demand(limit: int | None = None, cursor: str | None = None, ctx: AdminContext = Depends(require_permission("inventory.demand.read"))):
    lim, off = clamp_limit(limit), decode_cursor(cursor)
    data, fetched = _svc(ctx).demand(lim, off)
    return json_response({"data": data, "page": page_info(lim, off, fetched)})


@router.get("/admin/inventory/alerts", tags=["Admin Inventory"], summary="Low-stock alerts: action_needed, ordered, fulfilled")
def stock_alerts(state: Literal["action_needed", "ordered", "fulfilled"] | None = None, limit: int | None = None, cursor: str | None = None, ctx: AdminContext = Depends(require_permission("inventory.read"))):
    lim, off = clamp_limit(limit), decode_cursor(cursor)
    data, fetched = _svc(ctx).alerts(state, lim, off)
    return json_response({"data": data, "page": page_info(lim, off, fetched)})


@router.get("/admin/inventory/incoming", tags=["Admin Inventory"], summary="Stock on order")
def incoming_list(status: Literal["ordered", "received", "cancelled"] | None = None, limit: int | None = None, cursor: str | None = None, ctx: AdminContext = Depends(require_permission("inventory.read"))):
    lim, off = clamp_limit(limit), decode_cursor(cursor)
    data, fetched = _svc(ctx).incoming_list(status, lim, off)
    return json_response({"data": data, "page": page_info(lim, off, fetched)})


@router.post("/admin/inventory/incoming", tags=["Admin Inventory"], status_code=201, summary="Record stock on order. Changes no stock; links the product's open alert")
def incoming_create(dto: IncomingIn, ctx: AdminContext = Depends(require_permission("inventory.incoming.write"))):
    return json_response(_svc(ctx).incoming_create(dto.product_id, dto.quantity, dto.expected_on, dto.reference, dto.supplier), 201)


@router.patch("/admin/inventory/incoming/{incoming_id}", tags=["Admin Inventory"])
def incoming_update(incoming_id: str, dto: IncomingPatch, ctx: AdminContext = Depends(require_permission("inventory.incoming.write"))):
    return json_response(_svc(ctx).incoming_update(incoming_id, dto.model_dump(exclude_unset=True)))


@router.post("/admin/inventory/incoming/{incoming_id}/receive", tags=["Admin Inventory"], summary="Goods arrived: adds the stock exactly once")
def incoming_receive(incoming_id: str, dto: ReceiveIn, ctx: AdminContext = Depends(require_permission("inventory.incoming.write"))):
    view, _ = _svc(ctx).incoming_receive(incoming_id, dto.quantity_received)
    return json_response(view)


@router.post("/admin/inventory/incoming/{incoming_id}/cancel", tags=["Admin Inventory"])
def incoming_cancel(incoming_id: str, ctx: AdminContext = Depends(require_permission("inventory.incoming.write"))):
    return json_response(_svc(ctx).incoming_cancel(incoming_id))


@router.get("/admin/inventory/{product_id}", tags=["Admin Inventory"])
def stock_item(product_id: str, ctx: AdminContext = Depends(require_permission("inventory.read"))):
    return json_response(_svc(ctx).item(product_id))


@router.get("/admin/inventory/{product_id}/ledger", tags=["Admin Inventory"], summary="Every stock movement, newest first")
def stock_ledger(
    product_id: str, type: str | None = None, start: date | None = None, end: date | None = None, limit: int | None = None, cursor: str | None = None,
    ctx: AdminContext = Depends(require_permission("inventory.read")),
):
    lim, off = clamp_limit(limit), decode_cursor(cursor)
    data, fetched = _svc(ctx).ledger(product_id, type_=type, start=datetime.combine(start, time.min, IST) if start else None,
                                      end=datetime.combine(end + timedelta(days=1), time.min, IST) if end else None, limit=lim, offset=off)
    return json_response({"data": data, "page": page_info(lim, off, fetched)})


@router.post("/admin/inventory/{product_id}/adjustments", tags=["Admin Inventory"], summary="Change stock by a signed quantity with a reason (the only way to edit stock)")
def adjust(product_id: str, dto: AdjustIn, ctx: AdminContext = Depends(require_permission("inventory.stock.write"))):
    return json_response(_svc(ctx).adjust(product_id, dto.delta, dto.reason, dto.note))


@router.put("/admin/inventory/{product_id}/threshold", tags=["Admin Inventory"], summary="Low-stock threshold for one product")
def threshold(product_id: str, dto: ThresholdIn, ctx: AdminContext = Depends(require_permission("inventory.stock.write"))):
    return json_response(_svc(ctx).set_threshold(product_id, dto.threshold))
