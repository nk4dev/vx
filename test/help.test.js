'use strict';

const fs = require('fs');
const { spawnSync } = require('child_process');
const path = require('path');

const CLI = path.resolve(__dirname, '../dist/cli.js');
const ROOT = path.resolve(__dirname, '..');

describe('vx3 CLI', () => {
  it('runs without crashing when given help', () => {
    const result = spawnSync(process.execPath, [CLI, 'help'], { encoding: 'utf-8' });
    expect(result.error).toBeUndefined();
    expect(result.stdout + result.stderr).toMatch(/vx3/i);
  });

  it('prints usage on --version / -v', () => {
    const result = spawnSync(process.execPath, [CLI, '--version'], { encoding: 'utf-8' });
    expect(result.error).toBeUndefined();
    expect(result.stdout + result.stderr).toMatch(/\d+\.\d+/);
  });

  it('prints help for unknown command', () => {
    const result = spawnSync(process.execPath, [CLI, '__no_such_command__'], { encoding: 'utf-8' });
    expect(result.error).toBeUndefined();
    expect(result.stdout + result.stderr).toMatch(/Unknown command/i);
  });

  it('keeps AGENTS.md and README.md in sync with core CLI commands', () => {
    const agents = fs.readFileSync(path.join(ROOT, 'AGENTS.md'), 'utf-8');
    const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf-8');
    const coreCommands = [
      'init',
      'create',
      'api',
      'dash',
      'compile',
      'deploy',
      'pay',
      'gas',
      'rpc',
      'ipfs',
      'generate',
      'setup',
      'info',
    ];
    for (const cmd of coreCommands) {
      expect(agents).toMatch(new RegExp(`\\b${cmd}\\b`));
      expect(readme).toMatch(new RegExp(`\\b${cmd}\\b`));
    }
    expect(agents).not.toContain('vx3 mint nft');
  });

  it('returns non-zero exit code and JSON error on missing args for pay / nft', () => {
    const payRes = spawnSync(process.execPath, [CLI, 'pay', '--json'], { encoding: 'utf-8' });
    expect(payRes.status).not.toBe(0);
    expect(JSON.parse(payRes.stdout).error).toMatch(/Usage: vx3 pay/i);

    const nftRes = spawnSync(process.execPath, [CLI, 'nft', 'mint', '--json'], { encoding: 'utf-8' });
    expect(nftRes.status).not.toBe(0);
    expect(JSON.parse(nftRes.stdout).error).toMatch(/Usage: vx3 nft mint/i);
  });
});
