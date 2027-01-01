import { NextResponse } from "next/server";
import { CHAINS } from "@/lib/chains";
import { countAccounts, latestMonitorRun, storageMode } from "@/lib/storage";
import { ensureTelegramWebhook, isTelegramConfigured, telegramWebhookStatus } from "@/lib/telegram";
import { schedulerStatus } from "@/lib/scheduler";

export async function GET() {
  let accounts: number | null = null;
  let latestRun = null;
  try {
    accounts = await countAccounts();
    latestRun = await latestMonitorRun();
  } catch {
    accounts = null;
  }
  if (telegramWebhookStatus().detail === "Webhook registration has not run yet.") {
    await ensureTelegramWebhook().catch(() => {});
  }
  return NextResponse.json({
    ok: true,
    app: "zero",
    chains: {
      solana: { id: CHAINS.solana.id, name: CHAINS.solana.name, explorer: CHAINS.solana.explorerUrl },
      "solana-devnet": { id: CHAINS["solana-devnet"].id, name: CHAINS["solana-devnet"].name, explorer: CHAINS["solana-devnet"].explorerUrl },
    },
    storage: storageMode(),
    accounts,
    telegramConfigured: isTelegramConfigured(),
    telegramWebhook: telegramWebhookStatus(),
    monitor: {
      scheduler: schedulerStatus(),
      latestRun,
    },
    timestamp: new Date().toISOString(),
  });
}
