// Pure wash-trade / traction analysis. No I/O. Everything here is unit tested.

export type Kind = 'buy' | 'sell';

export interface Trade {
  tx: string;
  wallet: string;
  kind: Kind;
  usd: number;
  baseAmount: number; // amount of the analysed token
  quoteAmount: number; // amount of the other side (often SOL)
  ts: number; // unix seconds
  block: number;
}

export type PatternId =
  | 'same_tx_round_trip'
  | 'same_block_round_trip'
  | 'quick_round_trip'
  | 'churn_wallet'
  | 'same_size_repeats'
  | 'volume_concentration';

export interface PatternHit {
  id: PatternId;
  title: string;
  explain: string;
  flaggedUsd: number; // USD of volume this pattern marks as non-organic (before de-dup across patterns)
  tradeCount: number;
  wallets: string[];
  receipts: { tx: string; wallet: string; kind: Kind; usd: number; ts: number }[];
  countsTowardFake: boolean;
}

export interface WalletFlow {
  wallet: string;
  buys: number;
  sells: number;
  buyUsd: number;
  sellUsd: number;
  grossUsd: number;
  netUsd: number; // sellUsd - buyUsd (cash taken out within the sample)
  sharePct: number; // share of sample volume
  flagged: boolean;
}

export interface Analysis {
  sample: { trades: number; wallets: number; fromTs: number | null; toTs: number | null; spanSec: number };
  totalUsd: number;
  flaggedUsd: number;
  organicUsd: number;
  organicPct: number; // 0..100 by USD volume
  flaggedTradePct: number; // 0..100 by trade count (any trade touched by a counted pattern)
  top5SharePct: number;
  patterns: PatternHit[];
  wallets: WalletFlow[]; // sorted by gross desc
  verdict: 'mostly_organic' | 'mixed' | 'mostly_flagged' | 'not_enough_data';
}

export interface DetectOptions {
  roundTripWindowSec: number; // buy and sell by the same wallet within this window
  roundTripSizeTolerance: number; // 0.2 = sizes within 20% of each other
  churnMinTrades: number;
  churnBalance: number; // min(buy,sell)/max(buy,sell) >= this
  sameSizeMinCount: number;
  sameSizeMaxUsd: number; // "tiny" trade ceiling
  sameSizeMaxWalletRatio: number; // distinct wallets / trades in a cluster must be <= this
  concentrationTopN: number;
  concentrationPct: number;
  minTradesForVerdict: number;
  maxReceipts: number;
}

export const DEFAULTS: DetectOptions = {
  roundTripWindowSec: 300,
  roundTripSizeTolerance: 0.2,
  churnMinTrades: 4,
  churnBalance: 0.8,
  sameSizeMinCount: 6,
  sameSizeMaxUsd: 50,
  sameSizeMaxWalletRatio: 0.34,
  concentrationTopN: 5,
  concentrationPct: 50,
  minTradesForVerdict: 20,
  maxReceipts: 40,
};

const sizeClose = (a: number, b: number, tol: number) => {
  const hi = Math.max(a, b);
  if (hi === 0) return true;
  return Math.abs(a - b) / hi <= tol;
};

// Size key: 3 significant figures of the quote-side amount (bots reuse fixed SOL sizes).
export function sizeKey(t: Trade): string {
  const v = t.quoteAmount > 0 ? t.quoteAmount : t.usd;
  if (!(v > 0)) return 'zero';
  return v.toPrecision(3);
}

