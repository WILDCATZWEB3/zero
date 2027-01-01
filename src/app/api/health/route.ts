import { NextResponse } from "next/server";
import { CHAINS } from "@/lib/chains";
import { countAccounts, latestMonitorRun, storageMode } from "@/lib/storage";
import { isTelegramConfigured, telegramWebhookStatus } from "@/lib/telegram";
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
  return NextResponse.json({
    ok: true,
    app: "PROOF",
    chains: {
      mainnet: { id: CHAINS.mainnet.id, name: CHAINS.mainnet.name, explorer: CHAINS.mainnet.explorerUrl },
      testnet: { id: CHAINS.testnet.id, name: CHAINS.testnet.name, explorer: CHAINS.testnet.explorerUrl },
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
