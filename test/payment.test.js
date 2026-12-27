'use strict';

const fs = require('node:fs');
const path = require('node:path');

function createMockEthers() {
  const mockWait = jest.fn().mockResolvedValue({ blockNumber: 42 });
  const mockSendTransaction = jest.fn().mockResolvedValue({
    hash: '0xdeadbeef',
    wait: mockWait,
  });
  const MockWallet = jest
    .fn()
    .mockImplementation(() => ({ sendTransaction: mockSendTransaction }));
  const mockParseEther = jest.fn((val) =>
    BigInt(Math.round(parseFloat(val) * 1e18))
  );
  const mockParseUnits = jest.fn((val) =>
    BigInt(Math.round(parseFloat(val) * 1e9))
  );

  const mockEthers = {
    JsonRpcProvider: jest.fn().mockImplementation(() => ({})),
    Wallet: MockWallet,
    parseEther: mockParseEther,
    parseUnits: mockParseUnits,
  };

  return {
    mockEthers,
    mockSendTransaction,
    mockWait,
    MockWallet,
    mockParseEther,
    mockParseUnits,
  };
}

const {
  mockEthers,
  mockSendTransaction,
  mockWait,
  MockWallet,
  mockParseEther,
  mockParseUnits,
} = createMockEthers();

let sendPayment;

beforeAll(() => {
  if (typeof globalThis.Bun === 'undefined') {
    jest.resetModules();
    jest.doMock('ethers', () => mockEthers);
    ({ sendPayment } = require('../dist/payment/index'));
  } else {
    const targetPath = require.resolve('../dist/payment/index');
    const code = fs.readFileSync(targetPath, 'utf8');
    const mod = { exports: {} };
    const localRequire = (id) => (id === 'ethers' ? mockEthers : require(id));
    new Function('exports', 'require', 'module', '__filename', '__dirname', code)(
      mod.exports,
      localRequire,
      mod,
      targetPath,
      path.dirname(targetPath)
    );
    ({ sendPayment } = mod.exports);
  }
});

const VALID_OPTS = {
  rpcUrl: 'http://localhost:8545',
  privateKey: '0x' + 'a'.repeat(64),
  to: '0x' + '1'.repeat(40),
  amountEth: '0.1',
};

beforeEach(() => {
  mockWait.mockReset().mockResolvedValue({ blockNumber: 42 });
  mockSendTransaction.mockReset().mockResolvedValue({
    hash: '0xdeadbeef',
    wait: mockWait,
  });
});

describe('sendPayment() — validation', () => {
  it('throws when rpcUrl is missing', async () => {
    const { rpcUrl: _, ...rest } = VALID_OPTS;
    await expect(sendPayment(rest)).rejects.toThrow(/rpcUrl/);
  });

  it('throws when privateKey is missing', async () => {
    const { privateKey: _, ...rest } = VALID_OPTS;
    await expect(sendPayment(rest)).rejects.toThrow(/privateKey/);
  });

  it('throws when to address is missing', async () => {
    const { to: _, ...rest } = VALID_OPTS;
    await expect(sendPayment(rest)).rejects.toThrow(/to/);
  });

  it('throws when amountEth is missing', async () => {
    const { amountEth: _, ...rest } = VALID_OPTS;
    await expect(sendPayment(rest)).rejects.toThrow(/amountEth/);
  });
});

describe('sendPayment() — happy path', () => {
  it('returns txHash and receipt on success', async () => {
    const result = await sendPayment(VALID_OPTS);
    expect(result.txHash).toBe('0xdeadbeef');
    expect(result.receipt).toMatchObject({ blockNumber: 42 });
  });

  it('constructs a Wallet with the provided privateKey', async () => {
    await sendPayment(VALID_OPTS);
    expect(MockWallet).toHaveBeenCalledWith(
      VALID_OPTS.privateKey,
      expect.anything()
    );
  });

  it('calls sendTransaction with the correct recipient', async () => {
    await sendPayment(VALID_OPTS);
    const callArg = mockSendTransaction.mock.calls[0][0];
    expect(callArg.to).toBe(VALID_OPTS.to);
  });

  it('converts ETH amount via parseEther', async () => {
    await sendPayment({ ...VALID_OPTS, amountEth: '1.5' });
    expect(mockParseEther).toHaveBeenCalledWith('1.5');
  });
});

