'use strict';

const fs = require('node:fs');
const path = require('node:path');

function createMockEthers() {
  const mockMint = jest.fn();
  const mockSafeMint = jest.fn();
  const mockGetCode = jest.fn();
  const MockContract = jest.fn().mockImplementation(() => ({
    mint: mockMint,
    safeMint: mockSafeMint,
    'mint(address,uint256)': mockMint,
    'safeMint(address,string)': mockSafeMint,
  }));
  const mockEthers = {
    JsonRpcProvider: jest.fn().mockImplementation(() => ({
      getCode: mockGetCode,
    })),
    Wallet: jest
      .fn()
      .mockImplementation(() => ({ address: '0xSignerAddress' })),
    Contract: MockContract,
    parseUnits: jest.fn((v) => BigInt(v) * 1000000000n),
  };
  return { mockEthers, mockMint, mockSafeMint, mockGetCode, MockContract };
}

const { mockEthers, mockMint, mockSafeMint, mockGetCode, MockContract } =
  createMockEthers();

let mintNFT;

beforeAll(() => {
  if (typeof globalThis.Bun === 'undefined') {
    jest.resetModules();
    jest.doMock('ethers', () => mockEthers);
    ({ mintNFT } = require('../dist/nft/index'));
  } else {
    const targetPath = require.resolve('../dist/nft/index');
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
    ({ mintNFT } = mod.exports);
  }
});

const BASE = {
  rpcUrl: 'http://localhost:8545',
  privateKey: '0x' + 'a'.repeat(64),
  contractAddress: '0x' + 'c'.repeat(40),
};

beforeEach(() => {
  mockGetCode.mockReset().mockResolvedValue('0x6080');
  mockMint.mockClear().mockResolvedValue({
    hash: '0xminthash',
    wait: jest.fn().mockResolvedValue({ blockNumber: 5 }),
  });
  mockSafeMint.mockClear().mockResolvedValue({
    hash: '0xsafehash',
    wait: jest.fn().mockResolvedValue({ blockNumber: 6 }),
  });
});

describe('mintNFT() — validation', () => {
  it.each(['rpcUrl', 'privateKey', 'contractAddress'])(
    'throws when %s is missing',
    async (key) => {
      const opts = { ...BASE };
      delete opts[key];
      await expect(mintNFT(opts)).rejects.toThrow(new RegExp(key));
    }
  );
});

describe('mintNFT() — contract existence', () => {
  it('refuses to mint when the address has no contract code', async () => {
    mockGetCode.mockResolvedValue('0x');
    await expect(mintNFT({ ...BASE, tokenId: 1n })).rejects.toThrow(
      /No contract found at 0xc+/
    );
    expect(mockMint).not.toHaveBeenCalled();
  });

  it('checks the code at the given contract address', async () => {
    await mintNFT({ ...BASE, tokenId: 1n });
    expect(mockGetCode).toHaveBeenCalledWith(BASE.contractAddress);
  });
});

describe('mintNFT() — function selection', () => {
  it('uses mint(to, tokenId) when only tokenId is given', async () => {
    const res = await mintNFT({ ...BASE, to: '0xTo', tokenId: 7n });
    expect(mockMint).toHaveBeenCalledWith('0xTo', 7n, {});
    expect(res.txHash).toBe('0xminthash');
  });

  it('uses safeMint(to, tokenURI) when only tokenURI is given', async () => {
    await mintNFT({ ...BASE, to: '0xTo', tokenURI: 'ipfs://x' });
    expect(mockSafeMint).toHaveBeenCalledWith('0xTo', 'ipfs://x', {});
  });

  it('defaults the recipient to the signer address', async () => {
    await mintNFT({ ...BASE, tokenId: 1n });
    expect(mockMint).toHaveBeenCalledWith('0xSignerAddress', 1n, {});
  });

  it('honours an explicit functionName', async () => {
    await mintNFT({ ...BASE, to: '0xTo', functionName: 'mint' });
    expect(mockMint).toHaveBeenCalledWith('0xTo', {});
  });

  it('returns the receipt from tx.wait()', async () => {
    const res = await mintNFT({ ...BASE, tokenId: 1n });
    expect(res.receipt).toMatchObject({ blockNumber: 5 });
  });

  it('rejects when both tokenId and tokenURI are given (no matching default overload)', async () => {
    await expect(
      mintNFT({ ...BASE, to: '0xTo', tokenId: 1n, tokenURI: 'ipfs://x' })
    ).rejects.toThrow(/mint\(address,uint256,string\)/);
  });

  it('rejects when neither tokenId, tokenURI, nor functionName are given', async () => {
    await expect(mintNFT({ ...BASE, to: '0xTo' })).rejects.toThrow(
      /Provide --id .* or --uri/
    );
  });

  it('supports tokenId: 0n (falsy but valid)', async () => {
    await mintNFT({ ...BASE, to: '0xTo', tokenId: 0n });
    expect(mockMint).toHaveBeenCalledWith('0xTo', 0n, {});
  });

  it('passes both tokenId and tokenURI when explicit functionName is given', async () => {
    await mintNFT({
      ...BASE,
      to: '0xTo',
      functionName: 'mint',
      tokenId: 5n,
      tokenURI: 'ipfs://meta',
    });
    expect(mockMint).toHaveBeenCalledWith('0xTo', 5n, 'ipfs://meta', {});
  });
});

