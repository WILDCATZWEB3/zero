import { CHAINS, explorerAddressUrl, explorerTxUrl } from "./chains";
import {
  deriveMetaplexMetadataPda,
  parseMetaplexMetadataAccount,
  solanaRpcCall,
} from "./solana";
import { fetchDexScreenerToken } from "./providers";
import {
  createAlertIfNew,
  getTelegramLink,
  listWatchlist,
  markAlertDelivered,
  updateWatchlistCursor,
} from "./storage";
import { formatAlertTelegramMessage, sendTelegramMessage } from "./telegram";
import type { AlertEvent, WatchlistItem } from "./types";
import {
  alertEventId,
  isLargeTransfer,
  isSignificantLiquidityDrop,
  largeTransferPct,
  largeTransferSeverity,
  liquidityDropPct,
  liquidityDropSeverity,
} from "./monitor-events";

export interface MonitorRunResult {
  checkedTokens: number;
  newAlerts: number;
  telegramDelivered: number;
  events: AlertEvent[];
}

interface AuthoritySnapshot {
  mintAuthority: string | null;
  freezeAuthority: string | null;
  updateAuthority: string | null;
}

export function serializeAuthoritySnapshot(snap: AuthoritySnapshot): string {
  return JSON.stringify(snap);
}

export function parseAuthoritySnapshot(raw: string | null): AuthoritySnapshot | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<AuthoritySnapshot>;
    if (typeof parsed === "object" && parsed !== null && "mintAuthority" in parsed) {
      return {
        mintAuthority: parsed.mintAuthority ?? null,
        freezeAuthority: parsed.freezeAuthority ?? null,
        updateAuthority: parsed.updateAuthority ?? null,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function detectAuthorityChanges(
  previous: AuthoritySnapshot | null,
  current: AuthoritySnapshot
): { field: "mintAuthority" | "freezeAuthority" | "updateAuthority"; prev: string | null; next: string | null }[] {
  if (!previous) return [];
  const changes: { field: "mintAuthority" | "freezeAuthority" | "updateAuthority"; prev: string | null; next: string | null }[] = [];
  for (const field of ["mintAuthority", "freezeAuthority", "updateAuthority"] as const) {
    if ((previous[field] || null) !== (current[field] || null)) {
      changes.push({ field, prev: previous[field] || null, next: current[field] || null });
    }
  }
  return changes;
}

export async function runMonitorCycle(userIdFilter?: string): Promise<MonitorRunResult> {
  const watched = await listWatchlist(userIdFilter);
  const createdEvents: AlertEvent[] = [];
  let telegramDelivered = 0;

  for (const item of watched) {
    const chain = CHAINS[item.chain];
    if (!chain || chain.family !== "solana") continue;

    try {
      const metadataPda = await deriveMetaplexMetadataPda(item.address);
      const [slotRes, mintRes, metaRes, dex] = await Promise.all([
        solanaRpcCall<number>(item.chain, "getSlot", []),
        solanaRpcCall<{
          value: {
            data?: {
              parsed?: {
                info?: {
                  decimals: number;
                  supply: string;
                  mintAuthority: string | null;
                  freezeAuthority: string | null;
                };
              };
            };
          } | null;
        }>(item.chain, "getAccountInfo", [item.address, { encoding: "jsonParsed" }]),
        solanaRpcCall<{ value: { data: [string, string] } | null }>(item.chain, "getAccountInfo", [
          metadataPda,
          { encoding: "base64" },
        ]),
        fetchDexScreenerToken(item.chain, item.address),
      ]);

      const latestSlot = slotRes.result || item.lastCheckedBlock || 0;
      const mintInfo = mintRes.result?.value?.data?.parsed?.info;
      const decimals = mintInfo?.decimals ?? 6;
      const totalSupply = mintInfo ? Number(mintInfo.supply) / Math.pow(10, decimals) : 0;
      const metaB64 = metaRes.result?.value?.data?.[0];
      const metaplex = metaB64 ? parseMetaplexMetadataAccount(Buffer.from(metaB64, "base64")) : null;

      const currentAuthorities: AuthoritySnapshot = {
        mintAuthority: mintInfo?.mintAuthority ?? null,
        freezeAuthority: mintInfo?.freezeAuthority ?? null,
        updateAuthority: metaplex?.updateAuthority ?? null,
      };
      const prevAuthorities = parseAuthoritySnapshot(item.lastOwner);
      const currentLiquidityUsd = dex?.liquidityUsd ?? null;

      const candidateAlerts: Omit<AlertEvent, "id" | "createdAt">[] = [];

      // 1. Mint / Freeze / Metadata authority changes
      const authChanges = detectAuthorityChanges(prevAuthorities, currentAuthorities);
      for (const ch of authChanges) {
        const isOwnership = ch.field === "mintAuthority";
        if (isOwnership && !item.alertOwnership) continue;
        if (!isOwnership && !item.alertPermissions) continue;

        const label =
          ch.field === "mintAuthority"
            ? "Mint authority"
            : ch.field === "freezeAuthority"
              ? "Freeze authority"
              : "Metadata update authority";
        candidateAlerts.push({
          eventId: alertEventId({
            chain: item.chain,
            txHash: `slot-${latestSlot}`,
            logIndex: ch.field,
            kind: isOwnership ? "ownership" : "permission",
          }),
          userId: item.userId,
          chain: item.chain,
          tokenAddress: item.address,
          tokenSymbol: item.symbol,
          severity: ch.next ? "Critical" : "Medium",
          category: isOwnership ? "ownership_change" : "permission_change",
          title: `${label} changed`,
          detail: `${label} changed from ${ch.prev || "revoked"} to ${ch.next || "revoked"} as of slot #${latestSlot.toLocaleString()}.`,
          txHash: null,
          blockNumber: latestSlot,
          explorerUrl: explorerAddressUrl(chain, item.address),
          deliveredTelegram: false,
        });
      }

      // 2. Large holder transfers & unusual activity from recent signatures
      if (item.alertActivity && totalSupply > 0) {
        const sigsRes = await solanaRpcCall<
          { signature: string; slot: number; blockTime: number | null; err: unknown }[]
        >(item.chain, "getSignaturesForAddress", [item.address, { limit: 15 }]);
        const freshSigs = (sigsRes.result || []).filter(
          (s) => !s.err && (!item.lastCheckedBlock || s.slot > item.lastCheckedBlock)
        );

        for (const s of freshSigs.slice(0, 5)) {
          const txRes = await solanaRpcCall<{
            slot: number;
            meta?: {
              preTokenBalances?: { owner?: string; mint: string; uiTokenAmount: { uiAmount: number | null } }[];
              postTokenBalances?: { owner?: string; mint: string; uiTokenAmount: { uiAmount: number | null } }[];
            };
          }>(item.chain, "getTransaction", [
            s.signature,
            { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 },
          ]);
          const meta = txRes.result?.meta;
          if (!meta) continue;
          const deltas = new Map<string, number>();
          for (const b of (meta.preTokenBalances || []).filter((x) => x.mint === item.address)) {
            if (b.owner) deltas.set(b.owner, (deltas.get(b.owner) || 0) - (b.uiTokenAmount.uiAmount || 0));
          }
          for (const b of (meta.postTokenBalances || []).filter((x) => x.mint === item.address)) {
            if (b.owner) deltas.set(b.owner, (deltas.get(b.owner) || 0) + (b.uiTokenAmount.uiAmount || 0));
          }
          let maxDelta = 0;
          for (const d of deltas.values()) maxDelta = Math.max(maxDelta, Math.abs(d));
          const pct = largeTransferPct(maxDelta, totalSupply) ?? 0;
          if (isLargeTransfer(maxDelta, totalSupply, item.largeTransferPct)) {
            candidateAlerts.push({
              eventId: alertEventId({
                chain: item.chain,
                txHash: s.signature,
                logIndex: "0",
                kind: "large_transfer",
              }),
              userId: item.userId,
              chain: item.chain,
              tokenAddress: item.address,
              tokenSymbol: item.symbol,
              severity: largeTransferSeverity(pct),
              category: "large_transfer",
              title: `Large transfer: ${pct.toFixed(2)}% of total supply`,
              detail: `${maxDelta.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${item.symbol} moved in tx ${s.signature.slice(0, 12)}...`,
              txHash: s.signature,
              blockNumber: s.slot,
              explorerUrl: explorerTxUrl(chain, s.signature),
              deliveredTelegram: false,
            });
          }
        }
      }

      // 3. Liquidity drop >= 20%
      if (
        item.alertLiquidity &&
        isSignificantLiquidityDrop(item.lastLiquidityUsd, currentLiquidityUsd)
      ) {
        const dropPct = liquidityDropPct(item.lastLiquidityUsd, currentLiquidityUsd) ?? 0;
        candidateAlerts.push({
          eventId: alertEventId({
            chain: item.chain,
            kind: "liq_drop",
            tokenAddress: item.address,
            bucket: Math.floor(Date.now() / (6 * 3600_000)),
          }),
          userId: item.userId,
          chain: item.chain,
          tokenAddress: item.address,
          tokenSymbol: item.symbol,
          severity: liquidityDropSeverity(dropPct),
          category: "liquidity_change",
          title: `Liquidity decreased by ${dropPct.toFixed(1)}%`,
          detail: `Indexed DEX liquidity fell from $${Math.round(item.lastLiquidityUsd || 0).toLocaleString()} to $${Math.round(currentLiquidityUsd || 0).toLocaleString()}.`,
          txHash: null,
          blockNumber: latestSlot,
          explorerUrl: explorerAddressUrl(chain, item.address),
          deliveredTelegram: false,
        });
      }

      const tg = candidateAlerts.length ? await getTelegramLink(item.userId) : null;
      for (const cand of candidateAlerts) {
        const { created, alert } = await createAlertIfNew(cand);
        if (created && alert) {
          createdEvents.push(alert);
          if (tg?.linked && tg.chatId && tg.botConfigured) {
            const ok = await sendTelegramMessage(tg.chatId, formatAlertTelegramMessage(alert));
            if (ok) {
              await markAlertDelivered(alert.id);
              alert.deliveredTelegram = true;
              telegramDelivered++;
            }
          }
        }
      }

      await updateWatchlistCursor(item.id, {
        lastCheckedBlock: latestSlot,
        lastLiquidityUsd: currentLiquidityUsd,
        lastOwner: serializeAuthoritySnapshot(currentAuthorities),
      });
    } catch {
      // Keep scanning other watched tokens
    }
  }

  return {
    checkedTokens: watched.length,
    newAlerts: createdEvents.length,
    telegramDelivered,
    events: createdEvents,
  };
}

export type { WatchlistItem };
