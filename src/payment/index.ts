import {
  JsonRpcProvider,
  Wallet,
  parseEther,
  parseUnits,
  type Signer,
  type TransactionReceipt,
  type TransactionRequest,
} from 'ethers';
import { VxError, classifyRpcError } from '../core/errors';
import { safeInvokeHook, type VxHooks, type VxLogger } from '../core/logger';
import {
  simulateTransaction,
  validateTxPolicy,
  type SimulationProvider,
} from '../core/policy';
import type { SimulateResult, TxPolicy, VxSigner } from '../types/signer';

export type SendPaymentOptions = {
  /** RPC endpoint URL (required unless `signer` is provided). */
  rpcUrl?: string;
  /**
   * @deprecated Prefer `signer` (VxSigner / ethers.Signer) to avoid passing raw private keys.
   */
  privateKey?: string;
  /** Connected signer (VxSigner or ethers.Signer). Alternative to `rpcUrl` + `privateKey`. */
  signer?: Signer | VxSigner;
  to: string; // recipient address
  from?: string; // sender address (optional)
  amountEth: string; // amount in ETH (string like "0.01")
  maxPriorityFeePerGas?: string; // gwei as string
  maxFeePerGas?: string; // gwei as string
  gasLimit?: number;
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
};

export type SendPaymentResult = {
  txHash: string;
  receipt: TransactionReceipt | null;
  dryRun?: boolean;
  simulation?: SimulateResult;
};

function gweiToWei(gwei?: string): bigint | undefined {
  return gwei ? parseUnits(gwei, 'gwei') : undefined;
}

export async function sendPayment(
  opts: SendPaymentOptions
): Promise<SendPaymentResult> {
  if (!opts.to) throw new VxError('VX_INVALID_ARGUMENT', 'to (recipient) is required');
  if (!opts.amountEth) throw new VxError('VX_INVALID_ARGUMENT', 'amountEth is required');

  let activeSigner: Signer | VxSigner;
  let provider: SimulationProvider | null = null;
  if (opts.signer) {
    activeSigner = opts.signer;
    provider = (opts.signer.provider as SimulationProvider | null | undefined) ?? null;
  } else {
    if (!opts.rpcUrl) throw new VxError('VX_INVALID_ARGUMENT', 'rpcUrl is required');
    if (!opts.privateKey) throw new VxError('VX_INVALID_ARGUMENT', 'privateKey is required');
    const jsonProvider = new JsonRpcProvider(opts.rpcUrl);
    provider = jsonProvider;
    activeSigner = new Wallet(opts.privateKey, jsonProvider);
  }

  const valueWei = parseEther(opts.amountEth);
  const tx: TransactionRequest = {
    to: opts.to,
    value: valueWei,
  };

  if (opts.gasLimit) tx.gasLimit = opts.gasLimit;
  if (opts.maxPriorityFeePerGas)
    tx.maxPriorityFeePerGas = gweiToWei(opts.maxPriorityFeePerGas);
  if (opts.maxFeePerGas) tx.maxFeePerGas = gweiToWei(opts.maxFeePerGas);

  let chainId: number | null = null;
  if (opts.policy?.allowedChainIds && opts.policy.allowedChainIds.length > 0 && provider?.getNetwork) {
    const net = await provider.getNetwork();
    chainId = Number(net.chainId);
  }

  validateTxPolicy(
    { to: opts.to, valueWei, chainId },
    opts.policy
  );

  const shouldDryRun = Boolean(opts.dryRun || opts.policy?.dryRun);
  safeInvokeHook(opts.hooks?.onBeforeTx, {
    kind: 'payment',
    to: opts.to,
    valueWei,
    chainId,
    dryRun: shouldDryRun,
  });
  opts.logger?.debug?.('tx.before', {
    kind: 'payment',
    to: opts.to,
    valueWei: valueWei.toString(),
    chainId,
    dryRun: shouldDryRun,
  });
  let simulation: SimulateResult | undefined;
  if (shouldDryRun || opts.policy?.simulateBeforeSend) {
    simulation = await simulateTransaction(provider, tx);
    if (shouldDryRun) {
      return {
        txHash: '',
        receipt: null,
        dryRun: true,
        simulation,
      };
    }
    if (!simulation.ok) {
      const simErr = new VxError(
        'VX_SIMULATION_FAILED',
        `Payment simulation failed: ${simulation.revertReason ?? 'unknown reason'}`,
        { retryable: false, details: { to: opts.to, chainId: simulation.chainId } }
      );
      safeInvokeHook(opts.hooks?.onError, simErr);
      throw simErr;
    }
  }

  try {
    const sent = await activeSigner.sendTransaction(tx);
    safeInvokeHook(opts.hooks?.onTxSubmitted, {
      kind: 'payment',
      txHash: sent.hash,
      chainId,
    });
    const confirmations = opts.confirmations ?? 1;
    const receipt = await sent.wait(confirmations);
    safeInvokeHook(opts.hooks?.onTxConfirmed, {
      kind: 'payment',
      txHash: sent.hash,
      blockNumber: receipt?.blockNumber ?? null,
      confirmations,
    });

    return simulation
      ? { txHash: sent.hash, receipt, simulation }
      : { txHash: sent.hash, receipt };
  } catch (err) {
    safeInvokeHook(opts.hooks?.onError, classifyRpcError(err));
    throw err;
  }
}

export default { sendPayment };
