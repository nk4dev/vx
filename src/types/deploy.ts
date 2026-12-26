import type { InterfaceAbi, Signer, TransactionReceipt } from 'ethers';

export interface ContractArtifactInput {
  contractName?: string;
  abi: InterfaceAbi;
  bytecode: string | { object: string };
}

export interface LoadedArtifact {
  contractName: string;
  abi: InterfaceAbi;
  bytecode: string;
  sourcePath?: string;
}

export interface DeployContractOptions {
  /** VXC / Hardhat artifact path, contract name, or inline artifact object. */
  artifact: string | ContractArtifactInput;
  /** Constructor arguments. */
  args?: unknown[];
  /** RPC endpoint URL (required unless `signer` is provided). */
  rpcUrl?: string;
  /** Signer hex private key (required unless `signer` is provided). */
  privateKey?: string;
  /** Connected ethers Signer (alternative to `rpcUrl` + `privateKey`). */
  signer?: Signer;
  /** Directory to search when `artifact` is a contract name (defaults to compiler.outDir or `artifacts/vxc`). */
  artifactDir?: string;
  /** Optional working directory base for artifact / deployment paths. */
  cwd?: string;
  /** Optional transaction overrides. */
  gasLimit?: bigint | number;
  maxFeePerGas?: string; // gwei decimal string
  maxPriorityFeePerGas?: string; // gwei decimal string
  value?: string; // ETH decimal string for payable constructors
  /** Block confirmations to wait for (defaults to 1). */
  confirmations?: number;
  /** Persist deployment metadata to `<deploymentsDir>/<chainId>/<ContractName>.json`. */
  save?: boolean;
  /** Output directory for persisted deployments (defaults to `deployments`). */
  deploymentsDir?: string;
}

export interface DeployContractResult {
  contractName: string;
  address: string;
  txHash: string;
  blockNumber: number | null;
  chainId: number;
  deployer: string;
  abi: InterfaceAbi;
  receipt: TransactionReceipt | null;
  deploymentPath?: string;
}

export interface DeploymentRecord {
  contractName: string;
  address: string;
  txHash: string;
  blockNumber: number | null;
  chainId: number;
  deployer: string;
  deployedAt: string;
  abi: InterfaceAbi;
}
