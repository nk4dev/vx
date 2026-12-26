import { jsonRpcCall } from '../core/rpc/client';
import { ethToWeiHex } from './amount';
import { DEFAULT_BROWSER_RPC_URL } from './gas';
import type { PaymentResult } from '../types/payment';

/** Parse an API response body, tolerating empty / non-JSON bodies. */
async function readJson(resp: Response): Promise<{
  error?: string;
  txHash?: string;
  receipt?: Record<string, unknown>;
}> {
  const text = await resp.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return {};
  }
}

/**
 * Send ETH directly to an EVM JSON-RPC node (`eth_accounts` + `eth_sendTransaction`).
 * Works with local dev nodes (Hardhat / Anvil on http://localhost:8545) without `vx3 api`.
 */
export async function payViaRpc(
  to: string,
  amount: string,
  rpcUrl?: string
): Promise<PaymentResult> {
  const url = rpcUrl?.trim() || DEFAULT_BROWSER_RPC_URL;
  const accounts = await jsonRpcCall<string[]>(url, 'eth_accounts');
  if (!accounts?.length) {
    throw new Error(`No unlocked accounts available on RPC node (${url})`);
  }

  const valueHex = ethToWeiHex(amount);
  const txHash = await jsonRpcCall<string>(url, 'eth_sendTransaction', [
    { from: accounts[0], to, value: valueHex },
  ]);

  return { txHash };
}

/**
 * Send ETH directly through the browser wallet (`window.ethereum`).
 */
export async function payViaWallet(
  to: string,
  amount: string
): Promise<PaymentResult> {
  const ethereum = (globalThis as Record<string, unknown>).ethereum as
    | {
        request: (a: {
          method: string;
          params?: unknown[];
        }) => Promise<unknown>;
      }
    | undefined;

  if (!ethereum) {
    throw new Error(
      'No wallet provider found. Please install MetaMask or a compatible wallet.'
    );
  }

  const accounts = (await ethereum.request({
    method: 'eth_requestAccounts',
  })) as string[];
  if (!accounts?.length) throw new Error('No accounts available.');

  const valueHex = ethToWeiHex(amount);

  const txHash = (await ethereum.request({
    method: 'eth_sendTransaction',
    params: [{ from: accounts[0], to, value: valueHex }],
  })) as string;

  return { txHash };
}

/**
 * Send a payment via the backend API (`/api/pay` by default).
 */
export async function payViaApi(
  to: string,
  amount: string,
  currency: string,
  apiEndpoint: string,
  rpcUrl?: string
): Promise<PaymentResult> {
  const resp = await fetch(apiEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ to, amountEth: amount, rpcUrl, currency }),
  });
  const data = await readJson(resp);
  if (!resp.ok) {
    throw new Error(
      data.error ?? `Payment API request failed (${resp.status})`
    );
  }
  if (!data.txHash) throw new Error('Payment API returned no txHash');
  return { txHash: data.txHash, receipt: data.receipt };
}
