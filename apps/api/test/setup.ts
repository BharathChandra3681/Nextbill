import { afterAll } from 'vitest';
import { pool } from '../src/db/client';

if (!/test/.test(process.env.DATABASE_URL ?? '')) {
  throw new Error('API tests must run against a test database (DATABASE_URL must contain "test")');
}

afterAll(async () => {
  await pool.end().catch(() => {});
});
