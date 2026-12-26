'use strict';

const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const {
  payViaRpc,
  payViaWallet,
  payViaApi,
} = require('../../dist/front_api/rpc-payment');
const { Payment } = require('../../dist/front_api/payment');

const ORIGINAL_FETCH = global.fetch;
const ORIGINAL_ETHEREUM = globalThis.ethereum;

const RECIPIENT = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8';
const SENDER = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';

describe('payViaRpc()', () => {
  afterEach(() => {
    global.fetch = ORIGINAL_FETCH;
  });

  it('calls eth_accounts and eth_sendTransaction directly on the RPC node', async () => {
    const calls = [];
    global.fetch = jest.fn(async (url, init) => {
      const body = JSON.parse(init.body);
      calls.push({ url, method: body.method, params: body.params });
      const result =
        body.method === 'eth_accounts' ? [SENDER] : '0xdeadbeef';
      return {
        ok: true,
        status: 200,
        json: async () => ({ jsonrpc: '2.0', id: body.id, result }),
      };
    });

    const res = await payViaRpc(RECIPIENT, '0.01', 'http://localhost:8545');

    expect(res).toEqual({ txHash: '0xdeadbeef' });
    expect(calls).toHaveLength(2);
    expect(calls[0].method).toBe('eth_accounts');
    expect(calls[1].method).toBe('eth_sendTransaction');
    expect(calls[1].params[0]).toEqual({
      from: SENDER,
      to: RECIPIENT,
      value: '0x2386f26fc10000',
    });
  });

  it('defaults to http://localhost:8545 when rpcUrl is omitted or whitespace', async () => {
    const urls = [];
    global.fetch = jest.fn(async (url, init) => {
      urls.push(url);
      const body = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          jsonrpc: '2.0',
          id: body.id,
          result: body.method === 'eth_accounts' ? [SENDER] : '0xabc',
        }),
      };
    });

    await payViaRpc(RECIPIENT, '0.57', '   ');
    expect(urls).toEqual(['http://localhost:8545', 'http://localhost:8545']);
  });

  it('converts precision-sensitive ETH amounts (0.57) without float drift', async () => {
    let sentValue;
    global.fetch = jest.fn(async (_url, init) => {
      const body = JSON.parse(init.body);
      if (body.method === 'eth_sendTransaction') {
        sentValue = body.params[0].value;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          jsonrpc: '2.0',
          id: body.id,
          result: body.method === 'eth_accounts' ? [SENDER] : '0x1',
        }),
      };
    });

    await payViaRpc(RECIPIENT, '0.57');
    expect(sentValue).toBe('0x7e90bfae1f90000');
  });

  it.each(['-1', 'abc', '0.1234567890123456789'])(
    'rejects invalid amount %p before calling eth_sendTransaction',
    async (badAmount) => {
      const methods = [];
      global.fetch = jest.fn(async (_url, init) => {
        const body = JSON.parse(init.body);
        methods.push(body.method);
        return {
          ok: true,
          status: 200,
          json: async () => ({ jsonrpc: '2.0', id: body.id, result: [SENDER] }),
        };
      });

      await expect(payViaRpc(RECIPIENT, badAmount)).rejects.toThrow(
        /Invalid amount/
      );
      expect(methods).toEqual(['eth_accounts']);
    }
  );

  it('throws a clear error when the RPC node has no unlocked accounts', async () => {
    global.fetch = jest.fn(async (_url, init) => {
      const body = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({ jsonrpc: '2.0', id: body.id, result: [] }),
      };
    });

    await expect(payViaRpc(RECIPIENT, '0.01')).rejects.toThrow(
      /No unlocked accounts/i
    );
  });

  it('propagates HTTP errors (e.g. 404 Not Found)', async () => {
    global.fetch = jest.fn(async () => ({
      ok: false,
      status: 404,
      json: async () => ({}),
    }));

    await expect(payViaRpc(RECIPIENT, '0.01')).rejects.toThrow(
      /RPC HTTP error: 404/
    );
  });

  it('propagates JSON-RPC errors (e.g. insufficient funds)', async () => {
    global.fetch = jest.fn(async (_url, init) => {
      const body = JSON.parse(init.body);
      if (body.method === 'eth_accounts') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ jsonrpc: '2.0', id: body.id, result: [SENDER] }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          jsonrpc: '2.0',
          id: body.id,
          error: { code: -32000, message: 'insufficient funds for gas * price + value' },
        }),
      };
    });

    await expect(payViaRpc(RECIPIENT, '0.01')).rejects.toThrow(
      /insufficient funds/
    );
  });
});

