"""Payments (FR-046, FR-047). The order workflow only learns about money through `OrderWorkflowService.confirm_payment`, and this
module calls it only after the provider has confirmed the payment, either through a signed webhook or by fetching the payment
from the provider. A browser "success" callback never marks anything paid.

An attempt is one gateway order. The customer can retry until the order's payment deadline; the order itself never leaves
`placed` because of a failed payment (there is no on-hold state). Money that needs a person to look at it (late, duplicate,
mismatched) is flagged with `review_reason` and emailed to support, because no automatic refund exists in the current scope.
"""
from __future__ import annotations

import json
from datetime import timedelta
from typing import Any

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.config import AppConfig
from app.core.database import UnitOfWork
from app.core.errors import ApiError, conflict, not_found, unprocessable
from app.core.ids import new_id
from app.models_auth import Customer
from app.models_commerce import Order
from app.models_payments import Payment, PaymentEvent
from app.modules.notifications.service import NotificationService
from app.modules.orders.invoices import IST
from app.modules.orders.service import OrderWorkflowService, find_order
from app.modules.orders.workflow import Actor, lock_order, utcnow
from app.modules.payments.gateway import GatewayPayment, PaymentGateway, PaymentGatewayFactory

OPEN = ("created", "pending")
PROGRESS = {"created": 0, "authorized": 1, "failed": 1, "captured": 2}  # used to pick the most advanced payment of an order


def sanitise(event_type: str, entity: dict[str, Any]) -> dict[str, Any]:
    """Keep only what we need. Provider payloads can carry card network/last four, VPA, email and phone: none is stored."""
    keep = ("id", "order_id", "amount", "currency", "status", "method", "error_code", "error_description")
    return {"event": event_type, "payment": {k: entity.get(k) for k in keep if k in entity}}


def payment_view(p: Payment, order: Order, *, staff: bool = False) -> dict[str, Any]:
    view = {
        "id": p.id, "orderNumber": order.order_number, "provider": p.provider, "providerOrderId": p.provider_order_id, "providerPaymentId": p.provider_payment_id, "status": p.status,
        "method": p.method, "amountPaise": p.amount_paise, "currency": p.currency, "attempt": p.attempt, "failureCode": p.failure_code, "failureMessage": p.failure_message,
        "retryUntil": order.payment_deadline if order.status == "placed" and order.payment_status == "pending" else None, "createdAt": p.created_at, "paidAt": p.paid_at,
    }
    if staff:
        view["reviewReason"] = p.review_reason
    return view


