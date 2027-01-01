import {
  formatUnits,
  getAddress,
  isAddress,
  zeroAddress,
  type Address,
  type Hex,
} from "viem";
import {
  CHAINS,
  explorerAddressUrl,
  explorerBlockUrl,
  explorerTokenUrl,
  explorerTxUrl,
  type ChainKey,
} from "./chains";
import { cached } from "./cache";
import {
  detectMinimalProxyEip1167,
  EIP1822_UUPS_SLOT,
  EIP1967_ADMIN_SLOT,
  EIP1967_BEACON_SLOT,
  EIP1967_IMPLEMENTATION_SLOT,
  ERC20_ABI,
  EVENT_TOPICS,
  extractAddressFromSlot,
  getClient,
  safeReadContract,
  scanBytecodeSelectors,
} from "./rpc";
import {
  fetchBlockscoutContract,
  fetchBlockscoutHolders,
  fetchBlockscoutToken,
  fetchBlockscoutTransfers,
  fetchDexScreenerToken,
  fetchSourcifyContract,
} from "./providers";
import type {
  ActivityBucket,
  ActivitySummary,
  ActivityTransfer,
  HolderEntry,
  HolderIntelligence,
  LiquiditySummary,
  ProxyInfo,
  SecurityFinding,
  Severity,
  TokenReport,
  VerificationItem,
} from "./types";

const BURN_ADDRESSES = new Set([
  "0x0000000000000000000000000000000000000000",
  "0x000000000000000000000000000000000000dead",
  "0x0000000000000000000000000000000000000001",
]);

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
    excludedLpPct: sum(sorted.filter((e) => e.category === "lp")),
    excludedInfrastructurePct: sum(sorted.filter((e) => e.category === "infrastructure")),
  };
}

export function classifyHolderAddress(
  address: string,
  lpAddresses: Set<string>,
  isContract: boolean,
  knownLabel?: string | null
): { category: HolderEntry["category"]; label: string | null } {
  const lower = address.toLowerCase();
  if (BURN_ADDRESSES.has(lower)) {
    return { category: "burn", label: lower.endsWith("dead") ? "Burn (0x...dEaD)" : "Null / Burn" };
  }
  if (lpAddresses.has(lower)) {
    return { category: "lp", label: knownLabel || "DEX Liquidity Pool" };
  }
  if (isContract) {
    return { category: "infrastructure", label: knownLabel || "Smart Contract / Infrastructure" };
  }
  return { category: "eoa", label: knownLabel || null };
}

