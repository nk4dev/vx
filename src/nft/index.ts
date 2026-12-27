import {
  JsonRpcProvider,
  Wallet,
  Contract,
  parseUnits,
  type Signer,
  type TransactionRequest,
} from 'ethers';
import { VxError, classifyRpcError } from '../core/errors';
import { safeInvokeHook } from '../core/logger';
import {
  simulateTransaction,
  validateTxPolicy,
  type SimulationProvider,
} from '../core/policy';
import type { MintNFTOptions, MintNFTResult } from '../types/nft';
import type { SimulateResult, VxSigner } from '../types/signer';

const DEFAULT_ABI = [
  'function mint(address to, uint256 tokenId) public',
  'function mint(address to, string memory tokenURI) public returns (uint256)',
  'function safeMint(address to, string memory tokenURI) public returns (uint256)',
  'function safeMint(address to, uint256 tokenId) public',
];

function gweiToWei(gwei: string): bigint {
  return parseUnits(gwei, 'gwei');
}

function resolveFnAndArgs(
  opts: MintNFTOptions,
  to: string
): { fn: string; args: unknown[] } {
  if (opts.functionName) {
    const args: unknown[] = [to];
    if (opts.tokenId !== undefined) args.push(opts.tokenId);
    if (opts.tokenURI) args.push(opts.tokenURI);
    return { fn: opts.functionName, args };
  }

  // The default ABI declares overloaded `mint`/`safeMint` fragments so a
  // range of common ERC-721 contracts can be auto-detected. ethers rejects a
  // bare `contract['mint']` lookup as ambiguous whenever more than one
  // fragment shares that name, so the fully-qualified signature (matching
  // one of the DEFAULT_ABI entries above) must be used instead of the plain
  // name when no custom ABI/function name was supplied.
  if (opts.tokenURI && opts.tokenId === undefined) {
    return { fn: 'safeMint(address,string)', args: [to, opts.tokenURI] };
  }
  if (opts.tokenId !== undefined && !opts.tokenURI) {
    return { fn: 'mint(address,uint256)', args: [to, opts.tokenId] };
  }
  if (opts.tokenId !== undefined && opts.tokenURI) {
    throw new Error(
      'The default ABI has no mint(address,uint256,string) overload. ' +
        'Pass --fn <name> together with a custom --abi, or provide only one of --id/--uri.'
    );
  }

  throw new Error(
    'Provide --id <tokenId> or --uri <tokenURI> (or --fn <name> with a custom ABI) to mint.'
  );
}

export async function mintNFT(opts: MintNFTOptions): Promise<MintNFTResult> {
  if (!opts.contractAddress) {
    throw new VxError('VX_INVALID_ARGUMENT', 'contractAddress is required');
  }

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

  // A transaction to an address without code succeeds and mints nothing, so
  // refuse up front instead of reporting a mint that never happened.
  if (provider?.getCode) {
    const code = await provider.getCode(opts.contractAddress);
    if (!code || code === '0x') {
      throw new VxError(
        'VX_CONTRACT_NOT_FOUND',
        `No contract found at ${opts.contractAddress} on ${opts.rpcUrl ?? 'provider'}. Check the address and the network.`,
        { retryable: false, details: { contractAddress: opts.contractAddress } }
      );
    }
  }

  let chainId: number | null = null;
  if (
    opts.policy?.allowedChainIds &&
    opts.policy.allowedChainIds.length > 0 &&
    provider?.getNetwork
  ) {
    const net = await provider.getNetwork();
    chainId = Number(net.chainId);
  }

  validateTxPolicy(
    { to: opts.contractAddress, valueWei: 0n, chainId },
    opts.policy
  );

  const signerAddress =
    'address' in activeSigner && typeof activeSigner.address === 'string'
      ? activeSigner.address
      : await activeSigner.getAddress();
  const to = opts.to ?? signerAddress;

  const abi = opts.abi ?? DEFAULT_ABI;
  const contract = new Contract(
    opts.contractAddress,
    abi,
    activeSigner as Signer
  );

  const { fn, args } = resolveFnAndArgs(opts, to);

  const overrides: Record<string, unknown> = {};
  if (opts.gasLimit) overrides.gasLimit = opts.gasLimit;
  if (opts.maxFeePerGas) overrides.maxFeePerGas = gweiToWei(opts.maxFeePerGas);
  if (opts.maxPriorityFeePerGas)
    overrides.maxPriorityFeePerGas = gweiToWei(opts.maxPriorityFeePerGas);

  const shouldDryRun = Boolean(opts.dryRun || opts.policy?.dryRun);
  safeInvokeHook(opts.hooks?.onBeforeTx, {
    kind: 'mint',
    to: opts.contractAddress,
    valueWei: 0n,
    chainId,
    dryRun: shouldDryRun,
  });
  let simulation: SimulateResult | undefined;
  if (shouldDryRun || opts.policy?.simulateBeforeSend) {
    const fnRef = contract[fn] as {
      populateTransaction?: (...a: unknown[]) => Promise<TransactionRequest>;
    };
    const txReq: TransactionRequest = fnRef?.populateTransaction
      ? await fnRef.populateTransaction(...args, overrides)
      : { to: opts.contractAddress, ...overrides };
    simulation = await simulateTransaction(provider, txReq);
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
        `NFT mint simulation failed: ${simulation.revertReason ?? 'unknown reason'}`,
        {
          retryable: false,
          details: { contractAddress: opts.contractAddress, chainId: simulation.chainId },
        }
      );
      safeInvokeHook(opts.hooks?.onError, simErr);
      throw simErr;
    }
  }

  try {
    const tx = await contract[fn](...args, overrides);
    safeInvokeHook(opts.hooks?.onTxSubmitted, {
      kind: 'mint',
      txHash: tx.hash,
      chainId,
    });
    const confirmations = opts.confirmations ?? 1;
    const receipt = await tx.wait(confirmations);
    safeInvokeHook(opts.hooks?.onTxConfirmed, {
      kind: 'mint',
      txHash: tx.hash,
      blockNumber: receipt?.blockNumber ?? null,
      confirmations,
    });

    return simulation
      ? { txHash: tx.hash, receipt, simulation }
      : { txHash: tx.hash, receipt };
  } catch (err) {
    safeInvokeHook(opts.hooks?.onError, classifyRpcError(err));
    throw err;
  }
}

export default { mintNFT };
