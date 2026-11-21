"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Heart, Maximize2, X } from "lucide-react";
import type { Product } from "@zeptron/types";
import { useWishlistStore } from "@zeptron/store";
import { ProductVisual } from "@/components/common/ProductVisual";
import { useToggleWishlist } from "@/components/common/ProductCard";

const POSITIONS = ["67% center", "58% 46%", "74% 48%", "62% 56%"];

/** Drone products use the hero photo cropped four ways; other types show their product visual. */
function Frame({ product, index, large = false }: { product: Product; index: number; large?: boolean }) {
  return product.type === "drone"
    ? <img className="za-detail-product-photo" src="/images/zeptron-hero.jpg" alt={large ? product.name : ""} style={{ objectPosition: POSITIONS[index] }} />
    : <ProductVisual product={product} large />;
}

export function ProductGallery({ product }: { product: Product }) {
  const [selected, setSelected] = useState(0);
  const [zoom, setZoom] = useState({ x: 50, y: 50 });
  const [fullscreen, setFullscreen] = useState(false);
  const saved = useWishlistStore((s) => s.ids.includes(product.id));
  const toggleWishlist = useToggleWishlist();

  return (
    <>
      <section className="za-product-gallery">
        <div className="za-product-gallery-layout">
          <div className="za-gallery-thumbs" aria-label="Product image gallery">
            {POSITIONS.map((position, i) => (
              <button key={i} className={selected === i ? "selected" : ""} aria-label={`Show product image ${i + 1}`} onClick={() => setSelected(i)}>
                {product.type === "drone"
                  ? <img className="za-gallery-thumb-image" src="/images/zeptron-hero.jpg" alt="" style={{ objectPosition: position }} />
                  : <ProductVisual product={product} />}
              </button>
            ))}
          </div>
          <div
            className="za-product-large" tabIndex={0} aria-label={`Product image for ${product.name}`}
            onMouseMove={(event) => {
              const b = event.currentTarget.getBoundingClientRect();
              setZoom({ x: Math.max(0, Math.min(100, ((event.clientX - b.left) / b.width) * 100)), y: Math.max(0, Math.min(100, ((event.clientY - b.top) / b.height) * 100)) });
            }}
          >
            <Frame product={product} index={selected} large />
            <button className="za-gallery-wishlist" aria-label={saved ? "Remove from wishlist" : "Add to wishlist"} onClick={() => toggleWishlist(product.id)}><Heart size={17} fill={saved ? "currentColor" : "none"} /></button>
            <button className="za-gallery-expand" aria-label="View image full screen" onClick={() => setFullscreen(true)}><Maximize2 size={16} /></button>
            <div className="za-image-zoom-popup" aria-hidden="true">
              <div className="za-image-zoom-content" style={{ left: `${50 - zoom.x * 2}%`, top: `${50 - zoom.y * 2}%` }}><Frame product={product} index={selected} /></div>
            </div>
          </div>
        </div>
      </section>

      {fullscreen && (
        <div className="za-gallery-lightbox" role="dialog" aria-modal="true" aria-label={`${product.name} image viewer`} tabIndex={-1} ref={(el) => el?.focus()}
          onClick={() => setFullscreen(false)} onKeyDown={(e) => { if (e.key === "Escape") setFullscreen(false); }}>
          <button className="za-gallery-lightbox-close" aria-label="Close image viewer" onClick={() => setFullscreen(false)}><X size={21} /></button>
          <button className="za-gallery-lightbox-prev" aria-label="Previous product image" onClick={(e) => { e.stopPropagation(); setSelected((i) => (i + POSITIONS.length - 1) % POSITIONS.length); }}><ChevronLeft size={22} /></button>
          {product.type === "drone"
            ? <img className="za-gallery-lightbox-image" src="/images/zeptron-hero.jpg" alt={product.name} style={{ objectPosition: POSITIONS[selected] }} onClick={(e) => e.stopPropagation()} />
            : <div className="za-gallery-lightbox-visual" onClick={(e) => e.stopPropagation()}><ProductVisual product={product} large /></div>}
          <button className="za-gallery-lightbox-next" aria-label="Next product image" onClick={(e) => { e.stopPropagation(); setSelected((i) => (i + 1) % POSITIONS.length); }}><ChevronRight size={22} /></button>
        </div>
      )}
    </>
  );
}
