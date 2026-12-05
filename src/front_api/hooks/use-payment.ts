import { useState, useCallback } from 'react';
import type {
  PaymentOptions,
  PaymentResult,
  PaymentState,
} from '../../types/payment';
import { payViaApi, payViaRpc, payViaWallet } from '../rpc-payment';

function resolveDefaultMode(opts: PaymentOptions) {
  if (opts.mode) return opts.mode;
  if (opts.rpcUrl) return 'rpc';
  if (
    typeof window !== 'undefined' &&
    (window as { ethereum?: unknown }).ethereum
  ) {
    return 'wallet';
  }
  return 'rpc';
}

/**
 * React hook that returns an async function to execute a cryptocurrency payment.
 *
 * @example
 * ```tsx
 * const { pay, state } = usePayment();
 * await pay({ to: '0x...', amount: '0.01', mode: 'rpc', rpcUrl: 'http://localhost:8545' });
 * ```
 */
export function usePayment() {
  const [state, setState] = useState<PaymentState>({ status: 'idle' });

  const pay = useCallback(
    async (opts: PaymentOptions): Promise<PaymentResult> => {
      setState({ status: 'pending' });
      try {
        const mode = resolveDefaultMode(opts);
        let result: PaymentResult;
        if (mode === 'wallet') {
          result = await payViaWallet(opts.to, opts.amount);
        } else if (mode === 'rpc') {
          result = await payViaRpc(opts.to, opts.amount, opts.rpcUrl);
        } else {
          result = await payViaApi(
            opts.to,
            opts.amount,
            opts.currency ?? 'ETH',
            opts.apiEndpoint ?? '/api/pay',
            opts.rpcUrl
          );
        }
        setState({
          status: 'success',
          txHash: result.txHash,
          receipt: result.receipt,
        });
        return result;
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        setState({ status: 'error', error });
        throw error;
      }
    },
    []
  );

  return { pay, state };
}
