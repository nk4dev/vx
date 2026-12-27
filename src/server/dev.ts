// vx3 api — local helper API server.
//
// This does NOT run an EVM. It exposes a small HTTP API (/api/block, /api/pay,
// /api/accounts, SSE /events) that proxies to the RPC configured in vx.config.json,
// plus a set of deterministic dev accounts for convenience.
import { createServer } from 'http';
import type { AddressInfo } from 'net';
import { getBlockNumber } from '../core/data';
import { getRpcUrl } from '../core/contract';
import { loadVxConfig } from '../core/config';
import { sendPayment } from '../payment/index';
import type { VxHooks, VxLogger } from '../core/logger';
import type { TxPolicy } from '../types/signer';
import { SseHub, startRpcPolling } from './sse';
import localWebViewBuilder from './webview';

const IDEMPOTENCY_TTL_MS = 10 * 60 * 1000;

// Hardhat-compatible dev accounts derived from
// "test test test test test test test test test test test junk" (m/44'/60'/0'/0/0..9)
const DEV_MNEMONIC =
  'test test test test test test test test test test test junk';
const DEV_BALANCE_ETH = '10000.0';
const DEV_ACCOUNTS: { address: string; privateKey: string }[] = [
  {
    address: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
    privateKey:
      '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
  },
  {
    address: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
    privateKey:
      '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d',
  },
  {
    address: '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC',
    privateKey:
      '0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a',
  },
  {
    address: '0x90F79bf6EB2c4f870365E785982E1f101E93b906',
    privateKey:
      '0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6',
  },
  {
    address: '0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65',
    privateKey:
      '0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a',
  },
  {
    address: '0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc',
    privateKey:
      '0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba',
  },
  {
    address: '0x976EA74026E726554dB657fA54763abd0C3a0aa9',
    privateKey:
      '0x92db14e403b83dfe3df233f83dfa3a0d7096f21ca9b0d6d6b8d88b2b4ec1564e',
  },
  {
    address: '0x14dC79964da2C08b23698B3D3cc7Ca32193d9955',
    privateKey:
      '0x4bbbf85ce3377467afe5d46f804f221813b2bb87f24d81f60f1fcdbf7cbf4356',
  },
  {
    address: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
    privateKey:
      '0xdbda1821b80551c9d65939329250298aa3472ba22feea921c0cf5d620ea67b97',
  },
  {
    address: '0xa0Ee7A142d267C1f36714E4a8F75612F20a79720',
    privateKey:
      '0x2a871d0798f97d79848a013d4936a73bf4cc922c825d33c1cf7073dff6d409c6',
  },
];

function generateDevAccounts(): { address: string; privateKey: string }[] {
  return DEV_ACCOUNTS;
}

// Helper functions to parse command-line arguments
function getArgValue(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  if (index !== -1 && index + 1 < args.length) {
    return args[index + 1];
  }
  return undefined;
}

function hasFlag(args: string[], flag: string): boolean {
  return args.includes(flag);
}

