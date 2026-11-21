"use client";

import { Layers3 } from "lucide-react";
import { useProducts, useStoreCatalog } from "@zeptron/data";
import { brandSummary } from "@zeptron/utils";
import { STORE_URL } from "@/lib/config";
import { Heading, LoadingBlock } from "@/components/ui";

export function Categories() {
  const { categorySections, isLoading } = useStoreCatalog();
  if (isLoading) return <LoadingBlock />;
  return (
    <>
      <Heading title="Categories & sub-categories" subtitle={`${categorySections.length} categories shown in the storefront navigation.`} />
      <div className="za-report-grid">
        {categorySections.map((section) => {
          const subs = section.items.filter((i) => i.subcategory);
          return (
            <section className="za-card" key={section.name}>
              <div className="za-card-head"><div><h2>{section.name}</h2><small>{section.description}</small></div><Layers3 size={16} /></div>
              <div className="za-card-body">
                <p className="za-subtle" style={{ marginBottom: 8 }}>{section.products.length} products · {subs.length} sub-categories</p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {subs.slice(0, 8).map((s) => <span className="za-pill za-pill-violet" key={s.key}>{s.label}</span>)}
                  {subs.length > 8 && <span className="za-subtle">+{subs.length - 8} more</span>}
                </div>
                <a className="za-link-button" style={{ marginTop: 10, display: "inline-block" }} href={`${STORE_URL}/products?source=category&category=${encodeURIComponent(section.name === "Brushless Motors" ? "Motors" : section.name)}`} target="_blank" rel="noopener noreferrer">View in store →</a>
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}

export function Brands() {
  const { data: products = [], isLoading } = useProducts();
  if (isLoading) return <LoadingBlock />;
  const brands = brandSummary(products);
  return (
    <>
      <Heading title="Brands" subtitle={`${brands.length} brands across the catalogue.`} />
      <section className="za-card">
        <div className="za-table-wrap"><table>
          <thead><tr><th>Brand</th><th>Products</th><th>Units in stock</th><th>Avg. rating</th><th>Categories</th></tr></thead>
          <tbody>{brands.map((b) => <tr key={b.brand}><td><strong>{b.brand}</strong></td><td>{b.products}</td><td>{b.stock}</td><td>★ {b.rating}</td><td>{b.categories.join(", ")}</td></tr>)}</tbody>
        </table></div>
      </section>
    </>
  );
}
