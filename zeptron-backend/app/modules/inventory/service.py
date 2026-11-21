"""Stock reservation for checkout. `available = on_hand - reserved`; stock rows are locked in a fixed order so concurrent
checkouts cannot oversell and cannot deadlock. (Ledger adjustments, receipts and alerts arrive with the inventory module.)"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.errors import conflict
from app.core.ids import new_id
from app.models import InventoryLevel
from app.models_commerce import StockReservation


class InventoryReservationService:
    def __init__(self, session: Session) -> None:
        self.s = session

    def reserve(self, order_id: str, wants: dict[str, int], hold_minutes: int) -> list[StockReservation]:
        """wants: product_id -> quantity (pre-order lines are not passed). Raises 409 stock_unavailable listing every short line."""
        if not wants:
            return []
        rows = {
            r.product_id: r
            for r in self.s.execute(select(InventoryLevel).where(InventoryLevel.product_id.in_(wants)).order_by(InventoryLevel.product_id).with_for_update()).scalars()
        }
        short = []
        for pid, qty in wants.items():
            lvl = rows.get(pid)
            avail = (lvl.on_hand - lvl.reserved) if lvl else 0
            if avail < qty:
                short.append({"field": pid, "code": "stock_unavailable", "message": f"Only {max(avail, 0)} left in stock", "available": max(avail, 0), "requested": qty})
        if short:
            raise conflict("stock_unavailable", "Some items no longer have enough stock.", short)
        expires = datetime.now(timezone.utc) + timedelta(minutes=hold_minutes)
        out = []
        for pid in sorted(wants):
            rows[pid].reserved += wants[pid]
            rows[pid].version += 1
            res = StockReservation(id=new_id("reservation"), order_id=order_id, product_id=pid, quantity=wants[pid], state="held", expires_at=expires)
            self.s.add(res)
            out.append(res)
        self.s.flush()
        return out

    def release_order(self, order_id: str) -> int:
        """Give back every held reservation of an order (cancel / payment timeout). Idempotent."""
        held = list(self.s.execute(select(StockReservation).where(StockReservation.order_id == order_id, StockReservation.state == "held").order_by(StockReservation.product_id).with_for_update()).scalars())
        for res in held:
            lvl = self.s.execute(select(InventoryLevel).where(InventoryLevel.product_id == res.product_id).with_for_update()).scalar_one()
            lvl.reserved = max(lvl.reserved - res.quantity, 0)
            lvl.version += 1
            res.state = "released"
        self.s.flush()
        return len(held)
