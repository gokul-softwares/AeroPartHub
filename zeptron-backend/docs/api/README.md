# Zeptron API v1 — Reference

**Status:** Design baseline for implementation (v0.1).
**Derived from:** [`zeptron-backend-requirements.md`](../../zeptron-backend-requirements.md) and the working storefront/admin front end in `zeptron-ecommerce` (web + mobile). Where the two disagree, the requirements document wins and the difference is listed in [`frontend-integration.md`](./frontend-integration.md).
**Audience:** backend engineers, front-end engineers, QA.

> The requirements document says its endpoint names are *logical resources, not a final URL contract*. This reference proposes that contract. Anything marked **(proposed)** is a decision this document makes that the product owner should confirm; anything marked **(open)** depends on an external decision in requirements §11.

## Contents

| File | What it covers |
|---|---|
| **README.md** (this file) | Conventions, authentication, authorization, errors, pagination, state machines, permission matrix |
| [schemas.md](./schemas.md) | Every request/response object (JSON) |
| [customer-api.md](./customer-api.md) | Public catalogue, storefront content, auth, account, cart, checkout, payments, orders, replacements, reviews, quotes, assistant |
| [admin-api.md](./admin-api.md) | Everything under `/api/v1/admin` — catalogue, storefront drafts, inventory, orders, marketing, support, staff, analytics, GST |
| [webhooks-and-events.md](./webhooks-and-events.md) | Razorpay / DTDC / notification-provider webhooks, domain events, background jobs |
| [frontend-integration.md](./frontend-integration.md) | Mapping from today's mock `ApiClient` to real endpoints, and the front-end changes the requirements force |
| [openapi.yaml](./openapi.yaml) | Machine-readable OpenAPI 3.1 contract (all endpoints; use it to generate types, mocks and clients) |

---

## 1. Conventions

### 1.1 Base URL, format, versioning

- Base path: `/api/v1`. JSON only (`Content-Type: application/json; charset=utf-8`), except file uploads (direct-to-storage, see *Media*) and file downloads (CSV/PDF).
- Breaking changes ship as `/api/v2`. Additive changes (new optional fields, new endpoints) stay in v1, so clients must ignore unknown fields.
- OpenAPI 3.1 is served at `GET /api/v1/openapi.json` (generated from the same validation schemas the server uses).
- Health: `GET /api/v1/health` (liveness), `GET /api/v1/ready` (dependencies). Unauthenticated, no data.

### 1.2 Identifiers and values

| Thing | Convention |
|---|---|
| Resource IDs | Prefixed ULIDs, e.g. `prd_01J9Z…`, `ord_…`, `usr_…`. Immutable. Never SKU, name or email. |
| Human references | Orders `ZP-` + sequence (e.g. `ZP-240831`), quotes `BQ-####`, tickets `TKT-####`, replacements `RR-####`, invoices per the approved numbering scheme. Unique, shown to people, accepted in URLs where noted. |
| Money | **Integer paise** in fields suffixed `Paise` (₹2,490 → `249000`). Currency is always INR; `currency` is only echoed on order/payment/invoice objects. No floats anywhere. |
| Tax rates | Percent as a decimal number in fields suffixed `Percent` (`18`, `5`, `0.25`). |
| Timestamps | ISO‑8601 UTC with `Z` (`2026-11-14T10:42:00Z`). Clients format to `Asia/Kolkata`. |
| Business dates | Date-only fields (`expiresOn`, `startsOn`) are `YYYY-MM-DD` interpreted in `Asia/Kolkata`. |
| Enums | `snake_case` lowercase strings (`out_of_stock`). Display text is the client's job. |
| Booleans/nulls | Optional fields are omitted or `null`; never empty strings as "unset". |
| Email / phone | Stored normalized (lower-case email; E.164 phone, `+91` default). Responses return the normalized form. |

### 1.3 Standard headers

