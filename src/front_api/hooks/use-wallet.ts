import { useState, useEffect, useCallback } from 'react';
import type { BrowserWalletState } from '../../types/front_components';
import type { Eip1193Provider } from '../../types/wallet';

declare global {
  interface Window {
    ethereum?: Eip1193Provider;
  }
}

/** Normalize a numeric or hex chain ID to an EIP-1193 `0x`-prefixed hex string. */
export function toHexChainId(chainId: number | string): string {
  if (typeof chainId === 'string') {
    const trimmed = chainId.trim();
    if (/^0x[0-9a-fA-F]+$/.test(trimmed)) return trimmed.toLowerCase();
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      throw new Error(`Invalid chainId: "${chainId}"`);
    }
    return '0x' + parsed.toString(16);
  }
  if (!Number.isInteger(chainId) || chainId <= 0) {
    throw new Error(`Invalid chainId: ${chainId}`);
  }
  return '0x' + chainId.toString(16);
}

/** Switch the active EIP-1193 wallet network via `wallet_switchEthereumChain`. */
export async function switchWalletChain(
  eth: Eip1193Provider,
  targetChainId: number | string
): Promise<string> {
  const hexChainId = toHexChainId(targetChainId);
  await eth.request({
    method: 'wallet_switchEthereumChain',
    params: [{ chainId: hexChainId }],
  });
  return hexChainId;
}

/** Fetch an account's native balance in exact wei via EIP-1193 `eth_getBalance`. */
export async function fetchWalletBalanceWei(
  eth: Eip1193Provider,
  address: string
): Promise<bigint> {
  const hex = (await eth.request({
    method: 'eth_getBalance',
    params: [address, 'latest'],
  })) as string;
  return hex ? BigInt(hex) : 0n;
}

export function useWallet() {
  const [state, setState] = useState<BrowserWalletState>({
    address: null,
    chainId: null,
    balanceWei: null,
    isConnecting: false,
    copied: false,
    error: null,
  });

  const getEthereum = useCallback(() => {
    return typeof window !== 'undefined' ? window.ethereum : null;
  }, []);

  const checkConnection = useCallback(async () => {
    const eth = getEthereum();
    if (!eth) return;
    try {
      const accounts = (await eth.request({ method: 'eth_accounts' })) as string[];
      const chainId = (await eth.request({ method: 'eth_chainId' })) as string;
      if (accounts.length > 0) {
        setState((prev) => ({
          ...prev,
          address: accounts[0],
          chainId,
          error: null,
        }));
      }
    } catch (err: unknown) {
      setState((prev) => ({
        ...prev,
        error: err instanceof Error ? err.message : 'Failed to check wallet',
      }));
    }
  }, [getEthereum]);

  useEffect(() => {
    checkConnection();
    const eth = getEthereum();
    if (!eth?.on) return;

    const handleAccounts = (...args: unknown[]) => {
      const accounts = Array.isArray(args[0]) ? (args[0] as string[]) : [];
      setState((prev) => ({
        ...prev,
        address: accounts[0] || null,
        balanceWei: null,
        error: null,
      }));
    };

    const handleChain = (...args: unknown[]) => {
      const chainId = typeof args[0] === 'string' ? args[0] : null;
      setState((prev) => ({ ...prev, chainId, error: null }));
    };

    eth.on('accountsChanged', handleAccounts);
    eth.on('chainChanged', handleChain);

    return () => {
      eth.removeListener?.('accountsChanged', handleAccounts);
      eth.removeListener?.('chainChanged', handleChain);
    };
  }, [getEthereum, checkConnection]);

  const connect = useCallback(async () => {
    const eth = getEthereum();
    if (!eth) {
      const err = 'No Ethereum wallet found. Please install MetaMask or another Web3 extension.';
      setState((prev) => ({ ...prev, error: err }));
      throw new Error(err);
    }

    setState((prev) => ({ ...prev, isConnecting: true, error: null }));
    try {
      const accounts = (await eth.request({ method: 'eth_requestAccounts' })) as string[];
      const chainId = (await eth.request({ method: 'eth_chainId' })) as string;
      const address = accounts[0] || null;
      setState((prev) => ({
        ...prev,
        address,
        chainId,
        isConnecting: false,
        error: null,
      }));
      return { address, chainId };
    } catch (err: unknown) {
      setState((prev) => ({
        ...prev,
        isConnecting: false,
        error: err instanceof Error ? err.message : 'Connection rejected',
      }));
      throw err;
    }
  }, [getEthereum]);

  const switchChain = useCallback(
    async (targetChainId: number | string) => {
      const eth = getEthereum();
      if (!eth) {
        const err = 'No Ethereum wallet found. Please install MetaMask or another Web3 extension.';
        setState((prev) => ({ ...prev, error: err }));
        throw new Error(err);
      }
      try {
        const hexChainId = await switchWalletChain(eth, targetChainId);
        setState((prev) => ({ ...prev, chainId: hexChainId, error: null }));
        return hexChainId;
      } catch (err: unknown) {
        setState((prev) => ({
          ...prev,
          error: err instanceof Error ? err.message : 'Failed to switch chain',
        }));
        throw err;
      }
    },
    [getEthereum]
  );

  const refreshBalance = useCallback(async () => {
    const eth = getEthereum();
    if (!eth || !state.address) return null;
    try {
      const balanceWei = await fetchWalletBalanceWei(eth, state.address);
      setState((prev) => ({ ...prev, balanceWei, error: null }));
      return balanceWei;
    } catch (err: unknown) {
      setState((prev) => ({
        ...prev,
        error: err instanceof Error ? err.message : 'Failed to fetch balance',
      }));
      throw err;
    }
  }, [getEthereum, state.address]);

  const disconnect = useCallback(() => {
    setState({
      address: null,
      chainId: null,
      balanceWei: null,
      isConnecting: false,
      copied: false,
      error: null,
    });
  }, []);

  const copyAddress = useCallback(() => {
    if (!state.address) return;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(state.address);
      setState((prev) => ({ ...prev, copied: true }));
      setTimeout(() => {
        setState((prev) => ({ ...prev, copied: false }));
      }, 2000);
    }
  }, [state.address]);

  return {
    ...state,
    connect,
    disconnect,
    switchChain,
    refreshBalance,
    copyAddress,
  };
}
