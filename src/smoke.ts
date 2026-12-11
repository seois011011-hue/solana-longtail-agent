import { fetchSolanaPools, fetchSolanaTokenMarket } from './coingecko.js';
import { attributeTokenMove, scoreTokenDiligence } from './risk-engine.js';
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

  // 2. Live Token Market + Solana Mainnet RPC Audit -> Score & Attribution
  const [market, onchain] = await Promise.all([
    fetchSolanaTokenMarket(targetMint),
    auditSolanaMint(targetMint),
  ]);
  const diligence = scoreTokenDiligence(market, onchain);
  const attribution = attributeTokenMove(market, onchain);
  console.log(
    `[Diligence] symbol=${diligence.symbol} verdict=${diligence.verdict} score=${diligence.safetyScore}/100 mintAuth=${onchain.mintAuthority ?? 'revoked'} freezeAuth=${onchain.freezeAuthority ?? 'revoked'} top10=${onchain.top10Pct ?? 'n/a'}%`,
  );
  console.log(`[Why Moved] ${attribution.summary}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
