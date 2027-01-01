import {
  CHAINS,
  explorerAddressUrl,
  explorerTokenUrl,
  explorerTxUrl,
  type ChainKey,
} from "./chains";
import { cached } from "./cache";
import {
  deriveMetaplexMetadataPda,
  derivePumpFunBondingCurvePda,
  inspectUpgradeableProgram,
  isValidSolanaAddress,
  KNOWN_SOLANA_ACCOUNTS,
  normalizeSolanaAddress,
  parseMetaplexMetadataAccount,
  parsePumpFunBondingCurve,
  solanaRpcCall,
  SYSTEM_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
} from "./solana";
import {
  fetchDexScreenerToken,
  fetchJupiterPrice,
  fetchJupiterToken,
  fetchOffchainMetadataJson,
  fetchRugCheckReport,
} from "./providers";
import type {
  ActivityBucket,
  ActivitySummary,
  ActivityTransfer,
  HolderEntry,
  HolderIntelligence,
  LiquiditySummary,
  LpLockSummary,
  ProgramUpgradeabilityInfo,
  PumpFunStatus,
  SecurityFinding,
  Severity,
  Token2022ExtensionInfo,
  TokenReport,
  VerificationItem,
} from "./types";

const SEVERITY_ORDER: Record<Severity, number> = {
  Critical: 0,
  High: 1,
  Medium: 2,
  Low: 3,
  Informational: 4,
};

export class AnalysisError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function concentrationFromHolders(
  entries: { category: HolderEntry["category"]; percentage: number }[]
): {
  top10ConcentrationPct: number | null;
  top20ConcentrationPct: number | null;
  excludedBurnPct: number;
  excludedLpPct: number;
  excludedInfrastructurePct: number;
} {
  const sorted = [...entries].sort((x, y) => y.percentage - x.percentage);
  const eoa = sorted.filter((e) => e.category === "eoa");
  const sum = (rows: { percentage: number }[]) => rows.reduce((s, x) => s + x.percentage, 0);
  return {
    top10ConcentrationPct: eoa.length ? sum(eoa.slice(0, 10)) : null,
    top20ConcentrationPct: eoa.length ? sum(eoa.slice(0, 20)) : null,
    excludedBurnPct: sum(sorted.filter((e) => e.category === "burn")),
    excludedLpPct: sum(sorted.filter((e) => e.category === "lp" || e.category === "bonding_curve")),
    excludedInfrastructurePct: sum(
      sorted.filter((e) => e.category === "infrastructure" || e.category === "cex")
    ),
  };
}

export function classifySolanaHolder(
  ownerAddress: string,
  tokenAccountAddress: string | null,
  lpAddresses: Set<string>,
  bondingCurveAddress: string | null,
  knownAccounts?: Record<string, { name?: string; type?: string }>
): { category: HolderEntry["category"]; label: string | null } {
  if (bondingCurveAddress && (ownerAddress === bondingCurveAddress || tokenAccountAddress === bondingCurveAddress)) {
    return { category: "bonding_curve", label: "Pump.fun Bonding Curve" };
  }

  const staticKnown = KNOWN_SOLANA_ACCOUNTS[ownerAddress] || (tokenAccountAddress ? KNOWN_SOLANA_ACCOUNTS[tokenAccountAddress] : undefined);
  if (staticKnown) {
    return { category: staticKnown.category, label: staticKnown.label };
  }

  if (lpAddresses.has(ownerAddress) || (tokenAccountAddress && lpAddresses.has(tokenAccountAddress))) {
    return { category: "lp", label: "DEX Liquidity Pool Vault" };
  }

  const rcKnown = knownAccounts?.[ownerAddress] || (tokenAccountAddress ? knownAccounts?.[tokenAccountAddress] : undefined);
  if (rcKnown) {
    const type = (rcKnown.type || "").toUpperCase();
    const name = rcKnown.name || "Known Protocol Account";
    if (type === "AMM" || /pool|raydium|orca|meteora|whirlpool|pumpswap/i.test(name)) {
      return { category: "lp", label: name };
    }
    if (/pump.?fun/i.test(name)) {
      return { category: "bonding_curve", label: name };
    }
    if (/binance|coinbase|kraken|okx|bybit|gate|mexc|kucoin|cex|exchange/i.test(name) || type === "EXCHANGE") {
      return { category: "cex", label: name };
    }
    if (/burn|incinerator|dead/i.test(name)) {
      return { category: "burn", label: name };
    }
    if (type === "LOCKER" || type === "BRIDGE" || type === "PROGRAM" || /vault|locker|treasury|program/i.test(name)) {
      return { category: "infrastructure", label: name };
    }
  }

  return { category: "eoa", label: null };
}

export interface RawToken2022Extension {
  extension: string;
  state?: Record<string, unknown>;
}

