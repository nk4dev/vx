// Single source of truth for reading & validating vx.config.json.
//
// Everything in this module is library-safe: on a missing or malformed config
// it throws a `VxConfigError` — it never calls process.exit() and never logs.
// The CLI layer (src/command/*, src/core/rpc/command.ts) is responsible for
// turning those errors into a message + exit code.

import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { VxError } from './errors';

export type RpcProtocol = 'http' | 'https' | 'ws' | 'wss';

export interface RpcConfig {
  // Standard RPC endpoint (http/https/ws/wss)
  host?: string;
  port?: number;
  protocol?: RpcProtocol;

  // Discriminator — defaults to 'rpc' when omitted
  type?: 'rpc' | 'ipfs';

  // IPFS entry: either a gateway URL or an api object
  gateway?: string;
  api?: {
    host: string;
    port: number;
    protocol: 'http' | 'https';
  };
}

export type RpcConfigArray = RpcConfig[];

export interface CompilerConfig {
  entry?: string;
  entries?: string[];
  exclude?: string[];
  outDir?: string;
  basePath?: string;
  optimizer?: { enabled: boolean; runs?: number };
  evmVersion?: string;
  viaIR?: boolean;
  remappings?: Record<string, string>;
  autoRemappings?: boolean;
  includePaths?: string[];
  metadata?: boolean;
  solcVersion?: string;
  solcCacheDir?: string;
  autoDownloadSolc?: boolean;
  cache?: boolean;
  cacheDir?: string;
  gasEstimates?: boolean;
  storageLayout?: boolean;
  emitStandardJson?: boolean;
  emitTypes?: boolean | string;
  sizeWarning?: boolean;
}

export interface NetworkConfig {
  url: string;
  chainId?: number;
}

export type NetworksConfig = Record<string, NetworkConfig>;

export interface DeployConfig {
  outDir?: string;
  confirmations?: number;
  save?: boolean;
}

/** Thrown for any missing / malformed / invalid vx.config.json. */
export class VxConfigError extends VxError {
  constructor(message: string) {
    super('VX_CONFIG_INVALID', message, { retryable: false });
    this.name = 'VxConfigError';
  }
}

const CONFIG_FILENAME = 'vx.config.json';
const CONFIG_FILENAMES = ['vx.config.js', 'vx.config.json'];

const nodeRequire =
  typeof require === 'function'
    ? require
    : createRequire(path.join(process.cwd(), 'package.json'));

export interface LoadOptions {
  /** Explicit path to a config file; overrides the default search order. */
  path?: string;
  /** Return `[]` instead of throwing when no config file is found. */
  optional?: boolean;
}

function candidatePaths(explicitPath?: string): string[] {
  if (explicitPath) return [path.resolve(explicitPath)];
  // Resolved relative to the current working directory only — predictable, and
  // matches how every other CLI tool locates its config.
  return CONFIG_FILENAMES.map((name) => path.join(process.cwd(), name));
}

function loadJsConfig(filePath: string): unknown {
  const resolved = path.resolve(filePath);
  try {
    if (nodeRequire.cache && resolved in nodeRequire.cache) {
      delete nodeRequire.cache[resolved];
    }
    let exported = nodeRequire(resolved) as unknown;
    if (exported && typeof exported === 'object' && 'default' in exported) {
      exported = (exported as { default: unknown }).default;
    }
    if (typeof exported === 'function') {
      exported = (exported as () => unknown)();
    }
    if (
      exported &&
      typeof exported === 'object' &&
      !Array.isArray(exported) &&
      'endpoints' in exported &&
      Array.isArray((exported as { endpoints?: unknown }).endpoints)
    ) {
      return (exported as { endpoints: unknown[] }).endpoints;
    }
    return exported;
  } catch (err) {
    throw new VxConfigError(
      `${filePath}: failed to load JS config — ${(err as Error).message}`
    );
  }
}

/**
 * Load and validate `vx.config.js` or `vx.config.json`, always returning a normalized array.
 *
 * @throws {VxConfigError} when the file is missing (unless `optional`),
 *   is not valid JSON/JS, or fails schema validation.
 */
