import { describe, expect, it } from 'vitest';
import { auditSolanaTreasury } from '../src/risk-engine.js';

describe('auditSolanaTreasury runway and concentration checks', () => {
  it('passes balanced treasury with >=20% stablecoins and diversified assets', () => {
    const report = auditSolanaTreasury([
      { mint: 'USDC', symbol: 'USDC', usdValue: 35_000, isStablecoin: true },
      { mint: 'SOL', symbol: 'SOL', usdValue: 35_000, isStablecoin: false, reserveUsd: 50_000_000 },
      { mint: 'JUP', symbol: 'JUP', usdValue: 30_000, isStablecoin: false, reserveUsd: 10_000_000 },
    ]);

    expect(report.attribution).toBe('Data by CoinGecko API');
    expect(report.verdict).toBe('SAFE');
    expect(report.stablecoinPct).toBe(35);
    expect(report.findings[0]?.code).toBe('TREASURY_BALANCED');
  });

  it('flags low stablecoin runway, single-asset dominance, and shallow long-tail exposure', () => {
    const report = auditSolanaTreasury([
      { mint: 'USDC', symbol: 'USDC', usdValue: 10_000, isStablecoin: true },
      { mint: 'VOL', symbol: 'VOL', usdValue: 65_000, isStablecoin: false, reserveUsd: 2_000_000 },
      {
        mint: 'RUG',
        symbol: 'RUG',
        usdValue: 25_000,
        isStablecoin: false,
        reserveUsd: 8_000,
        mintAuthorityActive: true,
      },
    ]);

    expect(report.verdict).toBe('HIGH_RISK');
    expect(report.stablecoinPct).toBe(10);
    expect(report.topAssetPct).toBe(65);
    expect(report.highRiskLongTailPct).toBe(25);
    expect(report.findings.map((f) => f.code)).toEqual(
      expect.arrayContaining([
        'LOW_STABLECOIN_RUNWAY',
        'SINGLE_ASSET_CONCENTRATION',
        'HIGH_RISK_LONGTAIL_EXPOSURE',
      ]),
    );
  });
});
