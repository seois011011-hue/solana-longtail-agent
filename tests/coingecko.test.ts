import { describe, expect, it, vi } from 'vitest';
import {
  fetchSolanaMintPricesUsd,
  fetchSolanaPools,
  fetchSolanaTokenMarket,
} from '../src/coingecko.js';

describe('CoinGecko Onchain & v3 API client', () => {
  it('merges /tokens/{mint}, /pools, and /tokens/{mint}/info holder & GT-score telemetry', async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/pools?page=1')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: 'solana_PoolAddr111',
                attributes: {
                  name: 'PUNCH / SOL',
                  base_token_price_usd: '0.42',
                  reserve_in_usd: '396000',
                  volume_usd: { h24: '820000' },
                  price_change_percentage: { m5: '1.2', h1: '8.5', h6: '22.0', h24: '55.4' },
                  transactions: { h24: { buys: 420, sells: 310 } },
                  pool_created_at: '2026-10-01T00:00:00Z',
                },
                relationships: {
                  dex: { data: { id: 'pumpswap' } },
                  base_token: { data: { id: 'solana_PunchMint111' } },
                },
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/info')) {
        return new Response(
          JSON.stringify({
            data: {
              attributes: {
                gt_score: 81.86,
                mint_authority: 'no',
                freeze_authority: 'no',
                holders: {
                  count: 30023,
                  distribution_percentage: { top_10: '15.444' },
                },
              },
            },
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          data: { attributes: { symbol: 'PUNCH', name: 'Punch', fdv_usd: '4200000', market_cap_usd: '4200000' } },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const snap = await fetchSolanaTokenMarket('PunchMint111', { fetchImpl: mockFetch });
    expect(snap.symbol).toBe('PUNCH');
    expect(snap.gtScore).toBeCloseTo(81.86, 2);
    expect(snap.holderCount).toBe(30023);
    expect(snap.coingeckoTop10Pct).toBeCloseTo(15.444, 3);
    expect(snap.coingeckoMintAuthority).toBeNull();
    expect(snap.reserveUsd).toBe(396000);
  });

  it('scouts pools and batch-prices Solana mints cleanly', async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('simple/token_price')) {
        return new Response(
          JSON.stringify({ So111: { usd: 182.5 }, Jup111: { usd: 0.91 } }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          data: [
            {
              id: 'solana_PoolA',
              attributes: {
                name: 'ALPHA / SOL',
                base_token_price_usd: '0.1',
                reserve_in_usd: '95000',
                volume_usd: { h24: '210000' },
                price_change_percentage: { h24: '12.3' },
              },
              relationships: {
                dex: { data: { id: 'raydium' } },
                base_token: { data: { id: 'solana_AlphaMint' } },
                quote_token: { data: { id: 'solana_So111' } },
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const pools = await fetchSolanaPools('new', 5, { fetchImpl: mockFetch });
    expect(pools).toHaveLength(1);
    expect(pools[0]?.baseTokenMint).toBe('AlphaMint');

    const prices = await fetchSolanaMintPricesUsd(['So111', 'Jup111'], { fetchImpl: mockFetch });
    expect(prices).toEqual({ So111: 182.5, Jup111: 0.91 });
  });
});
