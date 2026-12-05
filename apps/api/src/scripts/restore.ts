import path from 'node:path';
import { env } from '../env';
import { restoreBackup } from '../services/backup';

const file = process.argv[2];
if (!file) {
  console.error(
    'Usage: pnpm restore <backup-file.bak>\nRestores into the EMPTY database in DATABASE_URL and the empty STORAGE_DIR.',
  );
  process.exit(1);
}
try {
  const abs = path.isAbsolute(file) ? file : path.resolve(process.env.INIT_CWD ?? process.cwd(), file);
  const r = await restoreBackup(abs);
  console.log(
    `Restored ${abs} into ${env.DATABASE_URL.replace(/:[^:@/]+@/, ':***@')} and ${env.STORAGE_DIR} (${r.files} files).`,
  );
} catch (err) {
  console.error(`Restore failed: ${err instanceof Error ? err.message : err}`);
  process.exitCode = 1;
}
