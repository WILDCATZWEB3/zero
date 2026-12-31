import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const self = fileURLToPath(import.meta.url);

async function scenario(mode: string) {
  const mint = 'HLPQGezxrGKVaz4h6PHFoMXzu5CwfBm31KT95EbE5X3V';
  const pool = 'So11111111111111111111111111111111111111112';
  let expired = false;
  const requests: string[] = [];
  globalThis.fetch = (async (input: any, init: any) => {
    const u = new URL(String(input));
    requests.push(u.href);
    const pub = u.hostname === 'api.geckoterminal.com';
    const json = (v: any, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
    if (pub) {
      assert.equal(init.headers['x-cg-pro-api-key'], undefined);
      assert.equal(init.headers['x-cg-demo-api-key'], undefined);
      assert.equal(u.searchParams.has('per_page'), false);
      assert.equal(u.searchParams.has('trading_period'), false);
      assert.equal(u.searchParams.has('cursor'), false);
    }
    if (mode === 'restricted' && u.pathname.endsWith('/top_traders')) return json({}, 403);
    if (!pub && expired) return json({}, mode === '403' ? 403 : 401);
    const p = {
      attributes: { address: pool, name: 'TEST / SOL', market_cap_usd: 10000 },
      relationships: { base_token: { data: { id: `solana_${mint}` } }, dex: { data: { id: 'pump-fun' } } },
    };
    if (u.pathname.endsWith('/trending_pools')) return json({ data: [p] });
    if (u.pathname.endsWith('/pools')) return json({ data: [p] });
    if (u.pathname.endsWith('/info')) return json({ data: { attributes: { name: 'Test', symbol: 'TEST' } } });
    if (u.pathname.endsWith('/trades')) {
      if (!pub && mode === 'pagination') expired = true;
      return json({ data: [{ attributes: { tx_hash: pub ? 'public' : 'paid', tx_from_address: 'wallet', kind: 'buy', volume_in_usd: '10', block_timestamp: new Date().toISOString(), block_number: 1 } }], meta: pub ? {} : { next_cursor: 'next' } });
    }
    if (u.pathname.endsWith('/top_traders') || u.pathname.endsWith('/top_holders')) {
      if (mode === 'paid-panel') expired = true;
      if (expired) return json({}, 401);
      return json({ data: { attributes: {} } });
    }
    return json({ data: [] });
  }) as typeof fetch;

  const { config } = await import('../src/config.ts');
  const { probePlan, get } = await import('../src/cg.ts');
  const { fullCheck } = await import('../src/check.ts');
  const { getBoard } = await import('../src/board.ts');
  assert.equal(await probePlan(), 'pro');

  if (mode === 'restricted') {
    const r = await fullCheck(mint);
    assert.equal(config.plan, 'pro');
    assert.equal(r.winners, null);
    return;
  }
  if (mode === 'later') {
    const first = await fullCheck(mint);
    assert.equal(first.meta.plan, 'pro');
    const now = Date.now;
    Date.now = () => now() + 11 * 60_000;
  }
  if (mode === 'pagination' || mode === 'paid-panel') {
    // Transition happens during this check.
  } else {
    expired = true;
  }
  const results = await Promise.all([fullCheck(mint), fullCheck(mint)]);
  for (const r of results) {
    assert.equal(r.meta.plan, 'public');
    assert.equal(r.meta.paidFeatures, false);
    assert.equal(r.winners, null);
    assert.equal(r.holders, null);
    assert.equal(r.token.symbol, 'TEST');
  }
  assert.equal(config.plan, 'public');
  await assert.rejects(() => get(`/networks/solana/tokens/${mint}/top_holders`));
  getBoard('volume');
  for (let i = 0; i < 100 && getBoard('volume').building; i++) await new Promise(r => setTimeout(r, 10));
  assert.equal(getBoard('volume').building, false);
  assert.equal(getBoard('volume').rows.length, 1);
  assert.ok(requests.some(u => u.startsWith('https://api.geckoterminal.com/api/v2/')));
}

if (process.env.ZERO_FALLBACK_SCENARIO) {
  await scenario(process.env.ZERO_FALLBACK_SCENARIO);
} else {
  for (const mode of ['401', '403', 'later', 'pagination', 'paid-panel', 'restricted']) {
    test(`runtime public API fallback: ${mode}`, () => {
      const env = { ...process.env, ZERO_FALLBACK_SCENARIO: mode, COINGECKO_API_KEY: 'test-key', CG_MIN_INTERVAL_MS: '0.01' };
      delete env.COINGECKO_PLAN;
      delete env.COINGECKO_BASE_URL;
      delete env.COINGECKO_KEY_HEADER;
      delete env.NODE_TEST_CONTEXT;
      execFileSync(process.execPath, ['--input-type=module', '-e', `import { pathToFileURL } from 'node:url'; await import(pathToFileURL(${JSON.stringify(self)}).href);`], { env, stdio: 'pipe', timeout: 15000 });
    });
  }
}
