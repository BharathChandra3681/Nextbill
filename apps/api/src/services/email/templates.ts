import { DOC_LABELS, formatMoney, KNOWN_CURRENCIES, type EmailTemplateKey } from '@billing/shared';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { emailTemplates } from '../../db/schema';
import { HttpError } from '../../lib/errors';
import type { DocumentView } from '../documents';
import type { BankSnapshot } from '../documents';

/** Replaces {{placeholders}}; unknown ones stay visible so mistakes are obvious. */
export function renderTemplate(text: string, vars: Record<string, string>): string {
  return text.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (whole, key: string) => (key in vars ? vars[key]! : whole));
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function longDate(iso: string | null | undefined): string {
  if (!iso) return '';
  return `${iso.slice(8, 10)} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
}

function period(start: string | null, end: string | null): string {
  if (!start || !end) return '';
  return `${longDate(start)} – ${longDate(end)}`;
}

export function bankDetailsText(b: BankSnapshot | null): string {
  if (!b) return '';
  return [
    `Account name: ${b.accountName}`,
    `Bank: ${[b.bankName, b.branch].filter(Boolean).join(', ')}`,
    `Account no.: ${b.accountNumber}`,
    b.ifsc && `IFSC: ${b.ifsc}`,
    b.swift && `SWIFT/BIC: ${b.swift}`,
    b.iban && `IBAN: ${b.iban}`,
    b.upiId && `UPI: ${b.upiId}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function documentVars(v: DocumentView, outstandingMinor: number | null): Record<string, string> {
  const d = v.document;
  const cur = { code: v.currency.code, symbol: v.currency.symbol, minorDigits: v.currency.minorDigits };
  const company = v.company?.tradeName || v.company?.legalName || '';
  return {
    client_name: v.client?.legalName || v.client?.displayName || '',
    contact_name: v.client?.contactName || v.client?.displayName || '',
    doc_type: DOC_LABELS[d.docType].toLowerCase(),
    doc_number: d.number ?? '',
    issue_date: longDate(d.issueDate),
    due_date: longDate(d.dueDate),
    // ", due on 05 Jan 2027", or nothing when the bill has no due date.
    due_on: d.dueDate ? `, due on ${longDate(d.dueDate)}` : '',
    total: formatMoney(d.totalMinor, cur),
    outstanding: formatMoney(outstandingMinor ?? d.totalMinor, cur),
    currency: d.currency,
    project_name: v.project?.name ?? '',
    period: period(d.periodStart, d.periodEnd),
    company_name: company,
    bank_details: bankDetailsText(v.bank),
  };
}

export async function getTemplate(key: EmailTemplateKey) {
  const [t] = await db.select().from(emailTemplates).where(eq(emailTemplates.key, key));
  if (!t) throw new HttpError(500, `Email template "${key}" is missing`);
  return t;
}

export function moneyIn(code: string, minor: number) {
  return formatMoney(minor, KNOWN_CURRENCIES[code] ?? { code, symbol: code + ' ', minorDigits: 2 });
}
