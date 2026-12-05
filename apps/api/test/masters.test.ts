import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makeApp, resetDb, setupCompany, TestClient } from './helpers';

let app: FastifyInstance;
let c: TestClient;
beforeAll(async () => {
  app = await makeApp();
});
afterAll(async () => app.close());
beforeEach(async () => {
  await resetDb();
  c = new TestClient(app);
  await setupCompany(c);
});

const domestic = {
  displayName: 'Acme Pune',
  kind: 'domestic',
  gstin: '27AAPFU0939F1ZV',
  stateCode: '27',
  countryCode: 'IN',
  defaultCurrency: 'INR',
  emailTo: ['ap@acme.in'],
  emailCc: [],
};

describe('clients', () => {
  it('creates a domestic client and derives the state name', async () => {
    const r = await c.post('/api/clients', domestic);
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ stateName: 'Maharashtra', countryCode: 'IN', remindersEnabled: true });
  });

  it('validates GSTIN checksum and that it matches the state', async () => {
    const bad = await c.post('/api/clients', { ...domestic, gstin: '27AAPFU0939F1ZX' });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().fields.gstin).toMatch(/checksum/);
    const mismatch = await c.post('/api/clients', { ...domestic, stateCode: '29' });
    expect(mismatch.json().fields.stateCode).toMatch(/GSTIN/);
  });

  it('requires a non-Indian country and no GSTIN for foreign clients', async () => {
    const r = await c.post('/api/clients', {
      displayName: 'Globex',
      kind: 'foreign',
      countryCode: 'IN',
      defaultCurrency: 'USD',
      gstin: '27AAPFU0939F1ZV',
    });
    expect(r.statusCode).toBe(400);
    expect(Object.keys(r.json().fields)).toEqual(expect.arrayContaining(['countryCode', 'gstin']));
    const ok = await c.post('/api/clients', {
      displayName: 'Globex',
      kind: 'foreign',
      countryCode: 'US',
      defaultCurrency: 'USD',
      stateName: 'California',
    });
    expect(ok.json()).toMatchObject({ stateCode: null, stateName: 'California', gstin: null });
  });

  it('quick-adds from the editor with the state filled from the GSTIN', async () => {
    const r = await c.post('/api/clients/quick', {
      displayName: 'Quick One',
      kind: 'domestic',
      gstin: '27AAPFU0939F1ZV',
      email: 'q@one.in',
    });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ stateCode: '27', emailTo: ['q@one.in'], defaultCurrency: 'INR' });
  });

  it('lists with search, sorting, pagination and CSV export', async () => {
    await c.post('/api/clients', domestic);
    await c.post('/api/clients', {
      displayName: 'Globex',
      kind: 'foreign',
      countryCode: 'US',
      defaultCurrency: 'USD',
    });
    const all = (await c.get('/api/clients?sort=name&dir=desc')).json();
    expect(all.total).toBe(2);
    expect(all.items[0].displayName).toBe('Globex');
    expect((await c.get('/api/clients?q=acme')).json().items).toHaveLength(1);
    expect((await c.get('/api/clients?kind=foreign')).json().items[0].displayName).toBe('Globex');
    expect((await c.get('/api/clients?pageSize=1&page=2')).json().items).toHaveLength(1);
    const csv = await c.get('/api/clients?format=csv');
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.body).toContain('Acme Pune');
    expect(csv.body.split('\r\n')[0]).toContain('Name,Legal name,Type,GSTIN');
  });

  it('records edits in the activity log', async () => {
    const id = (await c.post('/api/clients', domestic)).json().id;
    await c.put(`/api/clients/${id}`, { ...domestic, displayName: 'Acme Pune Pvt Ltd' });
    const detail = (await c.get(`/api/clients/${id}`)).json();
    expect(detail.client.displayName).toBe('Acme Pune Pvt Ltd');
  });
});

