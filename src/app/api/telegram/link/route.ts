import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { createTelegramLinkToken, disconnectTelegramLink } from "@/lib/storage";

export async function POST() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Sign in first to link Telegram." }, { status: 401 });
  }
  const telegram = await createTelegramLinkToken(session.userId);
  return NextResponse.json({ telegram });
}

export async function DELETE() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  await disconnectTelegramLink(session.userId);
  return NextResponse.json({ ok: true });
}
