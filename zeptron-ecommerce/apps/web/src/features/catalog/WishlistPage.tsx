"use client";

import { ArrowRight, Heart } from "lucide-react";
import { useWishlistStore } from "@zeptron/store";
import { Heading, LoadingBlock, PageButton } from "@/components/common/ui";
import { ProductCard } from "@/components/common/ProductCard";
import { useNav } from "@/hooks/useNav";
import { useStoreCatalog } from "@/hooks/useStoreCatalog";

export function WishlistPage() {
  const nav = useNav();
  const ids = useWishlistStore((s) => s.ids);
  const { products, isLoading } = useStoreCatalog();
  const saved = products.filter((p) => ids.includes(p.id));

  return (
    <>
      <Heading title="Your wishlist" subtitle="The gear you’ve saved for a future build." />
      {isLoading ? <LoadingBlock label="Loading your wishlist…" /> : saved.length ? (
        <div className="za-product-grid">{saved.map((product) => <ProductCard key={product.id} product={product} />)}</div>
      ) : (
        <div className="za-empty">
          <Heart size={23} /><strong>No saved gear yet.</strong>Keep a useful part close by with the heart button.
          <PageButton primary onClick={() => nav.explore({ source: "browse" })}>Browse the workshop <ArrowRight size={13} /></PageButton>
        </div>
      )}
    </>
  );
}
