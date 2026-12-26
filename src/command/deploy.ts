import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { deployContract } from '../deploy/index';
import {
  getFirstRpcUrl,
  getNetworkRpcUrl,
  loadDeployConfig,
} from '../core/config';
import { handleCompileCommand } from './compile';

const DEPLOY_HELP = `Usage: vx3 deploy <ContractName|artifact.json> [options]
       vx3 deploy --script <path> [options]

Deploy a compiled smart contract (VXC or Hardhat/Foundry artifact) or run a deploy script.

Options:
      --args <json>            Constructor arguments as a JSON array
      --arg <value>            Append a single constructor argument (repeatable)
  -r, --rpc <url>              RPC endpoint URL (overrides --network / vx.config.*)
  -k, --key <privateKey>       Signer private key (defaults to PRIVATE_KEY env var)
  -n, --network <name>         Named network from vx.config.js / vx.config.json
      --compile                Run "vx3 compile" before deploying
      --save                   Save deployment metadata to deployments/<chainId>/<Contract>.json
      --out-dir <dir>          Directory for deployment metadata (default: deployments)
      --artifact-dir <dir>     Directory to resolve contract names (default: compiler.outDir or artifacts/vxc)
      --gas-limit <n>          Gas limit override
      --max-fee <gwei>         maxFeePerGas in gwei
      --max-priority-fee <gwei> maxPriorityFeePerGas in gwei
      --value <eth>            ETH value for payable constructors
      --confirmations <n>      Block confirmations to wait for (default: 1)
      --script <path>          Run a deploy script (.ts or .js)
      --json                   Output deployment result as JSON
  -h, --help                   Display help for command`;

function takeValue(args: string[], index: number, flag: string): string {
  const val = args[index + 1];
  if (val === undefined) {
    throw new Error(`Missing value for ${flag}`);
  }
  return val;
}

function parseDeployArgValue(raw: string): unknown {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (/^-?\d+$/.test(raw) && raw.length > 15) return BigInt(raw);
  if (/^-?\d+(\.\d+)?$/.test(raw)) return Number(raw);
  return raw;
}

function resolveRpcUrl(
  explicitRpc: string | undefined,
  networkName: string | undefined
): string {
  if (explicitRpc) return explicitRpc;
  if (networkName) return getNetworkRpcUrl(networkName);
  return getFirstRpcUrl();
}

function runDeployScript(
  scriptPath: string,
  envOverrides: Record<string, string | undefined>
): number {
  const resolved = path.resolve(process.cwd(), scriptPath);
  if (!fs.existsSync(resolved)) {
    console.error(`vx3 deploy: script not found: ${resolved}`);
    return 1;
  }

  const isTs = resolved.endsWith('.ts') || resolved.endsWith('.mts');
  const isBunRuntime =
    typeof (globalThis as { Bun?: unknown }).Bun !== 'undefined';
  const bin = isTs || isBunRuntime ? (isBunRuntime ? process.execPath : 'bun') : process.execPath;

  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const [k, v] of Object.entries(envOverrides)) {
    if (v !== undefined) env[k] = v;
  }

  const res = spawnSync(bin, [resolved], {
    cwd: process.cwd(),
    stdio: 'inherit',
    env,
  });
  if (res.error) {
    console.error(`vx3 deploy: failed to run script: ${res.error.message}`);
    return 1;
  }
  return res.status ?? 0;
}

