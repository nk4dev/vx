'use strict';

const { createVxMcpTools, findVxMcpTool } = require('../dist/mcp/index');
const { createMockRpcServer, createTestSigner } = require('../dist/testing/index');

describe('vx3/mcp tool adapter', () => {
  let rpc;

  beforeEach(async () => {
    rpc = await createMockRpcServer({
      handlers: {
        eth_blockNumber: () => '0x2a', // 42
        eth_getBalance: () => '0xde0b6b3a7640001', // 1 ETH + 1 wei
      },
    });
  });

  afterEach(async () => {
    await rpc.close();
  });

  it('executes read-only tools and returns JSON-serializable results without BigInt', async () => {
    const tools = createVxMcpTools({ rpcUrl: rpc.url });
    const blockTool = findVxMcpTool(tools, 'vx3_get_block_number');
    const balTool = findVxMcpTool(tools, 'vx3_get_balance_wei');
    const gasTool = findVxMcpTool(tools, 'vx3_get_gas_fees');

    expect(blockTool.readOnly).toBe(true);
    const blockRes = await blockTool.handler({});
    expect(blockRes).toEqual({ ok: true, data: { blockNumber: 42 } });

    const balRes = await balTool.handler({
      address: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
    });
    expect(balRes).toEqual({
      ok: true,
      data: {
        address: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
        balanceWei: '1000000000000000001',
      },
    });

    const gasRes = await gasTool.handler({});
    expect(gasRes.ok).toBe(true);
    expect(() => JSON.stringify(gasRes)).not.toThrow();
  });

  it('defaults vx3_pay to dryRun: true and never broadcasts without explicit opt-in', async () => {
    const signer = createTestSigner({ chainId: 31337, gasEstimate: 21000n });
    const tools = createVxMcpTools({ rpcUrl: rpc.url, signer });
    const payTool = findVxMcpTool(tools, 'vx3_pay');

    expect(payTool.readOnly).toBe(false);
    const res = await payTool.handler({
      to: '0x' + '2'.repeat(40),
      amountEth: '0.1',
    });

    expect(res.ok).toBe(true);
    expect(res.data.dryRun).toBe(true);
    expect(res.data.simulation.gasEstimate).toBe('21000');
    expect(signer.sentTxs).toHaveLength(0);
    expect(() => JSON.stringify(res)).not.toThrow();
  });

  it('broadcasts vx3_pay when dryRun: false is explicitly provided', async () => {
    const signer = createTestSigner({ chainId: 31337 });
    const tools = createVxMcpTools({ rpcUrl: rpc.url, signer });
    const payTool = findVxMcpTool(tools, 'vx3_pay');

    const res = await payTool.handler({
      to: '0x' + '2'.repeat(40),
      amountEth: '0.1',
      dryRun: false,
    });

    expect(res.ok).toBe(true);
    expect(res.data.dryRun).toBe(false);
    expect(res.data.txHash).toMatch(/^0x[0-9a-f]{64}$/);
    expect(signer.sentTxs).toHaveLength(1);
  });

  it('returns structured VX_POLICY_DENIED error when policy rejects payment', async () => {
    const signer = createTestSigner({ chainId: 31337 });
    const tools = createVxMcpTools({
      rpcUrl: rpc.url,
      signer,
      policy: { allowedRecipients: ['0x' + '1'.repeat(40)] },
    });
    const payTool = findVxMcpTool(tools, 'vx3_pay');

    const res = await payTool.handler({
      to: '0x' + '9'.repeat(40),
      amountEth: '0.1',
      dryRun: false,
    });

    expect(res.ok).toBe(false);
    expect(res.error.code).toBe('VX_POLICY_DENIED');
    expect(res.error.retryable).toBe(false);
    expect(signer.sentTxs).toHaveLength(0);
  });

  it('rejects unknown fields (like privateKey) with VX_INVALID_ARGUMENT', async () => {
    const signer = createTestSigner();
    const tools = createVxMcpTools({ rpcUrl: rpc.url, signer });
    const payTool = findVxMcpTool(tools, 'vx3_pay');

    const res = await payTool.handler({
      to: '0x' + '2'.repeat(40),
      amountEth: '0.1',
      privateKey: '0x' + 'a'.repeat(64),
    });

    expect(res.ok).toBe(false);
    expect(res.error.code).toBe('VX_INVALID_ARGUMENT');
    expect(signer.sentTxs).toHaveLength(0);
  });

  it('returns VX_INVALID_ARGUMENT when signer is missing for write tools', async () => {
    const tools = createVxMcpTools({ rpcUrl: rpc.url });
    const mintTool = findVxMcpTool(tools, 'vx3_mint_nft');

    const res = await mintTool.handler({
      contractAddress: '0x' + 'c'.repeat(40),
      tokenId: 1,
    });
    expect(res.ok).toBe(false);
    expect(res.error.code).toBe('VX_INVALID_ARGUMENT');
  });
});
