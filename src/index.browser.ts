import * as data from './core/data';
import * as payment from './payment/index';
import * as nft from './nft/index';

export { data as vx, data };
export {
  getBlockNumber,
  getBalance,
  getBalanceWei,
  getGasFees,
} from './core/data';
export { VxError, classifyRpcError, redactSecrets } from './core/errors';
export type { VxErrorCode, VxErrorOptions } from './core/errors';
export { NOOP_LOGGER, createConsoleLogger } from './core/logger';
export type { VxLogLevel, VxLogger, VxHooks } from './core/logger';
export { createEvmChainAdapter, ChainRegistry } from './core/chains';
export type {
  ChainFamily,
  ChainAdapter,
  ChainPaymentRequest,
  ChainPaymentResponse,
  UserOperationInput,
  PaymasterSponsorResult,
  PaymasterClient,
  SmartAccountSigner,
  EvmChainAdapterOptions,
} from './core/chains';
export { validateTxPolicy, simulateTransaction } from './core/policy';
export type { VxSigner, TxPolicy, SimulateResult } from './types/signer';
export { payment };
export { sendPayment } from './payment/index';
export { nft };
export { mintNFT } from './nft/index';
export {
  Payment,
  SendPayment,
  ConnectWallet,
  GasTracker,
  NFTMinter,
  usePayment,
  usePaymentStatus,
  usePaymentDialog,
  useWallet,
  useGasTracker,
  useNFTMinter,
  sendETHRequestQuery,
} from './front_api/react';

const vx = {
  data,
  getBlockNumber: data.getBlockNumber,
  getBalance: data.getBalance,
  getBalanceWei: data.getBalanceWei,
  getGasFees: data.getGasFees,
  payment,
  nft,
  mintNFT: nft.mintNFT,
};

export default vx;

export type { GasFees } from './core/data';
export type { MintNFTOptions, MintNFTResult } from './types/nft';
export type {
  Eip1193Provider,
  WalletStatus,
  UseWalletOptions,
} from './types/wallet';
export type {
  PaymentMode,
  PaymentStatus,
  PaymentResult,
  PaymentOptions,
  PaymentProps,
  PaymentState,
  PaymentDialogControl,
} from './types/payment';
export type {
  BrowserWalletState,
  ConnectWalletProps,
  GasFeeData,
  GasTrackerProps,
  NFTMintMode,
  NFTMintStatus,
  NFTMintOptions,
  NFTMintResult,
  NFTMintState,
  NFTMinterProps,
} from './types/front_components';
