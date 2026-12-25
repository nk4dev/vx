'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const { buildPackageJson, createPackageJson } = require('../../dist/libs/builder');
const config = require('../../dist/config');

describe('buildPackageJson()', () => {
  it('names the package after the target directory', () => {
    const pkg = buildPackageJson('/tmp/my-cool-app');
    expect(pkg.name).toBe('my-cool-app');
  });

  it('wires the dev script to the current CLI command (vx3 api)', () => {
    const pkg = buildPackageJson('/tmp/x');
    expect(pkg.scripts.dev).toBe('vx3 api --debug');
    expect(pkg.scripts.dev).not.toContain('serve');
  });

  it('pins a current typescript devDependency', () => {
    const pkg = buildPackageJson('/tmp/x');
    expect(pkg.devDependencies.typescript).toMatch(/^\^5\./);
  });

  it('includes vx3 in dependencies defaulting to SDK_DEPENDENCY_RANGE', () => {
    const pkg = buildPackageJson('/tmp/x');
    expect(pkg.dependencies[config.SDK_PACKAGE_NAME]).toBe(
      config.SDK_DEPENDENCY_RANGE
    );
  });

  it('uses an explicit sdkVersion when provided', () => {
    const pkg = buildPackageJson('/tmp/x', '^0.1.5');
    expect(pkg.dependencies[config.SDK_PACKAGE_NAME]).toBe('^0.1.5');
  });
});

describe('createPackageJson()', () => {
  let tmp;
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vx-builder-'));
  });
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it('writes valid JSON that parses back with vx3 dependency', () => {
    createPackageJson(tmp);
    const raw = fs.readFileSync(path.join(tmp, 'package.json'), 'utf8');
    expect(() => JSON.parse(raw)).not.toThrow();
    const parsed = JSON.parse(raw);
    expect(parsed.name).toBe(path.basename(tmp));
    expect(parsed.dependencies[config.SDK_PACKAGE_NAME]).toBe(
      config.SDK_DEPENDENCY_RANGE
    );
  });

  it('writes an explicit sdkVersion to package.json when provided', () => {
    createPackageJson(tmp, '^0.1.5');
    const parsed = JSON.parse(
      fs.readFileSync(path.join(tmp, 'package.json'), 'utf8')
    );
    expect(parsed.dependencies[config.SDK_PACKAGE_NAME]).toBe('^0.1.5');
  });

  it('does not overwrite an existing package.json', () => {
    const p = path.join(tmp, 'package.json');
    fs.writeFileSync(p, '{"name":"keep-me"}');
    createPackageJson(tmp);
    expect(JSON.parse(fs.readFileSync(p, 'utf8')).name).toBe('keep-me');
  });
});
