import { config } from './config.ts';
import { get, UpstreamError } from './cg.ts';
import { analyze, summarizeWinners, type Trade, type Analysis } from './detect.ts';

const NET = () => config.network;
export const isAddress = (s: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
const num = (x: any) => (x === null || x === undefined || x === '' ? 0 : Number(x));
const strip = (id: string) => (id || '').replace(/^[a-z0-9_-]+?_/, '');

export function normalizeTrades(rows: any[], mint: string): Trade[] {
  const out: Trade[] = [];
  for (const r of rows || []) {
    const a = r.attributes || {};
    const kind = a.kind === 'sell' ? 'sell' : 'buy';
    // With token=<mint>, a "buy" spends from_token to get the mint.
    const buy = kind === 'buy';
    out.push({
      tx: a.tx_hash,
      wallet: a.tx_from_address,
      kind,
      usd: num(a.volume_in_usd),
      baseAmount: num(buy ? a.to_token_amount : a.from_token_amount),
      quoteAmount: num(buy ? a.from_token_amount : a.to_token_amount),
      ts: Math.floor(Date.parse(a.block_timestamp) / 1000),
      block: num(a.block_number),
    });
  }
  return out;
}

export async function fetchTrades(pool: string, mint: string, pages: number, prio = 0): Promise<{ trades: Trade[]; pages: number; truncated: boolean }> {
  const startedPaid = config.paid;
  try {
    const rows: any[] = [];
    let cursor: string | null = null;
    let truncated = false;
    const maxPages = startedPaid ? Math.max(1, pages) : 1;
    for (let i = 0; i < maxPages; i++) {
      let q = `/networks/${NET()}/pools/${pool}/trades?token=${mint}`;
      if (config.paid) q += `&per_page=300&trading_period=1d${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
      const r = await get(q, 60_000, prio);
      if (startedPaid && !config.paid) return fetchTrades(pool, mint, pages, prio);
      rows.push(...(r.data || []));
      cursor = r.meta?.next_cursor ?? null;
      if (!cursor) break;
      if (i === maxPages - 1) truncated = true;
    }
    return { trades: normalizeTrades(rows, mint), pages: Math.ceil(rows.length / 300), truncated: truncated || (!config.paid && rows.length >= 300) };
  } catch (e) {
    if (startedPaid && !config.paid) return fetchTrades(pool, mint, pages, prio);
    throw e;
  }
}

function poolSummary(p: any) {
  const a = p.attributes || {};
  const tx = a.transactions?.h24 || {};
  return {
    address: a.address,
    name: a.name,
    dex: strip(p.relationships?.dex?.data?.id || '') || p.relationships?.dex?.data?.id,
    baseToken: strip(p.relationships?.base_token?.data?.id || ''),
    quoteToken: strip(p.relationships?.quote_token?.data?.id || ''),
    reserveUsd: num(a.reserve_in_usd),
    fdvUsd: num(a.fdv_usd),
    priceUsd: num(a.base_token_price_usd),
    priceChange24h: num(a.price_change_percentage?.h24),
    volume24hUsd: num(a.volume_usd?.h24),
    txns24h: num(tx.buys) + num(tx.sells),
    traders24h: num(tx.unique_traders),
    createdAt: a.pool_created_at,
  };
}

async function tokenInfo(addr: string) {
  try { return (await get(`/networks/${NET()}/tokens/${addr}/info`, 5 * 60_000)).data?.attributes || null; }
  catch (e) { if (e instanceof UpstreamError && e.status === 404) return null; throw e; }
}

/** Accepts a token mint or a pool address. Returns the mint and the most-traded pool. */
export async function resolve(input: string, poolHint?: string) {
  let mint = input;
  let pools: any[] = [];
  try {
    pools = (await get(`/networks/${NET()}/tokens/${mint}/pools?page=1`, 5 * 60_000)).data || [];
  } catch (e) { if (!(e instanceof UpstreamError) || e.status !== 404) throw e; }
  if (!pools.length) {
    // Maybe it is a pool address.
    try {
      const p = (await get(`/networks/${NET()}/pools/${input}`, 5 * 60_000)).data;
      if (p) { mint = strip(p.relationships.base_token.data.id); pools = [p]; poolHint = input; }
    } catch (e) { if (!(e instanceof UpstreamError) || e.status !== 404) throw e; }
  }
  if (!pools.length) throw new UpstreamError(404, 'No Solana pools found for that address.');
  const sums = pools.map(poolSummary);
  const chosen = (poolHint && sums.find((p) => p.address === poolHint)) || [...sums].sort((a, b) => b.volume24hUsd - a.volume24hUsd)[0];
  return { mint, pool: chosen, pools: sums };
}

function verdictText(v: Analysis['verdict']) {
  return { mostly_organic: 'Mostly organic', mixed: 'Mixed', mostly_flagged: 'Mostly flagged', not_enough_data: 'Not enough trades' }[v];
}

export async function quickCheck(mint: string, poolRaw: any) {
  const pool = poolSummary(poolRaw);
  const { trades, truncated } = await fetchTrades(pool.address, mint, 1, 1);
  const a = analyze(trades);
  return { mint, pool, a, truncated };
}

export async function fullCheck(input: string, poolHint?: string): Promise<Awaited<ReturnType<typeof fullCheckOnce>>> {
  const startedPaid = config.paid;
  try {
    const result = await fullCheckOnce(input, poolHint);
    if (startedPaid && !config.paid) return fullCheckOnce(input, poolHint);
    return result;
  } catch (e) {
    if (startedPaid && !config.paid) return fullCheckOnce(input, poolHint);
    throw e;
  }
}

async function fullCheckOnce(input: string, poolHint?: string) {
  if (!isAddress(input)) throw new UpstreamError(400, 'That does not look like a Solana address.');
  const { mint, pool, pools } = await resolve(input, poolHint);
  const [info, tr] = await Promise.all([tokenInfo(mint), fetchTrades(pool.address, mint, config.maxTradePages)]);
  const a = analyze(tr.trades);

  let ohlcv: number[][] = [];
  try {
    ohlcv = (await get(`/networks/${NET()}/pools/${pool.address}/ohlcv/hour?limit=24&token=${mint}`, 5 * 60_000)).data?.attributes?.ohlcv_list || [];
  } catch { /* optional */ }

  // Paid endpoints (Analyst plan and above). Hidden when not available.
  let winners: any = null;
  let holders: any = null;
  const flaggedWallets = new Set(a.patterns.filter((p) => p.countsTowardFake).flatMap((p) => p.wallets));
  if (config.paid) {
    try {
      const r = await get(`/networks/${NET()}/tokens/${mint}/top_traders?traders=50&include_address_label=true`, 5 * 60_000);
      const rows = (r.data?.attributes?.traders || []).map((t: any) => ({
        address: t.address, label: t.label || t.name || null, type: t.type || null,
        realized: num(t.realized_pnl_usd), unrealized: num(t.unrealized_pnl_usd),
        buyUsd: num(t.total_buy_usd), sellUsd: num(t.total_sell_usd),
        buys: num(t.total_buy_count), sells: num(t.total_sell_count),
        flaggedInSample: flaggedWallets.has(t.address),
      }));
      winners = { summary: summarizeWinners(rows), top: rows.slice(0, 15), flaggedOverlap: rows.filter((x: any) => x.flaggedInSample).length };
    } catch { winners = null; }
    try {
      const r = await get(`/networks/${NET()}/tokens/${mint}/top_holders?holders=40`, 5 * 60_000);
      const list = (r.data?.attributes?.holders || []).map((h: any) => ({ rank: h.rank, address: h.address, label: h.label, pct: num(h.percentage), valueUsd: num(h.value) }));
      const nonPool = list.filter((h: any) => !/^(LP|Pool)/i.test(h.label || '') && !pools.some((p) => p.address === h.address));
      if (list.length) holders = { source: 'top_holders', updatedAt: r.data?.attributes?.last_updated_at, top10ExPoolsPct: nonPool.slice(0, 10).reduce((s: number, h: any) => s + h.pct, 0), list: list.slice(0, 15) };
    } catch { holders = null; }
  }
  const infoHasHolders = !!(info?.holders && (info.holders.count || info.holders.distribution_percentage?.top_10));
  if (!holders && infoHasHolders) {
    holders = { source: 'token_info', updatedAt: info.holders.last_updated, top10ExPoolsPct: null, list: [] };
  }
  if (holders && info?.holders) {
    holders.count = info.holders.count;
    holders.distribution = info.holders.distribution_percentage;
  }

  const organic = a.organicPct / 100;
  const spanMin = Math.round(a.sample.spanSec / 60);
  return {
    token: {
      address: mint,
      name: info?.name || pool.name?.split(' / ')[0] || 'Unknown',
      symbol: info?.symbol || pool.name?.split(' / ')[0] || '?',
      image: info?.image?.small || info?.image_url || null,
      gtScore: info?.gt_score ?? null,
      twitter: info?.twitter_handle || null,
      website: info?.websites?.[0] || null,
      mintAuthority: info?.mint_authority ?? null,
      freezeAuthority: info?.freeze_authority ?? null,
    },
    pool,
    otherPools: pools.filter((p) => p.address !== pool.address).slice(0, 5),
    tokenVolume24hUsd: pools.reduce((s, p) => s + p.volume24hUsd, 0),
    score: {
      organicPct: round(a.organicPct, 1),
      flaggedPct: round(100 - a.organicPct, 1),
      flaggedTradePct: round(a.flaggedTradePct, 1),
      verdict: a.verdict,
      verdictText: verdictText(a.verdict),
      sampleUsd: round(a.totalUsd, 2),
      sampleFlaggedUsd: round(a.flaggedUsd, 2),
      top5SharePct: round(a.top5SharePct, 1),
    },
    estimate: {
      reported24hUsd: round(pool.volume24hUsd, 0),
      real24hUsd: a.sample.trades ? round(pool.volume24hUsd * organic, 0) : null,
      method: 'Reported 24h pool volume x organic share of the trade sample. An extrapolation, not an exact count.',
    },
    sample: { ...a.sample, spanMin, truncated: tr.truncated,
      note: `Based on the last ${a.sample.trades} trades on this pool${spanMin ? ` (about ${fmtSpan(a.sample.spanSec)})` : ''}.` },
    patterns: a.patterns,
    wallets: a.wallets.slice(0, 15),
    winners,
    holders,
    ohlcv,
    meta: { generatedAt: new Date().toISOString(), plan: config.plan, network: NET(), data: 'Data provided by CoinGecko', paidFeatures: config.paid },
  };
}

export function fmtSpan(s: number) {
  if (s < 90) return `${s} seconds`;
  if (s < 5400) return `${Math.round(s / 60)} minutes`;
  return `${(s / 3600).toFixed(1)} hours`;
}
const round = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;
