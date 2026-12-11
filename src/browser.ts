import {
  fetchSolanaPools,
  fetchSolanaTokenMarket,
} from './coingecko.js';
import {
  attributeTokenMove,
  auditSolanaTreasury,
  scoreTokenDiligence,
} from './risk-engine.js';
import { auditLiveWalletTreasury, screenSolanaPools } from './screener.js';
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
      gtScore: 89.6,
      holderCount: 824500,
      coingeckoTop10Pct: 64.7,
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
  [PRESET_MINTS.BONK]: {
    market: {
      mint: PRESET_MINTS.BONK,
      symbol: 'BONK',
      name: 'Bonk',
      dexName: 'raydium',
      priceUsd: 0.000024,
      fdvUsd: 2_100_000_000,
      marketCapUsd: 1_850_000_000,
      reserveUsd: 14_000_000,
      volume24hUsd: 18_500_000,
      priceChange5mPct: 0.2,
      priceChange1hPct: 1.4,
      priceChange6hPct: 3.1,
      priceChange24hPct: 5.8,
      txns24hBuys: 12400,
      txns24hSells: 11200,
      poolCreatedAt: '2023-01-01T00:00:00Z',
      gtScore: 88.2,
      holderCount: 910000,
      coingeckoTop10Pct: 28.5,
    },
    onchain: {
      mint: PRESET_MINTS.BONK,
      tokenProgram: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
      isToken2022: false,
      decimals: 5,
      supplyRaw: '8887000000000000000',
      mintAuthority: null,
      freezeAuthority: null,
      hasPermanentDelegate: false,
      hasTransferFeeExtension: false,
      top1Pct: 6.2,
      top10Pct: 28.5,
    },
  },
  [PRESET_MINTS.WIF]: {
    market: {
      mint: PRESET_MINTS.WIF,
      symbol: 'WIF',
      name: 'dogwifhat',
      dexName: 'raydium',
      priceUsd: 1.85,
      fdvUsd: 1_850_000_000,
      marketCapUsd: 1_850_000_000,
      reserveUsd: 19_000_000,
      volume24hUsd: 29_000_000,
      priceChange5mPct: -0.3,
      priceChange1hPct: 0.9,
      priceChange6hPct: 2.2,
      priceChange24hPct: 4.1,
      txns24hBuys: 8900,
      txns24hSells: 8200,
      poolCreatedAt: '2023-11-20T00:00:00Z',
      gtScore: 86.4,
      holderCount: 225000,
      coingeckoTop10Pct: 31.4,
    },
    onchain: {
      mint: PRESET_MINTS.WIF,
      tokenProgram: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
      isToken2022: false,
      decimals: 6,
      supplyRaw: '998900000000000',
      mintAuthority: null,
      freezeAuthority: null,
      hasPermanentDelegate: false,
      hasTransferFeeExtension: false,
      top1Pct: 7.4,
      top10Pct: 31.4,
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
  screenSolanaPools,
  runLiveOrGroundedDiligence,
  scoreTokenDiligence,
  attributeTokenMove,
  auditLiveWalletTreasury,
  auditSolanaTreasury: (holdings: TreasuryHolding[]) => auditSolanaTreasury(holdings),
};

(globalThis as { SolanaLongTailAgent?: typeof api }).SolanaLongTailAgent = api;
export default api;
