"""Dashboard KPIs and Sales Insights (FR-059, FR-065).

Days are Indian days: UTC plus a fixed 5 h 30 min (India has no daylight saving), so no database time-zone data is needed.

A sale counts when its order is a paid, not-cancelled sale order, dated by when it was paid. Replacement orders are never sales; their
units are counted separately for the replacement rate. Money is the order total (items, shipping and GST, after discounts).
"""
from __future__ import annotations

from datetime import date, timedelta
from typing import Any

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.modules.analytics.periods import bounds, previous_range
from app.modules.catalogue.queries import base_cte

SOLD = "o.kind = 'sale' AND o.payment_status = 'paid' AND o.status <> 'cancelled' AND o.paid_at >= :a AND o.paid_at < :b"
STATUSES = ("placed", "processing", "packed", "shipped", "delivered", "cancelled")
BUCKET = {"day": "day", "week": "week", "month": "month"}


def delta_percent(current: int, previous: int) -> float | None:
    return None if previous == 0 else round((current - previous) * 100 / previous, 1)


def _kpi(current: int, previous: int, link: str | None = None, **extra: Any) -> dict[str, Any]:
    return {"value": current, "previous": previous, "deltaPercent": delta_percent(current, previous), **({"link": link} if link else {}), **extra}


class AnalyticsService:
    def __init__(self, session: Session) -> None:
        self.s = session

    def _scalar(self, sql: str, a: date, b: date) -> int:
        start, end = bounds(a, b)
        return int(self.s.execute(text(sql), {"a": start, "b": end}).scalar_one() or 0)

    def overview(self, a: date, b: date) -> dict[str, Any]:
        pa, pb = previous_range(a, b)
        revenue = "SELECT COALESCE(sum(o.total_paise), 0) FROM orders o WHERE " + SOLD
        orders = "SELECT count(*) FROM orders o WHERE " + SOLD
        customers = "SELECT count(*) FROM customers WHERE created_at >= :a AND created_at < :b"
        stock = self.s.execute(text(f"{base_cte(False)} SELECT count(*) FILTER (WHERE availability_state = 'low_stock') AS low, count(*) FILTER (WHERE availability_state = 'out_of_stock') AS out_ FROM priced WHERE publication = 'on_sale'")).one()
        pending = self.s.execute(text("SELECT count(*) FROM orders WHERE kind = 'sale' AND payment_status = 'paid' AND status IN ('placed','processing','packed')")).scalar_one()
        rev, prev_rev = self._scalar(revenue, a, b), self._scalar(revenue, pa, pb)
        return {
            "period": {"from": a, "to": b}, "previous": {"from": pa, "to": pb},
            "revenue": {**_kpi(rev, prev_rev, "/admin/orders?paymentStatus=paid"), "valuePaise": rev, "previousPaise": prev_rev},
            "orders": _kpi(self._scalar(orders, a, b), self._scalar(orders, pa, pb), "/admin/orders?paymentStatus=paid"),
            "newCustomers": _kpi(self._scalar(customers, a, b), self._scalar(customers, pa, pb), "/admin/customers"),
            "lowStock": {"value": stock.low + stock.out_, "lowStockProducts": stock.low, "outOfStockProducts": stock.out_, "link": "/admin/inventory?state=low_stock"},
            "pendingOrders": {"value": pending, "link": "/admin/orders?status=placed,processing,packed&paymentStatus=paid"},
        }

    # ── series ───────────────────────────────────────────────────────────────
    def _series(self, value_sql: str, a: date, b: date, granularity: str) -> list[dict[str, Any]]:
        unit = BUCKET[granularity]
        start, end = bounds(a, b)
        rows = self.s.execute(text(
            f"SELECT date_trunc('{unit}', (o.paid_at AT TIME ZONE 'UTC') + interval '5 hours 30 minutes')::date AS bucket, {value_sql} AS v FROM orders o WHERE {SOLD} GROUP BY 1 ORDER BY 1"
        ), {"a": start, "b": end}).all()
        found = {r.bucket: int(r.v) for r in rows}
        out, cursor = [], a - timedelta(days=a.weekday()) if unit == "week" else date(a.year, a.month, 1) if unit == "month" else a
        while cursor <= b:
            out.append({"bucket": cursor, "value": found.get(cursor, 0)})
            cursor = cursor + timedelta(days=7) if unit == "week" else (date(cursor.year + (cursor.month == 12), cursor.month % 12 + 1, 1)) if unit == "month" else cursor + timedelta(days=1)
        return out

    def revenue_over_time(self, a: date, b: date, granularity: str) -> list[dict[str, Any]]:
        return [{"bucket": r["bucket"], "revenuePaise": r["value"]} for r in self._series("COALESCE(sum(o.total_paise), 0)", a, b, granularity)]

    def orders_over_time(self, a: date, b: date, granularity: str) -> list[dict[str, Any]]:
        return [{"bucket": r["bucket"], "orders": r["value"]} for r in self._series("count(*)", a, b, granularity)]

    # ── breakdowns ───────────────────────────────────────────────────────────
    def _rows(self, sql: str, a: date, b: date, **extra: Any):
        start, end = bounds(a, b)
        return self.s.execute(text(sql), {"a": start, "b": end, **extra}).all()

    def top_products(self, a: date, b: date, limit: int = 10) -> list[dict[str, Any]]:
        rows = self._rows(f"SELECT p.id, p.name, p.sku, sum(l.quantity) AS units, sum(l.line_paise) AS revenue FROM order_lines l JOIN orders o ON o.id = l.order_id JOIN products p ON p.id = l.product_id "
                          f"WHERE {SOLD} GROUP BY p.id, p.name, p.sku ORDER BY units DESC, p.name LIMIT :n", a, b, n=limit)
        return [{"productId": r.id, "sku": r.sku, "name": r.name, "units": int(r.units), "revenuePaise": int(r.revenue)} for r in rows]

    def revenue_by_category(self, a: date, b: date) -> list[dict[str, Any]]:
        rows = self._rows(f"SELECT r.id, r.name, sum(l.line_paise) AS revenue FROM order_lines l JOIN orders o ON o.id = l.order_id JOIN products p ON p.id = l.product_id "
                          f"JOIN categories c ON c.id = p.category_id JOIN categories r ON r.id = split_part(c.path, '/', 2) WHERE {SOLD} GROUP BY r.id, r.name ORDER BY revenue DESC, r.name", a, b)
        total = sum(int(r.revenue) for r in rows) or 1
        return [{"categoryId": r.id, "name": r.name, "revenuePaise": int(r.revenue), "sharePercent": round(int(r.revenue) * 100 / total, 1)} for r in rows]

    def channels(self, a: date, b: date) -> list[dict[str, Any]]:
        """Sales by where the order was placed: web, iOS app, Android app (FR-090: one admin queue, one set of figures)."""
        rows = self._rows(f"SELECT o.channel, count(*) AS orders, COALESCE(sum(o.total_paise), 0) AS revenue FROM orders o WHERE {SOLD} GROUP BY o.channel ORDER BY revenue DESC, o.channel", a, b)
        total = sum(int(r.revenue) for r in rows) or 1
        return [{"channel": r.channel, "orders": r.orders, "revenuePaise": int(r.revenue), "sharePercent": round(int(r.revenue) * 100 / total, 1)} for r in rows]

    def order_status(self, a: date, b: date) -> list[dict[str, Any]]:
        """Sale orders placed in the period by their status today (there is no "returned": after-sales is replacement only)."""
        rows = self._rows("SELECT o.status, count(*) AS n FROM orders o WHERE o.kind = 'sale' AND o.placed_at >= :a AND o.placed_at < :b GROUP BY o.status", a, b)
        counts = {r.status: int(r.n) for r in rows}
        return [{"status": s, "orders": counts.get(s, 0)} for s in STATUSES]

    def units_by_category(self, a: date, b: date) -> list[dict[str, Any]]:
        rows = self._rows(f"SELECT r.id, r.name, sum(l.quantity) AS units FROM order_lines l JOIN orders o ON o.id = l.order_id JOIN products p ON p.id = l.product_id "
                          f"JOIN categories c ON c.id = p.category_id JOIN categories r ON r.id = split_part(c.path, '/', 2) WHERE {SOLD} GROUP BY r.id, r.name ORDER BY units DESC, r.name", a, b)
        return [{"categoryId": r.id, "name": r.name, "units": int(r.units)} for r in rows]

    def units_by_brand(self, a: date, b: date) -> list[dict[str, Any]]:
        rows = self._rows(f"SELECT br.id, br.name, sum(l.quantity) AS units FROM order_lines l JOIN orders o ON o.id = l.order_id JOIN products p ON p.id = l.product_id "
                          f"JOIN brands br ON br.id = p.brand_id WHERE {SOLD} GROUP BY br.id, br.name ORDER BY units DESC, br.name", a, b)
        return [{"brandId": r.id, "name": r.name, "units": int(r.units)} for r in rows]

    def stock_vs_sold(self, a: date, b: date, limit: int = 10) -> list[dict[str, Any]]:
        rows = self._rows(f"SELECT p.id, p.name, sum(l.quantity) AS units, COALESCE(inv.on_hand - inv.reserved, 0) AS available FROM order_lines l JOIN orders o ON o.id = l.order_id "
                          f"JOIN products p ON p.id = l.product_id LEFT JOIN inventory_levels inv ON inv.product_id = p.id WHERE {SOLD} GROUP BY p.id, p.name, inv.on_hand, inv.reserved ORDER BY units DESC, p.name LIMIT :n", a, b, n=limit)
        return [{"productId": r.id, "name": r.name, "available": int(r.available), "unitsSold": int(r.units)} for r in rows]

    def replacement_rate(self, a: date, b: date, limit: int = 50) -> list[dict[str, Any]]:
        """replacement units / units sold x 100. A product with no sales is N/A (null), never 0%."""
        rows = self._rows(
            f"WITH sold AS (SELECT l.product_id, sum(l.quantity) AS units FROM order_lines l JOIN orders o ON o.id = l.order_id WHERE {SOLD} GROUP BY l.product_id), "
            "rep AS (SELECT l.product_id, sum(rr.quantity) AS units FROM replacement_requests rr JOIN order_lines l ON l.id = rr.order_line_id "
            "WHERE rr.status IN ('approved','fulfilled') AND rr.created_at >= :a AND rr.created_at < :b GROUP BY l.product_id) "
            "SELECT p.id, p.name, COALESCE(s.units, 0) AS sold, COALESCE(r.units, 0) AS rep FROM products p LEFT JOIN sold s ON s.product_id = p.id LEFT JOIN rep r ON r.product_id = p.id "
            "WHERE s.units IS NOT NULL OR r.units IS NOT NULL ORDER BY sold DESC, p.name LIMIT :n", a, b, n=limit)
        return [{"productId": r.id, "name": r.name, "replacementUnits": int(r.rep), "unitsSold": int(r.sold), "ratePercent": round(int(r.rep) * 100 / int(r.sold), 1) if int(r.sold) > 0 else None} for r in rows]

    def insights(self, a: date, b: date, granularity: str = "day", limit: int = 10) -> dict[str, Any]:
        return {
            "range": {"from": a, "to": b}, "granularity": granularity,
            "revenueOverTime": self.revenue_over_time(a, b, granularity), "ordersOverTime": self.orders_over_time(a, b, granularity),
            "topProducts": self.top_products(a, b, limit), "revenueByCategory": self.revenue_by_category(a, b), "orderStatus": self.order_status(a, b),
            "stockVsSold": self.stock_vs_sold(a, b, limit), "replacementRate": self.replacement_rate(a, b), "unitsByCategory": self.units_by_category(a, b), "unitsByBrand": self.units_by_brand(a, b),
        }
