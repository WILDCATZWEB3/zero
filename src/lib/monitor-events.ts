import type { Severity } from "./types";

export function largeTransferPct(amount: number, totalSupply: number): number | null {
  if (!(totalSupply > 0) || !Number.isFinite(amount)) return null;
  return (amount / totalSupply) * 100;
}

export function isLargeTransfer(amount: number, totalSupply: number, thresholdPct: number): boolean {
  const pct = largeTransferPct(amount, totalSupply);
  return pct !== null && pct >= thresholdPct;
}

export function largeTransferSeverity(pct: number): Severity {
  return pct >= 5 ? "High" : "Medium";
}

export function liquidityDropPct(previousUsd: number | null, currentUsd: number | null): number | null {
  if (previousUsd === null || currentUsd === null || !(previousUsd > 0)) return null;
  return ((previousUsd - currentUsd) / previousUsd) * 100;
}

export function isSignificantLiquidityDrop(
  previousUsd: number | null,
  currentUsd: number | null,
  minimumPreviousUsd = 5_000,
  dropThresholdPct = 20
): boolean {
  if (previousUsd === null || previousUsd <= minimumPreviousUsd) return false;
  const drop = liquidityDropPct(previousUsd, currentUsd);
  return drop !== null && drop >= dropThresholdPct;
}

export function liquidityDropSeverity(dropPct: number): Severity {
  return dropPct >= 50 ? "Critical" : "High";
}

export function alertEventId(parts: {
  chain: string;
  txHash?: string | null;
  logIndex?: string | null;
  kind: string;
  tokenAddress?: string;
  bucket?: number;
}): string {
  if (parts.kind === "liq_drop") {
    return parts.chain + ":" + parts.tokenAddress + ":liq_drop:" + (parts.bucket ?? 0);
  }
  return parts.chain + ":" + (parts.txHash || "") + ":" + (parts.logIndex || "0x0") + ":" + parts.kind;
}
