"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Bell, FileCode2, ShieldCheck, Users } from "lucide-react";
import { useChain } from "./Providers";
import { SearchBar } from "./SearchBar";
import { CHAINS } from "@/lib/chains";
import { fmtRelativeTime, fmtUsd, shortAddress } from "@/lib/format";
import type { RecentScanRecord, TrendingTokenRecord } from "@/lib/types";

export function HomeClient({
  initialTrending,
  initialRecent,
}: {
  initialTrending: TrendingTokenRecord[];
  initialRecent: RecentScanRecord[];
}) {
  const { chain } = useChain();
  const cfg = CHAINS[chain];
  const [trending, setTrending] = useState<TrendingTokenRecord[]>(initialTrending);
  const [recent, setRecent] = useState<RecentScanRecord[]>(initialRecent);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(`/api/trending?chain=${chain}`)
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled) {
          setTrending(d.trending || []);
          setRecent(d.recentScans || []);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [chain]);

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6">
      {/* Hero */}
      <section className="py-16 sm:py-24 animate-fade-up">
        <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#242429] bg-[#0c0c0e] px-3.5 py-1 text-xs font-mono text-[#d4d4d8]">
          <span className="h-1.5 w-1.5 rounded-full bg-white" />
          <span>{cfg.name} · Chain ID {cfg.id}</span>
          <span className="text-[#5c5c66]">|</span>
          <span className="text-[#8a8a94]">No wallet or gas required</span>
        </div>

        <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-white sm:text-6xl leading-[1.06]">
          Don’t trust the hype.
          <br />
          <span className="text-[#8a8a94]">Verify the token.</span>
        </h1>

        <p className="mt-5 max-w-2xl text-base leading-relaxed text-[#a1a1aa] sm:text-lg">
          Paste any Robinhood Chain ERC-20 address for an evidence-backed report: contract privileges, proxy upgradeability, holder concentration excluding burn and LP wallets, live liquidity, and onchain alerts.
        </p>

        <div className="mt-8 max-w-3xl">
          <SearchBar />
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#71717a]">
            <span className="mr-1">Inspect live {cfg.shortName} tokens:</span>
            {cfg.featuredTokens.map((t) => (
              <Link
                key={t.address}
                href={`/token/${t.address}?chain=${chain}`}
                className="rounded-md border border-[#222226] bg-[#0c0c0e] px-2.5 py-1 font-mono text-[#d4d4d8] transition-colors hover:border-[#52525b] hover:text-white"
              >
                ${t.symbol}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Trending Monitored Tokens (real data only) */}
      <section className="border-t border-[#1b1b20] py-12">
        <div className="mb-6 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <h2 className="text-lg font-medium tracking-tight text-white">
              Active on {cfg.name}
            </h2>
            <p className="mt-1 text-xs text-[#8a8a94]">
              {chain === "mainnet"
                ? "Each row uses that token’s own DexScreener pools. Liquidity and 24h volume are sums across those pools, counted once per pool."
                : "Live ERC-20 tokens indexed on Robinhood Chain Testnet Blockscout."}
            </p>
          </div>
          <Link
            href="/scanner"
            className="inline-flex items-center gap-1 text-xs font-mono text-[#a1a1aa] hover:text-white"
          >
            Open Scanner <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {loading && !trending.length ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-28 animate-pulse rounded-xl border border-[#1d1d22] bg-[#0c0c0e]"
              />
            ))}
          </div>
        ) : trending.length > 0 ? (
          <div className="overflow-x-auto rounded-xl border border-[#1f1f24] bg-[#0a0a0c]">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#1d1d22] text-[11px] uppercase tracking-wider text-[#71717a]">
                <tr>
                  <th className="px-4 py-3 font-medium">Token</th>
                  <th className="px-4 py-3 font-medium">Contract</th>
                  <th className="px-4 py-3 text-right font-medium">Price</th>
                  <th className="px-4 py-3 text-right font-medium">
                    {chain === "mainnet" ? "Pool liquidity (sum)" : "Holders"}
                  </th>
                  <th className="px-4 py-3 text-right font-medium">
                    {chain === "mainnet" ? "24h pool volume (sum)" : "Source"}
                  </th>
                  <th className="px-4 py-3 text-right font-medium">Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#18181c]">
                {trending.slice(0, 8).map((t) => (
                  <tr key={t.address} className="transition-colors hover:bg-[#111114]">
                    <td className="px-4 py-3.5">
                      <div className="font-medium text-white">${t.symbol}</div>
                      <div className="text-xs text-[#71717a] max-w-[180px] truncate">{t.name}</div>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-[#a1a1aa]">
                      {shortAddress(t.address)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs text-white tabular">
                      {fmtUsd(t.priceUsd)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs text-[#d4d4d8] tabular">
                      {chain === "mainnet"
                        ? fmtUsd(t.liquidityUsd)
                        : t.holdersCount !== null
                          ? t.holdersCount.toLocaleString()
                          : "Unavailable"}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs text-[#a1a1aa] tabular">
                      {chain === "mainnet"
                        ? fmtUsd(t.volume24hUsd)
                        : "Blockscout"}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <Link
                        href={`/token/${t.address}?chain=${chain}`}
                        className="inline-flex items-center gap-1 rounded-md border border-[#2a2a30] px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-white hover:text-black"
                      >
                        Inspect
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-6 text-sm text-[#8a8a94]">
            Live token directory is temporarily unavailable from upstream indexers. Paste any Robinhood Chain ERC-20 address above to inspect it directly onchain.
          </div>
        )}
      </section>

      {/* Recently Analyzed Tokens */}
      {recent.length > 0 && (
        <section className="border-t border-[#1b1b20] py-12">
          <div className="mb-5">
            <h2 className="text-lg font-medium tracking-tight text-white">
              Recently Analyzed
            </h2>
            <p className="mt-1 text-xs text-[#8a8a94]">
              Latest live reports generated on {cfg.name}.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {recent.slice(0, 6).map((r) => (
              <Link
                key={`${r.chain}:${r.address}`}
                href={`/token/${r.address}?chain=${r.chain}`}
                className="group rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-4 transition-colors hover:border-[#3a3a42] hover:bg-[#0f0f12]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-medium text-white">${r.symbol}</div>
                    <div className="text-xs text-[#71717a] truncate max-w-[180px]">{r.name}</div>
                  </div>
                  <span className="rounded border border-[#27272c] px-2 py-0.5 font-mono text-[10px] uppercase text-[#a1a1aa]">
                    {r.verificationStatus}
                  </span>
                </div>
                <div className="mt-3 flex items-center justify-between font-mono text-xs text-[#8a8a94]">
                  <span>{shortAddress(r.address, 6, 4)}</span>
                  <span suppressHydrationWarning>{fmtRelativeTime(r.scannedAt)}</span>
                </div>
                <div className="mt-3 flex items-center gap-2 border-t border-[#18181c] pt-2.5 font-mono text-[11px]">
                  <span className="text-white">{r.criticalCount} Crit</span>
                  <span className="text-[#a1a1aa]">{r.highCount} High</span>
                  <span className="text-[#71717a]">{r.mediumCount} Med</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* How It Works */}
      <section className="border-t border-[#1b1b20] py-14">
        <div className="mb-8 max-w-xl">
          <h2 className="text-xl font-medium tracking-tight text-white">
            How PROOF works
          </h2>
          <p className="mt-2 text-sm text-[#8a8a94]">
            Every finding is backed by an onchain read, storage slot, verified ABI, bytecode selector, or indexed pool — never an opaque score.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-6">
            <FileCode2 className="h-5 w-5 text-white" />
            <h3 className="mt-4 text-sm font-medium text-white">
              1. Direct Contract Inspection
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-[#8a8a94]">
              Reads ERC-20 metadata, owner and pause state, EIP-1967/1822/1167 proxy slots, verified Sourcify/Blockscout source, and runtime bytecode selectors directly from Robinhood Chain.
            </p>
          </div>

          <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-6">
            <Users className="h-5 w-5 text-white" />
            <h3 className="mt-4 text-sm font-medium text-white">
              2. Clean Holder &amp; Liquidity Intelligence
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-[#8a8a94]">
              Separates burn addresses, DEX liquidity pools, and contract infrastructure from real holder concentration, and pulls live pool reserves without fabricating missing history.
            </p>
          </div>

          <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-6">
            <Bell className="h-5 w-5 text-white" />
            <h3 className="mt-4 text-sm font-medium text-white">
              3. Verified Onchain Watchlist Alerts
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-[#8a8a94]">
              Monitors watched tokens for ownership transfers, role grants, pauses, upgrades, large holder moves, and liquidity drops, delivering deduplicated alerts to Telegram.
            </p>
          </div>
        </div>

        {/* Robinhood Chain Network Strip */}
        <div className="mt-8 flex flex-col justify-between gap-4 rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-5 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <ShieldCheck className="h-5 w-5 text-white shrink-0" />
            <div>
              <div className="text-sm font-medium text-white">
                Built natively for Robinhood Chain
              </div>
              <div className="text-xs text-[#8a8a94]">
                Arbitrum Orbit L2 · Mainnet Chain ID 4663 · Testnet Chain ID 46630 · Gas in ETH
              </div>
            </div>
          </div>
          <a
            href="https://docs.robinhood.com/chain"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2a2a30] px-3.5 py-2 text-xs font-mono text-[#d4d4d8] hover:border-[#52525b] hover:text-white"
          >
            Robinhood Chain Docs <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
        </div>
      </section>
    </div>
  );
}
