import type { CSSProperties } from 'react';

export interface BrowserWalletState {
  address: string | null;
  chainId: string | null;
  balanceWei?: bigint | null;
  isConnecting: boolean;
  copied: boolean;
  error: string | null;
}

export interface ConnectWalletProps {
  className?: string;
  style?: CSSProperties;
  onConnect?: (address: string, chainId: string | null) => void;
  onDisconnect?: () => void;
}

export interface GasFeeData {
  baseFeeGwei: string;
  priorityFeeGwei: string;
  totalGwei: string;
  congestion: 'low' | 'medium' | 'high';
  blockNumber: number;
}

export interface GasTrackerProps {
  rpcUrl?: string;
  pollIntervalMs?: number;
  className?: string;
  style?: CSSProperties;
  onUpdate?: (data: GasFeeData) => void;
}

export type NFTMintMode = 'wallet' | 'rpc' | 'api';

export type NFTMintStatus = 'idle' | 'minting' | 'success' | 'error';

export interface NFTMintOptions {
  contractAddress: string;
  priceEth?: string;
  quantity?: number;
  mode?: NFTMintMode;
  apiEndpoint?: string;
  to?: string;
  tokenId?: string | number;
  tokenURI?: string;
  rpcUrl?: string;
  data?: string;
}

export interface NFTMintResult {
  txHash: string;
  quantity: number;
  receipt?: Record<string, unknown>;
}

export interface NFTMintState {
  status: NFTMintStatus;
  loading: boolean;
  txHash: string | null;
  error: string | null;
}

export interface NFTMinterProps {
  contractAddress: string;
  priceEth: string;
  title?: string;
  mode?: NFTMintMode;
  apiEndpoint?: string;
  rpcUrl?: string;
  maxPerWallet?: number;
  tokenId?: string | number;
  tokenURI?: string;
  data?: string;
  className?: string;
  style?: CSSProperties;
  onMintSuccess?: (result: { txHash: string; quantity: number }) => void;
  onMintError?: (error: Error) => void;
}
