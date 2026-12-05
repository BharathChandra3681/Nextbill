import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, resetDb, setupCompany, TestClient } from './helpers';

let app: FastifyInstance;
let c: TestClient;
let banks: { inrBank: { id: string }; usdBank: { id: string } };
beforeAll(async () => {
  app = await makeApp();
});
afterAll(async () => app.close());
beforeEach(async () => {
  await resetDb();
  c = new TestClient(app);
  banks = await setupCompany(c);
});

const line = (title: string, quantity: string, rateMinor: number, extra: Record<string, unknown> = {}) => ({
  title,
  quantity,
  rateMinor,
  unit: 'hour',
  sacCode: '998313',
  gstRate: '18.00',
  ...extra,
});

async function client(kind: 'ka' | 'mh' | 'us') {
  const body =
    kind === 'us'
      ? { displayName: 'Globex', kind: 'foreign', countryCode: 'US', defaultCurrency: 'USD' }
      : {
          displayName: kind === 'ka' ? 'Blr Co' : 'Acme Pune',
          kind: 'domestic',
          stateCode: kind === 'ka' ? '29' : '27',
          countryCode: 'IN',
          defaultCurrency: 'INR',
        };
  return (await c.post('/api/clients', body)).json().id as string;
}

describe('draft documents', () => {
  it('creates a draft with server-computed CGST/SGST for a same-state client', async () => {
    const clientId = await client('ka');
    const r = await c.post('/api/documents', {
      docType: 'invoice',
      clientId,
      issueDate: '2026-12-05',
      currency: 'INR',
      bankAccountId: banks.inrBank.id,
      lines: [line('Consulting', '1', 10000000), { title: '', quantity: '', rateMinor: 0 }],
    });
    expect(r.statusCode).toBe(200);
    const v = r.json();
    expect(v.document).toMatchObject({
      status: 'draft',
      number: null,
      taxMode: 'intra',
      placeOfSupply: '29',
      cgstMinor: 900000,
      sgstMinor: 900000,
      totalMinor: 11800000,
      amountInWords: 'Rupees One Lakh Eighteen Thousand Only',
    });
    expect(v.lines).toHaveLength(1); // blank "next line" dropped
    expect(v.company.legalName).toBe('Ziensys Technologies Pvt Ltd');
  });

  it('uses IGST for another state and keeps cents for USD exports with the INR equivalent', async () => {
    const mh = await client('mh');
    const inter = (
      await c.post('/api/documents', {
        docType: 'invoice',
        clientId: mh,
        currency: 'INR',
        lines: [line('Work', '1', 10000000)],
      })
    ).json();
    expect(inter.document).toMatchObject({ taxMode: 'inter', igstMinor: 1800000 });

    const us = await client('us');
    const exp = (
      await c.post('/api/documents', {
        docType: 'invoice',
        clientId: us,
        currency: 'USD',
        exchangeRate: '84',
        lines: [line('Technical Lead', '168', 4500, { lineKind: 'staff_aug', resourceName: 'Rahul S.' })],
      })
    ).json();
    expect(exp.document).toMatchObject({
      taxMode: 'export_none',
      placeOfSupply: '96',
      totalMinor: 756000,
      totalInrMinor: 63504000,
      billingType: 'staff_aug',
    });
    expect(exp.document.amountInWords).toBe('US Dollars Seven Thousand Five Hundred Sixty Only');
    const cur = (await c.get('/api/currencies')).json().find((x: { code: string }) => x.code === 'USD');
    expect(Number(cur.lastExchangeRate)).toBe(84);
  });

  it('updates a draft (replacing lines) and deletes it', async () => {
    const id = (
      await c.post('/api/documents', { docType: 'quotation', currency: 'INR', lines: [line('A', '1', 100)] })
    ).json().document.id;
    const u = await c.put(`/api/documents/${id}`, {
      docType: 'quotation',
      currency: 'INR',
      discountMinor: 50,
      lines: [line('B', '2', 100), line('C', '1', 100)],
    });
    expect(u.json().lines.map((l: { title: string }) => l.title)).toEqual(['B', 'C']);
    expect(u.json().document.discountMinor).toBe(50);
    expect((await c.del(`/api/documents/${id}`)).statusCode).toBe(200);
    expect((await c.get(`/api/documents/${id}`)).statusCode).toBe(404);
  });

  it('stores timesheet entries with the line', async () => {
    const r = await c.post('/api/documents', {
      docType: 'invoice',
      currency: 'INR',
      lines: [
        line('Dev', '16', 100000, {
          timesheet: [
            { workDate: '2026-11-02', hours: '8' },
            { workDate: '2026-11-03', hours: '8', note: 'API' },
          ],
        }),
      ],
    });
    expect(r.json().lines[0].timesheet).toHaveLength(2);
  });

  it('validates input with field-level messages', async () => {
    const r = await c.post('/api/documents', {
      docType: 'invoice',
      currency: 'INR',
      lines: [line('X', 'abc', 100)],
    });
    expect(r.statusCode).toBe(400);
    expect(Object.keys(r.json().fields)[0]).toMatch(/^lines\.0\.quantity/);
  });

  it('returns everything the editor needs in one call', async () => {
    const ctx = (await c.get('/api/editor/context')).json();
    expect(ctx.services).toHaveLength(8);
    expect(ctx.banks).toHaveLength(2);
    expect(ctx.currencies.map((x: { code: string }) => x.code)).toEqual(
      expect.arrayContaining(['EUR', 'INR', 'USD', 'GBP', 'CHF']),
    );
    expect(ctx.company.defaultPaymentTermsDays).toBe(15);
  });
});
