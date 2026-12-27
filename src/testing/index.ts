/**
 * Deterministic public testing harness for applications and AI agents using VX3 SDK.
 * Provides an in-process mock JSON-RPC HTTP server and a keyless test signer.
 */
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { TransactionRequest, TransactionResponse } from 'ethers';
import type { VxSigner } from '../types/signer';

export interface MockRpcRequest {
  method: string;
  params: unknown[];
  id: number | string | null;
}

export interface MockRpcErrorDirective {
  httpStatus?: number;
  rpcError?: { code: number; message: string };
}

export type MockRpcHandler = (
  params: unknown[],
  req: MockRpcRequest
) => unknown | MockRpcErrorDirective | Promise<unknown | MockRpcErrorDirective>;

export interface MockRpcServerOptions {
  handlers?: Record<string, MockRpcHandler>;
}

export interface MockRpcServer {
  url: string;
  requests: MockRpcRequest[];
  close(): Promise<void>;
}

function isErrorDirective(value: unknown): value is MockRpcErrorDirective {
  return (
    typeof value === 'object' &&
    value !== null &&
    ('httpStatus' in value || 'rpcError' in value)
  );
}

const DEFAULT_HANDLERS: Record<string, MockRpcHandler> = {
  eth_chainId: () => '0x7a69', // 31337
  eth_blockNumber: () => '0x1',
  eth_getBalance: () => '0xde0b6b3a7640000', // 1 ETH
  eth_gasPrice: () => '0x3b9aca00', // 1 gwei
  eth_maxPriorityFeePerGas: () => '0x3b9aca00', // 1 gwei
  eth_getBlockByNumber: () => ({ baseFeePerGas: '0x3b9aca00' }),
  eth_call: () => '0x',
  eth_estimateGas: () => '0x5208', // 21000
  eth_getCode: () => '0x6080',
};

/**
 * Start a deterministic JSON-RPC 2.0 mock server on `127.0.0.1` (random port).
 */
export async function createMockRpcServer(
  options: MockRpcServerOptions = {}
): Promise<MockRpcServer> {
  const requests: MockRpcRequest[] = [];
  const handlers: Record<string, MockRpcHandler> = {
    ...DEFAULT_HANDLERS,
    ...(options.handlers ?? {}),
  };

  const server = http.createServer((req, res) => {
    const chunks: Uint8Array[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', async () => {
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
          id?: number | string | null;
          method: string;
          params?: unknown[];
        };
        const rpcReq: MockRpcRequest = {
          id: body.id ?? 1,
          method: body.method,
          params: Array.isArray(body.params) ? body.params : [],
        };
        requests.push(rpcReq);

        const handler = handlers[rpcReq.method];
        if (!handler) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              jsonrpc: '2.0',
              id: rpcReq.id,
              error: { code: -32601, message: `Method not found: ${rpcReq.method}` },
            })
          );
          return;
        }

        const result = await handler(rpcReq.params, rpcReq);
        if (isErrorDirective(result)) {
          if (result.httpStatus) {
            res.writeHead(result.httpStatus, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: `HTTP ${result.httpStatus}` }));
            return;
          }
          if (result.rpcError) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                jsonrpc: '2.0',
                id: rpcReq.id,
                error: result.rpcError,
              })
            );
            return;
          }
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ jsonrpc: '2.0', id: rpcReq.id, result }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            jsonrpc: '2.0',
            id: null,
            error: { code: -32700, message: (err as Error).message },
          })
        );
      }
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      ),
  };
}

export interface TestSignerOptions {
  address?: string;
  chainId?: number;
  gasEstimate?: bigint;
  contractCode?: string;
  onSend?: (tx: TransactionRequest) => Promise<TransactionResponse> | TransactionResponse;
}

export interface TestSigner extends VxSigner {
  address: string;
  sentTxs: TransactionRequest[];
}

/**
 * Create a keyless, deterministic {@link VxSigner} for unit and integration tests.
 */
export function createTestSigner(options: TestSignerOptions = {}): TestSigner {
  const address =
    options.address ?? '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';
  const chainId = BigInt(options.chainId ?? 31337);
  const gasEstimate = options.gasEstimate ?? 21000n;
  const contractCode = options.contractCode ?? '0x6080';
  const sentTxs: TransactionRequest[] = [];
  let txCounter = 1;

  return {
    address,
    sentTxs,
    getAddress: async () => address,
    provider: {
      getNetwork: async () => ({ chainId }),
      call: async () => '0x',
      estimateGas: async () => gasEstimate,
      getCode: async () => contractCode,
    },
    sendTransaction: async (tx: TransactionRequest) => {
      sentTxs.push(tx);
      if (options.onSend) {
        return options.onSend(tx);
      }
      const hash = '0x' + (txCounter++).toString(16).padStart(64, '0');
      return {
        hash,
        wait: async () => ({
          hash,
          blockNumber: 1,
          status: 1,
        }),
      } as unknown as TransactionResponse;
    },
  };
}
