"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { useState } from "react";
import { useChain } from "./Providers";

const NAV_ITEMS = [
  { href: "/scanner", label: "Scanner" },
  { href: "/watchlist", label: "Watchlist" },
  { href: "/alerts", label: "Alerts" },
  { href: "/about", label: "About" },
];

export function Header() {
  const pathname = usePathname();
  const { chain, setChain } = useChain();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-[#1c1c20] bg-[#050506]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-7">
          <Link href="/" className="flex items-center gap-2.5 group">
            <img
              src="/brand/zero-mark.svg"
              alt="zero"
              className="h-8 w-8 rounded-lg border border-[#27272a] transition-transform duration-200 group-hover:scale-[1.03]"
            />
            <span className="text-[17px] font-semibold tracking-[0.06em] text-white">zero</span>
          </Link>

          <nav className="hidden md:flex items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href || pathname.startsWith(item.href + "/");
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-md px-3 py-1.5 text-sm transition-colors ${
                    active
                      ? "bg-[#18181b] text-white font-medium"
                      : "text-[#a1a1aa] hover:text-white hover:bg-[#111114]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="hidden md:flex items-center gap-3">
          <div
            className="inline-flex items-center rounded-lg border border-[#222226] bg-[#0b0b0d] p-0.5 text-xs"
            role="group"
            aria-label="Solana network selector"
          >
            <button
              type="button"
              onClick={() => setChain("solana")}
              className={`rounded-md px-2.5 py-1 transition-colors cursor-pointer ${
                chain === "solana"
                  ? "bg-white text-black font-medium"
                  : "text-[#a1a1aa] hover:text-white"
              }`}
            >
              Solana
            </button>
            <button
              type="button"
              onClick={() => setChain("solana-devnet")}
              className={`rounded-md px-2.5 py-1 transition-colors cursor-pointer ${
                chain === "solana-devnet"
                  ? "bg-white text-black font-medium"
                  : "text-[#a1a1aa] hover:text-white"
              }`}
            >
              Devnet
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="md:hidden rounded-lg border border-[#222226] p-2 text-[#d4d4d8]"
          aria-label="Toggle navigation menu"
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {open && (
        <div className="md:hidden border-t border-[#1c1c20] bg-[#09090b] px-4 py-4 space-y-3">
          <div className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="rounded-md px-3 py-2 text-sm text-[#e4e4e7] hover:bg-[#18181b]"
              >
                {item.label}
              </Link>
            ))}
          </div>
          <div className="flex items-center gap-2 pt-2 border-t border-[#1c1c20]">
            <button
              type="button"
              onClick={() => {
                setChain("solana");
                setOpen(false);
              }}
              className={`flex-1 rounded-md px-3 py-1.5 text-xs ${
                chain === "solana" ? "bg-white text-black font-medium" : "border border-[#27272a] text-[#a1a1aa]"
              }`}
            >
              Solana Mainnet
            </button>
            <button
              type="button"
              onClick={() => {
                setChain("solana-devnet");
                setOpen(false);
              }}
              className={`flex-1 rounded-md px-3 py-1.5 text-xs ${
                chain === "solana-devnet" ? "bg-white text-black font-medium" : "border border-[#27272a] text-[#a1a1aa]"
              }`}
            >
              Solana Devnet
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
