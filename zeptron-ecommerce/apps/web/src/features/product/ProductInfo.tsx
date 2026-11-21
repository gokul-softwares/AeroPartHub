"use client";

import { useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, Check, Plus, RotateCcw, ShieldCheck, Star, Truck, X } from "lucide-react";
import type { Product, Review } from "@zeptron/types";
import { useUiStore } from "@zeptron/store";
import { RATING_DISTRIBUTION } from "@zeptron/utils";
import { PageButton } from "@/components/common/ui";

export type InfoTab = "details" | "specifications" | "reviews" | "shipping";

const TABS: { id: InfoTab; label: string }[] = [
  { id: "details", label: "Product Details" },
  { id: "specifications", label: "Specifications" },
  { id: "reviews", label: "Ratings & Reviews" },
  { id: "shipping", label: "Shipping & Returns" },
];

const photoSrc = (src: string) => `/images/${src}`;

function applicationsFor(product: Product) {
  if (product.type === "drone") return ["FPV flight and freestyle builds", "Practice and field sessions", "Custom aircraft projects"];
  if (product.type === "battery") return ["Compatible RC and drone builds", "Bench testing and field use", "Replacement or spare power"];
  return ["Workshop builds and upgrades", "Compatible hobby electronics", "Replacement and maintenance"];
}

/* ───────────── Tab bodies ───────────── */

function Overview({ product }: { product: Product }) {
  return (
    <div className="za-product-overview">
      <div>
        <div className="za-eyebrow">Made for your workbench</div>
        <h3>Product overview</h3>
        <p data-testid="text-product-overview-description">
          {product.description || `${product.name} is built for reliable performance. Review the specifications before pairing it with other components, and contact our build desk if you need compatibility advice.`}
        </p>
        <h4>Product applications</h4>
        <ul>{applicationsFor(product).map((a) => <li key={a}>{a}</li>)}</ul>
        <h4>What’s included</h4>
        <p>Core product, setup guidance and manufacturer documentation. Exact in-box accessories may vary by product batch.</p>
        <h4>Before your first build</h4>
        <p>Check connector type, available mounting space and power requirements against the rest of your setup. Keep the product documentation nearby during assembly.</p>
      </div>
      <aside>
        <div className="za-eyebrow">Key features</div>
        <div className="za-product-feature-list">
          {product.specs.slice(0, 4).map(([label, value]) => (
            <div key={label}><Check size={14} /><span><small>{label}</small><strong>{value}</strong></span></div>
          ))}
        </div>
        {product.type === "drone" && (
          <div className="za-notice" style={{ marginTop: 15 }}><ShieldCheck size={15} /><span>Check current DGCA guidance, airspace restrictions and local permissions before flying.</span></div>
        )}
      </aside>
    </div>
  );
}

function Specifications({ product }: { product: Product }) {
  const rows: [string, string][] = [
    ...product.specs,
    ["Model / SKU", product.sku],
    ["Brand", product.brand],
    ["Category", product.category],
    ["Availability", product.stock > 0 ? `${product.stock} in stock` : "Pre-order"],
  ];
  return (
    <div className="za-product-specification-table">
      {rows.map(([label, value]) => <div className="za-product-specification-row" key={label}><span>{label}</span><strong>{value}</strong></div>)}
    </div>
  );
}

function Shipping() {
  return (
    <div className="za-product-shipping-grid">
      <article><Truck size={20} /><h3>Delivery</h3><p>Standard DTDC shipping across serviceable Indian pincodes. Delivery timing is confirmed after checking your location.</p></article>
      <article><RotateCcw size={20} /><h3>Replacement support</h3><p>If an item arrives damaged or has a covered issue, contact support for guidance on the replacement process.</p></article>
      <article><ShieldCheck size={20} /><h3>Warranty &amp; care</h3><p>Manufacturer coverage and care guidance vary by product. Check the package documentation or contact our support team.</p></article>
    </div>
  );
}

function Reviews({ product, reviews, onOpen, onOpenPhoto }: {
  product: Product; reviews: Review[]; onOpen: (id: string) => void; onOpenPhoto: (reviewId: string, index: number) => void;
}) {
  const showToast = useUiStore((s) => s.showToast);
  return (
    <div className="za-product-reviews-panel">
      <div className="za-review-score">
        <strong>{product.rating.toFixed(1)}</strong>
        <div><span className="za-review-stars">★★★★★</span><small>{product.reviews} customer reviews</small></div>
      </div>
      <div className="za-rating-distribution">
        {[5, 4, 3, 2, 1].map((rating, index) => (
          <div key={rating}><span>{rating} stars</span><i><b style={{ width: `${RATING_DISTRIBUTION[index]}%` }} /></i><small>{RATING_DISTRIBUTION[index]}%</small></div>
        ))}
      </div>
      <div className="za-review-list">
        {reviews.map((review) => (
          <article className="za-review-card" key={review.id}>
            <button type="button" className="za-review-main" onClick={() => onOpen(review.id)} aria-label={`Read ${review.author}'s review`}>
              <span className="za-review-author-row">
                <span className="za-review-avatar">{review.initials}</span>
                <span className="za-review-author-copy"><strong>{review.author}</strong><small>{review.verified ? "Verified purchase" : "Customer review"} · {review.date}</small></span>
                <span className="za-review-rating"><Star size={12} fill="currentColor" /> {review.rating.toFixed(1)}</span>
              </span>
              <strong className="za-review-title">{review.title}</strong>
              <span className="za-review-excerpt">{review.body}</span>
              <span className="za-review-open">Read full review <ArrowRight size={12} /></span>
            </button>
            {!!review.photos.length && (
              <div className="za-review-photo-strip" aria-label={`${review.photos.length} customer photos`}>
                {review.photos.map((photo, index) => (
                  <button type="button" key={photo.src} aria-label={`View customer photo ${index + 1}`} onClick={() => onOpenPhoto(review.id, index)}><img src={photoSrc(photo.src)} alt={photo.alt} /></button>
                ))}
              </div>
            )}
          </article>
        ))}
        <PageButton onClick={() => showToast("Reviews are available to verified purchasers.")}>Write a review <Plus size={13} /></PageButton>
      </div>
    </div>
  );
}

