import { useState } from "react";
import { CheckCircle2, RefreshCw, Search } from "lucide-react";
import type { KnowledgeChange } from "./knowledgeSyncModel";

type Props = {
  changes: KnowledgeChange[];
  indexedCount: number;
  lastSync: string;
  hasSynced: boolean;
};

export function KnowledgeSync({ changes, indexedCount, lastSync, hasSynced }: Props) {
  const [filter, setFilter] = useState("All changes");
  const [search, setSearch] = useState("");
  const counts = {
    New: changes.filter(change => change.kind === "New").length,
    Updated: changes.filter(change => change.kind === "Updated").length,
    Removed: changes.filter(change => change.kind === "Removed").length,
  };
  const visible = changes.filter(({ product, kind }) =>
    (filter === "All changes" || filter === kind) &&
    `${product.name} ${product.sku}`.toLowerCase().includes(search.toLowerCase()));
  return <div style={{ display: "grid", gap: 14 }}>
    <section className="za-card">
      <div className="za-card-head">
          <div><h2>Catalogue product sync</h2><small>Most recent sync · {lastSync}</small></div>
        <span className={`za-pill ${changes.length ? "violet" : "success"}`}>
          {changes.length ? <RefreshCw size={11}/> : <CheckCircle2 size={11}/>}
          {changes.length ? `${changes.length} pending changes` : "Up to date"}
        </span>
      </div>
      <div className="za-card-body">
        <p>Review exactly which catalogue products will be added, updated or removed from the product index before syncing.</p>
        <div className="za-detail-list">
          <div><span>Last indexed products</span><b>{indexedCount} catalogue records</b></div>
          <div><span>Current status</span><b>{changes.length ? "Ready for review and sync" : "No changes pending"}</b></div>
          <div><span>Sync method</span><b>Manual · all pending changes</b></div>
          <div><span>Environment</span><b>UI prototype · simulated sync</b></div>
        </div>
        {!hasSynced && <p className="za-subtle" style={{ fontSize: 10, marginBottom: 0 }}>
          The initial queue compares this catalogue with a sample previously indexed snapshot. Further catalogue edits update this queue automatically.
        </p>}
      </div>
    </section>
    <div className="za-grid-3">
      {(["New", "Updated", "Removed"] as const).map(kind =>
        <button type="button" className="za-kpi" key={kind} onClick={() => setFilter(filter === kind ? "All changes" : kind)}
          aria-pressed={filter === kind} style={filter === kind ? { borderColor: "#7925df" } : undefined}>
          <span className="za-kpi-label">{kind === "New" ? "Newly created products" : `${kind} products`}</span>
          <strong>{counts[kind]}</strong>
          <small>{kind === "New" ? "Add new product knowledge" : kind === "Updated" ? "Replace changed product information" : "Remove outdated product knowledge"}</small>
        </button>)}
    </div>
    <section className="za-card">
      <div className="za-card-head"><div><h2>Products pending sync</h2><small>Changes since the last indexed snapshot</small></div></div>
      <div className="za-table-tools">
        <label className="za-filter-input"><Search size={13}/><input aria-label="Search pending products" placeholder="Search product or SKU" value={search} onChange={event => setSearch(event.target.value)}/></label>
        <select className="za-select" aria-label="Change type" value={filter} onChange={event => setFilter(event.target.value)}>
          <option>All changes</option><option>New</option><option>Updated</option><option>Removed</option>
        </select>
        <span className="za-subtle" style={{ fontSize: 10 }}>{visible.length} of {changes.length} pending products</span>
      </div>
      {visible.length ? <div className="za-table-wrap"><table className="za-table">
        <thead><tr><th>Product</th><th>Change</th><th>Changes to sync</th><th>Index action</th></tr></thead>
        <tbody>{visible.map(({ product, kind, fields }) => <tr key={String(product.id)}>
          <td data-label="Product"><div style={{ minWidth: 0 }}><b>{String(product.name)}</b><div className="za-subtle" style={{ marginTop: 5 }}>{String(product.sku)} · {String(product.category)}</div></div></td>
          <td data-label="Change"><span className={`za-pill ${kind === "New" ? "success" : kind === "Updated" ? "violet" : "danger"}`}>{kind}</span></td>
          <td data-label="Changes to sync">
            {kind === "Updated" ? <details style={{ maxWidth: 330, overflowWrap: "anywhere" }}>
              <summary style={{ cursor: "pointer" }}>{fields.map(field => field.label).join(", ")}</summary>
              {fields.map(field => <div key={field.label} style={{ marginTop: 10, lineHeight: 1.6 }}>
                <b>{field.label}</b><div><span className="za-subtle">Indexed: </span>{field.before}</div><div><span className="za-subtle">Current: </span>{field.after}</div>
              </div>)}
            </details> : kind === "New" ? "Name, description, specifications, price and availability" : "Product no longer exists in the catalogue"}
          </td>
          <td data-label="Index action">{kind === "New" ? "Index new product" : kind === "Updated" ? "Update product index" : "Remove product from index"}</td>
        </tr>)}</tbody>
      </table></div> : <div className="za-empty">
        <CheckCircle2 size={24}/><strong>{changes.length ? "No matching products" : "All product knowledge is up to date"}</strong>
        <p>{changes.length ? "Try another search or change type." : "New catalogue edits will appear here before the next sync."}</p>
        {!!changes.length && <button className="za-btn" onClick={() => { setFilter("All changes"); setSearch(""); }}>Clear filters</button>}
      </div>}
      <div className="za-card-body"><small className="za-subtle">Removed products leave the product index only. Sync does not delete or modify catalogue records. Stopped and out-of-stock products are synced as availability updates.</small></div>
    </section>
  </div>;
}