export async function handleDeployCommand(argv: string[]): Promise<void> {
  if (argv.length === 0 || argv.includes('--help') || argv.includes('-h')) {
    console.log(DEPLOY_HELP);
    return;
  }

  let target: string | undefined;
  let scriptPath: string | undefined;
  let rpcFlag: string | undefined;
  let keyFlag: string | undefined;
  let networkFlag: string | undefined;
  let outDirFlag: string | undefined;
  let artifactDirFlag: string | undefined;
  let gasLimitFlag: string | undefined;
  let maxFeeFlag: string | undefined;
  let maxPriorityFeeFlag: string | undefined;
  let valueFlag: string | undefined;
  let confirmationsFlag: string | undefined;
  let argsJson: string | undefined;
  const repeatedArgs: unknown[] = [];
  let compileFirst = false;
  let saveFlag: boolean | undefined;
  let jsonOutput = false;

  try {
    for (let i = 0; i < argv.length; i++) {
      const arg = argv[i];
      if (arg === '--args') {
        argsJson = takeValue(argv, i++, arg);
      } else if (arg.startsWith('--args=')) {
        argsJson = arg.slice('--args='.length);
      } else if (arg === '--arg') {
        repeatedArgs.push(parseDeployArgValue(takeValue(argv, i++, arg)));
      } else if (arg.startsWith('--arg=')) {
        repeatedArgs.push(parseDeployArgValue(arg.slice('--arg='.length)));
      } else if (arg === '-r' || arg === '--rpc') {
        rpcFlag = takeValue(argv, i++, arg);
      } else if (arg.startsWith('--rpc=')) {
        rpcFlag = arg.slice('--rpc='.length);
      } else if (arg === '-k' || arg === '--key') {
        keyFlag = takeValue(argv, i++, arg);
      } else if (arg.startsWith('--key=')) {
        keyFlag = arg.slice('--key='.length);
      } else if (arg === '-n' || arg === '--network') {
        networkFlag = takeValue(argv, i++, arg);
      } else if (arg.startsWith('--network=')) {
        networkFlag = arg.slice('--network='.length);
      } else if (arg === '--out-dir') {
        outDirFlag = takeValue(argv, i++, arg);
      } else if (arg.startsWith('--out-dir=')) {
        outDirFlag = arg.slice('--out-dir='.length);
      } else if (arg === '--artifact-dir') {
        artifactDirFlag = takeValue(argv, i++, arg);
      } else if (arg.startsWith('--artifact-dir=')) {
        artifactDirFlag = arg.slice('--artifact-dir='.length);
      } else if (arg === '--gas-limit') {
        gasLimitFlag = takeValue(argv, i++, arg);
      } else if (arg.startsWith('--gas-limit=')) {
        gasLimitFlag = arg.slice('--gas-limit='.length);
      } else if (arg === '--max-fee') {
        maxFeeFlag = takeValue(argv, i++, arg);
      } else if (arg.startsWith('--max-fee=')) {
        maxFeeFlag = arg.slice('--max-fee='.length);
      } else if (arg === '--max-priority-fee') {
        maxPriorityFeeFlag = takeValue(argv, i++, arg);
      } else if (arg.startsWith('--max-priority-fee=')) {
        maxPriorityFeeFlag = arg.slice('--max-priority-fee='.length);
      } else if (arg === '--value') {
        valueFlag = takeValue(argv, i++, arg);
      } else if (arg.startsWith('--value=')) {
        valueFlag = arg.slice('--value='.length);
      } else if (arg === '--confirmations') {
        confirmationsFlag = takeValue(argv, i++, arg);
      } else if (arg.startsWith('--confirmations=')) {
        confirmationsFlag = arg.slice('--confirmations='.length);
      } else if (arg === '--script') {
        scriptPath = takeValue(argv, i++, arg);
      } else if (arg.startsWith('--script=')) {
        scriptPath = arg.slice('--script='.length);
      } else if (arg === '--compile') {
        compileFirst = true;
      } else if (arg === '--save') {
        saveFlag = true;
      } else if (arg === '--json') {
        jsonOutput = true;
      } else if (arg.startsWith('-')) {
        throw new Error(`Unknown option: ${arg}`);
      } else if (!target) {
        target = arg;
      }
    }
  } catch (err) {
    console.error(`vx3 deploy: ${(err as Error).message}`);
    process.exitCode = 1;
    return;
  }

  if (compileFirst) {
    await handleCompileCommand([]);
    if (process.exitCode && process.exitCode !== 0) return;
  }

  let rpcUrl: string | undefined;
  try {
    rpcUrl = resolveRpcUrl(rpcFlag, networkFlag);
  } catch (err) {
    if (!scriptPath) {
      console.error(`vx3 deploy: ${(err as Error).message}`);
      process.exitCode = 1;
      return;
    }
  }

  const privateKey = keyFlag ?? process.env.PRIVATE_KEY;

  if (scriptPath) {
    const code = runDeployScript(scriptPath, {
      VX_RPC_URL: rpcUrl,
      VX_NETWORK: networkFlag,
      PRIVATE_KEY: privateKey,
    });
    if (code !== 0) process.exitCode = code;
    return;
  }

  if (!target) {
    console.error('vx3 deploy: missing contract name or artifact path.');
    process.exitCode = 1;
    return;
  }

  if (!privateKey) {
    console.error(
      'vx3 deploy: missing signer private key. Pass --key <hex> or set PRIVATE_KEY.'
    );
    process.exitCode = 1;
    return;
  }

  let constructorArgs: unknown[] = [];
  if (argsJson !== undefined) {
    try {
      const parsed = JSON.parse(argsJson) as unknown;
      if (!Array.isArray(parsed)) {
        throw new Error('--args must be a JSON array');
      }
      constructorArgs = [...parsed, ...repeatedArgs];
    } catch (err) {
      console.error(`vx3 deploy: invalid --args: ${(err as Error).message}`);
      process.exitCode = 1;
      return;
    }
  } else if (repeatedArgs.length > 0) {
    constructorArgs = repeatedArgs;
  }

  const deployCfg = loadDeployConfig({ optional: true });
  const gasLimit =
    gasLimitFlag !== undefined ? BigInt(gasLimitFlag) : undefined;
  const confirmations =
    confirmationsFlag !== undefined
      ? Number(confirmationsFlag)
      : (deployCfg?.confirmations ?? 1);
  if (!Number.isInteger(confirmations) || confirmations < 0) {
    console.error('vx3 deploy: --confirmations must be a non-negative integer');
    process.exitCode = 1;
    return;
  }

  try {
    const result = await deployContract({
      artifact: target,
      args: constructorArgs,
      rpcUrl,
      privateKey,
      artifactDir: artifactDirFlag,
      gasLimit,
      maxFeePerGas: maxFeeFlag,
      maxPriorityFeePerGas: maxPriorityFeeFlag,
      value: valueFlag,
      confirmations,
      save: saveFlag ?? deployCfg?.save ?? false,
      deploymentsDir: outDirFlag ?? deployCfg?.outDir,
    });

    if (jsonOutput) {
      console.log(
        JSON.stringify(
          {
            contractName: result.contractName,
            address: result.address,
            txHash: result.txHash,
            blockNumber: result.blockNumber,
            chainId: result.chainId,
            deployer: result.deployer,
            deploymentPath: result.deploymentPath,
          },
          null,
          2
        )
      );
      return;
    }

    console.log(`Deployed ${result.contractName} at ${result.address}`);
    console.log(`  txHash:      ${result.txHash}`);
    console.log(`  chainId:     ${result.chainId}`);
    if (result.blockNumber !== null) {
      console.log(`  blockNumber: ${result.blockNumber}`);
    }
    if (result.deploymentPath) {
      console.log(`  saved:       ${result.deploymentPath}`);
    }
  } catch (err) {
    const msg = (err as Error).message;
    if (jsonOutput) {
      console.log(JSON.stringify({ error: msg }));
    } else {
      console.error(`vx3 deploy: ${msg}`);
    }
    process.exitCode = 1;
  }
}
