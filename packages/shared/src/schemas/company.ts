import { z } from 'zod';
import { validateGstin, PAN_RE } from '../gstin';
import { NUMBER_FORMAT_DEFAULTS } from '../constants';
import { validateNumberFormat } from '../numbering';
import { optionalText, stateCode, currencyCode, decimalString } from './common';

const gstinField = z
  .string()
  .trim()
  .toUpperCase()
  .transform((s) => (s === '' ? null : s))
  .nullable()
  .optional()
  .superRefine((v, ctx) => {
    if (!v) return;
    const r = validateGstin(v);
    if (!r.valid) ctx.addIssue({ code: 'custom', message: r.reason });
  });

export const panField = z
  .string()
  .trim()
  .toUpperCase()
  .transform((s) => (s === '' ? null : s))
  .nullable()
  .optional()
  .refine((v) => !v || PAN_RE.test(v), 'PAN must look like ABCDE1234F');

export const companyProfileSchema = z
  .object({
    legalName: z.string().trim().min(1, 'Company name is required'),
    tradeName: optionalText,
    cin: z
      .string()
      .trim()
      .toUpperCase()
      .transform((s) => (s === '' ? null : s))
      .nullable()
      .optional()
      .refine(
        (v) => !v || /^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/.test(v),
        'CIN looks like U62013TS2026PTC218595',
      ),
    gstin: gstinField,
    pan: panField,
    addressLine1: z.string().trim().min(1, 'Address is required'),
    addressLine2: optionalText,
    city: z.string().trim().min(1, 'City is required'),
    stateCode: stateCode,
    pincode: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'PIN code is 6 digits'),
    email: z.email('Enter a valid email'),
    phone: optionalText,
    website: optionalText,
  })
  .superRefine((v, ctx) => {
    if (v.gstin && v.gstin.slice(0, 2) !== v.stateCode)
      ctx.addIssue({
        code: 'custom',
        path: ['stateCode'],
        message: 'State must match the GSTIN (first two digits)',
      });
  });
export type CompanyProfileInput = z.infer<typeof companyProfileSchema>;

export const companyDefaultsSchema = z.object({
  defaultTerms: optionalText,
  defaultNotes: optionalText,
  defaultPaymentTermsDays: z.number().int().min(0).max(365),
});

export const taxSettingsSchema = z.object({
  foreignTaxMode: z.enum(['none', 'igst']),
  defaultGstRate: decimalString(2),
  roundOffEnabled: z.boolean(),
});

export const lookSettingsSchema = z.object({
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour like #1e3a8a'),
  showSacColumn: z.boolean(),
  logoSize: z.enum(['small', 'medium', 'large']),
});

export const numberingSchema = z.object({
  formats: z
    .partialRecord(z.enum(Object.keys(NUMBER_FORMAT_DEFAULTS) as [string, ...string[]]), z.string().trim())
    .superRefine((formats, ctx) => {
      for (const [key, fmt] of Object.entries(formats)) {
        if (fmt === undefined) continue;
        const err = validateNumberFormat(fmt);
        if (err) ctx.addIssue({ code: 'custom', path: [key], message: err });
      }
    }),
});

export const bankAccountSchema = z
  .object({
    label: z.string().trim().min(1, 'Give the account a label'),
    accountName: z.string().trim().min(1, 'Account name is required'),
    bankName: z.string().trim().min(1, 'Bank name is required'),
    branch: optionalText,
    accountNumber: z.string().trim().min(4, 'Account number is required'),
    ifsc: z
      .string()
      .trim()
      .toUpperCase()
      .transform((s) => (s === '' ? null : s))
      .nullable()
      .optional()
      .refine((v) => !v || /^[A-Z]{4}0[A-Z0-9]{6}$/.test(v), 'IFSC looks like HDFC0001234'),
    swift: z
      .string()
      .trim()
      .toUpperCase()
      .transform((s) => (s === '' ? null : s))
      .nullable()
      .optional()
      .refine((v) => !v || /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(v), 'SWIFT is 8 or 11 characters'),
    iban: optionalText,
    currency: z.union([currencyCode, z.literal('ANY')]),
    upiId: optionalText,
    isDefaultForCurrency: z.boolean(),
    isActive: z.boolean().default(true),
  })
  .superRefine((v, ctx) => {
    if (v.currency === 'INR' && !v.ifsc)
      ctx.addIssue({ code: 'custom', path: ['ifsc'], message: 'IFSC is required for INR' });
    if (v.currency !== 'INR' && v.currency !== 'ANY' && !v.swift && !v.iban)
      ctx.addIssue({
        code: 'custom',
        path: ['swift'],
        message: 'SWIFT or IBAN is required for foreign currency',
      });
  });
export type BankAccountInput = z.infer<typeof bankAccountSchema>;

export const currencySchema = z.object({
  code: currencyCode,
  symbol: z.string().trim().min(1).max(5),
  name: z.string().trim().min(1),
  minorDigits: z.number().int().min(0).max(3),
  wordsMajor: z.string().trim().min(1),
  wordsMinor: z.string().trim().min(1),
  isActive: z.boolean(),
});