describe('sendPayment() — optional overrides', () => {
  it('forwards gasLimit when provided', async () => {
    await sendPayment({ ...VALID_OPTS, gasLimit: 21000 });
    const callArg = mockSendTransaction.mock.calls[0][0];
    expect(callArg.gasLimit).toBe(21000);
  });

  it('does not set gasLimit when not provided', async () => {
    await sendPayment(VALID_OPTS);
    const callArg = mockSendTransaction.mock.calls[0][0];
    expect(callArg.gasLimit).toBeUndefined();
  });

  it('forwards maxFeePerGas and maxPriorityFeePerGas in gwei', async () => {
    await sendPayment({
      ...VALID_OPTS,
      maxFeePerGas: '30',
      maxPriorityFeePerGas: '2',
    });
    expect(mockParseUnits).toHaveBeenCalledWith('30', 'gwei');
    expect(mockParseUnits).toHaveBeenCalledWith('2', 'gwei');
    const callArg = mockSendTransaction.mock.calls[0][0];
    expect(callArg.maxFeePerGas).toBe(30_000_000_000n);
    expect(callArg.maxPriorityFeePerGas).toBe(2_000_000_000n);
  });

  it('omits EIP-1559 fee overrides when not provided', async () => {
    await sendPayment(VALID_OPTS);
    const callArg = mockSendTransaction.mock.calls[0][0];
    expect(callArg.maxFeePerGas).toBeUndefined();
    expect(callArg.maxPriorityFeePerGas).toBeUndefined();
  });
});

describe('sendPayment() — confirmations & error propagation', () => {
  it('waits for 1 confirmation', async () => {
    await sendPayment(VALID_OPTS);
    expect(mockWait).toHaveBeenCalledWith(1);
  });

  it('returns receipt: null when tx.wait(1) resolves to null', async () => {
    mockWait.mockResolvedValueOnce(null);
    const result = await sendPayment(VALID_OPTS);
    expect(result).toEqual({ txHash: '0xdeadbeef', receipt: null });
  });

  it('propagates errors when sendTransaction rejects', async () => {
    mockSendTransaction.mockRejectedValueOnce(new Error('insufficient funds'));
    await expect(sendPayment(VALID_OPTS)).rejects.toThrow(/insufficient funds/);
  });

  it('propagates errors when tx.wait(1) rejects', async () => {
    mockWait.mockRejectedValueOnce(new Error('transaction reverted'));
    await expect(sendPayment(VALID_OPTS)).rejects.toThrow(
      /transaction reverted/
    );
  });
});

