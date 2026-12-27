/**
 * Structured logging and lifecycle hook interfaces for VX3 SDK.
 * Kept free of Node.js built-ins so browser ESM bundles stay clean.
 */
import type { VxError } from './errors';

export type VxLogLevel = 'debug' | 'info' | 'warn' | 'error' | 'silent';

export interface VxLogger {
  debug?(message: string, meta?: Record<string, unknown>): void;
  info?(message: string, meta?: Record<string, unknown>): void;
  warn?(message: string, meta?: Record<string, unknown>): void;
  error?(message: string, meta?: Record<string, unknown>): void;
}

export interface VxHooks {
  onRpcRequest?(ctx: { method: string; url: string; id: number }): void;
  onRpcResponse?(ctx: {
    method: string;
    url: string;
    id: number;
    durationMs: number;
    error?: VxError;
  }): void;
  onBeforeTx?(ctx: {
    kind: 'payment' | 'mint' | 'deploy';
    to?: string;
    valueWei: bigint;
    chainId: number | null;
    dryRun: boolean;
  }): void;
  onTxSubmitted?(ctx: {
    kind: 'payment' | 'mint' | 'deploy';
    txHash: string;
    chainId: number | null;
  }): void;
  onTxConfirmed?(ctx: {
    kind: 'payment' | 'mint' | 'deploy';
    txHash: string;
    blockNumber: number | null;
    confirmations: number;
  }): void;
  onError?(err: VxError): void;
}

const LEVEL_RANK: Record<VxLogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

/** Silent default logger used when callers do not supply one. */
export const NOOP_LOGGER: Required<VxLogger> = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

/**
 * Create a level-filtered console logger implementing {@link VxLogger}.
 */
export function createConsoleLogger(
  level: VxLogLevel = 'info'
): Required<VxLogger> {
  const threshold = LEVEL_RANK[level] ?? LEVEL_RANK.info;
  const emit = (
    target: 'debug' | 'info' | 'warn' | 'error',
    message: string,
    meta?: Record<string, unknown>
  ) => {
    if (LEVEL_RANK[target] < threshold) return;
    if (meta && Object.keys(meta).length > 0) {
      console[target](message, meta);
    } else {
      console[target](message);
    }
  };
  return {
    debug: (m, meta) => emit('debug', m, meta),
    info: (m, meta) => emit('info', m, meta),
    warn: (m, meta) => emit('warn', m, meta),
    error: (m, meta) => emit('error', m, meta),
  };
}

/**
 * Invoke an optional lifecycle hook without letting hook exceptions disrupt
 * the underlying RPC or transaction flow.
 */
export function safeInvokeHook<T>(
  hook: ((payload: T) => void) | undefined,
  payload: T
): void {
  if (!hook) return;
  try {
    hook(payload);
  } catch {
    /* intentionally swallow hook errors to keep SDK operations deterministic */
  }
}