| Header | Direction | Purpose |
|---|---|---|
| `X-Request-Id` | req (optional) / resp (always) | Correlation ID. Echoed on every response and in every error body; written to logs and the audit trail. |
| `Idempotency-Key` | req | **Required** on: `POST /orders`, `POST /orders/{id}/payments`, shipment creation, replacement approval, receiving an incoming purchase, quote submission, `POST …/offers`, broadcast send, invoice generation. UUID, ≤ 64 chars, unique per client intent. A replay with the same key and same body returns the original response (`Idempotent-Replay: true`); same key with a different body → `409 idempotency_conflict`. Keys expire after 24 h. |
| `ETag` / `If-Match` | resp / req | Versioned resources (products, storefront drafts, policies, staff) return `ETag: "<version>"`. Updates **must** send `If-Match`; mismatch → `412 precondition_failed` (use `409` for state conflicts, see §1.6). |
| `X-CSRF-Token` | req | Required on every cookie-authenticated mutation (see §2.3). Not needed for bearer-token clients. |
| `X-Client` | req (optional) | `web`, `mobile`, `admin-web`, `admin-mobile` — analytics/rate-limit bucketing only; never used for authorization. |
| `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset`, `Retry-After` | resp | On `429` and on every rate-limited route. |
| `Accept-Language` | req | Optional; error `messageKey` is stable, `message` may be localized later. |

### 1.4 Pagination, sorting, filtering

List endpoints use **cursor pagination**:

```
GET /api/v1/admin/orders?limit=25&cursor=eyJpZCI6Im9yZF8…&sort=-placedAt&status=processing
```

```json
{
  "data": [ /* resources */ ],
  "page": { "limit": 25, "nextCursor": "eyJpZCI6…", "hasMore": true }
}
```

- `limit` default 25, max 100 (storefront product grid max 60). Larger → `400`.
- `sort` is a comma list from a **per-endpoint whitelist**; `-field` is descending. Unknown field → `400 invalid_sort`.
- Filters are explicit query params documented per endpoint; unknown filters → `400 invalid_filter` (silent ignores hide bugs).
- Cursors are opaque and only valid with the same filters/sort. Expired/invalid → `400 invalid_cursor`.
- Where a UI needs a total (e.g. "48 products found"), add `?include=total`; the server returns `page.total` (may be an estimate above 10 000 — then `page.totalIsEstimate: true`).
- Exports (`…/export`) take the **same filter params** as the list so a CSV always matches what's on screen.

### 1.5 Response envelope

Success bodies are the resource, or `{ "data": … }` for collections (above). No wrapper for single resources:

```json
{ "id": "ord_01J…", "orderNumber": "ZP-240831", "status": "placed", "...": "..." }
```

`201 Created` returns the created resource plus `Location`. `204 No Content` for deletes/idempotent no-ops.

### 1.6 Errors

Every non-2xx response has this shape (never a stack trace, never a secret):

```json
{
  "error": {
    "code": "insufficient_stock",
    "message": "Only 3 units of VE-6S-2200 are available.",
    "messageKey": "checkout.insufficient_stock",
    "requestId": "req_01J9ZK3Q8M…",
    "details": [
      { "field": "items[0].quantity", "code": "max_available", "message": "Maximum 3", "meta": { "available": 3 } }
    ]
  }
}
```

| HTTP | When | Typical `code` values |
|---|---|---|
| `400` | Malformed or invalid input | `invalid_request`, `invalid_cursor`, `invalid_sort`, `invalid_filter`, `invalid_gstin`, `invalid_postal_code` |
| `401` | No/expired session | `unauthenticated`, `session_expired` |
| `403` | Authenticated but not permitted | `forbidden` (details never reveal which permission, except to staff with `staff.manage`) |
| `404` | Missing **or not owned by you** (anti-enumeration) | `not_found` |
| `409` | State/concurrency conflict | `invalid_state_transition`, `idempotency_conflict`, `duplicate_sku`, `already_reviewed`, `already_received` |
| `412` | `If-Match` didn't match | `precondition_failed` |
| `413` | Body or upload too large | `payload_too_large` |
| `415` | Unsupported media/content type | `unsupported_media_type` |
| `422` | Business-rule violation (syntactically valid) | `insufficient_stock`, `product_not_saleable`, `coupon_not_applicable`, `coupon_exhausted`, `deal_window_invalid`, `category_in_use`, `replacement_not_eligible`, `otp_invalid`, `otp_expired`, `otp_locked`, `payment_window_closed`, `publish_requirements_missing` |
| `429` | Rate limited | `rate_limited`, `otp_cooldown`, `account_locked` |
| `502/503/504` | Upstream (payment, carrier, email) or dependency failure | `upstream_unavailable`, `upstream_timeout` |

Auth failures are deliberately generic: `Invalid email or password.` / `That code is incorrect or has expired.` — identical for unknown account, wrong secret and locked account (lock surfaces only as the generic message plus `Retry-After` after the threshold).

---

## 2. Authentication

### 2.1 Two realms

