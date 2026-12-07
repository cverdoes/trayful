import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // The examples import `trayful/engine` and `trayful/server`, as they would from npm.
    alias: {
      'trayful/engine': fileURLToPath(
        new URL('packages/engine-client/src/index.ts', import.meta.url),
      ),
      'trayful/server': fileURLToPath(new URL('packages/server/src/public.ts', import.meta.url)),
    },
  },
  test: {
    include: [
      'packages/*/test/**/*.test.ts',
      'scripts/test/**/*.test.ts',
      'examples/*/test/**/*.test.ts',
    ],
    // One temporary folder per run, removed when it ends.
    globalSetup: ['scripts/dev/tmpdir.ts'],
    // The JSON report gives `pnpm quality:summary` the test counts per package.
    reporters: ['default', 'json'],
    outputFile: { json: '.reports/vitest/results.json' },
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**'],
      // React components are covered by the e2e suite, which this report cannot count, so
      // leaving them in would only drag the numbers down. The floors guard the plain modules.
      exclude: ['packages/app/src/**/*.tsx'],
      reporter: ['text-summary', 'html', 'json-summary'],
      // A floor per package, so a well-tested package cannot hide one with no tests. A
      // coverage run raises a floor when tests land, to 2 points under what it measured: some
      // cli code paths run only on some machines, so a local run can read about a point higher
      // than CI. A floor never drops on its own.
      thresholds: {
        autoUpdate: (measured, previous) => Math.max(previous, Math.floor(measured) - 2),
        'packages/core/src/**': { statements: 95, branches: 92, functions: 97, lines: 96 },
        'packages/formats/src/**': { statements: 95, branches: 94, functions: 97, lines: 96 },
        'packages/server/src/**': { statements: 92, branches: 83, functions: 94, lines: 94 },
        'packages/owner/src/**': { statements: 90, branches: 79, functions: 96, lines: 94 },
        'packages/cli/src/**': { statements: 92, branches: 88, functions: 87, lines: 94 },
        'packages/engine-client/src/**': { statements: 92, branches: 88, functions: 91, lines: 95 },
        'packages/app/src/**': { statements: 82, branches: 80, functions: 82, lines: 83 },
      },
    },
  },
});
