import { NextResponse } from "next/server";
import { CHAINS } from "@/lib/chains";
import { storageMode } from "@/lib/storage";
import { isTelegramConfigured } from "@/lib/telegram";

export async function GET() {
  return NextResponse.json({
    ok: true,
    app: "PROOF",
    chains: {
      mainnet: { id: CHAINS.mainnet.id, name: CHAINS.mainnet.name, explorer: CHAINS.mainnet.explorerUrl },
      testnet: { id: CHAINS.testnet.id, name: CHAINS.testnet.name, explorer: CHAINS.testnet.explorerUrl },
    },
    storage: storageMode(),
    telegramConfigured: isTelegramConfigured(),
    timestamp: new Date().toISOString(),
  });
}
