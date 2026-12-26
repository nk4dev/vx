'use strict';

const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const {
  computeTotalEth,
  mintViaRpc,
  mintViaWallet,
  mintViaApi,
} = require('../../dist/front_api/hooks/use-nft-minter');
const { NFTMinter } = require('../../dist/front_api/components/NFTMinter');

const ORIGINAL_FETCH = global.fetch;
const ORIGINAL_ETHEREUM = globalThis.ethereum;

const CONTRACT = '0x250e76987d838a75310c34bf422ea9f1ac4cc906';
const SENDER = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';

describe('computeTotalEth()', () => {
  it.each([
    ['0.05', 3, '0.15'],
    ['0.1', 3, '0.3'],
    ['0.0001', 2, '0.0002'],
    ['1', 5, '5'],
  ])('multiplies %s * %i = %s without float artifacts', (price, qty, expected) => {
    expect(computeTotalEth(price, qty)).toBe(expected);
  });

  it.each([undefined, '', '0', '-1', 'abc'])(
    'returns "0" for free or invalid price %p',
    (price) => {
      expect(computeTotalEth(price, 2)).toBe('0');
    }
  );
});

describe('mintViaRpc()', () => {
  afterEach(() => {
    global.fetch = ORIGINAL_FETCH;
  });

  it('calls eth_accounts and eth_sendTransaction with total value and default mint() selector', async () => {
    const calls = [];
    global.fetch = jest.fn(async (url, init) => {
      const body = JSON.parse(init.body);
      calls.push({ url, method: body.method, params: body.params });
      return {
        ok: true,
        status: 200,
        json: async () => ({
          jsonrpc: '2.0',
          id: body.id,
          result: body.method === 'eth_accounts' ? [SENDER] : '0xminttx',
        }),
      };
    });

    const res = await mintViaRpc(
      { contractAddress: CONTRACT, priceEth: '0.05', rpcUrl: 'http://localhost:8545' },
      3
    );

    expect(res).toEqual({ txHash: '0xminttx', quantity: 3 });
    expect(calls[1].params[0]).toEqual({
      from: SENDER,
      to: CONTRACT,
      value: '0x214e8348c4f0000', // 0.15 ETH
      data: '0x1249c58b',
    });
  });

  it('supports free mint (0 ETH) and custom calldata', async () => {
    let sentTx;
    global.fetch = jest.fn(async (_url, init) => {
      const body = JSON.parse(init.body);
      if (body.method === 'eth_sendTransaction') sentTx = body.params[0];
      return {
        ok: true,
        status: 200,
        json: async () => ({
          jsonrpc: '2.0',
          id: body.id,
          result: body.method === 'eth_accounts' ? [SENDER] : '0xfreemint',
        }),
      };
    });

    await mintViaRpc(
      { contractAddress: CONTRACT, priceEth: '0', to: '0xCustomFrom', data: '0xa0712d68' },
      1
    );

    expect(sentTx).toEqual({
      from: '0xCustomFrom',
      to: CONTRACT,
      value: '0x0',
      data: '0xa0712d68',
    });
  });

  it('throws when no unlocked accounts are available', async () => {
    global.fetch = jest.fn(async (_url, init) => {
      const body = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({ jsonrpc: '2.0', id: body.id, result: [] }),
      };
    });

    await expect(
      mintViaRpc({ contractAddress: CONTRACT, priceEth: '0.05' }, 1)
    ).rejects.toThrow(/No unlocked accounts/i);
  });
});