/** Every value given for a repeatable flag (comma-separated values allowed). */
function getArgValues(args: string[], flag: string): string[] {
  const values: string[] = [];
  args.forEach((arg, i) => {
    if (arg === flag && args[i + 1]) values.push(...args[i + 1].split(','));
  });
  return values.map((v) => v.trim()).filter(Boolean);
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/**
 * Whether a request `Origin` may call state-changing endpoints: no Origin
 * (non-browser client), this server itself (any loopback alias when bound to
 * loopback), or an origin explicitly allowed with `--allow-origin`.
 */
export function isAllowedOrigin(
  origin: string | undefined,
  host: string,
  port: number,
  allowOrigins: string[] = []
): boolean {
  if (!origin) return true;
  if (allowOrigins.includes(origin)) return true;
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  const originPort = Number(url.port || (url.protocol === 'https:' ? 443 : 80));
  if (originPort !== port) return false;
  if (url.hostname === host) return true;
  return LOOPBACK_HOSTS.has(url.hostname) && LOOPBACK_HOSTS.has(host);
}

interface ServerOptions {
  host: string;
  port: number | string;
  chains?: [
    {
      name: string;
      chainId: number;
      rpcUrl: string;
    },
  ];
  env?: string;
  debug?: boolean;
  /** Extra origins allowed to POST /api/pay (e.g. a frontend dev server). */
  allowOrigins?: string[];
  /** Suppress the startup banner (useful for tests / embedding). */
  quiet?: boolean;
  /** Explicitly print deterministic dev private keys and mnemonic on startup. */
  showKeys?: boolean;
  /** Optional server-side transaction policy applied to POST /api/pay. */
  policy?: TxPolicy;
  /** Optional structured logger forwarded to payment operations. */
  logger?: VxLogger;
  /** Optional lifecycle hooks forwarded to payment operations. */
  hooks?: VxHooks;
}

export default function localServer(options?: Partial<ServerOptions>) {
  // Parse command line arguments
  const args = process.argv.slice(2);

  // Extract options from command line arguments or use provided options.
  // Note: `port` may legitimately be 0 (ask the OS for a free port), so fall
  // through on undefined rather than on falsiness.
  const argHost = getArgValue(args, '--host');
  const argPort = getArgValue(args, '--port');
  const host = argHost ?? options?.host ?? '127.0.0.1';
  const port = argPort ?? options?.port ?? '8545';

  // Parse chains if provided
  const chainsArg = getArgValue(args, '--chains');
  let chains = options?.chains;
  if (chainsArg) {
    try {
      chains = JSON.parse(chainsArg);
    } catch (e) {
      console.error(`--chains: invalid JSON (${(e as Error).message}); ignored`);
    }
  }

  // Parse other flags
  const env = getArgValue(args, '--env') || options?.env || 'development';
  const debug = hasFlag(args, '--debug') || options?.debug || false;
  const quiet = options?.quiet ?? false;
  const showKeys = hasFlag(args, '--show-keys') || options?.showKeys || false;
  const policy = options?.policy;
  const logger = options?.logger;
  const hooks = options?.hooks;
  const allowOrigins = [
    ...(options?.allowOrigins ?? []),
    ...getArgValues(args, '--allow-origin'),
  ];
  const idempotencyCache = new Map<
    string,
    { status: number; payload: Record<string, unknown>; expiresAt: number }
  >();

  // Resolve RPC and block-number lazily to avoid requiring vx.config.json at import time
  let rpc: string | undefined;
  try {
    rpc = getRpcUrl();
  } catch {
    // vx.config.json missing — endpoints that need RPC handle it per-request
  }

  // Ensure PORT is a valid number, default to 8545 if not
  const portNumber = isNaN(Number(port)) ? 8545 : Number(port);

  // Generate dev accounts once at startup
  const devAccounts = generateDevAccounts();

  // Realtime block pushes over SSE (see src/server/sse.ts).
  const sseHub = new SseHub();
  let stopPolling: (() => void) | undefined;
  const resolveRpc = () => {
    if (rpc) return rpc;
    try {
      return getRpcUrl();
    } catch {
      return undefined;
    }
  };

  const server = createServer((req, res) => {
    // Handle /api endpoint
    if (req.url === '/api' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          message: 'Welcome to the VX SDK API',
          status: 'success',
        })
      );
    } else if (req.url === '/api/') {
      // Handle /api/ endpoint
      res.writeHead(301, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({ message: 'Redirecting to /api', status: 'redirect' })
      );
    } else if (req.url === '/api/block') {
      // Handle /api/block endpoint - fetch latest block number dynamically
      (async () => {
        try {
          const rpcUrl = rpc || getRpcUrl();
          if (!rpcUrl) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                error:
                  'rpcUrl not configured. Provide rpcUrl in body or create vx.config.json',
              })
            );
            return;
          }
          const blockNumber = await getBlockNumber(rpcUrl);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ blockNumber }));
        } catch (err) {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: (err as Error).message }));
        }
      })();
    } else if (req.url === '/events') {
      // SSE endpoint for realtime events
      sseHub.add(res);
      if (!stopPolling) {
        stopPolling = startRpcPolling(sseHub, resolveRpc, { intervalMs: 2000 });
      }
    } else if (req.url === '/debug') {
      // Handle /debug endpoint
      if (debug) {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        // read vx.config.json entries (if present) and pass to page
        let rpcList: unknown[] = [];
        try {
          rpcList = loadVxConfig({ optional: true });
        } catch (err) {
          /* malformed config — serve the page without an RPC list */
          console.error(`vx.config.json: ${(err as Error).message}`);
        }
        // Serve debug page with SSE for realtime updates and chain selector
        res.end(
          localWebViewBuilder({
            blognum: 0,
            host,
            port: portNumber,
            rpcList,
            rpcUrl: rpc,
          })
        );
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Debug mode is off. No debug information available.\n');
      }
    } else if (req.url === '/api/accounts' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      });
      res.end(
        JSON.stringify(
          devAccounts.map((a) => ({
            address: a.address,
            balance: DEV_BALANCE_ETH,
          }))
        )
      );
    } else if (req.url === '/api/pay' && req.method === 'POST') {
      // Reject cross-origin requests to this state-changing endpoint: a page on
      // another origin (or a DNS-rebound attacker host) could otherwise POST
      // here and move funds without ever needing to read the response.
      const origin = req.headers.origin;
      const listenPort =
        (server.address() as AddressInfo | null)?.port ?? portNumber;
      if (!isAllowedOrigin(origin, host, listenPort, allowOrigins)) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            error: `cross-origin requests are not allowed (origin ${origin}). Start "vx3 api" with --allow-origin ${origin} to permit it.`,
          })
        );
        return;
      }

      // accept JSON body: { to, amountEth, rpcUrl? }
      // NOTE: a private key is never accepted from the request body — only the
      // server-side PRIVATE_KEY env var or a generated dev account may sign.
      const chunks: Uint8Array[] = [];
      req.on('data', (chunk) => chunks.push(chunk));
      req.on('end', async () => {
        try {
          const body = Buffer.concat(chunks).toString('utf8');
          const data = body ? JSON.parse(body) : {};
          const to = data.to;
          const amountEth = data.amountEth || data.amount;
          const rpcUrl = data.rpcUrl || rpc;
          const privateKey = process.env.PRIVATE_KEY || devAccounts[0].privateKey;

          if (!to || !amountEth) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'to and amountEth are required' }));
            return;
          }
          if (!rpcUrl) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                error:
                  'rpcUrl not configured. Provide rpcUrl in body or create vx.config.json',
              })
            );
            return;
          }

          const rawHeaderKey = req.headers['idempotency-key'];
          const headerKey = Array.isArray(rawHeaderKey)
            ? rawHeaderKey[0]
            : rawHeaderKey;
          const idempotencyKey =
            (typeof headerKey === 'string' && headerKey.trim()) ||
            (typeof data.idempotencyKey === 'string' && data.idempotencyKey.trim()) ||
            undefined;

          if (idempotencyKey) {
            const cached = idempotencyCache.get(idempotencyKey);
            if (cached && cached.expiresAt > Date.now()) {
              res.writeHead(cached.status, {
                'Content-Type': 'application/json',
                'X-Idempotent-Replay': 'true',
              });
              res.end(JSON.stringify(cached.payload));
              return;
            }
            if (cached) idempotencyCache.delete(idempotencyKey);
          }

          const result = await sendPayment({
            rpcUrl,
            privateKey,
            to,
            amountEth: String(amountEth),
            policy,
            logger,
            hooks,
          });
          const payload = { txHash: result.txHash, receipt: result.receipt };
          if (idempotencyKey) {
            idempotencyCache.set(idempotencyKey, {
              status: 200,
              payload,
              expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
            });
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(payload));
        } catch (err) {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: (err as Error).message }));
        }
      });
    } else {
      // Default response for all other requests
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('not found api endpoint....\n');
    }
  });

  server.listen(portNumber, host, () => {
    if (quiet) return;
    console.log('\nvx3 api  —  local helper API server');
    console.log('==================================');
    console.log('\nThis server does not run an EVM. It uses the RPC configured in');
    console.log('vx.config.json for /api/block and /api/pay (gas: see "vx3 dash").');
    console.log('\nDeterministic dev accounts (Hardhat "test junk" mnemonic)');
    console.log('========================================================');
    console.log('These are only funded when your configured RPC is itself a');
    console.log('fresh Hardhat/Anvil node — this process does not fund them.');
    devAccounts.forEach((a, i) => {
      console.log(`(${i}) ${a.address}`);
    });
    if (showKeys) {
      console.log('\nPrivate Keys');
      console.log('============');
      devAccounts.forEach((a, i) => {
        console.log(`(${i}) ${a.privateKey}`);
      });
      console.log('\nMnemonic');
      console.log('========');
      console.log(DEV_MNEMONIC);
    } else {
      console.log('\nPrivate keys and mnemonic are hidden by default (pass --show-keys to display).');
    }
    console.log('\nListening on');
    console.log('============');
    console.log(`http://${host}:${portNumber}`);
    if (rpc) console.log(`RPC (proxy target): ${rpc}`);
    else console.log('RPC: not configured — run "vx3 rpc init"');
    if (allowOrigins.length) {
      console.log(`Allowed origins for /api/pay: ${allowOrigins.join(', ')}`);
    }
    if (debug) {
      console.log(`Debug: http://${host}:${portNumber}/debug`);
      if (chains) console.log('Chains:', JSON.stringify(chains));
      console.log('Env:', env);
    }
    console.log('\nAccounts endpoint: GET /api/accounts');
    console.log('WARNING: Do not use these dev keys on a public network!\n');
  });
  server.on('error', (err) => {
    // Set the exit code rather than hard-exiting: this keeps `localServer()`
    // safe to call from an embedding process.
    console.error(`Server error: ${err.message}`);
    process.exitCode = 1;
  });
  server.on('close', () => stopPolling?.());

  return server;
}
