"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  BellPlus,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  HelpCircle,
  Loader2,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { SearchBar } from "./SearchBar";
import { ActivityChart, HolderDistributionChart } from "./Charts";
import { fmtNumber, fmtPct, fmtUsd, shortAddress } from "@/lib/format";
import type { ChainKey } from "@/lib/chains";
import type { Severity, TokenReport } from "@/lib/types";

const SEVERITIES: Severity[] = ["Critical", "High", "Medium", "Low", "Informational"];

function severityStyle(sev: Severity): string {
  switch (sev) {
    case "Critical":
      return "border-white bg-white text-black font-semibold";
    case "High":
      return "border-[#a1a1aa] bg-[#222228] text-white font-medium";
    case "Medium":
      return "border-[#52525b] bg-[#16161a] text-[#e4e4e7]";
    case "Low":
      return "border-[#323238] bg-[#101013] text-[#a1a1aa]";
    default:
      return "border-[#242429] bg-[#0a0a0c] text-[#8a8a94]";
  }
}

export function TokenReportClient({
  address,
  chain,
  initialTab = "security",
}: {
  address: string;
  chain: ChainKey;
  initialTab?: "security" | "holders" | "liquidity" | "activity";
}) {
  const [report, setReport] = useState<TokenReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"security" | "holders" | "liquidity" | "activity">(initialTab);
  const [copied, setCopied] = useState(false);
  const [holderPage, setHolderPage] = useState(1);
  const [txPage, setTxPage] = useState(1);
  const [watchMsg, setWatchMsg] = useState<string | null>(null);
  const [addingWatch, setAddingWatch] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setReport(null);

    fetch(`/api/analyze?address=${encodeURIComponent(address)}&chain=${chain}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Token analysis failed.");
        return data as TokenReport;
      })
      .then((data) => {
        if (active) setReport(data);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Could not analyze token.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [address, chain]);

  function copyAddress() {
    if (!report) return;
    navigator.clipboard.writeText(report.overview.address).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  async function addToWatchlist() {
    if (!report) return;
    setAddingWatch(true);
    setWatchMsg(null);
    try {
      const res = await fetch("/api/watchlist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          address: report.overview.address,
          chain: report.chain,
          largeTransferPct: 1,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setWatchMsg(data.error || "Sign in on the Watchlist page to save tokens.");
      } else {
        setWatchMsg("Added to your Watchlist.");
      }
    } catch {
      setWatchMsg("Could not add to watchlist right now.");
    } finally {
      setAddingWatch(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="max-w-2xl">
          <SearchBar defaultValue={address} compact />
        </div>
        <div className="mt-10 rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-10 text-center">
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-white" />
          <div className="mt-4 text-sm font-medium text-white">
            Inspecting {shortAddress(address, 8, 6)} on Solana ({chain})
          </div>
          <p className="mt-1.5 text-xs text-[#8a8a94]">
            Reading ERC-20 state, EIP-1967 proxy slots, verified ABI/source, holder balances, DEX liquidity, and recent transfers…
          </p>
        </div>
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
        <SearchBar defaultValue={address} compact />
        <div className="mt-8 rounded-xl border border-[#2c2c34] bg-[#0c0c0e] p-8">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 shrink-0 text-white mt-0.5" />
            <div>
              <h1 className="text-lg font-medium text-white">Unable to analyze address</h1>
              <p className="mt-2 text-sm text-[#a1a1aa]">{error || "Unknown error."}</p>
              <div className="mt-5 flex flex-wrap gap-3 text-xs">
                <Link
                  href="/scanner"
                  className="rounded-lg bg-white px-4 py-2 font-medium text-black hover:bg-[#e4e4e7]"
                >
                  Back to Scanner
                </Link>
                <Link
                  href={`/token/${address}?chain=${chain === "solana" ? "testnet" : "mainnet"}`}
                  className="rounded-lg border border-[#2a2a30] px-4 py-2 font-mono text-[#d4d4d8] hover:text-white"
                >
                  Try on {chain === "solana" ? "Testnet (46630)" : "Mainnet (4663)"}
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const { overview, findings, severityCounts, verificationChecklist, holders, liquidity, activity } = report;
  const confirmedChecks = verificationChecklist.filter((v) => v.status === "confirmed");
  const unverifiedChecks = verificationChecklist.filter((v) => v.status === "unavailable");
  const pageSize = 10;
  const totalHolderPages = Math.max(1, Math.ceil(holders.holders.length / pageSize));
  const pagedHolders = holders.holders.slice((holderPage - 1) * pageSize, holderPage * pageSize);
  const totalTxPages = Math.max(1, Math.ceil(activity.recentTransfers.length / pageSize));
  const pagedTransfers = activity.recentTransfers.slice((txPage - 1) * pageSize, txPage * pageSize);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 animate-fade-up">
      <div className="mb-8 max-w-2xl">
        <SearchBar defaultValue={overview.address} compact />
      </div>

      {/* Token Header */}
      <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-6">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-start">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              {overview.imageUrl && (
                <img
                  src={overview.imageUrl}
                  alt={overview.symbol}
                  className="h-9 w-9 rounded-full border border-[#27272a] bg-[#111114] object-cover"
                />
              )}
              <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                {overview.name}
              </h1>
              <span className="rounded-md border border-[#2a2a30] bg-[#141418] px-2.5 py-0.5 font-mono text-sm text-white">
                {overview.symbol}
              </span>
              <span className="rounded-md border border-[#242429] px-2 py-0.5 font-mono text-[11px] uppercase text-[#a1a1aa]">
                {report.chainName} · {overview.tokenProgram === "token-2022" ? "Token-2022" : "SPL Token"}
              </span>
              {overview.pumpFun?.isPumpFun && (
                <span className="rounded-md border border-[#323238] bg-[#141418] px-2 py-0.5 font-mono text-[11px] text-[#e4e4e7]">
                  Pump.fun · {overview.pumpFun.statusLabel}
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] uppercase ${
                  overview.verificationStatus === "verified"
                    ? "border-white/30 bg-white/10 text-white"
                    : "border-[#323238] bg-[#141418] text-[#a1a1aa]"
                }`}
              >
                {overview.verificationStatus === "verified" ? (
                  <ShieldCheck className="h-3 w-3" />
                ) : (
                  <ShieldAlert className="h-3 w-3" />
                )}
                {overview.verificationStatus}
                {overview.verificationSource ? ` (${overview.verificationSource})` : ""}
              </span>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-3 font-mono text-xs text-[#a1a1aa]">
              <span className="break-all">{overview.address}</span>
              <button
                type="button"
                onClick={copyAddress}
                className="inline-flex items-center gap-1 rounded border border-[#27272c] px-2 py-0.5 text-[11px] text-[#d4d4d8] hover:border-[#52525b] hover:text-white cursor-pointer"
              >
                {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copied ? "Copied" : "Copy"}
              </button>
              <a
                href={overview.tokenExplorerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#d4d4d8] hover:text-white"
              >
                Solscan <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={addToWatchlist}
              disabled={addingWatch}
              className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-medium text-black transition-colors hover:bg-[#e4e4e7] disabled:opacity-60 cursor-pointer"
            >
              <BellPlus className="h-3.5 w-3.5" />
              {addingWatch ? "Saving…" : "Watch Token"}
            </button>
            <Link
              href={`/token/${overview.address}/holders?chain=${report.chain}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2a2a30] px-3.5 py-2 text-xs font-medium text-[#d4d4d8] hover:border-[#52525b] hover:text-white"
            >
              Holder Intelligence <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {watchMsg && (
          <div className="mt-4 flex items-center justify-between rounded-lg border border-[#27272c] bg-[#111114] px-3.5 py-2 text-xs text-[#d4d4d8]">
            <span>{watchMsg}</span>
            <Link href="/watchlist" className="font-mono text-white underline">
              Open Watchlist
            </Link>
          </div>
        )}

        {/* Key Metrics */}
        <div className="mt-6 grid grid-cols-2 gap-3 border-t border-[#1b1b20] pt-6 sm:grid-cols-3 lg:grid-cols-6">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#71717a]">Price</div>
            <div className="mt-1 font-mono text-base font-medium text-white tabular">
              {fmtUsd(overview.priceUsd)}
            </div>
            <div className="text-[11px] text-[#71717a]">
              {overview.priceSource || "No market feed"}
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#71717a]">Market Cap</div>
            <div className="mt-1 font-mono text-base font-medium text-white tabular">
              {fmtUsd(overview.marketCapUsd)}
            </div>
            <div className="text-[11px] text-[#71717a]">
              FDV {fmtUsd(overview.fdvUsd)}
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#71717a]">Total Supply</div>
            <div className="mt-1 font-mono text-base font-medium text-white tabular">
              {fmtNumber(overview.totalSupplyFormatted)}
            </div>
            <div className="text-[11px] text-[#71717a]">{overview.decimals} decimals</div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#71717a]">Pool liquidity (sum)</div>
            <div className="mt-1 font-mono text-base font-medium text-white tabular">
              {fmtUsd(liquidity.totalLiquidityUsd)}
            </div>
            <div className="text-[11px] text-[#71717a]">
              {liquidity.poolCount} indexed {liquidity.poolCount === 1 ? "pool" : "pools"}
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#71717a]">Top 10 Holders</div>
            <div className="mt-1 font-mono text-base font-medium text-white tabular">
              {fmtPct(holders.top10ConcentrationPct, 1)}
            </div>
            <div className="text-[11px] text-[#71717a]">Excl. burn, LP, contracts</div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#71717a]">Inspected Slot</div>
            <div className="mt-1 font-mono text-base font-medium text-white tabular">
              #{report.latestBlock.toLocaleString()}
            </div>
            <div className="text-[11px] text-[#71717a]">
              {overview.tokenProgram === "token-2022" ? `${overview.token2022Extensions.length} ext` : "SPL Program"}
            </div>
          </div>
        </div>
      </div>

      {/* Severity Summary Strip (No arbitrary single score) */}
      <div className="mt-4 grid grid-cols-5 gap-2">
        {SEVERITIES.map((sev) => (
          <div
            key={sev}
            className="rounded-lg border border-[#1f1f24] bg-[#0a0a0c] px-3 py-2.5 text-center"
          >
            <div className="font-mono text-lg font-semibold text-white tabular">
              {severityCounts[sev]}
            </div>
            <div className="text-[11px] text-[#8a8a94]">{sev}</div>
          </div>
        ))}
      </div>

      {/* Navigation Tabs */}
      <div className="mt-8 flex flex-wrap gap-1 border-b border-[#1d1d22]">
        {(
          [
            ["security", `Security & Evidence (${findings.length})`],
            ["holders", `Holders (${holders.holders.length})`],
            ["liquidity", `Liquidity (${liquidity.poolCount})`],
            ["activity", `Activity (${activity.recentTransfers.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`border-b-2 px-4 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
              tab === key
                ? "border-white text-white"
                : "border-transparent text-[#8a8a94] hover:text-white"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: SECURITY & EVIDENCE */}
      {tab === "security" && (
        <div className="mt-6 space-y-6">
          {/* Solana Mint, Freeze & Metadata Authority Strip */}
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-5">
              <div className="text-[11px] uppercase tracking-wider text-[#71717a]">
                Mint Authority
              </div>
              <div className="mt-2 font-mono text-sm text-white">
                {overview.mintAuthority ? (
                  <a
                    href={`https://solscan.io/account/${overview.mintAuthority}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:underline"
                  >
                    {shortAddress(overview.mintAuthority, 8, 6)}
                  </a>
                ) : (
                  "Revoked (null)"
                )}
              </div>
              <div className="mt-1 text-xs text-[#8a8a94]">
                {overview.mintAuthority ? "Can mint additional supply" : "Fixed supply — minting disabled"}
              </div>
            </div>

            <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-5">
              <div className="text-[11px] uppercase tracking-wider text-[#71717a]">
                Freeze Authority
              </div>
              <div className="mt-2 font-mono text-sm text-white">
                {overview.freezeAuthority ? (
                  <a
                    href={`https://solscan.io/account/${overview.freezeAuthority}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:underline"
                  >
                    {shortAddress(overview.freezeAuthority, 8, 6)}
                  </a>
                ) : (
                  "Revoked (null)"
                )}
              </div>
              <div className="mt-1 text-xs text-[#8a8a94]">
                {overview.freezeAuthority ? "Can freeze holder token accounts" : "Accounts cannot be frozen"}
              </div>
            </div>

            <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-5">
              <div className="text-[11px] uppercase tracking-wider text-[#71717a]">
                Metadata &amp; Program
              </div>
              <div className="mt-2 font-mono text-sm text-white">
                {overview.metadataMutable === true
                  ? "Mutable Metadata"
                  : overview.metadataMutable === false
                    ? "Immutable Metadata"
                    : "Metadata Status Unverified"}
              </div>
              <div className="mt-1 text-xs text-[#8a8a94]">
                {overview.updateAuthority
                  ? `Update auth: ${shortAddress(overview.updateAuthority, 6, 4)}`
                  : overview.tokenProgram === "token-2022"
                    ? "Token-2022 Program"
                    : "SPL Token Program"}
              </div>
            </div>
          </div>

          {/* Findings List */}
          <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-6">
            <div className="mb-4 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <h2 className="text-base font-medium text-white">
                Contract Security Findings
              </h2>
              <span className="text-xs text-[#71717a]">
                Ordered by severity · Evidence-backed · No arbitrary single score
              </span>
            </div>

            {findings.length === 0 ? (
              <p className="rounded-lg border border-[#1d1d22] bg-[#08080a] p-4 text-sm text-[#a1a1aa]">
                No elevated risk flags were detected in the inspected onchain mint and metadata accounts. This does not guarantee safety.
              </p>
            ) : (
              <div className="space-y-3">
                {findings.map((f) => (
                  <div
                    key={f.id}
                    className="rounded-lg border border-[#1f1f24] bg-[#08080a] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span
                          className={`rounded border px-2 py-0.5 font-mono text-[11px] uppercase ${severityStyle(
                            f.severity
                          )}`}
                        >
                          {f.severity}
                        </span>
                        <h3 className="text-sm font-medium text-white">{f.title}</h3>
                      </div>
                      <span className="font-mono text-[11px] text-[#71717a]">
                        {f.mechanism} · {f.source.replace("_", " ")}
                      </span>
                    </div>
                    <p className="mt-2.5 text-xs leading-relaxed text-[#a1a1aa]">{f.reason}</p>
                    <div className="mt-3 flex flex-wrap gap-3">
                      {f.evidence.map((ev, i) => (
                        <a
                          key={i}
                          href={ev.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-[11px] text-[#d4d4d8] hover:text-white underline decoration-[#3f3f46]"
                        >
                          {ev.label} <ExternalLink className="h-3 w-3" />
                        </a>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Confirmed vs Could Not Be Verified */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-5">
              <div className="mb-3 flex items-center gap-2 text-sm font-medium text-white">
                <CheckCircle2 className="h-4 w-4 text-white" />
                <span>Confirmed Onchain Checks</span>
              </div>
              <div className="space-y-3">
                {confirmedChecks.map((c, i) => (
                  <div key={i} className="border-t border-[#18181c] pt-3 first:border-t-0 first:pt-0">
                    <div className="text-xs font-medium text-white">{c.check}</div>
                    <div className="mt-1 text-xs text-[#8a8a94]">{c.detail}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-5">
              <div className="mb-3 flex items-center gap-2 text-sm font-medium text-white">
                <HelpCircle className="h-4 w-4 text-[#a1a1aa]" />
                <span>Could Not Be Verified</span>
              </div>
              <div className="space-y-3">
                {unverifiedChecks.map((u, i) => (
                  <div key={i} className="border-t border-[#18181c] pt-3 first:border-t-0 first:pt-0">
                    <div className="text-xs font-medium text-[#d4d4d8]">{u.check}</div>
                    <div className="mt-1 text-xs text-[#8a8a94]">{u.detail}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: HOLDERS */}
      {tab === "holders" && (
        <div className="mt-6 space-y-6">
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-4">
              <div className="text-[11px] uppercase tracking-wider text-[#71717a]">
                Identifiable Holders
              </div>
              <div className="mt-1 font-mono text-xl font-semibold text-white tabular">
                {holders.totalIdentifiableHolders !== null
                  ? holders.totalIdentifiableHolders.toLocaleString()
                  : "Unavailable"}
              </div>
              <div className="mt-1 text-[11px] text-[#71717a]">{holders.dataSource.replaceAll("_", " ")}</div>
            </div>
            <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-4">
              <div className="text-[11px] uppercase tracking-wider text-[#71717a]">
                Top 10 Concentration
              </div>
              <div className="mt-1 font-mono text-xl font-semibold text-white tabular">
                {fmtPct(holders.top10ConcentrationPct, 2)}
              </div>
              <div className="mt-1 text-[11px] text-[#71717a]">EOA wallets only</div>
            </div>
            <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-4">
              <div className="text-[11px] uppercase tracking-wider text-[#71717a]">
                Top 20 Concentration
              </div>
              <div className="mt-1 font-mono text-xl font-semibold text-white tabular">
                {fmtPct(holders.top20ConcentrationPct, 2)}
              </div>
              <div className="mt-1 text-[11px] text-[#71717a]">EOA wallets only</div>
            </div>
            <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-4">
              <div className="text-[11px] uppercase tracking-wider text-[#71717a]">
                Excluded (Burn/LP/Infra)
              </div>
              <div className="mt-1 font-mono text-xl font-semibold text-white tabular">
                {fmtPct(
                  holders.excludedBurnPct +
                    holders.excludedLpPct +
                    holders.excludedInfrastructurePct,
                  2
                )}
              </div>
              <div className="mt-1 text-[11px] text-[#71717a]">
                {holders.excludedHolders.length} wallets excluded
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-5 text-xs leading-relaxed text-[#a1a1aa]">
            <strong className="text-white">Data scope:</strong> {holders.dataScopeNote}
          </div>

          <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-6">
            <h2 className="mb-4 text-sm font-medium text-white">
              Top 10 Holder Distribution (Excluding Burn, LP &amp; Contracts)
            </h2>
            <HolderDistributionChart
              holders={holders.holders}
              excludedBurnPct={holders.excludedBurnPct}
              excludedLpPct={holders.excludedLpPct}
              excludedInfraPct={holders.excludedInfrastructurePct}
            />
          </div>

          {/* Paginated Holders Table */}
          <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#1d1d22] px-5 py-3.5">
              <h3 className="text-sm font-medium text-white">
                Holder Balances (Non-Excluded Wallets)
              </h3>
              <span className="font-mono text-xs text-[#71717a]">
                Page {holderPage} of {totalHolderPages}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#1d1d22] text-[11px] uppercase tracking-wider text-[#71717a]">
                  <tr>
                    <th className="px-4 py-3">#</th>
                    <th className="px-4 py-3">Wallet</th>
                    <th className="px-4 py-3 text-right">Balance ({overview.symbol})</th>
                    <th className="px-4 py-3 text-right">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#18181c]">
                  {pagedHolders.length ? (
                    pagedHolders.map((h, idx) => (
                      <tr key={h.address} className="hover:bg-[#111114]">
                        <td className="px-4 py-3 font-mono text-[#71717a]">
                          {(holderPage - 1) * pageSize + idx + 1}
                        </td>
                        <td className="px-4 py-3 font-mono">
                          <a
                            href={h.explorerUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-white hover:underline"
                          >
                            {h.address}
                          </a>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[#d4d4d8] tabular">
                          {fmtNumber(h.balanceFormatted)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-white tabular">
                          {h.percentage.toFixed(2)}%
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-[#8a8a94]">
                        No non-excluded holders observed in the current data window.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {totalHolderPages > 1 && (
              <div className="flex items-center justify-end gap-2 border-t border-[#1d1d22] px-4 py-3">
                <button
                  type="button"
                  disabled={holderPage <= 1}
                  onClick={() => setHolderPage((p) => Math.max(1, p - 1))}
                  className="rounded border border-[#2a2a30] px-3 py-1 text-xs text-white disabled:opacity-40 cursor-pointer"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={holderPage >= totalHolderPages}
                  onClick={() => setHolderPage((p) => Math.min(totalHolderPages, p + 1))}
                  className="rounded border border-[#2a2a30] px-3 py-1 text-xs text-white disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            )}
          </div>

          {/* Excluded Wallets Table */}
          {holders.excludedHolders.length > 0 && (
            <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] overflow-hidden">
              <div className="border-b border-[#1d1d22] px-5 py-3.5">
                <h3 className="text-sm font-medium text-white">
                  Excluded Addresses (Burn, LP Pools &amp; Contract Infrastructure)
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#1d1d22] text-[11px] uppercase tracking-wider text-[#71717a]">
                    <tr>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">Address</th>
                      <th className="px-4 py-3 text-right">Balance</th>
                      <th className="px-4 py-3 text-right">Supply %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#18181c]">
                    {holders.excludedHolders.slice(0, 15).map((h) => (
                      <tr key={h.address} className="hover:bg-[#111114]">
                        <td className="px-4 py-3">
                          <span className="rounded border border-[#2a2a30] px-2 py-0.5 font-mono text-[10px] uppercase text-[#d4d4d8]">
                            {h.category}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono">
                          <a
                            href={h.explorerUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#d4d4d8] hover:text-white hover:underline"
                          >
                            {shortAddress(h.address, 8, 6)}
                          </a>
                          {h.label && <span className="ml-2 text-[#71717a]">{h.label}</span>}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[#a1a1aa] tabular">
                          {fmtNumber(h.balanceFormatted)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-white tabular">
                          {h.percentage.toFixed(2)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <p className="text-xs text-[#71717a]">
            Historical holder changes: {holders.historicalChangesNote}
          </p>
        </div>
      )}

      {/* TAB 3: LIQUIDITY */}
      {tab === "liquidity" && (
        <div className="mt-6 space-y-6">
          <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-5 text-xs text-[#a1a1aa]">
            <strong className="text-white">Liquidity source:</strong> {liquidity.lpHistoryNote}{liquidity.lpStatus ? ` ${liquidity.lpStatus.note}` : ""}
          </div>

          {liquidity.pools.length > 0 ? (
            <div className="overflow-x-auto rounded-xl border border-[#1f1f24] bg-[#0a0a0c]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#1d1d22] text-[11px] uppercase tracking-wider text-[#71717a]">
                  <tr>
                    <th className="px-4 py-3">DEX / Pair</th>
                    <th className="px-4 py-3">Pool Address</th>
                    <th className="px-4 py-3 text-right">Liquidity (USD)</th>
                    <th className="px-4 py-3 text-right">Reserves</th>
                    <th className="px-4 py-3 text-right">24h Volume</th>
                    <th className="px-4 py-3 text-right">24h Buys / Sells</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#18181c]">
                  {liquidity.pools.map((p) => (
                    <tr key={p.pairAddress} className="hover:bg-[#111114]">
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-white">
                          {p.baseSymbol} / {p.quoteSymbol}
                        </div>
                        <div className="font-mono text-[11px] text-[#71717a]">
                          {p.dexId} {p.labels.join(" ")}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono">
                        <a
                          href={p.explorerUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#d4d4d8] hover:text-white hover:underline"
                        >
                          {shortAddress(p.pairAddress)}
                        </a>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-white tabular">
                        {fmtUsd(p.liquidityUsd)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-[#a1a1aa] tabular">
                        {p.baseReserve !== null && p.quoteReserve !== null
                          ? `${fmtNumber(p.baseReserve, 1)} ${p.baseSymbol} / ${fmtNumber(p.quoteReserve, 2)} ${p.quoteSymbol}`
                          : "Unavailable"}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-[#d4d4d8] tabular">
                        {fmtUsd(p.volume24hUsd)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-[#a1a1aa] tabular">
                        {p.txns24hBuys !== null && p.txns24hSells !== null
                          ? `${p.txns24hBuys} / ${p.txns24hSells}`
                          : "Unavailable"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-8 text-center text-sm text-[#8a8a94]">
              Liquidity: Unavailable — no indexed DEX pools found for this token on {report.chainName}.
            </div>
          )}
        </div>
      )}

      {/* TAB 4: ACTIVITY */}
      {tab === "activity" && (
        <div className="mt-6 space-y-6">
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-4">
              <div className="text-[11px] uppercase tracking-wider text-[#71717a]">
                Recent Transfers
              </div>
              <div className="mt-1 font-mono text-xl font-semibold text-white tabular">
                {activity.recentTransfers.length}
              </div>
            </div>
            <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-4">
              <div className="text-[11px] uppercase tracking-wider text-[#71717a]">
                Active Wallets
              </div>
              <div className="mt-1 font-mono text-xl font-semibold text-white tabular">
                {activity.activeWalletsCount}
              </div>
            </div>
            <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-4">
              <div className="text-[11px] uppercase tracking-wider text-[#71717a]">
                24h DEX Volume
              </div>
              <div className="mt-1 font-mono text-xl font-semibold text-white tabular">
                {activity.volume24hUsd !== null ? fmtUsd(activity.volume24hUsd) : "Unavailable"}
              </div>
            </div>
            <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-4">
              <div className="text-[11px] uppercase tracking-wider text-[#71717a]">
                Large Movements
              </div>
              <div className="mt-1 font-mono text-xl font-semibold text-white tabular">
                {activity.largeTransferCount}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-6">
            <h2 className="mb-2 text-sm font-medium text-white">Onchain Transfer Activity</h2>
            <p className="mb-4 text-xs text-[#8a8a94]">{activity.note}</p>
            <ActivityChart buckets={activity.buckets} />
          </div>

          <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#1d1d22] px-5 py-3.5">
              <h3 className="text-sm font-medium text-white">Recent Transfers</h3>
              <span className="font-mono text-xs text-[#71717a]">
                Page {txPage} of {totalTxPages}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#1d1d22] text-[11px] uppercase tracking-wider text-[#71717a]">
                  <tr>
                    <th className="px-4 py-3">Signature / Slot</th>
                    <th className="px-4 py-3">From</th>
                    <th className="px-4 py-3">To</th>
                    <th className="px-4 py-3 text-right">Amount ({overview.symbol})</th>
                    <th className="px-4 py-3 text-right">Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#18181c]">
                  {pagedTransfers.length ? (
                    pagedTransfers.map((t, i) => (
                      <tr key={`${t.txHash}-${i}`} className="hover:bg-[#111114]">
                        <td className="px-4 py-3 font-mono">
                          <a
                            href={t.explorerUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-white hover:underline"
                          >
                            {shortAddress(t.txHash, 6, 4)}
                          </a>
                          <div className="text-[11px] text-[#71717a]">
                            <span>Slot #{t.blockNumber.toLocaleString()}</span>
                            {t.kind && (
                              <span className="ml-2 uppercase text-[#a1a1aa]">{t.kind}</span>
                            )}
                            {t.isLarge && (
                              <span className="ml-2 rounded border border-white/40 px-1.5 py-0.2 text-[10px] text-white">
                                LARGE
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-[#a1a1aa]">
                          {shortAddress(t.from)}
                        </td>
                        <td className="px-4 py-3 font-mono text-[#a1a1aa]">
                          {shortAddress(t.to)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-white tabular">
                          {fmtNumber(t.amountFormatted)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[#a1a1aa] tabular">
                          {fmtUsd(t.usdValue)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-[#8a8a94]">
                        No recent parsed token movements observed from Solana RPC.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {totalTxPages > 1 && (
              <div className="flex items-center justify-end gap-2 border-t border-[#1d1d22] px-4 py-3">
                <button
                  type="button"
                  disabled={txPage <= 1}
                  onClick={() => setTxPage((p) => Math.max(1, p - 1))}
                  className="rounded border border-[#2a2a30] px-3 py-1 text-xs text-white disabled:opacity-40 cursor-pointer"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={txPage >= totalTxPages}
                  onClick={() => setTxPage((p) => Math.min(totalTxPages, p + 1))}
                  className="rounded border border-[#2a2a30] px-3 py-1 text-xs text-white disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
