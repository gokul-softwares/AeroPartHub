"""B2B section for the Owner/Admin (FR-075): business buyers, their orders and the bulk-quote pipeline. Tags come from GST use (FR-028), never from registration."""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import AppConfig
from app.modules.analytics.periods import bounds, previous_range
from app.modules.analytics.service import SOLD, delta_percent


def quote_stats(s: Session) -> dict[str, Any]:
    sla = timedelta(hours=AppConfig.get().quote_sla_hours)
    cutoff = datetime.now(timezone.utc) - sla
    row = s.execute(
        text("SELECT count(*) FILTER (WHERE status = 'new') AS new_, count(*) FILTER (WHERE status = 'quoted') AS quoted, count(*) FILTER (WHERE status = 'closed') AS closed, "
             "count(*) FILTER (WHERE status = 'new' AND created_at < :cutoff) AS overdue FROM quote_requests"), {"cutoff": cutoff},
    ).one()
    avg = s.execute(text("SELECT avg(extract(epoch FROM (r.responded_at - q.created_at)) / 3600.0) FROM quote_responses r JOIN quote_requests q ON q.id = r.quote_id")).scalar()
    return {"new": row.new_, "quoted": row.quoted, "closed": row.closed, "overdue": row.overdue, "slaHours": AppConfig.get().quote_sla_hours, "averageResponseHours": round(float(avg), 1) if avg is not None else None}


def overview(s: Session, a: date, b: date, top: int = 5) -> dict[str, Any]:
    pa, pb = previous_range(a, b)

    def sold(extra: str, x: date, y: date, what: str) -> int:
        start, end = bounds(x, y)
        return int(s.execute(text(f"SELECT {what} FROM orders o WHERE {SOLD} {extra}"), {"a": start, "b": end}).scalar_one() or 0)

    b2b_rev, b2b_prev = sold("AND o.is_b2b", a, b, "COALESCE(sum(o.total_paise), 0)"), sold("AND o.is_b2b", pa, pb, "COALESCE(sum(o.total_paise), 0)")
    b2b_orders, b2b_orders_prev = sold("AND o.is_b2b", a, b, "count(*)"), sold("AND o.is_b2b", pa, pb, "count(*)")
    all_rev, all_orders = sold("", a, b, "COALESCE(sum(o.total_paise), 0)"), sold("", a, b, "count(*)")
    start, end = bounds(a, b)
    buyers = s.execute(text("SELECT count(*) AS total FROM customers WHERE account_type = 'b2b'")).scalar_one()
    top_rows = s.execute(
        text("SELECT c.id, c.full_name, c.email, count(*) AS orders, sum(o.total_paise) AS spend, max(o.gstin) AS gstin FROM orders o JOIN customers c ON c.id = o.customer_id "
             f"WHERE {SOLD} AND o.is_b2b GROUP BY c.id, c.full_name, c.email ORDER BY spend DESC, c.id LIMIT :n"), {"a": start, "b": end, "n": top},
    ).all()
    quotes_in_period = s.execute(text("SELECT count(*) FROM quote_requests WHERE created_at >= :a AND created_at < :b"), {"a": start, "b": end}).scalar_one()
    waiting = s.execute(text("SELECT reference, company, contact_name, product_name, quantity, created_at FROM quote_requests WHERE status = 'new' ORDER BY created_at, id LIMIT :n"), {"n": top}).all()
    cutoff = datetime.now(timezone.utc) - timedelta(hours=AppConfig.get().quote_sla_hours)
    return {
        "period": {"from": a, "to": b}, "previous": {"from": pa, "to": pb},
        "businessBuyers": {"total": buyers, "buyingInPeriod": s.execute(text(f"SELECT count(DISTINCT o.customer_id) FROM orders o WHERE {SOLD} AND o.is_b2b"), {"a": start, "b": end}).scalar_one(), "link": "/admin/customers?type=b2b"},
        "b2bRevenue": {"valuePaise": b2b_rev, "previousPaise": b2b_prev, "changePercent": delta_percent(b2b_rev, b2b_prev), "sharePercent": round(b2b_rev * 100 / all_rev, 1) if all_rev else None, "link": "/admin/orders?b2b=true&paymentStatus=paid"},
        "b2bOrders": {"value": b2b_orders, "previous": b2b_orders_prev, "changePercent": delta_percent(b2b_orders, b2b_orders_prev), "sharePercent": round(b2b_orders * 100 / all_orders, 1) if all_orders else None},
        "quotes": {**quote_stats(s), "requestedInPeriod": quotes_in_period, "link": "/admin/quotes"},
        "topBuyers": [{"customerId": r.id, "name": r.full_name, "email": r.email, "gstin": r.gstin, "orders": r.orders, "spendPaise": int(r.spend)} for r in top_rows],
        "quotesWaiting": [{"reference": r.reference, "company": r.company, "contactName": r.contact_name, "productName": r.product_name, "quantity": r.quantity, "requestedAt": r.created_at, "overdue": r.created_at < cutoff} for r in waiting],
    }
