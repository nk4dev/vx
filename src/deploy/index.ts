import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  ContractFactory,
  JsonRpcProvider,
  Wallet,
  parseEther,
  parseUnits,
  type InterfaceAbi,
  type Signer,
} from 'ethers';
import { loadCompilerConfig } from '../core/config';
import { VxError } from '../core/errors';
import { safeInvokeHook } from '../core/logger';
import {
  simulateTransaction,
  validateTxPolicy,
  type SimulationProvider,
} from '../core/policy';
import type { SimulateResult } from '../types/signer';
import type {
  ContractArtifactInput,
  DeployContractOptions,
  DeployContractResult,
  DeploymentRecord,
  LoadedArtifact,
} from '../types/deploy';

const DEFAULT_ARTIFACT_DIR = 'artifacts/vxc';
const DEFAULT_DEPLOYMENTS_DIR = 'deployments';

function normalizeBytecode(raw: unknown, label: string): string {
  let hex: string | undefined;
  if (typeof raw === 'string') {
    hex = raw.trim();
  } else if (
    raw &&
    typeof raw === 'object' &&
    'object' in raw &&
    typeof (raw as { object?: unknown }).object === 'string'
  ) {
    hex = (raw as { object: string }).object.trim();
  }

  if (!hex) {
    throw new Error(`Artifact "${label}" is missing bytecode.`);
  }
  const normalized = hex.startsWith('0x') ? hex : `0x${hex}`;
  if (normalized === '0x' || !/^0x[0-9a-fA-F]+$/.test(normalized)) {
    throw new Error(`Artifact "${label}" contains invalid or empty bytecode.`);
  }
  return normalized;
}

function normalizeArtifactObject(
  input: ContractArtifactInput,
  fallbackName: string,
  sourcePath?: string
): LoadedArtifact {
  if (!Array.isArray(input.abi)) {
    throw new Error(`Artifact "${fallbackName}" is missing a valid ABI array.`);
  }
  const bytecode = normalizeBytecode(input.bytecode, fallbackName);
  const contractName =
    typeof input.contractName === 'string' && input.contractName.trim()
      ? input.contractName.trim()
      : fallbackName;

  return {
    contractName,
    abi: input.abi as InterfaceAbi,
    bytecode,
    sourcePath,
  };
}

/**
 * Load a VXC or Hardhat/Foundry style contract artifact from disk.
 */
