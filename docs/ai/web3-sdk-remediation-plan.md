# VX3 SDK (vx3) ギャップ修正計画

- **参照元レポート**: [web3-sdk-gap-analysis.md](web3-sdk-gap-analysis.md)
- **対象SDK**: `vx3`（`/home/nknighta/_varius/_vx/sdk` / 現状 `v0.1.6` → 目標 `v0.2.0`）
- **作成日**: 2026-12-27
- **基本方針**:
  1. **後方互換維持**: 既存 API の破壊的変更を避け、旧シグネチャ（例: `privateKey`, `getBalance`）は `@deprecated` として一定期間維持する。
  2. **P0 優先**: セキュリティ（Signer 分離・ポリシーガードレール）と信頼性（構造化エラー・RPC リトライ・事前シミュレーション）を最優先で完了させる。
  3. **Agent-Ready 設計**: 決定論的スキーマ・安全なデフォルト（`dryRun` / 秘密鍵非出力）・ドキュメントとコードの自動整合検証を組み込む。

---

## 全体フェーズ概要

| Phase | 優先度 | 目的 | 主な成果物 | 想定コスト | 完了条件 |
| --- | :---: | --- | --- | :---: | --- |
| **Phase 1** | P0 | セキュリティ・トランザクション信頼性基盤 | `VxError`, RPC Transport 強化, `VxSigner` / `TxPolicy` / `dryRun`, `/api/pay` 保護 | M〜L | 完了（テスト通過済み） |
| **Phase 2** | P1 | 型安全性・数値精度・ドキュメント整合性 | `WalletState` 統一, `getBalanceWei`, BigInt 演算, CLI/Doc 同期, 依存固定 | S〜M | 完了（テスト通過済み） |
| **Phase 3** | P1 | Agent-Ready（スキーマ・MCP・テストハーネス） | `vx3/schemas`, `vx3/mcp`, `vx3/testing` | M | 完了（テスト通過済み） |
| **Phase 4** | P2 | 観測性・Tree-shaking・マルチチェーン拡張 | `VxLogger` / `VxHooks`, 純粋 ESM サブパス分割, `switchChain`, `ChainAdapter` | L | 完了（テスト通過済み） |
| **Phase 5** | P2（戦略拡張） | Hardhat 独自実装（VX3 Native Contract Runtime） | VRE（HRE互換）& タスクランナー、内蔵ローカル EVM（`evm_*`/`hardhat_*`）、`vx3 test` & `loadFixture`、ガス/Revert デコーダ、`vx3 console` | L | 外部 Hardhat 依存ゼロで compile → test → local EVM → deploy が完結 |

---

## Phase 1（P0）: セキュリティ・トランザクション信頼性基盤

### Task 1.1: 構造化エラー体系（`VxError` / `VxErrorCode`）の導入
- **変更・新規ファイル**
  - 新規: `src/core/errors.ts`
  - 変更: `src/core/config.ts`, `src/index.ts`, `src/index.browser.ts`
- **実装内容**
  1. `VxErrorCode` と `VxError extends Error`（`code`, `retryable`, `details`, `cause`）を定義する。
  2. 秘密情報（`0x` + 64 hex 秘密鍵パターン等）をエラーメッセージ・`details` から除外する `redactSecrets(text)` ヘルパーを用意する。
  3. `VxConfigError` を `VxError` 継承（`code = 'VX_CONFIG_INVALID'`, `retryable = false`）へ変更し、既存 `instanceof VxConfigError` 互換を維持する。
  4. `VxError` と `VxErrorCode` をルート・ブラウザエントリからエクスポートする。
- **受け入れ条件**
  - `new VxConfigError('...')` が `instanceof VxError` かつ `instanceof VxConfigError` である。
  - `ethers` / RPC エラーを `classifyRpcError(err)` で `VX_INSUFFICIENT_FUNDS` / `VX_NONCE_CONFLICT` / `VX_TX_REVERTED` / `VX_RPC_TIMEOUT` 等へ決定論的に分類できる。
  - エラーメッセージに秘密鍵文字列が混入しない。

