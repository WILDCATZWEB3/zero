import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { runMonitorCycle } from "@/lib/monitor";

export async function POST(req: NextRequest) {
  const cronSecret = process.env.PROOF_CRON_SECRET?.trim();
  const headerSecret = req.headers.get("x-proof-cron-secret") || req.nextUrl.searchParams.get("secret");

  if (cronSecret && headerSecret === cronSecret) {
    const result = await runMonitorCycle();
    return NextResponse.json(result);
  }

  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await runMonitorCycle(session.userId);
  return NextResponse.json(result);
}
