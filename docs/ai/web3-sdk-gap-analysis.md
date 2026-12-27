# VX3 SDK (vx3) ギャップ分析レポート（Agent-Ready観点）

- **対象SDK**: `vx3`（`/home/nknighta/_varius/_vx/sdk` / `package.json` `version: "0.1.6"` / `features-preview` ブランチ）
- **調査日**: 2026-12-27
- **調査対象**: `src/`、`test/`、`package.json`、`tsconfig.json`、`scripts/build-esm.mjs`、`README.md`、`AGENTS.md`

---

## エグゼクティブサマリー

VX3 SDK（`vx3@0.1.6`）は、軽量な `fetch` ベースの JSON-RPC クライアント（`src/core/rpc/client.ts`）、デュアル CJS/ESM + ブラウザ対応バンドル（`scripts/build-esm.mjs`）、外部 `@vx3/solc-compiler` 連携、`vx3 deploy`（`src/deploy/index.ts`）、React/Vue 向け UI コンポーネント・フック（`vx3/react`, `vx3/vue`）を備え、**ローカル開発体験の土台は良好**です。

一方で、**本番運用・自律AIエージェントからの安全な利用（Agent-Ready）**という観点では、生秘密鍵必須の API 設計、事前シミュレーション・送信ポリシー検証の不在、構造化エラーとリトライ/フォールバックの欠如、型定義の二重化・浮動小数点演算、およびドキュメントと実コードの乖離が重大なボトルネックとなっています。

### 7観点スコア感（5点満点）

| 観点 | 評価 | 概要 |
| --- | :---: | --- |
| 1. 型安全性・DX | 2.5 / 5 | `strict: true` は有効だが、`WalletState` の二重定義・`number` による残高/金額計算・`sideEffects` 未設定がある |
| 2. マルチチェーン・アカウント抽象化 | 1.5 / 5 | `networks` 設定はあるが送金/NFT API 未連携。`switchChain` 未実装。ERC-4337/Paymaster/Batch は未対応 |
| 3. トランザクション信頼性 | 1.5 / 5 | タイムアウト・リトライ・マルチ RPC フォールバック・事前シミュレーション・Nonce 管理・冪等性キーが不在 |
| 4. セキュリティ・ガードレール | 1.5 / 5 | `sendPayment` / `mintNFT` が生 `privateKey` 必須。送信前ポリシー・許可リスト・`dryRun` が不在 |
| 5. 観測性・テスト容易性 | 2.0 / 5 | Jest テストは充実しているが、構造化ログ・トレースフック・公開モックハーネスがない |
| 6. エージェント親和性（Agent-Ready） | 2.0 / 5 | CLI `--json` はあるが、JSON Schema / MCP ツール定義がなく、`AGENTS.md` と実装が乖離している |
| 7. ドキュメント・移行性 | 2.0 / 5 | `README.md` に旧構成が残り、`CHANGELOG.md`/移行ガイド不在。`@vx3/solc-compiler` のバージョン未固定 |

### 最優先3課題（Top 3 Blockers）

1. **【P0】セキュリティ・ガードレール不足**: `sendPayment` / `mintNFT` が生 `privateKey: string` を必須としており（`Signer` 抽象に非対応）、`dryRun`（事前シミュレーション）・許可リスト・上限額・`chainId` 検証といった送信前ガードレールが存在しない。
2. **【P0】トランザクション信頼性・構造化エラー体系の欠如**: 独自エラーは `VxConfigError` のみで、RPC タイムアウト・指数バックオフリトライ・マルチ RPC フォールバック・リプレイスメント/Reorg 耐性・冪等性（`Idempotency-Key`）が未実装。
3. **【P1】型安全性・精度・Agent-Ready 整合性**: `WalletState` の型衝突（`src/types/wallet.ts` vs `src/types/front_components.ts`）、`getBalance` / `computeTotalEth` の浮動小数点精度劣化、および `AGENTS.md` / `README.md` / `src/command/cmd.ts` の仕様乖離と JSON Schema / MCP ツール定義の不在。

