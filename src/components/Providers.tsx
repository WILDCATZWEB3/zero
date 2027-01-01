"use client";

import React, { createContext, useContext, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DEFAULT_CHAIN, type ChainKey } from "@/lib/chains";

interface ChainCtx {
  chain: ChainKey;
  setChain: (c: ChainKey) => void;
}

const ChainContext = createContext<ChainCtx>({
  chain: DEFAULT_CHAIN,
  setChain: () => {},
});

export function useChain() {
  return useContext(ChainContext);
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  const [chain, setChain] = useState<ChainKey>(DEFAULT_CHAIN);

  return (
    <QueryClientProvider client={queryClient}>
      <ChainContext.Provider value={{ chain, setChain }}>
        {children}
      </ChainContext.Provider>
    </QueryClientProvider>
  );
}
