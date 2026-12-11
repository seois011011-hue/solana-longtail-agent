#!/usr/bin/env node
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import {
  fetchSolanaMintPricesUsd,
  fetchSolanaPools,
  fetchSolanaTokenMarket,
} from './coingecko.js';
import {
  attributeTokenMove,
  auditSolanaTreasury,
  scoreTokenDiligence,
} from './risk-engine.js';
import { auditSolanaMint, fetchSolanaWalletHoldings } from './solana-rpc.js';
import type { TreasuryHolding } from './types.js';

const KNOWN_STABLECOINS: Record<string, string> = {
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: 'USDC',
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: 'USDT',
  '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo': 'PYUSD',
};

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

export const MCP_TOOLS = [
  {
    name: 'diligence_solana_token',
    description:
      'Run deterministic CoinGecko Onchain + Solana RPC token due-diligence (authorities, Token-2022 extensions, liquidity, holder concentration).',
    inputSchema: {
      type: 'object',
      required: ['mint'],
      properties: {
        mint: { type: 'string', description: 'Solana SPL or Token-2022 mint address' },
      },
    },
  },
  {
    name: 'scout_solana_pools',
    description:
      'Discover trending or newly launched Solana DEX long-tail pools via CoinGecko Onchain API.',
    inputSchema: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['trending', 'new'], default: 'trending' },
        limit: { type: 'number', default: 10 },
      },
    },
  },
  {
    name: 'explain_token_move',
    description:
      'Explain why a Solana token moved ("Why Did It Move?") using CoinGecko multi-timeframe price changes, orderflow, turnover, and mint risk.',
    inputSchema: {
      type: 'object',
      required: ['mint'],
      properties: {
        mint: { type: 'string', description: 'Solana mint address' },
      },
    },
  },
  {
    name: 'audit_solana_treasury',
    description:
      'Audit a Solana treasury (wallet address or explicit holdings list) for stablecoin runway, asset concentration, and long-tail risks.',
    inputSchema: {
      type: 'object',
      properties: {
        wallet: { type: 'string', description: 'Live Solana wallet public key (optional if holdings supplied)' },
        holdings: { type: 'array', description: 'Explicit TreasuryHolding[] array (optional)' },
      },
    },
  },
];

async function runTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  if (name === 'diligence_solana_token') {
    const mint = String(args.mint ?? '').trim();
    if (!mint) throw new Error('mint is required');
    const [market, onchain] = await Promise.all([
      fetchSolanaTokenMarket(mint),
      auditSolanaMint(mint),
    ]);
    return scoreTokenDiligence(market, onchain);
  }

  if (name === 'scout_solana_pools') {
    const mode = args.mode === 'new' ? 'new' : 'trending';
    const limit = typeof args.limit === 'number' ? Math.max(1, Math.min(20, args.limit)) : 10;
    const pools = await fetchSolanaPools(mode, limit);
    return { attribution: 'Data by CoinGecko API', mode, pools };
  }

  if (name === 'explain_token_move') {
    const mint = String(args.mint ?? '').trim();
    if (!mint) throw new Error('mint is required');
    const [market, onchain] = await Promise.all([
      fetchSolanaTokenMarket(mint),
      auditSolanaMint(mint).catch(() => undefined),
    ]);
    return attributeTokenMove(market, onchain);
  }

  if (name === 'audit_solana_treasury') {
    if (Array.isArray(args.holdings)) {
      return auditSolanaTreasury(args.holdings as TreasuryHolding[]);
    }
    const wallet = String(args.wallet ?? '').trim();
    if (!wallet) throw new Error('Provide either holdings or wallet');
    const balances = await fetchSolanaWalletHoldings(wallet);
    const prices = await fetchSolanaMintPricesUsd(balances.map((b) => b.mint));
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

  throw new Error(`Unknown MCP tool: ${name}`);
}

export async function handleMcpRequest(req: JsonRpcRequest): Promise<JsonRpcResponse | null> {
  const id = req.id ?? null;
  if (req.method === 'notifications/initialized') return null;
  if (req.method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'solana-longtail-agent-mcp', version: '0.1.0' },
      },
    };
  }
  if (req.method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } };
  }
  if (req.method === 'tools/call') {
    const toolName = String(req.params?.name ?? '');
    const args = (req.params?.arguments as Record<string, unknown> | undefined) ?? {};
    try {
      const data = await runTool(toolName, args);
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
          structuredContent: data,
        },
      };
    } catch (err) {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
        },
      };
    }
  }
  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${req.method}` },
  };
}

export function startMcpStdioServer(): void {
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const req = JSON.parse(trimmed) as JsonRpcRequest;
      const resp = await handleMcpRequest(req);
      if (resp) process.stdout.write(`${JSON.stringify(resp)}\n`);
    } catch {
      process.stdout.write(
        `${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })}\n`,
      );
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startMcpStdioServer();
}
