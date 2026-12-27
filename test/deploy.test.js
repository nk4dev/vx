'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const ethers = require('ethers');

const {
  deployContract,
  loadArtifact,
  saveDeployment,
  loadDeployment,
} = require('../dist/deploy/index');

const CLI = path.resolve(__dirname, '../dist/cli.js');
const SAMPLE_ABI = [
  'constructor(uint256 initial)',
  'function value() view returns (uint256)',
];
const SAMPLE_BYTECODE = '0x6080604052';

function makeTmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'vx-deploy-'));
}

describe('loadArtifact()', () => {
  let tmp;
  const origCwd = process.cwd();

  beforeEach(() => {
    tmp = makeTmp();
    process.chdir(tmp);
  });

  afterEach(() => {
    process.chdir(origCwd);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('loads a VXC artifact by contract name from default artifacts/vxc', () => {
    const dir = path.join(tmp, 'artifacts/vxc');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'MyToken.json'),
      JSON.stringify({
        contractName: 'MyToken',
        abi: SAMPLE_ABI,
        bytecode: SAMPLE_BYTECODE,
      })
    );

    const artifact = loadArtifact('MyToken', { cwd: tmp });
    expect(artifact.contractName).toBe('MyToken');
    expect(artifact.bytecode).toBe(SAMPLE_BYTECODE);
    expect(artifact.abi).toEqual(SAMPLE_ABI);
  });

  it('loads a Hardhat/Foundry artifact with { object } bytecode via explicit path', () => {
    const filePath = path.join(tmp, 'Counter.json');
    fs.writeFileSync(
      filePath,
      JSON.stringify({
        abi: SAMPLE_ABI,
        bytecode: { object: '6080604052' },
      })
    );

    const artifact = loadArtifact('./Counter.json', { cwd: tmp });
    expect(artifact.contractName).toBe('Counter');
    expect(artifact.bytecode).toBe(SAMPLE_BYTECODE);
  });

  it('uses compiler.outDir from vx.config.json when resolving by contract name', () => {
    fs.writeFileSync(
      path.join(tmp, 'vx.config.json'),
      JSON.stringify({
        endpoints: [{ host: 'localhost', port: 8545, protocol: 'http', type: 'rpc' }],
        compiler: { outDir: 'custom-build' },
      })
    );
    const dir = path.join(tmp, 'custom-build');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'Custom.json'),
      JSON.stringify({ abi: SAMPLE_ABI, bytecode: SAMPLE_BYTECODE })
    );

    const artifact = loadArtifact('Custom', { cwd: tmp });
    expect(artifact.contractName).toBe('Custom');
  });

  it('rejects missing files, missing ABI, or empty bytecode', () => {
    expect(() => loadArtifact('Missing', { cwd: tmp })).toThrow(/not found/i);

    const badAbi = path.join(tmp, 'BadAbi.json');
    fs.writeFileSync(badAbi, JSON.stringify({ bytecode: SAMPLE_BYTECODE }));
    expect(() => loadArtifact(badAbi, { cwd: tmp })).toThrow(/ABI/i);

    const emptyCode = path.join(tmp, 'EmptyCode.json');
    fs.writeFileSync(emptyCode, JSON.stringify({ abi: SAMPLE_ABI, bytecode: '0x' }));
    expect(() => loadArtifact(emptyCode, { cwd: tmp })).toThrow(/bytecode/i);
  });
});

describe('saveDeployment() / loadDeployment()', () => {
  let tmp;

  beforeEach(() => {
    tmp = makeTmp();
  });

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('persists and reloads deployment metadata keyed by chainId and contractName', () => {
    const savedPath = saveDeployment(
      {
        contractName: 'FileTimestamp',
        address: '0x5FbDB2315678afecb367f032d93F642f64180aa3',
        txHash: '0xabc123',
        blockNumber: 1,
        chainId: 31337,
        deployer: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
        abi: SAMPLE_ABI,
        receipt: null,
      },
      { cwd: tmp }
    );

    expect(fs.existsSync(savedPath)).toBe(true);
    expect(savedPath).toContain(path.join('deployments', '31337', 'FileTimestamp.json'));

    const loaded = loadDeployment('FileTimestamp', 31337, { cwd: tmp });
    expect(loaded).not.toBeNull();
    expect(loaded.address).toBe('0x5FbDB2315678afecb367f032d93F642f64180aa3');
    expect(loaded.deployedAt).toBeDefined();

    expect(loadDeployment('NonExistent', 31337, { cwd: tmp })).toBeNull();
  });
});

