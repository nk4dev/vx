# VX3 SDK (vx3) コードベース構造・インポート関係マップ

- **対象SDK**: `vx3`（`/home/nknighta/_varius/_vx/sdk` / `package.json` `version: "0.1.6"` / `features-preview`）
- **対象ファイル数**: `src/**/*.ts` 全 **76 ファイル**
- **ビルド構成**: TypeScript (`tsc` → CJS `dist/*.js` + `dist/*.d.ts`) + Bun (`scripts/build-esm.mjs` → ESM `dist/esm/*.mjs`)
- **Tree-shaking**: `package.json` に `"sideEffects": false` を設定

## 公開エントリポイント一覧（`package.json` `exports`）

| Subpath | CJS / Node Entry | ESM Entry | Type Declarations | Target |
| --- | --- | --- | --- | --- |
| `.` (`vx3`) | `dist/index.js` | `dist/esm/index.mjs` (browser: `index.browser.mjs`) | `dist/index.d.ts` | Node / Browser |
| `./react` | `dist/front_api/react.js` | `dist/esm/front_api/react.mjs` | `dist/front_api/react.d.ts` | Browser (React >= 18) |
| `./vue` | `dist/front_api/vue.js` | `dist/esm/front_api/vue.mjs` | `dist/front_api/vue.d.ts` | Browser (Vue >= 3.3) |
| `./core/config` | `dist/core/config.js` | `dist/esm/core/config.mjs` | `dist/core/config.d.ts` | Node |
| `./schemas` | `dist/schemas/index.js` | `dist/esm/schemas/index.mjs` | `dist/schemas/index.d.ts` | Browser / Node |
| `./mcp` | `dist/mcp/index.js` | `dist/esm/mcp/index.mjs` | `dist/mcp/index.d.ts` | Node |
| `./testing` | `dist/testing/index.js` | `dist/esm/testing/index.mjs` | `dist/testing/index.d.ts` | Node |
| `./data` | `dist/core/data/index.js` | `dist/esm/core/data/index.mjs` | `dist/core/data/index.d.ts` | Browser / Node |
| `./errors` | `dist/core/errors.js` | `dist/esm/core/errors.mjs` | `dist/core/errors.d.ts` | Browser / Node |
| `./payment` | `dist/payment/index.js` | `dist/esm/payment/index.mjs` | `dist/payment/index.d.ts` | Browser / Node |
| `./nft` | `dist/nft/index.js` | `dist/esm/nft/index.mjs` | `dist/nft/index.d.ts` | Browser / Node |
| `./deploy` | `dist/deploy/index.js` | `dist/esm/deploy/index.mjs` | `dist/deploy/index.d.ts` | Node |
| `./chains` | `dist/core/chains/index.js` | `dist/esm/core/chains/index.mjs` | `dist/core/chains/index.d.ts` | Browser / Node |

---

## アーキテクチャ全体像（依存グラフ）

