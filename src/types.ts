export const COINGECKO_ATTRIBUTION = 'Data by CoinGecko API';

export type DiligenceVerdict = 'SAFE' | 'CAUTION' | 'HIGH_RISK' | 'AVOID';

export type EvidenceSeverity = 'INFO' | 'MEDIUM' | 'HIGH';

export interface EvidenceItem {
  code: string;
  severity: EvidenceSeverity;
  source: 'coingecko' | 'solana-rpc' | 'derived';
  metric: string;
  value: string;
  message: string;
}

export interface TokenMarketSnapshot {
  mint: string;
  symbol: string;
  name: string;
  poolAddress?: string;
  dexName?: string;
  priceUsd: number;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  reserveUsd: number;
  volume24hUsd: number;
  priceChange5mPct: number;
  priceChange1hPct: number;
  priceChange6hPct: number;
  priceChange24hPct: number;
  txns24hBuys: number;
  txns24hSells: number;
  poolCreatedAt: string | null;
  gtScore?: number | null;
  holderCount?: number | null;
  coingeckoTop10Pct?: number | null;
  coingeckoMintAuthority?: string | null;
  coingeckoFreezeAuthority?: string | null;
}

export interface PoolScoutItem {
  poolAddress: string;
  pairName: string;
  dexName: string;
  baseTokenMint: string;
  quoteTokenMint: string;
  priceUsd: number;
  reserveUsd: number;
  volume24hUsd: number;
  priceChange24hPct: number;
  poolCreatedAt: string | null;
}

export interface OnchainMintAudit {
  mint: string;
  tokenProgram: string;
  isToken2022: boolean;
  decimals: number;
  supplyRaw: string;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  hasPermanentDelegate: boolean;
  hasTransferFeeExtension: boolean;
  top1Pct: number | null;
  top10Pct: number | null;
}

export interface DiligenceReport {
  attribution: typeof COINGECKO_ATTRIBUTION;
  mint: string;
  symbol: string;
  name: string;
  verdict: DiligenceVerdict;
  safetyScore: number;
  resolvedTop10Pct?: number | null;
  market: TokenMarketSnapshot;
  onchain: OnchainMintAudit;
  evidence: EvidenceItem[];
  generatedAt: string;
}

export interface MoveAttributionReport {
  attribution: typeof COINGECKO_ATTRIBUTION;
  mint: string;
  symbol: string;
  primaryDriver: string;
  buyPressureRatio: number;
  turnoverToLiquidityRatio: number;
  causes: EvidenceItem[];
  summary: string;
  generatedAt: string;
}

export interface TreasuryHolding {
  mint: string;
  symbol: string;
  usdValue: number;
  isStablecoin: boolean;
  reserveUsd?: number;
  mintAuthorityActive?: boolean;
}

export interface TreasuryAuditReport {
  attribution: typeof COINGECKO_ATTRIBUTION;
  totalUsd: number;
  stablecoinPct: number;
  topAssetSymbol: string;
  topAssetPct: number;
  highRiskLongTailPct: number;
  verdict: DiligenceVerdict;
  findings: EvidenceItem[];
  recommendations: string[];
  generatedAt: string;
}

export interface PoolScreenItem {
  pool: PoolScoutItem;
  verdict: DiligenceVerdict | 'ERROR';
  safetyScore: number;
  top10Pct: number | null;
  holderCount: number | null;
  gtScore: number | null;
  primaryDriver: string;
  topRiskCode: string | null;
  error?: string;
}

export interface BatchScreenReport {
  attribution: typeof COINGECKO_ATTRIBUTION;
  mode: 'trending' | 'new';
  screened: PoolScreenItem[];
  generatedAt: string;
}
