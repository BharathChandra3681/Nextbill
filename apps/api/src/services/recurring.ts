import { and, asc, eq, lte } from 'drizzle-orm';
import { db } from '../db/client';
import { clients, documents, recurringSchedules } from '../db/schema';
import { HttpError, conflict } from '../lib/errors';
import { logActivity } from './activity';
import { saveDraft } from './documents';
import { draftFromDb } from './issue';
import { getCompany } from './settings';
import { indiaToday } from './reminders';

/** Next date with the given day of month on or after `from` (day clamped to the month's length). */
export function nextOccurrence(from: string, day: number, strictlyAfter = false): string {
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  const d = Number(from.slice(8, 10));
  const clamp = (yy: number, mm: number) => Math.min(day, new Date(Date.UTC(yy, mm, 0)).getUTCDate());
  if (d > clamp(y, m) || (strictlyAfter && d >= clamp(y, m))) {
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return `${y}-${String(m).padStart(2, '0')}-${String(clamp(y, m)).padStart(2, '0')}`;
}

/** The calendar month before `iso`. */
export function previousMonth(iso: string): { start: string; end: string } {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const py = m === 1 ? y - 1 : y;
  const pm = m === 1 ? 12 : m - 1;
  const last = new Date(Date.UTC(py, pm, 0)).getUTCDate();
  const mm = String(pm).padStart(2, '0');
  return { start: `${py}-${mm}-01`, end: `${py}-${mm}-${String(last).padStart(2, '0')}` };
}

export async function createSchedule(templateId: string, dayOfMonth: number, today = indiaToday()) {
  const [doc] = await db.select().from(documents).where(eq(documents.id, templateId));
  if (!doc) throw new HttpError(404, 'Document not found');
  if (doc.docType !== 'invoice' || doc.status !== 'issued')
    throw conflict('Only issued invoices can be made recurring');
  const [existing] = await db
    .select()
    .from(recurringSchedules)
    .where(and(eq(recurringSchedules.templateDocumentId, templateId), eq(recurringSchedules.isActive, true)));
  if (existing) throw conflict('This invoice already has an active recurring schedule');
  const [row] = await db
    .insert(recurringSchedules)
    .values({
      clientId: doc.clientId!,
      projectId: doc.projectId,
      templateDocumentId: templateId,
      dayOfMonth,
      nextRunDate: nextOccurrence(today, dayOfMonth, true),
    })
    .returning();
  await logActivity(db, {
    entityType: 'document',
    entityId: templateId,
    action: 'recurring',
    summary: `Made recurring: a draft every month on day ${dayOfMonth} (next ${row!.nextRunDate})`,
  });
  return row!;
}

/**
 * Creates review-only drafts for every active schedule due on or before `today`:
 * same client, project, lines and rates; period = previous calendar month; staff-aug quantities cleared.
 * Never issues anything.
 */
export async function runRecurring(today = indiaToday()): Promise<string[]> {
  const due = await db
    .select()
    .from(recurringSchedules)
    .where(and(eq(recurringSchedules.isActive, true), lte(recurringSchedules.nextRunDate, today)))
    .orderBy(asc(recurringSchedules.nextRunDate));
  const created: string[] = [];
  const company = await getCompany();
  for (const s of due) {
    const runDate = s.nextRunDate;
    const period = previousMonth(runDate);
    const template = await draftFromDb(s.templateDocumentId);
    const [client] = await db.select().from(clients).where(eq(clients.id, s.clientId));
    const terms = client?.paymentTermsDays ?? company?.defaultPaymentTermsDays ?? 15;
    const dueDate = new Date(Date.parse(`${runDate}T00:00:00Z`) + terms * 86400000)
      .toISOString()
      .slice(0, 10);
    const id = await db.transaction(async (tx) => {
      const newId = await saveDraft(tx, null, {
        ...template,
        issueDate: runDate,
        dueDate,
        periodStart: period.start,
        periodEnd: period.end,
        relatedDocumentId: null,
        lines: template.lines.map((l) => ({
          ...l,
          milestoneId: null,
          lineKind: l.lineKind === 'milestone' ? 'service' : l.lineKind,
          periodStart: l.periodStart || l.lineKind === 'staff_aug' ? period.start : l.periodStart,
          periodEnd: l.periodEnd || l.lineKind === 'staff_aug' ? period.end : l.periodEnd,
          // Staff augmentation hours must be typed in for the new month.
          quantity: l.lineKind === 'staff_aug' ? '0' : l.quantity,
          otQuantity: l.lineKind === 'staff_aug' ? null : l.otQuantity,
          deductionQuantity: l.lineKind === 'staff_aug' ? null : l.deductionQuantity,
          timesheet: [],
        })),
      });
      await tx.update(documents).set({ recurringScheduleId: s.id }).where(eq(documents.id, newId));
      await tx
        .update(recurringSchedules)
        .set({ nextRunDate: nextOccurrence(runDate, s.dayOfMonth, true), lastRunAt: new Date() })
        .where(eq(recurringSchedules.id, s.id));
      await logActivity(tx, {
        entityType: 'document',
        entityId: newId,
        action: 'recurring_draft',
        summary: `Recurring draft created for ${client?.displayName ?? 'client'} (${period.start} – ${period.end})`,
      });
      return newId;
    });
    created.push(id);
  }
  return created;
}