describe('mintNFT() — overrides, custom ABI & errors', () => {
  it('forwards gasLimit, maxFeePerGas, and maxPriorityFeePerGas overrides', async () => {
    await mintNFT({
      ...BASE,
      tokenId: 1n,
      gasLimit: 250000,
      maxFeePerGas: '20',
      maxPriorityFeePerGas: '2',
    });
    expect(mockMint).toHaveBeenCalledWith('0xSignerAddress', 1n, {
      gasLimit: 250000,
      maxFeePerGas: 20_000_000_000n,
      maxPriorityFeePerGas: 2_000_000_000n,
    });
  });

  it('uses custom ABI when provided', async () => {
    const customAbi = ['function customMint(address to) public'];
    await mintNFT({
      ...BASE,
      abi: customAbi,
      functionName: 'mint',
    });
    expect(MockContract).toHaveBeenCalledWith(
      BASE.contractAddress,
      customAbi,
      expect.anything()
    );
  });

  it.each([null, ''])(
    'refuses to mint when getCode returns %p',
    async (emptyCode) => {
      mockGetCode.mockResolvedValueOnce(emptyCode);
      await expect(mintNFT({ ...BASE, tokenId: 1n })).rejects.toThrow(
        /No contract found/
      );
      expect(mockMint).not.toHaveBeenCalled();
    }
  );

  it('propagates contract revert errors', async () => {
    mockMint.mockRejectedValueOnce(
      new Error('execution reverted: Max supply reached')
    );
    await expect(mintNFT({ ...BASE, tokenId: 1n })).rejects.toThrow(
      /Max supply reached/
    );
  });

  it('propagates tx.wait(1) errors', async () => {
    mockMint.mockResolvedValueOnce({
      hash: '0xminthash',
      wait: jest.fn().mockRejectedValueOnce(new Error('receipt timeout')),
    });
    await expect(mintNFT({ ...BASE, tokenId: 1n })).rejects.toThrow(
      /receipt timeout/
    );
  });
});

describe('mintNFT() — policy & dryRun', () => {
  it('blocks disallowed contract address via policy before calling mint', async () => {
    await expect(
      mintNFT({
        ...BASE,
        tokenId: 1n,
        policy: { allowedRecipients: ['0x' + '1'.repeat(40)] },
      })
    ).rejects.toThrow(/allowedRecipients/);
    expect(mockMint).not.toHaveBeenCalled();
  });

  it('returns simulation result without calling mint when dryRun is true', async () => {
    const signer = {
      address: '0xSignerAddress',
      getAddress: jest.fn(async () => '0xSignerAddress'),
      sendTransaction: jest.fn(),
      provider: {
        getCode: jest.fn(async () => '0x6080'),
        getNetwork: jest.fn(async () => ({ chainId: 31337n })),
        call: jest.fn(async () => '0x'),
        estimateGas: jest.fn(async () => 85000n),
      },
    };
    const res = await mintNFT({
      signer,
      contractAddress: BASE.contractAddress,
      tokenId: 1n,
      dryRun: true,
    });
    expect(res.dryRun).toBe(true);
    expect(res.txHash).toBe('');
    expect(res.simulation.ok).toBe(true);
    expect(mockMint).not.toHaveBeenCalled();
  });

  it('throws VX_CONTRACT_NOT_FOUND when contract code is missing', async () => {
    mockGetCode.mockResolvedValueOnce('0x');
    await expect(mintNFT({ ...BASE, tokenId: 1n })).rejects.toMatchObject({
      code: 'VX_CONTRACT_NOT_FOUND',
    });
  });

  it('throws VX_SIMULATION_FAILED when policy.simulateBeforeSend fails', async () => {
    const signer = {
      address: '0xSignerAddress',
      getAddress: jest.fn(async () => '0xSignerAddress'),
      sendTransaction: jest.fn(),
      provider: {
        getCode: jest.fn(async () => '0x6080'),
        getNetwork: jest.fn(async () => ({ chainId: 31337n })),
        call: jest.fn(async () => {
          throw new Error('execution reverted: sold out');
        }),
        estimateGas: jest.fn(),
      },
    };
    await expect(
      mintNFT({
        signer,
        contractAddress: BASE.contractAddress,
        tokenId: 1n,
        policy: { simulateBeforeSend: true },
      })
    ).rejects.toMatchObject({ code: 'VX_SIMULATION_FAILED' });
    expect(mockMint).not.toHaveBeenCalled();
  });

  it('rejects disallowed chainId and respects custom confirmations', async () => {
    const signer = {
      address: '0xSignerAddress',
      getAddress: jest.fn(async () => '0xSignerAddress'),
      sendTransaction: jest.fn(),
      provider: {
        getCode: jest.fn(async () => '0x6080'),
        getNetwork: jest.fn(async () => ({ chainId: 1n })),
      },
    };
    await expect(
      mintNFT({
        signer,
        contractAddress: BASE.contractAddress,
        tokenId: 1n,
        policy: { allowedChainIds: [31337] },
      })
    ).rejects.toMatchObject({ code: 'VX_POLICY_DENIED' });

    const waitFn = jest.fn().mockResolvedValue({ blockNumber: 88 });
    mockMint.mockResolvedValueOnce({ hash: '0xconf', wait: waitFn });
    await mintNFT({ ...BASE, tokenId: 2n, confirmations: 2 });
    expect(waitFn).toHaveBeenCalledWith(2);
  });
});
