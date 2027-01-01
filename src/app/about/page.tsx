import Link from "next/link";
import { ArrowRight, CheckCircle2, ShieldAlert } from "lucide-react";

export const metadata = {
  title: "About zero",
};

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 animate-fade-up">
      <div className="border-b border-[#1d1d22] pb-8">
        <p className="font-mono text-xs uppercase tracking-widest text-[#71717a]">Methodology</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
          Evidence over scores.
        </h1>
        <p className="mt-4 text-base leading-relaxed text-[#a1a1aa]">
          zero is an onchain token intelligence and safety platform for Solana. Paste any SPL or Token-2022 mint address to inspect authorities, metadata mutability, extensions, holder concentration, liquidity pools, and recent transfers without connecting a wallet or spending SOL.
        </p>
      </div>

      <div className="mt-10 space-y-8 text-sm leading-relaxed text-[#a1a1aa]">
        <section className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-6">
          <h2 className="text-base font-medium text-white">No arbitrary single score</h2>
          <p className="mt-2">
            Single 0–100 safety numbers hide critical context. A stablecoin with an active freeze authority and Token-2022 permanent delegate has a completely different risk profile from a newly launched meme token with an active mint authority. zero groups every confirmed check by severity (Critical, High, Medium, Low, Informational) with exact onchain reasons and direct Solscan links.
          </p>
        </section>

        <section className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-6">
          <h2 className="text-base font-medium text-white">What zero checks on Solana</h2>
          <ul className="mt-3 space-y-2.5">
            {[
              "Mint account verification: validates base58 32-byte public keys and confirms SPL Token or Token-2022 mint ownership.",
              "Mint & freeze authorities: checks directly onchain whether new supply can be minted or holder accounts can be frozen.",
              "Metadata & mutability: reads Metaplex Token Metadata PDAs and Token-2022 inline metadata extensions.",
              "Token-2022 extensions: inspects transfer fees, transfer hooks, permanent delegate, non-transferable, default frozen state, confidential transfers, mint close authority, and interest-bearing configs.",
              "Program upgradeability: inspects BPF Loader Upgradeable ProgramData accounts for transfer hook programs.",
              "Pump.fun & LP verification: reads Pump.fun bonding curve PDAs onchain and checks verifiable LP lock/burn status for Raydium, Pump.fun, Meteora, and Orca pools.",
              "Clean holder concentration: excludes LP vaults, bonding curves, burn addresses, and known CEX or program accounts from Top 10 and Top 20 concentration.",
            ].map((line) => (
              <li key={line} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-white" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border border-[#1f1f24] bg-[#0a0a0c] p-6">
          <div className="flex items-center gap-2 text-white">
            <ShieldAlert className="h-4 w-4" />
            <h2 className="text-base font-medium">Confirmed vs. unavailable</h2>
          </div>
          <p className="mt-2">
            zero never fabricates data. Whenever an external indexer or public RPC rate-limits a query—such as total holder count or LP lock ratio—zero marks that item Unavailable with the exact reason rather than guessing.
          </p>
        </section>

        <div className="flex items-center justify-between border-t border-[#1d1d22] pt-6">
          <span className="text-xs text-[#71717a]">zero — Know what you’re holding.</span>
          <Link
            href="/scanner"
            className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-medium text-black hover:bg-[#e4e4e7]"
          >
            Open Scanner <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