export function loadVxConfig(options: LoadOptions = {}): RpcConfigArray {
  let source: string | undefined;
  for (const candidate of candidatePaths(options.path)) {
    if (fs.existsSync(candidate)) {
      source = candidate;
      break;
    }
  }

  if (source === undefined) {
    if (options.optional) return [];
    throw new VxConfigError(
      `vx.config.js / ${CONFIG_FILENAME} not found. Run "vx3 rpc init" to create one.`
    );
  }

  let parsed: unknown;
  if (source.endsWith('.js') || source.endsWith('.cjs')) {
    parsed = loadJsConfig(source);
  } else {
    let raw: string;
    try {
      raw = fs.readFileSync(source, 'utf-8');
    } catch (err) {
      throw new VxConfigError(
        `${source}: failed to read config — ${(err as Error).message}`
      );
    }
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      throw new VxConfigError(
        `${source}: invalid JSON — ${(err as Error).message}`
      );
    }
    if (
      parsed &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      'endpoints' in parsed &&
      Array.isArray((parsed as { endpoints?: unknown }).endpoints)
    ) {
      parsed = (parsed as { endpoints: unknown[] }).endpoints;
    }
  }

  const arr: RpcConfigArray = Array.isArray(parsed)
    ? (parsed as RpcConfigArray)
    : [parsed as RpcConfig];
  validateRpcConfigArray(arr, source);
  return arr;
}

function loadRawConfigObject(
  options: LoadOptions = {}
): Record<string, unknown> | null {
  let source: string | undefined;
  for (const candidate of candidatePaths(options.path)) {
    if (fs.existsSync(candidate)) {
      source = candidate;
      break;
    }
  }
  if (source === undefined) {
    if (options.optional) return null;
    throw new VxConfigError(
      `vx.config.js / ${CONFIG_FILENAME} not found. Run "vx3 rpc init" to create one.`
    );
  }

  let rawObj: unknown;
  if (source.endsWith('.js') || source.endsWith('.cjs')) {
    const resolved = path.resolve(source);
    try {
      if (nodeRequire.cache && resolved in nodeRequire.cache) {
        delete nodeRequire.cache[resolved];
      }
      let exported = nodeRequire(resolved) as unknown;
      if (exported && typeof exported === 'object' && 'default' in exported) {
        exported = (exported as { default: unknown }).default;
      }
      if (typeof exported === 'function') {
        exported = (exported as () => unknown)();
      }
      rawObj = exported;
    } catch (err) {
      throw new VxConfigError(
        `${source}: failed to load JS config — ${(err as Error).message}`
      );
    }
  } else {
    try {
      rawObj = JSON.parse(fs.readFileSync(source, 'utf-8'));
    } catch (err) {
      throw new VxConfigError(
        `${source}: invalid JSON — ${(err as Error).message}`
      );
    }
  }

  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) {
    return null;
  }
  return rawObj as Record<string, unknown>;
}

/**
 * Load the optional `compiler` (or `compile`) section from `vx.config.js` / `vx.config.json`.
 * Returns `null` when no config file or no compiler section is present.
 */
export function loadCompilerConfig(
  options: LoadOptions = {}
): CompilerConfig | null {
  const rec = loadRawConfigObject(options);
  if (!rec) return null;
  const section = rec.compiler ?? rec.compile;
  if (!section || typeof section !== 'object' || Array.isArray(section)) {
    return null;
  }
  return section as CompilerConfig;
}

/**
 * Load the optional `networks` section from `vx.config.js` / `vx.config.json`.
 * Returns `null` when no config file or no networks section is present.
 */
export function loadNetworksConfig(
  options: LoadOptions = {}
): NetworksConfig | null {
  const rec = loadRawConfigObject(options);
  if (!rec) return null;
  const section = rec.networks;
  if (!section || typeof section !== 'object' || Array.isArray(section)) {
    return null;
  }
  return section as NetworksConfig;
}

/**
 * Resolve a named network's RPC URL from `vx.config.js` / `vx.config.json`.
 * @throws {VxConfigError} when the network or its `url` is missing.
 */
export function getNetworkRpcUrl(
  networkName: string,
  options: LoadOptions = {}
): string {
  const networks = loadNetworksConfig(options);
  if (!networks || !networks[networkName]) {
    throw new VxConfigError(
      `Network "${networkName}" is not defined in vx.config.js / ${CONFIG_FILENAME}.`
    );
  }
  const url = networks[networkName].url;
  if (!url || typeof url !== 'string') {
    throw new VxConfigError(
      `Network "${networkName}" is missing a valid "url" field in vx.config.js / ${CONFIG_FILENAME}.`
    );
  }
  return url;
}

