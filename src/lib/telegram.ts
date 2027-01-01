import type { AlertEvent } from "./types";

function botToken(): string | null {
  const t = (process.env.ZERO_TELEGRAM_BOT_TOKEN || process.env.PROOF_TELEGRAM_BOT_TOKEN)?.trim();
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
    `<b>zero Alert · ${escapeHtml(alert.severity.toUpperCase())}</b>`,
    `Token: <b>$${escapeHtml(alert.tokenSymbol)}</b> (<code>${escapeHtml(alert.tokenAddress)}</code>)`,
    `Network: ${alert.chain === "solana-devnet" ? "Solana Devnet" : "Solana"}`,
    ``,
    `<b>${escapeHtml(alert.title)}</b>`,
    escapeHtml(alert.detail),
    ``,
    `<a href="${alert.explorerUrl}">Verify on Solscan</a>`,
  ].join("\n");
}

export interface TelegramWebhookStatus {
  configured: boolean;
  attempted: boolean;
  ok: boolean;
  url: string | null;
  detail: string;
}

const webhookGlobal = globalThis as typeof globalThis & { __proofTelegramWebhook?: TelegramWebhookStatus };

function webhookState(): TelegramWebhookStatus {
  if (!webhookGlobal.__proofTelegramWebhook) {
    webhookGlobal.__proofTelegramWebhook = {
      configured: false,
      attempted: false,
      ok: false,
      url: null,
      detail: "Webhook registration has not run yet.",
    };
  }
  return webhookGlobal.__proofTelegramWebhook;
}

function setWebhookState(next: TelegramWebhookStatus) {
  webhookGlobal.__proofTelegramWebhook = next;
}

export function telegramWebhookStatus(): TelegramWebhookStatus {
  return webhookState();
}

export async function ensureTelegramWebhook(): Promise<TelegramWebhookStatus> {
  const token = botToken();
  const secret = (process.env.ZERO_TELEGRAM_WEBHOOK_SECRET || process.env.PROOF_TELEGRAM_WEBHOOK_SECRET)?.trim() || "";
  const publicUrl = (process.env.PUBLIC_URL || "").replace(/\/$/, "");
  if (!token) {
    setWebhookState({
      configured: false,
      attempted: false,
      ok: false,
      url: null,
      detail: "ZERO_TELEGRAM_BOT_TOKEN / PROOF_TELEGRAM_BOT_TOKEN is not set. Webhook registration waits for the BotFather token.",
    });
    return webhookState();
  }
  if (!publicUrl) {
    setWebhookState({
      configured: true,
      attempted: false,
      ok: false,
      url: null,
      detail: "PUBLIC_URL is not set, so the Telegram webhook URL cannot be registered.",
    });
    return webhookState();
  }
  const url = `${publicUrl}/api/telegram/webhook`;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url,
        secret_token: secret || undefined,
        allowed_updates: ["message"],
        drop_pending_updates: false,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
    setWebhookState({
      configured: true,
      attempted: true,
      ok: Boolean(res.ok && body?.ok),
      url,
      detail: body?.description || (res.ok ? "Webhook registered." : `Telegram setWebhook failed with HTTP ${res.status}.`),
    });
  } catch {
    setWebhookState({
      configured: true,
      attempted: true,
      ok: false,
      url,
      detail: "Telegram setWebhook request failed.",
    });
  }
  return webhookState();
}

export async function resolveTelegramBotUsername(): Promise<string | null> {
  const configured = (process.env.ZERO_TELEGRAM_BOT_USERNAME || process.env.PROOF_TELEGRAM_BOT_USERNAME)?.trim().replace(/^@/, "");
  if (configured) return configured;
  const token = botToken();
  if (!token) return null;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getMe`, { signal: AbortSignal.timeout(8_000) });
    const body = (await res.json().catch(() => null)) as { ok?: boolean; result?: { username?: string } } | null;
    return body?.result?.username || null;
  } catch {
    return null;
  }
}
