"use client";

import { useRouter } from "next/navigation";
import { useMemo } from "react";
import type { DiscoverySource } from "@zeptron/types";
import { exploreHref, routes } from "@/lib/routes";

/** Imperative navigation helpers mirroring the design's routeTo / navigateToExplore / navigateToCategory. */
export function useNav() {
  const router = useRouter();
  return useMemo(
    () => ({
      router,
      go: (path: string) => router.push(path),
      explore: (ctx: { source: DiscoverySource; q?: string; category?: string; subcategory?: string }) => router.push(exploreHref(ctx)),
      category: (name: string, child = "") =>
        router.push(exploreHref({ source: child ? "subcategory" : "category", category: name, subcategory: child })),
      product: (id: number) => router.push(routes.product(id)),
    }),
    [router],
  );
}
