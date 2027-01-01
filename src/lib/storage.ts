import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { Pool } from "pg";
import type { ChainKey } from "./chains";
import type {
  AlertEvent,
  RecentScanRecord,
  TelegramLinkState,
  UserSession,
  WatchlistItem,
} from "./types";

interface LocalStoreData {
  recentScans: RecentScanRecord[];
  watchlists: WatchlistItem[];
  alerts: AlertEvent[];
  telegramLinks: Record<
    string,
    { chatId: string | null; username: string | null; pendingToken: string | null }
  >;
  nonces: Record<string, { nonce: string; expiresAt: number }>;
}

const getDataDir = () => process.env.ZERO_DATA_DIR || process.env.PROOF_DATA_DIR || "/tmp/zero-data";
const getDataFile = () => path.join(getDataDir(), "store.json");

let pgPool: Pool | null = null;
let pgInitPromise: Promise<void> | null = null;

function hasPostgres(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

async function getPg(): Promise<Pool> {
  if (!pgPool) {
    pgPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_URL?.includes("localhost") || process.env.DATABASE_URL?.includes("127.0.0.1")
        ? undefined
        : { rejectUnauthorized: false },
      max: 5,
      options: "-c search_path=proof",
    });
  }
  if (!pgInitPromise) {
    pgInitPromise = (async () => {
      await pgPool!.query(`
        CREATE SCHEMA IF NOT EXISTS proof;
        CREATE TABLE IF NOT EXISTS proof.accounts (
          user_id TEXT PRIMARY KEY,
          wallet_address TEXT,
          email TEXT,
          auth_method TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS proof.siwe_nonces (
          address TEXT PRIMARY KEY,
          nonce TEXT NOT NULL,
          expires_at TIMESTAMPTZ NOT NULL
        );
        CREATE TABLE IF NOT EXISTS proof.monitor_runs (
          id TEXT PRIMARY KEY,
          started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          finished_at TIMESTAMPTZ,
          checked_tokens INTEGER NOT NULL DEFAULT 0,
          new_alerts INTEGER NOT NULL DEFAULT 0,
          telegram_delivered INTEGER NOT NULL DEFAULT 0,
          trigger TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS proof.recent_scans (
          chain TEXT NOT NULL,
          address TEXT NOT NULL,
          name TEXT NOT NULL,
          symbol TEXT NOT NULL,
          verification_status TEXT NOT NULL,
          critical_count INTEGER NOT NULL DEFAULT 0,
          high_count INTEGER NOT NULL DEFAULT 0,
          medium_count INTEGER NOT NULL DEFAULT 0,
          price_usd DOUBLE PRECISION,
          liquidity_usd DOUBLE PRECISION,
          scanned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (chain, address)
        );
        CREATE TABLE IF NOT EXISTS proof.watchlists (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          chain TEXT NOT NULL,
          address TEXT NOT NULL,
          symbol TEXT NOT NULL,
          name TEXT NOT NULL,
          large_transfer_pct DOUBLE PRECISION NOT NULL DEFAULT 1.0,
          alert_ownership BOOLEAN NOT NULL DEFAULT TRUE,
          alert_permissions BOOLEAN NOT NULL DEFAULT TRUE,
          alert_liquidity BOOLEAN NOT NULL DEFAULT TRUE,
          alert_activity BOOLEAN NOT NULL DEFAULT TRUE,
          last_liquidity_usd DOUBLE PRECISION,
          last_owner TEXT,
          last_checked_block BIGINT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (user_id, chain, address)
        );
        CREATE TABLE IF NOT EXISTS proof.telegram_links (
          user_id TEXT PRIMARY KEY,
          chat_id TEXT,
          username TEXT,
          pending_token TEXT UNIQUE,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS proof.alert_events (
          id TEXT PRIMARY KEY,
          event_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          chain TEXT NOT NULL,
          token_address TEXT NOT NULL,
          token_symbol TEXT NOT NULL,
          severity TEXT NOT NULL,
          category TEXT NOT NULL,
          title TEXT NOT NULL,
          detail TEXT NOT NULL,
          tx_hash TEXT,
          block_number BIGINT,
          explorer_url TEXT NOT NULL,
          delivered_telegram BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (user_id, event_id)
        );
      `);
    })();
  }
  await pgInitPromise;
  return pgPool;
}

function readLocal(): LocalStoreData {
  try {
    if (fs.existsSync(getDataFile())) {
      return JSON.parse(fs.readFileSync(getDataFile(), "utf8")) as LocalStoreData;
    }
  } catch {
    // ignore corrupt file
  }
  return { recentScans: [], watchlists: [], alerts: [], telegramLinks: {}, nonces: {} };
}

