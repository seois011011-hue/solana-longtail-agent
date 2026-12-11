import {
  COINGECKO_ATTRIBUTION,
  type DiligenceReport,
  type DiligenceVerdict,
  type EvidenceItem,
  type MoveAttributionReport,
  type OnchainMintAudit,
  type TokenMarketSnapshot,
  type TreasuryAuditReport,
  type TreasuryHolding,
} from './types.js';

function clampScore(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

function verdictFromScore(score: number, evidence: EvidenceItem[]): DiligenceVerdict {
  const highCount = evidence.filter((e) => e.severity === 'HIGH').length;
  if (highCount >= 2 || score < 35) return 'AVOID';
  if (highCount === 1 || score < 65) return 'HIGH_RISK';
  if (score < 85) return 'CAUTION';
  return 'SAFE';
}

/** Deterministic, zero-hallucination token diligence scoring grounded in CoinGecko & Solana RPC data. */
export function scoreTokenDiligence(
  market: TokenMarketSnapshot,
  onchain: OnchainMintAudit,
  nowIso = new Date().toISOString(),
): DiligenceReport {
  let score = 100;
  const evidence: EvidenceItem[] = [];

  if (onchain.mintAuthority) {
    score -= 30;
    evidence.push({
      code: 'MINT_AUTHORITY_ACTIVE',
      severity: 'HIGH',
      source: 'solana-rpc',
      metric: 'mintAuthority',
      value: onchain.mintAuthority,
      message: `Mint authority is active (${onchain.mintAuthority}); holder supply can be diluted`,
    });
  } else {
    evidence.push({
      code: 'MINT_AUTHORITY_REVOKED',
      severity: 'INFO',
      source: 'solana-rpc',
      metric: 'mintAuthority',
      value: 'null',
      message: 'Mint authority is revoked (fixed supply)',
    });
  }

  if (onchain.freezeAuthority) {
    score -= 25;
    evidence.push({
      code: 'FREEZE_AUTHORITY_ACTIVE',
      severity: 'HIGH',
      source: 'solana-rpc',
      metric: 'freezeAuthority',
      value: onchain.freezeAuthority,
      message: `Freeze authority is active (${onchain.freezeAuthority}); accounts can be frozen`,
    });
  } else {
    evidence.push({
      code: 'FREEZE_AUTHORITY_REVOKED',
      severity: 'INFO',
      source: 'solana-rpc',
      metric: 'freezeAuthority',
      value: 'null',
      message: 'Freeze authority is revoked',
    });
  }

  if (onchain.hasPermanentDelegate) {
    score -= 30;
    evidence.push({
      code: 'TOKEN2022_PERMANENT_DELEGATE',
      severity: 'HIGH',
      source: 'solana-rpc',
      metric: 'extensions.permanentDelegate',
      value: 'true',
      message: 'Token-2022 permanentDelegate extension can transfer or burn holder tokens without consent',
    });
  }

  if (onchain.hasTransferFeeExtension) {
    score -= 10;
    evidence.push({
      code: 'TOKEN2022_TRANSFER_FEE',
      severity: 'MEDIUM',
      source: 'solana-rpc',
      metric: 'extensions.transferFeeConfig',
      value: 'true',
      message: 'Token-2022 transferFeeConfig extension deducts transfer fees on movement',
    });
  }

  if (market.reserveUsd < 10_000) {
    score -= 35;
    evidence.push({
      code: 'CRITICAL_LOW_LIQUIDITY',
      severity: 'HIGH',
      source: 'coingecko',
      metric: 'reserveUsd',
      value: `$${market.reserveUsd.toFixed(2)}`,
      message: `Pool liquidity is critically thin ($${market.reserveUsd.toFixed(2)} < $10,000); extreme slippage risk`,
    });
  } else if (market.reserveUsd < 50_000) {
    score -= 15;
    evidence.push({
      code: 'SHALLOW_LIQUIDITY',
      severity: 'MEDIUM',
      source: 'coingecko',
      metric: 'reserveUsd',
      value: `$${market.reserveUsd.toFixed(2)}`,
      message: `Pool liquidity is shallow ($${market.reserveUsd.toFixed(2)} < $50,000)`,
    });
  } else {
    evidence.push({
      code: 'HEALTHY_LIQUIDITY',
      severity: 'INFO',
      source: 'coingecko',
      metric: 'reserveUsd',
      value: `$${market.reserveUsd.toFixed(2)}`,
      message: `Top Solana pool reserve is $${market.reserveUsd.toFixed(2)} on ${market.dexName ?? 'DEX'}`,
    });
  }

  const resolvedTop10Pct = onchain.top10Pct ?? market.coingeckoTop10Pct ?? null;
  const top10Source = onchain.top10Pct !== null ? 'solana-rpc' : 'coingecko';

  if (resolvedTop10Pct !== null && resolvedTop10Pct >= 70) {
    score -= 20;
    evidence.push({
      code: 'CONCENTRATED_TOP10_HOLDERS',
      severity: 'HIGH',
      source: top10Source,
      metric: 'top10Pct',
      value: `${resolvedTop10Pct.toFixed(2)}%`,
      message: `Top 10 accounts control ${resolvedTop10Pct.toFixed(2)}% of supply (>= 70%)`,
    });
  } else if (resolvedTop10Pct !== null && resolvedTop10Pct >= 45) {
    score -= 10;
    evidence.push({
      code: 'MODERATE_TOP10_CONCENTRATION',
      severity: 'MEDIUM',
      source: top10Source,
      metric: 'top10Pct',
      value: `${resolvedTop10Pct.toFixed(2)}%`,
      message: `Top 10 accounts hold ${resolvedTop10Pct.toFixed(2)}% of supply`,
    });
  } else if (resolvedTop10Pct !== null) {
    evidence.push({
      code: 'HEALTHY_HOLDER_DISTRIBUTION',
      severity: 'INFO',
      source: top10Source,
      metric: 'top10Pct',
      value: `${resolvedTop10Pct.toFixed(2)}%`,
      message: `Top 10 accounts hold ${resolvedTop10Pct.toFixed(2)}% of supply (< 45%)`,
    });
  } else {
    score -= 5;
    evidence.push({
      code: 'HOLDER_CONCENTRATION_UNAVAILABLE',
      severity: 'MEDIUM',
      source: 'derived',
      metric: 'top10Pct',
      value: 'unavailable',
      message:
        'Top-10 holder concentration unavailable from Solana RPC and CoinGecko /info; penalized as unverified distribution',
    });
  }

  if (market.poolCreatedAt) {
    const createdMs = Date.parse(market.poolCreatedAt);
    const nowMs = Date.parse(nowIso);
    if (Number.isFinite(createdMs) && Number.isFinite(nowMs) && nowMs >= createdMs) {
      const ageHours = (nowMs - createdMs) / 3_600_000;
      if (ageHours < 24) {
        score -= 15;
        evidence.push({
          code: 'NEW_POOL_UNDER_24H',
          severity: 'MEDIUM',
          source: 'coingecko',
          metric: 'poolAgeHours',
          value: `${ageHours.toFixed(1)}h`,
          message: `Pool is only ${ageHours.toFixed(1)}h old (< 24h early-rug risk window)`,
        });
      } else if (ageHours < 72) {
        score -= 5;
        evidence.push({
          code: 'YOUNG_POOL_UNDER_72H',
          severity: 'INFO',
          source: 'coingecko',
          metric: 'poolAgeHours',
          value: `${ageHours.toFixed(1)}h`,
          message: `Pool age is ${ageHours.toFixed(1)}h (< 72h)`,
        });
      }
    }
  }

  if (market.fdvUsd !== null && market.reserveUsd > 0) {
    const fdvToLiquidity = Number((market.fdvUsd / market.reserveUsd).toFixed(1));
    if (fdvToLiquidity >= 250) {
      score -= 25;
      evidence.push({
        code: 'THIN_EXIT_LIQUIDITY_RATIO',
        severity: 'HIGH',
        source: 'coingecko',
        metric: 'fdvUsd / reserveUsd',
        value: `${fdvToLiquidity}x`,
        message: `FDV is ${fdvToLiquidity}x pool liquidity (>= 250x; severe exit slippage risk)`,
      });
    } else if (fdvToLiquidity >= 100) {
      score -= 15;
      evidence.push({
        code: 'THIN_EXIT_LIQUIDITY_RATIO',
        severity: 'MEDIUM',
        source: 'coingecko',
        metric: 'fdvUsd / reserveUsd',
        value: `${fdvToLiquidity}x`,
        message: `FDV is ${fdvToLiquidity}x pool liquidity (>= 100x; elevated exit slippage)`,
      });
    }
  }

  const turnover = market.reserveUsd > 0 ? market.volume24hUsd / market.reserveUsd : 0;
  if (
    Math.abs(market.priceChange24hPct) >= 200 ||
    (Math.abs(market.priceChange24hPct) >= 100 && turnover >= 10)
  ) {
    score -= 10;
    evidence.push({
      code: 'EXTREME_PARABOLIC_VOLATILITY',
      severity: 'MEDIUM',
      source: 'coingecko',
      metric: 'priceChange24hPct',
      value: `${market.priceChange24hPct.toFixed(1)}% (${turnover.toFixed(1)}x turnover)`,
      message: `Extreme 24h move (${market.priceChange24hPct.toFixed(1)}%) with ${turnover.toFixed(1)}x reserve turnover raises reversal risk`,
    });
  }

  if (market.holderCount !== null && market.holderCount !== undefined) {
    if (market.holderCount < 250) {
      score -= 10;
      evidence.push({
        code: 'THIN_HOLDER_BASE',
        severity: 'MEDIUM',
        source: 'coingecko',
        metric: 'holderCount',
        value: String(market.holderCount),
        message: `Token has only ${market.holderCount} holders (< 250)`,
      });
    } else {
      evidence.push({
        code: 'HOLDER_BASE',
        severity: 'INFO',
        source: 'coingecko',
        metric: 'holderCount',
        value: String(market.holderCount),
        message: `Token has ${market.holderCount.toLocaleString('en-US')} on-chain holders`,
      });
    }
  }

  if (market.gtScore !== null && market.gtScore !== undefined) {
    if (market.gtScore < 45) {
      score -= 10;
      evidence.push({
        code: 'LOW_COINGECKO_GT_SCORE',
        severity: 'MEDIUM',
        source: 'coingecko',
        metric: 'gtScore',
        value: market.gtScore.toFixed(1),
        message: `CoinGecko GeckoTerminal trust score is low (${market.gtScore.toFixed(1)} < 45)`,
      });
    } else {
      evidence.push({
        code: 'COINGECKO_GT_SCORE',
        severity: 'INFO',
        source: 'coingecko',
        metric: 'gtScore',
        value: market.gtScore.toFixed(1),
        message: `CoinGecko GeckoTerminal trust score is ${market.gtScore.toFixed(1)}/100`,
      });
    }
  }

  const totalTxns = market.txns24hBuys + market.txns24hSells;
  if (totalTxns > 20 && market.txns24hSells === 0) {
    score -= 25;
    evidence.push({
      code: 'ONE_WAY_BUY_ANOMALY',
      severity: 'HIGH',
      source: 'coingecko',
      metric: 'txns24hBuys/Sells',
      value: `${market.txns24hBuys}/${market.txns24hSells}`,
      message: `${market.txns24hBuys} buys with 0 sells in 24h indicates potential honeypot or blocked sell path`,
    });
  }

  const finalScore = clampScore(score);
  return {
    attribution: COINGECKO_ATTRIBUTION,
    mint: onchain.mint,
    symbol: market.symbol,
    name: market.name,
    verdict: verdictFromScore(finalScore, evidence),
    safetyScore: finalScore,
    resolvedTop10Pct,
    market,
    onchain,
    evidence,
    generatedAt: nowIso,
  };
}

/** Synthesizes traceable causal attribution ("Why Did It Move?") from CoinGecko market + Solana RPC signals. */
export function attributeTokenMove(
  market: TokenMarketSnapshot,
  onchain?: OnchainMintAudit,
  nowIso = new Date().toISOString(),
): MoveAttributionReport {
  const totalTxns = market.txns24hBuys + market.txns24hSells;
  const buyPressureRatio = totalTxns > 0 ? Number((market.txns24hBuys / totalTxns).toFixed(4)) : 0.5;
  const turnoverToLiquidityRatio =
    market.reserveUsd > 0 ? Number((market.volume24hUsd / market.reserveUsd).toFixed(2)) : 0;

  const causes: EvidenceItem[] = [];
  let primaryDriver = 'Balanced Spot Consolidation';

  if (market.priceChange1hPct >= 15 && buyPressureRatio >= 0.6) {
    primaryDriver = 'Fresh Buy-Side Orderflow Surge';
  } else if (market.priceChange24hPct <= -15 && buyPressureRatio <= 0.42) {
    primaryDriver = 'Heavy Net Sell Pressure';
  } else if (turnoverToLiquidityRatio >= 4 && market.reserveUsd < 50_000) {
    primaryDriver = 'Thin-Liquidity Volatility Amplification';
  } else if (Math.abs(market.priceChange24hPct) >= 10) {
    primaryDriver = market.priceChange24hPct > 0 ? 'Net Spot Accumulation' : 'Spot Distribution';
  }

  causes.push({
    code: 'PRICE_TRAJECTORY',
    severity: Math.abs(market.priceChange24hPct) >= 25 ? 'MEDIUM' : 'INFO',
    source: 'coingecko',
    metric: 'priceChange(5m/1h/6h/24h)',
    value: `${market.priceChange5mPct.toFixed(1)}% / ${market.priceChange1hPct.toFixed(1)}% / ${market.priceChange6hPct.toFixed(1)}% / ${market.priceChange24hPct.toFixed(1)}%`,
    message: `${market.symbol} moved ${market.priceChange24hPct >= 0 ? '+' : ''}${market.priceChange24hPct.toFixed(2)}% over 24h (1h: ${market.priceChange1hPct.toFixed(2)}%)`,
  });

  causes.push({
    code: 'ORDERFLOW_IMBALANCE',
    severity: 'INFO',
    source: 'coingecko',
    metric: 'buyPressureRatio',
    value: `${(buyPressureRatio * 100).toFixed(1)}% (${market.txns24hBuys} buys / ${market.txns24hSells} sells)`,
    message: `24h DEX orderflow is ${(buyPressureRatio * 100).toFixed(1)}% buy-side across ${totalTxns} transactions`,
  });

  causes.push({
    code: 'LIQUIDITY_TURNOVER',
    severity: turnoverToLiquidityRatio >= 4 && market.reserveUsd < 50_000 ? 'MEDIUM' : 'INFO',
    source: 'derived',
    metric: 'volume24hUsd / reserveUsd',
    value: `${turnoverToLiquidityRatio}x ($${market.volume24hUsd.toFixed(0)} vol / $${market.reserveUsd.toFixed(0)} res)`,
    message:
      turnoverToLiquidityRatio >= 4
        ? `High ${turnoverToLiquidityRatio}x daily pool turnover magnifies price impact per trade`
        : `Moderate ${turnoverToLiquidityRatio}x daily pool turnover relative to reserve depth`,
  });

  if (onchain && (onchain.mintAuthority || onchain.freezeAuthority)) {
    causes.push({
      code: 'ADMIN_KEY_RISK_OVERLAY',
      severity: 'HIGH',
      source: 'solana-rpc',
      metric: 'mintAuthority/freezeAuthority',
      value: `${onchain.mintAuthority ?? 'null'} / ${onchain.freezeAuthority ?? 'null'}`,
      message: 'Active token authority remains present on-chain, elevating sudden supply/freeze event risk',
    });
  }

  return {
    attribution: COINGECKO_ATTRIBUTION,
    mint: market.mint,
    symbol: market.symbol,
    primaryDriver,
    buyPressureRatio,
    turnoverToLiquidityRatio,
    causes,
    summary: `${market.symbol} (${market.priceChange24hPct >= 0 ? '+' : ''}${market.priceChange24hPct.toFixed(2)}% 24h): ${primaryDriver} with ${(buyPressureRatio * 100).toFixed(1)}% buy share and ${turnoverToLiquidityRatio}x liquidity turnover.`,
    generatedAt: nowIso,
  };
}

/** Audits a Solana treasury portfolio for stablecoin runway, concentration, and long-tail liquidity/authority risks. */
export function auditSolanaTreasury(
  holdings: TreasuryHolding[],
  nowIso = new Date().toISOString(),
): TreasuryAuditReport {
  const positive = holdings.filter((h) => h.usdValue > 0);
  const totalUsd = positive.reduce((s, h) => s + h.usdValue, 0);
  if (totalUsd <= 0) {
    return {
      attribution: COINGECKO_ATTRIBUTION,
      totalUsd: 0,
      stablecoinPct: 0,
      topAssetSymbol: 'NONE',
      topAssetPct: 0,
      highRiskLongTailPct: 0,
      verdict: 'CAUTION',
      findings: [
        {
          code: 'EMPTY_TREASURY',
          severity: 'MEDIUM',
          source: 'derived',
          metric: 'totalUsd',
          value: '$0.00',
          message: 'No priced treasury holdings supplied',
        },
      ],
      recommendations: ['Provide non-zero token balances with USD valuations to run runway checks'],
      generatedAt: nowIso,
    };
  }

  const stableUsd = positive.filter((h) => h.isStablecoin).reduce((s, h) => s + h.usdValue, 0);
  const stablecoinPct = Number(((stableUsd / totalUsd) * 100).toFixed(2));
  const sorted = [...positive].sort((a, b) => b.usdValue - a.usdValue);
  const top = sorted[0]!;
  const topAssetPct = Number(((top.usdValue / totalUsd) * 100).toFixed(2));
  const riskyUsd = positive
    .filter((h) => !h.isStablecoin && ((h.reserveUsd !== undefined && h.reserveUsd < 25_000) || h.mintAuthorityActive))
    .reduce((s, h) => s + h.usdValue, 0);
  const highRiskLongTailPct = Number(((riskyUsd / totalUsd) * 100).toFixed(2));

  const findings: EvidenceItem[] = [];
  const recommendations: string[] = [];

  if (stablecoinPct < 20) {
    findings.push({
      code: 'LOW_STABLECOIN_RUNWAY',
      severity: 'HIGH',
      source: 'derived',
      metric: 'stablecoinPct',
      value: `${stablecoinPct}%`,
      message: `Stablecoin buffer is ${stablecoinPct}% (< 20% recommended runway floor)`,
    });
    recommendations.push('Rebalance non-stable volatile assets into USDC until stablecoin reserve reaches >= 25%');
  }
  if (topAssetPct > 50 && !top.isStablecoin) {
    findings.push({
      code: 'SINGLE_ASSET_CONCENTRATION',
      severity: 'HIGH',
      source: 'coingecko',
      metric: `topAsset(${top.symbol})`,
      value: `${topAssetPct}%`,
      message: `${top.symbol} represents ${topAssetPct}% of treasury (> 50% single-asset exposure cap)`,
    });
    recommendations.push(`Trim ${top.symbol} below 40% via TWAP/DCA rather than single-block market sells`);
  }
  if (highRiskLongTailPct > 15) {
    findings.push({
      code: 'HIGH_RISK_LONGTAIL_EXPOSURE',
      severity: 'HIGH',
      source: 'solana-rpc',
      metric: 'highRiskLongTailPct',
      value: `${highRiskLongTailPct}%`,
      message: `${highRiskLongTailPct}% of treasury sits in shallow-liquidity or active-mint-authority tokens`,
    });
    recommendations.push('Exit or cap long-tail positions with < $25k DEX liquidity or active mint authorities');
  }
  if (findings.length === 0) {
    findings.push({
      code: 'TREASURY_BALANCED',
      severity: 'INFO',
      source: 'derived',
      metric: 'stablecoinPct / topAssetPct',
      value: `${stablecoinPct}% / ${topAssetPct}%`,
      message: 'Stablecoin runway and asset concentration are within target policy thresholds',
    });
    recommendations.push('Continue periodic CoinGecko + Solana RPC monitoring with existing allocation');
  }

  const highCount = findings.filter((f) => f.severity === 'HIGH').length;
  const verdict: DiligenceVerdict =
    highCount >= 2 ? 'HIGH_RISK' : highCount === 1 ? 'CAUTION' : 'SAFE';

  return {
    attribution: COINGECKO_ATTRIBUTION,
    totalUsd: Number(totalUsd.toFixed(2)),
    stablecoinPct,
    topAssetSymbol: top.symbol,
    topAssetPct,
    highRiskLongTailPct,
    verdict,
    findings,
    recommendations,
    generatedAt: nowIso,
  };
}
