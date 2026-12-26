'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const CLI = path.resolve(__dirname, '../../dist/cli.js');

function run(...args) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf-8' });
}

describe('vx3 CLI (commander)', () => {
  it('shows help with no arguments', () => {
    const r = run();
    expect(r.stdout + r.stderr).toMatch(/Usage: vx3/);
    expect(r.stdout + r.stderr).toMatch(/Commands:/);
  });

  it('lists the "api" command in help', () => {
    const r = run('help');
    expect(r.stdout + r.stderr).toMatch(/\bapi\b/);
  });

  it('reports the package version on --version', () => {
    const pkg = require('../../package.json');
    const r = run('--version');
    expect(r.stdout.trim()).toBe(pkg.version);
  });

  it('errors on an unknown command', () => {
    const r = run('__nope__');
    expect(r.status).not.toBe(0);
    expect(r.stdout + r.stderr).toMatch(/unknown command/i);
  });

  it('runs "sol hello"', () => {
    const r = run('sol', 'hello');
    expect(r.stdout).toMatch(/hello world/);
  });

  it('per-command help still works for pass-through commands', () => {
    const r = run('compile', '--help');
    expect(r.stdout + r.stderr).toMatch(/vx3 compile/);
  });

  it('pay --json emits a JSON error instead of prose on bad input', () => {
    const r = run('pay', '--json');
    expect(r.status).not.toBe(0);
    const parsed = JSON.parse(r.stdout.trim());
    expect(parsed.error).toMatch(/Usage: vx3 pay/);
  });

  it.each([
    [['pay', '0x' + '1'.repeat(40), '0.1', '--rpc'], '--rpc'],
    [['pay', '0x' + '1'.repeat(40), '0.1', '--rpc', '--json'], '--rpc'],
    [['pay', '0x' + '1'.repeat(40), '0.1', '-k'], '-k'],
    [['nft', 'mint', '0x' + '1'.repeat(40), '--id', '1', '--rpc'], '--rpc'],
    [['nft', 'mint', '0x' + '1'.repeat(40), '--id'], '--id'],
    [['nft', 'mint', '0x' + '1'.repeat(40), '--to', '--id', '1'], '--to'],
  ])('refuses %j: a value flag without a value never falls back', (args, flag) => {
    const r = run(...args);
    expect(r.status).not.toBe(0);
    expect(r.stdout + r.stderr).toContain(`Missing value for ${flag}`);
  });

  it('nft --json emits a JSON error for an unknown subcommand', () => {
    const r = run('nft', 'bogus', '--json');
    expect(r.status).not.toBe(0);
    expect(JSON.parse(r.stdout.trim())).toHaveProperty('error');
  });
});

describe('vx3 create --template', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vx3-create-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function runInTmp(...args) {
    return spawnSync(process.execPath, [CLI, ...args], {
      cwd: tmpDir,
      encoding: 'utf-8',
    });
  }

  it('scaffolds a React project with --template react', () => {
    const r = runInTmp('create', 'my-react-app', '--template', 'react');
    expect(r.status).toBe(0);
    const appDir = path.join(tmpDir, 'my-react-app');
    expect(fs.existsSync(path.join(appDir, 'index.html'))).toBe(true);
    expect(fs.existsSync(path.join(appDir, 'vite.config.ts'))).toBe(true);
    expect(fs.existsSync(path.join(appDir, 'tsconfig.json'))).toBe(true);
    expect(fs.existsSync(path.join(appDir, 'vx.config.js'))).toBe(true);
    expect(fs.existsSync(path.join(appDir, 'src', 'App.tsx'))).toBe(true);
    const pkg = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf-8'));
    expect(pkg.name).toBe('my-react-app');
    expect(pkg.dependencies).toHaveProperty('react');
    expect(pkg.dependencies).toHaveProperty('react-dom');
    expect(pkg.dependencies).toHaveProperty('vx3');
  });

  it('scaffolds a Vue project with -t vue', () => {
    const r = runInTmp('create', 'my-vue-app', '-t', 'vue');
    expect(r.status).toBe(0);
    const appDir = path.join(tmpDir, 'my-vue-app');
    expect(fs.existsSync(path.join(appDir, 'index.html'))).toBe(true);
    expect(fs.existsSync(path.join(appDir, 'vite.config.ts'))).toBe(true);
    expect(fs.existsSync(path.join(appDir, 'tsconfig.json'))).toBe(true);
    expect(fs.existsSync(path.join(appDir, 'vx.config.js'))).toBe(true);
    expect(fs.existsSync(path.join(appDir, 'src', 'App.vue'))).toBe(true);
    const pkg = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf-8'));
    expect(pkg.name).toBe('my-vue-app');
    expect(pkg.dependencies).toHaveProperty('vue');
    expect(pkg.dependencies).toHaveProperty('vx3');
  });

  it('errors on an unknown template', () => {
    const r = runInTmp('create', 'my-app', '--template', 'svelte');
    expect(r.status).not.toBe(0);
    expect(r.stdout + r.stderr).toMatch(/Unknown template/);
    expect(r.stdout + r.stderr).toMatch(/react, vue/);
  });

  it('refuses to overwrite an existing directory', () => {
    fs.mkdirSync(path.join(tmpDir, 'my-react-app'));
    const r = runInTmp('create', 'my-react-app', '--template', 'react');
    expect(r.status).not.toBe(0);
    expect(r.stdout + r.stderr).toMatch(/Directory already exists/);
  });

  it('rejects path traversal in project name', () => {
    const r = runInTmp('create', '../escape', '--template', 'react');
    expect(r.status).not.toBe(0);
    expect(r.stdout + r.stderr).toMatch(/Invalid project name/);
  });
});

describe('vx3 init / create (default project)', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vx3-init-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function runInTmp(...args) {
    return spawnSync(process.execPath, [CLI, ...args], {
      cwd: tmpDir,
      encoding: 'utf-8',
    });
  }

  it('vx3 init includes vx3@latest in dependencies', () => {
    const r = runInTmp('init', 'my-init-app');
    expect(r.status).toBe(0);
    const pkg = JSON.parse(
      fs.readFileSync(path.join(tmpDir, 'my-init-app', 'package.json'), 'utf-8')
    );
    expect(pkg.name).toBe('my-init-app');
    expect(pkg.dependencies.vx3).toBe('latest');
  });

  it('vx3 create <name> includes vx3@latest in dependencies', () => {
    const r = runInTmp('create', 'my-create-app');
    expect(r.status).toBe(0);
    const pkg = JSON.parse(
      fs.readFileSync(path.join(tmpDir, 'my-create-app', 'package.json'), 'utf-8')
    );
    expect(pkg.name).toBe('my-create-app');
    expect(pkg.dependencies.vx3).toBe('latest');
  });

  it('supports --sdk-version on vx3 init and vx3 create', () => {
    const rInit = runInTmp('init', 'pinned-init', '--sdk-version', '^0.1.5');
    expect(rInit.status).toBe(0);
    const initPkg = JSON.parse(
      fs.readFileSync(path.join(tmpDir, 'pinned-init', 'package.json'), 'utf-8')
    );
    expect(initPkg.dependencies.vx3).toBe('^0.1.5');

    const rCreate = runInTmp('create', 'pinned-create', '--sdk-version=^0.1.5');
    expect(rCreate.status).toBe(0);
    const createPkg = JSON.parse(
      fs.readFileSync(path.join(tmpDir, 'pinned-create', 'package.json'), 'utf-8')
    );
    expect(createPkg.dependencies.vx3).toBe('^0.1.5');
  });
});
