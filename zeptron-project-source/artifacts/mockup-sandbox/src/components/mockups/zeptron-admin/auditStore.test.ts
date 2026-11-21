import assert from "node:assert/strict";
import test from "node:test";
import { appendAuditEvent, captureAuditActor, clearPrototypeActivity, getAuditEvents } from "./auditStore.ts";

test("audit store does not add a no-op or uncommitted action", () => {
  clearPrototypeActivity();
  assert.equal(appendAuditEvent({ actor: captureAuditActor("Owner/Admin"), module: "Catalogue", action: "", entity: "Product", reference: "P-1", outcome: "Success", details: "Cancelled" }), null);
  assert.equal(getAuditEvents().length, 0);
});

test("audit captures the prototype actor identity and redacts secrets", () => {
  clearPrototypeActivity();
  const event = appendAuditEvent({
    actor: captureAuditActor("Owner/Admin"), module: "Staff", action: "Staff updated", entity: "Ananya Rao", reference: "ST-021",
    outcome: "Success", details: "Role saved; token: abc123", before: { roles: "Support" }, after: { roles: "Owner/Admin", password: "never-store-this" },
  });
  assert.ok(event);
  assert.deepEqual(event.actor, { id: "ST-021", name: "Ananya Rao", role: "Owner/Admin" });
  assert.equal(event.details, "Role saved; token=[REDACTED]");
  assert.equal((event.after as { password: string }).password, "[REDACTED]");
  assert.equal(getAuditEvents()[0].id, event.id);
});
