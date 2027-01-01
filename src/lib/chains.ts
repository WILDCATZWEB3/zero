import { defineChain, type Chain } from "viem";

export type ChainKey = "mainnet" | "testnet";

export interface ChainConfig {
  key: ChainKey;
  id: number;
  name: string;
  shortName: string;
  nativeSymbol: string;
  rpcUrl: string;
  explorerUrl: string;
  explorerApiUrl: string;
  dexScreenerChainId: string | null;
  sourcifySupported: boolean;
  isTestnet: boolean;
  viemChain: Chain;
  featuredTokens: { address: string; symbol: string; name: string }[];
}

const mainnetRpc =
  process.env.ROBINHOOD_MAINNET_RPC_URL?.trim() ||
  "https://rpc.mainnet.chain.robinhood.com";

const testnetRpc =
  process.env.ROBINHOOD_TESTNET_RPC_URL?.trim() ||
  "https://rpc.testnet.chain.robinhood.com";

export const robinhoodMainnetChain = defineChain({
  id: 4663,
  name: "Robinhood Chain",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: {
    default: { http: [mainnetRpc] },
  },
  blockExplorers: {
    default: {
      name: "Robinhood Chain Blockscout",
      url: "https://robinhoodchain.blockscout.com",
    },
  },
});

export const robinhoodTestnetChain = defineChain({
  id: 46630,
  name: "Robinhood Chain Testnet",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: {
    default: { http: [testnetRpc] },
  },
  blockExplorers: {
    default: {
      name: "Robinhood Chain Testnet Explorer",
      url: "https://explorer.testnet.chain.robinhood.com",
    },
  },
  testnet: true,
});

export const CHAINS: Record<ChainKey, ChainConfig> = {
  mainnet: {
    key: "mainnet",
    id: 4663,
    name: "Robinhood Chain",
    shortName: "Mainnet",
    nativeSymbol: "ETH",
    rpcUrl: mainnetRpc,
    explorerUrl: "https://robinhoodchain.blockscout.com",
    explorerApiUrl:
      process.env.ROBINHOOD_MAINNET_EXPLORER_API_URL?.trim() ||
      "https://robinhoodchain.blockscout.com/api/v2",
    dexScreenerChainId: "robinhood",
    sourcifySupported: true,
    isTestnet: false,
    viemChain: robinhoodMainnetChain,
    featuredTokens: [
      {
        address: "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73",
        symbol: "WETH",
        name: "Robinhood Wrapped ETH",
      },
      {
        address: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168",
        symbol: "USDG",
        name: "Global Dollar",
      },
      {
        address: "0x008Df4b3E857D06c4603Aeb11F267ccD32ce2005",
        symbol: "ROBINHOOD",
        name: "Robinhood",
      },
      {
        address: "0x5173D45A1191eE33cBB7D8c7e65f21B04eD54802",
        symbol: "RAM",
        name: "Ramses",
      },
    ],
  },
  testnet: {
    key: "testnet",
    id: 46630,
    name: "Robinhood Chain Testnet",
    shortName: "Testnet",
    nativeSymbol: "ETH",
    rpcUrl: testnetRpc,
    explorerUrl: "https://explorer.testnet.chain.robinhood.com",
    explorerApiUrl:
      process.env.ROBINHOOD_TESTNET_EXPLORER_API_URL?.trim() ||
      "https://explorer.testnet.chain.robinhood.com/api/v2",
    dexScreenerChainId: null,
    sourcifySupported: true,
    isTestnet: true,
    viemChain: robinhoodTestnetChain,
    featuredTokens: [
      {
        address: "0x5884aD2f920c162CFBbACc88C9C51AA75eC09E02",
        symbol: "AMZN",
        name: "Amazon",
      },
      {
        address: "0xC9f9c86933092BbbfFF3CCb4b105A4A94bf3Bd4E",
        symbol: "TSLA",
        name: "Tesla",
      },
      {
        address: "0x71178BAc73cBeb415514eB542a8995b82669778d",
        symbol: "AMD",
        name: "AMD",
      },
      {
        address: "0x1FBE1a0e43594b3455993B5dE5Fd0A7A266298d0",
        symbol: "PLTR",
        name: "Palantir Technologies",
      },
    ],
  },
};

export function resolveChain(input?: string | null): ChainConfig {
  if (input === "testnet" || input === "46630") return CHAINS.testnet;
  return CHAINS.mainnet;
}

export function explorerAddressUrl(chain: ChainConfig, address: string): string {
  return `${chain.explorerUrl}/address/${address}`;
}

export function explorerTokenUrl(chain: ChainConfig, address: string): string {
  return `${chain.explorerUrl}/token/${address}`;
}

export function explorerTxUrl(chain: ChainConfig, txHash: string): string {
  return `${chain.explorerUrl}/tx/${txHash}`;
}

export function explorerBlockUrl(chain: ChainConfig, blockNumber: number | string): string {
  return `${chain.explorerUrl}/block/${blockNumber}`;
}
