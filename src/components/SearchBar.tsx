"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Search } from "lucide-react";
import { useChain } from "./Providers";

const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function SearchBar({
  defaultValue = "",
  compact = false,
}: {
  defaultValue?: string;
  compact?: boolean;
}) {
  const router = useRouter();
  const { chain } = useChain();
  const [value, setValue] = useState(defaultValue);
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = value.trim();
    if (!cleaned) {
      setError("Paste a Solana SPL or Token-2022 mint address.");
      return;
    }
    if (!BASE58_RE.test(cleaned)) {
      setError("That does not look like a valid Solana base58 mint address.");
      return;
    }
    setError(null);
    router.push(`/token/${cleaned}?chain=${chain}`);
  }

  return (
    <form onSubmit={handleSubmit} className="w-full">
      <div
        className={`flex flex-col gap-2 sm:flex-row sm:items-center rounded-xl border border-[#2a2a30] bg-[#0c0c0e] p-1.5 transition-colors focus-within:border-[#71717a] ${
          compact ? "" : "shadow-[0_0_0_1px_rgba(255,255,255,0.03)]"
        }`}
      >
        <div className="flex flex-1 items-center gap-3 px-3">
          <Search className="h-4 w-4 shrink-0 text-[#71717a]" />
          <input
            type="text"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (error) setError(null);
            }}
            placeholder="Paste Solana SPL or Token-2022 mint address..."
            spellCheck={false}
            autoComplete="off"
            aria-label="Solana SPL token mint address"
            className={`w-full bg-transparent font-mono text-white placeholder:text-[#5c5c66] focus:outline-none ${
              compact ? "py-2 text-xs sm:text-sm" : "py-3 text-sm sm:text-[15px]"
            }`}
          />
        </div>
        <button
          type="submit"
          className={`inline-flex items-center justify-center gap-2 rounded-lg bg-white font-medium text-black transition-colors hover:bg-[#e4e4e7] cursor-pointer ${
            compact ? "px-4 py-2 text-xs sm:text-sm" : "px-6 py-3 text-sm"
          }`}
        >
          <span>Analyze Token</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
      {error && (
        <p className="mt-2 text-xs text-[#d4d4d8]" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