export function parseToken2022Extensions(rawExtensions: RawToken2022Extension[]): Token2022ExtensionInfo[] {
  const out: Token2022ExtensionInfo[] = [];
  for (const ext of rawExtensions) {
    const name = ext.extension;
    const state = ext.state || {};
    if (name === "permanentDelegate") {
      const delegate = typeof state.delegate === "string" ? state.delegate : null;
      out.push({
        extension: "permanentDelegate",
        summary: delegate
          ? `Permanent delegate ${delegate} can transfer or burn tokens from any holder account without approval.`
          : "Permanent delegate extension is enabled on this mint.",
        risk: delegate ? "Critical" : "Medium",
        raw: state,
      });
    } else if (name === "transferHook") {
      const programId = typeof state.programId === "string" ? state.programId : null;
      const authority = typeof state.authority === "string" ? state.authority : null;
      out.push({
        extension: "transferHook",
        summary: programId
          ? `Transfer hook invokes external program ${programId} on every token transfer.`
          : authority
            ? `Transfer hook extension is present with authority ${authority} (no hook program currently set).`
            : "Transfer hook extension present with no active program.",
        risk: programId ? "High" : authority ? "Medium" : "Informational",
        raw: state,
      });
    } else if (name === "transferFeeConfig") {
      const newer = (state.newerTransferFee as { transferFeeBasisPoints?: number; maximumFee?: number } | undefined) || {};
      const bps = Number(newer.transferFeeBasisPoints || 0);
      const auth = typeof state.transferFeeConfigAuthority === "string" ? state.transferFeeConfigAuthority : null;
      out.push({
        extension: "transferFeeConfig",
        summary:
          bps > 0
            ? `Active transfer fee of ${(bps / 100).toFixed(2)}% (${bps} bps) on transfers.${auth ? ` Fee authority: ${auth}.` : ""}`
            : auth
              ? `Transfer fee extension is enabled at 0%, but fee authority ${auth} can raise it.`
              : "Transfer fee extension is configured at 0% with no active config authority.",
        risk: bps > 0 ? "High" : auth ? "Medium" : "Informational",
        raw: state,
      });
    } else if (name === "defaultAccountState") {
      const defaultState = String(state.state || "initialized").toLowerCase();
      out.push({
        extension: "defaultAccountState",
        summary:
          defaultState === "frozen"
            ? "New token accounts are created frozen by default and require freeze authority approval before transferring."
            : `Default account state is ${defaultState}.`,
        risk: defaultState === "frozen" ? "High" : "Informational",
        raw: state,
      });
    } else if (name === "nonTransferable") {
      out.push({
        extension: "nonTransferable",
        summary: "Mint is soulbound / non-transferable: holders cannot transfer tokens between wallets.",
        risk: "High",
        raw: state,
      });
    } else if (name === "mintCloseAuthority") {
      const closeAuth = typeof state.closeAuthority === "string" ? state.closeAuthority : null;
      out.push({
        extension: "mintCloseAuthority",
        summary: closeAuth
          ? `Mint close authority ${closeAuth} can close the mint account once supply reaches zero.`
          : "Mint close authority extension is present with no active authority.",
        risk: closeAuth ? "Medium" : "Informational",
        raw: state,
      });
    } else if (name === "confidentialTransferMint") {
      out.push({
        extension: "confidentialTransferMint",
        summary: "Confidential transfers extension is enabled (zero-knowledge encrypted transfer amounts).",
        risk: "Informational",
        raw: state,
      });
    } else if (name === "interestBearingConfig") {
      const rate = state.currentRate !== undefined ? Number(state.currentRate) : null;
      out.push({
        extension: "interestBearingConfig",
        summary:
          rate !== null
            ? `Interest-bearing token extension configured at ${(rate / 100).toFixed(2)}% (${rate} bps) nominal UI rate.`
            : "Interest-bearing token extension is enabled.",
        risk: "Informational",
        raw: state,
      });
    } else if (name === "tokenMetadata" || name === "metadataPointer" || name === "confidentialTransferFeeConfig") {
      out.push({
        extension: name,
        summary: `Token-2022 ${name} extension present.`,
        risk: "Informational",
        raw: state,
      });
    }
  }
  return out;
}

