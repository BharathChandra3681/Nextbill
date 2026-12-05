import {
  amountInWords,
  computeTotals,
  decideTaxMode,
  placeOfSupplyFor,
  type DocumentDraftInput,
  type DocumentTotals,
  type TaxMode,
  type CurrencyInfo,
  toInrMinor,
} from '@billing/shared';
import type { ClientSnap, CompanySnap, DocumentViewResponse, PaperDoc, PaperLine } from './types';

let seq = 0;
export const newKey = () => `l${Date.now().toString(36)}${(seq++).toString(36)}`;

export function blankLine(gstRate = '18.00'): PaperLine {
  return {
    key: newKey(),
    lineKind: 'service',
    serviceId: null,
    rateCardId: null,
    milestoneId: null,
    title: '',
    details: '',
    sacCode: '',
    resourceName: '',
    roleName: '',
    periodStart: null,
    periodEnd: null,
    quantity: '',
    unit: 'hour',
    rateMinor: 0,
    otQuantity: '',
    otRateMinor: null,
    deductionQuantity: '',
    deductionNote: '',
    discountMinor: 0,
    isTaxable: true,
    gstRate,
    timesheetRef: '',
    timesheet: [],
  };
}

export function isBlank(l: PaperLine) {
  return !l.title.trim() && (!l.quantity || Number(l.quantity) === 0) && !l.rateMinor;
}

export function viewToPaperDoc(v: DocumentViewResponse): PaperDoc {
  const d = v.document;
  return {
    id: d.id,
    docType: d.docType,
    status: d.status,
    number: d.number,
    paymentStatus: d.paymentStatus,
    clientId: d.clientId,
    projectId: d.projectId,
    issueDate: d.issueDate,
    dueDate: d.dueDate,
    periodStart: d.periodStart,
    periodEnd: d.periodEnd,
    currency: d.currency,
    exchangeRate: d.exchangeRate ? String(Number(d.exchangeRate)) : '',
    exchangeRateNote: d.exchangeRateNote ?? '',
    poNumber: d.poNumber ?? '',
    reference: d.reference ?? '',
    notes: d.notes ?? '',
    terms: d.terms ?? '',
    bankAccountId: d.bankAccountId,
    discountMinor: d.discountMinor,
    relatedDocumentId: d.relatedDocumentId,
    cancelReason: d.cancelReason,
    lines: v.lines.map((l) => ({
      key: l.id,
      lineKind: l.lineKind,
      serviceId: l.serviceId,
      rateCardId: l.rateCardId,
      milestoneId: l.milestoneId,
      title: l.title,
      details: l.details ?? '',
      sacCode: l.sacCode ?? '',
      resourceName: l.resourceName ?? '',
      roleName: l.roleName ?? '',
      periodStart: l.periodStart,
      periodEnd: l.periodEnd,
      quantity: trimQty(l.quantity),
      unit: l.unit,
      rateMinor: l.rateMinor,
      otQuantity: l.otQuantity ? trimQty(l.otQuantity) : '',
      otRateMinor: l.otRateMinor,
      deductionQuantity: l.deductionQuantity ? trimQty(l.deductionQuantity) : '',
      deductionNote: l.deductionNote ?? '',
      discountMinor: l.discountMinor,
      isTaxable: l.isTaxable,
      gstRate: l.gstRate,
      timesheetRef: l.timesheetRef ?? '',
      timesheet: l.timesheet.map((t) => ({ workDate: t.workDate, hours: trimQty(t.hours), note: t.note })),
    })),
  };
}

function trimQty(q: string): string {
  const n = Number(q);
  return Number.isFinite(n) ? String(n) : q;
}

const qty = (s: string) => {
  const t = s.trim();
  if (!t) return null;
  return /^\d{1,12}(\.\d{1,2})?$/.test(t) ? t : null;
};

/** Editor state → the body of PUT /api/documents/:id (blank lines dropped). */
export function paperDocToDraft(doc: PaperDoc): DocumentDraftInput {
  return {
    docType: doc.docType,
    clientId: doc.clientId,
    projectId: doc.projectId,
    issueDate: doc.issueDate,
    dueDate: doc.dueDate,
    periodStart: doc.periodStart,
    periodEnd: doc.periodEnd,
    currency: doc.currency,
    exchangeRate:
      doc.currency === 'INR'
        ? null
        : /^\d{1,8}(\.\d{1,6})?$/.test(doc.exchangeRate.trim())
          ? doc.exchangeRate.trim()
          : null,
    exchangeRateNote: doc.exchangeRateNote,
    poNumber: doc.poNumber,
    reference: doc.reference,
    notes: doc.notes,
    terms: doc.terms,
    bankAccountId: doc.bankAccountId,
    discountMinor: doc.discountMinor,
    relatedDocumentId: doc.relatedDocumentId,
    lines: doc.lines
      .filter((l) => !isBlank(l))
      .map((l) => ({
        lineKind: l.lineKind,
        serviceId: l.serviceId,
        rateCardId: l.rateCardId,
        milestoneId: l.milestoneId,
        title: l.title,
        details: l.details || null,
        sacCode: l.sacCode,
        resourceName: l.resourceName,
        roleName: l.roleName,
        periodStart: l.periodStart,
        periodEnd: l.periodEnd,
        quantity: qty(l.quantity) ?? '0',
        unit: l.unit,
        rateMinor: l.rateMinor,
        otQuantity: qty(l.otQuantity),
        otRateMinor: l.otRateMinor,
        deductionQuantity: qty(l.deductionQuantity),
        deductionNote: l.deductionNote,
        discountMinor: l.discountMinor,
        isTaxable: l.isTaxable,
        gstRate: /^\d{1,3}(\.\d{1,2})?$/.test(l.gstRate) ? l.gstRate : '0',
        timesheetRef: l.timesheetRef,
        timesheet: l.timesheet
          .filter((t) => qty(t.hours))
          .map((t) => ({ workDate: t.workDate, hours: qty(t.hours)!, note: t.note })),
      })),
  };
}