---

## 要件 vs SDK 比較マトリクス

| 観点 | 求められる要件 | SDKの現状（実コード根拠） | ギャップ | 優先度 |
| --- | --- | --- | --- | :---: |
| **1. 型安全性・DX** | 厳格な型推論、ABI/IDL からの型生成、Tree-shakable な分割、循環参照の排除 | `tsconfig.json` で `strict: true`。`@vx3/solc-compiler` 経由の `--types` に対応。一方、`WalletState` が `src/types/wallet.ts` と `src/types/front_components.ts` に二重定義。`src/core/data/index.ts` の `getBalance` が `parseFloat` の `number` を返却。`src/front_api/hooks/use-nft-minter.ts` の `computeTotalEth` が `Number(priceEth) * quantity` で計算。`package.json` に `"sideEffects"` が未設定で、`scripts/build-esm.mjs` が `createRequire` ベースの CJS ラッパーを生成 | **Partial / Risk** | P1 |
| **2. マルチチェーン・AA** | EVM/非EVM 拡張性、ERC-4337 / Smart Account、Paymaster・バッチ送信・Nonce 管理 | `src/core/config.ts` に `NetworksConfig` と `getNetworkRpcUrl` があるが、`src/deploy/index.ts` のみ参照。`src/front_api/hooks/use-wallet.ts` は `switchChain` / `balanceWei` を未実装（`src/types/wallet.ts` の型定義と不一致）。EVM 固定で、ERC-4337 / Paymaster / バッチ送信 / Nonce 管理は未実装 | **Missing** | P2 |
| **3. トランザクション信頼性** | 事前シミュレーション、Gas 見積もりフォールバック、リトライ・Reorg 耐性、冪等性、明確なエラーコード | `src/core/data/index.ts` の `getGasFees` は EIP-1559 失敗時に legacy `gasPrice` へフォールバック。`src/nft/index.ts` の `mintNFT` は `getCode` でコントラクト存在確認を実施。一方、`src/core/rpc/client.ts` の `jsonRpcCall` は `fetch` を単発呼び出し（タイムアウト/リトライ/AbortSignal/ID連番なし）。`src/payment/index.ts` の `sendPayment` は `sent.wait(1)` 固定。`VxConfigError` 以外の構造化エラー体系がなく、冪等性キー・事前 `eth_call` シミュレーションも不在 | **Missing / Risk** | P0 |
| **4. セキュリティ・ガードレール** | 秘密鍵/Signer 分離、送信前ポリシー検証、許可リスト、ドライラン、秘密情報のログ除外 | `src/server/dev.ts` の `POST /api/pay` は `Origin` チェック（`isAllowedOrigin`）と body からの秘密鍵拒否を実装。`src/command/pay.ts` / `src/command/nft.ts` は `--key` 使用時に警告を表示。一方、`src/payment/index.ts` (`SendPaymentOptions`) と `src/nft/index.ts` (`MintNFTOptions`) は生 `privateKey` 必須（`src/deploy/index.ts` のみ `signer?: Signer` 対応）。`src/server/dev.ts` は起動時に dev 秘密鍵と mnemonic を標準出力へ出力。送信前ポリシー検証・許可リスト・上限額・`dryRun` は不在 | **Missing / Risk** | P0 |
| **5. 観測性・テスト容易性** | 構造化ログ、トレース/メトリクスフック、ローカルフォーク/Mock/Deterministic なテストハーネス | `test/` 配下に 24 ファイルの Jest テストが存在。`src/core/config.ts` は例外送出のみ（ライブラリセーフ）。一方、`src/core/rpc/manager.ts` や `src/server/dev.ts` は `console.log` / `console.error` を直書き。構造化ロガー・RPC/Tx ライフサイクルフック・SDK 利用者向け公開モックハーネス（`vx3/testing` 等）は不在 | **Partial / Missing** | P1 / P2 |
| **6. エージェント親和性** | 決定論的な入出力スキーマ、MCP/Tool 化しやすい純粋関数、明確な命名・非推奨明示、`AGENTS.md`/`SKILL.md` との整合 | CLI コマンド（`pay`, `deploy`, `nft`, `gas`）は `--json` をサポート。`src/core/data/index.ts` の `GasFees` は BigInt を避けた JSON 互換設計。一方、JSON Schema / Zod スキーマ・MCP ツール定義は不在。`AGENTS.md` に未実装の `vx3 mint nft` が記載され、`vx3 deploy` が欠落。`src/command/nft.ts` は `vx-skill` 側で廃止扱いだがコード上に `@deprecated` 表記なし。`src/command/pay.ts` / `src/command/nft.ts` は `process.exit()` を直呼び | **Partial / Risk** | P1 |
| **7. ドキュメント・移行性** | 最小構成の Runnable 例、破壊的変更時のマイグレーションガイド、バージョン固定/互換性方針 | `README.md` に CLI/Dashboard/VXC の概要あり。一方、`README.md` は削除済みの `packages/hardhat` を記載し、新設の `vx3 deploy` が未記載。`npm install vx3` / `bun add vx3` からの最小 Runnable サンプル、`CHANGELOG.md`、マイグレーションガイドが不在。`package.json` の `"@vx3/solc-compiler": "github:nk4dev/vx-solc"` はタグ/コミット未固定 | **Partial / Risk** | P1 / P2 |

