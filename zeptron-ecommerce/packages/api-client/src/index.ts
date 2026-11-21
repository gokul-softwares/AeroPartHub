import { createHttpApi } from "./http-api";
import { createMockApi } from "./mock-api";
import type { ApiClient, ApiMode } from "./types";

export * from "./types";
export { createMockApi, createHttpApi };

/** Pick the implementation from env (`NEXT_PUBLIC_API_MODE` / `EXPO_PUBLIC_API_MODE`). Defaults to mock. */
export function createApiClient(options: { mode?: string; baseUrl?: string } = {}): ApiClient {
  const mode: ApiMode = options.mode === "http" ? "http" : "mock";
  return mode === "http" ? createHttpApi(options.baseUrl ?? "") : createMockApi();
}
