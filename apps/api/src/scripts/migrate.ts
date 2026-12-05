import { db, pool } from '../db/client';
import { runMigrations } from '../db/migrate';
import { seed } from '../db/seed';

await runMigrations(db);
await seed(db);
console.log('Migrations applied and seed data loaded.');
await pool.end();