---

## 欠損・不足機能の詳細

### A. Signer 抽象化 & 送信前ポリシーガードレール（P0）

- **根拠ファイル・シンボル**
  - `src/payment/index.ts`: `SendPaymentOptions`（`privateKey: string` 必須）
  - `src/nft/index.ts`: `MintNFTOptions`（`privateKey: string` 必須）
  - `src/deploy/index.ts`: `DeployContractOptions`（`signer?: Signer` に対応しており API 間で不統一）
  - `src/server/dev.ts`: 起動時の秘密鍵/mnemonic 出力、`POST /api/pay` における上限額・許可リスト・`Idempotency-Key` の不在
- **影響範囲**
  - KMS / HSM / ハードウェアウォレット / ブラウザウォレット / Smart Account を `sendPayment` や `mintNFT` に差し込めない。
  - AI エージェントにツール公開した場合、誤った宛先・想定外の高額送金・別ネットワークへの誤送信を SDK レイヤーで遮断できない。
- **推奨設計・型シグネチャ例**

```ts
import type { Signer, TransactionRequest, TransactionResponse } from 'ethers';

export interface VxSigner {
  getAddress(): Promise<string>;
  getChainId(): Promise<number>;
  sendTransaction(tx: TransactionRequest): Promise<TransactionResponse>;
}

export interface TxPolicy {
  /** 許可する宛先アドレス（未指定時は制限なし） */
  allowedRecipients?: string[];
  /** 1トランザクションあたりの最大送金額（wei） */
  maxAmountWei?: bigint;
  /** 許可する chainId 一覧 */
  allowedChainIds?: number[];
  /** 送信前に eth_call / estimateGas を必須化 */
  simulateBeforeSend?: boolean;
  /** true の場合は署名・送信を行わずシミュレーション結果のみ返却 */
  dryRun?: boolean;
}

export interface VxPaymentRequest {
  rpcUrl: string;
  signer: VxSigner | Signer;
  to: string;
  amountWei: bigint;
  chainId?: number;
  idempotencyKey?: string;
  policy?: TxPolicy;
}
```

> 移行方針: 既存の `privateKey` オプションは後方互換のため `@deprecated` として一定期間残し、内部で `new Wallet(privateKey, provider)` へ変換する。

---

### B. トランザクション信頼性 & 構造化エラー体系（P0）

