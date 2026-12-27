/**
 * Multi-chain adapter and Account Abstraction (ERC-4337) plugin boundaries.
 * Kept free of Node.js built-ins so browser ESM bundles stay clean.
 */
import type { GasFees } from '../data';
import type { VxHooks, VxLogger } from '../logger';
import type { TxPolicy, VxSigner } from '../../types/signer';

export type ChainFamily = 'evm' | 'svm' | 'custom';

export interface ChainPaymentRequest {
  to: string;
  amountEth: string;
  signer: VxSigner;
  policy?: TxPolicy;
  dryRun?: boolean;
  confirmations?: number;
  logger?: VxLogger;
  hooks?: VxHooks;
}

export interface ChainPaymentResponse {
  txHash: string;
  blockNumber: number | null;
  dryRun?: boolean;
}

/**
 * Unified interface implemented by chain adapters (EVM standard, future non-EVM).
 */
export interface ChainAdapter {
  readonly id: string;
  readonly name: string;
  readonly family: ChainFamily;
  readonly chainId?: number;
  readonly rpcUrl: string;
  getBlockNumber(): Promise<number>;
  getBalanceWei(address: string): Promise<bigint>;
  getGasFees(): Promise<GasFees>;
  sendPayment?(req: ChainPaymentRequest): Promise<ChainPaymentResponse>;
}

/**
 * Reserved ERC-4337 / Smart Account UserOperation shape.
 */
export interface UserOperationInput {
  sender: string;
  nonce: bigint;
  callData: string;
  callGasLimit?: bigint;
  verificationGasLimit?: bigint;
  preVerificationGas?: bigint;
  maxFeePerGas?: bigint;
  maxPriorityFeePerGas?: bigint;
  paymasterAndData?: string;
  signature?: string;
}

export interface PaymasterSponsorResult {
  paymasterAndData: string;
  callGasLimit?: bigint;
  verificationGasLimit?: bigint;
  preVerificationGas?: bigint;
}

/**
 * Plugin boundary for ERC-4337 Paymasters sponsoring gas for UserOperations.
 */
export interface PaymasterClient {
  sponsorUserOperation(
    userOp: UserOperationInput,
    chainId: number
  ): Promise<PaymasterSponsorResult>;
}

/**
 * Plugin boundary for ERC-4337 Smart Account signers (supports batch execution).
 */
export interface SmartAccountSigner extends VxSigner {
  readonly entryPoint?: string;
  sendBatch?(
    calls: Array<{ to: string; value?: bigint; data?: string }>
  ): Promise<{ txHash: string }>;
}
