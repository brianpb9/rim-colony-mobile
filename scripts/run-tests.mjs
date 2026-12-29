import { build } from 'esbuild';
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

const outFile = path.join(
  os.tmpdir(),
  `rimfront-qa-${process.pid}-${Date.now()}.mjs`
);

const runStart = performance.now();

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
} catch (err) {
  console.error('Test runner fatal error:', err);
  process.exitCode = 1;
} finally {
  await rm(outFile, { force: true }).catch(() => {});
  process.exit(process.exitCode ?? 0);
}