- **根拠ファイル・シンボル**
  - `src/core/rpc/client.ts`: `jsonRpcCall`（`fetch` にタイムアウト/`AbortSignal`/リトライ/マルチ URL フォールバックなし、`id: 1` 固定）
  - `src/payment/index.ts`: `sendPayment`（`sent.wait(1)` 固定、`dryRun`/事前シミュレーション/Nonce 管理なし）
  - `src/core/config.ts`: `VxConfigError`（唯一のリッチエラー型。RPC/Tx/Policy/Wallet 用のエラー型がない）
- **影響範囲**
  - RPC の一時障害・レート制限（429）・ネットワーク瞬断で即失敗し、エージェントが「リトライ可能か／金額不足か／ポリシー違反か」を機械判定できない。
  - `dryRun` がないため、ガス代消費や revert の原因確認前にブロードキャストしてしまう。
- **推奨設計・型シグネチャ例**

```ts
export type VxErrorCode =
  | 'VX_CONFIG_INVALID'
  | 'VX_RPC_TIMEOUT'
  | 'VX_RPC_HTTP_ERROR'
  | 'VX_RPC_ERROR'
  | 'VX_POLICY_DENIED'
  | 'VX_SIMULATION_FAILED'
  | 'VX_INSUFFICIENT_FUNDS'
  | 'VX_NONCE_CONFLICT'
  | 'VX_CONTRACT_NOT_FOUND'
  | 'VX_INVALID_AMOUNT'
  | 'VX_TX_REVERTED'
  | 'VX_UNSUPPORTED_CHAIN';

export class VxError extends Error {
  readonly code: VxErrorCode;
  readonly retryable: boolean;
  readonly details?: Record<string, unknown>;
  readonly cause?: unknown;

  constructor(
    code: VxErrorCode,
    message: string,
    opts?: { retryable?: boolean; details?: Record<string, unknown>; cause?: unknown }
  ) {
    super(message);
    this.name = 'VxError';
    this.code = code;
    this.retryable = opts?.retryable ?? false;
    this.details = opts?.details;
    this.cause = opts?.cause;
  }
}

export interface RpcTransportOptions {
  urls: string[];
  timeoutMs?: number;      // default: 10_000
  retries?: number;        // default: 2
  retryDelayMs?: number;   // exponential backoff base
}

export interface SimulateResult {
  ok: boolean;
  gasEstimate: bigint | null;
  revertReason?: string;
  chainId: number;
}
```

---

### C. 型安全性・数値精度・Tree-shaking（P1）

- **根拠ファイル・シンボル**
  - `src/types/wallet.ts` vs `src/types/front_components.ts`: `WalletState` が別シェイプで二重定義
    - `wallet.ts`: `{ status, address, chainId: number | null, balanceWei: bigint | null, error: Error | null, connect, disconnect, switchChain, refreshBalance }`
    - `front_components.ts`: `{ address, chainId: string | null, isConnecting: boolean, copied: boolean, error: string | null }`
  - `src/core/data/index.ts`: `getBalance` が `parseFloat(formatEther(BigInt(hex)))` を返却（精度劣化）
  - `src/front_api/hooks/use-nft-minter.ts`: `computeTotalEth` が `Number(priceEth) * quantity` で浮動小数点計算（`src/front_api/amount.ts` の `ethToWei` 未使用）かつ mint calldata `'0x1249c58b'` をハードコード
  - `package.json` / `scripts/build-esm.mjs`: `"sideEffects": false` が未設定で、`dist/esm/index.mjs` が `createRequire` 経由で CJS をラップ
- **影響範囲**
  - `vx3` から `WalletState` をインポートした利用者が期待するプロパティと `useWallet()` の戻り値が一致しない恐れがある。
  - 微小金額・高額残高で丸め誤差が発生し、決済・ミントの安全性が低下する。
  - バンドラによる Tree-shaking が効きにくく、`ethers` を含めたバンドルサイズが肥大化する。
- **推奨設計・型シグネチャ例**

