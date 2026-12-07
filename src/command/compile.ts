import * as path from 'path';
import {
  VXCompiler,
  parseArgs,
  printHelp,
  formatSizeReport,
  watchCompile,
  type CliArgs,
  type CompileError,
  type CompileOptions,
  type CompileResult,
} from '@vx3/solc-compiler';
import { loadCompilerConfig } from '../core/config';

export async function handleCompileCommand(argv: string[]): Promise<void> {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log('vx3 compile — invoke the VXC custom Solidity compiler\n');
    printHelp();
    return;
  }

  let args: CliArgs;
  try {
    args = parseArgs(argv);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`vx3 compile: ${msg}`);
    process.exit(1);
  }

  const basePath = args.base ? path.resolve(args.base) : process.cwd();
  const cfg = loadCompilerConfig({ path: args.config, optional: true });

  const entries =
    args.entries.length > 0
      ? args.entries
      : cfg?.entries && cfg.entries.length > 0
        ? cfg.entries
        : cfg?.entry
          ? [cfg.entry]
          : [];

  if (entries.length === 0) {
    printHelp();
    console.error('vx3 compile: missing entry .sol file (or configure compiler.entry in vx.config.js)');
    process.exit(1);
  }

  const outDir = args.out !== 'artifacts/vxc' ? args.out : (cfg?.outDir ?? args.out);
  const compileOpts: CompileOptions = {
    entry: entries[0],
    entries,
    exclude: args.exclude.length > 0 ? args.exclude : cfg?.exclude,
    basePath,
    outDir,
    optimizer: args.optimize
      ? { enabled: true, runs: args.runs }
      : (cfg?.optimizer ?? { enabled: false, runs: args.runs }),
    evmVersion: args.evm ?? cfg?.evmVersion,
    viaIR: args.viaIR || cfg?.viaIR,
    remappings: { ...(cfg?.remappings ?? {}), ...args.remappings },
    autoRemappings: cfg?.autoRemappings,
    includePaths: [...(cfg?.includePaths ?? []), ...args.includePaths],
    metadata: args.metadata || cfg?.metadata,
    solcVersion: args.solc ?? cfg?.solcVersion,
    solcCacheDir: cfg?.solcCacheDir,
    autoDownloadSolc: cfg?.autoDownloadSolc,
    cache: args.cache || cfg?.cache,
    cacheDir: cfg?.cacheDir,
    force: args.force,
    gasEstimates: args.gasEstimates || cfg?.gasEstimates,
    storageLayout: args.storageLayout || cfg?.storageLayout,
    emitStandardJson: args.standardJson || cfg?.emitStandardJson,
    emitTypes: args.typesOut ?? (args.types ? true : cfg?.emitTypes),
    sizeWarning: args.sizeWarning && cfg?.sizeWarning !== false,
  };

  const compiler = new VXCompiler();

  if (args.watch) {
    const watcher = watchCompile(compiler, {
      ...compileOpts,
      onCompile: (result: CompileResult, changedFile?: string) => {
        if (changedFile) {
          console.log(`\nvxc: change detected in ${changedFile}`);
        }
        for (const e of result.errors) {
          const stream = e.severity === 'error' ? console.error : console.warn;
          stream(`[${e.severity}] ${e.message}`);
        }
        if (!result.errors.some((e: CompileError) => e.severity === 'error')) {
          if (args.sizes) console.log(formatSizeReport(result.artifacts));
          console.log(
            `✅ vxc: compiled ${result.artifacts.length} contract(s) → ${outDir}${result.cached ? ' (cached)' : ''}`
          );
        }
      },
      onError: (err: unknown) => {
        console.error(`vx3 compile: ${err instanceof Error ? err.message : String(err)}`);
      },
    });
    const stop = () => {
      watcher.close();
      process.exit(0);
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
    return;
  }

  let result: CompileResult;
  try {
    result = await compiler.compileAsync(compileOpts);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`vx3 compile: ${msg}`);
    process.exit(1);
  }

  if (args.json) {
    console.log(JSON.stringify(result, null, 2));
    if (result.errors.some((e: CompileError) => e.severity === 'error')) {
      process.exit(1);
    }
    return;
  }

  let hasError = false;
  for (const e of result.errors) {
    if (e.severity === 'error') hasError = true;
    const stream = e.severity === 'error' ? console.error : console.warn;
    stream(`[${e.severity}] ${e.message}`);
  }
  if (hasError) process.exit(1);

  if (args.sizes) {
    console.log(formatSizeReport(result.artifacts));
  }

  const cacheLabel = result.cached ? ' (cached)' : '';
  console.log(
    `✅ vxc: compiled ${result.artifacts.length} contract(s) from ${result.sources.length} source(s) → ${outDir}${cacheLabel}`
  );
  if (result.generatedTypes && result.generatedTypes.length > 0) {
    console.log(`📝 vxc: generated ${result.generatedTypes.length} TypeScript definition file(s)`);
  }
}
