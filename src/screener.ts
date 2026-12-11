import {
  fetchSolanaMintPricesUsd,
  fetchSolanaPools,
  fetchSolanaTokenMarket,
  type CoinGeckoClientOptions,
} from './coingecko.js';
import {
  attributeTokenMove,
  auditSolanaTreasury,
  scoreTokenDiligence,
} from './risk-engine.js';
import { auditSolanaMint, fetchSolanaWalletHoldings, type SolanaRpcOptions } from './solana-rpc.js';
import {
  COINGECKO_ATTRIBUTION,
  type BatchScreenReport,
  type PoolScreenItem,
  type TreasuryAuditReport,
  type TreasuryHolding,
} from './types.js';

export const KNOWN_STABLECOINS: Record<string, string> = {
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: 'USDC',
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: 'USDT',
  '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo': 'PYUSD',
};

export interface ScreenerOptions {
  coingecko?: CoinGeckoClientOptions;
  solanaRpc?: SolanaRpcOptions;
}

/** Scouts live trending/new Solana pools and scores each unique token mint, ranked safest first. */
export async function screenSolanaPools(
  mode: 'trending' | 'new' = 'trending',
  limit = 4,
  options: ScreenerOptions = {},
): Promise<BatchScreenReport> {
  const safeLimit = Math.max(1, Math.min(6, Math.round(limit)));
  const pools = await fetchSolanaPools(mode, safeLimit, options.coingecko);
  const seenMints = new Set<string>();
  const uniquePools = pools.filter((p) => {
    if (!p.baseTokenMint || seenMints.has(p.baseTokenMint)) return false;
    seenMints.add(p.baseTokenMint);
    return true;
  });

  const screened: PoolScreenItem[] = [];
  for (let i = 0; i < uniquePools.length; i += 1) {
    const pool = uniquePools[i]!;
    if (i > 0 && !options.coingecko?.fetchImpl) {
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
    try {
      const [market, onchain] = await Promise.all([
        fetchSolanaTokenMarket(pool.baseTokenMint, options.coingecko),
        auditSolanaMint(pool.baseTokenMint, options.solanaRpc),
      ]);
      const diligence = scoreTokenDiligence(market, onchain);
      const attribution = attributeTokenMove(market, onchain);
      const topRisk =
        diligence.evidence.find((e) => e.severity === 'HIGH') ??
        diligence.evidence.find((e) => e.severity === 'MEDIUM');

      screened.push({
        pool,
        verdict: diligence.verdict,
        safetyScore: diligence.safetyScore,
        top10Pct: diligence.resolvedTop10Pct ?? onchain.top10Pct ?? market.coingeckoTop10Pct ?? null,
        holderCount: market.holderCount ?? null,
        gtScore: market.gtScore ?? null,
        primaryDriver: attribution.primaryDriver,
        topRiskCode: topRisk?.code ?? null,
      });
    } catch (err) {
      screened.push({
        pool,
        verdict: 'ERROR',
        safetyScore: 0,
        top10Pct: null,
        holderCount: null,
        gtScore: null,
        primaryDriver: 'Unavailable',
        topRiskCode: null,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  screened.sort((a, b) => b.safetyScore - a.safetyScore);
  return {
    attribution: COINGECKO_ATTRIBUTION,
    mode,
    screened,
    generatedAt: new Date().toISOString(),
  };
}

/** Fetches live SPL + Token-2022 wallet balances, prices them via CoinGecko v3, and audits treasury policy. */
export async function auditLiveWalletTreasury(
  wallet: string,
  options: ScreenerOptions = {},
): Promise<TreasuryAuditReport> {
  const balances = await fetchSolanaWalletHoldings(wallet, options.solanaRpc);
  const prices = await fetchSolanaMintPricesUsd(
    balances.map((b) => b.mint),
    options.coingecko,
  );
  const holdings: TreasuryHolding[] = balances.map((b) => {
    const stableSym = KNOWN_STABLECOINS[b.mint];
    const priceUsd = prices[b.mint] ?? (stableSym ? 1 : 0);
    return {
      mint: b.mint,
      symbol: stableSym ?? b.symbolHint ?? `${b.mint.slice(0, 4)}...`,
      usdValue: Number((b.uiAmount * priceUsd).toFixed(2)),
      isStablecoin: Boolean(stableSym),
    };
  });
  return auditSolanaTreasury(holdings);
}
