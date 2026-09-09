import { defineConfig } from '@playwright/test';
import path from 'node:path';

export default defineConfig({
  testDir: './tests/browser', fullyParallel: false, workers: 1,
  timeout: 60000, expect: { timeout: 10000 },
  use: { baseURL: 'http://127.0.0.1:3211', channel: 'chrome', headless: true, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: {
    command: 'node scripts/launch.mjs start', url: 'http://127.0.0.1:3211/api/library',
    env: { FILM_DATA_DIR: path.resolve('.test-data/browser'), FILM_PORT: '3211', NEXT_TELEMETRY_DISABLED: '1' },
    reuseExistingServer: false, timeout: 120000,
  },
});
