import { execSync } from 'node:child_process';
import fs from 'node:fs';
import pg from 'pg';

/** Resets the e2e test database, then applies migrations and seed data. */
export default async function globalSetup() {
  try {
    process.loadEnvFile('.env');
  } catch {
    /* defaults */
  }
  const url = process.env.TEST_DATABASE_URL ?? 'postgres://billing:billing@127.0.0.1:5432/billing_test';
  if (!/test/.test(url)) throw new Error('TEST_DATABASE_URL must point at a test database');
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query(
    'DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public; DROP SCHEMA IF EXISTS drizzle CASCADE; DROP SCHEMA IF EXISTS pgboss CASCADE;',
  );
  await client.end();
  fs.rmSync('.e2e-storage', { recursive: true, force: true });
  execSync('pnpm --filter @billing/api exec tsx src/scripts/migrate.ts', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: url },
  });
}
