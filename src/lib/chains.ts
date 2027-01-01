export type ChainKey = "solana" | "solana-devnet" | "robinhood-mainnet" | "robinhood-testnet";

export type ChainFamily = "solana" | "evm";

export interface ChainConfig {
  key: ChainKey;
  family: ChainFamily;
  id: number | string;
  name: string;
  shortName: string;
  nativeSymbol: string;
  rpcUrl: string;
  fallbackRpcUrls: string[];
  explorerUrl: string;
  dexScreenerChainId: string | null;
  isTestnet: boolean;
  hidden?: boolean;
  featuredTokens: { address: string; symbol: string; name: string }[];
}

const solanaMainnetRpc =
  process.env.SOLANA_RPC_URL?.trim() ||
  "https://api.mainnet-beta.solana.com";

const solanaDevnetRpc =
  process.env.SOLANA_DEVNET_RPC_URL?.trim() ||
  "https://api.devnet.solana.com";

const robinhoodMainnetRpc =
  process.env.ROBINHOOD_MAINNET_RPC_URL?.trim() ||
  "https://rpc.mainnet.chain.robinhood.com";

const robinhoodTestnetRpc =
  process.env.ROBINHOOD_TESTNET_RPC_URL?.trim() ||
  "https://rpc.testnet.chain.robinhood.com";

export const DEFAULT_CHAIN: ChainKey = "solana";
export const VISIBLE_CHAINS: ChainKey[] = ["solana", "solana-devnet"];

export const CHAINS: Record<ChainKey, ChainConfig> = {
  solana: {
    key: "solana",
    family: "solana",
    id: "solana-mainnet",
    name: "Solana",
    shortName: "Mainnet",
    nativeSymbol: "SOL",
    rpcUrl: solanaMainnetRpc,
    fallbackRpcUrls: ["https://solana-rpc.publicnode.com"],
    explorerUrl: "https://solscan.io",
    dexScreenerChainId: "solana",
    isTestnet: false,
    featuredTokens: [
      {
        address: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
        symbol: "BONK",
        name: "Bonk",
      },
      {
        address: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
        symbol: "JUP",
        name: "Jupiter",
      },
      {
        address: "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo",
        symbol: "PYUSD",
        name: "PayPal USD (Token-2022)",
      },
    ],
  },
  "solana-devnet": {
    key: "solana-devnet",
    family: "solana",
    id: "solana-devnet",
    name: "Solana Devnet",
    shortName: "Devnet",
    nativeSymbol: "SOL",
    rpcUrl: solanaDevnetRpc,
    fallbackRpcUrls: [],
    explorerUrl: "https://solscan.io",
    dexScreenerChainId: null,
    isTestnet: true,
    featuredTokens: [
      {
        address: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
        symbol: "USDC",
        name: "USDC (Devnet)",
      },
    ],
  },
  // Kept in multi-chain registry for future re-enablement; hidden from visible UI.
  "robinhood-mainnet": {
    key: "robinhood-mainnet",
    family: "evm",
    id: 4663,
    name: "Robinhood Chain",
    shortName: "Mainnet",
    nativeSymbol: "ETH",
    rpcUrl: robinhoodMainnetRpc,
    fallbackRpcUrls: [],
    explorerUrl: "https://robinhoodchain.blockscout.com",
    dexScreenerChainId: "robinhood",
    isTestnet: false,
    hidden: true,
    featuredTokens: [],
  },
  "robinhood-testnet": {
    key: "robinhood-testnet",
    family: "evm",
    id: 46630,
    name: "Robinhood Chain Testnet",
    shortName: "Testnet",
    nativeSymbol: "ETH",
    rpcUrl: robinhoodTestnetRpc,
    fallbackRpcUrls: [],
    explorerUrl: "https://explorer.testnet.chain.robinhood.com",
    dexScreenerChainId: null,
    isTestnet: true,
    hidden: true,
    featuredTokens: [],
  },
};

export function resolveChain(input?: string | null): ChainConfig {
  const norm = (input || "").trim().toLowerCase();
  if (norm === "solana-devnet" || norm === "devnet") return CHAINS["solana-devnet"];
  if (norm === "robinhood-mainnet" || norm === "4663") return CHAINS["robinhood-mainnet"];
  if (norm === "robinhood-testnet" || norm === "46630") return CHAINS["robinhood-testnet"];
  return CHAINS.solana;
}

function clusterQuery(chain: ChainConfig): string {
  return chain.key === "solana-devnet" ? "?cluster=devnet" : "";
}

export function explorerAddressUrl(chain: ChainConfig, address: string): string {
  if (chain.family === "solana") {
    return `${chain.explorerUrl}/account/${address}${clusterQuery(chain)}`;
  }
  return `${chain.explorerUrl}/address/${address}`;
}

export function explorerTokenUrl(chain: ChainConfig, address: string): string {
  if (chain.family === "solana") {
    return `${chain.explorerUrl}/token/${address}${clusterQuery(chain)}`;
  }
  return `${chain.explorerUrl}/token/${address}`;
}

export function explorerTxUrl(chain: ChainConfig, txHash: string): string {
  if (chain.family === "solana") {
    return `${chain.explorerUrl}/tx/${txHash}${clusterQuery(chain)}`;
  }
  return `${chain.explorerUrl}/tx/${txHash}`;
}

export function explorerBlockUrl(chain: ChainConfig, blockNumber: number | string): string {
  if (chain.family === "solana") {
    return `${chain.explorerUrl}/block/${blockNumber}${clusterQuery(chain)}`;
  }
  return `${chain.explorerUrl}/block/${blockNumber}`;
}