| Realm | Who | Methods | Session |
|---|---|---|---|
| **customer** | guests become customers | email **or** mobile; password and/or OTP per the approved customer experience **(open §11.2)** | Customer session (long "remember me" optional) |
| **staff** | Owner/Admin, Inventory Manager, Order Manager, Support | **company email + password only** — no phone, no OTP login, no social | Staff session (short idle timeout) |

Realms never mix: a customer token is rejected on `/admin/**` with `401`, and vice versa. A staff member who also shops uses a separate customer account.

### 2.2 Sessions

- Opaque random token, **stored hashed** server-side (`sessions` table). Never a JWT carrying roles.
- **Web / admin-web:** `Set-Cookie: zeptron_session=…; Secure; HttpOnly; SameSite=Lax; Path=/` (staff cookie `zeptron_staff_session`, `SameSite=Strict`). Rotated on login and privilege change; revoked on logout, password reset, staff deactivation or role change.
- **Mobile (Expo/React Native) (proposed):** native clients send `X-Client: mobile` on login and receive the same opaque token in the body (`session.token`), stored in the OS secure store and sent as `Authorization: Bearer <token>`. Bearer requests skip CSRF (no ambient credentials) but are otherwise identical. Refresh = re-login or sliding expiry on use.
- Effective permissions are resolved **per request** from the server-side staff record. Nothing role-shaped is read from the client.

### 2.3 CSRF

Cookie-authenticated mutations require `X-CSRF-Token`, a per-session value returned by `GET /auth/session` (`csrfToken`) and by login. Bearer clients are exempt. Strict CORS allow-list; credentials mode only for first-party origins.

### 2.4 Guest cart

A guest receives an anonymous cart cookie `zeptron_cart` (signed, opaque ID). `POST /cart/merge` (called by the client right after sign-in) merges it into the customer cart without double counting and revalidates price/stock.

### 2.5 OTP and lockout defaults (configurable, initial values from the FRD)

OTP: 6 digits, 5‑minute expiry, single use, hashed at rest, resend after 30 s, 3 wrong attempts then 60 s cooldown, rate-limited per IP and per identifier. Staff login: 5 failed attempts → 15‑minute lock. Staff setup link: 72 h, single use. Password reset link: 1 h, single use.

---

## 3. Authorization

Every endpoint declares its **required permission(s)**. Resolution order: authenticated? → realm correct? → permission present in the effective set? → object-level ownership (customer routes) → field projection (Support sees minimized PII).

### 3.1 Roles and effective permissions

Owner/Admin is **standalone** and holds every permission intrinsically. Inventory Manager, Order Manager and Support may be combined; effective permissions are the **union**. There is no Admin+Inventory composite role.

| Permission | Owner/Admin | Inventory Mgr | Order Mgr | Support |
|---|:-:|:-:|:-:|:-:|
| `dashboard.read` | ✓ | | | |
| `sales_insights.read` | ✓ | | | |
| `gst_reports.read` | ✓ | | | |
| `catalog.read` | ✓ | ✓ | | |
| `catalog.write`, `catalog.publish`, `category.write`, `brand.write` | ✓ | | | |
| `storefront.draft.write`, `storefront.apply` | ✓ | ✓ *(current design; configurable)* | | |
| `inventory.read`, `inventory.stock.write`, `inventory.incoming.write`, `inventory.demand.read` | ✓ | ✓ | | |
| `orders.read`, `orders.manage`, `shipments.manage` | ✓ | | ✓ | |
| `replacements.review` | ✓ | | ✓ | |
| `customers.read` | ✓ | | | |
| `quotes.read`, `quotes.respond` | ✓ | ✓ | | |
| `marketing.write`, `cart_recovery.offer` | ✓ | | | |
| `tickets.read`, `tickets.resolve` | ✓ | | | ✓ |
| `staff.manage`, `staff_activity.read`, `policies.write` | ✓ | | | |
| `reviews.moderate` **(proposed — not in the key list)** | ✓ | | | |
| `knowledge_sync.manage` **(proposed — not in the key list)** | ✓ | | | |

Notes:
- The two proposed keys cover requirements §5.9 (moderation is Owner/Admin only) and §5.13 (knowledge sync lives under Catalogue). Alternatively fold them into `catalog.publish`; confirm.
- **Support** gets *no* `orders.*` permission. Order context (read-only, minimized PII) is embedded in the ticket detail response, never via `/admin/orders`.
- **Inventory Manager** cannot reach payments, staff, customer admin or any order mutation endpoint.
- Order Manager sees the customer contact needed to fulfil an order inside the order; the `/admin/customers` directory needs `customers.read`.

