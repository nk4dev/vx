'use strict';

const {
  VxError,
  classifyRpcError,
  redactSecrets,
} = require('../../dist/core/errors');
const { VxConfigError } = require('../../dist/core/config');
const {
  validateTxPolicy,
  simulateTransaction,
} = require('../../dist/core/policy');
const { jsonRpcCall } = require('../../dist/core/rpc/client');

const ORIGINAL_FETCH = global.fetch;

afterEach(() => {
  global.fetch = ORIGINAL_FETCH;
});

describe('VxError / VxConfigError / redactSecrets', () => {
  it('VxConfigError extends VxError with VX_CONFIG_INVALID code', () => {
    const err = new VxConfigError('bad config');
    expect(err).toBeInstanceOf(VxConfigError);
    expect(err).toBeInstanceOf(VxError);
    expect(err.code).toBe('VX_CONFIG_INVALID');
    expect(err.retryable).toBe(false);
  });

  it('redacts explicit secrets and privateKey assignments', () => {
    const key = '0x' + 'a'.repeat(64);
    expect(redactSecrets(`failed with ${key}`, [key])).toBe(
      'failed with [REDACTED]'
    );
    expect(redactSecrets(`privateKey: ${key}`)).toBe('privateKey: [REDACTED]');
    expect(redactSecrets(`PRIVATE_KEY=secret123456`)).toBe(
      'PRIVATE_KEY=[REDACTED]'
    );
  });

  it('redacts secrets in VxError constructor and preserves metadata', () => {
    const secret = '0x' + 'f'.repeat(64);
    const cause = new Error('root cause');
    const err = new VxError('VX_RPC_ERROR', `boom ${secret}`, {
      details: { method: 'eth_call' },
      cause,
      secrets: [secret],
    });
    expect(err.message).toBe('boom [REDACTED]');
    expect(err.retryable).toBe(false);
    expect(err.details).toEqual({ method: 'eth_call' });
    expect(err.cause).toBe(cause);
  });

  it('passes through an existing VxError instance in classifyRpcError', () => {
    const original = new VxError('VX_POLICY_DENIED', 'blocked');
    expect(classifyRpcError(original)).toBe(original);
  });

  it.each([
    [new Error('insufficient funds for gas * price + value'), 'VX_INSUFFICIENT_FUNDS', false],
    [new Error('nonce too low'), 'VX_NONCE_CONFLICT', true],
    [new Error('replacement transaction underpriced'), 'VX_NONCE_CONFLICT', true],
    [new Error('already known'), 'VX_NONCE_CONFLICT', true],
    [new Error('execution reverted: Unauthorized'), 'VX_TX_REVERTED', false],
    [new Error('call exception'), 'VX_TX_REVERTED', false],
    [new Error('unsupported chain id 999'), 'VX_UNSUPPORTED_CHAIN', false],
    [new Error('Request timed out'), 'VX_RPC_TIMEOUT', true],
    [new Error('fetch failed: ECONNRESET'), 'VX_RPC_ERROR', true],
    ['plain string failure', 'VX_RPC_ERROR', false],
  ])('classifies %p into %s (retryable=%p)', (input, code, retryable) => {
    const out = classifyRpcError(input);
    expect(out).toBeInstanceOf(VxError);
    expect(out.code).toBe(code);
    expect(out.retryable).toBe(retryable);
  });

  it('redacts secrets passed to classifyRpcError', () => {
    const secret = '0x' + 'b'.repeat(64);
    const out = classifyRpcError(new Error(`failed with ${secret}`), 'VX_RPC_ERROR', [secret]);
    expect(out.message).toBe('failed with [REDACTED]');
  });
});

