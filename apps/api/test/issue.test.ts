import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import { db } from '../src/db/client';
import { makeApp, resetDb, setupCompany, TestClient } from './helpers';

let app: FastifyInstance;
let c: TestClient;
let banks: { inrBank: { id: string }; usdBank: { id: string } };
let clientId: string;
beforeAll(async () => {
  app = await makeApp();
});
afterAll(async () => app.close());
beforeEach(async () => {
  await resetDb();
  c = new TestClient(app);
  banks = await setupCompany(c);
  clientId = (
    await c.post('/api/clients', {
      displayName: 'Acme Pune',
      kind: 'domestic',
      stateCode: '27',
      countryCode: 'IN',
      defaultCurrency: 'INR',
    })
  ).json().id;
});

const draft = (over: Record<string, unknown> = {}) => ({
  docType: 'invoice',
  clientId,
  issueDate: '2026-12-05',
  dueDate: '2026-12-20',
  currency: 'INR',
  bankAccountId: banks.inrBank.id,
  lines: [
    {
      title: 'Consulting',
      quantity: '1',
      rateMinor: 10000000,
      unit: 'fixed',
      sacCode: '998313',
      gstRate: '18.00',
    },
  ],
  ...over,
});
const create = async (over: Record<string, unknown> = {}) =>
  (await c.post('/api/documents', draft(over))).json().document.id as string;
const issue = (id: string) => c.post(`/api/documents/${id}/issue`);

describe('issue', () => {
  it('assigns the number, freezes snapshots and sets unpaid', async () => {
    const id = await create();
    const r = await issue(id);
    expect(r.statusCode).toBe(200);
    expect(r.json().document).toMatchObject({
      number: 'INV/2026-27/0001',
      fy: '2026-27',
      status: 'issued',
      paymentStatus: 'unpaid',
    });
    expect(r.json().client.displayName).toBe('Acme Pune');
    expect(r.json().outstandingMinor).toBe(11800000);
  });

  it('blocks issue until the checklist passes', async () => {
    const id = await create({
      bankAccountId: null,
      lines: [{ title: 'X', quantity: '1', rateMinor: 100, sacCode: '' }],
    });
    const r = await issue(id);
    expect(r.statusCode).toBe(400);
    expect(r.json().fields).not.toHaveProperty('bankAccount'); // bank details are optional
    expect(r.json().fields).toHaveProperty(['lines.0.sacCode']);
  });

  it('gives two invoices issued at the same moment consecutive numbers', async () => {
    const ids = await Promise.all([create(), create(), create(), create()]);
    const results = await Promise.all(ids.map(issue));
    const numbers = results.map((r) => r.json().document.number).sort();
    expect(numbers).toEqual(['INV/2026-27/0001', 'INV/2026-27/0002', 'INV/2026-27/0003', 'INV/2026-27/0004']);
  });

  it('restarts numbering on 1 April and uses the previous FY on 31 March', async () => {
    const a = await create({ issueDate: '2027-03-31' });
    const b = await create({ issueDate: '2027-04-01' });
    expect((await issue(a)).json().document.number).toBe('INV/2026-27/0001');
    expect((await issue(b)).json().document.number).toBe('INV/2027-28/0001');
  });

  it('rejects changes after issue through the API and a direct SQL UPDATE', async () => {
    const id = await create();
    await issue(id);
    expect((await c.put(`/api/documents/${id}`, draft())).statusCode).toBe(409);
    expect((await c.del(`/api/documents/${id}`)).statusCode).toBe(409);
    await expect(db.execute(sql`update documents set total_minor = 1 where id = ${id}`)).rejects.toThrow();
  });

  it('keeps the old invoice unchanged when the client is edited later', async () => {
    const id = await create();
    await issue(id);
    await c.put(`/api/clients/${clientId}`, {
      displayName: 'Renamed Ltd',
      kind: 'domestic',
      stateCode: '27',
      countryCode: 'IN',
      defaultCurrency: 'INR',
    });
    expect((await c.get(`/api/documents/${id}`)).json().client.displayName).toBe('Acme Pune');
  });

  it('refuses a number format that breaks the 16-character limit at issue time', async () => {
    await c.put('/api/settings/company/numbering', { formats: { invoice: 'INV/{FY}/{SEQ:4}' } });
    await db.execute(
      sql`update company_settings set number_formats = jsonb_set(number_formats, '{invoice}', '"INVOICES/{FY}/{SEQ:4}"')`,
    );
    const r = await issue(await create());
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toMatch(/16/);
  });
});

