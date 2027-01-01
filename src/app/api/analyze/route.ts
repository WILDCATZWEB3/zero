import { NextRequest, NextResponse } from "next/server";
import { AnalysisError, analyzeToken } from "@/lib/analyzer";
import { resolveChain } from "@/lib/chains";
import { recordRecentScan } from "@/lib/storage";

export async function GET(req: NextRequest) {
  const address = req.nextUrl.searchParams.get("address") || "";
  const chain = resolveChain(req.nextUrl.searchParams.get("chain"));

  try {
    const report = await analyzeToken(address, chain.key);
    await recordRecentScan({
      address: report.overview.address,
      chain: report.chain,
      name: report.overview.name,
      symbol: report.overview.symbol,
      verificationStatus: report.overview.verificationStatus,
      criticalCount: report.severityCounts.Critical,
      highCount: report.severityCounts.High,
      mediumCount: report.severityCounts.Medium,
      priceUsd: report.overview.priceUsd,
      liquidityUsd: report.liquidity.totalLiquidityUsd,
      scannedAt: report.generatedAt,
    }).catch(() => {});

    return NextResponse.json(report, {
      headers: { "cache-control": "public, max-age=30, stale-while-revalidate=60" },
    });
  } catch (err) {
    if (err instanceof AnalysisError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    const msg = err instanceof Error ? err.message : "Analysis failed";
    return NextResponse.json({ error: msg, code: "INTERNAL_ERROR" }, { status: 500 });
  }
}
