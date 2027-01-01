"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import { useChain } from "./Providers";

const NAV_LINKS = [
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
    <header className="sticky top-0 z-40 border-b border-[#1f1f24] bg-[#050506]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2.5 group">
            <img
              src="/brand/proof-mark.svg"
              alt="PROOF"
              width={32}
              height={32}
              className="h-8 w-8 rounded-lg border border-[#27272c] transition-transform duration-200 group-hover:scale-[1.03]"
            />
            <span className="text-[15px] font-semibold tracking-[0.26em] text-white">
              PROOF
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-1">
            {NAV_LINKS.map((item) => {
              const active = pathname === item.href || pathname.startsWith(item.href + "/");
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-md px-3 py-1.5 text-sm transition-colors ${
                    active
                      ? "bg-[#16161a] text-white"
                      : "text-[#8a8a94] hover:text-white"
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
            className="inline-flex items-center rounded-lg border border-[#242429] bg-[#0c0c0e] p-0.5 text-xs"
            role="group"
            aria-label="Robinhood Chain Network"
          >
            <button
              type="button"
              onClick={() => setChain("mainnet")}
              className={`rounded-md px-2.5 py-1 font-mono transition-colors ${
                chain === "mainnet"
                  ? "bg-white text-black font-medium"
                  : "text-[#8a8a94] hover:text-white"
              }`}
            >
              Mainnet · 4663
            </button>
            <button
              type="button"
              onClick={() => setChain("testnet")}
              className={`rounded-md px-2.5 py-1 font-mono transition-colors ${
                chain === "testnet"
                  ? "bg-white text-black font-medium"
                  : "text-[#8a8a94] hover:text-white"
              }`}
            >
              Testnet · 46630
            </button>
          </div>

          <a
            href="https://x.com/futurelaunchxyz"
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg border border-[#242429] px-3 py-1.5 text-xs font-mono text-[#a1a1aa] transition-colors hover:border-[#3f3f46] hover:text-white"
          >
            @futurelaunchxyz
          </a>
        </div>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center justify-center rounded-md border border-[#242429] p-2 text-[#d4d4d8] md:hidden"
          aria-label="Toggle navigation"
        >
          {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </div>

      {open && (
        <div className="border-t border-[#1f1f24] bg-[#08080a] px-4 py-4 md:hidden">
          <div className="flex flex-col gap-1">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="rounded-md px-3 py-2 text-sm text-[#d4d4d8] hover:bg-[#141418] hover:text-white"
              >
                {item.label}
              </Link>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#1f1f24] pt-4">
            <button
              type="button"
              onClick={() => setChain("mainnet")}
              className={`rounded-md border px-2.5 py-1 text-xs font-mono ${
                chain === "mainnet"
                  ? "border-white bg-white text-black"
                  : "border-[#242429] text-[#8a8a94]"
              }`}
            >
              Mainnet · 4663
            </button>
            <button
              type="button"
              onClick={() => setChain("testnet")}
              className={`rounded-md border px-2.5 py-1 text-xs font-mono ${
                chain === "testnet"
                  ? "border-white bg-white text-black"
                  : "border-[#242429] text-[#8a8a94]"
              }`}
            >
              Testnet · 46630
            </button>
            <a
              href="https://x.com/futurelaunchxyz"
              target="_blank"
              rel="noopener noreferrer"
              className="ml-auto text-xs font-mono text-[#a1a1aa]"
            >
              @futurelaunchxyz
            </a>
          </div>
        </div>
      )}
    </header>
  );
}