describe('cancel, credit notes, conversions', () => {
  it('cancels with a reason and keeps the number', async () => {
    const id = await create();
    await issue(id);
    expect((await c.post(`/api/documents/${id}/cancel`, { reason: '' })).statusCode).toBe(400);
    const r = await c.post(`/api/documents/${id}/cancel`, { reason: 'Raised twice' });
    expect(r.json().document).toMatchObject({
      status: 'cancelled',
      number: 'INV/2026-27/0001',
      cancelReason: 'Raised twice',
    });
    const next = await create();
    expect((await issue(next)).json().document.number).toBe('INV/2026-27/0002');
  });

  it('creates a credit note that reduces the outstanding amount', async () => {
    const inv = await create();
    await issue(inv);
    const { id: cn } = (await c.post(`/api/documents/${inv}/credit-note`)).json();
    const cnDraft = (await c.get(`/api/documents/${cn}`)).json();
    expect(cnDraft.document).toMatchObject({
      docType: 'credit_note',
      relatedDocumentId: inv,
      status: 'draft',
    });
    await c.put(
      `/api/documents/${cn}`,
      draft({
        docType: 'credit_note',
        relatedDocumentId: inv,
        lines: [
          {
            title: 'Discount agreed',
            quantity: '1',
            rateMinor: 1000000,
            sacCode: '998313',
            gstRate: '18.00',
          },
        ],
      }),
    );
    const r = await issue(cn);
    expect(r.json().document.number).toBe('CN/2026-27/0001');
    const invView = (await c.get(`/api/documents/${inv}`)).json();
    expect(invView.outstandingMinor).toBe(11800000 - 1180000);
    expect(invView.document.paymentStatus).toBe('partial');
    expect((await c.post(`/api/documents/${inv}/cancel`, { reason: 'Mistake' })).statusCode).toBe(409);
  });

  it('converts a quotation to an invoice draft with the same lines', async () => {
    const q = await create({
      docType: 'quotation',
      lines: [
        { title: 'A', quantity: '2', rateMinor: 500, sacCode: '998313' },
        { title: 'B', quantity: '1', rateMinor: 700, sacCode: '998314' },
      ],
    });
    expect((await issue(q)).json().document.number).toBe('QT/2026-27/0001');
    const { id } = (await c.post(`/api/documents/${q}/convert`)).json();
    const v = (await c.get(`/api/documents/${id}`)).json();
    expect(v.document).toMatchObject({ docType: 'invoice', status: 'draft', relatedDocumentId: q });
    expect(v.lines.map((l: { title: string }) => l.title)).toEqual(['A', 'B']);
  });

  it('duplicates any document into a new draft', async () => {
    const id = await create();
    await issue(id);
    const { id: dup } = (await c.post(`/api/documents/${id}/duplicate`)).json();
    expect((await c.get(`/api/documents/${dup}`)).json().document).toMatchObject({
      status: 'draft',
      number: null,
      totalMinor: 11800000,
    });
  });

  it('marks milestones invoiced on issue and lists history with filters', async () => {
    const project = (
      await c.post('/api/projects', { clientId, name: 'Build', currency: 'INR', contractValueMinor: 3000000 })
    ).json();
    const ms = (
      await c.post(`/api/projects/${project.id}/milestones`, { name: 'UAT', percent: '40' })
    ).json();
    const id = await create({
      projectId: project.id,
      lines: [
        {
          lineKind: 'milestone',
          milestoneId: ms.id,
          title: 'Milestone 1 of 1: UAT (40%)',
          quantity: '1',
          rateMinor: 1200000,
          sacCode: '998314',
        },
      ],
    });
    await issue(id);
    const p = (await c.get(`/api/projects/${project.id}`)).json();
    expect(p.milestones[0]).toMatchObject({ status: 'invoiced', invoicedDocumentId: id });
    await create();
    const inv = (await c.get('/api/documents?tab=invoice')).json();
    expect(inv.items).toHaveLength(1);
    expect(inv.counts).toMatchObject({ invoice: 1, drafts: 1 });
    expect((await c.get('/api/documents?tab=drafts')).json().items).toHaveLength(1);
    expect(
      (await c.get(`/api/documents?tab=invoice&projectId=${project.id}`)).json().items[0].projectName,
    ).toBe('Build');
    expect((await c.get('/api/documents?tab=invoice&overdue=true')).json().items).toHaveLength(0);
    const csv = await c.get('/api/documents?tab=invoice&format=csv');
    expect(csv.body).toContain('INV/2026-27/0001');
  });
});

describe('print tokens', () => {
  it('serves print data once per token', async () => {
    const id = await create();
    const { token } = (await c.post(`/api/documents/${id}/print-token`)).json();
    const anon = new TestClient(app);
    expect((await anon.get(`/api/print/documents/${id}?token=${encodeURIComponent(token)}`)).statusCode).toBe(
      200,
    );
    expect((await anon.get(`/api/print/documents/${id}?token=${encodeURIComponent(token)}`)).statusCode).toBe(
      403,
    );
    expect((await anon.get(`/api/print/documents/${id}?token=bogus.token.value`)).statusCode).toBe(403);
  });
});
