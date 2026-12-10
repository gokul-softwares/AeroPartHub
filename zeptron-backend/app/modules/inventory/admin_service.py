"""Inventory management for staff (FR-060, FR-082): stock levels, ledger, adjustments, thresholds, incoming purchases, alerts, demand.

Stock changes only through ledger rows written in the same transaction. Creating an incoming purchase changes nothing; receiving it
adds its quantity exactly once.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Any

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.core.config import AppConfig
from app.core.errors import conflict, not_found, unprocessable
from app.core.ids import new_id
from app.core.security import AdminContext
from app.models import InventoryLevel, Product, StockLedger
from app.models_inventory import BackInStockSubscription, IncomingPurchase, StockAlert
from app.modules.audit.service import AuditService
from app.modules.catalogue.queries import base_cte
from app.modules.inventory.stock import ACTIVE, after_change, available_of, refresh_alert, utcnow

REASONS = ("stock_count_correction", "damaged", "lost", "found", "returned_to_supplier", "other")
STATES = ("in_stock", "low_stock", "out_of_stock", "pre_order")


class InventoryAdminService:
    def __init__(self, ctx: AdminContext) -> None:
        self.ctx = ctx
        self.s: Session = ctx.uow.session
        self.audit = AuditService(self.s)

    def _record(self, action: str, entity_type: str, entity_id: str, ref: str | None, **after: Any) -> None:
        self.audit.record(self.ctx, module="inventory", action=action, entity_type=entity_type, entity_id=entity_id, entity_ref=ref, after=after or None)

    def _product(self, product_id: str) -> Product:
        p = self.s.get(Product, product_id)
        if p is None:
            raise not_found("product_not_found", "Product not found.")
        return p

    def _level(self, product_id: str, lock: bool = False) -> InventoryLevel:
        stmt = select(InventoryLevel).where(InventoryLevel.product_id == product_id)
        lvl = self.s.execute(stmt.with_for_update() if lock else stmt).scalar_one_or_none()
        if lvl is None:
            lvl = InventoryLevel(product_id=product_id, on_hand=0, reserved=0, threshold=0)
            self.s.add(lvl)
            self.s.flush()
        return lvl

    # ── stock levels ─────────────────────────────────────────────────────────
    def list(self, *, q: str | None, state: str | None, category_id: str | None, brand_id: str | None, publication: str | None, limit: int, offset: int) -> tuple[list[dict], int, int]:
        where, params = ["1=1"], {"l": limit + 1, "o": offset}
        if q:
            where.append("(lower(p.name) LIKE :q ESCAPE '\\' OR lower(p.sku) LIKE :q ESCAPE '\\')")
            params["q"] = "%" + q.strip().lower().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
        if state:
            where.append("p.availability_state = :state")
            params["state"] = state
        if category_id:
            where.append("p.category_id = :cat")
            params["cat"] = category_id
        if brand_id:
            where.append("p.brand_id = :brand")
            params["brand"] = brand_id
        if publication:
            where.append("p.publication = :pub")
            params["pub"] = publication
        sql = f"""{base_cte(False)}
            SELECT p.id, p.sku, p.name, p.publication, p.brand_id, p.brand_name, p.category_id, p.category_name, p.pre_order, p.availability_state,
                   COALESCE(inv.on_hand, 0) AS on_hand, COALESCE(inv.reserved, 0) AS reserved, p.available, p.threshold,
                   COALESCE((SELECT sum(i.quantity) FROM incoming_purchases i WHERE i.product_id = p.id AND i.status = 'ordered'), 0) AS incoming
            FROM priced p LEFT JOIN inventory_levels inv ON inv.product_id = p.id WHERE {' AND '.join(where)} ORDER BY p.name, p.id LIMIT :l OFFSET :o"""
        rows = self.s.execute(text(sql), params).all()
        total = self.s.execute(text(f"{base_cte(False)} SELECT count(*) FROM priced p WHERE {' AND '.join(where)}"), {k: v for k, v in params.items() if k not in ("l", "o")}).scalar_one()
        return [self._item(r) for r in rows[:limit]], len(rows), total

    @staticmethod
    def _item(r) -> dict[str, Any]:
        return {
            "productId": r.id, "sku": r.sku, "name": r.name, "publication": r.publication, "brand": {"id": r.brand_id, "name": r.brand_name}, "category": {"id": r.category_id, "name": r.category_name},
            "onHand": r.on_hand, "reserved": r.reserved, "available": r.available, "threshold": r.threshold, "state": r.availability_state, "incoming": int(r.incoming), "preOrder": r.pre_order,
        }

    def item(self, product_id: str) -> dict[str, Any]:
        self._product(product_id)
        sql = f"""{base_cte(False)} SELECT p.id, p.sku, p.name, p.publication, p.brand_id, p.brand_name, p.category_id, p.category_name, p.pre_order, p.availability_state,
            COALESCE(inv.on_hand, 0) AS on_hand, COALESCE(inv.reserved, 0) AS reserved, p.available, p.threshold,
            COALESCE((SELECT sum(i.quantity) FROM incoming_purchases i WHERE i.product_id = p.id AND i.status = 'ordered'), 0) AS incoming
            FROM priced p LEFT JOIN inventory_levels inv ON inv.product_id = p.id WHERE p.id = :id"""
        return self._item(self.s.execute(text(sql), {"id": product_id}).one())

    def summary(self) -> dict[str, Any]:
        row = self.s.execute(text(f"""{base_cte(False)} SELECT
            count(*) FILTER (WHERE publication = 'on_sale') AS skus,
            COALESCE(sum(inv.on_hand), 0) AS on_hand,
            count(*) FILTER (WHERE publication = 'on_sale' AND availability_state = 'low_stock') AS low,
            count(*) FILTER (WHERE publication = 'on_sale' AND availability_state = 'out_of_stock') AS out_,
            count(*) FILTER (WHERE publication = 'on_sale' AND availability_state = 'pre_order') AS pre
            FROM priced p LEFT JOIN inventory_levels inv ON inv.product_id = p.id""")).one()
        incoming = self.s.execute(select(func.coalesce(func.sum(IncomingPurchase.quantity), 0)).where(IncomingPurchase.status == "ordered")).scalar_one()
        alerts = self.s.execute(select(func.count()).select_from(StockAlert).where(StockAlert.state.in_(ACTIVE))).scalar_one()
        return {"skusOnSale": row.skus, "unitsOnHand": int(row.on_hand), "lowStock": row.low, "outOfStock": row.out_, "preOrder": row.pre, "incomingUnits": int(incoming), "openAlerts": alerts}

    # ── ledger and adjustments ───────────────────────────────────────────────
    def ledger(self, product_id: str, *, type_: str | None, start: datetime | None, end: datetime | None, limit: int, offset: int) -> tuple[list[dict], int]:
        self._product(product_id)
        stmt = select(StockLedger).where(StockLedger.product_id == product_id)
        if type_:
            stmt = stmt.where(StockLedger.type == type_)
        if start:
            stmt = stmt.where(StockLedger.at >= start)
        if end:
            stmt = stmt.where(StockLedger.at < end)
        rows = self.s.execute(stmt.order_by(StockLedger.at.desc(), StockLedger.id.desc()).offset(offset).limit(limit + 1)).scalars().all()
        return [{"id": r.id, "type": r.type, "delta": r.delta, "balanceAfter": r.balance_after, "reason": r.reason, "note": r.note, "actorType": r.actor_type, "actorId": r.actor_id, "at": r.at} for r in rows[:limit]], len(rows)

    def adjust(self, product_id: str, delta: int, reason: str, note: str | None) -> dict[str, Any]:
        product = self._product(product_id)
        if delta == 0 or abs(delta) > AppConfig.get().adjustment_max_delta:
            raise unprocessable("invalid_delta", "Enter a non-zero quantity change within the allowed size.", [{"field": "delta", "code": "invalid", "message": "Non-zero"}])
        if reason == "other" and not (note or "").strip():
            raise unprocessable("note_required", "Explain the adjustment in a note.", [{"field": "note", "code": "required", "message": "Required for reason 'other'"}])
        lvl = self._level(product_id, lock=True)
        new_on_hand = lvl.on_hand + delta
        if new_on_hand < max(lvl.reserved, 0):
            raise unprocessable("would_go_negative", f"That would leave less stock than is already reserved ({lvl.reserved}).", [{"field": "delta", "code": "below_reserved", "message": f"Reserved: {lvl.reserved}"}])
        before = available_of(lvl)
        lvl.on_hand, lvl.version = new_on_hand, lvl.version + 1
        self.s.add(StockLedger(id=new_id("ledger"), product_id=product_id, type="adjustment", delta=delta, balance_after=new_on_hand, reason=reason, note=(note or "").strip() or None,
                               actor_type="staff", actor_id=self.ctx.staff.id, request_id=self.ctx.request_id))
        self.s.flush()
        after_change(self.s, product_id, before)
        self._record("stock.adjusted", "product", product_id, product.sku, delta=delta, reason=reason, onHandBefore=new_on_hand - delta, onHandAfter=new_on_hand)
        return self.item(product_id)

    def set_threshold(self, product_id: str, threshold: int) -> dict[str, Any]:
        product = self._product(product_id)
        lvl = self._level(product_id, lock=True)
        before = lvl.threshold
        lvl.threshold, lvl.version = threshold, lvl.version + 1
        self.s.flush()
        refresh_alert(self.s, product_id)
        self._record("stock.threshold_changed", "product", product_id, product.sku, before=before, after=threshold)
        return self.item(product_id)

    # ── incoming purchases ───────────────────────────────────────────────────
    def _incoming_view(self, i: IncomingPurchase) -> dict[str, Any]:
        p = self.s.get(Product, i.product_id)
        return {"id": i.id, "productId": i.product_id, "sku": p.sku, "name": p.name, "quantity": i.quantity, "expectedOn": i.expected_on, "reference": i.reference, "supplier": i.supplier, "status": i.status,
                "alertId": i.alert_id, "receivedQuantity": i.received_quantity, "receivedAt": i.received_at, "createdAt": i.created_at, "version": i.version}

    def incoming_list(self, status: str | None, limit: int, offset: int) -> tuple[list[dict], int]:
        stmt = select(IncomingPurchase)
        if status:
            stmt = stmt.where(IncomingPurchase.status == status)
        rows = self.s.execute(stmt.order_by(IncomingPurchase.expected_on, IncomingPurchase.id).offset(offset).limit(limit + 1)).scalars().all()
        return [self._incoming_view(r) for r in rows[:limit]], len(rows)

    def incoming_create(self, product_id: str, quantity: int, expected_on: date, reference: str | None, supplier: str | None) -> dict[str, Any]:
        product = self._product(product_id)
        if expected_on < date.today() - timedelta(days=1):
            raise unprocessable("invalid_date", "The expected arrival date cannot be in the past.", [{"field": "expectedOn", "code": "past", "message": "In the past"}])
        inc = IncomingPurchase(id=new_id("incoming"), product_id=product_id, quantity=quantity, expected_on=expected_on, reference=reference, supplier=supplier, created_by=self.ctx.staff.id)
        alert = self.s.execute(select(StockAlert).where(StockAlert.product_id == product_id, StockAlert.state == "action_needed").with_for_update()).scalar_one_or_none()
        if alert is not None:  # stock is on order for the product that raised the alert
            inc.alert_id, alert.state, alert.incoming_id = alert.id, "ordered", inc.id
        self.s.add(inc)
        self.s.flush()
        self._record("incoming.created", "incoming", inc.id, product.sku, quantity=quantity, expectedOn=expected_on.isoformat())
        return self._incoming_view(inc)

    def _incoming(self, incoming_id: str) -> IncomingPurchase:
        inc = self.s.execute(select(IncomingPurchase).where(IncomingPurchase.id == incoming_id).with_for_update()).scalar_one_or_none()
        if inc is None:
            raise not_found("incoming_not_found", "Incoming purchase not found.")
        return inc

    def incoming_update(self, incoming_id: str, changes: dict[str, Any]) -> dict[str, Any]:
        inc = self._incoming(incoming_id)
        if inc.status != "ordered":
            raise conflict("incoming_closed", f"This purchase is already {inc.status}.")
        for key in ("quantity", "expected_on", "reference", "supplier"):
            if key in changes:
                setattr(inc, key, changes[key])
        inc.version += 1
        self.s.flush()
        self._record("incoming.updated", "incoming", inc.id, self.s.get(Product, inc.product_id).sku, **{k: str(v) for k, v in changes.items()})
        return self._incoming_view(inc)

    def incoming_receive(self, incoming_id: str, quantity_received: int | None) -> tuple[dict[str, Any], bool]:
        """Adds the stock once. Receiving the same purchase again returns it unchanged."""
        inc = self._incoming(incoming_id)
        if inc.status == "received":
            return self._incoming_view(inc), False
        if inc.status == "cancelled":
            raise conflict("incoming_closed", "This purchase was cancelled.")
        qty = quantity_received if quantity_received is not None else inc.quantity
        if qty < 1 or qty > AppConfig.get().adjustment_max_delta:
            raise unprocessable("invalid_quantity", "Enter the quantity that arrived.", [{"field": "quantityReceived", "code": "invalid", "message": "At least 1"}])
        product = self._product(inc.product_id)
        lvl = self._level(inc.product_id, lock=True)
        before = available_of(lvl)
        lvl.on_hand, lvl.version = lvl.on_hand + qty, lvl.version + 1
        self.s.add(StockLedger(id=new_id("ledger"), product_id=inc.product_id, type="receipt", delta=qty, balance_after=lvl.on_hand, reason="incoming_purchase", note=inc.reference,
                               actor_type="staff", actor_id=self.ctx.staff.id, request_id=self.ctx.request_id))
        inc.status, inc.received_quantity, inc.received_at, inc.version = "received", qty, utcnow(), inc.version + 1
        if inc.alert_id:  # the linked alert is done; if stock is still low a new one opens right away
            alert = self.s.get(StockAlert, inc.alert_id)
            if alert is not None and alert.state in ACTIVE:
                alert.state, alert.resolved_at = "fulfilled", utcnow()
        self.s.flush()
        after_change(self.s, inc.product_id, before)
        self._record("incoming.received", "incoming", inc.id, product.sku, quantity=qty, onHandAfter=lvl.on_hand)
        return self._incoming_view(inc), True

    def incoming_cancel(self, incoming_id: str) -> dict[str, Any]:
        inc = self._incoming(incoming_id)
        if inc.status == "cancelled":
            return self._incoming_view(inc)
        if inc.status == "received":
            raise conflict("incoming_closed", "This purchase was already received.")
        inc.status, inc.version = "cancelled", inc.version + 1
        if inc.alert_id:
            alert = self.s.get(StockAlert, inc.alert_id)
            if alert is not None and alert.state == "ordered":
                alert.state, alert.incoming_id = "action_needed", None
        self.s.flush()
        self._record("incoming.cancelled", "incoming", inc.id, self.s.get(Product, inc.product_id).sku)
        return self._incoming_view(inc)

    # ── alerts and demand ────────────────────────────────────────────────────
    def alerts(self, state: str | None, limit: int, offset: int) -> tuple[list[dict], int]:
        stmt = select(StockAlert, Product).join(Product, Product.id == StockAlert.product_id)
        if state:
            stmt = stmt.where(StockAlert.state == state)
        rows = self.s.execute(stmt.order_by(StockAlert.opened_at.desc(), StockAlert.id.desc()).offset(offset).limit(limit + 1)).all()
        out = []
        for a, p in rows[:limit]:
            lvl = self.s.get(InventoryLevel, p.id)
            out.append({"id": a.id, "state": a.state, "productId": p.id, "sku": p.sku, "name": p.name, "availableAtOpen": a.available_at_open, "thresholdAtOpen": a.threshold_at_open,
                        "available": available_of(lvl), "threshold": lvl.threshold if lvl else 0, "incomingId": a.incoming_id, "openedAt": a.opened_at, "resolvedAt": a.resolved_at})
        return out, len(rows)

    def demand(self, limit: int, offset: int) -> tuple[list[dict], int]:
        """Per product on sale: units sold in 30 days, wishlist and "notify me" counts, pre-order units, and a suggested reorder:
        max(0, sold in 30 days + pre-order units + threshold - available - already on order)."""
        sql = f"""{base_cte(False)}
        SELECT p.id, p.sku, p.name, p.available, p.threshold, p.pre_order,
          COALESCE((SELECT sum(l.quantity) FROM order_lines l JOIN orders o ON o.id = l.order_id WHERE l.product_id = p.id AND o.kind = 'sale' AND o.payment_status = 'paid'
                    AND o.status <> 'cancelled' AND o.paid_at >= now() - interval '30 days'), 0) AS sold_30d,
          COALESCE((SELECT sum(l.quantity) FROM order_lines l JOIN orders o ON o.id = l.order_id WHERE l.product_id = p.id AND l.pre_order AND o.kind = 'sale'
                    AND o.payment_status = 'paid' AND o.status IN ('placed','processing')), 0) AS preorder_units,
          (SELECT count(*) FROM wishlist_items w WHERE w.product_id = p.id) AS wishlist,
          (SELECT count(*) FROM back_in_stock_subscriptions b WHERE b.product_id = p.id AND b.notified_at IS NULL) AS waiting,
          COALESCE((SELECT sum(i.quantity) FROM incoming_purchases i WHERE i.product_id = p.id AND i.status = 'ordered'), 0) AS incoming
        FROM priced p WHERE p.publication = 'on_sale' ORDER BY sold_30d DESC, p.name, p.id LIMIT :l OFFSET :o"""
        rows = self.s.execute(text(sql), {"l": limit + 1, "o": offset}).all()
        out = []
        for r in rows[:limit]:
            preorder = int(r.preorder_units) if r.pre_order and r.incoming > 0 else 0  # pre-order demand counts only with stock on order
            suggested = max(0, int(r.sold_30d) + preorder + r.threshold - r.available - int(r.incoming))
            out.append({"productId": r.id, "sku": r.sku, "name": r.name, "available": r.available, "threshold": r.threshold, "unitsSold30d": int(r.sold_30d), "wishlistCount": r.wishlist,
                        "notifyMeCount": r.waiting, "preOrderUnits": preorder, "incomingUnits": int(r.incoming), "suggestedReorder": suggested})
        return out, len(rows)


def subscribe_back_in_stock(session: Session, product_key: str, email: str) -> dict[str, Any]:
    """Public "Notify me when available": no account needed. Repeating it for the same address changes nothing."""
    from app.modules.catalogue import queries as catalogue_queries

    row = catalogue_queries.fetch_row(session, product_key, public=True)
    if row is None:
        raise not_found("product_not_found", "Product not found.")
    if row["availability_state"] != "out_of_stock":
        raise conflict("product_available", "This product is available now, so there is nothing to wait for.")
    existing = session.execute(select(BackInStockSubscription.id).where(BackInStockSubscription.product_id == row["id"], BackInStockSubscription.email == email, BackInStockSubscription.notified_at.is_(None))).first()
    if existing is None:
        session.add(BackInStockSubscription(id=new_id("subscription"), product_id=row["id"], email=email))
        session.flush()
    return {"productId": row["id"], "email": email, "subscribed": True}

