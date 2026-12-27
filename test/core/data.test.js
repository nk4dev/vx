'use strict';

const {
  getGasFees,
  getBlockNumber,
  getBalance,
  getBalanceWei,
} = require('../../dist/core/data/index');

const ORIGINAL_FETCH = global.fetch;

function mockRpc(handlers) {
  global.fetch = jest.fn(async (_url, init) => {
    const body = JSON.parse(init.body);
    const result = handlers[body.method] ? handlers[body.method](body.params) : null;
    return {
      ok: true,
      status: 200,
      json: async () => ({ jsonrpc: '2.0', id: body.id, result }),
    };
  });
}

describe('getGasFees()', () => {
  beforeEach(() => {
    mockRpc({
      eth_gasPrice: () => '0x4a817c800', // 20 Gwei
      eth_maxPriorityFeePerGas: () => '0x3b9aca00', // 1 Gwei
      eth_getBlockByNumber: () => ({ baseFeePerGas: '0x37e11d600' }), // 15 Gwei
    });
  });

  afterEach(() => {
    global.fetch = ORIGINAL_FETCH;
  });

  it('returns gwei strings and wei strings — no BigInt in the shape', async () => {
    const fees = await getGasFees('http://localhost:8545');
    expect(fees.baseFeePerGasGwei).toBe('15.0');
    expect(fees.maxFeePerGasGwei).toBe('31.0');
    expect(fees.raw.gasPrice).toBe('20000000000');
    expect(typeof fees.raw.baseFeePerGas).toBe('string');
  });

  it('is plain JSON-serializable without a custom toJSON', async () => {
    const fees = await getGasFees('http://localhost:8545');
    expect(fees.toJSON).toBeUndefined();
    expect(() => JSON.stringify(fees)).not.toThrow();
    const round = JSON.parse(JSON.stringify(fees));
    expect(round.raw.maxPriorityFeePerGas).toBe('1000000000');
  });

  it('tolerates a missing base fee (pre-EIP-1559 / null block)', async () => {
    mockRpc({
      eth_gasPrice: () => '0x12a05f200', // 5 Gwei
      eth_maxPriorityFeePerGas: () => null,
      eth_getBlockByNumber: () => null,
    });
    const fees = await getGasFees('http://localhost:8545');
    expect(fees.baseFeePerGasGwei).toBeUndefined();
    expect(fees.raw.maxFeePerGas).toBeNull();
    expect(fees.gasPriceGwei).toBe('5.0');
  });
});

describe('getBlockNumber()', () => {
  afterEach(() => {
    global.fetch = ORIGINAL_FETCH;
  });

  it('resolves the provider block number', async () => {
    mockRpc({
      eth_blockNumber: () => '0x7b', // 123
    });
    await expect(getBlockNumber('http://localhost:8545')).resolves.toBe(123);
  });
});

describe('getBalanceWei()', () => {
  afterEach(() => {
    global.fetch = ORIGINAL_FETCH;
  });

  it('returns exact bigint wei without float truncation', async () => {
    mockRpc({
      eth_getBalance: () => '0xde0b6b3a7640001', // 1 ETH + 1 wei
    });
    await expect(
      getBalanceWei('http://localhost:8545', '0x' + '1'.repeat(40))
    ).resolves.toBe(1000000000000000001n);
  });

  it('rejects empty address and handles 0x0 / null / large values', async () => {
    await expect(getBalanceWei('http://localhost:8545', '  ')).rejects.toThrow(/Invalid address/);
    mockRpc({ eth_getBalance: () => null });
    await expect(getBalanceWei('http://localhost:8545', '0x' + '1'.repeat(40))).resolves.toBe(0n);

    const large = 100000n * 10n ** 18n + 7n;
    mockRpc({ eth_getBalance: () => '0x' + large.toString(16) });
    await expect(getBalanceWei('http://localhost:8545', '0x' + '1'.repeat(40))).resolves.toBe(large);
    await expect(getBalance('http://localhost:8545', '0x' + '1'.repeat(40))).resolves.toBe(100000);
  });
});
