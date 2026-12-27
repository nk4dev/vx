When the documentation and existing code differ, follow the coding conventions and list all the discrepancies you find in your final response.

## Commands 
Usage: vx3 [options] [command]

VX3 SDK — Web3 developer toolkit (platform API v@latest)

Options:
  -v, --version             Show SDK version
  -h, --help                display help for command

Commands:
  init [name]               Initialize a new project in the current directory
  create [name]             Scaffold a new project (interactive when name is omitted)
  api                       Start the local helper API server (proxies block/gas/pay to your RPC)
  rpc [args...]             Manage RPC endpoints in vx.config.json (subcommands: init, list)
  setup [options] <target>  Add Hardhat or a React frontend to the current project
  pay [args...]             Send a transaction: vx3 pay <to> <amount> [--rpc <url>]
  gas [args...]             Estimate current gas fees for the configured RPC
  ipfs [args...]            Pin / fetch content via IPFS
  generate [args...]        Generate a framework template (react, vue)
  compile [args...]         Compile Solidity with the VXC custom compiler
  deploy [args...]          Deploy a compiled smart contract or run a deploy script
  nft [args...]             NFT operations: vx3 nft mint [contract] [...]
  dash [args...]            Open the real-time developer dashboard
  sol [sub]                 Solidity helper samples
  info                      Show the remote VX platform version
  help [command]            display help for command

when call this infomation, run `bun dev` or `vx3 help`

## docs
remote: https://vx.nknighta.me/

## anothor info
version format: x.x.x
when publish npm or jsr.io, version format replate of @latest

<!-- wwn:start -->
## WWN Intent Log (Where / Why / Next)

When editing code or completing a task step, record the intent using `wwn record` so changes stay traceable:

```bash
wwn record \
  --file "<path/to/file>" \
  --lines "<start>-<end>" \
  --summary "<what changed>" \
  --why "<reason, trade-offs, rejected alternatives, or assumptions>" \
  --next "<next steps, tests to add, or open items; empty if done>"
```

Guidelines:
- **Where** (`--file`, `--lines`, `--summary`): Specify the edited file, line range, and a concise summary.
- **Why** (`--why`): Explain why this approach was chosen over alternatives and note any assumptions.
- **Next** (`--next`): State concrete follow-up tasks or items to verify; leave empty if no follow-up remains.
- **Live status & inspection**: Announce active editing with `wwn editing --file <path> --note "<intent>"` (cleared on `wwn record`), inspect logs with `wwn log` / `wwn log --json`, launch WebUI with `wwn web`, or commit with `git wwn-commit`.
- Keep entries concise and factual. Do not commit internal state files or secrets into the repository. If `WWN_DISABLE=1` is set or recording fails, continue your main task without blocking.
<!-- wwn:end -->
