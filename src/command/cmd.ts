import * as fs from 'fs';
import * as path from 'path';
import { SDK_VERSION, API_VERSION, NAME } from '../config';
import shellHandler from './input';
import localServer from '../server/dev';
import { rpc } from '../core/rpc/command';
import { handleGasCommand } from './gas';
import { init } from './pjmake';
import { setup } from './setup';
import { handlePayCommand } from './pay';
import { handleIpfsCommand } from './ipfs';
import {
  handleGenerateCommand,
  AVAILABLE_TEMPLATES,
  isTemplateName,
  generateTemplate,
} from './generate';
import { handleCompileCommand } from './compile';
import { handleDeployCommand } from './deploy';
import { handleDashCommand } from './dash';
import { handleNftCommand } from './nft';

const HELP_TEXT = `Usage: vx3 [options] [command]

${NAME} SDK — Web3 developer toolkit (platform API v${API_VERSION})

Options:
  -v, --version   Show SDK version
  -h, --help      Display help for command

Commands:
  init [name]     Initialize a new project in the current directory
  create [name]   Scaffold a new project (interactive when name is omitted)
  api             Start the local helper API server (proxies block/gas/pay to your RPC)
  rpc [args...]   Manage RPC endpoints in vx.config.json / vx.config.js (subcommands: init, list)
  setup <target>  Add contracts (VXC + vx3 deploy) or a React frontend to the current project
  pay [args...]   Send a transaction: vx3 pay <to> <amount> [--rpc <url>]
  gas [args...]   Estimate current gas fees for the configured RPC
  ipfs [args...]  Pin / fetch content via IPFS
  generate        Generate a framework template (react, vue)
  compile         Compile Solidity with the VXC custom compiler
  deploy          Deploy compiled contracts or run a deploy script
  nft             NFT operations: vx3 nft mint <contract> [...]
  dash            Open the real-time developer dashboard
  sol [sub]       Solidity helper samples
  info            Show the remote VX platform version
  help            Display help for command
`;

function printCreateHelp(): void {
  console.log(`Usage: vx3 create [name] [options]

Scaffold a new project (interactive when name is omitted)

Options:
  -t, --template <template>  framework template to scaffold (react | vue)
      --sdk-version <version> vx3 version to depend on
      --debug                link the local vx3 package (with --template)
  -h, --help                 Display help for command`);
}

function handleCreateCommand(args: string[]): void {
  if (args.includes('--help') || args.includes('-h')) {
    printCreateHelp();
    return;
  }

  let name: string | undefined;
  let templateArg: string | undefined;
  let sdkVersion: string | undefined;
  let debug = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '-t' || arg === '--template') {
      const next = args[++i];
      if (!next) {
        console.error(`Missing value for ${arg}`);
        process.exitCode = 1;
        return;
      }
      templateArg = next;
    } else if (arg.startsWith('--template=')) {
      templateArg = arg.slice('--template='.length);
    } else if (arg === '--sdk-version') {
      const next = args[++i];
      if (!next) {
        console.error('Missing value for --sdk-version');
        process.exitCode = 1;
        return;
      }
      sdkVersion = next;
    } else if (arg.startsWith('--sdk-version=')) {
      sdkVersion = arg.slice('--sdk-version='.length);
    } else if (arg === '--debug') {
      debug = true;
    } else if (!arg.startsWith('-') && !name) {
      name = arg;
    }
  }

  if (templateArg) {
    const template = templateArg.trim().toLowerCase();
    if (!isTemplateName(template)) {
      console.error(
        `Unknown template: "${templateArg}". Available templates: ${AVAILABLE_TEMPLATES.join(', ')}`
      );
      process.exitCode = 1;
      return;
    }

    const targetName = name || `my-vx-${template}-app`;
    if (
      path.isAbsolute(targetName) ||
      targetName.split(/[\\/]/).some((seg) => seg === '..' || seg === '.') ||
      targetName.includes('\0')
    ) {
      console.error(
        `Invalid project name: "${targetName}". It must not be an absolute path or contain "..".`
      );
      process.exitCode = 1;
      return;
    }

    const projectDirPath = path.join(process.cwd(), targetName);
    if (fs.existsSync(projectDirPath)) {
      console.error(`Directory already exists at: ${projectDirPath}`);
      process.exitCode = 1;
      return;
    }

    try {
      generateTemplate(template, {
        targetDirArg: targetName,
        debugLocal: debug,
        sdkVersion,
      });
    } catch (err) {
      console.error(`Failed to create project: ${(err as Error).message}`);
      process.exitCode = 1;
    }
    return;
  }

  if (name) init(name, sdkVersion);
  else shellHandler(sdkVersion);
}

