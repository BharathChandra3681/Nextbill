import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from 'fastify';
import { sql } from 'drizzle-orm';
import { buildApp } from '../src/app';
import { db } from '../src/db/client';
import { seed } from '../src/db/seed';

export const TEST_EMAIL = 'owner@example.com';
export const TEST_PASSWORD = 'correct horse battery';

/** Empties every data table and re-seeds the reference data. */
export async function resetDb() {
  await db.execute(sql`
    TRUNCATE activity_log, email_log, payment_allocations, payments, recurring_schedules, timesheet_entries,
      document_lines, documents, number_sequences, rate_cards, milestones, projects, clients, sessions, users,
      bank_accounts, company_settings, email_settings, reminder_settings, email_templates, services, currencies CASCADE`);
  await seed(db);
}

export class TestClient {
  cookie = '';
  constructor(public app: FastifyInstance) {}

  async req(
    method: InjectOptions['method'],
    url: string,
    payload?: unknown,
    headers: Record<string, string> = {},
  ) {
    const res: LightMyRequestResponse = await this.app.inject({
      method,
      url,
      payload: payload as InjectOptions['payload'],
      headers: {
        'x-requested-with': 'billing-app',
        ...(this.cookie ? { cookie: this.cookie } : {}),
        ...headers,
      },
    });
    const setCookie = res.headers['set-cookie'];
    const first = Array.isArray(setCookie) ? setCookie[0] : setCookie;
    if (first?.startsWith('sid=')) this.cookie = first.split(';')[0]!;
    return res;
  }
  get = (url: string) => this.req('GET', url);
  post = (url: string, body?: unknown) => this.req('POST', url, body ?? {});
  put = (url: string, body?: unknown) => this.req('PUT', url, body ?? {});
  del = (url: string) => this.req('DELETE', url);
}

export async function makeApp() {
  const app = await buildApp({ logger: false });
  await app.ready();
  return app;
}

export const KA_COMPANY = {
  legalName: 'Ziensys Technologies Pvt Ltd',
  gstin: '29AAACZ1234A1Z5',
  pan: null,
  addressLine1: '12 MG Road',
  city: 'Bengaluru',
  stateCode: '29',
  pincode: '560001',
  email: 'accounts@example.com',
};

/** Creates the user, logs in, and fills the company profile + INR/USD bank accounts. */
export async function setupCompany(c: TestClient, overrides: Record<string, unknown> = {}) {
  await c.post('/api/setup/user', { email: TEST_EMAIL, password: TEST_PASSWORD, confirm: TEST_PASSWORD });
  const company = { ...KA_COMPANY, gstin: null, ...overrides };
  const r = await c.put('/api/settings/company/profile', company);
  if (r.statusCode !== 200) throw new Error(`company setup failed: ${r.body}`);
  const inr = await c.post('/api/bank-accounts', {
    label: 'HDFC current (INR)',
    accountName: 'Ziensys Technologies Pvt Ltd',
    bankName: 'HDFC Bank',
    accountNumber: '50200012345678',
    ifsc: 'HDFC0001234',
    currency: 'INR',
    upiId: 'ziensys@hdfcbank',
    isDefaultForCurrency: true,
    isActive: true,
  });
  const usd = await c.post('/api/bank-accounts', {
    label: 'HDFC EEFC (USD)',
    accountName: 'Ziensys Technologies Pvt Ltd',
    bankName: 'HDFC Bank',
    accountNumber: '50200087654321',
    swift: 'HDFCINBB',
    currency: 'USD',
    isDefaultForCurrency: true,
    isActive: true,
  });
  await c.post('/api/settings/complete-setup');
  return { inrBank: inr.json(), usdBank: usd.json() };
}
