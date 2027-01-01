import Link from "next/link";

export function Footer() {
  return (
    <footer className="mt-20 border-t border-[#1d1d22] bg-[#050506]">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <img
              src="/brand/proof-mark.svg"
              alt="PROOF"
              width={28}
              height={28}
              className="h-7 w-7 rounded-md border border-[#242429]"
            />
            <div>
              <div className="text-sm font-medium text-white">
                PROOF — Know what you’re holding.
              </div>
              <div className="text-xs text-[#71717a]">
                Onchain token intelligence for Robinhood Chain (Chain ID 4663 &amp; Testnet 46630).
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs text-[#8a8a94]">
            <Link href="/scanner" className="hover:text-white transition-colors">
              Scanner
            </Link>
            <Link href="/watchlist" className="hover:text-white transition-colors">
              Watchlist
            </Link>
            <Link href="/alerts" className="hover:text-white transition-colors">
              Alerts
            </Link>
            <Link href="/about" className="hover:text-white transition-colors">
              Methodology
            </Link>
            <a
              href="https://robinhoodchain.blockscout.com"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-white transition-colors"
            >
              Explorer
            </a>
            <a
              href="https://x.com/futurelaunchxyz"
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono text-[#d4d4d8] hover:text-white transition-colors"
            >
              @futurelaunchxyz
            </a>
          </div>
        </div>

        <div className="mt-6 border-t border-[#16161a] pt-5 text-xs text-[#5c5c66]">
          PROOF reports verifiable onchain state, contract mechanisms, and indexed market data. It does not offer investment advice, nor does it guarantee that any token is safe or fraudulent.
        </div>
      </div>
    </footer>
  );
}
