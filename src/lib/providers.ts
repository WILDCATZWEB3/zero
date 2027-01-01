import { getAddress, isAddress } from "viem";
import { CHAINS, type ChainKey, explorerAddressUrl } from "./chains";
import { cached } from "./cache";
import { aggregateTokenMarket, collectCandidateTokens } from "./liquidity";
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
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  poolCount: number;
  truncated: boolean;
  pools: LiquidityPool[];
}

export async function fetchDexScreenerToken(
  chainKey: ChainKey,
  address: string
): Promise<DexScreenerTokenMarket | null> {
  const chain = CHAINS[chainKey];
  const dexChainId = chain.dexScreenerChainId;
  if (!dexChainId) return null;
  const lower = address.toLowerCase();

  return cached(`ds:token:${chainKey}:${lower}`, 60_000, async () => {
    const raw = await fetchJson<DexScreenerPairRaw[]>(
      `https://api.dexscreener.com/token-pairs/v1/${dexChainId}/${address}`,
      9_000
    );
    if (!Array.isArray(raw) || raw.length === 0) return null;
    const market = aggregateTokenMarket(address, raw, dexChainId);
    if (!market) return null;

    const pools: LiquidityPool[] = market.pools.map((p) => ({
      pairAddress: p.pairAddress,
      dexId: p.dexId,
      labels: p.labels,
      baseSymbol: p.baseSymbol,
      quoteSymbol: p.quoteSymbol,
      liquidityUsd: p.liquidityUsd,
      baseReserve: p.baseReserve,
      quoteReserve: p.quoteReserve,
      volume24hUsd: p.volume24hUsd,
      volume6hUsd: p.volume6hUsd,
      txns24hBuys: p.txns24hBuys,
      txns24hSells: p.txns24hSells,
      priceUsd: p.priceUsd,
      priceChange24h: p.priceChange24h,
      pairCreatedAt: p.pairCreatedAt,
      dexScreenerUrl: p.dexScreenerUrl,
      explorerUrl: isAddress(p.pairAddress) ? explorerAddressUrl(chain, p.pairAddress) : (p.dexScreenerUrl || chain.explorerUrl),
    }));

    return {
      priceUsd: market.priceUsd,
      priceChange24h: market.priceChange24h,
      marketCapUsd: market.marketCapUsd,
      fdvUsd: market.fdvUsd,
      liquidityUsd: market.liquidityUsd,
      volume24hUsd: market.volume24hUsd,
      poolCount: market.poolCount,
      truncated: market.truncated,
      pools,
    };
  });
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return out;
}

export async function fetchTrendingTokens(chainKey: ChainKey): Promise<TrendingTokenRecord[]> {
  const chain = CHAINS[chainKey];

  return cached(`trending:${chainKey}`, 2 * 60_000, async () => {
    if (chainKey === "mainnet") {
      const weth = "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73";
      const usdg = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
      const [wethPairs, usdgPairs, searchRes] = await Promise.all([
        fetchJson<DexScreenerPairRaw[]>(
          `https://api.dexscreener.com/token-pairs/v1/robinhood/${weth}`,
          9_000
        ),
        fetchJson<DexScreenerPairRaw[]>(
          `https://api.dexscreener.com/token-pairs/v1/robinhood/${usdg}`,
          9_000
        ),
        fetchJson<{ pairs?: DexScreenerPairRaw[] }>(
          "https://api.dexscreener.com/latest/dex/search?q=robinhood",
          9_000
        ),
      ]);

      const discovered = [
        ...(Array.isArray(wethPairs) ? wethPairs : []),
        ...(Array.isArray(usdgPairs) ? usdgPairs : []),
        ...(searchRes?.pairs || []),
      ];
      const candidates = collectCandidateTokens(discovered, "robinhood");
      const pinned = [
        { address: weth, name: "Robinhood Wrapped ETH", symbol: "WETH" },
        { address: usdg, name: "Global Dollar", symbol: "USDG" },
      ];
      for (const pin of pinned) {
        if (!candidates.some((c) => c.address.toLowerCase() === pin.address.toLowerCase())) {
          candidates.unshift(pin);
        }
      }

      const ranked = await mapLimit(candidates.slice(0, 16), 4, async (candidate) => {
        const own = await fetchDexScreenerToken("mainnet", candidate.address);
        if (!own) return null;
        return {
          address: getAddress(candidate.address),
          chain: "mainnet" as const,
          name: candidate.name,
          symbol: candidate.symbol,
          priceUsd: own.priceUsd,
          priceChange24h: own.priceChange24h,
          liquidityUsd: own.liquidityUsd,
          volume24hUsd: own.volume24hUsd,
          holdersCount: null,
          dexId: own.pools[0]?.dexId || null,
          poolCount: own.poolCount,
          source: "dexscreener" as const,
        };
      });

      return ranked
        .filter((row): row is NonNullable<typeof row> => Boolean(row))
        .sort((a, b) => (b.volume24hUsd || 0) - (a.volume24hUsd || 0) || (b.liquidityUsd || 0) - (a.liquidityUsd || 0))
        .slice(0, 10);
    }

    const bs = await fetchJson<{ items?: BlockscoutTokenData[] }>(
      `${chain.explorerApiUrl}/tokens?type=ERC-20`,
      9_000
    );
    return (bs?.items || [])
      .filter((t) => Boolean(t.address_hash || t.address))
      .slice(0, 10)
      .map((t) => ({
        address: getAddress((t.address_hash || t.address)!),
        chain: "testnet" as const,
        name: t.name || "Unknown Token",
        symbol: t.symbol || "?",
        priceUsd: t.exchange_rate ? Number(t.exchange_rate) : null,
        priceChange24h: null,
        liquidityUsd: null,
        volume24hUsd: null,
        holdersCount: Number(t.holders_count || t.holders || 0) || null,
        dexId: null,
        source: "blockscout" as const,
      }));
  });
}
