import { useEffect, useState, type ReactNode } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createApiClient } from "@zeptron/api-client";
import { ApiProvider, QueryClient, QueryClientProvider } from "@zeptron/data";
import { configureStoreStorage, rehydrateStores } from "@zeptron/store";

// One API client per app session: the mock keeps its in-memory state here.
const api = createApiClient({ mode: process.env.EXPO_PUBLIC_API_MODE, baseUrl: process.env.EXPO_PUBLIC_API_URL });
configureStoreStorage(AsyncStorage);

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  useEffect(() => {
    void rehydrateStores();
  }, []);
  return (
    <QueryClientProvider client={queryClient}>
      <ApiProvider client={api}>{children}</ApiProvider>
    </QueryClientProvider>
  );
}
