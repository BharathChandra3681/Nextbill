import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import { db } from '../src/db/client';
import { env } from '../src/env';
import { runReminders } from '../src/services/reminders';
import { renderTemplate } from '../src/services/email/templates';
import { makeApp, resetDb, setupCompany, TestClient } from './helpers';

let app: FastifyInstance;
let c: TestClient;
let banks: { inrBank: { id: string } };
const outbox = path.join(env.STORAGE_DIR, 'outbox');

beforeAll(async () => {
  app = await makeApp();
});
afterAll(async () => app.close());
beforeEach(async () => {
  await resetDb();
  fs.rmSync(outbox, { recursive: true, force: true });
  c = new TestClient(app);
  banks = await setupCompany(c);
  await c.put('/api/settings/email', {
    smtpHost: 'smtpout.secureserver.net',
    smtpPort: 465,
    smtpSecure: true,
    smtpUser: 'billing@example.com',
    smtpPassword: 's3cret!',
    fromName: 'Ziensys Billing',
    fromEmail: 'billing@example.com',
    replyTo: '',
    bccSelf: false,
  });
});

async function issuedInvoice(opts: { dueDate?: string; remindersEnabled?: boolean; email?: string } = {}) {
  const client = (
    await c.post('/api/clients', {
      displayName: 'Acme Pune',
      kind: 'domestic',
      stateCode: '27',
      countryCode: 'IN',
      defaultCurrency: 'INR',
      contactName: 'Priya',
      emailTo: [opts.email ?? 'ap@acme.in'],
      emailCc: ['cfo@acme.in'],
      remindersEnabled: opts.remindersEnabled ?? true,
    })
  ).json();
  const d = (
    await c.post('/api/documents', {
      docType: 'invoice',
      clientId: client.id,
      issueDate: '2026-12-01',
      dueDate: opts.dueDate ?? '2026-12-16',
      currency: 'INR',
      bankAccountId: banks.inrBank.id,
      lines: [
        {
          title: 'Work',
          quantity: '1',
          rateMinor: 10000000,
          unit: 'fixed',
          sacCode: '998313',
          gstRate: '18.00',
        },
      ],
    })
  ).json();
  const id = d.document.id as string;
  await c.post(`/api/documents/${id}/issue`);
  // Tests run without the web server, so give the invoice a stored stand-in PDF.
  const rel = `pdfs/test-${id}.pdf`;
  fs.mkdirSync(path.join(env.STORAGE_DIR, 'pdfs'), { recursive: true });
  const pdf = Buffer.from('%PDF-1.4\n% test pdf\n%%EOF\n');
  fs.writeFileSync(path.join(env.STORAGE_DIR, rel), pdf);
  const hash = (await import('node:crypto')).createHash('sha256').update(pdf).digest('hex');
  await db.execute(sql`update documents set pdf_path = ${rel}, pdf_sha256 = ${hash} where id = ${id}`);
  return { id, clientId: client.id as string };
}