describe('sendPayment() — signer, policy & dryRun', () => {
  it('supports a custom signer without privateKey or rpcUrl', async () => {
    const signerSend = jest.fn().mockResolvedValue({
      hash: '0xsignerhash',
      wait: jest.fn().mockResolvedValue({ blockNumber: 99 }),
    });
    const signer = {
      getAddress: jest.fn(async () => '0xSender'),
      sendTransaction: signerSend,
      provider: {
        getNetwork: jest.fn(async () => ({ chainId: 31337n })),
        call: jest.fn(async () => '0x'),
        estimateGas: jest.fn(async () => 21000n),
      },
    };
    const res = await sendPayment({
      signer,
      to: '0x' + '2'.repeat(40),
      amountEth: '0.25',
      policy: { allowedChainIds: [31337], allowedRecipients: ['0x' + '2'.repeat(40)] },
    });
    expect(res.txHash).toBe('0xsignerhash');
    expect(signerSend).toHaveBeenCalledTimes(1);
  });

  it('rejects disallowed recipient before signing', async () => {
    const signerSend = jest.fn();
    const signer = {
      getAddress: jest.fn(async () => '0xSender'),
      sendTransaction: signerSend,
    };
    await expect(
      sendPayment({
        signer,
        to: '0x' + '9'.repeat(40),
        amountEth: '0.1',
        policy: { allowedRecipients: ['0x' + '1'.repeat(40)] },
      })
    ).rejects.toThrow(/allowedRecipients/);
    expect(signerSend).not.toHaveBeenCalled();
  });

  it('simulates without broadcasting when dryRun is true', async () => {
    const signerSend = jest.fn();
    const call = jest.fn(async () => '0x');
    const estimateGas = jest.fn(async () => 21000n);
    const signer = {
      getAddress: jest.fn(async () => '0xSender'),
      sendTransaction: signerSend,
      provider: {
        getNetwork: jest.fn(async () => ({ chainId: 31337n })),
        call,
        estimateGas,
      },
    };
    const res = await sendPayment({
      signer,
      to: '0x' + '2'.repeat(40),
      amountEth: '0.1',
      dryRun: true,
    });
    expect(res.dryRun).toBe(true);
    expect(res.txHash).toBe('');
    expect(res.simulation).toEqual({
      ok: true,
      gasEstimate: 21000n,
      chainId: 31337,
    });
    expect(signerSend).not.toHaveBeenCalled();
    expect(call).toHaveBeenCalledTimes(1);
    expect(estimateGas).toHaveBeenCalledTimes(1);
  });

  it('throws VX_SIMULATION_FAILED when policy.simulateBeforeSend fails', async () => {
    const signerSend = jest.fn();
    const signer = {
      getAddress: jest.fn(async () => '0xSender'),
      sendTransaction: signerSend,
      provider: {
        getNetwork: jest.fn(async () => ({ chainId: 31337n })),
        call: jest.fn(async () => {
          throw new Error('execution reverted: paused');
        }),
        estimateGas: jest.fn(),
      },
    };
    await expect(
      sendPayment({
        signer,
        to: '0x' + '2'.repeat(40),
        amountEth: '0.1',
        policy: { simulateBeforeSend: true },
      })
    ).rejects.toMatchObject({ code: 'VX_SIMULATION_FAILED' });
    expect(signerSend).not.toHaveBeenCalled();
  });

  it('returns simulation alongside txHash when simulateBeforeSend succeeds', async () => {
    const signer = {
      getAddress: jest.fn(async () => '0xSender'),
      sendTransaction: jest.fn().mockResolvedValue({
        hash: '0xsimok',
        wait: jest.fn().mockResolvedValue({ blockNumber: 12 }),
      }),
      provider: {
        getNetwork: jest.fn(async () => ({ chainId: 31337n })),
        call: jest.fn(async () => '0x'),
        estimateGas: jest.fn(async () => 21000n),
      },
    };
    const res = await sendPayment({
      signer,
      to: '0x' + '2'.repeat(40),
      amountEth: '0.1',
      confirmations: 3,
      policy: { simulateBeforeSend: true },
    });
    expect(res.txHash).toBe('0xsimok');
    expect(res.simulation).toEqual({ ok: true, gasEstimate: 21000n, chainId: 31337 });
  });

  it('skips sending when policy.dryRun is true', async () => {
    const signerSend = jest.fn();
    const signer = {
      getAddress: jest.fn(async () => '0xSender'),
      sendTransaction: signerSend,
      provider: {
        getNetwork: jest.fn(async () => ({ chainId: 31337n })),
        call: jest.fn(async () => '0x'),
        estimateGas: jest.fn(async () => 21000n),
      },
    };
    const res = await sendPayment({
      signer,
      to: '0x' + '2'.repeat(40),
      amountEth: '0.1',
      policy: { dryRun: true },
    });
    expect(res.dryRun).toBe(true);
    expect(signerSend).not.toHaveBeenCalled();
  });

  it('rejects amount exceeding maxAmountWei and mismatched allowedChainIds', async () => {
    const signerSend = jest.fn();
    const signer = {
      getAddress: jest.fn(async () => '0xSender'),
      sendTransaction: signerSend,
      provider: {
        getNetwork: jest.fn(async () => ({ chainId: 1n })),
      },
    };
    await expect(
      sendPayment({
        signer,
        to: '0x' + '2'.repeat(40),
        amountEth: '1.5',
        policy: { maxAmountWei: 10n ** 18n },
      })
    ).rejects.toMatchObject({ code: 'VX_POLICY_DENIED' });
    await expect(
      sendPayment({
        signer,
        to: '0x' + '2'.repeat(40),
        amountEth: '0.1',
        policy: { allowedChainIds: [31337] },
      })
    ).rejects.toMatchObject({ code: 'VX_POLICY_DENIED' });
    expect(signerSend).not.toHaveBeenCalled();
  });
});
