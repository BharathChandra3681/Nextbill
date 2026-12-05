import pg from 'pg';

/** Recreates the test database schema once per test run. */
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? 'postgres://billing:billing@127.0.0.1:5432/billing_test';
  if (!/test/.test(url))
    throw new Error(`Refusing to reset a database whose URL does not contain "test": ${url}`);
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query(
    'DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public; DROP SCHEMA IF EXISTS drizzle CASCADE; DROP SCHEMA IF EXISTS pgboss CASCADE;',
  );
  await client.end();
  process.env.DATABASE_URL = url;
  const { db, pool } = await import('../src/db/client');
  const { runMigrations } = await import('../src/db/migrate');
  const { seed } = await import('../src/db/seed');
  await runMigrations(db);
  await seed(db);
  await pool.end();
}
