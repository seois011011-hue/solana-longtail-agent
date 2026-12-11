import { fetchSolanaPools, fetchSolanaTokenMarket } from './coingecko.js';
import { attributeTokenMove, scoreTokenDiligence } from './risk-engine.js';
import { screenSolanaPools } from './screener.js';
import { auditSolanaMint } from './solana-rpc.js';

const FALLBACK_MINT = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';

async function main(): Promise<void> {
  // 1. Live CoinGecko Onchain (GeckoTerminal) trending Solana pool discovery
  const pools = await fetchSolanaPools('trending', 5);
  console.log(`[CoinGecko Onchain OK] attribution="Data by CoinGecko API" trending_pools=${pools.length}`);
  if (pools.length === 0) {
    throw new Error('Expected at least 1 trending Solana pool');
  }
  const targetMint = pools[0]?.baseTokenMint || FALLBACK_MINT;
  console.log(`[Scout Target] pair="${pools[0]?.pairName}" mint=${targetMint} reserve=$${pools[0]?.reserveUsd.toFixed(0)}`);

  // 2. Live Token Market + /info + Solana Mainnet RPC Audit -> Score & Attribution
  const [market, onchain] = await Promise.all([
    fetchSolanaTokenMarket(targetMint),
    auditSolanaMint(targetMint),
  ]);
  const diligence = scoreTokenDiligence(market, onchain);
  const attribution = attributeTokenMove(market, onchain);
  const resolvedTop10 = diligence.resolvedTop10Pct ?? onchain.top10Pct ?? market.coingeckoTop10Pct;
  console.log(
    `[Diligence] symbol=${diligence.symbol} verdict=${diligence.verdict} score=${diligence.safetyScore}/100 mintAuth=${onchain.mintAuthority ?? 'revoked'} freezeAuth=${onchain.freezeAuthority ?? 'revoked'} top10=${resolvedTop10 ?? 'n/a'}% holders=${market.holderCount ?? 'n/a'} gtScore=${market.gtScore !== null && market.gtScore !== undefined ? market.gtScore.toFixed(1) : 'n/a'}`,
  );
  console.log(`[Why Moved] ${attribution.summary}`);

  // 3. Batch screen 2 live pools to verify ranked output
  const batch = await screenSolanaPools('trending', 2);
  console.log(
    `[Batch Screen OK] screened=${batch.screened.length} top=${batch.screened.map((s) => `${s.pool.pairName}:${s.verdict}(${s.safetyScore})`).join(', ')}`,
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
