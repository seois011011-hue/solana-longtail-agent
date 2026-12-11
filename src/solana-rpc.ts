import type { OnchainMintAudit } from './types.js';

export const SPL_TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
export const TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

export const DEFAULT_SOLANA_RPCS = [
  'https://solana-rpc.publicnode.com',
  'https://api.mainnet-beta.solana.com',
];

export interface SolanaRpcOptions {
  rpcUrls?: string[];
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

interface RpcEnvelope<T> {
  result?: T;
  error?: { code?: number; message?: string };
}

async function callSolanaRpc<T>(
  method: string,
  params: unknown[],
  options: SolanaRpcOptions = {},
): Promise<T> {
  const envUrl = typeof process !== 'undefined' ? process.env.SOLANA_RPC_URL : undefined;
  const urls = options.rpcUrls ?? (envUrl ? [envUrl, ...DEFAULT_SOLANA_RPCS] : DEFAULT_SOLANA_RPCS);
  const fetchFn = options.fetchImpl ?? fetch;

  let lastErr: unknown;
  for (const url of urls) {
    try {
      const res = await fetchFn(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: AbortSignal.timeout(options.timeoutMs ?? 12_000),
      });
      if (!res.ok) {
        throw new Error(`Solana RPC HTTP ${res.status} at ${url}`);
      }
      const data = (await res.json()) as RpcEnvelope<T>;
      if (data.error) {
        throw new Error(`Solana RPC error ${data.error.code ?? ''}: ${data.error.message ?? 'unknown'}`);
      }
      if (data.result === undefined) {
        throw new Error(`Empty Solana RPC result for ${method}`);
      }
      return data.result;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

interface AccountInfoResult {
  value: {
    owner: string;
    data?: {
      program?: string;
      parsed?: {
        type?: string;
        info?: {
          decimals?: number;
          supply?: string;
          mintAuthority?: string | null;
          freezeAuthority?: string | null;
          extensions?: Array<{ extension?: string }>;
        };
      };
    };
  } | null;
}

interface LargestAccountsResult {
  value: Array<{ address: string; amount: string }>;
}

/** Reads live Solana Mainnet mint account authorities, Token-2022 extensions, and largest-holder concentration. */
export async function auditSolanaMint(
  mint: string,
  options: SolanaRpcOptions = {},
): Promise<OnchainMintAudit> {
  const cleanMint = mint.trim();
  const [accountInfo, largest] = await Promise.all([
    callSolanaRpc<AccountInfoResult>('getAccountInfo', [cleanMint, { encoding: 'jsonParsed' }], options),
    callSolanaRpc<LargestAccountsResult>('getTokenLargestAccounts', [cleanMint], options).catch(() => ({
      value: [],
    })),
  ]);

  if (!accountInfo.value) {
    throw new Error(`Solana mint account not found on-chain: ${cleanMint}`);
  }

  const owner = accountInfo.value.owner;
  const info = accountInfo.value.data?.parsed?.info ?? {};
  const supplyBig = BigInt(info.supply ?? '0');
  const extensions = (info.extensions ?? []).map((e) => String(e.extension ?? ''));

  let top1Pct: number | null = null;
  let top10Pct: number | null = null;
  if (supplyBig > 0n && largest.value.length > 0) {
    const amounts = largest.value.map((x) => BigInt(x.amount ?? '0'));
    const top1 = amounts[0] ?? 0n;
    const top10 = amounts.slice(0, 10).reduce((a, b) => a + b, 0n);
    top1Pct = Number((top1 * 10_000n) / supplyBig) / 100;
    top10Pct = Number((top10 * 10_000n) / supplyBig) / 100;
  }

  return {
    mint: cleanMint,
    tokenProgram: owner,
    isToken2022: owner === TOKEN_2022_PROGRAM_ID,
    decimals: Number(info.decimals ?? 0),
    supplyRaw: supplyBig.toString(),
    mintAuthority: info.mintAuthority ?? null,
    freezeAuthority: info.freezeAuthority ?? null,
    hasPermanentDelegate: extensions.includes('permanentDelegate'),
    hasTransferFeeExtension: extensions.includes('transferFeeConfig'),
    top1Pct,
    top10Pct,
  };
}

export interface WalletTokenBalance {
  mint: string;
  symbolHint?: string;
  uiAmount: number;
}

interface TokenAccountsResult {
  value: Array<{
    account?: {
      data?: {
        parsed?: {
          info?: {
            mint?: string;
            tokenAmount?: { uiAmount?: number | null };
          };
        };
      };
    };
  }>;
}

const SOL_MINT = 'So11111111111111111111111111111111111111112';

/** Fetches live native SOL + SPL & Token-2022 non-zero balances for a Solana wallet address. */
export async function fetchSolanaWalletHoldings(
  wallet: string,
  options: SolanaRpcOptions = {},
): Promise<WalletTokenBalance[]> {
  const cleanWallet = wallet.trim();
  const [balRes, splRes, t22Res] = await Promise.all([
    callSolanaRpc<{ value?: number }>('getBalance', [cleanWallet], options),
    callSolanaRpc<TokenAccountsResult>(
      'getTokenAccountsByOwner',
      [cleanWallet, { programId: SPL_TOKEN_PROGRAM_ID }, { encoding: 'jsonParsed' }],
      options,
    ).catch(() => ({ value: [] })),
    callSolanaRpc<TokenAccountsResult>(
      'getTokenAccountsByOwner',
      [cleanWallet, { programId: TOKEN_2022_PROGRAM_ID }, { encoding: 'jsonParsed' }],
      options,
    ).catch(() => ({ value: [] })),
  ]);

  const byMint = new Map<string, number>();
  const solAmount = Number(balRes.value ?? 0) / 1_000_000_000;
  if (solAmount > 0) {
    byMint.set(SOL_MINT, solAmount);
  }

  for (const item of [...splRes.value, ...t22Res.value]) {
    const info = item.account?.data?.parsed?.info;
    const mint = info?.mint;
    const amt = Number(info?.tokenAmount?.uiAmount ?? 0);
    if (mint && amt > 0) {
      byMint.set(mint, (byMint.get(mint) ?? 0) + amt);
    }
  }

  return Array.from(byMint.entries()).map(([mint, uiAmount]) => ({
    mint,
    symbolHint: mint === SOL_MINT ? 'SOL' : undefined,
    uiAmount,
  }));
}