function writeLocal(data: LocalStoreData): void {
  fs.mkdirSync(getDataDir(), { recursive: true });
  const tmp = getDataFile() + "." + process.pid + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, getDataFile());
}

export function storageMode(): "postgres" | "local_ephemeral" {
  return hasPostgres() ? "postgres" : "local_ephemeral";
}

export async function recordRecentScan(rec: RecentScanRecord): Promise<void> {
  if (hasPostgres()) {
    const db = await getPg();
    await db.query(
      `INSERT INTO proof.recent_scans (chain, address, name, symbol, verification_status, critical_count, high_count, medium_count, price_usd, liquidity_usd, scanned_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (chain, address) DO UPDATE SET
         name=EXCLUDED.name, symbol=EXCLUDED.symbol, verification_status=EXCLUDED.verification_status,
         critical_count=EXCLUDED.critical_count, high_count=EXCLUDED.high_count, medium_count=EXCLUDED.medium_count,
         price_usd=EXCLUDED.price_usd, liquidity_usd=EXCLUDED.liquidity_usd, scanned_at=EXCLUDED.scanned_at`,
      [
        rec.chain,
        rec.address,
        rec.name,
        rec.symbol,
        rec.verificationStatus,
        rec.criticalCount,
        rec.highCount,
        rec.mediumCount,
        rec.priceUsd,
        rec.liquidityUsd,
        rec.scannedAt,
      ]
    );
    return;
  }
  const d = readLocal();
  d.recentScans = [
    rec,
    ...d.recentScans.filter(
      (x) => !(x.chain === rec.chain && x.address === rec.address)
    ),
  ].slice(0, 24);
  writeLocal(d);
}

export async function listRecentScans(chain?: ChainKey, limit = 12): Promise<RecentScanRecord[]> {
  if (hasPostgres()) {
    const db = await getPg();
    const res = chain
      ? await db.query(
          `SELECT * FROM proof.recent_scans WHERE chain = $1 ORDER BY scanned_at DESC LIMIT $2`,
          [chain, limit]
        )
      : await db.query(
          `SELECT * FROM proof.recent_scans ORDER BY scanned_at DESC LIMIT $1`,
          [limit]
        );
    return res.rows.map((r) => ({
      address: r.address,
      chain: r.chain,
      name: r.name,
      symbol: r.symbol,
      verificationStatus: r.verification_status,
      criticalCount: Number(r.critical_count),
      highCount: Number(r.high_count),
      mediumCount: Number(r.medium_count),
      priceUsd: r.price_usd === null ? null : Number(r.price_usd),
      liquidityUsd: r.liquidity_usd === null ? null : Number(r.liquidity_usd),
      scannedAt: new Date(r.scanned_at).toISOString(),
    }));
  }
  const d = readLocal();
  const rows = chain ? d.recentScans.filter((x) => x.chain === chain) : d.recentScans;
  return rows.slice(0, limit);
}

export async function listWatchlist(userId?: string): Promise<WatchlistItem[]> {
  if (hasPostgres()) {
    const db = await getPg();
    const res = userId
      ? await db.query(
          `SELECT * FROM proof.watchlists WHERE user_id = $1 ORDER BY created_at DESC`,
          [userId]
        )
      : await db.query(`SELECT * FROM proof.watchlists ORDER BY created_at DESC`);
    return res.rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      chain: r.chain,
      address: r.address,
      symbol: r.symbol,
      name: r.name,
      largeTransferPct: Number(r.large_transfer_pct),
      alertOwnership: Boolean(r.alert_ownership),
      alertPermissions: Boolean(r.alert_permissions),
      alertLiquidity: Boolean(r.alert_liquidity),
      alertActivity: Boolean(r.alert_activity),
      lastLiquidityUsd: r.last_liquidity_usd === null ? null : Number(r.last_liquidity_usd),
      lastOwner: r.last_owner,
      lastCheckedBlock: r.last_checked_block === null ? null : Number(r.last_checked_block),
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }
  const d = readLocal();
  return userId ? d.watchlists.filter((w) => w.userId === userId) : d.watchlists;
}

