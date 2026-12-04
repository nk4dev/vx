import fs from 'node:fs';
import path from 'node:path';
import {
  Contract,
  ContractFactory,
  Interface,
  JsonRpcProvider,
  Signer,
  Wallet,
  isAddress,
  parseUnits,
} from 'ethers';
import { getRpcUrl } from '../core/contract';
import { compileVXCollection } from './collection';

export const DEFAULT_ERC721_ABI = [
  'function safeMint(address to, string uri)',
  'function mint(address to, uint256 tokenId)',
];

const ERC721_TRANSFER_IFACE = new Interface([
  'event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)',
]);

export type MintNFTOptions = {
  rpcUrl?: string;
  privateKey?: string;
  signer?: Signer;
  contractAddress: string;
  to?: string;
  tokenId?: number | bigint;
  tokenURI?: string;
  functionName?: string;
  abi?: string[];
  gasLimit?: number;
  maxFeePerGas?: string;
  maxPriorityFeePerGas?: string;
};

export type MintNFTResult = {
  txHash: string;
  receipt?: any;
  to: string;
  tokenId?: string;
};

export type TokenMetadata = {
  name?: string;
  description?: string;
  image?: string;
};

export type DeployNFTOptions = {
  rpcUrl?: string;
  privateKey?: string;
  signer?: Signer;
  name?: string;
  symbol?: string;
};

export type DeployNFTResult = {
  contractAddress: string;
  txHash: string;
  name: string;
  symbol: string;
};

export type QuickMintOptions = {
  contractAddress?: string;
  to?: string;
  tokenURI?: string;
  metadata?: TokenMetadata;
  tokenId?: number | bigint;
  functionName?: string;
  abi?: string[];
  rpcUrl?: string;
  privateKey?: string;
  signer?: Signer;
  deploy?: boolean;
  collectionName?: string;
  collectionSymbol?: string;
  cwd?: string;
  gasLimit?: number;
  maxFeePerGas?: string;
  maxPriorityFeePerGas?: string;
};

export type QuickMintResult = MintNFTResult & {
  contractAddress: string;
  tokenURI?: string;
  rpcUrl: string;
  chainId: number;
  deployed: boolean;
};

function gweiToWei(gwei?: string): bigint | undefined {
  if (!gwei) return undefined;
  return parseUnits(gwei, 'gwei');
}

function extractRevertReason(err: any): string {
  if (!err) return 'Unknown error';
  if (typeof err.reason === 'string' && err.reason.length > 0) return err.reason;
  if (typeof err.shortMessage === 'string' && err.shortMessage.length > 0) return err.shortMessage;
  if (typeof err.message === 'string' && err.message.length > 0) return err.message;
  return String(err);
}

function resolveSigner(opts: { rpcUrl?: string; privateKey?: string; signer?: Signer }): {
  signer: Signer;
  provider: JsonRpcProvider;
  rpcLabel: string;
} {
  if (opts.signer) {
    const provider = opts.signer.provider as JsonRpcProvider | null;
    if (!provider) {
      throw new Error('Provided signer must be connected to a provider');
    }
    return { signer: opts.signer, provider, rpcLabel: opts.rpcUrl || 'custom-provider' };
  }
  if (!opts.rpcUrl) throw new Error('rpcUrl is required');
  if (!opts.privateKey) throw new Error('privateKey is required');
  const provider = new JsonRpcProvider(opts.rpcUrl);
  const signer = new Wallet(opts.privateKey, provider);
  return { signer, provider, rpcLabel: opts.rpcUrl };
}