### Task 1.2: RPC Transport 強化（タイムアウト・リトライ・マルチ URL）
- **変更ファイル**
  - `src/core/rpc/client.ts`
  - テスト: `test/core/rpc.test.js`
- **実装内容**
  1. `jsonRpcCall` にオプショナル引数 `options?: { timeoutMs?: number; retries?: number; retryDelayMs?: number; signal?: AbortSignal; fallbackUrls?: string[] }` を追加する（既存 3 引数呼び出しと完全互換）。
  2. `AbortController` によるタイムアウト制御（デフォルト `10_000` ms）と連番 JSON-RPC `id` を導入する。
  3. ネットワーク瞬断・タイムアウト・HTTP `429`/`5xx` を `retryable: true` と判定し、指数バックオフ（ジッター付き）で再試行する。
  4. 全リトライ失敗時は `fallbackUrls` の次候補 URL へフォールバックする。
- **受け入れ条件**
  - Node.js 組み込みモジュールを使わず、ブラウザ ESM バンドルをクリーンに保つ。
  - 1回目が `503`、2回目が `200` の場合に自動復旧する。
  - タイムアウト超過時に `VxError('VX_RPC_TIMEOUT')`（`retryable: true`）を送出する。
  - プライマリ URL 障害時にセカンダリ URL へフォールバックする。

### Task 1.3: Signer 抽象化 & `TxPolicy` / `dryRun` 事前シミュレーション
- **変更・新規ファイル**
  - 新規: `src/types/signer.ts`, `src/core/policy.ts`
  - 変更: `src/payment/index.ts`, `src/nft/index.ts`, `src/deploy/index.ts`, `src/types/nft.ts`, `src/types/deploy.ts`, `src/index.ts`, `src/index.browser.ts`
  - テスト: `test/payment.test.js`, `test/nft.test.js`, `test/deploy.test.js`, 新規 `test/core/policy.test.js`
- **実装内容**
  1. `VxSigner` インターフェースと `TxPolicy`（`allowedRecipients`, `maxAmountWei`, `allowedChainIds`, `simulateBeforeSend`, `dryRun`）を定義する。
  2. `validateTxPolicy(tx, policy)` と `simulateTransaction(provider, tx)`（`eth_call` + `estimateGas`）を `src/core/policy.ts` に実装する。
  3. `sendPayment` / `mintNFT` に `signer?: VxSigner | Signer`, `policy?: TxPolicy`, `dryRun?: boolean` を追加し、`privateKey` は `@deprecated` として後方互換維持（`signer` 未指定時に内部で `Wallet` 化）。
  4. `deployContract` にも `policy` と `dryRun` を追加し、3 つの送信 API の設計を統一する。
  5. `dryRun: true` の場合は署名・送信を実行せず `{ dryRun: true, simulation, txHash: null, receipt: null }` 相当の決定論的結果を返す。
- **受け入れ条件**
  - `allowedRecipients` 外・`maxAmountWei` 超過・`allowedChainIds` 不一致の送信が署名前に `VxError('VX_POLICY_DENIED')` で拒否される。
  - `dryRun: true` で `signer.sendTransaction` が 0 回呼び出しである。
  - `mintNFT` でコントラクト未デプロイ時に `VxError('VX_CONTRACT_NOT_FOUND')` を送出する。

### Task 1.4: ローカル API サーバー保護（`src/server/dev.ts`）
- **変更ファイル**
  - `src/server/dev.ts`
  - テスト: `test/server/api-pay.test.js`
- **実装内容**
  1. 起動ログで秘密鍵・mnemonic をデフォルト非表示（マスク表示）とし、`--show-keys` 指定時のみ明示的に出力する。
  2. `POST /api/pay` で `Idempotency-Key` ヘッダー（または body の `idempotencyKey`）をサポートし、同一キーの重複リクエストにはキャッシュ済み結果を返して二重送金を防ぐ（インメモリ TTL 管理）。
  3. `POST /api/pay` にオプションのサーバー側ポリシー（最大送金額 / 許可リスト）を適用可能にする。
