"use client";

import { useState } from "react";
import { ArrowRight, Check, ChevronLeft, CreditCard, LifeBuoy, Package, RotateCcw, Star, Truck } from "lucide-react";
import { useCreateReplacement, useOrders, useRaiseSupportTicket, useReplacements, useSubmitReview, useSubmittedReviews, useSupportTickets } from "@zeptron/data";
import { useAccountStore, useCheckoutStore, useUiStore } from "@zeptron/store";
import { SUPPORT_EMAIL } from "@zeptron/mock-data";
import type { Address } from "@zeptron/types";
import { formatMoney, getOrderLines } from "@zeptron/utils";
import { Heading, LoadingBlock, PageButton, Status } from "@/components/common/ui";
import { ProductVisual } from "@/components/common/ProductVisual";
import { useNav } from "@/hooks/useNav";
import { useStoreCatalog } from "@/hooks/useStoreCatalog";
import { routes } from "@/lib/routes";
import { ReplacementModal, ReviewModal } from "./OrderModals";

const formatLine = (a: Address) => `${a.line1}${a.line2 ? `, ${a.line2}` : ""}`;

function Timeline({ steps }: { steps: { title: string; detail: string; done: boolean }[] }) {
  return (
    <div className="za-order-detail-timeline">
      {steps.map((step) => (
        <div className={`za-order-event${step.done ? " done" : ""}`} key={step.title}>
          <span className="za-order-dot">{step.done ? <Check size={9} /> : <Truck size={9} />}</span>
          <div><strong>{step.title}</strong><small>{step.detail}</small></div>
        </div>
      ))}
    </div>
  );
}

