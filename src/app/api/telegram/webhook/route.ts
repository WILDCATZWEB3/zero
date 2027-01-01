import { NextRequest, NextResponse } from "next/server";
import { completeTelegramLink } from "@/lib/storage";
import { sendTelegramMessage } from "@/lib/telegram";

export async function POST(req: NextRequest) {
  const expectedSecret = (process.env.ZERO_TELEGRAM_WEBHOOK_SECRET || process.env.PROOF_TELEGRAM_WEBHOOK_SECRET)?.trim();
  if (expectedSecret) {
    const provided = req.headers.get("x-telegram-bot-api-secret-token");
    if (provided !== expectedSecret) {
      return NextResponse.json({ error: "Invalid webhook secret" }, { status: 403 });
    }
  }

  try {
    const update = await req.json();
    const msg = update?.message;
    const text = String(msg?.text || "").trim();
    const chatId = msg?.chat?.id ? String(msg.chat.id) : null;
    const username = msg?.from?.username ? String(msg.from.username) : null;

    if (chatId && text.startsWith("/start ")) {
      const token = text.slice(7).trim();
      const userId = await completeTelegramLink(token, chatId, username);
      if (userId) {
        await sendTelegramMessage(
          chatId,
          "<b>zero Telegram Alerts Linked</b>\n\nYou will now receive verified onchain alerts for your Solana watchlist."
        );
      } else {
        await sendTelegramMessage(
          chatId,
          "That zero link token was not recognized or has already been used. Generate a fresh link from the Alerts page."
        );
      }
    } else if (chatId && text === "/start") {
      await sendTelegramMessage(
        chatId,
        "<b>zero — Know what you’re holding.</b>\n\nOpen the Alerts page in zero to generate a one-time link token for your Solana watchlist."
      );
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: true });
  }
}
