"use client";

import { useState } from "react";
import bs58 from "bs58";
import { LogOut, Mail, Wallet } from "lucide-react";
import { shortAddress } from "@/lib/format";
import type { UserSession } from "@/lib/types";

interface SolanaProvider {
  isPhantom?: boolean;
  publicKey?: { toBase58(): string };
  connect(): Promise<{ publicKey: { toBase58(): string } }>;
  disconnect?(): Promise<void>;
  signMessage(msg: Uint8Array, encoding?: string): Promise<{ signature: Uint8Array } | Uint8Array>;
}

function getSolanaProvider(): SolanaProvider | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { phantom?: { solana?: SolanaProvider }; solana?: SolanaProvider };
  return w.phantom?.solana || w.solana || null;
}

export function AuthPanel({
  session,
  onChange,
}: {
  session: UserSession | null;
  onChange: () => void;
}) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function handleSolanaSignIn() {
    setBusy(true);
    setErr(null);
    try {
      const provider = getSolanaProvider();
      if (!provider) {
        throw new Error("No Solana wallet detected (install Phantom or Solflare) or sign in with email.");
      }
      const res = await provider.connect();
      const addr = res.publicKey.toBase58();

      const nonceRes = await fetch(`/api/auth/nonce?address=${encodeURIComponent(addr)}`);
      const { nonce, error } = await nonceRes.json();
      if (!nonceRes.ok || !nonce) throw new Error(error || "Could not issue nonce.");

      const message = `zero — Sign in to manage your Solana watchlist and alerts.\n\nWallet: ${addr}\nNonce: ${nonce}\nIssued: ${new Date().toISOString()}`;
      const signed = await provider.signMessage(new TextEncoder().encode(message), "utf8");
      const sigBytes = signed instanceof Uint8Array ? signed : signed.signature;
      const signature = bs58.encode(sigBytes);

      const verifyRes = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ method: "solana", address: addr, message, signature, nonce }),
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
      if (!res.ok) throw new Error(data.error || "Email sign-in failed.");
      setEmail("");
      onChange();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Email sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    setBusy(true);
    await fetch("/api/auth/session", { method: "DELETE" });
    onChange();
    setBusy(false);
  }

  if (session) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#222226] bg-[#0b0b0d] px-4 py-3">
        <div className="text-sm text-[#e4e4e7]">
          Signed in as{" "}
          <span className="font-mono text-white">
            {session.walletAddress ? shortAddress(session.walletAddress) : session.email}
          </span>
          <span className="ml-2 rounded border border-[#27272a] px-2 py-0.5 text-[11px] text-[#a1a1aa]">
            {session.authMethod === "solana" ? "Solana Wallet" : "Email"}
          </span>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#27272a] px-3 py-1.5 text-xs text-[#d4d4d8] hover:border-[#52525b] hover:text-white cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[#222226] bg-[#0b0b0d] p-5 space-y-4">
      <div>
        <h3 className="text-sm font-medium text-white">Sign in to save watchlists &amp; alerts</h3>
        <p className="mt-1 text-xs text-[#a1a1aa]">
          Scanning tokens never requires an account. Sign in with Phantom/Solflare or email to persist your watchlist and connect Telegram alerts.
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          onClick={handleSolanaSignIn}
          disabled={busy}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-xs font-medium text-black hover:bg-[#e4e4e7] disabled:opacity-50 cursor-pointer"
        >
          <Wallet className="h-4 w-4" />
          <span>Sign in with Solana Wallet</span>
        </button>

        <form onSubmit={handleEmail} className="flex flex-1 gap-2">
          <div className="relative flex-1">
            <Mail className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#71717a]" />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Or continue with email..."
              className="w-full rounded-lg border border-[#27272a] bg-[#050506] py-2 pl-9 pr-3 text-xs text-white placeholder:text-[#5c5c66] focus:border-[#71717a] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg border border-[#27272a] px-4 py-2 text-xs font-medium text-white hover:border-[#52525b] disabled:opacity-50 cursor-pointer"
          >
            Continue
          </button>
        </form>
      </div>

      {err && <p className="text-xs text-[#fca5a5]">{err}</p>}
    </div>
  );
}
