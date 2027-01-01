import type { ChainKey } from "./chains";

export type Severity = "Critical" | "High" | "Medium" | "Low" | "Informational";

export type DetectionSource =
  | "onchain_read"
  | "metadata_pda"
  | "token_2022_extension"
  | "program_loader"
  | "bonding_curve_pda"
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

export interface Token2022ExtensionInfo {
  extension: string;
  summary: string;
  risk: Severity;
  raw?: Record<string, unknown>;
}

export interface PumpFunStatus {
  isPumpFun: boolean;
  bondingCurveAddress: string | null;
  complete: boolean | null;
  statusLabel: string;
  virtualSolReserves: number | null;
  realTokenReserves: number | null;
}

export interface LpLockSummary {
  determined: boolean;
  lockedOrBurnedPct: number | null;
  lockedUsd: number | null;
  poolsChecked: number;
  note: string;
}

export interface ProgramUpgradeabilityInfo {
  programId: string;
  label: string;
  upgradeable: boolean | null;
  upgradeAuthority: string | null;
  explorerUrl: string;
}

export interface HolderEntry {
  address: string;
  tokenAccount?: string | null;
  balanceRaw: string;
  balanceFormatted: number;
  percentage: number;
  category: "eoa" | "lp" | "burn" | "infrastructure" | "bonding_curve" | "cex";
  label: string | null;
  isContract: boolean;
  explorerUrl: string;
}

export interface HolderIntelligence {
  totalIdentifiableHolders: number | null;
  dataSource: "solana_rpc" | "rugcheck_indexed" | "unavailable";
  dataScopeNote: string;
  top10ConcentrationPct: number | null;
  top20ConcentrationPct: number | null;
  excludedBurnPct: number;
  excludedLpPct: number;
  excludedInfrastructurePct: number;
  holders: HolderEntry[];
  excludedHolders: HolderEntry[];
  holderChange24hPct: number | null;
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
  liquidityChange24hPct: number | null;
  lpStatus: LpLockSummary | null;
  lpHistoryNote: string;
  dataSource: "dexscreener" | "unavailable";
}

export interface ActivityTransfer {
  txHash: string;
  blockNumber: number;
  timestamp: number | null;
  from: string;
  to: string;
  kind?: "transfer" | "swap";
  amountRaw: string;
  amountFormatted: number;
  usdValue: number | null;
  isLarge: boolean;
  percentOfSupply: number | null;
  explorerUrl: string;
}

export interface ActivityBucket {
  label: string;
  transfers: number;
  volumeTokens: number;
}

export interface ActivitySummary {
  recentTransfers: ActivityTransfer[];
  largeTransferCount: number;
  activeWalletsCount: number;
  volume24hUsd: number | null;
  txns24h: number | null;
  buckets: ActivityBucket[];
  dataSource: "solana_rpc" | "unavailable";
  note: string;
}

export interface TokenOverview {
  address: string;
  chain: ChainKey;
  chainName: string;
  name: string;
  symbol: string;
  imageUrl: string | null;
  decimals: number;
  totalSupplyRaw: string;
  totalSupplyFormatted: number;
  priceUsd: number | null;
  priceChange24h: number | null;
  priceSource: "dexscreener" | "jupiter" | "unavailable";
  marketCapUsd: number | null;
  fdvUsd: number | null;
  tokenProgram: "spl-token" | "token-2022";
  tokenProgramAddress: string;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  updateAuthority: string | null;
  metadataMutable: boolean | null;
  metadataUri: string | null;
  verificationStatus: "verified" | "partial" | "unverified";
  verificationSource: string | null;
  token2022Extensions: Token2022ExtensionInfo[];
  pumpFun: PumpFunStatus | null;
  programUpgradeability: ProgramUpgradeabilityInfo[];
  explorerUrl: string;
  tokenExplorerUrl: string;
}

export interface TokenReport {
  generatedAt: string;
  chain: ChainKey;
  chainName: string;
  latestBlock: number;
  overview: TokenOverview;
  findings: SecurityFinding[];
  severityCounts: Record<Severity, number>;
  verificationChecklist: VerificationItem[];
  holders: HolderIntelligence;
  liquidity: LiquiditySummary;
  activity: ActivitySummary;
  disclaimer: string;
}

export interface RecentScanRecord {
  address: string;
  chain: ChainKey;
  name: string;
  symbol: string;
  verificationStatus: string;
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
  imageUrl?: string | null;
  priceUsd: number | null;
  priceChange24h: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  holdersCount: number | null;
  dexId: string | null;
  poolCount?: number;
  source: "dexscreener" | "jupiter";
}

export interface UserSession {
  userId: string;
  walletAddress: string | null;
  email: string | null;
  authMethod: "solana" | "siwe" | "email";
  createdAt: string;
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
