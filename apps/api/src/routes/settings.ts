import type { FastifyInstance } from 'fastify';
import { and, asc, eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import {
  bankAccountSchema,
  currencySchema,
  companyDefaultsSchema,
  companyProfileSchema,
  lookSettingsSchema,
  numberingSchema,
  taxSettingsSchema,
  uuid,
} from '@billing/shared';
import { db } from '../db/client';
import { bankAccounts, companySettings, currencies } from '../db/schema';
import { HttpError, notFound, parse } from '../lib/errors';
import { diffObjects, logActivity } from '../services/activity';
import { getCompany, numberFormatsOf, upsertCompany } from '../services/settings';

const idParam = z.object({ id: uuid });

export function publicCompany(c: Awaited<ReturnType<typeof getCompany>>) {
  if (!c) return null;
  return {
    ...c,
    numberFormats: numberFormatsOf(c),
    hasLogo: Boolean(c.logoPath),
    hasSignature: Boolean(c.signaturePath),
  };
}

export async function settingsRoutes(app: FastifyInstance) {
  app.get('/api/settings/company', async () => publicCompany(await getCompany()));

  const saveCompany = async (summary: string, values: Partial<typeof companySettings.$inferInsert>) => {
    const { before, after } = await upsertCompany(values);
    await logActivity(db, {
      entityType: 'settings',
      entityId: after.id,
      action: 'update',
      summary,
      diff: diffObjects(before as Record<string, unknown> | null, after as Record<string, unknown>),
    });
    return publicCompany(after);
  };

  app.put('/api/settings/company/profile', async (req) =>
    saveCompany('Company profile updated', parse(companyProfileSchema, req.body)),
  );
  app.put('/api/settings/company/defaults', async (req) =>
    saveCompany('Invoice defaults updated', parse(companyDefaultsSchema, req.body)),
  );
  app.put('/api/settings/company/tax', async (req) =>
    saveCompany('Tax settings updated', parse(taxSettingsSchema, req.body)),
  );
  app.put('/api/settings/company/look', async (req) =>
    saveCompany('Invoice look updated', parse(lookSettingsSchema, req.body)),
  );
  app.put('/api/settings/company/numbering', async (req) => {
    const { formats } = parse(numberingSchema, req.body);
    const current = await getCompany();
    const merged = { ...numberFormatsOf(current) };
    for (const [k, v] of Object.entries(formats)) if (v) merged[k] = v;
    return saveCompany('Numbering formats updated', { numberFormats: merged });
  });
  app.put('/api/settings/company/session', async (req) => {
    const { sessionIdleHours } = parse(
      z.object({ sessionIdleHours: z.number().int().min(1).max(168) }),
      req.body,
    );
    return saveCompany('Session timeout updated', { sessionIdleHours });
  });
  app.post('/api/settings/complete-setup', async () => {
    const c = await getCompany();
    if (!c) throw new HttpError(400, 'Fill in the company profile first');
    return saveCompany('First-run setup completed', { setupCompletedAt: new Date() });
  });

  app.get('/api/currencies', async () => db.select().from(currencies).orderBy(asc(currencies.code)));
  app.post('/api/currencies', async (req) => {
    const input = parse(currencySchema, req.body);
    const [row] = await db.insert(currencies).values(input).returning();
    await logActivity(db, {
      entityType: 'settings',
      entityId: row!.code,
      action: 'currency_add',
      summary: `Currency ${row!.code} added`,
    });
    return row;
  });
  app.put('/api/currencies/:code', async (req) => {
    const { code } = parse(z.object({ code: z.string().regex(/^[A-Z]{3}$/) }), req.params);
    const input = parse(currencySchema, req.body);
    const [before] = await db.select().from(currencies).where(eq(currencies.code, code));
    if (!before) throw notFound('Currency not found');
    if (code === 'INR' && !input.isActive) throw new HttpError(400, 'INR cannot be turned off');
    const [row] = await db
      .update(currencies)
      .set({ ...input, code })
      .where(eq(currencies.code, code))
      .returning();
    await logActivity(db, {
      entityType: 'settings',
      entityId: code,
      action: 'currency_update',
      summary: `Currency ${code} updated`,
      diff: diffObjects(before, row!),
    });
    return row;
  });

  // ── Bank accounts ──
  app.get('/api/bank-accounts', async () =>
    db.select().from(bankAccounts).orderBy(asc(bankAccounts.currency), asc(bankAccounts.label)),
  );

  const saveBank = async (id: string | null, input: z.infer<typeof bankAccountSchema>) =>
    db.transaction(async (tx) => {
      if (input.isDefaultForCurrency) {
        await tx
          .update(bankAccounts)
          .set({ isDefaultForCurrency: false })
          .where(and(eq(bankAccounts.currency, input.currency), id ? ne(bankAccounts.id, id) : undefined));
      }
      if (id) {
        const [before] = await tx.select().from(bankAccounts).where(eq(bankAccounts.id, id));
        if (!before) throw notFound('Bank account not found');
        const [row] = await tx.update(bankAccounts).set(input).where(eq(bankAccounts.id, id)).returning();
        await logActivity(tx, {
          entityType: 'bank_account',
          entityId: id,
          action: 'update',
          summary: `Bank account "${input.label}" updated`,
          diff: diffObjects(before, row!),
        });
        return row!;
      }
      const [row] = await tx.insert(bankAccounts).values(input).returning();
      await logActivity(tx, {
        entityType: 'bank_account',
        entityId: row!.id,
        action: 'create',
        summary: `Bank account "${input.label}" added`,
      });
      return row!;
    });

  app.post('/api/bank-accounts', async (req) => saveBank(null, parse(bankAccountSchema, req.body)));
  app.put('/api/bank-accounts/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    return saveBank(id, parse(bankAccountSchema, req.body));
  });
  app.delete('/api/bank-accounts/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    // Accounts referenced by documents are deactivated rather than deleted.
    const [row] = await db
      .update(bankAccounts)
      .set({ isActive: false, isDefaultForCurrency: false })
      .where(eq(bankAccounts.id, id))
      .returning();
    if (!row) throw notFound('Bank account not found');
    await logActivity(db, {
      entityType: 'bank_account',
      entityId: id,
      action: 'deactivate',
      summary: `Bank account "${row.label}" deactivated`,
    });
    return { ok: true };
  });
}
