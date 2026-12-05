import { eq } from 'drizzle-orm';
import { NUMBER_FORMAT_DEFAULTS, stateName } from '@billing/shared';
import { db, type DbOrTx } from '../db/client';
import { companySettings, emailSettings, reminderSettings, type CompanyRow } from '../db/schema';

export async function getCompany(dbx: DbOrTx = db): Promise<CompanyRow | null> {
  const [row] = await dbx.select().from(companySettings).limit(1);
  return row ?? null;
}

export async function requireCompany(dbx: DbOrTx = db): Promise<CompanyRow> {
  const c = await getCompany(dbx);
  if (!c) throw new Error('Company profile is not set up yet');
  return c;
}

export function numberFormatsOf(c: Pick<CompanyRow, 'numberFormats'> | null): Record<string, string> {
  return { ...NUMBER_FORMAT_DEFAULTS, ...(c?.numberFormats ?? {}) };
}

/** Updates the single company row, creating it on first save. */
export async function upsertCompany(values: Partial<typeof companySettings.$inferInsert>, dbx: DbOrTx = db) {
  if (values.stateCode) values.stateName = stateName(values.stateCode);
  const existing = await getCompany(dbx);
  if (existing) {
    const [row] = await dbx
      .update(companySettings)
      .set(values)
      .where(eq(companySettings.id, existing.id))
      .returning();
    return { before: existing, after: row! };
  }
  const [row] = await dbx
    .insert(companySettings)
    .values({ numberFormats: { ...NUMBER_FORMAT_DEFAULTS }, ...values })
    .returning();
  return { before: null, after: row! };
}

export async function getEmailSettings(dbx: DbOrTx = db) {
  const [row] = await dbx.select().from(emailSettings).limit(1);
  if (row) return row;
  const [created] = await dbx.insert(emailSettings).values({}).onConflictDoNothing().returning();
  if (created) return created;
  const [again] = await dbx.select().from(emailSettings).limit(1);
  return again!;
}

export async function getReminderSettings(dbx: DbOrTx = db) {
  const [row] = await dbx.select().from(reminderSettings).limit(1);
  if (row) return row;
  const [created] = await dbx.insert(reminderSettings).values({}).onConflictDoNothing().returning();
  if (created) return created;
  const [again] = await dbx.select().from(reminderSettings).limit(1);
  return again!;
}
