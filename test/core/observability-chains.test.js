'use strict';

const {
  NOOP_LOGGER,
  createConsoleLogger,
  safeInvokeHook,
} = require('../../dist/core/logger');
const { jsonRpcCall } = require('../../dist/core/rpc/client');
const {
  createEvmChainAdapter,
  ChainRegistry,
} = require('../../dist/core/chains/index');
const {
  createMockRpcServer,
  createTestSigner,
} = require('../../dist/testing/index');
const {
  toHexChainId,
  switchWalletChain,
  fetchWalletBalanceWei,
} = require('../../dist/front_api/hooks/use-wallet');

describe('VxLogger & VxHooks observability', () => {
  it('NOOP_LOGGER silently accepts all log levels', () => {
    expect(() => NOOP_LOGGER.debug('d')).not.toThrow();
    expect(() => NOOP_LOGGER.info('i')).not.toThrow();
    expect(() => NOOP_LOGGER.warn('w')).not.toThrow();
    expect(() => NOOP_LOGGER.error('e')).not.toThrow();
  });

  it('createConsoleLogger filters logs below threshold and supports silent mode', () => {
    const spies = {
      debug: jest.spyOn(console, 'debug').mockImplementation(() => {}),
      info: jest.spyOn(console, 'info').mockImplementation(() => {}),
      warn: jest.spyOn(console, 'warn').mockImplementation(() => {}),
      error: jest.spyOn(console, 'error').mockImplementation(() => {}),
    };
    try {
      const warnLogger = createConsoleLogger('warn');
      warnLogger.debug('skip');
      warnLogger.info('skip');
      warnLogger.warn('keep-warn', { k: 1 });
      warnLogger.error('keep-error');

      expect(spies.debug).not.toHaveBeenCalled();
      expect(spies.info).not.toHaveBeenCalled();
      expect(spies.warn).toHaveBeenCalledWith('keep-warn', { k: 1 });
      expect(spies.error).toHaveBeenCalledWith('keep-error');

      const silentLogger = createConsoleLogger('silent');
      silentLogger.error('hidden');
      expect(spies.error).toHaveBeenCalledTimes(1);
    } finally {
      Object.values(spies).forEach((s) => s.mockRestore());
    }
  });

  it('safeInvokeHook swallows exceptions thrown by user hooks', () => {
    expect(() =>
      safeInvokeHook(() => {
        throw new Error('hook crash');
      }, { ok: true })
    ).not.toThrow();
  });

  it('jsonRpcCall invokes onRpcRequest, onRpcResponse, and onError hooks safely', async () => {
    const events = [];
    const server = await createMockRpcServer({
      handlers: {
        eth_blockNumber: () => '0x10',
        eth_call: () => ({ rpcError: { code: -32000, message: 'boom' } }),
      },
    });
    try {
      const hooks = {
        onRpcRequest: (ctx) => events.push(['req', ctx.method]),
        onRpcResponse: (ctx) => events.push(['res', ctx.method, Boolean(ctx.error)]),
        onError: (err) => events.push(['err', err.code]),
      };

      const num = await jsonRpcCall(server.url, 'eth_blockNumber', [], { hooks });
      expect(num).toBe('0x10');

      await expect(
        jsonRpcCall(server.url, 'eth_call', [], { hooks })
      ).rejects.toMatchObject({ code: 'VX_RPC_ERROR' });

      expect(events).toEqual([
        ['req', 'eth_blockNumber'],
        ['res', 'eth_blockNumber', false],
        ['req', 'eth_call'],
        ['res', 'eth_call', true],
        ['err', 'VX_RPC_ERROR'],
      ]);
    } finally {
      await server.close();
    }
  });
});

describe('ChainAdapter & ChainRegistry', () => {
  it('supports EVM reads, dryRun, policy-guarded sendPayment, and tx hooks', async () => {
    const server = await createMockRpcServer({
      handlers: {
        eth_blockNumber: () => '0x5',
        eth_getBalance: () => '0xde0b6b3a7640000',
      },
    });
    const txEvents = [];
    try {
      const adapter = createEvmChainAdapter({
        id: 'local-hardhat',
        name: 'Local Hardhat',
        chainId: 31337,
        rpcUrl: server.url,
        hooks: {
          onBeforeTx: (ctx) => txEvents.push(['before', ctx.kind, ctx.dryRun]),
          onTxSubmitted: (ctx) => txEvents.push(['submitted', ctx.txHash]),
          onTxConfirmed: (ctx) => txEvents.push(['confirmed', ctx.blockNumber]),
        },
      });

      const registry = new ChainRegistry().register(adapter);
      expect(registry.has('local-hardhat')).toBe(true);
      expect(registry.list()).toHaveLength(1);
      expect(registry.require('local-hardhat').family).toBe('evm');
      expect(() => registry.require('missing')).toThrow(/No chain adapter/);

      expect(await adapter.getBlockNumber()).toBe(5);
      expect(await adapter.getBalanceWei('0x' + '1'.repeat(40))).toBe(10n ** 18n);
      const fees = await adapter.getGasFees();
      expect(fees.unit).toBe('gwei');

      const signer = createTestSigner({ chainId: 31337 });
      const dryRes = await adapter.sendPayment({
        signer,
        to: '0x' + '2'.repeat(40),
        amountEth: '0.1',
        dryRun: true,
      });
      expect(dryRes.dryRun).toBe(true);
      expect(signer.sentTxs).toHaveLength(0);

      const sent = await adapter.sendPayment({
        signer,
        to: '0x' + '2'.repeat(40),
        amountEth: '0.1',
      });
      expect(sent.txHash).toMatch(/^0x[0-9a-f]{64}$/);
      expect(txEvents).toEqual([
        ['before', 'payment', true],
        ['before', 'payment', false],
        ['submitted', sent.txHash],
        ['confirmed', 1],
      ]);

      expect(registry.remove('local-hardhat')).toBe(true);
      expect(registry.list()).toHaveLength(0);
    } finally {
      await server.close();
    }
  });
});

describe('Wallet chain switching & balance helpers', () => {
  it('toHexChainId converts numbers and validates input', () => {
    expect(toHexChainId(1)).toBe('0x1');
    expect(toHexChainId(31337)).toBe('0x7a69');
    expect(toHexChainId('0x89')).toBe('0x89');
    expect(toHexChainId('137')).toBe('0x89');
    expect(() => toHexChainId(0)).toThrow(/Invalid chainId/);
    expect(() => toHexChainId('abc')).toThrow(/Invalid chainId/);
  });

  it('switchWalletChain calls wallet_switchEthereumChain and returns hex chainId', async () => {
    const request = jest.fn(async () => null);
    const hex = await switchWalletChain({ request }, 31337);
    expect(hex).toBe('0x7a69');
    expect(request).toHaveBeenCalledWith({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: '0x7a69' }],
    });
  });

  it('fetchWalletBalanceWei returns exact bigint balance', async () => {
    const request = jest.fn(async () => '0xde0b6b3a7640001');
    const bal = await fetchWalletBalanceWei({ request }, '0x' + '1'.repeat(40));
    expect(bal).toBe(1000000000000000001n);
    expect(request).toHaveBeenCalledWith({
      method: 'eth_getBalance',
      params: ['0x' + '1'.repeat(40), 'latest'],
    });
  });
});
