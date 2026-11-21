"use client";

import { Check, Truck } from "lucide-react";
import { useAccountStore, useCheckoutStore } from "@zeptron/store";
import { formatMoney } from "@zeptron/utils";
import { PageButton } from "@/components/common/ui";
import { useNav } from "@/hooks/useNav";
import { routes } from "@/lib/routes";

export function SuccessPage() {
  const nav = useNav();
  const order = useCheckoutStore((s) => s.placedOrder);
  const profile = useAccountStore((s) => s.profile);
  const address = order?.shippingAddress;

  return (
    <div className="za-success-layout">
      <div className="za-success-mark"><Check size={26} /></div>
      <div className="za-eyebrow">Order placed</div>
      <h1>You&apos;re all set for takeoff.</h1>
      <p>Your payment was approved by the mock provider. We’ve sent your receipt and delivery updates to <strong>{order?.email ?? profile.email}</strong>.</p>
      <section className="za-card">
        <div className="za-card-body">
          <div className="za-total-row"><span>Order reference</span><strong>{order?.reference ?? "ZP-240842"}</strong></div>
          <div className="za-total-row"><span>Payment</span><strong>{order?.method ?? "Razorpay Test · UPI"} · confirmed</strong></div>
          <div className="za-total-row"><span>Delivery</span><strong>{address ? `${address.city}, ${address.state} ${address.postalCode}` : "DTDC standard · 3–6 days"}</strong></div>
          <div className="za-total-row"><span>Total paid</span><strong>{order ? formatMoney(order.total) : "—"}</strong></div>
        </div>
      </section>
      <div className="za-success-actions">
        <PageButton primary onClick={() => nav.go(order ? routes.order(order.reference) : routes.orders)}>Track your order <Truck size={14} /></PageButton>
        <PageButton onClick={() => nav.go(routes.home)}>Back to the workshop</PageButton>
      </div>
    </div>
  );
}
