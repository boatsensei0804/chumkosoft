"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { createStore, type StoreApi } from "zustand/vanilla";
import { useStore } from "zustand";

export type ScannerQueueFilter = "ALL" | "PENDING" | "PROCESSING" | "FAILED" | "DONE";

type ScannerQueueState = {
  filter: ScannerQueueFilter;
  setFilter: (filter: ScannerQueueFilter) => void;
};

const ScannerQueueContext = createContext<StoreApi<ScannerQueueState> | null>(null);

export function ScannerQueueStateProvider({ children }: { children: ReactNode }): ReactNode {
  const [store] = useState(() => createStore<ScannerQueueState>()((set) => ({
    filter: "ALL",
    setFilter: (filter) => set({ filter }),
  })));

  return <ScannerQueueContext.Provider value={store}>{children}</ScannerQueueContext.Provider>;
}

export function useScannerQueueState<T>(selector: (state: ScannerQueueState) => T): T {
  const store = useContext(ScannerQueueContext);
  if (!store) throw new Error("useScannerQueueState must be used inside ScannerQueueStateProvider");
  return useStore(store, selector);
}