### 3.2 Customer scoping

Customer routes live under `/me/**` or take an owned ID. Accessing another customer's address, order, invoice, replacement or review returns `404 not_found`, never `403`.

### 3.3 Audit

Every consequential admin mutation appends an immutable `staff_activity` event (actor, role at time, module, action, entity ref, before/after with PII/secrets redacted, outcome, request ID, IP/device). Failed mutations are recorded with `outcome: "failed"` and never appear as successes. Events cannot be edited or deleted via the API.

---

## 4. State machines

Order, payment, shipment, replacement, ticket and alert states are **separate**. Payment failure never becomes an order state; there is **no `on_hold`** order status and **no returns/refund** state anywhere.

### 4.1 Order (`status`)

```
placed → processing → packed → shipped → delivered
   └────────┴───────────┴──→ cancelled   (placed / processing / packed only, and only if policy + fulfilment state allow)
```

Anything else → `409 invalid_state_transition` (an audited override requires an explicit policy and is out of scope for the first release). Every transition writes an `order_event` (actor or system, from, to, note, time). Carrier events can advance `shipped`/`delivered` but can never move an order backwards.

### 4.2 Payment (`payment.status`)

`created → pending → authorized? → paid` · `pending → failed → (retry) pending` · `pending/failed → expired` (after the retry window — initial 30 min — the order is cancelled and reservations released exactly once).
`paid` is set **only** from a verified Razorpay webhook or server-side provider verification, never from a browser redirect.

### 4.3 Shipment (`shipment.status`)

`created → pickup_scheduled → picked_up → in_transit → out_for_delivery → delivered`, with side states `delivery_attempted`, `exception`, `rto` (return-to-origin of an undelivered parcel — not a customer return). Out-of-order/duplicate carrier events are stored but ignored for state regression.

### 4.4 Replacement request (`status`)

`requested → information_needed ⇄ requested` · `requested → approved → fulfilled` · `requested → rejected` · `approved → stock_waiting → fulfilled`.
`approved` creates exactly one linked replacement order (idempotent). `stock_waiting` is a replacement-request state, **not** an order hold.

### 4.5 Others

| Resource | States |
|---|---|
| Product publication | `draft → on_sale ⇄ stopped` (stopping unpublishes; history and stock ledger untouched). Out/low stock are **derived** from inventory, not states. |
| Support ticket | `new → resolved` (resolution needs an internal note; records resolving staff + time). |
| Stock alert | `action_needed → incoming_order_created → fulfilled`; a later threshold breach opens a **new** alert. |
| Bulk quote | `new → quoted` (+ `closed`). |
| Review | `pending → published | hidden`; only `published` counts toward rating. |
| Coupon / Deal | `active | inactive | expired` (deal activation/expiry by server time). |
| Cart recovery | cart: `active → abandoned → offered → recovered | expired`; offer: `queued → sent | failed → retry` + delivery/open/click/conversion events. |
| Storefront draft | `draft` (editable) → `applied` (immutable version); applying needs a one-time email OTP bound to that exact draft version. |
| Knowledge sync job | `queued → running → completed | failed` (failed leaves the previous index intact). |
| Staff | `invited → active ⇄ deactivated`. |

---

## 5. Cross-cutting rules the API enforces

1. **Never trust client money.** Prices, GST, discounts, shipping, totals and stock come from the server; client-sent totals are ignored (a tampered request still succeeds with the *server's* numbers, and the response shows them).
2. **Checkout order of operations** (single DB transaction, keyed by `Idempotency-Key`): reprice → revalidate stock → reserve → persist order + line/address/tax snapshots → *then* create the payment session.
3. **Stock changes only through ledger entries**; `available = onHand − reserved`; low = `0 < available ≤ threshold`, out = `available ≤ 0`.
4. **Snapshots are immutable**: order lines, addresses, GSTIN, HSN, tax split and invoice rows never change when catalogue data changes.
5. **Permissions on every call**, enforced server-side; hiding navigation is not authorization.
6. **Rate limits** (per IP and identity) on auth, OTP, assistant, quote, upload and payment routes.
7. **PII minimization:** responses include only fields the caller's role needs; logs and audit diffs redact secrets and unnecessary PII.
8. **Exports** are authorized, audited, time-limited signed downloads.