- **受け入れ条件**
  - デフォルト起動時の標準出力に dev 秘密鍵・mnemonic が含まれない。
  - 同一 `Idempotency-Key` で 2 回 `POST /api/pay` しても `sendPayment` が 1 回しか呼ばれない。
  - 既存の Origin 拒否（403）テストが引き続き通過する。

---

## Phase 2（P1）: 型安全性・数値精度・ドキュメント整合性

### Task 2.1: `WalletState` 型二重定義の解消
- **変更ファイル**
  - `src/types/wallet.ts`
  - `src/types/front_components.ts`
  - `src/front_api/hooks/use-wallet.ts`
  - `src/front_api/react.ts`, `src/front_api/vue.ts`, `src/index.ts`, `src/index.browser.ts`
- **実装内容**
  1. `src/types/front_components.ts` の `WalletState` を `BrowserWalletState`（`@deprecated` エイリアスなし or 段階的移行方針を明記）へ整理し、`src/types/wallet.ts` の正典 `WalletState` との名前衝突を解消する。
  2. `useWallet()` の戻り値型とエクスポート型が完全に一致するよう型チェックで固定する。
- **受け入れ条件**
  - `tsc --noEmit` および `bun run build` が通り、公開 `.d.ts` 上で `WalletState` の定義が一意である。

### Task 2.2: 金額・残高の BigInt 精度保証
- **変更ファイル**
  - `src/core/data/index.ts`
  - `src/front_api/amount.ts`
  - `src/front_api/hooks/use-nft-minter.ts`
  - `src/index.ts`, `src/index.browser.ts`
  - テスト: `test/core/data.test.js`, `test/front_api/amount.test.js`, `test/front_api/nft-minter.test.js`
- **実装内容**
  1. `src/core/data/index.ts` に `getBalanceWei(provider: string, address: string): Promise<bigint>` を追加する（既存 `getBalance` は後方互換のため維持し JSDoc で `getBalanceWei` を推奨）。
  2. `src/front_api/amount.ts` に `multiplyEthToWei(unitEth: string, quantity: number): bigint` を追加する。
  3. `src/front_api/hooks/use-nft-minter.ts` の `computeTotalEth` を `ethToWei` / `BigInt` 演算ベースへ置換する。
  4. `'0x1249c58b'`（`mint()` セレクタ）を定数化し、JSDoc でカスタム calldata 指定方法を明記する。
- **受け入れ条件**
  - `0.57 * 3` や `0.1 * 3` などで浮動小数点誤差が一切発生しない。
  - `getBalanceWei` が 18 桁精度の `bigint` を正確に返す。

### Task 2.3: CLI 終了処理統一とドキュメント同期
- **変更ファイル**
  - `src/command/pay.ts`, `src/command/nft.ts`
  - `AGENTS.md`, `README.md`
  - `test/help.test.js`
- **実装内容**
  1. `src/command/pay.ts` と `src/command/nft.ts` の `process.exit()` 直呼びを `process.exitCode` + `return` へ変更し、`src/command/deploy.ts` と統一する（テスト・埋め込み利用を容易化）。
  2. `AGENTS.md`: 未実装の `vx3 mint nft` 記述を削除し、`vx3 deploy` を追記する。
  3. `README.md`: 削除済みの `packages/hardhat` 記述を `packages/contracts` へ更新し、`vx3 deploy` と `npm install vx3` / `bun add vx3` の最小 Runnable 例を追記する。
  4. `src/command/nft.ts` の方針をコード上のヘルプ/JSDoc にも明記する（廃止・非推奨なら `@deprecated` 表記を付与）。
  5. `test/help.test.js` に、`src/command/cmd.ts` のコマンド一覧と `AGENTS.md` / `README.md` のドリフト検出テストを追加する。
- **受け入れ条件**
  - `bun run test` で CLI ヘルプと `AGENTS.md` / `README.md` のコマンド不一致が自動検出される。

### Task 2.4: 依存再現性と移行性整備
- **変更・新規ファイル**
  - `package.json`
  - 新規: `CHANGELOG.md`