```mermaid
flowchart TD
  CLI["CLI Layer (src/cli.ts, src/command/*)"]
  SERVER["Local Server Layer (src/server/*)"]
  MCP["MCP Layer (src/mcp/index.ts)"]
  TEST["Testing Harness (src/testing/index.ts)"]
  ENTRY_NODE["Root Entry (src/index.ts)"]
  ENTRY_BR["Browser Entry (src/index.browser.ts)"]
  REACT["React SDK (src/front_api/react.ts, components/*, hooks/*)"]
  VUE["Vue 3 SDK (src/front_api/vue.ts, vue/*)"]
  DOMAIN["Domain Write Layer (payment/, nft/, deploy/)"]
  CHAINS["Chains & AA (core/chains/*)"]
  DATA["RPC & Chain Data (core/data/, core/rpc/client.ts)"]
  SCHEMAS["JSON Schemas (schemas/index.ts)"]
  CORE_NODE["Node Core (core/config.ts, contract.ts, ipfs.ts, rpc/manager.ts)"]
  POLICY["Policy & Simulation (core/policy.ts)"]
  LOGGER["Observability (core/logger.ts)"]
  ERRORS["Errors Leaf (core/errors.ts)"]
  TYPES["Shared Types (types/*)"]
  LIBS["Libs (libs/builder.ts, libs/html.ts, config.ts)"]

  CLI --> DOMAIN
  CLI --> SERVER
  CLI --> CORE_NODE
  CLI --> DATA
  CLI --> LIBS

  SERVER --> DOMAIN
  SERVER --> DATA
  SERVER --> CORE_NODE
  SERVER --> LOGGER
  SERVER --> LIBS

  MCP --> DOMAIN
  MCP --> DATA
  MCP --> SCHEMAS
  MCP --> ERRORS
  MCP --> TYPES

  TEST --> TYPES

  ENTRY_NODE --> DOMAIN
  ENTRY_NODE --> CHAINS
  ENTRY_NODE --> DATA
  ENTRY_NODE --> CORE_NODE
  ENTRY_NODE --> POLICY
  ENTRY_NODE --> LOGGER
  ENTRY_NODE --> ERRORS
  ENTRY_NODE -. lazy require .-> REACT

  ENTRY_BR --> DOMAIN
  ENTRY_BR --> CHAINS
  ENTRY_BR --> DATA
  ENTRY_BR --> POLICY
  ENTRY_BR --> LOGGER
  ENTRY_BR --> ERRORS
  ENTRY_BR --> REACT

  REACT --> DATA
  REACT --> TYPES
  VUE --> DATA
  VUE --> TYPES

  DOMAIN --> POLICY
  DOMAIN --> LOGGER
  DOMAIN --> ERRORS
  DOMAIN --> TYPES

  CHAINS --> DOMAIN
  CHAINS --> DATA
  CHAINS --> LOGGER
  CHAINS --> ERRORS
  CHAINS --> TYPES

  DATA --> ERRORS
  DATA --> LOGGER
  SCHEMAS --> ERRORS
  POLICY --> ERRORS
  POLICY --> TYPES
  CORE_NODE --> ERRORS
  LOGGER --> ERRORS
```

### 依存設計ルール
- **循環参照なし**: `core/errors.ts`、`front_api/amount.ts`、`libs/html.ts`、`types/wallet.ts` が内部依存ゼロの最下層リーフモジュール。
- **フレームワーク完全分離**: `front_api/react.ts` 系は `vue` を、`front_api/vue.ts` 系は `react` を一切 import しない（`test/exports-esm.test.js` で検証）。
- **CJS / React 任意依存**: `src/index.ts` は `react` を `Object.defineProperty` の遅延 getter で参照し、React 未インストール環境でも `require('vx3')` が動作する（`test/exports-no-react.test.js` で検証）。

---

## ランタイム境界（Browser-Safe vs Node-Only）

| 区分 | モジュール | 制約 / 根拠 |
| --- | --- | --- |
| **Browser-Safe** | `src/index.browser.ts`, `src/core/errors.ts`, `src/core/logger.ts`, `src/core/policy.ts`, `src/core/rpc/client.ts`, `src/core/data/index.ts`, `src/core/chains/*`, `src/payment/index.ts`, `src/nft/index.ts`, `src/schemas/index.ts`, `src/front_api/**`, `src/types/*`, `src/libs/html.ts` | Node 組み込みモジュール（`fs`, `path`, `http`, `module` 等）不使用。標準 `fetch` / `AbortController` / `BigInt` で動作 |
| **Node-Only** | `src/index.ts`, `src/cli.ts`, `src/config.ts`, `src/command/*`, `src/core/config.ts`, `src/core/contract.ts`, `src/core/ipfs.ts`, `src/core/rpc/command.ts`, `src/core/rpc/config.ts`, `src/core/rpc/connect.ts`, `src/core/rpc/manager.ts`, `src/deploy/index.ts`, `src/mcp/index.ts`, `src/testing/index.ts`, `src/server/*`, `src/libs/builder.ts`, `src/examples/rpc-examples.ts` | `node:fs`, `node:path`, `node:http`, `node:net`, `node:child_process`, `node:readline`, `node:module` を使用 |

---

## モジュール別ファイル役割・インポート関係（全76ファイル）

### 1. エントリポイント & パッケージ定数（3ファイル）

