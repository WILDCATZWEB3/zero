"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, Check, Copy, ExternalLink, Link2, RefreshCw, Unlink } from "lucide-react";
import { AuthPanel } from "@/components/AuthPanel";
import { fmtRelativeTime } from "@/lib/format";
import type { AlertEvent, TelegramLinkState, UserSession } from "@/lib/types";

export default function AlertsPage() {
  const [session, setSession] = useState<UserSession | null>(null);
  const [alerts, setAlerts] = useState<AlertEvent[]>([]);
  const [tg, setTg] = useState<TelegramLinkState | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [sRes, aRes] = await Promise.all([
      fetch("/api/auth/session"),
      fetch("/api/alerts"),
    ]);
    const sData = await sRes.json();
    const aData = await aRes.json();
    setSession(sData.session || null);
    setAlerts(aData.alerts || []);
    setTg(aData.telegram || null);
  }, []);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  async function generateLink() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/telegram/link", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not generate link.");
      setTg(data.telegram);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed to generate token.");
    } finally {
      setBusy(false);
    }
  }

  async function disconnectTg() {
    setBusy(true);
    await fetch("/api/telegram/link", { method: "DELETE" });
    await load();
    setBusy(false);
  }

  async function scanNow() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/monitor/run", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Monitor check failed.");
      setMsg(
        `Scanned ${data.checkedTokens} watched token(s). Found ${data.newAlerts} new verified alert(s).`
      );
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Monitor check failed.");
    } finally {
      setBusy(false);
    }
  }

  function copyPayload(text: string) {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 animate-fade-up">
      <div className="border-b border-[#1d1d22] pb-6">
        <p className="font-mono text-xs uppercase tracking-widest text-[#71717a]">
          Real-Time Notifications
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">
          Holder &amp; Security Alerts
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[#8a8a94]">
          Link Telegram with a one-time deep-link token to receive deduplicated, verified onchain alerts for mint and freeze authority changes, metadata authority changes, large holder moves, liquidity drops, and unusual activity.
        </p>
      </div>

      <div className="mt-6 space-y-6">
        <AuthPanel session={session} onChange={load} />

        {/* Telegram Linking Card */}
        <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Bell className="h-4 w-4 text-white" />
              <h2 className="text-base font-medium text-white">Telegram Bot Delivery</h2>
            </div>
            <span className="rounded border border-[#2a2a30] px-2.5 py-0.5 font-mono text-[11px] uppercase text-[#d4d4d8]">
              {tg?.linked
                ? `Linked (@${tg.username || tg.chatId})`
                : tg?.botConfigured
                  ? "Bot Ready · Not Linked"
                  : "Bot Token Not Configured Yet"}
            </span>
          </div>

          {!tg?.botConfigured && (
            <p className="mt-3 text-xs leading-relaxed text-[#8a8a94]">
              Telegram delivery is wired and ready behind <code className="text-white">ZERO_TELEGRAM_BOT_TOKEN</code> and <code className="text-white">ZERO_TELEGRAM_BOT_USERNAME</code>. Once a dedicated BotFather token is added in Render environment variables, zero registers <code className="text-white">/api/telegram/webhook</code> on startup, and one-click linking activates automatically.
            </p>
          )}

          {session && (
            <div className="mt-5">
              {tg?.linked ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#242429] bg-[#08080a] p-4 text-xs">
                  <div>
                    <div className="text-white font-medium">Telegram Connected</div>
                    <div className="mt-1 font-mono text-[#8a8a94]">
                      Chat ID: {tg.chatId} {tg.username ? `(@${tg.username})` : ""}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={disconnectTg}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#2a2a30] px-3 py-1.5 text-xs text-[#d4d4d8] hover:text-white cursor-pointer"
                  >
                    <Unlink className="h-3.5 w-3.5" /> Disconnect
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={generateLink}
                    disabled={busy}
                    className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-medium text-black hover:bg-[#e4e4e7] disabled:opacity-50 cursor-pointer"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    Generate One-Time Telegram Link Token
                  </button>

                  {tg?.pendingToken && (
                    <div className="rounded-lg border border-[#27272c] bg-[#08080a] p-4 text-xs">
                      <div className="text-[#a1a1aa]">
                        Send this one-time command to the zero Telegram bot (or open the deep link):
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <code className="rounded border border-[#242429] bg-[#0f0f13] px-3 py-1.5 text-white">
                          /start {tg.pendingToken}
                        </code>
                        <button
                          type="button"
                          onClick={() => copyPayload(`/start ${tg.pendingToken}`)}
                          className="inline-flex items-center gap-1 rounded border border-[#2a2a30] px-2.5 py-1.5 text-[#d4d4d8] hover:text-white cursor-pointer"
                        >
                          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          {copied ? "Copied" : "Copy"}
                        </button>
                        {tg.pendingDeepLink && (
                          <a
                            href={tg.pendingDeepLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded bg-white px-3 py-1.5 font-medium text-black hover:bg-[#e4e4e7]"
                          >
                            Open in Telegram <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Alert Feed */}
        {session && (
          <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1d1d22] px-5 py-3.5">
              <h2 className="text-sm font-medium text-white">
                Verified Event Feed ({alerts.length})
              </h2>
              <button
                type="button"
                onClick={scanNow}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#2a2a30] px-3 py-1.5 text-xs text-white hover:border-[#52525b] disabled:opacity-40 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
                Check Watchlist Now
              </button>
            </div>

            {msg && (
              <div className="border-b border-[#1d1d22] bg-[#111114] px-5 py-2.5 text-xs text-[#d4d4d8]">
                {msg}
              </div>
            )}

            {alerts.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#8a8a94]">
                No verified alerts triggered yet. Add tokens on the Watchlist page and run a monitor check.
              </div>
            ) : (
              <div className="divide-y divide-[#18181c]">
                {alerts.map((a) => (
                  <div key={a.id} className="p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="rounded border border-white/30 bg-white/10 px-2 py-0.5 font-mono text-[10px] uppercase text-white">
                          {a.severity}
                        </span>
                        <span className="font-mono text-xs text-white">${a.tokenSymbol}</span>
                        <span className="text-sm font-medium text-white">{a.title}</span>
                      </div>
                      <span className="font-mono text-[11px] text-[#71717a]">
                        {fmtRelativeTime(a.createdAt)} · {a.deliveredTelegram ? "Telegram sent" : "In-app"}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-[#a1a1aa]">{a.detail}</p>
                    <div className="mt-2.5">
                      <a
                        href={a.explorerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[11px] text-[#d4d4d8] hover:text-white underline"
                      >
                        Verify on Solana Explorer <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