export async function upsertWatchlistItem(
  item: Omit<WatchlistItem, "id" | "createdAt">
): Promise<WatchlistItem> {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  if (hasPostgres()) {
    const db = await getPg();
    const res = await db.query(
      `INSERT INTO proof.watchlists
        (id, user_id, chain, address, symbol, name, large_transfer_pct, alert_ownership, alert_permissions, alert_liquidity, alert_activity, last_liquidity_usd, last_owner, last_checked_block, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
       ON CONFLICT (user_id, chain, address) DO UPDATE SET
         symbol=EXCLUDED.symbol, name=EXCLUDED.name, large_transfer_pct=EXCLUDED.large_transfer_pct,
         alert_ownership=EXCLUDED.alert_ownership, alert_permissions=EXCLUDED.alert_permissions,
         alert_liquidity=EXCLUDED.alert_liquidity, alert_activity=EXCLUDED.alert_activity,
         last_liquidity_usd=COALESCE(EXCLUDED.last_liquidity_usd, proof.watchlists.last_liquidity_usd),
         last_owner=COALESCE(EXCLUDED.last_owner, proof.watchlists.last_owner),
         last_checked_block=COALESCE(EXCLUDED.last_checked_block, proof.watchlists.last_checked_block)
       RETURNING *`,
      [
        id,
        item.userId,
        item.chain,
        item.address,
        item.symbol,
        item.name,
        item.largeTransferPct,
        item.alertOwnership,
        item.alertPermissions,
        item.alertLiquidity,
        item.alertActivity,
        item.lastLiquidityUsd,
        item.lastOwner,
        item.lastCheckedBlock,
        createdAt,
      ]
    );
    const r = res.rows[0];
    return {
      id: r.id,
      userId: r.user_id,
      chain: r.chain,
      address: r.address,
      symbol: r.symbol,
      name: r.name,
      largeTransferPct: Number(r.large_transfer_pct),
      alertOwnership: Boolean(r.alert_ownership),
      alertPermissions: Boolean(r.alert_permissions),
      alertLiquidity: Boolean(r.alert_liquidity),
      alertActivity: Boolean(r.alert_activity),
      lastLiquidityUsd: r.last_liquidity_usd === null ? null : Number(r.last_liquidity_usd),
      lastOwner: r.last_owner,
      lastCheckedBlock: r.last_checked_block === null ? null : Number(r.last_checked_block),
      createdAt: new Date(r.created_at).toISOString(),
    };
  }
  const d = readLocal();
  const idx = d.watchlists.findIndex(
    (w) =>
      w.userId === item.userId &&
      w.chain === item.chain &&
      w.address === item.address
  );
  const full: WatchlistItem =
    idx >= 0
      ? { ...d.watchlists[idx], ...item }
      : { ...item, id, createdAt };
  if (idx >= 0) d.watchlists[idx] = full;
  else d.watchlists.unshift(full);
  writeLocal(d);
  return full;
}

