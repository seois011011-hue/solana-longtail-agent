import type { PoolScoutItem, TokenMarketSnapshot } from './types.js';

export const GECKO_TERMINAL_BASE = 'https://api.geckoterminal.com/api/v2';
export const COINGECKO_V3_BASE = 'https://api.coingecko.com/api/v3';

export interface CoinGeckoClientOptions {
  apiKey?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

function toNum(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function toNullableNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function stripNetworkPrefix(id: unknown): string {
  const raw = String(id ?? '');
  return raw.startsWith('solana_') ? raw.slice('solana_'.length) : raw;
}

async function fetchJson<T>(
  url: string,
  options: CoinGeckoClientOptions = {},
): Promise<T> {
  const fetchFn = options.fetchImpl ?? fetch;
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  const key = options.apiKey ?? (typeof process !== 'undefined' ? process.env.COINGECKO_API_KEY : undefined);
  if (key && url.startsWith(COINGECKO_V3_BASE)) {
    headers['x-cg-demo-api-key'] = key;
  }

  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetchFn(url, {
        headers,
        signal: AbortSignal.timeout(options.timeoutMs ?? 12_000),
      });
      if (!res.ok) {
        throw new Error(`CoinGecko API HTTP ${res.status} for ${url}`);
      }
      return (await res.json()) as T;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

interface GtPoolResource {
  id: string;
  attributes?: Record<string, unknown>;
  relationships?: {
    dex?: { data?: { id?: string } };
    base_token?: { data?: { id?: string } };
    quote_token?: { data?: { id?: string } };
  };
}

interface GtPoolsResponse {
  data?: GtPoolResource[];
  included?: Array<{ id?: string; type?: string; attributes?: Record<string, unknown> }>;
}

function parsePoolToSnapshot(pool: GtPoolResource, fallbackMint?: string, tokenNameHint?: string): TokenMarketSnapshot {
  const attr = pool.attributes ?? {};
  const rel = pool.relationships ?? {};
  const pc = (attr.price_change_percentage as Record<string, unknown> | undefined) ?? {};
  const vol = (attr.volume_usd as Record<string, unknown> | undefined) ?? {};
  const txns24 = ((attr.transactions as Record<string, unknown> | undefined)?.h24 as Record<string, unknown> | undefined) ?? {};
  const pairName = String(attr.name ?? 'UNKNOWN / SOL');
  const symbol = pairName.split('/')[0]?.trim() || 'TOKEN';
  const baseMint = stripNetworkPrefix(rel.base_token?.data?.id) || fallbackMint || '';

  return {
    mint: baseMint,
    symbol,
    name: tokenNameHint || symbol,
    poolAddress: stripNetworkPrefix(pool.id),
    dexName: rel.dex?.data?.id || 'solana-dex',
    priceUsd: toNum(attr.base_token_price_usd),
    fdvUsd: toNullableNum(attr.fdv_usd),
    marketCapUsd: toNullableNum(attr.market_cap_usd),
    reserveUsd: toNum(attr.reserve_in_usd),
    volume24hUsd: toNum(vol.h24),
    priceChange5mPct: toNum(pc.m5),
    priceChange1hPct: toNum(pc.h1),
    priceChange6hPct: toNum(pc.h6),
    priceChange24hPct: toNum(pc.h24),
    txns24hBuys: toNum(txns24.buys),
    txns24hSells: toNum(txns24.sells),
    poolCreatedAt: typeof attr.pool_created_at === 'string' ? attr.pool_created_at : null,
  };
}

function parsePoolScout(pool: GtPoolResource): PoolScoutItem {
  const attr = pool.attributes ?? {};
  const rel = pool.relationships ?? {};
  const pc = (attr.price_change_percentage as Record<string, unknown> | undefined) ?? {};
  const vol = (attr.volume_usd as Record<string, unknown> | undefined) ?? {};

  return {
    poolAddress: stripNetworkPrefix(pool.id),
    pairName: String(attr.name ?? 'UNKNOWN / SOL'),
    dexName: rel.dex?.data?.id || 'solana-dex',
    baseTokenMint: stripNetworkPrefix(rel.base_token?.data?.id),
    quoteTokenMint: stripNetworkPrefix(rel.quote_token?.data?.id),
    priceUsd: toNum(attr.base_token_price_usd),
    reserveUsd: toNum(attr.reserve_in_usd),
    volume24hUsd: toNum(vol.h24),
    priceChange24hPct: toNum(pc.h24),
    poolCreatedAt: typeof attr.pool_created_at === 'string' ? attr.pool_created_at : null,
  };
}

/** Fetches live trending or newly launched Solana DEX pools via CoinGecko Onchain (GeckoTerminal). */
export async function fetchSolanaPools(
  mode: 'trending' | 'new' = 'trending',
  limit = 10,
  options: CoinGeckoClientOptions = {},
): Promise<PoolScoutItem[]> {
  const endpoint = mode === 'new' ? 'new_pools' : 'trending_pools';
  const payload = await fetchJson<GtPoolsResponse>(
    `${GECKO_TERMINAL_BASE}/networks/solana/${endpoint}?page=1`,
    options,
  );
  return (payload.data ?? []).slice(0, limit).map(parsePoolScout);
}

/** Fetches market snapshot & highest-liquidity Solana pool metrics for a token mint address. */
export async function fetchSolanaTokenMarket(
  mint: string,
  options: CoinGeckoClientOptions = {},
): Promise<TokenMarketSnapshot> {
  const encodedMint = encodeURIComponent(mint.trim());
  const [tokenRes, poolsRes] = await Promise.all([
    fetchJson<{ data?: { attributes?: Record<string, unknown> } }>(
      `${GECKO_TERMINAL_BASE}/networks/solana/tokens/${encodedMint}`,
      options,
    ).catch(() => ({ data: undefined })),
    fetchJson<GtPoolsResponse>(
      `${GECKO_TERMINAL_BASE}/networks/solana/tokens/${encodedMint}/pools?page=1`,
      options,
    ),
  ]);

  const tokenAttr = tokenRes.data?.attributes ?? {};
  const topPool = (poolsRes.data ?? [])[0];
  if (!topPool) {
    throw new Error(`No Solana DEX pools found via CoinGecko Onchain API for mint ${mint}`);
  }

  const snap = parsePoolToSnapshot(
    topPool,
    mint.trim(),
    typeof tokenAttr.name === 'string' ? tokenAttr.name : undefined,
  );
  if (typeof tokenAttr.symbol === 'string' && tokenAttr.symbol.trim()) {
    snap.symbol = tokenAttr.symbol.trim();
  }
  if (snap.priceUsd === 0 && tokenAttr.price_usd) {
    snap.priceUsd = toNum(tokenAttr.price_usd);
  }
  if (snap.fdvUsd === null && tokenAttr.fdv_usd) {
    snap.fdvUsd = toNullableNum(tokenAttr.fdv_usd);
  }
  if (snap.marketCapUsd === null && tokenAttr.market_cap_usd) {
    snap.marketCapUsd = toNullableNum(tokenAttr.market_cap_usd);
  }
  return snap;
}

/** Batch-fetches USD spot prices for multiple Solana mint addresses via CoinGecko v3 simple/token_price. */
export async function fetchSolanaMintPricesUsd(
  mints: string[],
  options: CoinGeckoClientOptions = {},
): Promise<Record<string, number>> {
  if (mints.length === 0) return {};
  const unique = Array.from(new Set(mints.map((m) => m.trim()).filter(Boolean)));
  const url = `${COINGECKO_V3_BASE}/simple/token_price/solana?contract_addresses=${encodeURIComponent(unique.join(','))}&vs_currencies=usd`;
  const data = await fetchJson<Record<string, { usd?: number }>>(url, options);
  const out: Record<string, number> = {};
  for (const mint of unique) {
    const val = data[mint]?.usd ?? data[mint.toLowerCase()]?.usd;
    if (typeof val === 'number' && Number.isFinite(val)) {
      out[mint] = val;
    }
  }
  return out;
}