describe('mintViaWallet()', () => {
  afterEach(() => {
    globalThis.ethereum = ORIGINAL_ETHEREUM;
  });

  it('throws when no wallet provider is present', async () => {
    delete globalThis.ethereum;
    await expect(
      mintViaWallet({ contractAddress: CONTRACT, priceEth: '0.05' }, 1, SENDER)
    ).rejects.toThrow(/No Ethereum wallet found/);
  });

  it('sends eth_sendTransaction via EIP-1193 and returns { txHash, quantity }', async () => {
    const request = jest.fn().mockResolvedValue('0xwalletmint');
    globalThis.ethereum = { request };

    const res = await mintViaWallet(
      { contractAddress: CONTRACT, priceEth: '0.05' },
      2,
      SENDER
    );

    expect(res).toEqual({ txHash: '0xwalletmint', quantity: 2 });
    expect(request).toHaveBeenCalledWith({
      method: 'eth_sendTransaction',
      params: [
        {
          from: SENDER,
          to: CONTRACT,
          value: '0x16345785d8a0000', // 0.1 ETH
          data: '0x1249c58b',
        },
      ],
    });
  });

  it('propagates wallet rejection errors', async () => {
    globalThis.ethereum = {
      request: jest.fn().mockRejectedValue(new Error('User denied transaction signature')),
    };

    await expect(
      mintViaWallet({ contractAddress: CONTRACT, priceEth: '0.05' }, 1, SENDER)
    ).rejects.toThrow(/User denied/);
  });
});

describe('mintViaApi()', () => {
  afterEach(() => {
    global.fetch = ORIGINAL_FETCH;
  });

  it('POSTs mint payload to default /api/nft/mint and returns txHash & receipt', async () => {
    let captured;
    global.fetch = jest.fn(async (url, init) => {
      captured = { url, method: init.method, body: JSON.parse(init.body) };
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({ txHash: '0xapimint', receipt: { blockNumber: 9 } }),
      };
    });

    const res = await mintViaApi(
      {
        contractAddress: CONTRACT,
        tokenId: 42,
        tokenURI: 'ipfs://QmTest',
        rpcUrl: 'http://localhost:8545',
      },
      2,
      SENDER
    );

    expect(res).toEqual({
      txHash: '0xapimint',
      quantity: 2,
      receipt: { blockNumber: 9 },
    });
    expect(captured).toEqual({
      url: '/api/nft/mint',
      method: 'POST',
      body: {
        contractAddress: CONTRACT,
        to: SENDER,
        quantity: 2,
        tokenId: 42,
        tokenURI: 'ipfs://QmTest',
        rpcUrl: 'http://localhost:8545',
      },
    });
  });

  it('falls back to receipt.transactionHash when top-level txHash is absent', async () => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({ receipt: { transactionHash: '0xreceipthash' } }),
    }));

    const res = await mintViaApi(
      { contractAddress: CONTRACT, apiEndpoint: '/custom/mint' },
      1
    );
    expect(res.txHash).toBe('0xreceipthash');
  });

  it('throws on HTTP error or missing txHash', async () => {
    global.fetch = jest.fn(async () => ({
      ok: false,
      status: 500,
      text: async () => JSON.stringify({ error: 'Minting paused' }),
    }));

    await expect(
      mintViaApi({ contractAddress: CONTRACT }, 1)
    ).rejects.toThrow(/Minting paused/);

    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({}),
    }));

    await expect(
      mintViaApi({ contractAddress: CONTRACT }, 1)
    ).rejects.toThrow(/returned no txHash/);
  });
});

describe('<NFTMinter /> SSR rendering', () => {
  it('renders custom title, truncated contract address, and total price', () => {
    const html = renderToStaticMarkup(
      React.createElement(NFTMinter, {
        title: 'Genesis Pass',
        contractAddress: CONTRACT,
        priceEth: '0.05',
        mode: 'rpc',
      })
    );
    expect(html).toContain('Genesis Pass');
    expect(html).toContain('0x250e...c906');
    expect(html).toContain('0.0500 ETH');
    expect(html).toContain('Mint 1 NFT');
  });

  it('renders "Connect &amp; Mint" in wallet mode when disconnected', () => {
    const html = renderToStaticMarkup(
      React.createElement(NFTMinter, {
        contractAddress: CONTRACT,
        priceEth: '0.05',
        mode: 'wallet',
      })
    );
    expect(html).toContain('Connect &amp; Mint');
  });
});
