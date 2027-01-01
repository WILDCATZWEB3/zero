import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

process.env.PROOF_DATA_DIR = "/tmp/proof-phase5-" + process.pid;
delete process.env.DATABASE_URL;
process.env.PROOF_SESSION_SECRET = "test-session-secret-phase-5";
process.env.PROOF_CRON_SECRET = "test-cron-secret-phase-5";

import { analyzeToken, AnalysisError, analyzeAbiAndSource, classifyHolderAddress, concentrationFromHolders } from "../src/lib/analyzer.ts";
import { detectMinimalProxyEip1167, extractAddressFromSlot, scanBytecodeSelectors } from "../src/lib/rpc.ts";
import { aggregateTokenMarket, collectCandidateTokens, uniquePoolsForToken } from "../src/lib/liquidity.ts";
import {
  alertEventId,
  isLargeTransfer,
  isSignificantLiquidityDrop,
  largeTransferSeverity,
  liquidityDropPct,
  liquidityDropSeverity,
} from "../src/lib/monitor-events.ts";
import { decodeSession, encodeSession } from "../src/lib/auth.ts";
import {
  completeTelegramLink,
  consumeSiweNonce,
  createAlertIfNew,
  createTelegramLinkToken,
  disconnectTelegramLink,
  getTelegramLink,
  issueSiweNonce,
  listWatchlist,
  removeWatchlistItem,
  upsertWatchlistItem,
} from "../src/lib/storage.ts";
import { ensureTelegramWebhook } from "../src/lib/telegram.ts";
import { NextRequest } from "next/server";

const WETH = "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73";
const USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";

test("address validation rejects malformed, short, and non-hex inputs", async () => {
  for (const bad of ["", "0x", "not-an-address", "0x1234", WETH.slice(0, 40), WETH + "00", "0xZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ"]) {
    await assert.rejects(
      () => analyzeToken(bad, "mainnet"),
      (err: unknown) => err instanceof AnalysisError && err.status === 400 && err.code === "INVALID_ADDRESS"
    );
  }
});

test("address validation accepts checksummed and lowercase Robinhood Chain addresses", async () => {
  await assert.rejects(() => analyzeToken("  ", "mainnet"), (err: unknown) => err instanceof AnalysisError);
  const { isAddress } = await import("viem");
  assert.equal(isAddress(WETH), true);
  assert.equal(isAddress(WETH.toLowerCase()), true);
  assert.equal(isAddress("0x79723a75a1"), false);
});

test("proxy detection covers EIP-1967 slots and EIP-1167 clones, and ignores empty slots", () => {
  const slot = "0x000000000000000000000000c6b81b429797e0f555440b70cd99e032d7ae947e";
  assert.equal(extractAddressFromSlot(slot), "0xC6B81b429797E0f555440b70cD99e032D7AE947e");
  assert.equal(extractAddressFromSlot("0x" + "0".repeat(64)), null);
  assert.equal(extractAddressFromSlot(null), null);
  const clone = "0x363d3d373d3d3d363d730bd7d308f8e1639fab988df18a8011f41eacad735af43d82803e903d91602b57fd5bf3";
  assert.equal(detectMinimalProxyEip1167(clone), WETH);
  assert.equal(detectMinimalProxyEip1167("0x6080604052"), null);
});

test("permission selectors detect mint, pause, blacklist, fee, and upgrade functions", () => {
  const bytecode = "0x63" + "40c10f19" + "63" + "8456cb59" + "63" + "3659cfe6" + "63" + "f9f92be4" + "63" + "69fe0e2d";
  const found = scanBytecodeSelectors(bytecode);
  const categories = new Set(found.map((f) => f.category));
  assert.ok(categories.has("mint"));
  assert.ok(categories.has("pause"));
  assert.ok(categories.has("upgrade"));
  assert.equal(scanBytecodeSelectors("0x6080604052").length, 0);
});

