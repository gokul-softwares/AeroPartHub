"use client";

import { useCallback, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { CatalogQuery } from "@zeptron/types";
import { parseCatalogQuery, serializeCatalogQuery } from "@zeptron/utils";

/**
 * Catalog state lives in the URL (same param names as the design), so every filter combination is shareable
 * and survives refresh/back. Updates replace the history entry; filter tweaks never pile up in history.
 */
export function useCatalogParams() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const raw = searchParams.toString();
  const query = useMemo(() => parseCatalogQuery(new URLSearchParams(raw)), [raw]);

  /** Replace the whole query. */
  const set = useCallback(
    (next: CatalogQuery) => router.replace(`${pathname}?${serializeCatalogQuery(next).toString()}`, { scroll: false }),
    [router, pathname],
  );

  /** Merge a patch; any change returns to page 1 unless the patch sets `page` itself. */
  const update = useCallback((patch: Partial<CatalogQuery>) => set({ ...query, page: 1, ...patch }), [query, set]);

  return { query, update, set };
}
