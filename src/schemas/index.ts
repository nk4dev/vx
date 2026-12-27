/**
 * Deterministic JSON Schema (draft 2020-12) definitions and lightweight runtime
 * validator for VX3 SDK inputs, outputs, and structured errors.
 * Kept free of Node.js built-ins and external dependencies.
 */
import { VxError } from '../core/errors';

export type JsonSchemaType =
  | 'object'
  | 'array'
  | 'string'
  | 'number'
  | 'integer'
  | 'boolean'
  | 'null';

export interface JsonSchema {
  $schema?: string;
  title?: string;
  description?: string;
  type?: JsonSchemaType | JsonSchemaType[];
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean;
  items?: JsonSchema;
  enum?: unknown[];
  pattern?: string;
  minimum?: number;
}

const DRAFT_2020_12 = 'https://json-schema.org/draft/2020-12/schema';
const ADDRESS_PATTERN = '^0x[0-9a-fA-F]{40}$';
const DECIMAL_PATTERN = '^\\d+(?:\\.\\d+)?$';
const UINT_STRING_PATTERN = '^\\d+$';

export const vxErrorSchema: JsonSchema = {
  $schema: DRAFT_2020_12,
  title: 'VxError',
  description: 'Structured VX3 SDK error payload.',
  type: 'object',
  additionalProperties: false,
  required: ['code', 'message', 'retryable'],
  properties: {
    code: {
      type: 'string',
      enum: [
        'VX_CONFIG_INVALID',
        'VX_RPC_TIMEOUT',
        'VX_RPC_HTTP_ERROR',
        'VX_RPC_ERROR',
        'VX_POLICY_DENIED',
        'VX_SIMULATION_FAILED',
        'VX_INSUFFICIENT_FUNDS',
        'VX_NONCE_CONFLICT',
        'VX_CONTRACT_NOT_FOUND',
        'VX_INVALID_AMOUNT',
        'VX_TX_REVERTED',
        'VX_UNSUPPORTED_CHAIN',
        'VX_INVALID_ARGUMENT',
      ],
    },
    message: { type: 'string' },
    retryable: { type: 'boolean' },
    details: { type: 'object' },
  },
};

export const getBlockNumberInputSchema: JsonSchema = {
  $schema: DRAFT_2020_12,
  title: 'GetBlockNumberInput',
  type: 'object',
  additionalProperties: false,
  properties: {
    rpcUrl: { type: 'string', description: 'Optional RPC URL override.' },
  },
};

export const getBlockNumberOutputSchema: JsonSchema = {
  $schema: DRAFT_2020_12,
  title: 'GetBlockNumberOutput',
  type: 'object',
  additionalProperties: false,
  required: ['blockNumber'],
  properties: {
    blockNumber: { type: 'integer', minimum: 0 },
  },
};

export const getBalanceWeiInputSchema: JsonSchema = {
  $schema: DRAFT_2020_12,
  title: 'GetBalanceWeiInput',
  type: 'object',
  additionalProperties: false,
  required: ['address'],
  properties: {
    address: { type: 'string', pattern: ADDRESS_PATTERN },
    rpcUrl: { type: 'string', description: 'Optional RPC URL override.' },
  },
};

export const getBalanceWeiOutputSchema: JsonSchema = {
  $schema: DRAFT_2020_12,
  title: 'GetBalanceWeiOutput',
  type: 'object',
  additionalProperties: false,
  required: ['address', 'balanceWei'],
  properties: {
    address: { type: 'string', pattern: ADDRESS_PATTERN },
    balanceWei: { type: 'string', pattern: UINT_STRING_PATTERN },
  },
};

export const getGasFeesInputSchema: JsonSchema = {
  $schema: DRAFT_2020_12,
  title: 'GetGasFeesInput',
  type: 'object',
  additionalProperties: false,
  properties: {
    rpcUrl: { type: 'string', description: 'Optional RPC URL override.' },
  },
};