| ファイル | 行数 | 役割 | 主要 Export | Import（内部 / 外部） |
| --- | :---: | --- | --- | --- |
| `src/index.ts` | 162 | Node/CJS ルートエントリ。全公開 API を統合し、React API は遅延 getter で公開 | `default` (`vx`), `instance`, `vx`, `payment`, `deploy`, `deployContract`, `loadArtifact`, `saveDeployment`, `loadDeployment`, `mintNFT`, `VxError`, `classifyRpcError`, `redactSecrets`, `NOOP_LOGGER`, `createConsoleLogger`, `createEvmChainAdapter`, `ChainRegistry`, `validateTxPolicy`, `simulateTransaction`, `getBalanceWei`, React 宣言群 | `./core/contract`, `./core/data`, `./payment/index`, `./nft/index`, `./deploy/index`, `./core/errors`, `./core/logger`, `./core/chains`, `./core/policy`, `./types/*`, 遅延 `require('./front_api/react')` |
| `src/index.browser.ts` | 90 | ブラウザ ESM ルートエントリ。Node `fs` 依存（`instance` / `getRpcUrl` / `deploy`）を除外 | `default` (`vx`), `vx`, `data`, `getBlockNumber`, `getBalance`, `getBalanceWei`, `getGasFees`, `payment`, `sendPayment`, `nft`, `mintNFT`, `VxError`, `classifyRpcError`, `redactSecrets`, `NOOP_LOGGER`, `createConsoleLogger`, `createEvmChainAdapter`, `ChainRegistry`, `validateTxPolicy`, `simulateTransaction`, React API | `./core/data`, `./payment/index`, `./nft/index`, `./core/errors`, `./core/logger`, `./core/chains`, `./core/policy`, `./front_api/react`, `./types/*` |
| `src/config.ts` | 44 | `package.json` から SDK バージョン・パッケージ名・API バージョンを解決 | `SDK_VERSION`, `SDK_PACKAGE_NAME`, `SDK_DEPENDENCY_RANGE`, `API_VERSION`, `NAME` | `node:fs`, `node:path` |

### 2. コア基盤（7ファイル）

| ファイル | 行数 | 役割 | 主要 Export | Import（内部 / 外部） |
| --- | :---: | --- | --- | --- |
| `src/core/errors.ts` | 152 | 構造化エラー体系・エラー分類・秘密情報マスク（無依存リーフ） | `VxErrorCode`, `VxErrorOptions`, `redactSecrets`, `VxError`, `classifyRpcError` | なし |
| `src/core/logger.ts` | 104 | 構造化ロガー・ライフサイクルフック定義・安全呼び出しヘルパー | `VxLogLevel`, `VxLogger`, `VxHooks`, `NOOP_LOGGER`, `createConsoleLogger`, `safeInvokeHook` | `./errors` |
| `src/core/policy.ts` | 136 | 送信前ガードレール検証（`allowedRecipients`, `maxAmountWei`, `allowedChainIds`）と `eth_call`/`estimateGas` シミュレーション | `PolicyCheckParams`, `validateTxPolicy`, `SimulationProvider`, `simulateTransaction` | `./errors`, `../types/signer`, `ethers` |
| `src/core/config.ts` | 406 | `vx.config.js` / `vx.config.json` の探索・読み込み・スキーマ検証・書き込み | `VxConfigError` (`extends VxError`), `loadVxConfig`, `loadCompilerConfig`, `loadNetworksConfig`, `getNetworkRpcUrl`, `loadDeployConfig`, `validateRpcConfigArray`, `toRpcUrl`, `getRpcEndpoints`, `getFirstRpcUrl`, `getIpfsEntries`, `DEFAULT_VX_CONFIG`, `writeVxConfig` | `./errors`, `node:fs`, `node:module`, `node:path` |
| `src/core/contract.ts` | 54 | 設定ファイルから RPC URL と `Instance` を解決するライブラリセーフラッパー | `getRpcUrl`, `Instance`, `instance`, `default` | `./config` |
| `src/core/ipfs.ts` | 106 | `vx.config.*` の IPFS エントリ検索およびゲートウェイからの CID 取得 | `IpfsApi`, `IpfsEntry`, `loadVxConfig`, `findIpfsEntries`, `fetchFromGateway`, `fetchCid` | `./config` |
| `src/core/sdk.ts` | 6 | `core/data` の薄い再エクスポート | `getBlockNumber`, `getBalance`, `getGasFees` | `./data` |

