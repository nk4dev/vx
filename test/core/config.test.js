'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const ORIGINAL_CWD = process.cwd();

function normalizeModulePath(p) {
  const normalized = path.resolve(p).replace(/\\/g, '/');
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

function clearModuleCache(moduleIds) {
  if (typeof jest !== 'undefined' && typeof jest.resetModules === 'function') {
    jest.resetModules();
    return;
  }
  if (!require.cache) return;
  const resolvedList = moduleIds.map((id) => require.resolve(id));
  const targets = new Set(resolvedList.map(normalizeModulePath));
  for (const key of Object.keys(require.cache)) {
    if (targets.has(normalizeModulePath(key))) {
      delete require.cache[key];
    }
  }
  for (const resolved of resolvedList) {
    delete require.cache[resolved];
    delete require.cache[resolved.replace(/\\/g, '/')];
    delete require.cache[resolved.replace(/\//g, '\\')];
  }
}

function freshModule() {
  clearModuleCache(['../../dist/core/config']);
  return require('../../dist/core/config');
}

function makeTmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'vx-config-'));
}

function write(dir, cfg) {
  fs.writeFileSync(
    path.join(dir, 'vx.config.json'),
    typeof cfg === 'string' ? cfg : JSON.stringify(cfg)
  );
}

describe('loadVxConfig()', () => {
  let tmp;
  beforeEach(() => {
    tmp = makeTmp();
    process.chdir(tmp);
  });
  afterEach(() => {
    process.chdir(ORIGINAL_CWD);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('returns the parsed array', () => {
    const cfg = [{ host: 'localhost', port: 8545, protocol: 'http', type: 'rpc' }];
    write(tmp, cfg);
    expect(freshModule().loadVxConfig()).toEqual(cfg);
  });

  it('wraps a single object in an array', () => {
    write(tmp, { host: 'localhost', port: 8545, protocol: 'http' });
    const result = freshModule().loadVxConfig();
    expect(Array.isArray(result)).toBe(true);
    expect(result).toHaveLength(1);
  });

  it('throws VxConfigError when the file is missing', () => {
    const { loadVxConfig, VxConfigError } = freshModule();
    expect(() => loadVxConfig()).toThrow(VxConfigError);
    expect(() => loadVxConfig()).toThrow(/not found/i);
  });

  it('returns [] when the file is missing and optional:true', () => {
    expect(freshModule().loadVxConfig({ optional: true })).toEqual([]);
  });

  it('throws on invalid JSON', () => {
    write(tmp, '{ not json');
    expect(() => freshModule().loadVxConfig()).toThrow(/invalid JSON/i);
  });

  it('throws on invalid JSON even with optional:true', () => {
    write(tmp, '{ not json');
    expect(() => freshModule().loadVxConfig({ optional: true })).toThrow(
      /invalid JSON/i
    );
  });

  it('throws when an RPC entry is missing required fields', () => {
    write(tmp, [{ host: 'localhost' }]);
    expect(() => freshModule().loadVxConfig()).toThrow(/required fields/i);
  });

  it('reads an explicit path', () => {
    const p = path.join(tmp, 'custom.json');
    fs.writeFileSync(p, JSON.stringify([{ host: 'h', port: 1, protocol: 'http' }]));
    expect(freshModule().loadVxConfig({ path: p })).toHaveLength(1);
  });

  it('loads vx.config.js exporting an array', () => {
    fs.writeFileSync(
      path.join(tmp, 'vx.config.js'),
      `module.exports = [{ host: 'localhost', port: 8545, protocol: 'http', type: 'rpc' }];`
    );
    expect(freshModule().getFirstRpcUrl()).toBe('http://localhost:8545');
  });

  it('loads vx.config.js exporting a function or { endpoints }', () => {
    fs.writeFileSync(
      path.join(tmp, 'vx.config.js'),
      `module.exports = () => ({ endpoints: [{ host: '127.0.0.1', port: 9545, protocol: 'http' }] });`
    );
    expect(freshModule().getFirstRpcUrl()).toBe('http://127.0.0.1:9545');
  });

  it('prefers vx.config.js over vx.config.json when both exist', () => {
    write(tmp, [{ host: 'json.local', port: 8545, protocol: 'http' }]);
    fs.writeFileSync(
      path.join(tmp, 'vx.config.js'),
      `module.exports = [{ host: 'js.local', port: 8545, protocol: 'http' }];`
    );
    expect(freshModule().getFirstRpcUrl()).toBe('http://js.local:8545');
  });
});

describe('getFirstRpcUrl() / getRpcEndpoints() / toRpcUrl()', () => {
  let tmp;
  beforeEach(() => {
    tmp = makeTmp();
    process.chdir(tmp);
  });
  afterEach(() => {
    process.chdir(ORIGINAL_CWD);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('builds the URL from the first RPC entry, skipping IPFS entries', () => {
    write(tmp, [
      { type: 'ipfs', gateway: 'https://ipfs.io' },
      { host: 'localhost', port: 8545, protocol: 'http', type: 'rpc' },
    ]);
    expect(freshModule().getFirstRpcUrl()).toBe('http://localhost:8545');
  });

  it('throws when no RPC endpoint is configured', () => {
    write(tmp, [{ type: 'ipfs', gateway: 'https://ipfs.io' }]);
    expect(() => freshModule().getFirstRpcUrl()).toThrow(/no rpc endpoint/i);
  });

  it('toRpcUrl builds proto://host:port', () => {
    expect(
      freshModule().toRpcUrl({ protocol: 'https', host: 'x.io', port: 443 })
    ).toBe('https://x.io:443');
  });
});

describe('writeVxConfig()', () => {
  let tmp;
  beforeEach(() => {
    tmp = makeTmp();
  });
  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('writes a valid default config that loads back', () => {
    const { writeVxConfig, loadVxConfig, DEFAULT_VX_CONFIG } = freshModule();
    const p = path.join(tmp, 'vx.config.json');
    writeVxConfig(DEFAULT_VX_CONFIG, p);
    expect(loadVxConfig({ path: p }).length).toBe(DEFAULT_VX_CONFIG.length);
  });

  it('rejects an invalid config without writing', () => {
    const { writeVxConfig } = freshModule();
    const p = path.join(tmp, 'vx.config.json');
    expect(() => writeVxConfig([{ host: 'only-host' }], p)).toThrow();
    expect(fs.existsSync(p)).toBe(false);
  });
});

describe('loadCompilerConfig()', () => {
  let tmp;
  beforeEach(() => {
    tmp = makeTmp();
    process.chdir(tmp);
  });
  afterEach(() => {
    process.chdir(ORIGINAL_CWD);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('loads compiler section from vx.config.json alongside endpoints', () => {
    fs.writeFileSync(
      path.join(tmp, 'vx.config.json'),
      JSON.stringify({
        endpoints: [{ host: 'localhost', port: 8545, protocol: 'http', type: 'rpc' }],
        compiler: { entry: 'contracts/Token.sol', cache: true, emitTypes: true },
      })
    );
    const mod = freshModule();
    expect(mod.getFirstRpcUrl()).toBe('http://localhost:8545');
    expect(mod.loadCompilerConfig()).toEqual({
      entry: 'contracts/Token.sol',
      cache: true,
      emitTypes: true,
    });
  });

  it('returns null when optional:true and no config exists', () => {
    expect(freshModule().loadCompilerConfig({ optional: true })).toBeNull();
  });
});

describe('loadNetworksConfig() / getNetworkRpcUrl() / loadDeployConfig()', () => {
  let tmp;
  beforeEach(() => {
    tmp = makeTmp();
    process.chdir(tmp);
  });
  afterEach(() => {
    process.chdir(ORIGINAL_CWD);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('loads networks and deploy sections and resolves named network URL', () => {
    fs.writeFileSync(
      path.join(tmp, 'vx.config.json'),
      JSON.stringify({
        endpoints: [{ host: 'localhost', port: 8545, protocol: 'http', type: 'rpc' }],
        networks: {
          localhost: { url: 'http://127.0.0.1:8545', chainId: 31337 },
          sepolia: { url: 'https://sepolia.example.com', chainId: 11155111 },
        },
        deploy: { outDir: 'deployments', confirmations: 2 },
      })
    );
    const mod = freshModule();
    expect(mod.loadNetworksConfig()).toEqual({
      localhost: { url: 'http://127.0.0.1:8545', chainId: 31337 },
      sepolia: { url: 'https://sepolia.example.com', chainId: 11155111 },
    });
    expect(mod.getNetworkRpcUrl('sepolia')).toBe('https://sepolia.example.com');
    expect(mod.loadDeployConfig()).toEqual({
      outDir: 'deployments',
      confirmations: 2,
    });
  });

  it('throws VxConfigError for unknown or malformed network entries', () => {
    fs.writeFileSync(
      path.join(tmp, 'vx.config.json'),
      JSON.stringify({
        endpoints: [{ host: 'localhost', port: 8545, protocol: 'http', type: 'rpc' }],
        networks: { broken: {} },
      })
    );
    const mod = freshModule();
    expect(() => mod.getNetworkRpcUrl('missing')).toThrow(/not defined/i);
    expect(() => mod.getNetworkRpcUrl('broken')).toThrow(/valid "url"/i);
  });

  it('returns null when optional:true and no config exists', () => {
    const mod = freshModule();
    expect(mod.loadNetworksConfig({ optional: true })).toBeNull();
    expect(mod.loadDeployConfig({ optional: true })).toBeNull();
  });
});
