import { describe, expect, it } from 'vitest';
import { attributeTokenMove, scoreTokenDiligence } from '../src/risk-engine.js';
import type { OnchainMintAudit, TokenMarketSnapshot } from '../src/types.js';

const BASE_MARKET: TokenMarketSnapshot = {
  mint: 'MintClean1111111111111111111111111111111111',
  symbol: 'CLEAN',
  name: 'Clean Token',
  dexName: 'orca',
  priceUsd: 1.25,
  fdvUsd: 12_500_000,
  marketCapUsd: 12_500_000,
  reserveUsd: 250_000,
  volume24hUsd: 400_000,
  priceChange5mPct: 1.2,
  priceChange1hPct: 4.5,
  priceChange6hPct: 6.1,
  priceChange24hPct: 11.4,
  txns24hBuys: 700,
  txns24hSells: 500,
  poolCreatedAt: '2025-02-01T00:00:00Z',
};

const BASE_ONCHAIN: OnchainMintAudit = {
  mint: BASE_MARKET.mint,
  tokenProgram: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  isToken2022: false,
  decimals: 6,
  supplyRaw: '10000000000000',
  mintAuthority: null,
  freezeAuthority: null,
  hasPermanentDelegate: false,
  hasTransferFeeExtension: false,
  top1Pct: 12.5,
  top10Pct: 35.0,
};

describe('scoreTokenDiligence deterministic CoinGecko + Solana RPC risk scoring', () => {
  it('marks revoked-authority deep-liquidity token as SAFE with CoinGecko attribution', () => {
    const report = scoreTokenDiligence(BASE_MARKET, BASE_ONCHAIN, '2026-12-11T00:00:00Z');
    expect(report.attribution).toBe('Data by CoinGecko API');
    expect(report.verdict).toBe('SAFE');
    expect(report.safetyScore).toBe(100);
    expect(report.evidence.map((e) => e.code)).toContain('HEALTHY_LIQUIDITY');
  });

  it('flags active mint/freeze authority, permanentDelegate, and thin liquidity as AVOID', () => {
    const riskyReport = scoreTokenDiligence(
      { ...BASE_MARKET, reserveUsd: 4_200, txns24hBuys: 45, txns24hSells: 0 },
      {
        ...BASE_ONCHAIN,
        isToken2022: true,
        mintAuthority: 'AdminMint111111111111111111111111111111111',
        freezeAuthority: 'AdminFreeze1111111111111111111111111111111',
        hasPermanentDelegate: true,
        top10Pct: 82.5,
      },
    );

    expect(riskyReport.verdict).toBe('AVOID');
    expect(riskyReport.safetyScore).toBe(0);
    const codes = riskyReport.evidence.map((e) => e.code);
    expect(codes).toEqual(
      expect.arrayContaining([
        'MINT_AUTHORITY_ACTIVE',
        'FREEZE_AUTHORITY_ACTIVE',
        'TOKEN2022_PERMANENT_DELEGATE',
        'CRITICAL_LOW_LIQUIDITY',
        'CONCENTRATED_TOP10_HOLDERS',
        'ONE_WAY_BUY_ANOMALY',
      ]),
    );
  });

  it('attributes sharp buy-side surge and turnover accurately', () => {
    const move = attributeTokenMove(
      {
        ...BASE_MARKET,
        priceChange1hPct: 24.5,
        priceChange24hPct: 48.0,
        txns24hBuys: 900,
        txns24hSells: 300,
        volume24hUsd: 1_000_000,
      },
      BASE_ONCHAIN,
    );

    expect(move.attribution).toBe('Data by CoinGecko API');
    expect(move.primaryDriver).toBe('Fresh Buy-Side Orderflow Surge');
    expect(move.buyPressureRatio).toBe(0.75);
    expect(move.turnoverToLiquidityRatio).toBe(4);
  });
});
