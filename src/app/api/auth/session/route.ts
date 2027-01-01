import { NextRequest, NextResponse } from "next/server";
import { clearSessionCookie, getSession, setSessionCookie } from "@/lib/auth";
import { isValidSolanaAddress, normalizeSolanaAddress, verifySolanaSignature } from "@/lib/solana";
import { consumeSiweNonce, recordAccount, storageMode } from "@/lib/storage";

export async function GET() {
  const session = await getSession();
  return NextResponse.json({ session, storage: storageMode() });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (body.method === "solana") {
      const { address, message, signature, nonce } = body as {
        address?: string;
        message?: string;
        signature?: string;
        nonce?: string;
      };
      if (!address || !isValidSolanaAddress(address) || !message || !signature || !nonce) {
        return NextResponse.json({ error: "Invalid Solana wallet sign-in payload" }, { status: 400 });
      }
      const norm = normalizeSolanaAddress(address);
      if (!(await consumeSiweNonce(norm, nonce)) || !message.includes(nonce)) {
        return NextResponse.json({ error: "Nonce expired or invalid. Please sign again." }, { status: 401 });
      }
      const valid = verifySolanaSignature(norm, message, signature);
      if (!valid) {
        return NextResponse.json({ error: "Wallet signature verification failed." }, { status: 401 });
      }
      const session = {
        userId: `wallet:${norm}`,
        walletAddress: norm,
        email: null,
        authMethod: "solana" as const,
        createdAt: new Date().toISOString(),
      };
      await recordAccount(session).catch(() => {});
      await setSessionCookie(session);
      return NextResponse.json({ session });
    }

    if (body.method === "email") {
      const email = String(body.email || "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
      }
      const session = {
        userId: `email:${email}`,
        walletAddress: null,
        email,
        authMethod: "email" as const,
        createdAt: new Date().toISOString(),
      };
      await recordAccount(session).catch(() => {});
      await setSessionCookie(session);
      return NextResponse.json({ session });
    }

    return NextResponse.json({ error: "Unsupported auth method" }, { status: 400 });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}

export async function DELETE() {
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}
