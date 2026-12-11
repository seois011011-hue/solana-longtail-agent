#!/usr/bin/env node
import {
  fetchSolanaMintPricesUsd,
  fetchSolanaPools,
  fetchSolanaTokenMarket,
} from './coingecko.js';
import { startMcpStdioServer } from './mcp-server.js';
import {
  attributeTokenMove,
  auditSolanaTreasury,
  scoreTokenDiligence,
} from './risk-engine.js';
import { auditSolanaMint, fetchSolanaWalletHoldings } from './solana-rpc.js';

const KNOWN_STABLECOINS = new Set([
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
  '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo',
]);

async function main(): Promise<void> {
  const [cmd, arg, ...rest] = process.argv.slice(2);
  if (!cmd || cmd === '--help' || cmd === '-h') {
    console.log(
      [
        'solana-longtail-agent — Data by CoinGecko API + Live Solana Mainnet RPC',
        'Commands:',
        '  scout [--mode trending|new]   Discover trending/new Solana DEX pools',
        '  diligence <mint>               Run full on-chain + market due diligence',
        '  why <mint>                     Explain causal drivers behind recent price action',
        '  treasury <wallet>              Audit live Solana wallet concentration & runway',
        '  mcp                            Start stdio JSON-RPC MCP server',
      ].join('\n'),
    );
    return;
  }

  if (cmd === 'mcp') {
    startMcpStdioServer();
    return;
  }

  if (cmd === 'scout') {
    const modeIdx = rest.indexOf('--mode');
    const mode =
      arg === 'new' || (modeIdx !== -1 && rest[modeIdx + 1] === 'new') ? 'new' : 'trending';
    const pools = await fetchSolanaPools(mode, 10);
    console.log(JSON.stringify({ attribution: 'Data by CoinGecko API', mode, pools }, null, 2));
    return;
  }

  if (cmd === 'diligence') {
    if (!arg) throw new Error('Usage: solana-longtail-agent diligence <mint>');
    const [market, onchain] = await Promise.all([
      fetchSolanaTokenMarket(arg),
      auditSolanaMint(arg),
    ]);
    console.log(JSON.stringify(scoreTokenDiligence(market, onchain), null, 2));
    return;
  }

  if (cmd === 'why') {
    if (!arg) throw new Error('Usage: solana-longtail-agent why <mint>');
    const [market, onchain] = await Promise.all([
      fetchSolanaTokenMarket(arg),
      auditSolanaMint(arg).catch(() => undefined),
    ]);
    console.log(JSON.stringify(attributeTokenMove(market, onchain), null, 2));
    return;
  }

  if (cmd === 'treasury') {
    if (!arg) throw new Error('Usage: solana-longtail-agent treasury <wallet>');
    const balances = await fetchSolanaWalletHoldings(arg);
    const prices = await fetchSolanaMintPricesUsd(balances.map((b) => b.mint));
    const holdings = balances.map((b) => ({
      mint: b.mint,
      symbol: b.symbolHint ?? `${b.mint.slice(0, 4)}...`,
      usdValue: Number((b.uiAmount * (prices[b.mint] ?? (KNOWN_STABLECOINS.has(b.mint) ? 1 : 0))).toFixed(2)),
      isStablecoin: KNOWN_STABLECOINS.has(b.mint),
    }));
    console.log(JSON.stringify(auditSolanaTreasury(holdings), null, 2));
    return;
  }

  throw new Error(`Unknown command: ${cmd}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
