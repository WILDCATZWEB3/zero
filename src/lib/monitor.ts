import { formatUnits, type Address, type Hex } from "viem";
import { CHAINS, explorerAddressUrl, explorerTxUrl } from "./chains";
import {
  EVENT_TOPICS,
  extractAddressFromSlot,
  getClient,
  safeReadContract,
} from "./rpc";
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

export async function runMonitorCycle(userIdFilter?: string): Promise<MonitorRunResult> {
  const watched = await listWatchlist(userIdFilter);
  const createdEvents: AlertEvent[] = [];
  let telegramDelivered = 0;

  for (const item of watched) {
    const chain = CHAINS[item.chain];
    const client = getClient(item.chain);
    try {
      const latestBlock = Number(await client.getBlockNumber());
      const fromBlock = item.lastCheckedBlock
        ? Math.max(latestBlock - 8_000, item.lastCheckedBlock + 1)
        : Math.max(0, latestBlock - 4_000);

      const address = item.address as Address;
      const [decimalsRead, supplyRead, ownerRead, dex] = await Promise.all([
        safeReadContract<number>(client, address, "decimals"),
        safeReadContract<bigint>(client, address, "totalSupply"),
        safeReadContract<Address>(client, address, "owner"),
        fetchDexScreenerToken(item.chain, item.address),
      ]);

      const decimals = decimalsRead ?? 18;
      const totalSupply = supplyRead ? Number(formatUnits(supplyRead, decimals)) : 0;
      const currentLiquidityUsd = dex?.pools?.length
        ? dex.pools.reduce((s, p) => s + (p.liquidityUsd || 0), 0)
        : null;

      const candidateAlerts: Omit<AlertEvent, "id" | "createdAt">[] = [];

      // 1. Check security & governance event logs onchain
      if (fromBlock <= latestBlock) {
        const topicsToWatch = [
          ...(item.alertOwnership ? [EVENT_TOPICS.OwnershipTransferred] : []),
          ...(item.alertPermissions
            ? [
                EVENT_TOPICS.RoleGranted,
                EVENT_TOPICS.RoleRevoked,
                EVENT_TOPICS.Paused,
                EVENT_TOPICS.Unpaused,
                EVENT_TOPICS.Upgraded,
              ]
            : []),
        ];

        if (topicsToWatch.length > 0) {
          const logs = await client
            .request({
              method: "eth_getLogs",
              params: [
                {
                  address,
                  fromBlock: `0x${fromBlock.toString(16)}` as Hex,
                  toBlock: `0x${latestBlock.toString(16)}` as Hex,
                  topics: [topicsToWatch],
                },
              ],
            })
            .catch(() => []);

          for (const l of Array.isArray(logs) ? logs : []) {
            const topic0 = l.topics?.[0]?.toLowerCase();
            const txHash = l.transactionHash || "";
            const logIndex = l.logIndex || "0x0";
            const blockNum = parseInt(l.blockNumber || "0x0", 16);

            if (topic0 === EVENT_TOPICS.OwnershipTransferred.toLowerCase()) {
              const prev = extractAddressFromSlot(l.topics?.[1] as Hex) || "0x0";
              const next = extractAddressFromSlot(l.topics?.[2] as Hex) || "0x0";
              candidateAlerts.push({
                eventId: `${item.chain}:${txHash}:${logIndex}:ownership`,
                userId: item.userId,
                chain: item.chain,
                tokenAddress: item.address,
                tokenSymbol: item.symbol,
                severity: "Critical",
                category: "ownership_change",
                title: "Contract ownership transferred",
                detail: `Ownership changed from ${prev} to ${next} at block #${blockNum.toLocaleString()}.`,
                txHash,
                blockNumber: blockNum,
                explorerUrl: explorerTxUrl(chain, txHash),
                deliveredTelegram: false,
              });
            } else if (
              topic0 === EVENT_TOPICS.RoleGranted.toLowerCase() ||
              topic0 === EVENT_TOPICS.RoleRevoked.toLowerCase()
            ) {
              const granted = topic0 === EVENT_TOPICS.RoleGranted.toLowerCase();
              const account = extractAddressFromSlot(l.topics?.[2] as Hex) || "unknown";
              candidateAlerts.push({
                eventId: `${item.chain}:${txHash}:${logIndex}:role`,
                userId: item.userId,
                chain: item.chain,
                tokenAddress: item.address,
                tokenSymbol: item.symbol,
                severity: "High",
                category: "permission_change",
                title: granted ? "Privileged role granted" : "Privileged role revoked",
                detail: `Account ${account} had an AccessControl role ${granted ? "granted" : "revoked"} at block #${blockNum.toLocaleString()}.`,
                txHash,
                blockNumber: blockNum,
                explorerUrl: explorerTxUrl(chain, txHash),
                deliveredTelegram: false,
              });
            } else if (
              topic0 === EVENT_TOPICS.Paused.toLowerCase() ||
              topic0 === EVENT_TOPICS.Unpaused.toLowerCase()
            ) {
              const paused = topic0 === EVENT_TOPICS.Paused.toLowerCase();
              candidateAlerts.push({
                eventId: `${item.chain}:${txHash}:${logIndex}:pause`,
                userId: item.userId,
                chain: item.chain,
                tokenAddress: item.address,
                tokenSymbol: item.symbol,
                severity: paused ? "Critical" : "Medium",
                category: "permission_change",
                title: paused ? "Token transfers PAUSED" : "Token transfers unpaused",
                detail: `Contract emitted ${paused ? "Paused" : "Unpaused"} at block #${blockNum.toLocaleString()}.`,
                txHash,
                blockNumber: blockNum,
                explorerUrl: explorerTxUrl(chain, txHash),
                deliveredTelegram: false,
              });
            } else if (topic0 === EVENT_TOPICS.Upgraded.toLowerCase()) {
              const impl = extractAddressFromSlot(l.topics?.[1] as Hex) || "unknown";
              candidateAlerts.push({
                eventId: `${item.chain}:${txHash}:${logIndex}:upgraded`,
                userId: item.userId,
                chain: item.chain,
                tokenAddress: item.address,
                tokenSymbol: item.symbol,
                severity: "Critical",
                category: "permission_change",
                title: "Proxy implementation upgraded",
                detail: `Contract upgraded implementation to ${impl} at block #${blockNum.toLocaleString()}.`,
                txHash,
                blockNumber: blockNum,
                explorerUrl: explorerTxUrl(chain, txHash),
                deliveredTelegram: false,
              });
            }
          }
        }

        // 2. Large holder transfers
        if (item.alertActivity && totalSupply > 0) {
          const transferLogs = await client
            .request({
              method: "eth_getLogs",
              params: [
                {
                  address,
                  fromBlock: `0x${fromBlock.toString(16)}` as Hex,
                  toBlock: `0x${latestBlock.toString(16)}` as Hex,
                  topics: [EVENT_TOPICS.Transfer],
                },
              ],
            })
            .catch(() => []);

          for (const l of (Array.isArray(transferLogs) ? transferLogs : []).slice(-200)) {
            const rawVal = l.data && l.data !== "0x" ? BigInt(l.data) : 0n;
            const amount = Number(formatUnits(rawVal, decimals));
            const pct = largeTransferPct(amount, totalSupply) ?? 0;
            if (isLargeTransfer(amount, totalSupply, item.largeTransferPct)) {
              const txHash = l.transactionHash || "";
              const logIndex = l.logIndex || "0x0";
              const blockNum = parseInt(l.blockNumber || "0x0", 16);
              const from = extractAddressFromSlot(l.topics?.[1] as Hex) || "0x0";
              const to = extractAddressFromSlot(l.topics?.[2] as Hex) || "0x0";
              candidateAlerts.push({
                eventId: `${item.chain}:${txHash}:${logIndex}:large_transfer`,
                userId: item.userId,
                chain: item.chain,
                tokenAddress: item.address,
                tokenSymbol: item.symbol,
                severity: largeTransferSeverity(pct),
                category: "large_transfer",
                title: `Large transfer: ${pct.toFixed(2)}% of total supply`,
                detail: `${amount.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${item.symbol} moved from ${from.slice(0, 6)}...${from.slice(-4)} to ${to.slice(0, 6)}...${to.slice(-4)}.`,
                txHash,
                blockNumber: blockNum,
                explorerUrl: explorerTxUrl(chain, txHash),
                deliveredTelegram: false,
              });
            }
          }
        }
      }

      // 3. Liquidity drop >= 20%
      if (
        item.alertLiquidity &&
        item.lastLiquidityUsd !== null &&
        item.lastLiquidityUsd > 5_000 &&
        currentLiquidityUsd !== null
      ) {
        const dropPct = liquidityDropPct(item.lastLiquidityUsd, currentLiquidityUsd) ?? 0;
        if (isSignificantLiquidityDrop(item.lastLiquidityUsd, currentLiquidityUsd)) {
          candidateAlerts.push({
            eventId: `${item.chain}:${item.address}:liq_drop:${Math.floor(Date.now() / (6 * 3600_000))}`,
            userId: item.userId,
            chain: item.chain,
            tokenAddress: item.address,
            tokenSymbol: item.symbol,
            severity: liquidityDropSeverity(dropPct),
            category: "liquidity_change",
            title: `Liquidity decreased by ${dropPct.toFixed(1)}%`,
            detail: `Indexed DEX liquidity fell from $${Math.round(item.lastLiquidityUsd).toLocaleString()} to $${Math.round(currentLiquidityUsd).toLocaleString()}.`,
            txHash: null,
            blockNumber: latestBlock,
            explorerUrl: explorerAddressUrl(chain, item.address),
            deliveredTelegram: false,
          });
        }
      }

      // Persist & dispatch verified deduplicated alerts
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
        lastCheckedBlock: latestBlock,
        lastLiquidityUsd: currentLiquidityUsd,
        lastOwner: ownerRead || item.lastOwner,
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
