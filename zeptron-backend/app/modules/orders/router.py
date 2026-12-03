"""/me/orders and /me/replacements — a customer's order history, tracking, invoices, cancellation, reorder and replacements."""
from __future__ import annotations

from datetime import date
from typing import Any, Literal

from fastapi import APIRouter, Depends, Request, Response
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from pydantic import Field

from app.core.config import AppConfig
from app.core.database import UnitOfWork, get_uow
from app.core.errors import ApiError, conflict, not_found
from app.core.pagination import clamp_limit, decode_cursor, page_info
from app.core.ratelimit import rate_limit
from app.core.security import CustomerContext, get_customer
from app.models_orders import ReplacementEvidence, ReplacementRequest
from app.modules.checkout.cart import CartService
from app.modules.orders.invoices import InvoiceService, invoice_pdf
from app.modules.orders.replacements import ReplacementService
from app.modules.orders.service import OrderWorkflowService, find_order
from app.modules.orders.views import OrderViews
from app.modules.orders.workflow import Actor
from app.schemas import StrictModel

router = APIRouter(prefix="/me")
OrderStatus = Literal["placed", "processing", "packed", "shipped", "delivered", "cancelled"]
ReplacementReason = Literal["damaged_on_arrival", "product_fault", "wrong_item", "other_eligible"]


class CancelIn(StrictModel):
    reason: str = Field(min_length=3, max_length=300)


class ReplacementIn(StrictModel):
    order_number: str = Field(max_length=20)
    order_line_id: str = Field(max_length=40)
    quantity: int = Field(default=1, ge=1, le=100)
    reason: ReplacementReason
    description: str = Field(min_length=10, max_length=1000)
    evidence_ids: list[str] = Field(default_factory=list, max_length=5)


class InformationIn(StrictModel):
    message: str = Field(min_length=3, max_length=1000)
    evidence_ids: list[str] = Field(default_factory=list, max_length=5)


def json_response(data: Any, status: int = 200) -> JSONResponse:
    resp = JSONResponse(jsonable_encoder(data, by_alias=True), status_code=status)
    resp.headers["Cache-Control"] = "no-store"
    return resp


def file_response(data: bytes, media_type: str, filename: str) -> Response:
    return Response(data, media_type=media_type, headers={"Content-Disposition": f'attachment; filename="{filename}"', "Cache-Control": "no-store"})


def _actor(me: CustomerContext) -> Actor:
    return Actor("customer", me.id, me.full_name)


# ───────────── orders ─────────────
@router.get("/orders", tags=["Orders"], summary="My orders, newest first (FR-040)")
def my_orders(
    status: OrderStatus | None = None, start: date | None = None, end: date | None = None, q: str | None = None, limit: int | None = None, cursor: str | None = None,
    uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer),
):
    lim, off = clamp_limit(limit), decode_cursor(cursor)
    data, fetched = OrderViews(uow.session).customer_list(me.id, status=status, start=start, end=end, q=q, limit=lim, offset=off)
    return json_response({"data": data, "page": page_info(lim, off, fetched)})


