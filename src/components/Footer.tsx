import Link from "next/link";

export function Footer() {
  return (
    <footer className="border-t border-[#1c1c20] bg-[#050506]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 py-10">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <img src="/brand/zero-mark.svg" alt="zero" className="h-7 w-7 rounded-md border border-[#27272a]" />
            <div>
              <div className="text-sm font-semibold tracking-[0.06em] text-white">zero</div>
              <div className="text-xs text-[#71717a]">zero — Know what you’re holding.</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#a1a1aa]">
            <Link href="/scanner" className="hover:text-white transition-colors">Token Scanner</Link>
            <Link href="/watchlist" className="hover:text-white transition-colors">Watchlist</Link>
            <Link href="/alerts" className="hover:text-white transition-colors">Telegram Alerts</Link>
            <Link href="/about" className="hover:text-white transition-colors">Methodology</Link>
            <a
              href="https://solscan.io"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-white transition-colors"
            >
              Solscan
            </a>
          </div>
        </div>

        <div className="mt-6 border-t border-[#141418] pt-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-[11px] text-[#71717a]">
          <p>
            Evidence-backed SPL &amp; Token-2022 intelligence for Solana. No wallet required to scan. No native token.
          </p>
          <p>Informational only. Never financial advice or a guarantee of token safety.</p>
        </div>
      </div>
    </footer>
  );
}
