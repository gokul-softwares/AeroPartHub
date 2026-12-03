"""Customer payment routes, the Razorpay webhook and the staff payment views (FR-046, FR-047)."""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Header, Query, Request
from pydantic import Field
from sqlalchemy import or_, select

from app.core.database import UnitOfWork, get_uow
from app.core.errors import ApiError
from app.core.pagination import clamp_limit, decode_cursor, page_info
from app.core.ratelimit import rate_limit
from app.core.security import AdminContext, CustomerContext, get_customer, require_permission
from app.models_auth import Customer
from app.models_commerce import Order
from app.models_payments import Payment
from app.modules.audit.service import AuditService
from app.modules.orders.router import json_response
from app.modules.orders.service import find_order
from app.modules.orders.views import like
from app.modules.payments.service import PaymentService, payment_view
from app.schemas import StrictModel

router = APIRouter()
MAX_WEBHOOK_BYTES = 1024 * 1024


class VerifyIn(StrictModel):
    razorpay_payment_id: str = Field(min_length=5, max_length=60)
    razorpay_order_id: str = Field(min_length=5, max_length=60)
    razorpay_signature: str = Field(min_length=10, max_length=200)


# ───────────── customer ─────────────
@router.post("/orders/{order_number}/payments", tags=["Payments"], summary="Start (or resume) a payment attempt. Returns what the Razorpay checkout needs",
             dependencies=[Depends(rate_limit("payment_session", 30, 600))])
def create_session(order_number: str, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    return json_response(PaymentService(uow).create_session(order_number, me.id), 201)


@router.get("/payments/{payment_id}", tags=["Payments"], summary="Payment status (poll after checkout)")
def get_payment(payment_id: str, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    payment, order = PaymentService(uow).find(payment_id, me.id)
    return json_response({**payment_view(payment, order), "orderStatus": order.status, "orderPaymentStatus": order.payment_status})


@router.post("/payments/{payment_id}/verify", tags=["Payments"], summary="Check the payment with the provider. The browser's success callback alone never marks an order paid",
             dependencies=[Depends(rate_limit("payment_verify", 60, 600))])
def verify(payment_id: str, dto: VerifyIn, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    payment, order, result = PaymentService(uow).verify(
        payment_id, me.id, provider_order_id=dto.razorpay_order_id, provider_payment_id=dto.razorpay_payment_id, signature=dto.razorpay_signature,
    )
    return json_response({**payment_view(payment, order), "orderStatus": order.status, "orderPaymentStatus": order.payment_status, "outcome": result})


@router.post("/orders/{order_number}/payments/cancel", tags=["Payments"], summary="Give up on an unpaid order: it is cancelled and its stock released")
def cancel_unpaid(order_number: str, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    order = PaymentService(uow).cancel_by_customer(order_number, me.id)
    return json_response({"orderNumber": order.order_number, "status": order.status, "paymentStatus": order.payment_status})


# ───────────── Razorpay webhook (authenticated by signature, not by session) ─────────────
@router.post("/webhooks/razorpay", tags=["Webhooks"], summary="Razorpay events. Signature over the exact bytes; duplicates are acknowledged and ignored")
async def razorpay_webhook(
    request: Request, x_razorpay_signature: str | None = Header(default=None), x_razorpay_event_id: str | None = Header(default=None),
):
    raw = bytearray()
    async for chunk in request.stream():
        raw += chunk
        if len(raw) > MAX_WEBHOOK_BYTES:
            raise ApiError(413, "payload_too_large", "The event is too large.")
    return await _handle_webhook(bytes(raw), x_razorpay_signature or "", x_razorpay_event_id)


async def _handle_webhook(raw: bytes, signature: str, event_id: str | None):
    from starlette.concurrency import run_in_threadpool

    def work() -> dict[str, str]:
        from app.core.database import UnitOfWork as UoW

        # one transaction: the event row and its effects commit together, so a failure is retried by the provider
        with UoW() as uow:
            return PaymentService(uow).handle_webhook(raw, signature, event_id)

    return json_response(await run_in_threadpool(work))


# ───────────── staff ─────────────
def _audit(ctx: AdminContext, action: str, payment: Payment, order: Order, **after: Any) -> None:
    AuditService(ctx.uow.session).record(ctx, module="payments", action=action, entity_type="payment", entity_id=payment.id, entity_ref=order.order_number, after={"status": payment.status, **after})


@router.get("/admin/payments", tags=["Admin Payments"], summary="Payment attempts; filter failed ones or those that need review")
def list_payments(
    status: str | None = None, needs_review: bool | None = Query(default=None, alias="needsReview"), q: str | None = None, limit: int | None = None, cursor: str | None = None,
    ctx: AdminContext = Depends(require_permission("orders.read")),
):
    lim, off = clamp_limit(limit), decode_cursor(cursor)
    stmt = select(Payment, Order, Customer).join(Order, Order.id == Payment.order_id).join(Customer, Customer.id == Order.customer_id)
    if status:
        stmt = stmt.where(Payment.status.in_(status.split(",")))
    if needs_review is not None:
        stmt = stmt.where(Payment.review_reason.is_not(None) if needs_review else Payment.review_reason.is_(None))
    if q:
        pattern = like(q)
        stmt = stmt.where(or_(Order.order_number.ilike(pattern), Customer.email.ilike(pattern), Payment.provider_payment_id.ilike(pattern), Payment.provider_order_id.ilike(pattern)))
    rows = ctx.uow.session.execute(stmt.order_by(Payment.created_at.desc(), Payment.id.desc()).offset(off).limit(lim + 1)).all()
    data = [{**payment_view(p, o, staff=True), "customer": {"id": c.id, "fullName": c.full_name, "email": c.email}} for p, o, c in rows[:lim]]
    return json_response({"data": data, "page": page_info(lim, off, len(rows))})


@router.get("/admin/orders/{order_number}/payments", tags=["Admin Payments"])
def order_payments(order_number: str, ctx: AdminContext = Depends(require_permission("orders.read"))):
    order = find_order(ctx.uow.session, order_number)
    rows = ctx.uow.session.execute(select(Payment).where(Payment.order_id == order.id).order_by(Payment.attempt)).scalars()
    return json_response({"data": [payment_view(p, order, staff=True) for p in rows]})


@router.post("/admin/orders/{order_number}/payments/{payment_id}/reconcile", tags=["Admin Payments"], summary="Ask the provider what happened to this attempt and sync it")
def reconcile(order_number: str, payment_id: str, ctx: AdminContext = Depends(require_permission("orders.manage"))):
    order = find_order(ctx.uow.session, order_number)
    service = PaymentService(ctx.uow)
    payment, _ = service.find(payment_id)
    if payment.order_id != order.id:
        raise ApiError(404, "payment_not_found", "Payment not found.")
    result = service.reconcile(payment.id)
    payment, order = service.find(payment_id)
    _audit(ctx, "payment.reconciled", payment, order, result=result)
    return json_response({**payment_view(payment, order, staff=True), "outcome": result, "orderPaymentStatus": order.payment_status})
