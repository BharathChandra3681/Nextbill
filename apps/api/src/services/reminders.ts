import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client';
import { clients, documents } from '../db/schema';
import { getReminderSettings } from './settings';
import { buildDocumentEmail, remindedToday, sendDocumentEmail } from './email/send';

/** India date (the reminder job runs at 10:00 India time). */
export function indiaToday(now = new Date()): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

function shift(iso: string, days: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Emails issued, unpaid/partly paid invoices whose due date is N days ahead (days_before_due)
 * or N days past (days_after_due). At most one reminder per invoice per day; clients with
 * reminders off are skipped.
 */
export async function runReminders(today = indiaToday()): Promise<{ sent: string[]; skipped: string[] }> {
  const settings = await getReminderSettings();
  const sent: string[] = [];
  const skipped: string[] = [];
  if (!settings.enabled) return { sent, skipped };
  const dates = [
    ...settings.daysBeforeDue.map((n) => shift(today, n)),
    ...settings.daysAfterDue.map((n) => shift(today, -n)),
  ];
  if (dates.length === 0) return { sent, skipped };
  const due = await db
    .select({ id: documents.id, number: documents.number })
    .from(documents)
    .innerJoin(clients, eq(clients.id, documents.clientId))
    .where(
      and(
        eq(documents.docType, 'invoice'),
        eq(documents.status, 'issued'),
        inArray(documents.paymentStatus, ['unpaid', 'partial']),
        inArray(documents.dueDate, dates),
        eq(clients.remindersEnabled, true),
        sql`cardinality(${clients.emailTo}) > 0`,
      ),
    );
  for (const d of due) {
    if (await remindedToday(d.id)) {
      skipped.push(d.number ?? d.id);
      continue;
    }
    const draft = await buildDocumentEmail(d.id, 'reminder');
    await sendDocumentEmail(d.id, draft, 'reminder');
    sent.push(d.number ?? d.id);
  }
  return { sent, skipped };
}
