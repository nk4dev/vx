/**
 * Standard EVM chain adapter and multi-chain registry for VX3 SDK.
 * Kept free of Node.js built-ins so browser ESM bundles stay clean.
 */
import { getBalanceWei, getBlockNumber, getGasFees } from '../data';
import { VxError } from '../errors';
import type { VxHooks, VxLogger } from '../logger';
import { sendPayment } from '../../payment';
import type { ChainAdapter, ChainPaymentRequest } from './types';

export interface EvmChainAdapterOptions {
  id: string;
  name?: string;
  chainId?: number;
  rpcUrl: string;
  fallbackUrls?: string[];
  logger?: VxLogger;
  hooks?: VxHooks;
}

/**
 * Create a standard EVM {@link ChainAdapter} backed by VX3 data/payment APIs.
 */
export function createEvmChainAdapter(
  options: EvmChainAdapterOptions
): ChainAdapter {
  if (!options.id || !options.id.trim()) {
    throw new VxError('VX_INVALID_ARGUMENT', 'Chain adapter id is required');
  }
  if (!options.rpcUrl || !options.rpcUrl.trim()) {
    throw new VxError('VX_INVALID_ARGUMENT', 'Chain adapter rpcUrl is required');
  }

  return {
    id: options.id,
    name: options.name ?? options.id,
    family: 'evm',
    chainId: options.chainId,
    rpcUrl: options.rpcUrl,
    getBlockNumber: () => getBlockNumber(options.rpcUrl),
    getBalanceWei: (address: string) => getBalanceWei(options.rpcUrl, address),
    getGasFees: () => getGasFees(options.rpcUrl),
    sendPayment: async (req: ChainPaymentRequest) => {
      const res = await sendPayment({
        rpcUrl: options.rpcUrl,
        signer: req.signer,
        to: req.to,
        amountEth: req.amountEth,
        policy: req.policy,
        dryRun: req.dryRun,
        confirmations: req.confirmations,
        logger: req.logger ?? options.logger,
        hooks: req.hooks ?? options.hooks,
      });
      return {
        txHash: res.txHash,
        blockNumber: res.receipt?.blockNumber ?? null,
        dryRun: res.dryRun,
      };
    },
  };
}

/**
 * In-memory registry mapping chain IDs/names to {@link ChainAdapter} instances.
 */
export class ChainRegistry {
  private readonly adapters = new Map<string, ChainAdapter>();

  register(adapter: ChainAdapter): this {
    this.adapters.set(adapter.id, adapter);
    return this;
  }

  get(id: string): ChainAdapter | undefined {
    return this.adapters.get(id);
  }

  require(id: string): ChainAdapter {
    const adapter = this.adapters.get(id);
    if (!adapter) {
      throw new VxError(
        'VX_UNSUPPORTED_CHAIN',
        `No chain adapter registered for "${id}"`,
        { details: { chain: id } }
      );
    }
    return adapter;
  }

  has(id: string): boolean {
    return this.adapters.has(id);
  }

  list(): ChainAdapter[] {
    return Array.from(this.adapters.values());
  }

  remove(id: string): boolean {
    return this.adapters.delete(id);
  }
}
