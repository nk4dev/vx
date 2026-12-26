# VX3 SDK Guidelines (`AGENTS.md`)

## 概要
- **パッケージ名**: `vx3`（現在バージョン: `0.1.5`）
- **リポジトリ**: `https://github.com/nk4dev/vx`
- **ランタイム**: Bun / Node.js 両対応

## 開発・設計方針
- **NFT ミント機能は API・SDK・フロントエンドのみに限定**: CLI（`vx3` コマンド）からの NFT ミント機能は廃止済みのため、追加しないでください。
- **Optional Peer Dependencies の維持**: `react` / `react-dom` / `vue` はオプショナルピア依存です。React 未インストール環境でも `require('vx3')` および非 React API が動作する必要があります。
- **ブラウザ ESM バンドルの分離**: `dist/esm/index.browser.mjs`、`dist/esm/front_api/react.mjs`、`dist/esm/front_api/vue.mjs` に Node.js 組み込みモジュール（`node:fs`, `node:path` 等）やフレームワーク間（React ↔ Vue）のクロスインポートを混入させないでください。
- **外部依存の最小化**: 可能な限り標準 API や既存依存（`ethers`, `@vx3/solc-compiler`）を活用し、不要なライブラリ追加を避けてください。
- **テストのランタイム互換性**: Jest（`bun run test:ci`）と Bun（`bun test`）の両方で全テストが通るよう、モックはファイル単位で分離してください。

## 主要ディレクトリ構成
- `src/cli.ts`, `src/command/`: CLI エントリポイントおよび各サブコマンド
- `src/core/`: 設定読み込み（`vx.config.js` / `vx.config.json`）、RPC / IPFS / データ取得
- `src/payment/`: ETH 送金 API（`sendPayment`）
- `src/nft/`: NFT ミント API（`mintNFT`）
- `src/front_api/`: React / Vue コンポーネント・フック・コンポーザブル
- `src/server/`: ローカル開発 API サーバー（`vx3 api`）および SSE / ダッシュボード
- `packages/`: プロジェクトテンプレート（`template`, `react-template`, `vue-template`, `hardhat`）
- `scripts/build-esm.mjs`: ブラウザ / Node 向け ESM バンドル生成スクリプト
- `test/`: テストスイート（`jest.config.cjs` で `dist/` に対してカバレッジ計測）

## よく使うコマンド
```bash
# ビルド（CJS + ESM + 型定義）
bun run build

# Lint / フォーマット
bun run lint
bun run format

# テスト（Jest / カバレッジゲート付き CI）
bun run test
bun run test:ci

# テスト（Bun 直接実行）
bun test
```