- **実装内容**
  1. `package.json` の `"@vx3/solc-compiler": "github:nk4dev/vx-solc"` を固定タグ（例: `github:nk4dev/vx-solc#v0.2.0`）または npm 公開バージョンへ固定する。
  2. `CHANGELOG.md` を作成し、`v0.1.5` / `v0.1.6` / `v0.2.0`（予定）の破壊的変更・非推奨 API 削除ポリシー（SemVer）を記載する。
- **受け入れ条件**
  - クリーンインストール時に `@vx3/solc-compiler` が同一バージョンで解決される。

---

## Phase 3（P1）: Agent-Ready（スキーマ・MCP・テストハーネス）

### Task 3.1: 決定論的 JSON Schema（`vx3/schemas`）
- **新規・変更ファイル**
  - 新規: `src/schemas/index.ts`
  - 変更: `package.json`（`exports` に `./schemas` 追加）, `scripts/build-esm.mjs`
  - テスト: 新規 `test/schemas.test.js`
- **実装内容**
  - 主要操作（`getBlockNumber`, `getBalanceWei`, `getGasFees`, `sendPayment`, `deployContract`, `mintNFT`）の入力・出力・`VxError` JSON Schema をプレーンオブジェクトでエクスポートする（外部依存を増やさず軽量に保つ）。
- **受け入れ条件**
  - 全スキーマが JSON Schema draft 2020-12 互換の有効な JSON としてシリアライズできる。

### Task 3.2: MCP ツール定義アダプタ（`vx3/mcp`）
- **新規・変更ファイル**
  - 新規: `src/mcp/index.ts`
  - 変更: `package.json`（`exports` に `./mcp` 追加）, `scripts/build-esm.mjs`
  - テスト: 新規 `test/mcp.test.js`
- **実装内容**
  - `createVxMcpTools({ rpcUrl, signer?, policy? })` を実装し、MCP ツール定義（`name`, `description`, `inputSchema`, `handler`）を返す。
  - 状態変更ツール（`vx3_pay`, `vx3_deploy`, `vx3_mint_nft`）はデフォルト `dryRun: true` とし、`policy` 違反やエラーは `VxError` を構造化 JSON として返す。
- **受け入れ条件**
  - ツール呼び出しで `dryRun` 未指定時にブロードキャストが発生しない。

### Task 3.3: 公開テストハーネス（`vx3/testing`）
- **新規・変更ファイル**
  - 新規: `src/testing/index.ts`
  - 変更: `package.json`（`exports` に `./testing` 追加）, `scripts/build-esm.mjs`
  - テスト: 新規 `test/testing.test.js`
- **実装内容**
  - `createMockRpcServer(handlers)`（ブロック高/残高/ガス/revert/429/timeout を決定論的に応答）
  - `createTestSigner({ address, chainId, onSend })`（秘密鍵不要でポリシー・`dryRun` 検証が可能）
- **受け入れ条件**
  - ネットワーク接続なしで支払い・デプロイ・エラー分類の統合テストが高速に実行できる。

---

## Phase 4（P2）: 観測性・Tree-shaking・マルチチェーン拡張

### Task 4.1: `VxLogger` / `VxHooks` の導入
- **新規・変更ファイル**
  - 新規: `src/core/logger.ts`
  - 変更: `src/core/rpc/client.ts`, `src/core/rpc/manager.ts`, `src/payment/index.ts`, `src/nft/index.ts`, `src/deploy/index.ts`, `src/server/dev.ts`
- **実装内容**
  - `VxLogger` と `VxHooks`（`onRpcRequest`, `onRpcResponse`, `onBeforeTx`, `onTxSubmitted`, `onTxConfirmed`, `onError`）を導入し、未指定時は no-op（サイレント）にする。
  - ライブラリ層での `console.log` / `console.error` 直書きを `VxLogger` 経由へ置換する。

### Task 4.2: Tree-shaking・純粋 ESM サブパス分割
- **変更ファイル**
  - `package.json`（`"sideEffects": false`、`exports` に `./data`, `./payment`, `./nft`, `./deploy`, `./errors` 追加）
  - `scripts/build-esm.mjs`
  - テスト: `test/exports-esm.test.js`, `test/exports-no-react.test.js`
