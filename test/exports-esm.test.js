'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const rootDir = path.resolve(__dirname, '..');
const nodeBin = path.basename(process.execPath).startsWith('node')
  ? process.execPath
  : 'node';

describe('ESM & TypeScript declaration outputs', () => {
  it('emits expected .d.ts files for root and subpaths', () => {
    const expectedTypes = [
      'dist/index.d.ts',
      'dist/index.browser.d.ts',
      'dist/front_api/react.d.ts',
      'dist/front_api/vue.d.ts',
      'dist/core/config.d.ts',
      'dist/schemas/index.d.ts',
      'dist/mcp/index.d.ts',
      'dist/testing/index.d.ts',
      'dist/core/data/index.d.ts',
      'dist/core/errors.d.ts',
      'dist/payment/index.d.ts',
      'dist/nft/index.d.ts',
      'dist/deploy/index.d.ts',
      'dist/core/chains/index.d.ts',
    ];
    for (const rel of expectedTypes) {
      expect(fs.existsSync(path.join(rootDir, rel))).toBe(true);
    }
  });

  it('keeps browser ESM bundles free of Node.js built-ins and cross-framework imports', () => {
    const reactCode = fs.readFileSync(
      path.join(rootDir, 'dist/esm/front_api/react.mjs'),
      'utf-8'
    );
    const vueCode = fs.readFileSync(
      path.join(rootDir, 'dist/esm/front_api/vue.mjs'),
      'utf-8'
    );
    const browserCode = fs.readFileSync(
      path.join(rootDir, 'dist/esm/index.browser.mjs'),
      'utf-8'
    );

    for (const code of [reactCode, vueCode, browserCode]) {
      expect(code).not.toMatch(/\bnode:(fs|path|module)\b/);
      expect(code).not.toMatch(/from\s+["'](fs|path|node:fs|node:path)["']/);
      expect(code).not.toMatch(/require\(["'](fs|path|node:fs|node:path)["']\)/);
    }

    expect(vueCode).not.toMatch(/from\s+["']react["']/);
    expect(reactCode).not.toMatch(/from\s+["']vue["']/);
  });

  it('supports native Node ESM named imports on root, browser, react, and vue entries', () => {
    const script = `
      import vxDefault, {
        instance,
        vx,
        data,
        getRpcUrl,
        getBlockNumber,
        getBalance,
        getBalanceWei,
        getGasFees,
        VxError,
        classifyRpcError,
        redactSecrets,
        validateTxPolicy,
        simulateTransaction,
        payment,
        deploy,
        deployContract,
        loadArtifact,
        saveDeployment,
        loadDeployment,
        nft,
        mintNFT,
        Payment,
        SendPayment,
        ConnectWallet,
        GasTracker,
        NFTMinter,
        usePayment,
        usePaymentStatus,
        usePaymentDialog,
        useWallet,
        useGasTracker,
        useNFTMinter,
      } from './dist/esm/index.mjs';
      import browserDefault, {
        getBalanceWei as browserGetBalanceWei,
        VxError as BrowserVxError,
        classifyRpcError as browserClassifyRpcError,
        redactSecrets as browserRedactSecrets,
        validateTxPolicy as browserValidateTxPolicy,
        simulateTransaction as browserSimulateTransaction,
        mintNFT as browserMintNFT,
        payment as browserPayment,
        Payment as BrowserPayment,
        SendPayment as BrowserSendPayment,
        ConnectWallet as BrowserConnectWallet,
        GasTracker as BrowserGasTracker,
        NFTMinter as BrowserNFTMinter,
        useWallet as browserUseWallet,
        useGasTracker as browserUseGasTracker,
        useNFTMinter as browserUseNFTMinter,
      } from './dist/esm/index.browser.mjs';
      import {
        Payment as ReactPayment,
        SendPayment as ReactSendPayment,
        ConnectWallet as ReactConnectWallet,
        GasTracker as ReactGasTracker,
        NFTMinter as ReactNFTMinter,
        usePayment as reactUsePayment,
        usePaymentStatus as reactUsePaymentStatus,
        usePaymentDialog as reactUsePaymentDialog,
        useWallet as reactUseWallet,
        useGasTracker as reactUseGasTracker,
        useNFTMinter as reactUseNFTMinter,
      } from './dist/esm/front_api/react.mjs';
      import {
        ConnectWallet as VueConnectWallet,
        GasTracker as VueGasTracker,
        NFTMinter as VueNFTMinter,
        SendPayment as VueSendPayment,
        useWallet as vueUseWallet,
        useGasTracker as vueUseGasTracker,
      } from './dist/esm/front_api/vue.mjs';

      const assert = (cond, msg) => {
        if (!cond) throw new Error(msg);
      };

      assert(typeof vxDefault.getBalance === 'function', 'vxDefault.getBalance');
      assert(typeof instance === 'function', 'instance');
      assert(typeof vx.getGasFees === 'function', 'vx.getGasFees');
      assert(typeof data.getBlockNumber === 'function', 'data.getBlockNumber');
      assert(typeof getRpcUrl === 'function', 'getRpcUrl');
      assert(typeof getBlockNumber === 'function', 'getBlockNumber');
      assert(typeof getBalance === 'function', 'getBalance');
      assert(typeof getBalanceWei === 'function', 'getBalanceWei');
      assert(typeof getGasFees === 'function', 'getGasFees');
      assert(typeof VxError === 'function', 'VxError');
      assert(typeof classifyRpcError === 'function', 'classifyRpcError');
      assert(typeof redactSecrets === 'function', 'redactSecrets');
      assert(typeof validateTxPolicy === 'function', 'validateTxPolicy');
      assert(typeof simulateTransaction === 'function', 'simulateTransaction');
      assert(typeof payment.sendPayment === 'function', 'payment.sendPayment');
      assert(typeof deploy.deployContract === 'function', 'deploy.deployContract');
      assert(typeof deployContract === 'function', 'deployContract');
      assert(typeof loadArtifact === 'function', 'loadArtifact');
      assert(typeof saveDeployment === 'function', 'saveDeployment');
      assert(typeof loadDeployment === 'function', 'loadDeployment');
      assert(typeof nft.mintNFT === 'function', 'nft.mintNFT');
      assert(typeof mintNFT === 'function', 'mintNFT');
      for (const [name, fn] of Object.entries({
        Payment,
        SendPayment,
        ConnectWallet,
        GasTracker,
        NFTMinter,
        usePayment,
        usePaymentStatus,
        usePaymentDialog,
        useWallet,
        useGasTracker,
        useNFTMinter,
      })) {
        assert(typeof fn === 'function', 'root ' + name);
      }

      assert(typeof browserDefault.getBalance === 'function', 'browserDefault.getBalance');
      assert(typeof browserDefault.getBalanceWei === 'function', 'browserDefault.getBalanceWei');
      assert(typeof browserGetBalanceWei === 'function', 'browserGetBalanceWei');
      assert(typeof BrowserVxError === 'function', 'BrowserVxError');
      assert(typeof browserClassifyRpcError === 'function', 'browserClassifyRpcError');
      assert(typeof browserRedactSecrets === 'function', 'browserRedactSecrets');
      assert(typeof browserValidateTxPolicy === 'function', 'browserValidateTxPolicy');
      assert(typeof browserSimulateTransaction === 'function', 'browserSimulateTransaction');
      assert(typeof browserMintNFT === 'function', 'browserMintNFT');
      assert(typeof browserPayment.sendPayment === 'function', 'browserPayment.sendPayment');
      for (const [name, fn] of Object.entries({
        BrowserPayment,
        BrowserSendPayment,
        BrowserConnectWallet,
        BrowserGasTracker,
        BrowserNFTMinter,
        browserUseWallet,
        browserUseGasTracker,
        browserUseNFTMinter,
      })) {
        assert(typeof fn === 'function', 'browser ' + name);
      }

      for (const [name, fn] of Object.entries({
        ReactPayment,
        ReactSendPayment,
        ReactConnectWallet,
        ReactGasTracker,
        ReactNFTMinter,
        reactUsePayment,
        reactUsePaymentStatus,
        reactUsePaymentDialog,
        reactUseWallet,
        reactUseGasTracker,
        reactUseNFTMinter,
      })) {
        assert(typeof fn === 'function', 'react ' + name);
      }

      for (const [name, comp] of Object.entries({
        VueConnectWallet,
        VueGasTracker,
        VueNFTMinter,
        VueSendPayment,
      })) {
        assert(typeof comp === 'object' && comp !== null, 'vue ' + name);
      }
      assert(typeof vueUseWallet === 'function', 'vueUseWallet');
      assert(typeof vueUseGasTracker === 'function', 'vueUseGasTracker');
      console.log('ESM_OK');
    `;

    const out = execFileSync(nodeBin, ['--input-type=module', '-e', script], {
      cwd: rootDir,
      encoding: 'utf-8',
    });
    expect(out.trim()).toBe('ESM_OK');
  });

  it('disambiguates BrowserWalletState from WalletState in emitted declarations', () => {
    const frontTypes = fs.readFileSync(
      path.join(rootDir, 'dist/types/front_components.d.ts'),
      'utf-8'
    );
    expect(frontTypes).toContain('export interface BrowserWalletState');
    expect(frontTypes).not.toContain('export interface WalletState');

    const rootTypes = fs.readFileSync(
      path.join(rootDir, 'dist/index.d.ts'),
      'utf-8'
    );
    expect(rootTypes).toContain('BrowserWalletState');
    expect(rootTypes).toContain('VxError');
    expect(rootTypes).toContain('getBalanceWei');
  });

  it('supports native Node ESM imports on schemas, mcp, and testing subpaths', () => {
    const script = `
      import { vxSchemas, validateInput } from './dist/esm/schemas/index.mjs';
      import { createVxMcpTools, findVxMcpTool } from './dist/esm/mcp/index.mjs';
      import { createMockRpcServer, createTestSigner } from './dist/esm/testing/index.mjs';
      const assert = (c, m) => { if (!c) throw new Error(m); };
      assert(typeof vxSchemas === 'object', 'vxSchemas');
      assert(typeof validateInput === 'function', 'validateInput');
      assert(typeof createVxMcpTools === 'function', 'createVxMcpTools');
      assert(typeof findVxMcpTool === 'function', 'findVxMcpTool');
      assert(typeof createMockRpcServer === 'function', 'createMockRpcServer');
      assert(typeof createTestSigner === 'function', 'createTestSigner');
      console.log('PHASE3_ESM_OK');
    `;
    const out = execFileSync(nodeBin, ['--input-type=module', '-e', script], {
      cwd: rootDir,
      encoding: 'utf-8',
    });
    expect(out.trim()).toBe('PHASE3_ESM_OK');
  });

  it('keeps Phase 4 browser subpaths Node-free and supports native ESM imports', () => {
    const browserSubpaths = [
      'dist/esm/core/data/index.mjs',
      'dist/esm/core/errors.mjs',
      'dist/esm/core/chains/index.mjs',
      'dist/esm/schemas/index.mjs',
    ];
    for (const rel of browserSubpaths) {
      const code = fs.readFileSync(path.join(rootDir, rel), 'utf-8');
      expect(code).not.toMatch(/\bnode:(fs|path|module|http)\b/);
    }

    const script = `
      import { getBalanceWei } from './dist/esm/core/data/index.mjs';
      import { VxError } from './dist/esm/core/errors.mjs';
      import { sendPayment } from './dist/esm/payment/index.mjs';
      import { mintNFT } from './dist/esm/nft/index.mjs';
      import { deployContract } from './dist/esm/deploy/index.mjs';
      import { createEvmChainAdapter, ChainRegistry } from './dist/esm/core/chains/index.mjs';
      import { NOOP_LOGGER, createConsoleLogger } from './dist/esm/index.mjs';
      const assert = (c, m) => { if (!c) throw new Error(m); };
      assert(typeof getBalanceWei === 'function', 'getBalanceWei');
      assert(typeof VxError === 'function', 'VxError');
      assert(typeof sendPayment === 'function', 'sendPayment');
      assert(typeof mintNFT === 'function', 'mintNFT');
      assert(typeof deployContract === 'function', 'deployContract');
      assert(typeof createEvmChainAdapter === 'function', 'createEvmChainAdapter');
      assert(typeof ChainRegistry === 'function', 'ChainRegistry');
      assert(typeof NOOP_LOGGER === 'object', 'NOOP_LOGGER');
      assert(typeof createConsoleLogger === 'function', 'createConsoleLogger');
      console.log('PHASE4_ESM_OK');
    `;
    const out = execFileSync(nodeBin, ['--input-type=module', '-e', script], {
      cwd: rootDir,
      encoding: 'utf-8',
    });
    expect(out.trim()).toBe('PHASE4_ESM_OK');
  });
});
