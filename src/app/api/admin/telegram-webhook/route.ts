import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { ensureTelegramWebhook, telegramWebhookStatus } from "@/lib/telegram";

function authorized(req: NextRequest): boolean {
  const expected = (process.env.ZERO_CRON_SECRET || process.env.PROOF_CRON_SECRET)?.trim() || "";
  const provided = req.headers.get("x-zero-cron-secret") || req.headers.get("x-proof-cron-secret") || "";
  if (!expected || !provided) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(telegramWebhookStatus());
}

export async function POST(req: NextRequest) {
  if (!authorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const status = await ensureTelegramWebhook();
  return NextResponse.json(status, { status: status.ok || !status.configured ? 200 : 502 });
}
