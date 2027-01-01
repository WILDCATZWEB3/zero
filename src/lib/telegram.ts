import type { AlertEvent } from "./types";

function botToken(): string | null {
  const t = process.env.PROOF_TELEGRAM_BOT_TOKEN?.trim();
  return t ? t : null;
}

export function isTelegramConfigured(): boolean {
  return Boolean(botToken());
}

export async function sendTelegramMessage(chatId: string, text: string): Promise<boolean> {
  const token = botToken();
  if (!token) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function formatAlertTelegramMessage(alert: AlertEvent): string {
  return [
    `<b>PROOF Alert · ${escapeHtml(alert.severity.toUpperCase())}</b>`,
    `Token: <b>$${escapeHtml(alert.tokenSymbol)}</b> (<code>${escapeHtml(alert.tokenAddress)}</code>)`,
    `Network: Robinhood Chain (${alert.chain})`,
    ``,
    `<b>${escapeHtml(alert.title)}</b>`,
    escapeHtml(alert.detail),
    ``,
    `<a href="${alert.explorerUrl}">Verify on Robinhood Chain Explorer</a>`,
  ].join("\n");
}