/** Live totals for the editor — the exact maths the server uses. */
export function liveCompute(
  doc: PaperDoc,
  client: Pick<ClientSnap, 'kind' | 'stateCode'> | null,
  company: Pick<CompanySnap, 'stateCode' | 'foreignTaxMode' | 'roundOffEnabled'>,
  currency: CurrencyInfo,
) {
  const draft = paperDocToDraft(doc);
  const taxMode: TaxMode = client
    ? decideTaxMode({
        clientKind: client.kind,
        clientStateCode: client.stateCode,
        companyStateCode: company.stateCode ?? '',
        foreignTaxMode: company.foreignTaxMode,
      })
    : 'intra';
  const totals = computeTotals({
    lines: (draft.lines ?? []).map((l) => ({
      ...l,
      quantity: l.quantity ?? '0',
      rateMinor: l.rateMinor ?? 0,
    })),
    docDiscountMinor: doc.discountMinor,
    taxMode,
    currency: doc.currency,
    minorDigits: currency.minorDigits,
    roundOffEnabled: company.roundOffEnabled,
    exchangeRate: draft.exchangeRate,
  });
  // Map per-line results back onto every editor line (blank lines get zeros).
  const byKey = new Map<string, DocumentTotals['lines'][number]>();
  let i = 0;
  for (const l of doc.lines) if (!isBlank(l)) byKey.set(l.key, totals.lines[i++]!);
  return {
    taxMode,
    placeOfSupply: client ? placeOfSupplyFor(client.kind, client.stateCode) : null,
    totals,
    lineResult: (key: string) =>
      byKey.get(key) ?? { amount: 0, discountShare: 0, taxable: 0, nonTaxable: 0, cgst: 0, sgst: 0, igst: 0 },
    words: amountInWords(totals.total, currency),
  };
}

/** Totals exactly as stored on an issued document (never recomputed). */
export function storedTotals(v: DocumentViewResponse): {
  totals: DocumentTotals;
  lineResult: (key: string) => DocumentTotals['lines'][number];
} {
  const d = v.document;
  const summary = new Map<string, DocumentTotals['taxSummary'][number]>();
  for (const l of v.lines) {
    if (!l.isTaxable) continue;
    const rate = Number(l.gstRate).toFixed(2);
    const key = `${l.sacCode ?? ''}|${rate}`;
    const row = summary.get(key) ?? {
      sacCode: l.sacCode ?? '',
      gstRate: rate,
      taxable: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
    };
    row.taxable += l.taxableMinor;
    row.cgst += l.cgstMinor;
    row.sgst += l.sgstMinor;
    row.igst += l.igstMinor;
    summary.set(key, row);
  }
  const toInr = (m: number) =>
    d.currency === 'INR' ? m : toInrMinor(m, d.exchangeRate, v.currency.minorDigits);
  const totals: DocumentTotals = {
    lines: v.lines.map((l) => ({
      amount: l.amountMinor,
      discountShare: l.docDiscountShareMinor,
      taxable: l.taxableMinor,
      nonTaxable: l.isTaxable ? 0 : l.amountMinor - l.docDiscountShareMinor,
      cgst: l.cgstMinor,
      sgst: l.sgstMinor,
      igst: l.igstMinor,
    })),
    subtotal: d.subtotalMinor,
    discount: d.discountMinor,
    taxable: d.taxableMinor,
    nonTaxable: d.nonTaxableMinor,
    cgst: d.cgstMinor,
    sgst: d.sgstMinor,
    igst: d.igstMinor,
    roundOff: d.roundOffMinor,
    total: d.totalMinor,
    totalInr: d.totalInrMinor,
    // Display-only INR breakdown for export_igst (the stored total_inr_minor is authoritative for reports).
    taxableInr: toInr(d.taxableMinor),
    igstInr: toInr(d.igstMinor),
    taxSummary: [...summary.values()],
  };
  const byId = new Map(v.lines.map((l, i) => [l.id, totals.lines[i]!]));
  return { totals, lineResult: (key) => byId.get(key) ?? totals.lines[0]! };
}

/** Paper context for a document exactly as the server returned it (drafts live, issued frozen). */
export function viewToPaperContext(
  v: DocumentViewResponse,
  images: { logoUrl: string | null; signatureUrl: string | null },
): { ctx: import('./types').PaperContext; lineResult: (key: string) => DocumentTotals['lines'][number] } {
  const currency = {
    code: v.currency.code,
    symbol: v.currency.symbol,
    minorDigits: v.currency.minorDigits,
    wordsMajor: v.currency.wordsMajor,
    wordsMinor: v.currency.wordsMinor,
  };
  const { totals, lineResult } = storedTotals(v);
  return {
    ctx: {
      company: v.company!,
      client: v.client,
      bank: v.bank,
      project: v.project,
      related: v.related,
      currency,
      logoUrl: images.logoUrl,
      signatureUrl: images.signatureUrl,
      totals,
      taxMode: v.document.taxMode,
      placeOfSupply: v.document.placeOfSupply,
      words: v.document.amountInWords ?? '',
      ribbon: null,
    },
    lineResult,
  };
}
