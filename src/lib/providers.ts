import { getAddress, isAddress } from "viem";
import { CHAINS, type ChainKey, explorerAddressUrl } from "./chains";
import { cached } from "./cache";
import type { LiquidityPool, TrendingTokenRecord } from "./types";

async function fetchJson<T>(url: string, timeoutMs = 10_000): Promise<T | null> {
  try {
    const res = await fetch(url, {
      headers: {
        accept: "application/json",
        "user-agent": "PROOF-Token-Intelligence/1.0",
      },
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const ct = res.headers.get("content-type") || "";
    if (!ct.includes("application/json")) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export interface SourcifyContractData {
  match: "exact_match" | "match" | null;
  verifiedAt?: string;
  abi?: Array<{ type: string; name?: string; inputs?: Array<{ name: string; type: string }>; stateMutability?: string }>;
  sources?: Record<string, { content: string }>;
  compilation?: {
    name?: string;
    compilerVersion?: string;
  };
  proxyResolution?: {
    isProxy?: boolean;
    proxyType?: string;
    implementations?: Array<{ address: string; name?: string }>;
  };
}

export async function fetchSourcifyContract(
  chainKey: ChainKey,
  address: string
): Promise<SourcifyContractData | null> {
  const chain = CHAINS[chainKey];
  if (!chain.sourcifySupported) return null;
  const checksum = getAddress(address);
  return cached(`sourcify:${chain.id}:${checksum}`, 10 * 60_000, async () => {
    const url = `https://sourcify.dev/server/v2/contract/${chain.id}/${checksum}?fields=abi,sources,compilation,proxyResolution`;
    const data = await fetchJson<SourcifyContractData>(url, 10_000);
    if (!data || !data.match) return null;
    return data;
  });
}

export interface BlockscoutTokenData {
  address_hash?: string;
  address?: string;
  name?: string;
  symbol?: string;
  decimals?: string;
  total_supply?: string;
  holders_count?: string;
  holders?: string;
  exchange_rate?: string | null;
  circulating_market_cap?: string | null;
  type?: string;
}

export interface BlockscoutSmartContract {
  is_verified?: boolean;
  is_partially_verified?: boolean;
  name?: string;
  compiler_version?: string;
  abi?: Array<{ type: string; name?: string; inputs?: Array<{ name: string; type: string }>; stateMutability?: string }>;
  source_code?: string;
  proxy_type?: string | null;
  implementations?: Array<{ address_hash?: string; address?: string; name?: string }>;
}

export interface BlockscoutHolderItem {
  address: {
    hash: string;
    is_contract?: boolean;
    name?: string | null;
  };
  value: string;
}

export interface BlockscoutTransferItem {
  tx_hash?: string;
  transaction_hash?: string;
  block_number?: number;
  timestamp?: string;
  from: { hash: string };
  to: { hash: string };
  total?: { value: string; decimals?: string };
}

export async function fetchBlockscoutToken(
  chainKey: ChainKey,
  address: string
): Promise<BlockscoutTokenData | null> {
  const chain = CHAINS[chainKey];
  return cached(`bs:token:${chainKey}:${address.toLowerCase()}`, 2 * 60_000, () =>
    fetchJson<BlockscoutTokenData>(`${chain.explorerApiUrl}/tokens/${address}`, 7_000)
  );
}

export async function fetchBlockscoutContract(
  chainKey: ChainKey,
  address: string
): Promise<BlockscoutSmartContract | null> {
  const chain = CHAINS[chainKey];
  return cached(`bs:contract:${chainKey}:${address.toLowerCase()}`, 10 * 60_000, () =>
    fetchJson<BlockscoutSmartContract>(`${chain.explorerApiUrl}/smart-contracts/${address}`, 7_000)
  );
}

export async function fetchBlockscoutHolders(
  chainKey: ChainKey,
  address: string
): Promise<BlockscoutHolderItem[] | null> {
  const chain = CHAINS[chainKey];
  return cached(`bs:holders:${chainKey}:${address.toLowerCase()}`, 2 * 60_000, async () => {
    const res = await fetchJson<{ items?: BlockscoutHolderItem[] }>(
      `${chain.explorerApiUrl}/tokens/${address}/holders`,
      7_000
    );
    return res?.items || null;
  });
}

export async function fetchBlockscoutTransfers(
  chainKey: ChainKey,
  address: string
): Promise<BlockscoutTransferItem[] | null> {
  const chain = CHAINS[chainKey];
  return cached(`bs:transfers:${chainKey}:${address.toLowerCase()}`, 60_000, async () => {
    const res = await fetchJson<{ items?: BlockscoutTransferItem[] }>(
      `${chain.explorerApiUrl}/tokens/${address}/transfers`,
      7_000
    );
    return res?.items || null;
  });
}

interface DexScreenerPairRaw {
  chainId: string;
  dexId: string;
  url?: string;
  pairAddress: string;
  labels?: string[];
  baseToken: { address: string; name: string; symbol: string };
  quoteToken: { address: string; name: string; symbol: string };
  priceUsd?: string;
  priceChange?: { h24?: number };
  volume?: { h24?: number; h6?: number };
  txns?: { h24?: { buys?: number; sells?: number } };
  liquidity?: { usd?: number; base?: number; quote?: number };
  fdv?: number;
  marketCap?: number;
  pairCreatedAt?: number;
}

export interface DexScreenerTokenMarket {
  priceUsd: number | null;
  priceChange24h: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  pools: LiquidityPool[];
}

export async function fetchDexScreenerToken(
  chainKey: ChainKey,
  address: string
): Promise<DexScreenerTokenMarket | null> {
  const chain = CHAINS[chainKey];
  if (!chain.dexScreenerChainId) return null;
  const lower = address.toLowerCase();

  return cached(`ds:token:${chainKey}:${lower}`, 60_000, async () => {
    const raw = await fetchJson<DexScreenerPairRaw[]>(
      `https://api.dexscreener.com/token-pairs/v1/${chain.dexScreenerChainId}/${address}`,
      9_000
    );
    if (!Array.isArray(raw) || raw.length === 0) return null;

    const pairs = raw
      .filter((p) => p.chainId === chain.dexScreenerChainId)
      .sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0));

    if (!pairs.length) return null;

    const primary = pairs.find((p) => p.baseToken?.address?.toLowerCase() === lower) || pairs[0];
    const priceUsd =
      primary.baseToken?.address?.toLowerCase() === lower && primary.priceUsd
        ? Number(primary.priceUsd)
        : null;

    const pools: LiquidityPool[] = pairs.slice(0, 12).map((p) => ({
      pairAddress: p.pairAddress,
      dexId: p.dexId || "dex",
      labels: p.labels || [],
      baseSymbol: p.baseToken?.symbol || "?",
      quoteSymbol: p.quoteToken?.symbol || "?",
      liquidityUsd: typeof p.liquidity?.usd === "number" ? p.liquidity.usd : null,
      baseReserve: typeof p.liquidity?.base === "number" ? p.liquidity.base : null,
      quoteReserve: typeof p.liquidity?.quote === "number" ? p.liquidity.quote : null,
      volume24hUsd: typeof p.volume?.h24 === "number" ? p.volume.h24 : null,
      volume6hUsd: typeof p.volume?.h6 === "number" ? p.volume.h6 : null,
      txns24hBuys: typeof p.txns?.h24?.buys === "number" ? p.txns.h24.buys : null,
      txns24hSells: typeof p.txns?.h24?.sells === "number" ? p.txns.h24.sells : null,
      priceUsd: p.priceUsd ? Number(p.priceUsd) : null,
      priceChange24h: typeof p.priceChange?.h24 === "number" ? p.priceChange.h24 : null,
      pairCreatedAt: typeof p.pairCreatedAt === "number" ? p.pairCreatedAt : null,
      dexScreenerUrl: p.url || null,
      explorerUrl: isAddress(p.pairAddress) ? explorerAddressUrl(chain, p.pairAddress) : (p.url || chain.explorerUrl),
    }));

    return {
      priceUsd: Number.isFinite(priceUsd) ? priceUsd : null,
      priceChange24h:
        typeof primary.priceChange?.h24 === "number" ? primary.priceChange.h24 : null,
      marketCapUsd:
        primary.baseToken?.address?.toLowerCase() === lower &&
        typeof primary.marketCap === "number"
          ? primary.marketCap
          : null,
      fdvUsd:
        primary.baseToken?.address?.toLowerCase() === lower &&
        typeof primary.fdv === "number"
          ? primary.fdv
          : null,
      pools,
    };
  });
}

export async function fetchTrendingTokens(chainKey: ChainKey): Promise<TrendingTokenRecord[]> {
  const chain = CHAINS[chainKey];

  return cached(`trending:${chainKey}`, 2 * 60_000, async () => {
    if (chainKey === "mainnet") {
      // Pull real active pools paired with Robinhood Chain WETH + Robinhood search pairs
      const weth = "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73";
      const [wethPairs, searchRes] = await Promise.all([
        fetchJson<DexScreenerPairRaw[]>(
          `https://api.dexscreener.com/token-pairs/v1/robinhood/${weth}`,
          9_000
        ),
        fetchJson<{ pairs?: DexScreenerPairRaw[] }>(
          "https://api.dexscreener.com/latest/dex/search?q=robinhood",
          9_000
        ),
      ]);

      const allPairs = [
        ...(Array.isArray(wethPairs) ? wethPairs : []),
        ...(searchRes?.pairs || []).filter((p) => p.chainId === "robinhood"),
      ];

      const byAddr = new Map<string, TrendingTokenRecord>();
      for (const p of allPairs) {
        if (p.chainId !== "robinhood") continue;
        const t = p.baseToken;
        if (!t?.address || t.address === "0x0000000000000000000000000000000000000000") continue;
        const key = t.address.toLowerCase();
        const liq = typeof p.liquidity?.usd === "number" ? p.liquidity.usd : 0;
        const existing = byAddr.get(key);
        if (!existing || liq > (existing.liquidityUsd || 0)) {
          byAddr.set(key, {
            address: getAddress(t.address),
            chain: "mainnet",
            name: t.name || t.symbol,
            symbol: t.symbol || "?",
            priceUsd: p.priceUsd ? Number(p.priceUsd) : null,
            priceChange24h: typeof p.priceChange?.h24 === "number" ? p.priceChange.h24 : null,
            liquidityUsd: typeof p.liquidity?.usd === "number" ? p.liquidity.usd : null,
            volume24hUsd: typeof p.volume?.h24 === "number" ? p.volume.h24 : null,
            holdersCount: null,
            dexId: p.dexId || null,
            source: "dexscreener",
          });
        }
      }

      // Ensure USDG is included if paired as quote
      for (const p of allPairs) {
        if (p.chainId !== "robinhood") continue;
        const q = p.quoteToken;
        if (!q?.address || q.address === "0x0000000000000000000000000000000000000000") continue;
        const key = q.address.toLowerCase();
        if (!byAddr.has(key) && (p.liquidity?.usd || 0) > 10_000) {
          byAddr.set(key, {
            address: getAddress(q.address),
            chain: "mainnet",
            name: q.name || q.symbol,
            symbol: q.symbol || "?",
            priceUsd: q.symbol === "USDG" ? 1 : null,
            priceChange24h: null,
            liquidityUsd: typeof p.liquidity?.usd === "number" ? p.liquidity.usd : null,
            volume24hUsd: typeof p.volume?.h24 === "number" ? p.volume.h24 : null,
            holdersCount: null,
            dexId: p.dexId || null,
            source: "dexscreener",
          });
        }
      }

      return [...byAddr.values()]
        .sort((a, b) => (b.volume24hUsd || 0) + (b.liquidityUsd || 0) * 0.25 - ((a.volume24hUsd || 0) + (a.liquidityUsd || 0) * 0.25))
        .slice(0, 10);
    }

    // Testnet: pull real ERC-20 tokens from Blockscout Testnet API
    const bs = await fetchJson<{ items?: BlockscoutTokenData[] }>(
      `${chain.explorerApiUrl}/tokens?type=ERC-20`,
      9_000
    );
    return (bs?.items || [])
      .filter((t) => Boolean(t.address_hash || t.address))
      .slice(0, 10)
      .map((t) => ({
        address: getAddress((t.address_hash || t.address)!),
        chain: "testnet",
        name: t.name || "Unknown Token",
        symbol: t.symbol || "?",
        priceUsd: t.exchange_rate ? Number(t.exchange_rate) : null,
        priceChange24h: null,
        liquidityUsd: null,
        volume24hUsd: null,
        holdersCount: Number(t.holders_count || t.holders || 0) || null,
        dexId: null,
        source: "blockscout",
      }));
  });
}