```ts
// 精度保証版 API を追加（既存の getBalance は後方互換維持）
export async function getBalanceWei(
  rpcUrl: string,
  address: string
): Promise<bigint>;

// BigInt ベースの金額乗算（computeTotalEth の置換）
export function multiplyEthAmount(unitEth: string, quantity: number): bigint;
```

- `WalletState` の統一: `src/types/wallet.ts` を正として `src/types/front_components.ts` の重複定義を `BrowserWalletState` 等へ改名・非推奨化、または段階的に統合する。
- `package.json` へ `"sideEffects": false` を追加し、サブパスエクスポート（`vx3/data`, `vx3/payment`, `vx3/nft`, `vx3/deploy`, `vx3/config`）を整備する。

---

### D. Agent-Ready（スキーマ・MCP・ドキュメント整合性）（P1）

- **根拠ファイル・シンボル**
  - `AGENTS.md`: 未実装の `vx3 mint nft` を記載しつつ、実装済みの `vx3 deploy` が未記載
  - `README.md`: 削除済みの `packages/hardhat` を記載し、実装済みの `vx3 deploy` が未記載
  - `src/command/nft.ts`: 外部スキル（`vx-skill`）では CLI NFT ミント廃止方針だが、コード内に `@deprecated`・警告がない
  - `src/command/pay.ts` / `src/command/nft.ts`: `process.exit(1)` / `process.exit(0)` を直呼び（`src/command/deploy.ts` は `process.exitCode = 1` を使用しており不統一）
- **影響範囲**
  - AI エージェントが `AGENTS.md` / `README.md` を参照して存在しないコマンド（`vx3 mint nft`）を実行したり、利用可能な `vx3 deploy` を認識できない。
  - 機械可読な入出力スキーマ（JSON Schema）がないため、MCP サーバーや Function Calling への統合時に手動でラッパーを書く必要がある。
- **推奨設計**
  - `src/schemas/` を新設し、主要コマンド・SDK 関数（`sendPayment`, `deployContract`, `mintNFT`, `getGasFees`, `getBalanceWei`）の入出力 JSON Schema をエクスポート（`vx3/schemas`）。
  - `src/mcp/` または別パッケージで `vx3` ツール定義アダプタ（`dryRun` デフォルト `true`）を提供。
  - `test/help.test.js` 等を拡張し、`src/command/cmd.ts` のヘルプ出力・`AGENTS.md`・`README.md` のコマンド一覧ドリフトを CI で自動検出する。

---

### E. 観測性・テスト容易性（P1 / P2）

- **根拠ファイル・シンボル**
  - `src/core/rpc/manager.ts`, `src/server/dev.ts`: `console.log` / `console.error` 直書き
  - `src/` 全体: `VxLogger` / `VxHooks`（リクエスト・Tx ライフサイクル通知）が存在しない
  - `test/`: 内部向けテストはあるが、SDK 利用者が自分の dApp / エージェントをテストするための公開ハーネスがない
- **推奨設計・型シグネチャ例**

```ts
export interface VxLogger {
  debug?(msg: string, meta?: Record<string, unknown>): void;
  info?(msg: string, meta?: Record<string, unknown>): void;
  warn?(msg: string, meta?: Record<string, unknown>): void;
  error?(msg: string, meta?: Record<string, unknown>): void;
}

export interface VxHooks {
  onRpcRequest?(ctx: { method: string; url: string; id: number }): void;
  onRpcResponse?(ctx: { method: string; url: string; id: number; durationMs: number; error?: unknown }): void;
  onBeforeTx?(ctx: { to: string; valueWei: bigint; chainId: number; dryRun: boolean }): void;
  onTxSubmitted?(ctx: { txHash: string; chainId: number }): void;
  onTxConfirmed?(ctx: { txHash: string; blockNumber: number; confirmations: number }): void;
  onError?(err: VxError): void;
}
```

- `src/testing/`（エクスポート: `vx3/testing`）に `createMockRpcServer`（決定論的なブロック高/残高/ガス/revert 応答）と `createTestSigner` を用意する。

