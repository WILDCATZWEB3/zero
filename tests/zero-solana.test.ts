import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import bs58 from "bs58";
import { NextRequest } from "next/server";

process.env.ZERO_DATA_DIR = "/tmp/zero-solana-test-" + process.pid;
delete process.env.DATABASE_URL;
process.env.ZERO_SESSION_SECRET = "zero-test-session-secret";
process.env.ZERO_CRON_SECRET = "zero-test-cron-secret";

import { CHAINS, explorerAddressUrl, explorerTokenUrl, explorerTxUrl, resolveChain, VISIBLE_CHAINS } from "../src/lib/chains.ts";
import {
  deriveMetaplexMetadataPda,
  derivePumpFunBondingCurvePda,
  isValidSolanaAddress,
  normalizeSolanaAddress,
  parseMetaplexMetadataAccount,
  parsePumpFunBondingCurve,
  verifySolanaSignature,
} from "../src/lib/solana.ts";
import {
  AnalysisError,
  analyzeToken,
  classifySolanaHolder,
  concentrationFromHolders,
  evaluateSolanaSecurityFindings,
  parseToken2022Extensions,
} from "../src/lib/analyzer.ts";
import { aggregateTokenMarket, collectCandidateTokens, uniquePoolsForToken } from "../src/lib/liquidity.ts";
import { detectAuthorityChanges, parseAuthoritySnapshot, serializeAuthoritySnapshot } from "../src/lib/monitor.ts";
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
import { ensureTelegramWebhook, formatAlertTelegramMessage } from "../src/lib/telegram.ts";

const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const JUP = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const PYUSD = "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo";

test("chain registry defaults to Solana, exposes Solscan URLs, and keeps Robinhood hidden", () => {
  const sol = resolveChain();
  assert.equal(sol.key, "solana");
  assert.equal(sol.family, "solana");
  assert.equal(explorerTokenUrl(sol, BONK), "https://solscan.io/token/" + BONK);
  assert.equal(explorerAddressUrl(sol, BONK), "https://solscan.io/account/" + BONK);
  assert.equal(explorerTxUrl(sol, "5sig"), "https://solscan.io/tx/5sig");

  const dev = resolveChain("devnet");
  assert.equal(dev.key, "solana-devnet");
  assert.equal(explorerTokenUrl(dev, BONK), "https://solscan.io/token/" + BONK + "?cluster=devnet");

  assert.deepEqual(VISIBLE_CHAINS, ["solana", "solana-devnet"]);
  assert.equal(CHAINS["robinhood-mainnet"].hidden, true);
});

test("Solana address validation accepts 32-byte base58 pubkeys and rejects EVM or malformed input", async () => {
  assert.equal(isValidSolanaAddress(BONK), true);
  assert.equal(isValidSolanaAddress(JUP), true);
  assert.equal(isValidSolanaAddress(PYUSD), true);
  assert.equal(normalizeSolanaAddress("  " + BONK + "  "), BONK);

  for (const bad of ["", "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73", "short", "0OIl".repeat(10), "not-valid-base58!!!"]) {
    assert.equal(isValidSolanaAddress(bad), false);
    await assert.rejects(
      () => analyzeToken(bad, "solana"),
      (err: unknown) => err instanceof AnalysisError && err.status === 400 && err.code === "INVALID_ADDRESS"
    );
  }
});

test("Metaplex Metadata PDA and Pump.fun Bonding Curve PDA derive deterministically", async () => {
  const metaPda = await deriveMetaplexMetadataPda(BONK);
  assert.equal(metaPda, "FDZZbyY9XGpL3CNKUZxLk3wFTTQYL3TkDiDzqxrizcPN");

  const bcPda = await derivePumpFunBondingCurvePda(BONK);
  assert.equal(isValidSolanaAddress(bcPda), true);
});

