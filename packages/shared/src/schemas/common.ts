import { z } from 'zod';

/** Integer amount in minor units (paise / cents). */
export const minorSchema = z
  .number()
  .int('Amount must be in whole minor units')
  .refine((n) => Number.isSafeInteger(n), 'Amount is too large');
export const nonNegMinor = minorSchema.refine((n) => n >= 0, 'Amount cannot be negative');

/** Decimal string with up to `scale` decimals, e.g. quantities "42.50", rates "84.000000". */
export const decimalString = (scale = 2, allowNegative = false) =>
  z
    .string()
    .trim()
    .regex(
      new RegExp(`^${allowNegative ? '-?' : ''}\\d{1,12}(\\.\\d{1,${scale}})?$`),
      `Enter a number with at most ${scale} decimals`,
    );

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a YYYY-MM-DD date');
export const uuid = z.uuid();
export const optionalText = z
  .string()
  .trim()
  .transform((s) => (s === '' ? null : s))
  .nullable()
  .optional();
export const currencyCode = z.string().regex(/^[A-Z]{3}$/, 'Use a 3-letter currency code');
export const stateCode = z.string().regex(/^\d{2}$/, 'Pick a state');

export const listQuery = z.object({
  q: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(500).default(50),
  sort: z.string().optional(),
  dir: z.enum(['asc', 'desc']).optional(),
});
export type ListQuery = z.infer<typeof listQuery>;

export type Paged<T> = { items: T[]; total: number; page: number; pageSize: number };
