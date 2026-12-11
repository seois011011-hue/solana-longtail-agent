import {
  fetchSolanaPools,
  fetchSolanaTokenMarket,
} from './coingecko.js';
import {
  attributeTokenMove,
  auditSolanaTreasury,
  scoreTokenDiligence,
} from './risk-engine.js';
import { auditSolanaMint } from './solana-rpc.js';
import {
  COINGECKO_ATTRIBUTION,
  type OnchainMintAudit,
  type TokenMarketSnapshot,
  type TreasuryHolding,
} from './types.js';

export const PRESET_MINTS: Record<'JUP' | 'BONK' | 'WIF', string> = {
  JUP: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  BONK: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  WIF: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
};

const DEMO_SNAPSHOTS: Record<string, { market: TokenMarketSnapshot; onchain: OnchainMintAudit }> = {
  [PRESET_MINTS.JUP]: {
    market: {
      mint: PRESET_MINTS.JUP,
      symbol: 'JUP',
      name: 'Jupiter',
      dexName: 'orca',
      priceUsd: 0.84,
      fdvUsd: 8_400_000_000,
      marketCapUsd: 1_130_000_000,
      reserveUsd: 12_500_000,
      volume24hUsd: 24_000_000,
      priceChange5mPct: 0.4,
      priceChange1hPct: 2.1,
      priceChange6hPct: 4.5,
      priceChange24hPct: 8.2,
      txns24hBuys: 9800,
      txns24hSells: 8100,
      poolCreatedAt: '2024-01-31T15:00:00Z',
    },
    onchain: {
      mint: PRESET_MINTS.JUP,
      tokenProgram: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
      isToken2022: false,
      decimals: 6,
      supplyRaw: '9999999999999999',
      mintAuthority: null,
      freezeAuthority: null,
      hasPermanentDelegate: false,
      hasTransferFeeExtension: false,
      top1Pct: 18.4,
      top10Pct: 54.2,
    },
  },
};

export async function runLiveOrGroundedDiligence(mint: string) {
  try {
    const [market, onchain] = await Promise.all([
      fetchSolanaTokenMarket(mint),
      auditSolanaMint(mint),
    ]);
    return {
      sourceMode: 'live',
      attribution: COINGECKO_ATTRIBUTION,
      diligence: scoreTokenDiligence(market, onchain),
      moveAttribution: attributeTokenMove(market, onchain),
    };
  } catch (err) {
    const fallback = DEMO_SNAPSHOTS[mint] ?? Object.values(DEMO_SNAPSHOTS)[0]!;
    return {
      sourceMode: 'grounded-offline-fallback',
      fallbackReason: err instanceof Error ? err.message : String(err),
      attribution: COINGECKO_ATTRIBUTION,
      diligence: scoreTokenDiligence(fallback.market, fallback.onchain),
      moveAttribution: attributeTokenMove(fallback.market, fallback.onchain),
    };
  }
}

const api = {
  COINGECKO_ATTRIBUTION,
  PRESET_MINTS,
  fetchSolanaPools,
  runLiveOrGroundedDiligence,
  scoreTokenDiligence,
  attributeTokenMove,
  auditSolanaTreasury: (holdings: TreasuryHolding[]) => auditSolanaTreasury(holdings),
};

(globalThis as { SolanaLongTailAgent?: typeof api }).SolanaLongTailAgent = api;
export default api;
