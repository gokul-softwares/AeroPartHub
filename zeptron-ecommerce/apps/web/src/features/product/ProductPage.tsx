"use client";

import { useMemo, useState } from "react";
import { ArrowRight, BadgeCheck, ChevronRight, FileText, Heart, LifeBuoy, MapPin, RotateCcw, ShieldCheck, ShoppingCart, Star, Truck } from "lucide-react";
import { useProduct } from "@zeptron/data";
import { useCartStore, useUiStore, useWishlistStore } from "@zeptron/store";
import {
  buildProductReviews, formatMoney, formatMoneyWithPaise, getDiscountPercent, getProductPriceBreakdown, getProductSubcategory, getTopLevelCategory,
} from "@zeptron/utils";
import { LoadingBlock, PageButton, Status } from "@/components/common/ui";
import { ProductCard, useAddToCart, useToggleWishlist } from "@/components/common/ProductCard";
import { useNav } from "@/hooks/useNav";
import { useStoreCatalog } from "@/hooks/useStoreCatalog";
import { routes } from "@/lib/routes";
import { ProductGallery } from "./ProductGallery";
import { ProductInfo, type InfoTab } from "./ProductInfo";

export function ProductPage({ id }: { id: number }) {
  const nav = useNav();
  const showToast = useUiStore((s) => s.showToast);
  const addToCart = useAddToCart();
  const toggleWishlist = useToggleWishlist();
  const { data: product, isLoading } = useProduct(id);
  const { products } = useStoreCatalog();
  const saved = useWishlistStore((s) => (product ? s.ids.includes(product.id) : false));
  const cartAdd = useCartStore((s) => s.add);

  const [quantity, setQuantity] = useState(1);
  const [tab, setTab] = useState<InfoTab>("details");
  const [pinEditing, setPinEditing] = useState(false);
  const [pinCode, setPinCode] = useState("");
  const [pinChecked, setPinChecked] = useState(false);

  const { related, suggested } = useMemo(() => {
    if (!product) return { related: [], suggested: [] };
    const others = products.filter((p) => p.id !== product.id);
    const related = [
      ...others.filter((p) => p.category === product.category || p.type === product.type),
      ...others.filter((p) => p.category !== product.category && p.type !== product.type),
    ].slice(0, 4);
    const relatedIds = new Set(related.map((p) => p.id));
    const suggested = others.filter((p) => !relatedIds.has(p.id)).sort((a, b) => Number(!!b.bestSeller) - Number(!!a.bestSeller) || b.rating - a.rating).slice(0, 5);
    return { related, suggested };
  }, [product, products]);

  if (isLoading) return <LoadingBlock label="Loading product…" />;
  if (!product) {
    return (
      <div className="za-empty">
        <strong>We couldn’t find that product.</strong>It may have been removed from the catalogue.
        <div style={{ marginTop: 15 }}><PageButton primary onClick={() => nav.explore({ source: "browse" })}>Browse all gear <ArrowRight size={13} /></PageButton></div>
      </div>
    );
  }

  const price = getProductPriceBreakdown(product);
  const discountPercent = product.original ? getDiscountPercent(price.customerPrice, product.original) : 0;
  const reviews = buildProductReviews(product);
  const top = getTopLevelCategory(product);
  const sub = getProductSubcategory(product);
  const stockState = product.stock === 0 ? "Pre-order" : product.stock <= product.threshold ? "Low stock" : "In stock";

  return (
    <>
      <nav className="za-product-breadcrumb" aria-label="Breadcrumb">
        <button onClick={() => nav.go(routes.home)}>Home</button><ChevronRight size={13} />
        <button onClick={() => nav.category(top, sub)}>{top}</button><ChevronRight size={13} />
        <span>{product.name}</span>
      </nav>

      <div className="za-product-detail-grid">
        <ProductGallery key={product.id} product={product} />

        <section className="za-product-detail-copy">
          <div className="za-product-badges">
            <Status>{stockState}</Status>
            {product.bestSeller && <span className="za-product-badge">Best Seller</span>}
            {product.preOrder && <span className="za-product-badge">Pre-order</span>}
            {discountPercent > 0 && <span className="za-product-badge za-product-badge-discount">{discountPercent}% off</span>}
          </div>
          <div className="za-eyebrow">{product.category} · {product.brand}</div>
          <h1>{product.name}</h1>
          <div className="za-rating-line">
            <Star size={14} /><strong>{product.rating}</strong><span>({product.reviews} verified reviews)</span>
            <button onClick={() => { setTab("reviews"); document.getElementById("product-information")?.scrollIntoView({ behavior: "smooth" }); }}>Write a review</button>
          </div>
          <p className="za-product-intro" data-testid="text-product-description">{product.description || "Product description is being updated. Please review the specifications below."}</p>

          <div className="za-detail-price">
            <strong data-testid="text-product-price-including-gst">{formatMoney(price.customerPrice)}</strong>
            {product.original && <><del>{formatMoney(product.original)}</del><span className="za-detail-discount">Save {formatMoney(product.original - price.customerPrice)} ({discountPercent}%)</span></>}
          </div>
          <p className="za-gst-note">Customer price includes GST · GST invoice available</p>
          <div className="za-customer-tax-breakdown" data-testid="section-customer-gst-breakdown">
            <div><span>Base price</span><strong>{formatMoneyWithPaise(price.basePrice)}</strong></div>
            <div><span>GST total · {price.gstRate}%{price.hasConfiguredRate ? "" : " · demo rate"}</span><strong>{formatMoneyWithPaise(price.totalGst)}</strong></div>
            <div className="za-customer-tax-heading">Intra-state supply</div>
            <div><span>CGST · {price.gstRate / 2}%</span><strong>{formatMoneyWithPaise(price.cgst)}</strong></div>
            <div><span>SGST · {price.gstRate / 2}%</span><strong>{formatMoneyWithPaise(price.sgst)}</strong></div>
            <div className="za-customer-tax-heading">Inter-state alternative</div>
            <div><span>IGST · {price.gstRate}%</span><strong>{formatMoneyWithPaise(price.igst)}</strong></div>
            <p>CGST and SGST apply to intra-state supply; IGST is the alternative for inter-state orders. Confirm the GST rate from the verified product classification.</p>
          </div>

          <div className="za-product-highlight-row">
            <span><ShieldCheck size={15} /><small>Manufacturer warranty</small></span>
            <span><BadgeCheck size={15} /><small>Compliance guidance</small></span>
            <span><LifeBuoy size={15} /><small>Expert support</small></span>
          </div>
          <div className="za-availability-copy">{product.stock > 0 ? `${product.stock} in stock · dispatches in 24 hours` : "Pre-order available · estimated availability 18 Nov 2026"}</div>

          <div className="za-product-purchase-row">
            <div className="za-quantity-row">
              <button className="za-qty-btn" aria-label="Decrease quantity" disabled={quantity <= 1} onClick={() => setQuantity((v) => Math.max(1, v - 1))}>−</button>
              <span>{quantity}</span>
              <button className="za-qty-btn" aria-label="Increase quantity" disabled={product.stock > 0 && quantity >= product.stock} onClick={() => setQuantity((v) => (product.stock > 0 ? Math.min(product.stock, v + 1) : v + 1))}>+</button>
            </div>
            <div className="za-detail-actions">
              <PageButton primary onClick={() => addToCart(product, quantity)} icon={<ShoppingCart size={15} />}>Add to Cart</PageButton>
              <PageButton onClick={() => { cartAdd(product.id, quantity); nav.go(routes.checkout); }}>Buy Now</PageButton>
            </div>
          </div>
          <div className="za-product-secondary-actions">
            <button onClick={() => toggleWishlist(product.id)}><Heart size={14} fill={saved ? "currentColor" : "none"} />{saved ? "Saved to Wishlist" : "Add to Wishlist"}</button>
            <button onClick={() => nav.go(routes.quotes)}><FileText size={14} />Bulk Order Quote</button>
          </div>

          <div className="za-pincode-box">
            <div className="za-delivery-heading">
              <span><Truck size={15} /><strong>Delivery information</strong></span>
              <button onClick={() => { setPinEditing((e) => !e); setPinChecked(false); }}>{pinEditing ? "Cancel" : "Change"}</button>
            </div>
            {pinEditing ? (
              <label>
                <input value={pinCode} onChange={(e) => { setPinCode(e.target.value.replace(/\D/g, "").slice(0, 6)); setPinChecked(false); }} placeholder="Enter delivery pincode" inputMode="numeric" />
                <button className="za-mini-button" onClick={() => { setPinChecked(true); if (pinCode.length === 6) setPinEditing(false); showToast(pinCode.length === 6 ? "Great news — delivery is available." : "Enter a valid 6-digit pincode."); }}>Check</button>
              </label>
            ) : (
              <div className="za-delivery-location"><MapPin size={13} /><span>Arjun Mehta · Bengaluru, Karnataka <strong>{pinCode || "560038"}</strong></span></div>
            )}
            <div className="za-delivery-estimate"><strong>Estimated delivery</strong><span>{pinChecked && pinCode.length !== 6 ? "Check your pincode for an estimate" : "3–6 business days · DTDC standard"}</span></div>
          </div>
        </section>
      </div>

      <section className="za-product-service-strip" aria-label="Shopping benefits">
        <div><Truck size={20} /><span><strong>Fast Dispatch</strong><small>Tracked delivery options at checkout</small></span></div>
        <div><ShieldCheck size={20} /><span><strong>Secure Payments</strong><small>Safe checkout every time</small></span></div>
        <div><RotateCcw size={20} /><span><strong>Easy Returns</strong><small>Helpful replacement support</small></span></div>
        <div><LifeBuoy size={20} /><span><strong>Expert Support</strong><small>Build advice when you need it</small></span></div>
      </section>

      <ProductInfo product={product} reviews={reviews} tab={tab} onTab={setTab} />

      <section className="za-product-suggestions za-recommendations">
        <div className="za-product-section-heading">
          <div><div className="za-eyebrow">Picked for your next build</div><h2>You May Also Like</h2><p>Popular gear that builders often explore next.</p></div>
          <button className="za-link-button" onClick={() => nav.explore({ source: "popular" })}>View All <ArrowRight size={13} /></button>
        </div>
        <div className={`za-product-grid za-recommendation-grid za-product-count-${suggested.length}`}>{suggested.map((p) => <ProductCard key={p.id} product={p} />)}</div>
      </section>

      <section className="za-product-suggestions za-related-products">
        <div className="za-product-section-heading">
          <div><div className="za-eyebrow">Parts that pair well</div><h2>Related Products</h2><p>Compatible categories and useful additions for this product.</p></div>
          <button className="za-link-button" onClick={() => nav.category(top, sub)}>View All <ArrowRight size={13} /></button>
        </div>
        <div className={`za-product-grid za-related-grid za-product-count-${related.length}`}>{related.map((p) => <ProductCard key={p.id} product={p} />)}</div>
      </section>
    </>
  );
}
