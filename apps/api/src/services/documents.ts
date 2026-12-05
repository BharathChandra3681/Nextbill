import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import {
  amountInWords,
  computeTotals,
  decideTaxMode,
  isBlankLine,
  placeOfSupplyFor,
  type BillingType,
  type DocumentDraft,
  type DocumentTotals,
  type TaxMode,
} from '@billing/shared';
import { db, type DbOrTx } from '../db/client';
import {
  bankAccounts,
  clients,
  currencies,
  documentLines,
  documents,
  projects,
  timesheetEntries,
  type ClientRow,
  type CompanyRow,
  type DocumentRow,
} from '../db/schema';
import { conflict, notFound } from '../lib/errors';
import { getCompany } from './settings';

export type CurrencyRow = typeof currencies.$inferSelect;

export async function getCurrency(code: string, dbx: DbOrTx = db): Promise<CurrencyRow> {
  const [c] = await dbx.select().from(currencies).where(eq(currencies.code, code));
  if (!c) throw notFound(`Unknown currency ${code}`);
  return c;
}

export function currencyInfo(c: CurrencyRow) {
  return {
    code: c.code,
    symbol: c.symbol,
    minorDigits: c.minorDigits,
    wordsMajor: c.wordsMajor,
    wordsMinor: c.wordsMinor,
  };
}

/** Billing type follows the line kinds; several kinds → "mixed". */
export function deriveBillingType(
  lines: Pick<DocumentDraft['lines'][number], 'lineKind' | 'unit'>[],
  fallback: BillingType = 'time_material',
): BillingType {
  const kinds = new Set(
    lines.map((l): BillingType => {
      if (l.lineKind === 'staff_aug') return 'staff_aug';
      if (l.lineKind === 'milestone') return 'fixed';
      if (l.lineKind === 'reimbursement') return 'reimbursement';
      if (l.unit === 'month') return 'retainer';
      if (l.unit === 'fixed' || l.unit === 'item') return 'fixed';
      return 'time_material';
    }),
  );
  // Reimbursements riding along another kind don't make the invoice "mixed".
  if (kinds.size > 1) kinds.delete('reimbursement');
  if (kinds.size === 0) return fallback;
  return kinds.size === 1 ? [...kinds][0]! : 'mixed';
}

export type ComputedDocument = {
  taxMode: TaxMode;
  placeOfSupply: string | null;
  totals: DocumentTotals;
  words: string;
  billingType: BillingType;
};

/** Everything the server derives for a document: tax mode, totals, words. Same maths as the editor. */
export function computeDocument(
  draft: Pick<DocumentDraft, 'lines' | 'discountMinor' | 'currency' | 'exchangeRate' | 'billingType'>,
  client: Pick<ClientRow, 'kind' | 'stateCode'> | null,
  company: Pick<CompanyRow, 'stateCode' | 'foreignTaxMode' | 'roundOffEnabled'>,
  currency: CurrencyRow,
): ComputedDocument {
  const taxMode: TaxMode = client
    ? decideTaxMode({
        clientKind: client.kind,
        clientStateCode: client.stateCode,
        companyStateCode: company.stateCode ?? '',
        foreignTaxMode: company.foreignTaxMode,
      })
    : 'intra';
  const totals = computeTotals({
    lines: draft.lines,
    docDiscountMinor: draft.discountMinor,
    taxMode,
    currency: draft.currency,
    minorDigits: currency.minorDigits,
    roundOffEnabled: company.roundOffEnabled,
    exchangeRate: draft.exchangeRate,
  });
  return {
    taxMode,
    placeOfSupply: client ? placeOfSupplyFor(client.kind, client.stateCode) : null,
    totals,
    words: amountInWords(totals.total, currencyInfo(currency)),
    billingType: deriveBillingType(draft.lines, draft.billingType ?? 'time_material'),
  };
}

