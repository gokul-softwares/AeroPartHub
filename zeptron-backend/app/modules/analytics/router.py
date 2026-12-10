"""Dashboard KPIs, Sales Insights, GST period reports and their CSV/PDF exports (FR-059, FR-065, FR-066, FR-091). Every export is audited."""
from __future__ import annotations

from datetime import date
from typing import Any, Literal

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response

from app.core.errors import unprocessable
from app.core.security import AdminContext, require_permission
from app.modules.analytics import exports
from app.modules.analytics.gst import GstReportService, resolve_period
from app.modules.analytics.periods import parse_range
from app.modules.analytics.service import AnalyticsService
from app.modules.audit.service import AuditService
from app.modules.orders.router import json_response

router = APIRouter(prefix="/admin")
Granularity = Literal["day", "week", "month"]
CHARTS: dict[str, tuple[str, list[tuple[str, str]]]] = {
    "revenue_over_time": ("revenueOverTime", [("bucket", "Date"), ("revenuePaise", "Revenue (paise)")]),
    "orders_over_time": ("ordersOverTime", [("bucket", "Date"), ("orders", "Orders")]),
    "top_products": ("topProducts", [("productId", "Product ID"), ("sku", "SKU"), ("name", "Product"), ("units", "Units sold"), ("revenuePaise", "Revenue (paise)")]),
    "revenue_by_category": ("revenueByCategory", [("categoryId", "Category ID"), ("name", "Category"), ("revenuePaise", "Revenue (paise)"), ("sharePercent", "Share %")]),
    "order_status": ("orderStatus", [("status", "Status"), ("orders", "Orders")]),
    "stock_vs_sold": ("stockVsSold", [("productId", "Product ID"), ("name", "Product"), ("unitsSold", "Units sold"), ("available", "Available now")]),
    "replacement_rate": ("replacementRate", [("productId", "Product ID"), ("name", "Product"), ("unitsSold", "Units sold"), ("replacementUnits", "Replacement units"), ("ratePercent", "Replacement rate %")]),
    "units_by_category": ("unitsByCategory", [("categoryId", "Category ID"), ("name", "Category"), ("units", "Units")]),
    "units_by_brand": ("unitsByBrand", [("brandId", "Brand ID"), ("name", "Brand"), ("units", "Units")]),
}
INVOICE_COLUMNS = [("invoiceNumber", "Invoice"), ("date", "Date"), ("orderNumber", "Order"), ("orderStatus", "Order status"), ("customer", "Customer"), ("gstin", "Buyer GSTIN"), ("placeOfSupply", "Place of supply"),
                   ("supply", "Supply"), ("taxablePaise", "Taxable (paise)"), ("cgstPaise", "CGST (paise)"), ("sgstPaise", "SGST (paise)"), ("igstPaise", "IGST (paise)"), ("totalPaise", "Total (paise)")]
HSN_COLUMNS = [("hsn", "HSN"), ("ratePercent", "GST rate %"), ("quantity", "Quantity"), ("taxablePaise", "Taxable (paise)"), ("cgstPaise", "CGST (paise)"), ("sgstPaise", "SGST (paise)"), ("igstPaise", "IGST (paise)"), ("totalPaise", "Total (paise)")]


def _range(period: str | None, start: date | None, end: date | None) -> tuple[date, date]:
    return parse_range(period, start, end)


def _audit(ctx: AdminContext, ref: str, **after: Any) -> None:
    AuditService(ctx.uow.session).record(ctx, module="analytics", action="report.exported", entity_type="report", entity_id=None, entity_ref=ref, after=after)


def _file(body: bytes | str, media: str, name: str) -> Response:
    return Response(body, media_type=media, headers={"Content-Disposition": f'attachment; filename="{name}"', "Cache-Control": "no-store"})


@router.get("/analytics/overview", tags=["Admin Analytics"], summary="KPI tiles: revenue, orders, new customers, low stock, pending orders, each against the previous period")
def overview(period: str | None = None, start: date | None = Query(default=None, alias="from"), end: date | None = Query(default=None, alias="to"), ctx: AdminContext = Depends(require_permission("dashboard.read"))):
    a, b = parse_range(period, start, end, default="today")
    return json_response(AnalyticsService(ctx.uow.session).overview(a, b))


@router.get("/analytics/channels", tags=["Admin Analytics"], summary="Orders and revenue by channel: web, iOS app, Android app")
def channels(period: str | None = None, start: date | None = Query(default=None, alias="from"), end: date | None = Query(default=None, alias="to"), ctx: AdminContext = Depends(require_permission("sales_insights.read"))):
    a, b = parse_range(period, start, end)
    return json_response({"period": {"from": a, "to": b}, "data": AnalyticsService(ctx.uow.session).channels(a, b)})


