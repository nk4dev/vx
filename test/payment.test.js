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
