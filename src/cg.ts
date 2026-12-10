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


async function raw(path: string, prio = 0): Promise<any> {
  const url = config.baseUrl + path;
  const headers: Record<string, string> = { accept: 'application/json' };
  if (config.hasKey && config.keyHeader) headers[config.keyHeader] = config.apiKey();
  for (let attempt = 0; attempt < 4; attempt++) {
    await throttle(prio);
    calls++;
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
    if (res.status === 429) {
      const ra = Number(res.headers.get('retry-after')) || 0;
      await new Promise((r) => setTimeout(r, Math.max(ra * 1000, 4000 * 2 ** attempt)));
      continue;
    }
    if (!res.ok) throw new UpstreamError(res.status, `upstream ${res.status} for ${path.split('?')[0]}`);
    return res.json();
  }
  throw new UpstreamError(429, 'rate limited by upstream');
}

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
