import * as fs from 'fs';
import * as path from 'path';
import {
  SDK_PACKAGE_NAME,
  SDK_DEPENDENCY_RANGE,
} from '../config';

function ensureDir(p: string) {
  fs.mkdirSync(p, { recursive: true });
}

function copyRecursiveSync(src: string, dest: string) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    ensureDir(dest);
    for (const entry of fs.readdirSync(src)) {
      copyRecursiveSync(path.join(src, entry), path.join(dest, entry));
    }
  } else if (stat.isFile()) {
    ensureDir(path.dirname(dest));
    fs.copyFileSync(src, dest);
  }
}

interface PackageJson {
  name?: string;
  private?: boolean;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  [key: string]: unknown;
}

function upsertJSON(
  filePath: string,
  updater: (obj: PackageJson) => PackageJson
) {
  let current: PackageJson = {};
  if (fs.existsSync(filePath)) {
    try {
      current = JSON.parse(fs.readFileSync(filePath, 'utf8')) as PackageJson;
    } catch {
      current = {};
    }
  }
  const next = updater(current) ?? current;
  fs.writeFileSync(filePath, JSON.stringify(next, null, 2));
}

const HARDHAT_TSCONFIG = {
  compilerOptions: {
    target: 'es2020',
    module: 'commonjs',
    esModuleInterop: true,
    forceConsistentCasingInFileNames: true,
    strict: true,
    skipLibCheck: true,
    resolveJsonModule: true,
  },
};

async function setupHardhat() {
  const cwd = process.cwd();
  const pkgPath = path.join(cwd, 'package.json');

  // 1) add scripts + devDependencies
  upsertJSON(pkgPath, (pkg) => {
    pkg.scripts = pkg.scripts || {};
    pkg.scripts.hh = pkg.scripts.hh || 'hardhat';
    pkg.scripts['hh:compile'] = pkg.scripts['hh:compile'] || 'hardhat compile';
    pkg.scripts['hh:test'] = pkg.scripts['hh:test'] || 'hardhat test';
    pkg.scripts['hh:node'] = pkg.scripts['hh:node'] || 'hardhat node';
    pkg.scripts['hh:deploy'] =
      pkg.scripts['hh:deploy'] ||
      'hardhat run scripts/deploy.ts --network localhost';

    pkg.devDependencies = pkg.devDependencies || {};
    pkg.devDependencies.hardhat = pkg.devDependencies.hardhat || '^2.22.0';
    pkg.devDependencies['@nomicfoundation/hardhat-toolbox'] =
      pkg.devDependencies['@nomicfoundation/hardhat-toolbox'] || '^3.0.0';
    // hardhat.config.ts / scripts are TypeScript and run through ts-node.
    // Pin TypeScript 5: left unpinned, npm resolves the toolbox's peer range
    // to a newer major that ts-node cannot load.
    pkg.devDependencies.typescript =
      pkg.devDependencies.typescript || '^5.8.3';
    pkg.devDependencies['ts-node'] =
      pkg.devDependencies['ts-node'] || '^10.9.2';
    pkg.devDependencies['@types/node'] =
      pkg.devDependencies['@types/node'] || '^22.16.5';
    return pkg;
  });

  // Hardhat's ts-node needs a CommonJS tsconfig; never overwrite an existing one.
  const tsconfigPath = path.join(cwd, 'tsconfig.json');
  if (!fs.existsSync(tsconfigPath)) {
    fs.writeFileSync(
      tsconfigPath,
      `${JSON.stringify(HARDHAT_TSCONFIG, null, 2)}\n`
    );
  }

  // 2) copy template files
  const candidates = [
    path.resolve(__dirname, '../../packages/hardhat'),
    path.resolve(__dirname, '../../../packages/hardhat'),
    path.resolve(cwd, 'packages/hardhat'),
  ];
  const templateRoot = candidates.find((p) => fs.existsSync(p));
  if (!templateRoot) {
    console.warn('Hardhat template not found. Skipping file copy.');
  } else {
    const files = [
      ['hardhat.config.ts', 'hardhat.config.ts'],
      ['contract', 'contract'],
      ['scripts', 'scripts'],
    ];
    for (const [srcRel, destRel] of files) {
      const src = path.join(templateRoot, srcRel);
      const dest = path.join(cwd, destRel);
      if (fs.existsSync(src)) copyRecursiveSync(src, dest);
    }
  }

  console.log('Hardhat setup complete. Next steps:');
  console.log('  1) Install dev deps: npm install');
  console.log(
    '  2) Try: npm run hh:node | npm run hh:compile | npm run hh:deploy'
  );
}

