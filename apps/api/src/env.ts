import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const here = path.dirname(fileURLToPath(import.meta.url));
/** Repository root (…/billing) — relative paths in .env resolve from here. */
export const REPO_ROOT = path.resolve(here, '../../..');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  DATABASE_URL: z.string().default('postgres://billing:billing@127.0.0.1:5432/billing'),
  SESSION_SECRET: z.string().default(''),
  ENCRYPTION_KEY: z.string().default(''),
  APP_BASE_URL: z.string().default('http://localhost:5173'),
  STORAGE_DIR: z.string().default('apps/api/storage'),
  BACKUP_DIR: z.string().default('backups'),
  BACKUP_PASSPHRASE: z.string().default(''),
  EMAIL_MODE: z.enum(['file', 'smtp']).default('file'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().default(3000),
  PG_BIN_DIR: z.string().default(''),
  JOBS_ENABLED: z
    .string()
    .default('true')
    .transform((v) => v !== 'false'),
});

const parsed = schema.parse(process.env);

function resolveDir(p: string): string {
  return path.isAbsolute(p) ? p : path.resolve(REPO_ROOT, p);
}

const isProd = parsed.NODE_ENV === 'production';
const devFallback = (name: string, value: string) => {
  if (value) return value;
  if (isProd) throw new Error(`${name} must be set in production (see .env.example)`);
  return `dev-only-${name.toLowerCase()}-not-secret-change-me-0123456789`;
};

export const env = {
  ...parsed,
  isProd,
  isTest: parsed.NODE_ENV === 'test',
  SESSION_SECRET: devFallback('SESSION_SECRET', parsed.SESSION_SECRET),
  ENCRYPTION_KEY: devFallback('ENCRYPTION_KEY', parsed.ENCRYPTION_KEY),
  STORAGE_DIR: resolveDir(parsed.STORAGE_DIR),
  BACKUP_DIR: resolveDir(parsed.BACKUP_DIR),
};
export type Env = typeof env;