export function analyze(input: Trade[], opts: Partial<DetectOptions> = {}): Analysis {
  const o = { ...DEFAULTS, ...opts };
  // De-duplicate identical rows and drop broken ones.
  const seen = new Set<string>();
  const trades: Trade[] = [];
  for (const t of input) {
    if (!t || !t.wallet || !(t.usd >= 0) || !Number.isFinite(t.usd)) continue;
    const k = `${t.tx}|${t.wallet}|${t.kind}|${t.usd}|${t.baseAmount}`;
    if (seen.has(k)) continue;
    seen.add(k);
    trades.push(t);
  }
  trades.sort((a, b) => a.ts - b.ts || a.block - b.block);

  const n = trades.length;
  const totalUsd = trades.reduce((s, t) => s + t.usd, 0);
  // Per-trade fake fraction (0..1). Patterns take the max, so a trade is never double counted.
  const fake = new Float64Array(n);
  const mark = (i: number, f: number) => { if (f > fake[i]) fake[i] = f; };
  const patterns: PatternHit[] = [];

  const byWallet = new Map<string, number[]>();
  trades.forEach((t, i) => {
    const arr = byWallet.get(t.wallet) ?? [];
    arr.push(i);
    byWallet.set(t.wallet, arr);
  });

  const mkHit = (id: PatternId, title: string, explain: string, idx: number[], countsTowardFake = true): PatternHit => {
    const uniq = [...new Set(idx)].sort((a, b) => trades[b].usd - trades[a].usd);
    return {
      id, title, explain, countsTowardFake,
      flaggedUsd: uniq.reduce((s, i) => s + trades[i].usd, 0),
      tradeCount: uniq.length,
      wallets: [...new Set(uniq.map((i) => trades[i].wallet))],
      receipts: uniq.slice(0, o.maxReceipts).map((i) => {
        const t = trades[i];
        return { tx: t.tx, wallet: t.wallet, kind: t.kind, usd: t.usd, ts: t.ts };
      }),
    };
  };

  // 1. Buy and sell inside the same transaction.
  {
    const byTx = new Map<string, number[]>();
    trades.forEach((t, i) => { const a = byTx.get(t.tx) ?? []; a.push(i); byTx.set(t.tx, a); });
    const idx: number[] = [];
    for (const arr of byTx.values()) {
      const kinds = new Set(arr.map((i) => trades[i].kind));
      if (kinds.size === 2) idx.push(...arr);
    }
    idx.forEach((i) => mark(i, 1));
    if (idx.length) patterns.push(mkHit('same_tx_round_trip', 'Buy and sell in one transaction',
      'The same transaction both bought and sold the token. Net position barely changes, but volume is counted twice.', idx));
  }

  // 2. Same wallet buys and sells in the same block (separate transactions).
  {
    const idx: number[] = [];
    for (const arr of byWallet.values()) {
      const byBlock = new Map<number, number[]>();
      for (const i of arr) { const a = byBlock.get(trades[i].block) ?? []; a.push(i); byBlock.set(trades[i].block, a); }
      for (const b of byBlock.values()) {
        const kinds = new Set(b.map((i) => trades[i].kind));
        const txs = new Set(b.map((i) => trades[i].tx));
        if (kinds.size === 2 && txs.size > 1) idx.push(...b.filter((i) => fake[i] < 1));
      }
    }
    idx.forEach((i) => mark(i, 1));
    if (idx.length) patterns.push(mkHit('same_block_round_trip', 'Buy and sell in the same block',
      'One wallet bought and sold within the same Solana slot. Real traders rarely reverse inside ~400ms.', idx));
  }

  // 3. Quick round trips: same wallet, opposite sides, similar size, within the window.
  {
    const idx: number[] = [];
    for (const arr of byWallet.values()) {
      if (arr.length < 2) continue;
      const used = new Set<number>();
      for (let a = 0; a < arr.length; a++) {
        const i = arr[a];
        if (used.has(i) || fake[i] >= 1) continue;
        for (let b = a + 1; b < arr.length; b++) {
          const j = arr[b];
          if (used.has(j) || fake[j] >= 1) continue;
          if (trades[j].ts - trades[i].ts > o.roundTripWindowSec) break;
          if (trades[j].kind === trades[i].kind) continue;
          const sameBase = sizeClose(trades[i].baseAmount, trades[j].baseAmount, o.roundTripSizeTolerance);
          const sameUsd = sizeClose(trades[i].usd, trades[j].usd, o.roundTripSizeTolerance);
          if (sameBase || sameUsd) { used.add(i); used.add(j); idx.push(i, j); break; }
        }
      }
    }
    idx.forEach((i) => mark(i, 1));
    if (idx.length) patterns.push(mkHit('quick_round_trip', `Round trip within ${Math.round(o.roundTripWindowSec / 60)} min`,
      `One wallet bought and then sold (or sold then bought back) a similar size within ${Math.round(o.roundTripWindowSec / 60)} minutes.`, idx));
  }

  // 4. Churn wallets: lots of two-sided trading that nets out to almost nothing.
  {
    const idx: number[] = [];
    for (const arr of byWallet.values()) {
      if (arr.length < o.churnMinTrades) continue;
      let buy = 0, sell = 0;
      for (const i of arr) trades[i].kind === 'buy' ? (buy += trades[i].usd) : (sell += trades[i].usd);
      const hi = Math.max(buy, sell), lo = Math.min(buy, sell);
      if (hi === 0 || lo / hi < o.churnBalance) continue;
      const frac = (buy + sell - Math.abs(buy - sell)) / (buy + sell);
      for (const i of arr) { if (fake[i] < frac) idx.push(i); mark(i, frac); }
    }
    if (idx.length) patterns.push(mkHit('churn_wallet', 'Two-sided churn that nets to ~zero',
      'A wallet traded both sides many times and ended with roughly the same position. Only its net change is counted as real.', idx));
  }

  // 5. Many tiny trades of the exact same size from only a few wallets.
  {
    const groups = new Map<string, number[]>();
    trades.forEach((t, i) => {
      if (t.usd > o.sameSizeMaxUsd) return;
      const k = `${t.kind}|${sizeKey(t)}`;
      const a = groups.get(k) ?? []; a.push(i); groups.set(k, a);
    });
    const idx: number[] = [];
    for (const arr of groups.values()) {
      if (arr.length < o.sameSizeMinCount) continue;
      const w = new Set(arr.map((i) => trades[i].wallet)).size;
      if (w / arr.length > o.sameSizeMaxWalletRatio) continue;
      idx.push(...arr);
    }
    idx.forEach((i) => mark(i, 1));
    if (idx.length) patterns.push(mkHit('same_size_repeats', 'Repeated identical tiny trades',
      `Groups of ${o.sameSizeMinCount}+ trades under $${o.sameSizeMaxUsd} with the exact same size, sent by very few wallets. This pads transaction counts.`, idx));
  }

  // Wallet flows.
  const wallets: WalletFlow[] = [];
  for (const [wallet, arr] of byWallet) {
    let buys = 0, sells = 0, buyUsd = 0, sellUsd = 0, flagged = false;
    for (const i of arr) {
      const t = trades[i];
      if (t.kind === 'buy') { buys++; buyUsd += t.usd; } else { sells++; sellUsd += t.usd; }
      if (fake[i] > 0) flagged = true;
    }
    const gross = buyUsd + sellUsd;
    wallets.push({ wallet, buys, sells, buyUsd, sellUsd, grossUsd: gross, netUsd: sellUsd - buyUsd,
      sharePct: totalUsd > 0 ? (gross / totalUsd) * 100 : 0, flagged });
  }
  wallets.sort((a, b) => b.grossUsd - a.grossUsd);
  const topN = wallets.slice(0, o.concentrationTopN);
  const top5SharePct = topN.reduce((s, w) => s + w.sharePct, 0);

  // 6. Concentration (reported, not subtracted: big real traders exist).
  if (n >= o.minTradesForVerdict && top5SharePct >= o.concentrationPct) {
    const set = new Set(topN.map((w) => w.wallet));
    const idx = trades.map((t, i) => (set.has(t.wallet) ? i : -1)).filter((i) => i >= 0);
    patterns.push(mkHit('volume_concentration', `Top ${o.concentrationTopN} wallets made ${top5SharePct.toFixed(0)}% of volume`,
      'A handful of wallets account for most of the volume in this sample. Shown for context, not subtracted.', idx, false));
  }

  let flaggedUsd = 0, flaggedTrades = 0;
  trades.forEach((t, i) => { flaggedUsd += t.usd * fake[i]; if (fake[i] > 0) flaggedTrades++; });
  const organicUsd = Math.max(0, totalUsd - flaggedUsd);
  const organicPct = totalUsd > 0 ? (organicUsd / totalUsd) * 100 : 0;
  const verdict = n < o.minTradesForVerdict ? 'not_enough_data'
    : organicPct >= 80 ? 'mostly_organic' : organicPct >= 50 ? 'mixed' : 'mostly_flagged';

  return {
    sample: { trades: n, wallets: byWallet.size, fromTs: n ? trades[0].ts : null, toTs: n ? trades[n - 1].ts : null,
      spanSec: n ? trades[n - 1].ts - trades[0].ts : 0 },
    totalUsd, flaggedUsd, organicUsd, organicPct,
    flaggedTradePct: n ? (flaggedTrades / n) * 100 : 0,
    top5SharePct, patterns, wallets, verdict,
  };
}

// --- Top traders (CoinGecko paid endpoint) summary ---
export interface TraderRow { address: string; realized: number; unrealized: number; label?: string | null }
export interface WinnersSummary {
  traders: number;
  inProfit: number;
  totalProfitUsd: number; // sum of positive (realized + unrealized)
  top1SharePct: number;
  top10PctSharePct: number; // share of profit taken by the top 10% of listed traders
  top10PctCount: number;
}
export function summarizeWinners(rows: TraderRow[]): WinnersSummary {
  const pnl = rows.map((r) => (r.realized || 0) + (r.unrealized || 0)).filter((x) => x > 0).sort((a, b) => b - a);
  const total = pnl.reduce((s, x) => s + x, 0);
  const k = Math.max(1, Math.ceil(rows.length * 0.1));
  const topK = pnl.slice(0, k).reduce((s, x) => s + x, 0);
  return {
    traders: rows.length,
    inProfit: pnl.length,
    totalProfitUsd: total,
    top1SharePct: total > 0 ? (pnl[0] / total) * 100 : 0,
    top10PctSharePct: total > 0 ? (topK / total) * 100 : 0,
    top10PctCount: k,
  };
}