- **実装内容**
  - `dist/esm/index.mjs` の `createRequire` 依存を削減し、ブラウザ/Node ともに Tree-shaking しやすいサブパス構成へ移行する。

### Task 4.3: マルチチェーン・アカウント抽象化（AA）拡張
- **新規・変更ファイル**
  - 新規: `src/core/chains/types.ts`, `src/core/chains/evm.ts`
  - 変更: `src/front_api/hooks/use-wallet.ts`（`switchChain` / `balanceWei` 実装）
- **実装内容**
  - `ChainAdapter` インターフェースを定義し、EVM 標準アダプタを実装する。
  - `SmartAccountSigner` / `PaymasterClient` を差し込めるプラグイン境界を定義し、将来の ERC-4337 / バッチ送信 / 非 EVM 対応に備える。

---

## Phase 5（P2 / 戦略拡張）: Hardhat 独自実装（VX3 Native Contract Runtime）

> **設計方針**: 既存の VXC（`@vx3/solc-compiler`）・`vx3 deploy`・`vx.config.js`・`vx3 api` の上に構築し、外部 `hardhat` / `@nomicfoundation/hardhat-toolbox` 依存なしでスマートコントラクトの **コンパイル → ローカル EVM → テスト → デプロイ → 対話デバッグ** を完結させる。既存の `vx3 api`（RPC プロキシ）と `vx3 node --evm`（内蔵ローカル EVM）の役割を明確に分離する。

### Task 5.1: VX3 Runtime Environment (`VRE`) & タスクランナー（`vx3 run` / `vx3 task`）
- **新規・変更ファイル**
  - 新規: `src/runtime/env.ts`, `src/runtime/tasks.ts`, `src/command/run.ts`
  - 変更: `src/command/cmd.ts`, `src/core/config.ts`
- **実装内容**
  1. Hardhat Runtime Environment (HRE) に相当する `VxRuntimeEnvironment`（`config`, `network`, `artifacts`, `vx`, `run`）を実装する。
  2. `vx.config.js` 内で `task(name, description, action)` / `subtask()` を定義できるタスクレジストリを実装する。
  3. `vx3 run <script.ts|js> [--network <name>]` および `vx3 task <name> [args...]` で `VRE` を注入して実行する。
- **受け入れ条件**
  - スクリプト内から `vre.artifacts.readArtifact('FileTimestamp')` や `vre.network`、`vre.run('compile')` を型安全に呼び出せる。
  - 未知のタスク・ネットワーク指定時に `VxError`（明確なエラーコード）で終了する。

### Task 5.2: 内蔵ローカル EVM ノード（`LocalEvmEngine` & `vx3 node --evm`）
- **新規・変更ファイル**
  - 新規: `src/evm/engine.ts`, `src/evm/rpc-handler.ts`, `src/evm/cheatcodes.ts`
  - 変更: `src/command/cmd.ts`, `src/server/dev.ts`
- **実装内容**
  1. `LocalEvmEngine` 抽象を定義し、JS/TS ベースの EVM 実装（例: `@ethereumjs/vm`）を標準バックエンドとして組み込む（オプションで外部 Anvil アダプタへの切替口も予約）。
  2. 起動時に Hardhat `"test junk"` 互換の決定論的 10 アカウントへ各 `10,000 ETH` を自動付与する（秘密鍵は `--show-keys` 指定時のみ出力）。
  3. 標準 `eth_*` RPC（`eth_call`, `eth_sendRawTransaction`, `eth_sendTransaction`, `eth_estimateGas`, `eth_getLogs`, `eth_getTransactionReceipt` 等）に加え、以下の開発用チートコード RPC を実装する:
     - `evm_snapshot`, `evm_revert`, `evm_increaseTime`, `evm_setNextBlockTimestamp`, `evm_mine`
     - `hardhat_setBalance`, `hardhat_impersonateAccount`, `hardhat_stopImpersonatingAccount`, `hardhat_reset`
  4. `vx3 node --evm [--port 8545] [--chain-id 31337]` で起動可能にし、既存の `vx3 api`（プロキシ）とは明確に分離する。
