export type AuditActor = { id: string; name: string; role: string };
export type AuditEvent = {
  id: string;
  at: string;
  actor: AuditActor;
  module: string;
  action: string;
  entity: string;
  reference: string;
  outcome: "Success" | "Simulated";
  details: string;
  before?: unknown;
  after?: unknown;
  demo?: boolean;
};

const STORAGE_KEY = "zeptron:prototype:staff-activity:v1";
const listeners = new Set<() => void>();
const safeValue = (value: unknown, key = ""): unknown => {
  if (/password|token|secret|credential|authorization|api.?key/i.test(key)) return "[REDACTED]";
  if (Array.isArray(value)) return value.map((item) => safeValue(item));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([childKey, child]) => [childKey, safeValue(child, childKey)]));
  }
  if (typeof value === "string") return value.replace(/(password|token|secret|api.?key)\s*[:=]\s*\S+/gi, "$1=[REDACTED]");
  return value;
};
const demoEvents: AuditEvent[] = [
  {
    id: "demo-audit-1", at: "2026-11-03T09:18:00+05:30",
    actor: { id: "ST-021", name: "Ananya Rao", role: "Owner/Admin" },
    module: "Catalogue", action: "Product updated", entity: "AeroForge X5 FPV Racing Drone", reference: "P-1048 · AF-X5-01",
    outcome: "Success", details: "Updated the customer-facing price and stock threshold.", before: { basePrice: 18_490, threshold: 6 }, after: { basePrice: 18_990, threshold: 8 }, demo: true,
  },
  {
    id: "demo-audit-2", at: "2026-11-02T15:42:00+05:30",
    actor: { id: "ST-020", name: "Kunal Das", role: "Inventory Manager" },
    module: "Inventory", action: "Stock receipt recorded", entity: "VoltEdge 6S 2200mAh LiPo Battery", reference: "PO-763 · VE-6S-2200",
    outcome: "Success", details: "Received 36 units and reconciled the linked low-stock alert.", before: { onHand: 0, status: "In transit" }, after: { onHand: 36, status: "Fulfilled" }, demo: true,
  },
  {
    id: "demo-audit-3", at: "2026-11-01T11:06:00+05:30",
    actor: { id: "ST-019", name: "Meera Iyer", role: "Order Manager, Support" },
    module: "Orders", action: "Tracking information saved", entity: "Priya Kulkarni order", reference: "ZP-240811 · DTDC",
    outcome: "Success", details: "Courier reference is masked in this illustrative seed entry.", before: { tracking: "Pending" }, after: { tracking: "DTDC · •••••••661" }, demo: true,
  },
];
let snapshot: AuditEvent[] | null = null;
function load(): AuditEvent[] {
  if (snapshot) return snapshot;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) return (snapshot = parsed);
    }
  } catch { /* Browser storage is optional; this remains a session-local prototype. */ }
  return (snapshot = demoEvents);
}
function persist() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot)); } catch { /* In-memory session still works. */ }
}
export function getAuditEvents(): AuditEvent[] { return load(); }
export function subscribeAudit(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY || !event.newValue) return;
    try { snapshot = JSON.parse(event.newValue) as AuditEvent[]; listeners.forEach((notify) => notify()); } catch { /* Ignore malformed cross-tab data. */ }
  };
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(listener); window.removeEventListener("storage", onStorage); };
}
export function captureAuditActor(role: string): AuditActor {
  return { id: "ST-021", name: "Ananya Rao", role };
}
export function appendAuditEvent(input: Omit<AuditEvent, "id" | "at" | "demo"> & { at?: string }): AuditEvent | null {
  if (!input.action.trim() || !input.entity.trim() || input.outcome !== "Success" && input.outcome !== "Simulated") return null;
  const event: AuditEvent = {
    ...input, id: `AUD-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    at: input.at ?? new Date().toISOString(), before: safeValue(input.before), after: safeValue(input.after), details: String(safeValue(input.details) ?? ""),
  };
  snapshot = [event, ...load()];
  persist();
  listeners.forEach((notify) => notify());
  return event;
}
export function clearPrototypeActivity(): void {
  snapshot = [];
  persist();
  listeners.forEach((notify) => notify());
}