test("Metaplex Token Metadata binary parser decodes name, symbol, uri, updateAuthority, and isMutable", () => {
  const writeStr = (s: string) => {
    const b = Buffer.from(s, "utf8");
    const len = Buffer.alloc(4);
    len.writeUInt32LE(b.length, 0);
    return Buffer.concat([len, b]);
  };
  const updateAuth = Buffer.from(bs58.decode(JUP));
  const mintBytes = Buffer.from(bs58.decode(BONK));
  const buf = Buffer.concat([
    Buffer.from([4]), // key
    updateAuth,
    mintBytes,
    writeStr("Bonk\0\0"),
    writeStr("BONK\0"),
    writeStr("https://example.test/bonk.json"),
    Buffer.from([0, 0]), // sellerFeeBasisPoints
    Buffer.from([0]), // Option<Vec<Creator>> = None
    Buffer.from([1]), // primarySaleHappened
    Buffer.from([0]), // isMutable = false
  ]);
  const parsed = parseMetaplexMetadataAccount(buf);
  assert.ok(parsed);
  assert.equal(parsed.updateAuthority, JUP);
  assert.equal(parsed.mint, BONK);
  assert.equal(parsed.name, "Bonk");
  assert.equal(parsed.symbol, "BONK");
  assert.equal(parsed.uri, "https://example.test/bonk.json");
  assert.equal(parsed.isMutable, false);
  assert.equal(parseMetaplexMetadataAccount(Buffer.alloc(10)), null);
});

test("Pump.fun bonding curve binary parser distinguishes active vs graduated curves", () => {
  const makeCurve = (complete: boolean) => {
    const b = Buffer.alloc(49);
    b.writeBigUInt64LE(1_000_000_000n, 8);
    b.writeBigUInt64LE(30_000_000_000n, 16);
    b.writeBigUInt64LE(500_000_000n, 24);
    b.writeBigUInt64LE(15_000_000_000n, 32);
    b.writeBigUInt64LE(1_000_000_000_000_000n, 40);
    b[48] = complete ? 1 : 0;
    return b;
  };
  const active = parsePumpFunBondingCurve(makeCurve(false));
  assert.ok(active);
  assert.equal(active.complete, false);
  assert.equal(active.virtualSolReserves, 30_000_000_000n);

  const graduated = parsePumpFunBondingCurve(makeCurve(true));
  assert.ok(graduated);
  assert.equal(graduated.complete, true);
  assert.equal(parsePumpFunBondingCurve(Buffer.alloc(20)), null);
});

test("Token-2022 extension parser classifies all key extensions accurately", () => {
  const exts = parseToken2022Extensions([
    { extension: "permanentDelegate", state: { delegate: JUP } },
    { extension: "transferHook", state: { programId: PYUSD, authority: JUP } },
    { extension: "transferFeeConfig", state: { newerTransferFee: { transferFeeBasisPoints: 500 }, transferFeeConfigAuthority: JUP } },
    { extension: "defaultAccountState", state: { state: "frozen" } },
    { extension: "nonTransferable", state: {} },
    { extension: "mintCloseAuthority", state: { closeAuthority: JUP } },
    { extension: "confidentialTransferMint", state: {} },
    { extension: "interestBearingConfig", state: { currentRate: 450 } },
  ]);
  const byExt = Object.fromEntries(exts.map((e) => [e.extension, e]));
  assert.equal(byExt.permanentDelegate.risk, "Critical");
  assert.equal(byExt.transferHook.risk, "High");
  assert.equal(byExt.transferFeeConfig.risk, "High");
  assert.equal(byExt.defaultAccountState.risk, "High");
  assert.equal(byExt.nonTransferable.risk, "High");
  assert.equal(byExt.mintCloseAuthority.risk, "Medium");
  assert.equal(byExt.confidentialTransferMint.risk, "Informational");
  assert.equal(byExt.interestBearingConfig.risk, "Informational");
});

test("Solana security findings order by severity and cover authorities, metadata, Token-2022, upgradeable hooks, Pump.fun, and LP", () => {
  const exts = parseToken2022Extensions([
    { extension: "permanentDelegate", state: { delegate: JUP } },
    { extension: "transferFeeConfig", state: { newerTransferFee: { transferFeeBasisPoints: 0 }, transferFeeConfigAuthority: JUP } },
  ]);
  const findings = evaluateSolanaSecurityFindings({
    mintAddress: PYUSD,
    tokenExplorerUrl: "https://solscan.io/token/" + PYUSD,
    accountUrl: (a) => "https://solscan.io/account/" + a,
    tokenProgram: "token-2022",
    mintAuthority: JUP,
    freezeAuthority: JUP,
    metadataMutable: true,
    updateAuthority: JUP,
    extensions: exts,
    programUpgradeability: [
      { programId: BONK, label: "Token-2022 Transfer Hook Program", upgradeable: true, upgradeAuthority: JUP, explorerUrl: "https://solscan.io/account/" + BONK },
    ],
    pumpFun: { isPumpFun: true, bondingCurveAddress: BONK, complete: false, statusLabel: "Active Bonding Curve", virtualSolReserves: 30, realTokenReserves: 500 },
    lpStatus: { determined: true, lockedOrBurnedPct: 10, lockedUsd: 500, poolsChecked: 1, note: "10% locked" },
  });

  assert.equal(findings[0].severity, "Critical");
  assert.equal(findings[0].id, "token2022-permanentDelegate");
  const byId = Object.fromEntries(findings.map((f) => [f.id, f]));
  assert.equal(byId["mint-authority-active"].severity, "High");
  assert.equal(byId["freeze-authority-active"].severity, "High");
  assert.equal(byId["metadata-mutable"].severity, "Medium");
  assert.equal(byId["pumpfun-bonding-curve"].severity, "Medium");
  assert.equal(byId["lp-unlocked"].severity, "Medium");
  assert.ok(findings.some((f) => f.id.startsWith("program-upgradeable-") && f.severity === "High"));
});