function handleInitCommand(args: string[]): void {
  let name: string | undefined;
  let sdkVersion: string | undefined;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--sdk-version') {
      const next = args[++i];
      if (!next) {
        console.error('Missing value for --sdk-version');
        process.exitCode = 1;
        return;
      }
      sdkVersion = next;
    } else if (arg.startsWith('--sdk-version=')) {
      sdkVersion = arg.slice('--sdk-version='.length);
    } else if (!arg.startsWith('-') && !name) {
      name = arg;
    }
  }

  init(name, sdkVersion);
}

async function handleSetupCommand(args: string[]): Promise<void> {
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    console.log(`Usage: vx3 setup <target> [--sdk-version <version>]

Add smart contracts (VXC + vx3 deploy) or a React frontend to the current project

Arguments:
  target                   contracts | react

Options:
  --sdk-version <version>  vx3 version to depend on (default: latest published)`);
    return;
  }

  let target: string | undefined;
  let sdkVersion: string | undefined;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--sdk-version') {
      sdkVersion = args[++i];
    } else if (arg.startsWith('--sdk-version=')) {
      sdkVersion = arg.slice('--sdk-version='.length);
    } else if (!arg.startsWith('-') && !target) {
      target = arg;
    }
  }

  if (target !== 'contracts' && target !== 'react') {
    console.error('Unknown setup target. Available: contracts, react');
    process.exitCode = 1;
    return;
  }
  await setup(target, sdkVersion);
}

async function handleInfoCommand(): Promise<void> {
  console.log('Checking project...');
  try {
    const res = await fetch('https://api.varius.technology/version', {
      signal: AbortSignal.timeout(5000),
    });
    const json = (await res.json()) as { version?: string };
    console.log('Info: version', json.version);
  } catch (err) {
    console.error(
      `Could not reach api.varius.technology: ${(err as Error).message}`
    );
    process.exitCode = 1;
  } finally {
    process.exit(process.exitCode ?? 0);
  }
}

export default async function main(argv?: string[]): Promise<void> {
  const effectiveArgv = argv ?? process.argv;
  const args = effectiveArgv.slice(2);

  if (args.length === 0) {
    console.log(HELP_TEXT);
    return;
  }

  const cmd = args[0];
  const rest = args.slice(1);

  if (cmd === '-v' || cmd === '--version') {
    console.log(SDK_VERSION);
    return;
  }

  if (cmd === 'help' || cmd === '--help' || cmd === '-h') {
    console.log(HELP_TEXT);
    return;
  }

  try {
    switch (cmd) {
      case 'init':
        handleInitCommand(rest);
        return;
      case 'create':
        handleCreateCommand(rest);
        return;
      case 'api':
      case 'node':
        localServer();
        return;
      case 'rpc':
        rpc();
        return;
      case 'setup':
        await handleSetupCommand(rest);
        return;
      case 'pay':
        await handlePayCommand(rest);
        return;
      case 'gas':
        await handleGasCommand(rest);
        return;
      case 'ipfs':
        await handleIpfsCommand(rest);
        return;
      case 'generate':
        await handleGenerateCommand(rest);
        return;
      case 'compile':
        await handleCompileCommand(rest);
        return;
      case 'deploy':
        await handleDeployCommand(rest);
        return;
      case 'nft':
        await handleNftCommand(rest);
        return;
      case 'dash':
        await handleDashCommand(rest);
        return;
      case 'sol':
        if (rest[0] === 'hello') {
          console.log('hello world');
          return;
        }
        console.error('Unknown sol subcommand');
        process.exitCode = 1;
        return;
      case 'info':
        await handleInfoCommand();
        return;
      default:
        console.error(`error: unknown command '${cmd}'\n(run "vx3 help" for usage)`);
        process.exitCode = 1;
    }
  } catch (err) {
    console.error(`Error: ${(err as Error).message}`);
    process.exit(1);
  }
}

export { main };