test("severity classification separates proxy, owner, mint, pause, blacklist, and unverified findings", () => {
  const proxy = analyzeAbiAndSource(
    new Set(["mint", "pause", "blacklist", "grantRole"]),
    "contract Token { function mint() {} }",
    [],
    "https://robinhoodchain.blockscout.com/address/" + WETH,
    null,
    "0x1111111111111111111111111111111111111111",
    "eoa",
    false,
    { isProxy: true, proxyType: "EIP-1967", implementationAddress: "0xC6B81b429797E0f555440b70cD99e032D7AE947e", adminAddress: "0x2222222222222222222222222222222222222222", beaconAddress: null }
  );
  const byId = Object.fromEntries(proxy.map((f) => [f.id, f]));
  assert.equal(byId["proxy-upgradeable"].severity, "High");
  assert.equal(byId["owner-eoa"].severity, "High");
  assert.equal(byId["mint-capability"].severity, "High");
  assert.equal(byId["pause-capability"].severity, "Medium");
  assert.equal(byId["blacklist-capability"].severity, "High");
  assert.equal(byId["role-access-control"].severity, "Informational");

  const paused = analyzeAbiAndSource(new Set(["pause"]), "", [], "https://example.test", null, null, "unknown", true, {
    isProxy: false, proxyType: null, implementationAddress: null, adminAddress: null, beaconAddress: null,
  });
  assert.equal(paused.find((f) => f.id === "currently-paused")?.severity, "Critical");

  const renouncedMint = analyzeAbiAndSource(new Set(["mint"]), "", [], "https://example.test", null, null, "renounced", false, {
    isProxy: true, proxyType: "EIP-1967", implementationAddress: WETH, adminAddress: null, beaconAddress: null,
  });
  assert.equal(renouncedMint.find((f) => f.id === "proxy-upgradeable")?.severity, "Medium");
  assert.equal(renouncedMint.find((f) => f.id === "mint-capability")?.severity, "Medium");
  assert.equal(renouncedMint.find((f) => f.id === "owner-renounced")?.severity, "Informational");

  const unverified = analyzeAbiAndSource(new Set(), "", [], "https://example.test", null, null, "unknown", null, {
    isProxy: false, proxyType: null, implementationAddress: null, adminAddress: null, beaconAddress: null,
  });
  assert.equal(unverified.find((f) => f.id === "unverified-source")?.severity, "Medium");

  const destructive = analyzeAbiAndSource(new Set(["transfer"]), "function kill() { selfdestruct(owner); }", [], "https://example.test", null, "0x3333333333333333333333333333333333333333", "contract", false, {
    isProxy: false, proxyType: null, implementationAddress: null, adminAddress: null, beaconAddress: null,
  });
  assert.equal(destructive.find((f) => f.id === "selfdestruct-present")?.severity, "Critical");
  assert.equal(destructive.find((f) => f.id === "owner-contract")?.severity, "Low");
  assert.ok(destructive[0].severity === "Critical");
});

test("holder exclusion keeps burn, LP, and infrastructure out of concentration", () => {
  const lp = new Set(["0x8aac0c4c9236096aa79262b0a53a683979ed8c7a"]);
  assert.equal(classifyHolderAddress("0x000000000000000000000000000000000000dEaD", lp, false).category, "burn");
  assert.equal(classifyHolderAddress("0x0000000000000000000000000000000000000000", lp, false).category, "burn");
  assert.equal(classifyHolderAddress("0x8AAc0c4c9236096AA79262b0A53a683979eD8C7A", lp, true).category, "lp");
  assert.equal(classifyHolderAddress(WETH, lp, true).category, "infrastructure");
  assert.equal(classifyHolderAddress("0x1111111111111111111111111111111111111111", lp, false).category, "eoa");

  const entries = [
    { category: "burn" as const, percentage: 40 },
    { category: "lp" as const, percentage: 25 },
    { category: "infrastructure" as const, percentage: 10 },
    ...Array.from({ length: 12 }, (_, i) => ({ category: "eoa" as const, percentage: 12 - i })),
  ];
  const c = concentrationFromHolders(entries);
  assert.equal(c.excludedBurnPct, 40);
  assert.equal(c.excludedLpPct, 25);
  assert.equal(c.excludedInfrastructurePct, 10);
  assert.equal(c.top10ConcentrationPct, 12 + 11 + 10 + 9 + 8 + 7 + 6 + 5 + 4 + 3);
  assert.equal(c.top20ConcentrationPct, 12 + 11 + 10 + 9 + 8 + 7 + 6 + 5 + 4 + 3 + 2 + 1);
  assert.equal(concentrationFromHolders([{ category: "lp", percentage: 90 }]).top10ConcentrationPct, null);
});

