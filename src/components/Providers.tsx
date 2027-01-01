"use client";

import React, { createContext, useContext, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider, createConfig, http } from "wagmi";
import { injected } from "wagmi/connectors";
import { robinhoodMainnetChain, robinhoodTestnetChain, type ChainKey } from "@/lib/chains";

export const wagmiConfig = createConfig({
  chains: [robinhoodMainnetChain, robinhoodTestnetChain],
  connectors: [injected()],
  transports: {
    [robinhoodMainnetChain.id]: http("https://rpc.mainnet.chain.robinhood.com"),
    [robinhoodTestnetChain.id]: http("https://rpc.testnet.chain.robinhood.com"),
  },
  ssr: true,
});

interface ChainCtx {
  chain: ChainKey;
  setChain: (c: ChainKey) => void;
}

const ChainContext = createContext<ChainCtx>({
  chain: "mainnet",
  setChain: () => {},
});

export function useChain() {
  return useContext(ChainContext);
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  const [chain, setChain] = useState<ChainKey>("mainnet");

  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <ChainContext.Provider value={{ chain, setChain }}>
          {children}
        </ChainContext.Provider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
