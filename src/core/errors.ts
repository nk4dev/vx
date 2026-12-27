/**
 * Structured error codes and secret redaction utilities for VX3 SDK.
 * Kept free of Node.js built-ins so browser ESM bundles stay clean.
 */

export type VxErrorCode =
  | 'VX_CONFIG_INVALID'
  | 'VX_RPC_TIMEOUT'
  | 'VX_RPC_HTTP_ERROR'
  | 'VX_RPC_ERROR'
  | 'VX_POLICY_DENIED'
  | 'VX_SIMULATION_FAILED'
  | 'VX_INSUFFICIENT_FUNDS'
  | 'VX_NONCE_CONFLICT'
  | 'VX_CONTRACT_NOT_FOUND'
  | 'VX_INVALID_AMOUNT'
  | 'VX_TX_REVERTED'
  | 'VX_UNSUPPORTED_CHAIN'
  | 'VX_INVALID_ARGUMENT';

export interface VxErrorOptions {
  retryable?: boolean;
  details?: Record<string, unknown>;
  cause?: unknown;
  secrets?: string[];
}

/**
 * Redact sensitive values (explicit secret strings, private-key assignments,
 * and key-like 64-hex values near key/mnemonic labels) from text.
 */
export function redactSecrets(input: string, secrets: string[] = []): string {
  let out = String(input);

  for (const secret of secrets) {
    if (secret && secret.length >= 8) {
      out = out.split(secret).join('[REDACTED]');
    }
  }

  // Redact explicit PRIVATE_KEY=... or privateKey: ... assignments
  out = out.replace(
    /((?:private[_-]?key|mnemonic)\s*[:=]\s*['"]?)(0x[0-9a-fA-F]{64}|[a-fA-F0-9]{64})/gi,
    '$1[REDACTED]'
  );
  // Redact bare env-style PRIVATE_KEY=<value>
  out = out.replace(/(PRIVATE_KEY\s*=\s*)([^\s'"]+)/g, '$1[REDACTED]');

  return out;
}

/**
 * Base structured error thrown by VX3 SDK modules.
 */
export class VxError extends Error {
  readonly code: VxErrorCode;
  readonly retryable: boolean;
  readonly details?: Record<string, unknown>;
  readonly cause?: unknown;

  constructor(
    code: VxErrorCode,
    message: string,
    opts: VxErrorOptions = {}
  ) {
    super(redactSecrets(message, opts.secrets));
    this.name = 'VxError';
    this.code = code;
    this.retryable = opts.retryable ?? false;
    this.details = opts.details;
    this.cause = opts.cause;
  }
}

/**
 * Classify an arbitrary RPC / ethers error into a deterministic {@link VxError}.
 */
export function classifyRpcError(
  err: unknown,
  fallbackCode: VxErrorCode = 'VX_RPC_ERROR',
  secrets: string[] = []
): VxError {
  if (err instanceof VxError) return err;

  const rawMsg =
    err instanceof Error ? err.message : typeof err === 'string' ? err : String(err);
  const msg = redactSecrets(rawMsg, secrets);
  const lower = msg.toLowerCase();

  if (
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('aborted') ||
    (err instanceof Error && err.name === 'AbortError')
  ) {
    return new VxError('VX_RPC_TIMEOUT', msg, {
      retryable: true,
      cause: err,
    });
  }

  if (
    lower.includes('insufficient funds') ||
    lower.includes('insufficient balance')
  ) {
    return new VxError('VX_INSUFFICIENT_FUNDS', msg, {
      retryable: false,
      cause: err,
    });
  }

  if (
    lower.includes('nonce too low') ||
    lower.includes('nonce has already been used') ||
    lower.includes('replacement transaction underpriced') ||
    lower.includes('already known')
  ) {
    return new VxError('VX_NONCE_CONFLICT', msg, {
      retryable: true,
      cause: err,
    });
  }

  if (
    lower.includes('execution reverted') ||
    lower.includes('transaction reverted') ||
    lower.includes('call exception')
  ) {
    return new VxError('VX_TX_REVERTED', msg, {
      retryable: false,
      cause: err,
    });
  }

  if (lower.includes('unsupported chain') || lower.includes('chain mismatch')) {
    return new VxError('VX_UNSUPPORTED_CHAIN', msg, {
      retryable: false,
      cause: err,
    });
  }

  return new VxError(fallbackCode, msg, {
    retryable:
      lower.includes('network error') ||
      lower.includes('fetch failed') ||
      lower.includes('econnreset') ||
      lower.includes('econnrefused') ||
      lower.includes('socket hang up'),
    cause: err,
  });
}
