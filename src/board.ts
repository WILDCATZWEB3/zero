import { config } from './config.ts';
import { get } from './cg.ts';
import { quickCheck } from './check.ts';

type Row = { mint: string; symbol: string; pool: string; dex: string; volume24hUsd: number; organicPct: number; flaggedPct: number; real24hUsd: number; trades: number; spanSec: number; verdict: string; topPattern: string | null };
type Board = { source: string; generatedAt: string | null; rows: Row[]; pending: number; building: boolean };

const boards: Record<string, Board> = {};
const builtAt: Record<string, number> = {};
const boardPlans: Record<string, string> = {};

async function poolList(source: string): Promise<any[]> {
  if (source === 'volume' && config.paid) {
    const r = await get(`/pools/megafilter?networks=${config.network}&sort=h24_volume_usd_desc&reserve_in_usd_min=10000&page=1`, 10 * 60_000, 1);
    return r.data || [];
  }
  const r = await get(`/networks/${config.network}/trending_pools?page=1`, 5 * 60_000, 1);
  return r.data || [];
}

const STABLE_OR_NATIVE = new Set(['So11111111111111111111111111111111111111112', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB']);

async function build(source: string) {
  const b = boards[source];
  b.building = true;
  const startedPaid = config.paid;
  try {
    const pools = (await poolList(source)).slice(0, config.boardSize);
    const rows: Row[] = [];
    b.pending = pools.length;
    for (const p of pools) {
      const mint = (p.relationships?.base_token?.data?.id || '').replace(/^solana_/, '');
      if (!mint || STABLE_OR_NATIVE.has(mint)) { b.pending--; continue; }
      try {
        const { pool, a } = await quickCheck(mint, p);
        const top = a.patterns.filter((x) => x.countsTowardFake).sort((x, y) => y.flaggedUsd - x.flaggedUsd)[0];
        rows.push({ mint, symbol: (pool.name || '').split(' / ')[0], pool: pool.address, dex: pool.dex, volume24hUsd: pool.volume24hUsd,
          organicPct: Math.round(a.organicPct * 10) / 10, flaggedPct: Math.round((100 - a.organicPct) * 10) / 10,
          real24hUsd: Math.round(pool.volume24hUsd * a.organicPct / 100), trades: a.sample.trades, spanSec: a.sample.spanSec,
          verdict: a.verdict, topPattern: top?.title || null });
      } catch { /* skip pool on error */ }
      b.pending--;
      b.rows = [...rows].sort((x, y) => y.flaggedPct - x.flaggedPct);
    }
    if (startedPaid && !config.paid) {
      // Discard results collected with the previous data plan and rebuild the board.
      delete boards[source];
      delete builtAt[source];
      getBoard(source);
      return;
    }
    b.generatedAt = new Date().toISOString();
    builtAt[source] = Date.now();
  } catch (e) {
    if (startedPaid && !config.paid) {
      delete boards[source];
      delete builtAt[source];
      getBoard(source);
      return;
    }
    throw e;
  } finally { b.building = false; }
}

export function getBoard(source = 'trending'): Board {
  if (source !== 'volume') source = 'trending';
  if (!boards[source]) boards[source] = { source, generatedAt: null, rows: [], pending: 0, building: false };
  let b = boards[source];
  if (b && boardPlans[source] && boardPlans[source] !== config.plan) {
    if (!b.building) b = boards[source] = { source, generatedAt: null, rows: [], pending: 0, building: false };
    delete builtAt[source];
  }
  if (!b.building && (!builtAt[source] || Date.now() - builtAt[source] > config.boardTtlMs)) boardPlans[source] = config.plan;
  if (!b.building && (!builtAt[source] || Date.now() - builtAt[source] > config.boardTtlMs)) build(source).catch(() => { b.building = false; });
  return b;
}
