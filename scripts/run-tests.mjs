import { build } from 'esbuild';
import { fork } from 'node:child_process';
import { rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const testEntry = path.join(projectRoot, 'tests', 'rimfront.test.ts');

/**
 * Create a browser-compatible in-memory Storage implementation for headless Node 22.
 * Supports optional QuotaExceededError simulation via `__setQuotaError(enabled)`.
 */
function createMockLocalStorage() {
  const store = new Map();
  let forceQuotaError = false;

  const storage = {
    get length() {
      return store.size;
    },
    key(index) {
      if (typeof index !== 'number' || index < 0 || index >= store.size) return null;
      return Array.from(store.keys())[index] ?? null;
    },
    getItem(key) {
      const k = String(key);
      return store.has(k) ? store.get(k) : null;
    },
    setItem(key, value) {
      if (forceQuotaError) {
        const err = new Error('The quota has been exceeded.');
        err.name = 'QuotaExceededError';
        err.code = 22;
        throw err;
      }
      store.set(String(key), String(value));
    },
    removeItem(key) {
      store.delete(String(key));
    },
    clear() {
      store.clear();
    },
    __setQuotaError(enabled) {
      forceQuotaError = Boolean(enabled);
    },
  };

  return storage;
}

// Install headless mocks (NEVER assign globalThis.navigator in Node 22 — it is a read-only getter!)
if (!globalThis.localStorage) {
  Object.defineProperty(globalThis, 'localStorage', {
    value: createMockLocalStorage(),
    writable: true,
    configurable: true,
  });
}

if (typeof globalThis.performance === 'undefined' || typeof globalThis.performance.now !== 'function') {
  const originNs = process.hrtime.bigint();
  Object.defineProperty(globalThis, 'performance', {
    value: {
      now: () => Number(process.hrtime.bigint() - originNs) / 1e6,
    },
    writable: true,
    configurable: true,
  });
}

// Child shard mode: execute our striped slice of the shared compiled bundle and report via IPC
if (process.env.RIMFRONT_SHARD_BUNDLE) {
  const bundlePath = process.env.RIMFRONT_SHARD_BUNDLE;
  const shardIndex = Number(process.env.RIMFRONT_SHARD_IDX ?? '0');
  const shardTotal = Number(process.env.RIMFRONT_SHARD_TOTAL ?? '1');
  try {
    const mod = await import(`${pathToFileURL(bundlePath).href}?s=${shardIndex}`);
    if (typeof mod.runAllTests !== 'function') {
      throw new Error('Test bundle did not export runAllTests()');
    }
    const summary = await mod.runAllTests({ shardIndex, shardTotal });
    const compactSummary = {
      suitesTotal: summary.suitesTotal,
      suitesPassed: summary.suitesPassed,
      suitesFailed: summary.suitesFailed,
      assertionsTotal: summary.assertionsTotal,
      assertionsPassed: summary.assertionsPassed,
      assertionsFailed: summary.assertionsFailed,
      failedSuites: (summary.results ?? [])
        .filter((r) => !r.passed)
        .map((r) => ({ name: r.name, error: r.error ?? '' })),
    };
    if (typeof process.send === 'function') {
      process.send({ type: 'shard_done', shardIndex, summary: compactSummary });
    }
    process.exit(compactSummary.suitesFailed > 0 || compactSummary.assertionsFailed > 0 ? 1 : 0);
  } catch (err) {
    console.error(`Shard ${shardIndex} fatal error:`, err);
    process.exit(1);
  }
}

const outFile = path.join(
  os.tmpdir(),
  `rimfront-qa-${process.pid}-${Date.now()}.mjs`
);

const runStart = performance.now();
const cpuCount = Math.max(1, os.cpus()?.length ?? 1);
const requestedShards = Number(process.env.RIMFRONT_TEST_SHARDS ?? '0');
const shardTotal = requestedShards > 0 ? requestedShards : Math.min(4, cpuCount);

try {
  await build({
    entryPoints: [testEntry],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    outfile: outFile,
    loader: { '.css': 'empty' },
    sourcemap: 'inline',
    logLevel: 'silent',
  });

  if (shardTotal <= 1) {
    const mod = await import(`${pathToFileURL(outFile).href}?t=${Date.now()}`);
    if (typeof mod.runAllTests !== 'function') {
      throw new Error('Test bundle did not export runAllTests()');
    }
    const summary = await mod.runAllTests();
    const totalMs = (performance.now() - runStart).toFixed(1);
    console.log('\n============================================================');
    console.log(
      `RimFront QA Summary: ${summary.suitesPassed}/${summary.suitesTotal} suites passed | ` +
        `${summary.assertionsPassed}/${summary.assertionsTotal} assertions passed | ${totalMs}ms total`
    );
    console.log('============================================================');
    if (summary.suitesFailed > 0 || summary.assertionsFailed > 0) {
      process.exitCode = 1;
    }
  } else {
    console.log(`Running RimFront Mobile Automated QA & Regression Suite across ${shardTotal} parallel shards...\n`);
    const shardResults = await Promise.all(
      Array.from({ length: shardTotal }, (_, shardIndex) =>
        new Promise((resolve, reject) => {
          const child = fork(__filename, [], {
            cwd: projectRoot,
            env: {
              ...process.env,
              RIMFRONT_SHARD_BUNDLE: outFile,
              RIMFRONT_SHARD_IDX: String(shardIndex),
              RIMFRONT_SHARD_TOTAL: String(shardTotal),
            },
            stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
          });
          let payload = null;
          child.on('message', (msg) => {
            if (msg && msg.type === 'shard_done') {
              payload = msg.summary;
            }
          });
          child.on('error', reject);
          child.on('exit', (code) => {
            if (!payload) {
              reject(new Error(`Shard ${shardIndex} exited with code ${code} before reporting results`));
              return;
            }
            resolve({ code, summary: payload });
          });
        })
      )
    );

    // Run CPU-timing benchmark suite(s) quietly with zero parallel shard contention
    const soloMod = await import(`${pathToFileURL(outFile).href}?solo=${Date.now()}`);
    if (typeof soloMod.runAllTests !== 'function') {
      throw new Error('Test bundle did not export runAllTests()');
    }
    const soloSummary = await soloMod.runAllTests({ soloOnly: true });
    shardResults.push({
      code: soloSummary.suitesFailed > 0 || soloSummary.assertionsFailed > 0 ? 1 : 0,
      summary: {
        suitesTotal: soloSummary.suitesTotal,
        suitesPassed: soloSummary.suitesPassed,
        suitesFailed: soloSummary.suitesFailed,
        assertionsTotal: soloSummary.assertionsTotal,
        assertionsPassed: soloSummary.assertionsPassed,
        assertionsFailed: soloSummary.assertionsFailed,
        failedSuites: (soloSummary.results ?? [])
          .filter((r) => !r.passed)
          .map((r) => ({ name: r.name, error: r.error ?? '' })),
      },
    });

    const totals = shardResults.reduce(
      (acc, r) => {
        acc.suitesTotal += r.summary.suitesTotal;
        acc.suitesPassed += r.summary.suitesPassed;
        acc.suitesFailed += r.summary.suitesFailed;
        acc.assertionsTotal += r.summary.assertionsTotal;
        acc.assertionsPassed += r.summary.assertionsPassed;
        acc.assertionsFailed += r.summary.assertionsFailed;
        acc.failedSuites.push(...(r.summary.failedSuites ?? []));
        if (r.code !== 0) acc.nonZeroExit = true;
        return acc;
      },
      {
        suitesTotal: 0,
        suitesPassed: 0,
        suitesFailed: 0,
        assertionsTotal: 0,
        assertionsPassed: 0,
        assertionsFailed: 0,
        failedSuites: [],
        nonZeroExit: false,
      }
    );

    const totalMs = (performance.now() - runStart).toFixed(1);
    if (totals.failedSuites.length > 0) {
      console.error('\nFailed suites:');
      for (const f of totals.failedSuites) {
        console.error(`  - ${f.name}: ${f.error}`);
      }
    }
    console.log('\n============================================================');
    console.log(
      `RimFront QA Summary: ${totals.suitesPassed}/${totals.suitesTotal} suites passed | ` +
        `${totals.assertionsPassed}/${totals.assertionsTotal} assertions passed | ${totalMs}ms total (${shardTotal} shards)`
    );
    console.log('============================================================');

    if (totals.suitesFailed > 0 || totals.assertionsFailed > 0 || totals.nonZeroExit) {
      process.exitCode = 1;
    }
  }
} catch (err) {
  console.error('Test runner fatal error:', err);
  process.exitCode = 1;
} finally {
  await rm(outFile, { force: true }).catch(() => {});
  process.exit(process.exitCode ?? 0);
}