export function evaluateSolanaSecurityFindings(input: {
  mintAddress: string;
  tokenExplorerUrl: string;
  accountUrl: (addr: string) => string;
  tokenProgram: "spl-token" | "token-2022";
  mintAuthority: string | null;
  freezeAuthority: string | null;
  metadataMutable: boolean | null;
  updateAuthority: string | null;
  extensions: Token2022ExtensionInfo[];
  programUpgradeability: ProgramUpgradeabilityInfo[];
  pumpFun: PumpFunStatus | null;
  lpStatus: LpLockSummary | null;
}): SecurityFinding[] {
  const findings: SecurityFinding[] = [];
  const tokenEv = [{ label: "Inspect mint on Solscan", url: input.tokenExplorerUrl, kind: "contract" as const }];

  // 1. Mint authority
  if (input.mintAuthority) {
    findings.push({
      id: "mint-authority-active",
      severity: "High",
      title: "Mint authority is active",
      reason: `Mint authority ${input.mintAuthority} can mint additional supply at any time and dilute existing holders.`,
      mechanism: "Supply Control",
      source: "onchain_read",
      confirmed: true,
      evidence: [
        { label: `Mint authority ${input.mintAuthority.slice(0, 6)}...${input.mintAuthority.slice(-4)}`, url: input.accountUrl(input.mintAuthority), kind: "address" },
        ...tokenEv,
      ],
    });
  } else {
    findings.push({
      id: "mint-authority-revoked",
      severity: "Informational",
      title: "Mint authority is revoked",
      reason: "Onchain mint account shows mintAuthority = null. No new tokens can be minted.",
      mechanism: "Supply Control",
      source: "onchain_read",
      confirmed: true,
      evidence: tokenEv,
    });
  }

  // 2. Freeze authority
  if (input.freezeAuthority) {
    findings.push({
      id: "freeze-authority-active",
      severity: "High",
      title: "Freeze authority is active",
      reason: `Freeze authority ${input.freezeAuthority} can freeze individual holder token accounts and block transfers or sells.`,
      mechanism: "Transfer Restrictions",
      source: "onchain_read",
      confirmed: true,
      evidence: [
        { label: `Freeze authority ${input.freezeAuthority.slice(0, 6)}...${input.freezeAuthority.slice(-4)}`, url: input.accountUrl(input.freezeAuthority), kind: "address" },
        ...tokenEv,
      ],
    });
  } else {
    findings.push({
      id: "freeze-authority-revoked",
      severity: "Informational",
      title: "Freeze authority is revoked",
      reason: "Onchain mint account shows freezeAuthority = null. Holder accounts cannot be frozen via SPL freeze.",
      mechanism: "Transfer Restrictions",
      source: "onchain_read",
      confirmed: true,
      evidence: tokenEv,
    });
  }

  // 3. Metadata mutability
  if (input.metadataMutable === true) {
    const hasRealUpdateAuth = Boolean(input.updateAuthority && input.updateAuthority !== SYSTEM_PROGRAM_ID);
    findings.push({
      id: "metadata-mutable",
      severity: "Medium",
      title: "Token metadata is mutable",
      reason: hasRealUpdateAuth
        ? `Update authority ${input.updateAuthority} can modify the token name, symbol, logo, or offchain URI.`
        : "Metadata account is marked mutable.",
      mechanism: "Metadata Controls",
      source: "metadata_pda",
      confirmed: true,
      evidence: [
        ...(hasRealUpdateAuth && input.updateAuthority
          ? [{ label: `Update authority ${input.updateAuthority.slice(0, 6)}...${input.updateAuthority.slice(-4)}`, url: input.accountUrl(input.updateAuthority), kind: "address" as const }]
          : []),
        ...tokenEv,
      ],
    });
  } else if (input.metadataMutable === false) {
    findings.push({
      id: "metadata-immutable",
      severity: "Informational",
      title: "Token metadata is immutable",
      reason: "Onchain metadata is locked (isMutable = false) and cannot be altered.",
      mechanism: "Metadata Controls",
      source: "metadata_pda",
      confirmed: true,
      evidence: tokenEv,
    });
  }

  // 4. Token-2022 Extensions
  for (const ext of input.extensions) {
    if (ext.extension === "tokenMetadata" || ext.extension === "metadataPointer" || ext.extension === "confidentialTransferFeeConfig") {
      continue;
    }
    findings.push({
      id: `token2022-${ext.extension}`,
      severity: ext.risk,
      title: `Token-2022 extension: ${ext.extension}`,
      reason: ext.summary,
      mechanism: "Token-2022 Extensions",
      source: "token_2022_extension",
      confirmed: true,
      evidence: tokenEv,
    });
  }

  // 5. Program upgradeability
  for (const prog of input.programUpgradeability) {
    if (prog.upgradeable === true) {
      findings.push({
        id: `program-upgradeable-${prog.programId.slice(0, 8)}`,
        severity: "High",
        title: `${prog.label} is upgradeable`,
        reason: `Program ${prog.programId} has an active BPF Loader upgrade authority (${prog.upgradeAuthority}). Program logic can be changed without deploying a new mint.`,
        mechanism: "Program Upgradeability",
        source: "program_loader",
        confirmed: true,
        evidence: [
          { label: `Inspect ${prog.label}`, url: prog.explorerUrl, kind: "implementation" },
          ...(prog.upgradeAuthority
            ? [{ label: "Upgrade authority", url: input.accountUrl(prog.upgradeAuthority), kind: "address" as const }]
            : []),
        ],
      });
    }
  }

  // 6. Pump.fun bonding curve status
  if (input.pumpFun?.isPumpFun) {
    findings.push({
      id: input.pumpFun.complete ? "pumpfun-graduated" : "pumpfun-bonding-curve",
      severity: input.pumpFun.complete ? "Informational" : "Medium",
      title: input.pumpFun.complete
        ? "Pump.fun bonding curve graduated"
        : "Active Pump.fun bonding curve (not yet graduated)",
      reason: input.pumpFun.complete
        ? "Onchain Pump.fun bonding curve PDA shows complete = true; liquidity has migrated to an AMM pool."
        : "Token is still trading on the Pump.fun bonding curve PDA and has not graduated to Raydium/PumpSwap AMM liquidity.",
      mechanism: "Launchpad & Liquidity",
      source: "bonding_curve_pda",
      confirmed: true,
      evidence: [
        ...(input.pumpFun.bondingCurveAddress
          ? [{ label: "Bonding curve PDA", url: input.accountUrl(input.pumpFun.bondingCurveAddress), kind: "address" as const }]
          : []),
        ...tokenEv,
      ],
    });
  }

  // 7. LP Burned / Locked
  if (input.lpStatus?.determined && input.lpStatus.lockedOrBurnedPct !== null) {
    const pct = input.lpStatus.lockedOrBurnedPct;
    if (pct >= 95) {
      findings.push({
        id: "lp-locked-burned",
        severity: "Informational",
        title: `Liquidity pool LP tokens appear locked or burned (${pct.toFixed(1)}%)`,
        reason: input.lpStatus.note,
        mechanism: "Liquidity Security",
        source: "explorer_api",
        confirmed: true,
        evidence: tokenEv,
      });
    } else if (pct < 50) {
      findings.push({
        id: "lp-unlocked",
        severity: "Medium",
        title: `Low verifiable LP lock/burn ratio (${pct.toFixed(1)}%)`,
        reason: input.lpStatus.note,
        mechanism: "Liquidity Security",
        source: "explorer_api",
        confirmed: true,
        evidence: tokenEv,
      });
    } else {
      findings.push({
        id: "lp-partially-locked",
        severity: "Low",
        title: `Partial LP lock/burn ratio (${pct.toFixed(1)}%)`,
        reason: input.lpStatus.note,
        mechanism: "Liquidity Security",
        source: "explorer_api",
        confirmed: true,
        evidence: tokenEv,
      });
    }
  }

  findings.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  return findings;
}