export async function setup(target: string, sdkVersion?: string) {
  switch (target) {
    case 'hardhat':
      await setupHardhat();
      break;
    case 'react':
      await setupReact(sdkVersion);
      break;
    default:
      throw new Error(`Unknown setup target: ${target}`);
  }
}

// React template setup
async function setupReact(sdkVersion?: string) {
  const cwd = process.cwd();
  const pkgPath = path.join(cwd, 'package.json');

  // 1) add scripts + dependencies
  upsertJSON(pkgPath, (pkg) => {
    pkg.scripts = pkg.scripts || {};
    pkg.scripts.dev = pkg.scripts.dev || 'vite';
    pkg.scripts.build = pkg.scripts.build || 'tsc && vite build';
    pkg.scripts.preview = pkg.scripts.preview || 'vite preview';

    pkg.dependencies = pkg.dependencies || {};
    pkg.dependencies.react = pkg.dependencies.react || '^19.0.0';
    pkg.dependencies['react-dom'] = pkg.dependencies['react-dom'] || '^19.0.0';
    pkg.dependencies.ethers = pkg.dependencies.ethers || '^6.15.0';
    pkg.dependencies[SDK_PACKAGE_NAME] =
      sdkVersion || pkg.dependencies[SDK_PACKAGE_NAME] || SDK_DEPENDENCY_RANGE;

    pkg.devDependencies = pkg.devDependencies || {};
    pkg.devDependencies.vite = pkg.devDependencies.vite || '^6.0.0';
    pkg.devDependencies['@vitejs/plugin-react'] =
      pkg.devDependencies['@vitejs/plugin-react'] || '^4.4.0';
    pkg.devDependencies.typescript = pkg.devDependencies.typescript || '^5.8.0';
    pkg.devDependencies['@types/react'] =
      pkg.devDependencies['@types/react'] || '^19.2.0';
    pkg.devDependencies['@types/react-dom'] =
      pkg.devDependencies['@types/react-dom'] || '^19.2.0';

    return pkg;
  });

  // 2) locate the bundled react-template directory
  const candidates = [
    path.resolve(__dirname, '../../packages/react-template'),
    path.resolve(__dirname, '../../../packages/react-template'),
    path.resolve(cwd, 'packages/react-template'),
  ];
  const templateRoot = candidates.find((p) => fs.existsSync(p));

  if (!templateRoot) {
    console.warn('⚠  React template directory not found. Skipping file copy.');
    console.warn('   Expected at: packages/react-template/');
  } else {
    // Copy template files (index.html, vite.config.ts, tsconfig.json, src/)
    const entries = ['index.html', 'vite.config.ts', 'tsconfig.json', 'src'];
    for (const entry of entries) {
      const src = path.join(templateRoot, entry);
      const dest = path.join(cwd, entry);
      if (fs.existsSync(src)) {
        copyRecursiveSync(src, dest);
      }
    }
    const hasConfig =
      fs.existsSync(path.join(cwd, 'vx.config.js')) ||
      fs.existsSync(path.join(cwd, 'vx.config.json'));
    if (!hasConfig) {
      const cfgSrc = path.join(templateRoot, 'vx.config.js');
      if (fs.existsSync(cfgSrc)) {
        copyRecursiveSync(cfgSrc, path.join(cwd, 'vx.config.js'));
      }
    }
    console.log(
      '✔  Copied React template files (Payment / WalletConnect components, hooks, demo app).'
    );
  }

  console.log('\n🎉 React setup complete!\n');
  console.log('Generated files:');
  console.log('  src/components/Payment.tsx          – Payment UI component');
  console.log('  src/components/WalletConnect.tsx    – Wallet connect sample');
  console.log('  src/components/hooks/use-payment.ts  – usePayment hook');
  console.log('  src/components/hooks/use-payment-status.ts');
  console.log('  src/components/hooks/use-payment-dialog.ts');
  console.log('  src/components/hooks/use-wallet.ts   – useWallet hook');
  console.log('  src/App.tsx                         – Demo application');
  console.log('  vite.config.ts / tsconfig.json       – Build configuration');
  console.log('\nNext steps:');
  console.log('  1) Install dependencies : npm install');
  console.log('  2) Start dev server     : npm run dev');
  console.log(
    '  3) Edit src/App.tsx to customise the payment recipient and amount.\n'
  );
}
