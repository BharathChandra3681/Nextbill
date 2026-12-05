import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { sql } from 'drizzle-orm';
import { db } from '../src/db/client';
import { env } from '../src/env';
import {
  createBackup,
  decryptBackup,
  encryptBackup,
  pruneBackups,
  restoreBackup,
} from '../src/services/backup';
import { makeApp, resetDb, setupCompany, TestClient } from './helpers';

const RESTORE_DB = 'billing_restore_test';
const restoreUrl = env.DATABASE_URL.replace(/\/[^/?]+(\?|$)/, `/${RESTORE_DB}$1`);
let app: FastifyInstance;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'billing-bak-test-'));

async function admin(q: string) {
  const c = new pg.Client({ connectionString: env.DATABASE_URL });
  await c.connect();
  await c.query(q);
  await c.end();
}

beforeAll(async () => {
  app = await makeApp();
  process.env.BACKUP_PASSPHRASE = 'test backup passphrase';
  (env as { BACKUP_PASSPHRASE: string }).BACKUP_PASSPHRASE = 'test backup passphrase';
  (env as { BACKUP_DIR: string }).BACKUP_DIR = path.join(tmp, 'backups');
  await admin(`DROP DATABASE IF EXISTS ${RESTORE_DB}`);
  await admin(`CREATE DATABASE ${RESTORE_DB}`);
});
afterAll(async () => {
  await app.close();
  await admin(`DROP DATABASE IF EXISTS ${RESTORE_DB}`);
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('backup encryption', () => {
  it('round-trips and rejects a wrong passphrase', () => {
    const data = Buffer.from('hello billing');
    const enc = encryptBackup(data, 'correct passphrase');
    expect(enc.includes(data)).toBe(false);
    expect(decryptBackup(enc, 'correct passphrase').toString()).toBe('hello billing');
    expect(() => decryptBackup(enc, 'wrong passphrase!!')).toThrow(/passphrase/i);
  });
});

describe('backup and restore', () => {
  it('restores every document and PDF into an empty database', async () => {
    await resetDb();
    const c = new TestClient(app);
    const banks = await setupCompany(c);
    const clientId = (
      await c.post('/api/clients', {
        displayName: 'Acme Pune',
        kind: 'domestic',
        stateCode: '27',
        countryCode: 'IN',
        defaultCurrency: 'INR',
      })
    ).json().id;
    for (let i = 0; i < 3; i++) {
      const d = (
        await c.post('/api/documents', {
          docType: 'invoice',
          clientId,
          issueDate: '2026-12-05',
          currency: 'INR',
          bankAccountId: banks.inrBank.id,
          lines: [{ title: `Work ${i}`, quantity: '1', rateMinor: 100000 * (i + 1), sacCode: '998313' }],
        })
      ).json();
      await c.post(`/api/documents/${d.document.id}/issue`);
      // stand-in PDF (tests run without the web server)
      const rel = `pdfs/2026-27/INV-${i}.pdf`;
      fs.mkdirSync(path.join(env.STORAGE_DIR, 'pdfs/2026-27'), { recursive: true });
      fs.writeFileSync(path.join(env.STORAGE_DIR, rel), Buffer.from(`%PDF-1.4 test ${i}`));
      await db.execute(sql`update documents set pdf_path = ${rel} where id = ${d.document.id}`);
    }
    const before = (
      await db.execute<{ n: number; s: string }>(
        sql`select count(*)::int as n, sum(total_minor)::text as s from documents`,
      )
    ).rows[0]!;

    const b = await createBackup();
    expect(fs.existsSync(b.file)).toBe(true);
    expect(fs.readFileSync(b.file).subarray(0, 8).toString()).toBe('BILLBAK1');

    const restoredStorage = path.join(tmp, 'restored-storage');
    await restoreBackup(b.file, restoreUrl, restoredStorage);
    const rc = new pg.Client({ connectionString: restoreUrl });
    await rc.connect();
    const after = (await rc.query('select count(*)::int as n, sum(total_minor)::text as s from documents'))
      .rows[0];
    const numbers = (await rc.query('select number from documents order by number')).rows.map(
      (r) => r.number,
    );
    // The immutability trigger came back too.
    await expect(
      rc.query("update documents set total_minor = 1 where number = 'INV/2026-27/0001'"),
    ).rejects.toThrow();
    await rc.end();
    expect(after).toEqual(before);
    expect(numbers).toEqual(['INV/2026-27/0001', 'INV/2026-27/0002', 'INV/2026-27/0003']);
    for (let i = 0; i < 3; i++) {
      const rel = `pdfs/2026-27/INV-${i}.pdf`;
      const hash = (p: string) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
      expect(hash(path.join(restoredStorage, rel))).toBe(hash(path.join(env.STORAGE_DIR, rel)));
    }

    // Refuses to restore over existing data
    await expect(restoreBackup(b.file, restoreUrl, path.join(tmp, 'other'))).rejects.toThrow(/not empty/);
  });

  it('keeps only the 30 most recent backups', async () => {
    fs.mkdirSync(env.BACKUP_DIR, { recursive: true });
    for (let i = 0; i < 33; i++)
      fs.writeFileSync(
        path.join(env.BACKUP_DIR, `billing-backup-20260101-0000${String(i).padStart(2, '0')}.bak`),
        'x',
      );
    await pruneBackups();
    expect(fs.readdirSync(env.BACKUP_DIR).filter((n) => n.endsWith('.bak'))).toHaveLength(30);
  });
});