export function loadArtifact(
  artifactOrName: string,
  options: { outDir?: string; cwd?: string } = {}
): LoadedArtifact {
  const cwd = options.cwd ?? process.cwd();
  const trimmed = artifactOrName.trim();
  if (!trimmed) {
    throw new Error('Artifact path or contract name is required.');
  }

  const directPath = path.resolve(cwd, trimmed);
  let targetPath: string;
  if (trimmed.endsWith('.json') || fs.existsSync(directPath)) {
    targetPath = directPath;
  } else {
    const outDir =
      options.outDir ??
      loadCompilerConfig({ optional: true })?.outDir ??
      DEFAULT_ARTIFACT_DIR;
    targetPath = path.resolve(cwd, outDir, `${trimmed}.json`);
  }

  if (!fs.existsSync(targetPath)) {
    throw new Error(`Artifact not found: ${targetPath}`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(targetPath, 'utf-8'));
  } catch (err) {
    throw new Error(
      `Failed to parse artifact ${targetPath}: ${(err as Error).message}`
    );
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Invalid artifact JSON at ${targetPath}`);
  }

  const fallbackName = path.basename(targetPath, path.extname(targetPath));
  return normalizeArtifactObject(
    parsed as ContractArtifactInput,
    fallbackName,
    targetPath
  );
}

/**
 * Save deployment metadata to `<dir>/<chainId>/<contractName>.json`.
 */
export function saveDeployment(
  result: DeployContractResult,
  options: { dir?: string; cwd?: string } = {}
): string {
  const cwd = options.cwd ?? process.cwd();
  const dir = options.dir ?? DEFAULT_DEPLOYMENTS_DIR;
  const outPath = path.resolve(
    cwd,
    dir,
    String(result.chainId),
    `${result.contractName}.json`
  );
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const record: DeploymentRecord = {
    contractName: result.contractName,
    address: result.address,
    txHash: result.txHash,
    blockNumber: result.blockNumber,
    chainId: result.chainId,
    deployer: result.deployer,
    deployedAt: new Date().toISOString(),
    abi: result.abi,
  };
  fs.writeFileSync(outPath, `${JSON.stringify(record, null, 2)}\n`, 'utf-8');
  return outPath;
}

/**
 * Load previously saved deployment metadata, or `null` if not found.
 */
export function loadDeployment(
  contractName: string,
  chainId: number,
  options: { dir?: string; cwd?: string } = {}
): DeploymentRecord | null {
  const cwd = options.cwd ?? process.cwd();
  const dir = options.dir ?? DEFAULT_DEPLOYMENTS_DIR;
  const filePath = path.resolve(
    cwd,
    dir,
    String(chainId),
    `${contractName}.json`
  );
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as DeploymentRecord;
  } catch (err) {
    throw new Error(
      `Failed to parse deployment record ${filePath}: ${(err as Error).message}`
    );
  }
}

/**
 * Deploy a compiled smart contract (VXC or Hardhat/Foundry artifact) using ethers v6.
 */
export async function deployContract(
  opts: DeployContractOptions
): Promise<DeployContractResult> {
  if (!opts.artifact) {
    throw new Error('artifact is required');
  }

  const artifact: LoadedArtifact =
    typeof opts.artifact === 'string'
      ? loadArtifact(opts.artifact, { outDir: opts.artifactDir, cwd: opts.cwd })
      : normalizeArtifactObject(opts.artifact, opts.artifact.contractName ?? 'Contract');

  let signer: Signer;
  if (opts.signer) {
    if (!opts.signer.provider) {
      throw new Error('Provided signer must be connected to a provider.');
    }
    signer = opts.signer;
  } else {
    if (!opts.rpcUrl) throw new Error('rpcUrl is required');
    if (!opts.privateKey) throw new Error('privateKey is required');
    const provider = new JsonRpcProvider(opts.rpcUrl);
    signer = new Wallet(opts.privateKey, provider);
  }

  const provider = signer.provider!;
  const simProvider = provider as unknown as SimulationProvider;
  const valueWei = opts.value !== undefined ? parseEther(opts.value) : 0n;
  let chainId: number | null = null;
  if (
    opts.policy?.allowedChainIds &&
    opts.policy.allowedChainIds.length > 0 &&
    simProvider.getNetwork
  ) {
    const net = await simProvider.getNetwork();
    chainId = Number(net.chainId);
  }

  validateTxPolicy({ valueWei, chainId }, opts.policy);

  const overrides: Record<string, unknown> = {};
  if (opts.gasLimit !== undefined) overrides.gasLimit = opts.gasLimit;
  if (opts.maxFeePerGas !== undefined) {
    overrides.maxFeePerGas = parseUnits(opts.maxFeePerGas, 'gwei');
  }
  if (opts.maxPriorityFeePerGas !== undefined) {
    overrides.maxPriorityFeePerGas = parseUnits(
      opts.maxPriorityFeePerGas,
      'gwei'
    );
  }
  if (opts.value !== undefined) {
    overrides.value = valueWei;
  }

  const factory = new ContractFactory(artifact.abi, artifact.bytecode, signer);
  const args = opts.args ?? [];
  const hasOverrides = Object.keys(overrides).length > 0;

  const shouldDryRun = Boolean(opts.dryRun || opts.policy?.dryRun);
  safeInvokeHook(opts.hooks?.onBeforeTx, {
    kind: 'deploy',
    valueWei,
    chainId,
    dryRun: shouldDryRun,
  });
  let simulation: SimulateResult | undefined;
  if (shouldDryRun || opts.policy?.simulateBeforeSend) {
    const deployTx = await factory.getDeployTransaction(
      ...args,
      ...(hasOverrides ? [overrides] : [])
    );
    simulation = await simulateTransaction(simProvider, deployTx);
    if (shouldDryRun) {
      const deployer = await signer.getAddress();
      return {
        contractName: artifact.contractName,
        address: '',
        txHash: '',
        blockNumber: null,
        chainId: simulation.chainId ?? chainId ?? 0,
        deployer,
        abi: artifact.abi,
        receipt: null,
        dryRun: true,
        simulation,
      };
    }
    if (!simulation.ok) {
      throw new VxError(
        'VX_SIMULATION_FAILED',
        `Deployment simulation failed: ${simulation.revertReason ?? 'unknown reason'}`,
        { retryable: false, details: { contractName: artifact.contractName } }
      );
    }
  }

  const contract = await factory.deploy(
    ...args,
    ...(hasOverrides ? [overrides] : [])
  );
  await contract.waitForDeployment();

  const deployTx = contract.deploymentTransaction();
  const confirmations = opts.confirmations ?? 1;
  const receipt = deployTx ? await deployTx.wait(confirmations) : null;
  const address = await contract.getAddress();
  const network = await provider.getNetwork();
  const deployer = await signer.getAddress();
  const txHash = deployTx?.hash ?? receipt?.hash ?? '';

  const result: DeployContractResult = {
    contractName: artifact.contractName,
    address,
    txHash,
    blockNumber: receipt?.blockNumber ?? null,
    chainId: Number(network.chainId),
    deployer,
    abi: artifact.abi,
    receipt,
  };

  if (opts.save) {
    result.deploymentPath = saveDeployment(result, {
      dir: opts.deploymentsDir,
      cwd: opts.cwd,
    });
  }

  return result;
}

export default {
  deployContract,
  loadArtifact,
  saveDeployment,
  loadDeployment,
};
