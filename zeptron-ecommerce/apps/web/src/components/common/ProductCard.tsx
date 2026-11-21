"use client";

import { Heart, Plus, Star } from "lucide-react";
import type { Product } from "@zeptron/types";
import { useCartStore, useUiStore, useWishlistStore } from "@zeptron/store";
import { formatMoney, getAvailability, getDiscountPercent, getProductBadge } from "@zeptron/utils";
import { useNav } from "@/hooks/useNav";
import { ProductVisual } from "./ProductVisual";
import { Status } from "./ui";

/** Add to cart + toast, shared by every card/button that adds a product. */
export function useAddToCart() {
  const add = useCartStore((s) => s.add);
  const showToast = useUiStore((s) => s.showToast);
  return (product: Product, quantity = 1) => {
    add(product.id, quantity);
    showToast("Boom! Added to your cart.");
  };
}

export function useToggleWishlist() {
  const toggle = useWishlistStore((s) => s.toggle);
  const showToast = useUiStore((s) => s.showToast);
  return (productId: number) => showToast(toggle(productId) ? "Saved to your wishlist." : "Removed from your wishlist.");
}

type ProductCardProps = { product: Product; badge?: string; showCatalogueDetails?: boolean };

export function ProductCard({ product, badge, showCatalogueDetails = false }: ProductCardProps) {
  const nav = useNav();
  const addToCart = useAddToCart();
  const toggleWishlist = useToggleWishlist();
  const saved = useWishlistStore((s) => s.ids.includes(product.id));
  const availability = getAvailability(product);

  return (
    <article className="za-product-card">
      <button className="za-product-click" onClick={() => nav.product(product.id)} aria-label={`View ${product.name}`}>
        <ProductVisual product={product} />
        <span className="za-card-badge">{badge ?? getProductBadge(product)}</span>
      </button>
      <div className="za-product-copy">
        <small>{product.category} · {product.brand}</small>
        <h3>{product.name}</h3>
        <div className="za-rating"><Star size={12} /><strong>{product.rating}</strong><span>({product.reviews})</span></div>
        {showCatalogueDetails && (
          <div className="za-catalog-card-details">
            <small className="za-catalog-sku">Model / SKU: {product.sku}</small>
            <div className="za-catalog-card-specs">
              {product.specs.slice(0, 3).map(([label, value]) => <span key={label}><b>{label}:</b> {value}</span>)}
            </div>
            <div className="za-catalog-stock">
              <Status>{availability}</Status>
              <small>{product.stock > 0 ? `${product.stock} available` : product.preOrder ? "Available to pre-order" : "Currently unavailable"}</small>
            </div>
          </div>
        )}
        <div className="za-product-foot">
          <div>
            <strong>{formatMoney(product.price)}</strong>
            {product.original && <small>Was {formatMoney(product.original)} · {getDiscountPercent(product.price, product.original)}% off</small>}
          </div>
          <button className="za-mini-button" onClick={() => addToCart(product)} aria-label={`Add ${product.name} to cart`}><Plus size={14} /> Add</button>
        </div>
      </div>
      <button
        className={`za-heart${saved ? " saved" : ""}`}
        onClick={() => toggleWishlist(product.id)}
        aria-label={`${saved ? "Remove" : "Add"} ${product.name} ${saved ? "from" : "to"} wishlist`}
      >
        <Heart size={15} fill={saved ? "currentColor" : "none"} />
      </button>
    </article>
  );
}
