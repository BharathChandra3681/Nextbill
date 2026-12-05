import { z } from 'zod';
import { optionalText } from './common';

export const emailSettingsSchema = z.object({
  smtpHost: z.string().trim().min(1, 'SMTP host is required'),
  smtpPort: z.number().int().min(1).max(65535),
  smtpSecure: z.boolean(),
  smtpUser: optionalText,
  /** Write-only. Empty keeps the stored password. */
  smtpPassword: z.string().optional(),
  fromName: optionalText,
  fromEmail: z
    .union([z.email('Enter a valid email'), z.literal('')])
    .transform((s) => (s === '' ? null : s))
    .nullable()
    .optional(),
  replyTo: z
    .union([z.email('Enter a valid email'), z.literal('')])
    .transform((s) => (s === '' ? null : s))
    .nullable()
    .optional(),
  bccSelf: z.boolean(),
});
export type EmailSettingsInput = z.infer<typeof emailSettingsSchema>;
