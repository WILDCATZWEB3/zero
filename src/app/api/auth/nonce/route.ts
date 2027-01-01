import { NextRequest, NextResponse } from "next/server";
import { isValidSolanaAddress } from "@/lib/solana";
import { issueSiweNonce } from "@/lib/storage";

export async function GET(req: NextRequest) {
  const address = (req.nextUrl.searchParams.get("address") || "").trim();
  if (!isValidSolanaAddress(address)) {
    return NextResponse.json({ error: "Valid Solana wallet address required" }, { status: 400 });
  }
  const nonce = await issueSiweNonce(address);
  return NextResponse.json({ nonce });
}
