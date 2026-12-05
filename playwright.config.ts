import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests. They start the API (against the test database) and the Vite dev server.
 * Run: pnpm test:e2e
 */
const TEST_DB = process.env.TEST_DATABASE_URL ?? 'postgres://billing:billing@127.0.0.1:5432/billing_test';
const E2E_STORAGE = '.e2e-storage';

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: 'http://127.0.0.1:5174',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'pnpm --filter @billing/api exec tsx src/index.ts',
      url: 'http://127.0.0.1:3100/api/health',
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        DATABASE_URL: TEST_DB,
        PORT: '3100',
        HOST: '127.0.0.1',
        APP_BASE_URL: 'http://127.0.0.1:5174',
        EMAIL_MODE: 'file',
        STORAGE_DIR: E2E_STORAGE,
        JOBS_ENABLED: 'false',
        NODE_ENV: 'development',
      },
    },
    {
      command: 'pnpm --filter @billing/web exec vite --port 5174',
      url: 'http://127.0.0.1:5174',
      reuseExistingServer: false,
      timeout: 60_000,
      env: { VITE_API_TARGET: 'http://127.0.0.1:3100' },
    },
  ],
});
