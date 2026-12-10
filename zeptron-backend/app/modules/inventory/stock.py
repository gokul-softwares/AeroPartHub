"""Stock rules shared by checkout, orders and the inventory screens (FR-060).

`available = on_hand - reserved`. out of stock: available <= 0; low stock: available <= the product's threshold. When a product
becomes low an alert opens once and Owner/Admin and Inventory Managers are emailed; when stock recovers the alert closes. People
waiting on "notify me" get one email when a sold-out product is available again.
"""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import AppConfig
from app.core.ids import new_id
from app.models import InventoryLevel, Product
from app.models_auth import Customer, StaffMember, StaffRole
from app.models_inventory import BackInStockSubscription, StockAlert
from app.modules.mobile.deeplinks import deep_link
from app.modules.notifications.service import NotificationService

ALERT_ROLES = ("owner_admin", "inventory_manager")
ACTIVE = ("action_needed", "ordered")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def stock_state(available: int, threshold: int) -> str:
    return "out_of_stock" if available <= 0 else "low_stock" if available <= threshold else "in_stock"


def available_of(lvl: InventoryLevel | None) -> int:
    return (lvl.on_hand - lvl.reserved) if lvl else 0


def alert_recipients(session: Session) -> list[tuple[str, str, str]]:
    rows = session.execute(
        select(StaffMember.id, StaffMember.email, StaffMember.full_name).join(StaffRole, StaffRole.staff_id == StaffMember.id).where(StaffMember.state == "active", StaffRole.role.in_(ALERT_ROLES)).distinct().order_by(StaffMember.email)
    ).all()
    return [(r.id, r.email, r.full_name) for r in rows]


def refresh_alert(session: Session, product_id: str) -> None:
    """Open an alert when a product on sale is low, close it when it is not. Safe to call after any stock change."""
    product = session.get(Product, product_id)
    lvl = session.get(InventoryLevel, product_id)
    if product is None or lvl is None:
        return
    available = available_of(lvl)
    low = product.publication == "on_sale" and not product.pre_order and available <= lvl.threshold
    active = session.execute(select(StockAlert).where(StockAlert.product_id == product_id, StockAlert.state.in_(ACTIVE)).with_for_update()).scalar_one_or_none()
    if active is not None and not low:
        active.state, active.resolved_at = "fulfilled", utcnow()
        session.flush()
        return
    if active is None and low:
        try:
            with session.begin_nested():
                alert = StockAlert(id=new_id("stock_alert"), product_id=product_id, state="action_needed", available_at_open=available, threshold_at_open=lvl.threshold)
                session.add(alert)
                session.flush()
        except IntegrityError:
            return  # a concurrent change opened it first
        notifications = NotificationService(session)
        for staff_id, email, name in alert_recipients(session):
            notifications.enqueue_email("low_stock_alert", email, {"name": name, "product": product.name, "sku": product.sku, "available": available, "threshold": lvl.threshold})
            notifications.enqueue_push("staff", staff_id, f"Low stock: {product.name}", f"{available} available (threshold {lvl.threshold})", f"/admin/inventory?state=low_stock")


def notify_back_in_stock(session: Session, product_id: str) -> int:
    """One email per waiting address, then they are marked notified. Returns how many were sent."""
    product = session.get(Product, product_id)
    if product is None or product.publication != "on_sale":
        return 0
    subs = session.execute(select(BackInStockSubscription).where(BackInStockSubscription.product_id == product_id, BackInStockSubscription.notified_at.is_(None)).with_for_update(skip_locked=True)).scalars().all()
    notifications = NotificationService(session)
    for sub in subs:
        notifications.enqueue_email("back_in_stock", sub.email, {"product": product.name, "url": f"{AppConfig.get().store_base_url.rstrip('/')}/products/{product.slug}"})
        customer = session.execute(select(Customer).where(func.lower(Customer.email) == sub.email.lower(), Customer.status == "active")).scalar_one_or_none()
        if customer and notifications.has_device("customer", customer.id):  # a signed-in app user also gets it on their phone
            notifications.enqueue_push("customer", customer.id, "Back in stock", f"{product.name} is available again.", f"{AppConfig.get().store_base_url.rstrip('/')}/products/{product.slug}", deep_link=deep_link(f"products/{product.slug}"))
        sub.notified_at = utcnow()
    session.flush()
    return len(subs)


def after_change(session: Session, product_id: str, before_available: int) -> None:
    """Call after on_hand or reserved moved. `before_available` is the value before the change."""
    lvl = session.get(InventoryLevel, product_id)
    now = available_of(lvl)
    refresh_alert(session, product_id)
    if before_available <= 0 < now:
        notify_back_in_stock(session, product_id)
