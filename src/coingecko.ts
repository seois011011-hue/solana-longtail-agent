import type { PoolScoutItem, TokenMarketSnapshot } from './types.js';

export const GECKO_TERMINAL_BASE = 'https://api.geckoterminal.com/api/v2';
export const COINGECKO_V3_BASE = 'https://api.coingecko.com/api/v3';

export interface CoinGeckoClientOptions {
  apiKey?: string;
  timeoutMs?: number;
  retryDelayMs?: number;
  fetchImpl?: typeof fetch;
}

const poolsCache = new Map<string, { ts: number; data: PoolScoutItem[] }>();
const poolSnapshotSeedCache = new Map<string, { ts: number; data: TokenMarketSnapshot }>();
const marketCache = new Map<string, { ts: number; data: TokenMarketSnapshot }>();
const CACHE_TTL_MS = 30_000;

function sleep(ms: number): Promise<void> {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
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

  const baseDelayMs = options.retryDelayMs ?? (options.fetchImpl ? 0 : 1_500);
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const res = await fetchFn(url, {
        headers,
        signal: AbortSignal.timeout(options.timeoutMs ?? 12_000),
      });
      if (res.status === 429 || res.status === 502 || res.status === 503) {
        if (attempt < 2) {
          const retryAfterSec = Number(res.headers.get('retry-after') ?? '0');
          const waitMs =
            Number.isFinite(retryAfterSec) && retryAfterSec > 0
              ? retryAfterSec * 1_000
              : baseDelayMs * (attempt + 1);
          await sleep(waitMs);
          continue;
        }
      }
      if (!res.ok) {
        throw new Error(`CoinGecko API HTTP ${res.status} for ${url}`);
      }
      return (await res.json()) as T;
    } catch (err) {
      lastErr = err;
      if (attempt < 2 && baseDelayMs > 0) {
        await sleep(baseDelayMs * (attempt + 1));
      }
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
  const safeLimit = Math.max(1, Math.min(20, Math.round(limit)));
  if (!options.fetchImpl) {
    const cached = poolsCache.get(mode);
    if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
      return cached.data.slice(0, safeLimit);
    }
  }
  const endpoint = mode === 'new' ? 'new_pools' : 'trending_pools';
  const payload = await fetchJson<GtPoolsResponse>(
    `${GECKO_TERMINAL_BASE}/networks/solana/${endpoint}?page=1`,
    options,
  );
  const rawList = payload.data ?? [];
  const allPools = rawList.map(parsePoolScout);
  if (!options.fetchImpl) {
    const now = Date.now();
    poolsCache.set(mode, { ts: now, data: allPools });
    for (const rawPool of rawList) {
      const snap = parsePoolToSnapshot(rawPool);
      if (snap.mint && !poolSnapshotSeedCache.has(snap.mint)) {
        poolSnapshotSeedCache.set(snap.mint, { ts: now, data: snap });
      }
    }
  }
  return allPools.slice(0, safeLimit);
}

/** Fetches market snapshot, highest-liquidity Solana pool metrics, and CoinGecko Onchain `/info` holder/GT-Score telemetry. */
export async function fetchSolanaTokenMarket(
  mint: string,
  options: CoinGeckoClientOptions = {},
): Promise<TokenMarketSnapshot> {
  const cleanMint = mint.trim();
  if (!options.fetchImpl) {
    const cached = marketCache.get(cleanMint);
    if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
      return cached.data;
    }
  }
  const encodedMint = encodeURIComponent(cleanMint);
  const seeded = !options.fetchImpl ? poolSnapshotSeedCache.get(cleanMint) : undefined;
  const freshSeed = seeded && Date.now() - seeded.ts < CACHE_TTL_MS ? seeded.data : undefined;

  const [tokenRes, poolsRes, infoRes] = await Promise.all([
    fetchJson<{ data?: { attributes?: Record<string, unknown> } }>(
      `${GECKO_TERMINAL_BASE}/networks/solana/tokens/${encodedMint}`,
      options,
    ).catch(() => ({ data: undefined })),
    fetchJson<GtPoolsResponse>(
      `${GECKO_TERMINAL_BASE}/networks/solana/tokens/${encodedMint}/pools?page=1`,
      options,
    ).catch((err) => {
      if (freshSeed) return { data: undefined };
      throw err;
    }),
    fetchJson<{ data?: { attributes?: Record<string, unknown> } }>(
      `${GECKO_TERMINAL_BASE}/networks/solana/tokens/${encodedMint}/info`,
      options,
    ).catch(() => ({ data: undefined })),
  ]);

  const tokenAttr = tokenRes.data?.attributes ?? {};
  const infoAttr = infoRes.data?.attributes ?? {};
  const topPool = (poolsRes.data ?? [])[0];
  if (!topPool && !freshSeed) {
    throw new Error(`No Solana DEX pools found via CoinGecko Onchain API for mint ${mint}`);
  }

  const snap = topPool
    ? parsePoolToSnapshot(
        topPool,
        cleanMint,
        typeof tokenAttr.name === 'string' ? tokenAttr.name : undefined,
      )
    : { ...freshSeed! };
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

  const holders = (infoAttr.holders as Record<string, unknown> | undefined) ?? {};
  const dist = (holders.distribution_percentage as Record<string, unknown> | undefined) ?? {};
  snap.gtScore = toNullableNum(infoAttr.gt_score);
  snap.holderCount = toNullableNum(holders.count);
  snap.coingeckoTop10Pct = toNullableNum(dist.top_10);
  snap.coingeckoMintAuthority =
    typeof infoAttr.mint_authority === 'string' && infoAttr.mint_authority !== 'no'
      ? infoAttr.mint_authority
      : null;
  snap.coingeckoFreezeAuthority =
    typeof infoAttr.freeze_authority === 'string' && infoAttr.freeze_authority !== 'no'
      ? infoAttr.freeze_authority
      : null;

  if (!options.fetchImpl) {
    marketCache.set(cleanMint, { ts: Date.now(), data: snap });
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
