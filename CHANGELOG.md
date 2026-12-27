# Changelog

All notable changes to `vx3` are documented in this file.
This project follows Semantic Versioning (`MAJOR.MINOR.PATCH`).

## Unreleased (target: v0.2.0)

### Added
- **Structured errors (`VxError` / `VxErrorCode`)**: Introduced `src/core/errors.ts` with `VxError`, `classifyRpcError`, and `redactSecrets`. `VxConfigError` now extends `VxError` (`VX_CONFIG_INVALID`).
- **Resilient JSON-RPC transport**: `jsonRpcCall()` now supports incremental request IDs, `timeoutMs` (`AbortController`), exponential backoff `retries`, `signal`, and `fallbackUrls`.
- **Signer abstraction & pre-flight guardrails**: Added `VxSigner`, `TxPolicy`, `SimulateResult`, `validateTxPolicy`, and `simulateTransaction`. `sendPayment`, `mintNFT`, and `deployContract` now support `policy` and `dryRun` (and `sendPayment` / `mintNFT` accept `signer` in addition to `privateKey`).
- **Local API server hardening (`vx3 api`)**: Default startup output now masks deterministic dev private keys and mnemonic unless `--show-keys` is passed. `POST /api/pay` supports `Idempotency-Key` (or body `idempotencyKey`) to prevent duplicate submissions.
- **Exact BigInt helpers**: Added `getBalanceWei()` in `src/core/data/index.ts`, `multiplyEthToWei()` and `weiToEthString()` in `src/front_api/amount.ts`, and `DEFAULT_MINT_SELECTOR` in `use-nft-minter.ts`.
- **Docs drift detection**: `test/help.test.js` now validates command consistency between `src/command/cmd.ts`, `AGENTS.md`, and `README.md`.

### Changed
- Disambiguated `WalletState` by renaming the hook-local type in `src/types/front_components.ts` to `BrowserWalletState`.
- Replaced `Number`-based math in `computeTotalEth()` with exact `BigInt` arithmetic.
- Replaced hard `process.exit()` calls in `src/command/pay.ts` and `src/command/nft.ts` with `process.exitCode` for safer programmatic/test execution.
- Pinned `@vx3/solc-compiler` dependency to commit `253f8a1` (`v0.2.0`) for reproducible builds.
- Synchronized `AGENTS.md` and `README.md` with current CLI commands (`vx3 deploy`, removed stale `packages/hardhat` / `vx3 mint nft` references) and added a minimal runnable SDK example.

### Deprecated
- Passing raw `privateKey` to `sendPayment()` / `mintNFT()` is deprecated in favor of `signer` (`VxSigner` / `ethers.Signer`). It remains supported for backward compatibility during the `0.x` series.
- `getBalance()` returning a floating-point `number` is kept for backward compatibility; prefer `getBalanceWei()` for exact precision.

## v0.1.6

- Added `vx3 deploy` CLI and programmatic deployment API (`deployContract`, `loadArtifact`, `saveDeployment`, `loadDeployment`).
- Replaced `packages/hardhat` with `packages/contracts` template and updated CI workflows.

## v0.1.5

- Added `--sdk-version` support to `vx3 init` / `vx3 create`.
- Added direct RPC mode, `vx.config.js` support, `useNFTMinter`, and `@vx3/solc-compiler` integration.
- Separated npm / GitHub Packages publish workflows.