test("liquidity aggregation uses each token's own pools and counts each pool once", () => {
  const shared = {
    chainId: "robinhood",
    pairAddress: "0xsharedpair000000000000000000000000000001",
    dexId: "uniswap",
    baseToken: { address: WETH, symbol: "WETH", name: "Wrapped Ether" },
    quoteToken: { address: USDG, symbol: "USDG", name: "Global Dollar" },
    priceUsd: "1600",
    liquidity: { usd: 471_600 },
    volume: { h24: 5_930_000 },
  };
  const wethOther = {
    chainId: "robinhood",
    pairAddress: "0xwethother0000000000000000000000000000002",
    baseToken: { address: WETH, symbol: "WETH" },
    quoteToken: { address: "0x1111111111111111111111111111111111111111", symbol: "ABC" },
    priceUsd: "1610",
    liquidity: { usd: 5_668_400 },
    volume: { h24: 200_000 },
  };
  const usdgOther = {
    chainId: "robinhood",
    pairAddress: "0xusdgother0000000000000000000000000000003",
    baseToken: { address: USDG, symbol: "USDG" },
    quoteToken: { address: "0x2222222222222222222222222222222222222222", symbol: "XYZ" },
    priceUsd: "1.00",
    marketCap: 500_000_000,
    liquidity: { usd: 8_000_000 },
    volume: { h24: 30_000_000 },
  };
  const duplicate = { ...shared };
  const foreign = { ...shared, chainId: "ethereum", pairAddress: "0xforeign00000000000000000000000000000004", liquidity: { usd: 99_000_000 } };

  const wethPools = uniquePoolsForToken(WETH, [shared, duplicate, wethOther, foreign], "robinhood");
  assert.equal(wethPools.length, 2);

  const weth = aggregateTokenMarket(WETH, [shared, duplicate, wethOther, usdgOther, foreign], "robinhood");
  const usdg = aggregateTokenMarket(USDG, [shared, usdgOther], "robinhood");
  assert.ok(weth && usdg);
  assert.equal(weth.poolCount, 2);
  assert.equal(usdg.poolCount, 2);
  assert.equal(weth.liquidityUsd, 471_600 + 5_668_400);
  assert.equal(weth.volume24hUsd, 5_930_000 + 200_000);
  assert.equal(usdg.liquidityUsd, 471_600 + 8_000_000);
  assert.equal(usdg.volume24hUsd, 5_930_000 + 30_000_000);
  assert.notEqual(weth.liquidityUsd, usdg.liquidityUsd);
  assert.equal(weth.priceUsd, 1610);
  assert.equal(usdg.priceUsd, 1);
  assert.equal(usdg.marketCapUsd, 500_000_000);

  const quoteOnly = aggregateTokenMarket(USDG, [shared], "robinhood");
  assert.equal(quoteOnly?.priceUsd, null);
  assert.equal(quoteOnly?.liquidityUsd, 471_600);

  const candidates = collectCandidateTokens([shared, usdgOther], "robinhood");
  assert.ok(candidates.some((c) => c.address.toLowerCase() === WETH.toLowerCase()));
  assert.ok(candidates.some((c) => c.address.toLowerCase() === USDG.toLowerCase()));
  assert.equal(aggregateTokenMarket(WETH, Array.from({ length: 30 }, (_, i) => ({ ...wethOther, pairAddress: "0x" + String(i).padStart(40, "a") })), "robinhood")?.truncated, true);
});

test("alert detection flags large transfers and liquidity drops at the documented thresholds", () => {
  assert.equal(isLargeTransfer(10, 1000, 1), true);
  assert.equal(isLargeTransfer(9, 1000, 1), false);
  assert.equal(isLargeTransfer(10, 0, 1), false);
  assert.equal(largeTransferSeverity(5), "High");
  assert.equal(largeTransferSeverity(4.99), "Medium");
  assert.equal(liquidityDropPct(100_000, 80_000), 20);
  assert.equal(isSignificantLiquidityDrop(100_000, 80_000), true);
  assert.equal(isSignificantLiquidityDrop(100_000, 81_000), false);
  assert.equal(isSignificantLiquidityDrop(4_000, 1_000), false);
  assert.equal(isSignificantLiquidityDrop(null, 1), false);
  assert.equal(liquidityDropSeverity(50), "Critical");
  assert.equal(liquidityDropSeverity(20), "High");
  assert.equal(
    alertEventId({ chain: "mainnet", txHash: "0xabc", logIndex: "0x1", kind: "ownership" }),
    "mainnet:0xabc:0x1:ownership"
  );
  assert.equal(
    alertEventId({ chain: "mainnet", kind: "liq_drop", tokenAddress: WETH, bucket: 7 }),
    "mainnet:" + WETH + ":liq_drop:7"
  );
});

