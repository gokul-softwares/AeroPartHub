"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ChevronLeft, CreditCard, Package, Truck, Users } from "lucide-react";
import { useOrders, useUpdateOrderStatus } from "@zeptron/data";
import { formatMoney, nextOrderStatus, ORDER_STATUSES } from "@zeptron/utils";
import { useToast } from "@/lib/useToast";
import { Heading, LoadingBlock, PageButton, Status } from "@/components/ui";

const TABS = ["All orders", ...ORDER_STATUSES];

export function OrdersList() {
  const router = useRouter();
  const { data: orders = [], isLoading } = useOrders();
  const [tab, setTab] = useState("All orders");
  const visible = tab === "All orders" ? orders : orders.filter((o) => o.status === tab);

  return (
    <>
      <Heading title="Order queue" subtitle="Track orders by their current status and review payment attempts." />
      <div className="za-order-tabs">
        {TABS.map((s) => <button className={tab === s ? "active" : ""} key={s} onClick={() => setTab(s)}>{s}<span className="za-tab-count">{s === "All orders" ? orders.length : orders.filter((o) => o.status === s).length}</span></button>)}
      </div>
      <section className="za-card">
        <div className="za-card-head"><h2>{tab}</h2><small>{visible.length} orders · select a row to open details</small></div>
        {isLoading ? <LoadingBlock /> : (
          <div className="za-table-wrap">
            <table>
              <thead><tr><th>Order</th><th>Customer</th><th>Placed</th><th>Payment</th><th>Fulfilment</th><th>DTDC / AWB</th><th>Order total</th></tr></thead>
              <tbody>
                {visible.map((o) => (
                  <tr key={o.id} className="za-clickable-row" tabIndex={0} role="button" onClick={() => router.push(`/orders/${o.id}`)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); router.push(`/orders/${o.id}`); } }}>
                    <td><strong>{o.id}</strong></td>
                    <td><strong>{o.customer}</strong><small className="za-cell-sub">{o.customer.includes("LLP") ? "Business Buyer · GST on file" : "Consumer order"}</small></td>
                    <td>{o.date}</td>
                    <td><Status>{o.payment.includes("Razorpay") ? "Paid" : "Payment pending"}</Status><small className="za-cell-sub">{o.payment}</small></td>
                    <td><Status>{o.status}</Status></td>
                    <td>{o.track}</td>
                    <td>{formatMoney(o.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visible.length === 0 && <div className="za-empty-state"><Package size={20} /><strong>No orders in {tab.toLowerCase()}</strong><small>Status changes will move orders into this tab.</small></div>}
          </div>
        )}
      </section>
    </>
  );
}

export function OrderDetail({ orderId }: { orderId: string }) {
  const { data: orders = [], isLoading } = useOrders();
  const update = useUpdateOrderStatus();
  const { toast, show } = useToast();
  const order = orders.find((o) => o.id === orderId);

  if (isLoading) return <LoadingBlock />;
  if (!order) return <div className="za-empty"><strong>Order {orderId} not found.</strong><div style={{ marginTop: 12 }}><Link className="za-btn" href="/orders">Back to order queue</Link></div></div>;

  const attempts = order.paymentAttempts ?? [];
  const next = nextOrderStatus(order.status);
  const setStatus = (status: string) => update.mutate({ orderId: order.id, status }, { onSuccess: () => show(`${order.id} moved to ${status}.`) });

  return (
    <>
      <Heading title="Order queue" subtitle="Order, customer, fulfilment and payment records." />
      <div className="za-admin-detail-shell">
        <Link className="za-back-link" href="/orders"><ChevronLeft size={14} /> Back to order queue</Link>
        <div className="za-order-detail-heading"><div><div className="za-eyebrow">ORDER DETAIL</div><h2>{order.id}</h2><small>Placed {order.date}</small></div><Status>{order.status}</Status></div>
        <div className="za-admin-order-detail-grid">
          <section className="za-card">
            <div className="za-card-head"><div><h2>Order overview</h2><small>Current fulfilment state and amount</small></div><Package size={16} /></div>
            <div className="za-card-body za-request-detail-grid">
              <div><small>Order ID</small><strong>{order.id}</strong></div><div><small>Order date</small><strong>{order.date}</strong></div>
              <div><small>Current status</small><strong>{order.status}</strong></div><div><small>Actual order amount</small><strong>{formatMoney(order.total)}</strong></div>
              <div className="za-request-notes"><small>Items</small><p>{order.item}</p></div>
            </div>
          </section>
          <section className="za-card">
            <div className="za-card-head"><div><h2>Customer details</h2><small>Account holder for this order</small></div><Users size={16} /></div>
            <div className="za-card-body"><div className="za-admin-customer-mini"><span className="za-avatar">{order.customer.split(" ").map((p) => p[0]).join("").slice(0, 2)}</span><span><strong>{order.customer}</strong><small>{order.customer.includes("LLP") ? "Business buyer" : "Consumer account"}</small></span></div></div>
          </section>
          <section className="za-card za-payment-attempts">
            <div className="za-card-head"><div><h2>Payment attempt history</h2><small>Every recorded attempt for this order</small></div><CreditCard size={16} /></div>
            {attempts.length ? (
              <div className="za-payment-attempt-list">
                {attempts.map((a, i) => (
                  <article className="za-payment-attempt" key={`${a.reference}-${i}`}>
                    <span className={`za-payment-attempt-mark ${a.status.toLowerCase() === "paid" ? "paid" : "failed"}`}>{a.status.toLowerCase() === "paid" ? "✓" : "✕"}</span>
                    <div className="za-payment-attempt-copy"><strong>{a.method}</strong><small>{a.at} · {a.reference}</small></div>
                    <Status>{a.status}</Status><b>{formatMoney(a.amount)}</b>
                  </article>
                ))}
              </div>
            ) : <div className="za-card-body"><div className="za-empty-state"><CreditCard size={19} /><strong>No payment attempts recorded</strong><small>Attempts for this order will appear here.</small></div></div>}
          </section>
          <section className="za-card">
            <div className="za-card-head"><div><h2>Shipping details</h2><small>Current delivery information</small></div><Truck size={16} /></div>
            <div className="za-card-body za-request-detail-grid"><div><small>Shipping method</small><strong>DTDC Standard</strong></div><div><small>Courier / tracking</small><strong>{order.track}</strong></div><div className="za-request-notes"><small>Payment method</small><p>{order.payment}</p></div></div>
          </section>
        </div>
        <section className="za-card za-order-status-control">
          <div className="za-card-head"><div><h2>Update order status</h2><small>Orders appear under the matching status tab after an update.</small></div></div>
          <div className="za-card-body"><div className="za-inline-actions">
            <label className="za-field za-status-select-label">Current status
              <select className="za-sort" value={order.status} onChange={(e) => setStatus(e.target.value)}>{ORDER_STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
            </label>
            {next && <PageButton primary onClick={() => setStatus(next)}>Move to {next} <ArrowRight size={13} /></PageButton>}
          </div></div>
        </section>
      </div>
      {toast}
    </>
  );
}