describe('email', () => {
  it('never returns the SMTP password and stores it encrypted', async () => {
    const s = (await c.get('/api/settings/email')).json();
    expect(s.hasPassword).toBe(true);
    expect(JSON.stringify(s)).not.toContain('s3cret');
    const [row] = (
      await db.execute<{ smtp_password_enc: string }>(sql`select smtp_password_enc from email_settings`)
    ).rows;
    expect(row!.smtp_password_enc).not.toContain('s3cret');
  });

  it('fills placeholders and leaves unknown ones visible', () => {
    expect(renderTemplate('Hi {{client_name}}, {{oops}}', { client_name: 'Acme' })).toBe('Hi Acme, {{oops}}');
  });

  it('pre-fills the dialog from the template and the client', async () => {
    const { id } = await issuedInvoice();
    const d = (await c.get(`/api/documents/${id}/email-draft`)).json();
    expect(d.to).toEqual(['ap@acme.in']);
    expect(d.cc).toEqual(['cfo@acme.in']);
    expect(d.subject).toBe('Invoice INV/2026-27/0001 from Ziensys Technologies Pvt Ltd');
    expect(d.body).toContain('Dear Priya');
    expect(d.body).toContain('₹1,18,000.00');
    expect(d.body).toContain('16 Dec 2026');
    expect(d.body).not.toContain('IFSC'); // bank details are not sent by default
    expect(d.body).not.toMatch(/\{\{/);
    expect(d.attachmentName).toBe('INV-2026-27-0001.pdf');
  });

  it('in file mode writes an .eml with the PDF attached and logs it', async () => {
    const { id } = await issuedInvoice();
    const draft = (await c.get(`/api/documents/${id}/email-draft`)).json();
    const r = await c.post(`/api/documents/${id}/email`, {
      to: draft.to,
      cc: draft.cc,
      bcc: [],
      subject: draft.subject,
      body: draft.body,
    });
    expect(r.statusCode).toBe(200);
    expect(r.json().status).toBe('sent');
    const files = fs.readdirSync(outbox);
    expect(files).toHaveLength(1);
    const eml = fs.readFileSync(path.join(outbox, files[0]!), 'utf8');
    expect(eml).toContain('Subject: Invoice INV/2026-27/0001');
    expect(eml).toMatch(/filename="?INV-2026-27-0001\.pdf/);
    expect(eml).toContain('application/pdf');
    const timeline = (await c.get(`/api/documents/${id}/timeline`)).json();
    expect(timeline[0]).toMatchObject({ kind: 'email', status: 'sent', text: 'Emailed to ap@acme.in' });
  });

  it('refuses to email drafts', async () => {
    const d = (await c.post('/api/documents', { docType: 'invoice', currency: 'INR', lines: [] })).json();
    expect((await c.get(`/api/documents/${d.document.id}/email-draft`)).statusCode).toBe(409);
  });

  it('marks the email failed (dashboard badge) when it cannot be sent', async () => {
    const { id } = await issuedInvoice();
    await db.execute(sql`update email_settings set from_email = null`);
    const r = await c.post(`/api/documents/${id}/email`, {
      to: ['ap@acme.in'],
      cc: [],
      bcc: [],
      subject: 'x',
      body: 'y',
    });
    expect(r.json().status).toBe('failed');
    expect((await c.get('/api/email/failures')).json()).toHaveLength(1);
  });

  it('sends a reminder exactly once for an invoice 1 day overdue, never for clients with reminders off', async () => {
    const overdue = await issuedInvoice({ dueDate: '2026-12-04' });
    await issuedInvoice({ dueDate: '2026-12-04', remindersEnabled: false, email: 'quiet@acme.in' });
    await issuedInvoice({ dueDate: '2026-12-20' }); // not due for a reminder today
    const first = await runReminders('2026-12-05');
    expect(first.sent).toEqual(['INV/2026-27/0001']);
    const second = await runReminders('2026-12-05');
    expect(second.sent).toEqual([]);
    expect(second.skipped).toEqual(['INV/2026-27/0001']);
    const mails = (
      await db.execute<{ subject: string; to: string[] }>(
        sql`select subject, "to" from email_log where kind = 'reminder'`,
      )
    ).rows;
    expect(mails).toHaveLength(1);
    expect(mails[0]!.subject).toContain('Overdue');
    expect(mails[0]!.to).toEqual(['ap@acme.in']);
    void overdue;
  });

  it('reminds 3 days before the due date with the "before" template', async () => {
    await issuedInvoice({ dueDate: '2026-12-08' });
    const r = await runReminders('2026-12-05');
    expect(r.sent).toHaveLength(1);
    const [m] = (
      await db.execute<{ subject: string }>(sql`select subject from email_log where kind = 'reminder'`)
    ).rows;
    expect(m!.subject).toContain('is due on 08 Dec 2026');
  });

  it('edits templates and reminder settings', async () => {
    const t = await c.put('/api/email-templates/invoice', {
      subject: 'Bill {{doc_number}}',
      body: 'Hello {{contact_name}}',
    });
    expect(t.json().subject).toBe('Bill {{doc_number}}');
    const r = await c.put('/api/settings/reminders', {
      enabled: false,
      daysBeforeDue: [5],
      daysAfterDue: [2, 10],
    });
    expect(r.json()).toMatchObject({ enabled: false, daysBeforeDue: [5], daysAfterDue: [2, 10] });
    expect((await runReminders('2026-12-05')).sent).toEqual([]);
  });

  it('sends the test email (file mode reports where it was written)', async () => {
    const r = await c.post('/api/settings/email/test');
    expect(r.statusCode).toBe(200);
    expect(r.json().message).toMatch(/outbox/);
  });
});
