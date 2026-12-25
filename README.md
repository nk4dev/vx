# VX3 SDK — Web3 Developer SDK

VX3 is a developer-first toolkit for building, testing, and shipping Web3
applications. It bundles a CLI, a local helper API server, a real-time
dashboard, project scaffolding, payment / gas / IPFS helpers, and **VXC**,
an in-house custom Solidity compiler.

Parent repo & docs: <https://github.com/nk4dev/vx3>
SDK docs: <https://nknighta.me/vx>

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
| `api` | Start the local helper API server on port 8545. It does **not** run an EVM. Endpoints: `/api`, `/api/block`, `/api/accounts`, `/api/pay` (POST), `/events` (SSE), `/debug` (with `--debug`); they use the RPC in `vx.config.json`. Flags: `--host`, `--port`, `--debug`, `--env`, `--chains`, `--allow-origin <origin>` (lets a frontend dev server call `/api/pay`). (`node` is a deprecated alias.) |
| `dash` | **Open the real-time developer dashboard (port 4000).** |
| `setup hardhat\|react` | Add Hardhat or a React frontend to the current project. |
| `rpc init\|list` | Create a starter `vx.config.json` / show the configured RPC URL. |
| `pay <to> <amount>` | Send a transaction. Flags: `-r/--rpc`, `-k/--key` (prefer the `PRIVATE_KEY` env var), `--json`. |
| `gas` | Show current gas fees from your RPC. Flags: `--rpc`, `--json`. |
| `ipfs fetch <cid> [gateway]` | Fetch content from IPFS by CID (gateway defaults to the one in `vx.config.json`). |
| `nft mint <contract>` | Mint an NFT. Flags: `--to`, `--id`, `--uri`, `--fn`, `--rpc`, `--key`, `--json`. |
| `generate template/<react\|vue> [dir]` | Generate a template (`generate list` to list; `--debug` uses the local SDK). Depends on the latest published `vx3` unless `--sdk-version <version>` is given. |
| `compile <entry.sol>` | Compile with VXC. Flags: `-o/--out` (default `artifacts/vxc`), `--optimize`, `--runs` (200), `--evm`, `--base`, `--metadata`, `--remap k=v`. |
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
| `@vx3/hardhat` | `packages/hardhat` | Hardhat config preset for VX3 projects. |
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

---
---

# VX3 — Web3 開発者 SDK

VX3 は Web3 アプリケーションの構築・テスト・リリースに必要な機能をまとめた
開発者向けツールキットです。CLI、ローカル開発ノード、リアルタイムダッシュボード、
プロジェクトスキャフォールディング、支払い / ガス / IPFS ヘルパー、
そして独自カスタム Solidity コンパイラ **VXC** を含みます。

親リポジトリ & ドキュメント: <https://github.com/nk4dev/vx3>
SDK ドキュメント: <https://nknighta.me/vx>
詳細な日本語ガイドはこの README の日本語セクション（下記）を参照してください。

---

## 特徴

- **ワークフロー全体を 1 つの CLI で** — スキャフォールド、コンパイル、
  ノード起動、送金、ガス推定、IPFS 取得、そしてライブダッシュボード。
