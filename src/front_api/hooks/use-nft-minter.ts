import { useState, useCallback } from 'react';
import { useWallet } from './use-wallet';
import { multiplyEthToWei, ethToWeiHex, weiToEthString } from '../amount';
import { jsonRpcCall } from '../../core/rpc/client';
import { DEFAULT_BROWSER_RPC_URL } from '../gas';
import type {
  NFTMintOptions,
  NFTMintResult,
  NFTMintState,
} from '../../types/front_components';
import type { Eip1193Provider } from '../../types/wallet';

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

/** Default ERC-721 `mint()` 4-byte selector used when `data` is omitted. */
export const DEFAULT_MINT_SELECTOR = '0x1249c58b';

export function computeTotalEth(
  priceEth: string | undefined,
  quantity: number
): string {
  if (!priceEth || !priceEth.trim()) return '0';
  const qty = Math.floor(quantity);
  if (!Number.isFinite(qty) || qty <= 0) return '0';
  try {
    const totalWei = multiplyEthToWei(priceEth, qty);
    return totalWei <= 0n ? '0' : weiToEthString(totalWei);
  } catch {
    return '0';
  }
}

export async function mintViaApi(
  opts: NFTMintOptions,
  quantity: number,
  fallbackTo?: string | null
): Promise<NFTMintResult> {
  const endpoint = opts.apiEndpoint ?? '/api/nft/mint';
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contractAddress: opts.contractAddress,
      to: opts.to ?? fallbackTo ?? undefined,
      quantity,
      tokenId: opts.tokenId,
      tokenURI: opts.tokenURI,
      rpcUrl: opts.rpcUrl,
    }),
  });
  const data = await readJson(resp);
  if (!resp.ok) {
    throw new Error(
      data.error ?? `NFT mint API request failed (${resp.status})`
    );
  }
  const receiptHash =
    data.receipt && typeof data.receipt.transactionHash === 'string'
      ? data.receipt.transactionHash
      : undefined;
  const txHash = data.txHash ?? receiptHash;
  if (!txHash) {
    throw new Error('NFT mint API returned no txHash');
  }
  return { txHash, quantity, receipt: data.receipt };
}

export async function mintViaRpc(
  opts: NFTMintOptions,
  quantity: number
): Promise<NFTMintResult> {
  const url = opts.rpcUrl?.trim() || DEFAULT_BROWSER_RPC_URL;
  const accounts = await jsonRpcCall<string[]>(url, 'eth_accounts');
  const from = opts.to ?? accounts?.[0];
  if (!from) {
    throw new Error(`No unlocked accounts available on RPC node (${url})`);
  }
  const totalEth = computeTotalEth(opts.priceEth, quantity);
  const valueHex = ethToWeiHex(totalEth);
  const txHash = await jsonRpcCall<string>(url, 'eth_sendTransaction', [
    {
      from,
      to: opts.contractAddress,
      value: valueHex,
      data: opts.data ?? DEFAULT_MINT_SELECTOR,
    },
  ]);
  return { txHash, quantity };
}

export async function mintViaWallet(
  opts: NFTMintOptions,
  quantity: number,
  targetAddress: string
): Promise<NFTMintResult> {
  const eth = (globalThis as { ethereum?: Eip1193Provider }).ethereum ?? null;
  if (!eth) {
    throw new Error('No Ethereum wallet found');
  }

  const totalEth = computeTotalEth(opts.priceEth, quantity);
  const valueHex = ethToWeiHex(totalEth);
  const txHash = (await eth.request({
    method: 'eth_sendTransaction',
    params: [
      {
        from: targetAddress,
        to: opts.contractAddress,
        value: valueHex,
        data: opts.data ?? DEFAULT_MINT_SELECTOR,
      },
    ],
  })) as string;

  return { txHash, quantity };
}

/**
 * React hook for minting NFTs via browser wallet (`window.ethereum`), direct RPC node, or backend API.
 *
 * @example
 * ```tsx
 * const { mint, loading, txHash, error } = useNFTMinter();
 * await mint({ contractAddress: '0x...', priceEth: '0.05', quantity: 1 });
 * ```
 */
export function useNFTMinter() {
  const { address, connect } = useWallet();
  const [state, setState] = useState<NFTMintState>({
    status: 'idle',
    loading: false,
    txHash: null,
    error: null,
  });

  const reset = useCallback(() => {
    setState({
      status: 'idle',
      loading: false,
      txHash: null,
      error: null,
    });
  }, []);

  const mint = useCallback(
    async (opts: NFTMintOptions): Promise<NFTMintResult> => {
      const quantity = Math.max(1, Math.floor(opts.quantity ?? 1));
      const mode = opts.mode ?? 'wallet';

      setState({
        status: 'minting',
        loading: true,
        txHash: null,
        error: null,
      });

      try {
        let result: NFTMintResult;
        if (mode === 'api') {
          result = await mintViaApi(opts, quantity, address);
        } else if (mode === 'rpc') {
          result = await mintViaRpc(opts, quantity);
        } else {
          let targetAddress = opts.to ?? address;
          if (!targetAddress) {
            const res = await connect();
            targetAddress = res.address;
          }
          if (!targetAddress) {
            throw new Error('No wallet account connected');
          }
          result = await mintViaWallet(opts, quantity, targetAddress);
        }

        setState({
          status: 'success',
          loading: false,
          txHash: result.txHash,
          error: null,
        });
        return result;
      } catch (err: unknown) {
        const errorObj =
          err instanceof Error
            ? err
            : new Error(typeof err === 'string' && err ? err : 'Failed to mint NFT');
        setState({
          status: 'error',
          loading: false,
          txHash: null,
          error: errorObj.message,
        });
        throw errorObj;
      }
    },
    [address, connect]
  );

  return {
    mint,
    status: state.status,
    loading: state.loading,
    txHash: state.txHash,
    error: state.error,
    reset,
  };
}
