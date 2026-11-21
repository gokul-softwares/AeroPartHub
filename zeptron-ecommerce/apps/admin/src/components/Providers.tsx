"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createApiClient } from "@zeptron/api-client";
import { ApiProvider, QueryClient, QueryClientProvider } from "@zeptron/data";
import { configureStoreStorage, rehydrateStores } from "@zeptron/store";

const api = createApiClient({ mode: process.env.NEXT_PUBLIC_API_MODE, baseUrl: process.env.NEXT_PUBLIC_API_URL });

if (typeof window !== "undefined") {
  try {
    configureStoreStorage(window.localStorage);
  } catch {
    // Storage can be blocked (private mode); the session just won't persist.
  }
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } } }));
  useEffect(() => {
    void rehydrateStores();
  }, []);
  return (
    <QueryClientProvider client={queryClient}>
      <ApiProvider client={api}>{children}</ApiProvider>
    </QueryClientProvider>
  );
}
