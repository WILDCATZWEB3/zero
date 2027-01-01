"use client";

import type { ActivityBucket, HolderEntry } from "@/lib/types";
import { fmtNumber, shortAddress } from "@/lib/format";

export function HolderDistributionChart({
  holders,
  excludedBurnPct,
  excludedLpPct,
  excludedInfraPct,
}: {
  holders: HolderEntry[];
  excludedBurnPct: number;
  excludedLpPct: number;
  excludedInfraPct: number;
}) {
  const top = holders.slice(0, 10);
  if (!top.length) {
    return (
      <div className="rounded-lg border border-[#1f1f24] bg-[#0a0a0c] p-6 text-xs text-[#8a8a94]">
        No non-excluded holder balances available to chart.
      </div>
    );
  }

  const maxPct = Math.max(...top.map((h) => h.percentage), 1);

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        {top.map((h, i) => (
          <div key={h.address} className="grid grid-cols-[24px_110px_1fr_56px] items-center gap-3 text-xs">
            <span className="font-mono text-[#5c5c66] tabular">{i + 1}</span>
            <a
              href={h.explorerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono text-[#d4d4d8] hover:text-white truncate"
            >
              {shortAddress(h.address, 5, 4)}
            </a>
            <div className="h-2.5 w-full overflow-hidden rounded-sm bg-[#16161a]">
              <div
                className="h-full rounded-sm bg-white transition-all duration-300"
                style={{ width: `${Math.max(2, (h.percentage / maxPct) * 100)}%` }}
              />
            </div>
            <span className="text-right font-mono text-white tabular">
              {h.percentage.toFixed(2)}%
            </span>
          </div>
        ))}
      </div>

      {(excludedBurnPct > 0 || excludedLpPct > 0 || excludedInfraPct > 0) && (
        <div className="border-t border-[#1e1e23] pt-3">
          <div className="mb-2 text-[11px] uppercase tracking-wider text-[#71717a]">
            Excluded from concentration
          </div>
          <div className="flex flex-wrap gap-3 text-xs font-mono text-[#a1a1aa]">
            <span>Burn: {excludedBurnPct.toFixed(2)}%</span>
            <span>LP Pools: {excludedLpPct.toFixed(2)}%</span>
            <span>Contracts / Infra: {excludedInfraPct.toFixed(2)}%</span>
          </div>
        </div>
      )}
    </div>
  );
}

export function ActivityChart({ buckets }: { buckets: ActivityBucket[] }) {
  if (!buckets.length) {
    return (
      <div className="rounded-lg border border-[#1f1f24] bg-[#0a0a0c] p-6 text-xs text-[#8a8a94]">
        No transfer activity in the sampled block window to chart.
      </div>
    );
  }

  const maxCount = Math.max(...buckets.map((b) => b.transfers), 1);

  return (
    <div className="w-full">
      <div className="flex h-36 items-end gap-2 pt-4">
        {buckets.map((b, idx) => {
          const pct = Math.max(8, (b.transfers / maxCount) * 100);
          return (
            <div key={idx} className="flex flex-1 flex-col items-center gap-1.5">
              <span className="font-mono text-[10px] text-[#8a8a94] tabular">
                {b.transfers}
              </span>
              <div className="flex h-24 w-full items-end rounded-sm bg-[#121216] p-0.5">
                <div
                  className={`w-full rounded-xs transition-all duration-300 ${
                    b.largeTransfers > 0 ? "bg-white" : "bg-[#a1a1aa]"
                  }`}
                  style={{ height: `${pct}%` }}
                  title={`${b.transfers} transfers · ${fmtNumber(b.volumeTokens)} tokens`}
                />
              </div>
              <span className="font-mono text-[10px] text-[#5c5c66] truncate max-w-full">
                {b.label}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex items-center justify-between text-[11px] text-[#71717a]">
        <span>Transfers per block bucket (white bars contain large transfers)</span>
        <span className="font-mono">Onchain RPC / Blockscout</span>
      </div>
    </div>
  );
}
