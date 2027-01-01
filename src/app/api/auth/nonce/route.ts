import { NextRequest, NextResponse } from "next/server";
import { isAddress } from "viem";
import { issueSiweNonce } from "@/lib/storage";

export async function GET(req: NextRequest) {
  const address = (req.nextUrl.searchParams.get("address") || "").trim();
  if (!isAddress(address)) {
    return NextResponse.json({ error: "Valid EVM address required" }, { status: 400 });
  }
  const nonce = await issueSiweNonce(address);
  return NextResponse.json({ nonce });
}
