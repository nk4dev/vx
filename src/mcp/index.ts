/**
 * Model Context Protocol (MCP) tool adapter for VX3 SDK.
 *
 * State-changing tools default to `dryRun: true` so AI agents simulate and
 * inspect transactions before explicitly opting into broadcasting.
 */
import type { Signer } from 'ethers';
import { getBalanceWei, getBlockNumber, getGasFees } from '../core/data';
import { VxError, classifyRpcError } from '../core/errors';
import { deployContract } from '../deploy';
import { mintNFT } from '../nft';
import { sendPayment } from '../payment';
import {
  deployContractInputSchema,
  deployContractOutputSchema,
  getBalanceWeiInputSchema,
  getBalanceWeiOutputSchema,
  getBlockNumberInputSchema,
  getBlockNumberOutputSchema,
  getGasFeesInputSchema,
  getGasFeesOutputSchema,
  mintNftInputSchema,
  mintNftOutputSchema,
  sendPaymentInputSchema,
  sendPaymentOutputSchema,
  validateInput,
  type JsonSchema,
} from '../schemas';
import type { SimulateResult, TxPolicy, VxSigner } from '../types/signer';

export interface VxMcpToolError {
  code: string;
  message: string;
  retryable: boolean;
  details?: Record<string, unknown>;
}

export type VxMcpToolResult<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: VxMcpToolError };

export interface VxMcpToolDefinition {
  name: string;
  description: string;
  readOnly: boolean;
  inputSchema: JsonSchema;
  outputSchema: JsonSchema;
  handler: (input: unknown) => Promise<VxMcpToolResult>;
}

export interface CreateVxMcpToolsOptions {
  /** Default RPC URL used when tool input omits `rpcUrl`. */
  rpcUrl?: string;
  /** Signer injected for state-changing tools (keeps private keys out of LLM prompts). */
  signer?: Signer | VxSigner;
  /** Guardrail policy applied to every state-changing tool. */
  policy?: TxPolicy;
  /** Default `dryRun` flag for state-changing tools (default: `true`). */
  defaultDryRun?: boolean;
}

function serializeSimulation(sim?: SimulateResult) {
  if (!sim) return undefined;
  const out: {
    ok: boolean;
    gasEstimate: string | null;
    revertReason?: string;
    chainId: number | null;
  } = {
    ok: sim.ok,
    gasEstimate: sim.gasEstimate !== null ? sim.gasEstimate.toString() : null,
    chainId: sim.chainId,
  };
  if (sim.revertReason !== undefined) out.revertReason = sim.revertReason;
  return out;
}

function formatError(err: unknown): VxMcpToolResult<never> {
  const vxErr = classifyRpcError(err);
  const error: VxMcpToolError = {
    code: vxErr.code,
    message: vxErr.message,
    retryable: vxErr.retryable,
  };
  if (vxErr.details) error.details = vxErr.details;
  return { ok: false, error };
}

function requireRpcUrl(
  inputRpc: unknown,
  defaultRpc?: string
): string {
  const url = typeof inputRpc === 'string' && inputRpc.trim()
    ? inputRpc.trim()
    : defaultRpc?.trim();
  if (!url) {
    throw new VxError(
      'VX_INVALID_ARGUMENT',
      'rpcUrl is required (pass in tool input or configure CreateVxMcpToolsOptions.rpcUrl)'
    );
  }
  return url;
}

function wrapHandler(
  schema: JsonSchema,
  fn: (obj: Record<string, unknown>) => Promise<unknown>
): (input: unknown) => Promise<VxMcpToolResult> {
  return async (input: unknown) => {
    try {
      const normalized = input === undefined ? {} : input;
      validateInput(schema, normalized);
      const data = await fn(normalized as Record<string, unknown>);
      return { ok: true, data };
    } catch (err) {
      return formatError(err);
    }
  };
}

/**
 * Create a deterministic set of MCP-ready tool definitions for VX3 SDK.
 */
