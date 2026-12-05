import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { emailSettingsSchema } from '@billing/shared';
import { db } from '../db/client';
import { emailSettings } from '../db/schema';
import { parse } from '../lib/errors';
import { encryptSecret } from '../lib/crypto';
import { diffObjects, logActivity } from '../services/activity';
import { getEmailSettings } from '../services/settings';

export function publicEmailSettings(row: typeof emailSettings.$inferSelect) {
  const { smtpPasswordEnc, ...rest } = row;
  return { ...rest, hasPassword: Boolean(smtpPasswordEnc) };
}

export async function emailSettingsRoutes(app: FastifyInstance) {
  app.get('/api/settings/email', async () => publicEmailSettings(await getEmailSettings()));

  app.put('/api/settings/email', async (req) => {
    const input = parse(emailSettingsSchema, req.body);
    const before = await getEmailSettings();
    const { smtpPassword, ...rest } = input;
    const values: Partial<typeof emailSettings.$inferInsert> = { ...rest };
    // The password is write-only: blank keeps the stored one.
    if (smtpPassword) values.smtpPasswordEnc = encryptSecret(smtpPassword);
    const [after] = await db
      .update(emailSettings)
      .set(values)
      .where(eq(emailSettings.id, before.id))
      .returning();
    await logActivity(db, {
      entityType: 'settings',
      entityId: before.id,
      action: 'update',
      summary: 'Email (SMTP) settings updated',
      diff: diffObjects(before, after!),
    });
    return publicEmailSettings(after!);
  });
}