describe('payViaWallet()', () => {
  afterEach(() => {
    globalThis.ethereum = ORIGINAL_ETHEREUM;
  });

  it('throws when no wallet provider is present', async () => {
    delete globalThis.ethereum;
    await expect(payViaWallet(RECIPIENT, '0.01')).rejects.toThrow(
      /No wallet provider found/
    );
  });

  it('throws when eth_requestAccounts returns an empty array', async () => {
    globalThis.ethereum = {
      request: jest.fn().mockResolvedValue([]),
    };
    await expect(payViaWallet(RECIPIENT, '0.01')).rejects.toThrow(
      /No accounts available/
    );
  });

  it('requests accounts and sends transaction via EIP-1193', async () => {
    const request = jest.fn(async ({ method }) => {
      if (method === 'eth_requestAccounts') return [SENDER];
      if (method === 'eth_sendTransaction') return '0xwallethash';
      return null;
    });
    globalThis.ethereum = { request };

    const res = await payViaWallet(RECIPIENT, '0.05');
    expect(res).toEqual({ txHash: '0xwallethash' });
    expect(request).toHaveBeenNthCalledWith(1, { method: 'eth_requestAccounts' });
    expect(request).toHaveBeenNthCalledWith(2, {
      method: 'eth_sendTransaction',
      params: [
        {
          from: SENDER,
          to: RECIPIENT,
          value: '0xb1a2bc2ec50000',
        },
      ],
    });
  });

  it('propagates user rejection errors', async () => {
    globalThis.ethereum = {
      request: jest.fn(async ({ method }) => {
        if (method === 'eth_requestAccounts') return [SENDER];
        throw new Error('User rejected the request.');
      }),
    };
    await expect(payViaWallet(RECIPIENT, '0.01')).rejects.toThrow(
      /User rejected/
    );
  });
});

describe('payViaApi()', () => {
  afterEach(() => {
    global.fetch = ORIGINAL_FETCH;
  });

  it('POSTs payment payload and returns txHash and receipt', async () => {
    let captured;
    global.fetch = jest.fn(async (url, init) => {
      captured = { url, method: init.method, body: JSON.parse(init.body) };
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({ txHash: '0xapihash', receipt: { blockNumber: 12 } }),
      };
    });

    const res = await payViaApi(
      RECIPIENT,
      '0.02',
      'ETH',
      '/api/pay',
      'http://localhost:8545'
    );
    expect(res).toEqual({ txHash: '0xapihash', receipt: { blockNumber: 12 } });
    expect(captured).toEqual({
      url: '/api/pay',
      method: 'POST',
      body: {
        to: RECIPIENT,
        amountEth: '0.02',
        rpcUrl: 'http://localhost:8545',
        currency: 'ETH',
      },
    });
  });

  it('throws server error message on non-OK JSON response', async () => {
    global.fetch = jest.fn(async () => ({
      ok: false,
      status: 400,
      text: async () => JSON.stringify({ error: 'to and amountEth are required' }),
    }));

    await expect(
      payViaApi(RECIPIENT, '0.01', 'ETH', '/api/pay')
    ).rejects.toThrow(/to and amountEth are required/);
  });

  it('falls back to status code when error body is empty/non-JSON', async () => {
    global.fetch = jest.fn(async () => ({
      ok: false,
      status: 502,
      text: async () => 'Bad Gateway',
    }));

    await expect(
      payViaApi(RECIPIENT, '0.01', 'ETH', '/api/pay')
    ).rejects.toThrow(/Payment API request failed \(502\)/);
  });

  it('throws when 200 OK response omits txHash', async () => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({}),
    }));

    await expect(
      payViaApi(RECIPIENT, '0.01', 'ETH', '/api/pay')
    ).rejects.toThrow(/returned no txHash/);
  });
});

describe('<Payment /> SSR rendering', () => {
  it('renders Direct RPC Node, Browser Wallet, and Backend API options', () => {
    const html = renderToStaticMarkup(
      React.createElement(Payment, { to: RECIPIENT, amount: '0.01' })
    );
    expect(html).toContain('Direct RPC Node');
    expect(html).toContain('Browser Wallet (MetaMask)');
    expect(html).toContain('Backend API');
    expect(html).toContain('Pay 0.01 ETH');
  });

  it('renders RPC URL input when rpcUrl is provided without explicit mode', () => {
    const html = renderToStaticMarkup(
      React.createElement(Payment, {
        to: RECIPIENT,
        amount: '0.05',
        rpcUrl: 'http://127.0.0.1:8545',
      })
    );
    expect(html).toContain('RPC URL');
    expect(html).toContain('http://127.0.0.1:8545');
  });
});
