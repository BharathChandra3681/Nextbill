import type { FastifyInstance } from 'fastify';
import { and, asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { EMAIL_TEMPLATE_KEYS, uuid } from '@billing/shared';
import { db } from '../db/client';
import { activityLog, documents, emailLog, emailTemplates, reminderSettings } from '../db/schema';
import { parse } from '../lib/errors';
import { diffObjects, logActivity } from '../services/activity';
import { buildDocumentEmail, sendDocumentEmail, sendTestEmail } from '../services/email/send';
import { runReminders } from '../services/reminders';
import { getReminderSettings } from '../services/settings';

const idParam = z.object({ id: uuid });
const emailList = z.array(z.email('One of the addresses is not valid')).max(20);
const sendSchema = z.object({
  to: emailList.min(1, 'Add at least one recipient'),
  cc: emailList.default([]),
  bcc: emailList.default([]),
  subject: z.string().trim().min(1, 'Subject is required').max(300),
  body: z.string().max(20_000),
  attachTimesheet: z.boolean().default(false),
  kind: z.enum(['document', 'reminder']).default('document'),
});

export async function emailRoutes(app: FastifyInstance) {
  app.post('/api/settings/email/test', async () => ({ message: await sendTestEmail() }));

  app.get('/api/documents/:id/email-draft', async (req) => {
    const { id } = parse(idParam, req.params);
    const { kind } = parse(
      z.object({ kind: z.enum(['document', 'reminder']).default('document') }),
      req.query,
    );
    return buildDocumentEmail(id, kind);
  });

  app.post('/api/documents/:id/email', async (req) => {
    const { id } = parse(idParam, req.params);
    const input = parse(sendSchema, req.body);
    return sendDocumentEmail(id, input, input.kind);
  });

  /** Document timeline: activity entries and emails, newest first. */
  app.get('/api/documents/:id/timeline', async (req) => {
    const { id } = parse(idParam, req.params);
    const [acts, mails] = await Promise.all([
      db
        .select()
        .from(activityLog)
        .where(and(eq(activityLog.entityType, 'document'), eq(activityLog.entityId, id)))
        .orderBy(desc(activityLog.at)),
      db.select().from(emailLog).where(eq(emailLog.documentId, id)).orderBy(desc(emailLog.createdAt)),
    ]);
    return [
      ...acts
        .filter((a) => a.action !== 'email' && a.action !== 'reminder')
        .map((a) => ({ at: a.at, kind: 'activity' as const, text: a.summary })),
      ...mails.map((m) => ({
        at: m.sentAt ?? m.createdAt,
        kind: 'email' as const,
        status: m.status,
        text: `${m.kind === 'reminder' ? 'Reminder emailed' : 'Emailed'} to ${m.to.join(', ')}`,
        error: m.error,
      })),
    ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  });

  // ── Failures (red badge on the dashboard) ──
  app.get('/api/email/failures', async () =>
    db
      .select({
        id: emailLog.id,
        documentId: emailLog.documentId,
        number: documents.number,
        to: emailLog.to,
        subject: emailLog.subject,
        error: emailLog.error,
        at: emailLog.updatedAt,
      })
      .from(emailLog)
      .leftJoin(documents, eq(documents.id, emailLog.documentId))
      .where(and(eq(emailLog.status, 'failed'), eq(emailLog.dismissed, false)))
      .orderBy(desc(emailLog.updatedAt)),
  );
  app.post('/api/email/failures/:id/dismiss', async (req) => {
    const { id } = parse(idParam, req.params);
    await db.update(emailLog).set({ dismissed: true }).where(eq(emailLog.id, id));
    return { ok: true };
  });

  // ── Templates ──
  app.get('/api/email-templates', async () =>
    db.select().from(emailTemplates).orderBy(asc(emailTemplates.key)),
  );
  app.put('/api/email-templates/:key', async (req) => {
    const { key } = parse(z.object({ key: z.enum(EMAIL_TEMPLATE_KEYS) }), req.params);
    const input = parse(
      z.object({ subject: z.string().trim().min(1).max(300), body: z.string().min(1).max(20_000) }),
      req.body,
    );
    const [before] = await db.select().from(emailTemplates).where(eq(emailTemplates.key, key));
    const [row] = await db.update(emailTemplates).set(input).where(eq(emailTemplates.key, key)).returning();
    await logActivity(db, {
      entityType: 'settings',
      entityId: key,
      action: 'template_update',
      summary: `Email template "${key}" updated`,
      diff: diffObjects(before, row!),
    });
    return row;
  });

  // ── Reminder settings ──
  app.get('/api/settings/reminders', async () => getReminderSettings());
  app.put('/api/settings/reminders', async (req) => {
    const days = z.array(z.number().int().min(0).max(365)).max(10);
    const input = parse(
      z.object({ enabled: z.boolean(), daysBeforeDue: days, daysAfterDue: days }),
      req.body,
    );
    const before = await getReminderSettings();
    const [row] = await db
      .update(reminderSettings)
      .set(input)
      .where(eq(reminderSettings.id, before.id))
      .returning();
    await logActivity(db, {
      entityType: 'settings',
      entityId: before.id,
      action: 'update',
      summary: 'Reminder settings updated',
      diff: diffObjects(before, row!),
    });
    return row;
  });

  /** Runs the reminder pass now (same as the daily 10:00 job). */
  app.post('/api/reminders/run', async () => runReminders());
}
