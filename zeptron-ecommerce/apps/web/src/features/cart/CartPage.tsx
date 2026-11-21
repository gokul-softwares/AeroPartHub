"use client";

import { useMemo, useState } from "react";
import { ArrowRight, LockKeyhole, ShoppingBag, Ticket } from "lucide-react";
import { useCartStore, useUiStore } from "@zeptron/store";
import { buildCartLines, computeCartTotals, formatMoney } from "@zeptron/utils";
import { Heading, LoadingBlock, PageButton } from "@/components/common/ui";
import { ProductVisual } from "@/components/common/ProductVisual";
import { useNav } from "@/hooks/useNav";
import { useStoreCatalog } from "@/hooks/useStoreCatalog";
import { routes } from "@/lib/routes";

export function CartPage() {
  const nav = useNav();
  const showToast = useUiStore((s) => s.showToast);
  const { products, isLoading } = useStoreCatalog();
  const items = useCartStore((s) => s.items);
  const couponApplied = useCartStore((s) => s.couponApplied);
  const adjust = useCartStore((s) => s.adjust);
  const applyCoupon = useCartStore((s) => s.applyCoupon);
  const [couponCode, setCouponCode] = useState("");

  const lines = useMemo(() => buildCartLines(products, items), [products, items]);
  const totals = computeCartTotals(lines, couponApplied);

  const change = (productId: number, delta: number, stock: number) => {
    const { cappedAt } = adjust(productId, delta, stock);
    if (cappedAt) showToast(`Only ${cappedAt} left in stock.`);
  };

  return (
    <>
      <Heading
        title="Your cart"
        subtitle={`${totals.count} ${totals.count === 1 ? "item" : "items"} ready for your workbench`}
        actions={<PageButton onClick={() => nav.explore({ source: "browse" })}>Continue shopping <ArrowRight size={13} /></PageButton>}
      />
      {isLoading ? <LoadingBlock label="Loading your cart…" /> : lines.length ? (
        <div className="za-cart-layout">
          <section className="za-card">
            <div className="za-card-head"><h2>Selected gear</h2><small>Stock is reserved at order placement</small></div>
            {lines.map(({ product, quantity }) => (
              <div className="za-cart-line" key={product.id}>
                <button className="za-cart-visual" onClick={() => nav.product(product.id)}><ProductVisual product={product} /></button>
                <div className="za-cart-line-copy">
                  <button className="za-link-button" onClick={() => nav.product(product.id)}><strong>{product.name}</strong></button>
                  <small>{product.sku} · {product.stock > 0 ? `${product.stock} available` : "Pre-order"}</small>
                  <div className="za-quantity-controls">
                    <button aria-label="Decrease quantity" onClick={() => change(product.id, -1, product.stock)}>−</button>
                    <span>{quantity}</span>
                    <button aria-label="Increase quantity" onClick={() => change(product.id, 1, product.stock)}>+</button>
                    <button className="za-remove" onClick={() => change(product.id, -quantity, product.stock)}>Remove</button>
                  </div>
                </div>
                <strong className="za-line-price">{formatMoney(product.price * quantity)}</strong>
              </div>
            ))}
          </section>
          <aside className="za-order-summary">
            <h3>Order summary</h3>
            <div className="za-total-row"><span>Subtotal</span><span>{formatMoney(totals.subtotal)}</span></div>
            <div className="za-total-row"><span>Shipping · DTDC standard</span><span>{totals.shipping ? formatMoney(totals.shipping) : "Free"}</span></div>
            <div className="za-total-row"><span>GST estimate</span><span>{formatMoney(totals.tax)}</span></div>
            {couponApplied && <div className="za-total-row"><span>BUILD10 discount</span><span>−{formatMoney(totals.discount)}</span></div>}
            <div className="za-coupon-box">
              <Ticket size={15} />
              <input value={couponCode} onChange={(e) => setCouponCode(e.target.value)} placeholder="Coupon code" />
              <button onClick={() => (applyCoupon(couponCode) ? showToast("Coupon applied. 10% off your gear.") : showToast("That code doesn't look valid. Try BUILD10."))}>Apply</button>
            </div>
            <div className="za-total-row"><span>Total inc. GST</span><strong>{formatMoney(totals.total)}</strong></div>
            <PageButton primary onClick={() => nav.go(routes.checkout)}>Proceed to checkout <ArrowRight size={14} /></PageButton>
            <p className="za-secure-note"><LockKeyhole size={12} /> Secure payment · card details handled by Razorpay</p>
          </aside>
        </div>
      ) : (
        <div className="za-empty">
          <ShoppingBag size={26} /><strong>It&apos;s a little lonely in here.</strong>Let&apos;s find something you&apos;ll love.
          <div style={{ marginTop: 15 }}><PageButton primary onClick={() => nav.explore({ source: "browse" })}>Explore the workshop <ArrowRight size={14} /></PageButton></div>
        </div>
      )}
    </>
  );
}