/** Drops fully blank lines (the editor's empty "next line") and renumbers positions. */
export function cleanLines(lines: DocumentDraft['lines']) {
  return lines.filter((l) => !isBlankLine(l));
}

/** Creates or overwrites a draft: document row, lines, timesheets, computed totals. */
export async function saveDraft(tx: DbOrTx, id: string | null, draft: DocumentDraft): Promise<string> {
  const company = await getCompany(tx);
  if (!company) throw conflict('Set up the company profile first');
  let client: ClientRow | null = null;
  if (draft.clientId) {
    const [c] = await tx.select().from(clients).where(eq(clients.id, draft.clientId));
    if (!c) throw notFound('Client not found');
    client = c;
  }
  const currency = await getCurrency(draft.currency, tx);
  const lines = cleanLines(draft.lines);
  const computed = computeDocument({ ...draft, lines }, client, company, currency);
  const t = computed.totals;

  const values = {
    docType: draft.docType,
    clientId: draft.clientId ?? null,
    projectId: draft.projectId ?? null,
    billingType: computed.billingType,
    issueDate: draft.issueDate ?? null,
    dueDate: draft.dueDate ?? null,
    periodStart: draft.periodStart ?? null,
    periodEnd: draft.periodEnd ?? null,
    currency: draft.currency,
    exchangeRate: draft.currency === 'INR' ? null : (draft.exchangeRate ?? null),
    exchangeRateNote: draft.currency === 'INR' ? null : (draft.exchangeRateNote ?? null),
    placeOfSupply: computed.placeOfSupply,
    taxMode: computed.taxMode,
    poNumber: draft.poNumber ?? null,
    reference: draft.reference ?? null,
    notes: draft.notes ?? null,
    terms: draft.terms ?? null,
    bankAccountId: draft.bankAccountId ?? null,
    relatedDocumentId: draft.relatedDocumentId ?? null,
    subtotalMinor: t.subtotal,
    discountMinor: t.discount,
    taxableMinor: t.taxable,
    cgstMinor: t.cgst,
    sgstMinor: t.sgst,
    igstMinor: t.igst,
    nonTaxableMinor: t.nonTaxable,
    roundOffMinor: t.roundOff,
    totalMinor: t.total,
    totalInrMinor: t.totalInr,
    amountInWords: computed.words,
  };

  let docId = id;
  if (docId) {
    const [existing] = await tx
      .select({ status: documents.status })
      .from(documents)
      .where(eq(documents.id, docId))
      .for('update');
    if (!existing) throw notFound('Document not found');
    if (existing.status !== 'draft')
      throw conflict('Only drafts can be edited. Issue a credit note to correct an issued document.');
    await tx.update(documents).set(values).where(eq(documents.id, docId));
    await tx.delete(documentLines).where(eq(documentLines.documentId, docId));
  } else {
    const [row] = await tx
      .insert(documents)
      .values({ ...values, status: 'draft', paymentStatus: 'na' })
      .returning({ id: documents.id });
    docId = row!.id;
  }

  for (const [i, l] of lines.entries()) {
    const r = t.lines[i]!;
    const [line] = await tx
      .insert(documentLines)
      .values({
        documentId: docId,
        position: i + 1,
        lineKind: l.lineKind,
        serviceId: l.serviceId ?? null,
        rateCardId: l.rateCardId ?? null,
        milestoneId: l.milestoneId ?? null,
        title: l.title,
        details: l.details ?? null,
        sacCode: l.sacCode ?? null,
        resourceName: l.resourceName ?? null,
        roleName: l.roleName ?? null,
        periodStart: l.periodStart ?? null,
        periodEnd: l.periodEnd ?? null,
        quantity: l.quantity,
        unit: l.unit,
        rateMinor: l.rateMinor,
        otQuantity: l.otQuantity,
        otRateMinor: l.otRateMinor ?? null,
        deductionQuantity: l.deductionQuantity,
        deductionNote: l.deductionNote ?? null,
        discountMinor: l.discountMinor,
        isTaxable: l.isTaxable,
        gstRate: l.isTaxable ? l.gstRate : '0.00',
        amountMinor: r.amount,
        docDiscountShareMinor: r.discountShare,
        taxableMinor: r.taxable,
        cgstMinor: r.cgst,
        sgstMinor: r.sgst,
        igstMinor: r.igst,
        timesheetRef: l.timesheetRef ?? null,
      })
      .returning({ id: documentLines.id });
    if (l.timesheet?.length) {
      await tx
        .insert(timesheetEntries)
        .values(
          l.timesheet.map((e) => ({
            documentLineId: line!.id,
            workDate: e.workDate,
            hours: e.hours,
            note: e.note ?? null,
          })),
        );
    }
  }

  if (draft.currency !== 'INR' && draft.exchangeRate) {
    await tx
      .update(currencies)
      .set({ lastExchangeRate: draft.exchangeRate })
      .where(eq(currencies.code, draft.currency));
  }
  return docId;
}

