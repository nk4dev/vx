import { VxError, classifyRpcError } from '../errors';
import { safeInvokeHook, type VxHooks, type VxLogger } from '../logger';

interface JsonRpcResponse<T> {
  jsonrpc?: string;
  id?: number | string | null;
  result?: T;
  error?: { code?: number; message?: string; data?: unknown };
}

export interface JsonRpcCallOptions {
  /** Per-attempt request timeout in milliseconds (default: 10000). */
  timeoutMs?: number;
  /** Number of retry attempts for retryable failures (default: 0). */
  retries?: number;
  /** Base delay in ms for exponential backoff between retries (default: 150). */
  retryDelayMs?: number;
  /** Optional external AbortSignal. */
  signal?: AbortSignal;
  /** Fallback RPC URLs tried in order if the primary URL fails. */
  fallbackUrls?: string[];
  /** Optional structured logger. */
  logger?: VxLogger;
  /** Optional lifecycle hooks. */
  hooks?: VxHooks;
}

let nextRpcId = 1;

function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function singleRpcCall<T>(
  rpcUrl: string,
  method: string,
  params: unknown[],
  timeoutMs: number,
  externalSignal?: AbortSignal,
  logger?: VxLogger,
  hooks?: VxHooks
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const timer =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : undefined;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const id = nextRpcId++;
  const startedAt = Date.now();
  safeInvokeHook(hooks?.onRpcRequest, { method, url: rpcUrl, id });
  logger?.debug?.('rpc.request', { method, url: rpcUrl, id });
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id,
        method,
        params,
      }),
    });

    if (!res.ok) {
      throw new VxError(
        'VX_RPC_HTTP_ERROR',
        `RPC HTTP error: ${res.status}`,
        {
          retryable: isRetryableStatus(res.status),
          details: { status: res.status, url: rpcUrl, method },
        }
      );
    }

    const json = (await res.json()) as JsonRpcResponse<T>;
    if (json.error) {
      throw new VxError(
        'VX_RPC_ERROR',
        json.error.message || 'RPC Error',
        {
          retryable: false,
          details: {
            rpcCode: json.error.code,
            url: rpcUrl,
            method,
          },
        }
      );
    }

    safeInvokeHook(hooks?.onRpcResponse, {
      method,
      url: rpcUrl,
      id,
      durationMs: Date.now() - startedAt,
    });
    return json.result as T;
  } catch (err) {
    let vxErr: VxError;
    if (err instanceof VxError) {
      vxErr = err;
    } else if (timedOut) {
      vxErr = new VxError(
        'VX_RPC_TIMEOUT',
        `RPC request timed out after ${timeoutMs}ms (${method})`,
        {
          retryable: true,
          details: { timeoutMs, url: rpcUrl, method },
          cause: err,
        }
      );
    } else {
      vxErr = classifyRpcError(err, 'VX_RPC_ERROR');
    }
    safeInvokeHook(hooks?.onRpcResponse, {
      method,
      url: rpcUrl,
      id,
      durationMs: Date.now() - startedAt,
      error: vxErr,
    });
    safeInvokeHook(hooks?.onError, vxErr);
    logger?.warn?.('rpc.error', {
      method,
      url: rpcUrl,
      id,
      code: vxErr.code,
      retryable: vxErr.retryable,
    });
    throw vxErr;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

/**
 * Execute a JSON-RPC 2.0 call over HTTP(S) using standard `fetch`.
 * Supports incremental IDs, timeouts, exponential-backoff retries, and fallback URLs.
 * Kept free of Node.js built-ins so browser ESM bundles stay clean.
 */
export async function jsonRpcCall<T = unknown>(
  rpcUrl: string,
  method: string,
  params: unknown[] = [],
  options: JsonRpcCallOptions = {}
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? 10_000;
  const retries = Math.max(0, options.retries ?? 0);
  const retryDelayMs = Math.max(0, options.retryDelayMs ?? 150);
  const urls = [rpcUrl, ...(options.fallbackUrls ?? [])].filter(Boolean);

  let lastError: unknown;
  for (let u = 0; u < urls.length; u++) {
    const url = urls[u];
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        return await singleRpcCall<T>(
          url,
          method,
          params,
          timeoutMs,
          options.signal,
          options.logger,
          options.hooks
        );
      } catch (err) {
        lastError = err;
        const vxErr = err instanceof VxError ? err : classifyRpcError(err);
        if (!vxErr.retryable) {
          throw vxErr;
        }
        if (attempt < retries) {
          await sleep(retryDelayMs * 2 ** attempt);
        }
      }
    }
  }

  throw lastError instanceof VxError
    ? lastError
    : classifyRpcError(lastError, 'VX_RPC_ERROR');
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