export function OrderDetailPage({ orderId }: { orderId: string }) {
  const nav = useNav();
  const showToast = useUiStore((s) => s.showToast);
  const { products } = useStoreCatalog();
  const { data: orders = [], isLoading } = useOrders();
  const { data: tickets = [] } = useSupportTickets();
  const { data: replacements = [] } = useReplacements();
  const { data: reviews = [] } = useSubmittedReviews();
  const raiseTicket = useRaiseSupportTicket();
  const createReplacement = useCreateReplacement();
  const submitReview = useSubmitReview();
  const placedOrder = useCheckoutStore((s) => s.placedOrder);
  const addresses = useAccountStore((s) => s.addresses);

  const [modal, setModal] = useState<null | "replacement" | { review: { itemKey: string; productId: number | null; productName: string } }>(null);

  const order = orders.find((o) => o.id === orderId);
  if (isLoading) return <LoadingBlock label="Loading your order…" />;
  if (!order) {
    return (
      <div className="za-order-list-empty">
        <Package size={25} /><strong>We couldn’t find order {orderId}</strong><span>It may belong to another account.</span>
        <PageButton primary onClick={() => nav.go(routes.orders)}>Back to your orders <ArrowRight size={13} /></PageButton>
      </div>
    );
  }

  const defaultAddress = addresses.find((a) => a.isDefault) ?? addresses[0];
  const recent = !!placedOrder && placedOrder.reference === order.id;
  const shippingAddress = recent ? placedOrder.shippingAddress : defaultAddress;
  const billingAddress = recent ? placedOrder.billingAddress : defaultAddress;
  const ticket = tickets.find((t) => t.orderId === order.id);
  const replacement = replacements.find((r) => r.orderId === order.id);
  const lines = getOrderLines(order, products);
  const quantity = lines.reduce((sum, l) => sum + l.quantity, 0);

  const status = order.status.toLowerCase();
  const delivered = status.includes("delivered");
  const progress = delivered ? 3 : status.includes("transit") ? 2 : status.includes("processing") ? 1 : 0;
  const replacementApproved = replacement?.status === "Replacement approved";
  const paymentState = order.payment.toLowerCase().includes("razorpay") ? "Paid" : order.payment.toLowerCase().includes("cash on delivery") ? "Due on delivery" : "Payment pending";

  const steps = [
    { title: "Order confirmed", detail: order.date, done: true },
    { title: "Packed at AeroPartHub", detail: progress >= 1 ? "Prepared by the workshop team" : "Preparation begins shortly", done: progress >= 1 },
    { title: "Picked up by carrier", detail: order.track === "Label pending" ? "Tracking number pending" : order.track, done: progress >= 2 },
    { title: delivered ? "Delivered" : "In transit", detail: delivered ? "Delivered successfully" : "Estimated delivery · 3–6 business days", done: progress >= 3 },
  ];

  return (
    <>
      <Heading
        title={`Order ${order.id}`}
        subtitle={`Placed ${order.date} · View items, payment, delivery, and support.`}
        actions={<PageButton onClick={() => nav.go(routes.orders)} icon={<ChevronLeft size={14} />}>All orders</PageButton>}
      />
      <div className="za-order-detail-layout">
        <div className="za-order-detail-primary">
          <section className="za-card">
            <div className="za-card-head">
              <div><h2>Items in this order</h2><small>{lines.length} {lines.length === 1 ? "product" : "products"} · {quantity} {quantity === 1 ? "item" : "items"}</small></div>
              <Status>{order.status}</Status>
            </div>
            <div className="za-card-body za-order-detail-items">
              {lines.map((line) => {
                const submitted = reviews.find((r) => r.orderId === order.id && r.itemKey === line.key);
                return (
                  <div className="za-order-detail-product" key={line.key}>
                    <span className="za-order-detail-thumb">{line.product ? <ProductVisual product={line.product} /> : <Package size={28} />}</span>
                    <span className="za-order-detail-product-copy">
                      <strong>{line.name}</strong>
                      <small>{line.product ? `${line.product.sku} · ${line.product.category}` : "AeroPartHub product"}</small>
                      <span>Quantity · {line.quantity}</span>
                      {delivered && (submitted
                        ? <span className="za-order-review-submitted" role="status"><Star size={12} fill="currentColor" /> Review submitted · {submitted.rating}/5</span>
                        : <button type="button" className="za-order-review-link" onClick={() => setModal({ review: { itemKey: line.key, productId: line.product?.id ?? null, productName: line.name } })}><Star size={13} /> Rate &amp; review this product</button>)}
                    </span>
                    <strong className="za-order-detail-product-price">{line.product ? formatMoney(line.product.price * line.quantity) : lines.length === 1 ? formatMoney(order.total) : "—"}</strong>
                  </div>
                );
              })}
              <div className="za-order-detail-total"><span>Order total</span><strong>{formatMoney(order.total)}</strong></div>
            </div>
          </section>

          <section className="za-card">
            <div className="za-card-head"><div><h2>Track order</h2><small>Current status · {order.status}</small></div><Truck size={17} /></div>
            <div className="za-card-body">
              <div className="za-order-track-id">
                <Truck size={16} />
                <span><strong>{order.track === "Label pending" ? "Tracking will appear at dispatch" : order.track}</strong><small>{order.track === "Label pending" ? "Carrier details are not available yet" : "Carrier reference"}</small></span>
              </div>
              <Timeline steps={steps} />
            </div>
          </section>

          {replacement && (
            <section className="za-card za-replacement-track-card">
              <div className="za-card-head">
                <div><h2>Replacement order tracking</h2><small>{replacement.replacementOrderId} · from order {replacement.orderId}</small></div>
                <Status>{replacement.status}</Status>
              </div>
              <div className="za-card-body">
                <div className="za-order-track-id"><RotateCcw size={16} /><span><strong>{replacement.replacementOrderId}</strong><small>Replacement shipment reference · request {replacement.id}</small></span></div>
                <Timeline steps={[
                  { title: "Request raised", detail: `${replacement.id} · ${replacement.submittedAt}`, done: true },
                  { title: "Approval", detail: replacementApproved ? "Approved by the AeroPartHub team" : replacement.status === "Information needed" ? "More information requested" : "Waiting for team review", done: replacementApproved },
                  { title: "Order confirmed", detail: replacementApproved ? "Replacement is queued for packing" : "Starts after approval", done: false },
                  { title: "Packed at AeroPartHub", detail: "Updates after approval", done: false },
                  { title: "Picked up by carrier", detail: "Tracking shared at dispatch", done: false },
                  { title: "In transit", detail: "On the way to your address", done: false },
                  { title: "Delivered", detail: "Delivery confirmation", done: false },
                ]} />
                {replacement.mediaFiles.length > 0 && <div className="za-replacement-evidence"><small>Submitted evidence</small><span>{replacement.mediaFiles.join(" · ")}</span></div>}
              </div>
            </section>
          )}
        </div>

        <aside className="za-order-detail-aside">
          <section className="za-card">
            <div className="za-card-head"><h2>Payment</h2><Status>{paymentState}</Status></div>
            <div className="za-card-body za-order-payment-details">
              <div><small>Payment method</small><strong>{order.payment}</strong></div>
              <div><small>Order reference</small><strong>{order.id}</strong></div>
              <div className="za-order-payment-total"><span>Total paid</span><strong>{formatMoney(order.total)}</strong></div>
            </div>
          </section>

          <section className="za-card">
            <div className="za-card-head"><h2>Addresses</h2></div>
            <div className="za-card-body za-order-address-details">
              <div>
                <small><Truck size={12} /> Delivery address</small>
                {shippingAddress ? <><strong>{shippingAddress.recipient}</strong><span>{formatLine(shippingAddress)}</span><span>{shippingAddress.city}, {shippingAddress.state} {shippingAddress.postalCode}</span><span>{shippingAddress.phone}</span></> : <span>No delivery address recorded.</span>}
              </div>
              <div>
                <small><CreditCard size={12} /> Billing / payment address</small>
                {billingAddress ? <><strong>{billingAddress.recipient}</strong><span>{formatLine(billingAddress)}</span><span>{billingAddress.city}, {billingAddress.state} {billingAddress.postalCode}</span></> : <span>No billing address recorded.</span>}
              </div>
            </div>
          </section>

          <section className="za-card za-order-support-card">
            <div className="za-card-head"><div><h2>Need support?</h2><small>We’re here to help with this order.</small></div><LifeBuoy size={16} /></div>
            <div className="za-card-body">
              {ticket ? (
                <div className="za-order-support-confirmation" role="status">
                  <span className="za-order-support-confirmation-icon"><Check size={15} /></span>
                  <div><strong>Support request raised</strong><p>Request {ticket.id} is linked to order {ticket.orderId}. The support team will call shortly.</p><a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></div>
                </div>
              ) : (
                <>
                  <PageButton primary onClick={() => raiseTicket.mutate(order.id, { onSuccess: (t) => showToast(`Ticket ${t.id} raised. Our team will call shortly · ${SUPPORT_EMAIL}`) })}>Contact order support <ArrowRight size={13} /></PageButton>
                  <span className="za-order-support-email">Prefer email? <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></span>
                </>
              )}
              <button className="za-order-support-link" type="button" onClick={() => setModal("replacement")}>Request a replacement</button>
            </div>
          </section>
        </aside>
      </div>

      {modal === "replacement" && (
        <ReplacementModal
          order={order}
          onClose={() => setModal(null)}
          onSubmit={(draft) => createReplacement.mutate({ orderId: order.id, draft }, {
            onSuccess: (r) => { setModal(null); showToast(`Replacement request ${r.id} raised. Its tracking is now available.`); },
          })}
        />
      )}
      {modal && modal !== "replacement" && (
        <ReviewModal
          productName={modal.review.productName}
          onClose={() => setModal(null)}
          onSubmit={(rating, comment) => submitReview.mutate(
            { orderId: order.id, itemKey: modal.review.itemKey, productId: modal.review.productId, productName: modal.review.productName, rating, comment },
            { onSuccess: () => { setModal(null); showToast(`Thanks for reviewing ${modal.review.productName}.`); } },
          )}
        />
      )}
    </>
  );
}
