import { CHAINS, explorerAddressUrl, type ChainKey } from "./chains";
import { cached } from "./cache";
import { aggregateTokenMarket, collectCandidateTokens } from "./liquidity";
import type { LiquidityPool, TrendingTokenRecord } from "./types";

async function fetchJson<T>(url: string, timeoutMs = 8_000): Promise<T | null> {
  try {
    const res = await fetch(url, {
      headers: { accept: "application/json", "user-agent": "zero-scanner/1.0" },
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

interface DexScreenerPairRaw {
  chainId: string;
  dexId: string;
  url?: string;
  pairAddress: string;
  labels?: string[];
  baseToken?: { address: string; name: string; symbol: string };
  quoteToken?: { address: string; name: string; symbol: string };
  priceUsd?: string;
  priceNative?: string;
  priceChange?: { h24?: number };
  volume?: { h24?: number; h6?: number };
  txns?: { h24?: { buys?: number; sells?: number } };
  liquidity?: { usd?: number; base?: number; quote?: number };
  fdv?: number;
  marketCap?: number;
  pairCreatedAt?: number;
  info?: { imageUrl?: string };
}

export interface DexScreenerTokenMarket {
  priceUsd: number | null;
  priceChange24h: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  imageUrl: string | null;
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

  return cached(`ds:token:${chainKey}:${address}`, 60_000, async () => {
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
      explorerUrl: p.pairAddress ? explorerAddressUrl(chain, p.pairAddress) : (p.dexScreenerUrl || chain.explorerUrl),
    }));

    return {
      priceUsd: market.priceUsd,
      priceChange24h: market.priceChange24h,
      marketCapUsd: market.marketCapUsd,
      fdvUsd: market.fdvUsd,
      liquidityUsd: market.liquidityUsd,
      volume24hUsd: market.volume24hUsd,
      imageUrl: market.imageUrl,
      poolCount: market.poolCount,
      truncated: market.truncated,
      pools,
    };
  });
}

export interface JupiterTokenInfo {
  id: string;
  name?: string;
  symbol?: string;
  icon?: string;
  decimals?: number;
  dev?: string;
  holderCount?: number;
  fdv?: number;
  mcap?: number;
  usdPrice?: number;
  liquidity?: number;
  launchpad?: string;
  isVerified?: boolean;
  stats24h?: {
    priceChange?: number;
    holderChange?: number;
    liquidityChange?: number;
    buyVolume?: number;
    sellVolume?: number;
    numBuys?: number;
    numSells?: number;
    numTraders?: number;
  };
}

export async function fetchJupiterToken(mint: string): Promise<JupiterTokenInfo | null> {
  return cached(`jup:token:${mint}`, 60_000, async () => {
    const rows = await fetchJson<JupiterTokenInfo[]>(
      `https://lite-api.jup.ag/tokens/v2/search?query=${encodeURIComponent(mint)}`,
      7_000
    );
    if (!Array.isArray(rows)) return null;
    return rows.find((r) => r.id === mint) || null;
  });
}

export async function fetchJupiterPrice(mint: string): Promise<number | null> {
  return cached(`jup:price:${mint}`, 60_000, async () => {
    const data = await fetchJson<Record<string, { usdPrice?: number }>>(
      `https://lite-api.jup.ag/price/v3?ids=${encodeURIComponent(mint)}`,
      6_000
    );
    const price = data?.[mint]?.usdPrice;
    return typeof price === "number" && Number.isFinite(price) ? price : null;
  });
}

export interface RugCheckReport {
  tokenMeta?: {
    name?: string;
    symbol?: string;
    uri?: string;
    mutable?: boolean;
    updateAuthority?: string;
  };
  totalHolders?: number;
  topHolders?: {
    address: string;
    owner?: string;
    amount: number;
    decimals: number;
    pct: number;
    uiAmount: number;
    uiAmountString?: string;
    insider?: boolean;
  }[];
  knownAccounts?: Record<string, { name?: string; type?: string }>;
  markets?: {
    marketType?: string;
    pubkey?: string;
    lp?: {
      lpLockedPct?: number;
      lpLockedUSD?: number;
      lpUnlocked?: number;
      lpCurrentSupply?: number;
      lpBurned?: number;
    };
  }[];
}

export async function fetchRugCheckReport(mint: string): Promise<RugCheckReport | null> {
  return cached(`rugcheck:${mint}`, 90_000, async () => {
    return fetchJson<RugCheckReport>(
      `https://api.rugcheck.xyz/v1/tokens/${encodeURIComponent(mint)}/report`,
      9_000
    );
  });
}

export async function fetchOffchainMetadataJson(uri: string): Promise<{ name?: string; symbol?: string; image?: string } | null> {
  const clean = (uri || "").trim();
  if (!clean) return null;
  const resolved = clean.startsWith("ipfs://")
    ? `https://ipfs.io/ipfs/${clean.slice(7)}`
    : clean.startsWith("ar://")
      ? `https://arweave.net/${clean.slice(5)}`
      : clean;
  if (!/^https?:\/\//i.test(resolved)) return null;
  return cached(`meta:json:${resolved}`, 15 * 60_000, async () => {
    return fetchJson<{ name?: string; symbol?: string; image?: string }>(resolved, 5_000);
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
  if (chainKey !== "solana") return [];

  return cached(`trending:${chainKey}`, 2 * 60_000, async () => {
    const pinned = [
      { address: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", name: "Bonk", symbol: "BONK" },
      { address: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", name: "Jupiter", symbol: "JUP" },
      { address: "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", name: "PayPal USD", symbol: "PYUSD" },
      { address: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", name: "dogwifhat", symbol: "WIF" },
      { address: "pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn", name: "Pump", symbol: "PUMP" },
    ];

    const [boosts, searchRes] = await Promise.all([
      fetchJson<{ chainId?: string; tokenAddress?: string }[]>(
        "https://api.dexscreener.com/token-boosts/top/v1",
        7_000
      ),
      fetchJson<{ pairs?: DexScreenerPairRaw[] }>(
        "https://api.dexscreener.com/latest/dex/search?q=solana",
        7_000
      ),
    ]);

    const candidates = new Map<string, { address: string; name: string; symbol: string }>();
    for (const p of pinned) candidates.set(p.address, p);

    if (Array.isArray(boosts)) {
      for (const b of boosts) {
        if (b.chainId === "solana" && b.tokenAddress && !candidates.has(b.tokenAddress)) {
          candidates.set(b.tokenAddress, { address: b.tokenAddress, name: "", symbol: "" });
        }
        if (candidates.size >= 14) break;
      }
    }

    for (const c of collectCandidateTokens(searchRes?.pairs || [], "solana")) {
      if (!candidates.has(c.address)) candidates.set(c.address, c);
      if (candidates.size >= 14) break;
    }

    const ranked = await mapLimit([...candidates.values()], 4, async (cand) => {
      const own = await fetchDexScreenerToken("solana", cand.address);
      if (!own) return null;
      const topPool = own.pools[0];
      const symbol = cand.symbol || (topPool ? topPool.baseSymbol : "?");
      const name = cand.name || symbol;
      return {
        address: cand.address,
        chain: "solana" as const,
        name,
        symbol,
        imageUrl: own.imageUrl,
        priceUsd: own.priceUsd,
        priceChange24h: own.priceChange24h,
        liquidityUsd: own.liquidityUsd,
        volume24hUsd: own.volume24hUsd,
        holdersCount: null,
        dexId: topPool?.dexId || null,
        poolCount: own.poolCount,
        source: "dexscreener" as const,
      };
    });

    return ranked
      .filter((row): row is NonNullable<typeof row> => Boolean(row))
      .sort((a, b) => (b.volume24hUsd || 0) - (a.volume24hUsd || 0) || (b.liquidityUsd || 0) - (a.liquidityUsd || 0))
      .slice(0, 10);
  });
}
