import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { Decimal } from '@billing/shared';
import { makeApp, resetDb, setupCompany, TestClient } from './helpers';

let app: FastifyInstance;
let c: TestClient;
let banks: { inrBank: { id: string }; usdBank: { id: string } };
let inrClient: string;
let usClient: string;
beforeAll(async () => {
  app = await makeApp();
});
afterAll(async () => app.close());
beforeEach(async () => {
  await resetDb();
  c = new TestClient(app);
  banks = await setupCompany(c);
  inrClient = (
    await c.post('/api/clients', {
      displayName: 'Blr Co',
      kind: 'domestic',
      stateCode: '29',
      countryCode: 'IN',
      defaultCurrency: 'INR',
    })
  ).json().id;
  usClient = (
    await c.post('/api/clients', {
      displayName: 'Globex',
      kind: 'foreign',
      countryCode: 'US',
      defaultCurrency: 'USD',
    })
  ).json().id;
});

async function invoice(
  amountMinor: number,
  opts: { client?: string; currency?: string; rate?: string; date?: string } = {},
) {
  const currency = opts.currency ?? 'INR';
  const r = await c.post('/api/documents', {
    docType: 'invoice',
    clientId: opts.client ?? inrClient,
    issueDate: opts.date ?? '2026-12-05',
    dueDate: '2026-12-20',
    currency,
    exchangeRate: opts.rate ?? null,
    bankAccountId: currency === 'INR' ? banks.inrBank.id : banks.usdBank.id,
    lines: [
      {
        title: 'Work',
        quantity: '1',
        rateMinor: amountMinor,
        unit: 'fixed',
        sacCode: '998313',
        gstRate: '18.00',
      },
    ],
  });
  const id = r.json().document.id as string;
  const issued = await c.post(`/api/documents/${id}/issue`);
  if (issued.statusCode !== 200) throw new Error(issued.body);
  return { id, total: issued.json().document.totalMinor as number };
}
const status = async (id: string) => (await c.get(`/api/documents/${id}`)).json();

