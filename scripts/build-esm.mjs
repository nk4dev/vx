import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bunBin = path.basename(process.execPath).startsWith('bun')
  ? process.execPath
  : 'bun';

const targets = [
  {
    entry: 'src/front_api/react.ts',
    outfile: 'dist/esm/front_api/react.mjs',
    target: 'browser',
  },
  {
    entry: 'src/front_api/vue.ts',
    outfile: 'dist/esm/front_api/vue.mjs',
    target: 'browser',
  },
  {
    entry: 'src/index.browser.ts',
    outfile: 'dist/esm/index.browser.mjs',
    target: 'browser',
  },
  {
    entry: 'src/core/config.ts',
    outfile: 'dist/esm/core/config.mjs',
    target: 'node',
  },
  {
    entry: 'src/schemas/index.ts',
    outfile: 'dist/esm/schemas/index.mjs',
    target: 'browser',
  },
  {
    entry: 'src/mcp/index.ts',
    outfile: 'dist/esm/mcp/index.mjs',
    target: 'node',
  },
  {
    entry: 'src/testing/index.ts',
    outfile: 'dist/esm/testing/index.mjs',
    target: 'node',
  },
  {
    entry: 'src/core/data/index.ts',
    outfile: 'dist/esm/core/data/index.mjs',
    target: 'browser',
  },
  {
    entry: 'src/core/errors.ts',
    outfile: 'dist/esm/core/errors.mjs',
    target: 'browser',
  },
  {
    entry: 'src/payment/index.ts',
    outfile: 'dist/esm/payment/index.mjs',
    target: 'browser',
  },
  {
    entry: 'src/nft/index.ts',
    outfile: 'dist/esm/nft/index.mjs',
    target: 'browser',
  },
  {
    entry: 'src/deploy/index.ts',
    outfile: 'dist/esm/deploy/index.mjs',
    target: 'node',
  },
  {
    entry: 'src/core/chains/index.ts',
    outfile: 'dist/esm/core/chains/index.mjs',
    target: 'browser',
  },
];

for (const item of targets) {
  const outPath = path.join(rootDir, item.outfile);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  execFileSync(
    bunBin,
    [
      'build',
      path.join(rootDir, item.entry),
      `--target=${item.target}`,
      '--format=esm',
      '--packages=external',
      `--outfile=${outPath}`,
    ],
    { cwd: rootDir, stdio: 'inherit' }
  );
}

const esmRootWrapper = `import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const cjs = require('../index.js');

export const instance = cjs.instance;
export const vx = cjs.vx;
export const data = cjs.data;
export const getRpcUrl = cjs.getRpcUrl;
export const getBlockNumber = cjs.getBlockNumber;
export const getBalance = cjs.getBalance;
export const getBalanceWei = cjs.getBalanceWei;
export const getGasFees = cjs.getGasFees;
export const VxError = cjs.VxError;
export const classifyRpcError = cjs.classifyRpcError;
export const redactSecrets = cjs.redactSecrets;
export const validateTxPolicy = cjs.validateTxPolicy;
export const simulateTransaction = cjs.simulateTransaction;
export const NOOP_LOGGER = cjs.NOOP_LOGGER;
export const createConsoleLogger = cjs.createConsoleLogger;
export const createEvmChainAdapter = cjs.createEvmChainAdapter;
export const ChainRegistry = cjs.ChainRegistry;
export const payment = cjs.payment;
export const deploy = cjs.deploy;
export const deployContract = cjs.deployContract;
export const loadArtifact = cjs.loadArtifact;
export const saveDeployment = cjs.saveDeployment;
export const loadDeployment = cjs.loadDeployment;
export const nft = cjs.nft;
export const mintNFT = cjs.mintNFT;
export default cjs.default;

let reactApi = null;
let reactLoadError = null;
try {
  reactApi = require('../front_api/react.js');
} catch (err) {
  reactLoadError = err;
}

function makeReactExport(name) {
  if (reactApi) return reactApi[name];
  return function missingReact() {
    throw reactLoadError;
  };
}

export const Payment = makeReactExport('Payment');
export const SendPayment = makeReactExport('SendPayment');
export const ConnectWallet = makeReactExport('ConnectWallet');
export const GasTracker = makeReactExport('GasTracker');
export const NFTMinter = makeReactExport('NFTMinter');
export const usePayment = makeReactExport('usePayment');
export const usePaymentStatus = makeReactExport('usePaymentStatus');
export const usePaymentDialog = makeReactExport('usePaymentDialog');
export const useWallet = makeReactExport('useWallet');
export const useGasTracker = makeReactExport('useGasTracker');
export const useNFTMinter = makeReactExport('useNFTMinter');
`;

const esmIndexPath = path.join(rootDir, 'dist/esm/index.mjs');
fs.mkdirSync(path.dirname(esmIndexPath), { recursive: true });
fs.writeFileSync(esmIndexPath, esmRootWrapper, 'utf-8');
