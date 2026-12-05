import { db, pool } from '../db/client';
import { seed } from '../db/seed';

await seed(db);
console.log('Seed data loaded (currencies, services, email templates, reminder settings).');
await pool.end();
