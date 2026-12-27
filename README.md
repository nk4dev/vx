# VX3 — Web3 Developer SDK

VX3 is a developer-first toolkit for building, testing, and shipping Web3
applications. It bundles a CLI, a local helper API server, a real-time
dashboard, project scaffolding, payment / gas / IPFS helpers, and **VXC**,
an in-house custom Solidity compiler.

Parent repo <https://github.com/nk4dev/vx3>
SDK docs: <https://vx.nknighta.me/>

---

## Highlights

- **One CLI for the whole flow** — scaffold, compile, run a node, pay, estimate
  gas, fetch from IPFS, and open a live dashboard.
- **VXC, a custom Solidity compiler** — own frontend (lexer, import resolver,
  artifact pipeline) with a pluggable backend, powered by the external
  [`@vx3/solc-compiler`](https://github.com/nk4dev/vx-solc) package.
- **Real-time dashboard** — `vx3 dash` opens a dark-themed dev dashboard with
  live block number, gas fees, RPC status, and an SSE activity log.
- **Frontend templates** — React and Vue starters, plus a Hardhat package
  pre-wired for VX3 projects.
- **Programmatic APIs & UI Components** — dual ESM/CJS and browser-safe bundles.
  Every CLI command is exposed as a TypeScript function, and ready-made UI
  components (`ConnectWallet`, `SendPayment`, `GasTracker`, `NFTMinter`,
  `Payment`) plus hooks/composables (`useWallet`, `useGasTracker`, `usePayment`,
  `usePaymentStatus`, `usePaymentDialog`) are exported from `vx3/react` and
  `vx3/vue`. `react`, `react-dom`, and `vue` are optional peer dependencies and
  are only needed when you use them.

## Install

```bash
npm install vx3
# or
bun add vx3
```

Minimal runnable SDK example:

```ts
import vx from 'vx3';

const rpcUrl = 'http://127.0.0.1:8545';
const blockNumber = await vx.getBlockNumber(rpcUrl);
const balanceWei = await vx.getBalanceWei(
  rpcUrl,
  '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266'
);
console.log({ blockNumber, balanceWei: balanceWei.toString() });
```

### From source

```bash
git clone https://github.com/nk4dev/vx
cd vx
bun i
bun run build
bun link        # exposes the `vx3` binary globally
```

## CLI

```bash
vx3 <command> [...options]
```

| Command | Description |
| --- | --- |
| `init [name]` | Create a project directory (`name`, default `my-vx-project`) from the template. Fails if it exists. |
| `create [name]` | Scaffold a new project (interactive if name omitted). |
| `api` | Start the local helper API server on port 8545. It does **not** run an EVM. Endpoints: `/api`, `/api/block`, `/api/accounts`, `/api/pay` (POST, supports `Idempotency-Key`), `/events` (SSE), `/debug` (with `--debug`). Private keys are hidden unless `--show-keys` is passed. Flags: `--host`, `--port`, `--debug`, `--show-keys`, `--env`, `--chains`, `--allow-origin <origin>`. (`node` is a deprecated alias.) |
| `dash` | **Open the real-time developer dashboard (port 4000).** |
| `setup contracts\|react` | Add contracts template or a React frontend to the current project. |
| `rpc init\|list` | Create a starter `vx.config.json` / show the configured RPC URL. |
| `pay <to> <amount>` | Send a transaction. Flags: `-r/--rpc`, `-k/--key` (prefer the `PRIVATE_KEY` env var), `--json`. |
| `gas` | Show current gas fees from your RPC. Flags: `--rpc`, `--json`. |
| `ipfs fetch <cid> [gateway]` | Fetch content from IPFS by CID (gateway defaults to the one in `vx.config.json`). |
| `nft mint <contract>` | Mint an NFT. Flags: `--to`, `--id`, `--uri`, `--fn`, `--rpc`, `--key`, `--json`. |
| `generate template/<react\|vue> [dir]` | Generate a template (`generate list` to list; `--debug` uses the local SDK). Depends on the latest published `vx3` unless `--sdk-version <version>` is given. |
| `compile <entry.sol>` | Compile with VXC. Flags: `-o/--out` (default `artifacts/vxc`), `--optimize`, `--runs` (200), `--evm`, `--base`, `--metadata`, `--remap k=v`. |
| `deploy <Contract\|artifact.json>` | Deploy a compiled smart contract or run `--script <path>`. Flags: `--args`, `--arg`, `-r/--rpc`, `-n/--network`, `--compile`, `--save`, `--json`. |
| `sol hello` | Solidity helper sample. |
| `info` | Display the remote VX platform version. |
| `--version`, `-v` | Show SDK version. |
| `help` | Show the help screen. |

### Dashboard (`vx3 dash`)

```bash
vx3 dash                   # http://127.0.0.1:4000
vx3 dash --port 5000       # custom port
vx3 dash --host 0.0.0.0    # bind to all interfaces
vx3 dash --open            # auto-open in browser
```

> **Note:** `--host 0.0.0.0` exposes the dashboard's `/api/*` endpoints to your
> whole network. There is no authentication, so only do this on a trusted
> network.

Dashboard endpoints:

| Endpoint | Method | Description |
| --- | --- | --- |
| `/` | GET | Dashboard HTML |
| `/api/status` | GET | Server + RPC status |
| `/api/block` | GET | Latest block number |
| `/api/gas` | GET | EIP-1559 gas fee data |
| `/api/rpc` | GET | RPC config list |
| `/events` | GET | SSE stream (block + gas, every 4 s) |

### Compiling contracts with VXC

```bash
vx3 compile contracts/Token.sol \
  --out build \
  --optimize --runs 1000 \
  --evm cancun \
  --remap @openzeppelin/=node_modules/@openzeppelin/
```

Artifacts (`<Contract>.json` + `vxc.manifest.json`) are written to `--out` and
are deploy-ready. Powered by
[`@vx3/solc-compiler`](https://github.com/nk4dev/vx-solc).

### Frontend Components (`vx3/react` & `vx3/vue`)

```tsx
// React (additional exports: Payment, useWallet, useGasTracker, usePayment, usePaymentStatus, usePaymentDialog)
import { ConnectWallet, SendPayment, GasTracker, NFTMinter } from 'vx3/react';
```

```ts
// Vue 3 (additional exports: useWallet, useGasTracker)
import { ConnectWallet, SendPayment, GasTracker, NFTMinter } from 'vx3/vue';
```

## Packages

| Package | Path | Purpose |
| --- | --- | --- |
| `@vx3/contracts` | `packages/contracts` | Smart contract starter template for VX3 projects. |
| `@vx3/template` | `packages/template` | Default project template. |
| `@vx3/react-template` | `packages/react-template` | React starter. |
| `@vx3/vue-template` | `packages/vue-template` | Vue starter. |

## Development

```bash
bun run build           # compile TypeScript → dist/
bun run test            # jest test suite
bun run lint             # eslint
bun run format           # prettier
```

## Contact

[nknighta@varius.technology](mailto:nknighta@varius.technology)

## License

MIT