export async function removeWatchlistItem(userId: string, id: string): Promise<boolean> {
  if (hasPostgres()) {
    const db = await getPg();
    const res = await db.query(
      `DELETE FROM proof.watchlists WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );
    return (res.rowCount || 0) > 0;
  }
  const d = readLocal();
  const before = d.watchlists.length;
  d.watchlists = d.watchlists.filter((w) => !(w.id === id && w.userId === userId));
  writeLocal(d);
  return d.watchlists.length < before;
}

export async function updateWatchlistCursor(
  id: string,
  patch: { lastCheckedBlock?: number | null; lastLiquidityUsd?: number | null; lastOwner?: string | null }
): Promise<void> {
  if (hasPostgres()) {
    const db = await getPg();
    await db.query(
      `UPDATE proof.watchlists SET
        last_checked_block = COALESCE($2, last_checked_block),
        last_liquidity_usd = COALESCE($3, last_liquidity_usd),
        last_owner = COALESCE($4, last_owner)
       WHERE id = $1`,
      [id, patch.lastCheckedBlock ?? null, patch.lastLiquidityUsd ?? null, patch.lastOwner ?? null]
    );
    return;
  }
  const d = readLocal();
  const item = d.watchlists.find((w) => w.id === id);
  if (item) {
    if (patch.lastCheckedBlock !== undefined) item.lastCheckedBlock = patch.lastCheckedBlock;
    if (patch.lastLiquidityUsd !== undefined) item.lastLiquidityUsd = patch.lastLiquidityUsd;
    if (patch.lastOwner !== undefined) item.lastOwner = patch.lastOwner;
    writeLocal(d);
  }
}

export async function createAlertIfNew(
  alert: Omit<AlertEvent, "id" | "createdAt">
): Promise<{ created: boolean; alert: AlertEvent | null }> {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  if (hasPostgres()) {
    const db = await getPg();
    const res = await db.query(
      `INSERT INTO proof.alert_events
        (id, event_id, user_id, chain, token_address, token_symbol, severity, category, title, detail, tx_hash, block_number, explorer_url, delivered_telegram, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
       ON CONFLICT (user_id, event_id) DO NOTHING
       RETURNING id`,
      [
        id,
        alert.eventId,
        alert.userId,
        alert.chain,
        alert.tokenAddress,
        alert.tokenSymbol,
        alert.severity,
        alert.category,
        alert.title,
        alert.detail,
        alert.txHash,
        alert.blockNumber,
        alert.explorerUrl,
        alert.deliveredTelegram,
        createdAt,
      ]
    );
    if (!res.rowCount) return { created: false, alert: null };
    return { created: true, alert: { ...alert, id, createdAt } };
  }
  const d = readLocal();
  const exists = d.alerts.some(
    (a) => a.userId === alert.userId && a.eventId === alert.eventId
  );
  if (exists) return { created: false, alert: null };
  const full: AlertEvent = { ...alert, id, createdAt };
  d.alerts.unshift(full);
  d.alerts = d.alerts.slice(0, 200);
  writeLocal(d);
  return { created: true, alert: full };
}

export async function markAlertDelivered(id: string): Promise<void> {
  if (hasPostgres()) {
    const db = await getPg();
    await db.query(`UPDATE proof.alert_events SET delivered_telegram = TRUE WHERE id = $1`, [id]);
    return;
  }
  const d = readLocal();
  const a = d.alerts.find((x) => x.id === id);
  if (a) {
    a.deliveredTelegram = true;
    writeLocal(d);
  }
}

export async function listAlerts(userId: string, limit = 50): Promise<AlertEvent[]> {
  if (hasPostgres()) {
    const db = await getPg();
    const res = await db.query(
      `SELECT * FROM proof.alert_events WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [userId, limit]
    );
    return res.rows.map((r) => ({
      id: r.id,
      eventId: r.event_id,
      userId: r.user_id,
      chain: r.chain,
      tokenAddress: r.token_address,
      tokenSymbol: r.token_symbol,
      severity: r.severity,
      category: r.category,
      title: r.title,
      detail: r.detail,
      txHash: r.tx_hash,
      blockNumber: r.block_number === null ? null : Number(r.block_number),
      explorerUrl: r.explorer_url,
      deliveredTelegram: Boolean(r.delivered_telegram),
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }
  const d = readLocal();
  return d.alerts.filter((a) => a.userId === userId).slice(0, limit);
}

export async function getTelegramLink(userId: string): Promise<TelegramLinkState> {
  const botConfigured = Boolean((process.env.ZERO_TELEGRAM_BOT_TOKEN || process.env.PROOF_TELEGRAM_BOT_TOKEN)?.trim());
  const { resolveTelegramBotUsername } = await import("./telegram");
  const botUsername = await resolveTelegramBotUsername();
  let chatId: string | null = null;
  let username: string | null = null;
  let pendingToken: string | null = null;

  if (hasPostgres()) {
    const db = await getPg();
    const res = await db.query(`SELECT * FROM proof.telegram_links WHERE user_id = $1`, [userId]);
    const r = res.rows[0];
    if (r) {
      chatId = r.chat_id;
      username = r.username;
      pendingToken = r.pending_token;
    }
  } else {
    const d = readLocal();
    const r = d.telegramLinks[userId];
    if (r) {
      chatId = r.chatId;
      username = r.username;
      pendingToken = r.pendingToken;
    }
  }

  const pendingDeepLink =
    pendingToken && botUsername
      ? `https://t.me/${botUsername}?start=${pendingToken}`
      : null;

  return {
    linked: Boolean(chatId),
    chatId,
    username,
    botConfigured,
    botUsername,
    pendingToken,
    pendingDeepLink,
  };
}

export async function createTelegramLinkToken(userId: string): Promise<TelegramLinkState> {
  const token = "zero_" + crypto.randomBytes(16).toString("hex");
  if (hasPostgres()) {
    const db = await getPg();
    await db.query(
      `INSERT INTO proof.telegram_links (user_id, pending_token, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (user_id) DO UPDATE SET pending_token = EXCLUDED.pending_token, updated_at = NOW()`,
      [userId, token]
    );
  } else {
    const d = readLocal();
    d.telegramLinks[userId] = {
      chatId: d.telegramLinks[userId]?.chatId || null,
      username: d.telegramLinks[userId]?.username || null,
      pendingToken: token,
    };
    writeLocal(d);
  }
  return getTelegramLink(userId);
}

export async function completeTelegramLink(
  token: string,
  chatId: string,
  username: string | null
): Promise<string | null> {
  if (hasPostgres()) {
    const db = await getPg();
    const res = await db.query(
      `UPDATE proof.telegram_links
       SET chat_id = $2, username = $3, pending_token = NULL, updated_at = NOW()
       WHERE pending_token = $1
       RETURNING user_id`,
      [token, chatId, username]
    );
    return res.rows[0]?.user_id || null;
  }
  const d = readLocal();
  for (const [uid, rec] of Object.entries(d.telegramLinks)) {
    if (rec.pendingToken === token) {
      rec.chatId = chatId;
      rec.username = username;
      rec.pendingToken = null;
      writeLocal(d);
      return uid;
    }
  }
  return null;
}

export async function disconnectTelegramLink(userId: string): Promise<void> {
  if (hasPostgres()) {
    const db = await getPg();
    await db.query(`DELETE FROM proof.telegram_links WHERE user_id = $1`, [userId]);
    return;
  }
  const d = readLocal();
  delete d.telegramLinks[userId];
  writeLocal(d);
}

export async function issueSiweNonce(key: string): Promise<string> {
  const nonce = crypto.randomBytes(16).toString("hex");
  if (hasPostgres()) {
    const db = await getPg();
    await db.query(
      `INSERT INTO proof.siwe_nonces (address, nonce, expires_at)
       VALUES ($1, $2, NOW() + INTERVAL '10 minutes')
       ON CONFLICT (address) DO UPDATE SET nonce = EXCLUDED.nonce, expires_at = EXCLUDED.expires_at`,
      [key.startsWith("0x") ? key.toLowerCase() : key, nonce]
    );
    return nonce;
  }
  const d = readLocal();
  d.nonces[key.startsWith("0x") ? key.toLowerCase() : key] = { nonce, expiresAt: Date.now() + 10 * 60_000 };
  writeLocal(d);
  return nonce;
}

export async function consumeSiweNonce(key: string, nonce: string): Promise<boolean> {
  if (hasPostgres()) {
    const db = await getPg();
    const res = await db.query(
      `DELETE FROM proof.siwe_nonces
       WHERE address = $1 AND nonce = $2 AND expires_at > NOW()
       RETURNING address`,
      [key.startsWith("0x") ? key.toLowerCase() : key, nonce]
    );
    return (res.rowCount || 0) > 0;
  }
  const d = readLocal();
  const rec = d.nonces[key.startsWith("0x") ? key.toLowerCase() : key];
  if (!rec || rec.nonce !== nonce || rec.expiresAt < Date.now()) return false;
  delete d.nonces[key.startsWith("0x") ? key.toLowerCase() : key];
  writeLocal(d);
  return true;
}

export async function recordAccount(session: UserSession): Promise<void> {
  if (!hasPostgres()) return;
  const db = await getPg();
  await db.query(
    `INSERT INTO proof.accounts (user_id, wallet_address, email, auth_method, created_at, last_seen_at)
     VALUES ($1, $2, $3, $4, NOW(), NOW())
     ON CONFLICT (user_id) DO UPDATE SET
       wallet_address = EXCLUDED.wallet_address,
       email = EXCLUDED.email,
       auth_method = EXCLUDED.auth_method,
       last_seen_at = NOW()`,
    [session.userId, session.walletAddress, session.email, session.authMethod]
  );
}

export async function recordMonitorRun(input: {
  trigger: string;
  checkedTokens: number;
  newAlerts: number;
  telegramDelivered: number;
}): Promise<void> {
  if (!hasPostgres()) return;
  const db = await getPg();
  await db.query(
    `INSERT INTO proof.monitor_runs (id, started_at, finished_at, checked_tokens, new_alerts, telegram_delivered, trigger)
     VALUES ($1, NOW(), NOW(), $2, $3, $4, $5)`,
    [crypto.randomUUID(), input.checkedTokens, input.newAlerts, input.telegramDelivered, input.trigger]
  );
}

export async function latestMonitorRun(): Promise<{ finishedAt: string; checkedTokens: number; newAlerts: number; trigger: string } | null> {
  if (!hasPostgres()) return null;
  const db = await getPg();
  const res = await db.query(
    `SELECT finished_at, checked_tokens, new_alerts, trigger
     FROM proof.monitor_runs ORDER BY finished_at DESC NULLS LAST LIMIT 1`
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    finishedAt: new Date(row.finished_at).toISOString(),
    checkedTokens: Number(row.checked_tokens),
    newAlerts: Number(row.new_alerts),
    trigger: row.trigger,
  };
}

export async function countAccounts(): Promise<number | null> {
  if (!hasPostgres()) return null;
  const db = await getPg();
  const res = await db.query(`SELECT COUNT(*)::int AS n FROM proof.accounts`);
  return Number(res.rows[0]?.n || 0);
}

export type { UserSession };