---

### F. マルチチェーン・アカウント抽象化（P2）

- **根拠ファイル・シンボル**
  - `src/core/config.ts`: `NetworksConfig` / `getNetworkRpcUrl` はあるが、`payment` / `nft` が `network` 名で解決できない
  - `src/front_api/hooks/use-wallet.ts`: `switchChain` / `balanceWei` が未実装
  - ERC-4337（UserOperation / Bundler / EntryPoint）、Paymaster、マルチコール/バッチ送信、非 EVM チェーンアダプタは未実装
- **推奨設計**
  - `ChainAdapter` 抽象（`id`, `family: 'evm' | 'svm' | ...`, `getBalanceWei`, `estimateFees`, `simulate`, `send`）を定義し、まずは EVM アダプタを標準実装。
  - 将来的な ERC-4337 対応のため、`SmartAccountSigner` と `PaymasterClient` を差し込めるプラグイン境界だけ `VxSigner` 設計時に予約しておく。

---

### G. ドキュメント・移行性・依存再現性（P1 / P2）

- **根拠ファイル・シンボル**
  - `package.json`: `"@vx3/solc-compiler": "github:nk4dev/vx-solc"` がブランチ/タグ/コミット未固定
  - リポジトリ直下: `CHANGELOG.md` およびマイグレーションガイドが不在
  - `README.md`: `git clone` 手順のみで `npm install vx3` / `bun add vx3` による最小 Runnable コード例がない
- **推奨設計**
  - `@vx3/solc-compiler` を npm 公開バージョンまたは Git タグ（例: `github:nk4dev/vx-solc#v0.2.0`）へ固定する。
  - `CHANGELOG.md` と `docs/migration/` を整備し、非推奨 API の削除スケジュール（SemVer 方針）を明文化する。

---

## ロードマップ（P0 / P1 / P2）

| 優先度 | 施策 | 実装コスト | 主な対象ファイル | 移行方針（後方互換） |
| --- | --- | :---: | --- | --- |
| **P0** | `VxError` / `VxErrorCode` の導入と `jsonRpcCall` のタイムアウト・リトライ・マルチ RPC フォールバック | M | `src/core/errors.ts`, `src/core/rpc/client.ts` | 既存例外は `VxError extends Error` で互換維持 |
| **P0** | `VxSigner` 抽象化（`sendPayment` / `mintNFT` の `signer` 対応）＋ `TxPolicy` / `dryRun` 事前シミュレーション | M | `src/payment/index.ts`, `src/nft/index.ts`, `src/deploy/index.ts`, `src/types/` | `privateKey` は `@deprecated` で当面維持 |
| **P0** | `src/server/dev.ts` の秘密鍵ログ出力制御（`--show-keys` 等で明示 opt-in）と `/api/pay` の `Idempotency-Key` 対応 | S | `src/server/dev.ts` | デフォルトはマスク表示＋opt-in フラグで維持 |
| **P1** | `WalletState` 型二重定義の解消、`getBalanceWei` 追加、`computeTotalEth` の `ethToWei` 置換 | S | `src/types/wallet.ts`, `src/types/front_components.ts`, `src/core/data/index.ts`, `src/front_api/hooks/use-nft-minter.ts` | 旧関数は残し段階的移行 |
| **P1** | `AGENTS.md` / `README.md` / `src/command/cmd.ts` の整合化と、`src/command/pay.ts`・`nft.ts` の `process.exitCode` 化 | S | `AGENTS.md`, `README.md`, `src/command/pay.ts`, `src/command/nft.ts` | CLI 挙動・終了コードは不変 |
| **P1** | JSON Schema（`vx3/schemas`）と MCP ツール定義アダプタの基礎実装 | M | `src/schemas/`, `src/mcp/`, `package.json` | 新規サブパス追加（非破壊） |
| **P1** | `@vx3/solc-compiler` 依存バージョン固定、`CHANGELOG.md`・最小 Runnable 例整備 | S | `package.json`, `README.md`, `CHANGELOG.md` | 非破壊 |
| **P2** | `VxLogger` / `VxHooks` と公開モックハーネス（`vx3/testing`）の追加 | M | `src/core/logger.ts`, `src/testing/`, `package.json` | 未指定時は no-op |
| **P2** | `package.json` `"sideEffects": false` と純粋 ESM 出力・サブパスエクスポート分割 | M | `package.json`, `scripts/build-esm.mjs`, `src/index.ts` | ルートエクスポートは維持 |
| **P2** | `ChainAdapter` 抽象、`useWallet.switchChain` 実装、ERC-4337 / Paymaster / Batch Tx 拡張 | L | `src/core/chains/`, `src/front_api/hooks/use-wallet.ts` | 新規モジュール追加 |