### 3. コア RPC・データ・マルチチェーン（9ファイル）

| ファイル | 行数 | 役割 | 主要 Export | Import（内部 / 外部） |
| --- | :---: | --- | --- | --- |
| `src/core/rpc/client.ts` | 223 | `fetch` ベース JSON-RPC 2.0 クライアント（連番ID・タイムアウト・リトライ・fallbackUrls・フック）と `BigInt` 単位変換 | `JsonRpcCallOptions`, `jsonRpcCall`, `formatUnits`, `formatEther` | `../errors`, `../logger` |
| `src/core/rpc/manager.ts` | 176 | `rpcs/*.json` ファイル群の CRUD・一覧・表示管理 | `saveRpcConfig`, `loadRpcConfig`, `listRpcConfigs`, `createDefaultRpcConfig`, `addRpcEndpoint`, `displayRpcConfig` | `../config`, `fs`, `path` |
| `src/core/rpc/command.ts` | 50 | `vx3 rpc init\|list` CLI サブコマンド実行 | `rpc` | `./config`, `./connect`, `node:process` |
| `src/core/rpc/config.ts` | 12 | `DEFAULT_VX_CONFIG` を使った初期設定ファイル作成 | `rpc_create_config` | `../config` |
| `src/core/rpc/connect.ts` | 23 | 設定ファイル読み込み・RPC URL 表示ヘルパー | `load_rpc_config`, `view_rpc_config` | `../config` |
| `src/core/data/index.ts` | 109 | ブロック高・残高（`bigint` / `number`）・EIP-1559/legacy ガス料金取得 | `getBlockNumber`, `getBalanceWei`, `getBalance`, `GasFees`, `getGasFees` | `../rpc/client` |
| `src/core/chains/types.ts` | 85 | `ChainAdapter` 抽象および ERC-4337（`UserOperationInput`, `PaymasterClient`, `SmartAccountSigner`）境界 | `ChainFamily`, `ChainPaymentRequest`, `ChainPaymentResponse`, `ChainAdapter`, `UserOperationInput`, `PaymasterSponsorResult`, `PaymasterClient`, `SmartAccountSigner` | `../data`, `../logger`, `../../types/signer` |
| `src/core/chains/evm.ts` | 103 | 標準 EVM アダプタ生成および複数チェーン管理レジストリ | `EvmChainAdapterOptions`, `createEvmChainAdapter`, `ChainRegistry` | `../data`, `../errors`, `../logger`, `../../payment`, `./types` |
| `src/core/chains/index.ts` | 16 | `chains` モジュールのバレル再エクスポート | `evm.ts` / `types.ts` の全公開シンボル | `./evm`, `./types` |

### 4. トランザクション・デプロイ層（3ファイル）

| ファイル | 行数 | 役割 | 主要 Export | Import（内部 / 外部） |
| --- | :---: | --- | --- | --- |
| `src/payment/index.ts` | 161 | ETH 送金実行（`signer`/`privateKey`、`policy`、`dryRun`、フック、`confirmations`） | `SendPaymentOptions`, `SendPaymentResult`, `sendPayment`, `default` | `../core/errors`, `../core/logger`, `../core/policy`, `../types/signer`, `ethers` |
| `src/nft/index.ts` | 197 | ERC-721 NFT ミント（コード存在確認・オーバーロード自動選択・`signer`・`policy`・`dryRun`・フック） | `mintNFT`, `default` | `../core/errors`, `../core/logger`, `../core/policy`, `../types/nft`, `../types/signer`, `ethers` |
| `src/deploy/index.ts` | 325 | VXC/Hardhat アーティファクト読込・コントラクトデプロイ（`signer`・`policy`・`dryRun`）・デプロイ記録保存/読込 | `loadArtifact`, `saveDeployment`, `loadDeployment`, `deployContract`, `default` | `../core/config`, `../core/errors`, `../core/logger`, `../core/policy`, `../types/signer`, `../types/deploy`, `ethers`, `node:fs`, `node:path` |

### 5. Agent-Ready & テストハーネス（3ファイル）

