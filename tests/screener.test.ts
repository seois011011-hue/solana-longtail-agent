import { describe, expect, it, vi } from 'vitest';
import { TOKEN_2022_PROGRAM_ID } from '../src/solana-rpc.js';
import { auditLiveWalletTreasury, screenSolanaPools } from '../src/screener.js';

describe('screenSolanaPools & auditLiveWalletTreasury', () => {
  it('ranks screened trending pools by safetyScore with soft-fail resilience', async () => {
    const mockCgFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('trending_pools')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: 'solana_PoolRisky',
                attributes: { name: 'RUG / SOL', base_token_price_usd: '0.01', reserve_in_usd: '4000', volume_usd: { h24: '50000' }, price_change_percentage: { h24: '250' }, pool_created_at: new Date().toISOString() },
                relationships: { dex: { data: { id: 'pumpswap' } }, base_token: { data: { id: 'solana_MintRisky' } } },
              },
              {
                id: 'solana_PoolSafe',
                attributes: { name: 'GOOD / SOL', base_token_price_usd: '1.2', reserve_in_usd: '500000', volume_usd: { h24: '700000' }, price_change_percentage: { h24: '12' }, pool_created_at: '2025-01-01T00:00:00Z' },
                relationships: { dex: { data: { id: 'orca' } }, base_token: { data: { id: 'solana_MintSafe' } } },
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('MintRisky/pools')) {
        return new Response(JSON.stringify({ data: [{ id: 'solana_PoolRisky', attributes: { name: 'RUG / SOL', base_token_price_usd: '0.01', reserve_in_usd: '4000', volume_usd: { h24: '50000' }, price_change_percentage: { h24: '250' }, pool_created_at: new Date().toISOString(), transactions: { h24: { buys: 30, sells: 0 } } } }] }), { status: 200 });
      }
      if (url.includes('MintSafe/pools')) {
        return new Response(JSON.stringify({ data: [{ id: 'solana_PoolSafe', attributes: { name: 'GOOD / SOL', base_token_price_usd: '1.2', reserve_in_usd: '500000', volume_usd: { h24: '700000' }, price_change_percentage: { h24: '12' }, pool_created_at: '2025-01-01T00:00:00Z', transactions: { h24: { buys: 120, sells: 100 } } } }] }), { status: 200 });
      }
      if (url.endsWith('/info')) {
        return new Response(
          JSON.stringify({ data: { attributes: { gt_score: 82, holders: { count: 5000, distribution_percentage: { top_10: '24.5' } } } } }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ data: { attributes: { symbol: 'TOK', name: 'Token' } } }), { status: 200 });
    }) as unknown as typeof fetch;

    const mockRpcFetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as { method: string; params: unknown[] };
      if (parsed.method === 'getTokenLargestAccounts') {
        return new Response(JSON.stringify({ result: { value: [] } }), { status: 200 });
      }
      const mint = String(parsed.params[0]);
      const isRisky = mint === 'MintRisky';
      return new Response(
        JSON.stringify({
          result: {
            value: {
              owner: TOKEN_2022_PROGRAM_ID,
              data: {
                parsed: {
                  info: {
                    decimals: 6,
                    supply: '1000000',
                    mintAuthority: isRisky ? 'AdminKey' : null,
                    freezeAuthority: null,
                    extensions: [],
                  },
                },
              },
            },
          },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const report = await screenSolanaPools('trending', 2, {
      coingecko: { fetchImpl: mockCgFetch },
      solanaRpc: { rpcUrls: ['https://rpc.example'], fetchImpl: mockRpcFetch },
    });
    expect(report.attribution).toBe('Data by CoinGecko API');
    expect(report.screened).toHaveLength(2);
    expect(report.screened[0]?.pool.baseTokenMint).toBe('MintSafe');
    expect(report.screened[0]?.safetyScore).toBeGreaterThan(report.screened[1]!.safetyScore);
    expect(report.screened[1]?.verdict).toBe('AVOID');
  });

  it('audits live wallet balances via Solana RPC + CoinGecko v3 pricing', async () => {
    const mockRpcFetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as { method: string; params: unknown[] };
      if (parsed.method === 'getBalance') {
        return new Response(JSON.stringify({ result: { value: 100_000_000_000 } }), { status: 200 });
      }
      const filter = parsed.params[1] as { programId: string };
      if (filter.programId === TOKEN_2022_PROGRAM_ID) {
        return new Response(JSON.stringify({ result: { value: [] } }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          result: {
            value: [
              {
                account: {
                  data: {
                    parsed: {
                      info: {
                        mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
                        tokenAmount: { uiAmount: 5000 },
                      },
                    },
                  },
                },
              },
            ],
          },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const mockCgFetch = vi.fn(async () =>
      new Response(JSON.stringify({ So11111111111111111111111111111111111111112: { usd: 200 } }), { status: 200 }),
    ) as unknown as typeof fetch;

    const audit = await auditLiveWalletTreasury('Wallet111', {
      solanaRpc: { rpcUrls: ['https://rpc.example'], fetchImpl: mockRpcFetch },
      coingecko: { fetchImpl: mockCgFetch },
    });
    expect(audit.totalUsd).toBe(25_000);
    expect(audit.stablecoinPct).toBe(20);
    expect(audit.verdict).toBe('CAUTION');
  });
});
