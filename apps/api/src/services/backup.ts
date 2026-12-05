/**
 * Encrypted backups (docs/SPEC.md → Backups).
 * One file = AES-256-GCM( zip{ db.dump (pg_dump custom format), storage.zip, manifest.json } ),
 * key derived from BACKUP_PASSPHRASE with scrypt and a random salt.
 */
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import AdmZip from 'adm-zip';
import { env } from '../env';

const exec = promisify(execFile);
const MAGIC = Buffer.from('BILLBAK1');
export const KEEP_BACKUPS = 30;

function pgBin(name: 'pg_dump' | 'pg_restore' | 'psql') {
  return env.PG_BIN_DIR ? path.join(env.PG_BIN_DIR, name) : name;
}

function deriveKey(passphrase: string, salt: Buffer) {
  return crypto.scryptSync(passphrase, salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
}

export function encryptBackup(plain: Buffer, passphrase: string): Buffer {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(passphrase, salt), iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), body]);
}

export function decryptBackup(data: Buffer, passphrase: string): Buffer {
  if (!data.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('Not a billing backup file');
  let o = MAGIC.length;
  const salt = data.subarray(o, (o += 16));
  const iv = data.subarray(o, (o += 12));
  const tag = data.subarray(o, (o += 16));
  const decipher = crypto.createDecipheriv('aes-256-gcm', deriveKey(passphrase, salt), iv);
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(data.subarray(o)), decipher.final()]);
  } catch {
    throw new Error('Wrong BACKUP_PASSPHRASE or damaged backup file');
  }
}

function requirePassphrase() {
  if (!env.BACKUP_PASSPHRASE || env.BACKUP_PASSPHRASE.length < 12)
    throw new Error('Set BACKUP_PASSPHRASE (at least 12 characters) in .env');
  return env.BACKUP_PASSPHRASE;
}

function stamp(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** Adds every file under `dir` to the zip (skipping the outbox of test emails). */
async function addDir(zip: AdmZip, dir: string, base = '') {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    const rel = path.join(base, e.name);
    if (rel === 'outbox') continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) await addDir(zip, abs, rel);
    else if (e.isFile()) zip.addFile(rel.split(path.sep).join('/'), await fs.readFile(abs));
  }
}

export type BackupResult = { file: string; bytes: number; files: number; removed: string[] };

export async function createBackup(databaseUrl = env.DATABASE_URL): Promise<BackupResult> {
  const passphrase = requirePassphrase();
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'billing-backup-'));
  try {
    const dumpFile = path.join(tmp, 'db.dump');
    await exec(
      pgBin('pg_dump'),
      ['--format=custom', '--no-owner', '--no-privileges', `--file=${dumpFile}`, `--dbname=${databaseUrl}`],
      { maxBuffer: 64 * 1024 * 1024 },
    );
    const storage = new AdmZip();
    await addDir(storage, env.STORAGE_DIR);
    const bundle = new AdmZip();
    bundle.addFile('db.dump', await fs.readFile(dumpFile));
    bundle.addFile('storage.zip', storage.toBuffer());
    bundle.addFile(
      'manifest.json',
      Buffer.from(
        JSON.stringify(
          {
            app: 'billing',
            version: 1,
            createdAt: new Date().toISOString(),
            storageFiles: storage.getEntries().length,
          },
          null,
          2,
        ),
      ),
    );
    const encrypted = encryptBackup(bundle.toBuffer(), passphrase);
    await fs.mkdir(env.BACKUP_DIR, { recursive: true });
    const file = path.join(env.BACKUP_DIR, `billing-backup-${stamp()}.bak`);
    await fs.writeFile(file, encrypted, { mode: 0o600 });
    const removed = await pruneBackups();
    return { file, bytes: encrypted.length, files: storage.getEntries().length, removed };
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
}