| ファイル | 行数 | 役割 | 主要 Export | Import（内部 / 外部） |
| --- | :---: | --- | --- | --- |
| `src/schemas/index.ts` | 393 | draft 2020-12 互換 JSON Schema 定義と軽量ランタイム入力バリデータ | `JsonSchemaType`, `JsonSchema`, `vxErrorSchema`, 各操作 Input/Output スキーマ, `vxSchemas`, `validateInput` | `../core/errors` |
| `src/mcp/index.ts` | 311 | MCP ツール定義アダプタ（状態変更ツールはデフォルト `dryRun: true`、構造化 JSON 返却） | `VxMcpToolError`, `VxMcpToolResult`, `VxMcpToolDefinition`, `CreateVxMcpToolsOptions`, `createVxMcpTools`, `findVxMcpTool` | `../core/data`, `../core/errors`, `../deploy`, `../nft`, `../payment`, `../schemas`, `../types/signer`, `ethers` |
| `src/testing/index.ts` | 198 | 公開テストハーネス（実 HTTP JSON-RPC モックサーバー・秘密鍵不要テスト Signer） | `MockRpcRequest`, `MockRpcErrorDirective`, `MockRpcHandler`, `MockRpcServerOptions`, `MockRpcServer`, `createMockRpcServer`, `TestSignerOptions`, `TestSigner`, `createTestSigner` | `../types/signer`, `ethers`, `node:http`, `node:net` |

### 6. CLI コマンド層（14ファイル）

| ファイル | 行数 | 役割 | 主要 Export | Import（内部 / 外部） |
| --- | :---: | --- | --- | --- |
| `src/cli.ts` | 7 | `vx3` バイナリエントリポイント（`main()` 起動） | なし | `./command/cmd` |
| `src/command/cmd.ts` | 313 | CLI コマンドディスパッチャ・グローバルヘルプ・`create`/`init`/`setup`/`info` 等 | `main`, `default` | `../config`, `./input`, `../server/dev`, `../core/rpc/command`, `./gas`, `./pjmake`, `./setup`, `./pay`, `./ipfs`, `./generate`, `./compile`, `./deploy`, `./dash`, `./nft`, `fs`, `path` |
| `src/command/compile.ts` | 148 | `vx3 compile`（`@vx3/solc-compiler` 呼び出しと `vx.config.*` の `compiler` 設定マージ） | `handleCompileCommand` | `../core/config`, `@vx3/solc-compiler`, `path` |
| `src/command/dash.ts` | 15 | `vx3 dash`（ダッシュボードサーバー起動ラッパー） | `handleDashCommand` | `../server/dashboard` |
| `src/command/deploy.ts` | 316 | `vx3 deploy`（コントラクトデプロイ・`--compile`・`--network`・`--script`・`--json`） | `handleDeployCommand` | `../deploy/index`, `../core/config`, `./compile`, `node:child_process`, `node:fs`, `node:path` |
| `src/command/gas.ts` | 66 | `vx3 gas`（ガス代取得・表示・`--json`） | `handleGasCommand` | `../core/data/index`, `../core/config` |
| `src/command/generate.ts` | 334 | `vx3 generate`（React/Vue テンプレート生成・`--sdk-version`・`--debug`） | `TemplateName`, `GenerateOptions`, `AVAILABLE_TEMPLATES`, `isTemplateName`, `generateTemplate`, `handleGenerateCommand` | `../config`, `fs`, `path` |
| `src/command/input.ts` | 47 | 対話型プロジェクト作成プロンプト（`vx3 create` 引数省略時） | `shellHandler`, `default` | `./pjmake`, `node:process`, `node:readline` |
| `src/command/ipfs.ts` | 38 | `vx3 ipfs fetch <cid>` サブコマンド | `handleIpfsCommand` | `../core/ipfs` |
| `src/command/nft.ts` | 129 | `vx3 nft mint` サブコマンド（`process.exitCode` 方式・`--json`） | `handleNftCommand` | `../core/contract`, `../nft/index` |
| `src/command/pay.ts` | 110 | `vx3 pay` サブコマンド（`process.exitCode` 方式・`--json`・`--key` 警告） | `handlePayCommand` | `../core/contract`, `../payment/index` |
| `src/command/pjmake.ts` | 100 | `vx3 init`（プロジェクト雛形ディレクトリと `package.json` 生成） | `init` | `../libs/builder`, `fs`, `path` |
| `src/command/rpc.ts` | 316 | 対話型/コマンドライン RPC 設定管理ヘルパー | `handleRpcCommand` | `../core/rpc/manager` |
| `src/command/setup.ts` | 229 | `vx3 setup <contracts\|react>` 既存プロジェクトへの構成追加 | `setup` | `../config`, `fs`, `path` |

