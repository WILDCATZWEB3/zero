"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bell, Plus, RefreshCw, Trash2 } from "lucide-react";
import { AuthPanel } from "@/components/AuthPanel";
import { useChain } from "@/components/Providers";
import { fmtUsd, shortAddress } from "@/lib/format";
import type { UserSession, WatchlistItem } from "@/lib/types";

export default function WatchlistPage() {
  const { chain } = useChain();
  const [session, setSession] = useState<UserSession | null>(null);
  const [storage, setStorage] = useState<string>("local_ephemeral");
  const [items, setItems] = useState<WatchlistItem[]>([]);
  const [address, setAddress] = useState("");
  const [threshold, setThreshold] = useState("1");
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [sRes, wRes] = await Promise.all([
      fetch("/api/auth/session"),
      fetch("/api/watchlist"),
    ]);
    const sData = await sRes.json();
    const wData = await wRes.json();
    setSession(sData.session || null);
    setStorage(sData.storage || "local_ephemeral");
    setItems(wData.items || []);
  }, []);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  async function addToken(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/watchlist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          address: address.trim(),
          chain,
          largeTransferPct: Number(threshold || 1),
          alertOwnership: true,
          alertPermissions: true,
          alertLiquidity: true,
          alertActivity: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not add token.");
      setAddress("");
      setStatusMsg(`Now monitoring ${data.item.symbol} on Robinhood Chain (${data.item.chain}).`);
      await load();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Failed to add token.");
    } finally {
      setBusy(false);
    }
  }

  async function removeItem(id: string) {
    await fetch(`/api/watchlist?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await load();
  }

  async function runMonitorNow() {
    setScanning(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/monitor/run", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Monitor run failed.");
      setStatusMsg(
        `Checked ${data.checkedTokens} token(s): ${data.newAlerts} new verified alert(s), ${data.telegramDelivered} sent to Telegram.`
      );
      await load();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Monitor scan failed.");
    } finally {
      setScanning(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 animate-fade-up">
      <div className="flex flex-col justify-between gap-4 border-b border-[#1d1d22] pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-[#71717a]">
            Monitoring
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">
            Token Watchlist
          </h1>
          <p className="mt-2 text-sm text-[#8a8a94]">
            Track Robinhood Chain tokens for ownership changes, role grants, pauses, upgrades, large holder transfers, and liquidity drops.
          </p>
        </div>
        <Link
          href="/alerts"
          className="inline-flex items-center gap-2 rounded-lg border border-[#2a2a30] px-4 py-2 text-xs font-medium text-white hover:border-[#52525b]"
        >
          <Bell className="h-3.5 w-3.5" /> Configure Telegram Alerts
        </Link>
      </div>

      <div className="mt-6 space-y-6">
        <AuthPanel session={session} onChange={load} />

        {storage === "local_ephemeral" && (
          <div className="rounded-lg border border-[#242429] bg-[#0a0a0c] px-4 py-3 text-xs text-[#8a8a94]">
            <strong className="text-[#d4d4d8]">Storage notice:</strong> Running on local ephemeral storage because <code className="text-white">DATABASE_URL</code> is not configured yet. Connect Supabase or PostgreSQL via <code className="text-white">DATABASE_URL</code> for permanent persistence across deploys.
          </div>
        )}

        {session && (
          <>
            <form
              onSubmit={addToken}
              className="grid gap-3 rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-5 sm:grid-cols-[1fr_140px_auto]"
            >
              <input
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder={`Robinhood Chain (${chain}) ERC-20 address (0x...)`}
                className="rounded-lg border border-[#2a2a30] bg-[#0c0c0e] px-3.5 py-2.5 font-mono text-xs text-white placeholder:text-[#5c5c66] focus:border-[#71717a] focus:outline-none"
              />
              <div className="flex items-center gap-2 rounded-lg border border-[#2a2a30] bg-[#0c0c0e] px-3">
                <span className="text-[11px] text-[#71717a]">Move ≥</span>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  max="50"
                  value={threshold}
                  onChange={(e) => setThreshold(e.target.value)}
                  className="w-12 bg-transparent font-mono text-xs text-white focus:outline-none"
                />
                <span className="font-mono text-[11px] text-[#71717a]">%</span>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-white px-4 py-2.5 text-xs font-medium text-black hover:bg-[#e4e4e7] disabled:opacity-50 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                {busy ? "Verifying…" : "Add Token"}
              </button>
            </form>

            {statusMsg && (
              <div className="rounded-lg border border-[#27272c] bg-[#111114] px-4 py-2.5 text-xs text-[#d4d4d8]">
                {statusMsg}
              </div>
            )}

            <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1d1d22] px-5 py-3.5">
                <h2 className="text-sm font-medium text-white">
                  Watched Tokens ({items.length})
                </h2>
                <button
                  type="button"
                  onClick={runMonitorNow}
                  disabled={scanning || items.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#2a2a30] px-3 py-1.5 text-xs text-white hover:border-[#52525b] disabled:opacity-40 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${scanning ? "animate-spin" : ""}`} />
                  {scanning ? "Scanning Onchain…" : "Run Monitor Check"}
                </button>
              </div>

              {items.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#8a8a94]">
                  No tokens in your watchlist yet. Paste a Robinhood Chain ERC-20 address above or click “Watch Token” on any report.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#1d1d22] text-[11px] uppercase tracking-wider text-[#71717a]">
                      <tr>
                        <th className="px-4 py-3">Token</th>
                        <th className="px-4 py-3">Network</th>
                        <th className="px-4 py-3 text-right">Large Move Threshold</th>
                        <th className="px-4 py-3 text-right">Last Liquidity</th>
                        <th className="px-4 py-3 text-right">Last Block</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#18181c]">
                      {items.map((w) => (
                        <tr key={w.id} className="hover:bg-[#111114]">
                          <td className="px-4 py-3.5">
                            <Link
                              href={`/token/${w.address}?chain=${w.chain}`}
                              className="font-medium text-white hover:underline"
                            >
                              {w.symbol}
                            </Link>
                            <div className="font-mono text-[11px] text-[#71717a]">
                              {shortAddress(w.address)}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-[#a1a1aa] uppercase">
                            {w.chain}
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono text-white tabular">
                            ≥ {w.largeTransferPct}% supply
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono text-[#d4d4d8] tabular">
                            {fmtUsd(w.lastLiquidityUsd)}
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono text-[#8a8a94] tabular">
                            {w.lastCheckedBlock ? `#${w.lastCheckedBlock.toLocaleString()}` : "Pending"}
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <button
                              type="button"
                              onClick={() => removeItem(w.id)}
                              className="inline-flex items-center gap-1 rounded border border-[#2a2a30] px-2.5 py-1 text-[11px] text-[#a1a1aa] hover:border-white hover:text-white cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" /> Remove
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
