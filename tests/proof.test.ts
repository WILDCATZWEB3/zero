import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

// Isolate test storage directory
process.env.PROOF_DATA_DIR = "/tmp/proof-test-data-" + process.pid;
delete process.env.DATABASE_URL;

import { resolveChain, explorerAddressUrl, explorerTxUrl } from "../src/lib/chains.ts";
import {
  extractAddressFromSlot,
  detectMinimalProxyEip1167,
  scanBytecodeSelectors,
} from "../src/lib/rpc.ts";
import { classifyHolderAddress } from "../src/lib/analyzer.ts";
import { encodeSession, decodeSession } from "../src/lib/auth.ts";
import {
  createAlertIfNew,
  createTelegramLinkToken,
  completeTelegramLink,
  getTelegramLink,
  upsertWatchlistItem,
  listWatchlist,
} from "../src/lib/storage.ts";

test("chain configuration resolves Robinhood Chain Mainnet (4663) and Testnet (46630)", () => {
  const main = resolveChain("mainnet");
  assert.equal(main.id, 4663);
  assert.equal(main.rpcUrl, "https://rpc.mainnet.chain.robinhood.com");
  assert.equal(
    explorerAddressUrl(main, "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73"),
    "https://robinhoodchain.blockscout.com/address/0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73"
  );

  const testnet = resolveChain("46630");
  assert.equal(testnet.id, 46630);
  assert.equal(testnet.rpcUrl, "https://rpc.testnet.chain.robinhood.com");
  assert.equal(
    explorerTxUrl(testnet, "0xabc"),
    "https://explorer.testnet.chain.robinhood.com/tx/0xabc"
  );
});

test("EIP-1967 slot extraction and EIP-1167 minimal proxy detection", () => {
  const slot = "0x000000000000000000000000c6b81b429797e0f555440b70cd99e032d7ae947e";
  assert.equal(extractAddressFromSlot(slot), "0xC6B81b429797E0f555440b70cD99e032D7AE947e");
  assert.equal(extractAddressFromSlot("0x0000000000000000000000000000000000000000000000000000000000000000"), null);

  const cloneCode = "0x363d3d373d3d3d363d730bd7d308f8e1639fab988df18a8011f41eacad735af43d82803e903d91602b57fd5bf3";
  assert.equal(detectMinimalProxyEip1167(cloneCode), "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73");
});

test("bytecode 4-byte selector scanner detects privileged functions", () => {
  // PUSH4 mint(address,uint256) (40c10f19) + PUSH4 pause() (8456cb59) + PUSH4 upgradeTo(address) (3659cfe6)
  const sampleBytecode = "0x60806040526340c10f191461001057638456cb591461002057633659cfe61461003057";
  const found = scanBytecodeSelectors(sampleBytecode);
  const categories = new Set(found.map((f) => f.category));
  assert.ok(categories.has("mint"));
  assert.ok(categories.has("pause"));
  assert.ok(categories.has("upgrade"));
});

test("holder classification separates burn, LP, infrastructure contracts, and EOAs", () => {
  const lpSet = new Set(["0x8aac0c4c9236096aa79262b0a53a683979ed8c7a"]);
  assert.equal(
    classifyHolderAddress("0x000000000000000000000000000000000000dEaD", lpSet, false).category,
    "burn"
  );
  assert.equal(
    classifyHolderAddress("0x8AAc0c4c9236096AA79262b0A53a683979eD8C7A", lpSet, true).category,
    "lp"
  );
  assert.equal(
    classifyHolderAddress("0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73", lpSet, true).category,
    "infrastructure"
  );
  assert.equal(
    classifyHolderAddress("0x1111111111111111111111111111111111111111", lpSet, false).category,
    "eoa"
  );
});

test("session HMAC signing verifies intact tokens and rejects tampered tokens", () => {
  const sess = {
    userId: "wallet:0x1111111111111111111111111111111111111111",
    walletAddress: "0x1111111111111111111111111111111111111111",
    email: null,
    authMethod: "siwe" as const,
    createdAt: new Date().toISOString(),
  };
  const token = encodeSession(sess);
  const decoded = decodeSession(token);
  assert.deepEqual(decoded, sess);
  assert.equal(decodeSession(token + "x"), null);
});

test("watchlist, alert event deduplication, and Telegram deep-link completion", async () => {
  const userId = "email:test@proof.local";
  await upsertWatchlistItem({
    userId,
    chain: "mainnet",
    address: "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73",
    symbol: "WETH",
    name: "Robinhood Wrapped ETH",
    largeTransferPct: 1,
    alertOwnership: true,
    alertPermissions: true,
    alertLiquidity: true,
    alertActivity: true,
    lastLiquidityUsd: 400000,
    lastOwner: null,
    lastCheckedBlock: 151000000,
  });
  const list = await listWatchlist(userId);
  assert.equal(list.length, 1);

  const alertPayload = {
    eventId: "mainnet:0xtx1:0x0:ownership",
    userId,
    chain: "mainnet" as const,
    tokenAddress: "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73",
    tokenSymbol: "WETH",
    severity: "Critical" as const,
    category: "ownership_change" as const,
    title: "Ownership transferred",
    detail: "Verified onchain ownership transfer",
    txHash: "0xtx1",
    blockNumber: 151000001,
    explorerUrl: "https://robinhoodchain.blockscout.com/tx/0xtx1",
    deliveredTelegram: false,
  };
  const first = await createAlertIfNew(alertPayload);
  const second = await createAlertIfNew(alertPayload);
  assert.equal(first.created, true);
  assert.equal(second.created, false);

  const pending = await createTelegramLinkToken(userId);
  assert.ok(pending.pendingToken?.startsWith("proof_"));
  const matchedUser = await completeTelegramLink(pending.pendingToken!, "123456789", "proof_tester");
  assert.equal(matchedUser, userId);
  const linked = await getTelegramLink(userId);
  assert.equal(linked.linked, true);
  assert.equal(linked.chatId, "123456789");

  fs.rmSync(process.env.PROOF_DATA_DIR!, { recursive: true, force: true });
});
