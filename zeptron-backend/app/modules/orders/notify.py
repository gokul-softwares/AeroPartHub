"""Customer emails for order and replacement milestones (FR-044). Queued in the same transaction, sent after commit."""
from __future__ import annotations

from app.core.config import AppConfig
from app.core.database import UnitOfWork
from app.models_auth import Customer
from app.models_commerce import Order
from app.models_orders import ReplacementRequest, Shipment
from app.modules.mobile.deeplinks import app_order_path, deep_link
from app.modules.notifications.service import NotificationService

PUSH = {
    "order_confirmed": ("Order confirmed", "Your order {n} is confirmed."),
    "order_shipped": ("Your order is on its way", "Order {n} has been shipped."),
    "order_out_for_delivery": ("Out for delivery", "Order {n} is out for delivery today."),
    "order_delivered": ("Delivered", "Order {n} has been delivered."),
    "order_cancelled": ("Order cancelled", "Order {n} was cancelled."),
}


def _url(order: Order) -> str:
    return f"{AppConfig.get().store_base_url.rstrip('/')}/account/orders/{order.order_number}"


def order_email(uow: UnitOfWork, template: str, order: Order, shipment: Shipment | None = None, **extra) -> None:
    customer = uow.session.get(Customer, order.customer_id)
    params = {"name": customer.full_name, "orderNumber": order.order_number, "total": f"Rs. {order.total_paise / 100:,.2f}", "url": _url(order), **extra}
    if shipment is not None:
        params.update(carrier=shipment.carrier, awb=shipment.awb, trackingUrl=shipment.tracking_url or "")
    if template == "order_confirmed":
        from sqlalchemy import select

        from app.models_commerce import OrderLine
        from app.modules.shipping.carriers import ShippingSettingsService, delivery_window

        eta = ShippingSettingsService(uow.session).get()["etaDays"]
        window = delivery_window(eta["min"], eta["max"])
        params["items"] = [{"name": n, "quantity": q} for n, q in uow.session.execute(select(OrderLine.name, OrderLine.quantity).where(OrderLine.order_id == order.id).order_by(OrderLine.id)).all()]
        params["delivery"] = f"{window['from'].strftime('%d %b %Y')} to {window['to'].strftime('%d %b %Y')}"
    notify = NotificationService(uow.session, uow)
    notify.enqueue_email(template, customer.email, params)
    if template in PUSH and notify.has_device("customer", customer.id):  # FR-089: the same news on the customer's phone, opening the order
        title, body = PUSH[template]
        notify.enqueue_push("customer", customer.id, title, body.format(n=order.order_number), _url(order), deep_link=deep_link(app_order_path(order.order_number)))


def replacement_email(uow: UnitOfWork, request: ReplacementRequest, message: str) -> None:
    customer = uow.session.get(Customer, request.customer_id)
    NotificationService(uow.session, uow).enqueue_email(
        "replacement_update", customer.email,
        {"name": customer.full_name, "reference": request.reference, "status": request.status.replace("_", " "), "message": message},
    )
