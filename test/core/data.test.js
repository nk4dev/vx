'use strict';

const { getGasFees, getBlockNumber } = require('../../dist/core/data/index');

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