describe('validateTxPolicy()', () => {
  it('allows undefined policy and empty allowlists', () => {
    expect(() => validateTxPolicy({ to: '0x1111', valueWei: 1n })).not.toThrow();
    expect(() =>
      validateTxPolicy(
        { to: '0x1111', valueWei: 1n, chainId: 1 },
        { allowedRecipients: [], allowedChainIds: [] }
      )
    ).not.toThrow();
  });

  it('allows boundary value equal to maxAmountWei and rejects +1 wei', () => {
    expect(() =>
      validateTxPolicy({ to: '0x1111', valueWei: 1000n }, { maxAmountWei: 1000n })
    ).not.toThrow();
    expect(() =>
      validateTxPolicy({ to: '0x1111', valueWei: 1001n }, { maxAmountWei: 1000n })
    ).toThrow(VxError);
  });

  it('rejects missing chainId when allowedChainIds is set', () => {
    for (const chainId of [null, undefined]) {
      try {
        validateTxPolicy({ to: '0x1111', chainId }, { allowedChainIds: [31337] });
        throw new Error('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(VxError);
        expect(err.code).toBe('VX_POLICY_DENIED');
      }
    }
  });

  it('rejects missing recipient when allowedRecipients is set', () => {
    try {
      validateTxPolicy({ valueWei: 1n }, { allowedRecipients: ['0x1111'] });
      throw new Error('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(VxError);
      expect(err.code).toBe('VX_POLICY_DENIED');
    }
  });
  it('allows matching recipient, amount, and chainId', () => {
    expect(() =>
      validateTxPolicy(
        {
          to: '0xABCDEF',
          valueWei: 100n,
          chainId: 31337,
        },
        {
          allowedRecipients: ['0xabcdef'],
          maxAmountWei: 1000n,
          allowedChainIds: [31337],
        }
      )
    ).not.toThrow();
  });

  it('rejects disallowed recipient with VX_POLICY_DENIED', () => {
    try {
      validateTxPolicy(
        { to: '0x9999', valueWei: 10n },
        { allowedRecipients: ['0x1111'] }
      );
      throw new Error('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(VxError);
      expect(err.code).toBe('VX_POLICY_DENIED');
    }
  });

  it('rejects amount exceeding maxAmountWei', () => {
    try {
      validateTxPolicy(
        { to: '0x1111', valueWei: 2000n },
        { maxAmountWei: 1000n }
      );
      throw new Error('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(VxError);
      expect(err.code).toBe('VX_POLICY_DENIED');
    }
  });

  it('rejects disallowed chainId', () => {
    try {
      validateTxPolicy(
        { to: '0x1111', valueWei: 1n, chainId: 1 },
        { allowedChainIds: [31337] }
      );
      throw new Error('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(VxError);
      expect(err.code).toBe('VX_POLICY_DENIED');
    }
  });
});

describe('simulateTransaction()', () => {
  it('returns gasEstimate and chainId when call and estimateGas succeed', async () => {
    const provider = {
      getNetwork: jest.fn(async () => ({ chainId: 31337n })),
      call: jest.fn(async () => '0x'),
      estimateGas: jest.fn(async () => 21000n),
    };
    const res = await simulateTransaction(provider, { to: '0x1111', value: 1n });
    expect(res).toEqual({ ok: true, gasEstimate: 21000n, chainId: 31337 });
  });

  it('returns ok: false with revertReason when call reverts', async () => {
    const provider = {
      getNetwork: jest.fn(async () => ({ chainId: 31337n })),
      call: jest.fn(async () => {
        throw new Error('execution reverted: nope');
      }),
      estimateGas: jest.fn(),
    };
    const res = await simulateTransaction(provider, { to: '0x1111' });
    expect(res.ok).toBe(false);
    expect(res.revertReason).toMatch(/nope/);
    expect(provider.estimateGas).not.toHaveBeenCalled();
  });

  it('returns ok: true with null gasEstimate when provider is null', async () => {
    const res = await simulateTransaction(null, { to: '0x1111' });
    expect(res).toEqual({ ok: true, gasEstimate: null, chainId: null });
  });

  it('returns ok: false when estimateGas throws after call succeeds', async () => {
    const provider = {
      getNetwork: jest.fn(async () => ({ chainId: 1n })),
      call: jest.fn(async () => '0x'),
      estimateGas: jest.fn(async () => {
        throw new Error('gas estimation failed');
      }),
    };
    const res = await simulateTransaction(provider, { to: '0x1111' });
    expect(res.ok).toBe(false);
    expect(res.gasEstimate).toBeNull();
    expect(res.revertReason).toMatch(/gas estimation failed/);
  });

  it('continues simulation when getNetwork throws', async () => {
    const provider = {
      getNetwork: jest.fn(async () => {
        throw new Error('network unavailable');
      }),
      call: jest.fn(async () => '0x'),
      estimateGas: jest.fn(async () => 42000n),
    };
    const res = await simulateTransaction(provider, { to: '0x1111' });
    expect(res).toEqual({ ok: true, gasEstimate: 42000n, chainId: null });
  });
});

describe('jsonRpcCall() resilience', () => {
  it('uses incremental request ids', async () => {
    const ids = [];
    global.fetch = jest.fn(async (_url, init) => {
      const body = JSON.parse(init.body);
      ids.push(body.id);
      return {
        ok: true,
        status: 200,
        json: async () => ({ jsonrpc: '2.0', id: body.id, result: '0x1' }),
      };
    });
    await jsonRpcCall('http://rpc1.local', 'eth_blockNumber');
    await jsonRpcCall('http://rpc1.local', 'eth_blockNumber');
    expect(ids[1]).toBe(ids[0] + 1);
  });

  it('retries on 503 and succeeds on the next attempt', async () => {
    let calls = 0;
    global.fetch = jest.fn(async () => {
      calls++;
      if (calls === 1) {
        return { ok: false, status: 503, json: async () => ({}) };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ jsonrpc: '2.0', id: 1, result: '0x2' }),
      };
    });
    const res = await jsonRpcCall('http://rpc1.local', 'eth_blockNumber', [], {
      retries: 1,
      retryDelayMs: 1,
    });
    expect(res).toBe('0x2');
    expect(calls).toBe(2);
  });

  it('falls back to secondary URL when primary fails', async () => {
    global.fetch = jest.fn(async (url) => {
      if (url === 'http://primary.local') {
        return { ok: false, status: 502, json: async () => ({}) };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ jsonrpc: '2.0', id: 1, result: '0x3' }),
      };
    });
    const res = await jsonRpcCall('http://primary.local', 'eth_blockNumber', [], {
      retries: 0,
      fallbackUrls: ['http://secondary.local'],
    });
    expect(res).toBe('0x3');
  });

  it('throws retryable VX_RPC_TIMEOUT when request times out', async () => {
    global.fetch = jest.fn((_url, init) => {
      return new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          const e = new Error('The operation was aborted');
          e.name = 'AbortError';
          reject(e);
        });
      });
    });
    try {
      await jsonRpcCall('http://slow.local', 'eth_blockNumber', [], {
        timeoutMs: 15,
        retries: 0,
      });
      throw new Error('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(VxError);
      expect(err.code).toBe('VX_RPC_TIMEOUT');
      expect(err.retryable).toBe(true);
    }
  });

  it('does not retry non-retryable HTTP 400 or JSON-RPC errors', async () => {
    let calls = 0;
    global.fetch = jest.fn(async () => {
      calls++;
      return { ok: false, status: 400, json: async () => ({}) };
    });
    await expect(
      jsonRpcCall('http://rpc.local', 'eth_blockNumber', [], { retries: 2, retryDelayMs: 1 })
    ).rejects.toMatchObject({ code: 'VX_RPC_HTTP_ERROR', retryable: false });
    expect(calls).toBe(1);

    calls = 0;
    global.fetch = jest.fn(async () => {
      calls++;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          jsonrpc: '2.0',
          id: 1,
          error: { code: -32602, message: 'Invalid params' },
        }),
      };
    });
    await expect(
      jsonRpcCall('http://rpc.local', 'eth_getBalance', [], { retries: 2, retryDelayMs: 1 })
    ).rejects.toMatchObject({ code: 'VX_RPC_ERROR', retryable: false });
    expect(calls).toBe(1);
  });

  it('retries HTTP 429 and throws VX_RPC_HTTP_ERROR once retries are exhausted', async () => {
    let calls = 0;
    global.fetch = jest.fn(async () => {
      calls++;
      return { ok: false, status: 429, json: async () => ({}) };
    });
    await expect(
      jsonRpcCall('http://rpc.local', 'eth_blockNumber', [], { retries: 2, retryDelayMs: 1 })
    ).rejects.toMatchObject({ code: 'VX_RPC_HTTP_ERROR', retryable: true });
    expect(calls).toBe(3);
  });

  it('propagates error when all fallback URLs fail', async () => {
    const visited = [];
    global.fetch = jest.fn(async (url) => {
      visited.push(url);
      return { ok: false, status: 503, json: async () => ({}) };
    });
    await expect(
      jsonRpcCall('http://a.local', 'eth_blockNumber', [], {
        retries: 0,
        fallbackUrls: ['http://b.local', 'http://c.local'],
      })
    ).rejects.toMatchObject({ code: 'VX_RPC_HTTP_ERROR' });
    expect(visited).toEqual(['http://a.local', 'http://b.local', 'http://c.local']);
  });
});