test("Solana holder classification excludes LP, bonding curve, burn, CEX, and infrastructure from concentration", () => {
  const lpSet = new Set(["PoolVault1111111111111111111111111111111111"]);
  const bcAddr = "CurvePDA11111111111111111111111111111111111";

  assert.equal(classifySolanaHolder("1nc1nerator11111111111111111111111111111111", null, lpSet, bcAddr).category, "burn");
  assert.equal(classifySolanaHolder("9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM", null, lpSet, bcAddr).category, "cex");
  assert.equal(classifySolanaHolder("5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1", null, lpSet, bcAddr).category, "lp");
  assert.equal(classifySolanaHolder(bcAddr, null, lpSet, bcAddr).category, "bonding_curve");
  assert.equal(classifySolanaHolder("PoolVault1111111111111111111111111111111111", null, lpSet, bcAddr).category, "lp");
  assert.equal(classifySolanaHolder(BONK, null, lpSet, bcAddr).category, "eoa");

  const conc = concentrationFromHolders([
    { category: "burn", percentage: 20 },
    { category: "lp", percentage: 15 },
    { category: "bonding_curve", percentage: 10 },
    { category: "cex", percentage: 12 },
    { category: "infrastructure", percentage: 3 },
    ...Array.from({ length: 12 }, (_, i) => ({ category: "eoa" as const, percentage: 12 - i })),
  ]);
  assert.equal(conc.excludedBurnPct, 20);
  assert.equal(conc.excludedLpPct, 25);
  assert.equal(conc.excludedInfrastructurePct, 15);
  assert.equal(conc.top10ConcentrationPct, 12 + 11 + 10 + 9 + 8 + 7 + 6 + 5 + 4 + 3);
  assert.equal(conc.top20ConcentrationPct, 12 + 11 + 10 + 9 + 8 + 7 + 6 + 5 + 4 + 3 + 2 + 1);
});

test("Solana liquidity aggregation preserves base58 case, dedupes pools, and sums per token", () => {
  const pair1 = {
    chainId: "solana",
    pairAddress: "PairSolana111111111111111111111111111111111",
    dexId: "raydium",
    baseToken: { address: BONK, symbol: "BONK", name: "Bonk" },
    quoteToken: { address: JUP, symbol: "JUP", name: "Jupiter" },
    priceUsd: "0.000002",
    liquidity: { usd: 500_000 },
    volume: { h24: 2_000_000 },
    info: { imageUrl: "https://example.test/bonk.png" },
  };
  const pair2 = {
    chainId: "solana",
    pairAddress: "PairSolana222222222222222222222222222222222",
    dexId: "orca",
    baseToken: { address: BONK, symbol: "BONK" },
    quoteToken: { address: "So11111111111111111111111111111111111111112", symbol: "SOL" },
    priceUsd: "0.0000021",
    liquidity: { usd: 1_500_000 },
    volume: { h24: 4_000_000 },
  };
  const dup = { ...pair1 };
  const wrongCase = { ...pair1, pairAddress: "PairSolana333333333333333333333333333333333", baseToken: { address: BONK.toLowerCase(), symbol: "BONK" } };

  assert.equal(uniquePoolsForToken(BONK, [pair1, dup, pair2, wrongCase], "solana").length, 2);
  const bonkAgg = aggregateTokenMarket(BONK, [pair1, dup, pair2], "solana");
  assert.ok(bonkAgg);
  assert.equal(bonkAgg.liquidityUsd, 2_000_000);
  assert.equal(bonkAgg.volume24hUsd, 6_000_000);
  assert.equal(bonkAgg.priceUsd, 0.0000021);
  assert.equal(bonkAgg.imageUrl, "https://example.test/bonk.png");

  const jupQuoteOnly = aggregateTokenMarket(JUP, [pair1], "solana");
  assert.equal(jupQuoteOnly?.priceUsd, null);
  assert.equal(jupQuoteOnly?.liquidityUsd, 500_000);

  const candidates = collectCandidateTokens([pair1, pair2], "solana");
  assert.ok(candidates.some((c) => c.address === BONK));
  assert.ok(candidates.some((c) => c.address === JUP));
  assert.equal(candidates.some((c) => c.address === "So11111111111111111111111111111111111111112"), false);
});

