export interface DexPairLike {
  chainId?: string;
  dexId?: string;
  url?: string;
  pairAddress?: string;
  labels?: string[];
  baseToken?: { address?: string; name?: string; symbol?: string };
  quoteToken?: { address?: string; name?: string; symbol?: string };
  priceUsd?: string;
  priceNative?: string;
  priceChange?: { h24?: number };
  volume?: { h24?: number; h6?: number };
  txns?: { h24?: { buys?: number; sells?: number } };
  liquidity?: { usd?: number; base?: number; quote?: number };
  fdv?: number;
  marketCap?: number;
  pairCreatedAt?: number;
}

export interface AggregatedPool {
  pairAddress: string;
  dexId: string;
  labels: string[];
  baseSymbol: string;
  quoteSymbol: string;
  baseAddress: string;
  quoteAddress: string;
  tokenSide: "base" | "quote";
  liquidityUsd: number | null;
  baseReserve: number | null;
  quoteReserve: number | null;
  volume24hUsd: number | null;
  volume6hUsd: number | null;
  txns24hBuys: number | null;
  txns24hSells: number | null;
  priceUsd: number | null;
  priceChange24h: number | null;
  pairCreatedAt: number | null;
  dexScreenerUrl: string | null;
}

export interface AggregatedMarket {
  priceUsd: number | null;
  priceChange24h: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  poolCount: number;
  pools: AggregatedPool[];
  truncated: boolean;
}

const ZERO = "0x0000000000000000000000000000000000000000";

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function addr(value: string | undefined): string {
  return (value || "").toLowerCase();
}

/** Keep pools that contain the token, on the requested chain, once per pair address. */
export function uniquePoolsForToken(
  token: string,
  pairs: DexPairLike[],
  chainId: string
): DexPairLike[] {
  const target = token.toLowerCase();
  const seen = new Set<string>();
  const out: DexPairLike[] = [];
  for (const pair of pairs) {
    if (pair.chainId && pair.chainId !== chainId) continue;
    const base = addr(pair.baseToken?.address);
    const quote = addr(pair.quoteToken?.address);
    if (base !== target && quote !== target) continue;
    const id = (pair.pairAddress || "").toLowerCase();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(pair);
  }
  return out.sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0));
}

function tokenPriceUsd(token: string, pair: DexPairLike): number | null {
  const target = token.toLowerCase();
  const base = addr(pair.baseToken?.address);
  if (base !== target) return null;
  const price = pair.priceUsd ? Number(pair.priceUsd) : NaN;
  return Number.isFinite(price) ? price : null;
}

export function aggregateTokenMarket(
  token: string,
  pairs: DexPairLike[],
  chainId: string,
  pageLimit = 30
): AggregatedMarket | null {
  const unique = uniquePoolsForToken(token, pairs, chainId);
  if (!unique.length) return null;

  const pools: AggregatedPool[] = unique.map((pair) => {
    const base = addr(pair.baseToken?.address);
    const side: "base" | "quote" = base === token.toLowerCase() ? "base" : "quote";
    return {
      pairAddress: pair.pairAddress || "",
      dexId: pair.dexId || "dex",
      labels: pair.labels || [],
      baseSymbol: pair.baseToken?.symbol || "?",
      quoteSymbol: pair.quoteToken?.symbol || "?",
      baseAddress: pair.baseToken?.address || "",
      quoteAddress: pair.quoteToken?.address || "",
      tokenSide: side,
      liquidityUsd: num(pair.liquidity?.usd),
      baseReserve: num(pair.liquidity?.base),
      quoteReserve: num(pair.liquidity?.quote),
      volume24hUsd: num(pair.volume?.h24),
      volume6hUsd: num(pair.volume?.h6),
      txns24hBuys: num(pair.txns?.h24?.buys),
      txns24hSells: num(pair.txns?.h24?.sells),
      priceUsd: side === "base" && pair.priceUsd ? Number(pair.priceUsd) || null : null,
      priceChange24h: side === "base" ? num(pair.priceChange?.h24) : null,
      pairCreatedAt: num(pair.pairCreatedAt),
      dexScreenerUrl: pair.url || null,
    };
  });

  const priced = unique.find((pair) => tokenPriceUsd(token, pair) !== null) || null;
  const priceUsd = priced ? tokenPriceUsd(token, priced) : null;
  const liquidityValues = pools.map((p) => p.liquidityUsd).filter((v): v is number => v !== null);
  const volumeValues = pools.map((p) => p.volume24hUsd).filter((v): v is number => v !== null);

  const marketCap =
    priced && addr(priced.baseToken?.address) === token.toLowerCase() && typeof priced.marketCap === "number"
      ? priced.marketCap
      : null;
  const fdv =
    priced && addr(priced.baseToken?.address) === token.toLowerCase() && typeof priced.fdv === "number"
      ? priced.fdv
      : null;

  return {
    priceUsd,
    priceChange24h: priced && addr(priced.baseToken?.address) === token.toLowerCase() ? num(priced.priceChange?.h24) : null,
    marketCapUsd: marketCap,
    fdvUsd: fdv,
    liquidityUsd: liquidityValues.length ? liquidityValues.reduce((s, v) => s + v, 0) : null,
    volume24hUsd: volumeValues.length ? volumeValues.reduce((s, v) => s + v, 0) : null,
    poolCount: pools.length,
    pools,
    truncated: pairs.length >= pageLimit,
  };
}

export function collectCandidateTokens(pairs: DexPairLike[], chainId: string): { address: string; name: string; symbol: string }[] {
  const map = new Map<string, { address: string; name: string; symbol: string }>();
  for (const pair of pairs) {
    if (pair.chainId && pair.chainId !== chainId) continue;
    for (const token of [pair.baseToken, pair.quoteToken]) {
      const address = token?.address || "";
      if (!/^0x[a-fA-F0-9]{40}$/.test(address)) continue;
      if (address.toLowerCase() === ZERO) continue;
      const key = address.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          address,
          name: token?.name || token?.symbol || "Unknown",
          symbol: token?.symbol || "?",
        });
      }
    }
  }
  return [...map.values()];
}
