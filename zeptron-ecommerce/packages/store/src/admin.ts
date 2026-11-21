import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AdminSession } from "@zeptron/types";
import { persistStorage, registerPersistedStore } from "./storage";

type AdminState = {
  session: AdminSession | null;
  signIn: (session: AdminSession) => void;
  signOut: () => void;
};

export const useAdminStore = create<AdminState>()(
  persist(
    (set) => ({ session: null, signIn: (session) => set({ session }), signOut: () => set({ session: null }) }),
    { name: "zeptron:admin-session", storage: persistStorage(), skipHydration: true },
  ),
);
registerPersistedStore(useAdminStore);