export async function analyzeToken(
  rawAddress: string,
  chainKey: ChainKey = "solana"
): Promise<TokenReport> {
  const trimmed = rawAddress.trim();
  if (!isValidSolanaAddress(trimmed)) {
    throw new AnalysisError(
      400,
      "INVALID_ADDRESS",
      "Enter a valid Solana SPL token mint address (32–44 character base58 public key)."
    );
  }

  const mintAddress = normalizeSolanaAddress(trimmed);
  const chain = CHAINS[chainKey];

  return cached(`report:${chainKey}:${mintAddress}`, 45_000, async () => {
    const [metadataPda, bondingCurvePda] = await Promise.all([
      deriveMetaplexMetadataPda(mintAddress),
      derivePumpFunBondingCurvePda(mintAddress),
    ]);

    // Parallel core onchain + market/indexed reads
    const [mintAccRes, slotRes, metaAccRes, bcAccRes, dexMarket, jupToken, rugCheck] = await Promise.all([
      solanaRpcCall<{
        value: {
          owner: string;
          executable: boolean;
          data: {
            program?: string;
            parsed?: {
              type?: string;
              info?: {
                decimals: number;
                supply: string;
                isInitialized: boolean;
                mintAuthority: string | null;
                freezeAuthority: string | null;
                extensions?: RawToken2022Extension[];
              };
            };
          };
        } | null;
      }>(chainKey, "getAccountInfo", [mintAddress, { encoding: "jsonParsed" }]),
      solanaRpcCall<number>(chainKey, "getSlot", []),
      solanaRpcCall<{ value: { data: [string, string] } | null }>(chainKey, "getAccountInfo", [
        metadataPda,
        { encoding: "base64" },
      ]),
      solanaRpcCall<{ value: { owner: string; data: [string, string] } | null }>(chainKey, "getAccountInfo", [
        bondingCurvePda,
        { encoding: "base64" },
      ]),
      fetchDexScreenerToken(chainKey, mintAddress),
      chainKey === "solana" ? fetchJupiterToken(mintAddress) : Promise.resolve(null),
      chainKey === "solana" ? fetchRugCheckReport(mintAddress) : Promise.resolve(null),
    ]);

    if (mintAccRes.error && !mintAccRes.result) {
      throw new AnalysisError(502, "RPC_ERROR", `Solana RPC could not read account: ${mintAccRes.error}`);
    }

    const mintAccount = mintAccRes.result?.value;
    if (!mintAccount) {
      throw new AnalysisError(
        404,
        "ACCOUNT_NOT_FOUND",
        `No account exists at ${mintAddress} on ${chain.name}.`
      );
    }

    const ownerProgram = mintAccount.owner;
    const isSpl = ownerProgram === TOKEN_PROGRAM_ID;
    const isToken2022 = ownerProgram === TOKEN_2022_PROGRAM_ID;
    const parsedType = mintAccount.data?.parsed?.type;
    const mintInfo = mintAccount.data?.parsed?.info;

    if ((!isSpl && !isToken2022) || parsedType !== "mint" || !mintInfo) {
      throw new AnalysisError(
        400,
        "NOT_A_MINT",
        `This address is not an SPL or Token-2022 token mint (account owner: ${ownerProgram}, type: ${parsedType || "non-mint"}).`,
      );
    }

    const tokenProgram: "spl-token" | "token-2022" = isToken2022 ? "token-2022" : "spl-token";
    const decimals = Number(mintInfo.decimals || 0);
    const totalSupplyRaw = String(mintInfo.supply || "0");
    const totalSupplyFormatted = Number(totalSupplyRaw) / Math.pow(10, decimals);
    const mintAuthority = mintInfo.mintAuthority || null;
    const freezeAuthority = mintInfo.freezeAuthority || null;
    const rawExtensions = Array.isArray(mintInfo.extensions) ? mintInfo.extensions : [];
    const token2022Extensions = parseToken2022Extensions(rawExtensions);

    // Inline Token-2022 metadata extension (if present)
    const inlineMeta = rawExtensions.find((e) => e.extension === "tokenMetadata")?.state as
      | { name?: string; symbol?: string; uri?: string; updateAuthority?: string }
      | undefined;

    // Onchain Metaplex Metadata PDA
    const metaB64 = metaAccRes.result?.value?.data?.[0];
    const metaplex = metaB64 ? parseMetaplexMetadataAccount(Buffer.from(metaB64, "base64")) : null;

    const metadataUri = metaplex?.uri || inlineMeta?.uri || rugCheck?.tokenMeta?.uri || null;
    const offchainMeta = metadataUri ? await fetchOffchainMetadataJson(metadataUri) : null;

    const name =
      metaplex?.name ||
      inlineMeta?.name ||
      jupToken?.name ||
      rugCheck?.tokenMeta?.name ||
      offchainMeta?.name ||
      "Unknown SPL Token";
    const symbol =
      metaplex?.symbol ||
      inlineMeta?.symbol ||
      jupToken?.symbol ||
      rugCheck?.tokenMeta?.symbol ||
      offchainMeta?.symbol ||
      "SPL";
    const imageUrl =
      offchainMeta?.image ||
      jupToken?.icon ||
      dexMarket?.imageUrl ||
      null;

    const updateAuthority =
      metaplex?.updateAuthority ||
      inlineMeta?.updateAuthority ||
      rugCheck?.tokenMeta?.updateAuthority ||
      null;
    const metadataMutable: boolean | null =
      metaplex !== null
        ? metaplex.isMutable
        : inlineMeta
          ? Boolean(inlineMeta.updateAuthority)
          : typeof rugCheck?.tokenMeta?.mutable === "boolean"
            ? rugCheck.tokenMeta.mutable
            : null;

    // Pump.fun bonding curve check
    let pumpFun: PumpFunStatus | null = null;
    const bcVal = bcAccRes.result?.value;
    if (bcVal?.data?.[0]) {
      const parsedBc = parsePumpFunBondingCurve(Buffer.from(bcVal.data[0], "base64"));
      if (parsedBc) {
        pumpFun = {
          isPumpFun: true,
          bondingCurveAddress: bondingCurvePda,
          complete: parsedBc.complete,
          statusLabel: parsedBc.complete ? "Graduated to AMM" : "Active Bonding Curve",
          virtualSolReserves: Number(parsedBc.virtualSolReserves) / 1e9,
          realTokenReserves: Number(parsedBc.realTokenReserves) / Math.pow(10, decimals),
        };
      }
    } else if (jupToken?.launchpad === "pump.fun") {
      pumpFun = {
        isPumpFun: true,
        bondingCurveAddress: bondingCurvePda,
        complete: null,
        statusLabel: "Pump.fun Launchpad Token",
        virtualSolReserves: null,
        realTokenReserves: null,
      };
    }

    // Program upgradeability inspection (transfer hook program if present)
    const programUpgradeability: ProgramUpgradeabilityInfo[] = [];
    const hookExt = rawExtensions.find((e) => e.extension === "transferHook");
    const hookProgramId = typeof hookExt?.state?.programId === "string" ? hookExt.state.programId : null;
    if (hookProgramId) {
      const info = await inspectUpgradeableProgram(chainKey, hookProgramId);
      programUpgradeability.push({
        programId: hookProgramId,
        label: "Token-2022 Transfer Hook Program",
        upgradeable: info.upgradeable,
        upgradeAuthority: info.upgradeAuthority,
        explorerUrl: explorerAddressUrl(chain, hookProgramId),
      });
    }

    // Pricing: Jupiter reliable aggregated price first on Solana mainnet, DexScreener major-quote fallback
    let priceUsd: number | null = null;
    let priceSource: TokenReport["overview"]["priceSource"] = "unavailable";
    if (chainKey === "solana") {
      const jupPrice = jupToken?.usdPrice ?? (await fetchJupiterPrice(mintAddress));
      if (jupPrice !== null && Number.isFinite(jupPrice) && jupPrice > 0) {
        priceUsd = jupPrice;
        priceSource = "jupiter";
      }
    }
    if (priceUsd === null && dexMarket?.priceUsd !== null && dexMarket?.priceUsd !== undefined) {
      priceUsd = dexMarket.priceUsd;
      priceSource = "dexscreener";
    }

    const marketCapUsd =
      dexMarket?.marketCapUsd ??
      jupToken?.mcap ??
      (priceUsd !== null && totalSupplyFormatted > 0 ? priceUsd * totalSupplyFormatted : null);
    const fdvUsd =
      dexMarket?.fdvUsd ??
      jupToken?.fdv ??
      (priceUsd !== null && totalSupplyFormatted > 0 ? priceUsd * totalSupplyFormatted : null);

    // LP Lock / Burn status from RugCheck markets (Raydium, Pump.fun, Meteora, Orca)
    let lpStatus: LpLockSummary | null = null;
    const rcMarkets = (rugCheck?.markets || []).filter(
      (m) => m.lp && typeof m.lp.lpLockedPct === "number"
    );
    if (rcMarkets.length > 0) {
      const topMarket = rcMarkets[0];
      const maxLockedPct = Math.max(...rcMarkets.map((m) => Number(m.lp?.lpLockedPct || 0)));
      const totalLockedUsd = rcMarkets.reduce((s, m) => s + Number(m.lp?.lpLockedUSD || 0), 0);
      lpStatus = {
        determined: true,
        lockedOrBurnedPct: Math.min(100, Math.max(0, maxLockedPct)),
        lockedUsd: totalLockedUsd > 0 ? totalLockedUsd : null,
        poolsChecked: rcMarkets.length,
        note: `Checked ${rcMarkets.length} indexed pool${rcMarkets.length === 1 ? "" : "s"} (primary: ${topMarket.marketType || "DEX"}) via RugCheck. Highest verified LP lock/burn share is ${maxLockedPct.toFixed(1)}%.`,
      };
    } else {
      lpStatus = {
        determined: false,
        lockedOrBurnedPct: null,
        lockedUsd: null,
        poolsChecked: 0,
        note: "LP token burn/lock ratio could not be deterministically verified for this mint’s pools from public indexers.",
      };
    }

    const pools = dexMarket?.pools || [];
    const totalLiquidityUsd =
      dexMarket?.liquidityUsd ??
      (pools.length ? pools.reduce((s, p) => s + (p.liquidityUsd || 0), 0) : null);

    const liquidity: LiquiditySummary = {
      totalLiquidityUsd,
      poolCount: pools.length,
      pools,
      liquidityChange24hPct:
        typeof jupToken?.stats24h?.liquidityChange === "number"
          ? jupToken.stats24h.liquidityChange
          : null,
      lpStatus,
      dataSource: pools.length ? "dexscreener" : "unavailable",
      lpHistoryNote: pools.length
        ? `Sum of ${pools.length} unique DexScreener pool${pools.length === 1 ? "" : "s"} that include this token, counted once per pool address.${dexMarket?.truncated ? " DexScreener returned a full page of 30 pairs, so additional smaller pools may be omitted." : ""}`
        : "No indexed DEX liquidity pools were found for this mint on Solana.",
    };

    const lpAddressSet = new Set<string>(pools.map((p) => p.pairAddress));
    if (rugCheck?.markets) {
      for (const m of rugCheck.markets) {
        if (m.pubkey) lpAddressSet.add(m.pubkey);
      }
    }

    // Holders: try Solana RPC getTokenLargestAccounts + getMultipleAccounts first, fallback to RugCheck indexed topHolders
    const largestRes = await solanaRpcCall<{
      value: { address: string; amount: string; decimals: number; uiAmount: number | null; uiAmountString?: string }[];
    }>(chainKey, "getTokenLargestAccounts", [mintAddress]);

    let entries: HolderEntry[] = [];
    let holderSource: HolderIntelligence["dataSource"] = "unavailable";
    let holderScopeNote =
      "Top holder accounts could not be fetched from public Solana RPC (rate limited) or public indexers. Configure SOLANA_RPC_URL for direct RPC holder queries.";

    const largestList = largestRes.result?.value || [];
    if (largestList.length > 0) {
      const tokenAccAddrs = largestList.map((a) => a.address);
      const multiRes = await solanaRpcCall<{
        value: ({ data?: { parsed?: { info?: { owner?: string } } } } | null)[];
      }>(chainKey, "getMultipleAccounts", [tokenAccAddrs, { encoding: "jsonParsed" }]);
      const multiVals = multiRes.result?.value || [];

      entries = largestList.map((item, idx) => {
        const owner = multiVals[idx]?.data?.parsed?.info?.owner || item.address;
        const balNum = item.uiAmount ?? Number(item.amount) / Math.pow(10, decimals);
        const pct = totalSupplyFormatted > 0 ? (balNum / totalSupplyFormatted) * 100 : 0;
        const { category, label } = classifySolanaHolder(
          owner,
          item.address,
          lpAddressSet,
          pumpFun?.bondingCurveAddress || null,
          rugCheck?.knownAccounts
        );
        return {
          address: owner,
          tokenAccount: item.address,
          balanceRaw: item.amount,
          balanceFormatted: balNum,
          percentage: pct,
          category,
          label,
          isContract: category !== "eoa",
          explorerUrl: explorerAddressUrl(chain, owner),
        };
      });
      holderSource = "solana_rpc";
      holderScopeNote =
        "Top 20 token accounts queried directly via Solana RPC getTokenLargestAccounts and resolved to wallet owners via getMultipleAccounts. LP vaults, bonding curves, burn addresses, and known CEX/program accounts are excluded from concentration metrics.";
    } else if (rugCheck?.topHolders && rugCheck.topHolders.length > 0) {
      entries = rugCheck.topHolders.slice(0, 20).map((item) => {
        const owner = item.owner || item.address;
        const balNum = item.uiAmount ?? Number(item.amount) / Math.pow(10, decimals);
        const pct = typeof item.pct === "number" ? item.pct : totalSupplyFormatted > 0 ? (balNum / totalSupplyFormatted) * 100 : 0;
        const { category, label } = classifySolanaHolder(
          owner,
          item.address,
          lpAddressSet,
          pumpFun?.bondingCurveAddress || null,
          rugCheck?.knownAccounts
        );
        return {
          address: owner,
          tokenAccount: item.address,
          balanceRaw: String(item.amount),
          balanceFormatted: balNum,
          percentage: pct,
          category,
          label,
          isContract: category !== "eoa",
          explorerUrl: explorerAddressUrl(chain, owner),
        };
      });
      holderSource = "rugcheck_indexed";
      holderScopeNote =
        "Public Solana RPC rate-limited getTokenLargestAccounts; top 20 holders are loaded from RugCheck’s indexed snapshot. LP vaults, bonding curves, burn addresses, and known CEX/program accounts are excluded from concentration metrics.";
    }

    entries.sort((a, b) => b.percentage - a.percentage);
    const eoaHolders = entries.filter((e) => e.category === "eoa");
    const excludedHolders = entries.filter((e) => e.category !== "eoa");
    const conc = concentrationFromHolders(entries);

    const totalIdentifiableHolders =
      typeof jupToken?.holderCount === "number" && jupToken.holderCount > 0
        ? jupToken.holderCount
        : typeof rugCheck?.totalHolders === "number" && rugCheck.totalHolders > 0
          ? rugCheck.totalHolders
          : null;

    const holders: HolderIntelligence = {
      totalIdentifiableHolders,
      dataSource: holderSource,
      dataScopeNote: holderScopeNote,
      top10ConcentrationPct: conc.top10ConcentrationPct,
      top20ConcentrationPct: conc.top20ConcentrationPct,
      excludedBurnPct: conc.excludedBurnPct,
      excludedLpPct: conc.excludedLpPct,
      excludedInfrastructurePct: conc.excludedInfrastructurePct,
      holders: eoaHolders,
      excludedHolders,
      holderChange24hPct:
        typeof jupToken?.stats24h?.holderChange === "number" ? jupToken.stats24h.holderChange : null,
      historicalChangesNote:
        typeof jupToken?.stats24h?.holderChange === "number"
          ? `24h holder count change is ${jupToken.stats24h.holderChange >= 0 ? "+" : ""}${jupToken.stats24h.holderChange.toFixed(2)}% via Jupiter token telemetry.`
          : "Historical holder time-series is unavailable from public Solana RPC without a dedicated archive indexer.",
    };

    // Activity: getSignaturesForAddress + getTransaction (jsonParsed)
    const sigsRes = await solanaRpcCall<
      { signature: string; slot: number; blockTime: number | null; err: unknown }[]
    >(chainKey, "getSignaturesForAddress", [mintAddress, { limit: 20 }]);
    const sigs = (sigsRes.result || []).filter((s) => !s.err).slice(0, 10);

    const transfers: ActivityTransfer[] = [];
    const activeWallets = new Set<string>();
    const txResults = await Promise.all(
      sigs.slice(0, 6).map((s) =>
        solanaRpcCall<{
          slot: number;
          blockTime: number | null;
          meta?: {
            preTokenBalances?: { owner?: string; mint: string; uiTokenAmount: { uiAmount: number | null; amount: string } }[];
            postTokenBalances?: { owner?: string; mint: string; uiTokenAmount: { uiAmount: number | null; amount: string } }[];
          };
        }>(chainKey, "getTransaction", [
          s.signature,
          { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 },
        ])
      )
    );

    for (let i = 0; i < txResults.length; i++) {
      const tx = txResults[i].result;
      const sig = sigs[i];
      if (!tx?.meta) continue;
      const pre = (tx.meta.preTokenBalances || []).filter((b) => b.mint === mintAddress);
      const post = (tx.meta.postTokenBalances || []).filter((b) => b.mint === mintAddress);
      const otherMints = new Set(
        [...(tx.meta.preTokenBalances || []), ...(tx.meta.postTokenBalances || [])]
          .map((b) => b.mint)
          .filter((m) => m !== mintAddress)
      );
      const isSwap = otherMints.size > 0;

      const deltaByOwner = new Map<string, number>();
      for (const b of pre) {
        if (!b.owner) continue;
        deltaByOwner.set(b.owner, (deltaByOwner.get(b.owner) || 0) - (b.uiTokenAmount.uiAmount || 0));
      }
      for (const b of post) {
        if (!b.owner) continue;
        deltaByOwner.set(b.owner, (deltaByOwner.get(b.owner) || 0) + (b.uiTokenAmount.uiAmount || 0));
      }

      let topSender = "";
      let topSent = 0;
      let topReceiver = "";
      let topRecv = 0;
      for (const [owner, delta] of deltaByOwner.entries()) {
        if (Math.abs(delta) > 0) activeWallets.add(owner);
        if (delta < -topSent) {
          topSent = -delta;
          topSender = owner;
        }
        if (delta > topRecv) {
          topRecv = delta;
          topReceiver = owner;
        }
      }

      const amount = Math.max(topSent, topRecv);
      if (amount > 0) {
        const pct = totalSupplyFormatted > 0 ? (amount / totalSupplyFormatted) * 100 : null;
        const usdVal = priceUsd !== null ? amount * priceUsd : null;
        const isLarge = (pct !== null && pct >= 1) || (usdVal !== null && usdVal >= 10_000);
        transfers.push({
          txHash: sig.signature,
          blockNumber: tx.slot || sig.slot,
          timestamp: tx.blockTime ?? sig.blockTime,
          from: topSender || "Mint / Pool",
          to: topReceiver || "Burn / Pool",
          kind: isSwap ? "swap" : "transfer",
          amountRaw: Math.round(amount * Math.pow(10, Math.min(decimals, 6))).toString(),
          amountFormatted: amount,
          usdValue: usdVal,
          isLarge,
          percentOfSupply: pct,
          explorerUrl: explorerTxUrl(chain, sig.signature),
        });
      }
    }

    // Activity buckets
    const buckets: ActivityBucket[] = [];
    if (transfers.length > 0) {
      const grouped = new Map<string, { transfers: number; volumeTokens: number }>();
      for (const t of transfers) {
        const label = t.timestamp
          ? new Date(t.timestamp * 1000).toISOString().slice(11, 16) + " UTC"
          : `Slot ${t.blockNumber}`;
        const cur = grouped.get(label) || { transfers: 0, volumeTokens: 0 };
        cur.transfers += 1;
        cur.volumeTokens += t.amountFormatted;
        grouped.set(label, cur);
      }
      for (const [label, v] of grouped.entries()) {
        buckets.push({ label, transfers: v.transfers, volumeTokens: v.volumeTokens });
      }
    }

    const volume24hUsd =
      dexMarket?.volume24hUsd ??
      (jupToken?.stats24h
        ? Number(jupToken.stats24h.buyVolume || 0) + Number(jupToken.stats24h.sellVolume || 0) || null
        : null);
    const txns24h = pools.length
      ? pools.reduce((s, p) => s + (p.txns24hBuys || 0) + (p.txns24hSells || 0), 0)
      : jupToken?.stats24h
        ? Number(jupToken.stats24h.numBuys || 0) + Number(jupToken.stats24h.numSells || 0) || null
        : null;

    const activity: ActivitySummary = {
      recentTransfers: transfers,
      largeTransferCount: transfers.filter((t) => t.isLarge).length,
      activeWalletsCount: activeWallets.size,
      volume24hUsd,
      txns24h,
      buckets,
      dataSource: transfers.length > 0 ? "solana_rpc" : "unavailable",
      note: transfers.length > 0
        ? `Parsed ${transfers.length} recent onchain token movements from Solana RPC transaction balance deltas.`
        : "No recent parsed token movements were returned by the public RPC for this mint.",
    };

    // Security findings & verification checklist
    const tokenExplorerUrl = explorerTokenUrl(chain, mintAddress);
    const findings = evaluateSolanaSecurityFindings({
      mintAddress,
      tokenExplorerUrl,
      accountUrl: (addr) => explorerAddressUrl(chain, addr),
      tokenProgram,
      mintAuthority,
      freezeAuthority,
      metadataMutable,
      updateAuthority,
      extensions: token2022Extensions,
      programUpgradeability,
      pumpFun,
      lpStatus,
    });

    const severityCounts: Record<Severity, number> = {
      Critical: 0,
      High: 0,
      Medium: 0,
      Low: 0,
      Informational: 0,
    };
    for (const f of findings) severityCounts[f.severity]++;

    const verificationChecklist: VerificationItem[] = [
      {
        check: "SPL / Token-2022 Mint Account",
        status: "confirmed",
        detail: `Verified ${tokenProgram === "token-2022" ? "Token-2022" : "SPL Token"} mint on ${chain.name} (${decimals} decimals, supply ${totalSupplyFormatted.toLocaleString()}).`,
        source: "Solana RPC",
      },
      {
        check: "Mint & Freeze Authorities",
        status: "confirmed",
        detail: `Mint authority: ${mintAuthority ? "active" : "revoked"} · Freeze authority: ${freezeAuthority ? "active" : "revoked"}.`,
        source: "Solana RPC",
      },
      {
        check: "Onchain Metadata & Mutability",
        status: metaplex || inlineMeta ? "confirmed" : "unavailable",
        detail: metaplex
          ? `Metaplex PDA read onchain (mutable: ${metaplex.isMutable ? "yes" : "no"}).${metaplex.updateAuthority ? ` Update authority: ${metaplex.updateAuthority}.` : ""}`
          : inlineMeta
            ? "Token-2022 inline metadata extension read onchain."
            : "No onchain Metaplex or Token-2022 metadata account found; name/symbol may come from market indexers.",
        source: metaplex ? "Metaplex PDA" : inlineMeta ? "Token-2022" : undefined,
      },
      {
        check: "Token-2022 Extensions",
        status: "confirmed",
        detail:
          tokenProgram === "token-2022"
            ? token2022Extensions.length
              ? `Inspected ${token2022Extensions.length} Token-2022 extension${token2022Extensions.length === 1 ? "" : "s"} directly from parsed mint data.`
              : "Token-2022 mint has no active extensions."
            : "Standard SPL Token Program (Token-2022 extensions do not apply).",
        source: "Solana RPC",
      },
      {
        check: "LP Lock / Burn Verification",
        status: lpStatus?.determined ? "confirmed" : "unavailable",
        detail: lpStatus?.note || "LP lock/burn status unavailable.",
        source: lpStatus?.determined ? "RugCheck" : undefined,
      },
      {
        check: "Top Holders & Concentration",
        status: holderSource !== "unavailable" ? "confirmed" : "unavailable",
        detail: holderScopeNote,
        source: holderSource === "solana_rpc" ? "Solana RPC" : holderSource === "rugcheck_indexed" ? "RugCheck" : undefined,
      },
      {
        check: "Total Holder Count",
        status: totalIdentifiableHolders !== null ? "confirmed" : "unavailable",
        detail:
          totalIdentifiableHolders !== null
            ? `${totalIdentifiableHolders.toLocaleString()} indexed holders.`
            : "Total holder count is unavailable from public RPC for this mint.",
        source: jupToken?.holderCount ? "Jupiter" : rugCheck?.totalHolders ? "RugCheck" : undefined,
      },
    ];

    const verificationStatus: TokenReport["overview"]["verificationStatus"] =
      metaplex || inlineMeta ? "verified" : "partial";

    return {
      generatedAt: new Date().toISOString(),
      chain: chainKey,
      chainName: chain.name,
      latestBlock: slotRes.result || 0,
      overview: {
        address: mintAddress,
        chain: chainKey,
        chainName: chain.name,
        name,
        symbol,
        imageUrl,
        decimals,
        totalSupplyRaw,
        totalSupplyFormatted,
        priceUsd,
        priceChange24h: dexMarket?.priceChange24h ?? jupToken?.stats24h?.priceChange ?? null,
        priceSource,
        marketCapUsd,
        fdvUsd,
        tokenProgram,
        tokenProgramAddress: ownerProgram,
        mintAuthority,
        freezeAuthority,
        updateAuthority,
        metadataMutable,
        metadataUri,
        verificationStatus,
        verificationSource: metaplex ? "Metaplex PDA" : inlineMeta ? "Token-2022" : null,
        token2022Extensions,
        pumpFun,
        programUpgradeability,
        explorerUrl: explorerAddressUrl(chain, mintAddress),
        tokenExplorerUrl,
      },
      findings,
      severityCounts,
      verificationChecklist,
      holders,
      liquidity,
      activity,
      disclaimer:
        "zero presents verifiable onchain and market evidence as of the current Solana slot. Findings are not financial advice and never guarantee that a token is safe or malicious.",
    };
  });
}
