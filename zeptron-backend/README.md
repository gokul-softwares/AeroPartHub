# Zeptron backend (FastAPI)

REST API for the Zeptron storefront and admin console. Built module by module following the FRD
(`Zeptron_FRD`, modules M01–M16). **Implemented so far: M01 Homepage, M02 Product Catalogue & Search, M03 User Management & Roles, M04 Cart & Checkout, M05 Order Management, M06 Payments, M07 Shipping & Delivery, M08 Support Chatbot, M09 Admin Dashboard & Analytics, M10 Notifications & Messaging, M11 B2B / Business Buyers, M12 Compliance & Legal, M13 Mobile Applications (server side only)** (see the module notes for what is still open: the DTDC adapter is not written, and the assistant is rule-based rather than an AI model, WhatsApp has no adapter, and GST-portal lookup has no adapter).

| | |
|---|---|
| Stack | Python 3.12 · FastAPI · SQLAlchemy 2 · PostgreSQL 16 · Alembic · Pydantic v2 · pytest |
| API base | `/api/v1` — interactive docs at `/api/v1/docs`, schema at `/api/v1/openapi.json` |
| Contract | [docs/api](docs/api/README.md) (the hand-written `openapi.yaml` is the target contract; the running app's schema is generated from code) |
| Design | [docs/design](docs/design/README.md) (ER + class design) · FRD coverage: [M01/M02](docs/modules/M01-M02.md) · [M03](docs/modules/M03.md) · [M04](docs/modules/M04.md) · [M05](docs/modules/M05.md) · [M06](docs/modules/M06.md) · [M07](docs/modules/M07.md) · [M08](docs/modules/M08.md) · [M09](docs/modules/M09.md) · [M10](docs/modules/M10.md) · [M11](docs/modules/M11.md) · [M12](docs/modules/M12.md) · [M13](docs/modules/M13.md) |

## Run it

```bash
python -m venv .venv
.venv\Scripts\pip install -r requirements-dev.txt       # macOS/Linux: .venv/bin/pip
```

**Database** — pick one:

```bash
docker compose up -d db                                   # PostgreSQL on :5433 (copy .env.example to .env)
# or, without Docker (embedded PostgreSQL, writes DATABASE_URL into .env):
.venv\Scripts\python scripts\dev_db.py
```

```bash
.venv\Scripts\python -m alembic upgrade head              # create tables
.venv\Scripts\python -m app.seed.run --reset              # 48 products, 23 categories, deals, 12.5k reviews
.venv\Scripts\python -m uvicorn app.main:app --reload     # http://localhost:8000/api/v1/docs
.venv\Scripts\python -m pytest                            # 394 tests; each test module gets its own throw-away database
```

Admin endpoints (`/api/v1/admin/**`) need a **staff session**. The development seed creates staff (password `Zeptron@123`, never
seeded in production): `owner@zeptron.co`, `inventory@zeptron.co`, `orders@zeptron.co`, `support@zeptron.co`, `ops@zeptron.co`.
Sign in with `POST /api/v1/auth/staff/login` (add `X-Client: mobile` to receive a bearer token instead of a cookie). With
`EMAIL_PROVIDER=console` (the default) OTPs and links are printed in the server log. Production: create the first Owner with
`python -m app.cli create-owner --email you@zeptron.co --name "Your Name"`.

Scheduled jobs (cron / any scheduler): `python -m app.cli expire-unpaid` and `send-notifications` every minute, `reconcile-payments` every 2 minutes, `poll-shipments` every 30 minutes, `run-knowledge-sync` every minute, `detect-abandoned` every ~15 minutes, `refresh-sales-stats` daily, `send-broadcasts` every minute, `purge-notifications` daily.
With `PAYMENT_PROVIDER=mock` (the development default) no Razorpay account is needed; `python -m app.cli mark-paid <order number>` skips the provider entirely and is disabled in production. Real payments need the `RAZORPAY_*` settings (see the M06 notes).
Try the whole shopping flow against a running server: `python scripts/smoke_checkout.py`.

## Layout

```
app/
  main.py                    app factory, middleware (request id, CORS), health/ready, static images
  models.py                  SQLAlchemy tables for M01/M02 (mirrors docs/design/er-diagram.md)
  schemas.py                 Pydantic request/response models (camelCase on the wire)
  core/
    config.py                AppConfig  — Singleton settings
    database.py              Database   — Singleton engine + connection pool; UnitOfWork (1 request = 1 transaction)
    errors.py                uniform error envelope, ApiError
    security.py              dev staff guard + require_permission() -> AdminContext
    permissions.py           role -> permission matrix (docs/api/README.md)
    security.py              sessions -> CustomerContext / StaffContext, CSRF, require_permission()
    navigation.py ratelimit.py pagination.py ids.py base.py
  modules/
    catalogue/               bulk_import.py (CSV + ZIP product upload) · queries.py (listing/search/facets SQL) · service.py (public reads) · admin_service.py (writes) · router.py
    storefront/              homepage composition · hero/tiles drafts
    marketing/deals.py       Today's / weekly deals
    audit/service.py         append-only audit log, written in the same transaction as the change
    auth/                    OTP, sessions, link tokens, lockout, customer + staff flows, Google (factory), /auth routes
    accounts/                profile, addresses, wishlist, GSTIN / Business Buyer tag, /me routes
    staff/                   staff & roles admin, staff activity (audit) search, customer directory
    checkout/                cart, coupons, pricing/GST engine, preview + order placement, /cart /checkout /orders routes
    shipping/                carrier interface, rate card (weight, size, zones), delivery checks, tracking feed (webhook + poller)
    inventory/               stock reservation for checkout
    quotes/                  bulk quote requests (public form, staff queue)
    analytics/               KPIs, Sales Insights, GST period reports, CSV/PDF exports
    inventory/               stock rules, ledger, adjustments, incoming purchases, alerts, notify-me
    assistant/               shopping assistant (rules engine), knowledge snapshot + sync jobs, chat routes, chat-log export
    support/                 support tickets: customer and staff routes
    payments/                gateway factory (Razorpay + dev mock), payment attempts, signed webhook, reconcile, staff payment views
    orders/                  order workflow, tracking, GST invoices + PDF, replacements, reorder, /me/orders and /admin/orders routes
    marketing/               deals, coupons admin, abandoned carts + offers
    notifications/           email queue + EmailChannel factory (console / smtp / memory)
    admin_router.py          all /admin routes of M01/M02
  seed/                      ports the front end's mock data (+ design images in static/images)
migrations/                  Alembic (0001 = M01+M02, 0002 = M03, 0003 = M04, 0004 = M05, 0005 = M06, 0006 = M07, 0007 = M08, 0008 = M09, 0009 = M10, 0010 = M11, 0011 = M12)
tests/                       unit · public API · admin API
```

Patterns in use (see [class design](docs/design/class-diagram.md)): Singleton (`Database`, `AppConfig`), Unit of Work with
after-commit hooks, Factory + Adapter (`EmailChannelFactory`, `SocialProviderFactory`), State (staff lifecycle), Strategy-ready
services, transactional audit and an email outbox. The DTDC adapter needs DTDC's API documentation and credentials (see the M07 notes).

## Endpoints delivered (M01 + M02)

Public: `GET /products` (search, filters, sort, facets, pagination) · `/products/suggestions` · `/products/{idOrSlug}` ·
`/products/{id}/reviews` · `/products/{id}/related` · `/categories` · `/categories/{id}` · `/brands` · `/deals` ·
`/storefront/home` · `/storefront/navigation` · `/storefront/config` · `/health` · `/ready`.

Admin (permission in brackets): products CRUD, start/stop sale, images, related products (`catalog.*`) · categories +
spec templates + reorder (`category.write`) · brands (`brand.write`) · deals (`marketing.write`) · hero / homepage-tile drafts
and apply, popular-products override (`storefront.*`).

Every admin mutation is audited, uses `If-Match`/`ETag` where the record can be edited concurrently, and rejects unknown body
fields (so stock can never be set on a product — only through the inventory ledger, built in a later module).
