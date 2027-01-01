import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { runMonitorCycle } from "@/lib/monitor";
import { latestMonitorRun, recordMonitorRun } from "@/lib/storage";
import { schedulerStatus } from "@/lib/scheduler";

function secretsMatch(expected: string, provided: string): boolean {
  if (!expected || !provided) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

async function runAndRecord(trigger: string, userId?: string) {
  const result = await runMonitorCycle(userId);
  if (!userId) {
    await recordMonitorRun({
      trigger,
      checkedTokens: result.checkedTokens,
      newAlerts: result.newAlerts,
      telegramDelivered: result.telegramDelivered,
    }).catch(() => {});
  }
  return result;
}

export async function GET(req: NextRequest) {
  const cronSecret = (process.env.ZERO_CRON_SECRET || process.env.PROOF_CRON_SECRET)?.trim() || "";
  const headerSecret = req.headers.get("x-zero-cron-secret") || req.headers.get("x-proof-cron-secret") || "";
  if (!secretsMatch(cronSecret, headerSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({
    scheduler: schedulerStatus(),
    latestRun: await latestMonitorRun().catch(() => null),
  });
}

export async function POST(req: NextRequest) {
  const cronSecret = (process.env.ZERO_CRON_SECRET || process.env.PROOF_CRON_SECRET)?.trim() || "";
  const headerSecret = req.headers.get("x-zero-cron-secret") || req.headers.get("x-proof-cron-secret") || "";

  if (secretsMatch(cronSecret, headerSecret)) {
    const result = await runAndRecord("cron");
    return NextResponse.json(result);
  }

  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await runAndRecord("user", session.userId);
  return NextResponse.json(result);
}
