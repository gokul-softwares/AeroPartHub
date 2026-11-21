"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createApiClient } from "@zeptron/api-client";
import { ApiProvider, QueryClient, QueryClientProvider } from "@zeptron/data";
import { configureStoreStorage, rehydrateStores } from "@zeptron/store";

// One API client per browser session: the mock keeps its in-memory state here.
const api = createApiClient({ mode: process.env.NEXT_PUBLIC_API_MODE, baseUrl: process.env.NEXT_PUBLIC_API_URL });

if (typeof window !== "undefined") {
  try {
    configureStoreStorage(window.localStorage);
  } catch {
    // Storage can be blocked (private mode); stores simply won't persist.
  }
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } } }));

  // Persisted stores skip hydration so SSR markup matches; restore saved state right after mount.
  useEffect(() => {
    void rehydrateStores();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <ApiProvider client={api}>{children}</ApiProvider>
    </QueryClientProvider>
  );
}
