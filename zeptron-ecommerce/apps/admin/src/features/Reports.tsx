"use client";

import { Download } from "lucide-react";
import { useOrders, useProducts } from "@zeptron/data";
import { formatMoney, formatMoneyWithPaise, gstReport, salesInsights } from "@zeptron/utils";
import { useToast } from "@/lib/useToast";
import { Heading, LoadingBlock, PageButton } from "@/components/ui";

const Kpi = ({ label, value, hint }: { label: string; value: string; hint: string }) => (
  <div className="za-card za-kpi"><div className="za-kpi-top"><span>{label}</span></div><strong>{value}</strong><small>{hint}</small></div>
);

function download(fileName: string, rows: string[][]) {
  const csv = rows.map((r) => r.map((c) => `"${c.replaceAll('"', '""')}"`).join(",")).join("\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(link.href);
}

export function SalesInsights() {
  const { data: orders = [], isLoading } = useOrders();
  const { data: products = [] } = useProducts();
  if (isLoading) return <LoadingBlock />;
  const s = salesInsights(orders, products);
  const maxCat = Math.max(1, ...s.byCategory.map((c) => c.value));
  return (
    <>
      <Heading title="Sales insights" subtitle="Revenue, order mix and best sellers from recorded orders." />
      <div className="za-kpi-grid">
        <Kpi label="Revenue" value={formatMoney(s.revenue)} hint="Excluding cancelled orders" />
        <Kpi label="Orders" value={String(s.orders)} hint="Excluding cancelled orders" />
        <Kpi label="Average order value" value={formatMoney(s.averageOrder)} hint="Revenue ÷ orders" />
      </div>
      <div className="za-report-grid" style={{ marginTop: 14 }}>
        <section className="za-card"><div className="za-card-head"><h2>Order status</h2></div><div className="za-card-body">
          {s.byStatus.map((r) => <div className="za-bar-row" key={r.label}><span>{r.label}</span><span className="za-bar-track"><span className="za-bar-fill" style={{ width: `${(r.value / Math.max(1, orders.length)) * 100}%`, display: "block" }} /></span><strong>{r.value}</strong></div>)}
        </div></section>
        <section className="za-card"><div className="za-card-head"><h2>Revenue by category</h2></div><div className="za-card-body">
          {s.byCategory.length ? s.byCategory.map((r) => <div className="za-bar-row" key={r.label}><span>{r.label}</span><span className="za-bar-track"><span className="za-bar-fill" style={{ width: `${(r.value / maxCat) * 100}%`, display: "block" }} /></span><strong>{formatMoney(r.value)}</strong></div>) : <small className="za-subtle">No sales yet.</small>}
        </div></section>
      </div>
      <section className="za-card" style={{ marginTop: 14 }}>
        <div className="za-card-head"><h2>Top products</h2><small>By revenue</small></div>
        <div className="za-table-wrap"><table>
          <thead><tr><th>Product</th><th>Units</th><th>Revenue</th></tr></thead>
          <tbody>{s.topProducts.map((p) => <tr key={p.name}><td><strong>{p.name}</strong></td><td>{p.units}</td><td>{formatMoney(p.revenue)}</td></tr>)}</tbody>
        </table></div>
      </section>
    </>
  );
}

export function GstReports() {
  const { data: orders = [], isLoading } = useOrders();
  const { toast, show } = useToast();
  if (isLoading) return <LoadingBlock />;
  const g = gstReport(orders);
  const exportCsv = () => {
    download("zeptron-gst-report.csv", [["Order", "Customer", "Date", "Taxable value", "CGST", "SGST", "IGST (alt.)", "Invoice total"], ...g.rows.map((r) => [r.id, r.customer, r.date, String(r.taxable), String(r.cgst), String(r.sgst), String(r.igst), String(r.total)])]);
    show("GST report exported.");
  };
  return (
    <>
      <Heading title="GST reports" subtitle={`Order totals are GST-inclusive at ${g.rate}%. CGST + SGST apply to intra-state supply; IGST is the inter-state alternative.`} actions={<PageButton onClick={exportCsv}><Download size={13} /> Export CSV</PageButton>} />
      <div className="za-kpi-grid">
        <Kpi label="Taxable value" value={formatMoneyWithPaise(g.totals.taxable)} hint="Before GST" />
        <Kpi label="CGST" value={formatMoneyWithPaise(g.totals.cgst)} hint="Intra-state" />
        <Kpi label="SGST" value={formatMoneyWithPaise(g.totals.sgst)} hint="Intra-state" />
        <Kpi label="Total GST" value={formatMoneyWithPaise(g.totals.gst)} hint="CGST + SGST (or IGST)" />
        <Kpi label="Invoice total" value={formatMoneyWithPaise(g.totals.total)} hint={`${g.rows.length} orders`} />
      </div>
      <section className="za-card" style={{ marginTop: 14 }}>
        <div className="za-card-head"><h2>Order-wise GST</h2></div>
        <div className="za-table-wrap"><table>
          <thead><tr><th>Order</th><th>Customer</th><th>Taxable</th><th>CGST</th><th>SGST</th><th>IGST (alt.)</th><th>Total</th></tr></thead>
          <tbody>{g.rows.map((r) => <tr key={r.id}><td><strong>{r.id}</strong><small className="za-cell-sub">{r.date}</small></td><td>{r.customer}</td><td>{formatMoneyWithPaise(r.taxable)}</td><td>{formatMoneyWithPaise(r.cgst)}</td><td>{formatMoneyWithPaise(r.sgst)}</td><td>{formatMoneyWithPaise(r.igst)}</td><td>{formatMoneyWithPaise(r.total)}</td></tr>)}</tbody>
        </table></div>
      </section>
      {toast}
    </>
  );
}
