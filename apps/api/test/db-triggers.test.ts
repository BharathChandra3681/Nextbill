import { beforeEach, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { db } from '../src/db/client';
import { resetDb } from './helpers';

async function insertDoc(status: 'draft' | 'issued') {
  const r = await db.execute<{ id: string }>(sql`
    insert into documents (doc_type, status, number, currency, total_minor)
    values ('invoice', 'draft', null, 'INR', 11800000) returning id`);
  const id = r.rows[0]!.id;
  await db.execute(
    sql`insert into document_lines (document_id, position, title, quantity, rate_minor) values (${id}, 1, 'Work', '1', 10000000)`,
  );
  if (status === 'issued') {
    await db.execute(
      sql`update documents set status = 'issued', number = 'INV/2026-27/0001', payment_status = 'unpaid' where id = ${id}`,
    );
  }
  return id;
}

describe('documents immutability trigger', () => {
  beforeEach(resetDb);

  it('lets drafts change freely', async () => {
    const id = await insertDoc('draft');
    await db.execute(sql`update documents set total_minor = 1 where id = ${id}`);
    await db.execute(sql`delete from documents where id = ${id}`);
  });

  it('rejects a direct SQL UPDATE of a financial column on an issued document', async () => {
    const id = await insertDoc('issued');
    await expect(db.execute(sql`update documents set total_minor = 1 where id = ${id}`)).rejects.toThrow();
    await expect(
      db.execute(sql`update documents set client_snapshot = '{}'::jsonb where id = ${id}`),
    ).rejects.toThrow();
    await expect(db.execute(sql`update documents set number = 'X' where id = ${id}`)).rejects.toThrow();
  });

  it('allows payment_status and pdf fields to change after issue', async () => {
    const id = await insertDoc('issued');
    await db.execute(
      sql`update documents set payment_status = 'paid', pdf_path = 'a.pdf', pdf_sha256 = 'abc' where id = ${id}`,
    );
  });

  it('blocks deleting issued documents and changing their lines', async () => {
    const id = await insertDoc('issued');
    await expect(db.execute(sql`delete from documents where id = ${id}`)).rejects.toThrow();
    await expect(
      db.execute(sql`update document_lines set rate_minor = 1 where document_id = ${id}`),
    ).rejects.toThrow();
    await expect(
      db.execute(sql`insert into document_lines (document_id, position, title) values (${id}, 2, 'Extra')`),
    ).rejects.toThrow();
  });

  it('requires a reason to cancel and never allows going back to draft', async () => {
    const id = await insertDoc('issued');
    await expect(
      db.execute(sql`update documents set status = 'cancelled' where id = ${id}`),
    ).rejects.toThrow();
    await expect(db.execute(sql`update documents set status = 'draft' where id = ${id}`)).rejects.toThrow();
    await db.execute(
      sql`update documents set status = 'cancelled', cancel_reason = 'Duplicate', cancelled_at = now() where id = ${id}`,
    );
  });

  it('keeps the activity log append-only', async () => {
    await db.execute(sql`insert into activity_log (entity_type, action, summary) values ('test', 'x', 'y')`);
    await expect(db.execute(sql`update activity_log set summary = 'z'`)).rejects.toThrow();
    await expect(db.execute(sql`delete from activity_log`)).rejects.toThrow();
  });
});
