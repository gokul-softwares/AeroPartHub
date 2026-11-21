"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, ChevronLeft, MessageSquareText, RotateCcw } from "lucide-react";
import { useCustomers, useOrders, useQuotes, useReplacements, useResolveTicket, useRespondToQuote, useSupportTickets, useUpdateReplacementStatus } from "@zeptron/data";
import { formatMoney, isB2bOrder } from "@zeptron/utils";
import { useToast } from "@/lib/useToast";
import { Heading, LoadingBlock, PageButton, Status } from "@/components/ui";

/* ───────────── Quotes ───────────── */

export function QuotesList() {
  const router = useRouter();
  const { data: quotes = [], isLoading } = useQuotes();
  const [tab, setTab] = useState<"New requests" | "Fulfilled">("New requests");
  const isNew = (status: string) => status === "Needs review";
  const visible = quotes.filter((q) => (tab === "New requests" ? isNew(q.status) : !isNew(q.status)));
  return (
    <>
      <Heading title="Bulk quote requests" subtitle="Review requests from business buyers and prepare a tailored quote." />
      <div className="za-order-tabs">
        {(["New requests", "Fulfilled"] as const).map((t) => <button key={t} className={tab === t ? "active" : ""} onClick={() => setTab(t)}>{t}<span className="za-tab-count">{quotes.filter((q) => (t === "New requests" ? isNew(q.status) : !isNew(q.status))).length}</span></button>)}
      </div>
      <section className="za-card">
        <div className="za-card-head"><h2>{tab}</h2><small>{visible.length} requests</small></div>
        {isLoading ? <LoadingBlock /> : (
          <div className="za-table-wrap"><table>
            <thead><tr><th>Reference</th><th>Company / contact</th><th>Product</th><th>Qty</th><th>GSTIN</th><th>Timeline</th><th>Status</th></tr></thead>
            <tbody>
              {visible.map((q) => (
                <tr key={q.id} className="za-clickable-row" tabIndex={0} role="button" onClick={() => router.push(`/quotes/${q.id}`)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); router.push(`/quotes/${q.id}`); } }}>
                  <td><strong>{q.id}</strong><small className="za-cell-sub">{q.date}</small></td>
                  <td><strong>{q.company}</strong><small className="za-cell-sub">{q.contact} · {q.email}</small></td>
                  <td>{q.product}</td><td>{q.quantity}</td><td>{q.gstin || "—"}</td><td>{q.timeline}</td><td><Status>{q.status}</Status></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </section>
    </>
  );
}

export function QuoteDetail({ quoteId }: { quoteId: string }) {
  const router = useRouter();
  const { data: quotes = [], isLoading } = useQuotes();
  const respond = useRespondToQuote();
  const { toast, show } = useToast();
  const quote = quotes.find((q) => q.id === quoteId);
  if (isLoading) return <LoadingBlock />;
  if (!quote) return <div className="za-empty"><strong>Quote {quoteId} not found.</strong></div>;
  return (
    <>
      <Heading title="Bulk quote requests" subtitle="Review requests from business buyers and prepare a tailored quote." />
      <div className="za-admin-detail-shell">
        <Link className="za-back-link" href="/quotes"><ChevronLeft size={14} /> Back to requests</Link>
        <section className="za-card">
          <div className="za-card-head"><div><div className="za-eyebrow">CUSTOMER SUBMISSION · {quote.id}</div><h2>{quote.company}</h2><small>{quote.date} · {quote.status}</small></div><Status>{quote.status}</Status></div>
          <div className="za-card-body za-request-detail-grid">
            <div><small>Contact person</small><strong>{quote.contact}</strong></div><div><small>Email</small><strong>{quote.email}</strong></div>
            <div><small>Phone</small><strong>{quote.phone}</strong></div><div><small>GSTIN</small><strong>{quote.gstin || "Not provided"}</strong></div>
            <div><small>Requested product / build</small><strong>{quote.product}</strong></div><div><small>Quantity</small><strong>{quote.quantity} units</strong></div>
            <div><small>Delivery timeline</small><strong>{quote.timeline}</strong></div><div><small>Delivery location</small><strong>{quote.deliveryLocation || "Not provided"}</strong></div>
            <div className="za-request-notes"><small>Request details submitted by customer</small><p>{quote.notes || "No notes."}</p></div>
          </div>
          {quote.status === "Needs review" && (
            <div className="za-card-body za-full-action">
              <button className="za-btn za-btn-primary za-full-width-action" disabled={respond.isPending} onClick={() => respond.mutate(quote.id, { onSuccess: () => { show("Quote response recorded and moved to Fulfilled."); setTimeout(() => router.push("/quotes"), 900); } })}>Prepare and send quote <ArrowRight size={14} /></button>
            </div>
          )}
        </section>
      </div>
      {toast}
    </>
  );
}

/* ───────────── Returns & replacements ───────────── */

export function Returns() {
  const { data: requests = [], isLoading } = useReplacements();
  const update = useUpdateReplacementStatus();
  const { toast, show } = useToast();
  return (
    <>
      <Heading title="Returns & replacements" subtitle="Review replacement requests raised from customer orders." />
      <section className="za-card">
        <div className="za-card-head"><h2>Replacement requests</h2><small>{requests.length} requests</small></div>
        {isLoading ? <LoadingBlock /> : requests.length ? (
          <div className="za-table-wrap"><table>
            <thead><tr><th>Request</th><th>Order</th><th>Customer</th><th>Reason</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {requests.map((r) => (
                <tr key={r.id}>
                  <td><strong>{r.id}</strong><small className="za-cell-sub">{r.replacementOrderId} · {r.submittedAt}</small></td>
                  <td>{r.orderId}</td><td>{r.customer}</td>
                  <td>{r.reason}<small className="za-cell-sub">{r.description}</small></td>
                  <td><Status>{r.status}</Status></td>
                  <td><div className="za-inline-actions">
                    <button className="za-mini-button" onClick={() => update.mutate({ id: r.id, status: "Replacement approved" }, { onSuccess: () => show(`${r.id} approved.`) })}>Approve</button>
                    <button className="za-mini-button" onClick={() => update.mutate({ id: r.id, status: "Information needed" }, { onSuccess: () => show(`More information requested for ${r.id}.`) })}>Need info</button>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <div className="za-card-body"><div className="za-empty-state"><RotateCcw size={20} /><strong>No replacement requests yet</strong><small>Requests raised from a customer’s order page appear here.</small></div></div>}
      </section>
      {toast}
    </>
  );
}

/* ───────────── Customers ───────────── */

export function Customers() {
  const { data: customers = [], isLoading } = useCustomers();
  return (
    <>
      <Heading title="Customers & B2B" subtitle="Consumer and business accounts with order history." />
      <section className="za-card">
        <div className="za-card-head"><h2>Accounts</h2><small>{customers.length} customers</small></div>
        {isLoading ? <LoadingBlock /> : (
          <div className="za-table-wrap"><table>
            <thead><tr><th>Customer</th><th>Type</th><th>Orders</th><th>Lifetime value</th></tr></thead>
            <tbody>
              {customers.map((c) => (
                <tr key={c.email}>
                  <td><div className="za-admin-customer-mini"><span className="za-avatar">{c.initials}</span><span><strong>{c.name}</strong><small>{c.email}</small></span></div></td>
                  <td><Status>{c.type === "B2B" ? "Business" : "Consumer"}</Status></td>
                  <td>{c.orders}</td><td>{formatMoney(c.value)}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </section>
    </>
  );
}

/* ───────────── Support ───────────── */

export function Support() {
  const { data: tickets = [], isLoading } = useSupportTickets();
  const resolve = useResolveTicket();
  const { toast, show } = useToast();
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = tickets.find((t) => t.id === activeId) ?? tickets[0];

  return (
    <>
      <Heading title="Support ticket queue" subtitle="Order-linked requests from customers. Newest first." />
      {isLoading ? <LoadingBlock /> : (
        <div className="za-support-grid">
          <section className="za-card">
            <div className="za-card-head"><div><h2>Open tickets</h2><small>{tickets.length} tickets</small></div><Status>{`${tickets.filter((t) => t.status !== "Resolved").length} open`}</Status></div>
            {tickets.map((t) => (
              <button className={`za-ticket-row${active?.id === t.id ? " active" : ""}`} key={t.id} onClick={() => setActiveId(t.id)}>
                <span><strong>{t.id} · {t.customer}</strong><small>{t.issue} · {t.time}</small></span><Status>{t.status}</Status>
              </button>
            ))}
          </section>
          {active && (
            <section className="za-card">
              <div className="za-card-head"><div><h2>Ticket {active.id}</h2><small>Order-linked support · {active.orderId}</small></div><Status>{active.status}</Status></div>
              <div className="za-card-body">
                <div className="za-ticket-customer"><span className="za-avatar">{active.customer.split(" ").map((p) => p[0]).slice(0, 2).join("")}</span><span><strong>{active.customer}</strong><small>{active.email} · Order {active.orderId}</small></span><Link className="za-mini-button" href={`/orders/${active.orderId}`}>View order</Link></div>
                <div className="za-order-ticket-summary"><div className="za-eyebrow">Customer request</div><strong>{active.issue}</strong><p>Customer asked for help with this order and requested a call from the support team.</p></div>
                <div className="za-inline-actions">
                  <PageButton primary onClick={() => show(`Reply composer opened for ${active.id}.`)}><MessageSquareText size={13} /> Reply to customer</PageButton>
                  {active.status !== "Resolved" && <PageButton onClick={() => resolve.mutate(active.id, { onSuccess: () => show(`${active.id} resolved.`) })}><Check size={13} /> Resolve ticket</PageButton>}
                </div>
              </div>
            </section>
          )}
        </div>
      )}
      {toast}
    </>
  );
}

/* ───────────── B2B orders ───────────── */

export function B2bOrders() {
  const router = useRouter();
  const { data: orders = [], isLoading } = useOrders();
  const { data: customers = [] } = useCustomers();
  const b2b = orders.filter((o) => isB2bOrder(o, customers));
  return (
    <>
      <Heading title="B2B orders" subtitle="Orders placed by business buyers (GST invoices on file)." />
      <section className="za-card">
        <div className="za-card-head"><h2>Business orders</h2><small>{b2b.length} orders · {formatMoney(b2b.reduce((s, o) => s + o.total, 0))}</small></div>
        {isLoading ? <LoadingBlock /> : <div className="za-table-wrap"><table>
          <thead><tr><th>Order</th><th>Business</th><th>Items</th><th>Status</th><th>Total</th></tr></thead>
          <tbody>{b2b.map((o) => (
            <tr key={o.id} className="za-clickable-row" tabIndex={0} role="button" onClick={() => router.push(`/orders/${o.id}`)}>
              <td><strong>{o.id}</strong><small className="za-cell-sub">{o.date}</small></td><td>{o.customer}</td><td>{o.item}</td><td><Status>{o.status}</Status></td><td>{formatMoney(o.total)}</td>
            </tr>
          ))}</tbody>
        </table>{b2b.length === 0 && <div className="za-empty-state"><strong>No business orders yet</strong></div>}</div>}
      </section>
    </>
  );
}
