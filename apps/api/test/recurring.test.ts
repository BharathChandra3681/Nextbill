import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { nextOccurrence, previousMonth } from '../src/services/recurring';
import { makeApp, resetDb, setupCompany, TestClient } from './helpers';

let app: FastifyInstance;
let c: TestClient;
let banks: { usdBank: { id: string } };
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
      displayName: 'Globex',
      kind: 'foreign',
      countryCode: 'US',
      defaultCurrency: 'USD',
      paymentTermsDays: 30,
    })
  ).json().id;
});

const staffLine = (qty: string, timesheet?: Array<{ workDate: string; hours: string }>) => ({
  lineKind: 'staff_aug',
  title: 'Technical Lead',
  resourceName: 'Rahul S.',
  quantity: qty,
  unit: 'hour',
  rateMinor: 4500,
  sacCode: '998313',
  periodStart: '2026-11-01',
  periodEnd: '2026-11-30',
  timesheet,
});

async function issued(lines: unknown[]) {
  const d = (
    await c.post('/api/documents', {
      docType: 'invoice',
      clientId,
      issueDate: '2026-12-01',
      currency: 'USD',
      exchangeRate: '84',
      bankAccountId: banks.usdBank.id,
      lines,
    })
  ).json();
  return { id: d.document.id as string, res: await c.post(`/api/documents/${d.document.id}/issue`) };
}

describe('dates', () => {
  it('finds the next run date and the previous month', () => {
    expect(nextOccurrence('2026-12-05', 1, true)).toBe('2027-01-01');
    expect(nextOccurrence('2026-12-01', 1, true)).toBe('2027-01-01');
    expect(nextOccurrence('2027-01-31', 31, true)).toBe('2027-02-28');
    expect(nextOccurrence('2026-12-05', 10)).toBe('2026-12-10');
    expect(previousMonth('2027-01-01')).toEqual({ start: '2026-12-01', end: '2026-12-31' });
    expect(previousMonth('2027-03-01')).toEqual({ start: '2027-02-01', end: '2027-02-28' });
  });
});

describe('timesheet annexure rule', () => {
  it('blocks issue when the timesheet total does not equal the line quantity', async () => {
    const bad = await issued([
      staffLine('17', [
        { workDate: '2026-11-02', hours: '8' },
        { workDate: '2026-11-03', hours: '8' },
      ]),
    ]);
    expect(bad.res.statusCode).toBe(400);
    expect(bad.res.json().fields).toHaveProperty(['lines.0.timesheet']);
    const ok = await issued([
      staffLine('16', [
        { workDate: '2026-11-02', hours: '8' },
        { workDate: '2026-11-03', hours: '8' },
      ]),
    ]);
    expect(ok.res.statusCode).toBe(200);
  });
});

describe('recurring drafts', () => {
  it('creates a review-only draft with last month as the period and staff hours cleared', async () => {
    const { id } = await issued([
      staffLine('168'),
      {
        title: 'AWS (at actuals)',
        quantity: '1',
        rateMinor: 31040,
        unit: 'item',
        lineKind: 'reimbursement',
        isTaxable: false,
        gstRate: '0',
      },
    ]);
    const s = await c.post(`/api/documents/${id}/recurring`, { dayOfMonth: 1 });
    expect(s.statusCode).toBe(200);
    expect((await c.post(`/api/documents/${id}/recurring`, { dayOfMonth: 1 })).statusCode).toBe(409);

    const r = (await c.post('/api/recurring/run', { today: '2027-01-01' })).json();
    expect(r.created).toHaveLength(1);
    const draft = (await c.get(`/api/documents/${r.created[0]}`)).json();
    expect(draft.document).toMatchObject({
      status: 'draft',
      number: null,
      issueDate: '2027-01-01',
      dueDate: '2027-01-31',
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      currency: 'USD',
    });
    expect(draft.document.recurringScheduleId).toBe(s.json().id);
    expect(draft.lines[0]).toMatchObject({
      lineKind: 'staff_aug',
      quantity: '0.00',
      rateMinor: 4500,
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      resourceName: 'Rahul S.',
    });
    expect(draft.lines[1]).toMatchObject({ quantity: '1.00', rateMinor: 31040 });

    // Never twice for the same run, and the next run is a month later
    expect((await c.post('/api/recurring/run', { today: '2027-01-01' })).json().created).toHaveLength(0);
    const list = (await c.get('/api/recurring')).json();
    expect(list[0]).toMatchObject({ nextRunDate: '2027-02-01', templateNumber: 'INV/2026-27/0001' });
    expect((await c.get('/api/recurring/waiting')).json()).toEqual({ count: 1 });
    expect((await c.get('/api/documents?tab=drafts&recurring=true')).json().items).toHaveLength(1);
  });

  it('fixed-fee staff lines need a timeline and keep their fee in monthly drafts', async () => {
    const fixed = (timeline: boolean) => ({
      lineKind: 'staff_aug',
      title: 'Dedicated developer (monthly retainer)',
      resourceName: 'Priya K.',
      quantity: '1',
      unit: 'fixed',
      rateMinor: 600000,
      sacCode: '998314',
      ...(timeline ? { periodStart: '2026-11-01', periodEnd: '2026-11-30' } : {}),
    });
    const bad = await issued([fixed(false)]);
    expect(bad.res.statusCode).toBe(400);
    expect(bad.res.json().fields).toHaveProperty(['lines.0.period']);

    const { id, res } = await issued([fixed(true)]);
    expect(res.statusCode).toBe(200);
    expect(res.json().document.totalMinor).toBe(600000);
    await c.post(`/api/documents/${id}/recurring`, { dayOfMonth: 1 });
    const r = (await c.post('/api/recurring/run', { today: '2027-01-01' })).json();
    const draft = (await c.get(`/api/documents/${r.created[0]}`)).json();
    expect(draft.lines[0]).toMatchObject({
      lineKind: 'staff_aug',
      unit: 'fixed',
      quantity: '1.00',
      rateMinor: 600000,
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
    });
    expect(draft.document.totalMinor).toBe(600000);
  });

  it('pauses and stops schedules', async () => {
    const { id } = await issued([staffLine('10')]);
    const s = (await c.post(`/api/documents/${id}/recurring`, { dayOfMonth: 5 })).json();
    await c.put(`/api/recurring/${s.id}`, { isActive: false, dayOfMonth: 5 });
    expect((await c.post('/api/recurring/run', { today: '2027-06-05' })).json().created).toHaveLength(0);
    expect((await c.del(`/api/recurring/${s.id}`)).statusCode).toBe(200);
  });
});