/** Keeps the 30 most recent backups. */
export async function pruneBackups(keep = KEEP_BACKUPS): Promise<string[]> {
  const list = await listBackups();
  const old = list.slice(keep);
  for (const b of old) await fs.rm(path.join(env.BACKUP_DIR, b.name), { force: true });
  return old.map((b) => b.name);
}

export async function listBackups() {
  const names = (await fs.readdir(env.BACKUP_DIR).catch(() => [] as string[])).filter((n) =>
    /^billing-backup-.*\.bak$/.test(n),
  );
  const stats = await Promise.all(
    names.map(async (name) => {
      const st = await fs.stat(path.join(env.BACKUP_DIR, name));
      return { name, size: st.size, mtime: st.mtime };
    }),
  );
  return stats
    .sort((a, b) => b.name.localeCompare(a.name))
    .map((s) => ({ name: s.name, bytes: s.size, at: s.mtime.toISOString() }));
}

/**
 * Restores a backup into an EMPTY database and an empty storage folder.
 * Refuses to overwrite existing data.
 */
export async function restoreBackup(
  file: string,
  databaseUrl = env.DATABASE_URL,
  storageDir = env.STORAGE_DIR,
) {
  const passphrase = requirePassphrase();
  const bundle = new AdmZip(decryptBackup(await fs.readFile(file), passphrase));
  const dump = bundle.getEntry('db.dump')?.getData();
  const storageZip = bundle.getEntry('storage.zip')?.getData();
  if (!dump || !storageZip) throw new Error('The backup is incomplete');

  const { stdout } = await exec(pgBin('psql'), [
    databaseUrl,
    '-tAc',
    "select count(*) from information_schema.tables where table_schema in ('public','drizzle','pgboss')",
  ]);
  if (Number(stdout.trim()) > 0)
    throw new Error('The target database is not empty. Restore only into a new, empty database.');
  const existing = await fs.readdir(storageDir).catch(() => [] as string[]);
  if (existing.some((n) => n !== 'outbox' && !n.startsWith('.')))
    throw new Error(`The storage folder ${storageDir} is not empty.`);

  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'billing-restore-'));
  try {
    const dumpFile = path.join(tmp, 'db.dump');
    await fs.writeFile(dumpFile, dump);
    await exec(
      pgBin('pg_restore'),
      ['--no-owner', '--no-privileges', '--exit-on-error', `--dbname=${databaseUrl}`, dumpFile],
      { maxBuffer: 64 * 1024 * 1024 },
    );
    await fs.mkdir(storageDir, { recursive: true });
    const storage = new AdmZip(storageZip);
    for (const e of storage.getEntries()) {
      if (e.isDirectory) continue;
      const target = path.resolve(storageDir, e.entryName);
      if (!target.startsWith(path.resolve(storageDir) + path.sep))
        throw new Error(`Unsafe path in backup: ${e.entryName}`);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, e.getData());
    }
    return { files: storage.getEntries().length };
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
}

/** Runs a backup, records the time in settings and the activity log. Used by the job, the API and the CLI. */
export async function runLoggedBackup(trigger: 'manual' | 'nightly' | 'cli'): Promise<BackupResult> {
  const { db } = await import('../db/client');
  const { companySettings } = await import('../db/schema');
  const { logActivity } = await import('./activity');
  try {
    const r = await createBackup();
    await db.update(companySettings).set({ lastBackupAt: new Date(), lastBackupFile: path.basename(r.file) });
    await logActivity(db, {
      entityType: 'backup',
      action: 'backup',
      summary: `Backup ${path.basename(r.file)} (${(r.bytes / 1024 / 1024).toFixed(1)} MB, ${r.files} files, ${trigger})`,
      diff: { removed: r.removed },
    });
    return r;
  } catch (err) {
    await logActivity(db, {
      entityType: 'backup',
      action: 'backup_failed',
      summary: `Backup failed (${trigger}): ${err instanceof Error ? err.message : String(err)}`,
    });
    throw err;
  }
}
