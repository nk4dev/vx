interface JsonRpcResponse<T> {
  jsonrpc?: string;
  id?: number | string | null;
  result?: T;
  error?: { code?: number; message?: string };
}

/**
 * Execute a single JSON-RPC 2.0 call over HTTP(S) using standard `fetch`.
 * Kept free of Node.js built-ins so browser ESM bundles stay clean.
 */
export async function jsonRpcCall<T = unknown>(
  rpcUrl: string,
  method: string,
  params: unknown[] = []
): Promise<T> {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method,
      params,
    }),
  });

  if (!res.ok) {
    throw new Error(`RPC HTTP error: ${res.status}`);
  }

  const json = (await res.json()) as JsonRpcResponse<T>;
  if (json.error) {
    throw new Error(json.error.message || 'RPC Error');
  }

  return json.result as T;
}

/**
 * Format a base-unit BigInt into a decimal string with exact BigInt arithmetic
 * (compatible with ethers `formatUnits`, e.g. `15000000000n, 9` -> `"15.0"`).
 */
export function formatUnits(value: bigint, decimals: number): string {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const factor = 10n ** BigInt(decimals);
  const whole = abs / factor;
  const frac = abs % factor;
  const fracStr = frac.toString().padStart(decimals, '0').replace(/0+$/, '');
  const formatted = `${whole.toString()}.${fracStr || '0'}`;
  return negative ? `-${formatted}` : formatted;
}

/** Format wei (`bigint`) as an ETH decimal string. */
export function formatEther(wei: bigint): string {
  return formatUnits(wei, 18);
}
