'use strict';

const path = require('node:path');
const { execFileSync } = require('node:child_process');

const rootDir = path.resolve(__dirname, '..');
const nodeBin = path.basename(process.execPath).startsWith('node')
  ? process.execPath
  : 'node';

// `react` is an optional peer dependency: the package entry must load — and
// the non-React API must work — in a project that does not have it installed.
// Run the check in an isolated Node process so blocking `react` never leaks
// into other test files under either Jest or Bun.
function runWithoutReact() {
  const script = `
    const Module = require('node:module');
    const originalLoad = Module._load;
    Module._load = function (request, parent, isMain) {
      if (request === 'react' || request.startsWith('react/')) {
        throw new Error("Cannot find module 'react'");
      }
      return originalLoad.call(this, request, parent, isMain);
    };

    const result = {
      requireError: null,
      nonReactTypes: {},
      keys: [],
      useWalletError: null,
      paymentError: null,
    };

    let sdk;
    try {
      sdk = require('./dist/index');
    } catch (err) {
      result.requireError = err && err.message ? err.message : String(err);
      console.log(JSON.stringify(result));
      process.exit(0);
    }

    result.nonReactTypes = {
      getBlockNumber: typeof sdk.getBlockNumber,
      getGasFees: typeof sdk.getGasFees,
      mintNFT: typeof sdk.mintNFT,
      sendPayment: typeof (sdk.payment && sdk.payment.sendPayment),
      instance: typeof sdk.instance,
      defaultGetBalance: typeof (sdk.default && sdk.default.getBalance),
    };
    result.keys = Object.keys(sdk);

    try {
      void sdk.useWallet;
    } catch (err) {
      result.useWalletError = err && err.message ? err.message : String(err);
    }

    try {
      void sdk.Payment;
    } catch (err) {
      result.paymentError = err && err.message ? err.message : String(err);
    }

    console.log(JSON.stringify(result));
  `;

  const out = execFileSync(nodeBin, ['-e', script], {
    cwd: rootDir,
    encoding: 'utf-8',
  });
  return JSON.parse(out.trim());
}

describe('package entry without react installed', () => {
  let result;

  beforeAll(() => {
    result = runWithoutReact();
  });

  it('can be required', () => {
    expect(result.requireError).toBeNull();
  });

  it('still exposes the non-React API', () => {
    expect(result.nonReactTypes.getBlockNumber).toBe('function');
    expect(result.nonReactTypes.getGasFees).toBe('function');
    expect(result.nonReactTypes.mintNFT).toBe('function');
    expect(result.nonReactTypes.sendPayment).toBe('function');
    expect(result.nonReactTypes.instance).toBe('function');
    expect(result.nonReactTypes.defaultGetBalance).toBe('function');
  });

  it('lists the React exports without loading react', () => {
    expect(result.keys).toEqual(
      expect.arrayContaining(['Payment', 'usePayment', 'useWallet'])
    );
  });

  it('only fails when a React export is actually used', () => {
    expect(result.useWalletError).toMatch(/react/);
    expect(result.paymentError).toMatch(/react/);
  });
});
