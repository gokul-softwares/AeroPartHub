"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { Check, Plus, Search } from "lucide-react";
import { useProducts, useSaveProduct } from "@zeptron/data";
import { LEGACY_CATEGORY_ORDER } from "@zeptron/mock-data";
import type { Product, ProductType } from "@zeptron/types";
import { formatMoney, formatMoneyWithPaise, stockState } from "@zeptron/utils";
import { STORE_URL } from "@/lib/config";
import { useToast } from "@/lib/useToast";
import { Heading, LoadingBlock, Modal, PageButton, ProductThumb, Status } from "@/components/ui";

const CATEGORIES = LEGACY_CATEGORY_ORDER.filter((c) => c !== "Life's Deals");
const TYPE_BY_CATEGORY: Record<string, ProductType> = { Drones: "drone", Batteries: "battery", Motors: "motor", Chargers: "charger", "Power Modules": "module", "Technical Toys": "toy" };

function ProductForm({ product, onClose, onSave }: { product: Product | null; onClose: () => void; onSave: (p: Product) => void }) {
  const gst0 = product?.gstRate ?? 18;
  const [name, setName] = useState(product?.name ?? "");
  const [sku, setSku] = useState(product?.sku ?? "");
  const [category, setCategory] = useState(product?.category ?? CATEGORIES[0]);
  const [base, setBase] = useState(product ? String(product.basePrice ?? Math.round((product.price / (1 + gst0 / 100)) * 100) / 100) : "");
  const [gst, setGst] = useState(String(gst0));
  const [stock, setStock] = useState(product?.stock ?? 15);
  const [description, setDescription] = useState(product?.description ?? "");
  const [specs, setSpecs] = useState(product?.specs.map(([l, v]) => `${l}: ${v}`).join("\n") ?? "");
  const [error, setError] = useState("");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const basePrice = Number(base);
    const gstRate = Number(gst);
    const parsedSpecs = specs.split("\n").map((l) => l.trim()).filter(Boolean).map((line): [string, string] => {
      const i = line.indexOf(":");
      return i > 0 ? [line.slice(0, i).trim(), line.slice(i + 1).trim()] : ["Specification", line];
    });
    if (!name.trim() || !sku.trim() || !(basePrice > 0) || !Number.isFinite(gstRate) || gstRate < 0 || gstRate > 100 || !description.trim() || !parsedSpecs.length) {
      return setError("Complete the name, SKU, description, specifications, base price and a valid GST rate.");
    }
    const price = Math.round((basePrice * (1 + gstRate / 100) + Number.EPSILON) * 100) / 100;
    onSave({
      rating: 0, reviews: 0, threshold: 5, brand: "AeroPartHub Select",
      ...(product ?? {}),
      id: product?.id ?? 0, name: name.trim(), sku: sku.trim().toUpperCase(), category, basePrice, gstRate, price,
      description: description.trim(), stock, specs: parsedSpecs,
      type: TYPE_BY_CATEGORY[category] ?? product?.type ?? "module",
    });
  };

  return (
    <Modal title={product ? "Edit product" : "Add a product"} onClose={onClose}>
      <form className="za-form-grid" onSubmit={submit}>
        <div className="za-field full"><label>Product name<input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Product name" /></label></div>
        <div className="za-field"><label>SKU<input required value={sku} onChange={(e) => setSku(e.target.value)} placeholder="SKU-001" /></label></div>
        <div className="za-field"><label>Category<select value={category} onChange={(e) => setCategory(e.target.value)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label></div>
        <div className="za-field"><label>Base price before GST · INR<input required type="number" min="0.01" step="0.01" value={base} onChange={(e) => setBase(e.target.value)} /></label></div>
        <div className="za-field"><label>GST rate · %<input required type="number" min="0" max="100" step="0.01" value={gst} onChange={(e) => setGst(e.target.value)} /></label></div>
        <div className="za-field"><label>Available stock<input required type="number" min={0} value={stock} onChange={(e) => setStock(Number(e.target.value))} /></label></div>
        <div className="za-field full"><label>Product description<textarea required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Shown on the customer product page." /></label></div>
        <div className="za-field full"><label>Specifications · one per line<textarea required value={specs} onChange={(e) => setSpecs(e.target.value)} placeholder={"Frame: 5-inch carbon fibre\nMotor KV: 1750KV"} /></label><small>Use “Name: value” for each specification.</small></div>
        <div className="za-notice full">Customer price with GST: <strong>{formatMoneyWithPaise(Math.max(0, Number(base) || 0) * (1 + (Number(gst) || 0) / 100))}</strong></div>
        {error && <div className="za-notice full" role="alert" style={{ color: "#a0494b" }}>{error}</div>}
        <PageButton primary>{product ? "Save product" : "Add to catalogue"} <Check size={13} /></PageButton>
      </form>
    </Modal>
  );
}