@router.get("/orders/{order_number}", tags=["Orders"], summary="Order detail with timeline, shipments, invoice and replacement eligibility")
def my_order(order_number: str, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    return json_response(OrderViews(uow.session).customer_detail(find_order(uow.session, order_number, me.id)))


@router.get("/orders/{order_number}/tracking", tags=["Orders"], summary="Carrier, tracking number and scan history (FR-039)")
def my_tracking(order_number: str, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    return json_response(OrderViews(uow.session).tracking(find_order(uow.session, order_number, me.id)))


@router.get("/orders/{order_number}/invoice", tags=["Orders"], summary="GST invoice PDF (FR-041)")
def my_invoice(order_number: str, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    invoice = InvoiceService(uow.session).get(find_order(uow.session, order_number, me.id).id)
    return file_response(invoice_pdf(invoice.snapshot), "application/pdf", f"{invoice.number.replace('/', '-')}.pdf")


@router.post("/orders/{order_number}/cancel", tags=["Orders"], summary="Cancel an order that has not been paid yet")
def cancel_my_order(order_number: str, dto: CancelIn, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    order = OrderWorkflowService(uow, _actor(me)).cancel_by_customer(order_number, me.id, dto.reason)
    return json_response(OrderViews(uow.session).customer_detail(order))


def _reorderable(uow: UnitOfWork, order_number: str, customer_id: str):
    order = find_order(uow.session, order_number, customer_id)
    if order.kind != "sale":
        raise conflict("not_reorderable", "Replacement orders cannot be reordered. Reorder the original order instead.")
    return order


@router.get("/orders/{order_number}/reorder", tags=["Orders"], summary="Current price and stock for a past order, shown before adding to cart (FR-045)")
def reorder_preview(order_number: str, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    return json_response(OrderViews(uow.session).reorder_preview(_reorderable(uow, order_number, me.id)))


@router.post("/orders/{order_number}/reorder", tags=["Orders"], summary="Add the items that can still be bought to my cart at current prices")
def reorder(order_number: str, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    preview = OrderViews(uow.session).reorder_preview(_reorderable(uow, order_number, me.id))
    carts = CartService(uow.session)
    cart, _ = carts.get_or_create(customer_id=me.id)
    added, skipped = [], []
    for item in preview["items"]:
        if item["availableQuantity"] < 1:
            skipped.append({"productId": item["productId"], "name": item["name"], "reason": item["state"]})
            continue
        try:
            carts.add_item(cart, item["productId"], item["availableQuantity"], me.id)
            added.append({"productId": item["productId"], "name": item["name"]})
        except ApiError as exc:
            skipped.append({"productId": item["productId"], "name": item["name"], "reason": exc.code})
    return json_response({**preview, "added": added, "skipped": skipped, "cart": carts.view(cart, me.id)})


# ───────────── replacements ─────────────
async def evidence_body(request: Request) -> bytes:
    """The raw file is the request body; stop reading as soon as it is over the limit."""
    limit = AppConfig.get().evidence_max_bytes
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > limit:
            raise ApiError(413, "file_too_large", f"Photos can be up to {limit // (1024 * 1024)} MB.")
    return bytes(data)


@router.post("/replacements/evidence", tags=["Replacements"], status_code=201, summary="Upload one photo (raw JPEG/PNG/WebP body)", dependencies=[Depends(rate_limit("evidence", 30, 600))])
def upload_evidence(uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer), data: bytes = Depends(evidence_body)):
    row = ReplacementService(uow, _actor(me)).upload_evidence(me.id, data)
    return json_response({"id": row.id, "contentType": row.content_type, "sizeBytes": row.size_bytes}, 201)


@router.get("/replacements/evidence/{evidence_id}", tags=["Replacements"])
def my_evidence(evidence_id: str, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    row = uow.session.get(ReplacementEvidence, evidence_id)
    if row is None or row.customer_id != me.id:
        raise not_found("evidence_not_found", "Photo not found.")
    return file_response(row.data, row.content_type, f"{row.id}.{row.content_type.split('/')[1]}")


@router.get("/replacements", tags=["Replacements"], summary="My replacement requests")
def my_replacements(limit: int | None = None, cursor: str | None = None, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    from sqlalchemy import select

    lim, off = clamp_limit(limit), decode_cursor(cursor)
    stmt = select(ReplacementRequest).where(ReplacementRequest.customer_id == me.id).order_by(ReplacementRequest.created_at.desc(), ReplacementRequest.id.desc()).offset(off).limit(lim + 1)
    rows = list(uow.session.execute(stmt).scalars())
    views = OrderViews(uow.session)
    return json_response({"data": [views.replacement(r) for r in rows[:lim]], "page": page_info(lim, off, len(rows))})


@router.post("/replacements", tags=["Replacements"], status_code=201, summary="Request a replacement for a delivered item (FR-043)")
def create_replacement(dto: ReplacementIn, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    request = ReplacementService(uow, _actor(me)).create(me.id, **dto.model_dump())
    return json_response(OrderViews(uow.session).replacement(request), 201)


@router.get("/replacements/{reference}", tags=["Replacements"])
def my_replacement(reference: str, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    return json_response(OrderViews(uow.session).replacement(ReplacementService(uow, _actor(me)).find(reference, me.id)))


@router.post("/replacements/{reference}/information", tags=["Replacements"], summary="Answer a request for more information")
def provide_information(reference: str, dto: InformationIn, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    request = ReplacementService(uow, _actor(me)).provide_information(reference, me.id, dto.message, dto.evidence_ids)
    return json_response(OrderViews(uow.session).replacement(request))