### 7. ローカルサーバー & ユーティリティ・サンプル（8ファイル）

| ファイル | 行数 | 役割 | 主要 Export | Import（内部 / 外部） |
| --- | :---: | --- | --- | --- |
| `src/server/dev.ts` | 457 | `vx3 api` ローカルプロキシサーバー（`/api/block`, `/api/accounts`, `/api/pay`, Origin 検証, `Idempotency-Key`, `--show-keys`） | `isAllowedOrigin`, `localServer`, `default` | `../core/data`, `../core/contract`, `../core/config`, `../payment/index`, `../core/logger`, `../types/signer`, `./sse`, `./webview`, `http`, `net` |
| `src/server/dashboard.ts` | 160 | `vx3 dash` ダッシュボード HTTP サーバー（`/api/status`, `/api/block`, `/api/gas`, `/api/rpc`, `/events`） | `startDashboard` | `../core/data`, `../core/contract`, `../core/config`, `./sse`, `./dashview`, `http` |
| `src/server/dashview.ts` | 430 | ダッシュボード UI 用 HTML ビルダー | `dashViewBuilder`, `default` | `../config`, `../libs/html` |
| `src/server/sse.ts` | 85 | Server-Sent Events ハブと RPC ポーリング | `SseHub`, `RpcPollOptions`, `startRpcPolling` | `../core/data`, `http` |
| `src/server/webview.ts` | 327 | `vx3 api --debug` 向けデバッグ HTML ビルダー | `localWebViewBuilder`, `default` | `../core/contract`, `../libs/html` |
| `src/libs/builder.ts` | 47 | 生成プロジェクト用 `package.json` テンプレート作成 | `buildPackageJson`, `createPackageJson` | `../config`, `fs`, `path` |
| `src/libs/html.ts` | 16 | HTML エスケープ・安全なインライン JSON シリアライズ（無依存リーフ） | `escapeHtml`, `toSafeInlineJson` | なし |
| `src/examples/rpc-examples.ts` | 76 | `core/rpc/manager` の利用サンプルスクリプト | `runExamples` | `../core/rpc/manager` |

### 8. フロントエンド SDK — React & 共通フロント基盤（15ファイル）