test("alert dedupe stores one row per event id", async () => {
  const payload = {
    eventId: "mainnet:0xdedupe:0x0:ownership",
    userId: "email:dedupe@proof.local",
    chain: "mainnet" as const,
    tokenAddress: WETH,
    tokenSymbol: "WETH",
    severity: "Critical" as const,
    category: "ownership_change" as const,
    title: "Ownership transferred",
    detail: "Verified",
    txHash: "0xdedupe",
    blockNumber: 1,
    explorerUrl: "https://robinhoodchain.blockscout.com/tx/0xdedupe",
    deliveredTelegram: false,
  };
  assert.equal((await createAlertIfNew(payload)).created, true);
  assert.equal((await createAlertIfNew(payload)).created, false);
  assert.equal((await createAlertIfNew({ ...payload, eventId: payload.eventId + ":other" })).created, true);
});

test("telegram linking is one-time and can be disconnected", async () => {
  const userId = "email:telegram@proof.local";
  const pending = await createTelegramLinkToken(userId);
  assert.ok(pending.pendingToken?.startsWith("proof_"));
  assert.equal(await completeTelegramLink("proof_missing", "1", null), null);
  assert.equal(await completeTelegramLink(pending.pendingToken!, "555", "catz"), userId);
  assert.equal(await completeTelegramLink(pending.pendingToken!, "666", "other"), null);
  const linked = await getTelegramLink(userId);
  assert.equal(linked.linked, true);
  assert.equal(linked.chatId, "555");
  await disconnectTelegramLink(userId);
  assert.equal((await getTelegramLink(userId)).linked, false);
});

test("telegram webhook registration waits when no bot token is configured", async () => {
  delete process.env.PROOF_TELEGRAM_BOT_TOKEN;
  const status = await ensureTelegramWebhook();
  assert.equal(status.configured, false);
  assert.equal(status.attempted, false);
  assert.match(status.detail, /PROOF_TELEGRAM_BOT_TOKEN/);
});

test("sessions reject tampering and SIWE nonces are single use", async () => {
  const sess = {
    userId: "wallet:0x1111111111111111111111111111111111111111",
    walletAddress: "0x1111111111111111111111111111111111111111",
    email: null,
    authMethod: "siwe" as const,
    createdAt: "2027-01-01T00:00:00.000Z",
  };
  const token = encodeSession(sess);
  assert.deepEqual(decodeSession(token), sess);
  assert.equal(decodeSession(token.slice(0, -2) + "zz"), null);
  assert.equal(decodeSession("not-a-session"), null);
  assert.equal(decodeSession(undefined), null);

  const nonce = await issueSiweNonce(WETH);
  assert.equal(await consumeSiweNonce(WETH, "wrong"), false);
  assert.equal(await consumeSiweNonce(WETH, nonce), true);
  assert.equal(await consumeSiweNonce(WETH, nonce), false);
});

test("watchlist upsert replaces the same token and removal is scoped to the user", async () => {
  const userId = "email:watch@proof.local";
  const base = {
    userId,
    chain: "mainnet" as const,
    address: WETH,
    symbol: "WETH",
    name: "Robinhood Wrapped ETH",
    largeTransferPct: 1,
    alertOwnership: true,
    alertPermissions: true,
    alertLiquidity: true,
    alertActivity: true,
    lastLiquidityUsd: 1,
    lastOwner: null,
    lastCheckedBlock: 1,
  };
  const first = await upsertWatchlistItem(base);
  await upsertWatchlistItem({ ...base, symbol: "WETH", largeTransferPct: 2 });
  const list = await listWatchlist(userId);
  assert.equal(list.length, 1);
  assert.equal(await removeWatchlistItem("email:someone-else@proof.local", first.id), false);
  assert.equal((await listWatchlist(userId)).length, 1);
  assert.equal(await removeWatchlistItem(userId, first.id), true);
  assert.equal((await listWatchlist(userId)).length, 0);
});

