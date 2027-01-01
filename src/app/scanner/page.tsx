"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useChain } from "@/components/Providers";
import { SearchBar } from "@/components/SearchBar";
import { CHAINS } from "@/lib/chains";
import { fmtRelativeTime, fmtUsd, shortAddress } from "@/lib/format";
import type { RecentScanRecord, TrendingTokenRecord } from "@/lib/types";

export default function ScannerPage() {
  const { chain, setChain } = useChain();
  const cfg = CHAINS[chain];
  const [trending, setTrending] = useState<TrendingTokenRecord[]>([]);
  const [recent, setRecent] = useState<RecentScanRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/trending?chain=${chain}`)
      .then((r) => r.json())
      .then((d) => {
        if (active) {
          setTrending(d.trending || []);
          setRecent(d.recentScans || []);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [chain]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 animate-fade-up">
      <div className="flex flex-col justify-between gap-4 border-b border-[#1d1d22] pb-8 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-[#71717a]">
            Token Scanner
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">
            Inspect any Solana SPL / Token-2022
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#8a8a94]">
            Direct RPC contract inspection, Sourcify &amp; Blockscout verification checks, holder concentration, and live DEX liquidity.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-[#242429] bg-[#0c0c0e] p-1 text-xs">
          <button
            type="button"
            onClick={() => setChain("solana")}
            className={`rounded-md px-3 py-1.5 font-mono transition-colors ${
              chain === "solana" ? "bg-white text-black font-medium" : "text-[#8a8a94] hover:text-white"
            }`}
          >
            Solana Mainnet
          </button>
          <button
            type="button"
            onClick={() => setChain("solana-devnet")}
            className={`rounded-md px-3 py-1.5 font-mono transition-colors ${
              chain === "solana-devnet" ? "bg-white text-black font-medium" : "text-[#8a8a94] hover:text-white"
            }`}
          >
            Solana Devnet
          </button>
        </div>
      </div>

      <div className="mt-8 max-w-3xl">
        <SearchBar />
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#71717a]">
          <span>Quick targets on {cfg.name}:</span>
          {cfg.featuredTokens.map((t) => (
            <Link
              key={t.address}
              href={`/token/${t.address}?chain=${chain}`}
              className="rounded border border-[#242429] bg-[#0c0c0e] px-2.5 py-1 font-mono text-[#d4d4d8] hover:border-[#52525b] hover:text-white"
            >
              ${t.symbol} · {shortAddress(t.address, 6, 4)}
            </Link>
          ))}
        </div>
      </div>

      <div className="mt-12 grid gap-8 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <h2 className="mb-4 text-sm font-medium uppercase tracking-wider text-[#a1a1aa]">
            Indexed Tokens on {cfg.name}
          </h2>
          {loading ? (
            <div className="space-y-2">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-14 animate-pulse rounded-lg border border-[#1d1d22] bg-[#0c0c0e]" />
              ))}
            </div>
          ) : trending.length > 0 ? (
            <div className="overflow-x-auto rounded-xl border border-[#1f1f24] bg-[#0a0a0c]">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#1d1d22] text-[11px] uppercase tracking-wider text-[#71717a]">
                  <tr>
                    <th className="px-4 py-3">Token</th>
                    <th className="px-4 py-3 text-right">Price</th>
                    <th className="px-4 py-3 text-right">
                      {chain === "solana" ? "Pool liquidity (sum)" : "Holders"}
                    </th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#18181c]">
                  {trending.map((t) => (
                    <tr key={t.address} className="hover:bg-[#111114]">
                      <td className="px-4 py-3">
                        <div className="font-medium text-white">${t.symbol}</div>
                        <div className="font-mono text-xs text-[#71717a]">{shortAddress(t.address)}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-white tabular">
                        {fmtUsd(t.priceUsd)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-[#d4d4d8] tabular">
                        {chain === "solana"
                          ? fmtUsd(t.liquidityUsd)
                          : t.holdersCount !== null
                            ? t.holdersCount.toLocaleString()
                            : "Unavailable"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/token/${t.address}?chain=${chain}`}
                          className="rounded-md border border-[#2a2a30] px-3 py-1 text-xs text-white hover:bg-white hover:text-black transition-colors"
                        >
                          Analyze
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-6 text-sm text-[#8a8a94]">
              No indexed directory results available right now. Paste any contract address above.
            </div>
          )}
        </div>

        <div>
          <h2 className="mb-4 text-sm font-medium uppercase tracking-wider text-[#a1a1aa]">
            Recent Scans
          </h2>
          {recent.length > 0 ? (
            <div className="space-y-2.5">
              {recent.map((r) => (
                <Link
                  key={`${r.chain}:${r.address}`}
                  href={`/token/${r.address}?chain=${r.chain}`}
                  className="block rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-3.5 hover:border-[#3a3a42]"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-white">${r.symbol}</span>
                    <span className="font-mono text-[11px] text-[#71717a]">{fmtRelativeTime(r.scannedAt)}</span>
                  </div>
                  <div className="mt-1 font-mono text-xs text-[#8a8a94]">{shortAddress(r.address)}</div>
                  <div className="mt-2 flex gap-2 font-mono text-[11px] text-[#a1a1aa]">
                    <span>{r.criticalCount} Crit</span>
                    <span>{r.highCount} High</span>
                    <span>{r.mediumCount} Med</span>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-5 text-xs text-[#8a8a94]">
              No scans recorded on {cfg.shortName} yet. Run a scan above to populate this list.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