export const getGasFeesOutputSchema: JsonSchema = {
  $schema: DRAFT_2020_12,
  title: 'GetGasFeesOutput',
  type: 'object',
  additionalProperties: false,
  required: ['unit', 'raw'],
  properties: {
    unit: { type: 'string', enum: ['gwei'] },
    gasPriceGwei: { type: 'string' },
    maxFeePerGasGwei: { type: 'string' },
    maxPriorityFeePerGasGwei: { type: 'string' },
    baseFeePerGasGwei: { type: 'string' },
    raw: {
      type: 'object',
      additionalProperties: false,
      required: ['gasPrice', 'maxFeePerGas', 'maxPriorityFeePerGas', 'baseFeePerGas'],
      properties: {
        gasPrice: { type: ['string', 'null'] },
        maxFeePerGas: { type: ['string', 'null'] },
        maxPriorityFeePerGas: { type: ['string', 'null'] },
        baseFeePerGas: { type: ['string', 'null'] },
      },
    },
  },
};

const simulationOutputSchema: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['ok', 'gasEstimate', 'chainId'],
  properties: {
    ok: { type: 'boolean' },
    gasEstimate: { type: ['string', 'null'] },
    revertReason: { type: 'string' },
    chainId: { type: ['integer', 'null'] },
  },
};

export const sendPaymentInputSchema: JsonSchema = {
  $schema: DRAFT_2020_12,
  title: 'SendPaymentInput',
  type: 'object',
  additionalProperties: false,
  required: ['to', 'amountEth'],
  properties: {
    to: { type: 'string', pattern: ADDRESS_PATTERN },
    amountEth: { type: 'string', pattern: DECIMAL_PATTERN },
    rpcUrl: { type: 'string' },
    gasLimit: { type: 'integer', minimum: 1 },
    maxFeePerGas: { type: 'string', pattern: DECIMAL_PATTERN },
    maxPriorityFeePerGas: { type: 'string', pattern: DECIMAL_PATTERN },
    confirmations: { type: 'integer', minimum: 0 },
    dryRun: {
      type: 'boolean',
      description: 'Simulate without signing or broadcasting (defaults to true in MCP tools).',
    },
  },
};

export const sendPaymentOutputSchema: JsonSchema = {
  $schema: DRAFT_2020_12,
  title: 'SendPaymentOutput',
  type: 'object',
  additionalProperties: false,
  required: ['txHash', 'dryRun'],
  properties: {
    txHash: { type: 'string' },
    blockNumber: { type: ['integer', 'null'] },
    dryRun: { type: 'boolean' },
    simulation: simulationOutputSchema,
  },
};

export const mintNftInputSchema: JsonSchema = {
  $schema: DRAFT_2020_12,
  title: 'MintNftInput',
  type: 'object',
  additionalProperties: false,
  required: ['contractAddress'],
  properties: {
    contractAddress: { type: 'string', pattern: ADDRESS_PATTERN },
    to: { type: 'string', pattern: ADDRESS_PATTERN },
    tokenId: { type: ['string', 'integer'] },
    tokenURI: { type: 'string' },
    functionName: { type: 'string' },
    abi: { type: 'array', items: { type: 'string' } },
    rpcUrl: { type: 'string' },
    gasLimit: { type: 'integer', minimum: 1 },
    maxFeePerGas: { type: 'string', pattern: DECIMAL_PATTERN },
    maxPriorityFeePerGas: { type: 'string', pattern: DECIMAL_PATTERN },
    confirmations: { type: 'integer', minimum: 0 },
    dryRun: { type: 'boolean' },
  },
};

export const mintNftOutputSchema: JsonSchema = {
  $schema: DRAFT_2020_12,
  title: 'MintNftOutput',
  type: 'object',
  additionalProperties: false,
  required: ['txHash', 'dryRun'],
  properties: {
    txHash: { type: 'string' },
    blockNumber: { type: ['integer', 'null'] },
    dryRun: { type: 'boolean' },
    simulation: simulationOutputSchema,
  },
};

export const deployContractInputSchema: JsonSchema = {
  $schema: DRAFT_2020_12,
  title: 'DeployContractInput',
  type: 'object',
  additionalProperties: false,
  required: ['artifact'],
  properties: {
    artifact: { type: 'string' },
    args: { type: 'array' },
    rpcUrl: { type: 'string' },
    artifactDir: { type: 'string' },
    value: { type: 'string', pattern: DECIMAL_PATTERN },
    gasLimit: { type: 'integer', minimum: 1 },
    maxFeePerGas: { type: 'string', pattern: DECIMAL_PATTERN },
    maxPriorityFeePerGas: { type: 'string', pattern: DECIMAL_PATTERN },
    confirmations: { type: 'integer', minimum: 0 },
    save: { type: 'boolean' },
    dryRun: { type: 'boolean' },
  },
};

