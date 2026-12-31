import { config } from './config.ts';

export class UpstreamError extends Error {
  status: number;
  constructor(status: number, msg: string) { super(msg); this.status = status; }
}

const cache = new Map<string, { at: number; ttl: number; value: unknown }>();
const inflight = new Map<string, Promise<unknown>>();
// Simple rate-limited queue. User-facing calls (prio 0) go ahead of background board calls (prio 1).
const queue: { prio: number; go: () => void }[] = [];
let pumping = false;
let last = 0;
let calls = 0;
export const stats = () => ({ upstreamCalls: calls, cached: cache.size });

async function pump() {
  if (pumping) return;
  pumping = true;
  while (queue.length) {
    const wait = last + config.minIntervalMs - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    queue.sort((a, b) => a.prio - b.prio);
    last = Date.now();
    queue.shift()!.go();
  }
  pumping = false;
}
function throttle(prio = 0): Promise<void> {
  return new Promise((go) => { queue.push({ prio, go }); pump(); });
}


let runtimeFallback = false;
let verification: Promise<void> | null = null;

function publicPath(path: string): string {
  const u = new URL(path, 'https://local.invalid');
  if (/\/(top_traders|top_holders)$/.test(u.pathname)) {
    throw new UpstreamError(403, 'paid endpoint unavailable on the public API');
  }
  if (u.pathname === '/pools/megafilter') {
    return `/networks/${config.network}/trending_pools?page=1`;
  }
  if (u.pathname.endsWith('/trades')) {
    if (u.searchParams.has('cursor')) {
      throw new UpstreamError(409, 'trade pagination changed to the public API');
    }
    u.searchParams.delete('per_page');
    u.searchParams.delete('trading_period');
    return u.pathname + u.search;
  }
  return path;
}

async function verifyAccess(status: number, prio: number): Promise<void> {
  if (config.plan === 'public') return;
  if (verification) return verification;
  verification = (async () => {
    let downgrade = status === 401;
    if (!downgrade) {
      // A 403 can mean only this endpoint is restricted. Check a common endpoint first.
      await throttle(prio);
      if (config.plan === 'public') return;
      const headers: Record<string, string> = { accept: 'application/json' };
      if (config.hasKey && config.keyHeader) headers[config.keyHeader] = config.apiKey();
      try {
        calls++;
        const res = await fetch(`${config.baseUrl}/networks/${config.network}/trending_pools?page=1`, {
          headers, signal: AbortSignal.timeout(20_000),
        });
        downgrade = res.status === 401 || res.status === 403;
      } catch {
        return;
      }
    }
    if (downgrade) {
      config.usePublicFallback();
      publicDowngraded = true;
      cache.clear();
      console.warn('CoinGecko API key rejected; switching to the public GeckoTerminal API');
    }
  })().finally(() => { verification = null; });
  return verification;
}

async function raw(path: string, prio = 0): Promise<any> {
  for (let attempt = 0; attempt < 4; attempt++) {
    await throttle(prio);
    const usedPlan = config.plan;
    const requestPath = runtimeFallback && usedPlan === 'public' && publicDowngraded
      ? publicPath(path) : path;
    const url = config.baseUrl + requestPath;
    const headers: Record<string, string> = { accept: 'application/json' };
    if (config.hasKey && config.keyHeader) headers[config.keyHeader] = config.apiKey();
    calls++;
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
    if (res.status === 429) {
      const ra = Number(res.headers.get('retry-after')) || 0;
      await new Promise((r) => setTimeout(r, Math.max(ra * 1000, 4000 * 2 ** attempt)));
      continue;
    }
    if (!res.ok) {
      if (runtimeFallback && usedPlan !== 'public' && (res.status === 401 || res.status === 403) && !process.env.COINGECKO_BASE_URL) {
        await verifyAccess(res.status, prio);
        if (config.plan === 'public') return raw(path, prio);
      }
      throw new UpstreamError(res.status, `upstream ${res.status} for ${path.split('?')[0]}`);
    }
    return res.json();
  }
  throw new UpstreamError(429, 'rate limited by upstream');
}

let publicDowngraded = false;

/** GET an onchain path like `/networks/solana/trending_pools`, cached for ttlMs. */
export async function get(path: string, ttlMs = 60_000, prio = 0): Promise<any> {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.value;
  const running = inflight.get(path);
  if (running) return running;
  const p = raw(path, prio).then((v) => { cache.set(path, { at: Date.now(), ttl: ttlMs, value: v }); return v; })
    .finally(() => inflight.delete(path));
  inflight.set(path, p);
  if (cache.size > 2000) for (const [k, v] of cache) if (Date.now() - v.at > v.ttl) cache.delete(k);
  return p;
}

/** Check the key works with the pro base; fall back to the demo base if it does not. */
export async function probePlan(): Promise<string> {
  try { return await detectPlan(); }
  finally { runtimeFallback = true; }
}

async function detectPlan(): Promise<string> {
  if (!config.apiKey()) { config.setPlan('public'); return 'public'; }
  if (process.env.COINGECKO_PLAN || process.env.COINGECKO_BASE_URL) return config.plan;
  for (const p of ['pro', 'demo'] as const) {
    config.setPlan(p);
    try { await raw(`/networks/${config.network}/trending_pools?page=1`); return p; } catch (e) {
      if (!(e instanceof UpstreamError) || (e.status !== 401 && e.status !== 403 && e.status !== 400)) return p;
    }
  }
  config.setPlan('public');
  return 'public';
}
