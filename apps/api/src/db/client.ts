import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { env } from '../env';
import * as schema from './schema';

// numeric → string, bigint (int8) → number: money amounts are safe integers.
pg.types.setTypeParser(20, (v) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n)) throw new Error(`bigint ${v} exceeds the safe integer range`);
  return n;
});
// date → keep as 'YYYY-MM-DD' string, never a JS Date (avoids timezone shifts).
pg.types.setTypeParser(1082, (v) => v);

export type Db = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type DbOrTx = Db | Tx;

export function createPool(url = env.DATABASE_URL) {
  return new pg.Pool({ connectionString: url, max: 10 });
}

export let pool = createPool();
export let db: Db = drizzle(pool, { schema });

/** Points the module-level db at another database (used by tests). */
export function useDatabase(url: string) {
  pool = createPool(url);
  db = drizzle(pool, { schema });
  return db;
}

export { schema };