- **受け入れ条件**
  - 外部 Hardhat / Anvil を起動せずに、`vx3 node --evm` へ `vx3 deploy`・`vx3 pay`・`vx3 gas` がそのまま動作する。
  - `evm_snapshot` → 状態変更 → `evm_revert` で残高・ブロック高が完全に巻き戻る。

### Task 5.3: コントラクトテストランナー（`vx3 test`）& フィクスチャ/マッチャー（`vx3/test-helpers`）
- **新規・変更ファイル**
  - 新規: `src/command/test.ts`, `src/testing/evm-helpers.ts`
  - 変更: `src/command/cmd.ts`, `package.json`（`exports` に `./test-helpers` 追加）, `scripts/build-esm.mjs`
- **実装内容**
  1. `vx3 test [files...] [--gas-report] [--json]` を実装する。実行時に VXC のインクリメンタルコンパイルを行い、インメモリ `LocalEvmEngine` を自動起動してテストを実行する。
  2. `loadFixture(setupFn)`: 初回実行後に `evm_snapshot` を取り、2回目以降は `evm_revert` で高速・決定論的に状態をリセットする。
  3. マッチャー/時間操作ヘルパー: `expectRevert(promise, reasonOrErrorName)`, `expectEvent(receipt, name, args?)`, `increaseTime(seconds)`, `mineBlocks(count)`, `impersonate(address)`。
- **受け入れ条件**
  - `packages/contracts/` のサンプルコントラクト（`FileTimestamp.sol`）のデプロイ・呼び出し・revert・イベント検証テストが外部 Hardhat 依存ゼロでパスする。
  - `--json` 出力でテスト件数・合否・失敗理由が機械可読 JSON として返る。

### Task 5.4: Revert デコーダ・ガスレポート・対話コンソール（`vx3 console`）
- **新規・変更ファイル**
  - 新規: `src/evm/revert-decoder.ts`, `src/evm/gas-reporter.ts`, `src/command/console.ts`
  - 変更: `src/command/cmd.ts`, `src/core/errors.ts`
- **実装内容**
  1. `decodeRevertData(hex, abi?)`: 標準 `Error(string)`（`0x08c379a0`）、`Panic(uint256)`（`0x4e487b71`）、ABI 定義の Custom Error を自動デコードし、`VxError('VX_TX_REVERTED')` の `message` / `details` へ付与する。
  2. `GasReporter`: `vx3 test --gas-report` でコントラクト/メソッド別の gas 使用量（min / max / avg / calls）を表形式・JSON 形式で出力する。
  3. `vx3 console [--network <name>]`: `VRE`・`vx`・接続済みアカウントを事前注入した Node REPL を起動する。
- **受け入れ条件**
  - Custom Error を伴う revert でエラー名と引数がデコードされて表示される。
  - `vx3 test --gas-report` が各コントラクトメソッドのガス集計テーブルを出力する。

### Task 5.5: Hardhat 移行互換 & Agent-Ready（MCP）統合
- **変更ファイル**
  - `src/schemas/index.ts`, `src/mcp/index.ts`, `packages/contracts/`
- **実装内容**
  1. `vx3/mcp` にコントラクト開発ツール（`vx3_run_tests`, `vx3_evm_snapshot`, `vx3_evm_revert`）を追加し、AI エージェントが **編集 → VXC コンパイル → 内蔵 EVM テスト → `dryRun` デプロイ** をローカル完結で自律実行できるようにする。
  2. `packages/contracts/` に `test/` サンプルと `vx.config.js` タスク例を追加し、Hardhat からの移行メモをドキュメント化する。
- **受け入れ条件**
  - MCP 経由で `vx3_run_tests` が構造化 JSON 結果を返す。
  - `packages/contracts/` テンプレート単体で `vx3 compile` → `vx3 test` → `vx3 deploy` が通る。

---

## 変更ファイル・新規ファイル一覧

