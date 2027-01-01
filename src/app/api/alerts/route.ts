import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getTelegramLink, listAlerts } from "@/lib/storage";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({
      authenticated: false,
      alerts: [],
      telegram: {
        linked: false,
        chatId: null,
        username: null,
        botConfigured: Boolean((process.env.ZERO_TELEGRAM_BOT_TOKEN || process.env.PROOF_TELEGRAM_BOT_TOKEN)?.trim()),
        botUsername: (process.env.ZERO_TELEGRAM_BOT_USERNAME || process.env.PROOF_TELEGRAM_BOT_USERNAME)?.trim().replace(/^@/, "") || null,
        pendingToken: null,
        pendingDeepLink: null,
      },
    });
  }
  const [alerts, telegram] = await Promise.all([
    listAlerts(session.userId, 50),
    getTelegramLink(session.userId),
  ]);
  return NextResponse.json({ authenticated: true, alerts, telegram });
}
