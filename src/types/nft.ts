import type { Signer, TransactionReceipt } from 'ethers';
import type { VxHooks, VxLogger } from '../core/logger';
import type { SimulateResult, TxPolicy, VxSigner } from './signer';

export interface MintNFTOptions {
  /** RPC endpoint URL (required unless `signer` is provided). */
  rpcUrl?: string;
  /**
   * @deprecated Prefer `signer` (VxSigner / ethers.Signer) to avoid passing raw private keys.
   */
  privateKey?: string;
  /** Connected signer (VxSigner or ethers.Signer). Alternative to `rpcUrl` + `privateKey`. */
  signer?: Signer | VxSigner;
  contractAddress: string;
  /** Recipient address. Defaults to the signer's address. */
  to?: string;
  /** Token ID for mint(address, uint256) style contracts. */
  tokenId?: number | bigint;
  /** Metadata URI for safeMint(address, string) style contracts. */
  tokenURI?: string;
  /** Override the contract function name (default: auto-detected). */
  functionName?: string;
  /** Custom ABI fragments. Defaults to common ERC-721 signatures. */
  abi?: string[];
  gasLimit?: number;
  maxFeePerGas?: string;
  maxPriorityFeePerGas?: string;
  /** Optional block confirmations to wait for (default: 1). */
  confirmations?: number;
  /** Optional pre-flight guardrail policy. */
  policy?: TxPolicy;
  /** When true, simulate only and do not sign or broadcast. */
  dryRun?: boolean;
  /** Optional structured logger. */
  logger?: VxLogger;
  /** Optional lifecycle hooks. */
  hooks?: VxHooks;
}

export interface MintNFTResult {
  txHash: string;
  receipt: TransactionReceipt | null;
  dryRun?: boolean;
  simulation?: SimulateResult;
}