test("Solana Ed25519 wallet signature verification passes valid signatures and rejects tampered ones", () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const spkiDer = publicKey.export({ type: "spki", format: "der" });
  const rawPubkey = spkiDer.subarray(spkiDer.length - 32);
  const address = bs58.encode(rawPubkey);
  const msg = "zero — Sign in to manage your Solana watchlist. Nonce: abc123";
  const sig = bs58.encode(crypto.sign(null, Buffer.from(msg, "utf8"), privateKey));

  assert.equal(verifySolanaSignature(address, msg, sig), true);
  assert.equal(verifySolanaSignature(address, msg + "!", sig), false);
  assert.equal(verifySolanaSignature(BONK, msg, sig), false);
});

test("monitor detects Solana authority changes, large transfers, liquidity drops, and dedupes alerts", async () => {
  const prev = parseAuthoritySnapshot(serializeAuthoritySnapshot({ mintAuthority: null, freezeAuthority: JUP, updateAuthority: BONK }));
  const changes = detectAuthorityChanges(prev, { mintAuthority: PYUSD, freezeAuthority: null, updateAuthority: BONK });
  assert.equal(changes.length, 2);
  assert.equal(changes[0].field, "mintAuthority");
  assert.equal(changes[1].field, "freezeAuthority");

  assert.equal(isLargeTransfer(100, 10_000, 1), true);
  assert.equal(largeTransferSeverity(5), "High");
  assert.equal(liquidityDropPct(100_000, 50_000), 50);
  assert.equal(isSignificantLiquidityDrop(100_000, 75_000), true);
  assert.equal(liquidityDropSeverity(50), "Critical");

  const payload = {
    eventId: alertEventId({ chain: "solana", txHash: "5txhash", logIndex: "0", kind: "large_transfer" }),
    userId: "email:sol@zero.local",
    chain: "solana" as const,
    tokenAddress: BONK,
    tokenSymbol: "BONK",
    severity: "High" as const,
    category: "large_transfer" as const,
    title: "Large transfer",
    detail: "Verified onchain transfer",
    txHash: "5txhash",
    blockNumber: 488600000,
    explorerUrl: "https://solscan.io/tx/5txhash",
    deliveredTelegram: false,
  };
  assert.equal((await createAlertIfNew(payload)).created, true);
  assert.equal((await createAlertIfNew(payload)).created, false);
  const formatted = formatAlertTelegramMessage({ ...payload, id: "1", createdAt: new Date().toISOString() });
  assert.match(formatted, /zero Alert/);
  assert.match(formatted, /Verify on Solscan/);
  assert.equal(formatted.includes("PROOF"), false);
});