describe('deployContract()', () => {
  let tmp;
  let deploySpy;

  beforeEach(() => {
    tmp = makeTmp();
  });

  afterEach(() => {
    if (deploySpy) {
      deploySpy.mockRestore();
      deploySpy = undefined;
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('deploys an inline artifact with a mock signer, passes overrides, and saves record', async () => {
    const receipt = { blockNumber: 42, hash: '0xdef456' };
    const mockContract = {
      waitForDeployment: jest.fn(async () => {}),
      deploymentTransaction: () => ({
        hash: '0xdef456',
        wait: jest.fn(async (confs) => {
          expect(confs).toBe(2);
          return receipt;
        }),
      }),
      getAddress: jest.fn(async () => '0x000000000000000000000000000000000000dEaD'),
    };
    deploySpy = jest
      .spyOn(ethers.ContractFactory.prototype, 'deploy')
      .mockResolvedValue(mockContract);

    const mockSigner = {
      provider: {
        getNetwork: async () => ({ chainId: 31337n }),
      },
      getAddress: async () => '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
    };

    const result = await deployContract({
      artifact: {
        contractName: 'Sample',
        abi: SAMPLE_ABI,
        bytecode: SAMPLE_BYTECODE,
      },
      args: [123],
      signer: mockSigner,
      gasLimit: 500000n,
      maxFeePerGas: '2.5',
      maxPriorityFeePerGas: '1.0',
      value: '0.1',
      confirmations: 2,
      save: true,
      cwd: tmp,
    });

    expect(deploySpy).toHaveBeenCalledTimes(1);
    const callArgs = deploySpy.mock.calls[0];
    expect(callArgs[0]).toBe(123);
    expect(callArgs[1]).toEqual({
      gasLimit: 500000n,
      maxFeePerGas: ethers.parseUnits('2.5', 'gwei'),
      maxPriorityFeePerGas: ethers.parseUnits('1.0', 'gwei'),
      value: ethers.parseEther('0.1'),
    });

    expect(result.contractName).toBe('Sample');
    expect(result.address).toBe('0x000000000000000000000000000000000000dEaD');
    expect(result.txHash).toBe('0xdef456');
    expect(result.blockNumber).toBe(42);
    expect(result.chainId).toBe(31337);
    expect(result.deploymentPath).toBeDefined();
    expect(fs.existsSync(result.deploymentPath)).toBe(true);
  });

  it('validates required options', async () => {
    await expect(deployContract({})).rejects.toThrow(/artifact is required/i);

    await expect(
      deployContract({
        artifact: { abi: SAMPLE_ABI, bytecode: SAMPLE_BYTECODE },
      })
    ).rejects.toThrow(/rpcUrl is required/i);

    await expect(
      deployContract({
        artifact: { abi: SAMPLE_ABI, bytecode: SAMPLE_BYTECODE },
        rpcUrl: 'http://127.0.0.1:8545',
      })
    ).rejects.toThrow(/privateKey is required/i);

    await expect(
      deployContract({
        artifact: { abi: SAMPLE_ABI, bytecode: SAMPLE_BYTECODE },
        signer: { provider: null },
      })
    ).rejects.toThrow(/connected to a provider/i);
  });

  it('rejects deployment violating policy.maxAmountWei before calling factory.deploy', async () => {
    deploySpy = jest.spyOn(ethers.ContractFactory.prototype, 'deploy');
    const mockSigner = {
      provider: {
        getNetwork: async () => ({ chainId: 31337n }),
      },
      getAddress: async () => '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
    };
    await expect(
      deployContract({
        artifact: { contractName: 'Sample', abi: SAMPLE_ABI, bytecode: SAMPLE_BYTECODE },
        signer: mockSigner,
        value: '2.0',
        policy: { maxAmountWei: ethers.parseEther('1.0') },
      })
    ).rejects.toThrow(/maxAmountWei/);
    expect(deploySpy).not.toHaveBeenCalled();
  });

  it('simulates deployment without broadcasting when dryRun is true', async () => {
    deploySpy = jest.spyOn(ethers.ContractFactory.prototype, 'deploy');
    const txSpy = jest
      .spyOn(ethers.ContractFactory.prototype, 'getDeployTransaction')
      .mockResolvedValue({ data: SAMPLE_BYTECODE });
    const mockSigner = {
      provider: {
        getNetwork: async () => ({ chainId: 31337n }),
        call: jest.fn(async () => '0x6080'),
        estimateGas: jest.fn(async () => 120000n),
      },
      getAddress: async () => '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
    };
    const res = await deployContract({
      artifact: { contractName: 'Sample', abi: SAMPLE_ABI, bytecode: SAMPLE_BYTECODE },
      signer: mockSigner,
      dryRun: true,
    });
    txSpy.mockRestore();
    expect(res.dryRun).toBe(true);
    expect(res.address).toBe('');
    expect(res.simulation).toEqual({ ok: true, gasEstimate: 120000n, chainId: 31337 });
    expect(deploySpy).not.toHaveBeenCalled();
  });

  it('rejects disallowed chainId and failed simulateBeforeSend without calling deploy', async () => {
    deploySpy = jest.spyOn(ethers.ContractFactory.prototype, 'deploy');
    const mockSigner = {
      provider: {
        getNetwork: async () => ({ chainId: 1n }),
        call: jest.fn(async () => {
          throw new Error('execution reverted: bad constructor');
        }),
        estimateGas: jest.fn(),
      },
      getAddress: async () => '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
    };

    await expect(
      deployContract({
        artifact: { contractName: 'Sample', abi: SAMPLE_ABI, bytecode: SAMPLE_BYTECODE },
        signer: mockSigner,
        policy: { allowedChainIds: [31337] },
      })
    ).rejects.toMatchObject({ code: 'VX_POLICY_DENIED' });

    const txSpy = jest
      .spyOn(ethers.ContractFactory.prototype, 'getDeployTransaction')
      .mockResolvedValue({ data: SAMPLE_BYTECODE });
    await expect(
      deployContract({
        artifact: { contractName: 'Sample', abi: SAMPLE_ABI, bytecode: SAMPLE_BYTECODE },
        signer: mockSigner,
        policy: { simulateBeforeSend: true },
      })
    ).rejects.toMatchObject({ code: 'VX_SIMULATION_FAILED' });
    txSpy.mockRestore();
    expect(deploySpy).not.toHaveBeenCalled();
  });
});

describe('vx3 deploy CLI', () => {
  it('prints help text for --help', () => {
    const r = spawnSync(process.execPath, [CLI, 'deploy', '--help'], {
      encoding: 'utf-8',
    });
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/Usage: vx3 deploy/);
  });

  it('fails cleanly when a flag value is missing', () => {
    const r = spawnSync(process.execPath, [CLI, 'deploy', 'Foo', '--rpc'], {
      encoding: 'utf-8',
    });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/Missing value for --rpc/);
  });

  it('fails cleanly when PRIVATE_KEY is not provided', () => {
    const tmp = makeTmp();
    try {
      const env = { ...process.env };
      delete env.PRIVATE_KEY;
      const r = spawnSync(
        process.execPath,
        [CLI, 'deploy', 'Foo', '--rpc', 'http://127.0.0.1:8545'],
        { cwd: tmp, env, encoding: 'utf-8' }
      );
      expect(r.status).not.toBe(0);
      expect(r.stderr).toMatch(/missing signer private key/i);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