export function createVxMcpTools(
  options: CreateVxMcpToolsOptions = {}
): VxMcpToolDefinition[] {
  const defaultDryRun = options.defaultDryRun ?? true;

  return [
    {
      name: 'vx3_get_block_number',
      description: 'Read the latest block number from an EVM RPC endpoint.',
      readOnly: true,
      inputSchema: getBlockNumberInputSchema,
      outputSchema: getBlockNumberOutputSchema,
      handler: wrapHandler(getBlockNumberInputSchema, async (input) => {
        const rpcUrl = requireRpcUrl(input.rpcUrl, options.rpcUrl);
        const blockNumber = await getBlockNumber(rpcUrl);
        return { blockNumber };
      }),
    },
    {
      name: 'vx3_get_balance_wei',
      description: 'Read an address native token balance in exact wei (decimal string).',
      readOnly: true,
      inputSchema: getBalanceWeiInputSchema,
      outputSchema: getBalanceWeiOutputSchema,
      handler: wrapHandler(getBalanceWeiInputSchema, async (input) => {
        const rpcUrl = requireRpcUrl(input.rpcUrl, options.rpcUrl);
        const address = String(input.address);
        const balanceWei = await getBalanceWei(rpcUrl, address);
        return { address, balanceWei: balanceWei.toString() };
      }),
    },
    {
      name: 'vx3_get_gas_fees',
      description: 'Estimate current EIP-1559 or legacy gas fees from an EVM RPC endpoint.',
      readOnly: true,
      inputSchema: getGasFeesInputSchema,
      outputSchema: getGasFeesOutputSchema,
      handler: wrapHandler(getGasFeesInputSchema, async (input) => {
        const rpcUrl = requireRpcUrl(input.rpcUrl, options.rpcUrl);
        return getGasFees(rpcUrl);
      }),
    },
    {
      name: 'vx3_pay',
      description: 'Send (or dry-run simulate) a native ETH payment guarded by TxPolicy. Defaults to dryRun: true.',
      readOnly: false,
      inputSchema: sendPaymentInputSchema,
      outputSchema: sendPaymentOutputSchema,
      handler: wrapHandler(sendPaymentInputSchema, async (input) => {
        if (!options.signer) {
          throw new VxError(
            'VX_INVALID_ARGUMENT',
            'A signer must be configured on createVxMcpTools() for vx3_pay'
          );
        }
        const dryRun =
          typeof input.dryRun === 'boolean' ? input.dryRun : defaultDryRun;
        const res = await sendPayment({
          signer: options.signer,
          rpcUrl: typeof input.rpcUrl === 'string' ? input.rpcUrl : options.rpcUrl,
          to: String(input.to),
          amountEth: String(input.amountEth),
          gasLimit: typeof input.gasLimit === 'number' ? input.gasLimit : undefined,
          maxFeePerGas: typeof input.maxFeePerGas === 'string' ? input.maxFeePerGas : undefined,
          maxPriorityFeePerGas:
            typeof input.maxPriorityFeePerGas === 'string'
              ? input.maxPriorityFeePerGas
              : undefined,
          confirmations:
            typeof input.confirmations === 'number' ? input.confirmations : undefined,
          policy: options.policy,
          dryRun,
        });
        return {
          txHash: res.txHash,
          blockNumber: res.receipt?.blockNumber ?? null,
          dryRun: Boolean(res.dryRun),
          ...(res.simulation ? { simulation: serializeSimulation(res.simulation) } : {}),
        };
      }),
    },
    {
      name: 'vx3_mint_nft',
      description: 'Mint (or dry-run simulate) an ERC-721 NFT guarded by TxPolicy. Defaults to dryRun: true.',
      readOnly: false,
      inputSchema: mintNftInputSchema,
      outputSchema: mintNftOutputSchema,
      handler: wrapHandler(mintNftInputSchema, async (input) => {
        if (!options.signer) {
          throw new VxError(
            'VX_INVALID_ARGUMENT',
            'A signer must be configured on createVxMcpTools() for vx3_mint_nft'
          );
        }
        const dryRun =
          typeof input.dryRun === 'boolean' ? input.dryRun : defaultDryRun;
        const tokenId =
          typeof input.tokenId === 'string'
            ? BigInt(input.tokenId)
            : typeof input.tokenId === 'number'
              ? BigInt(input.tokenId)
              : undefined;
        const res = await mintNFT({
          signer: options.signer,
          rpcUrl: typeof input.rpcUrl === 'string' ? input.rpcUrl : options.rpcUrl,
          contractAddress: String(input.contractAddress),
          to: typeof input.to === 'string' ? input.to : undefined,
          tokenId,
          tokenURI: typeof input.tokenURI === 'string' ? input.tokenURI : undefined,
          functionName: typeof input.functionName === 'string' ? input.functionName : undefined,
          abi: Array.isArray(input.abi) ? (input.abi as string[]) : undefined,
          gasLimit: typeof input.gasLimit === 'number' ? input.gasLimit : undefined,
          maxFeePerGas: typeof input.maxFeePerGas === 'string' ? input.maxFeePerGas : undefined,
          maxPriorityFeePerGas:
            typeof input.maxPriorityFeePerGas === 'string'
              ? input.maxPriorityFeePerGas
              : undefined,
          confirmations:
            typeof input.confirmations === 'number' ? input.confirmations : undefined,
          policy: options.policy,
          dryRun,
        });
        return {
          txHash: res.txHash,
          blockNumber: res.receipt?.blockNumber ?? null,
          dryRun: Boolean(res.dryRun),
          ...(res.simulation ? { simulation: serializeSimulation(res.simulation) } : {}),
        };
      }),
    },
    {
      name: 'vx3_deploy',
      description: 'Deploy (or dry-run simulate) a compiled contract artifact guarded by TxPolicy. Defaults to dryRun: true.',
      readOnly: false,
      inputSchema: deployContractInputSchema,
      outputSchema: deployContractOutputSchema,
      handler: wrapHandler(deployContractInputSchema, async (input) => {
        if (!options.signer) {
          throw new VxError(
            'VX_INVALID_ARGUMENT',
            'A signer must be configured on createVxMcpTools() for vx3_deploy'
          );
        }
        const dryRun =
          typeof input.dryRun === 'boolean' ? input.dryRun : defaultDryRun;
        const res = await deployContract({
          artifact: String(input.artifact),
          args: Array.isArray(input.args) ? input.args : undefined,
          rpcUrl: typeof input.rpcUrl === 'string' ? input.rpcUrl : options.rpcUrl,
          signer: options.signer as Signer,
          artifactDir: typeof input.artifactDir === 'string' ? input.artifactDir : undefined,
          value: typeof input.value === 'string' ? input.value : undefined,
          gasLimit: typeof input.gasLimit === 'number' ? BigInt(input.gasLimit) : undefined,
          maxFeePerGas: typeof input.maxFeePerGas === 'string' ? input.maxFeePerGas : undefined,
          maxPriorityFeePerGas:
            typeof input.maxPriorityFeePerGas === 'string'
              ? input.maxPriorityFeePerGas
              : undefined,
          confirmations:
            typeof input.confirmations === 'number' ? input.confirmations : undefined,
          save: typeof input.save === 'boolean' ? input.save : undefined,
          policy: options.policy,
          dryRun,
        });
        return {
          contractName: res.contractName,
          address: res.address,
          txHash: res.txHash,
          blockNumber: res.blockNumber,
          chainId: res.chainId,
          deployer: res.deployer,
          ...(res.deploymentPath ? { deploymentPath: res.deploymentPath } : {}),
          dryRun: Boolean(res.dryRun),
          ...(res.simulation ? { simulation: serializeSimulation(res.simulation) } : {}),
        };
      }),
    },
  ];
}

/** Find a tool definition by name. */
export function findVxMcpTool(
  tools: VxMcpToolDefinition[],
  name: string
): VxMcpToolDefinition | undefined {
  return tools.find((t) => t.name === name);
}
