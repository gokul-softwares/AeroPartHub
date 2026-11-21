# Zeptron E-commerce (web + mobile)

Customer storefront for Zeptron — **Next.js** web app and **Expo / React Native** mobile app sharing one set of TypeScript packages. Runs on **mock data** today; the API layer is swappable.

Design source: the Replit export in `../zeptron-project-source`. Architecture, decisions and conventions: **[ARCHITECTURE.md](./ARCHITECTURE.md)** (read it before changing structure).

## Quick start

```bash
npm install            # once, at the repo root
npm run web            # Store  -> http://localhost:3000
npm run admin          # Admin  -> http://localhost:3100  (demo login: admin@zeptron.co / admin123)
npm run mobile         # Expo dev server — scan the QR with Expo Go
npm run typecheck      # all workspaces
npm run build:web      # production build of the store
npm run build:admin    # production build of the admin console
```

Copy `.env.example` to `.env.local` (web: `apps/web/.env.local`, mobile: `apps/mobile/.env`) to change API mode. Default is `mock`.

## Layout

```
apps/web        Next.js storefront (routes in src/app, UI by feature in src/features)
apps/admin      Next.js admin console (separate app + URL; role-aware sidebar)
apps/mobile     Expo app: customer store + admin section (Sign in screen -> Admin login)
packages/       types · utils · mock-data · api-client · data · store · design-tokens · config
```

## Try the flow

Web → add a product → Cart → Checkout (pick address → Razorpay *test* payment → place order) → Order success → track order. Coupon: `BUILD10`. Everything resets on a full reload except the cart, wishlist and account data (persisted in the browser / AsyncStorage).

## Admin console

* **Web:** `http://localhost:3100` - sign in with any `@zeptron.co` email and password `admin123`, and pick a role (Owner/Admin, Inventory Manager, Order Manager, Support). The role decides which pages appear.
* **Mobile:** profile icon (top-right) -> *Sign in or create account* -> **Admin login**. Same demo credentials and roles.
* **27 pages in 10 groups, identical on web and mobile** (the design's full console): Storefront (hero content, homepage categories) · Dashboard (overview, sales insights, GST reports) · Catalogue (products, categories, brands) · Inventory (stock levels, add product, bulk upload, incoming stock, alerts, demand) · Orders (queue, replacements) · Customers · B2B (bulk quotes, B2B orders) · Marketing (deals, coupons, abandoned carts, offer broadcast) · Support (tickets) · Staff & settings (staff, staff activity, policy pages).
* Roles see only their groups (Owner/Admin: all; Inventory Manager: Storefront, Inventory, B2B; Order Manager: Orders; Support: Support). Every admin change is written to *Staff activity*.
* The web store and web admin run on different origins, so each has its own in-memory mock data (an admin edit does not show in the store tab until a real API exists). On mobile both live in one app, so admin changes are visible in the store during a session.

Still not built from the design: category/brand editing (read-only lists today), per-staff permissions beyond roles, real file upload for hero images, and anything needing a real backend (email/WhatsApp delivery, payments, auth).

## Mobile app notes

The mobile app mirrors the web apps' phone layouts - store and admin - (no bottom tabs, no footer). The profile icon in the header opens the account menu; **About Zeptron** there holds everything the web footer shows (app links, Shop / Support / Company links, payments, sales email, social links).