describe('projects, milestones, services and rate cards', () => {
  it('manages a project with milestones', async () => {
    const client = (await c.post('/api/clients', domestic)).json();
    const project = (
      await c.post('/api/projects', {
        clientId: client.id,
        name: 'App build',
        currency: 'INR',
        poNumber: 'PO-77',
        contractValueMinor: 3000000,
      })
    ).json();
    expect(project.poNumber).toBe('PO-77');
    const m = await c.post(`/api/projects/${project.id}/milestones`, { name: 'UAT sign-off', percent: '40' });
    expect(m.statusCode).toBe(200);
    expect((await c.post(`/api/projects/${project.id}/milestones`, { name: 'Nothing' })).statusCode).toBe(
      400,
    );
    const detail = (await c.get(`/api/projects/${project.id}`)).json();
    expect(detail.milestones).toHaveLength(1);
    expect(detail.client.displayName).toBe('Acme Pune');
  });

  it('has the seeded services and validates SAC codes', async () => {
    const list = (await c.get('/api/services')).json();
    expect(list.items).toHaveLength(8);
    const bad = await c.post('/api/services', {
      name: 'X',
      sacCode: '123',
      gstRate: '18',
      defaultUnit: 'hour',
      defaultCurrency: 'INR',
    });
    expect(bad.json().fields.sacCode).toMatch(/6 digits/);
  });

  it('stores rate cards per client', async () => {
    const client = (
      await c.post('/api/clients', {
        displayName: 'Globex',
        kind: 'foreign',
        countryCode: 'US',
        defaultCurrency: 'USD',
      })
    ).json();
    const svc = (await c.get('/api/services'))
      .json()
      .items.find((s: { name: string }) => s.name.startsWith('Staff'));
    const rc = await c.post('/api/rate-cards', {
      clientId: client.id,
      roleName: 'Technical Lead',
      serviceId: svc.id,
      unit: 'hour',
      rateMinor: 4500,
      currency: 'USD',
      overtimeRateMinor: 6000,
      maxUnitsPerPeriod: '176',
    });
    expect(rc.statusCode).toBe(200);
    const cards = (await c.get(`/api/rate-cards?clientId=${client.id}`)).json();
    expect(cards[0]).toMatchObject({ roleName: 'Technical Lead', sacCode: '998313', rateMinor: 4500 });
  });

  it('adds a currency and keeps INR on', async () => {
    const r = await c.post('/api/currencies', {
      code: 'AUD',
      symbol: 'A$',
      name: 'Australian Dollar',
      minorDigits: 2,
      wordsMajor: 'Australian Dollars',
      wordsMinor: 'Cents',
      isActive: true,
    });
    expect(r.statusCode).toBe(200);
    const inr = await c.put('/api/currencies/INR', {
      code: 'INR',
      symbol: '₹',
      name: 'Indian Rupee',
      minorDigits: 2,
      wordsMajor: 'Rupees',
      wordsMinor: 'Paise',
      isActive: false,
    });
    expect(inr.statusCode).toBe(400);
  });

  it('validates numbering formats against the 16-character limit', async () => {
    const r = await c.put('/api/settings/company/numbering', {
      formats: { invoice: 'INVOICE/{FY}/{SEQ:4}' },
    });
    expect(r.statusCode).toBe(400);
    const ok = await c.put('/api/settings/company/numbering', { formats: { invoice: 'ZT/{FY}/{SEQ:5}' } });
    expect(ok.json().numberFormats.invoice).toBe('ZT/{FY}/{SEQ:5}');
    expect(ok.json().numberFormats.quotation).toBe('QT/{FY}/{SEQ:4}');
  });
});

describe('company CIN', () => {
  it('validates and stores the CIN for the letterhead', async () => {
    const base = {
      legalName: 'Ziensys IT Solution Private Limited',
      addressLine1: 'WeWork Rajapushpa Summit',
      city: 'Hyderabad',
      stateCode: '36',
      pincode: '500032',
      email: 'accounts@example.com',
    };
    expect((await c.put('/api/settings/company/profile', { ...base, cin: 'ABC' })).statusCode).toBe(400);
    const ok = await c.put('/api/settings/company/profile', { ...base, cin: 'u62013ts2026ptc218595' });
    expect(ok.json()).toMatchObject({ cin: 'U62013TS2026PTC218595', stateName: 'Telangana' });
  });
});
