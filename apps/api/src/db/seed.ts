import { sql } from 'drizzle-orm';
import type { Db } from './client';
import {
  companySettings,
  currencies,
  emailSettings,
  emailTemplates,
  reminderSettings,
  services,
} from './schema';
import { COMPANY_PROFILE, installCompanyLogo } from '../company-profile';
import { env } from '../env';

export const SEED_CURRENCIES = [
  {
    code: 'INR',
    symbol: '₹',
    name: 'Indian Rupee',
    minorDigits: 2,
    wordsMajor: 'Rupees',
    wordsMinor: 'Paise',
  },
  {
    code: 'USD',
    symbol: '$',
    name: 'US Dollar',
    minorDigits: 2,
    wordsMajor: 'US Dollars',
    wordsMinor: 'Cents',
  },
  { code: 'EUR', symbol: '€', name: 'Euro', minorDigits: 2, wordsMajor: 'Euros', wordsMinor: 'Cents' },
  {
    code: 'GBP',
    symbol: '£',
    name: 'Pound Sterling',
    minorDigits: 2,
    wordsMajor: 'Pounds Sterling',
    wordsMinor: 'Pence',
  },
  {
    code: 'CHF',
    symbol: 'CHF ',
    name: 'Swiss Franc',
    minorDigits: 2,
    wordsMajor: 'Swiss Francs',
    wordsMinor: 'Rappen',
  },
  {
    code: 'SEK',
    symbol: 'SEK ',
    name: 'Swedish Krona',
    minorDigits: 2,
    wordsMajor: 'Swedish Kronor',
    wordsMinor: 'Öre',
  },
  {
    code: 'NOK',
    symbol: 'NOK ',
    name: 'Norwegian Krone',
    minorDigits: 2,
    wordsMajor: 'Norwegian Kroner',
    wordsMinor: 'Øre',
  },
  {
    code: 'DKK',
    symbol: 'DKK ',
    name: 'Danish Krone',
    minorDigits: 2,
    wordsMajor: 'Danish Kroner',
    wordsMinor: 'Øre',
  },
  {
    code: 'PLN',
    symbol: 'PLN ',
    name: 'Polish Złoty',
    minorDigits: 2,
    wordsMajor: 'Polish Zloty',
    wordsMinor: 'Groszy',
  },
  {
    code: 'CZK',
    symbol: 'CZK ',
    name: 'Czech Koruna',
    minorDigits: 2,
    wordsMajor: 'Czech Koruna',
    wordsMinor: 'Haléřů',
  },
];

export const SEED_SERVICES = [
  {
    name: 'Custom software / web / mobile development',
    sacCode: '998314',
    gstRate: '18.00',
    defaultUnit: 'fixed',
    category: 'Development',
    lineKind: 'service',
  },
  {
    name: 'IT consulting & technical advisory',
    sacCode: '998313',
    gstRate: '18.00',
    defaultUnit: 'hour',
    category: 'Consulting',
    lineKind: 'service',
  },
  {
    name: 'Hosting, cloud & server setup',
    sacCode: '998315',
    gstRate: '18.00',
    defaultUnit: 'month',
    category: 'Hosting',
    lineKind: 'service',
  },
  {
    name: 'IT infrastructure / DevOps management',
    sacCode: '998316',
    gstRate: '18.00',
    defaultUnit: 'month',
    category: 'DevOps',
    lineKind: 'service',
  },
  {
    name: 'Annual maintenance & support (AMC)',
    sacCode: '998313',
    gstRate: '18.00',
    defaultUnit: 'month',
    category: 'Support',
    lineKind: 'service',
  },
  {
    name: 'Staff augmentation — dedicated resource',
    sacCode: '998313',
    gstRate: '18.00',
    defaultUnit: 'hour',
    category: 'Staff augmentation',
    lineKind: 'staff_aug',
  },
  {
    name: 'Software licence resale',
    sacCode: '997331',
    gstRate: '18.00',
    defaultUnit: 'item',
    category: 'Licences',
    lineKind: 'service',
  },
  {
    name: 'Reimbursement of expenses',
    sacCode: null,
    gstRate: '0.00',
    defaultUnit: 'item',
    category: 'Reimbursement',
    lineKind: 'reimbursement',
  },
] as const;

