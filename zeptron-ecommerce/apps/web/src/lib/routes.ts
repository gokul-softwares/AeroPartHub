import { exploreQuery, serializeCatalogQuery } from "@zeptron/utils";
import type { CatalogQuery, DiscoverySource } from "@zeptron/types";

/** Single place that knows the URL shape of the storefront. */
export const routes = {
  home: "/",
  categories: "/categories",
  cart: "/cart",
  checkout: "/checkout",
  orderSuccess: "/order-success",
  wishlist: "/wishlist",
  account: "/account",
  orders: "/account/orders",
  order: (id: string) => `/account/orders/${encodeURIComponent(id)}`,
  assistant: "/assistant",
  quotes: "/quotes",
  contact: "/contact",
  support: "/support",
  policies: "/policies",
  login: "/login",
  product: (id: number) => `/products/${id}`,
} as const;

export const catalogHref = (query: CatalogQuery) => `/products?${serializeCatalogQuery(query).toString()}`;

export const exploreHref = (ctx: { source: DiscoverySource; q?: string; category?: string; subcategory?: string }) =>
  catalogHref(exploreQuery(ctx));