/**
 * Load the optional `deploy` section from `vx.config.js` / `vx.config.json`.
 * Returns `null` when no config file or no deploy section is present.
 */
export function loadDeployConfig(
  options: LoadOptions = {}
): DeployConfig | null {
  const rec = loadRawConfigObject(options);
  if (!rec) return null;
  const section = rec.deploy;
  if (!section || typeof section !== 'object' || Array.isArray(section)) {
    return null;
  }
  return section as DeployConfig;
}

/**
 * Validate a parsed config array.
 * @throws {VxConfigError} on the first problem found.
 */
export function validateRpcConfigArray(
  configs: unknown,
  source = CONFIG_FILENAME
): asserts configs is RpcConfigArray {
  if (!Array.isArray(configs)) {
    throw new VxConfigError(`${source}: expected an array of endpoints`);
  }
  configs.forEach((cfg, i) => {
    if (!cfg || typeof cfg !== 'object') {
      throw new VxConfigError(`${source}: entry ${i} is not an object`);
    }
    if (cfg.type === 'ipfs') {
      if (!cfg.gateway && !cfg.api) {
        throw new VxConfigError(
          `${source}: IPFS entry ${i} needs "gateway" (URL) or an "api" object`
        );
      }
      if (cfg.api && (!cfg.api.host || !cfg.api.port || !cfg.api.protocol)) {
        throw new VxConfigError(
          `${source}: IPFS entry ${i} "api" is missing host/port/protocol`
        );
      }
    } else if (!cfg.host || !cfg.port || !cfg.protocol) {
      throw new VxConfigError(
        `${source}: RPC entry ${i} is missing required fields (host, port, protocol)`
      );
    }
  });
}

/** Build an RPC URL string from a config entry. */
export function toRpcUrl(cfg: RpcConfig): string {
  return `${cfg.protocol}://${cfg.host}:${cfg.port}`;
}

/** Return only the standard RPC endpoints (skips IPFS entries). */
export function getRpcEndpoints(configs?: RpcConfigArray): RpcConfig[] {
  const arr = configs ?? loadVxConfig();
  return arr.filter(
    (c) => c.type !== 'ipfs' && !!c.host && !!c.port && !!c.protocol
  );
}

/**
 * Resolve the first usable RPC URL from config.
 * @throws {VxConfigError} when no RPC endpoint is configured.
 */
export function getFirstRpcUrl(options?: LoadOptions): string {
  const endpoints = getRpcEndpoints(loadVxConfig(options));
  if (endpoints.length === 0) {
    throw new VxConfigError(
      `No RPC endpoint configured in ${CONFIG_FILENAME}. Run "vx3 rpc init".`
    );
  }
  return toRpcUrl(endpoints[0]);
}

/** Return the IPFS entries from config (empty when none / no config). */
export function getIpfsEntries(configs?: RpcConfigArray): RpcConfig[] {
  const arr = configs ?? loadVxConfig({ optional: true });
  return arr.filter(
    (e) =>
      !!e &&
      (e.type === 'ipfs' || !!e.gateway || (!!e.api && (!!e.api.host || !!e.api.port)))
  );
}

/** Default config written by `vx3 rpc init`. */
export const DEFAULT_VX_CONFIG: RpcConfigArray = [
  { host: 'localhost', port: 8545, protocol: 'http', type: 'rpc' },
  { host: 'rpc.example.com', port: 443, protocol: 'https', type: 'rpc' },
  { type: 'ipfs', gateway: 'https://ipfs.io' },
];

/**
 * Write a config file (defaults to `./vx.config.json`).
 * @throws {VxConfigError} on invalid input; propagates IO errors. Never exits.
 */
export function writeVxConfig(
  configs: RpcConfigArray = DEFAULT_VX_CONFIG,
  filePath: string = path.join(process.cwd(), CONFIG_FILENAME)
): string {
  validateRpcConfigArray(configs, filePath);
  fs.writeFileSync(filePath, `${JSON.stringify(configs, null, 2)}\n`, 'utf-8');
  return filePath;
}
