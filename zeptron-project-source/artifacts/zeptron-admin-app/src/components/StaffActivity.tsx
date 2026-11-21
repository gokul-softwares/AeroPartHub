import { useMemo, useState, useSyncExternalStore } from "react";
import { Activity, Clock3, Search, ShieldCheck } from "lucide-react";
import { getAuditEvents, subscribeAudit } from "./auditStore";
import type { AuditEvent } from "./auditStore";

function formatTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(date) + " IST";
}
export function StaffActivity() {
  const events = useSyncExternalStore(subscribeAudit, getAuditEvents, getAuditEvents);
  const [selected, setSelected] = useState<AuditEvent | null>(null);
  const [query, setQuery] = useState("");
  const [module, setModule] = useState("All modules");
  const modules = useMemo(() => ["All modules", ...Array.from(new Set(events.map((event) => event.module)))], [events]);
  const filtered = events.filter((event) => (module === "All modules" || event.module === module) &&
    `${event.actor.name} ${event.actor.id} ${event.action} ${event.entity} ${event.reference}`.toLowerCase().includes(query.toLowerCase()));
  return <div className="za-activity">
    <div className="za-notice"><ShieldCheck size={15}/><span><b>Prototype-local activity</b> · Stored in this browser, not a secure or authoritative backend audit log. Seed examples are clearly marked.</span></div>
    <section className="za-card">
      <div className="za-card-head"><div><h2>Staff activity</h2><small>Committed admin actions across the workspace · {events.length} entries</small></div><span className="za-pill violet"><Activity size={11}/> ADMIN ONLY</span></div>
      <div className="za-table-tools">
        <label className="za-filter-input"><Search size={13}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search actor, action or reference" aria-label="Search staff activity"/></label>
        <select className="za-select" value={module} onChange={(event) => setModule(event.target.value)} aria-label="Filter by module">{modules.map((item) => <option key={item}>{item}</option>)}</select>
        <span className="za-subtle" style={{ fontSize: 9 }}>Only completed or explicitly simulated operations are recorded.</span>
      </div>
      {filtered.length ? <div className="za-table-wrap"><table className="za-table za-activity-table"><thead><tr><th>When</th><th>Staff member</th><th>Module / action</th><th>Affected record</th><th>Outcome</th></tr></thead><tbody>
        {filtered.map((event) => <tr key={event.id} className="click-row" onClick={() => setSelected(event)} tabIndex={0} onKeyDown={(keyEvent) => { if (keyEvent.key === "Enter" || keyEvent.key === " ") { keyEvent.preventDefault(); setSelected(event); } }}>
          <td data-label="When"><span className="za-activity-time"><Clock3 size={12}/>{formatTime(event.at)}{event.demo && <em>DEMO</em>}</span></td>
          <td data-label="Staff member"><b>{event.actor.name}</b><small className="za-activity-sub">{event.actor.id} · {event.actor.role}</small></td>
          <td data-label="Module / action"><b>{event.module}</b><small className="za-activity-sub">{event.action}</small></td>
          <td data-label="Affected record"><b>{event.entity}</b><small className="za-activity-sub">{event.reference}</small></td>
          <td data-label="Outcome"><span className={`za-pill ${event.outcome === "Simulated" ? "warning" : "success"}`}>{event.outcome}</span></td>
        </tr>)}
      </tbody></table></div> : <div className="za-empty"><Activity size={23}/><strong>{events.length ? "No activity matches" : "No activity recorded yet"}</strong><p>{events.length ? "Try a shorter search or select a different module." : "Successful changes made by staff appear here. Opening and cancelling forms is not activity."}</p></div>}
      <div className="za-card-body"><small className="za-subtle">Demo entries illustrate the detail format; they are not a record of actual staff history.</small></div>
    </section>
    {selected && <div className="za-modal-backdrop" role="presentation" onClick={() => setSelected(null)}><section className="za-modal za-activity-detail" role="dialog" aria-modal="true" aria-labelledby="za-activity-title" onClick={(event) => event.stopPropagation()}>
      <div className="za-eyebrow">{selected.demo ? "ILLUSTRATIVE DEMO EVENT" : "RECORDED STAFF ACTION"}</div><h2 id="za-activity-title">{selected.action}</h2><p>{selected.details}</p>
      <div className="za-detail-list">
        <div><span>Actor</span><b>{selected.actor.name}</b></div><div><span>Staff user ID</span><b>{selected.actor.id}</b></div>
        <div><span>Role at time</span><b>{selected.actor.role}</b></div><div><span>Time · IST</span><b>{formatTime(selected.at)}</b></div>
        <div><span>Module</span><b>{selected.module}</b></div><div><span>Outcome</span><b>{selected.outcome}{selected.outcome === "Simulated" ? " · no real message sent" : ""}</b></div>
        <div className="full"><span>Affected entity / reference</span><b>{selected.entity} · {selected.reference}</b></div>
      </div>
      {(selected.before !== undefined || selected.after !== undefined) && <div className="za-activity-diff">
        <section><span>Before</span><pre>{JSON.stringify(selected.before ?? "Not recorded", null, 2)}</pre></section>
        <section><span>After / submitted details</span><pre>{JSON.stringify(selected.after ?? "Not recorded", null, 2)}</pre></section>
      </div>}
      <div className="za-modal-actions"><button className="za-btn primary" onClick={() => setSelected(null)}>Close detail</button></div>
    </section></div>}
  </div>;
}
