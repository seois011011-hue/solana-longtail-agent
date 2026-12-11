#!/usr/bin/env node
import {
  fetchSolanaPools,
  fetchSolanaTokenMarket,
} from './coingecko.js';
import { startMcpStdioServer } from './mcp-server.js';
import {
  attributeTokenMove,
  scoreTokenDiligence,
} from './risk-engine.js';
import { auditLiveWalletTreasury, screenSolanaPools } from './screener.js';
import { auditSolanaMint } from './solana-rpc.js';

async function main(): Promise<void> {
  const [cmd, arg, ...rest] = process.argv.slice(2);
  if (!cmd || cmd === '--help' || cmd === '-h') {
    console.log(
      [
        'solana-longtail-agent v0.2.0 — Data by CoinGecko API + Live Solana Mainnet RPC',
        'Commands:',
        '  scout [--mode trending|new]   Discover trending/new Solana DEX pools',
        '  screen [--mode trending|new]  Rank top pools by CoinGecko + RPC safetyScore',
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

  if (cmd === 'screen') {
    const allArgs = [arg, ...rest].filter((v): v is string => Boolean(v));
    const modeIdx = allArgs.indexOf('--mode');
    const limitIdx = allArgs.indexOf('--limit');
    const mode = modeIdx !== -1 && allArgs[modeIdx + 1] === 'new' ? 'new' : 'trending';
    const limit = limitIdx !== -1 ? Number(allArgs[limitIdx + 1]) || 4 : 4;
    const report = await screenSolanaPools(mode, limit);
    console.log(JSON.stringify(report, null, 2));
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
    console.log(JSON.stringify(await auditLiveWalletTreasury(arg), null, 2));
    return;
  }

  throw new Error(`Unknown command: ${cmd}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
