import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { fyQuarter, gstDate, inrShare } from '../src/services/reports';
import { makeApp, resetDb, setupCompany, TestClient } from './helpers';

let app: FastifyInstance;
let c: TestClient;
let ids: Record<string, string>;
const R = 'from=2026-12-01&to=2026-12-31';

beforeAll(async () => {
  app = await makeApp();
});
afterAll(async () => app.close());

async function client(body: Record<string, unknown>) {
  return (
    await c.post('/api/clients', { countryCode: 'IN', defaultCurrency: 'INR', kind: 'domestic', ...body })
  ).json().id as string;
}

beforeEach(async () => {
  await resetDb();
  c = new TestClient(app);
  const banks = await setupCompany(c);
  const ka = await client({ displayName: 'Blr Co', stateCode: '29', gstin: '29AAACZ1234A1Z' + '5' });
  void ka;
  const kaB2b = await client({ displayName: 'Blr B2B', stateCode: '29' });
  const mh = await client({ displayName: 'Acme Pune', stateCode: '27', gstin: '27AAPFU0939F1ZV' });
  const us = await client({
    displayName: 'Globex',
    kind: 'foreign',
    countryCode: 'US',
    defaultCurrency: 'USD',
  });
  const mk = async (clientId: string, amount: number, extra: Record<string, unknown> = {}) => {
    const d = (
      await c.post('/api/documents', {
        docType: 'invoice',
        clientId,
        issueDate: '2026-12-05',
        dueDate: '2026-12-10',
        currency: 'INR',
        bankAccountId: banks.inrBank.id,
        lines: [
          {
            title: 'Work',
            quantity: '1',
            rateMinor: amount,
            unit: 'fixed',
            sacCode: '998313',
            gstRate: '18.00',
          },
        ],
        ...extra,
      })
    ).json();
    const r = await c.post(`/api/documents/${d.document.id}/issue`);
    if (r.statusCode !== 200) throw new Error(r.body);
    return d.document.id as string;
  };
  ids = {
    b2c: await mk(kaB2b, 10000000), // KA unregistered: 1,18,000
    b2b: await mk(mh, 10000000), // MH registered: IGST 18,000
    exp: await mk(us, 756000, { currency: 'USD', exchangeRate: '84', bankAccountId: banks.usdBank.id }),
  };
  // Credit note of ₹10,000 + GST against the MH invoice
  const cn = (await c.post(`/api/documents/${ids.b2b}/credit-note`)).json().id;
  await c.put(`/api/documents/${cn}`, {
    docType: 'credit_note',
    clientId: mh,
    issueDate: '2026-12-06',
    currency: 'INR',
    bankAccountId: banks.inrBank.id,
    relatedDocumentId: ids.b2b,
    lines: [{ title: 'Discount', quantity: '1', rateMinor: 1000000, sacCode: '998313', gstRate: '18.00' }],
  });
  await c.post(`/api/documents/${cn}/issue`);
  ids.cn = cn;
  // Payments: MH pays ₹50,000 + TDS ₹5,000; US pays in full
  await c.post('/api/payments', {
    clientId: mh,
    receivedDate: '2026-12-15',
    currency: 'INR',
    amountMinor: 5000000,
    mode: 'bank_transfer',
    allocations: [{ documentId: ids.b2b, amountMinor: 5000000, tdsMinor: 500000 }],
  });
  await c.post('/api/payments', {
    clientId: us,
    receivedDate: '2026-12-20',
    currency: 'USD',
    amountMinor: 756000,
    bankChargesMinor: 2000,
    inrCreditedMinor: 63500000,
    mode: 'wire',
    fircRef: 'FIRC-1',
    allocations: [{ documentId: ids.exp, amountMinor: 756000 }],
  });
});

describe('helpers', () => {
  it('scales parts of a document by its stored INR total and labels quarters', () => {
    expect(inrShare(378000, 756000, 63504000, 'USD')).toBe(31752000);
    expect(inrShare(500, 1000, 999, 'INR')).toBe(500);
    expect(fyQuarter('2026-12-05')).toBe('Q3 FY2026-27');
    expect(fyQuarter('2027-02-01')).toBe('Q4 FY2026-27');
    expect(gstDate('2026-12-05')).toBe('05-Dec-2026');
  });
});

