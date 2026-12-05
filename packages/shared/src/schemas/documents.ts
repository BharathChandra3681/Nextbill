import { z } from 'zod';
import { BILLING_TYPES, DOC_TYPES, LINE_KINDS } from '../constants';
import { currencyCode, decimalString, isoDate, nonNegMinor, optionalText, uuid } from './common';

const nullableDecimal = (scale: number) =>
  z
    .union([decimalString(scale), z.literal(''), z.null()])
    .optional()
    .transform((v) => (v === '' || v === undefined ? null : v));

export const timesheetEntrySchema = z.object({
  workDate: isoDate,
  hours: decimalString(2),
  note: optionalText,
});
export type TimesheetEntryInput = z.infer<typeof timesheetEntrySchema>;

export const documentLineSchema = z.object({
  id: uuid.optional(),
  lineKind: z.enum(LINE_KINDS).default('service'),
  serviceId: uuid.nullable().optional(),
  rateCardId: uuid.nullable().optional(),
  milestoneId: uuid.nullable().optional(),
  title: z.string().default(''),
  details: z.string().nullable().optional(),
  sacCode: optionalText,
  resourceName: optionalText,
  roleName: optionalText,
  periodStart: isoDate.nullable().optional(),
  periodEnd: isoDate.nullable().optional(),
  quantity: z
    .union([decimalString(2), z.literal('')])
    .default('0')
    .transform((v) => (v === '' ? '0' : v)),
  unit: z.string().default('fixed'),
  rateMinor: nonNegMinor.default(0),
  otQuantity: nullableDecimal(2),
  otRateMinor: nonNegMinor.nullable().optional(),
  deductionQuantity: nullableDecimal(2),
  deductionNote: optionalText,
  discountMinor: nonNegMinor.default(0),
  isTaxable: z.boolean().default(true),
  gstRate: decimalString(2).default('18.00'),
  timesheetRef: optionalText,
  timesheet: z.array(timesheetEntrySchema).max(400).optional(),
});
export type DocumentLineInput = z.input<typeof documentLineSchema>;
export type DocumentLine = z.output<typeof documentLineSchema>;

/** What the editor saves for a draft. Totals and tax mode are always computed on the server. */
export const documentDraftSchema = z.object({
  docType: z.enum(DOC_TYPES),
  clientId: uuid.nullable().optional(),
  projectId: uuid.nullable().optional(),
  billingType: z.enum(BILLING_TYPES).optional(),
  issueDate: isoDate.nullable().optional(),
  dueDate: isoDate.nullable().optional(),
  periodStart: isoDate.nullable().optional(),
  periodEnd: isoDate.nullable().optional(),
  currency: currencyCode.default('INR'),
  exchangeRate: nullableDecimal(6),
  exchangeRateNote: optionalText,
  poNumber: optionalText,
  reference: optionalText,
  notes: z.string().nullable().optional(),
  terms: z.string().nullable().optional(),
  bankAccountId: uuid.nullable().optional(),
  discountMinor: nonNegMinor.default(0),
  relatedDocumentId: uuid.nullable().optional(),
  lines: z.array(documentLineSchema).max(500).default([]),
});
export type DocumentDraftInput = z.input<typeof documentDraftSchema>;
export type DocumentDraft = z.output<typeof documentDraftSchema>;

export const cancelDocumentSchema = z.object({
  reason: z.string().trim().min(3, 'Give a reason for cancelling'),
});
