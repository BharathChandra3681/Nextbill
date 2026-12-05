import { pool } from '../db/client';
import { runLoggedBackup } from '../services/backup';

try {
  const r = await runLoggedBackup('cli');
  console.log(
    `Backup written: ${r.file} (${(r.bytes / 1024 / 1024).toFixed(2)} MB, ${r.files} storage files)`,
  );
  if (r.removed.length) console.log(`Removed old backups: ${r.removed.join(', ')}`);
} catch (err) {
  console.error(`Backup failed: ${err instanceof Error ? err.message : err}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
