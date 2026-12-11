import { describe, expect, it, vi } from 'vitest';
import { TOKEN_2022_PROGRAM_ID, auditSolanaMint } from '../src/solana-rpc.js';

describe('Solana RPC mint auditor & failover', () => {
  it('parses Token-2022 extensions, authorities, and fails over cleanly when first RPC errors', async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === 'https://bad-rpc.example') {
        return new Response('rate limited', { status: 429 });
      }
      const body = JSON.parse(String(init?.body ?? '{}')) as { method: string };
      if (body.method === 'getAccountInfo') {
        return new Response(
          JSON.stringify({
            result: {
              value: {
                owner: TOKEN_2022_PROGRAM_ID,
                data: {
                  parsed: {
                    info: {
                      decimals: 6,
                      supply: '1000000000',
                      mintAuthority: 'AdminMint111',
                      freezeAuthority: null,
                      extensions: [{ extension: 'permanentDelegate' }, { extension: 'transferFeeConfig' }],
                    },
                  },
                },
              },
            },
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          result: {
            value: [
              { address: 'Top1', amount: '250000000' },
              { address: 'Top2', amount: '150000000' },
            ],
          },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const res = await auditSolanaMint('MintT22', {
      rpcUrls: ['https://bad-rpc.example', 'https://good-rpc.example'],
      fetchImpl: mockFetch,
    });
    expect(res.isToken2022).toBe(true);
    expect(res.hasPermanentDelegate).toBe(true);
    expect(res.hasTransferFeeExtension).toBe(true);
    expect(res.mintAuthority).toBe('AdminMint111');
    expect(res.top1Pct).toBe(25);
    expect(res.top10Pct).toBe(40);
  });

  it('gracefully tolerates getTokenLargestAccounts failures without dropping mint authorities', async () => {
    const mockFetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { method: string };
      if (body.method === 'getAccountInfo') {
        return new Response(
          JSON.stringify({
            result: {
              value: {
                owner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
                data: { parsed: { info: { decimals: 9, supply: '5000000000', mintAuthority: null, freezeAuthority: null } } },
              },
            },
          }),
          { status: 200 },
        );
      }
      return new Response('disabled for mint', { status: 400 });
    }) as unknown as typeof fetch;

    const res = await auditSolanaMint('BigMint', {
      rpcUrls: ['https://single-rpc.example'],
      fetchImpl: mockFetch,
    });
    expect(res.top1Pct).toBeNull();
    expect(res.top10Pct).toBeNull();
    expect(res.mintAuthority).toBeNull();
  });
});