// ───────────────────────────── View model ─────────────────────────────

export type ClientSnapshot = Pick<
  ClientRow,
  | 'id'
  | 'displayName'
  | 'legalName'
  | 'kind'
  | 'gstin'
  | 'pan'
  | 'taxId'
  | 'addressLine1'
  | 'addressLine2'
  | 'city'
  | 'stateCode'
  | 'stateName'
  | 'postalCode'
  | 'countryCode'
  | 'contactName'
  | 'emailTo'
  | 'emailCc'
  | 'phone'
  | 'paymentTermsDays'
  | 'defaultCurrency'
>;

export function clientSnapshot(c: ClientRow): ClientSnapshot {
  return {
    id: c.id,
    displayName: c.displayName,
    legalName: c.legalName,
    kind: c.kind,
    gstin: c.gstin,
    pan: c.pan,
    taxId: c.taxId,
    addressLine1: c.addressLine1,
    addressLine2: c.addressLine2,
    city: c.city,
    stateCode: c.stateCode,
    stateName: c.stateName,
    postalCode: c.postalCode,
    countryCode: c.countryCode,
    contactName: c.contactName,
    emailTo: c.emailTo,
    emailCc: c.emailCc,
    phone: c.phone,
    paymentTermsDays: c.paymentTermsDays,
    defaultCurrency: c.defaultCurrency,
  };
}

export type CompanySnapshot = Pick<
  CompanyRow,
  | 'legalName'
  | 'tradeName'
  | 'gstin'
  | 'pan'
  | 'addressLine1'
  | 'addressLine2'
  | 'city'
  | 'stateCode'
  | 'stateName'
  | 'pincode'
  | 'email'
  | 'phone'
  | 'website'
  | 'accentColor'
  | 'showSacColumn'
  | 'logoSize'
  | 'roundOffEnabled'
  | 'foreignTaxMode'
> & { logoPath: string | null; signaturePath: string | null };

export function companySnapshot(
  c: CompanyRow,
  files?: { logoPath: string | null; signaturePath: string | null },
): CompanySnapshot {
  return {
    legalName: c.legalName,
    tradeName: c.tradeName,
    gstin: c.gstin,
    pan: c.pan,
    addressLine1: c.addressLine1,
    addressLine2: c.addressLine2,
    city: c.city,
    stateCode: c.stateCode,
    stateName: c.stateName,
    pincode: c.pincode,
    email: c.email,
    phone: c.phone,
    website: c.website,
    accentColor: c.accentColor,
    showSacColumn: c.showSacColumn,
    logoSize: c.logoSize,
    roundOffEnabled: c.roundOffEnabled,
    foreignTaxMode: c.foreignTaxMode,
    logoPath: files ? files.logoPath : c.logoPath,
    signaturePath: files ? files.signaturePath : c.signaturePath,
  };
}

