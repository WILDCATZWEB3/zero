import { NextRequest, NextResponse } from "next/server";
import { getAddress, isAddress, verifyMessage, type Hex } from "viem";
import { clearSessionCookie, getSession, setSessionCookie } from "@/lib/auth";
import { consumeSiweNonce, recordAccount, storageMode } from "@/lib/storage";

export async function GET() {
  const session = await getSession();
  return NextResponse.json({ session, storage: storageMode() });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (body.method === "siwe") {
      const { address, message, signature, nonce } = body as {
        address?: string;
        message?: string;
        signature?: Hex;
        nonce?: string;
      };
      if (!address || !isAddress(address) || !message || !signature || !nonce) {
        return NextResponse.json({ error: "Invalid SIWE payload" }, { status: 400 });
      }
      if (!(await consumeSiweNonce(address, nonce)) || !message.includes(nonce)) {
        return NextResponse.json({ error: "Nonce expired or invalid. Please sign again." }, { status: 401 });
      }
      const checksum = getAddress(address);
      const valid = await verifyMessage({
        address: checksum,
        message,
        signature,
      });
      if (!valid) {
        return NextResponse.json({ error: "Wallet signature verification failed." }, { status: 401 });
      }
      const session = {
        userId: `wallet:${checksum.toLowerCase()}`,
        walletAddress: checksum,
        email: null,
        authMethod: "siwe" as const,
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
