import { z } from 'zod';
import { validateGstin } from '../gstin';
import { LINE_KINDS, UNITS } from '../constants';
import { currencyCode, decimalString, isoDate, minorSchema, nonNegMinor, optionalText, uuid } from './common';
import { panField } from './company';

const emailList = z
  .array(z.email('One of the email addresses is not valid'))
  .default([])
  .or(
    z
      .string()
      .transform((s) => s.split(/[,;\s]+/).filter(Boolean))
      .pipe(z.array(z.email('One of the email addresses is not valid'))),
  );

export const clientSchema = z
  .object({
    displayName: z.string().trim().min(1, 'Client name is required'),
    legalName: optionalText,
    kind: z.enum(['domestic', 'foreign']),
    gstin: z
      .string()
      .trim()
      .toUpperCase()
      .transform((s) => (s === '' ? null : s))
      .nullable()
      .optional(),
    pan: panField,
    taxId: optionalText,
    addressLine1: optionalText,
    addressLine2: optionalText,
    city: optionalText,
    stateCode: optionalText,
    /** Free-text region for foreign clients; derived from stateCode for Indian clients. */
    stateName: optionalText,
    postalCode: optionalText,
    countryCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/, 'Pick a country'),
    defaultCurrency: currencyCode,
    contactName: optionalText,
    emailTo: emailList,
    emailCc: emailList,
    phone: optionalText,
    paymentTermsDays: z.number().int().min(0).max(365).nullable().optional(),
    notes: optionalText,
    remindersEnabled: z.boolean().default(true),
    isActive: z.boolean().default(true),
  })
  .superRefine((v, ctx) => {
    if (v.kind === 'domestic') {
      if (v.countryCode !== 'IN')
        ctx.addIssue({ code: 'custom', path: ['countryCode'], message: 'Domestic clients are in India' });
      if (!v.stateCode || !/^\d{2}$/.test(v.stateCode))
        ctx.addIssue({
          code: 'custom',
          path: ['stateCode'],
          message: 'State is required for Indian clients',
        });
      if (v.gstin) {
        const r = validateGstin(v.gstin);
        if (!r.valid) ctx.addIssue({ code: 'custom', path: ['gstin'], message: r.reason });
        else if (v.stateCode && r.stateCode !== v.stateCode)
          ctx.addIssue({
            code: 'custom',
            path: ['stateCode'],
            message: 'State must match the GSTIN (first two digits)',
          });
      }
    } else {
      if (v.countryCode === 'IN')
        ctx.addIssue({
          code: 'custom',
          path: ['countryCode'],
          message: 'Foreign clients must be outside India',
        });
      if (v.gstin)
        ctx.addIssue({ code: 'custom', path: ['gstin'], message: 'Foreign clients have no GSTIN' });
    }
  });
export type ClientInput = z.infer<typeof clientSchema>;

/** Small form used by "+ Add as new client" inside the editor. */
export const quickClientSchema = z
  .object({
    displayName: z.string().trim().min(1, 'Client name is required'),
    kind: z.enum(['domestic', 'foreign']),
    stateCode: optionalText,
    countryCode: z.string().trim().toUpperCase().default('IN'),
    gstin: optionalText,
    taxId: optionalText,
    email: z
      .union([z.email('Enter a valid email'), z.literal('')])
      .optional()
      .transform((s) => s || null),
    defaultCurrency: currencyCode.optional(),
  })
  .superRefine((v, ctx) => {
    if (v.kind === 'domestic' && !v.stateCode && !v.gstin)
      ctx.addIssue({ code: 'custom', path: ['stateCode'], message: 'Pick a state or enter a GSTIN' });
    if (v.kind === 'domestic' && v.gstin) {
      const r = validateGstin(v.gstin);
      if (!r.valid) ctx.addIssue({ code: 'custom', path: ['gstin'], message: r.reason });
    }
    if (v.kind === 'foreign' && (!v.countryCode || v.countryCode === 'IN'))
      ctx.addIssue({ code: 'custom', path: ['countryCode'], message: 'Pick the client’s country' });
  });

export const projectSchema = z.object({
  clientId: uuid,
  name: z.string().trim().min(1, 'Project name is required'),
  code: optionalText,
  poNumber: optionalText,
  startDate: isoDate.nullable().optional(),
  endDate: isoDate.nullable().optional(),
  status: z.enum(['active', 'closed']).default('active'),
  currency: currencyCode,
  contractValueMinor: nonNegMinor.nullable().optional(),
  notes: optionalText,
});
export type ProjectInput = z.infer<typeof projectSchema>;

export const milestoneSchema = z
  .object({
    name: z.string().trim().min(1, 'Milestone name is required'),
    amountMinor: nonNegMinor.nullable().optional(),
    percent: decimalString(2).nullable().optional(),
    sortOrder: z.number().int().default(0),
  })
  .refine((v) => (v.amountMinor ?? null) !== null || (v.percent ?? null) !== null, {
    path: ['amountMinor'],
    message: 'Give an amount or a percentage of the contract',
  });

export const serviceSchema = z.object({
  name: z.string().trim().min(1, 'Service name is required'),
  description: optionalText,
  sacCode: z
    .string()
    .trim()
    .transform((s) => (s === '' ? null : s))
    .nullable()
    .optional()
    .refine((v) => !v || /^\d{6}$/.test(v), 'SAC codes are 6 digits'),
  gstRate: decimalString(2),
  defaultUnit: z.enum(UNITS),
  defaultRateMinor: nonNegMinor.nullable().optional(),
  defaultCurrency: currencyCode,
  category: optionalText,
  lineKind: z.enum(LINE_KINDS).default('service'),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().default(0),
});

export const rateCardSchema = z.object({
  clientId: uuid,
  projectId: uuid.nullable().optional(),
  roleName: z.string().trim().min(1, 'Role is required'),
  serviceId: uuid.nullable().optional(),
  unit: z.enum(['hour', 'day', 'month', 'fixed']),
  rateMinor: nonNegMinor,
  currency: currencyCode,
  overtimeRateMinor: nonNegMinor.nullable().optional(),
  maxUnitsPerPeriod: decimalString(2).nullable().optional(),
  validFrom: isoDate.nullable().optional(),
  validTo: isoDate.nullable().optional(),
});

export { minorSchema };
