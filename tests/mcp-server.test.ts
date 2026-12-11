import { describe, expect, it } from 'vitest';
import { MCP_TOOLS, handleMcpRequest } from '../src/mcp-server.js';

describe('solana-longtail-agent MCP server', () => {
  it('responds cleanly to initialize and lists all 5 CoinGecko+Solana tools', async () => {
    const init = await handleMcpRequest({ jsonrpc: '2.0', id: 1, method: 'initialize' });
    expect(init?.result).toMatchObject({
      protocolVersion: '2024-11-05',
      serverInfo: { name: 'solana-longtail-agent-mcp', version: '0.2.0' },
    });

    const listed = await handleMcpRequest({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const tools = (listed?.result as { tools: typeof MCP_TOOLS }).tools;
    expect(tools.map((t) => t.name)).toEqual([
      'diligence_solana_token',
      'scout_solana_pools',
      'explain_token_move',
      'audit_solana_treasury',
      'batch_screen_solana_pools',
    ]);
  });

  it('executes audit_solana_treasury offline with explicit holdings', async () => {
    const res = await handleMcpRequest({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'audit_solana_treasury',
        arguments: {
          holdings: [
            { mint: 'USDC', symbol: 'USDC', usdValue: 40_000, isStablecoin: true },
            { mint: 'SOL', symbol: 'SOL', usdValue: 45_000, isStablecoin: false, reserveUsd: 50_000_000 },
            { mint: 'JUP', symbol: 'JUP', usdValue: 20_000, isStablecoin: false, reserveUsd: 10_000_000 },
          ],
        },
      },
    });
    const structured = (res?.result as { structuredContent: { verdict: string; attribution: string } })
      .structuredContent;
    expect(structured.verdict).toBe('SAFE');
    expect(structured.attribution).toBe('Data by CoinGecko API');
  });
});
