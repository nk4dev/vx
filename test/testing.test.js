'use strict';

const { createMockRpcServer, createTestSigner } = require('../dist/testing/index');
const { getBlockNumber, getBalanceWei, getGasFees } = require('../dist/core/data/index');
const { jsonRpcCall } = require('../dist/core/rpc/client');
const { sendPayment } = require('../dist/payment/index');
const { mintNFT } = require('../dist/nft/index');

describe('vx3/testing harness', () => {
  it('createMockRpcServer serves deterministic JSON-RPC responses over HTTP', async () => {
    const server = await createMockRpcServer({
      handlers: {
        eth_blockNumber: () => '0x64',
      },
    });
    try {
      expect(await getBlockNumber(server.url)).toBe(100);
      expect(
        await getBalanceWei(server.url, '0x' + '1'.repeat(40))
      ).toBe(1000000000000000000n);
      const fees = await getGasFees(server.url);
      expect(fees.unit).toBe('gwei');
      expect(server.requests.length).toBeGreaterThanOrEqual(4);
    } finally {
      await server.close();
    }
  });

  it('supports injecting HTTP 503 for retry testing against a real HTTP server', async () => {
    let attempts = 0;
    const server = await createMockRpcServer({
      handlers: {
        eth_blockNumber: () => {
          attempts++;
          if (attempts === 1) return { httpStatus: 503 };
          return '0x7';
        },
      },
    });
    try {
      const hex = await jsonRpcCall(server.url, 'eth_blockNumber', [], {
        retries: 1,
        retryDelayMs: 5,
      });
      expect(hex).toBe('0x7');
      expect(attempts).toBe(2);
    } finally {
      await server.close();
    }
  });

  it('supports injecting RPC errors', async () => {
    const server = await createMockRpcServer({
      handlers: {
        eth_call: () => ({ rpcError: { code: -32000, message: 'execution reverted: test' } }),
      },
    });
    try {
      await expect(jsonRpcCall(server.url, 'eth_call', [])).rejects.toMatchObject({
        code: 'VX_RPC_ERROR',
      });
    } finally {
      await server.close();
    }
  });

  it('createTestSigner integrates with sendPayment() and mintNFT() dryRun/policy', async () => {
    const signer = createTestSigner({ chainId: 31337, gasEstimate: 50000n });
    const dryRes = await sendPayment({
      signer,
      to: '0x' + '2'.repeat(40),
      amountEth: '0.5',
      dryRun: true,
    });
    expect(dryRes.dryRun).toBe(true);
    expect(signer.sentTxs).toHaveLength(0);

    const paid = await sendPayment({
      signer,
      to: '0x' + '2'.repeat(40),
      amountEth: '0.5',
      policy: { maxAmountWei: 10n ** 18n, allowedChainIds: [31337] },
    });
    expect(paid.txHash).toMatch(/^0x[0-9a-f]{64}$/);
    expect(signer.sentTxs).toHaveLength(1);

    await expect(
      mintNFT({
        signer,
        contractAddress: '0x' + 'c'.repeat(40),
        tokenId: 1n,
        policy: { allowedChainIds: [1] },
      })
    ).rejects.toMatchObject({ code: 'VX_POLICY_DENIED' });
  });
});