describe('reports', () => {
  it('sales register uses total_inr_minor and makes credit notes negative', async () => {
    const r = (await c.get(`/api/reports/sales-register?${R}`)).json();
    expect(r.rows).toHaveLength(4);
    const exp = r.rows.find((x: { currency: string }) => x.currency === 'USD');
    expect(exp).toMatchObject({
      total: 756000,
      totalInr: 63504000,
      gstin: '',
      placeOfSupply: 'Outside India (96)',
    });
    const cn = r.rows.find((x: { type: string }) => x.type === 'Credit note');
    expect(cn.totalInr).toBe(-1180000);
    expect(r.totals.totalInr).toBe(11800000 + 11800000 + 63504000 - 1180000);
  });

  it('GST summary splits B2B / B2C / Export and nets credit notes', async () => {
    const r = (await c.get(`/api/reports/gst-summary?${R}`)).json();
    const by = (cat: string) => r.rows.find((x: { category: string }) => x.category === cat);
    expect(by('B2B')).toMatchObject({ taxMode: 'inter', taxable: 9000000, igst: 1620000 });
    expect(by('B2C')).toMatchObject({ taxMode: 'intra', taxable: 10000000, cgst: 900000, sgst: 900000 });
    expect(by('Export')).toMatchObject({ taxMode: 'export_none', taxable: 63504000, igst: 0 });
  });

  it('GSTR-1 workbook has the expected sheets and rows', async () => {
    const r = (await c.get(`/api/reports/gstr1?${R}`)).json();
    const sheet = (n: string) => r.sheets.find((s: { name: string }) => s.name === n);
    expect(sheet('b2b').rows[0]).toEqual([
      '27AAPFU0939F1ZV',
      'Acme Pune',
      'INV/2026-27/0002',
      '05-Dec-2026',
      118000,
      '27-Maharashtra',
      'N',
      '',
      'Regular B2B',
      '',
      18,
      100000,
      0,
    ]);
    expect(sheet('b2cs').rows[0]).toEqual(['OE', '29-Karnataka', '', 18, 100000, 0, '']);
    expect(sheet('exp').rows[0].slice(0, 4)).toEqual(['WOPAY', 'INV/2026-27/0003', '05-Dec-2026', 635040]);
    expect(sheet('cdnr').rows[0].slice(2, 5)).toEqual(['CN/2026-27/0001', '06-Dec-2026', 'C']);
    expect(sheet('docs').rows[0]).toEqual([
      'Invoices for outward supply',
      'INV/2026-27/0001',
      'INV/2026-27/0003',
      3,
      0,
    ]);
    const xlsx = await c.get(`/api/reports/gstr1?${R}&format=xlsx`);
    expect(xlsx.headers['content-type']).toContain('spreadsheetml');
    expect(xlsx.rawPayload.subarray(0, 2).toString()).toBe('PK');
  });

  it('ageing buckets outstanding by days past due, per client and currency', async () => {
    const r = (await c.get('/api/reports/ageing?from=2026-12-01&to=2027-01-20')).json();
    const mh = r.rows.find((x: { client: string }) => x.client === 'Acme Pune');
    // 1,18,000 − 11,800 credit note − 50,000 − 5,000 TDS = 51,200, 41 days late
    expect(mh).toMatchObject({ currency: 'INR', d31_60: 5120000, total: 5120000 });
    expect(r.rows.find((x: { currency: string }) => x.currency === 'USD')).toBeUndefined();
  });

  it('client statement: opening, entries, closing per currency', async () => {
    const clientId = (await c.get('/api/clients?q=Acme')).json().items[0].id;
    const s = (await c.get(`/api/clients/${clientId}/statement?from=2026-12-06&to=2026-12-31`)).json();
    const inr = s.currencies[0];
    expect(inr.opening).toBe(11800000);
    expect(inr.entries.map((e: { kind: string }) => e.kind)).toEqual(['Credit note', 'Payment', 'TDS']);
    expect(inr.closing).toBe(5120000);
    const csv = await c.get(`/api/clients/${clientId}/statement?from=2026-12-06&to=2026-12-31&format=csv`);
    expect(csv.body).toContain('Opening balance');
  });

  it('payments received, TDS receivable and foreign receivables', async () => {
    const p = (await c.get(`/api/reports/payments?${R}`)).json();
    expect(p.rows.map((x: { inrCredited: number }) => x.inrCredited)).toEqual([5000000, 63500000]);
    expect(p.rows[1].fx).toBe(164435);
    const t = (await c.get(`/api/reports/tds?${R}`)).json();
    expect(t.rows[0]).toMatchObject({ client: 'Acme Pune', tds: 500000, quarter: 'Q3 FY2026-27' });
    const f = (await c.get(`/api/reports/foreign?${R}`)).json();
    expect(f.rows[0]).toMatchObject({
      number: 'INV/2026-27/0003',
      received: 756000,
      pending: 0,
      firc: 'FIRC-1',
    });
  });

  it('revenue analysis by month, client and service (pre-GST, INR, net of credit notes)', async () => {
    const m = (await c.get(`/api/reports/revenue?${R}&by=month`)).json();
    expect(m.rows).toEqual([{ group: 'Dec 2026', billed: 10000000 + 10000000 + 63504000 - 1000000 }]);
    const byClient = (await c.get(`/api/reports/revenue?${R}&by=client`)).json();
    expect(byClient.rows[0]).toEqual({ group: 'Globex', billed: 63504000 });
    expect(byClient.chart.data).toHaveLength(3);
    const csv = await c.get(`/api/reports/revenue?${R}&by=service&format=csv`);
    expect(csv.body).toContain('Billed before GST (INR)');
  });

  it('dashboard cards', async () => {
    const res = await c.get('/api/dashboard');
    if (res.statusCode !== 200) console.log('DASH', res.body);
    const d = res.json();
    expect(d.outstandingByCurrency).toEqual([{ currency: 'INR', amount: 11800000 + 5120000 }]);
    expect(d.recent.length).toBe(4);
  });
});
