'use strict';

jest.mock('ethers', () => {
  const mockMint = jest.fn();
  const mockSafeMint = jest.fn();
  const mockGetCode = jest.fn();
  const MockContract = jest.fn().mockImplementation(() => ({
    mint: mockMint,
    safeMint: mockSafeMint,
    'mint(address,uint256)': mockMint,
    'safeMint(address,string)': mockSafeMint,
  }));
  MockContract.__mint = mockMint;
  MockContract.__safeMint = mockSafeMint;
  MockContract.__getCode = mockGetCode;
  return {
    JsonRpcProvider: jest.fn().mockImplementation(() => ({
      getCode: mockGetCode,
    })),
    Wallet: jest
      .fn()
      .mockImplementation(() => ({ address: '0xSignerAddress' })),
    Contract: MockContract,
    parseUnits: jest.fn((v) => BigInt(v) * 1000000000n),
  };
});

const { mintNFT } = require('../dist/nft/index');
const { Contract } = require('ethers');
const mint = Contract.__mint;
const safeMint = Contract.__safeMint;
const getCode = Contract.__getCode;

const BASE = {
  rpcUrl: 'http://localhost:8545',
  privateKey: '0x' + 'a'.repeat(64),
  contractAddress: '0x' + 'c'.repeat(40),
};

beforeEach(() => {
  getCode.mockReset().mockResolvedValue('0x6080');
  mint.mockClear().mockResolvedValue({
    hash: '0xminthash',
    wait: jest.fn().mockResolvedValue({ blockNumber: 5 }),
  });
  safeMint.mockClear().mockResolvedValue({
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
    getCode.mockResolvedValue('0x');
    await expect(mintNFT({ ...BASE, tokenId: 1n })).rejects.toThrow(
      /No contract found at 0xc+/
    );
    expect(mint).not.toHaveBeenCalled();
  });

  it('checks the code at the given contract address', async () => {
    await mintNFT({ ...BASE, tokenId: 1n });
    expect(getCode).toHaveBeenCalledWith(BASE.contractAddress);
  });
});

describe('mintNFT() — function selection', () => {
  it('uses mint(to, tokenId) when only tokenId is given', async () => {
    const res = await mintNFT({ ...BASE, to: '0xTo', tokenId: 7n });
    expect(mint).toHaveBeenCalledWith('0xTo', 7n, {});
    expect(res.txHash).toBe('0xminthash');
  });

  it('uses safeMint(to, tokenURI) when only tokenURI is given', async () => {
    await mintNFT({ ...BASE, to: '0xTo', tokenURI: 'ipfs://x' });
    expect(safeMint).toHaveBeenCalledWith('0xTo', 'ipfs://x', {});
  });

  it('defaults the recipient to the signer address', async () => {
    await mintNFT({ ...BASE, tokenId: 1n });
    expect(mint).toHaveBeenCalledWith('0xSignerAddress', 1n, {});
  });

  it('honours an explicit functionName', async () => {
    await mintNFT({ ...BASE, to: '0xTo', functionName: 'mint' });
    expect(mint).toHaveBeenCalledWith('0xTo', {});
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
    expect(mint).toHaveBeenCalledWith('0xTo', 0n, {});
  });

  it('passes both tokenId and tokenURI when explicit functionName is given', async () => {
    await mintNFT({
      ...BASE,
      to: '0xTo',
      functionName: 'mint',
      tokenId: 5n,
      tokenURI: 'ipfs://meta',
    });
    expect(mint).toHaveBeenCalledWith('0xTo', 5n, 'ipfs://meta', {});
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
    expect(mint).toHaveBeenCalledWith('0xSignerAddress', 1n, {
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
    expect(Contract).toHaveBeenCalledWith(
      BASE.contractAddress,
      customAbi,
      expect.anything()
    );
  });

  it.each([null, ''])(
    'refuses to mint when getCode returns %p',
    async (emptyCode) => {
      getCode.mockResolvedValueOnce(emptyCode);
      await expect(mintNFT({ ...BASE, tokenId: 1n })).rejects.toThrow(
        /No contract found/
      );
      expect(mint).not.toHaveBeenCalled();
    }
  );

  it('propagates contract revert errors', async () => {
    mint.mockRejectedValueOnce(new Error('execution reverted: Max supply reached'));
    await expect(mintNFT({ ...BASE, tokenId: 1n })).rejects.toThrow(
      /Max supply reached/
    );
  });

  it('propagates tx.wait(1) errors', async () => {
    mint.mockResolvedValueOnce({
      hash: '0xminthash',
      wait: jest.fn().mockRejectedValueOnce(new Error('receipt timeout')),
    });
    await expect(mintNFT({ ...BASE, tokenId: 1n })).rejects.toThrow(
      /receipt timeout/
    );
  });
});
