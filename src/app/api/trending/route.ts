import { NextRequest, NextResponse } from "next/server";
import { resolveChain } from "@/lib/chains";
import { fetchTrendingTokens } from "@/lib/providers";
import { listRecentScans } from "@/lib/storage";

export async function GET(req: NextRequest) {
  const chain = resolveChain(req.nextUrl.searchParams.get("chain"));
  const [trending, recentScans] = await Promise.all([
    fetchTrendingTokens(chain.key).catch(() => []),
    listRecentScans(chain.key, 10).catch(() => []),
  ]);
  return NextResponse.json(
    { chain: chain.key, trending, recentScans },
    { headers: { "cache-control": "public, max-age=60" } }
  );
}