/* ───────────── Section with tabs + review dialogs ───────────── */

export function ProductInfo({ product, reviews, tab, onTab }: { product: Product; reviews: Review[]; tab: InfoTab; onTab: (tab: InfoTab) => void }) {
  const [activeReviewId, setActiveReviewId] = useState<string | null>(null);
  const [photoIndex, setPhotoIndex] = useState<number | null>(null);
  const activeReview = reviews.find((r) => r.id === activeReviewId) ?? null;
  const photos = activeReview?.photos ?? [];
  const stepPhoto = (delta: number) => setPhotoIndex((i) => (i === null ? 0 : (i + delta + photos.length) % photos.length));

  return (
    <>
      <section className="za-product-information" id="product-information">
        <div className="za-product-info-heading"><div><div className="za-eyebrow">Everything you need to know</div><h2>Product information</h2></div></div>
        <div className="za-product-info-tabs" role="tablist" aria-label="Product information">
          {TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "active" : ""} onClick={() => onTab(t.id)}>{t.label}</button>)}
        </div>
        <div className="za-product-info-content" role="tabpanel">
          {tab === "specifications" && <Specifications product={product} />}
          {tab === "reviews" && <Reviews product={product} reviews={reviews} onOpen={(id) => { setPhotoIndex(null); setActiveReviewId(id); }} onOpenPhoto={(id, index) => { setActiveReviewId(id); setPhotoIndex(index); }} />}
          {tab === "shipping" && <Shipping />}
          {tab === "details" && <Overview product={product} />}
        </div>
      </section>

      {activeReview && (
        <div className="za-review-modal-backdrop" role="presentation" onClick={() => setActiveReviewId(null)} onKeyDown={(e) => { if (e.key === "Escape") setActiveReviewId(null); }}>
          <section className="za-review-modal" role="dialog" aria-modal="true" aria-labelledby="za-review-modal-title" onClick={(e) => e.stopPropagation()}>
            <header className="za-review-modal-header">
              <div className="za-review-modal-author">
                <span className="za-review-avatar">{activeReview.initials}</span>
                <span><strong>{activeReview.author}</strong><small>{activeReview.verified ? "Verified purchase" : "Customer review"} · {activeReview.date}</small></span>
              </div>
              <button type="button" className="za-review-modal-close" aria-label="Close review" onClick={() => setActiveReviewId(null)}><X size={19} /></button>
            </header>
            <div className="za-review-modal-rating"><span className="za-review-stars">★★★★★</span><strong>{activeReview.rating.toFixed(1)} / 5</strong></div>
            <h2 id="za-review-modal-title">{activeReview.title}</h2>
            <p className="za-review-modal-body">{activeReview.body}</p>
            {!!photos.length && (
              <div className="za-review-modal-photos">
                <strong>Customer photos</strong>
                <div>{photos.map((photo, index) => <button type="button" key={photo.src} aria-label={`Open customer photo ${index + 1}`} onClick={() => setPhotoIndex(index)}><img src={photoSrc(photo.src)} alt={photo.alt} /></button>)}</div>
              </div>
            )}
          </section>
        </div>
      )}

      {activeReview && photoIndex !== null && photos[photoIndex] && (
        <div
          className="za-review-photo-viewer" role="dialog" aria-modal="true" aria-label="Customer review photo viewer" tabIndex={-1} ref={(el) => el?.focus()}
          onClick={() => setPhotoIndex(null)}
          onKeyDown={(e) => { if (e.key === "Escape") setPhotoIndex(null); if (e.key === "ArrowLeft") stepPhoto(-1); if (e.key === "ArrowRight") stepPhoto(1); }}
        >
          <div className="za-review-photo-viewer-top"><span>{activeReview.author} · Customer photo</span><button type="button" aria-label="Close photo viewer" onClick={() => setPhotoIndex(null)}><X size={20} /></button></div>
          <button type="button" className="za-review-photo-prev" aria-label="Previous customer photo" onClick={(e) => { e.stopPropagation(); stepPhoto(-1); }}><ChevronLeft size={24} /></button>
          <img className="za-review-photo-full" src={photoSrc(photos[photoIndex].src)} alt={photos[photoIndex].alt} onClick={(e) => e.stopPropagation()} />
          <button type="button" className="za-review-photo-next" aria-label="Next customer photo" onClick={(e) => { e.stopPropagation(); stepPhoto(1); }}><ChevronRight size={24} /></button>
          <div className="za-review-photo-viewer-bottom"><span>{photos[photoIndex].alt}</span><small>{photoIndex + 1} / {photos.length}</small></div>
        </div>
      )}
    </>
  );
}
