import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { resolveChain } from "@/lib/chains";
import { analyzeToken } from "@/lib/analyzer";
import { isValidSolanaAddress, normalizeSolanaAddress } from "@/lib/solana";
import { serializeAuthoritySnapshot } from "@/lib/monitor";
import {
  listWatchlist,
  removeWatchlistItem,
  upsertWatchlistItem,
} from "@/lib/storage";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ items: [], authenticated: false });
  }
  const items = await listWatchlist(session.userId);
  return NextResponse.json({ items, authenticated: true });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: "Sign in with a Solana wallet or email to save tokens to your watchlist." },
      { status: 401 }
    );
  }
  try {
    const body = await req.json();
    const rawAddr = String(body.address || "").trim();
    if (!isValidSolanaAddress(rawAddr)) {
      return NextResponse.json({ error: "Enter a valid Solana SPL token mint address." }, { status: 400 });
    }
    const chain = resolveChain(body.chain);
    const address = normalizeSolanaAddress(rawAddr);
    const report = await analyzeToken(address, chain.key);

    const item = await upsertWatchlistItem({
      userId: session.userId,
      chain: chain.key,
      address: report.overview.address,
      symbol: report.overview.symbol,
      name: report.overview.name,
      largeTransferPct: Math.min(50, Math.max(0.1, Number(body.largeTransferPct || 1))),
      alertOwnership: body.alertOwnership !== false,
      alertPermissions: body.alertPermissions !== false,
      alertLiquidity: body.alertLiquidity !== false,
      alertActivity: body.alertActivity !== false,
      lastLiquidityUsd: report.liquidity.totalLiquidityUsd,
      lastOwner: serializeAuthoritySnapshot({
        mintAuthority: report.overview.mintAuthority,
        freezeAuthority: report.overview.freezeAuthority,
        updateAuthority: report.overview.updateAuthority,
      }),
      lastCheckedBlock: report.latestBlock,
    });
    return NextResponse.json({ item });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Could not add token to watchlist.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const id = req.nextUrl.searchParams.get("id") || "";
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });
  const removed = await removeWatchlistItem(session.userId, id);
  return NextResponse.json({ ok: removed });
}