const SIGN_OFF = 'Regards,\n{{company_name}}';

export const SEED_TEMPLATES: Array<{
  key: (typeof emailTemplates.$inferInsert)['key'];
  subject: string;
  body: string;
}> = [
  {
    key: 'invoice',
    subject: 'Invoice {{doc_number}} from {{company_name}}',
    body: `Dear {{contact_name}},\n\nPlease find attached invoice {{doc_number}} dated {{issue_date}} for {{total}}, due on {{due_date}}.\n\nThank you for your business.\n\n${SIGN_OFF}`,
  },
  {
    key: 'quotation',
    subject: 'Quotation {{doc_number}} from {{company_name}}',
    body: `Dear {{contact_name}},\n\nPlease find attached our quotation {{doc_number}} dated {{issue_date}} for {{total}}.\n\nWe look forward to working with you.\n\n${SIGN_OFF}`,
  },
  {
    key: 'proforma',
    subject: 'Proforma invoice {{doc_number}} from {{company_name}}',
    body: `Dear {{contact_name}},\n\nPlease find attached proforma invoice {{doc_number}} dated {{issue_date}} for {{total}}.\n\n${SIGN_OFF}`,
  },
  {
    key: 'credit_note',
    subject: 'Credit note {{doc_number}} from {{company_name}}',
    body: `Dear {{contact_name}},\n\nPlease find attached credit note {{doc_number}} dated {{issue_date}} for {{total}}.\n\n${SIGN_OFF}`,
  },
  {
    key: 'receipt',
    subject: 'Payment receipt {{doc_number}} from {{company_name}}',
    body: `Dear {{contact_name}},\n\nThank you for your payment of {{total}} received on {{issue_date}}. Our receipt {{doc_number}} is attached.\n\n${SIGN_OFF}`,
  },
  {
    key: 'reminder_before',
    subject: 'Reminder: invoice {{doc_number}} is due on {{due_date}}',
    body: `Dear {{contact_name}},\n\nThis is a friendly reminder that invoice {{doc_number}} for {{total}} is due on {{due_date}}. The outstanding amount is {{outstanding}}.\n\nIf you have already paid, please ignore this message.\n\n${SIGN_OFF}`,
  },
  {
    key: 'reminder_after',
    subject: 'Overdue: invoice {{doc_number}} was due on {{due_date}}',
    body: `Dear {{contact_name}},\n\nOur records show that invoice {{doc_number}} for {{total}}, due on {{due_date}}, is still open. The outstanding amount is {{outstanding}}.\n\nIf you have already paid, please share the payment reference so we can match it.\n\n${SIGN_OFF}`,
  },
];

/** Idempotent: safe to run on every start. */
export async function seed(db: Db) {
  await db.insert(currencies).values(SEED_CURRENCIES).onConflictDoNothing();
  // The company profile is built in: the setup wizard only creates the login.
  const [{ c }] = (await db.select({ c: sql<number>`count(*)::int` }).from(companySettings)) as [
    { c: number },
  ];
  if (c === 0) {
    const logoPath = await installCompanyLogo(env.STORAGE_DIR);
    await db
      .insert(companySettings)
      .values({ ...COMPANY_PROFILE, logoPath, setupCompletedAt: new Date() })
      .onConflictDoNothing();
  }
  const [{ n }] = (await db.select({ n: sql<number>`count(*)::int` }).from(services)) as [{ n: number }];
  if (n === 0) {
    await db.insert(services).values(SEED_SERVICES.map((s, i) => ({ ...s, sortOrder: (i + 1) * 10 })));
  }
  await db.insert(emailTemplates).values(SEED_TEMPLATES).onConflictDoNothing();
  const [{ r }] = (await db.select({ r: sql<number>`count(*)::int` }).from(reminderSettings)) as [
    { r: number },
  ];
  if (r === 0) await db.insert(reminderSettings).values({});
  const [{ e }] = (await db.select({ e: sql<number>`count(*)::int` }).from(emailSettings)) as [{ e: number }];
  if (e === 0) await db.insert(emailSettings).values({});
}