### 推奨実装ステップ
1. **Step 1（基盤・安全性）**: `VxError` + `jsonRpcCall`（timeout/retry/fallback）+ `VxSigner`/`TxPolicy`/`dryRun` を追加し、`sendPayment` / `mintNFT` / `deployContract` のインターフェースを統一する。
2. **Step 2（精度・型・整合性）**: `WalletState` 二重定義の解消、`getBalanceWei` / `BigInt` 金額計算への統一、`AGENTS.md`・`README.md`・CLI のドリフト解消テスト追加、`@vx3/solc-compiler` 固定を行う。
3. **Step 3（Agent-Ready・観測性）**: `vx3/schemas`（JSON Schema）と `vx3/testing`（決定論的モック）、`VxLogger` / `VxHooks` を整備し、MCP ツール公開を安全に自動化できる状態にする。
4. **Step 4（拡張・最適化）**: 純粋 ESM + Tree-shaking 最適化、`ChainAdapter`、`switchChain`、ERC-4337 / Paymaster プラグイン境界を実装する。

---

## 検証・テスト計画

### 1. 単体テスト（Unit）
- **エラー分類**: タイムアウト・HTTP 429/5xx・JSON-RPC error・`insufficient funds`・`revert` が正しい `VxErrorCode` と `retryable` フラグにマッピングされること。
- **リトライ/フォールバック**: 一時障害時に指数バックオフで再試行し、セカンダリ RPC URL へフォールバックすること。
- **ポリシーガードレール**: `allowedRecipients` 外、`maxAmountWei` 超過、`allowedChainIds` 不一致、`dryRun: true` の各ケースで署名・送信が**呼ばれない**こと。
- **数値精度**: `0.57`, `0.1 + 0.2`, `18` 桁小数など浮動小数点で誤差が出る値が `BigInt` 演算で完全一致すること。

### 2. 統合テスト（Integration）
- ローカル Anvil / Hardhat ノード上で `dryRun` → `sendPayment` / `deployContract` / `mintNFT` → confirmation 待機まで通し検証。
- `Idempotency-Key` を付与した同一 `POST /api/pay` リクエストが二重送金されないこと。
- コントラクト未デプロイアドレスへの `mintNFT` が `VX_CONTRACT_NOT_FOUND` で早期失敗すること。

### 3. 型・ビルド・ドキュメント整合性テスト（Contract / Docs）
- `WalletState` 等の公開型が `src/index.ts`, `src/index.browser.ts`, `vx3/react`, `vx3/vue` 間で矛盾しないこと。
- `dist/esm/*.mjs` に Node 組み込みモジュールや未宣言依存が混入しないこと（ブラウザバンドル検証）。
- `src/command/cmd.ts` のコマンド一覧と `AGENTS.md` / `README.md` の記載が一致することを `test/help.test.js` で自動チェック。

### 4. エージェント安全性テスト（Agent Safety）
- 秘密鍵・mnemonic が通常のログ・エラーメッセージ・JSON 出力に一切含まれないこと（redaction 検証）。
- `vx3/schemas` の JSON Schema で全ツール入力/出力がバリデーションでき、不正入力・未知フィールドを明確に拒否できること。
