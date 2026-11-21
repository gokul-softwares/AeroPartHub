"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Check, Upload } from "lucide-react";
import { useImportProducts, useIncomingStock, useProducts, useRecordIncomingStock } from "@zeptron/data";
import { BULK_CSV_SAMPLE, demandReport, parseProductCsv, stockState } from "@zeptron/utils";
import { useToast } from "@/lib/useToast";
import { Heading, LoadingBlock, PageButton, Status } from "@/components/ui";

export function BulkUpload() {
  const { data: products = [] } = useProducts();
  const importer = useImportProducts();
  const { toast, show } = useToast();
  const [text, setText] = useState("");
  const [result, setResult] = useState<ReturnType<typeof parseProductCsv> | null>(null);
  const validate = () => setResult(parseProductCsv(text, products.map((p) => p.sku)));
  return (
    <>
      <Heading title="Bulk upload" subtitle="Paste a product CSV. Rows are validated before anything is imported." />
      <section className="za-card"><div className="za-card-body">
        <div className="za-field"><label>Product CSV</label><textarea style={{ minHeight: 160, fontFamily: "monospace", fontSize: 11 }} value={text} onChange={(e) => { setText(e.target.value); setResult(null); }} placeholder="name,sku,category,basePrice,gstRate,stock,description,specs" /></div>
        <small className="za-subtle">Columns: name, sku, category, basePrice, gstRate, stock, description, specs (separate specs with |, e.g. Frame: 5-inch|Motor KV: 1750KV).</small>
        <div className="za-inline-actions" style={{ marginTop: 12 }}>
          <PageButton onClick={() => { setText(BULK_CSV_SAMPLE); setResult(null); }}><Upload size={13} /> Load sample</PageButton>
          <PageButton primary onClick={validate}>Validate rows</PageButton>
        </div>
        {result && (
          <div style={{ marginTop: 14 }}>
            <div className={`za-notice`}><Check size={14} /><span>{result.rows.length} valid row(s), {result.errors.length} error(s).</span></div>
            {result.errors.length > 0 && <ul style={{ marginTop: 8, color: "#a0494b", fontSize: 12, listStyle: "disc", paddingLeft: 18 }}>{result.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
            {result.rows.length > 0 && result.errors.length === 0 && (
              <div style={{ marginTop: 10 }}><PageButton primary onClick={() => importer.mutate(result.rows, { onSuccess: (n) => { show(`${n} products imported.`); setText(""); setResult(null); } })}>Import {result.rows.length} products</PageButton></div>
            )}
          </div>
        )}
      </div></section>
      {toast}
    </>
  );
}

export function IncomingStock() {
  const { data: products = [] } = useProducts();
  const { data: history = [], isLoading } = useIncomingStock();
  const record = useRecordIncomingStock();
  const { toast, show } = useToast();
  const [productId, setProductId] = useState(0);
  const [quantity, setQuantity] = useState("10");
  const [supplier, setSupplier] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const id = productId || products[0]?.id;
    if (!id || !(Number(quantity) > 0) || !supplier.trim()) return show("Choose a product, a quantity above zero and a supplier.");
    record.mutate({ productId: id, quantity: Number(quantity), supplier: supplier.trim() }, { onSuccess: (r) => { show(`${r.quantity} units added to ${r.productName}.`); setSupplier(""); } });
  };
  return (
    <>
      <Heading title="Incoming stock" subtitle="Record deliveries from suppliers. Stock levels update immediately." />
      <section className="za-card"><div className="za-card-head"><h2>Record a delivery</h2></div>
        <form className="za-card-body za-form-grid" onSubmit={submit}>
          <div className="za-field full"><label>Product</label><select value={productId || products[0]?.id || 0} onChange={(e) => setProductId(Number(e.target.value))}>{products.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.stock} on hand</option>)}</select></div>
          <div className="za-field"><label>Quantity received</label><input type="number" min={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} /></div>
          <div className="za-field"><label>Supplier</label><input value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="Supplier name" /></div>
          <div className="za-field full"><PageButton primary>Record incoming stock <Check size={13} /></PageButton></div>
        </form>
      </section>
      <section className="za-card" style={{ marginTop: 14 }}>
        <div className="za-card-head"><h2>Receipts</h2><small>{history.length} recorded</small></div>
        {isLoading ? <LoadingBlock /> : <div className="za-table-wrap"><table>
          <thead><tr><th>Date</th><th>Product</th><th>Quantity</th><th>Supplier</th></tr></thead>
          <tbody>{history.map((h) => <tr key={h.id}><td>{h.at}</td><td><strong>{h.productName}</strong></td><td>+{h.quantity}</td><td>{h.supplier}</td></tr>)}</tbody>
        </table></div>}
      </section>
      {toast}
    </>
  );
}

export function Alerts() {
  const { data: products = [], isLoading } = useProducts();
  const [acknowledged, setAcknowledged] = useState<number[]>([]);
  const { toast, show } = useToast();
  const alerts = products.filter((p) => stockState(p.stock, p.threshold) !== "Available").sort((a, b) => a.stock - b.stock);
  return (
    <>
      <Heading title="Alerts" subtitle={`${alerts.filter((a) => !acknowledged.includes(a.id)).length} products need attention.`} />
      <section className="za-card">
        {isLoading ? <LoadingBlock /> : <div className="za-table-wrap"><table>
          <thead><tr><th>Product</th><th>On hand</th><th>Threshold</th><th>State</th><th>Actions</th></tr></thead>
          <tbody>{alerts.map((p) => (
            <tr key={p.id} style={{ opacity: acknowledged.includes(p.id) ? 0.5 : 1 }}>
              <td><strong>{p.name}</strong><small className="za-cell-sub">{p.sku}</small></td><td>{p.stock}</td><td>{p.threshold}</td><td><Status>{stockState(p.stock, p.threshold)}</Status></td>
              <td><div className="za-inline-actions"><Link className="za-mini-button" href="/incoming-stock">Record stock</Link><button className="za-mini-button" onClick={() => { setAcknowledged((a) => [...a, p.id]); show(`Alert for ${p.sku} acknowledged.`); }}>Acknowledge</button></div></td>
            </tr>
          ))}</tbody>
        </table></div>}
      </section>
      {toast}
    </>
  );
}

export function Demand() {
  const { data: products = [], isLoading } = useProducts();
  if (isLoading) return <LoadingBlock />;
  const rows = demandReport(products);
  return (
    <>
      <Heading title="Demand" subtitle="Estimated sales velocity, days of cover and reorder suggestions (modelled from popularity until live sales data exists)." />
      <section className="za-card"><div className="za-table-wrap"><table>
        <thead><tr><th>Product</th><th>On hand</th><th>Velocity / day</th><th>Days of cover</th><th>Reorder suggestion</th></tr></thead>
        <tbody>{rows.slice(0, 30).map((r) => <tr key={r.product.id}><td><strong>{r.product.name}</strong><small className="za-cell-sub">{r.product.sku}</small></td><td>{r.product.stock}</td><td>{r.velocity}</td><td>{r.daysOfCover}</td><td>{r.reorder > 0 ? <Status>{`Order ${r.reorder}`}</Status> : "—"}</td></tr>)}</tbody>
      </table></div></section>
    </>
  );
}