export const deployContractOutputSchema: JsonSchema = {
  $schema: DRAFT_2020_12,
  title: 'DeployContractOutput',
  type: 'object',
  additionalProperties: false,
  required: ['contractName', 'address', 'txHash', 'chainId', 'dryRun'],
  properties: {
    contractName: { type: 'string' },
    address: { type: 'string' },
    txHash: { type: 'string' },
    blockNumber: { type: ['integer', 'null'] },
    chainId: { type: 'integer' },
    deployer: { type: 'string' },
    deploymentPath: { type: 'string' },
    dryRun: { type: 'boolean' },
    simulation: simulationOutputSchema,
  },
};

export const vxSchemas = {
  vxError: vxErrorSchema,
  getBlockNumber: {
    input: getBlockNumberInputSchema,
    output: getBlockNumberOutputSchema,
  },
  getBalanceWei: {
    input: getBalanceWeiInputSchema,
    output: getBalanceWeiOutputSchema,
  },
  getGasFees: {
    input: getGasFeesInputSchema,
    output: getGasFeesOutputSchema,
  },
  sendPayment: {
    input: sendPaymentInputSchema,
    output: sendPaymentOutputSchema,
  },
  mintNFT: {
    input: mintNftInputSchema,
    output: mintNftOutputSchema,
  },
  deployContract: {
    input: deployContractInputSchema,
    output: deployContractOutputSchema,
  },
} as const;

function matchesType(value: unknown, expected: JsonSchemaType): boolean {
  if (expected === 'null') return value === null;
  if (expected === 'array') return Array.isArray(value);
  if (expected === 'object') {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
  if (expected === 'integer') {
    return typeof value === 'number' && Number.isInteger(value);
  }
  return typeof value === expected;
}

function validateNode(schema: JsonSchema, value: unknown, path: string): void {
  if (schema.type !== undefined) {
    const allowed = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!allowed.some((t) => matchesType(value, t))) {
      throw new VxError(
        'VX_INVALID_ARGUMENT',
        `Invalid type at "${path}": expected ${allowed.join(' | ')}`,
        { details: { path, expected: allowed } }
      );
    }
  }

  if (schema.enum && !schema.enum.includes(value)) {
    throw new VxError(
      'VX_INVALID_ARGUMENT',
      `Invalid value at "${path}": expected one of ${schema.enum.join(', ')}`,
      { details: { path, enum: schema.enum } }
    );
  }

  if (typeof value === 'string' && schema.pattern) {
    const re = new RegExp(schema.pattern);
    if (!re.test(value)) {
      throw new VxError(
        'VX_INVALID_ARGUMENT',
        `Value at "${path}" does not match required pattern ${schema.pattern}`,
        { details: { path, pattern: schema.pattern } }
      );
    }
  }

  if (typeof value === 'number' && schema.minimum !== undefined && value < schema.minimum) {
    throw new VxError(
      'VX_INVALID_ARGUMENT',
      `Value at "${path}" must be >= ${schema.minimum}`,
      { details: { path, minimum: schema.minimum } }
    );
  }

  if (Array.isArray(value) && schema.items) {
    value.forEach((item, i) => validateNode(schema.items!, item, `${path}[${i}]`));
  }

  if (matchesType(value, 'object')) {
    const obj = value as Record<string, unknown>;
    if (schema.required) {
      for (const reqKey of schema.required) {
        if (!(reqKey in obj) || obj[reqKey] === undefined) {
          throw new VxError(
            'VX_INVALID_ARGUMENT',
            `Missing required field "${path ? `${path}.${reqKey}` : reqKey}"`,
            { details: { path, missingField: reqKey } }
          );
        }
      }
    }

    if (schema.properties) {
      for (const [key, propVal] of Object.entries(obj)) {
        if (propVal === undefined) continue;
        if (key in schema.properties) {
          validateNode(schema.properties[key], propVal, path ? `${path}.${key}` : key);
        } else if (schema.additionalProperties === false) {
          throw new VxError(
            'VX_INVALID_ARGUMENT',
            `Unknown field "${path ? `${path}.${key}` : key}" is not allowed`,
            { details: { path, unknownField: key } }
          );
        }
      }
    }
  }
}

/**
 * Validate an input value against a {@link JsonSchema}.
 * Throws `VxError('VX_INVALID_ARGUMENT')` on the first violation.
 */
export function validateInput(schema: JsonSchema, input: unknown): void {
  validateNode(schema, input, 'input');
}