export type BankSnapshot = Pick<
  typeof bankAccounts.$inferSelect,
  | 'id'
  | 'label'
  | 'accountName'
  | 'bankName'
  | 'branch'
  | 'accountNumber'
  | 'ifsc'
  | 'swift'
  | 'iban'
  | 'currency'
  | 'upiId'
>;

export function bankSnapshot(b: typeof bankAccounts.$inferSelect): BankSnapshot {
  return {
    id: b.id,
    label: b.label,
    accountName: b.accountName,
    bankName: b.bankName,
    branch: b.branch,
    accountNumber: b.accountNumber,
    ifsc: b.ifsc,
    swift: b.swift,
    iban: b.iban,
    currency: b.currency,
    upiId: b.upiId,
  };
}

export async function loadDocument(id: string, dbx: DbOrTx = db): Promise<DocumentRow> {
  const [doc] = await dbx.select().from(documents).where(eq(documents.id, id));
  if (!doc) throw notFound('Document not found');
  return doc;
}

/**
 * Everything InvoicePaper needs. Issued/cancelled documents use their frozen snapshots;
 * drafts use the live client, company and bank.
 */
export async function documentView(id: string, dbx: DbOrTx = db) {
  const doc = await loadDocument(id, dbx);
  const lineRows = await dbx
    .select()
    .from(documentLines)
    .where(eq(documentLines.documentId, id))
    .orderBy(asc(documentLines.position));
  const ts = lineRows.length
    ? await dbx
        .select()
        .from(timesheetEntries)
        .where(
          inArray(
            timesheetEntries.documentLineId,
            lineRows.map((l) => l.id),
          ),
        )
        .orderBy(asc(timesheetEntries.workDate))
    : [];
  const lines = lineRows.map((l) => ({ ...l, timesheet: ts.filter((t) => t.documentLineId === l.id) }));

  const frozen = doc.status !== 'draft';
  let client: ClientSnapshot | null;
  let company: CompanySnapshot | null;
  let bank: BankSnapshot | null = null;
  if (frozen) {
    client = doc.clientSnapshot as ClientSnapshot | null;
    company = doc.companySnapshot as CompanySnapshot | null;
    bank = doc.bankSnapshot as BankSnapshot | null;
  } else {
    const c = await getCompany(dbx);
    company = c ? companySnapshot(c) : null;
    client = null;
    if (doc.clientId) {
      const [cl] = await dbx.select().from(clients).where(eq(clients.id, doc.clientId));
      client = cl ? clientSnapshot(cl) : null;
    }
    if (doc.bankAccountId) {
      const [b] = await dbx.select().from(bankAccounts).where(eq(bankAccounts.id, doc.bankAccountId));
      bank = b ? bankSnapshot(b) : null;
    }
  }
  const [project] = doc.projectId
    ? await dbx
        .select({ id: projects.id, name: projects.name, poNumber: projects.poNumber })
        .from(projects)
        .where(eq(projects.id, doc.projectId))
    : [];
  const [related] = doc.relatedDocumentId
    ? await dbx
        .select({
          id: documents.id,
          number: documents.number,
          docType: documents.docType,
          issueDate: documents.issueDate,
        })
        .from(documents)
        .where(eq(documents.id, doc.relatedDocumentId))
    : [];
  const currency = await getCurrency(doc.currency, dbx);
  return {
    document: doc,
    lines,
    client,
    company,
    bank,
    project: project ?? null,
    related: related ?? null,
    currency,
  };
}

export type DocumentView = Awaited<ReturnType<typeof documentView>>;

export async function deleteDraft(id: string, dbx: DbOrTx = db) {
  const doc = await loadDocument(id, dbx);
  if (doc.status !== 'draft') throw conflict('Only drafts can be deleted');
  await dbx.delete(documents).where(and(eq(documents.id, id), eq(documents.status, 'draft')));
  return doc;
}

export const docCount = sql<number>`count(*)::int`;