class PaymentService:
    def __init__(self, uow: UnitOfWork, gateway: PaymentGateway | None = None) -> None:
        self.uow = uow
        self.s: Session = uow.session
        self.gateway = gateway or PaymentGatewayFactory.create()

    # ── sessions ─────────────────────────────────────────────────────────────
    def create_session(self, order_number: str, customer_id: str) -> dict[str, Any]:
        order = lock_order(self.s, find_order(self.s, order_number, customer_id).id)
        if order.kind != "sale":
            raise conflict("order_not_payable", "Replacement orders need no payment.")
        if order.status != "placed" or order.payment_status != "pending":
            raise conflict("order_not_payable", f"This order is {order.status} and its payment is {order.payment_status}.")
        if order.payment_deadline <= utcnow():
            raise unprocessable("payment_window_closed", "The time to pay for this order has passed.")
        if order.total_paise <= 0:  # checkout always charges shipping, so this should not happen; never send a zero amount to the provider
            raise unprocessable("nothing_to_pay", "This order has no amount to pay. Please contact support.")
        attempts = list(self.s.execute(select(Payment).where(Payment.order_id == order.id).order_by(Payment.attempt.desc()).with_for_update()).scalars())
        latest = attempts[0] if attempts else None
        if latest and latest.status == "pending":
            raise conflict("payment_in_progress", "A payment for this order is being processed. Please wait a moment.")
        if latest is None or latest.status != "created":
            gateway_order = self.gateway.create_order(amount_paise=order.total_paise, currency="INR", receipt=order.order_number, notes={"orderNumber": order.order_number})
            latest = Payment(id=new_id("payment"), order_id=order.id, provider=self.gateway.code, provider_order_id=gateway_order.id, amount_paise=order.total_paise,
                             attempt=(latest.attempt + 1) if latest else 1)
            self.s.add(latest)
            self.s.flush()
        customer = self.s.get(Customer, order.customer_id)
        return {
            "paymentId": latest.id, "provider": latest.provider, "keyId": self.gateway.public_key, "providerOrderId": latest.provider_order_id,
            "amountPaise": latest.amount_paise, "currency": latest.currency, "attempt": latest.attempt, "retryUntil": order.payment_deadline,
            "prefill": {"name": customer.full_name, "email": customer.email, "contact": order.shipping_address.get("phone")},
        }

    def find(self, payment_id: str, customer_id: str | None = None) -> tuple[Payment, Order]:
        row = self.s.execute(select(Payment, Order).join(Order, Order.id == Payment.order_id).where(Payment.id == payment_id)).first()
        if row is None or (customer_id and row[1].customer_id != customer_id):
            raise not_found("payment_not_found", "Payment not found.")
        return row[0], row[1]

    # ── outcome handling (shared by webhook, verify and reconcile) ───────────
    def _alert_staff(self, order: Order, payment: Payment, reason: str) -> None:
        NotificationService(self.s, self.uow).enqueue_email(
            "payment_alert", AppConfig.get().support_email,
            {"orderNumber": order.order_number, "paymentId": payment.id, "reason": reason, "amount": f"Rs. {payment.amount_paise / 100:,.2f}", "providerPaymentId": payment.provider_payment_id or ""},
        )

    def apply(self, payment_id: str, observed: GatewayPayment) -> str:
        """Move an attempt forward from what the provider reports. Idempotent, never backwards, never trusts amounts blindly."""
        _, order_ref = self.find(payment_id)
        order = lock_order(self.s, order_ref.id)
        payment = self.s.execute(select(Payment).where(Payment.id == payment_id).with_for_update().execution_options(populate_existing=True)).scalar_one()
        if observed.order_id != payment.provider_order_id:
            return "ignored_order_mismatch"
        payment.method = observed.method or payment.method
        status = observed.status

        if status == "captured":
            if payment.status == "paid":
                return "already_paid"
            payment.provider_payment_id = observed.id
            if observed.amount_paise != payment.amount_paise or observed.currency != payment.currency:
                payment.review_reason = "amount_mismatch"  # not marked paid: a person decides
                self._alert_staff(order, payment, "amount_mismatch")
                return "amount_mismatch"
            payment.status, payment.paid_at = "paid", utcnow()
            if order.payment_status == "paid":
                payment.review_reason = "duplicate_payment"
                self._alert_staff(order, payment, "duplicate_payment")
                return "duplicate_payment"
            if order.status == "cancelled":
                payment.review_reason = "late_capture"  # money taken after the order was cancelled or expired
                self._alert_staff(order, payment, "late_capture")
                return "late_capture"
            OrderWorkflowService(self.uow, Actor.system()).confirm_payment(order.order_number)
            return "paid"

        if payment.status == "paid":
            if status == "refunded" and payment.review_reason is None:
                payment.review_reason = "refunded_at_provider"
                self._alert_staff(order, payment, "refunded_at_provider")
                return "refunded_at_provider"
            return "ignored_after_paid"  # a late failure of another try never undoes a paid attempt
        if status == "authorized":
            if payment.status == "created":
                payment.status, payment.provider_payment_id = "pending", observed.id
            return "pending"
        if status == "failed":
            if payment.status in OPEN or payment.status == "failed":
                first_failure = payment.status != "failed" or payment.provider_payment_id != observed.id
                payment.status, payment.provider_payment_id = "failed", observed.id
                payment.failure_code, payment.failure_message = observed.error_code, observed.error_description
                if first_failure and order.status == "placed" and order.payment_status == "pending" and order.payment_deadline > utcnow():
                    self._notify_failure(order, payment)
            return "failed"
        return "ignored"

    def _notify_failure(self, order: Order, payment: Payment) -> None:
        customer = self.s.get(Customer, order.customer_id)
        NotificationService(self.s, self.uow).enqueue_email(
            "payment_failed", customer.email,
            {"name": customer.full_name, "orderNumber": order.order_number, "reason": payment.failure_message or "The payment was not completed.",
             "retryUntil": order.payment_deadline.astimezone(IST).strftime("%d %b %Y, %I:%M %p IST"), "url": f"{AppConfig.get().store_base_url.rstrip('/')}/account/orders/{order.order_number}"},
        )

    # ── customer verify ──────────────────────────────────────────────────────
    def verify(self, payment_id: str, customer_id: str, *, provider_order_id: str, provider_payment_id: str, signature: str) -> tuple[Payment, Order, str]:
        payment, order = self.find(payment_id, customer_id)
        if provider_order_id != payment.provider_order_id:
            raise ApiError(400, "payment_mismatch", "This payment does not belong to this order.")
        if not self.gateway.verify_checkout_signature(provider_order_id, provider_payment_id, signature):
            raise ApiError(400, "payment_signature_invalid", "The payment could not be verified.")
        observed = self.gateway.fetch_payment(provider_payment_id)  # the provider decides, not the browser
        if observed.order_id != payment.provider_order_id:
            raise ApiError(400, "payment_mismatch", "This payment does not belong to this order.")
        result = self.apply(payment.id, observed)
        payment, order = self.find(payment_id, customer_id)
        return payment, order, result

    # ── webhook ──────────────────────────────────────────────────────────────
    def handle_webhook(self, raw_body: bytes, signature: str, event_id: str | None) -> dict[str, str]:
        if not self.gateway.verify_webhook_signature(raw_body, signature):
            raise ApiError(401, "unauthorized", "Invalid signature.")
        if not event_id:
            raise ApiError(400, "event_id_required", "Missing event id.")
        try:
            body = json.loads(raw_body)
            event_type = str(body["event"])
            contents = body.get("payload") or {}
        except (ValueError, KeyError, TypeError):
            raise ApiError(400, "invalid_payload", "The event body is not valid.")
        entity = (contents.get("payment") or {}).get("entity") or {}
        order_entity = (contents.get("order") or {}).get("entity") or {}
        provider_order_id = entity.get("order_id") or order_entity.get("id")
        payment = self.s.execute(select(Payment).where(Payment.provider_order_id == provider_order_id)).scalar_one_or_none() if provider_order_id else None

        inserted = self.s.execute(
            text("INSERT INTO payment_events (id, provider, event_id, event_type, payment_id, payload, result) VALUES (:id, :provider, :event, :type, :payment, CAST(:payload AS jsonb), '') "
                 "ON CONFLICT (provider, event_id) DO NOTHING RETURNING id"),
            {"id": new_id("payment_event"), "provider": self.gateway.code, "event": event_id, "type": event_type, "payment": payment.id if payment else None,
             "payload": json.dumps(sanitise(event_type, entity))},
        ).scalar_one_or_none()
        if inserted is None:
            return {"status": "duplicate"}
        if payment is None:
            result = "unknown_payment"
        elif event_type in ("payment.authorized", "payment.captured", "payment.failed", "order.paid") and entity.get("id"):
            status = "captured" if event_type == "order.paid" else entity.get("status") or {"payment.authorized": "authorized", "payment.captured": "captured", "payment.failed": "failed"}[event_type]
            observed = GatewayPayment(entity["id"], entity.get("order_id") or "", int(entity.get("amount", 0)), entity.get("currency", "INR"), status, entity.get("method"),
                                      entity.get("error_code"), entity.get("error_description"))
            result = self.apply(payment.id, observed)
        elif event_type.startswith("refund."):
            result = "refund_noted"  # refunds are outside the current scope; the event is kept for the reconcile report
        else:
            result = "ignored"
        self.s.execute(text("UPDATE payment_events SET result = :r WHERE id = :id"), {"r": result, "id": inserted})
        return {"status": "ok", "result": result}

    # ── reconcile (missed webhooks) ──────────────────────────────────────────
    def reconcile(self, payment_id: str) -> str:
        payment, _ = self.find(payment_id)
        observed = sorted(self.gateway.list_order_payments(payment.provider_order_id), key=lambda p: PROGRESS.get(p.status, 0))
        if not observed:
            return "no_payment_yet"
        return self.apply(payment.id, observed[-1])

    def reconcile_open(self, limit: int = 100) -> int:
        """Ask the provider about attempts that stayed open longer than a webhook normally takes. Returns how many changed."""
        cutoff = utcnow() - timedelta(minutes=AppConfig.get().payment_reconcile_after_minutes)
        ids = list(self.s.execute(select(Payment.id).where(Payment.status.in_(OPEN), Payment.created_at < cutoff).order_by(Payment.created_at).limit(limit)).scalars())
        changed = 0
        for payment_id in ids:
            try:
                with self.s.begin_nested():
                    if self.reconcile(payment_id) in ("paid", "failed", "pending", "late_capture", "amount_mismatch", "duplicate_payment"):
                        changed += 1
            except ApiError:
                continue  # provider unavailable: try again next run
        return changed

    def cancel_by_customer(self, order_number: str, customer_id: str, reason: str = "Payment cancelled by customer") -> Order:
        return OrderWorkflowService(self.uow, Actor("customer", customer_id)).cancel_by_customer(order_number, customer_id, reason)


def run_reconcile_open() -> int:
    with UnitOfWork() as uow:
        return PaymentService(uow).reconcile_open()