| 区分 | パス | Phase | 主な役割 |
| --- | --- | :---: | --- |
| 新規 | `src/core/errors.ts` | 1 | `VxError`, `VxErrorCode`, `redactSecrets`, `classifyRpcError` |
| 新規 | `src/types/signer.ts` | 1 | `VxSigner`, `TxPolicy`, `SimulateResult` |
| 新規 | `src/core/policy.ts` | 1 | `validateTxPolicy`, `simulateTransaction` |
| 変更 | `src/core/rpc/client.ts` | 1 | タイムアウト・リトライ・フォールバック・連番 ID |
| 変更 | `src/payment/index.ts`, `src/nft/index.ts`, `src/deploy/index.ts` | 1 | `signer` / `policy` / `dryRun` 統一対応 |
| 変更 | `src/server/dev.ts` | 1 | 秘密鍵出力 opt-in 化・`Idempotency-Key` 対応 |
| 変更 | `src/types/wallet.ts`, `src/types/front_components.ts` | 2 | `WalletState` 型二重定義の解消 |
| 変更 | `src/core/data/index.ts`, `src/front_api/amount.ts`, `src/front_api/hooks/use-nft-minter.ts` | 2 | `getBalanceWei` / `BigInt` 金額計算 |
| 変更 | `src/command/pay.ts`, `src/command/nft.ts`, `AGENTS.md`, `README.md`, `test/help.test.js` | 2 | `process.exitCode` 統一・ドキュメント同期・ドリフト検出 |
| 変更/新規 | `package.json`, `CHANGELOG.md` | 2 | 依存固定・リリース履歴・移行方針 |
| 新規 | `src/schemas/index.ts`, `src/mcp/index.ts`, `src/testing/index.ts` | 3 | JSON Schema・MCP ツール・テストハーネス |
| 新規/変更 | `src/core/logger.ts`, `scripts/build-esm.mjs`, `src/core/chains/*`, `src/front_api/hooks/use-wallet.ts` | 4 | 観測性・Tree-shaking・マルチチェーン/AA |
| 新規 | `src/runtime/env.ts`, `src/runtime/tasks.ts`, `src/command/run.ts` | 5 | VRE（HRE互換）& タスクランナー |
| 新規 | `src/evm/engine.ts`, `src/evm/rpc-handler.ts`, `src/evm/cheatcodes.ts` | 5 | 内蔵ローカル EVM & `evm_*`/`hardhat_*` RPC |
| 新規 | `src/command/test.ts`, `src/testing/evm-helpers.ts` | 5 | `vx3 test` ランナー & `loadFixture` / マッチャー |
| 新規 | `src/evm/revert-decoder.ts`, `src/evm/gas-reporter.ts`, `src/command/console.ts` | 5 | Revert デコーダ・ガス集計・REPL コンソール |

---

## 検証・リリースゲート

各 Phase 完了時に以下をすべて満たすことをマージ・リリース条件とする。

### 必須コマンド
```bash
bun run build       # CJS / ESM / ブラウザバンドル & .d.ts 生成
bun run test        # Jest 全テスト（新規追加した単体・統合・ドリフト検出テスト含む）
bun run lint        # ESLint チェック
```

### ゲートチェックリスト
- [x] **Phase 1**: ポリシー拒否・`dryRun`・リトライ・タイムアウト・Idempotency・秘密鍵マスクのテストがすべてパスしていること。
- [x] **Phase 2**: `WalletState` 型重複がなく、BigInt 精度テスト・`AGENTS.md`/`README.md`/CLI ドリフトテストがパスしていること。
- [x] **Phase 3**: `vx3/schemas` が有効な JSON Schema として検証でき、`vx3/mcp` がデフォルト `dryRun: true` であること。
- [x] **Phase 4**: ブラウザバンドルに Node 組み込みモジュールが混入しておらず、`useWallet.switchChain` がテスト通過していること。
- [ ] **Phase 5**: 外部 Hardhat 依存ゼロで `vx3 compile` → `vx3 node --evm` / `vx3 test`（`loadFixture`, `evm_snapshot`/`evm_revert`, Revert デコード, `--gas-report`）→ `vx3 deploy` がすべてパスしていること。
- [ ] **後方互換**: 既存利用者向けの破壊的変更がある場合、`CHANGELOG.md` にマイグレーション手順を記載していること。
