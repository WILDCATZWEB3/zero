// All configuration comes from env. The API key is never logged or returned.
const env = process.env;
const key = (env.COINGECKO_API_KEY || '').trim();
type Plan = 'pro' | 'demo' | 'public';
let downgraded = false;
let plan: Plan = (env.COINGECKO_PLAN as Plan) || (key ? 'pro' : 'public');
if (!key) plan = 'public';

function baseFor(p: Plan) {
  if (p === 'pro') return 'https://pro-api.coingecko.com/api/v3/onchain';
  if (p === 'demo') return 'https://api.coingecko.com/api/v3/onchain';
  return 'https://api.geckoterminal.com/api/v2';
}
function headerFor(p: Plan) {
  if (p === 'pro') return 'x-cg-pro-api-key';
  if (p === 'demo') return 'x-cg-demo-api-key';
  return '';
}

export const config = {
  port: Number(env.PORT || 3000),
  network: env.ZERO_NETWORK || 'solana',
  publicUrl: (env.PUBLIC_URL || '').replace(/\/$/, ''),
  maxTradePages: Number(env.ZERO_MAX_TRADE_PAGES || 4), // paid plans only (cursor pagination)
  get boardSize(): number { return Number(env.ZERO_BOARD_SIZE || (plan === 'pro' ? 20 : 10)); },
  boardTtlMs: Number(env.ZERO_BOARD_TTL_MS || 10 * 60_000),
  get plan(): Plan { return plan; },
  get baseUrl(): string { return ((downgraded ? '' : env.COINGECKO_BASE_URL) || baseFor(plan)).replace(/\/$/, ''); },
  get keyHeader(): string { return (downgraded ? '' : env.COINGECKO_KEY_HEADER) || headerFor(plan); },
  get hasKey(): boolean { return !!key && plan !== 'public'; },
  get paid(): boolean { return plan === 'pro'; },
  // Minimum gap between upstream calls. Public/demo ~30 req/min; paid plans allow far more.
  get minIntervalMs(): number { return Number(env.CG_MIN_INTERVAL_MS || (plan === 'pro' ? 120 : 2500)); },
  apiKey(): string { return key; },
  usePublicFallback() { downgraded = true; plan = 'public'; },
  setPlan(p: Plan) { plan = key ? p : 'public'; },
};
