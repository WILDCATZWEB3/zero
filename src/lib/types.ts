import type { ChainKey } from "./chains";

export type Severity = "Critical" | "High" | "Medium" | "Low" | "Informational";

export type DetectionSource =
  | "onchain_read"
  | "storage_slot"
  | "verified_abi"
  | "verified_source"
  | "bytecode_selector"
  | "explorer_api"
  | "market_data";

export interface EvidenceLink {
  label: string;
  url: string;
  kind: "contract" | "implementation" | "address" | "tx" | "block" | "source";
}

export interface SecurityFinding {
  id: string;
  severity: Severity;
  title: string;
  reason: string;
  mechanism: string;
  source: DetectionSource;
  confirmed: boolean;
  evidence: EvidenceLink[];
}

export interface VerificationItem {
  check: string;
  status: "confirmed" | "unavailable";
  detail: string;
  source?: string;
}

export interface ProxyInfo {
  isProxy: boolean;
  proxyType: string | null;
  implementationAddress: string | null;
  adminAddress: string | null;
  beaconAddress: string | null;
  implementationVerified: boolean;
}

export interface HolderEntry {
  address: string;
  balanceRaw: string;
  balanceFormatted: number;
  percentage: number;
  category: "eoa" | "lp" | "burn" | "infrastructure";
  label: string | null;
  isContract: boolean;
  explorerUrl: string;
}

export interface HolderIntelligence {
  totalIdentifiableHolders: number | null;
  dataSource: "blockscout_indexed" | "rpc_active_sample" | "unavailable";
  dataScopeNote: string;
  top10ConcentrationPct: number | null;
  top20ConcentrationPct: number | null;
  excludedBurnPct: number;
  excludedLpPct: number;
  excludedInfrastructurePct: number;
  holders: HolderEntry[];
  excludedHolders: HolderEntry[];
  historicalChangesNote: string;
}

export interface LiquidityPool {
  pairAddress: string;
  dexId: string;
  labels: string[];
  baseSymbol: string;
  quoteSymbol: string;
  liquidityUsd: number | null;
  baseReserve: number | null;
  quoteReserve: number | null;
  volume24hUsd: number | null;
  volume6hUsd: number | null;
  txns24hBuys: number | null;
  txns24hSells: number | null;
  priceUsd: number | null;
  priceChange24h: number | null;
  pairCreatedAt: number | null;
  dexScreenerUrl: string | null;
  explorerUrl: string;
}

export interface LiquiditySummary {
  totalLiquidityUsd: number | null;
  poolCount: number;
  pools: LiquidityPool[];
  lpHistoryNote: string;
  dataSource: "dexscreener" | "unavailable";
}

export interface ActivityTransfer {
  txHash: string;
  blockNumber: number;
  timestamp: number | null;
  from: string;
  to: string;
  amountRaw: string;
  amountFormatted: number;
  usdValue: number | null;
  isLarge: boolean;
  percentOfSupply: number | null;
  explorerTxUrl: string;
  explorerBlockUrl: string;
}

export interface ActivityBucket {
  label: string;
  transfers: number;
  volumeTokens: number;
  largeTransfers: number;
}

export interface ActivitySummary {
  recentTransferCount: number;
  activeWallets: number;
  totalVolumeTokens: number;
  totalVolumeUsd: number | null;
  largeTransferCount: number;
  blockWindowStart: number | null;
  blockWindowEnd: number | null;
  transfers: ActivityTransfer[];
  buckets: ActivityBucket[];
  dataSource: "blockscout" | "rpc_logs" | "unavailable";
  note: string;
}

export interface TokenOverview {
  address: string;
  name: string;
  symbol: string;
  decimals: number;
  totalSupplyRaw: string;
  totalSupplyFormatted: number;
  priceUsd: number | null;
  priceChange24h: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  priceSource: string | null;
  verificationStatus: "verified" | "partial" | "unverified";
  verificationSource: string | null;
  contractName: string | null;
  compilerVersion: string | null;
  ownerAddress: string | null;
  ownerType: "renounced" | "eoa" | "contract" | "unknown";
  paused: boolean | null;
  bytecodeSizeBytes: number;
  explorerUrl: string;
  tokenExplorerUrl: string;
}

export interface TokenReport {
  chain: ChainKey;
  chainId: number;
  chainName: string;
  generatedAt: string;
  latestBlock: number;
  overview: TokenOverview;
  proxy: ProxyInfo;
  findings: SecurityFinding[];
  severityCounts: Record<Severity, number>;
  confirmedChecks: VerificationItem[];
  unverifiedChecks: VerificationItem[];
  holders: HolderIntelligence;
  liquidity: LiquiditySummary;
  activity: ActivitySummary;
}

export interface RecentScanRecord {
  address: string;
  chain: ChainKey;
  name: string;
  symbol: string;
  verificationStatus: "verified" | "partial" | "unverified";
  criticalCount: number;
  highCount: number;
  mediumCount: number;
  priceUsd: number | null;
  liquidityUsd: number | null;
  scannedAt: string;
}

export interface TrendingTokenRecord {
  address: string;
  chain: ChainKey;
  name: string;
  symbol: string;
  priceUsd: number | null;
  priceChange24h: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  holdersCount: number | null;
  dexId: string | null;
  source: "dexscreener" | "blockscout";
}

export interface WatchlistItem {
  id: string;
  userId: string;
  chain: ChainKey;
  address: string;
  symbol: string;
  name: string;
  largeTransferPct: number;
  alertOwnership: boolean;
  alertPermissions: boolean;
  alertLiquidity: boolean;
  alertActivity: boolean;
  lastLiquidityUsd: number | null;
  lastOwner: string | null;
  lastCheckedBlock: number | null;
  createdAt: string;
}

export interface AlertEvent {
  id: string;
  eventId: string;
  userId: string;
  chain: ChainKey;
  tokenAddress: string;
  tokenSymbol: string;
  severity: Severity;
  category:
    | "large_transfer"
    | "ownership_change"
    | "permission_change"
    | "liquidity_change"
    | "unusual_activity";
  title: string;
  detail: string;
  txHash: string | null;
  blockNumber: number | null;
  explorerUrl: string;
  deliveredTelegram: boolean;
  createdAt: string;
}

export interface TelegramLinkState {
  linked: boolean;
  chatId: string | null;
  username: string | null;
  botConfigured: boolean;
  botUsername: string | null;
  pendingToken: string | null;
  pendingDeepLink: string | null;
}

export interface UserSession {
  userId: string;
  walletAddress: string | null;
  email: string | null;
  authMethod: "siwe" | "email";
  createdAt: string;
}
