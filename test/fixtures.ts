import type { Trade } from '../src/detect.ts';

let seq = 0;
export function t(p: Partial<Trade> & { wallet: string; kind: 'buy' | 'sell'; usd: number }): Trade {
  seq++;
  return {
    tx: p.tx ?? `tx${seq}`,
    wallet: p.wallet,
    kind: p.kind,
    usd: p.usd,
    baseAmount: p.baseAmount ?? p.usd * 1000,
    quoteAmount: p.quoteAmount ?? p.usd / 200,
    ts: p.ts ?? 1_800_000_000 + seq * 37,
    block: p.block ?? 400_000_000 + seq,
  };
}

// 30 independent buyers/sellers with varied sizes, no wallet repeats.
export function organicCrowd(count = 30, startTs = 1_800_000_000): Trade[] {
  const out: Trade[] = [];
  for (let i = 0; i < count; i++) {
    out.push(t({ wallet: `human${i}`, kind: i % 3 === 0 ? 'sell' : 'buy', usd: 20 + ((i * 53) % 400), ts: startTs + i * 45, block: 500_000 + i * 100 }));
  }
  return out;
}
