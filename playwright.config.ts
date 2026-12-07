import { defineConfig } from '@playwright/test';
import { toursOff } from './e2e/tours.js';

const port = 4399;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  // Tests share one server and table, so they run one at a time.
  workers: 1,
  // The JSON report gives `pnpm e2e:summary` the test counts per spec file.
  reporter: [['list'], ['json', { outputFile: 'test-results/e2e.json' }]],
  use: { baseURL, viewport: { width: 1280, height: 800 }, storageState: toursOff(baseURL) },
  // Each run plays on a fresh copy of the example project.
  webServer: {
    command: 'tsx e2e/serve.ts',
    url: `http://127.0.0.1:${port}/api/health`,
    env: { E2E_PORT: String(port) },
    reuseExistingServer: false,
  },
});