- **VXC カスタム Solidity コンパイラ** — 独自フロントエンド（レキサー、
  import リゾルバ、アーティファクトパイプライン）とプラグイン可能なバックエンド。
  外部パッケージ [`@vx3/solc-compiler`](https://github.com/nk4dev/vx-solc) を使用。
- **リアルタイムダッシュボード** — `vx3 dash` でダーク UI の開発ダッシュボードを起動。
  ライブブロック番号、ガス料金、RPC ステータス、SSE アクティビティログを表示。
- **フロントエンドテンプレート** — React・Vue スターター、VX3 プロジェクト向け
  Hardhat パッケージを同梱。
- **プログラマティック API & UI コンポーネント** — デュアル ESM/CJS およびブラウザ対応バンドル。
  すべての CLI コマンドを TypeScript 関数として提供し、UI コンポーネント
  （`ConnectWallet`, `SendPayment`, `GasTracker`, `NFTMinter`, `Payment`）と
  フック／Composable（`useWallet`, `useGasTracker`, `usePayment`,
  `usePaymentStatus`, `usePaymentDialog`）を `vx3/react` および `vx3/vue` から利用可能。
  `react`, `react-dom`, `vue` は任意の peer dependency で、使用時のみ必要。

## インストール

```bash
git clone https://github.com/nk4dev/vx
cd vx
bun i
bun run build
bun link        # `vx3` バイナリをグローバルに公開
```

## CLI

```bash
vx3 <コマンド> [...オプション]
```

| コマンド | 説明 |
| --- | --- |
| `init [name]` | テンプレートからプロジェクトディレクトリ（`name`、省略時 `my-vx-project`）を作成。既存なら失敗。 |
| `create [name]` | プロジェクトをスキャフォールド（名前省略時は対話モード）。 |
| `api` | ローカルヘルパー API サーバーをポート 8545 で起動。EVM は動かさない。エンドポイント: `/api`、`/api/block`、`/api/accounts`、`/api/pay`（POST）、`/events`（SSE）、`/debug`（`--debug` 時）。`vx.config.json` の RPC を使用。オプション: `--host`, `--port`, `--debug`, `--env`, `--chains`, `--allow-origin <origin>`（フロントエンドの開発サーバから `/api/pay` を呼べるようにする）。（`node` は非推奨エイリアス。） |
| `dash` | **リアルタイム開発ダッシュボードを起動（ポート 4000）。** |
| `setup hardhat\|react` | Hardhat または React フロントエンドを追加。 |
| `rpc init\|list` | 初期 `vx.config.json` を作成 / 設定された RPC URL を表示。 |
| `pay <to> <amount>` | トランザクション送信。オプション: `-r/--rpc`, `-k/--key`（`PRIVATE_KEY` 環境変数を推奨）, `--json`。 |
| `gas` | RPC から現在のガス料金を表示。オプション: `--rpc`, `--json`。 |
| `ipfs fetch <cid> [gateway]` | CID で IPFS からコンテンツを取得（gateway 省略時は `vx.config.json` の値）。 |
| `nft mint <contract>` | NFT をミント。オプション: `--to`, `--id`, `--uri`, `--fn`, `--rpc`, `--key`, `--json`。 |
| `generate template/<react\|vue> [dir]` | テンプレートを生成（`generate list` で一覧、`--debug` でローカル SDK を使用）。`--sdk-version <version>` を指定しない限り、公開済みの最新 `vx3` に依存。 |
| `compile <entry.sol>` | VXC でコンパイル。オプション: `-o/--out`（既定 `artifacts/vxc`）, `--optimize`, `--runs`（200）, `--evm`, `--base`, `--metadata`, `--remap k=v`。 |
| `sol hello` | Solidity ヘルパーサンプル。 |
| `info` | リモートの VX プラットフォームバージョンを表示。 |
| `--version`, `-v` | SDK バージョンを表示。 |
| `help` | ヘルプ画面を表示。 |

### ダッシュボード（`vx3 dash`）

```bash
vx3 dash                   # http://127.0.0.1:4000
vx3 dash --port 5000       # ポート指定
vx3 dash --host 0.0.0.0    # 全インターフェースにバインド
vx3 dash --open            # ブラウザを自動で開く
```

> **注意:** `--host 0.0.0.0` を指定するとダッシュボードの `/api/*`
> エンドポイントがネットワーク全体に公開されます。認証機能はないため、
> 信頼できるネットワークでのみ使用してください。

ダッシュボードのエンドポイント:

| エンドポイント | メソッド | 説明 |
| --- | --- | --- |
| `/` | GET | ダッシュボード HTML |
| `/api/status` | GET | サーバー + RPC ステータス |
| `/api/block` | GET | 最新ブロック番号 |
| `/api/gas` | GET | EIP-1559 ガス料金データ |
| `/api/rpc` | GET | RPC 設定リスト |
| `/events` | GET | SSE ストリーム（ブロック + ガス、4 秒ごと） |

### VXC でコントラクトをコンパイル

```bash
vx3 compile contracts/Token.sol \
  --out build \
  --optimize --runs 1000 \
  --evm cancun \
  --remap @openzeppelin/=node_modules/@openzeppelin/
```

アーティファクト（`<Contract>.json` + `vxc.manifest.json`）は `--out` に出力され、
デプロイ可能な状態で保存されます。
コンパイラ本体: [`@vx3/solc-compiler`](https://github.com/nk4dev/vx-solc)。

### フロントエンドコンポーネント（`vx3/react` & `vx3/vue`）

```tsx
// React（他にも Payment, useWallet, useGasTracker, usePayment, usePaymentStatus, usePaymentDialog をエクスポート）
import { ConnectWallet, SendPayment, GasTracker, NFTMinter } from 'vx3/react';
```

```ts
// Vue 3（他にも useWallet, useGasTracker をエクスポート）
import { ConnectWallet, SendPayment, GasTracker, NFTMinter } from 'vx3/vue';
```

## パッケージ

| パッケージ | パス | 用途 |
| --- | --- | --- |
| `@vx3/hardhat` | `packages/hardhat` | VX3 プロジェクト向け Hardhat 設定プリセット。 |
| `@vx3/template` | `packages/template` | デフォルトプロジェクトテンプレート。 |
| `@vx3/react-template` | `packages/react-template` | React スターター。 |
| `@vx3/vue-template` | `packages/vue-template` | Vue スターター。 |

## 開発

```bash
bun run build           # TypeScript → dist/ にコンパイル
bun run test            # jest テストスイート
bun run lint             # eslint
bun run format           # prettier
```

## 連絡先

[nknighta@varius.technology](mailto:nknighta@varius.technology)

## ライセンス

MIT