| ファイル | 行数 | 役割 | 主要 Export | Import（内部 / 外部） |
| --- | :---: | --- | --- | --- |
| `src/front_api/amount.ts` | 50 | `BigInt` ベースの厳密な ETH/wei 変換・乗算（無依存リーフ） | `ethToWei`, `ethToWeiHex`, `multiplyEthToWei`, `weiToEthString` | なし |
| `src/front_api/gas.ts` | 79 | ブラウザ向けガス料金・混雑度取得（`DEFAULT_BROWSER_RPC_URL` 定義） | `DEFAULT_BROWSER_RPC_URL`, `fetchGasFeeData` | `../types/front_components`, `../types/wallet` |
| `src/front_api/rpc-payment.ts` | 104 | `rpc` / `wallet` / `api` 3モードの送金実装 | `payViaRpc`, `payViaWallet`, `payViaApi` | `../core/rpc/client`, `./amount`, `./gas`, `../types/payment` |
| `src/front_api/payment.ts` | 240 | React `<Payment />` コンポーネント | `Payment`, `default` | `../types/payment`, `./gas`, `./rpc-payment`, `react` |
| `src/front_api/react.ts` | 57 | `vx3/react` バレルエントリ | `sendETHRequestQuery` + React 全コンポーネント/フック/型 | `./payment`, `./components/*`, `./hooks/*`, `../types/payment`, `../types/front_components` |
| `src/front_api/components/ConnectWallet.ts` | 136 | React `<ConnectWallet />` コンポーネント | `ConnectWallet`, `default` | `../hooks/use-wallet`, `../../types/front_components`, `react` |
| `src/front_api/components/GasTracker.ts` | 128 | React `<GasTracker />` コンポーネント | `GasTracker`, `default` | `../hooks/use-gas-tracker`, `../../types/front_components`, `react` |
| `src/front_api/components/NFTMinter.ts` | 170 | React `<NFTMinter />` コンポーネント | `NFTMinter`, `default` | `../hooks/use-wallet`, `../hooks/use-nft-minter`, `../../types/front_components`, `react` |
| `src/front_api/components/SendPayment.ts` | 5 | `<Payment />` を再エクスポートするエイリアス | `default` | `../payment` |
| `src/front_api/hooks/index.ts` | 7 | React フック群のバレル再エクスポート | 全フック再エクスポート | `./use-*` |
| `src/front_api/hooks/use-wallet.ts` | 219 | React `useWallet()` フック & 純粋ヘルパー（`switchChain`, `refreshBalance`, `balanceWei`） | `toHexChainId`, `switchWalletChain`, `fetchWalletBalanceWei`, `useWallet` | `../../types/front_components`, `../../types/wallet`, `react` |
| `src/front_api/hooks/use-gas-tracker.ts` | 39 | React `useGasTracker()` ポーリングフック | `useGasTracker` | `../../types/front_components`, `../gas`, `react` |
| `src/front_api/hooks/use-payment.ts` | 69 | React `usePayment()` 決済フック（`rpc`/`wallet`/`api`） | `usePayment` | `../../types/payment`, `../rpc-payment`, `react` |
| `src/front_api/hooks/use-payment-status.ts` | 37 | React `usePaymentStatus()` 状態管理フック | `usePaymentStatus` | `../../types/payment`, `react` |
| `src/front_api/hooks/use-payment-dialog.ts` | 23 | React `usePaymentDialog()` モーダル開閉フック | `usePaymentDialog` | `../../types/payment`, `react` |
| `src/front_api/hooks/use-nft-minter.ts` | 220 | React `useNFTMinter()` フック・`BigInt` 合計額計算・`DEFAULT_MINT_SELECTOR` | `DEFAULT_MINT_SELECTOR`, `computeTotalEth`, `mintViaApi`, `mintViaRpc`, `mintViaWallet`, `useNFTMinter` | `./use-wallet`, `../amount`, `../../core/rpc/client`, `../gas`, `../../types/front_components`, `../../types/wallet`, `react` |

### 9. フロントエンド SDK — Vue 3（7ファイル）

| ファイル | 行数 | 役割 | 主要 Export | Import（内部 / 外部） |
| --- | :---: | --- | --- | --- |
| `src/front_api/vue.ts` | 28 | `vx3/vue` バレルエントリ | Vue 全コンポーネント/Composables/型 | `./vue/components/*`, `./vue/composables/*`, `../types/payment`, `../types/front_components` |
| `src/front_api/vue/components/ConnectWallet.ts` | 146 | Vue 3 `<ConnectWallet />` コンポーネント | `ConnectWallet`, `default` | `../composables/use-wallet`, `vue` |
| `src/front_api/vue/components/GasTracker.ts` | 128 | Vue 3 `<GasTracker />` コンポーネント | `GasTracker`, `default` | `../composables/use-gas-tracker`, `vue` |
| `src/front_api/vue/components/NFTMinter.ts` | 193 | Vue 3 `<NFTMinter />` コンポーネント | `NFTMinter`, `default` | `../composables/use-wallet`, `../../amount`, `../../../types/wallet`, `vue` |
| `src/front_api/vue/components/SendPayment.ts` | 227 | Vue 3 `<SendPayment />` コンポーネント（`rpc`/`wallet`/`api`） | `SendPayment`, `default` | `../../amount`, `../../gas`, `../../rpc-payment`, `../../../types/payment`, `../../../types/wallet`, `vue` |
| `src/front_api/vue/composables/use-gas-tracker.ts` | 39 | Vue 3 `useGasTracker()` Composable | `useGasTracker` | `../../../types/front_components`, `../../gas`, `vue` |
| `src/front_api/vue/composables/use-wallet.ts` | 164 | Vue 3 `useWallet()` Composable（`switchChain`, `refreshBalance`, `balanceWei`） | `useWallet` | `../../../types/wallet`, `vue` |