describe('payments', () => {
  it('₹1,18,000 invoice paid as ₹1,08,000 + TDS ₹10,000 → Paid, with a numbered receipt', async () => {
    const inv = await invoice(10000000);
    expect(inv.total).toBe(11800000);
    const r = await c.post('/api/payments', {
      clientId: inrClient,
      receivedDate: '2026-12-10',
      currency: 'INR',
      amountMinor: 10800000,
      mode: 'bank_transfer',
      allocations: [{ documentId: inv.id, amountMinor: 10800000, tdsMinor: 1000000 }],
    });
    expect(r.statusCode).toBe(200);
    expect(r.json().payment.receiptNumber).toBe('RC/2026-27/0001');
    const s = await status(inv.id);
    expect(s.document.paymentStatus).toBe('paid');
    expect(s.outstandingMinor).toBe(0);
  });

  it('settles three invoices with one payment, partially and fully', async () => {
    const a = await invoice(100000); // 1,180
    const b = await invoice(200000); // 2,360
    const d = await invoice(300000); // 3,540
    await c.post('/api/payments', {
      clientId: inrClient,
      receivedDate: '2026-12-10',
      currency: 'INR',
      amountMinor: 118000 + 236000 + 100000,
      mode: 'upi',
      allocations: [
        { documentId: a.id, amountMinor: 118000 },
        { documentId: b.id, amountMinor: 236000 },
        { documentId: d.id, amountMinor: 100000 },
      ],
    });
    expect((await status(a.id)).document.paymentStatus).toBe('paid');
    expect((await status(b.id)).document.paymentStatus).toBe('paid');
    const third = await status(d.id);
    expect(third.document.paymentStatus).toBe('partial');
    expect(third.outstandingMinor).toBe(354000 - 100000);
  });

  it('rejects allocations above the outstanding amount or the payment', async () => {
    const a = await invoice(100000);
    const over = await c.post('/api/payments', {
      clientId: inrClient,
      receivedDate: '2026-12-10',
      currency: 'INR',
      amountMinor: 200000,
      mode: 'upi',
      allocations: [{ documentId: a.id, amountMinor: 200000 }],
    });
    expect(over.statusCode).toBe(400);
    const more = await c.post('/api/payments', {
      clientId: inrClient,
      receivedDate: '2026-12-10',
      currency: 'INR',
      amountMinor: 100,
      mode: 'upi',
      allocations: [{ documentId: a.id, amountMinor: 200 }],
    });
    expect(more.statusCode).toBe(400);
  });

  it('$7,560 at 84.00 received as ₹6,35,000 after $20 charges → realised rate and FX gain per the formula', async () => {
    const inv = await invoice(756000, { client: usClient, currency: 'USD', rate: '84' });
    expect(inv.total).toBe(756000);
    const r = await c.post('/api/payments', {
      clientId: usClient,
      receivedDate: '2026-12-15',
      currency: 'USD',
      amountMinor: 756000,
      bankChargesMinor: 2000,
      inrCreditedMinor: 63500000,
      mode: 'wire',
      fircRef: 'FIRC-123',
      allocations: [{ documentId: inv.id, amountMinor: 756000 }],
    });
    expect(r.statusCode).toBe(200);
    const realised = new Decimal(63500000).div(756000 - 2000); // ₹ per $
    expect(r.json().realisedRate).toBe(realised.toDecimalPlaces(6).toString());
    const expectedFx = new Decimal(756000)
      .mul(realised.minus(84))
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
      .toNumber();
    expect(r.json().allocations[0].fxGainLossInrMinor).toBe(expectedFx);
    expect(expectedFx).toBe(164435); // ₹1,644.35 gain
    expect((await status(inv.id)).document.paymentStatus).toBe('paid');
    // Requires INR credited for foreign receipts
    const bad = await c.post('/api/payments', {
      clientId: usClient,
      receivedDate: '2026-12-15',
      currency: 'USD',
      amountMinor: 100,
      mode: 'wire',
      allocations: [],
    });
    expect(bad.json().fields).toHaveProperty('inrCreditedMinor');
  });

  it('records an advance first and applies it to a later invoice', async () => {
    const adv = await c.post('/api/payments', {
      clientId: inrClient,
      receivedDate: '2026-12-01',
      currency: 'INR',
      amountMinor: 5000000,
      mode: 'bank_transfer',
      isAdvance: true,
      allocations: [],
    });
    expect(adv.statusCode).toBe(200);
    expect(adv.json().payment.receiptNumber).toBe('RC/2026-27/0001');
    expect(adv.json().unappliedMinor).toBe(5000000);
    expect((await c.get(`/api/payments/advances?clientId=${inrClient}`)).json()).toHaveLength(1);
    const inv = await invoice(10000000);
    const applied = await c.post(`/api/payments/${adv.json().payment.id}/apply`, {
      documentId: inv.id,
      amountMinor: 5000000,
    });
    expect(applied.json().unappliedMinor).toBe(0);
    const s = await status(inv.id);
    expect(s.document.advanceAppliedMinor).toBe(5000000);
    expect(s.document.paymentStatus).toBe('partial');
    expect(s.outstandingMinor).toBe(11800000 - 5000000);
    expect(
      (await c.post(`/api/payments/${adv.json().payment.id}/apply`, { documentId: inv.id, amountMinor: 1 }))
        .statusCode,
    ).toBe(400);
  });

  it('blocks cancelling an invoice once a payment exists; deleting the payment restores unpaid', async () => {
    const inv = await invoice(100000);
    const p = (
      await c.post('/api/payments', {
        clientId: inrClient,
        receivedDate: '2026-12-10',
        currency: 'INR',
        amountMinor: 1000,
        mode: 'cash',
        allocations: [{ documentId: inv.id, amountMinor: 1000 }],
      })
    ).json();
    expect((await c.post(`/api/documents/${inv.id}/cancel`, { reason: 'Wrong client' })).statusCode).toBe(
      409,
    );
    expect((await c.del(`/api/payments/${p.payment.id}`)).statusCode).toBe(200);
    expect((await status(inv.id)).document.paymentStatus).toBe('unpaid');
  });

  it('edits a payment and re-derives statuses', async () => {
    const inv = await invoice(100000);
    const p = (
      await c.post('/api/payments', {
        clientId: inrClient,
        receivedDate: '2026-12-10',
        currency: 'INR',
        amountMinor: 118000,
        mode: 'cash',
        allocations: [{ documentId: inv.id, amountMinor: 118000 }],
      })
    ).json();
    expect((await status(inv.id)).document.paymentStatus).toBe('paid');
    await c.put(`/api/payments/${p.payment.id}`, {
      clientId: inrClient,
      receivedDate: '2026-12-10',
      currency: 'INR',
      amountMinor: 50000,
      mode: 'cash',
      allocations: [{ documentId: inv.id, amountMinor: 50000 }],
    });
    expect((await status(inv.id)).document.paymentStatus).toBe('partial');
  });

  it('writes off a small difference (within 1 % / ₹500) and logs it', async () => {
    const inv = await invoice(10000000);
    await c.post('/api/payments', {
      clientId: inrClient,
      receivedDate: '2026-12-10',
      currency: 'INR',
      amountMinor: 11790000,
      mode: 'cash',
      allocations: [{ documentId: inv.id, amountMinor: 11790000 }],
    });
    const r = await c.post(`/api/documents/${inv.id}/write-off`, { reason: 'Bank rounding' });
    expect(r.statusCode).toBe(200);
    expect(r.json().document.paymentStatus).toBe('paid');
    expect(r.json().document.writtenOffMinor).toBe(10000);
    const big = await invoice(10000000);
    expect((await c.post(`/api/documents/${big.id}/write-off`, {})).statusCode).toBe(409);
  });

  it('lists payments with filters and CSV', async () => {
    const inv = await invoice(100000);
    await c.post('/api/payments', {
      clientId: inrClient,
      receivedDate: '2026-12-10',
      currency: 'INR',
      amountMinor: 1000,
      mode: 'cash',
      reference: 'UTR-9',
      allocations: [{ documentId: inv.id, amountMinor: 1000 }],
    });
    expect((await c.get('/api/payments?q=UTR-9')).json().items).toHaveLength(1);
    expect((await c.get(`/api/documents/${inv.id}/payments`)).json()).toHaveLength(1);
    expect((await c.get('/api/payments?format=csv')).body).toContain('RC/2026-27/0001');
  });
});