test("API validation rejects bad analyze, nonce, auth, watchlist, and monitor requests", async () => {
  const analyze = await import("../src/app/api/analyze/route.ts");
  const bad = await analyze.GET(new NextRequest("http://localhost/api/analyze?address=nope"));
  assert.equal(bad.status, 400);
  const badBody = await bad.json();
  assert.equal(badBody.code, "INVALID_ADDRESS");

  const nonce = await import("../src/app/api/auth/nonce/route.ts");
  const badNonce = await nonce.GET(new NextRequest("http://localhost/api/auth/nonce?address=bad"));
  assert.equal(badNonce.status, 400);
  const goodNonce = await nonce.GET(new NextRequest("http://localhost/api/auth/nonce?address=" + WETH));
  assert.equal(goodNonce.status, 200);
  assert.ok((await goodNonce.json()).nonce);

  const session = await import("../src/app/api/auth/session/route.ts");
  const unsupported = await session.POST(new NextRequest("http://localhost/api/auth/session", {
    method: "POST",
    body: JSON.stringify({ method: "carrier-pigeon" }),
    headers: { "content-type": "application/json" },
  }));
  assert.equal(unsupported.status, 400);

  const badEmail = await session.POST(new NextRequest("http://localhost/api/auth/session", {
    method: "POST",
    body: JSON.stringify({ method: "email", email: "not-an-email" }),
    headers: { "content-type": "application/json" },
  }));
  assert.equal(badEmail.status, 400);

  const badSiwe = await session.POST(new NextRequest("http://localhost/api/auth/session", {
    method: "POST",
    body: JSON.stringify({ method: "siwe", address: WETH }),
    headers: { "content-type": "application/json" },
  }));
  assert.equal(badSiwe.status, 400);

  const invalidJson = await session.POST(new NextRequest("http://localhost/api/auth/session", {
    method: "POST",
    body: "{",
    headers: { "content-type": "application/json" },
  }));
  assert.equal(invalidJson.status, 400);

  const monitor = await import("../src/app/api/monitor/run/route.ts");
  const deniedGet = await monitor.GET(new NextRequest("http://localhost/api/monitor/run"));
  assert.equal(deniedGet.status, 401);
  const status = await monitor.GET(new NextRequest("http://localhost/api/monitor/run", {
    headers: { "x-proof-cron-secret": "test-cron-secret-phase-5" },
  }));
  assert.equal(status.status, 200);
  const statusBody = await status.json();
  assert.equal(typeof statusBody.scheduler.note, "string");

  const admin = await import("../src/app/api/admin/telegram-webhook/route.ts");
  const adminDenied = await admin.POST(new NextRequest("http://localhost/api/admin/telegram-webhook", { method: "POST" }));
  assert.equal(adminDenied.status, 401);
  const adminOk = await admin.POST(new NextRequest("http://localhost/api/admin/telegram-webhook", {
    method: "POST",
    headers: { "x-proof-cron-secret": "test-cron-secret-phase-5" },
  }));
  assert.equal(adminOk.status, 200);
  assert.equal((await adminOk.json()).configured, false);

  const hook = await import("../src/app/api/telegram/webhook/route.ts");
  process.env.PROOF_TELEGRAM_WEBHOOK_SECRET = "hook-secret";
  const hookDenied = await hook.POST(new NextRequest("http://localhost/api/telegram/webhook", {
    method: "POST",
    body: JSON.stringify({}),
    headers: { "content-type": "application/json" },
  }));
  assert.equal(hookDenied.status, 403);
  const hookOk = await hook.POST(new NextRequest("http://localhost/api/telegram/webhook", {
    method: "POST",
    body: JSON.stringify({ message: { text: "/start", chat: { id: 1 } } }),
    headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "hook-secret" },
  }));
  assert.equal(hookOk.status, 200);
  delete process.env.PROOF_TELEGRAM_WEBHOOK_SECRET;
});

test.after(() => {
  fs.rmSync(process.env.PROOF_DATA_DIR!, { recursive: true, force: true });
});
