import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

export const metadata = {
  title: "About PROOF",
  description: "Methodology, data sources, and severity framework for PROOF on Robinhood Chain.",
};

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 animate-fade-up">
      <p className="font-mono text-xs uppercase tracking-widest text-[#71717a]">
        Methodology &amp; Transparency
      </p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
        Evidence over hype.
      </h1>
      <p className="mt-4 text-base leading-relaxed text-[#a1a1aa]">
        PROOF is an onchain token intelligence and contract inspection platform built specifically for Robinhood Chain. We do not issue arbitrary single-number “safety scores,” we do not promote tokens, and we never claim a contract is guaranteed safe or guaranteed to be a scam.
      </p>

      <div className="mt-10 space-y-8">
        <section className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-6">
          <h2 className="text-base font-medium text-white">Severity Framework</h2>
          <p className="mt-2 text-sm text-[#8a8a94]">
            Every finding is categorized by concrete onchain mechanism and linked directly to explorer evidence:
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {[
              ["Critical", "Active transfer pauses, destructive opcodes (selfdestruct), or live high-impact state changes."],
              ["High", "EOA privileged owner, upgradeable proxy with active admin, minting control, or wallet blacklisting/freezing."],
              ["Medium", "Transfer fees/taxes, configurable tx or wallet limits, pause capability, or unverified source code."],
              ["Low / Informational", "Smart-contract ownership (multisig/timelock), renounced Ownable owner, or AccessControl presence."],
            ].map(([lvl, desc]) => (
              <div key={lvl} className="rounded-lg border border-[#1d1d22] bg-[#08080a] p-4">
                <div className="font-mono text-xs font-medium text-white">{lvl}</div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#8a8a94]">{desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-6">
          <h2 className="text-base font-medium text-white">Data Sources &amp; Verification</h2>
          <ul className="mt-3 space-y-2.5 text-sm text-[#a1a1aa]">
            <li>
              <strong className="text-white">Robinhood Chain RPC (Mainnet 4663 / Testnet 46630):</strong> Direct onchain reads for ERC-20 metadata, balances, EIP-1967/1822/1167 proxy slots, bytecode selector scanning, and Transfer / governance event logs.
            </li>
            <li>
              <strong className="text-white">Sourcify v2 &amp; Blockscout:</strong> Verified contract source code, ABI inspection, proxy implementation resolution, and Testnet indexed holder tables.
            </li>
            <li>
              <strong className="text-white">DexScreener:</strong> Live Robinhood Chain DEX pools, USD liquidity, base/quote reserves, 24h volume, and pricing. When no pool exists, fields display “Unavailable” rather than estimates.
            </li>
          </ul>
        </section>

        <section className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-6">
          <h2 className="text-base font-medium text-white">What PROOF Cannot Verify</h2>
          <p className="mt-2 text-sm leading-relaxed text-[#8a8a94]">
            Onchain data cannot prove offchain team identity, legal backing of tokenized real-world assets, or future actions taken by privileged multisig signers. Whenever a contract is unverified or an upstream indexer is unavailable, PROOF explicitly separates what was confirmed from what could not be verified.
          </p>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#1d1d22] pt-6">
          <div className="text-sm font-medium text-white">
            PROOF — Know what you’re holding.
          </div>
          <div className="flex items-center gap-3">
            <a
              href="https://x.com/futurelaunchxyz"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2a2a30] px-3.5 py-2 text-xs font-mono text-[#d4d4d8] hover:text-white"
            >
              @futurelaunchxyz <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
            <Link
              href="/scanner"
              className="rounded-lg bg-white px-4 py-2 text-xs font-medium text-black hover:bg-[#e4e4e7]"
            >
              Launch Scanner
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
