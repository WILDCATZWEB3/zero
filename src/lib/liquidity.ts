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
  info?: { imageUrl?: string };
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
  imageUrl: string | null;
  poolCount: number;
  pools: AggregatedPool[];
  truncated: boolean;
}

const ZERO_EVM = "0x0000000000000000000000000000000000000000";
const WRAPPED_SOL = "So11111111111111111111111111111111111111112";
const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM_RE = /^0x[a-fA-F0-9]{40}$/;

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function normAddr(value: string | undefined, chainId: string): string {
  const s = (value || "").trim();
  if (!s) return "";
  return chainId === "solana" ? s : s.toLowerCase();
}

/** Keep pools that contain the token, on the requested chain, once per pair address. */
export function uniquePoolsForToken(
  token: string,
  pairs: DexPairLike[],
  chainId: string
): DexPairLike[] {
  const target = normAddr(token, chainId);
  const seen = new Set<string>();
  const out: DexPairLike[] = [];
  for (const pair of pairs) {
    if (pair.chainId && pair.chainId !== chainId) continue;
    const base = normAddr(pair.baseToken?.address, chainId);
    const quote = normAddr(pair.quoteToken?.address, chainId);
    if (base !== target && quote !== target) continue;
    const id = normAddr(pair.pairAddress, chainId);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(pair);
  }
  return out.sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0));
}

function tokenPriceUsd(token: string, pair: DexPairLike, chainId: string): number | null {
  const target = normAddr(token, chainId);
  const base = normAddr(pair.baseToken?.address, chainId);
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

  const target = normAddr(token, chainId);
  const pools: AggregatedPool[] = unique.map((pair) => {
    const base = normAddr(pair.baseToken?.address, chainId);
    const side: "base" | "quote" = base === target ? "base" : "quote";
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

  const MAJOR_QUOTES = new Set(["SOL", "WSOL", "USDC", "USDT", "USDG", "PYUSD", "ETH", "WETH"]);
  const basePriced = unique.filter((pair) => tokenPriceUsd(token, pair, chainId) !== null);
  const majorQuoted = basePriced.filter((pair) => MAJOR_QUOTES.has((pair.quoteToken?.symbol || "").toUpperCase()));
  const poolPool = majorQuoted.length ? majorQuoted : basePriced;
  const priced = [...poolPool].sort((a, b) => (b.volume?.h24 || 0) - (a.volume?.h24 || 0) || (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0))[0] || null;
  const priceUsd = priced ? tokenPriceUsd(token, priced, chainId) : null;
  const liquidityValues = pools.map((p) => p.liquidityUsd).filter((v): v is number => v !== null);
  const volumeValues = pools.map((p) => p.volume24hUsd).filter((v): v is number => v !== null);

  const isBase = priced && normAddr(priced.baseToken?.address, chainId) === target;
  const marketCap = isBase && typeof priced?.marketCap === "number" ? priced.marketCap : null;
  const fdv = isBase && typeof priced?.fdv === "number" ? priced.fdv : null;
  const imageUrl =
    unique.find((p) => normAddr(p.baseToken?.address, chainId) === target && p.info?.imageUrl)?.info?.imageUrl ||
    null;

  return {
    priceUsd,
    priceChange24h: isBase ? num(priced?.priceChange?.h24) : null,
    marketCapUsd: marketCap,
    fdvUsd: fdv,
    liquidityUsd: liquidityValues.length ? liquidityValues.reduce((s, v) => s + v, 0) : null,
    volume24hUsd: volumeValues.length ? volumeValues.reduce((s, v) => s + v, 0) : null,
    imageUrl,
    poolCount: pools.length,
    pools,
    truncated: pairs.length >= pageLimit,
  };
}

export function collectCandidateTokens(
  pairs: DexPairLike[],
  chainId: string
): { address: string; name: string; symbol: string }[] {
  const map = new Map<string, { address: string; name: string; symbol: string }>();
  const isSolana = chainId === "solana";
  for (const pair of pairs) {
    if (pair.chainId && pair.chainId !== chainId) continue;
    for (const token of [pair.baseToken, pair.quoteToken]) {
      const address = (token?.address || "").trim();
      if (isSolana) {
        if (!BASE58_RE.test(address) || address === WRAPPED_SOL) continue;
      } else {
        if (!EVM_RE.test(address) || address.toLowerCase() === ZERO_EVM) continue;
      }
      const key = isSolana ? address : address.toLowerCase();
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