export async function mintNFT(opts: MintNFTOptions): Promise<MintNFTResult> {
  if (!opts.contractAddress) throw new Error('contractAddress is required');
  if (!isAddress(opts.contractAddress)) {
    throw new Error(`Invalid contract address: ${opts.contractAddress}`);
  }
  if (opts.to !== undefined && !isAddress(opts.to)) {
    throw new Error(`Invalid recipient address: ${opts.to}`);
  }

  const { signer, provider, rpcLabel } = resolveSigner(opts);
  const recipient = opts.to ?? (await signer.getAddress());

  const hasTokenId = opts.tokenId !== undefined;
  const hasTokenURI = opts.tokenURI !== undefined && opts.tokenURI !== '';

  let fnName: string;
  let abi: string[];
  let callArgs: unknown[];

  if (opts.functionName) {
    fnName = opts.functionName;
    callArgs = [recipient];
    const sigParams = ['address to'];

    if (hasTokenId) {
      callArgs.push(opts.tokenId);
      sigParams.push('uint256 tokenId');
    }
    if (hasTokenURI) {
      callArgs.push(opts.tokenURI);
      sigParams.push('string uri');
    }

    abi = opts.abi && opts.abi.length > 0 ? opts.abi : [`function ${fnName}(${sigParams.join(', ')})`];
  } else {
    if (hasTokenId && hasTokenURI) {
      throw new Error('Cannot specify both tokenId and tokenURI with default ABI');
    }
    if (!hasTokenId && !hasTokenURI) {
      throw new Error('Either tokenId or tokenURI must be specified');
    }

    abi = DEFAULT_ERC721_ABI;
    if (hasTokenURI) {
      fnName = 'safeMint';
      callArgs = [recipient, opts.tokenURI];
    } else {
      fnName = 'mint';
      callArgs = [recipient, opts.tokenId];
    }
  }

  const code = await provider.getCode(opts.contractAddress);
  if (!code || code === '0x') {
    throw new Error(`No contract found at ${opts.contractAddress} on ${rpcLabel}`);
  }

  const contract = new Contract(opts.contractAddress, abi, signer);
  const overrides: Record<string, unknown> = {
    nonce: await provider.getTransactionCount(await signer.getAddress(), 'latest'),
  };
  if (opts.gasLimit !== undefined) overrides.gasLimit = opts.gasLimit;
  if (opts.maxPriorityFeePerGas) overrides.maxPriorityFeePerGas = gweiToWei(opts.maxPriorityFeePerGas);
  if (opts.maxFeePerGas) overrides.maxFeePerGas = gweiToWei(opts.maxFeePerGas);

  try {
    const method = contract.getFunction(fnName);
    const sent =
      Object.keys(overrides).length > 0
        ? await method(...callArgs, overrides)
        : await method(...callArgs);
    const receipt = await sent.wait(1);

    let extractedTokenId: string | undefined = hasTokenId ? String(opts.tokenId) : undefined;
    if (receipt?.logs) {
      for (const log of receipt.logs) {
        try {
          const parsed = ERC721_TRANSFER_IFACE.parseLog(log);
          if (parsed && parsed.name === 'Transfer') {
            extractedTokenId = parsed.args.tokenId.toString();
            break;
          }
        } catch {
          // ignore non-Transfer logs
        }
      }
    }

    return {
      txHash: sent.hash,
      receipt,
      to: recipient,
      tokenId: extractedTokenId,
    };
  } catch (err) {
    throw new Error(`Mint failed: ${extractRevertReason(err)}`);
  }
}

export function buildTokenURI(metadata: TokenMetadata): string {
  const payload: Record<string, string> = {};
  if (metadata.name !== undefined) payload.name = metadata.name;
  if (metadata.description !== undefined) payload.description = metadata.description;
  if (metadata.image !== undefined) payload.image = metadata.image;
  const b64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
  return `data:application/json;base64,${b64}`;
}

export async function deployNFT(opts: DeployNFTOptions): Promise<DeployNFTResult> {
  const { signer } = resolveSigner(opts);
  const name = opts.name || 'VX Collection';
  const symbol = opts.symbol || 'VXC';
  const { abi, bytecode } = compileVXCollection();

  const factory = new ContractFactory(abi, bytecode, signer);
  const contract = await factory.deploy(name, symbol);
  await contract.waitForDeployment();
  const deployTx = contract.deploymentTransaction();
  if (deployTx) {
    await deployTx.wait(1);
  }

  const contractAddress = await contract.getAddress();
  return {
    contractAddress,
    txHash: deployTx ? deployTx.hash : '',
    name,
    symbol,
  };
}

async function checkRpcReachable(rpcUrl: string): Promise<number> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = (await res.json()) as { result?: string };
    if (!data?.result) {
      throw new Error('Missing eth_chainId result');
    }
    return Number.parseInt(data.result, 16);
  } catch (err) {
    throw new Error(
      `Cannot connect to RPC at ${rpcUrl}. Start a local node (e.g. npx hardhat node) or pass --rpc <url>. (${(err as Error).message})`,
    );
  } finally {
    clearTimeout(timer);
  }
}

