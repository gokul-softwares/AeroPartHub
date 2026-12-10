"use client";

import Link from "next/link";
import { ArrowRight, ChevronRight, CircleAlert, FileText, Package, ShoppingBag, Users, Wallet, type LucideIcon } from "lucide-react";
import { useCustomers, useOrders, useProducts, useQuotes } from "@zeptron/data";
import { useAdminStore } from "@zeptron/store";
import { formatMoney, stockState } from "@zeptron/utils";
import { Heading, LoadingBlock, Status } from "@/components/ui";

const KPI = ({ label, value, hint, Icon }: { label: string; value: string; hint: string; Icon: LucideIcon }) => (
  <div className="za-card za-kpi">
    <div className="za-kpi-top"><span>{label}</span><span className="za-kpi-icon"><Icon size={15} /></span></div>
    <strong>{value}</strong><small>{hint}</small>
  </div>
);

export function Dashboard() {
  const session = useAdminStore((s) => s.session);
  const { data: products = [], isLoading } = useProducts();
  const { data: orders = [] } = useOrders();
  const { data: customers = [] } = useCustomers();
  const { data: quotes = [] } = useQuotes();

  const revenue = orders.reduce((sum, o) => sum + o.total, 0);
  const pending = orders.filter((o) => o.status === "Processing").length;
  const low = products.filter((p) => stockState(p.stock, p.threshold) !== "Available");
  const newQuotes = quotes.filter((q) => q.status === "Needs review").length;
  const statuses = ["Processing", "In transit", "Delivered", "Cancelled"].map((s) => ({ s, n: orders.filter((o) => o.status === s).length }));
  const top = [...products].sort((a, b) => b.reviews - a.reviews).slice(0, 4);

  if (isLoading) return <LoadingBlock label="Loading overview…" />;

  return (
    <>
      <Heading title={`Welcome, ${session?.name.split(" ")[0] ?? "team"}.`} subtitle="Here’s what’s happening across the AeroPartHub workshop." />
      <div className="za-kpi-grid">
        <KPI label="Order revenue" value={formatMoney(revenue)} hint={`${orders.length} orders recorded`} Icon={Wallet} />
        <KPI label="Orders" value={String(orders.length)} hint={`${pending} awaiting dispatch`} Icon={ShoppingBag} />
        <KPI label="Customers" value={String(customers.length)} hint={`${customers.filter((c) => c.type === "B2B").length} business accounts`} Icon={Users} />
        <KPI label="Low / out of stock" value={String(low.length).padStart(2, "0")} hint="Below threshold" Icon={CircleAlert} />
        <KPI label="Quote requests" value={String(newQuotes).padStart(2, "0")} hint="Need review" Icon={FileText} />
      </div>

      <div className="za-report-grid" style={{ marginTop: 14 }}>
        <section className="za-card">
          <div className="za-card-head"><h2>Order status</h2><Link className="za-link-button" href="/orders">View queue <ArrowRight size={12} /></Link></div>
          <div className="za-card-body">
            {statuses.map(({ s, n }) => (
              <div className="za-bar-row" key={s}><span>{s}</span><span className="za-bar-track"><span className="za-bar-fill" style={{ width: `${orders.length ? (n / orders.length) * 100 : 0}%`, display: "block" }} /></span><strong>{n}</strong></div>
            ))}
          </div>
        </section>
        <section className="za-card">
          <div className="za-card-head"><h2>Most reviewed products</h2><small>Customer reviews</small></div>
          <div className="za-card-body">
            {top.map((p, i) => (
              <div className="za-bar-row" key={p.id}><span>{p.brand}</span><span className="za-bar-track"><span className="za-bar-fill" style={{ width: `${92 - i * 16}%`, display: "block" }} /></span><strong>{p.reviews}</strong></div>
            ))}
          </div>
        </section>
        <section className="za-card">
          <div className="za-card-head"><h2>Needs attention</h2><CircleAlert size={15} /></div>
          <div className="za-card-body">
            <Link className="za-alert-line" href="/inventory"><span><CircleAlert size={14} /> {low.length} products below threshold</span><ChevronRight size={13} /></Link>
            <Link className="za-alert-line" href="/orders"><span><Package size={14} /> {pending} orders await dispatch</span><ChevronRight size={13} /></Link>
            <Link className="za-alert-line" href="/quotes"><span><FileText size={14} /> {newQuotes} bulk quotes need review</span><ChevronRight size={13} /></Link>
          </div>
        </section>
      </div>

      <section className="za-card" style={{ marginTop: 14 }}>
        <div className="za-card-head"><h2>Latest orders</h2><Link className="za-link-button" href="/orders">All orders <ArrowRight size={12} /></Link></div>
        <div className="za-table-wrap">
          <table>
            <thead><tr><th>Order ID</th><th>Customer</th><th>Date</th><th>Total</th><th>Status</th><th>Payment</th></tr></thead>
            <tbody>
              {orders.slice(0, 5).map((o) => (
                <tr key={o.id}><td><Link href={`/orders/${o.id}`}><strong>{o.id}</strong></Link></td><td>{o.customer}</td><td>{o.date}</td><td>{formatMoney(o.total)}</td><td><Status>{o.status}</Status></td><td>{o.payment}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