export function Products() {
  const { data: products = [], isLoading } = useProducts();
  const save = useSaveProduct();
  const { toast, show } = useToast();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All gear");
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const openNew = useSearchParams().get("new") === "1";
  useEffect(() => { if (openNew) setEditing("new"); }, [openNew]);

  const filtered = useMemo(() => products.filter((p) => {
    const text = `${p.name} ${p.brand} ${p.sku} ${p.specs.flat().join(" ")}`.toLowerCase();
    return text.includes(query.toLowerCase().trim()) && (category === "All gear" || p.category === category);
  }), [products, query, category]);

  return (
    <>
      <Heading title="Products & categories" subtitle={`${products.length} active SKUs · changes appear in the storefront`} actions={<PageButton primary onClick={() => setEditing("new")}><Plus size={13} /> Add product</PageButton>} />
      <div className="za-catalog-controls">
        <label className="za-catalog-search"><Search size={14} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by product, brand, SKU, or technical spec" /></label>
        <select className="za-sort" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by category"><option>All gear</option>{[...new Set(products.map((p) => p.category))].map((c) => <option key={c}>{c}</option>)}</select>
      </div>
      <section className="za-card">
        <div className="za-card-head"><div><h2>Product catalogue</h2><small>{filtered.length} products match this view</small></div></div>
        {isLoading ? <LoadingBlock /> : (
          <div className="za-table-wrap">
            <table>
              <thead><tr><th>Product</th><th>SKU / category</th><th>Price</th><th>Stock</th><th>Storefront</th><th>Actions</th></tr></thead>
              <tbody>
                {filtered.map((p) => (
                  <tr key={p.id}>
                    <td><div className="za-item-cell"><span className="za-thumb"><ProductThumb product={p} /></span><span className="za-thumb-copy"><strong>{p.name}</strong><small>{p.brand}{p.bestSeller ? " · Best seller" : ""}</small></span></div></td>
                    <td><strong>{p.sku}</strong><small className="za-cell-sub">{p.category}</small></td>
                    <td>{formatMoney(p.price)}{p.original && <small className="za-cell-sub">Was {formatMoney(p.original)}</small>}</td>
                    <td><Status>{stockState(p.stock, p.threshold)}</Status><small className="za-cell-sub">{p.stock} units</small></td>
                    <td><Status>{p.preOrder ? "Pre-order" : "Published"}</Status></td>
                    <td><div className="za-inline-actions"><button className="za-mini-button" onClick={() => setEditing(p)}>Edit</button><a className="za-mini-button" href={`${STORE_URL}/products/${p.id}`} target="_blank" rel="noopener noreferrer">Preview</a></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {editing && (
        <ProductForm
          product={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSave={(p) => save.mutate(p, { onSuccess: () => { setEditing(null); show(p.id ? "Product updated in the catalogue." : "Product added to the catalogue."); } })}
        />
      )}
      {toast}
    </>
  );
}