function readDotEnvPrivateKey(cwd: string): string | undefined {
  const envPath = path.join(cwd, '.env');
  if (!fs.existsSync(envPath)) return undefined;
  const content = fs.readFileSync(envPath, 'utf8');
  const match = content.match(/^\s*PRIVATE_KEY\s*=\s*(.+)\s*$/m);
  if (!match) return undefined;
  return match[1].trim().replace(/^['"]|['"]$/g, '');
}

export async function quickMint(opts: QuickMintOptions = {}): Promise<QuickMintResult> {
  if (opts.contractAddress && opts.deploy) {
    throw new Error('Cannot specify both contractAddress and deploy');
  }
  if (opts.tokenURI && opts.metadata) {
    throw new Error('Cannot specify both tokenURI and metadata');
  }

  const cwd = opts.cwd || process.cwd();
  const rpcUrl =
    opts.rpcUrl ||
    (typeof getRpcUrl === 'function' ? getRpcUrl() : undefined) ||
    'http://127.0.0.1:8545';

  const chainId = await checkRpcReachable(rpcUrl);
  const isLocalDev = chainId === 31337 || chainId === 1337;
  const provider = new JsonRpcProvider(rpcUrl);

  let signer: Signer;
  if (opts.signer) {
    signer = opts.signer;
  } else {
    const privateKey = opts.privateKey || process.env.PRIVATE_KEY || readDotEnvPrivateKey(cwd);
    if (privateKey) {
      signer = new Wallet(privateKey, provider);
    } else if (isLocalDev) {
      signer = await provider.getSigner(0);
    } else {
      throw new Error('Private key not provided. Set PRIVATE_KEY or pass --key <privateKey>');
    }
  }

  const nftConfigPath = path.join(cwd, 'vx.nft.json');
  let nftConfig: Record<string, { contractAddress: string; name?: string; symbol?: string }> = {};
  if (fs.existsSync(nftConfigPath)) {
    try {
      nftConfig = JSON.parse(fs.readFileSync(nftConfigPath, 'utf8'));
    } catch {
      nftConfig = {};
    }
  }

  let contractAddress = opts.contractAddress;
  let deployed = false;

  if (!contractAddress && !opts.deploy) {
    const saved = nftConfig[String(chainId)]?.contractAddress;
    if (saved && isAddress(saved)) {
      const code = await provider.getCode(saved);
      if (code && code !== '0x') {
        contractAddress = saved;
      }
    }
  }

  if (!contractAddress) {
    if (!opts.deploy && !isLocalDev) {
      throw new Error(`No collection found for chain ${chainId}. Pass contractAddress or deploy: true.`);
    }
    const deployRes = await deployNFT({
      signer,
      name: opts.collectionName,
      symbol: opts.collectionSymbol,
    });
    contractAddress = deployRes.contractAddress;
    deployed = true;
    nftConfig[String(chainId)] = {
      contractAddress,
      name: deployRes.name,
      symbol: deployRes.symbol,
    };
    fs.writeFileSync(nftConfigPath, JSON.stringify(nftConfig, null, 2), 'utf8');
  }

  let resolvedTokenURI = opts.tokenURI;
  if (opts.metadata) {
    resolvedTokenURI = buildTokenURI(opts.metadata);
  } else if (!resolvedTokenURI && !opts.contractAddress && opts.tokenId === undefined) {
    resolvedTokenURI = buildTokenURI({ name: opts.collectionName || 'VX NFT' });
  }

  const mintRes = await mintNFT({
    signer,
    rpcUrl,
    contractAddress,
    to: opts.to,
    tokenId: opts.tokenId,
    tokenURI: resolvedTokenURI,
    functionName: opts.functionName,
    abi: opts.abi,
    gasLimit: opts.gasLimit,
    maxFeePerGas: opts.maxFeePerGas,
    maxPriorityFeePerGas: opts.maxPriorityFeePerGas,
  });

  return {
    ...mintRes,
    contractAddress,
    tokenURI: resolvedTokenURI,
    rpcUrl,
    chainId,
    deployed,
  };
}

export default {
  mintNFT,
  quickMint,
  deployNFT,
  buildTokenURI,
  DEFAULT_ERC721_ABI,
};
