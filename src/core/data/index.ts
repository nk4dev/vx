import { jsonRpcCall, formatEther, formatUnits } from '../rpc/client';

export async function getBlockNumber(provider: string): Promise<number> {
  const hex = await jsonRpcCall<string>(provider, 'eth_blockNumber');
  return parseInt(hex, 16);
}

/**
 * Get the native token balance of an address in exact wei (`bigint`).
 */
export async function getBalanceWei(
  provider: string,
  address: string
): Promise<bigint> {
  if (!address || address.trim() === '') {
    throw new Error('Invalid address: Address cannot be empty');
  }
  const hex = await jsonRpcCall<string>(provider, 'eth_getBalance', [
    address,
    'latest',
  ]);
  return hex ? BigInt(hex) : 0n;
}

/**
 * Get the native token balance of an address in ETH as a floating-point `number`.
 * Prefer {@link getBalanceWei} when exact precision is required.
 */
export async function getBalance(
  provider: string,
  address: string
): Promise<number> {
  const wei = await getBalanceWei(provider, address);
  return parseFloat(formatEther(wei));
}

/**
 * Gas fee data. Every numeric value is a decimal string (gwei for the `*Gwei`
 * fields, wei for `raw.*`) so the whole object is plain JSON — no BigInt, no
 * custom `toJSON`.
 */
export type GasFees = {
  unit: 'gwei';
  gasPriceGwei?: string;
  maxFeePerGasGwei?: string;
  maxPriorityFeePerGasGwei?: string;
  baseFeePerGasGwei?: string;
  /** Raw values in wei, as decimal strings. */
  raw: {
    gasPrice: string | null;
    maxFeePerGas: string | null;
    maxPriorityFeePerGas: string | null;
    baseFeePerGas: string | null;
  };
};

interface RpcBlockHeader {
  baseFeePerGas?: string | null;
}

/**
 * Get current gas fee data from an EVM RPC.
 * Uses EIP-1559 fields when available and falls back to legacy gasPrice.
 */
export async function getGasFees(provider: string): Promise<GasFees> {
  const [gasPriceHex, priorityHex, latestBlock] = await Promise.all([
    jsonRpcCall<string | null>(provider, 'eth_gasPrice').catch(() => null),
    jsonRpcCall<string | null>(provider, 'eth_maxPriorityFeePerGas').catch(
      () => null
    ),
    jsonRpcCall<RpcBlockHeader | null>(provider, 'eth_getBlockByNumber', [
      'latest',
      false,
    ]).catch(() => null),
  ]);

  const gasPrice = gasPriceHex ? BigInt(gasPriceHex) : null;
  const baseFee = latestBlock?.baseFeePerGas
    ? BigInt(latestBlock.baseFeePerGas)
    : null;
  const maxPriorityFeePerGas = priorityHex
    ? BigInt(priorityHex)
    : baseFee != null
      ? 1_500_000_000n
      : null;
  const maxFeePerGas =
    baseFee != null && maxPriorityFeePerGas != null
      ? baseFee * 2n + maxPriorityFeePerGas
      : null;

  const toGwei = (v: bigint | null) =>
    v != null ? formatUnits(v, 9) : undefined;
  const toWei = (v: bigint | null) => (v != null ? v.toString() : null);

  return {
    unit: 'gwei',
    gasPriceGwei: toGwei(gasPrice),
    maxFeePerGasGwei: toGwei(maxFeePerGas),
    maxPriorityFeePerGasGwei: toGwei(maxPriorityFeePerGas),
    baseFeePerGasGwei: toGwei(baseFee),
    raw: {
      gasPrice: toWei(gasPrice),
      maxFeePerGas: toWei(maxFeePerGas),
      maxPriorityFeePerGas: toWei(maxPriorityFeePerGas),
      baseFeePerGas: toWei(baseFee),
    },
  };
}
