import { defineConfig } from 'vitest/config';

try {
  process.loadEnvFile('.env');
} catch {
  // no .env: defaults apply
}
const TEST_DB = process.env.TEST_DATABASE_URL ?? 'postgres://billing:billing@127.0.0.1:5432/billing_test';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'shared',
          root: './packages/shared',
          include: ['src/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'api',
          root: './apps/api',
          include: ['test/**/*.test.ts'],
          setupFiles: ['./test/setup.ts'],
          globalSetup: ['./test/global-setup.ts'],
          fileParallelism: false,
          testTimeout: 30_000,
          hookTimeout: 60_000,
          env: {
            NODE_ENV: 'test',
            DATABASE_URL: TEST_DB,
            STORAGE_DIR: '.api-test-storage',
            EMAIL_MODE: 'file',
            JOBS_ENABLED: 'false',
          },
        },
      },
    ],
  },
});