test("sessions, nonces, watchlist scoping, and Telegram deep-link work cleanly", async () => {
  const sess = {
    userId: "wallet:" + BONK,
    walletAddress: BONK,
    email: null,
    authMethod: "solana" as const,
    createdAt: "2027-01-01T14:00:00.000Z",
  };
  const tok = encodeSession(sess);
  assert.deepEqual(decodeSession(tok), sess);
  assert.equal(decodeSession(tok + "x"), null);

  const nonce = await issueSiweNonce(BONK);
  assert.equal(await consumeSiweNonce(BONK, nonce), true);
  assert.equal(await consumeSiweNonce(BONK, nonce), false);

  const userId = "email:watch@zero.local";
  const item = await upsertWatchlistItem({
    userId,
    chain: "solana",
    address: BONK,
    symbol: "BONK",
    name: "Bonk",
    largeTransferPct: 1,
    alertOwnership: true,
    alertPermissions: true,
    alertLiquidity: true,
    alertActivity: true,
    lastLiquidityUsd: 1_000_000,
    lastOwner: null,
    lastCheckedBlock: 488600000,
  });
  assert.equal((await listWatchlist(userId)).length, 1);
  assert.equal(await removeWatchlistItem("email:other@zero.local", item.id), false);
  assert.equal(await removeWatchlistItem(userId, item.id), true);

  const pending = await createTelegramLinkToken(userId);
  assert.ok(pending.pendingToken?.startsWith("zero_"));
  assert.equal(await completeTelegramLink(pending.pendingToken!, "999", "catz"), userId);
  assert.equal(await completeTelegramLink(pending.pendingToken!, "888", "other"), null);
  assert.equal((await getTelegramLink(userId)).linked, true);
  await disconnectTelegramLink(userId);
  assert.equal((await getTelegramLink(userId)).linked, false);

  delete process.env.ZERO_TELEGRAM_BOT_TOKEN;
  delete process.env.PROOF_TELEGRAM_BOT_TOKEN;
  const wh = await ensureTelegramWebhook();
  assert.equal(wh.configured, false);
});

test("API validation handles bad Solana mints, nonces, auth, monitor, webhook, and health", async () => {
  const health = await import("../src/app/api/health/route.ts");
  const hRes = await health.GET();
  assert.equal(hRes.status, 200);
  const hJson = await hRes.json();
  assert.equal(hJson.app, "zero");
  assert.ok(hJson.chains.solana);

  const analyze = await import("../src/app/api/analyze/route.ts");
  const badMint = await analyze.GET(new NextRequest("http://localhost/api/analyze?address=0x1234"));
  assert.equal(badMint.status, 400);
  assert.equal((await badMint.json()).code, "INVALID_ADDRESS");

  const nonce = await import("../src/app/api/auth/nonce/route.ts");
  assert.equal((await nonce.GET(new NextRequest("http://localhost/api/auth/nonce?address=bad"))).status, 400);
  const goodNonce = await nonce.GET(new NextRequest("http://localhost/api/auth/nonce?address=" + BONK));
  assert.equal(goodNonce.status, 200);
  assert.ok((await goodNonce.json()).nonce);

  const session = await import("../src/app/api/auth/session/route.ts");
  const badEmail = await session.POST(new NextRequest("http://localhost/api/auth/session", {
    method: "POST",
    body: JSON.stringify({ method: "email", email: "nope" }),
    headers: { "content-type": "application/json" },
  }));
  assert.equal(badEmail.status, 400);

  const badSol = await session.POST(new NextRequest("http://localhost/api/auth/session", {
    method: "POST",
    body: JSON.stringify({ method: "solana", address: BONK }),
    headers: { "content-type": "application/json" },
  }));
  assert.equal(badSol.status, 400);

  const monitor = await import("../src/app/api/monitor/run/route.ts");
  assert.equal((await monitor.GET(new NextRequest("http://localhost/api/monitor/run"))).status, 401);
  assert.equal((await monitor.GET(new NextRequest("http://localhost/api/monitor/run", {
    headers: { "x-zero-cron-secret": "zero-test-cron-secret" },
  }))).status, 200);

  const admin = await import("../src/app/api/admin/telegram-webhook/route.ts");
  assert.equal((await admin.POST(new NextRequest("http://localhost/api/admin/telegram-webhook", { method: "POST" }))).status, 401);
  assert.equal((await admin.POST(new NextRequest("http://localhost/api/admin/telegram-webhook", {
    method: "POST",
    headers: { "x-zero-cron-secret": "zero-test-cron-secret" },
  }))).status, 200);

  const hook = await import("../src/app/api/telegram/webhook/route.ts");
  process.env.ZERO_TELEGRAM_WEBHOOK_SECRET = "zero-hook-secret";
  assert.equal((await hook.POST(new NextRequest("http://localhost/api/telegram/webhook", {
    method: "POST",
    body: JSON.stringify({}),
    headers: { "content-type": "application/json" },
  }))).status, 403);
  assert.equal((await hook.POST(new NextRequest("http://localhost/api/telegram/webhook", {
    method: "POST",
    body: JSON.stringify({ message: { text: "/start", chat: { id: 1 } } }),
    headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "zero-hook-secret" },
  }))).status, 200);
  delete process.env.ZERO_TELEGRAM_WEBHOOK_SECRET;
});

test.after(() => {
  fs.rmSync(process.env.ZERO_DATA_DIR!, { recursive: true, force: true });
});
