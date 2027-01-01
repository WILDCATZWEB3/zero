"use client";

import { useState } from "react";
import { useAccount, useConnect, useDisconnect, useSignMessage } from "wagmi";
import { injected } from "wagmi/connectors";
import { LogOut, Mail, Wallet } from "lucide-react";
import { shortAddress } from "@/lib/format";
import type { UserSession } from "@/lib/types";

export function AuthPanel({
  session,
  onChange,
}: {
  session: UserSession | null;
  onChange: () => void;
}) {
  const { address, isConnected } = useAccount();
  const { connectAsync } = useConnect();
  const { disconnect } = useDisconnect();
  const { signMessageAsync } = useSignMessage();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function handleSiwe() {
    setBusy(true);
    setErr(null);
    try {
      let addr = address;
      if (!isConnected || !addr) {
        const res = await connectAsync({ connector: injected() });
        addr = res.accounts[0];
      }
      if (!addr) throw new Error("No wallet account available.");

      const nonceRes = await fetch(`/api/auth/nonce?address=${addr}`);
      const { nonce, error } = await nonceRes.json();
      if (!nonceRes.ok || !nonce) throw new Error(error || "Could not issue nonce.");

      const message = `PROOF — Sign in to manage your Robinhood Chain watchlist and alerts.\n\nWallet: ${addr}\nNonce: ${nonce}\nIssued: ${new Date().toISOString()}`;
      const signature = await signMessageAsync({ message });

      const verifyRes = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ method: "siwe", address: addr, message, signature, nonce }),
      });
      const data = await verifyRes.json();
      if (!verifyRes.ok) throw new Error(data.error || "Signature verification failed.");
      onChange();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Wallet sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleEmail(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ method: "email", email }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Sign-in failed.");
      setEmail("");
      onChange();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    await fetch("/api/auth/session", { method: "DELETE" });
    if (isConnected) disconnect();
    onChange();
  }

  if (session) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1f1f24] bg-[#0a0a0c] px-4 py-3 text-xs">
        <div className="flex items-center gap-2.5">
          <span className="h-2 w-2 rounded-full bg-white" />
          <span className="text-[#8a8a94]">Signed in as</span>
          <span className="font-mono text-white">
            {session.walletAddress ? shortAddress(session.walletAddress, 6, 4) : session.email}
          </span>
          <span className="rounded border border-[#27272c] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#a1a1aa]">
            {session.authMethod}
          </span>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#2a2a30] px-2.5 py-1 text-xs text-[#d4d4d8] hover:text-white cursor-pointer"
        >
          <LogOut className="h-3 w-3" /> Sign out
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-6">
      <h2 className="text-base font-medium text-white">
        Sign in to sync your Watchlist &amp; Telegram Alerts
      </h2>
      <p className="mt-1.5 text-xs text-[#8a8a94]">
        Analyzing tokens never requires sign-in or a wallet. Sign in with Ethereum (SIWE) or email only when you want to monitor tokens and link Telegram alerts.
      </p>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-[#1d1d22] bg-[#08080a] p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-white">
            <Wallet className="h-4 w-4" />
            <span>Sign in with Wallet (SIWE)</span>
          </div>
          <p className="mt-1.5 text-xs text-[#71717a]">
            Sign a gasless message using MetaMask or any injected EVM wallet.
          </p>
          <button
            type="button"
            onClick={handleSiwe}
            disabled={busy}
            className="mt-4 w-full rounded-lg bg-white px-4 py-2 text-xs font-medium text-black hover:bg-[#e4e4e7] disabled:opacity-50 cursor-pointer"
          >
            {busy ? "Waiting for signature…" : "Connect & Sign Message"}
          </button>
        </div>

        <form onSubmit={handleEmail} className="rounded-lg border border-[#1d1d22] bg-[#08080a] p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-white">
            <Mail className="h-4 w-4" />
            <span>Continue with Email</span>
          </div>
          <p className="mt-1.5 text-xs text-[#71717a]">
            Create a lightweight session for your watchlist and Telegram deep-link.
          </p>
          <div className="mt-3 flex gap-2">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@domain.com"
              className="flex-1 rounded-lg border border-[#2a2a30] bg-[#0c0c0e] px-3 py-2 text-xs text-white placeholder:text-[#5c5c66] focus:border-[#71717a] focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg border border-[#3a3a42] bg-[#16161a] px-4 py-2 text-xs font-medium text-white hover:bg-[#222228] disabled:opacity-50 cursor-pointer"
            >
              Sign in
            </button>
          </div>
        </form>
      </div>

      {err && <p className="mt-3 text-xs text-[#d4d4d8]">{err}</p>}
    </div>
  );
}