### 10. 共通型定義（6ファイル）

| ファイル | 行数 | 役割 | 主要 Export | Import（内部 / 外部） |
| --- | :---: | --- | --- | --- |
| `src/types/wallet.ts` | 43 | 正典 `WalletState` と EIP-1193 プロバイダ型（無依存リーフ） | `Eip1193Provider`, `WalletStatus`, `WalletState`, `UseWalletOptions` | なし |
| `src/types/signer.ts` | 43 | `VxSigner`・`TxPolicy`・`SimulateResult` ガードレール型 | `VxSigner`, `TxPolicy`, `SimulateResult` | `ethers` |
| `src/types/payment.ts` | 61 | 決済モード・状態・コンポーネント Props 型 | `PaymentMode`, `PaymentStatus`, `PaymentResult`, `PaymentOptions`, `PaymentProps`, `PaymentState`, `PaymentDialogControl` | `react` |
| `src/types/nft.ts` | 46 | NFT ミントオプション・結果型（`signer`/`policy`/`dryRun`/`logger`/`hooks`） | `MintNFTOptions`, `MintNFTResult` | `../core/logger`, `./signer`, `ethers` |
| `src/types/deploy.ts` | 78 | アーティファクト・デプロイオプション・記録型（`policy`/`dryRun`/`logger`/`hooks`） | `ContractArtifactInput`, `LoadedArtifact`, `DeployContractOptions`, `DeployContractResult`, `DeploymentRecord` | `../core/logger`, `./signer`, `ethers` |
| `src/types/front_components.ts` | 81 | UI コンポーネント Props および `BrowserWalletState` 型 | `BrowserWalletState`, `ConnectWalletProps`, `GasFeeData`, `GasTrackerProps`, `NFTMintMode`, `NFTMintStatus`, `NFTMintOptions`, `NFTMintResult`, `NFTMintState`, `NFTMinterProps` | `react` |

---

## 主要処理フローの呼び出しチェーン

1. **CLI 決済 (`vx3 pay`)**
   - `src/cli.ts` → `src/command/cmd.ts` → `src/command/pay.ts` → `src/core/contract.ts` (`getRpcUrl`) → `src/core/config.ts` (`loadVxConfig`) → `src/payment/index.ts` (`sendPayment`) → `src/core/policy.ts` (`validateTxPolicy` / `simulateTransaction`) → `src/core/logger.ts` (`safeInvokeHook`) → `ethers`
2. **コントラクトデプロイ (`vx3 deploy`)**
   - `src/cli.ts` → `src/command/cmd.ts` → `src/command/deploy.ts` →（任意で `src/command/compile.ts` → `@vx3/solc-compiler`）→ `src/core/config.ts` (`getNetworkRpcUrl` / `loadDeployConfig`) → `src/deploy/index.ts` (`loadArtifact` → `deployContract` → `saveDeployment`) → `src/core/policy.ts`
3. **MCP ツール呼び出し (`vx3/mcp`)**
   - `src/mcp/index.ts` (`createVxMcpTools`) → `src/schemas/index.ts` (`validateInput`) → `src/core/data/index.ts` / `src/payment/index.ts` / `src/nft/index.ts` / `src/deploy/index.ts`（書き込み系はデフォルト `dryRun: true`）→ `src/core/errors.ts` (`classifyRpcError`)
4. **フロントエンド NFT ミント (`vx3/react`)**
   - `src/front_api/components/NFTMinter.ts` → `src/front_api/hooks/use-nft-minter.ts` (`computeTotalEth` → `src/front_api/amount.ts`) → `mode === 'rpc'` 時は `src/core/rpc/client.ts` (`jsonRpcCall`)、`mode === 'wallet'` 時は `use-wallet.ts` (`Eip1193Provider`)、`mode === 'api'` 時は `fetch('/api/nft/mint')`
5. **ローカル API サーバー (`vx3 api`)**
   - `src/command/cmd.ts` → `src/server/dev.ts` (`isAllowedOrigin`, `Idempotency-Key` キャッシュ, `showKeys` 制御) → `src/payment/index.ts` (`sendPayment`) / `src/core/data/index.ts` (`getBlockNumber`) / `src/server/sse.ts` (`SseHub`) / `src/server/webview.ts`
