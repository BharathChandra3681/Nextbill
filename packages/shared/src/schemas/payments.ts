import { z } from 'zod';
import { PAYMENT_MODES } from '../constants';
import { currencyCode, isoDate, nonNegMinor, optionalText, uuid } from './common';

export const allocationSchema = z.object({
  documentId: uuid,
  amountMinor: nonNegMinor,
  tdsMinor: nonNegMinor.default(0),
});

export const paymentSchema = z
  .object({
    clientId: uuid,
    receivedDate: isoDate,
    currency: currencyCode,
    amountMinor: nonNegMinor,
    inrCreditedMinor: nonNegMinor.nullable().optional(),
    bankChargesMinor: nonNegMinor.default(0),
    mode: z.enum(PAYMENT_MODES),
    reference: optionalText,
    fircRef: optionalText,
    bankAccountId: uuid.nullable().optional(),
    isAdvance: z.boolean().default(false),
    notes: optionalText,
    allocations: z.array(allocationSchema).default([]),
  })
  .superRefine((v, ctx) => {
    const allocated = v.allocations.reduce((a, x) => a + x.amountMinor, 0);
    if (allocated > v.amountMinor)
      ctx.addIssue({
        code: 'custom',
        path: ['allocations'],
        message: 'Allocations add up to more than the payment',
      });
    if (v.amountMinor === 0 && v.allocations.every((a) => a.tdsMinor === 0))
      ctx.addIssue({ code: 'custom', path: ['amountMinor'], message: 'Enter the amount received' });
    if (v.currency !== 'INR' && v.amountMinor > 0 && !v.inrCreditedMinor)
      ctx.addIssue({
        code: 'custom',
        path: ['inrCreditedMinor'],
        message: 'Enter the INR actually credited',
      });
    if (v.bankChargesMinor > v.amountMinor)
      ctx.addIssue({ code: 'custom', path: ['bankChargesMinor'], message: 'Bank charges exceed the amount' });
  });
export type PaymentInput = z.input<typeof paymentSchema>;

export const applyAdvanceSchema = z.object({
  documentId: uuid,
  amountMinor: nonNegMinor.refine((n) => n > 0, 'Enter an amount'),
});
export const writeOffSchema = z.object({ reason: optionalText });
