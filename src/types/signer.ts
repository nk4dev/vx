import type { TransactionRequest, TransactionResponse } from 'ethers';

/**
 * Minimal signer interface accepted by VX3 write APIs.
 * Compatible with `ethers.Signer` as well as custom KMS/HSM/AA signers.
 */
export interface VxSigner {
  getAddress(): Promise<string>;
  sendTransaction(tx: TransactionRequest): Promise<TransactionResponse>;
  provider?: {
    call?(tx: TransactionRequest): Promise<string>;
    estimateGas?(tx: TransactionRequest): Promise<bigint>;
    getNetwork?(): Promise<{ chainId: bigint | number }>;
    getCode?(address: string): Promise<string>;
  } | null;
}

/**
 * Pre-flight guardrail policy checked before signing or broadcasting a transaction.
 */
export interface TxPolicy {
  /** Case-insensitive allowlist of recipient / contract addresses. */
  allowedRecipients?: string[];
  /** Maximum value (in wei) allowed for a single transaction. */
  maxAmountWei?: bigint;
  /** Allowed EVM chain IDs. */
  allowedChainIds?: number[];
  /** Require an `eth_call` + `estimateGas` simulation before sending. */
  simulateBeforeSend?: boolean;
  /** When true, simulate only and never sign or broadcast. */
  dryRun?: boolean;
}

/**
 * Result of a pre-flight transaction simulation.
 */
export interface SimulateResult {
  ok: boolean;
  gasEstimate: bigint | null;
  revertReason?: string;
  chainId: number | null;
}
