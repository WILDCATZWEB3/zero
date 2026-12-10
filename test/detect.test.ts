import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze, summarizeWinners } from '../src/detect.ts';
import { t, organicCrowd } from './fixtures.ts';

test('organic crowd scores ~100% organic with no counted patterns', () => {
  const a = analyze(organicCrowd());
  assert.equal(a.sample.trades, 30);
  assert.equal(a.patterns.filter((p) => p.countsTowardFake).length, 0);
  assert.ok(a.organicPct > 99.9);
  assert.equal(a.verdict, 'mostly_organic');
});

test('buy and sell inside one transaction is fully flagged with its tx hash as receipt', () => {
  const trades = [...organicCrowd(), t({ tx: 'WASH1', wallet: 'bot', kind: 'buy', usd: 1000, block: 9 }), t({ tx: 'WASH1', wallet: 'bot', kind: 'sell', usd: 998, block: 9 })];
  const a = analyze(trades);
  const p = a.patterns.find((x) => x.id === 'same_tx_round_trip');
  assert.ok(p);
  assert.equal(p.tradeCount, 2);
  assert.deepEqual(p.wallets, ['bot']);
  assert.ok(p.receipts.every((r) => r.tx === 'WASH1'));
  assert.ok(Math.abs(a.flaggedUsd - 1998) < 1e-6);
});

test('same wallet buying and selling in the same block (separate txs) is flagged', () => {
  const trades = [...organicCrowd(), t({ tx: 'A', wallet: 'w', kind: 'buy', usd: 300, block: 77 }), t({ tx: 'B', wallet: 'w', kind: 'sell', usd: 120, block: 77 })];
  const a = analyze(trades);
  assert.ok(a.patterns.find((x) => x.id === 'same_block_round_trip'));
  assert.ok(Math.abs(a.flaggedUsd - 420) < 1e-6);
});

test('quick round trip within window is flagged, slow one is not', () => {
  const base = 1_900_000_000;
  const fast = [t({ wallet: 'fast', kind: 'buy', usd: 500, ts: base, block: 1 }), t({ wallet: 'fast', kind: 'sell', usd: 480, ts: base + 60, block: 2 })];
  const slow = [t({ wallet: 'slow', kind: 'buy', usd: 500, ts: base, block: 3 }), t({ wallet: 'slow', kind: 'sell', usd: 520, ts: base + 3600, block: 4 })];
  const a = analyze([...organicCrowd(), ...fast, ...slow]);
  const p = a.patterns.find((x) => x.id === 'quick_round_trip');
  assert.ok(p);
  assert.deepEqual(p.wallets, ['fast']);
  assert.equal(p.tradeCount, 2);
});

test('round trip of very different size is not flagged as a round trip', () => {
  const base = 1_900_000_000;
  const a = analyze([...organicCrowd(), t({ wallet: 'x', kind: 'buy', usd: 1000, baseAmount: 1e6, ts: base, block: 1 }), t({ wallet: 'x', kind: 'sell', usd: 100, baseAmount: 1e5, ts: base + 30, block: 2 })]);
  assert.equal(a.patterns.find((x) => x.id === 'quick_round_trip'), undefined);
});

test('churn wallet: only the net position counts as real', () => {
  const base = 1_900_000_000;
  // buys 4x100 and sells 4x90 spaced 20 min apart (no quick round trips): gross 760, net 40.
  const churn = [];
  for (let i = 0; i < 4; i++) {
    churn.push(t({ wallet: 'churn', kind: 'buy', usd: 100, baseAmount: 100_000, ts: base + i * 2400, block: 10 + i * 2 }));
    churn.push(t({ wallet: 'churn', kind: 'sell', usd: 90, baseAmount: 50_000, ts: base + i * 2400 + 1200, block: 11 + i * 2 }));
  }
  const a = analyze([...organicCrowd(), ...churn], { roundTripWindowSec: 60 });
  const p = a.patterns.find((x) => x.id === 'churn_wallet');
  assert.ok(p);
  // fake = (760 - 40) / 760 of 760 = 720
  assert.ok(Math.abs(a.flaggedUsd - 720) < 1e-6, String(a.flaggedUsd));
});

test('many tiny identical trades from few wallets are flagged; same size from many wallets is not', () => {
  const spam = Array.from({ length: 12 }, (_, i) => t({ wallet: i % 2 ? 'bump1' : 'bump2', kind: 'buy', usd: 0.62, quoteAmount: 0.01, ts: 1_900_000_000 + i * 600, block: 1000 + i }));
  const crowd = Array.from({ length: 12 }, (_, i) => t({ wallet: `fan${i}`, kind: 'buy', usd: 6.2, quoteAmount: 0.1, ts: 1_900_000_000 + i * 600, block: 2000 + i }));
  const a = analyze([...organicCrowd(), ...spam, ...crowd]);
  const p = a.patterns.find((x) => x.id === 'same_size_repeats');
  assert.ok(p);
  assert.deepEqual(new Set(p.wallets), new Set(['bump1', 'bump2']));
  assert.equal(p.tradeCount, 12);
});

test('concentration is reported but does not reduce organic volume', () => {
  const whales = Array.from({ length: 10 }, (_, i) => t({ wallet: `whale${i % 2}`, kind: 'buy', usd: 5000 + i, ts: 1_900_000_000 + i * 4000, block: 3000 + i }));
  const a = analyze([...organicCrowd(), ...whales]);
  const p = a.patterns.find((x) => x.id === 'volume_concentration');
  assert.ok(p);
  assert.equal(p.countsTowardFake, false);
  assert.ok(a.top5SharePct > 50);
  assert.ok(a.organicPct > 99.9);
});

test('a trade hit by several patterns is only subtracted once', () => {
  const trades = [...organicCrowd(), t({ tx: 'Z', wallet: 'b', kind: 'buy', usd: 100, block: 5 }), t({ tx: 'Z', wallet: 'b', kind: 'sell', usd: 100, block: 5 })];
  const a = analyze(trades);
  assert.ok(a.flaggedUsd <= 200 + 1e-9);
  assert.ok(a.organicUsd >= 0);
});

test('small samples get not_enough_data and empty input is safe', () => {
  assert.equal(analyze(organicCrowd(5)).verdict, 'not_enough_data');
  const e = analyze([]);
  assert.equal(e.totalUsd, 0);
  assert.equal(e.organicPct, 0);
  assert.equal(e.sample.fromTs, null);
});

test('duplicate rows are ignored', () => {
  const x = t({ wallet: 'd', kind: 'buy', usd: 10 });
  const a = analyze([...organicCrowd(), x, { ...x }]);
  assert.equal(a.sample.trades, 31);
});

test('summarizeWinners: profit concentration among listed top traders', () => {
  const rows = [
    { address: 'a', realized: 9000, unrealized: 0 },
    { address: 'b', realized: 500, unrealized: 500 },
    ...Array.from({ length: 18 }, (_, i) => ({ address: `c${i}`, realized: i < 8 ? 0 : -100, unrealized: 0 })),
  ];
  const s = summarizeWinners(rows);
  assert.equal(s.traders, 20);
  assert.equal(s.inProfit, 2);
  assert.equal(s.totalProfitUsd, 10000);
  assert.equal(s.top1SharePct, 90);
  assert.equal(s.top10PctCount, 2);
  assert.equal(s.top10PctSharePct, 100);
});