export function analyzeAbiAndSource(
  abiNames: Set<string>,
  sourceCombined: string,
  selectors: ReturnType<typeof scanBytecodeSelectors>,
  contractUrl: string,
  implUrl: string | null,
  ownerAddress: string | null,
  ownerType: TokenReport["overview"]["ownerType"],
  paused: boolean | null,
  proxy: ProxyInfo
): SecurityFinding[] {
  const findings: SecurityFinding[] = [];
  const hasAbi = abiNames.size > 0;
  const hasSource = sourceCombined.length > 0;
  const evBase = [
    { label: "Inspect contract on explorer", url: contractUrl, kind: "contract" as const },
    ...(implUrl ? [{ label: "Inspect implementation", url: implUrl, kind: "implementation" as const }] : []),
  ];

  const hasFn = (patterns: RegExp[], selectorCategory?: string) => {
    for (const fn of abiNames) {
      if (patterns.some((p) => p.test(fn))) return { hit: true, method: "verified_abi" as const, matched: fn };
    }
    if (selectorCategory) {
      const sel = selectors.find((s) => s.category === selectorCategory);
      if (sel) return { hit: true, method: "bytecode_selector" as const, matched: sel.name };
    }
    return { hit: false, method: null, matched: null };
  };

  // 1. Upgradeable Proxy
  if (proxy.isProxy) {
    const sev: Severity = proxy.adminAddress || ownerType !== "renounced" ? "High" : "Medium";
    findings.push({
      id: "proxy-upgradeable",
      severity: sev,
      title: `Upgradeable proxy architecture (${proxy.proxyType || "EIP-1967"})`,
      reason: proxy.implementationAddress
        ? `Contract delegates execution to implementation ${proxy.implementationAddress}. ${proxy.adminAddress ? `Proxy admin is ${proxy.adminAddress}.` : "An authorized admin can replace contract logic in future upgrades."}`
        : "Contract uses proxy storage slots or delegatecall forwarding, allowing logic changes if an admin remains active.",
      mechanism: "Proxy / Upgradeability",
      source: "storage_slot",
      confirmed: true,
      evidence: evBase,
    });
  }

  // 2. Ownership status
  if (ownerType === "eoa" && ownerAddress) {
    findings.push({
      id: "owner-eoa",
      severity: "High",
      title: "Privileged owner is an externally owned account (EOA)",
      reason: `owner() resolves to ${ownerAddress}, which has no contract bytecode (not a multisig or timelock). A single private key controls privileged functions.`,
      mechanism: "Ownership & Access Control",
      source: "onchain_read",
      confirmed: true,
      evidence: [
        { label: `Owner ${ownerAddress.slice(0, 6)}...${ownerAddress.slice(-4)}`, url: contractUrl.replace(/\/address\/.+$/, `/address/${ownerAddress}`), kind: "address" },
        ...evBase,
      ],
    });
  } else if (ownerType === "contract" && ownerAddress) {
    findings.push({
      id: "owner-contract",
      severity: "Low",
      title: "Contract ownership is held by a smart contract",
      reason: `owner() resolves to contract ${ownerAddress} (such as a multisig, governance controller, or bridge gateway) rather than an EOA.`,
      mechanism: "Ownership & Access Control",
      source: "onchain_read",
      confirmed: true,
      evidence: [
        { label: `Owner contract ${ownerAddress.slice(0, 6)}...${ownerAddress.slice(-4)}`, url: contractUrl.replace(/\/address\/.+$/, `/address/${ownerAddress}`), kind: "address" },
      ],
    });
  } else if (ownerType === "renounced") {
    findings.push({
      id: "owner-renounced",
      severity: "Informational",
      title: "Ownership appears renounced (zero address)",
      reason: "owner() returns the zero address (0x0000...0000). Note that role-based AccessControl or proxy admins may still exist independently.",
      mechanism: "Ownership & Access Control",
      source: "onchain_read",
      confirmed: true,
      evidence: evBase,
    });
  }

  // 3. Minting capability
  const mintCheck = hasFn([/^mint$/i, /^_?mintto$/i, /^bridgemint$/i, /^issue$/i], "mint");
  if (mintCheck.hit) {
    const isBridge = /bridge|gateway|l2|arbitrum/i.test(sourceCombined);
    findings.push({
      id: "mint-capability",
      severity: ownerType === "renounced" ? "Medium" : isBridge ? "Medium" : "High",
      title: "Minting mechanism detected",
      reason: `Detected ${mintCheck.matched} (${mintCheck.method === "verified_abi" ? "verified ABI" : "bytecode selector"}). ${isBridge ? "Source indicates canonical bridge or gateway minting semantics." : "Authorized roles may increase total supply and dilute holders."}`,
      mechanism: "Supply Control",
      source: mintCheck.method!,
      confirmed: mintCheck.method === "verified_abi",
      evidence: evBase,
    });
  }

  // 4. Pause capability
  const pauseCheck = hasFn([/^pause$/i, /^setpaused$/i, /^freezeall$/i], "pause");
  if (paused === true) {
    findings.push({
      id: "currently-paused",
      severity: "Critical",
      title: "Token transfers are currently PAUSED",
      reason: "Onchain call paused() returned true. Holders may be unable to transfer or sell tokens while paused.",
      mechanism: "Transfer Restrictions",
      source: "onchain_read",
      confirmed: true,
      evidence: evBase,
    });
  } else if (pauseCheck.hit) {
    findings.push({
      id: "pause-capability",
      severity: "Medium",
      title: "Contract can pause token transfers",
      reason: `Detected ${pauseCheck.matched}. An authorized pauser or admin can halt transfers.`,
      mechanism: "Transfer Restrictions",
      source: pauseCheck.method!,
      confirmed: pauseCheck.method === "verified_abi",
      evidence: evBase,
    });
  }

  // 5. Blacklist / Freeze capability
  const blacklistCheck = hasFn(
    [/blacklist/i, /blocklist/i, /denylist/i, /^freeze(account|address)?$/i, /setbot/i],
    "blacklist"
  );
  if (blacklistCheck.hit) {
    findings.push({
      id: "blacklist-capability",
      severity: "High",
      title: "Address blacklist or freeze mechanism detected",
      reason: `Detected ${blacklistCheck.matched}. Privileged accounts can restrict specific addresses from sending or receiving tokens.`,
      mechanism: "Transfer Restrictions",
      source: blacklistCheck.method!,
      confirmed: blacklistCheck.method === "verified_abi",
      evidence: evBase,
    });
  }

  // 6. Modifiable fees / taxes
  const feeCheck = hasFn([/set.*(fee|tax)/i, /update.*(fee|tax)/i, /excludefromfee/i], "fee");
  if (feeCheck.hit) {
    findings.push({
      id: "fee-modifiable",
      severity: "Medium",
      title: "Transfer fee or tax parameters detected",
      reason: `Detected ${feeCheck.matched}. Transfer fees can reduce realized proceeds or be modified by privileged accounts.`,
      mechanism: "Fee / Tax Controls",
      source: feeCheck.method!,
      confirmed: feeCheck.method === "verified_abi",
      evidence: evBase,
    });
  }

  // 7. MaxTx / MaxWallet / Trading toggle restrictions
  const restrictCheck = hasFn(
    [/setmax(tx|wallet|transaction)/i, /trading(enabled|open)/i, /cooldown/i],
    "restriction"
  );
  if (restrictCheck.hit) {
    findings.push({
      id: "transfer-limits",
      severity: "Medium",
      title: "Configurable transfer or wallet limits detected",
      reason: `Detected ${restrictCheck.matched}. Contract contains logic that can cap transaction size, wallet balance, or trading windows.`,
      mechanism: "Transfer Restrictions",
      source: restrictCheck.method!,
      confirmed: restrictCheck.method === "verified_abi",
      evidence: evBase,
    });
  }

  // 8. AccessControl roles
  const roleCheck = hasFn([/^grantrole$/i, /^revokerole$/i]);
  if (roleCheck.hit) {
    findings.push({
      id: "role-access-control",
      severity: "Informational",
      title: "Role-based access control (AccessControl) present",
      reason: "Contract exposes grantRole/revokeRole functions. Role holders may exercise privileged actions independent of Ownable.owner().",
      mechanism: "Ownership & Access Control",
      source: "verified_abi",
      confirmed: true,
      evidence: evBase,
    });
  }

  // 9. Selfdestruct or raw delegatecall in verified source
  if (hasSource && /\bselfdestruct\s*\(/i.test(sourceCombined)) {
    findings.push({
      id: "selfdestruct-present",
      severity: "Critical",
      title: "selfdestruct instruction found in verified source",
      reason: "Verified source code references selfdestruct(), which could permanently destroy contract state if reachable.",
      mechanism: "Destructive Opcode",
      source: "verified_source",
      confirmed: true,
      evidence: evBase,
    });
  }

  // 10. Unverified contract warning
  if (!hasAbi && !hasSource) {
    findings.push({
      id: "unverified-source",
      severity: "Medium",
      title: "Contract source code is not verified on public registries",
      reason: "Neither Sourcify nor Blockscout returned verified source/ABI for this contract. Findings below rely on onchain storage slots, live calls, and bytecode selector heuristics.",
      mechanism: "Source Verification",
      source: "explorer_api",
      confirmed: true,
      evidence: evBase,
    });
  }

  findings.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  return findings;
}

export async function analyzeToken(
  rawAddress: string,
  chainKey: ChainKey = "mainnet"
): Promise<TokenReport> {
  const trimmed = rawAddress.trim();
  if (!isAddress(trimmed)) {
    throw new AnalysisError(
      400,
      "INVALID_ADDRESS",
      "Enter a valid 42-character EVM token address (0x...)."
    );
  }

  const address = getAddress(trimmed) as Address;
  const chain = CHAINS[chainKey];

  return cached(`report:${chainKey}:${address}`, 45_000, async () => {
    const client = getClient(chainKey);

    const [latestBlockBig, bytecode] = await Promise.all([
      client.getBlockNumber(),
      client.getBytecode({ address }),
    ]);

    const latestBlock = Number(latestBlockBig);
    if (!bytecode || bytecode === "0x") {
      throw new AnalysisError(
        404,
        "NOT_A_CONTRACT",
        `No contract bytecode exists at ${address} on ${chain.name}. This appears to be an externally owned wallet (EOA) or an unused address.`
      );
    }

    // Parallel onchain reads + storage slots + external providers
    const [
      nameRead,
      symbolRead,
      decimalsRead,
      totalSupplyRead,
      ownerRead,
      getOwnerRead,
      adminRead,
      pausedRead,
      implSlot,
      adminSlot,
      beaconSlot,
      uupsSlot,
      sourcify,
      bsToken,
      bsContract,
      dexMarket,
    ] = await Promise.all([
      safeReadContract<string>(client, address, "name"),
      safeReadContract<string>(client, address, "symbol"),
      safeReadContract<number>(client, address, "decimals"),
      safeReadContract<bigint>(client, address, "totalSupply"),
      safeReadContract<Address>(client, address, "owner"),
      safeReadContract<Address>(client, address, "getOwner"),
      safeReadContract<Address>(client, address, "admin"),
      safeReadContract<boolean>(client, address, "paused"),
      client.getStorageAt({ address, slot: EIP1967_IMPLEMENTATION_SLOT }).catch(() => null),
      client.getStorageAt({ address, slot: EIP1967_ADMIN_SLOT }).catch(() => null),
      client.getStorageAt({ address, slot: EIP1967_BEACON_SLOT }).catch(() => null),
      client.getStorageAt({ address, slot: EIP1822_UUPS_SLOT }).catch(() => null),
      fetchSourcifyContract(chainKey, address),
      fetchBlockscoutToken(chainKey, address),
      fetchBlockscoutContract(chainKey, address),
      fetchDexScreenerToken(chainKey, address),
    ]);

    // Validate that it behaves like an ERC-20 token
    const decimals =
      typeof decimalsRead === "number"
        ? decimalsRead
        : bsToken?.decimals
          ? Number(bsToken.decimals)
          : 18;
    const totalSupplyBig =
      typeof totalSupplyRead === "bigint"
        ? totalSupplyRead
        : bsToken?.total_supply
          ? BigInt(bsToken.total_supply)
          : null;

    if (totalSupplyBig === null && !nameRead && !symbolRead && !bsToken?.symbol) {
      throw new AnalysisError(
        422,
        "NOT_ERC20",
        `Contract at ${address} on ${chain.name} does not expose standard ERC-20 metadata (name, symbol, totalSupply).`
      );
    }

    const totalSupply = totalSupplyBig ?? 0n;
    const totalSupplyFormatted = Number(formatUnits(totalSupply, decimals));
    const name = nameRead || bsToken?.name || "Unknown Token";
    const symbol = symbolRead || bsToken?.symbol || "UNKNOWN";

    // Proxy resolution
    const minimalImpl = detectMinimalProxyEip1167(bytecode);
    const slotImpl = extractAddressFromSlot(implSlot) || extractAddressFromSlot(uupsSlot);
    const slotAdmin = extractAddressFromSlot(adminSlot);
    const slotBeacon = extractAddressFromSlot(beaconSlot);
    const sourcifyImpl = sourcify?.proxyResolution?.implementations?.[0]?.address
      ? getAddress(sourcify.proxyResolution.implementations[0].address)
      : null;
    const bsImpl = bsContract?.implementations?.[0]?.address_hash || bsContract?.implementations?.[0]?.address || null;

    const implementationAddress = slotImpl || minimalImpl || sourcifyImpl || (bsImpl ? getAddress(bsImpl) : null);
    const isProxy = Boolean(
      implementationAddress ||
        slotBeacon ||
        sourcify?.proxyResolution?.isProxy ||
        bsContract?.proxy_type
    );

    const proxyType = minimalImpl
      ? "EIP-1167 Minimal Proxy"
      : slotBeacon
        ? "EIP-1967 Beacon Proxy"
        : extractAddressFromSlot(uupsSlot)
          ? "EIP-1822 UUPS Proxy"
          : slotImpl || sourcify?.proxyResolution?.isProxy
            ? sourcify?.proxyResolution?.proxyType || "EIP-1967 Proxy"
            : bsContract?.proxy_type || null;

    // Fetch implementation Sourcify/Blockscout metadata & bytecode if proxy
    const [implSourcify, implBsContract, implBytecode] = implementationAddress
      ? await Promise.all([
          fetchSourcifyContract(chainKey, implementationAddress),
          fetchBlockscoutContract(chainKey, implementationAddress),
          client.getBytecode({ address: implementationAddress as Address }).catch(() => null),
        ])
      : [null, null, null];

    const proxy: ProxyInfo = {
      isProxy,
      proxyType,
      implementationAddress,
      adminAddress: slotAdmin,
      beaconAddress: slotBeacon,
      implementationVerified: Boolean(implSourcify?.match || implBsContract?.is_verified),
    };

    // Owner analysis
    const rawOwner = ownerRead || getOwnerRead || adminRead || slotAdmin || null;
    let ownerAddress: string | null = null;
    let ownerType: TokenReport["overview"]["ownerType"] = "unknown";
    if (rawOwner) {
      const checked = getAddress(rawOwner);
      ownerAddress = checked;
      if (checked === zeroAddress) {
        ownerType = "renounced";
      } else {
        const ownerCode = await client.getBytecode({ address: checked as Address }).catch(() => null);
        ownerType = ownerCode && ownerCode !== "0x" ? "contract" : "eoa";
      }
    }

    // Verification status & merged ABI/source
    const verifiedMatch = sourcify?.match || (bsContract?.is_verified ? "exact_match" : bsContract?.is_partially_verified ? "match" : null);
    const verificationStatus: TokenReport["overview"]["verificationStatus"] =
      verifiedMatch === "exact_match"
        ? "verified"
        : verifiedMatch === "match"
          ? "partial"
          : "unverified";
    const verificationSource = sourcify?.match
      ? "Sourcify v2"
      : bsContract?.is_verified || bsContract?.is_partially_verified
        ? "Blockscout"
        : null;

    const abiNames = new Set<string>();
    for (const item of [
      ...(sourcify?.abi || []),
      ...(bsContract?.abi || []),
      ...(implSourcify?.abi || []),
      ...(implBsContract?.abi || []),
    ]) {
      if (item.type === "function" && item.name) abiNames.add(item.name);
    }

    const sourceParts: string[] = [];
    if (sourcify?.sources) {
      for (const s of Object.values(sourcify.sources)) sourceParts.push(s.content || "");
    }
    if (implSourcify?.sources) {
      for (const s of Object.values(implSourcify.sources)) sourceParts.push(s.content || "");
    }
    if (bsContract?.source_code) sourceParts.push(bsContract.source_code);
    if (implBsContract?.source_code) sourceParts.push(implBsContract.source_code);
    const sourceCombined = sourceParts.join("\n");

    const selectors = [
      ...scanBytecodeSelectors(bytecode),
      ...(implBytecode ? scanBytecodeSelectors(implBytecode) : []),
    ];

    const contractUrl = explorerAddressUrl(chain, address);
    const implUrl = implementationAddress ? explorerAddressUrl(chain, implementationAddress) : null;

    const findings = analyzeAbiAndSource(
      abiNames,
      sourceCombined,
      selectors,
      contractUrl,
      implUrl,
      ownerAddress,
      ownerType,
      pausedRead,
      proxy
    );

    const severityCounts: Record<Severity, number> = {
      Critical: 0,
      High: 0,
      Medium: 0,
      Low: 0,
      Informational: 0,
    };
    for (const f of findings) severityCounts[f.severity]++;

    // Price & Liquidity
    const priceUsd =
      dexMarket?.priceUsd ??
      (bsToken?.exchange_rate ? Number(bsToken.exchange_rate) : null);
    const marketCapUsd =
      dexMarket?.marketCapUsd ??
      (bsToken?.circulating_market_cap ? Number(bsToken.circulating_market_cap) : null) ??
      (priceUsd !== null && totalSupplyFormatted > 0 ? priceUsd * totalSupplyFormatted : null);
    const fdvUsd =
      dexMarket?.fdvUsd ??
      (priceUsd !== null && totalSupplyFormatted > 0 ? priceUsd * totalSupplyFormatted : null);

    const pools = dexMarket?.pools || [];
    const totalLiquidityUsd = dexMarket?.liquidityUsd ?? (pools.length
      ? pools.reduce((sum, p) => sum + (p.liquidityUsd || 0), 0)
      : null);

    const liquidity: LiquiditySummary = {
      totalLiquidityUsd,
      poolCount: pools.length,
      pools,
      dataSource: pools.length ? "dexscreener" : "unavailable",
      lpHistoryNote: pools.length
        ? `Sum of ${pools.length} unique DexScreener pool${pools.length === 1 ? "" : "s"} that include this token, counted once per pool address.${dexMarket?.truncated ? " DexScreener returned a full page of 30 pairs, so additional smaller pools may be omitted." : ""} Historical LP mint/burn lock timelines require an LP-event indexer and are not fabricated.`
        : "No indexed DEX liquidity pools were found for this token on Robinhood Chain.",
    };

    const lpAddressSet = new Set(pools.map((p) => p.pairAddress.toLowerCase()));

    // Recent Transfers (Blockscout first if available, else RPC eth_getLogs)
    const [bsHolders, bsTransfers] = await Promise.all([
      fetchBlockscoutHolders(chainKey, address),
      fetchBlockscoutTransfers(chainKey, address),
    ]);

    let transfers: ActivityTransfer[] = [];
    let blockWindowStart: number | null = null;
    let blockWindowEnd: number | null = latestBlock;
    let activitySource: ActivitySummary["dataSource"] = "unavailable";
    let activityNote = "";
    const candidateWallets = new Set<string>();

    if (bsTransfers && bsTransfers.length > 0) {
      activitySource = "blockscout";
      activityNote = `Showing the latest ${bsTransfers.length} indexed transfers from Blockscout.`;
      transfers = bsTransfers.slice(0, 50).map((t) => {
        const rawVal = BigInt(t.total?.value || "0");
        const amt = Number(formatUnits(rawVal, decimals));
        const pct = totalSupplyFormatted > 0 ? (amt / totalSupplyFormatted) * 100 : null;
        const usdValue = priceUsd !== null ? amt * priceUsd : null;
        const isLarge = (pct !== null && pct >= 0.5) || (usdValue !== null && usdValue >= 10_000);
        const from = getAddress(t.from.hash);
        const to = getAddress(t.to.hash);
        candidateWallets.add(from);
        candidateWallets.add(to);
        const txHash = t.tx_hash || t.transaction_hash || "";
        const blk = t.block_number || latestBlock;
        return {
          txHash,
          blockNumber: blk,
          timestamp: t.timestamp ? Math.floor(Date.parse(t.timestamp) / 1000) : null,
          from,
          to,
          amountRaw: rawVal.toString(),
          amountFormatted: amt,
          usdValue,
          isLarge,
          percentOfSupply: pct,
          explorerTxUrl: explorerTxUrl(chain, txHash),
          explorerBlockUrl: explorerBlockUrl(chain, blk),
        };
      });
      blockWindowStart = Math.min(...transfers.map((t) => t.blockNumber));
      blockWindowEnd = Math.max(...transfers.map((t) => t.blockNumber));
    } else {
      // Pull directly from Robinhood Chain RPC eth_getLogs (last 12,000 blocks)
      const windowSize = 12_000;
      const fromBlk = Math.max(0, latestBlock - windowSize);
      blockWindowStart = fromBlk;
      try {
        const logs = await client.request({
          method: "eth_getLogs",
          params: [
            {
              address,
              fromBlock: `0x${fromBlk.toString(16)}` as Hex,
              toBlock: `0x${latestBlock.toString(16)}` as Hex,
              topics: [EVENT_TOPICS.Transfer],
            },
          ],
        });
        activitySource = "rpc_logs";
        const rawLogs = Array.isArray(logs) ? logs : [];
        activityNote = `Pulled directly from Robinhood Chain RPC eth_getLogs across blocks ${fromBlk.toLocaleString()}–${latestBlock.toLocaleString()} (${rawLogs.length} Transfer events found).`;

        const recentSlice = rawLogs.slice(-60).reverse();
        for (const l of rawLogs.slice(-400)) {
          if (l.topics?.[1] && l.topics?.[2]) {
            const from = extractAddressFromSlot(l.topics[1] as Hex);
            const to = extractAddressFromSlot(l.topics[2] as Hex);
            if (from) candidateWallets.add(from);
            if (to) candidateWallets.add(to);
          }
        }

        transfers = recentSlice
          .filter((l) => l.topics?.length >= 3 && l.transactionHash)
          .map((l) => {
            const from = extractAddressFromSlot(l.topics[1] as Hex) || zeroAddress;
            const to = extractAddressFromSlot(l.topics[2] as Hex) || zeroAddress;
            const rawVal = l.data && l.data !== "0x" ? BigInt(l.data) : 0n;
            const amt = Number(formatUnits(rawVal, decimals));
            const pct = totalSupplyFormatted > 0 ? (amt / totalSupplyFormatted) * 100 : null;
            const usdValue = priceUsd !== null ? amt * priceUsd : null;
            const isLarge = (pct !== null && pct >= 0.5) || (usdValue !== null && usdValue >= 10_000);
            const blk = parseInt(l.blockNumber || "0x0", 16);
            return {
              txHash: l.transactionHash!,
              blockNumber: blk,
              timestamp: null,
              from,
              to,
              amountRaw: rawVal.toString(),
              amountFormatted: amt,
              usdValue,
              isLarge,
              percentOfSupply: pct,
              explorerTxUrl: explorerTxUrl(chain, l.transactionHash!),
              explorerBlockUrl: explorerBlockUrl(chain, blk),
            };
          });
      } catch {
        activitySource = "unavailable";
        activityNote = "RPC eth_getLogs request timed out or exceeded provider range for this token.";
      }
    }

    // Build Activity Buckets for chart (6 buckets across transfer window)
    const buckets: ActivityBucket[] = [];
    if (transfers.length > 0) {
      const sorted = [...transfers].sort((a, b) => a.blockNumber - b.blockNumber);
      const minB = sorted[0].blockNumber;
      const maxB = sorted[sorted.length - 1].blockNumber;
      const span = Math.max(1, maxB - minB);
      const count = Math.min(8, Math.max(4, Math.ceil(sorted.length / 4)));
      for (let i = 0; i < count; i++) {
        const bStart = minB + Math.floor((span * i) / count);
        const bEnd = i === count - 1 ? maxB + 1 : minB + Math.floor((span * (i + 1)) / count);
        const slice = sorted.filter((t) => t.blockNumber >= bStart && t.blockNumber < bEnd);
        buckets.push({
          label: `#${bStart.toLocaleString().slice(-6)}`,
          transfers: slice.length,
          volumeTokens: slice.reduce((s, t) => s + t.amountFormatted, 0),
          largeTransfers: slice.filter((t) => t.isLarge).length,
        });
      }
    }

    const activeWalletSet = new Set<string>();
    let totalVolumeTokens = 0;
    for (const t of transfers) {
      if (t.from !== zeroAddress) activeWalletSet.add(t.from.toLowerCase());
      if (t.to !== zeroAddress) activeWalletSet.add(t.to.toLowerCase());
      totalVolumeTokens += t.amountFormatted;
    }

    const activity: ActivitySummary = {
      recentTransferCount: transfers.length,
      activeWallets: activeWalletSet.size,
      totalVolumeTokens,
      totalVolumeUsd: priceUsd !== null ? totalVolumeTokens * priceUsd : null,
      largeTransferCount: transfers.filter((t) => t.isLarge).length,
      blockWindowStart,
      blockWindowEnd,
      transfers,
      buckets,
      dataSource: activitySource,
      note: activityNote,
    };

    // Holder Intelligence
    let holders: HolderIntelligence;
    if (bsHolders && bsHolders.length > 0) {
      const entries: HolderEntry[] = bsHolders.map((h) => {
        const addr = getAddress(h.address.hash);
        const bal = Number(formatUnits(BigInt(h.value || "0"), decimals));
        const pct = totalSupplyFormatted > 0 ? (bal / totalSupplyFormatted) * 100 : 0;
        const { category, label } = classifyHolderAddress(
          addr,
          lpAddressSet,
          Boolean(h.address.is_contract),
          h.address.name
        );
        return {
          address: addr,
          balanceRaw: h.value || "0",
          balanceFormatted: bal,
          percentage: pct,
          category,
          label,
          isContract: Boolean(h.address.is_contract),
          explorerUrl: explorerAddressUrl(chain, addr),
        };
      });

      entries.sort((x, y) => y.balanceFormatted - x.balanceFormatted);
      const eoaHolders = entries.filter((e) => e.category === "eoa");
      const excluded = entries.filter((e) => e.category !== "eoa");
      holders = {
        totalIdentifiableHolders: Number(bsToken?.holders_count || bsToken?.holders || entries.length) || entries.length,
        dataSource: "blockscout_indexed",
        dataScopeNote: `Indexed holder table from ${chain.name} Blockscout API. Burn addresses, DEX LP pools, and smart-contract infrastructure wallets are excluded from concentration metrics.`,
        ...(() => {
          const c = concentrationFromHolders(entries);
          return {
            top10ConcentrationPct: c.top10ConcentrationPct ?? 0,
            top20ConcentrationPct: c.top20ConcentrationPct ?? 0,
            excludedBurnPct: c.excludedBurnPct,
            excludedLpPct: c.excludedLpPct,
            excludedInfrastructurePct: c.excludedInfrastructurePct,
          };
        })(),
        holders: eoaHolders,
        excludedHolders: excluded,
        historicalChangesNote: "Historical holder-count time series is unavailable from the public Blockscout v2 endpoint.",
      };
    } else {
      // Mainnet RPC fallback: query live balanceOf + getCode for active addresses + known LP/burn addresses
      for (const lp of lpAddressSet) { if (isAddress(lp)) candidateWallets.add(getAddress(lp)); }
      candidateWallets.add("0x000000000000000000000000000000000000dEaD");
      const sampleList = [...candidateWallets].slice(0, 45);

      const balances = await Promise.all(
        sampleList.map(async (addr) => {
          try {
            const [bal, code] = await Promise.all([
              client.readContract({
                address,
                abi: ERC20_ABI,
                functionName: "balanceOf",
                args: [addr as Address],
              }),
              client.getBytecode({ address: addr as Address }).catch(() => "0x"),
            ]);
            return { addr, bal: bal as bigint, isContract: Boolean(code && code !== "0x") };
          } catch {
            return null;
          }
        })
      );

      const nonZero = balances
        .filter((x): x is { addr: string; bal: bigint; isContract: boolean } => Boolean(x && x.bal > 0n))
        .sort((a, b) => (b.bal > a.bal ? 1 : b.bal < a.bal ? -1 : 0));

      const entries: HolderEntry[] = nonZero.map((x) => {
        const balNum = Number(formatUnits(x.bal, decimals));
        const pct = totalSupplyFormatted > 0 ? (balNum / totalSupplyFormatted) * 100 : 0;
        const { category, label } = classifyHolderAddress(x.addr, lpAddressSet, x.isContract);
        return {
          address: x.addr,
          balanceRaw: x.bal.toString(),
          balanceFormatted: balNum,
          percentage: pct,
          category,
          label,
          isContract: x.isContract,
          explorerUrl: explorerAddressUrl(chain, x.addr),
        };
      });

      const eoaHolders = entries.filter((e) => e.category === "eoa");
      const excluded = entries.filter((e) => e.category !== "eoa");

      holders = {
        totalIdentifiableHolders: entries.length || null,
        dataSource: entries.length ? "rpc_active_sample" : "unavailable",
        dataScopeNote:
          "Mainnet Blockscout API is behind Cloudflare bot protection for server requests. PROOF queried live onchain balanceOf() and bytecode classification for active wallets observed in recent blocks plus known DEX pools. Dormant historical holders outside this window are not included.",
        ...concentrationFromHolders(entries),
        holders: eoaHolders,
        excludedHolders: excluded,
        historicalChangesNote:
          "Historical holder-count charts require an unobstructed full-chain holder indexer (unavailable on public Mainnet endpoints).",
      };
    }

    // Confirmed vs Unverified checks
    const confirmedChecks: VerificationItem[] = [
      {
        check: "ERC-20 onchain metadata & total supply",
        status: "confirmed",
        detail: `Read directly from ${chain.name} RPC at block #${latestBlock.toLocaleString()}.`,
        source: "Robinhood Chain RPC",
      },
      {
        check: "EIP-1967 / EIP-1822 / EIP-1167 proxy storage & bytecode inspection",
        status: "confirmed",
        detail: proxy.isProxy
          ? `Proxy detected (${proxy.proxyType})${proxy.implementationAddress ? ` -> ${proxy.implementationAddress}` : ""}.`
          : "No standard EIP-1967, EIP-1822, or EIP-1167 proxy slots populated.",
        source: "Onchain storage slots",
      },
      {
        check: "Bytecode 4-byte selector scan",
        status: "confirmed",
        detail: `Scanned ${Math.floor((bytecode.length - 2) / 2).toLocaleString()} bytes of deployed runtime bytecode for privileged function selectors.`,
        source: "eth_getCode",
      },
    ];

    if (verificationSource) {
      confirmedChecks.push({
        check: "Verified smart contract ABI & source code",
        status: "confirmed",
        detail: `Matched via ${verificationSource} (${verificationStatus}). Analyzed ${abiNames.size} ABI functions.`,
        source: verificationSource,
      });
    }

    if (pools.length > 0) {
      confirmedChecks.push({
        check: "DEX liquidity pools & live pricing",
        status: "confirmed",
        detail: `Found ${pools.length} indexed pool${pools.length === 1 ? "" : "s"} on Robinhood Chain via DexScreener.`,
        source: "DexScreener",
      });
    }

    const unverifiedChecks: VerificationItem[] = [];
    if (!verificationSource) {
      unverifiedChecks.push({
        check: "Full source-level security audit",
        status: "unavailable",
        detail: "Verified source code was not returned by Sourcify or Blockscout; hidden internal modifiers or non-standard selectors could not be audited.",
      });
    }
    if (holders.dataSource !== "blockscout_indexed") {
      unverifiedChecks.push({
        check: "Complete all-time holder registry",
        status: "unavailable",
        detail: "Mainnet Blockscout API blocks automated server queries (Cloudflare 403). Holder table reflects active wallets from recent blocks verified onchain via balanceOf().",
      });
    }
    if (!pools.length) {
      unverifiedChecks.push({
        check: "DEX market price & liquidity depth",
        status: "unavailable",
        detail: `No indexed liquidity pairs found on ${chain.name}. Price and market cap are marked Unavailable rather than estimated.`,
      });
    }
    unverifiedChecks.push({
      check: "Offchain team identity, legal backing, or future admin intent",
      status: "unavailable",
      detail: "Onchain evidence cannot guarantee a token is safe or fraudulent. Always verify issuer disclosures independently.",
    });

    return {
      chain: chainKey,
      chainId: chain.id,
      chainName: chain.name,
      generatedAt: new Date().toISOString(),
      latestBlock,
      overview: {
        address,
        name,
        symbol,
        decimals,
        totalSupplyRaw: totalSupply.toString(),
        totalSupplyFormatted,
        priceUsd,
        priceChange24h: dexMarket?.priceChange24h ?? null,
        marketCapUsd,
        fdvUsd,
        priceSource: dexMarket?.priceUsd != null ? "DexScreener" : bsToken?.exchange_rate ? "Blockscout" : null,
        verificationStatus,
        verificationSource,
        contractName: sourcify?.compilation?.name || bsContract?.name || null,
        compilerVersion: sourcify?.compilation?.compilerVersion || bsContract?.compiler_version || null,
        ownerAddress,
        ownerType,
        paused: pausedRead,
        bytecodeSizeBytes: Math.floor((bytecode.length - 2) / 2),
        explorerUrl: contractUrl,
        tokenExplorerUrl: explorerTokenUrl(chain, address),
      },
      proxy,
      findings,
      severityCounts,
      confirmedChecks,
      unverifiedChecks,
      holders,
      liquidity,
      activity,
    };
  });
}