@router.get("/analytics/sales-insights", tags=["Admin Analytics"], summary="Revenue and orders over time, top products, revenue by category, order status, stock vs sold, replacement rate, units by category and brand")
def sales_insights(
    period: str | None = None, start: date | None = Query(default=None, alias="from"), end: date | None = Query(default=None, alias="to"), granularity: Granularity = "day",
    limit: int = Query(default=10, ge=1, le=50), ctx: AdminContext = Depends(require_permission("sales_insights.read")),
):
    a, b = _range(period, start, end)
    return json_response(AnalyticsService(ctx.uow.session).insights(a, b, granularity, limit))


@router.get("/analytics/sales-insights/export", tags=["Admin Analytics"], summary="CSV of one chart's data, or a PDF of all charts, for the same filters")
def export_insights(
    chart: str = "all", format: Literal["csv", "pdf"] = "csv", period: str | None = None, start: date | None = Query(default=None, alias="from"), end: date | None = Query(default=None, alias="to"),
    granularity: Granularity = "day", limit: int = Query(default=10, ge=1, le=50), ctx: AdminContext = Depends(require_permission("sales_insights.read")),
):
    if chart != "all" and chart not in CHARTS:
        raise unprocessable("invalid_chart", f"chart must be all or one of {', '.join(CHARTS)}.")
    if format == "csv" and chart == "all":
        raise unprocessable("chart_required", "Choose one chart for a CSV export, or export a PDF of all of them.")
    a, b = _range(period, start, end)
    data = AnalyticsService(ctx.uow.session).insights(a, b, granularity, limit)
    _audit(ctx, f"sales_insights.{chart}", format=format, start=a.isoformat(), end=b.isoformat(), granularity=granularity)
    if format == "pdf":
        return _file(exports.insights_pdf(data, f"granularity {granularity}, top {limit}"), "application/pdf", f"sales-insights-{a}-{b}.pdf")
    key, columns = CHARTS[chart]
    rows = [{**r, "ratePercent": "N/A" if r.get("ratePercent", 0) is None else r.get("ratePercent")} if chart == "replacement_rate" else r for r in data[key]]
    return _file(exports.to_csv(columns, rows), "text/csv", f"{chart}-{a}-{b}.csv")


def _gst(ctx: AdminContext, kind: str, on: date | None, start: date | None, end: date | None, customer_type: str, hsn: str | None, rate: float | None) -> dict[str, Any]:
    k, a, b = resolve_period(kind, on, start, end)
    return GstReportService(ctx.uow.session).report(k, a, b, customer_type, hsn, rate)


@router.get("/gst-reports", tags=["Admin Analytics"], summary="GST summary for a month, quarter, financial year or custom range: CGST/SGST/IGST, by invoice, by HSN, B2B vs B2C")
def gst_report(
    period_type: Literal["month", "quarter", "fy", "custom"] = Query(default="month", alias="periodType"), on: date | None = None, start: date | None = Query(default=None, alias="from"),
    end: date | None = Query(default=None, alias="to"), customer_type: Literal["all", "b2c", "b2b"] = Query(default="all", alias="customerType"), hsn: str | None = Query(default=None, max_length=20),
    rate_percent: float | None = Query(default=None, alias="ratePercent", ge=0, le=100), ctx: AdminContext = Depends(require_permission("gst_reports.read")),
):
    return json_response(_gst(ctx, period_type, on, start, end, customer_type, hsn, rate_percent))


@router.get("/gst-reports/export", tags=["Admin Analytics"], summary="CSV (invoices or hsn view) or PDF of the same report, with the same filters")
def gst_export(
    format: Literal["csv", "pdf"] = "csv", view: Literal["invoices", "hsn"] = "invoices", period_type: Literal["month", "quarter", "fy", "custom"] = Query(default="month", alias="periodType"),
    on: date | None = None, start: date | None = Query(default=None, alias="from"), end: date | None = Query(default=None, alias="to"),
    customer_type: Literal["all", "b2c", "b2b"] = Query(default="all", alias="customerType"), hsn: str | None = Query(default=None, max_length=20),
    rate_percent: float | None = Query(default=None, alias="ratePercent", ge=0, le=100), ctx: AdminContext = Depends(require_permission("gst_reports.read")),
):
    report = _gst(ctx, period_type, on, start, end, customer_type, hsn, rate_percent)
    p = report["period"]
    _audit(ctx, f"gst.{view}", format=format, periodType=p["type"], start=p["from"].isoformat(), end=p["to"].isoformat(), customerType=customer_type, hsn=hsn, ratePercent=rate_percent)
    name = f"gst-{p['from']}-{p['to']}"
    if format == "pdf":
        return _file(exports.gst_pdf(report), "application/pdf", f"{name}.pdf")
    if view == "hsn":
        return _file(exports.to_csv(HSN_COLUMNS, report["byHsn"]), "text/csv", f"{name}-hsn.csv")
    return _file(exports.to_csv(INVOICE_COLUMNS, report["byInvoice"]), "text/csv", f"{name}-invoices.csv")
