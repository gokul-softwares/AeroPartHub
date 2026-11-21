"use client";

import { useState, type FormEvent } from "react";
import { Bell, Check, Plus } from "lucide-react";
import { useProducts, useUpdateStock } from "@zeptron/data";
import type { Product } from "@zeptron/types";
import { stockState } from "@zeptron/utils";
import { useToast } from "@/lib/useToast";
import { Heading, LoadingBlock, Modal, PageButton, Status } from "@/components/ui";

function ThresholdForm({ product, onClose, onSave }: { product: Product; onClose: () => void; onSave: (stock: number, threshold: number) => void }) {
  const [stock, setStock] = useState(product.stock);
  const [threshold, setThreshold] = useState(product.threshold);
  const submit = (event: FormEvent) => { event.preventDefault(); onSave(stock, threshold); };
  return (
    <Modal title="Update stock threshold" onClose={onClose}>
      <form className="za-form-grid" onSubmit={submit}>
        <div className="za-field full"><label>Product</label><input readOnly value={product.name} /></div>
        <div className="za-field"><label>Current available</label><input type="number" min={0} value={stock} onChange={(e) => setStock(Number(e.target.value))} /></div>
        <div className="za-field"><label>Low-stock threshold</label><input type="number" min={1} value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} /></div>
        <div className="za-field full"><PageButton primary>Save stock level <Check size={13} /></PageButton></div>
      </form>
    </Modal>
  );
}

export function Inventory() {
  const { data: products = [], isLoading } = useProducts();
  const update = useUpdateStock();
  const { toast, show } = useToast();
  const [editing, setEditing] = useState<Product | null>(null);

  const states = products.map((p) => stockState(p.stock, p.threshold));
  const count = (s: string) => states.filter((x) => x === s).length;
  const lowest = products.filter((p) => stockState(p.stock, p.threshold) !== "Available").sort((a, b) => a.stock - b.stock)[0];

  return (
    <>
      <Heading title="Inventory & alerts" subtitle="Keep stock healthy and tell customers when gear is back." />
      <div className="za-four-grid" style={{ marginBottom: 15 }}>
        {[["Available", `${count("Available")} SKUs`], ["Low stock", `${count("Low stock")} SKUs`], ["Out of stock", `${count("Out of stock")} SKUs`], ["Total units", String(products.reduce((s, p) => s + p.stock, 0))]].map(([label, value]) => (
          <div className="za-mini-stat" key={label}><small>{label}</small><strong>{value}</strong></div>
        ))}
      </div>
      {lowest && <div className="za-notice" style={{ marginBottom: 14 }}><Bell size={15} /><span>Low-stock alert: <strong>{lowest.name}</strong> has {lowest.stock} in stock, threshold {lowest.threshold}.</span></div>}
      <section className="za-card">
        <div className="za-card-head"><div><h2>Stock levels</h2><small>Adjust counts or thresholds. Changes apply to the storefront.</small></div></div>
        {isLoading ? <LoadingBlock /> : (
          <div className="za-table-wrap">
            <table>
              <thead><tr><th>Product</th><th>On hand</th><th>Threshold</th><th>State</th><th>Actions</th></tr></thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id}>
                    <td><div className="za-thumb-copy"><strong>{p.name}</strong><small>{p.sku}</small></div></td>
                    <td><strong>{p.stock}</strong> units</td>
                    <td>{p.threshold}</td>
                    <td><Status>{stockState(p.stock, p.threshold)}</Status></td>
                    <td><div className="za-inline-actions">
                      <button className="za-mini-button" onClick={() => update.mutate({ productId: p.id, stock: p.stock + 10 }, { onSuccess: () => show(`+10 units added to ${p.sku}.`) })}><Plus size={12} /> +10</button>
                      <button className="za-mini-button" onClick={() => setEditing(p)}>Edit threshold</button>
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {editing && <ThresholdForm product={editing} onClose={() => setEditing(null)} onSave={(stock, threshold) => update.mutate({ productId: editing.id, stock, threshold }, { onSuccess: () => { setEditing(null); show("Stock level updated."); } })} />}
      {toast}
    </>
  );
}
