import type { TransactionRequest } from 'ethers';
import { VxError, classifyRpcError } from './errors';
import type { SimulateResult, TxPolicy } from '../types/signer';

export interface PolicyCheckParams {
  to?: string;
  valueWei?: bigint;
  chainId?: number | null;
}

/**
 * Validate a candidate transaction against a {@link TxPolicy}.
 * Throws `VxError('VX_POLICY_DENIED')` on the first violation.
 */
export function validateTxPolicy(
  params: PolicyCheckParams,
  policy?: TxPolicy
): void {
  if (!policy) return;

  if (policy.allowedRecipients && policy.allowedRecipients.length > 0) {
    const target = params.to?.toLowerCase();
    const allowed = policy.allowedRecipients.map((a) => a.toLowerCase());
    if (!target || !allowed.includes(target)) {
      throw new VxError(
        'VX_POLICY_DENIED',
        `Recipient "${params.to ?? ''}" is not in policy.allowedRecipients`,
        {
          retryable: false,
          details: { to: params.to ?? null, rule: 'allowedRecipients' },
        }
      );
    }
  }

  if (
    policy.maxAmountWei !== undefined &&
    params.valueWei !== undefined &&
    params.valueWei > policy.maxAmountWei
  ) {
    throw new VxError(
      'VX_POLICY_DENIED',
      `Transaction value ${params.valueWei.toString()} wei exceeds policy.maxAmountWei (${policy.maxAmountWei.toString()} wei)`,
      {
        retryable: false,
        details: {
          valueWei: params.valueWei.toString(),
          maxAmountWei: policy.maxAmountWei.toString(),
          rule: 'maxAmountWei',
        },
      }
    );
  }

  if (policy.allowedChainIds && policy.allowedChainIds.length > 0) {
    if (
      params.chainId === undefined ||
      params.chainId === null ||
      !policy.allowedChainIds.includes(params.chainId)
    ) {
      throw new VxError(
        'VX_POLICY_DENIED',
        `Chain ID ${params.chainId ?? 'unknown'} is not in policy.allowedChainIds`,
        {
          retryable: false,
          details: {
            chainId: params.chainId ?? null,
            allowedChainIds: policy.allowedChainIds,
            rule: 'allowedChainIds',
          },
        }
      );
    }
  }
}

export interface SimulationProvider {
  call?(tx: TransactionRequest): Promise<string>;
  estimateGas?(tx: TransactionRequest): Promise<bigint>;
  getNetwork?(): Promise<{ chainId: bigint | number }>;
  getCode?(address: string): Promise<string>;
}

/**
 * Simulate a transaction using `call` and `estimateGas` without broadcasting.
 */
export async function simulateTransaction(
  provider: SimulationProvider | null | undefined,
  tx: TransactionRequest
): Promise<SimulateResult> {
  let chainId: number | null = null;
  if (provider?.getNetwork) {
    try {
      const net = await provider.getNetwork();
      chainId = Number(net.chainId);
    } catch {
      chainId = null;
    }
  }

  if (!provider) {
    return { ok: true, gasEstimate: null, chainId };
  }

  try {
    if (provider.call) {
      await provider.call(tx);
    }
  } catch (err) {
    const classified = classifyRpcError(err, 'VX_SIMULATION_FAILED');
    return {
      ok: false,
      gasEstimate: null,
      revertReason: classified.message,
      chainId,
    };
  }

  let gasEstimate: bigint | null = null;
  if (provider.estimateGas) {
    try {
      gasEstimate = await provider.estimateGas(tx);
    } catch (err) {
      const classified = classifyRpcError(err, 'VX_SIMULATION_FAILED');
      return {
        ok: false,
        gasEstimate: null,
        revertReason: classified.message,
        chainId,
      };
    }
  }

  return { ok: true, gasEstimate, chainId };
}
